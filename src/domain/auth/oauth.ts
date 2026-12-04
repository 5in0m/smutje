// OAuth for MCP: constants, allowed redirects, PKCE verifier and the form of the tokens; a connection only reads (ADR-052, ADR-032).

export const OAUTH_SCOPE = 'assistant:read';
export const OAUTH_TEMPLATE = 'assistant-read';
export const ACCESS_PREFIX = 'smo_';
export const REFRESH_PREFIX = 'smr_';
export const CLIENT_PREFIX = 'smc_';
export const ACCESS_TTL_S = 3600;
export const REFRESH_TTL_DAYS = 30;
export const CODE_TTL_S = 60;
export const MAX_CLIENTS = 20;
export const MAX_GRANTS_PER_ACCOUNT = 10;
export const CLIENT_UNUSED_HOURS = 24;
export const REGISTRATIONS_PER_HOUR = 10;

const MAX_REDIRECT_LENGTH = 512;
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1']);
const ACCESS_PATTERN = /^smo_[A-Za-z0-9_-]{43}$/;
const REFRESH_PATTERN = /^smr_[A-Za-z0-9_-]{43}$/;
const VERIFIER_PATTERN = /^[A-Za-z0-9._~-]{43,128}$/;

function parse(uri: string): URL | undefined {
  try {
    return new URL(uri);
  } catch {
    return undefined;
  }
}

/** `http:` on `localhost` or `127.0.0.1`, any port. */
export function isLoopback(uri: string): boolean {
  const url = parse(uri);
  return url !== undefined && url.protocol === 'http:' && LOOPBACK_HOSTS.has(url.hostname);
}

/** At most 512 characters, no fragment, no user or password; `https:` or `http:` on loopback. */
export function isAllowedRedirect(uri: string): boolean {
  if (uri.length > MAX_REDIRECT_LENGTH) return false;
  const url = parse(uri);
  if (url === undefined) return false;
  if (uri.includes('#') || url.username !== '' || url.password !== '') return false;
  return url.protocol === 'https:' || isLoopback(uri);
}

/** Exactly equal, or both loopback with the same host, path and query; the port does not count (Claude Code takes a new one each time). */
export function redirectMatches(registered: readonly string[], requested: string): boolean {
  if (registered.includes(requested)) return true;
  if (!isLoopback(requested)) return false;
  const wanted = parse(requested);
  if (wanted === undefined) return false;
  return registered.some((uri) => {
    if (!isLoopback(uri)) return false;
    const url = parse(uri);
    return (
      url !== undefined &&
      url.hostname === wanted.hostname &&
      url.pathname === wanted.pathname &&
      url.search === wanted.search
    );
  });
}

/** 43 to 128 characters of the unreserved set (RFC 7636). */
export function isPkceVerifier(value: string): boolean {
  return VERIFIER_PATTERN.test(value);
}

/** `smo_` and 32 random bytes as base64url. */
export function looksLikeAccessToken(value: string): boolean {
  return ACCESS_PATTERN.test(value);
}

/** `smr_` and 32 random bytes as base64url. */
export function looksLikeRefreshToken(value: string): boolean {
  return REFRESH_PATTERN.test(value);
}
