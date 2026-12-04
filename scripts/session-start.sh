#!/usr/bin/env bash
# session-start.sh <nr> [--trotzdem] – own worktree and branch schritt/<nr> for one step.
# Checks the step against the plan table on the main branch (exists, not done, "nach" done),
# warns about running steps that are not listed as "parallel zu", runs SETUP_CMD, prints the
# folder and test port. Calling it again for a running step only shows where it lives.
# Exit: 0 ready, 3 refused (unknown, done, dependencies open, setup failed).

HERE=$(cd "$(dirname "$0")" && pwd -P)
# shellcheck source=lib.sh
. "$HERE/lib.sh"
h_load_config

nr=${1:-}
force=0
[ "${2:-}" = "--trotzdem" ] && force=1
[ -n "$nr" ] || h_die 3 "Aufruf: scripts/session-start.sh <nr> [--trotzdem]"
h_check_nr "$nr"
branch="$BRANCH_PREFIX$nr"
wt="$MAIN_ROOT/$WORKTREE_DIR/$nr"

git -C "$MAIN_ROOT" show-ref --verify -q "refs/heads/$MAIN_BRANCH" ||
  h_die 3 "Hauptzweig '$MAIN_BRANCH' fehlt (harness.conf: MAIN_BRANCH)."

rows=$(h_plan_rows "$MAIN_BRANCH")
row=$(h_row_of "$nr" "$rows")
[ -n "$row" ] || h_die 3 "Schritt $nr steht nicht in der Plan-Tabelle von $PLAN_FILE auf $MAIN_BRANCH."

existing=$(h_worktree_of_branch "$branch")
if [ -z "$existing" ]; then
  h_step_done "$nr" "$MAIN_BRANCH" && h_die 3 "Schritt $nr ist schon erledigt ($STEPS_DIR/$nr.md liegt auf $MAIN_BRANCH)."
  missing=$(h_missing_deps "$nr" "$rows" "$MAIN_BRANCH" | paste -sd ' ' -)
  if [ -n "$missing" ]; then
    [ "$force" = 1 ] || h_die 3 "Schritt $nr wartet noch auf: $missing. Erst diese landen (oder bewusst --trotzdem)."
    h_warn "Schritt $nr startet vor: $missing."
  fi
fi

# Running steps that may touch the same files.
allowed=$(h_expand_steps "$(h_row_field "$row" 5)" "$rows")
for b in $(h_step_branches); do
  other=${b#"$BRANCH_PREFIX"}
  [ "$other" = "$nr" ] && continue
  printf '%s\n' "$allowed" | grep -Fxq -- "$other" ||
    h_warn "Schritt $other läuft gerade (Zweig $b), steht aber nicht unter „parallel zu“ von $nr."
done

if [ -n "$existing" ]; then
  wt=$existing
  h_info "Schritt $nr läuft schon; weiter im bestehenden Ordner."
else
  [ ! -e "$wt" ] || h_die 3 "Ordner $wt gibt es schon, gehört aber zu keinem Zweig. Bitte von Hand nachsehen."
  mkdir -p "$(dirname "$wt")"
  if git -C "$MAIN_ROOT" show-ref --verify -q "refs/heads/$branch"; then
    git -C "$MAIN_ROOT" worktree add -q "$wt" "$branch"
  else
    git -C "$MAIN_ROOT" worktree add -q -b "$branch" "$wt" "$MAIN_BRANCH"
  fi
  wt=$(cd "$wt" && pwd -P)
  git -C "$MAIN_ROOT" check-ignore -q "$wt" ||
    h_warn "$WORKTREE_DIR/ steht nicht in .gitignore; der Hauptordner sieht den Arbeitsordner sonst als neue Dateien."
  if [ -n "$SETUP_CMD" ]; then
    h_require_cmd SETUP_CMD "$SETUP_CMD"
    h_info "Einrichten: $SETUP_CMD"
    (cd "$wt" && h_run_logged "$LOG_DIR/setup-$nr.log" bash -c "$SETUP_CMD") ||
      h_die 3 "Einrichten fehlgeschlagen. Ordner bleibt stehen; nach dem Beheben erneut starten oder den Befehl dort ausführen."
  fi
fi

port=$(h_port_for "$wt")
while read -r other_wt; do
  [ -n "$other_wt" ] && [ "$other_wt" != "$wt" ] || continue
  [ -d "$other_wt" ] || continue
  [ "$(h_port_for "$other_wt")" != "$port" ] || h_warn "Port $port gilt auch für $other_wt; Browser-Tests nicht gleichzeitig starten."
done <<EOF
$(git worktree list --porcelain | sed -n 's/^worktree //p')
EOF

h_info "Schritt:  $nr – $(h_row_field "$row" 2)"
h_info "Modell:   $(h_row_field "$row" 3)"
h_info "berührt:  $(h_row_field "$row" 6)"
adr=$(h_row_field "$row" 7)
[ -z "$adr" ] || h_info "ADR:      $adr"
h_info "Zweig:    $branch"
h_info "Ordner:   $wt"
h_info "Port:     APP_E2E_PORT=$port"
h_info "Ab jetzt nur dort arbeiten: cd $wt"
