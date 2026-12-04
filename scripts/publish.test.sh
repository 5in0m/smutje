#!/usr/bin/env bash
# publish.test.sh – checks scripts/publish.sh (step R3, ADR-066) on a fixture repository:
# preconditions, workshop files left out, findings stop the release, one commit and tag per release.
# gitleaks and the verify run are replaced by commands from the environment.
# Run: bash scripts/publish.test.sh   Exit code 0 when all cases pass.

set -u
SRC=$(cd "$(dirname "$0")" && pwd -P)
TMP=$(mktemp -d "${TMPDIR:-/tmp}/publish-test.XXXXXX")
trap 'rm -rf "$TMP"' EXIT
fails=0 count=0

# Addresses are split so that the export of this file passes its own mail check.
NOREPLY="test@""users.noreply.github.com"
export GIT_AUTHOR_NAME=test GIT_AUTHOR_EMAIL=$NOREPLY
export GIT_COMMITTER_NAME=test GIT_COMMITTER_EMAIL=$NOREPLY
export PUBLISH_REF=main PUBLISH_DIR=$TMP/work PUBLISH_SPERRLISTE=$TMP/sperrliste.txt
export PUBLISH_GITLEAKS_CMD=true PUBLISH_VERIFY_CMD=true

check() {
  local what=$1
  shift
  count=$((count + 1))
  if ! "$@" >/dev/null 2>&1; then
    fails=$((fails + 1))
    printf 'FALSCH (%s): %s\n' "$CASE" "$what"
  fi
}
# publish <args…>: runs the script inside the fixture, output in $OUT, exit code in $RC.
OUT=$TMP/out
publish() {
  (cd "$P" && bash scripts/publish.sh "$@") >"$OUT" 2>&1
  RC=$?
}
rc_is() { [ "$RC" = "$1" ]; }
lacks() { ! grep -Fiq -- "$2" "$1"; }
clone_commits() { [ "$(git -C "$PUBLISH_DIR/smutje" rev-list --count HEAD 2>/dev/null)" = "$1" ]; }
no_clone_commit() { ! git -C "$PUBLISH_DIR/smutje" rev-parse -q --verify HEAD >/dev/null 2>&1; }
commit_all() { git -C "$P" add -A && git -C "$P" commit -qm "$1"; }

P=$TMP/repo
mkdir -p "$P/src" "$P/scripts" "$P/.claude" "$P/docs/schritte"
cp "$SRC/publish.sh" "$P/scripts/"
# The real list in the workshop; the public repository has none, so a small list of its own
# (chosen by the user in R3).
if [ -f "$SRC/../.publishignore" ]; then
  cp "$SRC/../.publishignore" "$P/"
else
  printf '# test list\n.claude/\nCLAUDE.md\ndocs/PLAN.md\ndocs/schritte/\n.publishignore\n' >"$P/.publishignore"
fi
printf 'export const a = 1;\n' >"$P/src/a.ts"
printf '# X\n\nSee [a](src/a.ts) and [top](#x).\n' >"$P/README.md"
printf '{"name":"x","version":"0.0.0"}\n' >"$P/package.json"
for f in CLAUDE.md .claude/x.md docs/PLAN.md docs/schritte/1.md; do printf 'Werkstatt\n' >"$P/$f"; done
git -C "$P" init -q -b main
git -C "$P" config core.hooksPath /dev/null
commit_all base

CASE='Sperrliste'
publish --probe
check 'fehlt: Exit 3' rc_is 3
printf '# nur Kommentar\n\n' >"$PUBLISH_SPERRLISTE"
publish --probe
check 'nur Kommentare: Exit 3' rc_is 3
printf '# Orte\nmusterstadt\n' >"$PUBLISH_SPERRLISTE"

CASE='Version'
publish 1.0
check '1.0: Exit 3' rc_is 3

CASE='Probe'
publish --probe
E=$PUBLISH_DIR/export
check 'Exit 0' rc_is 0
for f in CLAUDE.md .claude docs/PLAN.md docs/schritte .publishignore; do check "ohne $f" test ! -e "$E/$f"; done
check 'mit src/a.ts' test -f "$E/src/a.ts"
check 'mit README.md' test -f "$E/README.md"
check 'kein Klon' test ! -e "$PUBLISH_DIR/smutje"

CASE='Begriff aus der Sperrliste'
printf '// Musterstadt\n' >>"$P/src/a.ts"
commit_all town
publish 0.1.0
check 'Exit 1' rc_is 1
check 'Begriff nicht in der Ausgabe' lacks "$OUT" musterstadt
check 'Datei und Zeile genannt' grep -Fq 'src/a.ts:2' "$OUT"
check 'kein Commit' no_clone_commit
printf 'export const a = 1;\n' >"$P/src/a.ts"
commit_all clean

CASE='Pfad'
printf '/%s/x\n' Users >"$P/src/b.ts"
commit_all path
publish --probe
check 'Exit 1' rc_is 1

CASE='Mail-Adressen'
printf '%s\n' "mail@""beispiel.de" >"$P/src/b.ts"
commit_all mail
publish --probe
check 'fremde Adresse: Exit 1' rc_is 1
printf '%s\n' "anna@""example.org" >"$P/src/b.ts"
commit_all example
publish --probe
check 'example.org: Exit 0' rc_is 0

CASE='gitleaks und Prüflauf'
PUBLISH_GITLEAKS_CMD=false publish --probe
check 'gitleaks rot: Exit 1' rc_is 1
PUBLISH_VERIFY_CMD=false publish --probe
check 'Prüflauf rot: Exit 1' rc_is 1

CASE='Toter Link'
printf '[fehlt](docs/fehlt.md)\n' >>"$P/README.md"
commit_all link
publish --probe
check 'Exit 1' rc_is 1
check 'Link genannt' grep -Fq 'docs/fehlt.md' "$OUT"
printf '# X\n\nSee [a](src/a.ts) and [top](#x).\n' >"$P/README.md"
commit_all relink

CASE='Erste Veröffentlichung'
publish 0.1.0
C=$PUBLISH_DIR/smutje
check 'Exit 0' rc_is 0
check 'ein Commit' clone_commits 1
check 'Nachricht' test "$(git -C "$C" log -1 --format=%s 2>/dev/null)" = 'Release v0.1.0'
check 'Tag v0.1.0' git -C "$C" rev-parse -q --verify refs/tags/v0.1.0
check 'Version in package.json' grep -Fq '"version": "0.1.0"' "$C/package.json"
check 'Autor' test "$(git -C "$C" log -1 --format=%ae 2>/dev/null)" = "$NOREPLY"
check 'ohne CLAUDE.md' test ! -e "$C/CLAUDE.md"
check 'Klon sauber' test -z "$(git -C "$C" status --porcelain)"

CASE='Version nicht größer'
publish 0.1.0
check 'gleiche Version: Exit 3' rc_is 3
publish 0.0.9
check 'kleinere Version: Exit 3' rc_is 3

CASE='Zweite Veröffentlichung'
git -C "$P" rm -q src/a.ts
printf '# X\n' >"$P/README.md"
commit_all remove
publish 0.2.0
check 'Exit 0' rc_is 0
check 'zwei Commits' clone_commits 2
check 'src/a.ts fehlt' test ! -e "$C/src/a.ts"

CASE='Nichts Neues'
publish 0.3.0
check 'Exit 3' rc_is 3
check 'Klon sauber' test -z "$(git -C "$C" status --porcelain)"
check 'weiter zwei Commits' clone_commits 2

CASE='Commit-Adresse'
GIT_AUTHOR_EMAIL="a@""b.de" publish 0.4.0
check 'Exit 3' rc_is 3

if [ "$fails" -eq 0 ]; then
  printf 'publish.test.sh: %s Fälle, alle grün\n' "$count"
else
  printf 'publish.test.sh: %s von %s Fällen falsch\n' "$fails" "$count"
  exit 1
fi
