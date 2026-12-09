#!/usr/bin/env bash
# Called by the publish job of the manual Release workflow on GitHub's Ubuntu runner.
set -euo pipefail

version=$(jq -er '.version' manifest.json)
if [[ ! "$version" =~ ^(0|[1-9][0-9]*)(\.(0|[1-9][0-9]*)){2}$ ]]; then
  echo "::error::manifest.json needs a major.minor.patch version."
  exit 1
fi
tag="v$version"
archive="$RUNNER_TEMP/github-pr-file-filter.zip"
# The build job packaged this commit. Refuse a ZIP that says otherwise.
if [[ "$(unzip -p "$archive" manifest.json | jq -er '.version')" != "$version" ]]; then
  echo "::error::The built ZIP is not version $version."
  exit 1
fi
releases=$(gh api --paginate --slurp "repos/$GITHUB_REPOSITORY/releases?per_page=100")

# Compare numeric versions, including on retries of older workflow runs.
latest=$(jq -r '.[][] | select(.draft == false) | .tag_name |
  select(test("^v[0-9]+[.][0-9]+[.][0-9]+$"))' <<< "$releases" | sort -V | tail -1)
if [[ -n "$latest" && "$(printf '%s\n' "$latest" "$tag" | sort -V | tail -1)" == "$latest" ]]; then
  echo "::error::Version $tag must be newer than published version $latest."
  exit 1
fi

if git show-ref --verify --quiet "refs/tags/$tag"; then
  if [[ "$(git rev-parse "refs/tags/$tag^{commit}")" != "$GITHUB_SHA" ]]; then
    echo "::error::Tag $tag already points to another commit."
    exit 1
  fi
else
  gh api --method POST "repos/$GITHUB_REPOSITORY/git/refs" \
    -f ref="refs/tags/$tag" -f sha="$GITHUB_SHA" --silent
fi

# Start from a clean draft. An existing one is an interrupted run, or carries
# notes and files that this workflow did not produce.
drafts=$(jq -r --arg tag "$tag" '.[][] | select(.draft and .tag_name == $tag) | .id' <<< "$releases")
for id in $drafts; do
  gh api --method DELETE "repos/$GITHUB_REPOSITORY/releases/$id" --silent
done

# The ZIP is attached before publishing, so the release can be immutable.
gh release create "$tag" "$archive" --verify-tag --target "$GITHUB_SHA" --draft --generate-notes
gh release edit "$tag" --draft=false --latest
