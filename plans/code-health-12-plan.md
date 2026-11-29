# Plan: Code health 12 (comments that say what the code does, in the packages)

> Source PRD: [`plans/code-health-12-prd.md`](code-health-12-prd.md). User-story numbers (US) refer to it. Backlog item B-1090. Topic `code-health-12`. Follow-on item filed at planning: B-1117.

## Status

**From the user:** none yet.

**Landing mode:** run everything through (started run-through by the dispatcher). Slice agents on opus.

**Now (2026-11-29):** wave 5 landed in dev through PR #408 (dev f1167d2a9) at tier integration (run 46251774546), without Codex review (out of credits); report filed. Slice 5 worktree removed; hot files back to the guard alone. `SWEPT` now has `packages/data/` as one prefix. Next: wave 6 (slice 6, the `LEFT` retry and the whole-tree collapse). At its start re-check running topics (`risa backlog prd list`): `LEFT` holds only free-limits-2 files (`packages/auth/src/limits.ts`, `tickets.ts`, `packages/data/src/db/schema/auth/legalAcceptance.ts`, `oauth.ts`, `user.ts`) plus code-health-8's 36 `fixes-ui` files under `apps/web/app/`; set hot files to the guard plus the `LEFT` files slice 6 retries. When slice 6 merges, `risa backlog done B-1090`; at that landing note what stays in `LEFT` on B-1117 and fold docs (handbook _Docs at landing_), then `risa rm code-health-12`. Lessons: run Prettier after every _Status_ edit; `risa backlog done` marks an item ready at once, so don't run it before the last slice; dev moves fast, so rerun `risa sync` if `risa pr` asks for a merge; land carries a full green over a dev sync with a components recheck.

| Slice | Wave | State   | Merge into `prd/code-health-12` (slice commits) |
| ----- | ---- | ------- | ----------------------------------------------- |
| 1     | 1    | landed  | 93c65dff8 (549102efd)                           |
| 2     | 2    | landed  | 81ec88e1e (518daafea)                           |
| 3     | 3    | landed  | 62946ec88 (25d887abb)                           |
| 4     | 4    | landed  | 5c6cf3bbb (2ff1f884b)                           |
| 5     | 5    | landed  | 4f154fee9 (825f59b63)                           |
| 6     | 6    | planned |                                                 |

**Backlog:** claim B-1090 when slice 1 starts; `risa backlog done` it when slice 6 merges.

## Architectural decisions

Durable decisions every slice follows:

- **Only comment lines change.** No code, string, test assertion, import or formatting change; every existing test passes unchanged. A line that can't lose its reference without a code change is left and added to `LEFT` with `why: "code"`. SQL migrations are not touched.
- **How to rewrite** (the PRD's _Decisions_): drop a parenthetical that only names a plan (`(connectors PRD)`, `(admin slice 3)`; `(data-rights PRD, B-290)` keeps `(B-290)`); reword a sentence whose subject is a plan into what the code does (read the code around it for that); a test or seed section header names the feature (`// --- Conditions ---`), keeping its dashes to the same width; keep everything else in the comment, backlog and spec ids included. Never delete a comment that says anything besides the reference. A bare topic name without "PRD" (`(appointments-2)`) is B-1117's: leave it unless it sits in a line you are rewriting anyway.
- **Skip running topics' hot files.** At the slice's start, `risa backlog prd list` gives the topics in state `running` and their hot prefixes. A file in the slice's folders under one of those prefixes is not edited: it goes into `LEFT` with that topic's name. Topics that start while the slice runs don't count.
- **The guard is the check.** `scripts/build/planRefs.test.mjs` is every slice's narrow check. Each slice appends its prefixes to `SWEPT` and its skipped files to `LEFT`; nothing else in the file changes until slice 6's collapse. Its date rule (`CUTOFF`) is unchanged.
- **The counts below are from 2026-11-29**; a slice sweeps whatever the matcher finds in its folders when it starts.

## How to run this plan

- **Waves:** 1 → 2 → 3 → 4 → 5 → 6, one slice each: every slice edits the guard file, which is also its check.
- **Slice size, a written exception:** slices change about 30 to 70 files each (35 to 86 comment lines), past the ~4-file guideline and the commit hook's 12-file warning. Only comment lines change, so an agent's context grows with the lines it rewrites, not the files; `code-health-8` ran six slices this size (up to 75 lines in 54 files) green. The hook's warning is expected on every slice, and `check-plan.mjs`'s files flag is expected on each.
- **Hot files, per wave:** when a slice starts, the orchestrator sets the row's hot files to that slice's prefixes plus the guard (`risa backlog prd set code-health-12 hot=scripts/build/planRefs.test.mjs,<the slice's prefixes>`), so a topic starting meanwhile sees them; between waves it's the guard alone.
- **Gates:** the tier the check plan proposes; no browser checks (nothing a screen does changes).
- **Shared files inside a wave:** none (one slice a wave).
- **Files other topics have hot:** skipped while that topic runs (above). Seed files under `packages/data/src/db/seeds/` are shared registries: edit only comment lines, never the order or the entries.
- **Docs at landing (the orchestrator):** `docs/agents/loop.md` already names the guard's `SWEPT`/`LEFT`; nothing new unless slice 6's collapse changes what it says. Note the `LEFT` entries that remain on B-1117 (`risa backlog note B-1117 …`).
- **When it's done:** the guard's count line shows what is left (the `LEFT` files, and bare topic names for B-1117).

---

## Slice 1: The API package

Stack: no · Reads: docs/agents/loop.md, docs/domain/api.md · Tests: unit · Blocked by: none · Check: scripts/build/planRefs.test.mjs

**Backlog:** B-1090. **User stories:** 1, 2, 4.

**What to build**

- Sweep `packages/api/` (about 82 lines in 70 files: `src/admin/`, `src/calendars/`, `src/care-groups/`, `src/connectors/`, the `src/sync*.int.test.ts` files and the other top-level `src/` files). At planning `free-limits-2` held `src/callLimits.ts` and `src/care-groups/groups.ts`, and `med-intervals` held `src/connectors/tools/`: skip those whose topic still runs.
- Append `packages/api/` to `SWEPT` in `scripts/build/planRefs.test.mjs`; skipped files to `LEFT`.

**Acceptance criteria**

- [ ] The guard's repository case passes with `packages/api/` in `SWEPT`, and `LEFT` gains only skipped hot files.
- [ ] `risa check` passes.

**Blocks:** 2.

## Slice 2: The auth and notifications packages, and the data package's scripts

Stack: no · Reads: docs/agents/loop.md, docs/domain/auth.md, docs/domain/notifications.md · Tests: unit · Blocked by: 1 · Check: scripts/build/planRefs.test.mjs

**Backlog:** B-1090. **User stories:** 1, 2, 4.

**What to build**

- Sweep `packages/auth/` (about 17 lines in 15 files), `packages/notifications/` (about 14 lines in 13 files, `src/templates/` included) and `packages/data/scripts/` (4 lines in 4 files). At planning `free-limits-2` held two auth files (its tickets and limits): skip them if it still runs.
- Append the three prefixes to `SWEPT`; skipped files to `LEFT`.

**Acceptance criteria**

- [ ] The guard's repository case passes with `packages/auth/`, `packages/notifications/` and `packages/data/scripts/` in `SWEPT`.
- [ ] `risa check` passes.

**Blocks:** 3.

## Slice 3: The data package's smaller folders

Stack: no · Reads: docs/agents/loop.md, docs/domain/data-layer.md · Tests: unit · Blocked by: 2 · Check: scripts/build/planRefs.test.mjs

**Backlog:** B-1090. **User stories:** 1, 2, 4.

**What to build**

- Sweep `packages/data/src/` `constants/`, `domain/`, `errors/`, `google/`, `models/`, `permissions/` and `utils/`, and any `packages/data/src/` top-level file (about 43 lines in 37 files). `data-rights-2` (on hold at planning) lists `src/errors/care-groups.ts`: skip it only if that topic is running.
- Append each prefix to `SWEPT`; skipped files to `LEFT`.

**Acceptance criteria**

- [ ] The guard's repository case passes with the seven prefixes in `SWEPT`.
- [ ] `risa check` passes.

**Blocks:** 4.

## Slice 4: The data package's database folder

Stack: no · Reads: docs/agents/loop.md, docs/domain/data-layer.md · Tests: unit · Blocked by: 3 · Check: scripts/build/planRefs.test.mjs

**Backlog:** B-1090. **User stories:** 1, 2, 4.

**What to build**

- Sweep the TypeScript under `packages/data/src/db/` (about 83 lines in 63 files: `schema/` by area, `seeds/`, `roles/`, and the top-level `*.int.test.ts`); SQL migrations stay as they are. At planning `free-limits-2` held `schema/auth/`, `schema/care-groups/inviteRules.ts` and `migrations/`, and `med-intervals` held `schema/medications/`: skip those whose topic still runs. Comments in schema files don't reach generated migrations.
- Append `packages/data/src/db/` to `SWEPT`; skipped files to `LEFT`.

**Acceptance criteria**

- [ ] The guard's repository case passes with `packages/data/src/db/` in `SWEPT`.
- [ ] `risa check` passes.

**Blocks:** 5.

## Slice 5: The data package's services

Stack: no · Reads: docs/agents/loop.md, docs/domain/data-layer.md · Tests: unit · Blocked by: 4 · Check: scripts/build/planRefs.test.mjs

**Backlog:** B-1090. **User stories:** 1, 2, 4.

**What to build**

- Sweep `packages/data/src/services/` (about 86 lines in 65 files, the `*.int.test.ts` files included). At planning `med-intervals` held two services (medications, assistant actions), and `code-health-7` and `data-rights-2` (both on hold) list some: skip each running topic's hot files.
- Append `packages/data/src/services/` to `SWEPT`; skipped files to `LEFT`. If no plan-naming line is left under `packages/data/` outside `LEFT`, replace the finer prefixes under `packages/data/` with `packages/data/` itself.

**Acceptance criteria**

- [ ] The guard's repository case passes with `packages/data/src/services/` (or `packages/data/`) in `SWEPT`.
- [ ] `risa check` passes.

**Blocks:** 6.

## Slice 6: The left-over retry and the whole-tree prefixes

Stack: no · Reads: docs/agents/loop.md · Tests: unit · Blocked by: 5 · Check: scripts/build/planRefs.test.mjs

**Backlog:** B-1090. **User stories:** 2, 3, 4, 5.

**What to build**

- Retry every `LEFT` entry whose topic is no longer running (at planning: 36 `fixes-ui` files from `code-health-8` under `apps/web/app/` `components/entry/`, `components/medications/`, `lib/medications/`, `routes/app/groups/settings/`, `routes/app/groups/timeline/`, `routes/app/layout/`, `routes/marketing/`, about 40 lines, plus whatever slices 1 to 5 skipped): sweep it and remove it from `LEFT`. A file now hot for a different running topic gets that topic's name instead. Remove the entries `staleLeft` lists.
- The collapse: for each of `apps/`, `packages/` and `scripts/`, if `LEFT` has no file under it and no plan-naming line is left under it, replace its prefixes in `SWEPT` with the tree's prefix; otherwise keep the finer prefixes.
- Report the `LEFT` entries that remain (the orchestrator notes them on B-1117).

**Acceptance criteria**

- [ ] The guard's repository case passes with `SWEPT` collapsed where `LEFT` allows, and `LEFT` holds only files hot for a topic still running (none stale).
- [ ] `risa check` passes.

**Blocks:** nothing.
