// Reserves the next PDF for a collection session with a lock folder and prints where to continue (ADR-010).
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { orderCandidates, type SourceState } from './next-core.ts';
import { readArgs, sectionFileName, sectionsOf, sourceNames } from './files.ts';

const { dir, session } = readArgs(process.argv.slice(2));
if (session === undefined) {
  console.error('Aufruf: node scripts/sammlung/next.ts --session <kurzname> [--dir <pfad>]');
  process.exit(2);
}
const erfasst = join(dir, 'erfasst');
mkdirSync(erfasst, { recursive: true });

function readLock(name: string): NonNullable<SourceState['lock']> {
  try {
    const owner = JSON.parse(readFileSync(join(erfasst, `${name}.lock`, 'owner.json'), 'utf8')) as {
      session: string;
      at: string;
    };
    return { session: owner.session, at: owner.at };
  } catch {
    // A lock folder without a readable owner file counts as taken just now, so nobody grabs it in the gap.
    return { session: '?', at: new Date().toISOString() };
  }
}

function lockExists(name: string): boolean {
  try {
    readFileSync(join(erfasst, `${name}.lock`, 'owner.json'));
    return true;
  } catch {
    return false;
  }
}

const states: SourceState[] = sourceNames(dir).map((name) => {
  const hasLock = lockExists(name);
  const sections = sectionsOf(dir, name).map(({ from, to }) => ({ from, to }));
  const done = (() => {
    try {
      readFileSync(join(erfasst, `${name}.fertig`));
      return true;
    } catch {
      return false;
    }
  })();
  return hasLock ? { name, done, sections, lock: readLock(name) } : { name, done, sections };
});

const now = new Date().toISOString();
for (const pick of orderCandidates(states, session, now)) {
  const lockDir = join(erfasst, `${pick.name}.lock`);
  const owner = JSON.stringify({ session, at: now });
  const ownLock = states.find((s) => s.name === pick.name)?.lock?.session === session;
  try {
    if (!ownLock) {
      if (pick.takeover) rmSync(lockDir, { recursive: true, force: true });
      mkdirSync(lockDir); // atomic: EEXIST means another session was faster
    }
    writeFileSync(join(lockDir, 'owner.json'), owner);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'EEXIST') continue;
    throw error;
  }
  const to = pick.resumeFromPage + 19;
  console.log(`Quelle: quelle/${pick.name}.pdf`);
  console.log(`Weiter ab Seite: ${String(pick.resumeFromPage)}`);
  console.log(`Ausgabe: erfasst/${sectionFileName(pick.name, pick.resumeFromPage, to)}`);
  process.exit(0);
}
console.log('Nichts mehr frei.');
process.exit(3);
