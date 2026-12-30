#!/usr/bin/env bash
# risa.json's landPrepare hook: what `risa check-and-land` runs once the branch holds the trunk, before anything
# goes to GitHub. The bundle budget, when the branch changes what the web bundle is built from: a few bytes over
# are told here in a minute or two, not after a whole GitHub run. Its build is ignored by git, so it changes nothing.
#   land-prepare.sh WORKTREE TRUNK
set -euo pipefail
worktree=$1 trunk=$2
cd "$worktree"
changed=$(git diff --name-only --no-renames "$trunk...HEAD")
# As check-body.sh's bundle_path, less the tests, which no bundle holds.
if ! grep -vE '\.(test\.tsx?|md)$|/test/' <<< "$changed" |
  grep -qE '^(apps/web/|packages/|pnpm-lock\.yaml$|pnpm-workspace\.yaml$|(.*/)?package\.json$)'; then
  echo "bundle budget: nothing here changes the web bundle"
  exit 0
fi
exec risa lease run --expect 120 -- node scripts/build/check.mjs
