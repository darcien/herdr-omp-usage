#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"

app="${HERDR_APP_HOME:-${XDG_CONFIG_HOME:-$HOME/.config}/herdr-app}"
version="$(herdr-app --version | awk '{ print $NF }')"
theme="$(jq -c .theme "$app/layouts/.state/main.json" 2>/dev/null || echo null)"

layout="$(mktemp)"
trap 'rm -f "$layout"' EXIT
jq --arg version "$version" --argjson theme "$theme" -f layout.jq "$app/layouts/main.json" > "$layout"

herdr-app check mods/usage
mkdir -p "$app/mods/usage"
cp mods/usage/*.js mods/usage/mod.json "$app/mods/usage/"
cp "$layout" "$app/layouts/usage.json"
