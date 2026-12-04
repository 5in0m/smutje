#!/usr/bin/env bash
# port.sh [<ordner>] – prints the browser-test port of a worktree (default: the current one).
# The same formula is documented in harness.conf so test configs can compute it themselves.

HERE=$(cd "$(dirname "$0")" && pwd -P)
# shellcheck source=lib.sh
. "$HERE/lib.sh"
h_load_config
h_port_for "${1:-$HARNESS_ROOT}"
