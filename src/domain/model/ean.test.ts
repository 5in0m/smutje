// Tests barcode check digits, normal form and scan parsing, including GS1 Digital Link and foreign QR codes (ADR-026).
import { describe, expect, it } from 'vitest';
import { isValidGtin, normalizeGtin, parseScan } from './ean.ts';

describe('isValidGtin', () => {
  it('checks the GS1 check digit for EAN-13, EAN-8, UPC-A and GTIN-14', () => {
    expect(isValidGtin('4006381333931')).toBe(true);
    expect(isValidGtin('4006381333932')).toBe(false);
    expect(isValidGtin('96385074')).toBe(true);
    expect(isValidGtin('036000291452')).toBe(true);
    expect(isValidGtin('09506000134352')).toBe(true);
  });

  it('rejects other lengths and non-digits', () => {
    expect(isValidGtin('123')).toBe(false);
    expect(isValidGtin('400638133393')).toBe(false);
    expect(isValidGtin('40063813339a1')).toBe(false);
    expect(isValidGtin('')).toBe(false);
  });
});

describe('normalizeGtin', () => {
  it('puts a 0 before UPC-A, drops the leading 0 of GTIN-14 and keeps EAN-8', () => {
    expect(normalizeGtin('036000291452')).toBe('0036000291452');
    expect(normalizeGtin('09506000134352')).toBe('9506000134352');
    expect(normalizeGtin('96385074')).toBe('96385074');
    expect(normalizeGtin('4006381333931')).toBe('4006381333931');
  });

  it('gives undefined for invalid codes', () => {
    expect(normalizeGtin('123')).toBeUndefined();
    expect(normalizeGtin('4006381333932')).toBeUndefined();
  });
});

describe('parseScan', () => {
  it('trims and reads a plain EAN', () => {
    expect(parseScan(' 4006381333931 ')).toEqual({
      ok: true,
      code: '4006381333931',
      source: 'ean',
    });
    expect(parseScan('036000291452')).toEqual({ ok: true, code: '0036000291452', source: 'ean' });
  });

  it('reads the GTIN from a GS1 Digital Link without opening it', () => {
    expect(parseScan('https://id.gs1.org/01/09506000134352')).toEqual({
      ok: true,
      code: '9506000134352',
      source: 'gs1-link',
    });
    expect(parseScan('https://example.com/01/09506000134352/10/ABC?x=1')).toEqual({
      ok: true,
      code: '9506000134352',
      source: 'gs1-link',
    });
  });

  it('rejects foreign QR codes', () => {
    expect(parseScan('https://example.com')).toEqual({ ok: false, reason: 'qr-not-gs1' });
    expect(parseScan('https://example.com/01/123')).toEqual({ ok: false, reason: 'qr-not-gs1' });
    expect(parseScan('WIFI:S:net;T:WPA;P:secret;;')).toEqual({ ok: false, reason: 'qr-not-gs1' });
  });

  it('names a wrong check digit and a wrong format', () => {
    expect(parseScan('4006381333932')).toEqual({ ok: false, reason: 'check-digit' });
    expect(parseScan('https://id.gs1.org/01/09506000134353')).toEqual({
      ok: false,
      reason: 'check-digit',
    });
    expect(parseScan('12345')).toEqual({ ok: false, reason: 'format' });
    expect(parseScan('   ')).toEqual({ ok: false, reason: 'format' });
  });
});
