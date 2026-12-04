#!/usr/bin/env bash
# selbst.test.sh – checks the files for running Smutje from source: compose without placeholders and
# with the hardening, example .env without values, same Node version and an exact pnpm (ADR-034);
# the published image in compose and the pinned image workflow (ADR-067).
# With Docker it also lets Compose read the file; without Docker that part is skipped, like the container part.
# Run: bash deploy/selbst.test.sh   Exit code 0 when all cases pass.

set -u
DIR=$(cd "$(dirname "$0")" && pwd -P)
COMPOSE=$DIR/compose.selbst.yml
ENV_EXAMPLE=$DIR/env.beispiel
DOCKERFILE=$DIR/Dockerfile.selbst
WORKFLOW=$DIR/../.github/workflows/image.yml
fails=0 count=0

# check <description> <command …>: the case passes when the command succeeds.
check() {
  local what=$1
  shift
  count=$((count + 1))
  if ! "$@" >/dev/null 2>&1; then
    fails=$((fails + 1))
    printf 'FALSCH: %s\n' "$what"
  fi
}

# Lines without comments, so a word in a comment does not count.
code() { grep -vE '^[[:space:]]*#' "$1"; }
has() { code "$1" | grep -qE -- "$2"; }
lacks() { ! code "$1" | grep -qE -- "$2"; }
# all_pinned <file>: no uses: line ends in anything but @ and a 40-character commit id (comment allowed).
all_pinned() { ! code "$1" | grep -E '^[[:space:]-]+uses:' | grep -qvE '@[0-9a-f]{40}( +#.*)?$'; }

for file in "$COMPOSE" "$ENV_EXAMPLE" "$DOCKERFILE"; do
  check "${file##*/} da" test -f "$file"
done
check 'compose: read_only: true' has "$COMPOSE" '^[[:space:]]+read_only: true$'
check 'compose: cap_drop ALL' has "$COMPOSE" '^[[:space:]]+- ALL$'
check 'compose: no-new-privileges' has "$COMPOSE" 'no-new-privileges:true'
check 'compose: ports' has "$COMPOSE" '^[[:space:]]+ports:'
check 'compose: keine Platzhalter' lacks "$COMPOSE" '__[A-Z][A-Z_]*__'
check 'compose: image von ghcr.io' has "$COMPOSE" '^[[:space:]]+image: ghcr\.io/'
check 'compose: weiter build:' has "$COMPOSE" '^[[:space:]]+build:'

# The workflow that publishes the image (ADR-067): every action pinned by its full commit id.
check 'image.yml da' test -f "$WORKFLOW"
check 'image.yml: uses: vorhanden' has "$WORKFLOW" '^[[:space:]-]+uses:'
check 'image.yml: jedes uses: mit Commit-Kennung' all_pinned "$WORKFLOW"
check 'image.yml: zwei Plattformen' has "$WORKFLOW" 'platforms: linux/amd64,linux/arm64$'
check 'image.yml: Dockerfile.selbst' has "$WORKFLOW" 'file: deploy/Dockerfile\.selbst$'
check 'image.yml: nur öffentlich' has "$WORKFLOW" '^[[:space:]]+if: .*!github\.event\.repository\.private'

check 'env.beispiel: SMUTJE_DATA_KEY= ohne Wert' has "$ENV_EXAMPLE" '^SMUTJE_DATA_KEY=$'
check 'env.beispiel: keine weiteren Werte' lacks "$ENV_EXAMPLE" '^[A-Z_]+=.+'

own=$(code "$DIR/Dockerfile" | sed -n 's/^FROM node:\([^ ]*\).*/\1/p' | head -n 1)
froms=$(code "$DOCKERFILE" | grep -cE '^FROM ')
same=$(code "$DOCKERFILE" | grep -cE "^FROM node:${own//./\\.}( |$)")
check 'Dockerfile.selbst: zwei FROM' test "$froms" = 2
check "Dockerfile.selbst: beide FROM mit node:$own" test "$same" = 2
check 'Dockerfile.selbst: pnpm@ mit exakter Version' has "$DOCKERFILE" 'pnpm@[0-9]+\.[0-9]+\.[0-9]+( |$)'

# Compose as installed: the plugin (docker compose) or the standalone program (docker-compose).
compose_cmd=()
if docker info >/dev/null 2>&1; then
  if docker compose version >/dev/null 2>&1; then
    compose_cmd=(docker compose)
  elif command -v docker-compose >/dev/null 2>&1; then
    compose_cmd=(docker-compose)
  fi
fi
if [ ${#compose_cmd[@]} -gt 0 ]; then
  # A copy with an example .env beside it, as the guide describes; the real .env is never read.
  TMP=$(mktemp -d "${TMPDIR:-/tmp}/selbst-test.XXXXXX")
  trap 'rm -rf "$TMP"' EXIT
  mkdir "$TMP/deploy"
  cp "$COMPOSE" "$DOCKERFILE" "$TMP/deploy/"
  cp "$ENV_EXAMPLE" "$TMP/.env"
  check 'compose config -q' "${compose_cmd[@]}" -f "$TMP/deploy/compose.selbst.yml" config -q
else
  printf 'skip  compose config (kein Docker)\n'
fi

if [ "$fails" != 0 ]; then
  printf 'Fälle: %s, falsch: %s\n' "$count" "$fails"
  exit 1
fi
