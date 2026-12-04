// Tests the ZIP reader with archives built in memory, including hostile ones (ADR-010).
import { describe, expect, it } from 'vitest';
import { makeZip } from './test-zip.ts';
import type { TestZipEntry } from './test-zip.ts';
import { readZipEntries } from './zip.ts';

const bytes = (text: string) => new TextEncoder().encode(text);
const one = (entry: Partial<TestZipEntry> & { name: string }): Uint8Array =>
  makeZip([{ data: bytes('hallo welt'), method: 8, ...entry }]);
const codeOf = (zip: Uint8Array) => {
  const result = readZipEntries(zip);
  return result.ok ? 'ok' : result.findings[0]?.code;
};

describe('readZipEntries', () => {
  it('reads stored and deflated entries and skips folders', () => {
    const zip = makeZip([
      { name: 'a.txt', data: bytes('eins'), method: 0 },
      { name: 'ordner/', data: new Uint8Array(), method: 0 },
      { name: 'ordner/b.txt', data: bytes('zwei zwei zwei'), method: 8 },
    ]);
    const result = readZipEntries(zip);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.map((e) => e.name)).toEqual(['a.txt', 'ordner/b.txt']);
    expect(new TextDecoder().decode(result.value[0]?.data)).toBe('eins');
    expect(new TextDecoder().decode(result.value[1]?.data)).toBe('zwei zwei zwei');
  });

  it('rejects data that is not a ZIP', () => {
    expect(codeOf(bytes('hallo'))).toBe('not-a-zip');
    expect(codeOf(bytes('x'.repeat(100)))).toBe('not-a-zip');
  });

  it.each(['../boese.melarecipe', '/abs', 'a\\b', 'C:x', 'a/../b'])(
    'rejects the unsafe path %s',
    (name) => {
      expect(codeOf(one({ name }))).toBe('unsafe-path');
    },
  );

  it('rejects too many entries', () => {
    const entries = Array.from({ length: 5001 }, (_, i) => ({
      name: `${String(i)}.txt`,
      data: new Uint8Array(),
      method: 0 as const,
    }));
    expect(codeOf(makeZip(entries))).toBe('too-many-entries');
  });

  it('rejects an entry that is too large', () => {
    expect(codeOf(one({ name: 'a', data: new Uint8Array(30 * 1024 * 1024) }))).toBe(
      'entry-too-large',
    );
  });

  it('rejects a high compression ratio', () => {
    expect(codeOf(one({ name: 'a', data: new Uint8Array(2 * 1024 * 1024) }))).toBe('ratio');
  });

  it('rejects when all entries together are too large or the archive is too big', () => {
    const zip = makeZip([
      { name: 'a', data: bytes('aaaa'), method: 0 },
      { name: 'b', data: bytes('bbbb'), method: 0 },
    ]);
    const limits = {
      maxArchiveBytes: 1e6,
      maxEntries: 10,
      maxEntryBytes: 10,
      maxTotalBytes: 6,
      maxRatio: 100,
    };
    const total = readZipEntries(zip, limits);
    expect(total.ok ? 'ok' : total.findings[0]?.code).toBe('total-too-large');
    const big = readZipEntries(zip, { ...limits, maxArchiveBytes: 10 });
    expect(big.ok ? 'ok' : big.findings[0]?.code).toBe('too-large');
  });

  it('rejects a wrong CRC, an unknown method and encryption', () => {
    expect(codeOf(one({ name: 'a', fake: { crc: 123 } }))).toBe('crc');
    expect(codeOf(one({ name: 'a', method: 0, fake: { methodCode: 12 } }))).toBe('method');
    expect(codeOf(one({ name: 'a', fake: { flags: 1 } }))).toBe('encrypted');
  });

  it('names the entry in the finding', () => {
    const result = readZipEntries(one({ name: '../x' }));
    expect(result).toEqual({
      ok: false,
      findings: [{ level: 'error', path: '../x', code: 'unsafe-path' }],
    });
  });

  it('rejects a truncated archive', () => {
    const zip = makeZip([{ name: 'a', data: bytes('hallo welt'), method: 0 }]);
    const cut = zip.slice(0, zip.length - 30);
    expect(codeOf(cut)).not.toBe('ok');
  });
});
