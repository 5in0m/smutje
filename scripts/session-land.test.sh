#!/usr/bin/env bash
# session-land.test.sh – lands a step in throwaway repositories: log file, leftovers, warning
# outside "berührt", red check, second leftover folder, h_is_regenerable.
# Run: bash scripts/session-land.test.sh   Exit code 0 when all cases pass. Needs process
# substitution, so it runs outside the Claude Code sandbox (like session-land.sh itself).

set -u
SRC=$(cd "$(dirname "$0")" && pwd -P)
TMP=$(mktemp -d "${TMPDIR:-/tmp}/session-land-test.XXXXXX")
trap 'rm -rf "$TMP"' EXIT
fails=0 count=0

export GIT_AUTHOR_NAME=test GIT_AUTHOR_EMAIL=test@example.invalid
export GIT_COMMITTER_NAME=test GIT_COMMITTER_EMAIL=test@example.invalid

# expect <description> <command…>: counts a case, reports it only when the command fails.
expect() {
  local what=$1
  shift
  count=$((count + 1))
  if ! "$@" >/dev/null 2>&1; then
    fails=$((fails + 1))
    printf 'FALSCH (%s): %s\n' "$CASE" "$what"
  fi
}
absent() { [ ! -e "$1" ]; }
has_line() { grep -Fq -- "$2" "$1"; }

# new_project <name> [doc]: repository with the harness scripts, a plan row for step 7 and a
# worktree on schritt/7 that holds src/a.txt (with "doc": docs/x.md instead), the report and two ignored files.
new_project() {
  P=$TMP/$1
  mkdir -p "$P/scripts" "$P/docs/schritte"
  cp "$SRC/lib.sh" "$SRC/session-land.sh" "$SRC/stand.sh" "$SRC/wait-for-load.sh" "$P/scripts/"
  cat >"$P/harness.conf" <<'EOF'
SETUP_CMD=''
LOAD_MAX=1000
LOCK_WAIT_MAX=5
EOF
  printf "VERIFY_CMD='%s'\n" "${VC:-true}" >>"$P/harness.conf"
  printf '*.log\nnode_modules/\n' >"$P/.gitignore"
  printf '# Vorlage\n' >"$P/docs/schritte/000-vorlage.md"
  cat >"$P/docs/PLAN.md" <<'EOF'
# Plan

| Nr. | Inhalt | Modell | Warum dieses Modell | nach | parallel zu | berührt (Pfade) | ADR |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 7 | Test | Sonnet | – | – | – | `src/a.txt` | – |
EOF
  git -C "$P" init -q -b main
  git -C "$P" config core.hooksPath /dev/null
  git -C "$P" add -A
  git -C "$P" commit -q -m init
  P=$(cd "$P" && pwd -P)
  LOGS=$P/.git/harness-logs
  WT=$P/.claude/worktrees/7
  git -C "$P" worktree add -q -b schritt/7 "$WT"
  if [ "${2:-}" = doc ]; then
    printf 'x\n' >"$WT/docs/x.md"
  else
    mkdir -p "$WT/src"
    printf 'a\n' >"$WT/src/a.txt"
  fi
  printf '# Schritt 7 – Test\n' >"$WT/docs/schritte/7.md"
  git -C "$WT" add -A
  git -C "$WT" commit -q -m 'feat: step 7'
}

add_ignored() {
  printf 'log\n' >"$WT/x.log"
  mkdir -p "$WT/node_modules/m"
  printf 'js\n' >"$WT/node_modules/m/i.js"
}

land() { (cd "$WT" && bash scripts/session-land.sh >/dev/null 2>&1); }

# --- 1. Green ---
CASE=grün
new_project gruen
add_ignored
land
expect 'Exit-Code 0' [ $? = 0 ]
expect 'Protokoll mit Endzeile' has_line "$LOGS/land-7.log" 'Ende: Exit-Code 0'
expect 'x.log im Nachlass' [ -f "$LOGS/nachlass-7/x.log" ]
expect 'node_modules nicht im Nachlass' absent "$LOGS/nachlass-7/node_modules"
expect 'STAND-Commit auf main' [ "$(git -C "$P" log -1 --format=%s main)" = 'docs: regenerate STAND.md for step 7' ]
expect 'Arbeitsordner entfernt' absent "$WT"

# --- 2. Outside "berührt" ---
CASE=berührt
new_project beruehrt
printf 'b\n' >"$WT/src/b.txt"
git -C "$WT" add -A
git -C "$WT" commit -q -m 'feat: extra file'
add_ignored
land
expect 'Exit-Code 0' [ $? = 0 ]
expect 'Warnung im Protokoll' has_line "$LOGS/land-7.log" 'nicht unter „berührt“'
expect 'Datei im Protokoll' has_line "$LOGS/land-7.log" 'src/b.txt'

# --- 3. Red ---
CASE=rot
new_project rot
printf "VERIFY_CMD='false'\n" >>"$WT/harness.conf"
git -C "$WT" add -A
git -C "$WT" commit -q -m 'test: red check'
add_ignored
land
expect 'Exit-Code 1' [ $? = 1 ]
expect 'Protokoll mit Endzeile' has_line "$LOGS/land-7.log" 'Ende: Exit-Code 1'
expect 'Arbeitsordner bleibt' [ -d "$WT" ]
expect 'x.log bleibt' [ -f "$WT/x.log" ]
expect 'kein Nachlass' absent "$LOGS/nachlass-7"

# --- 4. Second leftover folder ---
CASE=zweiter-nachlass
new_project zweiter
add_ignored
mkdir -p "$LOGS/nachlass-7"
land
expect 'Exit-Code 0' [ $? = 0 ]
expect 'x.log in nachlass-7.2' [ -f "$LOGS/nachlass-7.2/x.log" ]

# --- 5. h_is_regenerable ---
CASE=h_is_regenerable
regen() { (cd "$P" && . scripts/lib.sh && h_load_config && h_is_regenerable "$1"); }
expect 'node_modules/ → 0' regen 'node_modules/'
expect 'a/node_modules/b → 0' regen 'a/node_modules/b'
expect 'x.log → 1' eval '! regen x.log'
expect 'distribution/x → 1' eval '! regen distribution/x'

# --- 6. Only docs changed: the check runs fast (VERIFY_SCHNELL=1) ---
CASE=nur-doku
VC='[ "${VERIFY_SCHNELL:-}" = 1 ]' new_project doku doc
land
expect 'Exit-Code 0' [ $? = 0 ]
expect 'Hinweis im Protokoll' has_line "$LOGS/land-7.log" 'Nur Doku geändert'

# --- 7. Code changed: the check runs in full (no VERIFY_SCHNELL) ---
CASE=mit-code
VC='[ "${VERIFY_SCHNELL:-}" = 1 ]' new_project code
land
expect 'Exit-Code 1' [ $? = 1 ]

if [ "$fails" != 0 ]; then
  printf 'Fälle: %s, falsch: %s\n' "$count" "$fails"
  exit 1
fi
