const test = require('node:test');
const assert = require('node:assert/strict');
const {
  expandAccountShorthand,
  normalizeMobileNumber,
  normalizeAndValidateAtmPayload,
  buildAtmSearchQuery,
  compareAtmByTrackingId,
  computeNextTrackingId
} = require('../utils/atmUtils');

test('normalizes customerId and customerName to uppercase and saves without productCode', () => {
  const result = normalizeAndValidateAtmPayload({
    customerId: '  ab12cd34 ',
    customerName: '  Rahul Sharma ',
    accountLast4: '6420',
    fullAccountNumber: '',
    trackingId: ' 35000 '
  });

  assert.equal(result.valid, true);
  assert.deepEqual(result.data, {
    customerId: 'AB12CD34',
    customerName: 'RAHUL SHARMA',
    accountLast4: '6420',
    fullAccountNumber: '',
    productCode: '',
    trackingId: '35000',
    mobileNumber: '',
    comments: ''
  });
});

test('saves full 14-digit account number, derives last 4 and productCode, and allows shared trackingId', () => {
  const bcCard = normalizeAndValidateAtmPayload({
    customerId: 'bob99',
    customerName: 'Anita Verma',
    fullAccountNumber: '07188100006420',
    trackingId: '35000'
  });

  const sbCard = normalizeAndValidateAtmPayload({
    customerId: 'bob100',
    customerName: 'Vikram Patel',
    accountLast4: '7711',
    productCode: '01',
    trackingId: '35000'
  });

  assert.equal(bcCard.valid, true);
  assert.equal(sbCard.valid, true);
  assert.equal(bcCard.data.trackingId, '35000');
  assert.equal(sbCard.data.trackingId, '35000');
  assert.deepEqual(bcCard.data, {
    customerId: 'BOB99',
    customerName: 'ANITA VERMA',
    accountLast4: '6420',
    fullAccountNumber: '07188100006420',
    productCode: '81',
    trackingId: '35000',
    mobileNumber: '',
    comments: ''
  });
});

test('allows optional account numbers and optional trackingId, while rejecting invalid formats', () => {
  const minimal = normalizeAndValidateAtmPayload({
    customerId: 'AB12',
    customerName: 'Minimal Customer'
  });
  assert.equal(minimal.valid, true);
  assert.deepEqual(minimal.data, {
    customerId: 'AB12',
    customerName: 'MINIMAL CUSTOMER',
    accountLast4: '',
    fullAccountNumber: '',
    productCode: '',
    trackingId: '',
    mobileNumber: '',
    comments: ''
  });

  assert.equal(
    normalizeAndValidateAtmPayload({
      customerId: 'AB-12',
      customerName: 'Test',
      accountLast4: '1234',
      trackingId: '35000'
    }).valid,
    false
  );

  assert.equal(
    normalizeAndValidateAtmPayload({
      customerId: 'AB12',
      customerName: 'Test',
      fullAccountNumber: '07188100006420',
      accountLast4: '9999',
      trackingId: '35000'
    }).valid,
    false
  );

  assert.equal(
    normalizeAndValidateAtmPayload({
      customerId: 'AB12',
      customerName: 'Test',
      accountLast4: '64',
      trackingId: '35000'
    }).valid,
    false
  );

  assert.equal(
    normalizeAndValidateAtmPayload({
      customerId: 'AB12',
      customerName: 'Test',
      accountLast4: '6420',
      productCode: '8',
      trackingId: '35000'
    }).valid,
    false
  );

  assert.equal(
    normalizeAndValidateAtmPayload({
      customerId: 'AB12',
      customerName: 'Test',
      accountLast4: '6420',
      trackingId: '10A'
    }).valid,
    false
  );
});

test('computeNextTrackingId returns highest numeric trackingId + 1', () => {
  assert.equal(computeNextTrackingId([]), '1');
  assert.equal(
    computeNextTrackingId([
      { trackingId: '999' },
      { trackingId: '40010' },
      { trackingId: '102' },
      { trackingId: '' }
    ]),
    '40011'
  );
});

test('buildAtmSearchQuery builds queries for all fields, customerId, customerName, account, and trackingId', () => {
  assert.deepEqual(buildAtmSearchQuery({ q: '', searchBy: 'all' }), {});

  const allQuery = buildAtmSearchQuery({ q: '35000', searchBy: 'all' });
  assert.equal(Array.isArray(allQuery.$or), true);
  assert.equal(allQuery.$or.length, 5);

  assert.deepEqual(buildAtmSearchQuery({ q: 'bob12', searchBy: 'customerId' }), {
    customerId: { $regex: 'BOB12', $options: 'i' }
  });

  assert.deepEqual(buildAtmSearchQuery({ q: 'Rahul (VIP)', searchBy: 'customerName' }), {
    customerName: { $regex: 'Rahul \\(VIP\\)', $options: 'i' }
  });

  assert.deepEqual(buildAtmSearchQuery({ q: '6420', searchBy: 'account' }), {
    $or: [
      { accountLast4: { $regex: '6420' } },
      { fullAccountNumber: { $regex: '6420' } }
    ]
  });

  assert.deepEqual(buildAtmSearchQuery({ q: '35000', searchBy: 'trackingId' }), {
    trackingId: { $regex: '35000' }
  });
});

test('compareAtmByTrackingId sorts numerically by trackingId and groups by productCode', () => {
  const items = [
    { trackingId: '35000', productCode: '81' },
    { trackingId: '12', productCode: '01' },
    { trackingId: '', productCode: '81' },
    { trackingId: '35000', productCode: '01' },
    { trackingId: '2', productCode: '81' }
  ];

  items.sort(compareAtmByTrackingId);
  assert.deepEqual(items, [
    { trackingId: '2', productCode: '81' },
    { trackingId: '12', productCode: '01' },
    { trackingId: '35000', productCode: '01' },
    { trackingId: '35000', productCode: '81' },
    { trackingId: '', productCode: '81' }
  ]);
});

test('expandAccountShorthand converts PP/XXXX patterns to 14-digit 0718 accounts', () => {
  assert.equal(expandAccountShorthand('81/565'), '07188100000565');
  assert.equal(expandAccountShorthand('01/6785'), '07180100006785');
  assert.equal(expandAccountShorthand('81/874'), '07188100000874');
  assert.equal(expandAccountShorthand('07188100006420'), '07188100006420');
  assert.equal(expandAccountShorthand(''), '');
  assert.equal(expandAccountShorthand('81/'), null);

  const normalized = normalizeAndValidateAtmPayload({
    customerId: 'bob12',
    customerName: 'Test User',
    fullAccountNumber: '81/565',
    trackingId: '35000'
  });
  assert.equal(normalized.valid, true);
  assert.equal(normalized.data.fullAccountNumber, '07188100000565');
  assert.equal(normalized.data.accountLast4, '0565');
  assert.equal(normalized.data.productCode, '81');
});

test('normalizeMobileNumber handles optional +91 mobile numbers', () => {
  assert.equal(normalizeMobileNumber(''), '');
  assert.equal(normalizeMobileNumber('+91'), '');
  assert.equal(normalizeMobileNumber('9876543210'), '+919876543210');
  assert.equal(normalizeMobileNumber('+91 98765-43210'), '+919876543210');
  assert.equal(normalizeMobileNumber('919876543210'), '+919876543210');
  assert.equal(normalizeMobileNumber('12345'), null);

  const validEntry = normalizeAndValidateAtmPayload({
    customerId: 'bob12',
    customerName: 'Test User',
    accountLast4: '6420',
    trackingId: '35000',
    mobileNumber: '9876543210'
  });
  assert.equal(validEntry.valid, true);
  assert.equal(validEntry.data.mobileNumber, '+919876543210');

  const invalidEntry = normalizeAndValidateAtmPayload({
    customerId: 'bob12',
    customerName: 'Test User',
    accountLast4: '6420',
    trackingId: '35000',
    mobileNumber: '12345'
  });
  assert.equal(invalidEntry.valid, false);
});
