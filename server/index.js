const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const dotenv = require('dotenv');
const Record = require('./models/Record');
const AtmRecord = require('./models/AtmRecord');
const {
  normalizeAndValidateAtmPayload,
  buildAtmSearchQuery,
  compareAtmByTrackingId,
  getNextTrackingId
} = require('./utils/atmUtils');
const {
  getSheetConfig,
  pushRecordToGoogleSheet,
  deleteRecordFromGoogleSheet,
  upsertAtmRecordFromSheetRow,
  syncAtmWithGoogleSheet,
  bulkUpdateAtmAdminRecords,
  serializeAtmForSheet
} = require('./utils/sheetSync');

dotenv.config();

const app = express();
const PORT = process.env.PORT || 5050;
const ADMIN_PANEL_PASSWORD = process.env.ADMIN_PANEL_PASSWORD || 'Lakhim@123';

function requireAdminPassword(req, res, next) {
  const provided = String(
    req.headers['x-admin-password'] ?? req.body?.password ?? ''
  );
  if (provided !== ADMIN_PANEL_PASSWORD) {
    return res.status(401).json({ error: 'Invalid admin password' });
  }
  return next();
}

app.use(cors());
app.use(express.json());

// Connect to MongoDB
mongoose.connect(process.env.MONGO_URI || 'mongodb://localhost:27017/bob-records')
  .then(() => {
    console.log('MongoDB connected');
    if (getSheetConfig().webhookUrl) {
      runGuardedSheetSync().catch((err) => {
        console.error('Initial Google Sheet sync error:', err.message);
      });
    }
  })
  .catch(err => console.error('MongoDB connection error:', err));

// Health check routes (useful for Render / uptime checks)
app.get('/', (req, res) => {
  res.json({
    ok: true,
    service: 'BOB Record Room Manager API',
    dbConnected: mongoose.connection.readyState === 1
  });
});

app.get('/health', (req, res) => {
  res.json({
    ok: true,
    dbConnected: mongoose.connection.readyState === 1
  });
});

// API Routes

// Search records by account number
app.get('/api/records/search', async (req, res) => {
  try {
    const { accountNumber, moduleType } = req.query;
    
    let query = {};
    if (moduleType) {
      query.moduleType =
        moduleType === 'SB Module'
          ? { $in: ['SB Module', 'SB Account Openings'] }
          : moduleType;
    }

    if (!accountNumber) {
      // Empty search - return all modules sorted
      const records = await Record.find(query).sort({ rackId: 1, shelfId: 1, fileTag: 1 });
      const formattedRecords = records.map(r => ({
        rackId: r.rackId,
        shelfId: r.shelfId,
        fileTag: r.fileTag,
        position: r.position,
        totalAccounts: r.accountNumbers ? r.accountNumbers.length : 0
      }));
      return res.json({ type: 'all', data: formattedRecords });
    }

    query.accountNumbers = { $regex: '^' + accountNumber };
    const records = await Record.find(query).sort({ rackId: 1, shelfId: 1, fileTag: 1 });

    if (records.length === 0) {
      return res.status(404).json({ error: 'Record not found for this account number' });
    }

    let matchedResults = [];
    let exactMatchRecord = null;
    let exactMatchFound = false;

    records.forEach(record => {
      const matchingAccs = record.accountNumbers.filter(acc => acc.startsWith(accountNumber));
      matchingAccs.forEach(acc => {
        matchedResults.push({
          rackId: record.rackId,
          shelfId: record.shelfId,
          fileTag: record.fileTag,
          position: record.position,
          accountNumber: acc
        });
        if (acc === accountNumber) {
          exactMatchFound = true;
          exactMatchRecord = record;
        }
      });
    });

    if (exactMatchFound && matchedResults.length === 1) {
      return res.json({ type: 'exact', data: exactMatchRecord });
    }

    return res.json({ type: 'partial', data: matchedResults });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Add a new record
app.post('/api/records', async (req, res) => {
  try {
    const {
      moduleType,
      rackId,
      shelfId,
      position,
      fileTag,
      accountNumbers,
      action = 'check'
    } = req.body;

    // Check for existing document with same file tag location
    const existingRecord = await Record.findOne({ moduleType, rackId, shelfId, fileTag });

    if (existingRecord) {
      if (action === 'check') {
        return res.status(409).json({ exists: true, message: 'File tag already exists at this location.' });
      }
      
      if (action === 'append') {
        existingRecord.accountNumbers = Array.from(new Set([...existingRecord.accountNumbers, ...accountNumbers]));
        existingRecord.position = position;
        const savedRecord = await existingRecord.save();
        return res.status(200).json(savedRecord);
      }

      if (action === 'overwrite') {
        existingRecord.accountNumbers = accountNumbers;
        existingRecord.position = position;
        const savedRecord = await existingRecord.save();
        return res.status(200).json(savedRecord);
      }
    }

    // If no existing record or it's a completely new file
    const newRecord = new Record({
      moduleType,
      rackId,
      shelfId,
      position,
      fileTag,
      accountNumbers
    });

    const savedRecord = await newRecord.save();
    res.status(201).json(savedRecord);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Get all records (for debugging/admin)
app.get('/api/records', async (req, res) => {
  try {
    const records = await Record.find().sort({ createdAt: -1 });
    res.json(records);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Search ATM records by Customer ID, Customer Name, or Account Number (last 4 / full 14 digits)
app.get('/api/atm/search', async (req, res) => {
  try {
    const q = req.query.q ?? req.query.query ?? '';
    const searchBy = req.query.searchBy || 'all';
    const trimmed = String(q).trim();

    const mongoQuery = buildAtmSearchQuery({ q: trimmed, searchBy });
    const records = await AtmRecord.find(mongoQuery).select('-mobileNumber').sort({ createdAt: -1 });
    records.sort(compareAtmByTrackingId);

    if (trimmed && records.length === 0) {
      return res.status(404).json({ error: 'No matching ATM records found' });
    }

    return res.json({ type: 'atm', data: records });
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
});

// Get next auto-generated Tracking ID (highest existing + 1)
app.get('/api/atm/next-tracking-id', async (req, res) => {
  try {
    const nextTrackingId = await getNextTrackingId(AtmRecord);
    return res.json({ nextTrackingId });
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
});

// Add a new ATM entry (checks for existing customerId unless action === 'add')
app.post('/api/atm', async (req, res) => {
  try {
    const validation = normalizeAndValidateAtmPayload(req.body);
    if (!validation.valid) {
      return res.status(400).json({ error: validation.error });
    }

    const atmData = {
      ...validation.data,
      trackingId: validation.data.trackingId || await getNextTrackingId(AtmRecord)
    };

    const forceAdd = req.body?.action === 'add' || req.body?.force === true;
    if (!forceAdd) {
      const existingRecords = await AtmRecord.find({
        customerId: atmData.customerId
      }).select('-mobileNumber').sort({ createdAt: -1 });

      if (existingRecords.length > 0) {
        return res.status(409).json({
          exists: true,
          message: `Customer ID ${atmData.customerId} already exists.`,
          existingRecords,
          newRecord: atmData
        });
      }
    }

    const newAtmRecord = new AtmRecord(atmData);
    const savedRecord = await newAtmRecord.save();
    const sheetResult = await pushRecordToGoogleSheet('upsert', savedRecord);
    return res.status(201).json({
      ...savedRecord.toObject(),
      sheetSynced: !sheetResult?.error && !sheetResult?.skipped
    });
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
});

// Get all ATM records (without mobileNumber for privacy)
app.get('/api/atm', async (req, res) => {
  try {
    const records = await AtmRecord.find().select('-mobileNumber').sort({ createdAt: -1 });
    records.sort(compareAtmByTrackingId);
    return res.json(records);
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
});

// Admin Panel: fetch all ATM records (including mobile numbers) after password verification
app.get('/api/atm/admin/records', requireAdminPassword, async (req, res) => {
  try {
    const records = await AtmRecord.find().sort({ createdAt: -1 });
    records.sort(compareAtmByTrackingId);
    return res.json({ records });
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
});

// Admin Panel: bulk update edited ATM records and sync to Google Sheets
app.patch('/api/atm/admin/bulk', requireAdminPassword, async (req, res) => {
  try {
    const result = await bulkUpdateAtmAdminRecords(AtmRecord, req.body?.records);
    if (!result.valid) {
      return res.status(result.statusCode || 400).json({ error: result.error });
    }
    return res.json({
      ok: true,
      updatedCount: result.updatedCount,
      records: result.records,
      sheetSynced: result.sheetSynced
    });
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
});

// Mark an ATM entry as collected by customer (no longer in branch custody)
app.patch('/api/atm/:id/collect', async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ error: 'Invalid ATM record ID' });
    }

    const record = await AtmRecord.findById(id);
    if (!record) {
      return res.status(404).json({ error: 'ATM record not found' });
    }

    if (record.status !== 'collected') {
      record.status = 'collected';
      record.collectedAt = new Date();
      await record.save();
    }

    await pushRecordToGoogleSheet('upsert', record);
    const sanitized = record.toObject();
    delete sanitized.mobileNumber;
    return res.json(sanitized);
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
});

// Delete an ATM entry from both MongoDB and Google Sheets
app.delete('/api/atm/:id', async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ error: 'Invalid ATM record ID' });
    }

    const deleted = await AtmRecord.findByIdAndDelete(id);
    if (!deleted) {
      return res.status(404).json({ error: 'ATM record not found' });
    }

    await deleteRecordFromGoogleSheet(id);
    return res.json({ ok: true, deletedId: id });
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
});

// Check Google Sheet sync configuration status
app.get('/api/atm/sheet-status', (req, res) => {
  const { webhookUrl } = getSheetConfig();
  const rawInterval = Number(process.env.SHEET_SYNC_INTERVAL_MS ?? 30000);
  const intervalMs = Number.isFinite(rawInterval) && rawInterval > 0 ? rawInterval : 0;
  return res.json({
    configured: Boolean(webhookUrl),
    autoSyncIntervalMs: webhookUrl ? intervalMs : 0
  });
});

// Webhook called by Google Apps Script when a row is added/edited in Google Sheets
app.post('/api/atm/sheet-sync', async (req, res) => {
  try {
    const { secret } = getSheetConfig();
    const providedSecret = String(
      req.headers['x-sheet-secret'] ?? req.body?.secret ?? ''
    ).trim();

    if (secret && providedSecret !== secret) {
      return res.status(401).json({ error: 'Invalid sheet sync secret' });
    }

    const rowPayload = req.body?.record || req.body;
    const result = await upsertAtmRecordFromSheetRow(AtmRecord, rowPayload);
    if (!result.valid) {
      return res.status(400).json({ error: result.error });
    }

    if (result.action === 'deleted') {
      return res.json({
        ok: true,
        action: 'deleted',
        deletedId: result.recordId
      });
    }

    return res.json({
      ok: true,
      action: result.action,
      record: serializeAtmForSheet(result.record)
    });
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
});

// Webhook called by Google Apps Script to delete a row's record from MongoDB
app.post('/api/atm/sheet-delete', async (req, res) => {
  try {
    const { secret } = getSheetConfig();
    const providedSecret = String(
      req.headers['x-sheet-secret'] ?? req.body?.secret ?? ''
    ).trim();

    if (secret && providedSecret !== secret) {
      return res.status(401).json({ error: 'Invalid sheet sync secret' });
    }

    const recordId = String(req.body?.recordId ?? req.body?._id ?? '').trim();
    if (recordId && mongoose.Types.ObjectId.isValid(recordId)) {
      await AtmRecord.findByIdAndDelete(recordId);
    }

    return res.json({ ok: true, deletedId: recordId });
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
});

let isSheetSyncRunning = false;

async function runGuardedSheetSync() {
  if (isSheetSyncRunning) {
    return { busy: true };
  }
  isSheetSyncRunning = true;
  try {
    return await syncAtmWithGoogleSheet(AtmRecord);
  } finally {
    isSheetSyncRunning = false;
  }
}

// Manual or scheduled two-way sync between MongoDB and Google Sheets
app.post('/api/atm/sync-from-sheet', async (req, res) => {
  try {
    const summary = await runGuardedSheetSync();
    if (summary.busy) {
      return res.status(409).json({ error: 'Sync already in progress, please retry shortly.' });
    }
    if (!summary.configured) {
      return res.status(400).json({
        error: summary.message || 'Google Sheet webhook URL is not configured.'
      });
    }
    return res.json(summary);
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
});

app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);

  const { webhookUrl } = getSheetConfig();
  const rawInterval = Number(process.env.SHEET_SYNC_INTERVAL_MS ?? 30000);
  if (webhookUrl && Number.isFinite(rawInterval) && rawInterval > 0) {
    setInterval(() => {
      if (mongoose.connection.readyState === 1) {
        runGuardedSheetSync().catch((err) => {
          console.error('Scheduled Google Sheet sync error:', err.message);
        });
      }
    }, rawInterval);
    console.log(`Google Sheet auto-sync enabled (every ${rawInterval / 1000}s)`);
  }
});
