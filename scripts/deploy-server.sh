#!/usr/bin/env bash
# Checks, builds and ships the app to a server. All server details come from the environment (deploy.md).
# The new version first runs as a probe next to the old one; only a green probe is swapped in (ADR-015).
set -euo pipefail

: "${APP_DEPLOY_TARGET:?user@server}"
: "${APP_DEPLOY_KEY:?path to the ssh key}"
: "${APP_REMOTE_DIR:?app directory on the server}"
: "${APP_PUBLIC_URL:?public https url, with trailing slash}"

# Optional; the defaults fit the setup described in deploy.md.
APP_NAME="${APP_NAME:-$(basename "$APP_REMOTE_DIR")}"
APP_PROXY_NETWORK="${APP_PROXY_NETWORK:-proxy}"
APP_CERT_RESOLVER="${APP_CERT_RESOLVER:-http_resolver}"
APP_MIDDLEWARES="${APP_MIDDLEWARES:-secHeaders@file}"
APP_MAIN_BRANCH="${APP_MAIN_BRANCH:-main}"

if ! printf '%s' "$APP_NAME" | grep -qE '^[a-z0-9][a-z0-9-]*$'; then
  echo "APP_NAME must be lowercase letters, digits and dashes, got '${APP_NAME}'." >&2
  exit 1
fi

cd "$(dirname "$0")/.."

if [ -n "$(git status --porcelain)" ]; then
  echo "Working tree is not clean. Commit first." >&2
  exit 1
fi
if [ "$(git rev-parse --abbrev-ref HEAD)" != "$APP_MAIN_BRANCH" ]; then
  echo "Deploy only from the ${APP_MAIN_BRANCH} branch." >&2
  exit 1
fi

ssh_opts=(-i "$APP_DEPLOY_KEY" -o ConnectTimeout=15 -o ServerAliveInterval=5 -o ServerAliveCountMax=3 -o BatchMode=yes)
remote() { ssh "${ssh_opts[@]}" "$APP_DEPLOY_TARGET" "$@"; }

echo "== 1/7 check and build"
pnpm verify
pnpm build

echo "== 2/7 stage files"
stage="$(mktemp -d)"
trap 'rm -rf "$stage"' EXIT
# mktemp makes it 700; tar would copy that mode onto the folder on the server, and the deploy user could not enter it
chmod 755 "$stage"
cp deploy/Dockerfile deploy/docker-compose.yml deploy/smoke.sh "$stage/"
cp -R dist "$stage/dist"
cp -R dist-server "$stage/dist-server"
host="$(printf '%s' "$APP_PUBLIC_URL" | sed -E 's#^https://([^/]+)/?.*$#\1#')"
sed -i.bak \
  -e "s#__APP_NAME__#${APP_NAME}#g" \
  -e "s#__APP_HOST__#${host}#g" \
  -e "s#__PROXY_NETWORK__#${APP_PROXY_NETWORK}#g" \
  -e "s#__CERT_RESOLVER__#${APP_CERT_RESOLVER}#g" \
  -e "s#__MIDDLEWARES__#${APP_MIDDLEWARES}#g" \
  "$stage/docker-compose.yml"
rm "$stage/docker-compose.yml.bak"
# only the exact pattern, and not in comment lines (a comment may describe it)
for file in docker-compose.yml Dockerfile; do
  if grep -vE '^[[:space:]]*#' "$stage/$file" | grep -nE '__[A-Z][A-Z_]*__'; then
    echo "Unreplaced placeholder left in ${file}." >&2
    exit 1
  fi
done

echo "== 3/7 transfer next to the running version"
neu="${APP_REMOTE_DIR}.neu"
remote "sudo -n true && sudo rm -rf '${neu}' && sudo mkdir -p '${neu}'"
tar -C "$stage" -cf - . | remote "sudo tar -C '${neu}' -xf -"
remote "if [ -f '${APP_REMOTE_DIR}/.env' ]; then sudo cp -p '${APP_REMOTE_DIR}/.env' '${neu}/.env'; fi"

echo "== 4/7 probe: build and start the new version next to the old one"
probe="${APP_NAME}-probe"
remove_probe() { remote "sudo docker rm -f '${probe}' >/dev/null 2>&1; sudo docker volume rm '${probe}-data' >/dev/null 2>&1; true"; }
remove_probe
if ! remote "set -e
  cd '${neu}'
  sudo docker build -q -t '${APP_NAME}:neu' . >/dev/null
  set -- --read-only --tmpfs /tmp --cap-drop ALL --security-opt no-new-privileges:true -v '${probe}-data:/data'
  if [ -f .env ]; then set -- \"\$@\" --env-file .env; fi
  sudo docker run -d --name '${probe}' \"\$@\" '${APP_NAME}:neu' >/dev/null
  DOCKER='sudo docker' sh smoke.sh '${probe}'"; then
  remote "sudo docker logs --tail 50 '${probe}'" || true
  remove_probe
  echo "Probe fehlgeschlagen. Die alte Version läuft weiter." >&2
  exit 1
fi
remove_probe

# After the swap a failure only prints how to swap back; switching back stays manual (ADR-015).
swapped_failed() {
  echo "The new version is live but failed. To swap back to the previous one:" >&2
  echo "  ssh ${APP_DEPLOY_TARGET} \"sudo rm -rf '${neu}' && sudo mv '${APP_REMOTE_DIR}' '${neu}' && sudo mv '${APP_REMOTE_DIR}.alt' '${APP_REMOTE_DIR}' && cd '${APP_REMOTE_DIR}' && sudo docker compose up -d --build\"" >&2
  exit 1
}

echo "== 5/7 swap and start container"
remote "set -e
  if [ -d '${APP_REMOTE_DIR}' ]; then
    sudo rm -rf '${APP_REMOTE_DIR}.alt'
    sudo mv '${APP_REMOTE_DIR}' '${APP_REMOTE_DIR}.alt'
  fi
  sudo mv '${neu}' '${APP_REMOTE_DIR}'"
remote "sudo sh -c \"cd '${APP_REMOTE_DIR}' && docker compose up -d --build && docker image prune -f\"" || swapped_failed

echo "== 6/7 smoke test inside the container"
remote "cd '${APP_REMOTE_DIR}' && DOCKER='sudo docker' sh smoke.sh '${APP_NAME}'" || swapped_failed

echo "== 7/7 test from outside"
# a first deploy has to wait until the proxy has fetched the certificate
status=000
for _ in $(seq 1 18); do
  status="$(curl -s -o /dev/null -w '%{http_code}' --max-time 20 "$APP_PUBLIC_URL" || true)"
  [ "$status" = 200 ] && break
  sleep 5
done
if [ "$status" != 200 ]; then
  echo "Public url answered ${status}, expected 200." >&2
  swapped_failed
fi
curl -s -I --max-time 20 "$APP_PUBLIC_URL" | grep -qi '^content-security-policy:' || {
  echo "CSP header missing." >&2
  swapped_failed
}
echo "Deployed: ${APP_PUBLIC_URL}"
