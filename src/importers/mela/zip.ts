// Reads a ZIP archive (a Mela collection) with hard limits; any finding rejects the whole archive (ARCHITECTURE.md §11, ADR-010).
import { crc32, inflateRawSync } from 'node:zlib';
import type { Finding, Result } from '../../domain/model/result.ts';

export const ZIP_LIMITS = {
  maxArchiveBytes: 200 * 1024 * 1024,
  maxEntries: 5000,
  maxEntryBytes: 20 * 1024 * 1024,
  maxTotalBytes: 500 * 1024 * 1024,
  maxRatio: 100,
} as const;

export type ZipLimits = { [K in keyof typeof ZIP_LIMITS]: number };
export interface ZipEntry {
  name: string;
  data: Uint8Array;
}

const EOCD_SIGNATURE = 0x06054b50;
const CENTRAL_SIGNATURE = 0x02014b50;
const LOCAL_SIGNATURE = 0x04034b50;
const EOCD_MIN = 22;
const CENTRAL_MIN = 46;
const LOCAL_MIN = 30;
const MAX_COMMENT = 0xffff;
const SENTINEL = 0xffffffff;

const fail = (code: string, path = ''): Result<never> => ({
  ok: false,
  findings: [{ level: 'error', path, code } satisfies Finding],
});

function isUnsafePath(name: string): boolean {
  return (
    name === '' ||
    name.startsWith('/') ||
    name.includes('\\') ||
    /^[A-Za-z]:/.test(name) ||
    // eslint-disable-next-line no-control-regex -- control characters in a path are never legitimate
    /[\u0000-\u001f]/.test(name) ||
    name.split('/').includes('..')
  );
}

function findEndRecord(view: DataView): number {
  const lowest = Math.max(0, view.byteLength - EOCD_MIN - MAX_COMMENT);
  for (let at = view.byteLength - EOCD_MIN; at >= lowest; at--) {
    if (view.getUint32(at, true) === EOCD_SIGNATURE) return at;
  }
  return -1;
}

export function readZipEntries(
  bytes: Uint8Array,
  limits: ZipLimits = ZIP_LIMITS,
): Result<ZipEntry[]> {
  if (bytes.byteLength > limits.maxArchiveBytes) return fail('too-large');
  if (bytes.byteLength < EOCD_MIN) return fail('not-a-zip');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const end = findEndRecord(view);
  if (end === -1) return fail('not-a-zip');
  const count = view.getUint16(end + 10, true);
  const centralSize = view.getUint32(end + 12, true);
  const centralStart = view.getUint32(end + 16, true);
  if (count === 0xffff || centralSize === SENTINEL || centralStart === SENTINEL) {
    return fail('zip64');
  }
  if (count > limits.maxEntries) return fail('too-many-entries');
  if (centralStart + centralSize > end) return fail('corrupt');

  const decoder = new TextDecoder('utf-8', { fatal: true });
  const entries: ZipEntry[] = [];
  let total = 0;
  let at = centralStart;
  for (let index = 0; index < count; index++) {
    if (at + CENTRAL_MIN > end || view.getUint32(at, true) !== CENTRAL_SIGNATURE) {
      return fail('corrupt');
    }
    const flags = view.getUint16(at + 8, true);
    const method = view.getUint16(at + 10, true);
    const crc = view.getUint32(at + 16, true);
    const packed = view.getUint32(at + 20, true);
    const size = view.getUint32(at + 24, true);
    const nameLength = view.getUint16(at + 28, true);
    const skip = nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
    const localAt = view.getUint32(at + 42, true);
    if (at + CENTRAL_MIN + skip > end) return fail('corrupt');
    let name: string;
    try {
      name = decoder.decode(bytes.subarray(at + CENTRAL_MIN, at + CENTRAL_MIN + nameLength));
    } catch {
      return fail('corrupt');
    }
    at += CENTRAL_MIN + skip;

    if (isUnsafePath(name)) return fail('unsafe-path', name);
    if ((flags & 1) !== 0) return fail('encrypted', name);
    if (packed === SENTINEL || size === SENTINEL || localAt === SENTINEL) {
      return fail('zip64', name);
    }
    if (method !== 0 && method !== 8) return fail('method', name);
    if (size > limits.maxEntryBytes) return fail('entry-too-large', name);
    total += size;
    if (total > limits.maxTotalBytes) return fail('total-too-large', name);
    if (size / Math.max(packed, 1) > limits.maxRatio) return fail('ratio', name);
    if (name.endsWith('/')) continue;

    if (localAt + LOCAL_MIN > centralStart || view.getUint32(localAt, true) !== LOCAL_SIGNATURE) {
      return fail('corrupt', name);
    }
    const start =
      localAt + LOCAL_MIN + view.getUint16(localAt + 26, true) + view.getUint16(localAt + 28, true);
    if (start + packed > centralStart) return fail('corrupt', name);
    const stored = bytes.subarray(start, start + packed);
    let data: Uint8Array;
    if (method === 0) {
      if (packed !== size) return fail('corrupt', name);
      data = stored;
    } else {
      try {
        data = inflateRawSync(stored, { maxOutputLength: Math.max(size, 1) });
      } catch {
        return fail('corrupt', name);
      }
    }
    if (data.byteLength !== size) return fail('corrupt', name);
    if (crc32(data) !== crc) return fail('crc', name);
    entries.push({ name, data: new Uint8Array(data) });
  }
  return { ok: true, value: entries, findings: [] };
}
