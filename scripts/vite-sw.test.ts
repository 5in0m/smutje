// Tests the pure parts of the service worker build: file list, version and filling the marks (ADR-017).
import { describe, expect, it } from 'vitest';
import { fillMarks, precacheList, swVersion, versionEntries } from './vite-sw.ts';

describe('precacheList', () => {
  it('lists the root, the page and all files with a leading slash, sorted, without sw.js and maps', () => {
    expect(
      precacheList(
        ['assets/a-1.js', 'index.html', 'sw.js', 'assets/a-1.js.map'],
        ['icons/icon-192.png', 'manifest.webmanifest'],
      ),
    ).toEqual([
      '/',
      '/assets/a-1.js',
      '/icons/icon-192.png',
      '/index.html',
      '/manifest.webmanifest',
    ]);
  });

  it('lists a file only once', () => {
    expect(precacheList(['index.html', 'a.js'], ['a.js'])).toEqual(['/', '/a.js', '/index.html']);
  });
});

describe('swVersion', () => {
  const entries = [
    { path: '/b.js', content: 'two' },
    { path: '/a.js', content: new Uint8Array([1, 2, 3]) },
  ];

  it('gives 12 hex characters', () => {
    expect(swVersion(entries)).toMatch(/^[0-9a-f]{12}$/);
  });

  it('changes with the content and with the path', () => {
    const base = swVersion(entries);
    expect(
      swVersion([{ path: '/b.js', content: 'TWO' }, entries[1] as (typeof entries)[1]]),
    ).not.toBe(base);
    expect(
      swVersion([{ path: '/c.js', content: 'two' }, entries[1] as (typeof entries)[1]]),
    ).not.toBe(base);
  });

  it('does not depend on the order of the input', () => {
    expect(swVersion([...entries].reverse())).toBe(swVersion(entries));
  });

  it('does not mix up where a path ends and the content starts', () => {
    expect(swVersion([{ path: '/a', content: 'bc' }])).not.toBe(
      swVersion([{ path: '/ab', content: 'c' }]),
    );
  });
});

describe('versionEntries', () => {
  const contents = new Map<string, string>([
    ['/index.html', '<html>'],
    ['/a.js', 'a'],
  ]);

  it('takes every listed file but the root, and the code of sw.js', () => {
    expect(versionEntries(['/', '/a.js', '/index.html'], contents, 'worker')).toEqual([
      { path: '/a.js', content: 'a' },
      { path: '/index.html', content: '<html>' },
      { path: '/sw.js', content: 'worker' },
    ]);
  });

  it('gives a new version when only the worker changes', () => {
    const list = ['/', '/a.js', '/index.html'];
    expect(swVersion(versionEntries(list, contents, 'old'))).not.toBe(
      swVersion(versionEntries(list, contents, 'new')),
    );
  });

  it('stops when a listed file has no content', () => {
    expect(() => versionEntries(['/', '/missing.png'], contents, 'worker')).toThrow(
      /\/missing\.png/,
    );
  });
});

describe('fillMarks', () => {
  const list = ['/', '/index.html'];

  it('replaces both marks, whatever quotes the minifier used', () => {
    const single = "const P=['__SMUTJE_PRECACHE__'],V='__SMUTJE_VERSION__';";
    const double = 'const P=["__SMUTJE_PRECACHE__"],V="__SMUTJE_VERSION__";';
    const expected = 'const P=["/","/index.html"],V="abc123def456";';
    expect(fillMarks(single, list, 'abc123def456')).toBe(
      'const P=["/","/index.html"],V=\'abc123def456\';',
    );
    expect(fillMarks(double, list, 'abc123def456')).toBe(expected);
  });

  it('also finds the version when the minifier folded it into a longer text', () => {
    const code = 'const P=["__SMUTJE_PRECACHE__"],C=`smutje-__SMUTJE_VERSION__`;';
    expect(fillMarks(code, list, 'abc123def456')).toBe(
      'const P=["/","/index.html"],C=`smutje-abc123def456`;',
    );
  });

  it('refuses a mark that is missing or appears twice', () => {
    expect(() => fillMarks('const V="__SMUTJE_VERSION__";', list, 'x')).toThrow(
      /__SMUTJE_PRECACHE__/,
    );
    expect(() => fillMarks('const P=["__SMUTJE_PRECACHE__"];', list, 'x')).toThrow(
      /__SMUTJE_VERSION__/,
    );
    expect(() =>
      fillMarks('["__SMUTJE_PRECACHE__"];["__SMUTJE_PRECACHE__"];"__SMUTJE_VERSION__"', list, 'x'),
    ).toThrow(/__SMUTJE_PRECACHE__/);
  });
});
