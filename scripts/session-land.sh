#!/usr/bin/env bash
# session-land.sh [<nr>] – lands one step on the main branch, one session at a time:
# lock → rebase onto main → warn about files outside "berührt" → regenerate STAND.md →
# wait for low load → VERIFY_CMD → fast-forward main → remove worktree and branch → unlock.
# Without <nr> it lands the step of the current worktree; with <nr> it can also pick up a
# finished branch that was left behind. Main only ever moves to a state that passed VERIFY_CMD.
# Exit: 0 landed, 1 checks red (nothing landed), 2 rebase conflict (resolve in the worktree,
# then call again), 3 precondition not met, 4 lock still busy after LOCK_WAIT_MAX.
# Run it with a long timeout or in the background: it waits for other landings and the load.
# Writes its whole output to $LOG_DIR/land-<nr>.log as well; do not redirect it. Files that git
# does not track in the worktree (logs, screenshots) are moved to $LOG_DIR/nachlass-<nr>/ before
# the worktree is removed, except the folders in CLEANUP_REGENERABLE.

HERE=$(cd "$(dirname "$0")" && pwd -P)
# shellcheck source=lib.sh
. "$HERE/lib.sh"
h_load_config

nr=${1:-}
if [ -z "$nr" ]; then
  cur=$(git symbolic-ref --short -q HEAD || true)
  case "$cur" in
    "$BRANCH_PREFIX"*) nr=${cur#"$BRANCH_PREFIX"} ;;
    *) h_die 3 "Hier ist kein Schritt-Zweig ausgecheckt ($cur). Aufruf im Arbeitsordner oder mit Nummer: scripts/session-land.sh <nr>" ;;
  esac
fi
h_check_nr "$nr"

mkdir -p "$LOG_DIR"
LAND_LOG="$LOG_DIR/land-$nr.log"
printf '== %s Landen %s\n' "$(date '+%Y-%m-%d %H:%M:%S')" "$nr" >>"$LAND_LOG"
exec 3>&1 4>&2
exec > >(tee -a "$LAND_LOG") 2>&1
TEE_PID=$!

# Releases the lock, ends tee (bash 3.2 cannot wait for it, so poll for up to 5 s) and
# writes the last line to screen and log.
on_exit() {
  local rc=$? i=0
  h_lock_release
  exec 1>&3 2>&4
  while kill -0 "$TEE_PID" 2>/dev/null && [ "$i" -lt 50 ]; do
    sleep 0.1
    i=$((i + 1))
  done
  printf 'Ende: Exit-Code %s · Protokoll: %s\n' "$rc" "$LAND_LOG" >&3
  printf 'Ende: Exit-Code %s · Protokoll: %s\n' "$rc" "$LAND_LOG" >>"$LAND_LOG"
  exit "$rc"
}
trap on_exit EXIT
trap 'exit 130' INT TERM HUP

branch="$BRANCH_PREFIX$nr"
git show-ref --verify -q "refs/heads/$branch" || h_die 3 "Zweig $branch gibt es nicht."

wt=$(h_worktree_of_branch "$branch")
if [ -z "$wt" ]; then
  # Left-over branch without a folder: give it one, so the checks can run.
  wt="$MAIN_ROOT/$WORKTREE_DIR/$nr"
  [ ! -e "$wt" ] || h_die 3 "Ordner $wt gibt es schon, gehört aber nicht zu $branch."
  mkdir -p "$(dirname "$wt")"
  git -C "$MAIN_ROOT" worktree add -q "$wt" "$branch"
  if [ -n "$SETUP_CMD" ]; then
    h_require_cmd SETUP_CMD "$SETUP_CMD"
    (cd "$wt" && h_run_logged "$LOG_DIR/setup-$nr.log" bash -c "$SETUP_CMD") || h_die 3 "Einrichten von $wt fehlgeschlagen."
  fi
fi
cd "$wt"
h_load_config
h_require_cmd VERIFY_CMD "$VERIFY_CMD"
[ -n "$VERIFY_CMD" ] || h_die 3 "harness.conf: VERIFY_CMD ist leer."
STAND_MSG="docs: regenerate STAND.md for step $nr"

# --- Preconditions, before taking the lock ---
h_rebase_in_progress . && h_die 3 "In $wt läuft noch ein Rebase. Konflikt lösen, 'git rebase --continue', dann erneut landen."
changes=$(git status --porcelain)
[ -z "$changes" ] || h_die 3 "Arbeitsordner nicht sauber, erst committen:
$(printf '%s\n' "$changes" | head -n 10)"
git ls-files --error-unmatch "$STEPS_DIR/$nr.md" >/dev/null 2>&1 ||
  h_die 3 "Bericht $STEPS_DIR/$nr.md fehlt oder ist nicht committet. Ohne Bericht gilt der Schritt nicht als fertig."
[ "$(git rev-list --count "$MAIN_BRANCH..HEAD")" -gt 0 ] || h_die 3 "Zweig $branch hat nichts Neues gegenüber $MAIN_BRANCH."

# Warns (does not block) about changed files outside the step's "berührt" column.
check_scope() {
  local rows row pats adr f p ok out='' n
  rows=$(h_plan_rows)
  row=$(h_row_of "$nr" "$rows")
  if [ -z "$row" ]; then
    h_warn "Schritt $nr steht nicht in der Plan-Tabelle; Pfade werden nicht geprüft."
    return 0
  fi
  pats=$(h_row_field "$row" 6 | tr -d '`' | sed 's/ · /,/g' | tr ',; ' '\n\n\n' | sed 's|^\./||; /^$/d')
  printf '%s\n' "$pats" | grep -qixE 'alles|\*' && return 0
  for n in $(h_row_field "$row" 7 | sed 's/[[:space:]]*–[[:space:]]*/~/g' | tr -c '0-9~' ' '); do
    case "$n" in
      *~*) adr="$adr $(seq "$((10#${n%%~*}))" "$((10#${n#*~}))" 2>/dev/null | tr '\n' ' ')" ;;
      *) adr="$adr $((10#$n))" ;;
    esac
  done
  while read -r f; do
    [ -n "$f" ] || continue
    ok=0
    case "$f" in "$STEPS_DIR/$nr.md" | "$STAND_FILE") ok=1 ;; esac
    for n in ${adr:-}; do
      case "$f" in "$ADR_DIR/$(printf '%03d' "$n")-"*) ok=1 ;; esac
    done
    while read -r p; do
      [ "$ok" = 0 ] && [ -n "$p" ] || continue
      case "$p" in
        */) case "$f" in "$p"*) ok=1 ;; esac ;;
        *[*?[]*)
          # shellcheck disable=SC2053 # $p is a glob on purpose
          [[ $f == $p ]] && ok=1
          ;;
        *) case "$f" in "$p" | "$p"/*) ok=1 ;; esac ;;
      esac
    done <<EOF
$pats
EOF
    [ "$ok" = 1 ] || out="$out  $f
"
  done <<EOF
$(git diff --name-only "$MAIN_BRANCH...HEAD")
EOF
  [ -z "$out" ] || h_warn "Geändert, aber nicht unter „berührt“ von Schritt $nr:
${out}Wenn das Absicht war, im Bericht begründen."
  return 0
}

# Exit code 0 when the branch changed something and every changed file is documentation
# (under docs/ or ending in .md); such steps are landed without browser tests (ADR-054).
docs_only() {
  local f any=0
  while read -r f; do
    [ -n "$f" ] || continue
    any=1
    case "$f" in docs/* | *.md) ;; *) return 1 ;; esac
  done <<EOF
$(git diff --name-only "$MAIN_BRANCH...HEAD")
EOF
  [ "$any" = 1 ]
}

# Lets a rebase pass when the only conflict is the generated STAND.md (main's copy wins;
# it is regenerated right after). Returns 1 if a real conflict is left.
rebase_onto_main() {
  local log="$LOG_DIR/rebase-$nr.log" conflicts
  mkdir -p "$LOG_DIR"
  git rebase "$MAIN_BRANCH" >"$log" 2>&1 && return 0
  if ! h_rebase_in_progress .; then
    tail -n 10 "$log" >&2
    return 1
  fi
  while h_rebase_in_progress .; do
    conflicts=$(git diff --name-only --diff-filter=U)
    [ "$conflicts" = "$STAND_FILE" ] || return 1
    git checkout -q --ours -- "$STAND_FILE"
    git add -- "$STAND_FILE"
    if git diff --cached --quiet; then
      git rebase --skip >>"$log" 2>&1 && return 0
    else
      GIT_EDITOR=true git rebase --continue >>"$log" 2>&1 && return 0
    fi
  done
  return 0
}

h_lock_acquire "$nr"
h_info "Sperre genommen, lande Schritt $nr."

on=$(git -C "$MAIN_ROOT" symbolic-ref --short -q HEAD || true)
[ "$on" = "$MAIN_BRANCH" ] || h_die 3 "Im Hauptordner ist '$on' ausgecheckt statt $MAIN_BRANCH."
[ -z "$(git -C "$MAIN_ROOT" status --porcelain --untracked-files=no)" ] ||
  h_die 3 "Im Hauptordner gibt es ungesicherte Änderungen; dort wird nicht gebaut. Bitte den Nutzer fragen."

attempt=0
while :; do
  attempt=$((attempt + 1))
  [ "$attempt" -le 3 ] || h_die 3 "$MAIN_BRANCH hat sich dreimal während der Prüfung bewegt; bitte nachsehen."
  base=$(git rev-parse "$MAIN_BRANCH")

  # A STAND commit left by an aborted run is dropped; it is regenerated anyway.
  if [ "$(git log -1 --format=%s)" = "$STAND_MSG" ]; then
    git reset -q --keep HEAD~1
  fi

  if ! rebase_onto_main; then
    h_info "Konflikt beim Rebase auf $MAIN_BRANCH in:"
    git diff --name-only --diff-filter=U | sed 's/^/  /'
    h_info "Im Ordner $wt lösen, 'git add' + 'git rebase --continue', dann erneut landen."
    exit 2
  fi
  h_info "Rebase auf $MAIN_BRANCH ($(git rev-parse --short "$base")) ok."
  # main may have brought a new harness.conf (e.g. another VERIFY_CMD).
  h_load_config
  h_require_cmd VERIFY_CMD "$VERIFY_CMD"
  [ "$attempt" -gt 1 ] || check_scope

  "$HERE/stand.sh"
  if [ -n "$(git status --porcelain -- "$STAND_FILE")" ]; then
    git add -- "$STAND_FILE"
    git commit -q -m "$STAND_MSG"
  fi

  "$HERE/wait-for-load.sh"
  fast=''
  if docs_only; then
    h_info "Nur Doku geändert: Prüfung ohne Browser-Tests."
    fast=1
  fi
  h_info "Prüfe: $VERIFY_CMD"
  set +e
  VERIFY_SCHNELL=$fast APP_E2E_PORT=$(h_port_for "$wt") APP_E2E_WORKERS=$E2E_WORKERS bash -c "$VERIFY_CMD"
  rc=$?
  set -e
  if [ "$rc" != 0 ]; then
    [ "$(git log -1 --format=%s)" != "$STAND_MSG" ] || git reset -q --keep HEAD~1
    h_info "Prüfung rot (Exit-Code $rc). Nichts wurde eingefügt; der Zweig ist auf $MAIN_BRANCH umgesetzt."
    exit 1
  fi

  [ "$(git rev-parse "$MAIN_BRANCH")" = "$base" ] && break
  h_warn "$MAIN_BRANCH hat sich während der Prüfung bewegt; noch einmal."
done

git -C "$MAIN_ROOT" merge -q --ff-only "$branch" ||
  h_die 3 "Vorspulen von $MAIN_BRANCH im Hauptordner fehlgeschlagen (Dateien im Weg?). Zweig bleibt stehen."
h_info "Gelandet: $MAIN_BRANCH @ $(git rev-parse --short "$MAIN_BRANCH")."

cd "$MAIN_ROOT"
h_save_leftovers "$wt" "$LOG_DIR/nachlass-$nr"
git worktree remove --force "$wt" || h_warn "Ordner $wt konnte nicht entfernt werden."
git branch -q -d "$branch" || h_warn "Zweig $branch konnte nicht gelöscht werden."
rm -f "$LOG_DIR/rebase-$nr.log" "$LOG_DIR/setup-$nr.log"
h_lock_release
h_info "Aufgeräumt. Der Arbeitsordner ist weg; weiter im Hauptordner: cd $MAIN_ROOT"
