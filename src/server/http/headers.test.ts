// Guards the security headers: the camera only for the own origin, location and microphone never (ARCHITECTURE.md §11, ADR-026).
import { describe, expect, it } from 'vitest';
import { contentSecurityPolicyHeader } from './csp.ts';
import { securityHeaders } from './headers.ts';

describe('security headers', () => {
  it('allows the camera only for the own origin', () => {
    expect(securityHeaders['Permissions-Policy']).toBe(
      'camera=(self), geolocation=(), microphone=()',
    );
  });

  it('sends the content security policy of csp.ts', () => {
    expect(securityHeaders['Content-Security-Policy']).toBe(contentSecurityPolicyHeader);
  });
});
