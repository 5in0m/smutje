// Guards the Content Security Policy: strict, and identical in build and server header (ADR-001, ADR-003).
import { describe, expect, it } from 'vitest';
import { contentSecurityPolicy, contentSecurityPolicyHeader } from './csp.ts';

describe('content security policy', () => {
  it('denies everything by default', () => {
    expect(contentSecurityPolicy.startsWith("default-src 'none'")).toBe(true);
  });

  it('allows no inline code, no eval and no foreign origins', () => {
    expect(contentSecurityPolicy).not.toMatch(/unsafe-inline|'unsafe-eval'|https?:|\*|data:|blob:/);
  });

  it('allows WebAssembly only in script-src, from the own server (ADR-026)', () => {
    expect(contentSecurityPolicy).toContain("script-src 'self' 'wasm-unsafe-eval';");
    expect(contentSecurityPolicy.match(/wasm-unsafe-eval/g)).toHaveLength(1);
  });

  it('is the policy the server sends as a header, plus frame-ancestors', () => {
    expect(contentSecurityPolicyHeader).toBe(`${contentSecurityPolicy}; frame-ancestors 'none'`);
  });
});
