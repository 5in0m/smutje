#!/bin/sh
# smoke.sh <container> – checks a running Smutje container from inside: /api/health, the page
# and one script file with the right content types (ADR-015). POSIX sh, runs on the server
# (DOCKER='sudo docker') and locally. Waits up to SMOKE_TRIES × SMOKE_SLEEP seconds for health.
set -u

c=${1:?usage: smoke.sh <container>}
DOCKER=${DOCKER:-docker}
tries=${SMOKE_TRIES:-30}
pause=${SMOKE_SLEEP:-2}
base=http://127.0.0.1:8080

# $DOCKER stays unquoted on purpose: it may be "sudo docker".
in_c() { $DOCKER exec "$c" "$@"; }
headers() { in_c wget -q -S -O /dev/null "$base$1" 2>&1; }

i=0
until in_c wget -q -O - "$base/api/health" 2>/dev/null | grep -q '"ok":true'; do
  i=$((i + 1))
  if [ "$i" -ge "$tries" ]; then
    echo 'smoke: /api/health antwortet nicht' >&2
    exit 1
  fi
  sleep "$pause"
done

if ! headers / | grep -qi 'content-type: text/html'; then
  echo 'smoke: content-type von / falsch' >&2
  exit 1
fi

js=$(in_c sh -c 'ls /app/dist/assets/*.js | head -1 | xargs basename' 2>/dev/null)
if [ -z "$js" ]; then
  echo 'smoke: Skriptdatei unter /app/dist/assets falsch' >&2
  exit 1
fi
if ! headers "/assets/$js" | grep -qi 'content-type: .*javascript'; then
  echo "smoke: content-type von /assets/$js falsch" >&2
  exit 1
fi

echo "smoke: ok $c"
