# History: fixes-tooling

Finished-wave history moved out of [the plan](fixes-tooling-plan.md)'s _Status_ by `pnpm prd status-trim fixes-tooling`, the newest trim first.

## Trimmed 2026-11-30

| Slice | Item   | State  | Merge     |
| ----- | ------ | ------ | --------- |
| 138   | B-1229 | merged | c81bdb52d |

## Trimmed 2026-11-30

| Slice | Item   | State  | Merge     |
| ----- | ------ | ------ | --------- |
| 135   | B-1205 | merged | 564cc5228 |
| 134   | B-1178 | merged | b7c263dcb |
| 133   | B-1156 | merged | 12a3c5d39 |

## Trimmed 2026-11-29 (by hand, waves 17–22)

- **Wave 17 landed** (2026-11-29) as 2d5130c48 through PR #389 at full (run 46232962622 green on the synced tip b609802; Codex clean on a85b135); to-test/2026-11-29-0129-fixes-tooling.md. Slices 113–120 (all opus). Real screen bugs fixed: TagEditor's delete dialog opened before its count loaded (B-1068); TagPickerSheet drew a tag that's on as off before the record's tags loaded (B-1097); the booklet lost a tick made before the URL caught up (B-1104). Test races: See all clicked while moving (B-1065), group menu reopened mid-exit (B-1102), error focus read early (B-791, out of quarantine), layout-offline pending polled (B-1089); B-1073 adds `callLimits.test.ts`. B-921 closed (fixed earlier). The first full run failed only dev's project-data test (B-1109). Browser check layout-offline 1/1; the lean suite needs the user's word first (denied unasked). Folded: tags.md, booklet.md, api.md. Lesson: Vitest 5 has no `--repeat` (use a temporary `{ repeats: n }`); a click on an element still moving can miss without failing.
- **Wave 18 landed** (2026-11-29) as 6a8e76a through PR #394 at components (run 46237943329 green on the synced tip 9fee83a; **Codex out of credits: not reviewed**, landed `--no-review`); to-test/2026-11-29-0233-fixes-tooling.md. B-907 split into B-1111..B-1115, slices 121–125 (all opus; tests only, ~107 test files): tests stop pinning fixed UI copy, checking the code's exported constants and builders, `data-*` hooks, roles or state instead; built, legal and role-and-name checks stay. 124 and 125 each needed a `--continue` agent after a context hand-off (slices of 25+ files are too big: split to ~12). Browser checks: none mapped. Folded: components.md (_No fixed copy_). Inline copy with no export ("Delete this note?", "Event saved", "No providers match", …) lost its check or became structural.
- **Wave 19 landed** (2026-11-29) as a8d1857 through PR #396 at components (run 46240140157 green on the synced tip e90be58; **Codex out of credits: not reviewed**, landed `--no-review`); to-test/2026-11-29-0300-fixes-tooling.md. Slice 126 (B-1118, opus): the booklet/ and periods/ tests read copy from exported titles, marks and messages, or check structure. Land first refused on a dev-brake notice (B-1103, already fixed): `risa sync --force`, rerun, land. Browser checks: none mapped. Nothing new to fold (components.md's _No fixed copy_ covers it).
- **Wave 20 landed** (2026-11-29) as 88e5dc3 through PR #397 at components (run 46241149960 green on the synced tip dc70260; **Codex out of credits: not reviewed**, landed `--no-review`); to-test/2026-11-29-0315-fixes-tooling.md. Slice 127 (B-1119, split from B-907, opus): medication.browser.test.tsx reads copy from exported labels and builders; medicationBack and medicationBands check role-and-name, left. Browser checks: none mapped. Nothing new to fold.
- **Wave 21 landed** (2026-11-29) as 98a13e7 through PR #400 at components (run 46246202631 green on the synced tip ab9b66f; **Codex out of credits: not reviewed**, landed `--no-review`); to-test/2026-11-29-0418-fixes-tooling.md. Slices 128 (B-907's last part: the medications/ tests read copy from exported constants, `data-*` hooks or state) and 129 (B-1082: `ui/SearchFilterBar` refilled the box on every navigation, so a filter choice rendering after a keystroke wiped it; now only when `?q=` changes), both opus. Land refused twice on the live B-1103 dev-brake notice (B-1103 is fixed; the notice expires about 2026-11-30): `risa sync --force` and a rerun each time. Folded: ui-kit.md (trimmed to its budget). Left: a key typed before a filter choice renders could in principle undo it (never seen in 70 repeats); a few medications strings (schema errors, "Double dose", "No times chosen yet.") have no exported constant, so their tests check presence only.
- **Wave 22 landed** (2026-11-29) as f81d230 through PR #404 at tier none (tooling only; `pnpm test:tooling` green, 36 files; **Codex out of credits: not reviewed**, landed `--no-review`); to-test/2026-11-29-0426-fixes-tooling.md. Slice 130 (B-1069, opus): `test:tooling` calls Risa's runner by its plain path now that RISA-1093 is in the pinned v0.3.0; no other realpath wrappers. Folded: project-config.md step 4 (the slice trimmed it).
- **Idle hand-over:** no slice in flight after wave 22 (2026-11-29): no runnable item (the waiting ones below are all parked or not ours).
- **New run (2026-11-29, dispatcher):** ingest and list show the same six waiting items, none runnable; B-1117 (inbox) is code-health-12's follow-up, not proposed here. The backlog session agreed (2026-11-29): B-863, B-954 and B-1045 went to Risa's backlog, B-977 to hosting (held), and B-750 and B-752 to a new held topic, ci-flakes; B-1117 went to code-health-13. fixes-tooling has 0 waiting, so the run closed with `risa rm` and no wave 23.

## Trimmed 2026-11-29

| Slice | Item   | State  | Merge     |
| ----- | ------ | ------ | --------- |
| 125   | B-1115 | merged | c326fc546 |
| 124   | B-1114 | merged | f422f08ad |
| 123   | B-1113 | merged | cfd5893c6 |
| 122   | B-1112 | merged | 9d6274ea0 |
| 121   | B-1111 | merged | 60db06b40 |

## Trimmed 2026-11-28

| Slice | Item  | State                                                                                             | Merge     |
| ----- | ----- | ------------------------------------------------------------------------------------------------- | --------- |
| 108   | B-667 | merged                                                                                            | 3428db815 |
| 107   | B-757 | merged                                                                                            | 50769fb60 |
| 106   | B-852 | merged                                                                                            | d8619fb78 |
| 105   | B-375 | merged                                                                                            | b2604ca66 |
| 104   | B-802 | merged                                                                                            | dfcad98c1 |
| 103   | B-782 | no change: already fixed by 273ba77a0 (B-332); item done; its quarantine line stays for `risa ci` | —         |
| 102   | B-778 | merged                                                                                            | 762a318ab |

## Trimmed 2026-11-28

| Slice | Item                        | State  | Merge    |
| ----- | --------------------------- | ------ | -------- |
| 101   | B-749, B-851                | merged | 01fe040c |
| 100   | B-776                       | merged | 221080e9 |
| 99    | B-967                       | merged | 110895a3 |
| 98    | B-949                       | merged | 4ebe9b3f |
| 97    | B-785, B-790                | merged | 930a420c |
| 96    | B-1004, B-1005              | merged | 8a9da3db |
| 95    | B-808, B-922, B-983         | merged | 454097ee |
| 94    | B-619, B-839, B-998, B-1000 | merged | 4d663e36 |

## Trimmed 2026-11-26

| Slice | Item  | State  | Merge    |
| ----- | ----- | ------ | -------- |
| 93    | B-864 | merged | 765e855a |
| 92    | B-862 | merged | d05af056 |
| 91    | B-432 | merged | 957a4ac5 |
| 90    | B-431 | merged | df129049 |
| 89    | B-465 | merged | 249730cd |
| 88    | B-809 | merged | 5131f93b |
| 87    | B-810 | merged | ac159a76 |
| 86    | B-903 | merged | 71787805 |

## Trimmed 2026-11-26

| Slice | Item  | State  | Merge    |
| ----- | ----- | ------ | -------- |
| 85    | B-609 | merged | bb36eb88 |
| 84    | B-608 | merged | c4527dc5 |
| 83    | B-751 | merged | 5586ba9b |
| 82    | B-753 | merged | 16ef128c |
| 81    | B-660 | merged | 2b445134 |
| 80    | B-845 | merged | cc58eade |
| 79    | B-870 | merged | 703f7d67 |
| 78    | B-653 | merged | 42cbac3a |

## Trimmed 2026-11-26

| Slice | Item  | State           | Merge    |
| ----- | ----- | --------------- | -------- |
| 77    | B-872 | merged          | f71c773d |
| 76    | B-871 | merged          | a909c5f7 |
| 75    | B-878 | merged          | 7939987b |
| 74    | B-877 | merged          | 261f9fcf |
| 73    | B-874 | merged          | 87a787e1 |
| 72    | B-876 | merged          | c39c1b2a |
| 71    | B-875 | merged          | 41d36b6f |
| 70    | B-873 | merged          | d7dd060b |
| 69    | B-869 | landed 62121513 | bd9922d5 |

## Trimmed 2026-11-26

**Wave 8 (2026-11-26, run-through; resumed after the wave 7 rotation).** Reconciled: no landing cut off, no slices in flight; `prd sync` needed no merge. Slices 61–68 written (landing, Codex, cleanup: B-239, B-240, B-244, B-867, B-442, B-443, B-447, B-639, B-649, B-738, B-545), items claimed, hot files set. Running about 5 at once (wave 7's lesson): first 61, 63, 64, 66, 67 (all opus); then 62, 65 (opus) and 68 (sonnet). 65 waits for 66 (both `land.sh`).

| Slice | Item         | State                        | Merge    |
| ----- | ------------ | ---------------------------- | -------- |
| 68    | B-545        | merged (sonnet)              | 7b608d23 |
| 67    | B-738        | merged (opus)                | a6ade197 |
| 66    | B-639, B-649 | merged (opus), in 65's merge | ee34a22e |
| 65    | B-443, B-447 | merged (opus)                | ee34a22e |
| 64    | B-442        | merged (opus)                | 3c48b294 |
| 63    | B-867        | merged (opus)                | 69bcc9c1 |
| 62    | B-244        | merged (opus)                | 35e43036 |
| 61    | B-239, B-240 | merged (opus)                | 1699763a |

## Trimmed 2026-11-26

| Slice | Item         | State                                                                   | Merge    |
| ----- | ------------ | ----------------------------------------------------------------------- | -------- |
| 60    | B-812        | merged (check passed)                                                   | e5f7b7cb |
| 59    | B-633        | merged (check passed; app-wide, revert alone if sync goes red)          | 7975988e |
| 58    | B-769        | merged (check passed)                                                   | c1fb36b0 |
| 57    | B-824        | merged (check passed; 20/20 under load)                                 | 0783ecf7 |
| 56    | B-754        | merged (check passed)                                                   | 729eeed7 |
| 55    | B-807        | merged (check passed)                                                   | 42781ced |
| 54    | B-623, B-860 | merged (check passed)                                                   | 793bcf65 |
| 53    | B-542        | merged (check passed; cap 4 = +50% unit time, proposal 5 noted on item) | f1166303 |
| 52    | B-768        | merged (check failed only on load, untouched files)                     | dd8d3a21 |
| 51    | B-767        | merged (check passed)                                                   | 4bf25df7 |
| 50    | B-766        | merged (check stopped on load 149; CI gates)                            | 86103144 |

## Trimmed 2026-11-24

**Wave 6 contents (the user, via the backlog session, 2026-11-24; replaces the old wave 6–8 order for these items).** In priority order: (1) agent efficiency, the user's top concern: B-595 (slice agents read only their section), B-596 (cap slice size at planning), B-597 (split ci.mjs and prompt.sh), B-598 (short plan Status); (2) B-696 (check-plan can hang forever); (3) test load: B-542 (cap unit-test workers), B-576 (local lint OOM at 4 GB), B-574 (ESLint exit 134); (4) B-586 (backlog session's phone notifications never arrive); (5) B-705 (minimumReleaseAge missing from pnpm-workspace.yaml); (6) B-464 and B-650 (a hold write drops standing or other flags). Split by hot files as usual; anything that clashes goes to wave 7 in the same order. Codex-review items wait (Codex is out of credits). Wave 5 is unchanged.

**Wave 6 (2026-11-24, this session; run-through).** Reconciled: wave 5 landed (21e81e41), no slices in flight, prd/fixes-tooling up to date with dev. test-gates and inbox-agent are done, so `prompt.sh`/`ci.mjs` are free. Slices 41 (B-597 split, first), 47 (B-576/B-574 measure), 48 (B-705), 49 (B-586 investigation) start now; 42–46 wait on 41's merge. B-542 to wave 7 (vitest.config.ts, test-health-2's), not run before the pause. Models: opus, 48 sonnet. Agents for 41, 47, 48, 49 spawned. B-586 resolved by the user (a187: phone notifications were off); slice 49 needs no merge. 41, 47, 48 merged; agents for 42–46 spawned (opus). Golden prompt test (`prompt-golden.test.mjs`): regenerate it after merging 42–46 (`CARETOOK_UPDATE_GOLDEN=1`). Merged worktrees kept until the wave is green. **Hand-over (2026-11-24, wave 6 all merged, tip 8c921e3e; rotated for context before the gate).** All slices 41–48 merged (49 had no commits); golden regenerated after the last merge: no change, prompt tests pass. Slice agents are done; their worktrees stay until green. **Next:** wave gate `pnpm prd ci run full --wait` (`pnpm prd tier` says full: pnpm-workspace.yaml). Doc folds owed at landing: machinery.md (prompts/ and ci-*.mjs map, slice-brief.mjs, lint 6 GB everywhere, `pnpm prd tier`), loop.md (prompt carries the section), planner.md (slice-size cap, cite PRD parts by exact name), orchestrator.md (no lookup chained ahead of a check; confirm the lease; Status trim from 44), backlog.md (46). Follow-ups to file: `pnpm prd help` prints `design: command not found` (backticks in prd.sh's unquoted heredoc, slice 44); a backlog amend repeats the `Backlog-Tool` trailer (slice 46); slice-fields.mjs warns on a fields line with `Blocked by`. Then: green, `pnpm prd sync`, rerun the gate if synced, `pnpm prd pr`, review (Codex likely out of credits: exit 4, land `--no-review`), land `--tier full`, report via `pnpm prd ask --report`, fold docs, then `pnpm prd status-trim fixes-tooling` (new from slice 44), then the pause after wave 6 (below).

**Wave 5 (2026-11-24, this session, fixes-tooling-9d; run-through).** Reconciled: wave 4 landed (e2771ad), no slices in flight, prd/fixes-tooling up to date with dev. Inbox-agent is done, so `tidy*`/`session*` are free. Slices 31 (re-measure 25 under-load flakes after B-607; proposals, no code), 32 (B-740), 33 (B-741), 34 (B-742), 35 (B-744–B-747), 36 (B-461, B-732), 37 (B-731), 38 (B-638), 39 (B-739, added on the user's word via the backlog session), all opus; items claimed; hot set to stack, ask.test, lease, load-gate.test, tidy-cli.test, session-requests, notices, careGroupInvite.int.test. Not in this wave: B-375 (`vitest.config.ts`, test-health-2's), B-667 (fixture). Second half: a fix slice per item slice 31 finds still failing. Tier: integration (slice 38 is `packages/`), else none.

**Hand-off (2026-11-24, after the wave 5 landing; no slices in flight).** Wave 5 (slices 31–40, all opus) landed in dev as 21e81e41 through PR #153, tier integration; Codex out of credits, landed `--no-review` (said in the report). Gate: integration green on d379cb6d (run 45420630465) and on the dev-synced tip 91eb0473 (run 45421980434). Report: ask a186; to-test `to-test/2026-11-24-1015-fixes-tooling.md`. Slice 31's 24 no-failure items closed by skeptic decide s21 (ask a184, the user can veto). Docs folded: loop.md (fixed clock file, renamed fake files, a world per describe); slice 39 updated inbox.md and backlog.md. Slice worktrees 31–40 removed. Filed: B-751, B-754 (backlog.test beforeAll under load), B-755 (fixes-perf, batch series visits). **Next: wave 6**, the user's contents below (agent efficiency first); then the pause after wave 6 (below). First `pnpm backlog ingest`/`doctor`/`list`, `pnpm prd sync`, and check hot files (`pnpm backlog prd list`).

**Wave 4 (2026-11-24, this session, fixes-tooling-9c; run-through).** Reconciled: no slices in flight, prd/fixes-tooling up to date with dev. Slices 25 (B-418), 26 (B-573, B-446, B-704), 27 (B-582), 28 (B-642), 29 (B-723), 30 (B-654), all opus, all started (worktrees made, agents spawned). Hot set to recover, browser, mcp/readTools int tests, context, lease. Wave notes filed for the unassigned items (B-633…B-732: waves 5–8). Deferred: B-461/B-732 (inbox-agent's `tidy`), B-619 (waits for B-660), B-731 (inbox-agent's `session*`). Filed B-740 (stack.test gc timeout under load, seen in slices 25 and 29 checks). Doc to fold: a fake-clock wait loop keeps its step count small (each step costs process starts). All six merged (tip 6e8ba3f8); items marked done. Gate: CI integration green on 3798b561 (run 45403247910). Slice worktrees 25–30 removed. Dev synced as bdc7a4ef (no conflicts); integration CI green on synced b7a3373f (run 45404279183); dev moved (symptom-catalog, migration 0043), resynced as db3d2c3f; integration CI on 20eed0bf: flake (run 45405266792; only load-gate.test.mjs, dev's lane-cap file, not this branch). PR #150 opened; Codex review waiting. Docs folded: loop.md (tests wait on state, few fake-clock steps, fake pid 99_999_999; trimmed slots/env lines to stay in budget). Context past 160k: rotate after this landing, as planned.

**Hand-off (2026-11-24, after the wave 4 landing; no slices in flight).** Wave 4 (slices 25–30, all opus) landed in dev as e2771ad through PR #150, tier integration; Codex out of credits, landed `--no-review` (said in the report). Gate: integration green on 3798b561 (run 45403247910) and synced b7a3373f (45404279183); dev then moved (symptom-catalog, migration 0043), resynced 20eed0bf: flake only in `load-gate.test.mjs` (dev's lane-cap file), land filed B-744–B-747; B-654's test left the quarantine. Report filed (asks); to-test `to-test/2026-11-24-0843-fixes-tooling.md`. Docs folded: loop.md (tests wait on state, few fake-clock steps, fake pid 99_999_999). Slice worktrees 25–30 removed. Filed in the wave: B-740 (stack.test gc timeout under load), B-741 (ask countdown test races the clock), B-742 (lease.sh TERM race). **Next: wave 5** (re-measure test flakes; items carry `This item: wave 5`); the deferred wave-4 kind (B-461/B-732 tidy-cli, B-731) waits while inbox-agent holds `tidy*`/`session*`; B-740–B-742 can join wave 5. Check hot files first (`pnpm backlog prd list`).

**Wave 3 (2026-11-24, this session; started run-through).** Test-gates is done, so the hold is over. Waves follow the user's order (see _Wave 3_). Slices 17 (B-468, open-session only), 18 (B-525), 19 (B-526), all opus. Inbox-agent-ec confirmed (2026-11-24) its slice 6 leaves `dispatch*.mjs`, `session-requests.mjs`, `context.mjs` alone and narrowed its hot list (keeps `session.sh`, `sessions.mjs`); it messages on landing. So also slices 20 (B-452, after 17), 21 (B-453), 22 (B-454), 23 (B-570), 24 (B-600), all opus. Docs to fold: machinery (a stale ask lock is taken over under `.<id>.takeover`; notices keep their high-water mark in `.seq.d/`; an opener failure is not a death: reopen uncounted, a fresh start or plan worktree removed with `rm.sh`, keep-alive entry restored; the opener falls back to the first window, else a new one; `.dispatch.lock` is taken over under a `<lock>.takeover` guard; a session request notice that cannot post shows in `pnpm prd session requests`). B-586 (phone pushes) needs the user on the real phone: not sliced. B-477 is `scripts/backlog/` (inbox-agent): later.

**Hand-off (2026-11-24, after the wave 3 landing; no slices in flight).** Wave 3 (slices 17–24, all opus) landed in dev as 00894439 through PR #145, tier none (tooling and docs only); Codex out of credits, landed `--no-review` (said in the report). Gate: `pnpm test:tooling` passed on 5f8c6853 (1783) and on the synced tip 11de7bd2 (1830). Dev sync 9fd91277 conflicted with inbox-agent B-515 (an `inbox` session kind) in `context.mjs`/`dispatch-context.mjs`: inbox keeps one limit, hard = soft 160k, rotate unasked (`hardLimitFor("inbox")`, `inboxLimit` in `contextDecision`), said in the report. Report: ask a178; to-test `to-test/2026-11-24-0705-fixes-tooling.md`. Docs folded on dev's text (machinery, orchestrator, backlog; all within budget). Slice worktrees 17–24 removed. inbox-agent-67 told of the landing (its B-733 waited on it). **Next: wave 4** (the user's order: known flakes by cause), from the 74 triaged fixes-tooling items; check hot files first (`pnpm backlog prd list`: inbox-agent keeps `scripts/backlog/`, `lib.sh`, `prd.sh`, `prompt.sh`, `tidy`, `queue`, `session*`, `rotate`, `bye`; asks-relay and staging-ship are not running).

**Hand-off (2026-11-22, wave 2 landing).** Wave 2 (slices 9–16, all opus) merged; dev synced (brought the tedder family seed, switched to `seedPasswordHash` in 1399ff15). Full check passed on 1399ff15 (5722/5722, tooling 811/811). Docs folded (55b318af): machinery.md (`pnpm prd wait`, worker db names, load gate off in `tooling:unit`), data-layer.md (worker names, 10 s test connect, shared seed hash), orchestrator.md (tooling lint), runbook (`DATABASE_CONNECT_TIMEOUT_MS`); loop.md not touched (near budget; the prompts carry `pnpm prd wait check`). Browser: the lean set (the diff touches `package.json` and the pool config). Follow-ups filed: B-544 (fixes-nit, stale `vitest.config.ts:196` comment), B-545 (`rm.sh` reads prd list twice).

**Hand-off (2026-11-22, after the wave 1 landing; no slices in flight).** Wave 1 (slices 1–8, all opus) landed in dev through PR #61 (dev b0b9a31): full check passed on 80aa5175 (5709/5709, tooling 791/791; the first run failed only resetStaging B-466, passed alone 3/3), quick passed on 3b19210e after a conflict-free dev sync, browser `--changed` none needed. Codex reviewed fb529c4 clean; the docs fold and dev merge after it landed `--no-review` (said in the report). Report: ask a49; to-test `to-test/2026-11-22-1127-fixes-tooling.md`. Docs folded: backlog.md (`--archived`), machinery.md (tidy ownership and lsof, session `--if-pid`). B-458's archived-item fixes (B-205/B-206/B-208/B-88/B-222) are applied. B-460 done with slice 5; B-461 noted as likely the same cause (confirm under load). Follow-ups filed: B-527 (fixes-bug, Undo/Done writes uncaught), B-534 (tooling tests and the load gate).

| Slice | Item      | State                                                                                                                                                                       | Merge    |
| ----- | --------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| 49    | B-586     | done (no commits; the user: phone notifications were off, B-586 resolved, a187)                                                                                             | —        |
| 48    | B-705     | merged (sonnet; quick exit 0)                                                                                                                                               | c3eb9ee2 |
| 47    | B-576     | merged (opus; root lint scripts at 6 GB + lint-heap.test; quick passed; 4.8 of 6 GB used, headroom note)                                                                    | f96a6f48 |
| 46    | B-464     | merged (opus; `prd set flags+=`/`flags-=`; quick passed; backlog.md line in hand-off)                                                                                       | 8c921e3e |
| 45    | B-696     | merged (opus; parseArgs first, --base computes the diff, `pnpm prd tier`; quick passed)                                                                                     | 65217709 |
| 44    | B-598     | merged (opus; `pnpm prd status-trim` + history file, docs:budget warns past 6 KB; quick passed; orchestrator.md lines in hand-off)                                          | 306570a6 |
| 43    | B-596     | merged (opus; planner + plan-skeptic rule, pre-merge-commit warns past 12 files; quick passed; planner.md lines in hand-off)                                                | 53481483 |
| 42    | B-595     | merged (opus; slice-brief.mjs embeds section, wave intro, arch decisions, cited PRD parts; startup ~93 KB to ~24 KB; quick passed; loop.md/planner.md lines in hand-off)    | 9d6707f6 |
| 41    | B-597     | merged (opus; golden prompt test, prompts/<kind>.sh, ci-*.mjs; quick passed; machinery.md lines in hand-off)                                                                | 348d5717 |
| 40    | B-500     | merged (opus; quick passed; one world per describe, afterEach cleanup, 15 s timeout kept for 37-39-visit tests; perf follow-up filed)                                       | 31738047 |
| 39    | B-739     | merged (opus; quick passed; Sonnet low, `inbox edit/remove`; its inbox.md/backlog.md edits are the B-739 doc fold)                                                          | 245e2e87 |
| 38    | B-638     | merged (opus; quick passed; test only)                                                                                                                                      | 29736cac |
| 37    | B-731     | merged (opus; quick red only ask.test B-741, tidy-cli B-461)                                                                                                                | 76d4c293 |
| 36    | B-461     | merged (opus; quick passed; fixture written directly)                                                                                                                       | 74d1f6b2 |
| 35    | B-744     | merged (opus; atomic fake-load write, waits on the script line; 20/20 at load 21-30; quarantine lines can go; quick red only ask B-741, tidy-cli B-461, backlog.test B-754) | 2e0d7864 |
| 34    | B-742     | merged (opus; quick passed; signals deferred across mkdir)                                                                                                                  | 8e04cb51 |
| 33    | B-741     | merged (opus; fixed now via CARETOOK_CLOCK_FILE; quick red only stack B-740, tidy-cli B-461, backlog.test B-754; alone 3/3)                                                 | 4fde3463 |
| 32    | B-740     | merged (opus; quick red only ask.test B-741, tidy-cli B-461, backlog.test B-754)                                                                                            | 6570ad88 |
| 31    | B-479 +24 | handed off (opus; measurement, no commits): 24 no failure, proposed close (notes filed); B-500 still fails, slice 40                                                        | —        |
| 30    | B-654     | merged (opus; holders wait on a go file; B-741 ask.test filed)                                                                                                              | 6e8ba3f8 |
| 29    | B-723     | merged (opus; fixed pid 99999999; quick red only stack/backlog/tidy-cli under load)                                                                                         | 0ca671b6 |
| 28    | B-642     | merged (opus; quick passed; fixed 2030 clock, 00:05 case)                                                                                                                   | dd3e33f6 |
| 27    | B-582     | merged (opus; quick passed; ~2.5 s to ~0.8 s)                                                                                                                               | b213f458 |
| 26    | B-573     | merged (opus; quick passed; groups killed per test, cleanup kills children, kill cap 15 s; B-742 lease.sh TERM race filed)                                                  | fdac12d8 |
| 25    | B-418     | merged (opus; cause: 258 fake-clock 300 s steps; step now `CARETOOK_RECOVER_STEP_SECS`; quick red only in stack.test (B-740) and tidy-cli)                                  | cd0e8eae |
| 24    | B-600     | merged (opus; quick passed; doc lines for orchestrator/machinery/backlog in hand-off)                                                                                       | 16f598e9 |
| 23    | B-570     | merged (opus; quick passed)                                                                                                                                                 | fd7c1cb4 |
| 22    | B-454     | merged (opus; quick passed)                                                                                                                                                 | e8bf7ebb |
| 21    | B-453     | merged (opus; quick: only tidy-cli beforeAll at load 30, B-461; alone 3/3)                                                                                                  | 5f319e68 |
| 20    | B-452     | merged (opus; quick passed; adds `rm.sh --no-registry` for undo)                                                                                                            | 5c94e59e |
| 19    | B-526     | merged (opus; quick passed; follow-up B-731)                                                                                                                                | cfa4e90f |
| 18    | B-525     | merged (opus; quick passed on rerun; first run only tidy-cli beforeAll, B-461)                                                                                              | 8a805d94 |
| 17    | B-468     | merged (opus; quick passed on rerun; first run only tidy-cli beforeAll, B-461)                                                                                              | 0e5c25aa |
| 16    | B-466     | merged (full passed on slice)                                                                                                                                               | 3f739326 |
| 15    | B-450     | merged (quick passed on slice)                                                                                                                                              | d0b0324b |
| 14    | B-388     | merged (quick: only resetStaging timed out (fixed by 16))                                                                                                                   | e962e40d |
| 13    | B-405     | merged (quick passed on slice)                                                                                                                                              | 6f8d07be |
| 12    | B-444     | merged (quick passed on slice)                                                                                                                                              | 9a1479e9 |
| 11    | B-534     | merged (full passed on slice)                                                                                                                                               | 0d7e9205 |
| 10    | B-445     | merged (quick passed on slice)                                                                                                                                              | da329245 |
| 9     | B-451     | merged (full passed on slice: package.json; browser not run, no stack)                                                                                                      | 4adeb2da |
| 8     | B-484     | merged (quick passed on slice)                                                                                                                                              | af134b65 |
| 7     | B-475     | merged (test race, not a timer; Undo catch: B-527 fixes-bug)                                                                                                                | cd8cc1f5 |
| 6     | B-458     | merged (tooling)                                                                                                                                                            | a8ab24cc |
| 5     | B-441     | merged (conflict with 4 in tidy-cli.mjs resolved; +B-460 fix: load gate off in tidy-cli.test)                                                                               | d971f6fa |
| 4     | B-440     | merged (tooling; tidy-cli.test beforeAll 10 s timeout under load: B-460)                                                                                                    | 1a7ad440 |
| 3     | B-411     | merged (tooling: rotate.test 20 s timeout at load 126, passes alone)                                                                                                        | 7ccc8ff8 |
| 2     | B-394     | merged (quick passed; 20 s timeout kept, see note)                                                                                                                          | 26e83fa4 |
| 1     | B-381     | merged (quick passed on slice)                                                                                                                                              | 3df76253 |

## Hand-offs moved from _Status_ (2026-11-29)

- **Wave 11 landed** (2026-11-26) as c99c452 (PR #227). Since then the Risa split landed: the loop tooling is Risa's (`risa …` replaces `pnpm prd …`/`pnpm backlog …`); Caretook keeps `scripts/project/` and `scripts/browser-checks/`.
- **Wave 12 landed** (2026-11-28) through PR #340 at full (run 46171924664, Codex clean on abf3b81); dev pushed 5f77754..8377fdb; to-test/2026-11-28-1249-fixes-tooling.md. Folded: search.md's query timing. B-954 bit at the browser checks after the sync (stack lacked `user.group_limit`; `pnpm datastore:migrate` fixed it). **Idle hand-over:** no slice in flight; the next session starts wave 13 from the waiting items (B-1045, new: `risa rotate --self` failed, Risa tooling, likely Risa's like B-954).
- **Wave 13 landed** (2026-11-28) through PR #342 at full (run 46174655374, Codex clean on 517e978); dev ce5dc44..eb2a078, notice 2063b8213; to-test/2026-11-28-1323-fixes-tooling.md. Slices 102, 104–108 merged; 103 (B-782) needed no code (fixed by 273ba77a0). Browser checks app-shell, invites, marketing 3/3. Folded: the onboarding test account (app-shell.md, seed-accounts.md), web:unit's `~/` (loop.md). Lesson: request a CI run once and commit nothing until its verdict (a second push cancels the first run). Seeds changed: the main checkout needs `pnpm datastore:reset` (the user's). **Idle hand-over:** no slice in flight; the next session starts wave 14 from the waiting items.
- **Wave 14 landed** (2026-11-28) through PR #343 at integration (run 46178745404, Codex clean on da2c125); dev 5868035..f7147d5; to-test/2026-11-28-1408-fixes-tooling.md. Slice 109 (B-1051): Given all is set-based (one lock statement, one read, one INSERT; ~1 s to ~0.1 s per run). Browser check roundtrip failed until this stack's PowerSync was restarted (it served sync rules from before a dev merge that added tag.color); noted on B-954. Folded: app-shell.md's onboarding account trimmed to a pointer (doc budget). Lesson: after a dev merge that changes `powersync/`, restart the stack's PowerSync container before browser checks. **Idle hand-over:** no slice in flight; the next session starts wave 15 from the waiting items (new: B-1054, session-end browser check assumes a symptom row in view).
- **Wave 15 landed** (2026-11-28) through PR #346 at components (run 46181031223, Codex clean on cf7691e); dev fast-forwarded to 7eaa9e6; to-test/2026-11-28-1433-fixes-tooling.md. Slice 110 (B-1054): session-end clicks the first row's kind filter link (every caretaker timeline row has one), not a symptom row. Slice 111 (B-1057): the tags merge test waits for the dialog to close, then polls the note's chips (a one-shot read raced their live query). Browser check session-end 1/1. Nothing to fold. Lesson: `risa sync` said no merge was needed but `risa pr` refused (dev moved); `risa sync --force` then a CI rerun on the synced tip cleared it. **Idle hand-over:** no slice in flight; the next session starts wave 16 from the waiting items (new: B-1059, frame.browser.test.tsx group-menu flake).
- **Wave 16 landed** (2026-11-28) through PR #351 at components (run 46184320661, Codex clean on 4aab470); dev 112506e..ab88886 (an unsynced tip sharing no file with dev's one new commit); to-test/2026-11-28-1513-fixes-tooling.md. Slice 112 (B-1059, opus): the frame switch test reopened the group menu during its exit animation (focus never arrived, Escape did nothing); it now waits for the menu to close and for focus before Escape. Nothing to fold. **Wrapped up** on the user's word: no slice in flight; `risa rm fixes-tooling` closes the run so fixes-bug can start. The next fixes-tooling run starts from the waiting items below.

## Moved from Status by hand (2026-11-30, after wave 25)

- **Run of 2026-11-29 (evening, dispatcher):** synced dev; two new waiting flakes, B-1122 (resetStaging int test timed out at 60 s) and B-1137 (medicationTags filter, an extra URL param; a recurrence after slice 129). **Wave 23:** slices 131 (B-1122) and 132 (B-1137), both opus. Neither touches fixes-ui's hot files. Slice 131: the wipe's N² cost came from `timeline_entry_rescheduled_to_fk`'s ON DELETE SET NULL with no index on `(group_id, rescheduled_to)` (10k leftover entries: 5.5 s to 0.6 s); migration 0058 adds a partial index (renumber on a clash at landing); the test stays quarantined (`scripts/ci/quarantine.txt`) until `risa ci` clears it. To fold: data-layer.md (a foreign key's check needs an index on its key columns). Slice 132: a real bug in `ui/SearchFilterBar` (slice 129's open case): a keystroke during a filter choice's transition built its search from the stale rendered location and wrote the old `status` back; it now reads the router's pending or current location (via `UNSAFE_DataRouterContext`, as `useSheetExit` does); a new test reproduces it; B-1137's quarantine entry stays for `risa ci`. To fold: ui-kit.md.
- **Wave 23 landed** (2026-11-29) as 5632b9a through PR #441 at full (run 46305932023 green on c627b6a3; after `risa sync --force` for the live B-1103 brake notice, a components recheck 46306724966 on the synced tip 20d9d43; **Codex out of credits: not reviewed**, landed `--no-review`); to-test/2026-11-29-1537-fixes-tooling.md. Folded data-layer.md and ui-kit.md (trimmed to budget). Land refuses a PR head behind the local tip: run `risa pr` after a sync.
- **Wave 24** (new run, dispatcher, 2026-11-29 late evening; landing mode unchanged): slices 133 (B-1156), 134 (B-1178), 135 (B-1205), all opus, side by side. No overlap with quick-entry-4's or fixes-bug's hot files. Slice 133: a tap before the last move's week rendered asked for that same week again (a real bug for a quick tapper; deterministic with the loader held, CI's own timing inferred); `WeekPicker` now counts from the week last asked for. Its three controls became buttons, not links (say so in the landing report). It also touches `components/print/weekly/`, so `medicationPages.browser.test.tsx` (booklet) first runs in the wave's CI. Slice 134: count and cleanup scoped by TAG, read from `note_document.text` and the pending Yjs update. Slice 135: a real screen bug (the delete's fetcher lived in `PeriodActions`, which unmounts when the live track drops the period first, leaving the user on the deleted notice); `useDeletePeriod` now owns it in the page (user-visible: say so in the report). All three merged; components run 46347741821 green on eb90a4445 (the quarantined test passed too); no dev sync needed; care-periods.md folded (medications.md is at budget and gains nothing). Follow-up filed: B-1214 (fixes-bug). Browser suite not run (the user: ask first); app-shell passed on slice 134's tip. **Landed** (2026-11-29) as 4e2473b76 through PR #484 at components (after `risa sync --force` for dev's Vite config, run 46348687661 green on e765d6d6; **Codex out of credits: not reviewed**, landed `--no-review`); to-test/2026-11-29-2248-fixes-tooling.md.
