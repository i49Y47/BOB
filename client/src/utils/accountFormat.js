export const DEFAULT_SOL_ID = '0718';

/**
 * Sanitizes account input while allowing either up to 14 digits
 * or shorthand format PP/XXXX (1-2 product digits + '/' + up to 8 digits).
 */
export function sanitizeAccountInput(rawValue) {
  const cleaned = String(rawValue ?? '').replace(/[^0-9/]/g, '');
  const slashIndex = cleaned.indexOf('/');

  if (slashIndex === -1) {
    return cleaned.slice(0, 14);
  }

  const productPart = cleaned.slice(0, slashIndex).replace(/\//g, '').slice(0, 2);
  const accountPart = cleaned.slice(slashIndex + 1).replace(/\//g, '').slice(0, 8);
  return `${productPart}/${accountPart}`;
}

/**
 * Expands either a 14-digit account number or PP/XXXX shorthand
 * (e.g. 81/565 -> 07188100000565, 01/6785 -> 07180100006785).
 * Returns '' for empty input, 14-digit string when valid, or null when incomplete/invalid.
 */
export function expandAccountInput(rawValue) {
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

  const productCode = match[1].padStart(2, '0');
  const uniquePart = match[2].padStart(8, '0');
  return `${DEFAULT_SOL_ID}${productCode}${uniquePart}`;
}
