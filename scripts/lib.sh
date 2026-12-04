# shellcheck shell=bash
# lib.sh – shared helpers for the session scripts: config, worktrees, plan table, reports, port, lock,
# leftovers of removed worktrees.
# Plain bash 3.2 + git + POSIX tools, so it runs on a stock macOS as well as on Linux.

set -euo pipefail
export LC_ALL=C

h_die() {
  local code=$1
  shift
  printf 'FEHLER: %s\n' "$*" >&2
  exit "$code"
}
h_warn() { printf 'WARNUNG: %s\n' "$*" >&2; }
h_info() { printf '%s\n' "$*"; }

# Loads harness.conf of the current checkout and resolves the shared paths.
h_load_config() {
  HARNESS_ROOT=$(git rev-parse --show-toplevel 2>/dev/null) || h_die 3 "Kein Git-Repository: $(pwd)"
  HARNESS_ROOT=$(cd "$HARNESS_ROOT" && pwd -P)
  MAIN_BRANCH=main
  VERIFY_CMD=''
  SETUP_CMD=''
  LOAD_MAX=''
  LOAD_WAIT_MAX=900
  LOCK_WAIT_MAX=3600
  PORT_BASE=4200
  PORT_RANGE=800
  E2E_WORKERS=2
  CLEANUP_REGENERABLE='node_modules dist dist-server test-results playwright-report blob-report coverage .data-e2e'
  WORKTREE_DIR=.claude/worktrees
  BRANCH_PREFIX=schritt/
  PLAN_FILE=docs/PLAN.md
  STEPS_DIR=docs/schritte
  ADR_DIR=docs/adr
  STAND_FILE=docs/STAND.md
  ACCEPT_FILE=docs/ABNAHME.md
  if [ -f "$HARNESS_ROOT/harness.conf" ]; then
    # shellcheck source=/dev/null
    . "$HARNESS_ROOT/harness.conf"
  fi
  GIT_COMMON=$(cd "$HARNESS_ROOT" && cd "$(git rev-parse --git-common-dir)" && pwd -P)
  MAIN_ROOT=$(git worktree list --porcelain | awk '/^worktree /{print substr($0, 10); exit}')
  MAIN_ROOT=$(cd "$MAIN_ROOT" && pwd -P)
  LOCK_DIR="$GIT_COMMON/harness-land.lock"
  LOG_DIR="$GIT_COMMON/harness-logs"
}

# Refuses commands that are still template placeholders.
h_require_cmd() {
  local name=$1 value=$2
  case "$value" in
    *'{{'*) h_die 3 "harness.conf: $name ist noch ein Platzhalter. Erst eintragen, dann erneut starten." ;;
  esac
}

# Step numbers become branch and file names: letters, digits, dot, dash, underscore.
h_check_nr() {
  local nr=$1
  case "$nr" in
    '' | .* | -* | *..* | 000*) h_die 3 "Ungültige Schrittnummer: '$nr'" ;;
  esac
  [[ $nr =~ ^[A-Za-z0-9._-]+$ ]] || h_die 3 "Ungültige Schrittnummer: '$nr'"
}

# Path of the worktree that has the branch checked out, or nothing.
h_worktree_of_branch() {
  git worktree list --porcelain | awk -v b="branch refs/heads/$1" '
    /^worktree / { p = substr($0, 10) }
    $0 == b { print p; exit }'
}

h_step_branches() {
  git for-each-ref --format='%(refname:short)' "refs/heads/${BRANCH_PREFIX%/}/" "refs/heads/$BRANCH_PREFIX*" 2>/dev/null | sort -u
}

h_rebase_in_progress() {
  local d
  for d in rebase-merge rebase-apply; do
    [ -d "$(git -C "${1:-.}" rev-parse --git-path "$d")" ] && return 0
  done
  return 1
}

# Plan text: from a ref (e.g. main) or, without ref, from the current checkout.
h_plan_text() {
  if [ -n "${1:-}" ]; then
    git show "$1:$PLAN_FILE" 2>/dev/null || true
  elif [ -f "$HARNESS_ROOT/$PLAN_FILE" ]; then
    cat "$HARNESS_ROOT/$PLAN_FILE"
  fi
}

# All rows of every plan table whose header starts with "Nr." and has a "berührt" column.
# Output, tab-separated: nr, inhalt, modell, nach, parallel, beruehrt, adr ("" for "–").
h_plan_rows() {
  h_plan_text "${1:-}" | awk '
    function trim(s) { gsub(/^[ \t]+|[ \t]+$/, "", s); return s }
    function cells(line, arr,   n, i) {
      gsub(/\\\|/, "\001", line)
      sub(/^[ \t]*\|/, "", line); sub(/\|[ \t]*$/, "", line)
      n = split(line, arr, "|")
      for (i = 1; i <= n; i++) {
        arr[i] = trim(arr[i]); gsub(/\001/, "|", arr[i]); gsub(/\t/, " ", arr[i])
      }
      return n
    }
    function get(i,   v) {
      if (i == 0) return ""
      v = c[i]
      if (v == "-" || v == "–" || v == "—") v = ""
      return v
    }
    $0 !~ /^[ \t]*\|/ { state = 0; next }
    {
      n = cells($0, c)
      if (state == 1) { state = 2; next }
      if (state == 0) {
        h = tolower(c[1]); gsub(/[*`]/, "", h)
        if (h ~ /^nr\.?$/ && index(tolower($0), "berührt")) {
          ci_nr = 1; ci_in = ci_mo = ci_na = ci_pa = ci_be = ci_ad = 0
          for (i = 2; i <= n; i++) {
            h = tolower(c[i]); gsub(/[*`]/, "", h)
            if (h ~ /^inhalt/) ci_in = i
            else if (h ~ /^modell/) ci_mo = i
            else if (h ~ /^nach/) ci_na = i
            else if (h ~ /^parallel/) ci_pa = i
            else if (index(h, "berührt") == 1) ci_be = i
            else if (h ~ /^adr/) ci_ad = i
          }
          state = 1
        }
        next
      }
      nr = c[ci_nr]; gsub(/[*`]/, "", nr)
      if (!match(nr, /[A-Za-z0-9][A-Za-z0-9._-]*/)) next
      nr = substr(nr, RSTART, RLENGTH)
      if (seen[nr]++) next
      print nr "\t" get(ci_in) "\t" get(ci_mo) "\t" get(ci_na) "\t" get(ci_pa) "\t" get(ci_be) "\t" get(ci_ad)
    }'
}

# One field (1-based) of the row for a step, from rows given on stdin-like text.
h_row_field() { printf '%s\n' "$1" | cut -f "$2"; }
h_row_of() { printf '%s\n' "$2" | awk -F '\t' -v n="$1" '$1 == n { print; exit }'; }

# Expands a "nach"/"parallel zu" cell to known step numbers, one per line.
# Understands lists ("H1, H2"), ranges in table order ("H1–H4", "3 bis 5") and ignores prose.
h_expand_steps() {
  local cell=$1 rows=$2 all tok a b
  all=$(printf '%s\n' "$rows" | cut -f1)
  for tok in $(printf '%s' "$cell" |
    sed 's/[[:space:]]*–[[:space:]]*/~/g; s/[[:space:]]bis[[:space:]]/~/g' |
    tr -c 'A-Za-z0-9._~-' ' '); do
    tok=${tok%.}
    case "$tok" in
      *~*)
        a=${tok%%~*}
        b=${tok#*~}
        b=${b%.}
        [ -n "$a" ] && [ -n "$b" ] || continue
        printf '%s\n' "$all" | awk -v a="$a" -v b="$b" '$0 == a { on = 1 } on { print } $0 == b { exit }'
        ;;
      *)
        printf '%s\n' "$all" | grep -Fxq -- "$tok" && printf '%s\n' "$tok"
        ;;
    esac
  done
  return 0
}

# A step is done when its report exists: on a ref (git) or, without ref, in the checkout.
h_step_done() {
  if [ -n "${2:-}" ]; then
    git cat-file -e "$2:$STEPS_DIR/$1.md" 2>/dev/null
  else
    [ -f "$HARNESS_ROOT/$STEPS_DIR/$1.md" ]
  fi
}

# Dependencies of a step that are not done yet, one per line.
h_missing_deps() {
  local nr=$1 rows=$2 ref=${3:-} row d
  row=$(h_row_of "$nr" "$rows")
  for d in $(h_expand_steps "$(h_row_field "$row" 4)" "$rows"); do
    [ "$d" = "$nr" ] && continue
    h_step_done "$d" "$ref" || printf '%s\n' "$d"
  done
  return 0
}

# Lines of one "## " section of a report (heading prefix match), HTML comments removed.
h_report_section() {
  awk -v want="$2" '
    /<!--/ { inc = 1 }
    inc { if (/-->/) inc = 0; next }
    /^## / { insec = (index(substr($0, 4), want) == 1); next }
    /^# / { insec = 0; next }
    insec { print }' "$1"
}

# Last line of the acceptance file that starts with "- **<nr>:** " (number literal); nothing if
# there is none or the file is missing.
h_accept_line() {
  local file=$HARNESS_ROOT/$ACCEPT_FILE
  [ -f "$file" ] || return 0
  awk -v p="- **$1:** " 'index($0, p) == 1 { l = $0 } END { if (l != "") print l }' "$file"
}

# Shortens text to about $2 bytes, cutting at a space so no UTF-8 character is split.
h_shorten() {
  printf '%s' "$1" | awk -v max="$2" '{
    if (length($0) <= max) { print; exit }
    s = substr($0, 1, max); sub(/ [^ ]*$/, "", s); print s " …"; exit }'
}

# Port for browser tests, derived from the physical worktree path (see harness.conf).
h_port_for() { h_port_of_path "$(cd "$1" && pwd -P)"; }
h_port_of_path() {
  local path=$1 h=2166136261 b
  for b in $(printf '%s' "$path" | od -An -tu1 -v); do
    h=$((((h ^ b) * 16777619) & 0xFFFFFFFF))
  done
  printf '%s\n' $((PORT_BASE + h % PORT_RANGE))
}

h_mtime() { stat -c %Y "$1" 2>/dev/null || stat -f %m "$1" 2>/dev/null || date +%s; }

# --- Landing lock: one directory in the shared .git, created atomically with mkdir. ---

h_lock_owner() {
  local s
  s=$(cat "$LOCK_DIR/step" 2>/dev/null || echo '?')
  printf 'Schritt %s (Prozess %s)' "$s" "$(cat "$LOCK_DIR/pid" 2>/dev/null || echo '?')"
}

# True when the lock's process is gone. Unknown cases count as alive (safe side).
h_lock_stale() {
  local pid host err cmd
  [ -d "$LOCK_DIR" ] || return 1
  pid=$(cat "$LOCK_DIR/pid" 2>/dev/null || true)
  if [ -z "$pid" ]; then
    # Owner is between mkdir and writing its pid; only an old empty lock is stale.
    [ $(($(date +%s) - $(h_mtime "$LOCK_DIR"))) -gt 60 ]
    return
  fi
  host=$(cat "$LOCK_DIR/host" 2>/dev/null || true)
  [ "$host" = "$(hostname)" ] || return 1
  if err=$(kill -0 "$pid" 2>&1); then
    # Alive, unless the pid was reused by an unrelated program.
    cmd=$(ps -p "$pid" -o command= 2>/dev/null) || return 1
    case "$cmd" in *session-land*) return 1 ;; esac
    return 0
  fi
  case "$err" in *[Nn]o\ such\ process*) return 0 ;; esac
  return 1
}

# Removes a stale lock. A second mkdir mutex makes sure two waiters never both break it.
h_lock_break_stale() {
  local brk="$LOCK_DIR.break"
  if ! mkdir "$brk" 2>/dev/null; then
    [ $(($(date +%s) - $(h_mtime "$brk"))) -gt 60 ] && rmdir "$brk" 2>/dev/null
    return 0
  fi
  if h_lock_stale; then
    h_warn "Verwaiste Sperre entfernt: $(h_lock_owner)."
    rm -rf "$LOCK_DIR"
  fi
  rmdir "$brk"
}

h_lock_acquire() {
  local step=$1 waited=0 told=0
  H_LOCK_HELD=0
  while ! mkdir "$LOCK_DIR" 2>/dev/null; do
    h_lock_break_stale
    [ -d "$LOCK_DIR" ] || continue
    if [ "$told" = 0 ]; then
      h_info "Warte: gerade landet $(h_lock_owner)."
      told=1
    fi
    [ "$waited" -lt "$LOCK_WAIT_MAX" ] ||
      h_die 4 "Sperre nach ${LOCK_WAIT_MAX}s noch belegt von $(h_lock_owner). Mit scripts/session-status.sh nachsehen."
    sleep 3
    waited=$((waited + 3))
  done
  H_LOCK_HELD=1
  printf '%s\n' "$(hostname)" >"$LOCK_DIR/host"
  printf '%s\n' "$step" >"$LOCK_DIR/step"
  printf '%s\n' "$$" >"$LOCK_DIR/pid"
}

h_lock_release() {
  if [ "${H_LOCK_HELD:-0}" = 1 ] && [ "$(cat "$LOCK_DIR/pid" 2>/dev/null)" = "$$" ]; then
    rm -rf "$LOCK_DIR"
  fi
  H_LOCK_HELD=0
}

# Runs a command quietly into a log file; on failure shows the last lines.
h_run_logged() {
  local log=$1
  shift
  mkdir -p "$LOG_DIR"
  if "$@" >"$log" 2>&1; then return 0; fi
  local rc=$?
  tail -n 25 "$log" >&2
  h_info "(vollständiges Protokoll: $log)" >&2
  return "$rc"
}

# --- Leftovers: files git does not track are saved before a worktree is removed. ---

# True when one part of the path (split at "/", a trailing "/" does not count) is a name
# from CLEANUP_REGENERABLE.
h_is_regenerable() {
  local path="/${1%/}/" name
  for name in $CLEANUP_REGENERABLE; do
    case "$path" in *"/$name/"*) return 0 ;; esac
  done
  return 1
}

# Moves untracked and ignored entries of folder $1 (except regenerable ones) to $2, keeping
# subfolders. Takes $2.2, $2.3 … when $2 exists. Says one line when it moved something.
h_save_leftovers() {
  local dir=$1 dest=$2 f n=0 i=2
  [ -d "$dir" ] || return 0
  while [ -e "$dest" ]; do
    dest="$2.$i"
    i=$((i + 1))
  done
  while IFS= read -r -d '' f; do
    f=${f%/}
    [ -n "$f" ] || continue
    h_is_regenerable "$f" && continue
    [ -e "$dir/$f" ] || [ -L "$dir/$f" ] || continue
    mkdir -p "$(dirname "$dest/$f")"
    mv "$dir/$f" "$dest/$f"
    n=$((n + 1))
  done < <({
    git -C "$dir" ls-files -z --others --exclude-standard
    git -C "$dir" ls-files -z --others --ignored --exclude-standard --directory
  } | sort -zu)
  [ "$n" = 0 ] || h_info "Nachlass gesichert: $n Einträge in $dest"
  return 0
}
