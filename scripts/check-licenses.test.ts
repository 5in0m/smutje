// Tests the license allowlist logic (ADR-001).
import { describe, expect, it } from 'vitest';
import { isAllowed, isException } from './check-licenses.ts';

describe('isAllowed', () => {
  it('accepts licenses on the allowlist', () => {
    expect(isAllowed('MIT')).toBe(true);
    expect(isAllowed('Apache-2.0')).toBe(true);
  });

  it('rejects everything else', () => {
    expect(isAllowed('GPL-3.0')).toBe(false);
    expect(isAllowed('MPL-2.0')).toBe(false);
    expect(isAllowed('Unknown')).toBe(false);
  });

  it('accepts a choice if one alternative is allowed', () => {
    expect(isAllowed('(MIT OR GPL-3.0)')).toBe(true);
    expect(isAllowed('GPL-2.0 OR GPL-3.0')).toBe(false);
  });

  it('requires every part of a combination', () => {
    expect(isAllowed('MIT AND ISC')).toBe(true);
    expect(isAllowed('(MIT AND CC-BY-3.0)')).toBe(false);
  });
});

describe('isException', () => {
  it('covers only the named build tools with their exact license', () => {
    expect(isException('lightningcss', 'MPL-2.0')).toBe(true);
    expect(isException('lightningcss-linux-x64-gnu', 'MPL-2.0')).toBe(true);
    expect(isException('minimatch', 'BlueOak-1.0.0')).toBe(true);
  });

  it('lets typefaces be under the Open Font License, and nothing else', () => {
    expect(isException('@fontsource/some-font', 'OFL-1.1')).toBe(true);
    expect(isException('some-library', 'OFL-1.1')).toBe(false);
    expect(isException('@fontsource/some-font', 'GPL-3.0')).toBe(false);
  });

  it('does not cover other packages or other licenses', () => {
    expect(isException('lightningcss', 'GPL-3.0')).toBe(false);
    expect(isException('something-else', 'MPL-2.0')).toBe(false);
    expect(isException('minimatch-extra', 'BlueOak-1.0.0')).toBe(false);
  });
});
