<!-- Caretook's steps for Risa's landing skill: `risa doc landing` prints both. -->

- **A sync that brings `dev`'s migration:** keep `dev`'s, regenerate yours on top (`pnpm datastore:generate`), reread its SQL order, then `pnpm datastore:reset` on your own stack ([rules across PRDs](orchestrator.md#rules-across-prds)).
- **Seeds and shared registries:** append, never reorder (`timelineEntries.ts` ids follow position). The files in `.gitattributes` merge by union, which can bring back a removed entry: read each after a merge.
- **On the finished wave,** once all its work is merged: `pnpm exec vitest run --project project:unit scripts/build/staticText` (parts that each fit the bundle budget can break it together).
- **Browser checks:** only what `risa browser --changed --base dev` names, with `--timeout`; never `--suite` unless the user asks ([check](check.md)).
- **Doc budgets** (`scripts/project/doc-budget.config.mjs`; `pnpm docs:budget`): `land` refuses, even with `--force`, a branch that grew an over-budget doc. Trim at least what you fold in.
- **Component test files added:** `node scripts/ci/shards.mjs refresh <run-id>…` on several green CI runs, so the shards and the ceiling know them ([components](../domain/components.md#component-tests)).
- **The gate's verdicts:** `green` lands. A `flake` lands and is filed, unless it is in a file the branch touched. `file` and `brake` land only when blame gives every failure to `dev` and files it; a `dev` brake also needs `--fixes B-<n>`, its item. `infra` and unknown refuse and print the retry. `time` refuses (exit 6): trim, never raise the ceiling.
- **Tiers** come from `scripts/project/check-plan-rules.json`; `--tier none` over a real proposal is refused.
