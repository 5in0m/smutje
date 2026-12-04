// Fails when a dependency has a license outside the allowlist (ARCHITECTURE.md §4, ADR-001).
import { execFileSync } from 'node:child_process';

const allowed = new Set(['MIT', 'ISC', 'BSD-2-Clause', 'BSD-3-Clause', '0BSD', 'Apache-2.0']);

/** Typefaces may also be under the SIL Open Font License; it fits fonts, not code. */
const fontLicenses = new Set(['OFL-1.1']);
const fontPackage = /^@fontsource\/[a-z0-9-]+$/;

/** Named exceptions for build tools that never ship with the app. Every addition needs an ADR. */
const toolExceptions: readonly { name: RegExp; license: string }[] = [
  { name: /^lightningcss(-.+)?$/, license: 'MPL-2.0' },
  { name: /^minimatch$/, license: 'BlueOak-1.0.0' },
];

interface LicensedPackage {
  name: string;
  versions?: string[];
  version?: string;
}

export function isException(name: string, license: string): boolean {
  if (fontLicenses.has(license) && fontPackage.test(name)) return true;
  return toolExceptions.some((entry) => entry.license === license && entry.name.test(name));
}

/** Evaluates simple SPDX expressions: `A OR B` needs one allowed part, `A AND B` needs all. */
export function isAllowed(expression: string): boolean {
  const text = expression.replace(/[()]/g, ' ').trim();
  return text
    .split(/\s+OR\s+/i)
    .some((alternative) => alternative.split(/\s+AND\s+/i).every((id) => allowed.has(id.trim())));
}

function main(): void {
  const output = execFileSync('pnpm', ['licenses', 'list', '--json'], {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
  const byLicense = JSON.parse(output) as Record<string, LicensedPackage[]>;
  const rejected = Object.entries(byLicense)
    .filter(([license]) => !isAllowed(license))
    .map(([license, packages]) => {
      const remaining = packages.filter((pkg) => !isException(pkg.name, license));
      return [license, remaining] as const;
    })
    .filter(([, packages]) => packages.length > 0);
  const total = Object.values(byLicense).reduce((sum, packages) => sum + packages.length, 0);

  if (rejected.length > 0) {
    console.error('Licenses outside the allowlist:');
    for (const [license, packages] of rejected) {
      for (const pkg of packages) {
        const version = pkg.versions?.join(', ') ?? pkg.version ?? '?';
        console.error(`  ${license}: ${pkg.name} ${version}`);
      }
    }
    process.exitCode = 1;
    return;
  }
  console.log(`Licenses ok: ${String(total)} packages.`);
}

if (import.meta.main) main();
