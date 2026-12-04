#!/usr/bin/env bash
# deploy-server.test.sh – runs scripts/deploy-server.sh against a fake ssh and pnpm on PATH (ADR-015).
# Checks that the transferred staging folder is readable on the server (mode 755) and the compose file is filled in.
# Run: bash scripts/deploy-server.test.sh   Exit code 0 when all checks pass.

set -u
SCRIPT=$(cd "$(dirname "$0")" && pwd -P)/deploy-server.sh
DEPLOY=$(cd "$(dirname "$0")/.." && pwd -P)/deploy
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT
fails=0

# A throwaway git repository on main with the script and deploy/ files, so the clean-tree checks pass.
repo="$TMP/repo"
mkdir -p "$repo/scripts" "$TMP/bin" "$TMP/remote"
cp "$SCRIPT" "$repo/scripts/deploy-server.sh"
cp -R "$DEPLOY" "$repo/deploy"
git -C "$repo" init -q -b main
git -C "$repo" add -A
git -C "$repo" -c user.name=test -c user.email=test@example.invalid commit -q -m init

# Fake pnpm: build creates dist/ and dist-server/, everything else does nothing.
cat >"$TMP/bin/pnpm" <<'FAKE'
#!/bin/sh
if [ "$1" = build ]; then
  mkdir -p dist dist-server
  echo x >dist/index.html
  echo x >dist-server/index.js
fi
exit 0
FAKE

# Fake ssh: logs the arguments, unpacks the tar stream like the server would, fails the probe build.
cat >"$TMP/bin/ssh" <<'FAKE'
#!/bin/bash
echo "$*" >>"$FAKE_CALLS"
cmd="${*: -1}"
case "$cmd" in
  *"sudo tar -C"*)
    mkdir -p "$FAKE_REMOTE/neu"
    tar -C "$FAKE_REMOTE/neu" -xpf - # -p: root (sudo) restores the modes, so does the fake
    ;;
  *"docker build"*) exit 1 ;;
esac
exit 0
FAKE
chmod +x "$TMP/bin/pnpm" "$TMP/bin/ssh"

env PATH="$TMP/bin:$PATH" FAKE_CALLS="$TMP/calls.log" FAKE_REMOTE="$TMP/remote" \
  APP_DEPLOY_TARGET=test@example.invalid APP_DEPLOY_KEY=/dev/null \
  APP_REMOTE_DIR=/srv/demo APP_PUBLIC_URL=https://demo.example.invalid/ \
  bash "$repo/scripts/deploy-server.sh" >"$TMP/out.log" 2>&1
got=$?

check() { # <description> <condition exit code>
  if [ "$2" = 0 ]; then echo "ok   $1"; else echo "FAIL $1"; fails=$((fails + 1)); fi
}

[ "$got" = 1 ]
check "script ends red when the probe build fails (exit $got)" $?

mode=$(stat -f %Lp "$TMP/remote/neu" 2>/dev/null || stat -c %a "$TMP/remote/neu" 2>/dev/null)
[ "$mode" = 755 ]
check "staging folder on the server has mode 755 (got ${mode:-none})" $?

grep -q 'container_name: demo' "$TMP/remote/neu/docker-compose.yml" 2>/dev/null &&
  ! grep -q '__' "$TMP/remote/neu/docker-compose.yml" 2>/dev/null
check "docker-compose.yml is filled in (container_name: demo, no placeholder)" $?

grep -q 'docker build' "$TMP/calls.log" 2>/dev/null
check "probe build was attempted" $?

if [ "$fails" != 0 ]; then
  echo "$fails check(s) failed"
  tail -n 20 "$TMP/out.log"
  exit 1
fi
