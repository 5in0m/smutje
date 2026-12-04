// Barcodes: GS1 check digit, normal form and raw scan text → code; QR content is never opened, only a GS1 Digital Link is read (ADR-026).

export type ScanResult =
  | { ok: true; code: string; source: 'ean' | 'gs1-link' }
  | { ok: false; reason: 'format' | 'check-digit' | 'qr-not-gs1' };

const GTIN_LENGTHS = new Set([8, 12, 13, 14]);
const DIGITS = /^\d+$/;
const GS1_PATH = /(?:^|\/)01\/(\d{14})(?:\/|$)/;

/** Check digit after GS1 (weights 3 and 1 from the right) for 8, 12, 13 and 14 digits. */
export function isValidGtin(code: string): boolean {
  if (!DIGITS.test(code) || !GTIN_LENGTHS.has(code.length)) return false;
  let sum = 0;
  for (let i = code.length - 2, weight = 3; i >= 0; i -= 1, weight = 4 - weight) {
    sum += Number(code[i]) * weight;
  }
  return (10 - (sum % 10)) % 10 === Number(code.at(-1));
}

/** 12 digits → '0' + code; 14 digits with a leading '0' → the last 13; else unchanged. Invalid → undefined. */
export function normalizeGtin(code: string): string | undefined {
  if (!isValidGtin(code)) return undefined;
  if (code.length === 12) return `0${code}`;
  if (code.length === 14 && code.startsWith('0')) return code.slice(1);
  return code;
}

function fromDigits(digits: string, source: 'ean' | 'gs1-link'): ScanResult {
  if (!GTIN_LENGTHS.has(digits.length)) return { ok: false, reason: 'format' };
  const code = normalizeGtin(digits);
  return code === undefined ? { ok: false, reason: 'check-digit' } : { ok: true, code, source };
}

function gs1Path(text: string): string | undefined {
  try {
    return GS1_PATH.exec(new URL(text).pathname)?.[1];
  } catch {
    return undefined;
  }
}

/** Raw text from the camera or the input → code in normal form. Whitespace at the edges is removed. */
export function parseScan(raw: string): ScanResult {
  const text = raw.trim();
  if (DIGITS.test(text)) return fromDigits(text, 'ean');
  if (/^https?:\/\//i.test(text)) {
    const digits = gs1Path(text);
    return digits === undefined
      ? { ok: false, reason: 'qr-not-gs1' }
      : fromDigits(digits, 'gs1-link');
  }
  return text === '' ? { ok: false, reason: 'format' } : { ok: false, reason: 'qr-not-gs1' };
}
