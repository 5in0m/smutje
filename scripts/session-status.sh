#!/usr/bin/env bash
# session-status.sh – who works on what: main branch, landing lock, worktrees, left-over
# branches, and the steps that are free to start (not done, "nach" done, no branch yet).
# Read-only. Exit 0.

HERE=$(cd "$(dirname "$0")" && pwd -P)
# shellcheck source=lib.sh
. "$HERE/lib.sh"
h_load_config

main_sha=$(git -C "$MAIN_ROOT" rev-parse --short "$MAIN_BRANCH" 2>/dev/null || echo '?')
dirty=$(git -C "$MAIN_ROOT" status --porcelain --untracked-files=no | wc -l | tr -d ' ')
on=$(git -C "$MAIN_ROOT" symbolic-ref --short -q HEAD || echo 'kein Zweig')
state="sauber"
[ "$dirty" = 0 ] || state="$dirty geänderte Dateien"
[ "$on" = "$MAIN_BRANCH" ] || state="$state, ausgecheckt ist $on statt $MAIN_BRANCH"
h_info "Hauptordner: $MAIN_BRANCH @ $main_sha ($state)"

if [ -d "$LOCK_DIR" ]; then
  if h_lock_stale; then
    h_info "Sperre:      verwaist, $(h_lock_owner); das nächste Landen räumt sie weg"
  else
    h_info "Sperre:      belegt, gerade landet $(h_lock_owner)"
  fi
else
  h_info "Sperre:      frei"
fi

h_info "Arbeitsordner:"
any=0
for b in $(h_step_branches); do
  nr=${b#"$BRANCH_PREFIX"}
  wt=$(h_worktree_of_branch "$b")
  ahead=$(git rev-list --count "$MAIN_BRANCH..$b")
  behind=$(git rev-list --count "$b..$MAIN_BRANCH")
  if [ -z "$wt" ]; then
    h_info "  $nr: Zweig ohne Ordner, $ahead Commits vor $MAIN_BRANCH (nachholen: scripts/session-land.sh $nr)"
  else
    d=$(git -C "$wt" status --porcelain | wc -l | tr -d ' ')
    extra="sauber"
    [ "$d" = 0 ] || extra="$d offene Änderungen"
    h_rebase_in_progress "$wt" && extra="Rebase-Konflikt offen"
    git cat-file -e "$b:$STEPS_DIR/$nr.md" 2>/dev/null && extra="$extra, Bericht da"
    h_info "  $nr: +$ahead/-$behind, $extra, Port $(h_port_for "$wt"), $wt"
  fi
  any=1
done
[ "$any" = 1 ] || h_info "  keine"

rows=$(h_plan_rows "$MAIN_BRANCH")
h_info "Frei zum Start:"
any=0
for nr in $(printf '%s\n' "$rows" | cut -f1); do
  h_step_done "$nr" "$MAIN_BRANCH" && continue
  git show-ref --verify -q "refs/heads/$BRANCH_PREFIX$nr" && continue
  [ -z "$(h_missing_deps "$nr" "$rows" "$MAIN_BRANCH")" ] || continue
  row=$(h_row_of "$nr" "$rows")
  par=$(h_row_field "$row" 5)
  h_info "  $nr – $(h_shorten "$(h_row_field "$row" 2)" 70) ($(h_row_field "$row" 3)${par:+; parallel zu $par})"
  any=1
done
[ "$any" = 1 ] || h_info "  keiner"
exit 0
