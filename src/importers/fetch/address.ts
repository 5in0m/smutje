// Decides whether an IP address is public, so the server never connects into its own network; private addresses of a home network only for the one host the household allowed (ARCHITECTURE.md §11, ADR-030, ADR-041).
import { BlockList, isIP, isIPv4 } from 'node:net';

const BLOCKED_V4: readonly (readonly [string, number])[] = [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.0.2.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['198.51.100.0', 24],
  ['203.0.113.0', 24],
  ['224.0.0.0', 4],
  ['240.0.0.0', 4],
];

const BLOCKED_V6: readonly (readonly [string, number])[] = [
  ['::', 128],
  ['::1', 128],
  ['fc00::', 7],
  ['fe80::', 10],
  ['ff00::', 8],
  ['2001:db8::', 32],
  ['100::', 64],
];

const blocked = new BlockList();
for (const [net, prefix] of BLOCKED_V4) blocked.addSubnet(net, prefix, 'ipv4');
for (const [net, prefix] of BLOCKED_V6) blocked.addSubnet(net, prefix, 'ipv6');

/** Expands an IPv6 address into its eight 16-bit groups; the input must already be valid. */
function ipv6Groups(ip: string): number[] {
  let text = ip.toLowerCase();
  const tail: number[] = [];
  const lastColon = text.lastIndexOf(':');
  const last = text.slice(lastColon + 1);
  if (isIPv4(last)) {
    const [a = 0, b = 0, c = 0, d = 0] = last.split('.').map(Number);
    tail.push((a << 8) | b, (c << 8) | d);
    text = text.slice(0, lastColon + 1) + '0';
  }
  const [head = '', rest] = text.split('::');
  const parse = (part: string) => (part === '' ? [] : part.split(':').map((g) => parseInt(g, 16)));
  const front = parse(head);
  const back = rest === undefined ? [] : parse(rest);
  // the placeholder group stands where the dotted quad was
  if (tail.length > 0) (rest === undefined ? front : back).pop();
  const fill = 8 - front.length - back.length - tail.length;
  return [...front, ...Array<number>(Math.max(fill, 0)).fill(0), ...back, ...tail];
}

/** The IPv4 address embedded in `::ffff:a.b.c.d` or `64:ff9b::/96`, if any. */
function embeddedIpv4(groups: readonly number[]): string | undefined {
  const g = (i: number) => groups[i] ?? 0;
  const mapped = [0, 1, 2, 3, 4].every((i) => g(i) === 0) && g(5) === 0xffff;
  const nat64 = g(0) === 0x64 && g(1) === 0xff9b && [2, 3, 4, 5].every((i) => g(i) === 0);
  if (!mapped && !nat64) return undefined;
  return [g(6) >> 8, g(6) & 0xff, g(7) >> 8, g(7) & 0xff].join('.');
}

export function isPublicAddress(ip: string): boolean {
  const version = isIP(ip);
  if (version === 4) return !blocked.check(ip, 'ipv4');
  if (version !== 6 || ip.includes('%')) return false;
  const v4 = embeddedIpv4(ipv6Groups(ip));
  if (v4 !== undefined) return !blocked.check(v4, 'ipv4');
  return !blocked.check(ip, 'ipv6');
}

const LAN_V4: readonly (readonly [string, number])[] = [
  ['10.0.0.0', 8],
  ['172.16.0.0', 12],
  ['192.168.0.0', 16],
];
const lan = new BlockList();
for (const [net, prefix] of LAN_V4) lan.addSubnet(net, prefix, 'ipv4');
lan.addSubnet('fc00::', 7, 'ipv6');

/** A private address of a home network (`10/8`, `172.16/12`, `192.168/16`, `fc00::/7`); never loopback or link-local (T7). */
export function isLanAddress(ip: string): boolean {
  const version = isIP(ip);
  if (version === 4) return lan.check(ip, 'ipv4');
  if (version !== 6 || ip.includes('%')) return false;
  const v4 = embeddedIpv4(ipv6Groups(ip));
  if (v4 !== undefined) return lan.check(v4, 'ipv4');
  return lan.check(ip, 'ipv6');
}

/**
 * The address check for one host: public addresses, and private ones of a home network only when
 * the host is exactly the one the household allowed (CalDAV in the home network, T7, ADR-041).
 */
export function addressCheckFor(
  host: string,
  allowPrivateHost: string | undefined,
  isPublic: (ip: string) => boolean = isPublicAddress,
): (ip: string) => boolean {
  const exception =
    allowPrivateHost !== undefined && host.toLowerCase() === allowPrivateHost.toLowerCase();
  return (ip) => isPublic(ip) || (exception && isLanAddress(ip));
}
