const mongoose = require('mongoose');
const { normalizeAndValidateAtmPayload, getNextTrackingId } = require('./atmUtils');

function isDeleteMarker(rawStatus) {
  const normalized = String(rawStatus ?? '').trim().toLowerCase();
  return normalized === 'delete' || normalized === 'deleted';
}

function parseSheetRowStatus(rawStatus) {
  const normalized = String(rawStatus ?? '').trim().toLowerCase();
  if (normalized === 'collected' || normalized === 'collected by customer') {
    return 'collected';
  }
  return 'in_custody';
}

function formatStatusLabel(status) {
  return status === 'collected' ? 'Collected by Customer' : 'In Custody';
}

function serializeAtmForSheet(record) {
  const plain = typeof record.toObject === 'function' ? record.toObject() : record;
  const status = plain.status === 'collected' ? 'collected' : 'in_custody';
  return {
    _id: String(plain._id ?? ''),
    trackingId: String(plain.trackingId ?? ''),
    customerId: String(plain.customerId ?? ''),
    customerName: String(plain.customerName ?? ''),
    fullAccountNumber: String(plain.fullAccountNumber ?? ''),
    accountLast4: String(plain.accountLast4 ?? ''),
    productCode: String(plain.productCode ?? ''),
    mobileNumber: String(plain.mobileNumber ?? ''),
    comments: String(plain.comments ?? ''),
    status,
    statusLabel: formatStatusLabel(status),
    collectedAt: plain.collectedAt ? new Date(plain.collectedAt).toISOString() : '',
    updatedAt: plain.updatedAt ? new Date(plain.updatedAt).toISOString() : new Date().toISOString()
  };
}

function getSheetConfig() {
  return {
    webhookUrl: String(process.env.GOOGLE_SHEET_WEBHOOK_URL ?? '').trim(),
    secret: String(process.env.SHEET_SYNC_SECRET ?? '').trim()
  };
}

async function postToGoogleSheet(payload, fetchImpl = fetch) {
  const { webhookUrl, secret } = getSheetConfig();
  if (!webhookUrl) {
    return { skipped: true, reason: 'GOOGLE_SHEET_WEBHOOK_URL not configured' };
  }

  const response = await fetchImpl(webhookUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ...payload,
      secret
    })
  });

  if (!response.ok) {
    const text = await response.text().catch(() => '');
    throw new Error(`Google Sheet webhook failed (${response.status}): ${text || response.statusText}`);
  }

  const contentType = response.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    return response.json();
  }
  return { ok: true };
}

async function pushRecordToGoogleSheet(action, record, fetchImpl = fetch) {
  try {
    return await postToGoogleSheet(
      {
        action,
        record: serializeAtmForSheet(record)
      },
      fetchImpl
    );
  } catch (error) {
    console.error('Google Sheet push error:', error.message);
    return { error: error.message };
  }
}

async function deleteRecordFromGoogleSheet(recordId, fetchImpl = fetch) {
  try {
    return await postToGoogleSheet(
      {
        action: 'delete',
        recordId: String(recordId ?? '')
      },
      fetchImpl
    );
  } catch (error) {
    console.error('Google Sheet delete error:', error.message);
    return { error: error.message };
  }
}

async function fetchRowsFromGoogleSheet(fetchImpl = fetch) {
  const { webhookUrl, secret } = getSheetConfig();
  if (!webhookUrl) {
    return { configured: false, rows: [] };
  }

  const url = new URL(webhookUrl);
  if (secret) {
    url.searchParams.set('secret', secret);
  }
  url.searchParams.set('action', 'list');

  const response = await fetchImpl(url.toString(), { method: 'GET' });
  if (!response.ok) {
    const text = await response.text().catch(() => '');
    throw new Error(`Google Sheet fetch failed (${response.status}): ${text || response.statusText}`);
  }

  const data = await response.json();
  return {
    configured: true,
    rows: Array.isArray(data?.rows) ? data.rows : []
  };
}

function parseOptionalDate(value) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

/**
 * Applies an incoming Google Sheet row to MongoDB (create or update).
 */
async function upsertAtmRecordFromSheetRow(AtmRecordModel, rawRow) {
  const rawId = String(rawRow._id ?? rawRow.recordId ?? '').trim();

  if (isDeleteMarker(rawRow.status ?? rawRow.custodyStatus)) {
    if (rawId && mongoose.Types.ObjectId.isValid(rawId)) {
      await AtmRecordModel.findByIdAndDelete(rawId);
    }
    return { valid: true, action: 'deleted', recordId: rawId };
  }

  const validation = normalizeAndValidateAtmPayload(rawRow);
  if (!validation.valid) {
    return { valid: false, error: validation.error };
  }

  const status = parseSheetRowStatus(rawRow.status ?? rawRow.custodyStatus);
  const parsedCollectedAt = parseOptionalDate(rawRow.collectedAt);
  const collectedAt = status === 'collected' ? (parsedCollectedAt || new Date()) : null;

  if (rawId && mongoose.Types.ObjectId.isValid(rawId)) {
    const existing = await AtmRecordModel.findById(rawId);
    if (existing) {
      existing.trackingId = validation.data.trackingId || existing.trackingId || await getNextTrackingId(AtmRecordModel);
      existing.customerId = validation.data.customerId;
      existing.customerName = validation.data.customerName;
      existing.fullAccountNumber = validation.data.fullAccountNumber;
      existing.accountLast4 = validation.data.accountLast4;
      existing.productCode = validation.data.productCode;
      existing.mobileNumber = validation.data.mobileNumber;
      existing.comments = validation.data.comments;
      existing.status = status;
      existing.collectedAt = collectedAt;
      const saved = await existing.save();
      return { valid: true, action: 'updated', record: saved };
    }
  }

  const trackingId = validation.data.trackingId || await getNextTrackingId(AtmRecordModel);
  const created = new AtmRecordModel({
    ...validation.data,
    trackingId,
    status,
    collectedAt
  });
  const saved = await created.save();
  return { valid: true, action: 'created', record: saved };
}

/**
 * Performs two-way synchronization between MongoDB AtmRecord collection
 * and the linked Google Sheet.
 */
async function syncAtmWithGoogleSheet(AtmRecordModel, fetchImpl = fetch) {
  const { configured, rows } = await fetchRowsFromGoogleSheet(fetchImpl);
  if (!configured) {
    return {
      configured: false,
      message: 'GOOGLE_SHEET_WEBHOOK_URL is not configured in server/.env'
    };
  }

  const allMongoRecords = await AtmRecordModel.find();
  const mongoById = new Map(allMongoRecords.map((rec) => [String(rec._id), rec]));
  const seenMongoIds = new Set();

  let importedCount = 0;
  let updatedCount = 0;
  let deletedCount = 0;
  let skippedCount = 0;
  const rowsToBind = [];
  const recordsToPush = [];
  const rowsToDelete = [];

  for (const row of rows) {
    const rawId = String(row._id ?? row.recordId ?? '').trim();

    if (isDeleteMarker(row.status ?? row.custodyStatus)) {
      if (rawId && mongoose.Types.ObjectId.isValid(rawId)) {
        if (mongoById.has(rawId)) {
          await AtmRecordModel.findByIdAndDelete(rawId);
          deletedCount += 1;
        }
        seenMongoIds.add(rawId);
      }
      if (row.rowNumber || rawId) {
        rowsToDelete.push({ rowNumber: row.rowNumber, recordId: rawId });
      }
      continue;
    }

    const validation = normalizeAndValidateAtmPayload(row);

    if (!validation.valid) {
      skippedCount += 1;
      continue;
    }

    if (!rawId || !mongoose.Types.ObjectId.isValid(rawId) || !mongoById.has(rawId)) {
      const result = await upsertAtmRecordFromSheetRow(AtmRecordModel, row);
      if (result.valid) {
        importedCount += 1;
        seenMongoIds.add(String(result.record._id));
        if (row.rowNumber) {
          rowsToBind.push({
            rowNumber: row.rowNumber,
            record: serializeAtmForSheet(result.record)
          });
        }
      } else {
        skippedCount += 1;
      }
      continue;
    }

    seenMongoIds.add(rawId);
    const existing = mongoById.get(rawId);
    const sheetUpdatedAt = parseOptionalDate(row.updatedAt);
    const mongoUpdatedAt = existing.updatedAt ? new Date(existing.updatedAt) : new Date(0);

    // Update whichever side is newer (with 1s tolerance for round-trip timestamps)
    if (sheetUpdatedAt && sheetUpdatedAt.getTime() > mongoUpdatedAt.getTime() + 1000) {
      const result = await upsertAtmRecordFromSheetRow(AtmRecordModel, {
        ...row,
        _id: rawId
      });
      if (result.valid) {
        updatedCount += 1;
      }
    } else if (!sheetUpdatedAt || mongoUpdatedAt.getTime() > sheetUpdatedAt.getTime() + 1000) {
      recordsToPush.push(serializeAtmForSheet(existing));
    } else {
      // Timestamps match, but backfill mobileNumber/comments if one side was populated before the column existed
      const mongoMobile = String(existing.mobileNumber ?? '').trim();
      const sheetMobile = String(row.mobileNumber ?? '').trim();
      const mongoComments = String(existing.comments ?? '').trim();
      const sheetComments = String(row.comments ?? '').trim();

      if ((mongoMobile && !sheetMobile) || (mongoComments && !sheetComments)) {
        recordsToPush.push(serializeAtmForSheet(existing));
      } else if ((!mongoMobile && sheetMobile) || (!mongoComments && sheetComments)) {
        const result = await upsertAtmRecordFromSheetRow(AtmRecordModel, {
          ...row,
          _id: rawId
        });
        if (result.valid) {
          updatedCount += 1;
        }
      }
    }
  }

  // Push MongoDB records not yet present in the sheet
  for (const record of allMongoRecords) {
    const id = String(record._id);
    if (!seenMongoIds.has(id)) {
      recordsToPush.push(serializeAtmForSheet(record));
    }
  }

  if (rowsToBind.length > 0) {
    await postToGoogleSheet({ action: 'bind_ids', bindings: rowsToBind }, fetchImpl);
  }

  if (recordsToPush.length > 0) {
    await postToGoogleSheet({ action: 'bulk_upsert', records: recordsToPush }, fetchImpl);
  }

  if (rowsToDelete.length > 0) {
    await postToGoogleSheet({ action: 'delete_rows', rows: rowsToDelete }, fetchImpl);
  }

  return {
    configured: true,
    importedCount,
    updatedCount,
    deletedCount,
    pushedCount: recordsToPush.length,
    skippedCount
  };
}

/**
 * Validates and applies a batch of admin edits to existing ATM records,
 * then pushes all updated rows to Google Sheets in a single bulk_upsert call.
 */
async function bulkUpdateAtmAdminRecords(AtmRecordModel, updates = [], fetchImpl = fetch) {
  if (!Array.isArray(updates) || updates.length === 0) {
    return { valid: false, statusCode: 400, error: 'Provide at least one ATM record to update.' };
  }

  const prepared = [];
  for (let i = 0; i < updates.length; i++) {
    const item = updates[i] || {};
    const id = String(item._id ?? '').trim();
    if (!id || !mongoose.Types.ObjectId.isValid(id)) {
      return { valid: false, statusCode: 400, error: `Invalid record ID at row ${i + 1}.` };
    }

    const existing = await AtmRecordModel.findById(id);
    if (!existing) {
      return { valid: false, statusCode: 404, error: `ATM record ${id} was not found.` };
    }

    const validation = normalizeAndValidateAtmPayload({
      ...item,
      comments: item.comments !== undefined ? item.comments : existing.comments
    });
    if (!validation.valid) {
      return {
        valid: false,
        statusCode: 400,
        error: `${item.customerId || id}: ${validation.error}`
      };
    }

    if (!validation.data.trackingId) {
      return {
        valid: false,
        statusCode: 400,
        error: `${validation.data.customerId}: Tracking ID is required and must be numeric.`
      };
    }

    prepared.push({ existing, data: validation.data });
  }

  const savedRecords = [];
  for (const { existing, data } of prepared) {
    existing.trackingId = data.trackingId;
    existing.customerId = data.customerId;
    existing.customerName = data.customerName;
    existing.mobileNumber = data.mobileNumber;
    existing.fullAccountNumber = data.fullAccountNumber;
    existing.accountLast4 = data.accountLast4;
    if (data.productCode) {
      existing.productCode = data.productCode;
    }
    const saved = await existing.save();
    savedRecords.push(saved);
  }

  let sheetSynced = false;
  try {
    const sheetRes = await postToGoogleSheet(
      {
        action: 'bulk_upsert',
        records: savedRecords.map(serializeAtmForSheet)
      },
      fetchImpl
    );
    sheetSynced = !sheetRes?.skipped && !sheetRes?.error;
  } catch (error) {
    console.error('Google Sheet bulk update push error:', error.message);
  }

  return {
    valid: true,
    updatedCount: savedRecords.length,
    records: savedRecords,
    sheetSynced
  };
}

module.exports = {
  isDeleteMarker,
  parseSheetRowStatus,
  formatStatusLabel,
  serializeAtmForSheet,
  getSheetConfig,
  postToGoogleSheet,
  pushRecordToGoogleSheet,
  deleteRecordFromGoogleSheet,
  fetchRowsFromGoogleSheet,
  upsertAtmRecordFromSheetRow,
  syncAtmWithGoogleSheet,
  bulkUpdateAtmAdminRecords
};
