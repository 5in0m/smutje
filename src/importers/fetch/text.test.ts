// Tests the charset handling of fetched bodies (ADR-030).
import { describe, expect, it } from 'vitest';
import { decodeBody } from './text.ts';

const utf8 = new TextEncoder().encode('Grüße');
const latin1 = new Uint8Array([0x47, 0x72, 0xfc, 0xdf, 0x65]);

describe('decodeBody', () => {
  it('uses UTF-8 without a charset', () => {
    expect(decodeBody(utf8, 'text/html')).toBe('Grüße');
    expect(decodeBody(utf8, '')).toBe('Grüße');
  });

  it('uses the charset from the content type', () => {
    expect(decodeBody(latin1, 'text/html; charset=ISO-8859-1')).toBe('Grüße');
    expect(decodeBody(latin1, 'text/html;charset="windows-1252"')).toBe('Grüße');
    expect(decodeBody(utf8, 'text/html; Charset=UTF-8')).toBe('Grüße');
  });

  it('falls back to UTF-8 for an unknown charset', () => {
    expect(decodeBody(utf8, 'text/html; charset=klingonisch')).toBe('Grüße');
  });

  it('replaces broken bytes instead of failing', () => {
    expect(decodeBody(latin1, 'text/html')).toBe('Gr��e');
  });
});
