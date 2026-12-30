const DEFAULT_SOL_ID = '0718';

/**
 * Expands a 14-digit account number or PP/XXXX shorthand into 14 digits.
 * Returns '' for empty input, 14-digit string when valid, or null when invalid.
 */
function expandAccountShorthand(rawValue) {
  const trimmed = String(rawValue ?? '').trim();
  if (!trimmed) {
    return '';
  }
  if (/^\d{14}$/.test(trimmed)) {
    return trimmed;
  }
  const match = /^(\d{1,2})\/(\d{1,8})$/.exec(trimmed);
  if (!match) {
    return null;
  }
  return `${DEFAULT_SOL_ID}${match[1].padStart(2, '0')}${match[2].padStart(8, '0')}`;
}

/**
 * Normalizes an optional mobile number with +91 prefix.
 * Returns '' when empty, '+91XXXXXXXXXX' when valid, or null when invalid.
 */
function normalizeMobileNumber(rawValue) {
  const trimmed = String(rawValue ?? '').trim();
  if (!trimmed || trimmed === '+91') {
    return '';
  }

  const compact = trimmed.replace(/[\s()-]/g, '');
  if (/^\+91\d{10}$/.test(compact)) {
    return compact;
  }
  if (/^91\d{10}$/.test(compact)) {
    return `+${compact}`;
  }
  if (/^\d{10}$/.test(compact)) {
    return `+91${compact}`;
  }

  return null;
}

/**
 * Escapes special regular expression characters in user-provided search text.
 */
function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Normalizes and validates an incoming ATM entry payload.
 * Supports saving last 4 digits, a 14-digit full account number, or both.
 */
function normalizeAndValidateAtmPayload(body = {}) {
  const customerId = String(body.customerId ?? '').trim().toUpperCase();
  const customerName = String(body.customerName ?? '').trim().toUpperCase();
  const rawFullAccount = String(body.fullAccountNumber ?? '').trim();
  const expandedFullAccount = expandAccountShorthand(rawFullAccount);
  let accountLast4 = String(body.accountLast4 ?? '').trim();
  let productCode = String(body.productCode ?? '').trim();
  const trackingId = String(body.trackingId ?? '').trim();
  const mobileNumber = normalizeMobileNumber(body.mobileNumber);
  const comments = String(body.comments ?? '').trim();

  if (!customerId || !/^[A-Z0-9]+$/.test(customerId)) {
    return {
      valid: false,
      error: 'Customer ID is required and must be alphanumeric.'
    };
  }

  if (!customerName) {
    return {
      valid: false,
      error: 'Customer name is required.'
    };
  }

  if (expandedFullAccount === null) {
    return {
      valid: false,
      error: 'Full account number must be 14 digits or PP/XXXX shorthand (e.g. 81/565).'
    };
  }

  const fullAccountNumber = expandedFullAccount;

  if (fullAccountNumber) {
    const derivedLast4 = fullAccountNumber.slice(-4);
    if (!accountLast4) {
      accountLast4 = derivedLast4;
    } else if (!/^\d{4}$/.test(accountLast4)) {
      return {
        valid: false,
        error: 'Last 4 digits of account number must be exactly 4 digits.'
      };
    } else if (accountLast4 !== derivedLast4) {
      return {
        valid: false,
        error: 'Last 4 digits must match the end of the 14-digit account number.'
      };
    }
  } else if (accountLast4 && !/^\d{4}$/.test(accountLast4)) {
    return {
      valid: false,
      error: 'Last 4 digits of account number must be exactly 4 digits.'
    };
  }

  if (!productCode && fullAccountNumber) {
    productCode = fullAccountNumber.slice(4, 6);
  }

  if (productCode && !/^\d{2}$/.test(productCode)) {
    return {
      valid: false,
      error: 'Type of account (product code) must be a 2-digit number.'
    };
  }

  if (trackingId && !/^\d+$/.test(trackingId)) {
    return {
      valid: false,
      error: 'Tracking ID must be numeric.'
    };
  }

  if (mobileNumber === null) {
    return {
      valid: false,
      error: 'Mobile number must be 10 digits with +91 prefix (e.g. +919876543210).'
    };
  }

  return {
    valid: true,
    data: {
      customerId,
      customerName,
      accountLast4,
      fullAccountNumber,
      productCode,
      trackingId,
      mobileNumber,
      comments
    }
  };
}

/**
 * Builds a MongoDB filter for searching ATM records by Customer ID,
 * Customer Name, or Account Number (last 4 digits or full 14 digits).
 */
function buildAtmSearchQuery({ q = '', searchBy = 'all' } = {}) {
  const term = String(q ?? '').trim();
  if (!term) {
    return {};
  }

  const escaped = escapeRegex(term);
  const upperEscaped = escapeRegex(term.toUpperCase());

  if (searchBy === 'customerId') {
    return { customerId: { $regex: upperEscaped, $options: 'i' } };
  }

  if (searchBy === 'customerName') {
    return { customerName: { $regex: escaped, $options: 'i' } };
  }

  if (searchBy === 'account') {
    return {
      $or: [
        { accountLast4: { $regex: escaped } },
        { fullAccountNumber: { $regex: escaped } }
      ]
    };
  }

  if (searchBy === 'trackingId') {
    return { trackingId: { $regex: escaped } };
  }

  return {
    $or: [
      { customerId: { $regex: upperEscaped, $options: 'i' } },
      { customerName: { $regex: escaped, $options: 'i' } },
      { accountLast4: { $regex: escaped } },
      { fullAccountNumber: { $regex: escaped } },
      { trackingId: { $regex: escaped } }
    ]
  };
}

/**
 * Comparator to sort ATM records numerically by Tracking ID (ascending),
 * grouping shared tracking IDs cleanly by product code.
 */
function compareAtmByTrackingId(a, b) {
  const rawA = String(a?.trackingId ?? '').trim();
  const rawB = String(b?.trackingId ?? '').trim();
  if (!rawA && !rawB) return 0;
  if (!rawA) return 1;
  if (!rawB) return -1;

  const numDiff = Number(rawA) - Number(rawB);
  if (numDiff !== 0) return numDiff;

  return String(a?.productCode ?? '').localeCompare(String(b?.productCode ?? ''));
}

/**
 * Computes the next numeric Tracking ID from existing records (highest + 1).
 */
function computeNextTrackingId(records = []) {
  let maxTracking = 0;
  for (const record of records) {
    const raw = String(record?.trackingId ?? '').trim();
    if (/^\d+$/.test(raw)) {
      const num = Number(raw);
      if (Number.isSafeInteger(num) && num > maxTracking) {
        maxTracking = num;
      }
    }
  }
  return String(maxTracking + 1);
}

/**
 * Queries AtmRecordModel for existing tracking IDs and returns highest + 1.
 */
async function getNextTrackingId(AtmRecordModel) {
  const existing = await AtmRecordModel.find({}, { trackingId: 1 });
  return computeNextTrackingId(existing);
}

module.exports = {
  expandAccountShorthand,
  normalizeMobileNumber,
  escapeRegex,
  normalizeAndValidateAtmPayload,
  buildAtmSearchQuery,
  compareAtmByTrackingId,
  computeNextTrackingId,
  getNextTrackingId
};
