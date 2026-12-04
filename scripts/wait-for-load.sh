#!/usr/bin/env bash
# wait-for-load.sh [<grenze>] [<sekunden>] – waits until the 1-minute load is below the limit.
# Defaults from harness.conf (LOAD_MAX, LOAD_WAIT_MAX). Always exits 0: after the time limit
# it warns and lets the caller go on, because a busy machine is not a failure of the code.

HERE=$(cd "$(dirname "$0")" && pwd -P)
# shellcheck source=lib.sh
. "$HERE/lib.sh"
h_load_config

load1() {
  local v
  if [ -r /proc/loadavg ]; then
    cut -d ' ' -f1 /proc/loadavg
    return
  fi
  v=$(sysctl -n vm.loadavg 2>/dev/null | awk '{ print $2 }') || true
  if [ -n "$v" ]; then
    printf '%s\n' "$v"
    return
  fi
  # macOS sandbox may refuse sysctl; uptime works ("load averages: 1.10 1.22 1.23").
  uptime | sed -n 's/.*load average[s]*: *//p' | awk '{ gsub(",", "", $1); print $1 }'
}

limit=${1:-$LOAD_MAX}
if [ -z "$limit" ]; then
  cpus=$(getconf _NPROCESSORS_ONLN 2>/dev/null || echo 4)
  limit=$((cpus / 2))
  [ "$limit" -ge 2 ] || limit=2
fi
max_wait=${2:-$LOAD_WAIT_MAX}

waited=0
told=0
while :; do
  now=$(load1)
  [ -n "$now" ] || exit 0
  if awk -v l="$now" -v m="$limit" 'BEGIN { exit !(l < m) }'; then
    [ "$told" = 0 ] || h_info "Last $now, weiter."
    exit 0
  fi
  if [ "$waited" -ge "$max_wait" ]; then
    h_warn "Last noch $now (Grenze $limit) nach ${max_wait}s; es geht trotzdem weiter."
    exit 0
  fi
  if [ "$told" = 0 ]; then
    h_info "Rechner ausgelastet (Last $now, Grenze $limit), warte …"
    told=1
  fi
  sleep 10
  waited=$((waited + 10))
done
