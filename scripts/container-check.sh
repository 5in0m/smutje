#!/usr/bin/env bash
# container-check.sh – builds the container locally and runs deploy/smoke.sh against it, with
# the same options as the probe in scripts/deploy-server.sh (ADR-015). Needs a running Docker.
# Names carry the worktree's port, so parallel sessions do not clash; a trap removes everything.
set -euo pipefail

cd "$(dirname "$0")/.."
id="smutje-check-$(bash scripts/port.sh)"
stage=$(mktemp -d "${TMPDIR:-/tmp}/smutje-check.XXXXXX")

cleanup() {
  docker rm -f "$id" >/dev/null 2>&1 || true
  docker volume rm "$id-data" >/dev/null 2>&1 || true
  docker image rm "$id:local" >/dev/null 2>&1 || true
  rm -rf "$stage"
}
trap cleanup EXIT
cleanup
mkdir -p "$stage"

# The compose file is checked before the slow build. Its placeholders are filled with made-up
# values here, as scripts/deploy-server.sh does with the real ones; nothing of it leaves $stage.
if docker compose version >/dev/null 2>&1; then
  compose=(docker compose)
else
  compose=(docker-compose)
fi
sed -e 's#__APP_NAME__#smutje-check#g' -e 's#__APP_HOST__#smutje.example.invalid#g' \
  -e 's#__PROXY_NETWORK__#proxy-check#g' -e 's#__CERT_RESOLVER__#resolver-check#g' \
  -e 's#__MIDDLEWARES__#middleware-check@file#g' deploy/docker-compose.yml >"$stage/docker-compose.yml"
if ! "${compose[@]}" -f "$stage/docker-compose.yml" --project-directory "$stage" config -q; then
  echo "deploy/docker-compose.yml is not valid for Docker Compose." >&2
  exit 1
fi

pnpm -s build >/dev/null
cp deploy/Dockerfile "$stage/"
cp -R dist "$stage/dist"
cp -R dist-server "$stage/dist-server"

docker build -q -t "$id:local" "$stage" >/dev/null
# The server needs a data key (ADR-007); this one is made up and only lives in the check.
docker run -d --name "$id" --read-only --tmpfs /tmp --cap-drop ALL \
  --security-opt no-new-privileges:true -v "$id-data:/data" \
  -e SMUTJE_DATA_KEY=AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA "$id:local" >/dev/null
if ! sh deploy/smoke.sh "$id"; then
  docker logs --tail 50 "$id" >&2 || true
  exit 1
fi
