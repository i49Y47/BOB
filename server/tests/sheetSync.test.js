const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const {
  parseSheetRowStatus,
  serializeAtmForSheet,
  syncAtmWithGoogleSheet,
  bulkUpdateAtmAdminRecords
} = require('../utils/sheetSync');

function createMockAtmModel(initialDocs = []) {
  const store = initialDocs.map((doc) => {
    const record = {
      ...doc,
      _id: doc._id || new mongoose.Types.ObjectId(),
      updatedAt: doc.updatedAt || new Date('2026-12-01T10:00:00.000Z')
    };
    record.save = async function save() {
      this.updatedAt = new Date();
      if (!store.includes(this)) {
        store.push(this);
      }
      return this;
    };
    return record;
  });

  function MockAtmRecord(data) {
    Object.assign(this, data);
    this._id = new mongoose.Types.ObjectId();
    this.updatedAt = new Date('2026-12-04T00:00:00.000Z');
  }

  MockAtmRecord.prototype.save = async function save() {
    store.push(this);
    return this;
  };

  MockAtmRecord.find = async () => store;
  MockAtmRecord.findById = async (id) => store.find((item) => String(item._id) === String(id)) || null;
  MockAtmRecord.findByIdAndDelete = async (id) => {
    const idx = store.findIndex((item) => String(item._id) === String(id));
    if (idx === -1) return null;
    const [removed] = store.splice(idx, 1);
    return removed;
  };
  MockAtmRecord._store = store;
  return MockAtmRecord;
}

test('parseSheetRowStatus and serializeAtmForSheet map custody status cleanly', () => {
  assert.equal(parseSheetRowStatus('Collected by Customer'), 'collected');
  assert.equal(parseSheetRowStatus('collected'), 'collected');
  assert.equal(parseSheetRowStatus('In Custody'), 'in_custody');
  assert.equal(parseSheetRowStatus(''), 'in_custody');

  const serialized = serializeAtmForSheet({
    _id: '675000000000000000000001',
    trackingId: '35000',
    customerId: 'BOB123',
    customerName: 'RAHUL SHARMA',
    fullAccountNumber: '07188100006420',
    accountLast4: '6420',
    mobileNumber: '+919876543210',
    comments: 'Handed over with ID proof',
    status: 'collected',
    collectedAt: new Date('2026-12-03T12:00:00.000Z'),
    updatedAt: new Date('2026-12-03T12:00:00.000Z')
  });

  assert.equal(serialized.statusLabel, 'Collected by Customer');
  assert.equal(serialized.trackingId, '35000');
  assert.equal(serialized.accountLast4, '6420');
  assert.equal(serialized.mobileNumber, '+919876543210');
  assert.equal(serialized.comments, 'Handed over with ID proof');
});

test('syncAtmWithGoogleSheet imports new sheet rows, updates newer edits, and pushes missing mongo records', async () => {
  const prevUrl = process.env.GOOGLE_SHEET_WEBHOOK_URL;
  process.env.GOOGLE_SHEET_WEBHOOK_URL = 'https://script.google.com/macros/s/test/exec';

  try {
    const existingMongoId = new mongoose.Types.ObjectId();
    const mongoOnlyId = new mongoose.Types.ObjectId();

    const MockModel = createMockAtmModel([
      {
        _id: existingMongoId,
        trackingId: '35000',
        customerId: 'BOB100',
        customerName: 'OLD NAME',
        fullAccountNumber: '',
        accountLast4: '1111',
        status: 'in_custody',
        updatedAt: new Date('2026-12-01T10:00:00.000Z')
      },
      {
        _id: mongoOnlyId,
        trackingId: '35002',
        customerId: 'BOB200',
        customerName: 'MONGO ONLY',
        fullAccountNumber: '07188100002222',
        accountLast4: '2222',
        status: 'in_custody',
        updatedAt: new Date('2026-12-02T10:00:00.000Z')
      }
    ]);

    const postedPayloads = [];
    const mockFetch = async (url, options = {}) => {
      if ((options.method || 'GET') === 'GET') {
        return {
          ok: true,
          headers: { get: () => 'application/json' },
          json: async () => ({
            ok: true,
            rows: [
              // New row typed in Google Sheet (no _id yet)
              {
                rowNumber: 2,
                _id: '',
                trackingId: '35001',
                customerId: 'bob300',
                customerName: 'sheet user',
                fullAccountNumber: '',
                accountLast4: '3333',
                status: 'In Custody'
              },
              // Edited row in Google Sheet with newer updatedAt
              {
                rowNumber: 3,
                _id: String(existingMongoId),
                trackingId: '35000',
                customerId: 'BOB100',
                customerName: 'UPDATED IN SHEET',
                fullAccountNumber: '',
                accountLast4: '1111',
                status: 'Collected by Customer',
                collectedAt: '2026-12-03T15:00:00.000Z',
                updatedAt: '2026-12-03T15:00:00.000Z'
              },
              // Incomplete row still being typed
              {
                rowNumber: 4,
                _id: '',
                trackingId: '35009',
                customerId: '',
                customerName: ''
              }
            ]
          })
        };
      }

      postedPayloads.push(JSON.parse(options.body));
      return {
        ok: true,
        headers: { get: () => 'application/json' },
        json: async () => ({ ok: true })
      };
    };

    const summary = await syncAtmWithGoogleSheet(MockModel, mockFetch);

    assert.deepEqual(summary, {
      configured: true,
      importedCount: 1,
      updatedCount: 1,
      deletedCount: 0,
      pushedCount: 1,
      skippedCount: 1
    });

    assert.equal(MockModel._store.length, 3);
    const updatedDoc = await MockModel.findById(existingMongoId);
    assert.equal(updatedDoc.customerName, 'UPDATED IN SHEET');
    assert.equal(updatedDoc.status, 'collected');

    const importedDoc = MockModel._store.find((item) => item.customerId === 'BOB300');
    assert.ok(importedDoc);
    assert.equal(importedDoc.customerName, 'SHEET USER');

    assert.equal(postedPayloads.length, 2);
    assert.equal(postedPayloads[0].action, 'bind_ids');
    assert.equal(postedPayloads[0].bindings[0].rowNumber, 2);
    assert.equal(postedPayloads[1].action, 'bulk_upsert');
    assert.equal(postedPayloads[1].records[0]._id, String(mongoOnlyId));
  } finally {
    if (prevUrl === undefined) {
      delete process.env.GOOGLE_SHEET_WEBHOOK_URL;
    } else {
      process.env.GOOGLE_SHEET_WEBHOOK_URL = prevUrl;
    }
  }
});

test('syncAtmWithGoogleSheet deletes records marked DELETE in sheet from MongoDB and removes sheet row', async () => {
  const prevUrl = process.env.GOOGLE_SHEET_WEBHOOK_URL;
  process.env.GOOGLE_SHEET_WEBHOOK_URL = 'https://script.google.com/macros/s/test/exec';

  try {
    const deleteId = new mongoose.Types.ObjectId();
    const MockModel = createMockAtmModel([
      {
        _id: deleteId,
        trackingId: '35000',
        customerId: 'BOB999',
        customerName: 'WRONG ENTRY',
        accountLast4: '1234',
        status: 'in_custody'
      }
    ]);

    const postedPayloads = [];
    const mockFetch = async (url, options = {}) => {
      if ((options.method || 'GET') === 'GET') {
        return {
          ok: true,
          headers: { get: () => 'application/json' },
          json: async () => ({
            ok: true,
            rows: [
              {
                rowNumber: 2,
                _id: String(deleteId),
                trackingId: '35000',
                customerId: 'BOB999',
                customerName: 'WRONG ENTRY',
                accountLast4: '1234',
                status: 'DELETE'
              }
            ]
          })
        };
      }

      postedPayloads.push(JSON.parse(options.body));
      return {
        ok: true,
        headers: { get: () => 'application/json' },
        json: async () => ({ ok: true })
      };
    };

    const summary = await syncAtmWithGoogleSheet(MockModel, mockFetch);

    assert.deepEqual(summary, {
      configured: true,
      importedCount: 0,
      updatedCount: 0,
      deletedCount: 1,
      pushedCount: 0,
      skippedCount: 0
    });
    assert.equal(MockModel._store.length, 0);
    assert.equal(postedPayloads.length, 1);
    assert.equal(postedPayloads[0].action, 'delete_rows');
    assert.equal(postedPayloads[0].rows[0].recordId, String(deleteId));
  } finally {
    if (prevUrl === undefined) {
      delete process.env.GOOGLE_SHEET_WEBHOOK_URL;
    } else {
      process.env.GOOGLE_SHEET_WEBHOOK_URL = prevUrl;
    }
  }
});

test('syncAtmWithGoogleSheet backfills mobileNumber in both directions even when updatedAt matches', async () => {
  const prevUrl = process.env.GOOGLE_SHEET_WEBHOOK_URL;
  process.env.GOOGLE_SHEET_WEBHOOK_URL = 'https://script.google.com/macros/s/test/exec';

  try {
    const pushMobileId = new mongoose.Types.ObjectId();
    const pullMobileId = new mongoose.Types.ObjectId();
    const sameTs = '2026-12-04T12:00:00.000Z';

    const MockModel = createMockAtmModel([
      {
        _id: pushMobileId,
        trackingId: '35001',
        customerId: 'BOB101',
        customerName: 'MONGO HAS MOBILE',
        accountLast4: '1111',
        mobileNumber: '+919876543210',
        status: 'in_custody',
        updatedAt: new Date(sameTs)
      },
      {
        _id: pullMobileId,
        trackingId: '35002',
        customerId: 'BOB102',
        customerName: 'SHEET HAS MOBILE',
        accountLast4: '2222',
        mobileNumber: '',
        status: 'in_custody',
        updatedAt: new Date(sameTs)
      }
    ]);

    const postedPayloads = [];
    const mockFetch = async (url, options = {}) => {
      if ((options.method || 'GET') === 'GET') {
        return {
          ok: true,
          headers: { get: () => 'application/json' },
          json: async () => ({
            ok: true,
            rows: [
              {
                rowNumber: 2,
                _id: String(pushMobileId),
                trackingId: '35001',
                customerId: 'BOB101',
                customerName: 'MONGO HAS MOBILE',
                accountLast4: '1111',
                mobileNumber: '',
                status: 'In Custody',
                updatedAt: sameTs
              },
              {
                rowNumber: 3,
                _id: String(pullMobileId),
                trackingId: '35002',
                customerId: 'BOB102',
                customerName: 'SHEET HAS MOBILE',
                accountLast4: '2222',
                mobileNumber: '9123456789',
                status: 'In Custody',
                updatedAt: sameTs
              }
            ]
          })
        };
      }

      postedPayloads.push(JSON.parse(options.body));
      return {
        ok: true,
        headers: { get: () => 'application/json' },
        json: async () => ({ ok: true })
      };
    };

    const summary = await syncAtmWithGoogleSheet(MockModel, mockFetch);

    assert.deepEqual(summary, {
      configured: true,
      importedCount: 0,
      updatedCount: 1,
      deletedCount: 0,
      pushedCount: 1,
      skippedCount: 0
    });

    const updatedMongo = await MockModel.findById(pullMobileId);
    assert.equal(updatedMongo.mobileNumber, '+919123456789');

    assert.equal(postedPayloads.length, 1);
    assert.equal(postedPayloads[0].action, 'bulk_upsert');
    assert.equal(postedPayloads[0].records[0]._id, String(pushMobileId));
    assert.equal(postedPayloads[0].records[0].mobileNumber, '+919876543210');
  } finally {
    if (prevUrl === undefined) {
      delete process.env.GOOGLE_SHEET_WEBHOOK_URL;
    } else {
      process.env.GOOGLE_SHEET_WEBHOOK_URL = prevUrl;
    }
  }
});

test('bulkUpdateAtmAdminRecords updates multiple records, expands shorthand, preserves comments, and syncs to sheet', async () => {
  const prevUrl = process.env.GOOGLE_SHEET_WEBHOOK_URL;
  process.env.GOOGLE_SHEET_WEBHOOK_URL = 'https://script.google.com/macros/s/test/exec';

  try {
    const id1 = new mongoose.Types.ObjectId();
    const id2 = new mongoose.Types.ObjectId();
    const MockModel = createMockAtmModel([
      {
        _id: id1,
        trackingId: '40010',
        customerId: 'BOB101',
        customerName: 'FIRST USER',
        mobileNumber: '',
        fullAccountNumber: '',
        accountLast4: '',
        comments: 'Keep this comment',
        status: 'in_custody'
      },
      {
        _id: id2,
        trackingId: '40011',
        customerId: 'BOB102',
        customerName: 'SECOND USER',
        mobileNumber: '',
        fullAccountNumber: '',
        accountLast4: '',
        status: 'collected'
      }
    ]);

    const postedPayloads = [];
    const mockFetch = async (_url, options = {}) => {
      postedPayloads.push(JSON.parse(options.body));
      return {
        ok: true,
        headers: { get: () => 'application/json' },
        json: async () => ({ ok: true })
      };
    };

    const badResult = await bulkUpdateAtmAdminRecords(
      MockModel,
      [{ _id: String(id1), trackingId: '40010', customerId: 'BOB101', customerName: 'FIRST USER', mobileNumber: '123' }],
      mockFetch
    );
    assert.equal(badResult.valid, false);
    assert.equal(badResult.statusCode, 400);

    const result = await bulkUpdateAtmAdminRecords(
      MockModel,
      [
        {
          _id: String(id1),
          trackingId: '40010',
          customerId: 'bob101',
          customerName: 'first user',
          mobileNumber: '9876543210',
          fullAccountNumber: '81/565'
        },
        {
          _id: String(id2),
          trackingId: '40012',
          customerId: 'BOB102',
          customerName: 'SECOND USER',
          mobileNumber: '+919123456789',
          accountLast4: '6785'
        }
      ],
      mockFetch
    );

    assert.equal(result.valid, true);
    assert.equal(result.updatedCount, 2);
    assert.equal(result.sheetSynced, true);

    const doc1 = await MockModel.findById(id1);
    assert.equal(doc1.mobileNumber, '+919876543210');
    assert.equal(doc1.fullAccountNumber, '07188100000565');
    assert.equal(doc1.accountLast4, '0565');
    assert.equal(doc1.comments, 'Keep this comment');

    const doc2 = await MockModel.findById(id2);
    assert.equal(doc2.trackingId, '40012');
    assert.equal(doc2.mobileNumber, '+919123456789');
    assert.equal(doc2.accountLast4, '6785');
    assert.equal(doc2.status, 'collected');

    assert.equal(postedPayloads.length, 1);
    assert.equal(postedPayloads[0].action, 'bulk_upsert');
    assert.equal(postedPayloads[0].records.length, 2);
  } finally {
    if (prevUrl === undefined) {
      delete process.env.GOOGLE_SHEET_WEBHOOK_URL;
    } else {
      process.env.GOOGLE_SHEET_WEBHOOK_URL = prevUrl;
    }
  }
});
