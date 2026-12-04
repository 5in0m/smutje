// Command line: `node scripts/sammlung/check.ts <file>` checks one capture file (ADR-010).
import { basename } from 'node:path';
import { checkCapture } from './check-core.ts';
import { readJson } from './files.ts';

const file = process.argv[2];
if (file === undefined) {
  console.error('Aufruf: node scripts/sammlung/check.ts <datei>');
  process.exit(2);
}
let findings;
try {
  findings = checkCapture(basename(file), readJson(file));
} catch {
  findings = [{ path: '', code: 'unreadable-file' }];
}
for (const finding of findings)
  console.log(`${finding.path === '' ? '-' : finding.path} ${finding.code}`);
process.exit(findings.length === 0 ? 0 : 1);
