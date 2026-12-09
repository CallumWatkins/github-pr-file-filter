#!/usr/bin/env bash
# Rebuild vendor/ignore.js and its licence from the packages pinned in
# vendor/package-lock.json. With --check, compare instead of writing.
set -euo pipefail

mode="${1:-}"
if [[ $# -gt 1 || ( -n "$mode" && "$mode" != "--check" ) ]]; then
  echo "Usage: bash scripts/vendor.sh [--check]" >&2
  exit 2
fi

cd "$(dirname "${BASH_SOURCE[0]}")/../vendor"
# The lockfile's integrity hashes decide what is installed. No package scripts run.
npm ci --ignore-scripts --no-audit --no-fund

built=$(mktemp -d)
trap 'rm -rf "$built"' EXIT
# esbuild writes its working-directory-relative paths into the bundle, so it must run from vendor/.
./node_modules/.bin/esbuild ignore-entry.js --bundle --format=iife \
  --global-name=PRFilePatterns --log-level=warning --outfile="$built/ignore.js"
cp node_modules/ignore/LICENSE-MIT "$built/ignore-LICENSE"

if [[ "$mode" == "--check" ]]; then
  failed=0
  for name in ignore.js ignore-LICENSE; do
    if ! diff -u "$name" "$built/$name" > "$built/$name.diff"; then
      failed=1
      echo "::error file=vendor/$name::vendor/$name differs from a rebuild of the pinned packages."
      head -40 "$built/$name.diff"
    fi
  done
  if [[ $failed -ne 0 ]]; then
    echo "Run bash scripts/vendor.sh and commit the result." >&2
    exit 1
  fi
  echo "vendor/ignore.js and vendor/ignore-LICENSE match the pinned packages."
else
  cp "$built/ignore.js" "$built/ignore-LICENSE" .
  echo "Rebuilt vendor/ignore.js and vendor/ignore-LICENSE."
fi
