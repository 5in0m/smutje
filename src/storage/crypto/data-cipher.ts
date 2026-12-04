// AES-256-GCM encryption of personal documents, photos, discarded food, ratings, plan proposals and AI settings with the server's data key (ADR-007, ADR-019, ADR-012, ADR-013, ADR-029, ADR-038).
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes as nodeRandomBytes,
} from 'node:crypto';
import { Buffer } from 'node:buffer';
import type { DataCipher, DocumentKind } from '../../domain/ports.ts';

export const ENCRYPTED_KINDS: readonly DocumentKind[] = [
  'plan-entry',
  'pantry-item',
  'person',
  'ai-config',
  'product',
  'purchase',
  'shopping-list',
  'shopping-event',
  'store',
  'photo',
  'pantry-waste',
  'rating',
  'plan-proposal',
  'shopping-trip',
  'occasion',
  'occasion-feed', // T5
  'connection', // T6: tokens and secrets of Google (T7: CalDAV)
  'calendar-sync', // T6
  'calendar-change', // T6
];

const KEY_BYTES = 32;
const IV_BYTES = 12;
const TAG_BYTES = 16;
const PREFIX = 'enc1';

export class DataKeyError extends Error {
  readonly code: 'wrong-key' | 'corrupt';
  constructor(code: 'wrong-key' | 'corrupt') {
    super(code);
    this.code = code;
  }
}

type RandomBytes = (n: number) => Uint8Array;

/** Accepts exactly 32 bytes as base64url; anything else gives `undefined`. */
export function parseDataKey(text: string): Uint8Array | undefined {
  if (!/^[A-Za-z0-9_-]+$/.test(text)) return undefined;
  const bytes = Buffer.from(text, 'base64url');
  return bytes.length === KEY_BYTES && bytes.toString('base64url') === text
    ? new Uint8Array(bytes)
    : undefined;
}

export function generateDataKey(randomBytes: RandomBytes = nodeRandomBytes): string {
  return Buffer.from(randomBytes(KEY_BYTES)).toString('base64url');
}

export function createDataCipher(
  key: Uint8Array,
  randomBytes: RandomBytes = nodeRandomBytes,
): DataCipher {
  if (key.length !== KEY_BYTES) throw new RangeError('The data key must be 32 bytes.');
  const keyId = createHash('sha256').update(key).digest('hex').slice(0, 16);
  return {
    keyId,
    encrypt(plaintext, context) {
      const iv = Buffer.from(randomBytes(IV_BYTES));
      const cipher = createCipheriv('aes-256-gcm', key, iv, { authTagLength: TAG_BYTES });
      cipher.setAAD(Buffer.from(context, 'utf8'));
      const data = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
      const parts = [PREFIX, keyId, iv, cipher.getAuthTag(), data].map((part) =>
        typeof part === 'string' ? part : part.toString('base64url'),
      );
      return parts.join('.');
    },
    decrypt(ciphertext, context) {
      if (!ciphertext.startsWith(`${PREFIX}.`)) throw new DataKeyError('wrong-key');
      const parts = ciphertext.split('.');
      const [, id, ivText, tagText, dataText] = parts;
      if (
        parts.length !== 5 ||
        id === undefined ||
        ivText === undefined ||
        tagText === undefined ||
        dataText === undefined
      ) {
        throw new DataKeyError('corrupt');
      }
      if (id !== keyId) throw new DataKeyError('wrong-key');
      const iv = Buffer.from(ivText, 'base64url');
      const tag = Buffer.from(tagText, 'base64url');
      if (iv.length !== IV_BYTES || tag.length !== TAG_BYTES) throw new DataKeyError('corrupt');
      try {
        const decipher = createDecipheriv('aes-256-gcm', key, iv, { authTagLength: TAG_BYTES });
        decipher.setAAD(Buffer.from(context, 'utf8'));
        decipher.setAuthTag(tag);
        const data = Buffer.from(dataText, 'base64url');
        return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
      } catch {
        throw new DataKeyError('corrupt');
      }
    },
  };
}
