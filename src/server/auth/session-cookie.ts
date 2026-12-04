// The session cookie smutje_session: create, clear, read; Secure behind https (ADR-004).
import type { IncomingHttpHeaders } from 'node:http';
import { SESSION_DAYS } from '../../app/auth.ts';

export const SESSION_COOKIE = 'smutje_session';
const MAX_AGE_SECONDS = SESSION_DAYS * 24 * 60 * 60;
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{1,100}$/;

/** https if the public address says so or the reverse proxy reports it. */
export function isSecureRequest(
  headers: IncomingHttpHeaders,
  publicUrl: string | undefined,
): boolean {
  if (publicUrl?.startsWith('https://')) return true;
  const proto = headers['x-forwarded-proto'];
  const first = (Array.isArray(proto) ? proto[0] : proto)?.split(',')[0]?.trim().toLowerCase();
  return first === 'https';
}

function cookie(value: string, maxAge: number, secure: boolean): string {
  const parts = [
    `${SESSION_COOKIE}=${value}`,
    'Path=/',
    `Max-Age=${String(maxAge)}`,
    'HttpOnly',
    'SameSite=Strict',
  ];
  if (secure) parts.push('Secure');
  return parts.join('; ');
}

export const sessionCookie = (token: string, secure: boolean): string =>
  cookie(token, MAX_AGE_SECONDS, secure);

export const clearedSessionCookie = (secure: boolean): string => cookie('', 0, secure);

/** The token from the Cookie header, or `undefined`; values that cannot be a token are ignored. */
export function readSessionToken(headers: IncomingHttpHeaders): string | undefined {
  for (const pair of (headers.cookie ?? '').split(';')) {
    const index = pair.indexOf('=');
    if (index === -1 || pair.slice(0, index).trim() !== SESSION_COOKIE) continue;
    const value = pair.slice(index + 1).trim();
    if (TOKEN_PATTERN.test(value)) return value;
  }
  return undefined;
}
