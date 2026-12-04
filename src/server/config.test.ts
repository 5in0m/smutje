// Checks the defaults and findings of the server configuration (ARCHITECTURE.md §10, ADR-007).
import { describe, expect, it } from 'vitest';
import { readConfig } from './config.ts';

const KEY = 'A'.repeat(43);
const keyBytes = new Uint8Array(32);
const withKey = (env: Record<string, string>): Record<string, string> => ({
  SMUTJE_DATA_KEY: KEY,
  ...env,
});

describe('readConfig', () => {
  it('uses the defaults for an empty environment', () => {
    expect(readConfig(withKey({}))).toEqual({
      ok: true,
      value: {
        port: 8080,
        host: '127.0.0.1',
        dataDir: './data',
        staticDir: './dist',
        dataKey: keyBytes,
      },
      findings: [],
    });
  });

  it.each(['abc', '0', '70000', '80.5', '-1'])('rejects the port %j', (port) => {
    expect(readConfig(withKey({ SMUTJE_PORT: port }))).toEqual({
      ok: false,
      findings: [{ level: 'error', path: 'SMUTJE_PORT', code: 'invalid-port' }],
    });
  });

  it('reads all variables', () => {
    const result = readConfig({
      SMUTJE_DATA_KEY: KEY,
      SMUTJE_SETUP_CODE: 'TEST-TEST-2345-6789',
      SMUTJE_PORT: '8787',
      SMUTJE_HOST: '0.0.0.0',
      SMUTJE_DATA_DIR: '/data',
      SMUTJE_STATIC_DIR: '/app/dist',
      SMUTJE_PUBLIC_URL: 'https://smutje.example.org',
    });
    expect(result).toEqual({
      ok: true,
      value: {
        port: 8787,
        host: '0.0.0.0',
        dataDir: '/data',
        staticDir: '/app/dist',
        publicUrl: 'https://smutje.example.org',
        dataKey: keyBytes,
        setupCode: 'TEST-TEST-2345-6789',
      },
      findings: [],
    });
  });

  it('rejects a public url without http or https', () => {
    expect(readConfig(withKey({ SMUTJE_PUBLIC_URL: 'example.org' }))).toEqual({
      ok: false,
      findings: [{ level: 'error', path: 'SMUTJE_PUBLIC_URL', code: 'invalid-url' }],
    });
  });

  it('takes a contact for Open Food Facts only as a plain e-mail address', () => {
    const ok = readConfig(withKey({ SMUTJE_OFF_CONTACT: 'kueche@example.org' }));
    expect(ok.ok && ok.value.offContact).toBe('kueche@example.org');
    const none = readConfig(withKey({}));
    expect(none.ok ? none.value.offContact : 'fehlt').toBeUndefined();
    for (const bad of [
      'keine-adresse',
      'a@b.org\r\nX-Evil: 1',
      'a b@example.org',
      'a@example.org)',
    ]) {
      expect(readConfig(withKey({ SMUTJE_OFF_CONTACT: bad }))).toEqual({
        ok: false,
        findings: [{ level: 'error', path: 'SMUTJE_OFF_CONTACT', code: 'invalid-contact' }],
      });
    }
  });

  it('reports every finding at once', () => {
    const result = readConfig({ SMUTJE_PORT: 'abc', SMUTJE_PUBLIC_URL: 'ftp://x' });
    expect(result.findings.map((finding) => finding.path)).toEqual([
      'SMUTJE_PORT',
      'SMUTJE_PUBLIC_URL',
      'SMUTJE_DATA_KEY',
    ]);
  });

  it('treats empty strings as not set', () => {
    const result = readConfig(
      withKey({ SMUTJE_PORT: '', SMUTJE_HOST: '', SMUTJE_PUBLIC_URL: '', SMUTJE_SETUP_CODE: '' }),
    );
    expect(result).toEqual(readConfig(withKey({})));
  });

  it('needs a data key', () => {
    expect(readConfig({})).toEqual({
      ok: false,
      findings: [{ level: 'error', path: 'SMUTJE_DATA_KEY', code: 'missing-data-key' }],
    });
    expect(readConfig({ SMUTJE_DATA_KEY: '' }).findings[0]?.code).toBe('missing-data-key');
  });

  it.each(['kurz', 'A'.repeat(44), `${'A'.repeat(42)}=`, `${'A'.repeat(42)}+`])(
    'refuses the data key %j',
    (key) => {
      expect(readConfig({ SMUTJE_DATA_KEY: key })).toEqual({
        ok: false,
        findings: [{ level: 'error', path: 'SMUTJE_DATA_KEY', code: 'invalid-data-key' }],
      });
    },
  );

  it.each([
    'TEST-TEST-2345-678',
    'test-test-2345-6789',
    'TEST-TEST-2345-6781',
    'IOIO-TEST-2345-6789',
  ])('refuses the setup code %j', (code) => {
    expect(readConfig(withKey({ SMUTJE_SETUP_CODE: code }))).toEqual({
      ok: false,
      findings: [{ level: 'error', path: 'SMUTJE_SETUP_CODE', code: 'invalid-setup-code' }],
    });
  });
});
