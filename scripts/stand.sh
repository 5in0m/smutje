#!/usr/bin/env bash
# stand.sh [--stdout] – generates docs/STAND.md from the plan table and the step reports.
# Done = report docs/schritte/<nr>.md exists in this checkout. Output has no dates, so the
# same plan and reports always give the same file. session-land.sh calls it before verifying.

HERE=$(cd "$(dirname "$0")" && pwd -P)
# shellcheck source=lib.sh
. "$HERE/lib.sh"
h_load_config

cell() { printf '%s' "$1" | sed 's/|/\\|/g'; }

rows=$(h_plan_rows)
reports=$(cd "$HARNESS_ROOT" && ls "$STEPS_DIR"/*.md 2>/dev/null | sed 's|.*/||; s|\.md$||' | grep -v '^000' || true)

# Steps in table order, then reports without a table row (sorted).
order=$(
  printf '%s\n' "$rows" | cut -f1 | sed '/^$/d'
  printf '%s\n' "$reports" | sed '/^$/d' | while read -r r; do
    printf '%s\n' "$rows" | cut -f1 | grep -Fxq -- "$r" || printf '%s\n' "$r"
  done
)

done_list=''
open_list=''
for nr in $order; do
  if h_step_done "$nr"; then done_list="$done_list $nr"; else open_list="$open_list $nr"; fi
done
n_done=$(printf '%s\n' $done_list | sed '/^$/d' | wc -l | tr -d ' ')
n_all=$(printf '%s\n' $order | sed '/^$/d' | wc -l | tr -d ' ')

title_of() {
  local row t
  row=$(h_row_of "$1" "$rows")
  t=$(h_row_field "$row" 2)
  if [ -z "$t" ] && [ -f "$HARNESS_ROOT/$STEPS_DIR/$1.md" ]; then
    t=$(sed -n '1s/^# *Schritt [^ ]* *[–-] *//p' "$HARNESS_ROOT/$STEPS_DIR/$1.md")
  fi
  printf '%s' "$t"
}

generate() {
  local nr row missing file line summary any
  printf '# Stand\n\n'
  printf '<!-- Erzeugt von scripts/stand.sh beim Landen. Nicht von Hand ändern. -->\n\n'
  printf 'Erledigt: %s von %s Schritten. Einzelheiten stehen in den Berichten unter `%s/`.\n' "$n_done" "$n_all" "$STEPS_DIR"

  printf '\n## Als Nächstes frei\n\n'
  any=0
  for nr in $open_list; do
    [ -z "$(h_missing_deps "$nr" "$rows")" ] || continue
    row=$(h_row_of "$nr" "$rows")
    printf -- '- **%s** – %s (%s)\n' "$nr" "$(title_of "$nr")" "$(h_row_field "$row" 3)"
    any=1
  done
  [ "$any" = 1 ] || printf -- '- keiner: die nächste Plan-Sitzung legt neue Schritte an.\n'

  if [ -n "$open_list" ]; then
    printf '\n## Offen\n\n| Nr. | Inhalt | Modell | wartet auf |\n| --- | --- | --- | --- |\n'
    for nr in $open_list; do
      row=$(h_row_of "$nr" "$rows")
      missing=$(h_missing_deps "$nr" "$rows" | paste -sd ',' - | sed 's/,/, /g')
      printf '| %s | %s | %s | %s |\n' "$nr" "$(cell "$(title_of "$nr")")" "$(cell "$(h_row_field "$row" 3)")" "${missing:-–}"
    done
  fi

  if [ -n "$done_list" ]; then
    printf '\n## Erledigt\n\n| Nr. | Inhalt | Ergebnis |\n| --- | --- | --- |\n'
    for nr in $done_list; do
      file="$HARNESS_ROOT/$STEPS_DIR/$nr.md"
      summary=$(h_report_section "$file" Ergebnis | awk 'NF { p = p (p ? " " : "") $0; next } p { exit } END { print p }')
      printf '| [%s](schritte/%s.md) | %s | %s |\n' "$nr" "$nr" "$(cell "$(title_of "$nr")")" "$(cell "$(h_shorten "$summary" 160)")"
    done
  fi

  any=0
  for nr in $done_list; do
    h_report_section "$HARNESS_ROOT/$STEPS_DIR/$nr.md" Schulden | grep '^- ' |
      grep -viE '^- *[„"]?keine[“"]?\.? *$' | sed "s/^- /- **$nr:** /" >"${TMPDIR:-/tmp}/stand.$$" || true
    if [ -s "${TMPDIR:-/tmp}/stand.$$" ]; then
      [ "$any" = 1 ] || printf '\n## Schulden und Startwerte\n\n'
      any=1
      cat "${TMPDIR:-/tmp}/stand.$$"
    fi
  done

  any=0
  for nr in $done_list; do
    accept=$(h_accept_line "$nr")
    word=${accept#"- **$nr:** "}
    case "$accept" in
      '') h_report_section "$HARNESS_ROOT/$STEPS_DIR/$nr.md" Handprüfung | grep '^- \[ \]' |
        sed "s/^- \[ \] */- [ ] **$nr:** /" >"${TMPDIR:-/tmp}/stand.$$" || true ;;
      *) case "$word" in
        erledigt*) : >"${TMPDIR:-/tmp}/stand.$$" ;;
        teils*Offen:*) printf -- '- [ ] **%s:** %s\n' "$nr" "$(printf '%s' "$word" | sed 's/^.*Offen: *//')" >"${TMPDIR:-/tmp}/stand.$$" ;;
        *) h_report_section "$HARNESS_ROOT/$STEPS_DIR/$nr.md" Handprüfung | grep '^- \[ \]' |
          sed "s/^- \[ \] */- [ ] **$nr:** /" >"${TMPDIR:-/tmp}/stand.$$" || true ;;
      esac ;;
    esac
    if [ -s "${TMPDIR:-/tmp}/stand.$$" ]; then
      [ "$any" = 1 ] || printf '\n## Handprüfung offen\n\n'
      any=1
      cat "${TMPDIR:-/tmp}/stand.$$"
    fi
  done
  rm -f "${TMPDIR:-/tmp}/stand.$$"
  return 0
}

if [ "${1:-}" = "--stdout" ]; then
  generate
else
  mkdir -p "$(dirname "$HARNESS_ROOT/$STAND_FILE")"
  generate >"$HARNESS_ROOT/$STAND_FILE.tmp"
  mv "$HARNESS_ROOT/$STAND_FILE.tmp" "$HARNESS_ROOT/$STAND_FILE"
fi
