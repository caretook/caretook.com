# Plan: Fixes (tooling)

Small tooling fixes: scripts, checks, tests and flakes. There is no PRD: this plan is the whole spec, and its orchestrator appends one slice per waiting item. Rules: [`plans/fixes-rules.md`](fixes-rules.md). Topic `fixes-tooling`.

## Status

**From the user:**

- 2026-11-28 (relayed by the backlog session, when asked to switch sessions to the personal account): "Yes, switch now"
- 2026-11-28 (relayed by the backlog session): "Wrap up fixes-tooling" (land the slices in flight, start no new ones, then close out the run with `risa rm` so fixes-bug and then fixes-ui can start; waiting items stay in the backlog for the next run) — carried out for that run (wave 16); fixes-bug has since run and gone idle, and the dispatcher started this new run 2026-11-29

**Landing mode: run everything through** (started run-through by the dispatcher 2026-11-28; land each green wave, clean up, ask only real questions via `risa ask`).

**History:** earlier hand-offs and landed waves' rows are in [`plans/fixes-tooling-history.md`](fixes-tooling-history.md) (`risa status-trim`).

- **Run of 2026-11-29 (evening, dispatcher):** synced dev; two new waiting flakes, B-1122 (resetStaging int test timed out at 60 s) and B-1137 (medicationTags filter, an extra URL param; a recurrence after slice 129). **Wave 23:** slices 131 (B-1122) and 132 (B-1137), both opus. Neither touches fixes-ui's hot files. Slice 131: the wipe's N² cost came from `timeline_entry_rescheduled_to_fk`'s ON DELETE SET NULL with no index on `(group_id, rescheduled_to)` (10k leftover entries: 5.5 s to 0.6 s); migration 0058 adds a partial index (renumber on a clash at landing); the test stays quarantined (`scripts/ci/quarantine.txt`) until `risa ci` clears it. To fold: data-layer.md (a foreign key's check needs an index on its key columns). Slice 132: a real bug in `ui/SearchFilterBar` (slice 129's open case): a keystroke during a filter choice's transition built its search from the stale rendered location and wrote the old `status` back; it now reads the router's pending or current location (via `UNSAFE_DataRouterContext`, as `useSheetExit` does); a new test reproduces it; B-1137's quarantine entry stays for `risa ci`. To fold: ui-kit.md.
- **Wave 23 landed** (2026-11-29) as 5632b9a through PR #441 at full (run 46305932023 green on c627b6a3; after `risa sync --force` for the live B-1103 brake notice, a components recheck 46306724966 on the synced tip 20d9d43; **Codex out of credits: not reviewed**, landed `--no-review`); to-test/2026-11-29-1537-fixes-tooling.md. Folded data-layer.md and ui-kit.md (trimmed to budget). Land refuses a PR head behind the local tip: run `risa pr` after a sync.
- **Wave 24** (new run, dispatcher, 2026-11-29 late evening; landing mode unchanged): slices 133 (B-1156), 134 (B-1178), 135 (B-1205), all opus, side by side. No overlap with quick-entry-4's or fixes-bug's hot files. Slice 133: a tap before the last move's week rendered asked for that same week again (a real bug for a quick tapper; deterministic with the loader held, CI's own timing inferred); `WeekPicker` now counts from the week last asked for. Its three controls became buttons, not links (say so in the landing report). It also touches `components/print/weekly/`, so `medicationPages.browser.test.tsx` (booklet) first runs in the wave's CI. Slice 134: count and cleanup scoped by TAG, read from `note_document.text` and the pending Yjs update. Slice 135: a real screen bug (the delete's fetcher lived in `PeriodActions`, which unmounts when the live track drops the period first, leaving the user on the deleted notice); `useDeletePeriod` now owns it in the page (user-visible: say so in the report). All three merged; components run 46347741821 green on eb90a4445 (the quarantined test passed too); no dev sync needed; care-periods.md folded (medications.md is at budget and gains nothing). Follow-up filed: B-1214 (fixes-bug). Browser suite not run (the user: ask first); app-shell passed on slice 134's tip. **Landed** (2026-11-29) as 4e2473b76 through PR #484 at components (after `risa sync --force` for dev's Vite config, run 46348687661 green on e765d6d6; **Codex out of credits: not reviewed**, landed `--no-review`); to-test/2026-11-29-2248-fixes-tooling.md.
- **Wave 25** (new run, dispatcher, 2026-11-30; landing mode unchanged: run everything through): slices 136 (B-1225, opus) and 137 (B-1228, opus), side by side. No overlap with fixes-bug's (`routes/account/verify-email/`) or fixes-nit's hot files. Both agents spawned. Slice 137 handed off (d46419cee; its slice check passed; merged): `entriesOf` and `todosOf` order by id, no assertion changed; the flake was not reproduced. Slice 136 (merged): the flake was the group layout's live queries still owed a result at 300 ms (run 46358191123's log; the old test failed 10 of 10 under 20x throttle, the new one passed 10 of 10); the test settles first, then starts the ticker; `settle` untouched. Follow-up filed: B-1229 (onboardingUser.int.test.ts's unordered reads), for a later wave. Components run 46362553058 green on deea4872c (both quarantined tests passed in it); no dev sync needed, no browser checks apply; nothing to fold (tests only). Next: PR, Codex review, land.
- **Waiting triaged items:** none (B-459 and B-780 are parked, not for this topic by the user's word of 2026-11-27).
- **Watch:** wait on a check with `risa wait check`; confirm any failure alone 3x before calling it a flake. Agent shells need Node 24 first on PATH (`$HOME/.nvm/versions/node/v24.*/bin`).
- Gotchas: this Status table's columns must stay exactly Slice | Item | State | Merge (`fixes-plans.test.mjs`).

| Slice | Item   | State  | Merge     |
| ----- | ------ | ------ | --------- |
| 136   | B-1225 | merged | ac421b698 |
| 137   | B-1228 | merged | 3907f1e2e |

## Wave 1

Each item's backlog notes (`pnpm backlog show B-<n>`) carry the details. For a flake, **first show the cause** (a test that fails deterministically, or a reasoned reading of the race) and fix that cause; a longer timeout alone is acceptable only when the work is genuinely large and the hand-off says so. Never touch `vitest.config.ts`, `eslint.config.js`, `scripts/eslint/` or `apps/web/test/` (test-health's hot files), nor `scripts/loops/lib.sh`, `land*`, `prompt.sh`, `prd.sh`, `dispatch*`, `lease*`, `codex-review*` (agent-autonomy's).

### Slice 1: the connector privacy test asserts on fields, not a substring (B-381)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/connectors.md · Tests: integration

`packages/api/src/connectors/readTools.int.test.ts` 'nothing private leaves' fails when a random UUID contains the birth year (e.g. `…072194195bed` matches `1941`).

- The test checks that no private value (the birth date and the other private values it guards) appears among the output's field values, not by a substring search over the whole serialized output; it still fails if a private value leaks.
- Integration test: the rewritten assertion; show in the hand-off that a leaked private value still fails it and a UUID containing the year doesn't.

### Slice 2: the list_timeline connector test survives load (B-394)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/connectors.md · Tests: integration

`packages/api/src/connectors/mcp.int.test.ts` 'list_timeline: … paged at 50' times out at Vitest's 5 s default under load.

- Make the test's world cheaper (bulk insert the 50+ entries rather than one service call each, while still crossing the page boundary) so it runs well under the limit; an explicit per-test timeout only if the work still needs it, with a comment saying why.
- Integration test: the same assertions as today, faster (before/after time in the hand-off).

### Slice 3: a session's end is recorded only by its own wrapper (B-411)

Stack: no · Reads: plans/fixes-rules.md, docs/agents/machinery.md · Tests: unit

`scripts/loops/session.sh` writes `ended` and `exit` unconditionally when its session exits, so a second session opened under the same name gets marked ended when the first exits.

- At exit, `session.sh` records the end only when the record's `pid` is still its own (a compare-and-set in `sessions.mjs`, e.g. a `--if-pid <pid>` guard that no-ops when the pid differs); otherwise it leaves the record and says so on stderr.
- Unit test (`sessions.test.mjs`): ending with a stale pid leaves the newer record live; ending with the matching pid marks it ended.

### Slice 4: tidy keeps a topic's database whose name ends -w<n> (B-440)

Stack: no · Reads: plans/fixes-rules.md, docs/agents/machinery.md · Tests: unit

`pnpm prd tidy --yes`: the worker-copy label from `test-db.sh list` overrides the known owner, so a database for a topic ending `-w1`..`-w16` reads as an orphan worker copy and is dropped (`tidy-cli.mjs` ~158).

- Match database names against known worktree bases (and their worker names) first; only a name matching no known owner can be an orphan worker copy. Keep the logic in `tidy.mjs` (pure) where it can be.
- Unit test (`tidy.test.mjs`): a live topic `foo-w2` keeps its database and its workers' copies; a worker copy of a gone topic is still an orphan.

### Slice 5: tidy treats a failed lsof as unknown, not idle (B-441)

Stack: no · Reads: plans/fixes-rules.md, docs/agents/machinery.md · Tests: unit

`pnpm prd tidy`: a missing or failing `lsof` reads as "no process in any worktree" (`tidy-cli.mjs` ~52), so `--yes` can remove an active one.

- An unavailable or failed process inspection is "unknown": tidy keeps every worktree it would have removed for being idle, and says why. lsof's "nothing found" exit still means none.
- Unit test: an inspection that fails keeps worktrees and reports it; an empty successful one still allows removal.
- Slice 4 also edits `tidy-cli.mjs`/`tidy.mjs`: keep the change local to the process inspection.

### Slice 6: backlog set and note can change archived items (B-458)

Stack: no · Reads: plans/fixes-rules.md, docs/agents/backlog.md · Tests: unit

`pnpm backlog set` and `note` refuse an archived item ("is archived; it can't be changed here"), so hygiene fixes to B-206, B-208, B-88, B-222 can't be made.

- Add an `--archived` flag to `set` and `note` that changes an archived item in place, keeping it archived; without the flag the refusal stays and names the flag. Document it in the script's help.
- Unit test: `set --archived` and `note --archived` change an archived item and leave it archived; without the flag they still refuse.
- Don't apply the B-206/B-208/B-88/B-222 changes themselves (the orchestrator does after landing).

### Slice 7: the undo timer no longer fires after a test's database closes (B-475)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/todos.md, docs/domain/components.md · Tests: component

`timelineSimpleTodos` 'a viewer… done-only change' leaves an undo timer (`useTodoTick` → `reopenTodo` → `liveTodo`) that fires after the test's database closes: Unhandled Rejection 'Client has already been closed'.

- The pending undo timeout is cleared on unmount (an unmounted screen shouldn't write later), not a harness change (`apps/web/test/` is another topic's).
- Component test: unmounting with an undo pending runs no write afterwards (timers advanced past the undo window, no rejection).

### Slice 8: the staff banner test doesn't race its 2 s window (B-484)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/admin.md, docs/domain/components.md · Tests: component

`apps/web/app/routes/app/layout/staff.browser.test.tsx` 'offline, the cached banner shows; it goes at its end time without a reload' sets `endsAt` to now + 2 s, so a render over 2 s sees the banner already gone.

- Drive the end time with a controlled clock (fake timers for the end-time timer only, never a stepped `Date`), or set `endsAt` from after the first render is confirmed, so render time can't eat the window.
- Component test: the banner shows, then goes at its end time, independent of render duration.

## Wave 2

Same rules as wave 1: for a flake, **first show the cause**, then fix it; a longer timeout alone only when the work is genuinely large and the hand-off says so. Never touch a running topic's hot files (`pnpm backlog prd list`: ui-kit-3's `components/ui/`, `lib/app-shell/`; sync-safety's `packages/api/src/sync`, `apps/web/app/lib/sync/`, `packages/data/src/services/`). Loops never edit `docs/` or AGENTS.md: say in the hand-off what a doc should gain and the orchestrator folds it in.

### Slice 9: tooling-only landings still lint what they change (B-451)

Stack: no · Reads: plans/fixes-rules.md, docs/agents/orchestrator.md, docs/agents/machinery.md · Tests: unit

The check gate's "none needed" (every changed file is Markdown, `scripts/loops/`, `scripts/backlog/` or `.githooks/`) runs no eslint, so a lint error in a tooling `.mjs` reached dev (B-451's note).

- `pnpm test:tooling` (or the step the gate requires for "none needed") also runs eslint and prettier on the changed tooling files (`dev...HEAD`), and fails on an error; keep it fast (only the changed files).
- Unit test: the planner (`check-plan.mjs` or its neighbour) puts the lint step on a tooling-only diff and leaves it off a Markdown-only one.
- Slice 12 edits `lib.sh`'s `docs_only`: keep this change out of that function.

### Slice 10: a wait on the check lease that ends (B-445)

Stack: no · Reads: plans/fixes-rules.md, docs/agents/loop.md, docs/agents/machinery.md · Tests: unit

Agents wait on checks with `until ! pgrep -f "prd check"`, which never exits (it matches its own shell and any session whose prompt mentions the command).

- Add a command that blocks until this worktree's check (or a named lease kind's holder for this worktree) is gone, with a timeout and exit 75 on it, e.g. `pnpm prd wait check [--timeout S]`, built on `lease.sh holders`; list it in `pnpm prd help`.
- Point the slice and orchestrator prompts (`prompt.sh`'s text) at it wherever they tell an agent to wait on a check, and say "never `pgrep -f`". The hand-off names the doc line for loop.md.
- Unit test: the wait returns once the lease is released, and exits 75 at its timeout while it's held.

### Slice 11: tooling tests don't wait on the real load gate (B-534)

Stack: no · Reads: plans/fixes-rules.md, docs/agents/machinery.md · Tests: unit

Tooling tests that run `new.sh` without `CARETOOK_LOAD_GATE=off` poll the real machine's load (15 s, up to 600 s) and time out under load.

- Every tooling test env that runs `new.sh` (or anything that gates on load) sets `CARETOOK_LOAD_GATE=off`; prefer one shared test-env helper over per-file lines. Find them all (grep), list them in the hand-off.
- Look at `registry.cli.test.mjs` 'doctor reports…' and `rotate.test.mjs` 'sets done only for a merged branch…' (20 s timeouts once under load): show the cause and fix it, or say why the time is genuine.
- Unit test: a test asserting the gate is off in the shared env (or that `new.sh` under it doesn't poll).

### Slice 12: a code file renamed to .md isn't docs only (B-444)

Stack: no · Reads: plans/fixes-rules.md, docs/agents/orchestrator.md · Tests: unit

`docs_only` in `lib.sh` uses `git diff --name-only`, which shows only a rename's destination, so a `.sh`→`.md` rename counts as docs only.

- Use `--no-renames` (both sides listed) in `docs_only` and the other name-only diffs in `lib.sh` that decide a gate (the exempt check at ~136); keep each change to the diff flags.
- Unit test (the tooling test that covers `docs_only`): a rename from `.sh` to `.md` is not docs only; a Markdown-only change still is.

### Slice 13: worker databases live in their own namespace (B-405)

Stack: no · Reads: plans/fixes-rules.md, docs/agents/machinery.md · Tests: unit

Worker copies are `<base cut to 59>_w<n>`: two long topics share copies, and worktree `foo`'s worker 1 is the base database of a worktree `foo-w1`.

- Give worker copies a name no worktree base can produce and that keeps a short hash of the full base when shortened (within Postgres's 63 bytes); update `testDatabase.ts` (`isOwnDatabase`), `globalSetup.ts`, `test-db.sh` (`list`, `drop`) and tidy's matching (`tidy.mjs`) together. Old-style copies left on the shared Postgres are still recognised by tidy as orphans (or dropped once); say which.
- Unit tests (`testDatabase.test.ts`, `tidy.test.mjs`): two long bases get distinct worker names; `foo`'s worker can't equal `foo-w1`'s base; a worker of a gone topic is still an orphan.

### Slice 14: the connector integration tests survive 'Connection terminated' (B-388)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/connectors.md, docs/domain/data-layer.md · Tests: integration

`mcpWrites`, `mcp`, `readTools` `.int.test.ts` and `todoRename.int.test.ts` fail under load with 'Connection terminated' (passes alone).

- First find the cause from the code (pool settings, idle or connect timeouts, a client closed while a request is in flight, a test ending before the server's work does, Postgres `max_connections` with 16 workers) and show it, ideally by reproducing it (e.g. a constrained pool or a deliberate slow query). Fix that cause in the test harness or the pool config the tests use (not `vitest.config.ts` without saying why).
- Integration test: the reproduction passes after the fix; the hand-off shows before/after.

### Slice 15: roles.int.test.ts's summary query is fast (B-450)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/data-layer.md · Tests: integration

`rolesSummary` (`packages/data/src/db/roles/applyRoles.ts`) runs a correlated `NOT EXISTS` between `information_schema.column_privileges` and `role_table_grants` (~2.2 s per role), past the 10 s hook timeout; fixes-bug put a 60 s stopgap in the test.

- Rewrite the summary on `pg_catalog` (or without the correlation) so it returns the same result well under a second per role; then remove the 60 s stopgap if the test runs well inside the defaults.
- Integration test: the same assertions, with before/after times in the hand-off; any `db:roles`/`db:access` output that uses the summary is unchanged.

### Slice 16: resetStaging's test is fast under load (B-466)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/data-layer.md, ops/runbook.md · Tests: integration

`resetStaging.int.test.ts` 'wipes everything but real sign-ins, reseeds' times out at 30 s under load (3–10 s alone).

- Find where the time goes (time the wipe and each seed step) and cut it: a lighter world for the test (a small seed through the same reset path), batching, or one transaction; the reset's behaviour on staging doesn't change.
- Integration test: the same assertions, well under the limit (before/after in the hand-off).

## Wave 3

The user's wave order (2026-11-23): 3 context, dispatcher, sessions; 4 known flakes by cause; 5 re-measure test flakes; 6 check flow; 7 landing, Codex, cleanup; 8 planning and prompts. Same rules as waves 1 and 2. Never touch a running topic's hot files (`pnpm backlog prd list`: inbox-agent's `scripts/backlog/`, `scripts/loops/lib.sh`, `prd.sh`, `prompt.sh`, `dispatch*`, `tidy*`, `queue*`, `session*`, `rotate*`; sync-safety's sync paths). Loops never edit `docs/` or AGENTS.md: say in the hand-off what a doc should gain.

### Slice 17: open-session.sh opens a tab when iTerm2 has no current window (B-468)

Stack: no · Reads: plans/fixes-rules.md, docs/agents/machinery.md · Tests: unit

`scripts/loops/open-session.sh` (~79) takes `current window` when `(count of windows) > 0`; with iTerm2 hidden, minimised or without a key window that is `missing value`, and osascript exits 1 ("Can't get current tab of missing value (-1728)").

- When `current window` is missing value, fall back to the first window, or create a window when there is none usable; the tab then opens as usual. Keep the change inside the AppleScript and its shell wrapper.
- The dispatcher tells "the tab never opened" (the opener exited non-zero) from "the session died": an open failure adds no reopen count, leaves no worktree that blocks other planners or starts, logs one line and retries at a later tick (`dispatch.mjs`; inbox-agent confirmed 2026-11-24 its last slice leaves it alone).
- Unit tests: the generated AppleScript handles a missing current window (falls back, never addresses `current tab of missing value`); a dispatcher tick whose opener fails records no death and no reopen.
- Slices 20–22 also edit `dispatch.mjs`: keep this change to the open path.

### Slice 18: an ask lock's takeover is atomic (B-525)

Stack: no · Reads: plans/fixes-rules.md, docs/agents/machinery.md · Tests: unit

`withAskLock` (`scripts/loops/asks.mjs` ~227–261): two processes that both see a dead holder's lock as stale both `rmSync` it, so one can delete the other's fresh lock, and an answer and a default overlap.

- Take over a stale lock atomically: rename-then-verify, or a short takeover mutex like `lease.sh`'s `.takeover`, so only one taker wins and a fresh lock is never removed. A live holder's lock is never removed.
- Unit test (`asks.test.mjs`): two takers racing over one stale lock end with exactly one holder, and a lock taken fresh after the stale check is not deleted (drive the interleaving deterministically, e.g. by a hook between the stale check and the removal).

### Slice 19: notice ids never go back (B-526)

Stack: no · Reads: plans/fixes-rules.md, docs/agents/machinery.md · Tests: unit

`createNotice` (`scripts/loops/notices.mjs` ~109–152): the `.seq` high-water mark is updated check-then-rename, so two concurrent posts can lower it; once both notices expire an id is reused, and a late `notices --done` withdraws a newer notice.

- Serialise the seq update (a lock) or raise it so it can only move up (e.g. re-read and retry until the stored value is at least n), so an id is never handed out twice.
- Unit test (`notices.test.mjs`): the n1/n2 interleaving Codex reproduced (the lower write landing last) leaves `.seq` at the higher id, and a later post gets a new id.

### Slice 20: a failed new.sh in a dispatcher start leaves no orphan worktree (B-452)

Stack: no · Reads: plans/fixes-rules.md, docs/agents/machinery.md · Tests: unit

`dispatch.mjs` (~408): `writeRecord` comes after the `new.sh` break, so a start or plan whose `new.sh` fails after making the worktree leaves it with no managed record; later ticks treat it as opened by hand and it holds a slot for good.

- Write the managed record (a setup state) before `new.sh`, or remove the partial worktree on failure; either way a failed setup frees its slot and is retried or reported, never counted as a hand-opened session.
- Unit test (`dispatch.test.mjs`): a `new.sh` that fails after creating the worktree leaves no slot held at the next tick.
- Blocked by slice 17 (both change the start path of `dispatch.mjs`); slices 21–22 edit other functions there. Slice 17 already removes a worktree `new.sh` made this tick when the opener then fails (`rm.sh <name>`, the `fresh` flag): reuse that for a failed `new.sh`.

### Slice 21: a 'hold the topic' answer is consumed only once the hold is written (B-453)

Stack: no · Reads: plans/fixes-rules.md, docs/agents/machinery.md · Tests: unit

`dispatch.mjs` (~353): `updateState` deletes `asked` and `reopens` whatever the backlog write's `r.ok`, so a failed hold write lets the same tick reopen the session.

- Consume the answer and clear the count only after the hold is written; on a failed write keep both, skip the topic this tick, log one line, and retry next tick.
- Unit test: a failing hold write leaves the answer and the count, and the topic isn't reopened that tick; a succeeding one consumes them.

### Slice 22: the dispatcher lock's takeover is atomic (B-454)

Stack: no · Reads: plans/fixes-rules.md, docs/agents/machinery.md · Tests: unit

`dispatch.mjs` `takeLock` (~200) unlinks a dead holder's lock from an earlier pid read, so two dispatchers starting together can both take it (Codex reproduced 6/30).

- Make the takeover atomic (rename a temp lock over it and re-read, or a mkdir lock): exactly one of two racing starters holds it. If slice 18 lands a shared helper for stale-lock takeover first, reuse it; otherwise keep it local.
- Unit test: two takers racing over a stale lock (deterministic interleaving) end with one holder; a live holder's lock is never taken.

### Slice 23: session request notices fit the notice board (B-570)

Stack: no · Reads: plans/fixes-rules.md, docs/agents/machinery.md · Tests: unit

`requestNotice` in `scripts/loops/session-requests.mjs` has no length bound: with 40-character names a refusal reaches 201 characters, `createNotice` rejects it, and the requester hears nothing.

- Bound the text to the board's `MAX_TEXT`, keeping the request id and its outcome (cut the variable parts, e.g. names or the opener's error, with an ellipsis); if a post still fails, the request step logs it where the requester can see it.
- Unit test (`session-requests.test.mjs`): long names and a long opener error give a notice within `MAX_TEXT` that still carries the id and outcome.

### Slice 24: soft and hard context limits for orchestrators and the backlog session (B-600)

Stack: no · Reads: plans/fixes-rules.md, docs/agents/machinery.md · Tests: unit

Slice agents already have soft 175k / hard 300k (`context.mjs`, hotfix 86447987). Orchestrators and the backlog session still share one 160k limit (`limitOf`), and a backlog session is told to hand off unasked while the dispatcher's question (`dispatch-context.mjs`) defaults to rotating. The user (2026-11-22, 2026-11-23): orchestrators and backlog soft 160k, hard 225k; **a backlog session's limit is soft and never a forced close**: past it the session tells the user and lets them choose (hand off or keep going); no answer means keep going.

- Orchestrators: the soft reminder at 160k (judge, as slice agents do), the hard one at 225k (rotate at the next safe point, as today's text says); `CARETOOK_CONTEXT_LIMIT` keeps overriding the soft value; the dispatcher's rotation question waits for the hard limit.
- Backlog session: a soft reminder only (tell the user its size and ask, hand off or keep going); no hard hand-off; the dispatcher's question for a backlog session defaults to "leave it" (keep going), never rotating.
- Keep `pnpm prd context` and `liveSizes` output right for both limits.
- Unit tests (`context.test.mjs`, `dispatch-context.test.mjs`): the orchestrator's soft and hard thresholds; the backlog session's reminder never says to hand off unasked; the dispatcher's backlog question defaults to keep going.
- Hand-off: the lines loop.md, machinery.md and orchestrator.md should change (they state 160k).

## Wave 4

The user's order: known flakes by cause. Same rules as waves 1–3: **first show the cause** (a deterministic failure, or a reasoned reading of the race from the code), then fix that cause; a longer timeout alone only when the work is genuinely large and the hand-off says so. Never touch a running topic's hot files (`pnpm backlog prd list`: inbox-agent's `scripts/backlog/`, `lib.sh`, `prd.sh`, `prompt.sh`, `tidy*`, `queue*`, `session*`, `rotate*`, `bye*`, `dispatch*`, `keep-alive*`, `open-session*`; test-health-2's `vitest.config.ts`, `apps/web/test/`, sync paths, `sync-matrix*`; symptom-catalog's timeline paths). Loops never edit `docs/` or AGENTS.md: say in the hand-off what a doc should gain. Not in this wave: B-461/B-732 (`tidy-cli.test.mjs`, inbox-agent's hot `tidy`), B-619 (search speed: not reproduced in 24 runs; waits for CI failure messages, B-660).

### Slice 25: recover's '--at a time that has passed' test doesn't depend on the machine (B-418)

Stack: no · Reads: plans/fixes-rules.md, docs/agents/recovery.md · Tests: unit

`scripts/loops/recover.test.mjs` (~597) '--at a time that has passed waits until tomorrow' fails in a full `pnpm test:tooling` run under load and passes alone; the assertion output was never captured.

- Find the cause from the code (`recover.sh`/`recover-lib.mjs`'s clock: the fake `CARETOOK_CLOCK_FILE`, any real `date` read, the local time zone the `--at` time is read in, the fake `sleep` and the test's timeout) and show it; fix that cause so the test passes at any load, time zone and time of day.
- Unit test: the same assertions, plus a case that pins the cause (e.g. a non-UTC `TZ`, or a real-clock read that must not happen).

### Slice 26: the browser harness tests don't count load-wait lines, and leave no process group behind (B-573, B-446, B-704)

Stack: no · Reads: plans/fixes-rules.md, docs/agents/machinery.md · Tests: unit

`scripts/loops/browser.test.mjs`: 'passes a clean spec' (~182) gets a third output line under load where it expects two (likely `browser.sh`'s `load_gate_wait` line, not confirmed); 'kills a spec at its cap, worker and all, and retries it once' failed at load 47 ("expected false to be true" after 9.7 s, real-time sleeps); and an interrupted run left its silent fixture's process group alive for days (B-704).

- Confirm what the extra line is (run the test's harness with the load gate busy) and fix the cause: the tests run `browser.sh` with the load gate off (`CARETOOK_LOAD_GATE=off`, the shared test env from B-534) or assert on the lines that matter, not a count.
- The kill test waits on the event (the process gone, the retry's marker), not on a fixed sleep; keep its deadline generous and say why.
- The fixtures' process groups are killed when a test fails, times out or the run is interrupted (an `afterEach`/`afterAll` that kills every group it started, and a fixture that can't outlive its parent, e.g. a parent-death check); show how B-704's group outlived its run.
- Unit tests: a busy load gate doesn't change the clean spec's output; the kill test passes with the machine's clock slowed (or the waits driven by events); a test that throws mid-run leaves no fixture group alive.

### Slice 27: the MCP rate-limit test survives load (B-582)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/connectors.md · Tests: integration

`packages/api/src/connectors/mcp.int.test.ts` (~392) 'allows 60 calls a minute per connection, then 429 with Retry-After' times out at 5 s under load (passes alone).

- Find where the time goes (61 sequential calls through the full MCP stack, each with its database work) and cut it as B-394 did for list_timeline: a cheaper call, a cheaper world, or the limiter tested with an injected clock and count; the limiter's behaviour (60 a minute, then 429 with `Retry-After`) is still asserted end to end at least once. An explicit timeout only if the work still needs it, with a comment saying why.
- Integration test: the same assertions, with before/after times in the hand-off.

### Slice 28: the todays_doses connector test holds at any time of day (B-642)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/connectors.md, docs/domain/medications.md · Tests: integration

`packages/api/src/connectors/readTools.int.test.ts` (~372, ~385) places a given dose 10 (and 5) minutes before now, so from 00:00 to 00:10 Los Angeles it lands on yesterday and the assertion (~438) finds no given slot today.

- Run the test on a fixed clock (a fixed `now` for the handler, `handlerAt` or its equivalent, and for the entries it writes), chosen mid-day in the recipient's zone; no other test in the file changes behaviour.
- Integration test: the same assertions on the fixed clock, plus a case at 00:05 in the recipient's zone that passed only by luck before (show it failing on the old code in the hand-off).

### Slice 29: context.test.mjs '--all --json lists live sessions only' is not load-sensitive (B-723)

Stack: no · Reads: plans/fixes-rules.md, docs/agents/machinery.md · Tests: unit

`scripts/loops/context.test.mjs` '--all --json lists live sessions only' failed its first-row size assertion (~388) in a quick check at load about 25; passed 3/3 alone; the value wasn't captured.

- Read the test and `context.mjs`'s `--all --json` path for what can change the first row's size or order under load (a real clock, mtime ordering, a transcript still being written, a real session record leaking in from the machine) and show the cause; fix it so the row and its size are deterministic.
- Unit test: the same assertion, plus one that pins the cause (e.g. equal mtimes, or a live machine record that must not appear).

### Slice 30: lease.test.mjs's 'beyond the default limit of two' doesn't race (B-654)

Stack: no · Reads: plans/fixes-rules.md, docs/agents/machinery.md · Tests: unit

`scripts/loops/lease.test.mjs` (~263) 'makes the runs beyond the default limit of two wait, and holders shows who holds what' flaked in CI (passed on its rerun; ci-key ab40db666b8d).

- Find the race from the code (holders started in parallel and checked before they hold, a real-time wait, the load gate, `lease.sh`'s poll interval) and show it; the test waits on each holder's state (a marker or `holders` output), never on a fixed sleep.
- Unit test: the same assertions, deterministic under a slowed holder (e.g. a holder delayed before it takes the lease).

## Wave 5

The user's order: re-measure test flakes. Slice 31 re-measures the old under-load flakes after the harness fix B-607 (settle can return before the page mounts, landed by test-gates as fe82288c) and proposes closing what no longer fails; only what still fails gets a fix slice, in this wave's second half. Slices 32–38 fix flakes and races whose cause is already known or readable from the code, in files that inbox-agent no longer holds. Same rules as wave 4: **first show the cause**, then fix it; a longer timeout alone only when the work is genuinely large and the hand-off says so. Never touch a running topic's hot files (`pnpm backlog prd list`: test-health-2's `vitest.config.ts`, `apps/web/test/`, sync paths, `router.int.test.ts`, `roundtrip.spec.mjs`, `sync-matrix*`; symptom-catalog's timeline paths and `components/quick-entry/`). Loops never edit `docs/` or AGENTS.md: say in the hand-off what a doc should gain. Not in this wave: B-375 (touches `vitest.config.ts`, test-health-2's), B-667 (a seeded onboarding user: a fixture, not a flake; a later wave).

### Slice 31: re-measure the under-load flakes after B-607 (B-479, B-480, B-485, B-488, B-489, B-490, B-491, B-493, B-494, B-495, B-496, B-497, B-498, B-499, B-500, B-501, B-502, B-568, B-633, B-645, B-653, B-658, B-716, B-727, B-743)

Stack: no · Reads: plans/fixes-rules.md, docs/agents/loop.md, docs/agents/machinery.md · Tests: none (measurement only)

Each item is a component, integration or browser-check test that failed under load and passed alone. Many may be gone since B-607 (the component harness's settle) and the tooling load fixes of waves 1–4.

- **Change no code or test.** For each item, run the test's file at check-like load: the named files together, at the Vitest project's usual workers, **at least 10 times**, while a second process keeps the machine busy (e.g. a concurrent `pnpm test:tooling` or the other files of the same project; no new dependencies). Quarantined tests (`scripts/ci/quarantine.txt`: B-568, B-633, B-645, B-653, B-658, B-743) run with `CARETOOK_QUARANTINE=run`. Record the load (`uptime`) for each round.
- B-716 (phase2) and B-727 (ui.spec) are browser checks: run `pnpm prd browser` for that one check 5 times under the same load, if the slice can take a browser lease; else say so and leave them unmeasured.
- B-479 and B-743 are the same test (calendarCron): measure once, report both.
- Hand-off: a table with Item | Test | Runs | Failures | Load | Failure message (first line) | Proposal (`close`: no failure in all runs; `fix`: failed, with the cause if the message shows it). Nothing is closed by the slice; the orchestrator files the proposals.

### Slice 32: stack.test.mjs's 'gc removes it only after a yes' holds under load (B-740)

Stack: no · Reads: plans/fixes-rules.md, docs/agents/machinery.md · Tests: unit

`scripts/loops/stack.test.mjs` 'flags a merged slice, not a fresh one, and gc removes it only after a yes' times out at 20 s at load ~60, passes alone 3/3 at load 18.

- Find where its time goes (git repos and worktrees made per test, node starts, `prd list` calls, the load gate, real sleeps) and show it; cut that cost (a shared fixture repo made once, fewer process starts, the load gate off in the test env) so it passes well inside its timeout at any load. Keep the assertions.
- Unit test: the same assertions, with before/after times in the hand-off.

### Slice 33: ask.test.mjs's countdown is read from a fixed now (B-741)

Stack: no · Reads: plans/fixes-rules.md, docs/agents/machinery.md · Tests: unit

`scripts/loops/ask.test.mjs` 'asks shows the countdown…' (~236) expects 'in 30m' and gets 'in 29m' for an ask 1 s old: the countdown rounds the real clock.

- Show the rounding race from the code (`asks` reads the real `Date.now()` after the ask is written); drive the listing from a fixed now (the clock override the ask tools already use, or one added the same way) so the countdown is exact; check the rounding the user sees (minutes up or down) is what the doc says.
- Unit test: the same assertion on a fixed clock, plus a case 1 s and 59 s past a minute boundary.

### Slice 34: lease.sh leaves no lease behind after a TERM mid-take (B-742)

Stack: no · Reads: plans/fixes-rules.md, docs/agents/machinery.md · Tests: unit

`scripts/loops/lease.sh`: a TERM between a lease's `mkdir` and the `lease_path=` assignment leaves the lease directory behind, since the trap only removes `$lease_path`.

- Close the window: set the path before the `mkdir` (the trap removes it only if this process made it, e.g. an owner file with its pid), or take the lease into a temporary name and rename; show the old order and the new in the hand-off.
- Unit test: a TERM delivered in that window (a test hook that pauses between the two steps, waited on by a marker, never a sleep) leaves no lease; the existing 'TERMed mid-check' test still passes.

### Slice 35: load-gate.test.mjs's 'the scripts that wait or warn' tests don't race (B-744, B-745, B-746, B-747)

Stack: no · Reads: plans/fixes-rules.md, docs/agents/machinery.md · Tests: unit

All four tests of `scripts/loops/load-gate.test.mjs`'s 'the scripts that wait or warn' block flaked together in one CI run (passed on the rerun); they're quarantined (`scripts/ci/quarantine.txt`).

- Find the shared cause from the code (a real load read, a real-time poll or sleep, the fake load file written while a script reads it, a shared temp dir across the block, the CI runner's own load) and show it; the tests wait on each script's state, never on a fixed sleep, and read only a fake load.
- Unit test: the four tests pass with `CARETOOK_QUARANTINE=run` 20 times in a row at load; the hand-off says whether their quarantine lines can go (the orchestrator removes them through `pnpm prd ci` when the items are done).

### Slice 36: tidy-cli.test.mjs's beforeAll holds under load (B-461, B-732)

Stack: no · Reads: plans/fixes-rules.md, docs/agents/machinery.md, docs/agents/backlog.md · Tests: unit

`scripts/loops/tidy-cli.test.mjs` 'tidy archives finished items' beforeAll times out at 10 s at load 30–40 (passes alone 12/12), after B-460 turned the load gate off in its setup.

- Measure where the beforeAll's time goes (repos, worktrees, `new.sh` runs, backlog writes, node starts) and show it; cut it (one fixture built once and copied, fewer process starts) so it stays well inside 10 s at load 40, or say why the work is genuinely large and set a timeout with a comment.
- Unit test: the same assertions, with before/after times in the hand-off.

### Slice 37: session requests raise their .seq only upward (B-731)

Stack: no · Reads: plans/fixes-rules.md, docs/agents/machinery.md · Tests: unit

`scripts/loops/session-requests.mjs` raises `.seq` check-then-rename, as `notices.mjs` did before B-526, so two concurrent requests can lower it and reuse an id.

- Apply B-526's fix (`notices.mjs`'s high-water mark as `.seq.d/` files that only move up), sharing its helper rather than copying it where that's simple; old `.seq` files still read.
- Unit test: concurrent requests never reuse an id or lower the mark (driven by a barrier, not sleeps), and an existing `.seq` is carried over.

### Slice 38: a waiting join request from an account with no current legal acceptance isn't asked again (B-638)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/care-groups.md · Tests: integration

`careGroupInviteService`'s `askWithLink` returns a waiting request before the legal check, but the test 'a waiting request isn't asked again' sends `legal: true` with a current row, so nothing pins that order.

- No code change unless the test shows a bug. Integration test in `packages/data/src/services/careGroupInvite.int.test.ts`: an account with a waiting request and no current legal acceptance asks again with the link and gets its waiting request back (no new row, no legal refusal); all data fictional.

### Slice 39: a slim, fast inbox session (B-739)

Stack: no · Reads: plans/fixes-rules.md, docs/agents/inbox.md, docs/agents/machinery.md, docs/agents/backlog.md · Tests: unit

Added to wave 5 on the user's word (via the backlog session, 2026-11-24); inbox-agent is done, so its files are free. The goal is speed: the user talks at the phone to manage the inbox.

- **Sonnet at low effort:** the inbox session opens on Sonnet at low effort, set in the session's own settings file (`prd.sh`'s inbox default model; `--model` still overrides); fast mode stays off. It holds across `prd rotate`, a phone hand-off (`prd rotate --self`) and a keep-alive reopen, **with no dispatcher restart**: `open-session.mjs` reopens on the session's recorded model, so an old record saying opus must give way to the new default (or the rotation rewrites the record).
- **The prompt** (`prompt.sh`'s inbox prompt): only add, reword, move or remove unfiled lines on the user's word; never read the backlog, no separate `pnpm backlog similar` step before an add, no extra work. Dedupe and triage stay with ingest, the backlog session and the planner.
- **Keep `inbox add`'s look-alike stop** (exit 3, rerun with `--anyway` on the user's word); `backlog add` is unchanged.
- **New commands:** `pnpm backlog inbox edit` and `pnpm backlog inbox remove` for unfiled lines; they refuse filed lines, as `inbox move` does.
- Unit tests: a keep-alive reopen and a rotation of an inbox session recorded on opus come up on Sonnet low; `--model` still wins; the prompt names no backlog read or `similar` step; `inbox edit`/`remove` change an unfiled line and refuse a filed one; `inbox add` still stops on a look-alike.

### Slice 40: appointmentSeries.int.test.ts holds under load (B-500)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/appointments.md, docs/domain/data-layer.md · Tests: integration

Slice 31 re-measured it: 'writes visits through today + 90 for a series without them: links, documents, ids' timed out at 5 s in 6 of 42 runs, mostly at load above 80. It takes 1.3–2.7 s at load ~20 and 3.9–5.1 s at 80–100. Each test builds a full world (`createWorld` with outsider and staff, users made one by one), then writes 39 visits with their links and documents. Seven other tests in the file's `appointmentSeriesService.topUp` block also timed out once or twice in 32 runs.

- Measure where the file's time goes and cut it for the whole file: a world built once per describe where tests don't change it, only the parts a test needs, batched inserts in the fixture; keep every assertion. An explicit timeout only if the work still needs it, with a comment saying why. Don't touch the shared test fixtures test-health-2 holds (`apps/web/test/`); `packages/data` fixtures are fine.
- Integration test: the same assertions, with before/after times at load in the hand-off.

## Wave 6

The user's contents and order (via the backlog session, 2026-11-24): agent efficiency first (B-597, B-595, B-596, B-598), then the check flow (B-696), test load (B-576, B-574; B-542 waits), phone pushes (B-586), the release-age wait (B-705), and the hold flags (B-464, B-650). **Slice 41 goes first:** it splits `prompt.sh` and `ci.mjs`, which 42–46 then edit in their own parts; 47–49 run beside it. Never touch a running topic's hot files (`pnpm backlog prd list`: test-health-2's `vitest.config.ts`, `apps/web/test/`, sync paths, `router.int.test.ts`, `roundtrip.spec.mjs`, `sync-matrix*`; symptom-catalog's timeline paths). Loops never edit `docs/` or AGENTS.md: say in the hand-off what a doc should gain, and the orchestrator folds it. Not in this wave: B-542 (the unit-test worker cap lives in `vitest.config.ts`, test-health-2's; wave 7, which the user said not to run before the pause).

### Slice 41: split ci.mjs and prompt.sh so an agent reads only the part it needs (B-597)

Stack: no · Reads: plans/fixes-rules.md, docs/agents/machinery.md · Tests: unit

`scripts/ci/ci.mjs` (47 KB) and `scripts/loops/prompt.sh` (51 KB) are each read whole by agents changing one part.

- **A refactor, no behaviour change.** `prompt.sh` becomes a thin dispatcher plus one file per prompt kind (orchestrator, plan, slice, the backlog/inbox/skeptic kinds, shared helpers such as `bye_line`), e.g. `scripts/loops/prompts/<kind>.sh` sourced by it; `pnpm prd prompt …` prints byte-identical text for every kind and flag. `ci.mjs` keeps its CLI and splits its subcommands into modules beside the existing `scripts/ci/*.mjs` (no file over about 15 KB); what other modules import from it stays importable.
- A header comment in each says which part lives where, so an agent can open just that file.
- Unit tests: the existing `prompt.test.mjs` and `ci.test.mjs` pass unchanged (move tests only if they follow the code); a new test compares every prompt kind's output before and after on a fixed plan (a golden file made from the pre-split script). Hand-off: the old and new file sizes, and the lines `machinery.md` should gain.

### Slice 42: slice agents read only their slice's section and the decisions it cites (B-595)

Stack: no · Reads: plans/fixes-rules.md, docs/agents/loop.md · Tests: unit · Blocked by: 41

A slice agent's startup reads about 110 KB (the whole plan, the PRD, the role docs) while its own section is about 3 KB.

- The slice prompt (`pnpm prd prompt slice`, its part after slice 41) embeds the slice's own section of the plan and the PRD's _Decisions_ rows or sections it names, instead of telling the agent to read the whole plan and PRD; it still names the section's `Reads` docs and `loop.md`. A plan with no PRD (a fixes topic) embeds only the section and the wave's intro paragraph.
- `--continue` does the same.
- Unit tests: a slice prompt on a fixture plan holds its own section and the wave intro, not another slice's text; a cited PRD decision is embedded and an uncited one isn't. Hand-off: the startup bytes before and after for one real slice of this plan, and the lines `loop.md` should change.

### Slice 43: cap slice size at planning (B-596)

Stack: no · Reads: plans/fixes-rules.md, docs/agents/planner.md · Tests: unit · Blocked by: 41

test-gates slice 6 touched 15 files and took three Opus agents.

- The planner prompt (and the plan skeptic's brief) gains the rule: a slice that would touch more than about 8 files, or more than one running topic's hot file, is split into slices that each land on their own.
- `pnpm prd slice`'s merge side: when a slice's branch changes more than 12 files, the orchestrator's merge line (or `pnpm prd status`) warns once, so the next planning learns from it; no refusal.
- Unit tests: the planner and plan-skeptic prompts carry the rule; the warning shows for a 13-file fixture branch and not for 8. Hand-off: the lines `planner.md` should gain.

### Slice 44: a plan's Status stays short (B-598)

Stack: no · Reads: plans/fixes-rules.md, docs/agents/orchestrator.md · Tests: unit · Blocked by: 41

This plan's Status is 57 KB; every fresh orchestrator reads it.

- Finished-wave history moves to `plans/<topic>-history.md`: a `pnpm prd status-trim <topic>` (or a name that fits `pnpm prd help`) moves every hand-off paragraph but the latest, and for a fixes plan the Status table's rows of slices whose wave has landed, into the history file (appended, newest first), leaving a one-line pointer. `fixes-plans.test.mjs`'s table rule keeps holding (allow the trimmed table; next slice number still comes from the highest slice in plan plus history).
- The orchestrator prompt tells it to run the trim after each landing; `pnpm docs:budget` (or the plan check) warns when a plan's Status passes about 6 KB.
- Unit tests: the trim on a fixture plan keeps the latest hand-off, the open rows and the landing mode, and moves the rest; a rerun changes nothing; the next-slice number survives a trim. Hand-off: the lines `orchestrator.md` should gain.

### Slice 45: check-plan never hangs and never reports no changes by mistake (B-696)

Stack: no · Reads: plans/fixes-rules.md, docs/agents/orchestrator.md · Tests: unit · Blocked by: 41

On 2026-11-23 two orchestrators waited hours on `node scripts/loops/check-plan.mjs --base dev`: the CLI reads stdin to EOF before its flags (check-plan.mjs:150), and with empty stdin `--propose` prints "none / no changes".

- Validate the arguments before reading stdin: require `--mode` or `--propose`, refuse unknown flags (exit 2 with usage).
- With `--propose` and `--base`/`--head`, compute the diff itself (`git diff --name-only <base>...<head>`); read stdin only when no base is given.
- One command prints the proposed tier for the branch (e.g. `pnpm prd tier [--base dev]`), named in the orchestrator prompt where it now says "the tier the check plan proposes".
- Unit tests: `--base dev` alone exits 2 at once with stdin left open; `--propose --base` on a fixture repo with changes doesn't print "no changes"; stdin still works for `propose_tier`. Hand-off: the orchestrator rule for `orchestrator.md` (don't chain a lookup ahead of a long check; confirm a check holds a lease in `pnpm prd status` before reporting it running).

### Slice 46: a hold keeps a row's other flags (B-464, B-650)

Stack: no · Reads: plans/fixes-rules.md, docs/agents/backlog.md · Tests: unit · Blocked by: 41

`pnpm backlog prd set <topic> flags=hold` replaces the flag list, so a hold drops `standing`, `alone` or `design`. The prompts (backlog run line, the planner report's veto line) and `dispatch.mjs` write it that way.

- `prd set` gains an add and a remove form (e.g. `flags+=hold`, `flags-=hold`), keeping the others; plain `flags=` still replaces.
- Every prompt line and `dispatch.mjs` call that holds or releases uses it.
- Unit tests: `flags+=hold` on a `standing` row leaves `standing,hold`; `flags-=hold` leaves `standing`; adding a present flag changes nothing; the prompts' and dispatcher's hold lines use the add form. Hand-off: the line `backlog.md` should change.

### Slice 47: confirm local lint no longer runs out of memory (B-576, B-574)

Stack: no · Reads: plans/fixes-rules.md, docs/agents/machinery.md · Tests: none (measurement only)

test-gates wave 4 (2991461a) gave local lint 6 GB; both items say to confirm no recurrence, then close.

- Change nothing at first. Search the check logs and check-times records since 2991461a (all worktrees) for a lint step exiting 134 or a heap-limit message; then run `pnpm lint` 5 times at check-like load (a concurrent `pnpm test:tooling`), recording peak memory if the shell can show it (`/usr/bin/time -l`).
- If none fails, hand off proposing close for both. If one does, show the cause and fix it in the lint script or ESLint config (not `vitest.config.ts`), with a unit test where one fits.
- Hand-off: the logs searched, the runs, load, peak memory and the proposal.

### Slice 48: the one-day wait on new packages is enforced (B-705)

Stack: no · Reads: plans/fixes-rules.md · Tests: unit

AGENTS.md says to keep `minimumReleaseAge`, but `pnpm-workspace.yaml` has none.

- Add `minimumReleaseAge: 1440` (minutes) to `pnpm-workspace.yaml`; confirm pnpm 12.21.0 accepts the key (unknown keys fail) and `pnpm install --frozen-lockfile` still passes; no lockfile change.
- A tooling unit test reads `pnpm-workspace.yaml` and fails without the key at 1440 or more.

### Slice 49: why the backlog session's phone pushes don't arrive (B-586)

Stack: no · Reads: plans/fixes-rules.md, docs/agents/machinery.md, docs/agents/backlog.md · Tests: none (investigation only)

The item says: test with the user on the real phone before planning a fix or calling it fixed. Run-through can't do that, so this slice does the part that needs no phone and readies the test.

- Change no code. Compare how each session kind is started (`--remote-control`, settings files such as `inbox-settings.json`, `context-settings.json`, `agentPushNotifEnabled`), what `pnpm prd ask` does for a push (`CARETOOK_ASK_NOTIFY`), and what differs between the backlog session and a managed `prd-` session or the dispatcher helper.
- Hand-off: the differences found, the likely causes ranked, and a short phone test for the user (which session sends what, what to look for), which the orchestrator files as a question. No fix and no close.

## Wave 7

Resumed 2026-11-26 after the post-wave-6 pause (row no longer held). Contents: the help and backlog-tool bugs (B-766, B-767, B-768), the unit worker cap that waited for `vitest.config.ts` (B-542), the tooling step's phantom "unhandled error" (B-623, B-860), the fixes-plans Status header (B-807), three load flakes in tooling tests (B-754, B-824), two app flakes (B-769, B-633) and the orchestrator's last step (B-812). For a flake, **first show the cause**, then fix it; a longer timeout alone only when the work is genuinely large and the hand-off says so. Never touch a running topic's hot files (`pnpm backlog prd list`: tags' timeline filter/row files, `routes/app/groups/{entry,todo,todos,planner,providers,medications,search}/`, `lib/tags/`, `lib/sync/schema.ts`, `syncRegistry.ts`, `sync-config.yaml`, `sync-matrix.mjs`). Loops never edit `docs/` or AGENTS.md: say in the hand-off what a doc should gain. Not in this wave (tags' hot files): B-653, B-776 (planner), B-619, B-839 (search), B-845 (entry), B-864 (tag fixture, tags' area).

### Slice 50: pnpm prd help prints no 'command not found' (B-766)

Stack: no · Reads: plans/fixes-rules.md · Tests: unit

`pnpm prd help` prints `design: command not found`: backticks inside `scripts/loops/prd.sh`'s unquoted help heredoc (about line 17) run as commands.

- Quote the heredoc delimiter (or escape the backticks) so the help prints its text verbatim; any `$var` the help really needs expanded stays expanded (check before quoting).
- Unit test: `prd.sh help` exits 0, prints nothing on stderr and its output contains the backticked words literally.

### Slice 51: a backlog amend keeps one Backlog-Tool trailer (B-767)

Stack: no · Reads: plans/fixes-rules.md, docs/agents/backlog.md · Tests: unit

Amending a `pnpm backlog` commit appends a second `Backlog-Tool` trailer instead of keeping one.

- When the backlog tool amends its own commit, the message keeps exactly one `Backlog-Tool` trailer (replace or dedupe, keeping the other trailers in order).
- Unit test: two writes that amend the same commit leave one trailer.

### Slice 52: slice-fields knows Blocked by (B-768)

Stack: no · Reads: plans/fixes-rules.md, docs/agents/planner.md · Tests: unit

`scripts/loops/slice-fields.mjs` warns on a valid `Blocked by` on a slice's fields line.

- `Blocked by` is a known field (in whatever form the planner doc gives it, e.g. `Blocked by: slice 3`); an unknown field still warns.
- Unit test (`slice-fields.test.mjs`): a fields line with `Blocked by` draws no warning and its value is parsed; an unknown field still warns.

### Slice 53: cap the unit-test workers (B-542)

Stack: no · Reads: plans/fixes-rules.md, docs/agents/loop.md · Tests: unit

The unit Vitest projects run at Vitest's default workers (cores − 1); two overlapping checks run ~18 test processes on 10 cores. Component, integration, Playwright and check slots are already capped; only the unit group isn't.

- Cap the unit group's workers in `vitest.config.ts` (about 4, or half the cores, whichever is smaller; follow how the other groups cap theirs), env-overridable like them if they are.
- Time it: the unit group's wall time before and after on this machine (`.loops/.check-times.log` or a timed run), in the hand-off. If the cap slows the unit group by more than ~30% alone, say so and propose the number.
- Unit test: the config's unit projects carry the cap (beside any existing test of the other caps).

### Slice 54: the tooling step's rerun isn't skipped by a test's title (B-623, B-860)

Stack: no · Reads: plans/fixes-rules.md, docs/agents/machinery.md · Tests: unit

`scripts/loops/check-tooling.mjs` (the step printing "tooling: an unhandled error, so no rerun", about line 168) matches `/Unhandled (Error|Rejection)|unhandled error/` anywhere in the output, and a passing test's title ("doesn't rerun after an unhandled error") matches, so every tooling failure skips its one rerun. Also check `check-body.sh` (~line 69) for the same grep. B-860 is the same bug, seen again.

- Detect a real unhandled error only from the runner's own report (Node test runner / Vitest summary lines, not test titles), anchored so a title can't match.
- Unit test: output whose only match is a passing test's title reruns; real unhandled-error output still doesn't.

### Slice 55: an idle fixes plan keeps its Status table header (B-807)

Stack: no · Reads: plans/fixes-rules.md, docs/agents/machinery.md · Tests: unit

`scripts/loops/fixes-plans.test.mjs` 'fix topics fixes-ui has a plan with a parsing Status table' failed on dev after fixes-ui's idle hand-over (92177808) dropped the `Slice | Item | State | Merge` header (symptom fixed on dev, a563f62f). Fix the cause.

- `pnpm prd status-trim` (and whatever writes an idle hand-over) always leaves the Status table's header and separator, even when it moves every row out.
- Unit test (`status-trim.test.mjs`): trimming a plan whose rows all move out keeps the header; `fixes-plans.test.mjs` unchanged.

### Slice 56: backlog.test.mjs's beforeAll holds under load (B-754)

Stack: no · Reads: plans/fixes-rules.md, docs/agents/backlog.md · Tests: unit

`scripts/backlog/backlog.test.mjs`'s beforeAll errored in slice checks at load ~30–44 (error text not kept). Likely a slow fixture setup like tidy-cli's (B-461, slice 36).

- Measure the setup (time it, under `stress` or beside a check), show what is slow, and cut it (share or build fixtures once, fewer git or node spawns); a longer hook timeout only if the work is genuinely large, said in the hand-off.
- Unit test: the same tests pass; before/after setup time in the hand-off. Slice 51 also edits `scripts/backlog/`: keep this to the test file and its fixtures.

### Slice 57: lease.test.mjs's 'beyond the default limit of two' doesn't flake (B-824)

Stack: no · Reads: plans/fixes-rules.md, docs/agents/machinery.md · Tests: unit

`scripts/loops/lease.test.mjs` 'pnpm prd check's check lease makes the runs beyond the default limit of two wait' flaked on CI (passed on rerun), after slice 30 (B-654) fixed an earlier race in it.

- Find the remaining race (read slice 30's fix in plans/fixes-tooling-history.md and the test) and fix the cause: wait on a state the test can observe, never a sleep.
- Unit test: the test passes 20 runs in a row under load (`stress` or beside a check); hand-off says the cause.

### Slice 58: the New care group sheet test doesn't flake (B-769)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/care-groups.md · Tests: component

`apps/web/app/routes/app/groups/new/newGroup.browser.test.tsx` 'the New care group sheet the group menu's New c…' flaked on CI (passed on rerun, symptom-catalog).

- Find the cause (run it alone and under load; read for a read-before-render or an unawaited open) and fix it in the test or, if the screen races, in the screen. Never `apps/web/test/`'s harness beyond what the fix needs.
- Component test: the same assertions hold 10 runs in a row under load; the cause in the hand-off.

### Slice 59: timelineBack's Back tests settle (B-633)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/timeline.md · Tests: component

`apps/web/app/routes/app/groups/timeline/timelineBack.browser.test.tsx` 'back from the entry page three pages d…' and its sibling 'Back, then the filter that's on picked again': settle timeout after Back with care_period/care_group_member/medication_pass/document queries pending, on both time zones, first run and retry; 3/3 alone (symptom-catalog run 45433991590). So it fails deterministically somewhere.

- Reproduce, show why those queries never settle after Back, and fix the cause. Don't edit tags' hot timeline files (`TimelineEntryRow.tsx`, `TimelineFilters.tsx`, `FilterSheet.tsx`, `timelineFilters.ts`, `timeline.sync.ts`); if the fix needs one, stop and say so in the hand-off.
- Component test: both tests pass 10 runs in a row, in both zones.

### Slice 60: the orchestrator's last step ends its session (B-812)

Stack: no · Reads: plans/fixes-rules.md, docs/agents/orchestrator.md, docs/agents/machinery.md · Tests: unit

An orchestrator's finishing step runs `pnpm prd rm <topic>` from inside its own worktree, so the next step (`cd <main> && pnpm prd end`) never runs: the harness refuses a command whose cwd was deleted.

- `pnpm prd rm <topic>` run from inside that topic's integration worktree by its own orchestrator session ends that session itself after removing (as `prd end` would), or, if that can't be done safely, refuses with the exact one-line command to run instead (`cd <main> && pnpm prd rm <topic> && pnpm prd end`). Update the orchestrator prompt's last-step line (in `scripts/loops/prompts/` or `prompt.sh`) to match.
- Unit test: rm from inside its worktree takes the new path; rm from the main checkout behaves as today. Hand-off: the lines `orchestrator.md`'s last-landing order should change to.

## Wave 8

Started 2026-11-26. Contents: the rest of the landing, Codex and cleanup group: the review tooling (B-239, B-240, B-244), the lease race and tidy's lease delete (B-867, B-442), the to-test file (B-443, B-447), the unsynced brake read (B-639, B-649), the gate's carried failing verdict (B-738) and rm.sh's double registry read (B-545). Each item's backlog notes (`pnpm backlog show B-<n>`) carry the details. Never touch a running topic's hot files (`pnpm backlog prd list`: todo-subtasks' `lib/todos/`, `components/todos/`, `routes/app/groups/{todo,todos}/`, `syncRegistry.ts`, `sync-config.yaml`, `lib/sync/schema.ts`, `sync-matrix.mjs`). Loops never edit `docs/` or AGENTS.md: say in the hand-off what a doc should gain. Slices 63 and 64 both touch the lease code, and 65 and 66 both touch `land.sh`: keep each change local to its own functions.

### Slice 61: pnpm prd review's --json is valid JSON, and --again --wait times out honestly (B-239, B-240)

Stack: no · Reads: plans/fixes-rules.md · Tests: unit

`scripts/loops/review.sh`: with `--json`, progress lines (asked Codex…, waiting) go to stdout, so the output isn't valid JSON; with `--again --wait`, when Codex never takes up the re-review, it falls through to the old verdict instead of exiting 75.

- With `--json`, stdout carries only the JSON verdict; every progress line goes to stderr.
- `--again --wait`: when Codex's summary for the head never changes from the one before the re-review was asked, it exits 75 at the timeout (saying so on stderr) rather than reporting the old verdict.
- Unit tests (`review.test.mjs`, with its fixtures): `--json --wait` stdout parses as JSON; `--again --wait` with an unchanged summary exits 75.

### Slice 62: outdated Codex threads stop blocking once Codex's state on the head is clean (B-244)

Stack: no · Reads: plans/fixes-rules.md · Tests: unit

The user's decision (2026-11-21): trust Codex's summary for the head.

- `openFindings` in `scripts/loops/codex-review.mjs`: an outdated Codex thread no longer counts as open when Codex's `codex-review-state` on the head says `has_unresolved_findings: false`. A thread that isn't outdated, or one on a head whose state still has unresolved findings, still needs a reply and a resolve.
- Update the orchestrator prompt's review line (`scripts/loops/prompt.sh` or `scripts/loops/prompts/`, with `prompt.test.mjs`) to say only declined and current threads need `--resolve`.
- Unit test (`codex-review.test.mjs`, the `outdated.json` fixture): an outdated thread with a clean head state is not open; the same thread with unresolved findings on the head is. Hand-off: the lines `docs/agents/orchestrator.md` (_Landing a wave_ step 4) and `docs/orchestration.md` should change to.

### Slice 63: two takers can't hold one check slot (B-867)

Stack: no · Reads: plans/fixes-rules.md, docs/agents/machinery.md · Tests: unit

`scripts/loops/lease.sh`: on CI two takers both wrote `check/<n>/name.tmp`, one `mv` took the other's file, and a run went ahead with no lease (evidence in the item's note).

- Each writer uses its own temp name (e.g. `name.tmp.$$`); after the `mv`, the taker confirms the slot's recorded pid is its own, else it backs off and tries again (or waits) as if the slot were taken.
- Unit test (`lease.test.mjs`): two takers racing one slot never both hold it (a deterministic interleaving, e.g. a hook between write and mv, rather than a timing loop); the lone-taker path is unchanged. Hand-off: whether B-824's quarantine line can go.

### Slice 64: tidy deletes a dead lease only through lease.sh's takeover (B-442)

Stack: no · Reads: plans/fixes-rules.md, docs/agents/machinery.md · Tests: unit

`pnpm prd tidy --yes` (`scripts/loops/tidy-cli.mjs` ~445) `rmSync`s dead leases from its earlier snapshot, so a lease retaken in between is deleted.

- Tidy removes a lease only through lease.sh's takeover protocol (its `.takeover` mutex and a fresh liveness check at delete time), never by a plain delete of a path from its snapshot. Keep the change in tidy's lease path; don't change `lease.sh`'s take path (slice 63's).
- Unit test (`tidy-cli.test.mjs` or `tidy.test.mjs`): a lease that was dead at the snapshot but live at delete time survives; a still-dead one is removed.

### Slice 65: the to-test file lists the landed items and fits a tooling landing (B-443, B-447)

Stack: no · Reads: plans/fixes-rules.md, docs/agents/machinery.md · Tests: unit

The `to-test/` file `pnpm prd land` writes lists no items after a local landing (they read landed, not ready, once dev has the merge); its _What wasn't checked_ repeats the quick-check line, and a tooling-only landing still gets the app's dev URL and seed sign-ins under _What to try_.

- Capture the ready items before the merge (both the PR and the `--local` paths) and use them in the file.
- _What wasn't checked_ carries no repeated line.
- A diff that is only `scripts/`, tooling and docs gets the commands to try instead of the app URL and seed sign-ins.
- Unit tests (`land.test.mjs` or the report module's): a local landing lists its items; a tooling-only diff gets commands, not the URL; no duplicate line.

### Slice 66: an unsynced landing reads origin/dev's brake, and fails closed when it can't (B-639, B-649)

Stack: no · Reads: plans/fixes-rules.md, docs/agents/orchestrator.md · Tests: unit

`unsynced_dev_brake` (`scripts/loops/unsynced.sh`) reads the verdict for local dev's tip, so a brake on a newer `origin/dev` is missed; and with GitHub unreadable it reports no known brake, which a skeptic's `--force` then trusts.

- Judge the brake on `origin/dev`'s tip (after a fetch) as well as local dev's.
- When the brake state can't be read, say so distinctly; `land --force` with a skeptic's go refuses on an unreadable state (naming `--by-user` as the way through) instead of treating it as no brake.
- Unit tests (`land-unsynced.test.mjs`, `land-force-resume.test.mjs` or the skeptic's): a brake only on origin/dev's newer tip is seen; an unreadable state refuses a skeptic `--force`.

### Slice 67: the land gate never carries a failing verdict across a tooling change (B-738)

Stack: no · Reads: plans/fixes-rules.md, docs/agents/orchestrator.md · Tests: unit

The gate counts a verdict on a first-parent ancestor when only docs or tooling changed since; that carries a failing verdict too, so a tooling fix commit is refused on the old failure (hotfix/lane-cap, 2026-11-24).

- A carried ancestor verdict counts only when it is green (or a flake the branch's files don't touch, as today's rules allow); a failing one makes the gate request a fresh run on the tip (and say why), not refuse.
- Unit test (`land-gate.test.mjs` or `check-gate.test.mjs` / the gate module's): a failing ancestor verdict plus a tooling-only commit asks for a new run; a green one still carries. Hand-off: the line _The check gate_'s _What counts_ should change to.

### Slice 68: rm.sh reads the registry once (B-545)

Stack: no · Reads: plans/fixes-rules.md · Tests: unit

`scripts/loops/rm.sh` runs `backlog.mjs prd list --json` twice (~line 90 and ~104).

- Reuse the first read's rows for the hot-files step; behaviour, messages and exits stay the same, including when the first read failed.
- Unit test: the existing rm tests pass; one asserts a single registry read per rm (e.g. through a stub that counts calls).

## Wave 9

Started 2026-11-26, on the user's word through the backlog session: the token-use items first (`.loops/token-analysis/REPORT.md` in the main checkout has the numbers and the method), plus the stray session records (B-871) and the app bundle trim (B-872). First, ahead of the rest, the session-end browser check failing on dev (B-869): it brakes staging, and lands as a `fix(...)` commit that can go onto a staging candidate. Each item's backlog notes (`pnpm backlog show B-<n>`) carry the details. The generic role docs are `scripts/loops/docs/<role>.md` (what `pnpm prd doc <role>` prints) and the prompts are `scripts/loops/prompts/*.sh` (their golden copies `scripts/loops/sample-project/prompt-golden.txt` and `scripts/project/prompt-golden.txt` follow any prompt text change): these slices may edit both, since the rule text is the fix. Keep Caretook's own `docs/` and AGENTS.md out of it: say in the hand-off what they should gain. Slices 70, 71, 72 and 73 share the loop doc, `prompts/slice.sh`, `prompt.test.mjs`, the golden prompts and the orchestrator doc: keep each change to its own section or bullet; the orchestrator merges them 70, 71, 72, 73 in that order and regenerates the golden after each rather than resolving conflicts by hand. Skeptic s57's changes (the user agreed, 2026-11-26) are folded into 70–73 and 75; B-880..B-883 wait for a later wave. Never touch a running topic's hot files (`pnpm backlog prd list`).

### Slice 69: the session-end browser check passes on dev again (B-869)

Stack: yes · Reads: plans/fixes-rules.md, docs/domain/sync.md, docs/domain/timeline.md, docs/domain/auth.md, scripts/browser-checks/session-end.spec.mjs · Tests: e2e:session-end

`pnpm prd browser session-end` fails on dev (4/4 on todo-subtasks, 2/2 on dev 0005f796, and with its retry on staging candidate run 45806347877): 'fresh session: the navigation went ahead without waiting for the server'; the `kind=symptom` filtered timeline (`main ol > li`) never shows before the recheck sends it to `/sign-in`. Suspects, neither confirmed: wave 7's `watchLiveQuery` frame batching (B-633, slice 59: results land a frame or 100 ms later, so the redirect wins), or tags wave 4 (4c64a097) changing `TimelineFilters`/`timelineFilters`.

- **First show the cause:** bisect or reason from the log and the code (`git log` on `watchLiveQuery` and the timeline filters; run the check on the commit before each suspect) and write it in the hand-off.
- Fix the cause. If the app regressed (a fresh session navigates before the server answers, or a filtered timeline renders late), fix the app and add a component test beside the screen for it; if only the spec's wait is wrong for the new timing, fix the spec's wait on the real condition (never a sleep or a longer timeout alone).
- The check passes 3 times in a row on the slice (`pnpm prd browser session-end`); its ■ lines in the hand-off. The orchestrator lands it as a `fix(...)` commit.

### Slice 70: loops batch their reads into one turn and read whole files (B-873)

Stack: no · Reads: plans/fixes-rules.md, scripts/loops/docs/loop.md, scripts/loops/prompts/slice.sh · Tests: unit

94% of slice turns make one tool call, and many are piecemeal `sed -n`/`grep -n`/`cat` reads at ~100k context each (real reads are ~35% of slice tokens): each turn costs its whole context.

- The loop doc gains a short, mechanical rule near the top of how to work: send independent reads, greps and commands together in one turn (parallel tool calls, or one shell command that prints several files); read a file whole (the Read tool, or `cat`) when it is under about 400 lines, else grep for what you need and read that range (`dispatch.mjs` is 1,947 lines); search once with a pattern that covers all the names you need. Edits too: several replacements go in one script or as parallel Edit calls in one turn, not one per turn. The slice prompt carries a one-line pointer to it.
- Unit test (`prompt.test.mjs` and the golden prompt): the slice prompt contains the pointer.

### Slice 71: long exploration goes to a helper, and checks run in the background (B-875, B-879)

Stack: no · Reads: plans/fixes-rules.md, scripts/loops/docs/loop.md, scripts/loops/docs/orchestrator.md (_Models_), scripts/loops/prompts/slice.sh · Tests: unit

Haiku use was 0 overnight despite the _Models_ rule. B-879 was dropped as a duplicate. **The background-check rule is on hold** until slice 74 (B-877) finds why slices end early: the first runs of slices 51, 53, 56, 57 and 60 all ended "waiting for its notification" with no hand-off (the skeptic s57, the user agreed 2026-11-26).

- The loop doc makes delegation mechanical: past about 10 reads into unfamiliar code, hand the exploration to one Explore helper (haiku for plain search, sonnet when it needs judgement) with a tight brief and take back only its conclusion; reading long check output (failures, ■ lines) goes to a haiku helper too.
- Don't add or change a rule on running or waiting for checks (held, above).
- The slice prompt carries a one-line pointer; unit test (`prompt.test.mjs` and the golden prompt) asserts it.

### Slice 72: orchestrators rotate past ~120k (B-876)

Stack: no · Reads: plans/fixes-rules.md, scripts/loops/docs/orchestrator.md, docs/agents/machinery.md (_The context watch_), scripts/loops/context.mjs, scripts/loops/prompts/orchestrator.sh · Tests: unit

Orchestrators ran at 140–185k per turn late in a PRD (~110M tokens, 22%). Today the soft limit is 160k (judge) and the hard one 225k (rotate).

- For an orchestrator session the soft (judge) limit becomes 120k (`limitOf` in `context.mjs`, for that kind only; the inbox and others keep theirs, and `CARETOOK_CONTEXT_LIMIT` still overrides). Past it the orchestrator rotates unasked **between waves only** (at the next wave boundary, _Status_ written as the brief); the `--mid-wave` guard stays as it is (user's word or past the hard limit).
- The orchestrator doc and the orchestrator prompt (`prompts/orchestrator.sh`, its 160k line) say the new number and the rule; the hand-off gives the line for `docs/agents/machinery.md`'s _The context watch_.
- Unit tests (`context.test.mjs`, `prompt.test.mjs` and the golden prompt): an orchestrator at 125k gets the reminder (rotate at the next wave boundary, not mid-wave); a slice or inbox session at 125k doesn't.

### Slice 73: plans name exact files and symbols, and the orchestrator checks them at PRD start (B-874)

Stack: no · Reads: plans/fixes-rules.md, scripts/loops/docs/planner.md, scripts/loops/docs/orchestrator.md, scripts/loops/slice-fields.mjs · Tests: unit

Slices spend their first turns rediscovering what the planner already found; line numbers go stale on hot files, symbols don't.

- The planner doc: rewrite its line "name durable things, not files or functions" (around line 49) rather than adding a second rule beside it: each slice names the exact files and functions it changes (`path` plus `functionName`, in backticks), never line numbers (`~158`, `:231`).
- A command the orchestrator runs at PRD start, e.g. `pnpm prd anchors <topic> [--base dev]`: for every slice not yet merged, each backticked repo path in its body exists on the base, and each backticked symbol named beside a path is found in that file (a plain text search is enough); it lists the misses as warnings and never stops a PRD start (exit 0). List it in `pnpm prd help`; the orchestrator doc says to run it at start and fix the plan's misses before the first slice (an early plan written ahead is the case it exists for).
- `slice-fields.mjs` (or the plan checker beside it) warns on a line-number anchor in a slice.
- Unit tests: the anchor check passes on a good slice and names a missing path and a missing symbol; the line-number warning fires on `file.mjs ~158` and not on a plain number in prose.

### Slice 74: find why fixes-tooling slice agents end early and get continued (B-877)

Stack: no · Reads: plans/fixes-rules.md, scripts/loops/docs/loop.md, scripts/loops/docs/orchestrator.md, scripts/loops/watch.mjs · Tests: unit

5 of 24 fixes-tooling slice agents overnight (slices 51, 53, 56, 57, 60) were `--continue` restarts; the cause is unknown. Each restart reloads the base and rediscovers the work.

- Read those slices' transcripts (`~/.claude/projects/-Users-bo-git-caretook-caretook-com--loops-fixes-tooling/*/subagents/agent-*.jsonl` and the orchestrator session beside them; read only, never modify them; `python3 -I`; the report's scripts in `.loops/token-analysis/` help) and the watch's state, and find what ended each one: the agent stopping before its hand-off (and why: a wait it thought finished, a turn limit, an error), the watch's restart action, or the orchestrator. Write the finding per slice into the hand-off.
- Fix the cause when it is in our tooling or prompts (a watch threshold that restarts a working agent, a prompt line that invites stopping early), with a unit test for it (e.g. `watch.test.mjs`); a cause outside our code (the harness) goes into the hand-off with the evidence, and the orchestrator files it.

### Slice 75: the dispatcher plans at most lane cap + 1 ahead and never auto-plans a held topic (B-878)

Stack: no · Reads: plans/fixes-rules.md, docs/agents/machinery.md (_The dispatcher_), scripts/loops/dispatch-pick.mjs (rule 6), scripts/loops/dispatch.mjs · Tests: unit

Overnight 5 planners (~75M tokens, 15%) wrote plans for topics now on hold. The user chose a lookahead of lane cap + 1 (2026-11-26). Held topics already aren't auto-planned, so the saving is the cap alone.

- Rule 6 of `dispatch-pick.mjs`: a `to-write` topic is planned only while the planned-but-not-started topics (state `planned`, not standing fix topics, not `hold`) plus the planners running number fewer than the lane cap (`pnpm prd dispatch --cap`) + 1. A `hold` topic is never planned automatically (confirm it already is not; keep it so). Planning a topic early stays possible by hand (`pnpm prd plan`), and the pick's reason says when the lookahead is full.
- The hand-off gives the exact line for `docs/agents/machinery.md`'s _The dispatcher_.
- Unit tests (`dispatch-pick.test.mjs`): cap 2 with 3 planned topics waiting plans nothing and says why; with 2 waiting it plans one; a held topic is never picked.

### Slice 76: tests never write session records into the real .loops (B-871)

Stack: no · Reads: plans/fixes-rules.md, docs/agents/machinery.md, scripts/loops/sessions.mjs · Tests: unit

On 2026-11-26 `.loops/.sessions/prd-u.json` (kind prd, dead pid) appeared beside an overwritten `backlog.json`, at a time a tooling test ran: a test not isolating the sessions directory. `stack.test.mjs`'s `underClaude("u", …, "prd-u")` (slice 60, B-812) is the first suspect.

- Find the test (or the script path it drives) that reaches the real `.loops/.sessions` and isolate it (its own temp state dir through the env the scripts already honour).
- Make it hard to repeat: when the scripts run under Vitest (`VITEST` set) and the sessions dir resolves to the repo's real `.loops/.sessions`, `sessions.mjs` refuses the write (or the tooling test setup fails fast), so a test that forgets its temp dir fails instead of touching live state.
- Unit test: the guard refuses a write to the real dir under Vitest and allows the temp one; the suspect test passes with its own dir.

### Slice 77: the app bundle fits under the old 406,187 B ceiling again (B-872)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md · Tests: unit

dev's app bundle reached 406,350 B gzip (163 B over), so 1315ffa6 (B-868) raised the ceiling to 408,500 B to unblock staging.

- Find what grew (`pnpm build:budget`, and the bundle's chunks against a build before the growth) and trim it without changing behaviour: a dependency pulled into the app chunk that belongs in a lazy route, a duplicated helper, dead code. Never touch a running topic's hot files.
- Lower the ceiling in `scripts/build/budget.json` back to 406,187 B (or the new size plus the same margin, if lower) and say in the hand-off what was trimmed and the before/after bytes.
- `pnpm build:budget` passes; any changed module keeps its tests passing (a unit or component test for a moved import if its behaviour could change).

## Wave 10

Started 2026-11-26 by the run-through orchestrator: the known flakes by cause (B-653, B-870, B-845), then CI verdict detail (B-660, B-753, B-751), then check flow and stale text (B-608, B-609). Each item's backlog notes (`pnpm backlog show B-<n>`) carry the details. Never touch a running topic's hot files (`pnpm backlog prd list`; todo-subtasks holds `apps/web/app/lib/todos/`, `apps/web/app/components/todos/`, the todo routes and `apps/web/app/lib/sync/schema.ts`). Slices 81 and 82 share `scripts/ci/` (82 waits for 81); slices 84 and 85 may both change prompts and their golden copies (`scripts/loops/sample-project/prompt-golden.txt`, `scripts/project/prompt-golden.txt`): the orchestrator merges in plan order and regenerates the golden rather than resolving it by hand.

### Slice 78: the Planner tab's 'the list an item leaves' test doesn't flake (B-653)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, apps/web/app/routes/app/groups/planner/planner.browser.test.tsx · Tests: component

It times out at 15 s stepping 4 h of fake timers under load (fails alone 3/3 at load ~18); an earlier attempt (fe811b8e) didn't hold in CI.

- Find what the test waits on while it steps the clock and make it step in few large jumps on the real condition (never a sleep or a longer timeout alone); if the screen does real work per tick, say so in the hand-off.
- The test passes 10 times in a row at the load of a parallel check (`CARETOOK_QUARANTINE=run`), and its quarantine entry (`scripts/ci/quarantine.txt`) goes.

### Slice 79: timelineBack's 'back from the entry page three pages down' doesn't flake (B-870)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/timeline.md, apps/web/app/routes/app/groups/timeline/timelineBack.browser.test.tsx · Tests: component

Flaked on CI (passed on its rerun), after slice 59 (B-633) settled its siblings.

- Find the race (a read before render, a scroll restored before the pages load) from the code and a loaded run, and wait on the real condition; fix the screen if it is the app's race (a component test for it), never a sleep or a longer timeout alone.
- The test passes 10 times in a row at the load of a parallel check.

### Slice 80: entryMentions leaves no unhandled rejection after its database closes (B-845)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/providers.md, apps/web/app/routes/app/groups/entry/useEntryMentions.ts, apps/web/app/lib/providers/providers.sync.ts · Tests: component

`useEntryMentions` starts `linkProvider` without awaiting it, so after the last test ('mentioning a provider already linked makes no second link') the database closes and `liveProvider` rejects with 'Client has already been closed', failing a shard whose tests all pass.

- Fix the cause: the hook's fire-and-forget work is awaited, cancelled on unmount, or its rejection caught and reported the way the app reports other failed writes; the test waits for the hook's work before it ends. Don't paper over it in the test setup.
- Component test: unmounting while the link is in flight leaves no unhandled rejection; the existing tests pass.

### Slice 81: CI verdicts keep each failed test's failure message (B-660)

Stack: no · Reads: plans/fixes-rules.md, docs/agents/machinery.md, scripts/ci/ · Tests: unit

A verdict names the failing test only, so a one-off flake leaves no number to diagnose (search run 45117253571).

- The test job's report and the verdict keep each failed test's first failure message (trimmed, e.g. its first 500 characters, ANSI stripped), and `pnpm prd ci blame` and the filed backlog note print it beside the test.
- Unit tests: a failing test's message reaches the verdict and the blame line, trimmed; a passing run carries none.

### Slice 82: a hung shard names the file it's stuck on (B-753)

Stack: no · Reads: plans/fixes-rules.md, docs/agents/machinery.md, scripts/ci/ · Tests: unit · Blocked by: slice 81

A components shard hung in one file and was cancelled after 20 minutes; the verdict said only 'blame: unknown'.

- The test job records the files it started and finished (or a per-file watchdog fails a file past a limit), so a cancelled or timed-out shard's verdict names the file still running, and blame files it against that file.
- Unit tests: a shard report with a started-but-unfinished file names it in the verdict; a finished shard names none.

### Slice 83: a quarantine or brake name that matches no test is flagged (B-751)

Stack: no · Reads: plans/fixes-rules.md, docs/agents/machinery.md, scripts/ci/quarantine.txt, scripts/ci/brake-list.txt, scripts/ci/lists.mjs · Tests: unit

Two providers.browser lines under B-568 name tests that no longer exist and are skipped silently.

- A tooling check (a test in `pnpm test:tooling`, or a `pnpm prd ci` subcommand) lists each quarantine and brake entry whose file is missing or whose title matches no test in that file (a plain text search of the test titles is enough); remove the stale entries it finds today.
- Unit test: an entry naming a missing file and one naming a missing title are flagged; a good one isn't.

### Slice 84: a slice formats its changed files before its check, and the repo check uses Prettier's cache (B-608)

Stack: no · Reads: plans/fixes-rules.md, scripts/loops/docs/loop.md, scripts/loops/prompts/slice.sh, scripts/loops/check-body.sh · Tests: unit

The slice check failed on format twice in fixes-ui; a warm Prettier cache takes the whole-repo check from ~26 s to ~2.5 s.

- The loop doc and slice prompt: before `pnpm prd check`, run `pnpm exec prettier --write --ignore-unknown` on the slice's changed files and commit.
- `check-body.sh`'s `prettier --check` gains `--cache` (each worktree's default cache location).
- Unit tests: the slice prompt and golden carry the line; the check body's Prettier command has `--cache`.

### Slice 85: no stale check-gate text after test-gates (B-609)

Stack: no · Reads: plans/fixes-rules.md, docs/agents/machinery.md, scripts/loops/prd.sh, scripts/loops/prompt.sh, scripts/loops/pr.sh, scripts/loops/ready.sh, scripts/loops/lib.sh · Tests: unit

- `pnpm prd help` gives `ci run --wait`'s exits by kind (0–5, 75) and no quick-to-full escalation; the hotfix prompt names the CI tier step; the PR body and `ready` drop `checked_how`'s local check line for the CI verdict; `checked_ok` goes from `lib.sh` if only tests use it (and those tests with it).
- Unit tests and golden prompts follow the text.

## Wave 11

Started 2026-11-26 by the run-through orchestrator: sessions and the dispatcher (B-903, B-810, B-809), landing and cleanup (B-465, B-431, B-432), then two browser-harness and fixture fixes (B-862, B-864). Each item's backlog notes (`pnpm backlog show B-<n>`) carry the details. Never touch a running topic's hot files (`pnpm backlog prd list`; todo-subtasks holds `apps/web/app/lib/todos/`, `apps/web/app/components/todos/`, the todo routes, `apps/web/app/lib/sync/schema.ts` and `scripts/browser-checks/sync-matrix.mjs`). Slices 90 and 91 both change `scripts/loops/land.sh` (91 waits for 90); slice 86 changes prompts and their golden copies (`scripts/loops/sample-project/prompt-golden.txt`, `scripts/project/prompt-golden.txt`): regenerate the golden rather than resolving it by hand.

### Slice 86: a slice agent runs its long check in the background and never ends its turn before the hand-off (B-903)

Stack: no · Reads: plans/fixes-rules.md, scripts/loops/docs/loop.md, scripts/loops/prompts/ · Tests: unit

The harness moves a foreground command past ~170–180 s to the background; an agent that then ends its turn stops without a hand-off.

- The loop doc and the slice prompt (and its `--continue` form) say: run `pnpm prd check` (and any command likely past ~2 min) with `run_in_background`, wait with `pnpm prd wait check` (rerun on 75), and never end the turn before the hand-off is written. Keep `loop.md` within its byte budget (trim at least what you add).
- Unit test: the prompt golden test (`prompt-golden.test.mjs`) carries the new lines; regenerate both golden files.

### Slice 87: `pnpm prd end <name>` ends the live session, not a stale pid (B-810)

Stack: no · Reads: plans/fixes-rules.md, scripts/loops/docs/machinery.md · Tests: unit

Ending prd-planner-3 killed the record's old pid 46403 while the dispatcher-reopened session (pid 77478) kept running.

- A reopened session's record carries the new session's pid (find where a reopen or rotation leaves the old pid: `open-session.*`, `session.sh`, `rotate*`, `sessions.mjs`), and `end-session.sh` checks that the pid it would end is a live claude process of that session (its `dir`, or its ancestry) before sending TERM; when it isn't, it says so and refuses rather than killing another process.
- Unit tests (`sessions.test.mjs` or a new `end-session` test): a record with a stale pid isn't killed; a reopened record ends the live one.

### Slice 88: the dispatcher picks up new code on dev (B-809)

Stack: no · Reads: plans/fixes-rules.md, scripts/loops/docs/machinery.md · Tests: unit

The dispatcher started 2026-11-24 08:07 kept running its old code after the usage drain landed (B-407, 17:55), and started work at 85% weekly usage while `dispatch --dry-run` said draining.

- Each tick the dispatcher compares a hash of the code it runs (the `scripts/loops/` files it loads, or the tree's hash at its start) with the main checkout's; when it changed, it re-execs itself between ticks (never mid-start), logs it, and `pnpm prd status` shows the dispatcher's code as current or stale.
- Unit tests (`dispatch.test.mjs`): a changed hash re-execs between ticks; an unchanged one doesn't; status shows stale code.

### Slice 89: `pnpm prd down` stops when the dispatcher won't stop (B-465)

Stack: no · Reads: plans/fixes-rules.md, scripts/loops/docs/recovery.md · Tests: unit

`down.sh` (~50) sets `failed=1` when the dispatcher doesn't stop in time (mid `new.sh`) but goes on stopping servers, stacks and the test Postgres, racing a start against the shutdown (Codex P2 on PR #41).

- When the dispatcher fails to stop, `down` stops there: it stops nothing else, keeps the down record for a retry, and says how to retry.
- Unit test: a dispatcher that won't stop leaves servers, stacks and the test database untouched and the record in place; a clean stop still stops them all.

### Slice 90: a landed topic is marked done and never started again (B-431)

Stack: no · Reads: plans/fixes-rules.md, scripts/loops/docs/orchestrator.md, scripts/loops/docs/machinery.md · Tests: unit

planner-3 landed with its row still planned: the orchestrator's 'landed' commit after the final land left `prd/planner-3` unmerged, so `pnpm prd rm` kept the branch and didn't set `done`, and the dispatcher reopened the topic 9 times, blocking the lane for 5 h.

- `pnpm prd rm` (and `land` at a topic's last landing) marks the topic done when every one of its items is landed and its plan has no slice left to run, even if the branch carries docs-only commits past dev's merge (it lands or drops that tail and says which); a standing topic is never marked done.
- The dispatcher never starts or reopens a topic whose last landing is in dev with no slice left (a guard beside the `done` flag).
- Unit tests (`land.test.mjs` / `dispatch-pick.test.mjs`, or the rm test): a docs-only tail after the landing still marks done; the dispatcher skips a landed topic; a standing topic stays.

### Slice 91: a landing that changes dependencies brings the main checkout's install up to date (B-432)

Stack: no · Reads: plans/fixes-rules.md, scripts/loops/docs/machinery.md · Tests: unit

`land.sh` (~587) and `ready.sh` (~119) only print a `pnpm install` reminder, so an unattended landing leaves the main checkout stale. The main checkout is the user's: change it only in the narrow safe case.

- After a landing whose merge changes `pnpm-lock.yaml` or a `package.json`, `land` runs `pnpm install --frozen-lockfile` in the main checkout only when it is on `dev`, at the landed tip and clean of changes to those files; otherwise (or when the install fails) it prints why and files a notice for the dev keeper (`pnpm prd ask --report` or the notices list), never a retry or a fix.
- Unit test (`land.test.mjs`): the safe case runs the install; a dirty or off-dev checkout files the notice and installs nothing.
- Waits for slice 90 (both change `land.sh`).

### Slice 92: roundtrip.spec cleans up the rows a dying run wrote (B-862)

Stack: yes · Reads: plans/fixes-rules.md, docs/domain/sync.md, scripts/browser-checks/roundtrip.spec.mjs · Tests: e2e:roundtrip

`matrix.ids` is filled only after the writer loop (~714), so a mid-loop failure skips cleanup and the leftover (a matrix allergy row) breaks the next run on the same database.

- Record each writer's ids as it returns (or clean by the run's prefix), so cleanup removes every row the run wrote however far it got. Don't touch `sync-matrix.mjs` (todo-subtasks' hot file): if the fix needs it, say so in the hand-off and stop.
- e2e: roundtrip passes, and a run forced to fail mid-loop (a temporary throw, shown in the hand-off and removed) leaves no matrix rows; the next run passes.

### Slice 93: the fixture tag's id matches a device's (B-864)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/tags.md, docs/domain/components.md · Tests: component

`apps/web/test/fixtures.ts` `tag()` (~705) derives its id with `tagId(groupId, name)` from the raw name, not `tagKey(name)`, so a fixture tag's id differs from the id a device derives for the same name.

- The fixture derives the id from `tagKey(name)` the way the app does.
- Component test (beside the fixture's other tests, or a tags one): a fixture tag named with mixed case and spaces has the id a device derives for that name; existing tag tests pass.

## Wave 12

Started 2026-11-28 by the run-through orchestrator, after the Risa split (the loop tooling now lives in Risa and runs as `risa`; Caretook keeps `scripts/project/`, `scripts/browser-checks/` and its tests). The CI and browser-check flakes that keep failing other topics' runs, then two check-area mapping gaps. Each item's backlog notes (`risa backlog show B-<n>`) carry the details, including the failing numbers. For a flake, **first show the cause** (a deterministic failure, or a reasoned reading of the race) and fix that cause; a looser bound alone is acceptable only when the hand-off shows the work is genuinely that slow on a loaded runner. Never touch a running topic's hot files (`risa backlog prd list`; free-limits holds the admin services, schema and routes). Never touch `vitest.config.ts`, `eslint.config.js` or `scripts/eslint/`.

### Slice 94: search.sync's timing test holds on a loaded CI runner (B-619, B-839, B-998, B-1000)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/search.md, docs/domain/components.md · Tests: component · Blocked by: none · Check: apps/web/app/lib/search/search.sync.browser.test.tsx

`apps/web/app/lib/search/search.sync.browser.test.tsx` 'about 2,000 entries the rebuild takes under 2 s, and a …' fails on CI several times a day: a query over its 50 ms wall-clock budget ('the' at 51–79 ms while the others take 5–40 ms), and once the rebuild bound. It is on the brake list, so each flake refuses a promote.

- Find what makes one query slow on a loaded runner (a first-query warm-up, a cold statement cache, a GC pause measured as query time) and fix the measurement or the cause, so the test still catches a real regression (a query several times slower, a rebuild that scans per entry) without failing on runner noise: e.g. a warm-up query before timing, the best of a few runs per query, or a budget relative to a measured baseline. Say in the hand-off why the new bound still catches a real slowdown.
- Component test: the rewritten timing case passes 10 of 10 in the slice check's zone under `risa`'s load gate; a deliberately slowed query (a temporary sleep, shown and removed) still fails it.

### Slice 95: ui.spec measures the add sheet only after it lays out (B-808, B-922, B-983)

Stack: yes · Reads: plans/fixes-rules.md, docs/domain/components.md, scripts/browser-checks/ui.spec.mjs · Tests: e2e:ui · Blocked by: none · Check: scripts/browser-checks/ui.spec.mjs

`scripts/browser-checks/ui.spec.mjs` '420 dark › add sheet: the full screen' (and 420 light) reads the Symptom add sheet's surface as 0×0 (or height 0 against 900) under load: the walk to the first non-transparent ancestor runs before the sheet's open animation has given it a size. Passes alone.

- Wait until the surface has a non-zero box (a polling `expect` on its bounding box, or the sheet's open state) before measuring; the full-screen assertion itself is unchanged.
- e2e: ui.spec passes; show in the hand-off that measuring with the wait removed and a delayed open (a temporary slowdown) reproduces 0×0, and with the wait it passes.

### Slice 96: the Link to box tests wait for the rows they expect (B-1004, B-1005)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/todos.md, docs/domain/components.md · Tests: component · Blocked by: none · Check: apps/web/app/components/todos/linkToBox.browser.test.tsx

`apps/web/app/components/todos/linkToBox.browser.test.tsx` 'the Link to box leaves out what's linked, and a pic…' and 'the empty Link to box's suggestions (B-947) …' fail on CI with `expected [] to deeply equal [ [ { type: 'event', … } ] ]` inside a poll: the pick callback was never called, likely because the test clicks a suggestion before the device's query has filled it (or clicks one that's re-rendered away).

- Find the race (the read before the suggestions are rendered, or the click landing on a stale row) and wait on the thing the click needs; keep the assertions.
- Component test: both cases pass 10 of 10 in both zones; the hand-off shows the cause.

### Slice 97: the timeline paging and infinite-scroll tests survive load (B-785, B-790)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/timeline.md, docs/domain/components.md · Tests: component · Blocked by: none · Check: apps/web/app/routes/app/groups/timeline/timelineJumpPaging.browser.test.tsx

`apps/web/app/routes/app/groups/timeline/timelineJumpPaging.browser.test.tsx` 'scrolling newer from a day Back …' (quarantined after failing again on run 45989155987) and `timelineScroll.browser.test.tsx` 'infinite scroll three pages down, an…' flake on CI.

- Find each race (a scroll fired before the next page's sentinel is observed, a read of rows before the page lands) and wait on what the next step needs; keep the assertions. Take `timelineScroll`'s `retry: 2` off if the fix makes it steady (B-375's part).
- Component test: both files pass 10 of 10 in both zones; say in the hand-off whether the paging test can leave quarantine (and remove its quarantine line if it lives in the repo).

### Slice 98: sheetExit's reduced-motion Back test waits for the navigation (B-949)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/ui-kit.md, docs/domain/components.md · Tests: component · Blocked by: none · Check: apps/web/app/components/ui/sheetExit.browser.test.tsx

`apps/web/app/components/ui/sheetExit.browser.test.tsx` 'closed by navigating with reduced motion Back complete…' fails on CI with `expected '/sheet' to be '/'`: the path is read before the Back navigation has settled.

- Find the race (a read right after `history.back()` with no wait, or the exit not yet started) and wait on the navigation; if it shows a real bug in `useSheetExit.tsx` (Back not completing with reduced motion), fix that and say so.
- Component test: passes 10 of 10 in both zones.

### Slice 99: layout-offline's edit-link check clicks a link the tag chips don't cover (B-967)

Stack: yes · Reads: plans/fixes-rules.md, docs/domain/tags.md, docs/domain/components.md, scripts/browser-checks/layout-offline.spec.mjs · Tests: e2e:layout-offline · Blocked by: none · Check: scripts/browser-checks/layout-offline.spec.mjs

`scripts/browser-checks/layout-offline.spec.mjs` 'offline: a row's edit link opens its edit sheet' fails 4 of 4: it clicks `main ol a[aria-label^="Edit "]` (an absolute inset-0 overlay) at its centre, where the row's tag chips sit on top.

- First decide whether a person tapping the row's middle reaches the edit sheet today. If the chips swallow that tap and do nothing, that's a UI bug: say so in the hand-off and stop (it goes to fixes-ui). If the chips are their own controls by design, make the check click a part of the row the overlay serves (or the row's Edit action) the way a person would.
- e2e: layout-offline passes.

### Slice 100: the planner header test survives load (B-776)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md · Tests: component · Blocked by: none · Check: apps/web/app/routes/app/groups/planner/planner.browser.test.tsx

`apps/web/app/routes/app/groups/planner/planner.browser.test.tsx` 'the header the tabs carry what each reads: U…' flaked on CI (passed on rerun).

- Find the race and wait on what the assertion needs; keep the assertion. If no cause shows after a fair try (the file 15 times in both zones under load), say so with the runs and make no change.
- Component test: the file passes 10 of 10 in both zones.

### Slice 101: check-areas maps the roundtrip writers, and a check-plan rule for scripts/build/ (B-749, B-851)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/sync.md, scripts/project/check-areas.d/, scripts/project/check-plan-rules.json · Tests: unit · Blocked by: none · Check: scripts/project/check-areas.test.mjs

The `*.sync.ts` writers `scripts/browser-checks/sync-writers.mjs` calls for roundtrip (todos, allergies, conditions, medicationConditions, notes) map to no browser check in `scripts/project/check-areas.d/`, so a change to one doesn't run roundtrip; and `scripts/build/` (hand-run build scripts such as `share-image.mjs`) has no rule in `scripts/project/check-plan-rules.json`, so a new one proposes the full tier.

- Add each writer the roundtrip check calls to its area's `check-areas.d/<area>` file with `roundtrip` (read `sync-writers.mjs` for the list today; additive lines at the end of each group). Add a rule for `scripts/build/` at the tier its files need (tooling: unit tests that live there, `scripts/build/pins.test.mjs` among them).
- Unit tests (`check-areas.test.mjs` and the check-plan rules' tests): a writer maps to roundtrip; a new `scripts/build/` file proposes no higher than the tier the rule gives.

## Wave 13

Started 2026-11-28 by the run-through orchestrator. Two admin integration-test flakes (free since free-limits landed), a browser-check flake, the leftover small test fixes, the marketing claims test's gaps, the slice check's second zone and a resettable onboarding test user. Each item's backlog notes (`risa backlog show B-<n>`) carry the details. For a flake, **first show the cause** (a deterministic failure, or a reasoned reading of the race) and fix that cause; a looser bound alone is acceptable only when the hand-off shows the work is genuinely that slow on a loaded runner. Never touch a running topic's hot files (`risa backlog prd list`: data-rights holds `careGroupService`, `careGroupInviteService`, `todoService`, the migrations and many screens; sync-safety-3 the sync code). Only slice 105 may touch `vitest.config.ts`; none touch `eslint.config.js` or `scripts/eslint/`.

### Slice 102: accountAdmin's setRole test survives a shared database (B-778)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/admin.md, docs/domain/data-layer.md · Tests: integration · Blocked by: none · Check: packages/data/src/services/accountAdmin.int.test.ts

`packages/data/src/services/accountAdmin.int.test.ts` 'accountAdminService.setRole makes an account support, ad…' flaked on CI and passed on its rerun (ci-key 31dfbabdc436, found by prd/fixes-ui).

- Find the cause from the test and the CI failure (`risa ci` history for the key): an assertion on rows other tests or workers create (a count, a "first" row, an unscoped list), a timestamp ordering tie, or shared state between cases; fix that cause so the test asserts only on its own rows.
- Integration test: the same assertions, scoped to the test's own data; the hand-off says what made it flake and shows it passing 10 of 10, including alongside the other `packages/data` integration files.

### Slice 103: usersAdmin's get test survives a shared database (B-782)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/admin.md, docs/domain/api.md · Tests: integration · Blocked by: none · Check: packages/api/src/admin/usersAdmin.int.test.ts

`packages/api/src/admin/usersAdmin.int.test.ts` 'admin.users.get shows the account, its sessions, groups and ma…' flaked on CI and passed on its rerun (ci-key 81e93b941241, found by prd/fixes-ui).

- Find the cause (as in slice 102: unscoped rows, ordering ties, shared state, time) and fix it in the test, or in `usersAdmin.ts` if the procedure's output order is genuinely unstable (then a stable order, said in the hand-off).
- Integration test: the same assertions; the hand-off says what made it flake and shows it passing 10 of 10.

### Slice 104: invites.spec's reset-password step waits for the signed-in page (B-802)

Stack: yes · Reads: plans/fixes-rules.md, docs/domain/auth.md, docs/domain/notifications.md · Tests: e2e:invites · Blocked by: none · Check: scripts/browser-checks/invites.spec.mjs

`scripts/browser-checks/invites.spec.mjs` '3. reset a password by email › the new password signs in' failed once at `invites.spec.mjs:477` (`expect(...).toBe(...)`) on CI run 45535937950 and passed on its rerun.

- Read the step for a read-before-render race (a value read once instead of polled, a URL or text checked before navigation settles, the reset mail read before it is sent) and fix that cause with a web-first wait; no added retries or longer timeouts alone.
- e2e: invites.spec passes; the hand-off names the race and shows the step passing 5 of 5 under the load gate.

### Slice 105: the small test fixes: a real refusal code, packages/ mapped to browser checks, web:unit's ~/ alias (B-375)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/calendars.md, docs/agents/loop.md · Tests: integration, unit · Blocked by: none · Check: packages/api/src/calendars/calendars.int.test.ts, scripts/project/check-areas.test.mjs

Three of B-375's four parts (the timelineScroll `retry: 2` went in slice 97):

- `packages/api/src/calendars/calendars.int.test.ts` (now ~404) asserts the refusal's `code` with `toBeTruthy()`, so any error passes: assert the exact code the procedure returns.
- `scripts/project/check-areas.d/` maps `packages/data` and `packages/api` to no browser check: map each area's `packages/` paths (services, models, procedures) to the checks that cover that area, where one does; leave unmapped what no check covers, and say which in the hand-off. Read slice 101's additions first; keep lines additive.
- The `web:unit` project in `vitest.config.ts` lacks the `~/` alias the app uses: add it (the same resolution as `web:components`). Don't rewrite the deep relative imports in bulk; convert none, or only those in files this slice already touches.
- Tests: the calendars integration test fails on a wrong code; `check-areas.test.mjs` maps a `packages/data` service file to its area's check; a unit test file importing via `~/` runs under `web:unit`.

### Slice 106: the marketing claims test covers competitor names and every page's strings (B-852)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/marketing.md · Tests: unit · Blocked by: none · Check: apps/web/app/routes/marketing/site/claims.test.ts

`apps/web/app/routes/marketing/site/claims.test.ts` has no competitor-name pattern though the marketing doc bans naming competitors, and its `SOURCES` leave out `contact/content.ts` and the header and footer strings.

- Add a competitor-name pattern (the names the marketing doc or the marketing plans list; a short list in the test, matched case-insensitively on word boundaries) and add the contact content and the header and footer strings to `SOURCES`, each found by the "finds the copy it checks" case. Today's copy should pass; if it doesn't, the hand-off names the string and changes no copy (the orchestrator files it).
- Unit test: a planted competitor name and a banned phrase in a header string each fail (shown, then removed); per the user, test the structure, not marketing prose word for word.

### Slice 107: the slice check runs a slice's own component files in New York too (B-757)

Stack: no · Reads: plans/fixes-rules.md, docs/agents/loop.md · Tests: unit · Blocked by: none · Check: scripts/project/check-body.sh

`scripts/project/check-body.sh` (~153) passes only `--project web:components` for a slice's own browser test files, so a slice touching timeline, medications or planner tests never sees the second zone (`web:components:ny`) until CI.

- For a slice's own component files that `web:components:ny`'s include list covers, also run them under `web:components:ny` (one Vitest invocation with both projects, or a second one); files outside that list run in Los Angeles only, as today. Keep the change inside `check-body.sh` and its tooling test.
- Unit test (the check body's tooling test, under `pnpm test:tooling`): a timeline component file yields both projects; a file outside the NY include list yields only `web:components`.

### Slice 108: a resettable seeded onboarding test user (B-667)

Stack: yes · Reads: plans/fixes-rules.md, docs/domain/app-shell.md, docs/domain/care-groups.md, docs/domain/data-layer.md · Tests: integration · Blocked by: none · Check: packages/data/src/db/seeds/

No seeded account sees onboarding: `seeds/setupDismissed.ts` dismisses setup for every member of seeded groups, and only a group creator gets onboarding (B-670), so trying the new-member flow needs a new address each time through `/join/CARE-DEMO-0001`.

- Seed one fictional `@example.com` account (dev and staging seeds only; the seed guard keeps it out of production) that has signed up but created no group and has nothing set up, outside the seeded dismissal, so signing in starts the creator's setup flow.
- Add a reset that returns it to before first login (removes the groups it created and their data, its preferences and setup state, and its sessions), as a `pnpm` script beside the seed commands that refuses any database but local and staging, deleting only that one account's own data. Don't run it against staging. Use the services or the seed helpers; touch none of data-rights' hot files (`careGroupService`, `careGroupInviteService`, `joinRequestService`, `todoService`, the migrations); if the reset can't avoid one, stop and say so in the hand-off.
- Integration test: after seeding, the account has no group and no dismissed setup; after it creates a group and the reset runs, it's back to that state, and no other account's rows changed. Document the account and the reset in the area doc (app-shell's onboarding part).

## Wave 14

Started 2026-11-28 by the run-through orchestrator. One integration-test load flake. The item's backlog notes (`risa backlog show B-1051`) carry the details. For a flake, **first show the cause** (a deterministic failure, or a reasoned reading of where the time goes) and fix that cause; a looser bound alone is acceptable only when the hand-off shows the work is genuinely that slow on a loaded runner. Never touch a running topic's hot files (`risa backlog prd list`: data-rights holds `careGroupService`, `careGroupInviteService`, `joinRequestService`, `todoService`, the migrations and many screens; quick-entry-3 holds `packages/data/src/domain/assistant/` and the quick-entry screens). None touch `vitest.config.ts`, `eslint.config.js` or `scripts/eslint/`.

### Slice 109: the many-medications givePass test survives load (B-1051)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/medications.md, docs/domain/assistant.md, docs/domain/data-layer.md · Tests: integration · Blocked by: none · Check: packages/data/src/services/assistantActionManyMedications.int.test.ts

`packages/data/src/services/assistantActionManyMedications.int.test.ts` 'givePass gives every medication in the pass, past the first 100' timed out at Vitest's 5 s default once in 10 runs of packages/data integration at machine load 20–27 (the B-986 regression test: a pass of 101 medications).

- Find where the test's time goes (the givePass run over 101 medications, or the test's own reads) and say so in the hand-off with timings, unloaded and under load. If `assistantActionService`'s givePass does per-medication work that batches cleanly (one query per medication where one set-based read or insert would do), make it set-based, keeping its results, audits and permissions as they are; otherwise keep the service and give this test an explicit timeout with a comment naming the work it waits on.
- Integration test: the same assertions as today (every one of the 101 is given), plus whatever the service change needs; before/after times in the hand-off.

## Wave 15

Started 2026-11-28 by the run-through orchestrator (takeover after an interruption). One browser-check assumption and one component-test flake. Each item's backlog notes (`risa backlog show B-<n>`) carry the details. For a flake, **first show the cause** (a deterministic failure, or a reasoned reading of the race) and fix that cause; a longer timeout alone is not a fix. Never touch a running topic's hot files (`risa backlog prd list`: data-rights holds `settings/details/`, `roundtrip.spec.mjs`, `app-shell.spec.mjs` and many screens; quick-entry-3 holds the quick-entry screens). None touch `vitest.config.ts`, `eslint.config.js` or `scripts/eslint/`.

### Slice 110: the session-end browser check doesn't assume a symptom row in view (B-1054)

Stack: yes · Reads: plans/fixes-rules.md, docs/domain/auth.md, docs/domain/timeline.md · Tests: browser check · Blocked by: none · Check: scripts/browser-checks/session-end.spec.mjs

`scripts/browser-checks/session-end.spec.mjs` 'the device copy ends with the session' clicks `main a[href*="kind=symptom"]` offline to trigger the navigation that sends a long-offline device to sign-in. The caretaker's first timeline page doesn't always hold a symptom row (seen 3/3 on a dev-synced branch: today's rows were doses, notes, events and vitals), so the locator is never visible and the check fails at its `toBeVisible`.

- The offline navigation uses a link the page is certain to have whatever the seed puts on today (an in-app link the shell always renders, or the first timeline row's link, whichever kind it is), and the check still proves the same thing: past 3 days offline, an in-app navigation lands on sign-in with the offline message and a `redirectTo` back to the timeline. Change no seed and no app code for this.
- Browser check: `session-end.spec.mjs` passes 3/3 on this stack; the hand-off names the link it now uses and why the seed always has it.

### Slice 111: the tags-settings merge test waits for the merge to reach the list (B-1057)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/tags.md, docs/domain/components.md · Tests: component · Blocked by: none · Check: apps/web/app/routes/app/groups/settings/tagsSettings.browser.test.tsx

`apps/web/app/routes/app/groups/settings/tagsSettings.browser.test.tsx` 'the Tags page an owner merges Urgent into …' flaked in CI (passed on rerun): at line ~254 it read `['Knee', 'Urgent']` where it expects `['Knee']`, i.e. it read the list before the merge's write reached the local database or the screen.

- Show the race (what the assertion reads, and what it reads before), then make the test wait for the merged state the way a user would see it (a polled or retried expectation on the rendered list, or awaiting the write the screen reports done), never a fixed sleep. If the screen itself shows the old tag after the merge reports done, that is a real bug: fix it in the screen and say so.
- Component test: the same assertions as today, passing 20/20 with `--repeat` (or a loop) locally; the hand-off says what raced.

## Wave 16

Started 2026-11-28 by the run-through orchestrator (takeover after the account switch). One component-test flake. The item's backlog notes (`risa backlog show B-1059`) carry what CI recorded (a locator error, the run found by prd/quick-entry-3). For a flake, **first show the cause** (a deterministic failure, or a reasoned reading of the race) and fix that cause; a longer timeout alone is not a fix. Never touch a running topic's hot files (`risa backlog prd list`: data-rights holds many screens and `apps/web/app/lib/`; code-health-2 holds `packages/data/src/models/` and services). None touch `vitest.config.ts`, `eslint.config.js` or `scripts/eslint/`.

### Slice 112: the frame group-menu switch test waits for the menu it reads (B-1059)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/app-shell.md, docs/domain/components.md · Tests: component · Blocked by: none · Check: apps/web/app/routes/app/layout/frame.browser.test.tsx

`apps/web/app/routes/app/layout/frame.browser.test.tsx` 'the group menu and the last group › names the current group, lists both with it checked, and one tap switches (and is remembered)' flaked in CI (passed on its rerun) with a locator error from `@vitest/browser`: a step acted on or read an element that wasn't there yet, or was gone (the menu re-opening after the switch, the menu closing on Escape, or the header re-rendering for the new group).

- Show the race: which step failed and what it read or clicked before the screen settled (reproduce it under load, e.g. `--repeat` with CPU contention, or reason it from the test and the frame's render order), then make the test wait for the state a user would see before each step that depends on it (an `expect.element`/`expect.poll` on the menu open or closed, the header naming the new group), never a fixed sleep. If the frame itself shows a wrong or stale state after the switch, that is a real bug: fix it in the frame and say so.
- Component test: the same assertions as today, passing 20/20 with `--repeat` (or a loop) locally; the hand-off says what raced.

## Wave 17

Started 2026-11-29 by the run-through orchestrator (a fresh run from the waiting items). Six component-test flakes, one browser-check flake and one drift check. Each item's backlog notes (`risa backlog show B-<n>`) carry what CI recorded. For a flake, **first show the cause** (a deterministic failure, or a reasoned reading of the race) and fix that cause; a longer timeout alone is not a fix. If the screen itself shows a wrong or stale state, that is a real bug: fix it in the screen and say so. Never touch a running topic's hot files (`risa backlog prd list`: med-intervals holds `apps/web/app/routes/app/groups/medications/`, `apps/web/app/lib/medications/` and the medication services; code-health-8 holds `scripts/build/planRefs.test.mjs`). None touch `vitest.config.ts`, `eslint.config.js` or `scripts/eslint/`. Each flake's acceptance: the same assertions as today, passing 20/20 with `--repeat` (or a loop) locally, and the hand-off says what raced.

### Slice 113: the Today card test waits for the rows it reads (B-1065)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/timeline.md, docs/domain/components.md · Tests: component · Blocked by: none · Check: apps/web/app/routes/app/groups/timeline/todayCard.browser.test.tsx

`todayCard.browser.test.tsx` 'the Today card's rows every row but vitals…' flaked in CI: it looked for the probe heading of a `/todos?who=everyone` navigation that hadn't happened yet (the Today card was rendered, its rows still settling).

- Show the race, then make each step wait for the state a user would see before it (the row's link present and stable, the navigation's heading), never a fixed sleep.
- Component test: as the wave says.

### Slice 114: the tag delete test waits for the dialog and the records it names (B-1068)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/tags.md, docs/domain/components.md · Tests: component · Blocked by: none · Check: apps/web/app/routes/app/groups/timeline/timelineTagEdit.browser.test.tsx

`timelineTagEdit.browser.test.tsx` 'deleting a tag › an owner deletes a tag after a dialog naming its records' flaked in components-4 (code-health-4 run 46187226019; passed on recheck).

- Find the failing step (rerun under load) and show the race, then wait on the state the user sees (the dialog open with its record count, the tag gone after the delete), never a fixed sleep.
- Component test: as the wave says.

### Slice 115: the quick-tags row test polls the full card's chips (B-1097)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/tags.md, docs/domain/components.md · Tests: component · Blocked by: none · Check: apps/web/app/routes/app/groups/timeline/timelineTags.browser.test.tsx

`timelineTags.browser.test.tsx` 'quick tags on rows › on a full card a ca…' flaked: `expected '+1' to be null` at ~187, read by a poll that still timed out, so the overflow count may be stale rather than slow (the row's live query, or the chips' measured overflow not recomputing).

- Show the cause: a test race, or the row keeping a stale `+N` after its tags change (then fix the row). B-921 (the same file, 'tagging an entry a writer applies, rem…', same message) is likely the same cause: say in the hand-off whether this fix covers it.
- Component test: as the wave says, for the whole file.

### Slice 116: layout-offline polls the pending count to zero (B-1089)

Stack: yes · Reads: plans/fixes-rules.md, docs/domain/sync.md · Tests: browser check · Blocked by: none · Check: scripts/browser-checks/layout-offline.spec.mjs

`layout-offline.spec.mjs` 'online: nothing left pending' reads the pending key once (~line 94) right after the server shows the cards, before the client's `clearPending` runs (failed once at load 12, passed alone 3x).

- Poll the pending count until it reaches 0 (`expect.poll` with the check's usual timeout), keeping what the step proves: once online, nothing stays pending.
- Browser check: `layout-offline.spec.mjs` passes 3/3 on this stack.

### Slice 117: the group menu's care period test waits for the menu (B-1102)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/app-shell.md, docs/domain/care-periods.md, docs/domain/components.md · Tests: component · Blocked by: none · Check: apps/web/app/routes/app/layout/groupMenuPeriod.browser.test.tsx

`groupMenuPeriod.browser.test.tsx` 'the group menu's care period › a group without…' flaked with a locator error (found by prd/fixes-nit). Slice 112 (B-1059) fixed the same kind of race in `frame.browser.test.tsx` (reopening the group menu during its exit animation): check for that pattern first.

- Show the race, then wait on the menu's open or closed state (and focus) before each step that depends on it, never a fixed sleep.
- Component test: as the wave says.

### Slice 118: the booklet test waits for ?pages= and Print after unticking (B-1104)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/booklet.md, docs/domain/components.md · Tests: component · Blocked by: none · Check: apps/web/app/routes/app/groups/booklet/booklet.browser.test.tsx

`booklet.browser.test.tsx` 'unticking the front page empties ?pages= and disables Print' flaked in med-intervals' components run 46229209256 (a branch that touched no booklet file).

- Show the race (the URL update and the button's disabled state after the untick), then poll for both, never a fixed sleep. If the screen can briefly show Print enabled with no page chosen, fix the screen.
- Component test: as the wave says.

### Slice 119: the emergency sheet test is fixed or shown steady (B-791)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/profiles.md, docs/domain/components.md · Tests: component · Blocked by: none · Check: apps/web/app/routes/app/groups/profile/emergency.browser.test.tsx

`emergency.browser.test.tsx` 'the owner's sheet builds the list: a membe…' is quarantined and failed again on full run 46174655374. fixes-ui slice 71 (B-801) renamed EmergencyForm's labels (an outside contact's Name and Phone required, label text 'Name*'): first check the failure isn't that rename (a locator that no longer matches) before treating it as a race.

- Show the cause and fix it; lift the test's quarantine once it passes steadily (say where the quarantine list lives and what changed).
- Component test: as the wave says, with quarantine off for it.

### Slice 120: the limits manifest is checked against Better Auth and the routes (B-1073)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/api.md, docs/domain/auth.md · Tests: unit · Blocked by: none · Check: packages/api/src/callLimits.test.ts

`packages/api/src/callLimits.ts`'s `betterAuth.*` numbers are copied by hand from Better Auth 1.7.25, and its HTTP routes are listed by hand, so a Better Auth upgrade or a new route drifts unnoticed.

- A test reads the real values where they can be read (the auth config's rate-limit rules as built in `packages/auth/`, not Better Auth's internals) and the real route list (`routes.ts` or the router), and fails naming any manifest entry that disagrees or any route missing from it. Where a number can't be read from code, the test pins the Better Auth version it was copied from (the exact `package.json` pin), so an upgrade fails it with a message saying what to recheck.
- Unit test: a drifted number, an unlisted route and a version bump each fail with a clear message; today's manifest passes. No new dependency.

## Wave 18

B-907 (the user's word 2026-11-26: copy changes shouldn't mean editing tests) split by folder into B-1111..B-1115. The same rule in each slice:

- **Goes:** an assertion whose point is fixed wording: `toHaveTextContent("<a fixed sentence>")`, `getByText("<help text, a heading, an empty state, a toast>")` used to check that the copy reads so. Replace it with what the test means: the element is there by role and structure (a heading level, a list's items, a `status` or `alert` region, a `data-*` the component already exposes), or the state changed.
- **Stays:** text the code builds (counts, dose amounts, repeat labels, dates and times, names from fixtures, a search mark), legally versioned text (waitlist and legal consent), and finding a control by role and its accessible name (that checks accessibility; prefer the shortest stable name). An element found only by its prose may stay found by a short regex when nothing else marks it; add no `data-testid` just for this.
- Tests only: no app code changes beyond exposing nothing new. No changed behaviour, no new dependency. Never touch `apps/web/app/routes/app/groups/medications/` or `medication/` (med-intervals' hot files; B-907 keeps them for later) nor fixes-perf's hot files.
- Run only the files you change (`pnpm exec vitest run <files>` in the components project), then the slice hand-off check. The hand-off lists each file with a count of assertions dropped, replaced and kept (and why kept, in a word: built, legal, name).

### Slice 121: the timeline tests stop pinning fixed copy (B-1111)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/timeline.md · Tests: component · Blocked by: none · Check: apps/web/app/routes/app/groups/timeline/

The rule above, for `apps/web/app/routes/app/groups/timeline/**/*.test.ts(x)`.

- Component tests: every changed file passes; the hand-off's per-file count.

### Slice 122: the ui primitives' tests stop pinning fixed copy (B-1112)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/ui-kit.md · Tests: component · Blocked by: none · Check: apps/web/app/components/ui/

The rule above, for `apps/web/app/components/ui/**/*.test.ts(x)`. A primitive's own default label (a Close, an Undo) is its API: keep a name query on it.

- Component tests: every changed file passes; the hand-off's per-file count.

### Slice 123: the other components' tests stop pinning fixed copy (B-1113)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md · Tests: component · Blocked by: none · Check: apps/web/app/components/

The rule above, for `apps/web/app/components/**/*.test.ts(x)` outside `ui/` (quick-entry, todos, tags, shell, settings, schedule, brand, …).

- Component tests: every changed file passes; the hand-off's per-file count.

### Slice 124: the settings, planner, profile and todo tests stop pinning fixed copy (B-1114)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/todos.md, docs/domain/profiles.md · Tests: component · Blocked by: none · Check: apps/web/app/routes/app/groups/settings/

The rule above, for the tests under `apps/web/app/routes/app/groups/` `settings/`, `planner/`, `profile/`, `todos/` and `todo/`.

- Component tests: every changed file passes; the hand-off's per-file count.

### Slice 125: the remaining route tests stop pinning fixed copy (B-1115)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/app-shell.md, docs/domain/admin.md · Tests: component · Blocked by: none · Check: apps/web/app/routes/

The rule above, for the tests under `apps/web/app/routes/` that slices 121 and 124 don't cover: `admin/`, `account/`, `app/layout/`, `app/settings/`, `app/home/`, `app/groups/` `layout/`, `entry/`, `search/`, `providers/`, `provider/`, `setup/`, `period/`, `new/` and the group root, `connectors/`, `dev/`, `marketing/` (public copy: never pin it), `sign-in`. Never `medications/` or `medication/`.

- Component tests: every changed file passes; the hand-off's per-file count.

## Wave 19

B-907's rest that no running topic holds, as B-1118: the `app/groups/booklet/` and `periods/` tests. The same rule as wave 18 (above), and the same bounds: tests only; never touch `apps/web/app/routes/app/groups/medications/` or `medication/` (B-907 keeps them until med-intervals lands).

### Slice 126: the booklet and periods tests stop pinning fixed copy (B-1118)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/booklet.md, docs/domain/care-periods.md · Tests: component · Blocked by: none · Check: apps/web/app/routes/app/groups/

Wave 18's rule, for the six tests under `apps/web/app/routes/app/groups/booklet/` (`booklet`, `contactsPage`, `medicationPages`, `providersPage`, `todosPage`) and `periods/` (`periods`). Booklet text the code builds (dose lines, dates, names from fixtures, counts) stays.

- Component tests: every changed file passes; the hand-off's per-file count.

## Wave 20

Wave 18's rule (components.md, _No fixed copy_): tests read fixed copy from the code's exported constants and builders, or check `data-*` hooks, roles or state instead; text the code builds, legal text and role-and-name checks stay. Never touch `apps/web/app/routes/app/groups/medications/` (med-intervals' hot path).

### Slice 127: the medication page tests stop pinning fixed copy (B-1119)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/medications.md · Tests: component · Blocked by: none · Check: apps/web/app/routes/app/groups/medication/

Wave 18's rule, for the three tests under `apps/web/app/routes/app/groups/medication/` (`medication`, `medicationBack`, `medicationBands`). Text the code builds (dose lines, schedules, dates, names from fixtures, counts) stays.

- Component tests: every changed file passes; the hand-off's per-file count.

## Wave 21

med-intervals has gone from running to planned (2026-11-29), so `apps/web/app/routes/app/groups/medications/` is free. B-907's last part and B-1082 both live there; slice 129 owns `medicationTags.browser.test.tsx` (its flake and its copy pins), slice 128 the rest, so they run side by side. Tests only; no source file changes except, in slice 129, the cause of the race if it is in the screen.

### Slice 128: the medications tests stop pinning fixed copy (B-907)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/medications.md · Tests: component · Blocked by: none · Check: apps/web/app/routes/app/groups/medications/

Wave 18's rule (components.md, _No fixed copy_), for the tests under `apps/web/app/routes/app/groups/medications/` except `medicationTags.browser.test.tsx` (slice 129's): `doubleDose`, `medicationCard`, `medicationConditions`, `medicationForm`, `medicationList`, `medicationPassSchedule`, `routes`, `tabs`, `today`, `todayDose`. Text the code builds (dose lines, schedules, intervals, dates, names from fixtures, counts) stays.

- Component tests: every changed file passes; the hand-off's per-file count.

### Slice 129: the medication list's Tag filter test waits for the search to settle (B-1082)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/medications.md, docs/domain/tags.md · Tests: component · Blocked by: none · Check: apps/web/app/routes/app/groups/medications/medicationTags.browser.test.tsx

`medicationTags.browser.test.tsx` "the list's Tag filter … ?tag= narrows" flaked in CI: the URL's search read `{ q: 'n', … }` where it expected `{ q: 'lisin', … }`, so the assertion read the params mid-typing (or a debounced write lost later keystrokes).

- First show the cause (a reasoned reading of the race, or a deterministic failure), then fix that cause: in the test (wait for the field's final value and the settled URL before asserting) or, if the screen drops keystrokes, in the screen. No longer timeout alone.
- Also apply wave 18's copy rule to this file.
- Component test: the file passes; run it under a temporary `{ repeats: n }` (Vitest 5 has no `--repeat`) and give the count in the hand-off.

## Wave 22

### Slice 130: test:tooling calls Risa's runner by its plain path (B-1069)

Stack: no · Reads: plans/fixes-rules.md, docs/agents/project-config.md · Tests: unit · Blocked by: none · Check: pnpm test:tooling

`package.json`'s `test:tooling` runs `node "$(realpath node_modules/risa/loops/tooling-tests.mjs)"`, a workaround for RISA-1048/RISA-1093 (entry points guarded with `pathToFileURL(process.argv[1])` did nothing through the `node_modules` symlink). The pinned Risa (v0.3.0) ships RISA-1093 (status live in its archive), so the wrapper can go.

- `test:tooling` calls the runner by its plain path (`node node_modules/risa/loops/tooling-tests.mjs`), like the lint step before it.
- Show in the hand-off that the plain path runs every tooling test file and passes (the count, about 35), and that a deliberately failing tooling test makes it exit non-zero (then revert that).
- Trim step 4 of _Updating Risa_ in `docs/agents/project-config.md`: drop the realpath workaround sentences; keep "run `pnpm test:tooling` and see the files run and pass".
- Grep the repo (outside `node_modules`, `plans/`) for other `realpath node_modules/risa` wrappers; drop each the same way, or list it in the hand-off if it isn't safe to.

## Wave 23

### Slice 131: resetStaging's integration test stays inside its time limit (B-1122)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/data-layer.md, ops/runbook.md · Tests: integration · Blocked by: none · Check: packages/data/src/db/resetStaging.int.test.ts

`packages/data/src/db/resetStaging.int.test.ts` "resetStaging wipes everything but real sign-ins, reseeds, and …" timed out at 60 s in CI (passed on its rerun; ci-key b5b3b5a3d741).

- First show the cause: time the test's steps locally (setup, the wipe, the reseed, the assertions) and say which dominates and why it can pass 60 s under CI load (a lock wait, a per-row reseed, a sequential loop). Fix that cause (a cheaper world, a bulk step, a missing index or lock), not the timeout alone; a longer explicit timeout only if the work is genuinely large, with a comment saying why and the hand-off showing the numbers.
- Never weaken what the test proves (real sign-ins kept, everything else wiped, the seed back).
- Integration test: the file passes; before/after timings in the hand-off.

### Slice 132: the medication list's Tag filter test reads the settled URL (B-1137)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/medications.md, docs/domain/tags.md · Tests: component · Blocked by: none · Check: apps/web/app/routes/app/groups/medications/medicationTags.browser.test.tsx

`medicationTags.browser.test.tsx` "the list's Tag filter ?tag= narrows" flaked again after slice 129 (B-1082): this time the URL's params held an extra key (`{ q: 'lisin', …(2) }` against the expected `{ q: 'lisin', …(1) }`, run 46283934692), so a param the test doesn't expect is present when it reads, or one it expects to be gone isn't yet.

- First show the cause (which key is extra, and the race that leaves it: a filter write landing after the assertion, a stale param kept by `ui/SearchFilterBar`, or the test reading before navigation settles), then fix that cause in the test or, if the screen keeps a param it should drop, in the screen. `ui/SearchFilterBar` is shared: change it only if the screen is wrong, and say so. No longer timeout alone.
- Component test: the file passes; run it under a temporary `{ repeats: n }` (Vitest 5 has no `--repeat`) and give the count in the hand-off.

## Wave 24

Two CI flakes and one end-to-end step's scope. Tests only, unless a flake's cause is in the screen. Quarantine entries stay for `risa ci` to clear.

### Slice 133: the weekly medication chart's navigation test reads the settled week (B-1156)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/medications.md · Tests: component · Blocked by: none · Check: apps/web/app/routes/app/groups/medications/print/print.browser.test.tsx

`print.browser.test.tsx` "the weekly chart Next, Previous and This week move it by a week; a start day of its own shows that week" flaked in CI (passed on its rerun; ci-key 68743c62c90f): `expected '2027-06-07' to be '2027-05-31'` at line 299, a poll that never saw the earlier week. The test is quarantined.

- First show the cause (a reasoned reading of the race, or a deterministic failure): a click computed from a stale rendered week, a click swallowed or doubled during a pending navigation, or the test clicking before the previous move settled. Fix that cause, in the screen if a person tapping quickly would hit it, else in the test. No longer timeout alone.
- Component test: the file passes, the quarantined test included (`CARETOOK_QUARANTINE=run`); run it under a temporary `{ repeats: n }` (Vitest 5 has no `--repeat`) and give the count in the hand-off.

### Slice 134: app-shell.spec's Easy helper step touches only its own entries (B-1178)

Stack: yes · Reads: plans/fixes-rules.md, docs/domain/app-shell.md · Tests: e2e:app-shell · Blocked by: none · Check: scripts/browser-checks/app-shell.spec.mjs

`scripts/browser-checks/app-shell.spec.mjs`, "easy role: the owner's choice reaches the member's device": `mine()` counts caretaker@'s entries with `created_at >= now() - 1 minute`, and the `finally` soft-deletes them all. Run within a minute of `datastore:reset`, the seed rows fall in that window: 158 counted for 1 expected, and 157 seed rows were soft-deleted.

- Scope both the count and the cleanup by the entry's `TAG` text, not by time, so neither can read or change a row the step didn't write.
- The step still proves what it did (the entry is saved exactly once, on the server). Look for the same time-window cleanup elsewhere in `scripts/browser-checks/`; fix one of the same shape only if it's a line or two, else list it in the hand-off.
- Show in the hand-off that the step passes right after `pnpm datastore:reset` (within the minute) and that no seed row is soft-deleted afterwards (the count before and after), in the slice's own database only.

### Slice 135: the care period delete test waits for the queued delete (B-1205)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/care-periods.md · Tests: component · Blocked by: none · Check: apps/web/app/routes/app/groups/period/period.browser.test.tsx

`period.browser.test.tsx` "deleting Delete asks first, saying the period before runs on; then the list, without it, and the delete is queued" failed once in CI (components, run 46341332374) and passed on the rerun (46342256667); the branch didn't touch the file.

- Read the failing run's log first (`gh run view 46341332374 --log-failed`; if it has gone, say so) and quote its assertion. Then show the cause (a read before the render or the queued write, or a live query that hadn't emitted) and fix it in the test, or in the screen if the screen is wrong. No longer timeout alone. If no cause can be shown, say so rather than guess at a fix.
- Component test: the file passes; run it under a temporary `{ repeats: n }` (Vitest 5 has no `--repeat`) and give the count in the hand-off.

## Wave 25

Two CI flakes, tests only unless a flake's cause is in the code under test. Quarantine entries stay for `risa ci` to clear.

### Slice 136: the device's never-settling test survives a slow runner (B-1225)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md · Tests: component · Blocked by: none · Check: apps/web/test/device.browser.test.tsx

`device.browser.test.tsx` "settle a screen that never stops changing: settle times out, saying why" flaked in CI (found by prd/account-security-5; passed on its rerun; ci-key 2eb749149e31): settle rejected with "settle: the screen didn't settle wit…", but not the expected full message, whose reason is "the screen kept changing (the DOM changed in every frame)". The test is quarantined.

- Read the failing run's log first if it can be found (`gh run list --branch prd/account-security-5`), and quote the message settle gave; if it has gone, say so. Then read `settle` in `apps/web/test/device.ts*` and show the cause: which other reason it can report for a ticking screen on a loaded runner (an untaken frame, pending queries, a budget used up before enough frames were seen), and whether that reason is true or misleading. Fix it in the test, or in `settle` if its message is wrong. `settle` is shared by every component test: a change there must not loosen what it waits for, and say so in the hand-off.
- The test still proves that settle rejects on a screen that never stops changing, naming the limit and that reason. No longer timeout alone.
- Component test: the file passes, the quarantined test included (`CARETOOK_QUARANTINE=run`); run it under a temporary `{ repeats: n }` (Vitest 5 has no `--repeat`), and once under CPU load, and give the counts in the hand-off.

### Slice 137: the assistantAction tests read entries and todos in a fixed order (B-1228)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/data-layer.md, docs/domain/assistant.md · Tests: integration · Blocked by: none · Check: packages/data/src/services/assistantAction.int.test.ts

`assistantAction.int.test.ts` "assistantActionService.run refuses a deleted condition, another group's and an unknown one, writing nothing" flaked in CI (run 46360247385): the same two entries came back in the other order, because the test's `entriesOf` (line 68) selects with no ORDER BY and the test compares with `toEqual`. `todosOf` has the same shape. The test is quarantined.

- Order both helpers' reads by id. Look through the file for a test that relied on the insertion order the unordered read happened to give (an index into the result, a `toEqual` on a list of kinds) and make it order-independent or sort explicitly; don't weaken an assertion to "contains" where it said "exactly".
- Any other unordered read compared with `toEqual` in the same file is in scope; elsewhere, list it in the hand-off.
- Integration test: the file passes, the quarantined test included (`CARETOOK_QUARANTINE=run`).
