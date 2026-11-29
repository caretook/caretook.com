# History: fixes-perf

Finished-wave history moved out of [the plan](fixes-perf-plan.md)'s _Status_ by `pnpm prd status-trim fixes-perf`, the newest trim first.

## Trimmed 2026-11-29

**Wave 5 (2026-11-29): green, landing.** Full CI green on 39a6abe1 (run 46274326965) after the dev sync and slice 17's fix (94c1eeda2; the button was renamed Jot). Changed browser checks: none needed. PR #424 open; Codex review out. Slice worktrees removed.** Slices 17 (B-1127, Jot first open), 18 (B-1037, a fifth components shard) and 19 (B-863, unit shards by time; blocked by 18). All Opus. Global `risa` and the repo pin differ: `risa status-trim` may need `pnpm exec risa`.

| Slice | Item   | State                  | Merge     |
| ----- | ------ | ---------------------- | --------- |
| 19    | B-863  | merged                 | 08a8b59fc |
| 18    | B-1037 | merged                 | 5ad616f98 |
| 17    | B-1127 | merged (fix 94c1eeda2) | 859711b98 |

## Trimmed 2026-11-29

**Wave 4** (2026-11-29): synced dev (55768d62c, app-shell.md conflict: dev's text plus the chunk-group note, trimmed under budget 31bfcf5a7). Disk now 219 GB free. Slices 14 (B-965), 15 (B-1037), 16 (B-1081), all Opus, run at once. Landing doc fold from slice 16: sync.md _Statement budget_ (PATCH 5, ten ops 32; the five safe softDelete tables run `inline`), data-layer.md's `withTransaction` line (`inline`); from slice 15: components.md `shards.mjs refresh <run>…` (median over runs). Full CI 46235861464 on 4c36b8cf: `file`, unit-1 project-data (the prompt golden; dev pinned Risa v0.3.0 after our sync). Synced dev again 2acf42c74 (seeds changed: `pnpm datastore:reset` before browser checks); full CI rerun on it. Full CI green on 2acf42c74 (run 46236542041); changed browser checks 11/11; PR #392; Codex out of credits (exit 4): landing `--no-review`. Docs folded fe2973ef7. Global `risa` is newer than the repo pin: `risa status-trim` may need `pnpm exec risa`.

**Wave 3 landed aaffdfedb** (PR #302, 2026-11-27, Codex clean; full CI green, run 46099746878; changed browser checks 11/11 after `pnpm datastore:reset` for dev's migration 0049). Slice 13 (B-966, Opus) merged 341b757c7; worktree removed. Doc fold: app-shell.md (chunk groups in `scripts/build/chunks.mjs`).

| Slice | Item   | State          | Merge     |
| ----- | ------ | -------------- | --------- |
| 16    | B-1081 | merged         | 3ae86f548 |
| 15    | B-1037 | working (Opus) |           |
| 14    | B-965  | working (Opus) |           |

## Trimmed 2026-11-28

**Wave 3** (2026-11-27, reopened run-through by the dispatcher): slice 13 (B-966, public pages without the app icons chunk) then slice 14 (B-965, group the tiny helper chunks); both edit `apps/web/vite.config.ts`, so in turn. Models: both Opus. Slice 13 moved the client chunk groups into `scripts/build/chunks.mjs` (icons split app / public / marketing by which pages import them; budget `keepOut` rule); `/` −9.1 KB gz, `/sign-in` −11.7 KB; no Lighthouse (not installed). Slice 14 builds on `chunks.mjs`. Full CI on 01186a34 (run 46098993172): `file`, only `project-data.test.mjs` (prompt golden, role docs) from the pre-sync Risa pin; passes on dev and locally after the dev sync; rerun full on the synced tip.

| Slice | Item  | State                                                          | Merge     |
| ----- | ----- | -------------------------------------------------------------- | --------- |
| 14    | B-965 | next wave: disk under the 10 GB stack line (ask a362, decided) |           |
| 13    | B-966 | merged (Opus)                                                  | 341b757c7 |

## Trimmed 2026-11-27

**Wave 2: all merged; full CI green** (run 46005700354, 39535baa; tier full for scripts/build/budget.json); dev sync needed no merge; PR #254 open, Codex out of credits (land `--no-review`); docs folded (e4477848). **Landing now:** browser `layout-offline` fails at the offline edit-link step on the wave 1 tip too (slice 9 reverted), so it predates wave 2: filed as B-967 (fixes-tooling); the other 10 changed checks pass. **Then stop (the user, via the backlog session, 2026-11-27):** land wave 2, no new slices, message the backlog session (caretook-com-bb), then `pnpm prd rm fixes-perf`; B-965 and B-966 stay triaged for a later run (2026-11-27): slices 8-12 (B-956, B-958, B-959, B-960, B-963), all on Opus; dev needed no sync. Slice 11 waits for slice 10 (both measure the first load). B-963 filed this session from the wave 1 hand-over.

| Slice | Item  | State  | Merge    |
| ----- | ----- | ------ | -------- |
| 12    | B-963 | merged | 847722a6 |
| 11    | B-960 | merged | c81f220e |
| 10    | B-959 | merged | 5fe00bdf |
| 9     | B-958 | merged | 6abd6279 |
| 8     | B-956 | merged | b2d5967b |

## Trimmed 2026-11-27

| Slice | Item  | State  | Merge    |
| ----- | ----- | ------ | -------- |
| 7     | B-764 | merged | 68a26101 |
| 6     | B-798 | merged | fb6c8b7b |
| 5     | B-910 | merged | 69b26356 |
| 4     | B-884 | merged | 4c969a9d |
| 3     | B-313 | merged | 51d6df4b |
| 2     | B-755 | merged | 4adf10d3 |
| 1     | B-311 | merged | 37c40171 |
