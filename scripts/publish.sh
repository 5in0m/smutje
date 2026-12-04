#!/usr/bin/env bash
# publish.sh – exports the main branch without workshop files (.publishignore), checks the export
# (block list, paths, mail addresses, gitleaks, dead links, verify run) and commits it with a tag
# into a local clone of the public repository. Never pushes (ADR-066).
# Run: scripts/publish.sh <MAJOR.MINOR.PATCH>   or   scripts/publish.sh --probe (export only)
# Exit codes: 0 done · 1 finding or verify run red, nothing committed · 3 precondition missing.
# Settings (environment): PUBLISH_REF (main), PUBLISH_DIR (<root>/privat/oeffentlich),
# PUBLISH_SPERRLISTE (<dir>/sperrliste.txt), PUBLISH_GITLEAKS_CMD, PUBLISH_VERIFY_CMD.

set -u

say() { printf '%s\n' "$*"; }
stop() {
  printf 'publish: %s\n' "$2" >&2
  exit "$1"
}

GITLEAKS_IMAGE='ghcr.io/gitleaks/gitleaks:v8.30.1@sha256:c00b6bd0aeb3071cbcb79009cb16a60dd9e0a7c60e2be9ab65d25e6bc8abbb7f'

probe=0
version=
case "${1:-}" in
  --probe) probe=1 ;;
  '') stop 3 'Aufruf: scripts/publish.sh <Version, z. B. 0.1.0> | --probe' ;;
  *) version=$1 ;;
esac
if [ "$probe" = 0 ] && ! printf '%s' "$version" | grep -Eq '^[0-9]+\.[0-9]+\.[0-9]+$'; then
  stop 3 "Version hat nicht die Form MAJOR.MINOR.PATCH: $version"
fi

here=$(cd "$(dirname "$0")" && pwd -P)
common=$(git -C "$here" rev-parse --path-format=absolute --git-common-dir 2>/dev/null) ||
  stop 3 'Kein Git-Repository gefunden.'
root=$(dirname "$common")
ref=${PUBLISH_REF:-main}
work=${PUBLISH_DIR:-$root/privat/oeffentlich}
[ -n "$work" ] || stop 3 'PUBLISH_DIR ist leer.'
sperrliste=${PUBLISH_SPERRLISTE:-$work/sperrliste.txt}
export_dir=$work/export
pruef_dir=$work/pruef
clone=$work/smutje

# --- preconditions -------------------------------------------------------------------------
if [ ! -f "$sperrliste" ] || ! grep -Eqv '^[[:space:]]*(#|$)' "$sperrliste"; then
  stop 3 "Sperrliste fehlt oder ist leer: $sperrliste. Eine Zeile je Begriff, z. B. Domain, Namen, Ort."
fi
if [ -z "${PUBLISH_GITLEAKS_CMD:-}" ] && ! docker info >/dev/null 2>&1; then
  stop 3 'Docker antwortet nicht (für gitleaks nötig).'
fi
ident=$(git -C "$root" var GIT_AUTHOR_IDENT 2>/dev/null) || stop 3 'Keine Identität für den Commit.'
author_name=$(printf '%s' "$ident" | sed -E 's/^(.*) <[^>]*>.*$/\1/')
author_mail=$(printf '%s' "$ident" | sed -E 's/^.*<([^>]*)>.*$/\1/')
case "$author_mail" in
  *@users.noreply.github.com) ;;
  *) stop 3 'Commit-Adresse ist keine noreply-Adresse von GitHub.' ;;
esac
git -C "$root" rev-parse -q --verify "$ref^{commit}" >/dev/null || stop 3 "Quelle $ref gibt es nicht."

# --- export --------------------------------------------------------------------------------
mkdir -p "$work" || stop 3 "Arbeitsordner lässt sich nicht anlegen: $work"
rm -rf "$export_dir" "$pruef_dir"
mkdir -p "$export_dir"
git -C "$root" archive "$ref" | tar -x -C "$export_dir"
[ "${PIPESTATUS[0]}${PIPESTATUS[1]}" = 00 ] || stop 3 "Export von $ref fehlgeschlagen."
[ -f "$export_dir/.publishignore" ] || stop 3 ".publishignore fehlt in $ref."

ignored=()
while IFS= read -r line || [ -n "$line" ]; do
  line=${line%$'\r'}
  line=${line%"${line##*[![:space:]]}"}
  case "$line" in '' | '#'*) continue ;; esac
  case "$line" in
    *..* | /* | *'*'*) stop 3 ".publishignore: unzulässige Zeile: $line" ;;
  esac
  ignored+=("$line")
done <"$export_dir/.publishignore"
for path in "${ignored[@]}"; do rm -rf "${export_dir:?}/$path"; done

if [ "$probe" = 0 ]; then
  node -e '
    const fs = require("node:fs");
    const [file, version] = process.argv.slice(1);
    const pkg = JSON.parse(fs.readFileSync(file, "utf8"));
    pkg.version = version;
    fs.writeFileSync(file, JSON.stringify(pkg, null, 2) + "\n");
  ' "$export_dir/package.json" "$version" || stop 3 'Version in package.json ließ sich nicht setzen.'
fi

# --- checks --------------------------------------------------------------------------------
findings=$work/befunde.txt
: >"$findings"
note() { printf '%s\n' "$*" >>"$findings"; }

# a. block list: only file and line, never the term itself
clean_list=$work/sperrliste.bereinigt
grep -Ev '^[[:space:]]*(#|$)' "$sperrliste" | sed -E 's/[[:space:]]+$//' >"$clean_list"
(cd "$export_dir" && grep -rnIiF -f "$clean_list" . || true) | cut -d: -f1,2 | sed 's|^\./||' |
  while IFS= read -r hit; do note "Sperrliste: $hit"; done
rm -f "$clean_list"

# b. personal paths (the pattern is written so that this file does not match itself)
(cd "$export_dir" && grep -rnIE '/User[s]/|/hom[e]/[a-z]' . || true) | cut -d: -f1,2 | sed 's|^\./||' |
  while IFS= read -r hit; do note "Pfad: $hit"; done

# c. mail addresses: only made-up or GitHub noreply addresses
(cd "$export_dir" && grep -rnIoE '[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}' . || true) | sed 's|^\./||' |
  while IFS= read -r hit; do
    addr=${hit#*:*:}
    domain=$(printf '%s' "${addr##*@}" | tr '[:upper:]' '[:lower:]')
    case "$addr" in
      # erfunden, Test (allowed by the user in R3): a calendar id, a header injection value and
      # user info in URLs that the tests reject
      erfunden123@group.calendar.google.com | a@b.org | pw@openrouter.ai | user@openrouter.ai) continue ;;
    esac
    case "$domain" in
      users.noreply.github.com | example.org | example.com | example.net | *.test | *.invalid | *.example) ;;
      *) note "Mail-Adresse: $hit" ;;
    esac
  done

# d. gitleaks
gitleaks_log=$work/gitleaks.log
if [ -n "${PUBLISH_GITLEAKS_CMD:-}" ]; then
  (cd "$export_dir" && bash -c "$PUBLISH_GITLEAKS_CMD") >"$gitleaks_log" 2>&1
else
  docker run --rm -v "$export_dir:/repo:ro" "$GITLEAKS_IMAGE" dir /repo \
    --config /repo/.gitleaks.toml --redact --no-banner --verbose --exit-code 1 >"$gitleaks_log" 2>&1
fi
[ $? = 0 ] || note "gitleaks: Treffer oder Fehler; Protokoll: $gitleaks_log"

# e. relative links in Markdown must point to an existing file or folder
while IFS= read -r -d '' md; do
  rel=${md#"$export_dir"/}
  dir=$(dirname "$md")
  { grep -noE '\]\([^)[:space:]]+\)' "$md" || true; } | while IFS= read -r hit; do
    lineno=${hit%%:*}
    target=${hit#*:](}
    target=${target%)}
    case "$target" in *://* | mailto:* | '#'*) continue ;; esac
    target=${target%%#*}
    if [ "${target#/}" != "$target" ]; then base=$export_dir; else base=$dir; fi
    [ -e "$base/$target" ] || note "Link: $rel:$lineno → $target"
  done
done < <(find "$export_dir" -name '*.md' -type f -print0)

if [ -s "$findings" ]; then
  say "Befunde ($(wc -l <"$findings" | tr -d ' ')), nichts committet:"
  cat "$findings"
  exit 1
fi
rm -f "$findings"

# --- verify run in a copy, so export/ stays free of node_modules and build output -------------
pruef_log=$work/pruef.log
cp -R "$export_dir" "$pruef_dir"
if ! (cd "$pruef_dir" && bash -c "${PUBLISH_VERIFY_CMD:-pnpm install --frozen-lockfile --offline && pnpm verify --schnell}") \
  >"$pruef_log" 2>&1; then
  stop 1 "Prüflauf im Export rot; Protokoll: $pruef_log"
fi

if [ "$probe" = 1 ]; then
  say "Export zum Durchsehen: $export_dir"
  exit 0
fi

# --- commit into the local clone -----------------------------------------------------------
if [ ! -d "$clone/.git" ]; then
  git init -q -b main "$clone" || stop 3 "Klon lässt sich nicht anlegen: $clone"
fi
[ -z "$(git -C "$clone" status --porcelain)" ] || stop 3 "Klon ist nicht sauber: $clone"
git -C "$clone" rev-parse -q --verify "refs/tags/v$version" >/dev/null && stop 3 "Tag v$version gibt es schon."
last=$(git -C "$clone" tag -l 'v*' | sort -V | tail -1)
if [ -n "$last" ] && [ "$(printf '%s\n%s\n' "$last" "v$version" | sort -V | tail -1)" != "v$version" ]; then
  stop 3 "Version $version ist nicht größer als $last."
fi

has_head=0
git -C "$clone" rev-parse -q --verify HEAD >/dev/null && has_head=1
[ "$has_head" = 0 ] || git -C "$clone" rm -rq .
(cd "$export_dir" && tar -cf - .) | (cd "$clone" && tar -xf -)
# --force: the export holds only tracked files, even those its own .gitignore names.
git -C "$clone" add -A --force

# Nothing new: the only change would be the version in package.json.
if [ "$has_head" = 1 ] && git -C "$clone" diff --cached --quiet -- . ':(exclude)package.json' &&
  git -C "$clone" show HEAD:package.json | node -e '
    const fs = require("node:fs");
    const [file, version] = process.argv.slice(1);
    const old = JSON.parse(fs.readFileSync(0, "utf8"));
    old.version = version;
    process.exit(JSON.stringify(old, null, 2) + "\n" === fs.readFileSync(file, "utf8") ? 0 : 1);
  ' "$clone/package.json" "$version"; then
  git -C "$clone" checkout -q HEAD -- package.json
  stop 3 'Nichts Neues seit dem letzten Tag.'
fi

as_author=(-c "user.name=$author_name" -c "user.email=$author_mail")
git -C "$clone" "${as_author[@]}" commit -q -m "Release v$version" || stop 1 'Commit fehlgeschlagen.'
git -C "$clone" "${as_author[@]}" tag -a "v$version" -m "Smutje $version" || stop 1 'Tag fehlgeschlagen.'

if ! git -C "$clone" remote get-url origin >/dev/null 2>&1; then
  # split so that the mail check does not take the SSH address for a mail address
  say "Erst einmal: git -C $clone remote add origin git@""github.com:5in0m/smutje.git"
fi
say "Veröffentlicht: v$version in $clone (noch nicht hochgeladen)"
say "Durchsehen: git -C $clone show --stat HEAD"
say "Hochladen (du selbst): ! git -C $clone push --follow-tags origin main"
