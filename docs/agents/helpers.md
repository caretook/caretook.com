<!-- Printed after Risa's helpers skill, as it opens: `risa doc helpers --extras`. -->

- **Say in each brief to keep searches out of `packages/data/src/db/migrations/meta`** (33 MB of generated snapshots, denied by `.claude/settings.json`). `rg` skips it by `.ignore`; a shell's `grep -r` doesn't: give it `--exclude-dir=meta`, or use `git grep <text> -- ':!packages/data/src/db/migrations/meta'`.
