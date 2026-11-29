# Plan: Code health 13 (comments that name a topic, swept)

> Source PRD: [`plans/code-health-13-prd.md`](code-health-13-prd.md). User-story numbers (US) refer to it. Backlog item B-1117. Topic `code-health-13`.

## Status

**From the user:** none yet.

**Landing mode:** run everything through (dispatcher start, 2026-11-29). Slices on opus (Opus 5.5).

**Wave 1:** landed in dev as 0946e43ba via PR #415 (CI full green, run 46262044129; Codex out of credits, --no-review).

**Wave 2:** landed in dev as 6843361 via PR #416 (2026-11-29), CI components green (run 46263425865, bdb39589); Codex out of credits, landed --no-review; report filed. Slice 2: 86 comment lines in 70 files, 8 prefixes appended to `NAMED`, `LEFT` unchanged. Worktree removed; hot files back to the guard alone. GitHub's GraphQL gave two transient 504s on `land`'s PR read; a retry went through.

**Wave 3:** landed in dev as 37eb90bfa via PR #417 (2026-11-29), CI components green (run 46264777813, 89945a85); Codex out of credits, landed --no-review; report filed. Slice 3: 62 comment lines in 39 files, `NAMED` has `apps/web/app/lib/`; `LEFT` gained three `lib/medications/` files (med-intervals; they still name `data-rights`, slice 6 retries). Worktree removed; hot files back to the guard alone.

**Wave 4:** landed in dev as 15bb3d6 via PR #419 (2026-11-29), CI components green (run 46267087996, dac235e9, after `risa sync --force` for the live B-1103 brake); Codex out of credits, landed --no-review; report filed. Slice 4: 66 comment lines in 49 files; `NAMED`'s 12 `apps/` entries collapsed to `apps/`; `LEFT` unchanged (the three `lib/medications/` files). Worktree removed; hot files back to the guard alone.

**Wave 5:** landed in dev as 7d4266a via PR #422 (2026-11-29), CI full green (run 46269097283, 96da5e3b, after `risa sync --force` for the live B-1103 brake); Codex out of credits, landed --no-review; report filed. Slice 5: 81 comment lines in 52 files; `NAMED` gained `packages/api/`, `packages/auth/`, `packages/notifications/`, `packages/data/src/db/`; `LEFT` unchanged (seven free-limits-2 files, three `lib/medications/`). Worktree removed; hot files back to the guard alone.

**Next (fresh session):** wave 6, the last: `risa backlog ingest`/`list`, `risa backlog prd list` for running topics (at wave 5: fixes-ui (marketing only), free-limits-2 holding the seven `LEFT` files: if still running, slice 6 keeps them in `LEFT`), set hot to the guard plus `packages/data/src/domain/`, `errors/`, `google/`, `permissions/`, `utils/`, `services/` and the `LEFT` files it retries, `risa slice code-health-13 6`, opus agent (paste the prompt text itself, plus a note naming the running topics' hot files). At landing: `risa backlog done B-1117` (or note remaining `LEFT` entries on it and keep it open), docs: `docs/agents/loop.md`'s guard line gains "or a topic's name" if slice 6 merged the lists; then `risa rm code-health-13` last. `land` refuses while the B-1103 brake is live and dev moved: `risa sync --force`, CI again, land. GitHub's GraphQL 504s often on `risa pr`/`land`: retry.

**Lesson:** after hand-editing the Status table, run `pnpm exec prettier --write` on the plan before a CI run.

| Slice | Wave | State   | Merge into `prd/code-health-13` (slice commits) |
| ----- | ---- | ------- | ----------------------------------------------- |
| 1     | 1    | landed  | 87a6c10a6 (11fae541d, a61fe9576)                |
| 2     | 2    | landed  | afd3f818c (eae8d86ba)                           |
| 3     | 3    | landed  | 9c1c56610 (c4c0d4593)                           |
| 4     | 4    | landed  | 6337d4ea9 (edbc81c46)                           |
| 5     | 5    | landed  | 6f5d73d2e (54caebe8b)                           |
| 6     | 6    | planned |                                                 |

**Backlog:** claim B-1117 when slice 1 starts; `risa backlog done` it when slice 6 merges.

## Architectural decisions

Durable decisions every slice follows:

- **Only comment lines change**, outside the guard. No code, string, test assertion, import or formatting change; every existing test passes unchanged. A line that can't lose its reference without a code change is left and added to `LEFT` with `why: "code"`. SQL migrations are not touched.
- **How to rewrite** (the PRD's _Decisions_): drop a parenthetical that only names a topic (`(appointments-2)`); keep a backlog id beside it (`(sync-safety, B-285)` becomes `(B-285)`); reword a sentence whose subject is a topic into what the code does (read the code around it); a test or browser-check step header names the behaviour, keeping its numbering (`// 5a. A weekly series made offline:`); keep everything else, and never delete a comment that says anything besides the reference. A line that also names a slice or a PRD loses both.
- **Skip running topics' hot files.** At the slice's start, `risa backlog prd list` gives the topics in state `running` and their hot prefixes. A file in the slice's folders under one of those is not edited: it goes into `LEFT` with that topic's name. Topics that start while the slice runs don't count.
- **The guard is the check.** `scripts/build/planRefs.test.mjs` is every slice's narrow check. After slice 1, each slice appends its prefixes to `NAMED` and its skipped files to `LEFT`; nothing else in the file changes until slice 6's merge.
- **The counts below are from 2026-11-29** (bare `quick-entry` left out); a slice sweeps whatever the guard finds in its folders when it starts.

## How to run this plan

- **Waves:** 1 → 2 → 3 → 4 → 5 → 6, one slice each: every slice edits the guard file, which is also its check.
- **Slice size, a written exception:** slices 2 to 6 change about 20 to 70 files each (about 40 to 85 comment lines), past the ~4-file guideline and the commit hook's 12-file warning. Only comment lines change, so an agent's context grows with the lines it rewrites, not the files; `code-health-8` and `code-health-12` ran six slices this size green. The hook's warning and `check-plan.mjs`'s files flag are expected on each.
- **Hot files, per wave:** when a slice starts, the orchestrator sets the row's hot files to the guard plus that slice's prefixes (`risa backlog prd set code-health-13 hot=scripts/build/planRefs.test.mjs,<the slice's prefixes>`); between waves it's the guard alone.
- **Gates:** the tier the check plan proposes; no browser checks (nothing a screen does changes; the browser-check files only lose comment text).
- **Another topic's new comment:** once a folder is in `NAMED`, a topic landing a comment that names a topic there fails its own check, with the guard's message saying what to do. That is the intent; nothing to coordinate.
- **Docs at landing (the orchestrator):** `docs/agents/loop.md`'s line on the guard says "never a slice, PRD or plan"; add "or a topic's name" if slice 6 merged the lists. Note any `LEFT` entries that remain on B-1117 (`risa backlog note B-1117 …`).

---

## Slice 1: The guard sees topic names; scripts, web tests and the sync library swept

Stack: no · Reads: docs/agents/loop.md, docs/domain/sync.md · Tests: unit · Blocked by: none · Check: scripts/build/planRefs.test.mjs

**Backlog:** B-1117. **User stories:** 1, 2, 3, 4.

**What to build**

- In `scripts/build/planRefs.test.mjs`: new `topicNames(backlogText, planFiles, areas)` (the PRD table's first-column names in `plans/backlog.md`, plus the topics of `plans/<topic>-prd.md`, `-plan.md` and `-history.md` file names; only hyphenated ones; minus `docs/domain/*.md` basenames and `quick-entry`); new `namesTopic(line, names)` (a comment line, by the existing `COMMENT`, holding a name not next to a letter, digit, `-`, `/` or `.`); a new `NAMED` prefix list; `sweptFailures` takes the matcher per list (`SWEPT` with `namesPlan`, `NAMED` with either); the failure text says "names a plan (a slice, a PRD or a topic)"; the count line adds topic-name lines and those under `NAMED`. The header comment says what the topic-name rule does. `CUTOFF` and the blame case stay on `namesPlan`.
- Fixture cases (the PRD's _Testing decisions_): `topicNames` from a table excerpt and file names; `namesTopic` true and false lines; `sweptFailures` with `NAMED`.
- Sweep with the new matcher: `scripts/` (18 lines in 6 files: the browser checks, the ESLint plugin and its test), `apps/web/test/` (3 in 3), the web app's top-level files under `apps/web/app/` (`entry.server.tsx`, `libLayout.test.ts`) and `apps/web/app/lib/sync/` (about 20 lines, 14 in `schema.ts`). Add those prefixes (each top-level file by its path) to `NAMED`.

**Acceptance criteria**

- [ ] The guard's new fixture cases pass: `topicNames` leaves out area names and `quick-entry`, keeps `quick-entry-2`, and never reads a backlog id (`B-1117`) or another table's first column as a name; a topic-name failure names the row or file the name came from; `namesTopic` matches `// (appointments-2)` and ` * the tags-2 picker`, and passes `// prd/tags-2 lands`, `// components/quick-entry/`, `// app-shell's header` and a code line holding `"(tags-2)"`.
- [ ] The guard's repository case passes with the four prefixes in `NAMED`.
- [ ] `risa check` passes.

**Blocks:** 2.

## Slice 2: Web components and the routes outside a care group

Stack: no · Reads: docs/agents/loop.md, docs/domain/components.md · Tests: unit · Blocked by: 1 · Check: scripts/build/planRefs.test.mjs

**Backlog:** B-1117. **User stories:** 1, 2, 4.

**What to build**

- Sweep `apps/web/app/components/` (about 38 lines in 30 files) and `apps/web/app/routes/` outside `app/groups/` (`api/`, `app/settings/`, `connectors/`, `dev/`, `marketing/`: about 8 in 8), plus `apps/web/app/routes/app/groups/timeline/` and `settings/` (about 32 in 30). At planning `jot` held `components/quick-entry/`, `components/ui/Sheet.tsx`, `ToastView.tsx`, `routes/app/layout/`, the timeline `route.tsx` and the `timeline/timelineWith*` and `timeline/timelineWorld*` prefixes: skip those whose topic still runs.
- Append the prefixes to `NAMED`; skipped files to `LEFT`.

**Acceptance criteria**

- [ ] The guard's repository case passes with the slice's prefixes in `NAMED`, and `LEFT` gains only skipped hot files.
- [ ] `risa check` passes.

**Blocks:** 3.

## Slice 3: The web app's other libraries

Stack: no · Reads: docs/agents/loop.md · Tests: unit · Blocked by: 2 · Check: scripts/build/planRefs.test.mjs

**Backlog:** B-1117. **User stories:** 1, 2, 4.

**What to build**

- Sweep `apps/web/app/lib/` outside `sync/` (about 63 lines in 37 files; 32 in `todos/`, 15 of them in `todos.sync.ts`). At planning `jot` held `lib/app-shell/keyboard.ts` (no match), and `med-intervals` (planned) lists `lib/medications/`: skip any running topic's hot files.
- Append `apps/web/app/lib/` to `NAMED` (replacing slice 1's `lib/sync/` prefix); skipped files to `LEFT`.

**Acceptance criteria**

- [ ] The guard's repository case passes with `apps/web/app/lib/` in `NAMED`.
- [ ] `risa check` passes.

**Blocks:** 4.

## Slice 4: A care group's routes

Stack: no · Reads: docs/agents/loop.md · Tests: unit · Blocked by: 3 · Check: scripts/build/planRefs.test.mjs

**Backlog:** B-1117. **User stories:** 1, 2, 4.

**What to build**

- Sweep the rest of `apps/web/app/routes/app/groups/` (about 64 lines in 48 files: `todos/` 20, `planner/` 14, `todo/` 11, then `providers/`, `entry/`, `provider/`, `medications/`, `layout/`, `setup/`, `search/`, `medication/`). `tags-4` and `med-intervals` (planned at planning) list `planner/` and `medications/`: skip any running topic's hot files.
- If nothing under `apps/` is left outside `LEFT`, replace the `apps/` prefixes in `NAMED` with `apps/`; else append `apps/web/app/routes/app/groups/`. Skipped files to `LEFT`.

**Acceptance criteria**

- [ ] The guard's repository case passes with `apps/web/app/routes/app/groups/` (or `apps/`) in `NAMED`.
- [ ] `risa check` passes.

**Blocks:** 5.

## Slice 5: The API, auth and notifications packages, and the data package's database folder

Stack: no · Reads: docs/agents/loop.md, docs/domain/data-layer.md, docs/domain/api.md · Tests: unit · Blocked by: 4 · Check: scripts/build/planRefs.test.mjs

**Backlog:** B-1117. **User stories:** 1, 2, 4.

**What to build**

- Sweep `packages/api/`, `packages/auth/` and `packages/notifications/` (about 37 lines in 25 files; 8 in `syncRegistry.ts`) and the TypeScript under `packages/data/src/db/` (about 48 in 31: `schema/` by area, `seeds/` with 7 in `todos.ts`, `roles/`, `client.ts`, `todoRename.int.test.ts`). At planning `free-limits-2` held `packages/api/src/callLimits.ts`, `care-groups/groups.ts`, `packages/auth/src/limits.ts`, `tickets.ts` and `packages/data/src/db/schema/auth/`, `jot` held `schema/assistant/quickEntry*`, and `med-intervals` (planned) lists `packages/api/src/connectors/tools/` and `schema/medications/`: skip those whose topic runs when the slice starts. Seed files are shared registries: comment lines only, never the order or the entries.
- Append the four prefixes to `NAMED`; skipped files to `LEFT`.

**Acceptance criteria**

- [ ] The guard's repository case passes with `packages/api/`, `packages/auth/`, `packages/notifications/` and `packages/data/src/db/` in `NAMED`.
- [ ] `risa check` passes.

**Blocks:** 6.

## Slice 6: The data package's other folders, the left-over retry and the merge

Stack: no · Reads: docs/agents/loop.md, docs/domain/data-layer.md · Tests: unit · Blocked by: 5 · Check: scripts/build/planRefs.test.mjs

**Backlog:** B-1117. **User stories:** 1, 2, 4, 5.

**What to build**

- Sweep `packages/data/src/` `domain/`, `errors/`, `google/`, `permissions/`, `utils/` (about 31 lines in 24 files) and `services/` (about 38 in 20; 5 each in `todoService.ts` and `assistantActionService.ts`). `med-intervals` (planned) lists `medicationService.ts` and `assistantActionService.ts`: skip any running topic's hot files.
- Retry every `LEFT` entry whose topic is no longer running (at planning: the seven `free-limits-2` files, each naming a PRD or a slice, plus whatever slices 1 to 5 skipped), sweeping both kinds of line; a file now hot for a different running topic gets that topic's name. Remove the entries `staleLeft` lists.
- The merge: if `NAMED` then covers `apps/`, `packages/` and `scripts/` with every plan-naming line outside `LEFT` gone, drop `NAMED` and let `SWEPT` (collapsed to the three trees) and the blame case use both matchers; otherwise keep the two lists, collapsing each tree that has nothing left. Folders no slice listed (no matches at planning, like `packages/data/src/models/`) don't hold the collapse back: the condition is the guard finding nothing outside `LEFT`. Update the header comment to match.
- Report the `LEFT` entries that remain (the orchestrator notes them on B-1117).

**Acceptance criteria**

- [ ] The guard's repository case passes with the merged list (or the two lists, collapsed where `LEFT` allows), and `LEFT` holds only files hot for a topic still running (none stale).
- [ ] `risa check` passes.

**Blocks:** nothing.
