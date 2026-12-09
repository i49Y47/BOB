/**
 * Bank of Baroda Record Room Manager - Google Sheets Dual Sync (Apps Script)
 *
 * Setup:
 * 1. Open your Google Sheet -> Extensions -> Apps Script.
 * 2. Paste this file into Code.gs and configure SHEET_SYNC_SECRET (and optional BACKEND_URL).
 * 3. Run `setupAtmSheet` once to create/migrate/format the "ATM Records" tab.
 * 4. Deploy -> New deployment (or Manage deployments -> New version) -> Web app (Execute as: Me, Who has access: Anyone).
 *    Copy the Web App URL into `server/.env` as GOOGLE_SHEET_WEBHOOK_URL.
 * 5. (Recommended) Triggers -> Add Trigger -> `handleSheetEdit` -> From spreadsheet -> On edit.
 */

const SHEET_NAME = 'ATM Records';
const BACKEND_URL = 'https://bob-backend-iwcy.onrender.com'; // Optional: e.g. 'https://your-backend.onrender.com' for instant Sheet -> MongoDB push
const SHEET_SYNC_SECRET = ''; // Optional: must match SHEET_SYNC_SECRET in server/.env

const HEADERS = [
  'Record ID',
  'Tracking ID',
  'Customer ID',
  'Customer Name',
  'Full Account Number',
  'Last 4 Digits',
  'Mobile Number',
  'Comments',
  'Custody Status',
  'Collected At',
  'Updated At'
];

// 1-based column indices matching HEADERS
const COL_RECORD_ID = 1;
const COL_CUSTOMER_ID = 3;
const COL_CUSTOMER_NAME = 4;
const COL_LAST4 = 6;
const COL_STATUS = 9;
const COL_UPDATED_AT = 11;

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('BOB ATM Sync')
    .addItem('Setup Sheet Headers', 'setupAtmSheet')
    .addItem('Push All Rows to MongoDB', 'pushAllRowsToBackend')
    .addItem('Delete Selected Row (Both)', 'deleteSelectedRowInBoth')
    .addToUi();
}

function styleHeaderRow(sheet) {
  const headerRange = sheet.getRange(1, 1, 1, HEADERS.length);
  headerRange.setFontWeight('bold');
  headerRange.setBackground('#0033a0');
  headerRange.setFontColor('#ffffff');
  sheet.setFrozenRows(1);
}

/**
 * Ensures Row 1 matches HEADERS in exact order.
 * If the sheet uses an older column order (e.g. Mobile Number at Col J),
 * migrates existing rows by header name without losing data.
 */
function ensureSheetLayout(sheet) {
  const firstCell = String(sheet.getRange(1, 1).getValue() || '').trim();
  if (!firstCell) {
    sheet.getRange(1, 1, 1, HEADERS.length).setValues([HEADERS]);
    styleHeaderRow(sheet);
    return;
  }

  const existingColCount = Math.max(sheet.getLastColumn(), HEADERS.length);
  const currentHeaders = sheet
    .getRange(1, 1, 1, existingColCount)
    .getDisplayValues()[0]
    .map((h) => String(h || '').trim());

  const alreadyAligned = HEADERS.every((header, idx) => currentHeaders[idx] === header);
  if (alreadyAligned) {
    return;
  }

  const headerIndexByName = {};
  currentHeaders.forEach((name, idx) => {
    if (name) {
      headerIndexByName[name.toLowerCase()] = idx;
    }
  });

  const lastRow = sheet.getLastRow();
  if (lastRow >= 2) {
    const existingRows = sheet.getRange(2, 1, lastRow - 1, existingColCount).getDisplayValues();
    const migratedRows = existingRows.map((row) =>
      HEADERS.map((header) => {
        const oldIdx = headerIndexByName[header.toLowerCase()];
        return oldIdx !== undefined ? String(row[oldIdx] || '') : '';
      })
    );

    // Format A:G as plain text before writing migrated account & mobile values
    sheet.getRange('A:G').setNumberFormat('@');
    sheet.getRange(2, 1, migratedRows.length, HEADERS.length).setValues(migratedRows);
  }

  sheet.getRange(1, 1, 1, HEADERS.length).setValues([HEADERS]);
  styleHeaderRow(sheet);
}

function getOrCreateAtmSheet() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_NAME);
  }

  ensureSheetLayout(sheet);

  // Keep numeric IDs, account numbers, and +91 mobile numbers as plain text
  sheet.getRange('A:G').setNumberFormat('@');
  return sheet;
}

function setupAtmSheet() {
  const sheet = getOrCreateAtmSheet();
  sheet.autoResizeColumns(1, HEADERS.length);
}

function verifySecret(provided) {
  if (!SHEET_SYNC_SECRET) return true;
  return String(provided || '').trim() === SHEET_SYNC_SECRET;
}

function jsonResponse(payload) {
  return ContentService
    .createTextOutput(JSON.stringify(payload))
    .setMimeType(ContentService.MimeType.JSON);
}

function recordToRowValues(record) {
  return [
    String(record._id || ''),
    String(record.trackingId || ''),
    String(record.customerId || '').toUpperCase(),
    String(record.customerName || '').toUpperCase(),
    String(record.fullAccountNumber || ''),
    String(record.accountLast4 || ''),
    String(record.mobileNumber || ''),
    String(record.comments || ''),
    record.status === 'collected' ? 'Collected by Customer' : 'In Custody',
    String(record.collectedAt || ''),
    String(record.updatedAt || new Date().toISOString())
  ];
}

function rowArrayToObject(row, rowNumber) {
  const fullAccountNumber = String(row[4] || '').trim();
  const accountLast4 = String(row[5] || '').trim() || (fullAccountNumber.length === 14 ? fullAccountNumber.slice(-4) : '');
  return {
    rowNumber: rowNumber,
    _id: String(row[0] || '').trim(),
    trackingId: String(row[1] || '').trim(),
    customerId: String(row[2] || '').trim().toUpperCase(),
    customerName: String(row[3] || '').trim().toUpperCase(),
    fullAccountNumber: fullAccountNumber,
    accountLast4: accountLast4,
    mobileNumber: String(row[6] || '').trim(),
    comments: String(row[7] || '').trim(),
    status: String(row[8] || '').trim(),
    collectedAt: String(row[9] || '').trim(),
    updatedAt: String(row[10] || '').trim()
  };
}

function findRowIndexById(sheet, recordId) {
  if (!recordId) return -1;
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return -1;
  const ids = sheet.getRange(2, COL_RECORD_ID, lastRow - 1, 1).getDisplayValues();
  for (let i = 0; i < ids.length; i++) {
    if (String(ids[i][0]).trim() === recordId) {
      return i + 2;
    }
  }
  return -1;
}

function upsertRowInSheet(sheet, record) {
  const values = recordToRowValues(record);
  const existingRow = findRowIndexById(sheet, values[0]);
  if (existingRow !== -1) {
    sheet.getRange(existingRow, 1, 1, HEADERS.length).setValues([values]);
    return existingRow;
  }
  const targetRow = Math.max(sheet.getLastRow() + 1, 2);
  sheet.getRange(targetRow, 1, 1, HEADERS.length).setValues([values]);
  return targetRow;
}

function doGet(e) {
  const secret = e && e.parameter ? e.parameter.secret : '';
  if (!verifySecret(secret)) {
    return jsonResponse({ error: 'Unauthorized' });
  }

  const sheet = getOrCreateAtmSheet();
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) {
    return jsonResponse({ ok: true, rows: [] });
  }

  const data = sheet.getRange(2, 1, lastRow - 1, HEADERS.length).getDisplayValues();
  const rows = [];
  for (let i = 0; i < data.length; i++) {
    const row = data[i];
    const hasAnyValue = row.some((cell) => String(cell).trim() !== '');
    if (hasAnyValue) {
      rows.push(rowArrayToObject(row, i + 2));
    }
  }

  return jsonResponse({ ok: true, rows: rows });
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const body = JSON.parse(e.postData.contents || '{}');
    if (!verifySecret(body.secret)) {
      return jsonResponse({ error: 'Unauthorized' });
    }

    const sheet = getOrCreateAtmSheet();
    const action = body.action || 'upsert';

    if (action === 'upsert' && body.record) {
      const rowNumber = upsertRowInSheet(sheet, body.record);
      return jsonResponse({ ok: true, rowNumber: rowNumber });
    }

    if (action === 'bulk_upsert' && Array.isArray(body.records)) {
      let count = 0;
      body.records.forEach((record) => {
        upsertRowInSheet(sheet, record);
        count += 1;
      });
      return jsonResponse({ ok: true, upserted: count });
    }

    if (action === 'bind_ids' && Array.isArray(body.bindings)) {
      body.bindings.forEach((binding) => {
        if (binding.rowNumber >= 2 && binding.record) {
          sheet.getRange(binding.rowNumber, 1, 1, HEADERS.length).setValues([
            recordToRowValues(binding.record)
          ]);
        }
      });
      return jsonResponse({ ok: true, bound: body.bindings.length });
    }

    if (action === 'delete' && body.recordId) {
      const existingRow = findRowIndexById(sheet, String(body.recordId).trim());
      if (existingRow !== -1) {
        sheet.deleteRow(existingRow);
      }
      return jsonResponse({ ok: true, deleted: existingRow !== -1 });
    }

    if (action === 'delete_rows' && Array.isArray(body.rows)) {
      const rowIndexes = new Set();
      body.rows.forEach((item) => {
        if (item.recordId) {
          const found = findRowIndexById(sheet, String(item.recordId).trim());
          if (found !== -1) {
            rowIndexes.add(found);
            return;
          }
        }
        if (item.rowNumber >= 2 && item.rowNumber <= sheet.getLastRow()) {
          rowIndexes.add(item.rowNumber);
        }
      });
      Array.from(rowIndexes).sort((a, b) => b - a).forEach((rowIdx) => {
        sheet.deleteRow(rowIdx);
      });
      return jsonResponse({ ok: true, deletedCount: rowIndexes.size });
    }

    return jsonResponse({ error: 'Unsupported action' });
  } finally {
    lock.releaseLock();
  }
}

function isDeleteStatus(value) {
  const normalized = String(value || '').trim().toLowerCase();
  return normalized === 'delete' || normalized === 'deleted';
}

/**
 * Installable On-Edit Trigger:
 * Normalizes edits, stamps Updated At, and pushes completed rows to BACKEND_URL (if set).
 * Typing DELETE in Custody Status (Col I) removes the entry from both MongoDB and Google Sheets.
 */
function handleSheetEdit(e) {
  if (!e || !e.range) return;
  const sheet = e.range.getSheet();
  if (sheet.getName() !== SHEET_NAME) return;

  const row = e.range.getRow();
  const col = e.range.getColumn();
  if (row < 2 || col < 2 || col > HEADERS.length || col === COL_UPDATED_AT) return;

  ensureSheetLayout(sheet);

  const rangeValues = sheet.getRange(row, 1, 1, HEADERS.length).getDisplayValues()[0];
  const record = rowArrayToObject(rangeValues, row);

  if (isDeleteStatus(record.status)) {
    const updatedAtDelete = new Date().toISOString();
    sheet.getRange(row, COL_UPDATED_AT).setValue(updatedAtDelete);

    if (!BACKEND_URL) {
      return;
    }

    if (record._id) {
      const delRes = UrlFetchApp.fetch(BACKEND_URL.replace(/\/$/, '') + '/api/atm/sheet-delete', {
        method: 'post',
        contentType: 'application/json',
        muteHttpExceptions: true,
        payload: JSON.stringify({ secret: SHEET_SYNC_SECRET, recordId: record._id })
      });
      if (delRes.getResponseCode() >= 200 && delRes.getResponseCode() < 300) {
        sheet.deleteRow(row);
      }
    } else {
      sheet.deleteRow(row);
    }
    return;
  }

  // Auto-uppercase Customer ID & Customer Name, auto-fill Last 4 from Full Account, and stamp Updated At
  const updatedAt = new Date().toISOString();
  sheet.getRange(row, COL_CUSTOMER_ID).setValue(record.customerId);
  sheet.getRange(row, COL_CUSTOMER_NAME).setValue(record.customerName);
  if (record.fullAccountNumber.length === 14 && !rangeValues[5]) {
    sheet.getRange(row, COL_LAST4).setValue(record.fullAccountNumber.slice(-4));
    record.accountLast4 = record.fullAccountNumber.slice(-4);
  }
  sheet.getRange(row, COL_UPDATED_AT).setValue(updatedAt);

  if (!BACKEND_URL) return;
  if (!record.trackingId || !record.customerId || !record.customerName || (!record.accountLast4 && record.fullAccountNumber.length !== 14)) {
    return;
  }

  const response = UrlFetchApp.fetch(BACKEND_URL.replace(/\/$/, '') + '/api/atm/sheet-sync', {
    method: 'post',
    contentType: 'application/json',
    muteHttpExceptions: true,
    payload: JSON.stringify({
      secret: SHEET_SYNC_SECRET,
      record: record
    })
  });

  if (response.getResponseCode() >= 200 && response.getResponseCode() < 300) {
    const result = JSON.parse(response.getContentText() || '{}');
    if (result.record && result.record._id) {
      sheet.getRange(row, 1, 1, HEADERS.length).setValues([recordToRowValues(result.record)]);
    }
  }
}

function deleteSelectedRowInBoth() {
  const ui = SpreadsheetApp.getUi();
  const sheet = getOrCreateAtmSheet();
  const activeRange = sheet.getActiveRange();
  if (!activeRange) return;

  const row = activeRange.getRow();
  if (row < 2) {
    ui.alert('Select a data row (row 2 or below) to delete.');
    return;
  }

  const recordId = String(sheet.getRange(row, COL_RECORD_ID).getDisplayValue() || '').trim();
  const customerId = String(sheet.getRange(row, COL_CUSTOMER_ID).getDisplayValue() || '').trim();
  const confirm = ui.alert(
    'Delete ATM Entry',
    'Delete row ' + row + (customerId ? ' (' + customerId + ')' : '') + ' from both Google Sheets and MongoDB?',
    ui.ButtonSet.YES_NO
  );
  if (confirm !== ui.Button.YES) return;

  if (recordId && BACKEND_URL) {
    const delRes = UrlFetchApp.fetch(BACKEND_URL.replace(/\/$/, '') + '/api/atm/sheet-delete', {
      method: 'post',
      contentType: 'application/json',
      muteHttpExceptions: true,
      payload: JSON.stringify({ secret: SHEET_SYNC_SECRET, recordId: recordId })
    });
    if (delRes.getResponseCode() >= 200 && delRes.getResponseCode() < 300) {
      sheet.deleteRow(row);
      return;
    }
    ui.alert('Could not delete from backend (' + delRes.getResponseCode() + '). Try deleting from the website instead.');
    return;
  }

  if (recordId && !BACKEND_URL) {
    sheet.getRange(row, COL_STATUS).setValue('DELETE');
    sheet.getRange(row, COL_UPDATED_AT).setValue(new Date().toISOString());
    ui.alert('Marked DELETE. It will be removed from both MongoDB and Google Sheets on the next sync.');
    return;
  }

  sheet.deleteRow(row);
}

function pushAllRowsToBackend() {
  if (!BACKEND_URL) {
    SpreadsheetApp.getUi().alert('Set BACKEND_URL in Code.gs first, or click "Sync Google Sheet" in the web app.');
    return;
  }
  const sheet = getOrCreateAtmSheet();
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return;

  const data = sheet.getRange(2, 1, lastRow - 1, HEADERS.length).getDisplayValues();
  let synced = 0;
  for (let i = 0; i < data.length; i++) {
    const record = rowArrayToObject(data[i], i + 2);
    if (!record.trackingId || !record.customerId || !record.customerName || (!record.accountLast4 && record.fullAccountNumber.length !== 14)) {
      continue;
    }
    const response = UrlFetchApp.fetch(BACKEND_URL.replace(/\/$/, '') + '/api/atm/sheet-sync', {
      method: 'post',
      contentType: 'application/json',
      muteHttpExceptions: true,
      payload: JSON.stringify({ secret: SHEET_SYNC_SECRET, record: record })
    });
    if (response.getResponseCode() >= 200 && response.getResponseCode() < 300) {
      const result = JSON.parse(response.getContentText() || '{}');
      if (result.record && result.record._id) {
        sheet.getRange(i + 2, 1, 1, HEADERS.length).setValues([recordToRowValues(result.record)]);
        synced += 1;
      }
    }
  }
  SpreadsheetApp.getUi().alert('Synced ' + synced + ' ATM rows to MongoDB.');
}
