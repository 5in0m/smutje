#!/usr/bin/env bash
# smoke.test.sh – runs deploy/smoke.sh against a fake docker on PATH (ADR-015).
# Run: bash deploy/smoke.test.sh   Exit code 0 when all cases pass.

set -u
SMOKE=$(cd "$(dirname "$0")" && pwd -P)/smoke.sh
TMP=$(mktemp -d "${TMPDIR:-/tmp}/smoke-test.XXXXXX")
trap 'rm -rf "$TMP"' EXIT
fails=0 count=0

# Fake docker: answers "exec <c> wget …" and "exec <c> sh -c …" like the real container,
# steered by FAKE_HEALTH (ok/bad) and FAKE_JS_TYPE.
mkdir -p "$TMP/bin"
cat >"$TMP/bin/docker" <<'FAKE'
#!/bin/sh
[ "$1" = exec ] || exit 2
shift 2
case "$1" in
  sh) echo index-abc.js ;;
  wget)
    for url; do :; done
    case "$url" in
      */api/health) [ "${FAKE_HEALTH:-ok}" = ok ] && echo '{"ok":true}' || exit 1 ;;
      */assets/*) printf '  HTTP/1.1 200 OK\n  Content-Type: %s\n' "${FAKE_JS_TYPE:-text/javascript}" >&2 ;;
      *) printf '  HTTP/1.1 200 OK\n  Content-Type: text/html; charset=utf-8\n' >&2 ;;
    esac
    ;;
  *) exit 2 ;;
esac
FAKE
chmod +x "$TMP/bin/docker"

# expect <exit code> <description> [VAR=value …]
expect() {
  local want=$1 what=$2 got
  shift 2
  count=$((count + 1))
  env PATH="$TMP/bin:$PATH" SMOKE_TRIES=2 SMOKE_SLEEP=0 "$@" sh "$SMOKE" probe >/dev/null 2>&1
  got=$?
  if [ "$got" != "$want" ]; then
    fails=$((fails + 1))
    printf 'FALSCH: %s: erwartet %s, bekam %s\n' "$what" "$want" "$got"
  fi
}

expect 0 'alles gut'
expect 1 'Health nie gut' FAKE_HEALTH=bad
expect 1 'JS mit text/plain' FAKE_JS_TYPE=text/plain

if [ "$fails" != 0 ]; then
  printf 'Fälle: %s, falsch: %s\n' "$count" "$fails"
  exit 1
fi
