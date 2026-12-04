// Runs all checks quietly: one line per part, the output of a part only if it fails; exit code 1 if any part fails (ADR-001).
// The container part runs only when Docker answers; otherwise it is skipped, which is not a failure (ADR-015).
// Fast run (`--schnell` or VERIFY_SCHNELL=1): browser tests and container are skipped (ADR-054); session-land.sh runs the full check.
import { spawnSync } from 'node:child_process';

type Part = readonly [name: string, command: string, args: readonly string[]];

const pnpm = (script: string): readonly [string, readonly string[]] => ['pnpm', ['-s', script]];

const parts: readonly Part[] = [
  ['types', ...pnpm('typecheck')],
  ['lint', ...pnpm('lint')],
  ['unit tests', ...pnpm('test')],
  ['audit', ...pnpm('audit:deps')],
  ['licences', ...pnpm('check:licenses')],
  [
    'shell tests',
    'bash',
    [
      '-c',
      '{ [ ! -f .claude/hooks/guard-git.test.sh ] || bash .claude/hooks/guard-git.test.sh; } && bash scripts/session-land.test.sh && bash deploy/smoke.test.sh && bash deploy/selbst.test.sh && bash scripts/deploy-server.test.sh && bash scripts/stand.test.sh && bash scripts/publish.test.sh',
    ],
  ],
  ['browser tests', ...pnpm('test:e2e')],
];
const container: Part = ['container', 'bash', ['scripts/container-check.sh']];

const fast = process.argv.includes('--schnell') || process.env.VERIFY_SCHNELL === '1';
const slowParts = new Set(['browser tests', 'container']);

// Runs one part and returns whether it passed.
const run = ([name, command, args]: Part): boolean => {
  const started = Date.now();
  const result = spawnSync(command, args, { encoding: 'utf8' });
  const seconds = ((Date.now() - started) / 1000).toFixed(0);
  if (result.status === 0) {
    console.log(`ok    ${name} (${seconds} s)`);
    return true;
  }
  console.log(`FAIL  ${name} (${seconds} s)`);
  console.log(`${result.stdout}${result.stderr}`.trim().split('\n').slice(-60).join('\n'));
  return false;
};

// map, not every: all parts run even after a failure.
const skipFast = (name: string): boolean => {
  if (!fast || !slowParts.has(name)) return false;
  console.log(`skip  ${name} (schnell)`);
  return true;
};
let passed = parts.map((part) => skipFast(part[0]) || run(part)).every(Boolean);
if (skipFast(container[0])) {
  // skipped in a fast run
} else if (spawnSync('docker', ['info'], { stdio: 'ignore' }).status === 0) {
  passed = run(container) && passed;
} else {
  console.log(`skip  ${container[0]} (kein Docker)`);
}
process.exit(passed ? 0 : 1);
