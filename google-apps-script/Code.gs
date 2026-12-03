/**
 * Bank of Baroda Record Room Manager - Google Sheets Dual Sync (Apps Script)
 *
 * Setup:
 * 1. Open your Google Sheet -> Extensions -> Apps Script.
 * 2. Paste this file into Code.gs and configure SHEET_SYNC_SECRET (and optional BACKEND_URL).
 * 3. Run `setupAtmSheet` once to create/format the "ATM Records" tab.
 * 4. Deploy -> New deployment -> Web app (Execute as: Me, Who has access: Anyone).
 *    Copy the Web App URL into `server/.env` as GOOGLE_SHEET_WEBHOOK_URL.
 * 5. (Recommended) Triggers -> Add Trigger -> `handleSheetEdit` -> From spreadsheet -> On edit.
 */

const SHEET_NAME = 'ATM Records';
const BACKEND_URL = ''; // Optional: e.g. 'https://your-backend.onrender.com' for instant Sheet -> MongoDB push
const SHEET_SYNC_SECRET = ''; // Optional: must match SHEET_SYNC_SECRET in server/.env

const HEADERS = [
  'Record ID',
  'Tracking ID',
  'Customer ID',
  'Customer Name',
  'Full Account Number',
  'Last 4 Digits',
  'Custody Status',
  'Collected At',
  'Updated At'
];

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('BOB ATM Sync')
    .addItem('Setup Sheet Headers', 'setupAtmSheet')
    .addItem('Push All Rows to MongoDB', 'pushAllRowsToBackend')
    .addToUi();
}

function getOrCreateAtmSheet() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_NAME);
  }

  const firstCell = sheet.getRange(1, 1).getValue();
  if (!firstCell) {
    sheet.getRange(1, 1, 1, HEADERS.length).setValues([HEADERS]);
    const headerRange = sheet.getRange(1, 1, 1, HEADERS.length);
    headerRange.setFontWeight('bold');
    headerRange.setBackground('#0033a0');
    headerRange.setFontColor('#ffffff');
    sheet.setFrozenRows(1);
  }

  // Keep numeric IDs and account numbers as plain text so leading zeros are never stripped
  sheet.getRange('A:F').setNumberFormat('@');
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
    status: String(row[6] || '').trim(),
    collectedAt: String(row[7] || '').trim(),
    updatedAt: String(row[8] || '').trim()
  };
}

function findRowIndexById(sheet, recordId) {
  if (!recordId) return -1;
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return -1;
  const ids = sheet.getRange(2, 1, lastRow - 1, 1).getDisplayValues();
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

    return jsonResponse({ error: 'Unsupported action' });
  } finally {
    lock.releaseLock();
  }
}

/**
 * Installable On-Edit Trigger:
 * Normalizes edits, stamps Updated At, and pushes completed rows to BACKEND_URL (if set).
 */
function handleSheetEdit(e) {
  if (!e || !e.range) return;
  const sheet = e.range.getSheet();
  if (sheet.getName() !== SHEET_NAME) return;

  const row = e.range.getRow();
  const col = e.range.getColumn();
  if (row < 2 || col < 2 || col > 8) return;

  const rangeValues = sheet.getRange(row, 1, 1, HEADERS.length).getDisplayValues()[0];
  const record = rowArrayToObject(rangeValues, row);

  // Auto-uppercase Customer ID & Customer Name, auto-fill Last 4 from Full Account, and stamp Updated At
  const updatedAt = new Date().toISOString();
  sheet.getRange(row, 3).setValue(record.customerId);
  sheet.getRange(row, 4).setValue(record.customerName);
  if (record.fullAccountNumber.length === 14 && !rangeValues[5]) {
    sheet.getRange(row, 6).setValue(record.fullAccountNumber.slice(-4));
    record.accountLast4 = record.fullAccountNumber.slice(-4);
  }
  sheet.getRange(row, 9).setValue(updatedAt);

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
