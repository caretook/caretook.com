<!-- Caretook's steps for Risa's landing skill: `risa doc landing` prints both. -->

- **A builder lands by one call** (Risa 0.30 and later), as a job: `risa job run --label land -- risa check-and-land <topic> -m "<subject>"`.
  - **Before the first call:** `risa browser --changed --base dev --timeout <s>`: no landing in `dev` runs browser checks in CI.
  - **After a red run:** fix first; never call it again unchanged.
  - **For the lines to try,** run `risa ready` yourself: the command doesn't.
  - **If the command itself fails,** land by the skill's earlier steps (_A topic's wave_; `risa land` still takes a builder) and tell the coordinator at once.
- **A sync that brings `dev`'s migration:** keep `dev`'s, regenerate yours on top (`pnpm datastore:generate`), reread its SQL order, then `pnpm datastore:reset` on your own stack ([rules across PRDs](orchestrator.md#rules-across-prds)).
- **Seeds and shared registries:** append, never reorder (`timelineEntries.ts` ids follow position). The files in `.gitattributes` merge by union, which can bring back a removed entry: read each after a merge.
- **On the finished wave,** once all its work is merged, when its CI tier is below `unit`: `pnpm exec vitest run --project project:unit scripts/build/staticText` (parts that each fit the bundle budget can break it together).
- **Browser checks:** only what `risa browser --changed --base dev` names, with `--timeout`; never `--suite` unless the user asks ([check](check.md)).
- **Doc budgets** (`scripts/project/doc-budget.config.mjs`; `pnpm docs:budget`): `land` refuses, even with `--force`, a branch that grew an over-budget doc. Trim at least what you fold in.
- **Component test files added:** `node scripts/ci/shards.mjs refresh <run-id>…` on several green CI runs, so the shards and the ceiling know them ([components](../domain/components.md#component-tests)).
- **The gate's verdicts:** `green` lands. A `flake` lands and is filed, unless it is in a file the branch touched. `file` and `brake` land only when blame gives every failure to `dev` and files it; a `dev` brake also needs `--fixes B-<n>`, its item: when `dev`'s own lint or static check is what broke, run `staticCheck` (`risa.json`) by hand first, since a landing leaves it to GitHub. `infra` and unknown refuse and print the retry.
- **`time`, a tier over its ceiling** (`scripts/ci/ceilings.json`: components, unit), **lands with a warning:** times are reported, never refused. So whoever lands it reports it, `risa report "<tier> is <n> s over its ceiling" --kind inefficiency --evidence "<the files the verdict job's summary names>"`: it becomes an item. Trim; never raise the ceiling.
- **Tiers** come from `scripts/project/check-plan-rules.json`; `--tier none` over a real proposal is refused.
