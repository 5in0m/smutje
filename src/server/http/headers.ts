// Security headers the server puts on every response (ARCHITECTURE.md §11, ADR-003); the camera only for the own origin (ADR-026).
import { contentSecurityPolicyHeader } from './csp.ts';

export const securityHeaders: Readonly<Record<string, string>> = {
  'Content-Security-Policy': contentSecurityPolicyHeader,
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'DENY',
  'Permissions-Policy': 'camera=(self), geolocation=(), microphone=()',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'X-Robots-Tag': 'noindex, nofollow, noarchive, noimageindex, noai, noimageai',
};
