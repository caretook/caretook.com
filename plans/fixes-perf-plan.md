# Plan: Fixes (perf)

Small performance fixes: speed and load. There is no PRD: this plan is the whole spec, and its orchestrator appends one slice per waiting item. Rules: [`plans/fixes-rules.md`](fixes-rules.md). Topic `fixes-perf`.

## Status

**From the user:** none quoted yet (the run-through landing mode came with the dispatcher's start).

**Landing mode: run everything through** (started run-through; land each green wave, clean up, ask only real questions via `pnpm prd ask`).

**History:** earlier hand-offs and landed waves' rows are in [`plans/fixes-perf-history.md`](fixes-perf-history.md) (`pnpm prd status-trim`).

- Gotchas: this Status table's columns must stay exactly Slice | Item | State | Merge; agent shells need `export PATH="$HOME/.nvm/versions/node/v24.22.3/bin:$PATH"`; `browser --suite` is the user's call (ask first), so landings ran `browser --changed --base dev`; doc budgets: appointments.md and sync.md sit at ~10.24 KB, trim what you add.

**Wave 1** landed acc69573 (PR #253, 2026-11-27, `--no-review`: Codex out of credits; report a309).

**Wave 2 landed 82a12072** (PR #254, 2026-11-27, `--no-review`: Codex out of credits; full CI green, run 46005700354; changed browser checks 10/11, layout-offline predates the wave: B-967). Slices 8-12 (B-956, B-958, B-959, B-960, B-963), all Opus, merged; worktrees removed.

**Wave 4 landed 8f466f979** (PR #392, 2026-11-29, `--no-review`: Codex out of credits; full CI green run 46236542041; changed browser checks 11/11; report a496). Slices 14-16 (B-965, B-1037, B-1081), all Opus, merged; worktrees removed. Doc fold: sync.md, data-layer.md, components.md.

**Wave 5 (2026-11-29): all three merged; full CI on 08a8b59fc: flake (resetStaging.int, outside the wave, run 46272932630); synced dev (78990abdc), full recheck 46273477261 on 78990abdc: file (slice 17's quickEntryFirstOpen test fails after the sync), slice 17's fix (button renamed Jot) merged as 94c1eeda2, full recheck out; changed browser checks: none needed.** Slices 17 (B-1127, Jot first open), 18 (B-1037, a fifth components shard) and 19 (B-863, unit shards by time; blocked by 18). All Opus. Global `risa` and the repo pin differ: `risa status-trim` may need `pnpm exec risa`.

| Slice | Item   | State                  | Merge     |
| ----- | ------ | ---------------------- | --------- |
| 17    | B-1127 | merged (fix 94c1eeda2) | 859711b98 |
| 18    | B-1037 | merged                 | 5ad616f98 |
| 19    | B-863  | merged                 | 08a8b59fc |

## Wave 1

Each item's backlog notes (`pnpm backlog show B-<n>`) carry the file references; most came from a reading or a profile, so **first measure or reproduce** (a test that counts queries, rows or calls, or a timing in the hand-off). If it doesn't reproduce, say so in the hand-off with what shows it, and change no app code. Behaviour never changes: only the work done to produce it.

### Slice 1: the series top-up skips ended and already-topped-up series (B-311)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/appointments.md, docs/domain/calendars.md · Tests: integration

**Problem.** `appointmentSeriesService.ts` (`topUp`, around 383-444): the every-minute cron's horizon filter matches every topped-up series, pages of 100 each with a `COUNT`, and rewrites `topped_up_through` daily even on ended series, so they re-sync to every device.

**Build.** Select only series whose `topped_up_through` is behind the horizon and that haven't ended (their rule's last visit is before what's written). Never write `topped_up_through` when no visit was added and the value wouldn't change. Drop the per-page `COUNT` if paging can stop on a short page.

**Acceptance criteria.**

- [ ] Integration test: a series already topped up to the horizon, and an ended series, are neither read for writing nor updated (`updated_at` unchanged) by a top-up run; a series behind the horizon still tops up.
- [ ] `pnpm prd check --quick "slice hand-off"` passes.

**Blocks:** slice 2. **Blocked by:** none.

### Slice 2: series visits are written in batches (B-755)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/appointments.md, docs/domain/data-layer.md · Tests: integration

**Problem.** `writeVisits` in `appointmentSeriesService.ts` writes each visit's entry, document and links in turn (~1.7 s for 39 visits under load); creating a series and every top-up pay it.

**Build.** Insert each table's rows for all the visits in one statement (entries, then documents, then links), inside the same transaction and through the same model/service rules (RBAC, audits, timestamps). The result and the rows written stay the same.

**Acceptance criteria.**

- [ ] Integration test: creating a series writes the same visits, documents and links as before (ids, fields, links), with a bounded number of statements (not one round per visit).
- [ ] The hand-off gives the before and after time of `appointmentSeries.int.test.ts`.
- [ ] `pnpm prd check --quick "slice hand-off"` passes.

**Blocks:** none. **Blocked by:** slice 1.

### Slice 3: Timeline and Planner read only the note documents they show (B-313)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/live-notes.md, docs/domain/timeline.md, docs/domain/sync.md · Tests: unit, component

**Problem.** `lib/live-notes/notes.sync.ts` (23-28, 51-62) loads and watches every note document in the group (snapshot, text, pending updates) to preview 30 rows (`timeline/useTimelineData.ts` 150-152, `planner/loadUpcoming.ts` 23), and reruns on every co-member keystroke. Also unbounded: `readingsQuery` (`lib/timeline/timeline.sync.ts` 387-393) and `doseChoicesQuery` (`lib/medications/medicationTimeline.sync.ts` 87-96).

**Build.** Restrict the note preview query to the window's entry ids (and only the columns the preview needs); bound the two other queries to the window (or the ids shown) the same way. A keystroke in a note not on screen doesn't rerun the timeline's queries.

**Acceptance criteria.**

- [ ] Unit or component test: with notes on entries outside the window, the preview query's parameters and rows cover only the shown entries; previews still show for every visible row.
- [ ] The same for `readingsQuery` and `doseChoicesQuery`: rows outside the window aren't read.
- [ ] `pnpm prd check --quick "slice hand-off"` passes.

**Blocks:** slice 5. **Blocked by:** none.

### Slice 4: the timeline loader reads tags in its second round (B-884)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/timeline.md, docs/domain/tags.md · Tests: unit

**Problem.** The timeline's loader reads tags in a sequential first round on every navigation (~37 ms, added by tags slice 6, a5b63301), even when `?tag=` isn't set.

**Build.** Without `?tag=`, read tags alongside the second round's reads (in parallel); with `?tag=`, keep what the filter needs first. What the screen shows doesn't change.

**Acceptance criteria.**

- [ ] Unit test: without `?tag=`, the tags read starts with the second round (not before it); with `?tag=`, the filter still resolves before the entries read.
- [ ] `pnpm prd check --quick "slice hand-off"` passes.

**Blocks:** none. **Blocked by:** none.

### Slice 5: identical live-query watches are shared (B-910)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/sync.md · Tests: unit

**Problem.** After Back the timeline runs 38 watches, 11 exact duplicates (same SQL and params: `medication_pass` x3, members x3…), about 30% more query work after a remount. Upcoming and Past also rerun their local query on every 30 s `useNow` tick.

**Build.** In the live-query layer (`lib/sync/useLiveRows.ts`, `lib/sync/index.ts`), share one watch per identical SQL and params among its subscribers (reference-counted, closed when the last leaves); a late subscriber gets the current rows at once. Make Upcoming/Past's query not depend on the tick (compute the split from the rows instead), unless the hand-off shows why it must.

**Acceptance criteria.**

- [ ] Unit test: two subscribers to the same SQL and params open one watch; both get updates; the watch closes after both leave; different params open two.
- [ ] Unit or component test: a `useNow` tick doesn't rerun Upcoming/Past's query.
- [ ] `pnpm prd check --quick "slice hand-off"` passes.

**Blocks:** none. **Blocked by:** slice 3.

### Slice 6: date formatters are built once per zone (B-798)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/medications.md · Tests: unit

**Problem.** `dayLabel` (`packages/data/src/db/schema/core/`) and `apps/web/app/lib/medications/medicationDisplay.ts` (around 144) build an `Intl.DateTimeFormat` per call; B-793 cached the timeline's (`calendarText.ts` shows the pattern: a `Map` keyed by zone and options).

**Build.** Cache each formatter by its zone (and locale/options) the same way. Output doesn't change.

**Acceptance criteria.**

- [ ] Unit tests: the existing `dayLabel` and medication display cases still pass, and a second call with the same zone reuses the formatter (spy on `Intl.DateTimeFormat`).
- [ ] `pnpm prd check --quick "slice hand-off"` passes.

**Blocks:** none. **Blocked by:** none.

### Slice 7: measure the app's first load and fix its biggest cheap cost (B-764)

Stack: yes · Reads: plans/fixes-rules.md, docs/domain/sync.md, docs/domain/app-shell.md · Tests: unit or component

**Problem.** The app's first load feels far too long (the user: speed it up, or make the loading message friendlier with progress). Nothing is measured yet.

**Build.** Measure first, on the slice's stack with a seed account: the time from sign-in to the first timeline rows, split into the bundle (sizes from `pnpm build:budget`, the JS fetched before first paint), the first sync (time and rows per table from PowerSync), and our own loaders. Put the table in the hand-off. Then fix the single biggest cost that a small change can cut (a lazy route chunk, a table synced before it's needed, a sequential wait), within 12 files and with no new dependency; file every other finding with `pnpm backlog add change … --prd fixes-perf --status triaged --note …` (a friendlier loading screen with progress goes to `fixes-ui`). If no small fix is safe, change no app code and say so.

**Acceptance criteria.**

- [ ] The hand-off has the before (and, with a fix, after) timings table.
- [ ] A fix carries a unit or component test of what it changes (a lazy import, the order of waits).
- [ ] `pnpm prd check --quick "slice hand-off"` passes.

**Blocks:** none. **Blocked by:** none.

## Wave 2

As in wave 1: each item's notes (`pnpm backlog show B-<n>`) carry the file references; **first measure or reproduce**, and if it doesn't reproduce, say so in the hand-off and change no app code. Behaviour never changes: only the work done to produce it.

### Slice 8: live queries skip identical answers (B-956)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/sync.md · Tests: unit

**Problem.** PowerSync watches by table, so the window's note previews rerun on any `note_update` (a co-member typing in a note off screen); the rows come back identical, but `watchLiveQuery`/`useLiveQuery` (`lib/sync/index.ts`, shared per SQL and params since slice 5) set state on each answer, so Timeline and Planner re-render.

**Build.** In the live-query layer, compare each answer with the last one delivered (row count, then a shallow compare of each row's columns) and deliver only a changed one. The first answer is always delivered; a late subscriber of a shared watch still gets the current rows at once.

**Acceptance criteria.**

- [ ] Unit test: an answer identical to the last delivers nothing (no subscriber call, no state set); a changed row, an added or removed row each deliver; the first answer delivers.
- [ ] `pnpm prd check --quick "slice hand-off"` passes.

**Blocks:** none. **Blocked by:** none.

### Slice 9: the settings fetch starts at sign-in, not after the routes load (B-958)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/app-shell.md, docs/domain/sync.md · Tests: unit

**Problem.** The timeline route's `clientLoader` calls `loadSettings` (`lib/app-shell/me.ts`); with no cache it waits for `rpc.me.get` (up to 3 s), and on a new device it starts only once the group and timeline routes have loaded: one round trip (~100-170 ms) on the critical path.

**Build.** Start the settings fetch earlier (at sign-in, beside the landing preload, or in the `/app` middleware) and have `loadSettings` await that same in-flight request instead of starting a second one. A cached answer still wins; a failed early fetch falls back as today; the native target works (no server loader).

**Acceptance criteria.**

- [ ] Unit test: after the early start, `loadSettings` reuses the in-flight request (one `me.get` call) and resolves with its answer; with no early start it fetches as before; a failure falls back as before.
- [ ] `pnpm prd check --quick "slice hand-off"` passes.

**Blocks:** none. **Blocked by:** none.

### Slice 10: the sync client and SQLite WASM come before the preloaded route chunks (B-959)

Stack: yes · Reads: plans/fixes-rules.md, docs/domain/sync.md, docs/domain/app-shell.md · Tests: unit

**Problem.** With the landing preload (`lib/app-shell/preloadRoutes.ts`), on a 1.6 Mbps / 150 ms profile the database opens ~1 s later (2.5 s to 3.5 s after the click) because ~200 route chunks share the bandwidth.

**Build.** Measure on the slice's stack with the same throttled profile as slice 7 (B-764's hand-off). Then give the sync client, its worker and WASM the bandwidth first (`fetchpriority="high"` on their preloads and `low` on the route chunks, or preloading the route chunks only once the database's code has arrived), whichever the timings show wins, without slowing the unthrottled case. No new dependency. If neither wins, change no app code and say so with the timings.

**Acceptance criteria.**

- [ ] The hand-off has a before and after timings table (database open and first timeline row, throttled and unthrottled).
- [ ] Unit test of what changes (the priority or the order of the preloads).
- [ ] `pnpm prd check --quick "slice hand-off"` passes.

**Blocks:** slice 11. **Blocked by:** none.

### Slice 11: tiny shared chunks are grouped on the first /app load (B-960)

Stack: yes · Reads: plans/fixes-rules.md, docs/domain/app-shell.md · Tests: unit

**Problem.** Sign-in to the first timeline row requests ~205 JS chunks (~560 KB encoded); dozens are 0.7-1.5 KB (lucide icons such as map-pin, clock, pill; small helpers). Over HTTP/1.1 the queue dominated (6.4 s on a 3G profile).

**Build.** Measure first (chunk count and sizes before first paint, `pnpm build:budget`). Then group the tiny shared chunks in `apps/web/vite.config.ts` (Rolldown `advancedChunks` groups, e.g. one for `lucide-react` icons and one for small shared helpers under a size floor), for both build targets, keeping route chunks lazy. Check the budget (`scripts/build/budget.json`) after and update it only to record the new, smaller shape. If the change is bigger than a config group and a test, stop and file the rest with `pnpm backlog add change … --prd fixes-perf --status triaged --note …`.

**Acceptance criteria.**

- [ ] The hand-off has before and after chunk counts and bytes to the first timeline row, and `pnpm build:budget` output.
- [ ] Unit test (beside the build config or the budget script): the icons land in one shared chunk and no route's own chunk is merged into the entry.
- [ ] `pnpm prd check --quick "slice hand-off"` passes.

**Blocks:** none. **Blocked by:** slice 10.

### Slice 12: Easy mode's Upcoming doesn't rerun its query every minute (B-963)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/appointments.md, docs/domain/timeline.md · Tests: unit or component

**Problem.** `routes/app/groups/timeline/useEasyUpcoming.ts` (37-39) builds `upcomingQuery` from now rounded down to the minute, so its local query changes and reruns once a minute. Slice 5 (B-910) made Upcoming/Past compute the split from the rows instead.

**Build.** Do the same here, reusing slice 5's approach: a query that doesn't depend on the tick, with the tick only filtering the rows. What Easy mode shows doesn't change.

**Acceptance criteria.**

- [ ] Unit or component test: a `useNow` tick doesn't rerun the query, and an event that passes still leaves Upcoming.
- [ ] `pnpm prd check --quick "slice hand-off"` passes.

**Blocks:** none. **Blocked by:** none.

## Wave 3

As before: each item's notes (`pnpm backlog show B-<n>`) carry the findings from slice 11 (B-960); **first measure** (the slice-11 bench: chunk counts and bytes, `pnpm build:budget`, HTTP/1.1 and a throttled profile behind a link shaper, since CDP throttling skips SharedWorker requests). If it doesn't pay, say so with the numbers and change no app code. Behaviour never changes. Both slices edit `apps/web/vite.config.ts`, so they run in turn.

### Slice 13: public pages don't load the app's icons chunk (B-966)

Stack: yes · Reads: plans/fixes-rules.md, docs/domain/marketing.md, docs/domain/app-shell.md · Tests: unit

**Problem.** Slice 11's `icons` codeSplitting group (`apps/web/vite.config.ts`) puts every `lucide-react` icon in one chunk (40 KB raw, 13.2 KB gz). Sign-in and the marketing pages, which use one or two icons, now fetch all of it: ~10.5 KB gz more on sign-in, ~5 KB on home, FAQ, about and features. Every KB there counts for Lighthouse and SEO.

**Build.** Keep the icons group to what `/app` routes reach (for example a group test scoped to modules imported from `app/routes/app/`, or a second small group for the public pages' icons), so a public page fetches only the icons it uses; the `/app` load keeps its one icons chunk. Both build targets. Scope the budget's `together: [lucide-react]` rule (`scripts/build/budget.json`) to the app group if it needs it, and record the new shape only.

**Acceptance criteria.**

- [ ] The hand-off has, before and after: JS bytes (gz) and chunk count on `/`, `/sign-in` and the first `/app` timeline load, the `pnpm build:budget` output, and a Lighthouse performance score on `/` and `/sign-in`.
- [ ] Unit test (beside the build config or the budget script): no public route's chunks include the app icons chunk; `/app` icons still land in one shared chunk.
- [ ] `risa check --quick "slice hand-off"` passes.

**Blocks:** slice 14. **Blocked by:** none.

### Slice 14: the tiny shared app helper chunks are grouped (B-965)

Stack: yes · Reads: plans/fixes-rules.md, docs/domain/app-shell.md · Tests: unit · Check: scripts/build/chunks.test.mjs

**Problem.** After the icons group, the first `/app` load still fetches ~74 shared app chunks under 2 KB (`lib/`, `components/`, `packages/data` schema helpers) plus ~22 tiny React Router route-chunk stubs. A plain codeSplitting group over app code fails: a group takes its modules' dependencies, so an entries-aware group dragged rrule and yjs into the `/app` shell (entry 209 KB gz); `includeDependenciesRecursively: false` needs `preserveEntrySignatures` `allow-extension` or `false`, which React Router's client build overrides to `exports-only` (INVALID_OPTION).

**Build.** Measure first. Then try, in this order: a small Vite plugin hook that sets `preserveEntrySignatures` for the client build (check React Router's route exports still hold, with `strictExecutionOrder`) so a group over small app helpers can skip dependencies; else Rolldown's `experimentalInlineCommonChunks`. Keep route chunks lazy and heavy libraries (rrule, yjs, Tiptap, PowerSync) out of the entry. No new dependency. Within a config change, a plugin hook and a test; if it needs more, or neither pays (fewer chunks without a bigger entry, and a faster throttled HTTP/1.1 load), change no app code and file what you found with `risa backlog note B-965 …`.

**Acceptance criteria.**

- [ ] The hand-off has before and after chunk counts, bytes and the throttled HTTP/1.1 time to the first timeline row, and `pnpm build:budget` output.
- [ ] Unit test: the small helpers land in the group, no route's own chunk is merged into the entry, and rrule and yjs stay out of the entry.
- [ ] `risa check --quick "slice hand-off"` passes.

**Blocks:** none. **Blocked by:** slice 13.

## Wave 4

Slice 14 (B-965, above) runs in this wave. As before: **first measure or reproduce**; if it doesn't pay, say so with the numbers and change no app code. Behaviour never changes: only the work done to produce it. The three slices touch separate files and run at once.

### Slice 15: the components tier's first shard runs under 275 s (B-1037)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md · Tests: unit, component · Check: scripts/ci/shards.test.mjs

**Problem.** In the `components` CI tier, shard 1's test step took ~303 s (runs 46164085462 and 46165126670) against 199-216 s for shards 2-4, although `scripts/ci/component-durations.json` balances them (432 s of files each): shard 1's files ran ~20% over the table, the others 13-20% under. So the `components` time gate in `scripts/ci/tiers.json` (`gates.measures.components`) stays unarmed. Slowest in shard 1 (actual s, table s): `ui/inScreens` 49.7 (50.5), `timeline/timelineHeader` 37.0 (24), `ui/primitives` 24.0 (20.5), `planner/plannerEvents` 21.9 (15.3), `timeline/timelineCarePeriods` 21.3, `timeline/timelineJumpPaging` 20.3 (14.3), `ui/sheetGuard` 18.7, `timeline/timelineQuickEntrySuggestions` 17.9 (12.1).

**Build.** Find from the last few components runs' per-file timings (`gh run view`, the shard logs) why shard 1 runs slow: which files `scripts/ci/shards.mjs` puts there and whether the heavy timeline files contend when they share a shard. Then fix the cause with the smallest change: spread files that contend across shards in `shards.mjs` (a rule, not a hand list), refresh the durations table, or speed the one or two slowest files (shared setup, fewer renders) without dropping what they assert. Leave `timelineTag*` and `todayCard.browser.test.tsx` alone (fixes-tooling's hot files). Arm `components` in `tiers.json` only once a components run on the branch shows every shard at most 275 s; else leave it unarmed and give the numbers.

**Acceptance criteria.**

- [ ] The hand-off has a before and after table of each shard's test-step time, with run links.
- [ ] Unit test in `scripts/ci/shards.test.mjs` of what changes in the sharding (if it changes).
- [ ] Any sped-up component test keeps every assertion it had.
- [ ] `risa check --quick "slice hand-off"` passes.

**Blocks:** none. **Blocked by:** none.

### Slice 16: a sync write skips the savepoint around a service's own transaction (B-1081)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/sync.md, docs/domain/data-layer.md, docs/domain/api.md · Tests: integration · Check: packages/api/src/syncStatements.int.test.ts

**Problem.** Each op of `sync.upload` (`packages/api/src/sync.ts`, `syncRegistry.ts`) runs its service inside the upload's transaction, and the service's own `transaction` opens a savepoint (`packages/data/src/db/client.ts`): 2 of a PATCH's 7 statements, 20 of a ten-op write's 52 (`syncStatements.int.test.ts` pins them). The savepoint is what keeps an op safe when its service fails after writing (a `notFound` or `baseModel:update:nothingUpdated` that `syncRegistry` answers as applied, `syncRegistry.ts` around 215): the rollback to it undoes the partial write while the upload carries on (skeptic s111). Also seen: a provider DELETE reads the row twice before updating, and a PATCH re-reads after the update (could be `update … returning`).

**Build.** Measure first (the statement counts above). Then find which services can fail after a write inside a sync op. Drop the savepoint only where none can (a service whose failures all come before its first write, or one that reports them before writing), by an explicit opt-in the sync path passes, never by default; keep it wherever a partial write could survive. Fold the PATCH re-read and the provider DELETE's double read if it stays within the file budget. Replayed DELETEs and `nothingUpdated` updates still answer applied; a failed op still leaves no partial write; RBAC and audits unchanged. Leave `medicationService.ts` and `assistantActionService.ts` alone (med-intervals' hot files). If no op can safely drop it, change no app code and `risa backlog note B-1081` what you found.

**Acceptance criteria.**

- [ ] Integration test: `syncStatements.int.test.ts`'s ceilings drop for the ops that changed (PATCH, DELETE, ten-op write), and the hand-off gives before and after counts.
- [ ] Integration test: a replayed DELETE and a `nothingUpdated` PATCH still answer applied; an op whose service fails after a write leaves no row changed and the upload's other ops still apply (the existing `syncReplay.int.test.ts` and `syncFailures.int.test.ts` pass unchanged).
- [ ] `risa check --quick "slice hand-off"` passes.

**Blocks:** none. **Blocked by:** none.

## Wave 5

As before: **first measure or reproduce**; if it doesn't pay, say so with the numbers and change no app code. Behaviour never changes: only the work done to produce it. Slices 17 and 18 touch separate files and run at once; slice 19 shares `scripts/ci/shards.mjs` and the durations table with 18, so it follows it.

### Slice 17: the Jot window opens at once on the first tap (B-1127)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/assistant.md, docs/domain/components.md, docs/domain/app-shell.md · Tests: component

**Problem.** The user (2026-11-29): "Jot modal is too slow to open on first click. If it is supposed to be quick entry it has to feel quick." First open only. The sheet isn't a lazy route chunk (`QuickEntrySheet` is imported by `routes/app/groups/layout/route.tsx` and `lib/assistant/quickEntryOpen.ts`), so the cost is likely first-open work: its data hooks (`useQuickEntryData.ts`, `useQuickEntryPasses.ts`, `useQuickEntrySuggestions.ts`), the parser or card setup in `quickEntryCards.ts`, or a lazily imported module inside them. Related: B-1128 (fixes-ui, focus on open): iOS opens the keyboard only if the input exists and is focused within the tap, so the window and its input must render without waiting on anything that loads.

**Build.** Measure the first open (a component test or a profile: time from the tap to the input being shown, and what runs in between). Then make the window and its input render on the tap, with what they don't need for typing (suggestions, completions, cards, local-database reads) arriving after; preload or warm what the first open pays for when the app is idle, if that is the cost. Don't change what Jot shows or does once loaded, nor its focus handling (B-1128's).

**Acceptance criteria.**

- [ ] The hand-off gives the before and after first-open time and what was paying for it.
- [ ] Component test: on the first open the input is in the document and the sheet open before the slow part (data, suggestions) resolves.
- [ ] The existing `quickEntry*.browser.test.tsx` tests pass unchanged.
- [ ] `risa check --quick "slice hand-off"` passes.

**Blocks:** none. **Blocked by:** none.

### Slice 18: the components tier's slowest shard runs under 275 s (B-1037)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md · Tests: unit · Check: scripts/ci/shards.test.mjs

**Problem.** Slice 15 found the slowest components shard follows runner pace (one shard's files all run 0.75x-1.23x together), not its files; the table is now the median of 15 runs. Under 275 s for every shard needs about 11% less work per shard, so the `components` time gate in `scripts/ci/tiers.json` stays unarmed.

**Build.** Add a fifth components shard: `components-5` in `.github/workflows/ci.yml` (like `components-4`, `--shard=5/5`, every `--shard=n/4` to `/5`, its job in what reads the shard jobs' results and in `scripts/ci/` where the shard count lives: `shards.mjs`, `tiers.json`, `verdict` and the workflow tests). Run a components CI run on the branch; arm `components` in `tiers.json` only if every shard is at most 275 s there, else leave it unarmed and give the numbers. If a fifth shard costs more wall time than it saves (setup per job), say so with the numbers instead.

**Acceptance criteria.**

- [ ] The hand-off has a before and after table of each shard's test-step time, with run links.
- [ ] Unit tests in `scripts/ci/` (`shards.test.mjs`, `ci.test.mjs` or `scripts/deploy/workflows.test.mjs`) cover five shards.
- [ ] `risa check --quick "slice hand-off"` passes.

**Blocks:** slice 19. **Blocked by:** none.

### Slice 19: CI's unit shards balance by file time (B-863)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md · Tests: unit · Check: scripts/ci/shards.test.mjs

**Problem.** The two unit shards (`.github/workflows/ci.yml`, `--shard=1/2` and `2/2`) balance by file count: run 45760087788 took 138 s and 123 s; the predicted file time is 344/288 s against 316/316 balanced. `scripts/ci/shards.mjs`'s `SHARD_JOB` matches only `components-N`, and `component-durations.json` holds only component files.

**Build.** Widen `SHARD_JOB` (or add a second pattern) to the `unit-N` jobs, refresh the durations table from unit runs too (median of several, as slice 15 made it), and have the unit shards use the sequencer the components shards use. Component shards' balance stays as it is.

**Acceptance criteria.**

- [ ] Unit test in `scripts/ci/shards.test.mjs`: unit jobs are read for durations and unit files split by time.
- [ ] The hand-off gives each unit shard's test-step time before and after, with run links.
- [ ] `risa check --quick "slice hand-off"` passes.

**Blocks:** none. **Blocked by:** slice 18.
