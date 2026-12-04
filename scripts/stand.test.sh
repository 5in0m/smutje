#!/usr/bin/env bash
# stand.test.sh – checks how stand.sh reads docs/ABNAHME.md (step H3): done steps vanish from
# "Handprüfung offen", partly done steps show only the rest, no file means all boxes stay.
# Run: bash scripts/stand.test.sh   Exit code 0 when all cases pass.

set -u
SRC=$(cd "$(dirname "$0")" && pwd -P)
TMP=$(mktemp -d "${TMPDIR:-/tmp}/stand-test.XXXXXX")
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
has_line() { grep -Fq -- "$2" "$1"; }
lacks() { ! grep -Fq -- "$2" "$1"; }
lines_with() { [ "$(grep -Fc -- "$2" "$1")" = "$3" ]; }

# new_project <name>: repository with the scripts, steps 1 to 4 (each report has two boxes
# under "Handprüfung") and docs/ABNAHME.md with the entries of the cases.
new_project() {
  P=$TMP/$1
  mkdir -p "$P/scripts" "$P/docs/schritte"
  cp "$SRC/lib.sh" "$SRC/stand.sh" "$P/scripts/"
  printf "VERIFY_CMD='true'\n" >"$P/harness.conf"
  {
    printf '# Plan\n\n| Nr. | Inhalt | Modell | Warum dieses Modell | nach | parallel zu | berührt (Pfade) | ADR |\n'
    printf '| --- | --- | --- | --- | --- | --- | --- | --- |\n'
    for n in 1 2 3 4; do printf '| %s | Test %s | Sonnet | – | – | – | `src/a.txt` | – |\n' "$n" "$n"; done
  } >"$P/docs/PLAN.md"
  for n in 1 2 3 4; do
    printf '# Schritt %s – Test\n\n## Ergebnis\n\nFertig.\n\n## Handprüfung\n\n- [ ] Erstens %s\n- [ ] Zweitens %s\n' \
      "$n" "$n" "$n" >"$P/docs/schritte/$n.md"
  done
  git -C "$P" init -q -b main
  git -C "$P" config core.hooksPath /dev/null
}

write_accept() {
  cat >"$P/docs/ABNAHME.md" <<'EOF'
# Abnahme

## Einträge

- **1:** erledigt (2026-01-01).
- **2:** teils (2026-01-01). Offen: Nur noch das Foto prüfen.
- **3:** teils (2026-01-01). Offen: Alles wieder offen.
- **3:** erledigt (2026-01-02). Zweite Zeile gewinnt.
- **13:** teils (2026-01-01). Offen: Gehört zu einem anderen Schritt.
EOF
}

# stand <name>: output of stand.sh --stdout in project <name>.
stand() { (cd "$P" && bash scripts/stand.sh --stdout >"$TMP/$1.out"); }

CASE='mit Abnahme'
new_project mit
write_accept
stand mit
OUT=$TMP/mit.out
expect 'Schritt 1 erledigt: keine Zeile' lacks "$OUT" '**1:**'
expect 'Schritt 2 teils: genau eine Zeile mit dem Rest' lines_with "$OUT" '- [ ] **2:** Nur noch das Foto prüfen.' 1
expect 'Schritt 2 teils: keine Kästchen aus dem Bericht' lacks "$OUT" 'Erstens 2'
expect 'Schritt 3: die letzte Zeile zählt' lacks "$OUT" '**3:**'
expect 'Schritt 4 ohne Zeile: erstes Kästchen' has_line "$OUT" '- [ ] **4:** Erstens 4'
expect 'Schritt 4 ohne Zeile: zweites Kästchen' has_line "$OUT" '- [ ] **4:** Zweitens 4'
expect 'Nummer wörtlich: 13 trifft nicht auf 1' lacks "$OUT" 'Gehört zu einem anderen Schritt'
expect 'Überschrift bleibt' has_line "$OUT" '## Handprüfung offen'
(cd "$P" && bash scripts/stand.sh --stdout >"$TMP/mit2.out")
expect 'gleiche Dateien, gleiche Ausgabe' cmp -s "$TMP/mit.out" "$TMP/mit2.out"

CASE='ohne Abnahme'
new_project ohne
stand ohne
OUT=$TMP/ohne.out
expect 'alle acht Kästchen' lines_with "$OUT" '- [ ] **' 8

CASE='alles erledigt'
new_project alle
printf '# Abnahme\n\n' >"$P/docs/ABNAHME.md"
for n in 1 2 3 4; do printf -- '- **%s:** erledigt (2026-01-01).\n' "$n" >>"$P/docs/ABNAHME.md"; done
stand alle
OUT=$TMP/alle.out
expect 'Überschrift fehlt ganz' lacks "$OUT" 'Handprüfung offen'

if [ "$fails" -eq 0 ]; then
  printf 'stand.test.sh: %s Fälle, alle grün\n' "$count"
else
  printf 'stand.test.sh: %s von %s Fällen falsch\n' "$fails" "$count"
  exit 1
fi
