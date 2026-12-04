// Tests the public-address check with addresses just inside and just outside each blocked range, and the home network exception for one host (ADR-030, ADR-041).
import { describe, expect, it } from 'vitest';
import { addressCheckFor, isLanAddress, isPublicAddress } from './address.ts';

describe('isPublicAddress', () => {
  it.each([
    ['0.1.2.3', '1.0.0.1'],
    ['10.0.0.1', '11.0.0.1'],
    ['100.64.0.1', '100.128.0.1'],
    ['127.0.0.1', '128.0.0.1'],
    ['169.254.1.1', '169.255.0.1'],
    ['172.16.0.1', '172.15.255.255'],
    ['172.31.255.255', '172.32.0.1'],
    ['192.0.0.8', '192.0.1.1'],
    ['192.0.2.1', '192.0.3.1'],
    ['192.168.1.1', '192.169.0.1'],
    ['198.19.0.1', '198.20.0.1'],
    ['198.51.100.7', '198.51.101.7'],
    ['203.0.113.9', '203.0.114.9'],
    ['224.0.0.1', '223.255.255.255'],
    ['255.255.255.255', '8.8.8.8'],
  ])('blocks %s and allows %s', (inside, outside) => {
    expect(isPublicAddress(inside)).toBe(false);
    expect(isPublicAddress(outside)).toBe(true);
  });

  it.each([
    ['::', '::2'],
    ['::1', '2606:4700::1'],
    ['fd12:3456::1', 'fe00::1'],
    ['fe80::1', 'fec0::1'],
    ['ff02::1', 'fe7f::1'],
    ['2001:db8::1', '2001:db9::1'],
    ['100::1', '100:0:0:1::1'],
  ])('blocks %s and allows %s (IPv6)', (inside, outside) => {
    expect(isPublicAddress(inside)).toBe(false);
    expect(isPublicAddress(outside)).toBe(true);
  });

  it('judges IPv4 embedded in IPv6 by the IPv4 address', () => {
    expect(isPublicAddress('::ffff:127.0.0.1')).toBe(false);
    expect(isPublicAddress('::ffff:7f00:1')).toBe(false);
    expect(isPublicAddress('::FFFF:10.1.2.3')).toBe(false);
    expect(isPublicAddress('::ffff:8.8.8.8')).toBe(true);
    expect(isPublicAddress('64:ff9b::192.168.0.1')).toBe(false);
    expect(isPublicAddress('64:ff9b::a00:1')).toBe(false);
    expect(isPublicAddress('64:ff9b::808:808')).toBe(true);
  });

  it('rejects anything that is not an IP address', () => {
    expect(isPublicAddress('kein-ip')).toBe(false);
    expect(isPublicAddress('')).toBe(false);
    expect(isPublicAddress('example.org')).toBe(false);
    expect(isPublicAddress('fe80::1%en0')).toBe(false);
  });
});

describe('home network exception (CalDAV, T7)', () => {
  it('knows the private ranges of a home network, never loopback or link-local', () => {
    for (const ip of ['10.1.2.3', '172.16.0.9', '192.168.1.5', 'fd00::1', '::ffff:192.168.1.5'])
      expect(isLanAddress(ip)).toBe(true);
    for (const ip of ['127.0.0.1', '169.254.169.254', '::1', 'fe80::1', '8.8.8.8', '100.64.0.1'])
      expect(isLanAddress(ip)).toBe(false);
  });

  it('allows 192.168.1.5 only for exactly the allowed host', () => {
    expect(addressCheckFor('nas.local', 'nas.local')('192.168.1.5')).toBe(true);
    expect(addressCheckFor('NAS.local', 'nas.local')('192.168.1.5')).toBe(true);
    expect(addressCheckFor('other.local', 'nas.local')('192.168.1.5')).toBe(false);
    expect(addressCheckFor('nas.local.evil.test', 'nas.local')('192.168.1.5')).toBe(false);
    expect(addressCheckFor('nas.local', undefined)('192.168.1.5')).toBe(false);
  });

  it('never allows loopback or link-local, not even for the allowed host', () => {
    const check = addressCheckFor('nas.local', 'nas.local');
    for (const ip of ['127.0.0.1', '169.254.169.254', '::1', 'fe80::1'])
      expect(check(ip)).toBe(false);
    expect(check('8.8.8.8')).toBe(true);
  });
});
