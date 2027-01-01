#!/usr/bin/env bash
# risa.json's landPrepare hook: what `risa check-and-land` runs once the branch holds the trunk, before anything
# goes to GitHub. The bundle budget, when the branch changes what the web bundle is built from: a few bytes over
# are told here in a minute or two, not after a whole GitHub run. Its build is ignored by git, so it changes nothing.
# Before it, in seconds, the frozen lists of @caretook/data's exported names, when the branch changes what they list.
#   land-prepare.sh WORKTREE TRUNK
set -euo pipefail
worktree=$1 trunk=$2
# shellcheck source=bundle-path.sh
source "$(dirname "${BASH_SOURCE[0]}")/bundle-path.sh"
cd "$worktree"
changed=$(git diff --name-only --no-renames "$trunk...HEAD")
if grep -Eq '^packages/data/src/(domain|db/schema)/.*\.ts$' <<< "$changed"; then
  pnpm exec vitest run --project data:unit packages/data/src/domain/domain.test.ts \
    packages/data/src/db/schema/schemaExports.test.ts
fi
while IFS= read -r file; do
  # The tests and docs beside the code are in no bundle.
  [[ $file =~ \.(test\.tsx?|md)$|/test/ ]] || ! bundle_path "$file" || exec risa lease run --expect 120 -- node scripts/build/check.mjs
done <<< "$changed"
echo "bundle budget: nothing here changes the web bundle"
