# Plan: Code health 8 (comments that say what the code does, in the web app and scripts)

> Source PRD: [`plans/code-health-8-prd.md`](code-health-8-prd.md). User-story numbers (US) refer to it. Backlog item B-1080. Topic `code-health-8`. Cut at planning: the `packages/` half, as a new item, to `code-health-12`.

## Status

**From the user:** none yet.

**Landing mode:** run everything through (started run-through by the dispatcher). Slice models: opus (slice 1: the guard's logic).

**2026-11-28:** resumed after a restart; nothing had started (prd +0 dev, no slice branches). `risa anchors` warns only on names slice 1 creates (`SWEPT`, `sweptFailures`, `LEFT`): not stale. Running topic at wave 1: `fixes-ui`. Wave 1: slice 1 started (worktree code-health-8-1, opus agent spawned; hot set to the guard plus `scripts/`, `apps/web/test/`, `apps/web/react-router.config.ts`).

**Slice 1 handed off** with its slice check red only on dev's breakage: dev's `risa.json` still has `paths.inbox = plans/inbox.md`, which b7de742c5 removed, and `scripts/project/prompt-golden.txt:651` differs (the inbox prompt). Asked the backlog session (Adm Ross) to fix it on dev. Merged as 221749a6c. Wave 1 gate: `full` (`scripts/deploy/env.mjs` has no rule); CI run requested. Wave 1 can't go green until Risa's fixes for RISA-1132 and RISA-1133 are pinned on dev (backlog: don't file an item; it'll message when pinned). Meanwhile wave 2 (slice 2, opus) started: it is ready, and it touches no `scripts/project/`. Running topic at its start: `fixes-ui` (hot: `groups/timeline/`, `groups/settings/symptoms/`, `groups/settings/tags/` → LEFT).

**Slice 2 handed off** green (33 lines in 22 files; 25 `fixes-ui` files in `LEFT`). Merged as 618d8c242. The tip moved past wave 1's CI run, so the gate reruns after the Risa pin and a sync. Wave 1's full run (51a3c536, run 46217232520): `file`, and its one failure is dev's RISA-1132 (`project-data.test.mjs`); nothing of ours failed. Wave 3: slice 3 started (opus); no running topic holds its folders (tags-4 planned, care-booklet done).

**Slice 3 handed off** green (75 lines in 54 files; `SWEPT` now holds `apps/web/app/routes/app/groups/` as one prefix). Merged as 98f4e82ef. Wave 4: slice 4 started (opus); `fixes-ui` holds `routes/app/layout/` and `routes/marketing/` → LEFT.

**Slice 4 handed off** green (55 lines in 34 files; 2 more `fixes-ui` files in `LEFT`, 27 in all). Merged as 1959cb4d0. Wave 5: slice 5 started (opus); `fixes-ui` holds `components/entry/`, `components/medications/`, `components/ui/FilterMenu` → LEFT.

**Slice 5 handed off** green (23 files; 7 more `fixes-ui` files in `LEFT`, 34 in all). Merged as 90f5d4941. Wave 6: slice 6 started (opus); `fixes-ui` holds `lib/medications/` → LEFT and is still running, so its `LEFT` entries stay.

**Slice 6 handed off** green (60 lines in 44 files; `LEFT` 36 files, all `fixes-ui`, none stale; `apps/web/…` prefixes kept). Merged as 4dff3d4df; B-1080 marked done; the 36 `LEFT` files and unmatched topic names noted on B-1090 (`code-health-12`). Hot set back to the guard alone.

**Risa v0.2.7 pinned on dev (763676fc2); synced as 47e9e7dee; guard green on the synced tip. Full run b7d6236a (run 46223038217): `brake`. Blame: dev's B-1101 (prompt golden line 667) and dev's brake B-1103 (the app bundle has yjs and is over budget); ours was the plan's format, fixed. Dev's own tip fails the same (run 46224088357). Backlog (Adm Morrow): B-1103 goes to `fixes-bug` (Capt Saru will message when it's on dev); B-1101 is a Risa bug (the golden renders from the machine's inbox store), so backlog will pin the fix, regenerate the golden on dev and message. B-1103 landed on dev (080cc40, PR #385); backlog cleared landing past B-1101 (waits on RISA-1150, no date). Synced as 161c996ea; guard green. Full run 0f4b5a60 (run 46229998001): `file`, the one failure dev's B-1101. PR #388 opened; Codex clean on 0d92952. Docs folded: `docs/agents/loop.md` names the guard's `SWEPT`/`LEFT` (trimmed to under dev's size). B-1090 notes the 36 `LEFT` files. First land refused: the trim broke the role-docs anchor "Work only inside your worktree." (restored). Landing again with `--tier full`.**

**Next (hand-over):** `risa rotate` refused while the slice worktrees exist (they stay until the gate is green), so this session waits on. Every slice is merged; only the landing is left. It waits on Risa's fixes for RISA-1132 and RISA-1133 pinned on dev (the `risa` pin in `package.json`, at 867f25cf now); the backlog session (Adm Ross) will message when they are. Then: `risa sync`, `risa ci run full --wait` on the synced tip (the tier `risa tier` gave: `full`, for `scripts/deploy/env.mjs`), `risa pr code-health-8`, `risa review code-health-8 --wait`, land with `--tier full`. No browser checks (comments only). Docs at landing: `docs/agents/loop.md` gets the guard's swept list. Slice worktrees 1–6 are kept until the gate is green, then `risa rm code-health-8-<n>`. Last step after the landing: `risa rm code-health-8`.

| Slice | Wave | State  | Merge into `prd/code-health-8` (slice commits) |
| ----- | ---- | ------ | ---------------------------------------------- |
| 1     | 1    | merged | 221749a6c (737c16caa)                          |
| 2     | 2    | merged | 618d8c242 (3c5736faf)                          |
| 3     | 3    | merged | 98f4e82ef (d421dc123, f12d6afa3)               |
| 4     | 4    | merged | 1959cb4d0 (9af5a1ecc)                          |
| 5     | 5    | merged | 90f5d4941 (ee065b0dc)                          |
| 6     | 6    | merged | 4dff3d4df (4e4082839)                          |

**Backlog:** claim B-1080 when slice 1 starts; `risa backlog done` it when slice 6 merges.

## Architectural decisions

Durable decisions every slice follows:

- **Only comment lines change.** No code, string, test assertion, import or formatting change; every existing test passes unchanged. A line that can't lose its reference without a code change is left and added to the left-over list with `why: "code"`.
- **How to rewrite** (the PRD's _Decisions_): drop a parenthetical that only names a plan (`(tags PRD)`, `(hosting slice 5)`, `(quick-fixes slice 22, S-2)` keeps `(S-2)`); reword a sentence whose subject is a plan into what the code does (read the code around it for that); a test fixture's section header names the feature (`// --- Conditions ---`), keeping its dashes to the same width; keep everything else in the comment, backlog and spec ids included. Never delete a comment that says anything besides the reference.
- **Skip running topics' hot files.** At the slice's start, `risa backlog prd list` gives the topics in state `running` and their hot prefixes. A file in the slice's folders under one of those prefixes is not edited: it goes into the guard's `LEFT` list with that topic's name. Topics that start while the slice runs don't count.
- **The guard is the check.** `scripts/build/planRefs.test.mjs` is every slice's narrow check. Slice 1 adds its `SWEPT` and `LEFT` lists; each later slice appends its prefixes to `SWEPT` and its skipped files to `LEFT`. Its date rule (`CUTOFF`) is unchanged, so a rewritten line that still matches fails twice over.
- **The counts below are from 2026-11-28**; a slice sweeps whatever the matcher finds in its folders when it starts.

## How to run this plan

- **Waves:** 1 → 2 → 3 → 4 → 5 → 6, one slice each: every slice edits the guard file, which is also its check.
- **Slice size, a written exception:** slices change 20 to 54 files each (36 to 69 comment lines), past the ~4-file guideline and the commit hook's 12-file warning. Only comment lines change, so an agent's context grows with the lines it rewrites, not the files; a 12-file cap would make about 20 slices and a 4-file cap about 60, breaking "a PRD stays small". The hook's warning is expected on every slice.
- **Hot files, per wave:** when a slice starts, the orchestrator sets the row's hot files to that slice's prefixes plus the guard (`risa backlog prd set code-health-8 hot=scripts/build/planRefs.test.mjs,<the slice's prefixes>`), so a topic starting meanwhile sees them; between waves it's the guard alone.
- **Gates:** the tier the check plan proposes; no browser checks (nothing a screen does changes).
- **Shared files inside a wave:** none (one slice a wave).
- **Files other topics have hot:** skipped while that topic runs (above). `apps/web/test/fixtures.ts` and `database.ts` are shared registries: slice 1 edits only the section-header comment lines, never the order or the entries.
- **Docs at landing (the orchestrator):** `docs/agents/loop.md`: the guard's swept list (a swept folder fails any plan-naming comment, whatever its date). Then check the `code-health-12` item still names `packages/` and the files left in `LEFT`.
- **When it's done:** the guard's count line shows what is left for `code-health-12`.

---

## Slice 1: The guard's swept list, with the scripts and test helpers

Stack: no · Reads: docs/agents/loop.md · Tests: unit · Check: scripts/build/planRefs.test.mjs

**Backlog:** B-1080. **User stories:** 1, 2, 3, 4.

**What to build**

- In `scripts/build/planRefs.test.mjs`: constants `SWEPT` (path prefixes) and `LEFT` (an object, file → `{ topic }` or `{ why: "code" }`), beside `CUTOFF`; a new pure function `sweptFailures(found, swept, left)` (`found`: file → plan-naming line numbers) returning `file:line names a slice or a PRD in a swept folder: describe what the code does instead` for each line under a swept prefix in a file not in `left`, and, separately, `staleLeft(found, left)` listing the left-over files that name none any more, which the count line prints but never fails on (a running topic that rewrites its own file mustn't be made to edit this guard); a case running it on the repository's tracked sources; the count line also prints how many lines are under swept prefixes and how many files are in `LEFT`. Update the file's header comment to say what the swept list does.
- Sweep `scripts/`, `apps/web/test/` and `apps/web/react-router.config.ts` (about 36 lines in 20 files: the browser checks, the deploy scripts, the fixture section headers in `apps/web/test/fixtures.ts` and `database.ts`), and set `SWEPT` to those three prefixes.

**Acceptance criteria**

- [ ] `planRefs.test.mjs` has a fixture case for `sweptFailures`: a swept file with a reference fails naming the line, an unswept one passes, a left-over one passes; `staleLeft` lists a left-over file with none.
- [ ] Its repository case passes with `SWEPT` naming `scripts/`, `apps/web/test/` and `apps/web/react-router.config.ts`, and `LEFT` holding only skipped hot files (none expected).
- [ ] `risa check` passes.

**Blocked by:** nothing. **Blocks:** 2.

## Slice 2: The timeline-side group routes

Stack: no · Reads: docs/agents/loop.md · Tests: unit · Blocked by: 1 · Check: scripts/build/planRefs.test.mjs

**Backlog:** B-1080. **User stories:** 1, 2, 3.

**What to build**

- Sweep `apps/web/app/routes/app/groups/` `timeline/`, `entry/`, `period/`, `layout/` and `settings/` (about 60 lines in 48 files). Append each prefix to `SWEPT` in `scripts/build/planRefs.test.mjs`; skipped hot files to `LEFT`.

**Acceptance criteria**

- [ ] The guard's repository case passes with the five prefixes in `SWEPT`.
- [ ] `risa check` passes.

**Blocks:** 3.

## Slice 3: The record-side group routes

Stack: no · Reads: docs/agents/loop.md · Tests: unit · Blocked by: 2 · Check: scripts/build/planRefs.test.mjs

**Backlog:** B-1080. **User stories:** 1, 2, 3.

**What to build**

- Sweep `apps/web/app/routes/app/groups/` `profile/`, `medication/`, `medications/`, `providers/`, `provider/`, `planner/`, `search/`, `todo/` and `todos/` (about 69 lines in 54 files; `planner/` and `search/` are `tags-4`'s hot files, and `profile/ProfileHeader.tsx`, `profile/profile.browser.test.tsx`, `profile/print/` and `medications/print/` are `care-booklet`'s: skip those whose topic still runs). Append each prefix to `SWEPT`; skipped files to `LEFT`. If no plan-naming line is left anywhere under `apps/web/app/routes/app/groups/` outside `LEFT`, replace the group prefixes in `SWEPT` with that one.

**Acceptance criteria**

- [ ] The guard's repository case passes with the new prefixes in `SWEPT`.
- [ ] `risa check` passes.

**Blocks:** 4.

## Slice 4: The rest of the routes and the app's top-level files

Stack: no · Reads: docs/agents/loop.md · Tests: unit · Blocked by: 3 · Check: scripts/build/planRefs.test.mjs

**Backlog:** B-1080. **User stories:** 1, 2, 3.

**What to build**

- Sweep `apps/web/app/routes/` outside `app/groups/` (`app/home/`, `app/layout/`, `app/settings/`, `admin/`, `api/`, `connectors/`, `dev/`, `marketing/`, `web/`), and `apps/web/app/` `root.tsx`, `root.browser.test.tsx`, `entry.server.tsx`, `.server/` and `libLayout.test.ts` (about 57 lines in 37 files). Replace the route prefixes in `SWEPT` with `apps/web/app/routes/` and add the top-level files; skipped files to `LEFT`.

**Acceptance criteria**

- [ ] The guard's repository case passes with `apps/web/app/routes/` and the top-level files in `SWEPT`.
- [ ] `risa check` passes.

**Blocks:** 5.

## Slice 5: The components

Stack: no · Reads: docs/agents/loop.md, docs/domain/components.md · Tests: unit · Blocked by: 4 · Check: scripts/build/planRefs.test.mjs

**Backlog:** B-1080. **User stories:** 1, 2, 3.

**What to build**

- Sweep `apps/web/app/components/` (about 55 lines in 30 files, 28 of them in `ui/`). Add the prefix to `SWEPT`; skipped files to `LEFT`.

**Acceptance criteria**

- [ ] The guard's repository case passes with `apps/web/app/components/` in `SWEPT`.
- [ ] `risa check` passes.

**Blocks:** 6.

## Slice 6: The device modules, and the left-over retry

Stack: no · Reads: docs/agents/loop.md, docs/domain/sync.md · Tests: unit · Blocked by: 5 · Check: scripts/build/planRefs.test.mjs

**Backlog:** B-1080. **User stories:** 1, 2, 3, 4.

**What to build**

- Sweep `apps/web/app/lib/` (about 57 lines in 45 files; `lib/tags/tagItems`, `lib/search/search.sync.ts` and `lib/app-shell/me.ts` are `tags-4`'s hot files). Add the prefix to `SWEPT`; skipped files to `LEFT`.
- Retry every `LEFT` entry whose topic is no longer running: sweep it and remove it from `LEFT`; remove the entries `staleLeft` lists. Then, if `LEFT` has nothing under `apps/web/`, replace the `apps/web/…` prefixes in `SWEPT` with `apps/`.
- Report the `LEFT` entries that remain (the orchestrator notes them on the `code-health-12` item).

**Acceptance criteria**

- [ ] The guard's repository case passes with `apps/web/app/lib/` (or `apps/`) in `SWEPT`, and `LEFT` holds only files hot for a topic still running (none stale).
- [ ] `risa check` passes.

**Blocks:** nothing.
