# Plan: Fixes (bug)

Small bug fixes: wrong behaviour or data. There is no PRD: this plan is the whole spec, and its orchestrator appends one slice per waiting item. Rules: [`plans/fixes-rules.md`](fixes-rules.md). Topic `fixes-bug`.

## Status

**From the user:**

- 2026-11-28 (relayed by the backlog session, ask a471, fixes-bug idle): "Close it out"
- 2026-11-29 (in this session): "I approve slice 118 (B-346), ask a591: edit apps/web/app/.server/deployEnv.ts, packages/notifications/src/config.ts, their two test files and the comment in routes/web/route.ts, then run prettier and those two test files. Answer a591 with option 1. Make the edits in this session, not in an agent. If one is denied again, stop and show me what was denied."
- 2026-11-29 (ask a610, slice 135, B-1201): "Yes, the orchestrator edits in its own session: that file and the two test files (groupDelete.int.test.ts, outbox.int.test.ts), then prettier, those tests and the slice check; stop and show any further denial" (that file: `packages/data/src/services/careGroupService.ts`)
- 2026-11-29 (relayed by the backlog session): "just move them to fixes-bug" and "and tell it to pick them up" (them: B-1206, B-1197)
- 2026-11-29 (relayed, B-1206): "In a browser (not installed PWA), the sign in page needs the marketing header." Which pages: "All signed-out account pages (Recommended)" (sign-in, reset password, verify email, invite and join links)
- 2026-11-29 (relayed, cancelling B-1208): "cancel that. it is fine. The menu is fast and the Join the waitlist is really the CTA on marketing"
- 2026-11-29 (relayed, B-1209; putting it in fixes-bug is the backlog session's reading): "The hamburger menu DOES need some motion, though"
- 2026-11-29 (relayed, about B-1209): "that is not a blocker to staging deploy"
- 2026-11-29 (relayed, about a hotfix for these two, since withdrawn): "in runthrough mode so it doesn't wait on me with questions"

**Landing mode: run everything through** (started run-through; land each green wave, clean up, ask only real questions via `pnpm prd ask`).

**History:** earlier hand-offs and landed waves' rows are in [`plans/fixes-bug-history.md`](fixes-bug-history.md) (`pnpm prd status-trim`).

- Gotchas: after a dev sync that changes `powersync/sync-config.yaml`, restart the stack's PowerSync (`docker restart caretook-loop3-powersync-1`) before the browser checks; this Status table's columns must stay exactly Slice | Item | State | Merge (`fixes-plans.test.mjs`); agent shells need `export PATH="$HOME/.nvm/versions/node/v24.22.3/bin:$PATH"`; fresh stacks may need a PowerSync restart before sign-in/first-sync pass.

| Slice | Item   | State            | Merge |
| ----- | ------ | ---------------- | ----- |
| 147   | B-1227 | in flight (opus) |       |

**Wave 55 landed** (2026-11-29): PR #490 (dev 8e3878d6c), Codex out of credits (--no-review), CI components green on 766fb3fc (run 46353538947). Browser checks by name: roundtrip, app-shell pass; the rest of the lean set not run. To-test `2026-11-29-2337-fixes-bug.md`. Merged: 141 B-1215 (cfa8cdba0), 142 B-1218 (84a23c32e). No doc fold (docs at budget). Report filed. Slice worktrees removed.

**Wave 56 landed** (2026-11-30): PR #492 (dev c6d37614c), Codex out of credits (--no-review), CI components green on d6f33ce9 (run 46355737339; the quarantined print.browser.test.tsx test passed); unsynced tip (4 unrelated dev commits; merge typechecked). Browser checks by name: roundtrip passes; the rest of the lean set not run (`--changed` named none). To-test `2026-11-30-0001-fixes-bug.md`. Merged: 144 B-1220 (19e179f8a). "Opened already deleted" is a 404 in the loader, so the notice shows only for a delete while the page is open. No doc fold (nothing lasting). Report filed (a628). Slice worktree removed.

**Wave 57 landed** (2026-11-30): PR #496 (dev a8cc4dfc8), Codex out of credits (--no-review), CI components green on ec77cd47 (run 46358648070; the quarantined print.browser.test.tsx test passed); unsynced tip (7 unrelated dev commits; merge typechecked). Browser checks by name: ui, roundtrip pass; the rest of the lean set not run. To-test `2026-11-30-0027-fixes-bug.md`. Merged: 145 B-1223 (a0b3ef739): `useLostFocus` in `Notice.tsx`. Docs folded (ui-kit). Not tried with a screen reader or seen by eye. Known gap: on the entry page, if the live row drops about 3 frames before `removeEntry` answers, focus may touch the notice before the page leaves (`EntryPageHeader`). Report filed. Slice worktree removed.

**Wave 58 landed** (2026-11-30): PR #498 (dev 2b2d8f1f6), Codex out of credits (--no-review), CI components green on 74fda42b (run 46361574860), after a forced dev sync (migration 0062; datastore reset here). Browser checks by name: sign-in, invites pass (before the sync); the rest of the lean set not run. To-test `2026-11-30-0051-fixes-bug.md`. Merged: 146 B-1222 (c7b531b22). Docs folded (auth). A real link with two-factor on was not tried. Native: a stored bearer token would keep the old session and bounce the code step (check when Capacitor adds token storage). Report filed. Slice worktree removed.

**Wave 59:** slice 147 (B-1227), started 2026-11-30. No dev sync was needed at its start. Once it lands: clear the verify-email path from the row's hot files and message fixes-nit's orchestrator (its B-1158 waits on both).

`slice/fixes-bug/131` holds only reverted commits: deleting it is the user's word.

**Held:** B-750, B-752 (ci-flakes); B-1046 open for report 2. A denied agent edit goes to the user, never to another agent or route. `risa browser` takes one check per call; `risa serve fixes-bug --restart` needs the name.

## Wave 1

Each item's backlog notes (`pnpm backlog show B-<n>`) carry the reviewer's file references; they came from a reading, so **first confirm the bug with a failing test**. If it doesn't reproduce, say so in the hand-off with the test that shows it, and change no app code.

### Slice 1: a deleted provider no longer stops a repeating series (B-310)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/appointments.md, docs/domain/providers.md · Tests: integration

Deleting a provider that a repeating appointment series names makes every top-up roll back with `providerNotFound` (`appointmentSeriesService.ts` links every `series.providerIds` to each new visit; `entryProviderService.ts` refuses a soft-deleted provider).

- Top-ups skip soft-deleted providers when linking a new visit; the series keeps topping up.
- Integration test: a series naming a provider that is then deleted still tops up, and the new visit links only the live providers.

### Slice 2: server note text catches up with the last updates (B-312)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/live-notes.md, docs/domain/sync.md · Tests: integration

Compaction runs only inside an upload that adds an update (20 pending or 60 s), so a note typed in under about 20 s keeps server `text` `''`; the connector's `list_timeline`/`upcoming` and search read only `text`.

- Readers of a note's text on the server get the current text when updates are pending (fall back to the merged current text, or compact on read), without changing the sync upload path (`packages/api/src/sync.ts` is another topic's hot file: leave it alone).
- Integration test: a note with a few pending updates and no compaction yet reads back its full text through the service the connector and search use.

### Slice 3: auth screens show the offline message instead of crashing (B-314)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/auth.md, docs/domain/components.md · Tests: component

Sign-in, reset-password and verify-email call `authClient` unwrapped, so offline they crash to the root error page; `requestFailure`'s offline branch (`lib/auth/authMessages.ts`) is unreachable. The invite and join routes already catch the `TypeError`: follow them.

- Each of the three screens catches a network failure and shows the offline message in place.
- Component tests: for each screen, a rejected `fetch` (`TypeError`) shows the offline message and no error boundary.

### Slice 4: a removed member's open screen loses access cleanly (B-315)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/app-shell.md, docs/domain/care-groups.md · Tests: component

`GroupProvider` (`lib/app-shell/group.tsx`) falls back to the first-loaded membership when the live row disappears, not the last row as its comment says, so write controls can come back.

- Keep the last-seen membership row while it's present; when it goes away (removed from the group), navigate to `/app` with a short "you no longer have access to that group" notice.
- Component test: a membership whose role is lowered then removed never shows the original role's write controls, and the removal lands on `/app` with the notice.

### Slice 5: another user's local leftovers are wiped at sign-in (B-317)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/auth.md, docs/domain/sync.md · Tests: unit

`lib/sync/client.ts` clears SQLite only on an owner mismatch; the forget list in `lib/auth/session.ts` (typed lines, recent searches, settings in `localStorage`) runs only at sign-out.

- On an owner mismatch, also run the forget list, so a different user signing in on the device sees none of the previous user's keys.
- Unit test: with a previous owner's keys in `localStorage`, an owner mismatch removes them; the same owner keeps them.

### Slice 6: safeRedirect refuses control characters (B-320)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/auth.md · Tests: unit

`lib/core/redirect.ts` accepts `'/\t/evil.com'` (and CR/LF), which browsers resolve to another site; verify-email's `<Link to={next}>` renders it.

- `safeRedirect` rejects any ASCII control character (and backslash, if not already), or resolves against a fixed origin and checks the origin stays the same.
- Unit tests: tab, CR, LF and backslash variants fall back to the default; ordinary in-app paths with queries and hashes pass.

### Slice 7: a refused delete tells the user (B-321)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/timeline.md, docs/domain/components.md · Tests: component

`UpcomingList` voids `removeEntry`, and `useEntryRemoval` never reads `remover.data`, so a refused delete (no permission, already gone) says nothing.

- A refused delete shows the error message the app uses elsewhere for a refused write, on the Planner and wherever `useEntryRemoval` is used.
- Component test: a delete the remover refuses shows the message and leaves the entry listed.

### Slice 8: the Planner lists mixed-zone entries in time order (B-322)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/appointments.md · Tests: unit

`lib/appointments/upcoming.ts` sorts by the entry's zone but groups by the viewer's, so entries in different zones can list out of order.

- Sort and group by the same instant/zone, so each day's items are in true time order in the viewer's zone.
- Unit test: two entries in different zones whose local wall times disagree with their instants list in instant order under the right viewer-zone day.

### Slice 9: a failed local note update keeps the typing (B-323)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/live-notes.md · Tests: unit

`lib/live-notes/notes.sync.ts` clears pending updates before the `note_update` insert, and its catch only logs, so a failed insert loses the rest of the session's typing.

- Clear pending only after the insert succeeds; on failure keep (requeue) the updates so the next flush retries them, without duplicating any that did go in.
- Unit test: a first insert that throws, then one that succeeds, writes every update exactly once.

### Slice 10: long-interval repeating todos keep going (B-385)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/todos.md · Tests: unit

`nextDueDay` (`packages/data/src/db/schema/appointments/todoRepeat.ts`) uses `nextVisits`' ~5-year horizon, so a valid rule like `FREQ=MONTHLY;INTERVAL=99` (the repeat sheet allows 99) reads as ended.

- `nextDueDay` finds the rule's next occurrence however far off (search with no horizon, `rrule.after`, bounded only by the rule's own end), so the chain continues.
- Unit test: `FREQ=MONTHLY;INTERVAL=99` and `FREQ=YEARLY;INTERVAL=99` give the right next day; a rule with `UNTIL`/`COUNT` still ends.

### Slice 11: a successor moved back onto its source's day doesn't end the chain (B-386)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/todos.md, docs/domain/sync.md · Tests: unit, integration

Blocked by slice 10 (same files). A successor moved back onto its source's day and ticked gets `nextTodoId(repeatId, that next day)` equal to its own id, so `insertNext` (server, `todoService.ts`) and the device's `planNext` (`lib/todos/todos.sync.ts`) see the row as the existing next and the chain silently ends.

- When the computed next id is taken by the source itself or a done occurrence, both sides move on to the following occurrence (or another deterministic id the two sides agree on), so device and server still write the same row.
- Unit test for the pure part; integration test (`todoRepeat.int.test.ts`): the moved-back-and-ticked successor gets a new open successor.

### Slice 12: "last Friday" monthly todos keep their ordinal through the Repeat sheet (B-393)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/todos.md · Tests: unit

Reopening Repeat on a "last Friday" monthly todo whose occurrence falls on a 4th Friday and pressing Done turns `BYDAY=-1FR` into `4FR` (`todoFormData` `initialRepeat` → `choiceOfRule`). B-234 (quick-fixes, now in dev) changed `choiceOfRule`/`choiceRule` (`lib/appointments/repeatChoice.ts`) to keep the ordinal and may have fixed this already.

- Confirm with a todo-side test through `todoFormData`; fix the path if it still drops the ordinal.
- Unit test: `BYDAY=-1FR` on a 4th-Friday occurrence round-trips unchanged through `initialRepeat` and back to a rule.

## Wave 2

As in wave 1: the items' backlog notes (`pnpm backlog show B-<n>`) carry the file references from a reading, so **first confirm the bug with a failing test**. If it doesn't reproduce, say so in the hand-off with the test that shows it, and change no app code.

### Slice 13: the header follows an easy-mode setting changed on another device (B-318)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/app-shell.md, docs/domain/components.md · Tests: component

`routes/app/layout/useEasyFrame.ts` passes `cachedSettings(userId).easyMode` to `useEasyMode` once per render with no subscription, so a setting changed on another device (and synced or refetched into the cache) leaves the header in the old mode until the next navigation. The timeline reads the same input: check whether it has the same gap and fix both through one shared subscription.

- The header (and the timeline, if affected) re-renders when the cached settings change: subscribe to the settings cache (a `useSyncExternalStore` over the store `me.ts` already writes, or the existing change signal if there is one), not a poll.
- Component test: with the header rendered, a settings cache update that flips `easyMode` changes the header without a navigation.

### Slice 14: an offline Undo never deletes a successor another member changed (B-382)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/todos.md, docs/domain/sync.md · Tests: unit, integration

Undoing a tick on a repeating todo offline queues a plain `removeTodo` for the next occurrence (`lib/todos/todos.sync.ts`, around the reopen/undo path), and the upload applies it unconditionally, deleting a successor another member edited or completed meanwhile, although `todoService.reopen` on the server keeps an edited successor.

- An Undo's delete of the successor is told apart from an explicit delete (its own op or a flag on the upload), and the server applies it only when the successor is untouched (the same test `todoService.reopen` uses); an explicit delete is unchanged. Keep the upload switch edit additive (a shared registry).
- Integration test: an offline Undo uploaded after another member edited (and, separately, completed) the successor leaves it in place; one uploaded on an untouched successor still removes it.

### Slice 15: Easy search sheets show the row as it is now (B-469)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/search.md, docs/domain/components.md · Tests: component

`routes/app/groups/search/SearchResults.tsx` keeps the whole tapped item in `useState` (`opened`), so `EasyResultSheet` shows the values from the tap and misses edits or deletes (provider, medication, condition) that sync in while it's open.

- Keep only `{ type, id }` as the opened state and read the row from the refreshed search data (or a live query); when the row is gone, close the sheet or say it's gone.
- Component test: a synced edit while the sheet is open shows the new value; a synced delete closes it or shows the gone state.

### Slice 16: an Easy helper can't clear a writer's cancel or reschedule (B-470)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/timeline.md, docs/domain/care-groups.md, docs/domain/data-layer.md · Tests: unit, integration

`timelineEntryService.update`'s `refuseLoggerOnly` calls `canLogEntry` (`packages/data/src/db/schema/timeline/entryRules.ts`), which only checks that the setup fields are null, so an Easy helper sending `{ cancelledAt: null, cancelReason: null, rescheduledTo: null }` on their own event undoes a writer's cancellation or reschedule (update API and sync upload alike).

- On update, a logger-only role may not change any setup field from its existing value (clearing included); setting them stays refused as now. Create is unchanged.
- Unit test for the rule; integration test: the helper's update clearing a cancelled event's fields is refused through the service and through an upload, and an ordinary edit (title, body) still passes.

### Slice 17: an old queued simpleMode settings change upgrades instead of retrying forever (B-472, B-482)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/app-shell.md · Tests: unit

`lib/app-shell/me.ts` `readPending` returns the stored `caretook:settings-pending:<user>` payload as is; a change queued offline before the easy rename still has `simpleMode`, which `me.updatePreferences`' strict schema rejects and `clearPending` no longer removes, so it's resent forever and later queued changes merged into it (units, layout) are refused too.

- `readPending` maps a legacy `simpleMode` to `easyMode` (the same value conversion the rename used, e.g. `simple`→`easy`; drop values with no equivalent) and drops the old key before anything is sent or merged; the rewritten pending is stored back.
- Unit test: a pending payload with `simpleMode` plus another field sends the mapped `easyMode` and the other field, and is cleared after a successful send.

## Wave 3

As before: the item's backlog note (`pnpm backlog show B-<n>`) carries the file references, so **first confirm the bug with a failing test**. If it doesn't reproduce, say so in the hand-off with the test that shows it, and change no app code.

### Slice 18: a viewer's Undo delete is refused, not reported as applied (B-510)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/todos.md, docs/domain/care-groups.md · Tests: unit, integration

`packages/data/src/services/todoService.ts` `removeUndoneNext` (the flagged Undo delete of a repeating todo's successor, from wave 2's B-382) returns `'applied'` on its `!before?.repeatRule` early return before it checks `canCompleteTodo`, so a viewer's flagged delete reads as applied although nothing changes.

- Check the role first: a role that can't complete todos gets the same refusal as any other refused todo write, whatever the row's state; the untouched-successor logic is unchanged for roles that may.
- Test (integration where the service runs against the test database): a viewer's flagged Undo delete is refused, on a repeating and a non-repeating todo; a member's still applies as before.

## Wave 4

As before: the item's backlog notes (`pnpm backlog show B-<n>`) carry the file references, so **first confirm the bug with a failing test**. If it doesn't reproduce, say so in the hand-off with the test that shows it, and change no app code. Running topics hold `packages/data/src/services/timelineEntryService.ts`, `packages/data/src/services/assistantActionService.ts`, `apps/web/app/routes/app/groups/timeline/` and `apps/web/app/lib/app-shell/me.ts`: no slice here edits them.

### Slice 19: a failed todo Done or Undo tells the user (B-527)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/todos.md, docs/domain/components.md · Tests: component

`TodoUndoStatus.undo` and `useTodoTick`'s `run` void their writes with no catch, so a write that throws is an unhandled rejection and the user sees nothing.

- Catch both writes and show the message the app uses for a refused or failed write. Keep the change inside `components/todos/`, so callers (`EasyTodos` in the timeline folder among them) need no edit.
- Component test: a Done and an Undo whose write throws show the message, raise no unhandled rejection, and leave the todo in its true state.

### Slice 20: quick entry stops reading measurements as dates (B-578)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/assistant.md · Tests: unit

`quickEntryTime.ts` reads slash numbers such as `bp 12/8` and `pain 5/5` as dates. Fractions directly before a medication are already amounts (e4fde503).

- A slash number that follows a measurement word (blood pressure, pain and the other vitals and scales quick entry knows) is not a date. A real date (`appt 12/8`, `on 12/8`) still reads as one.
- Unit tests: `bp 12/8` and `pain 5/5` get no date; `gave 1/6 tylenol` stays an amount; `appt 12/8` keeps its date.

### Slice 21: a fraction after the medication is the amount (B-591)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/assistant.md, docs/domain/medications.md · Tests: unit

Blocked by slice 20 (same files). `isFractionAmount` (`quickEntry.ts`) only looks forward for the medication, so with a usual dose of 2 tablets, `gave tylenol 3/8` logs 2 tablets on March 8, while `gave 3/8 tylenol` logs 3/8 tablet now.

- On a dose line, a proper fraction with the same denominators directly after the medication is the amount, and the line gets no date.
- Unit tests: `gave tylenol 3/8` gives 3/8 tablet now; a dose line with a clear date word (`gave tylenol on 3/8`) keeps the date and the usual dose.

### Slice 22: "she sat" is not Saturday (B-580)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/assistant.md · Tests: unit

Blocked by slice 21 (same files). The end-of-line rule dates a line ending in `sat` to Saturday, so `she sat` gets a date. The item also notes that `dr lee the 2nd at the clinic` gets no date.

- A trailing `sat` used as a verb (after a pronoun or a person's name) is not a day; `appt sat` and `on sat` still are. Fix the `the 2nd` case if it is the same rule; otherwise say so in the hand-off.
- Unit tests: `she sat` has no date; `appt sat` and `on sat` keep Saturday.

### Slice 23: "in the morning" ahead stays a todo (B-581)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/assistant.md, docs/domain/todos.md · Tests: unit

Blocked by slice 22 (same files). With no day said, the usual hour reads back to yesterday, so `call the pharmacy in the morning` becomes a 7:00 note instead of a todo. `at 12 this morning` resolves to midnight with no test row.

- A line that asks for something to be done, with a part of day and no day said, is a todo for the next such time. A line reporting what happened (`slept badly in the morning`) stays a note.
- Unit tests: both of those lines, plus a row that pins what `at 12 this morning` resolves to.

### Slice 24: Assistants labels follow a read-only change (B-599)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/connectors.md, docs/domain/components.md · Tests: component

On `routes/app/groups/settings/assistants/route.tsx` the toggle and status follow by sync, but row labels come from `connector.listForGroup` and refresh only on the next load, so they go stale when another owner flips read only.

- Row labels follow the synced value while the page is open, by deriving them from it or refetching when it changes.
- Component test: a synced read-only change updates the connection labels with no navigation.

### Slice 25: Back after a failed sheet save still asks (B-601)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/ui-kit.md, docs/domain/components.md · Tests: component

`components/ui/useSheetChanges.ts`: submit sets `leaving.current` and only a later pointer, key, input or change clears it, so Back right after a failed save skips the discard prompt and loses the edits.

- The bypass holds only for a successful save.
- Component test: Back after a refused save prompts and keeps the edits; Back after a successful save closes with no prompt.

### Slice 26: the discard prompt fires only for the user's own changes (B-602)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/ui-kit.md, docs/domain/components.md, docs/domain/sync.md · Tests: component

Blocked by slice 25 (same files). In `useSheetChanges` and `useSheetExit`: a sync after the first touch reads as a change, a record deleted elsewhere can prompt, Back with an unguarded sheet on top of a changed one doesn't ask, and under reduced motion the discarded flag may not reset on a sheet that stays mounted (read from the code, not reproduced).

- Confirm each of the four with a test and fix those that reproduce; name any that doesn't in the hand-off.
- Component tests: one per confirmed case.

### Slice 27: PageUp and PageDown on the hour cross AM/PM (B-605)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/ui-kit.md · Tests: component

`components/ui/date/DateTimeField.tsx`: the arrow keys were fixed in B-585, but PageUp and PageDown on the hour still wrap inside AM/PM, so 11 AM can page to 12 AM.

- PageUp and PageDown move the hour the way the arrow keys now do, crossing AM/PM correctly.
- Component test: paging across 11 AM to 12 PM and 11 PM to 12 AM, in both directions, gives the right time.

## Wave 5

As before: the item's backlog notes (`pnpm backlog show B-<n>`) carry the file references, so **first confirm the bug with a failing test**. If it doesn't reproduce, say so in the hand-off with the test that shows it, and change no app code. Running topics hold `packages/data/src/services/timelineEntryService.ts`, `packages/data/src/services/assistantActionService.ts`, `apps/web/app/routes/app/groups/timeline/`, `apps/web/app/lib/app-shell/me.ts` and `packages/data/src/db/schema/app-shell/userPreferences.ts`: no slice here edits them.

### Slice 28: two simultaneous preference saves both count (B-628)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/app-shell.md, docs/domain/data-layer.md · Tests: integration

`updatePreferences` (`packages/api/src/app-shell/me.ts`) reads the row and then writes it with no lock, so of two simultaneous requests changing different fields, one can be lost (a setup card dismissal, for one).

- Two simultaneous saves of different preferences both persist: make the read and write atomic (a transaction with a row lock, or a single atomic update), including when the user has no row yet. No migration, and no edit to `userPreferences.ts`; if the fix can't be done without one, stop and say so in the hand-off.
- Integration test: concurrent saves of different fields, on an existing row and on a first save, keep both changes.

### Slice 29: a fraction after a medication reads right in the odd cases (B-632)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/assistant.md, docs/domain/medications.md · Tests: unit

`quickEntry.ts`'s fraction rule (from B-591): an opening `no` counts as negating the dose, `take` counts as given, and a fraction equal to the medication's strength is read as a tablet fraction.

- `no pain gave tylenol 3/8`: the `no` belongs to the pain, so the fraction is the amount, with no date.
- `need to take tylenol 3/8`: not a report of a dose, so it keeps its date.
- `gave lorazepam 1/2` with a 0.5 mg strength: the fraction is the strength, so the usual dose, with no date.
- `gave tylenol 3/8 at 9pm` stays 3/8 tablet today at 9pm: pin it.
- Unit tests: one row for each line above.

### Slice 30: an ordinal before "at a place" is a day (B-634)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/assistant.md · Tests: unit

Blocked by slice 29 (same files). `ordinalIsADay` (`quickEntryTime.ts`) doesn't read `dr lee the 2nd at the clinic` as a date.

- An ordinal day followed by `at <place>` is a day; `at <time>` keeps working as it does now. An ordinal that isn't a day (`the 2nd dose`, `2nd floor`) stays undated.
- Unit tests: those lines.

### Slice 31: requests with a part of day stay todos (B-635)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/assistant.md, docs/domain/todos.md · Tests: unit

Blocked by slice 30 (same files). The request rule from B-581 misreads `check bp 120/80 in the morning` (a note dated now, with a todo as the alternative) and `ask about pain in the morning` (a symptom first).

- Both lines read as a todo for the next morning first. A report (`bp 120/80 in the morning`, `pain in the morning`) stays as it is.
- Unchanged: `call dr lee in the morning` stays an event first, like `call dr lee tomorrow`. Request detection stays a word list; don't replace it.
- Unit tests: each line above.

## Wave 6

As before: the item's backlog notes (`pnpm backlog show B-<n>`) carry the file references, so **first confirm the bug with a failing test**. If it doesn't reproduce, say so in the hand-off with the test that shows it, and change no app code. Running topics hold `packages/data/src/services/timelineEntryService.ts`, `packages/data/src/services/assistantActionService.ts`, `apps/web/app/lib/assistant/quickEntry.sync.ts` and `apps/web/app/routes/app/groups/timeline/`: no slice here edits them. All three slices share the quick-entry files in `packages/data/src/db/schema/assistant/`, so they run one after another.

### Slice 32: a counted ordinal before a place stays undated (B-644)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/assistant.md · Tests: unit

`ordinalIsADay` (`quickEntryTime.ts`) skips only `the` before the ordinal, so `a` hides `gave`, and `COUNTED_AFTER` lacks `received`.

- `gave a 2nd at the clinic` and `received the 2nd at the clinic` get no day, so they log now.
- `dr lee the 2nd at the clinic` stays a day. `the 2nd dose` and `2nd floor` stay undated.
- Unit tests: one row for each line above.

### Slice 33: a request with a day leads with the todo (B-643)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/assistant.md, docs/domain/todos.md · Tests: unit

Blocked by slice 32 (same files). The cause isn't traced yet. `check bp 120/80 tomorrow` and `ask about pain tomorrow morning` lead with a vital or symptom dated ahead, and the second's todo has no due time.

- Both lines read as a todo first, due that day; `tomorrow morning` also carries the morning's due time.
- A report stays as it is (`bp 120/80 tomorrow`, `pain tomorrow morning`). Request detection stays a word list; don't replace it.
- Unit tests: one row for each line above.

### Slice 34: a fraction with "mg" at the medication's strength is the usual dose (B-641)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/assistant.md, docs/domain/medications.md · Tests: unit

Blocked by slice 33 (same files). `gave lorazepam 1/2 mg` at a 0.5 mg strength may not record the usual dose; the amount it records was never confirmed, so this one may not reproduce.

- If it's wrong: the line records the usual dose, with no date. `gave lorazepam 1/2` keeps working as it does now.
- Unit test: that line at a 0.5 mg strength, kept whichever way the confirmation goes.

## Wave 7

As before: the item's backlog notes (`pnpm backlog show B-<n>`) carry the file references, so **first confirm the bug with a failing test**. If it doesn't reproduce, say so in the hand-off with the test that shows it, and change no app code. Running topics hold `packages/data/src/services/timelineEntryService.ts`, `packages/data/src/services/assistantActionService.ts`, `apps/web/app/components/quick-entry/` and `apps/web/app/routes/app/groups/timeline/`: no slice here edits them. All three slices share the quick-entry files in `packages/data/src/db/schema/assistant/`, so they run one after another.

### Slice 35: a bare fraction at the strength doesn't overstate the dose (B-648)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/assistant.md, docs/domain/medications.md · Tests: unit

`gave lorazepam 1/2` at a 0.5 mg strength takes the usual dose whatever it is, so a usual `2 tablets` records 2 tablets. Slice 34 fixed the same case for `1/2 mg`; use its rule.

- With a usual `2 tablets`, the line keeps the typed amount and has no date.
- With a usual dose of one unit or the same measure (`1 tablet`, `0.5 mg`), the line still records the usual dose.
- Unit tests: one row for each line above.

### Slice 36: a request with a later day is a todo with its part of day (B-647)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/assistant.md, docs/domain/todos.md · Tests: unit

Blocked by slice 35 (same files). The part of day is read only after `tomorrow`, and a bare weekday reads back.

- `pick up walker next friday morning` is a todo due that Friday with the morning's due time, and `morning` leaves the title.
- `check bp 120/80 friday` leads with a todo due the coming Friday.
- A report stays as it is: `bp 120/80 friday` still reads back to the last Friday.
- `call dr lee tomorrow morning` stays an event first at 08:00; pin it.
- Unit tests: one row for each line above.

### Slice 37: a counted ordinal with no place stays undated (B-646)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/assistant.md · Tests: unit

Blocked by slice 36 (same files). An ordinal at the line's end returns early as a day, and with no verb before the article nothing marks it as a count.

- `gave a 2nd` and `a 2nd at the clinic` get no day, so they log now.
- `dr lee the 2nd` and `dr lee the 2nd at the clinic` stay a day.
- Unit tests: one row for each line above.

## Wave 8

As before: the item's backlog notes (`pnpm backlog show B-<n>`) carry the file references, so **first confirm the bug with a failing test**. If it doesn't reproduce, say so in the hand-off with the test that shows it, and change no app code. Running topics hold `packages/data/src/services/timelineEntryService.ts`, `packages/data/src/services/assistantActionService.ts`, `apps/web/app/components/quick-entry/` and `apps/web/app/routes/app/groups/timeline/`: no slice here edits them. Both slices share the quick-entry files in `packages/data/src/db/schema/assistant/`, so they run one after the other.

### Slice 38: a decimal at the strength doesn't overstate the dose (B-651)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/assistant.md, docs/domain/medications.md · Tests: unit

`gave lorazepam 0.5` at a 0.5 mg strength takes the usual dose whatever it is, so a usual `2 tablets` records 2 tablets. Slice 35 fixed the same case for a bare fraction (`amountAtStrength` in `quickEntry.ts`); use its rule.

- With a usual `2 tablets`, the line keeps the typed amount and has no date.
- With a usual dose of one unit or the same measure (`1 tablet`, `0.5 mg`), the line still records the usual dose.
- Unit tests: one row for each line above.

### Slice 39: a counted ordinal before a clock time stays undated (B-652)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/assistant.md · Tests: unit

Blocked by slice 38 (same files). In `ordinalIsADay` (`quickEntryTime.ts`), a clock time after the ordinal marks a day before the counted-word check runs.

- `gave the 2nd at 2pm` gets no day of the month.
- `a 2nd at 2pm` stays undated.
- `dr lee the 2nd at 2pm` stays the 2nd at 2pm.
- Unit tests: one row for each line above.

## Wave 9

As before: the item's backlog notes (`pnpm backlog show B-<n>`) carry the file references, so **first confirm the bug with a failing test**. If it doesn't reproduce, say so in the hand-off with the test that shows it, and change no app code. Running topics hold `packages/data/src/services/timelineEntryService.ts`, `packages/data/src/services/assistantActionService.ts`, `apps/web/app/components/quick-entry/` and `apps/web/app/routes/app/groups/timeline/`: no slice here edits them.

### Slice 40: a counted ordinal before a part of day stays undated (B-655)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/assistant.md · Tests: unit

In `ordinalIsADay` (`quickEntryTime.ts`), the part-of-day branches may run without the counted-word check that slice 39 added for a clock time. This was read from the code and not run.

- `gave the 2nd at night` and `gave the 2nd in the morning` get no day of the month.
- `a 2nd in the morning` stays undated.
- `dr lee the 2nd in the morning` and `dr lee the 2nd at night` stay on the 2nd.
- Unit tests: one row for each line above.

## Wave 10

As before: the item's backlog notes (`pnpm backlog show B-<n>`) carry the file references, so **first confirm the bug with a failing test**. If it doesn't reproduce, say so in the hand-off with the test that shows it, and change no app code. dose-accuracy holds `packages/data/src/services/timelineEntryService.ts` and `assistantActionService.ts`: no slice here edits them. ui-kit-5 changed `Menu`: it always applies a `buttonClass` look, and its `className` is outer classes only.

### Slice 41: consecutive day headers never repeat a care period day (B-620)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/care-periods.md, docs/domain/timeline.md · Tests: unit, component

`DayHeader` splits days in the viewer's zone (`dayKey`), but `DayPeriod` counts `periodDay` in the recipient's zone from a moment (now for Today, the newest row for a past day). Just after midnight Eastern with a Los Angeles recipient, Today and Yesterday both read `At home · day 6`. The user approved this fix: a day header counts from its own date.

- A day header's number is the period's start date in the recipient's zone to the header's `dayKey`, plus 1, minimum 1, so consecutive headers always differ by one.
- The period's page, the periods list and other "current" lines keep `periodDay` in the recipient's zone. Today's header reading one day ahead of them for a few hours around midnight is accepted.
- Check which period a header shows (`periodAt`) for the same offset. Fix it only if a test shows the wrong period; otherwise say what you found in the hand-off.
- Unit tests: the new day count, with the viewer and recipient in different zones, on both sides of midnight, and on the period's first day (never below 1).
- Component test: Today and Yesterday headers show consecutive numbers in the reported case.

### Slice 42: Back asks again after a refused action outside the form (B-631)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/ui-kit.md · Tests: component

`useSheetChanges` ends its no-prompt bypass only for errors inside the submitted form. `PassLogForm` shows a refused Add a medication outside that small form, and the confirm path of a refused delete keeps the bypass, so Back can then lose the edits without asking. This was read from the code and not run.

- After a refused Add a medication in the pass log, Back with unsaved edits asks before discarding.
- After a refused delete from its confirm, Back with unsaved edits asks before discarding.
- A successful save, add or delete still leaves without a prompt.
- The 300 ms window in the item's second note is out of scope unless the tests above need it: name anything you find there in the hand-off.
- Component tests: one for each line above, beside `sheetGuard.browser.test.tsx`.

## Wave 11

As before: the item's backlog notes (`pnpm backlog show B-<n>`) carry the file references, so **first confirm the bug with a failing test**. If it doesn't reproduce, say so in the hand-off with the test that shows it, and change no app code. Running topics hold `packages/data/src/services/timelineEntryService.ts`, `packages/data/src/services/assistantActionService.ts`, `apps/web/app/routes/app/groups/planner/`, `timeline/TimelineEntryRow.tsx`, `timeline/PassLogItem.tsx`, `timeline/TimelineFilters.tsx`, `apps/web/app/lib/sync/schema.ts` and `packages/data/src/errors/constants.ts`: no slice here edits them. If a fix can't avoid one, stop and say so in the hand-off.

### Slice 43: a header before a period's first day shows no day number (B-656)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/care-periods.md, docs/domain/timeline.md · Tests: unit, component

With the recipient in New York, a viewer in Los Angeles and a period starting 00:30 Eastern, the viewer's header for the date before the start and the header for the start date both read day 1, because `periodDayOn` has a minimum of 1.

- A header whose `dayKey` is before the period's start date in the recipient's zone shows the period without a day number. The start date stays day 1.
- Other uses of the day count keep their current text.
- Unit tests: the count on the date before the start, on the start date and on the day after.
- Component test: the reported case shows no number on the earlier header and day 1 on the start date.

### Slice 44: Back asks after a successful add that keeps the sheet open (B-657)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/ui-kit.md · Tests: component

The add's submit keeps `useSheetChanges`' no-prompt bypass though the sheet stays open, so Back loses unsaved dose edits.

- After a successful Add a medication in the pass log with unsaved dose edits, the sheet stays open and Back asks before discarding.
- A save that closes the sheet still leaves without a prompt.
- A second refusal with the same text is still announced in `PassLogForm`. Name any other sheet with a side action that needs the same remount in the hand-off, and don't change it.
- Component tests: one for each line above, beside `sheetGuard.browser.test.tsx`.

### Slice 45: a consent records the wording the member saw (B-659)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/calendars.md, docs/domain/api.md · Tests: unit, integration, component

`update({ detailsConsent: true })` stamps the server's current `DETAILS_CONSENT_VERSION`, so a consent queued offline before a wording bump records a version the member never saw.

- Turning consent on sends the version the device displayed, in the request and in the persisted pending change.
- The server records consent only when that version is the current one. An outdated or missing version records nothing and returns a typed error from `errors/calendars.ts`.
- A pending change with an outdated or missing version, including one saved before this fix, is dropped on replay. The member sees the current wording and can agree again, and details stay off until then.
- Turning consent off needs no version and always works.
- Integration tests: current, outdated and missing version, and turning off. Unit test: the replay. Component test: the refused replay leaves the switch off with the current wording shown.

### Slice 46: quick entry asks for the amount when a bare number is the strength (B-662)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/assistant.md · Tests: unit, component

The user decided: when a bare number matches the strength and the usual dose is more than one unit, the caretaker chooses the amount instead of a guess. `gave lisinopril 10` at 10 mg with a usual 2 tablets records 2 tablets today.

- That case records no dose until the caretaker chooses. Use the way quick entry already asks for a missing detail; if there is none, open the dose's form with the amount empty and name that in the hand-off.
- A usual dose of one unit still records directly (B-651), and every other row in the B-648 and B-651 tests keeps its result.
- Replace the test named `a whole number at the strength still names it: the usual dose (B-648)`.
- Unit tests: 10 at 10 mg with a usual 2 tablets, with a usual 1 tablet, and with no usual dose. Component test: the caretaker is asked and the chosen amount is what's recorded.

### Slice 47: signing up offers to save the password (B-666)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/auth.md, docs/domain/care-groups.md · Tests: component

The cause isn't confirmed. The suspects are the email field's `autoComplete="email"` and a fetch submit that swaps the step without a navigation. The join and invite sign-ups have the same shape.

- On both forms, the email field is `autoComplete="username"`, the password stays `new-password`, and both are in one `<form>` with a real submit button.
- After a successful sign-up, the page changes in a way password managers detect, using the router's navigation if the step swap can't. Don't change what the member sees next.
- Component tests: the field attributes on both forms and the step after success.
- An agent can't drive a real password manager. Say in the hand-off that this needs a hand test, and name the browser steps.

### Slice 48: a repeated day jump keeps its reset after a sheet opens (B-675)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/timeline.md · Tests: unit, component

In `useTimelineData.ts`, a repeat jump ignores the old paging only while its marker is present and never saves the reset. A sheet link replaces the location state, so the old `before` and `limit` return under the sheet.

- Accepting a new jump persists the reset bound, limit and marker.
- Jump to a day, load newer, jump to the same day again and open an entry's edit sheet: the window and scroll stay put.
- Unit or component test: that sequence. A first jump and plain paging keep their behaviour.

## Wave 12

As before: the item's backlog notes (`pnpm backlog show B-<n>`) carry the file references, so **first confirm the bug with a failing test**. If it doesn't reproduce, say so in the hand-off with the test that shows it, and change no app code. Stay out of `routes/app/groups/planner/` and member-avatars' other hot files (`pnpm backlog prd list`), and out of `vitest.config.ts` and `scripts/ci/` (test-gates-2).

**The zone slices (53–61)** each own one test file. Run it in both zones: `CARETOOK_TEST_ZONE=America/New_York TZ=America/New_York pnpm exec vitest run --project web:components <file>`, then the same with `America/Los_Angeles`. Find out why each failure happens before changing anything:

- **The test assumes Los Angeles:** make it state its zone or compute its expectation, without weakening what it asserts. Don't change the runner's zone or skip the test.
- **The app is wrong for a viewer in New York** (a wrong day, time or due state): fix the app in that slice if the fix is small and inside the slice's area, with the test proving it. Otherwise leave the test failing, file a `fixes-bug` item, and say so in the hand-off.

### Slice 49: two connector log_dose calls for one pass merge into one dose (B-615)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/connectors.md, docs/domain/medications.md · Tests: integration

`log_dose` in `packages/api/src/connectors/tools/writes.ts` always takes a random id, so two calls for one scheduled dose make two doses, while `give_pass` converges.

- A `log_dose` that resolves to one scheduled slot uses that slot's identity, as `give_pass` does; a repeat for that slot makes no second dose.
- A dose with no scheduled slot (as needed, or off schedule) keeps today's behaviour.
- Don't change the upsert's duplicate return or `mayRestoreDose` (slice 52 owns them).
- Integration test: two calls for one slot leave one dose; two as-needed doses stay two.

### Slice 50: an outdated calendar consent tells the member to reload (B-717)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/calendars.md · Tests: unit, component

A device on an older bundle sends its old consent version and gets `consentOutdated` on every try, while the message suggests agreeing again.

- On this error the settings screen says the wording has changed and offers a reload; agreeing again on the old bundle is no longer the suggested step.
- The server still refuses an old version and records nothing.
- Component test in `settings/calendar.browser.test.tsx`: the refusal shows the reload path.

### Slice 51: a skipped or refused dose doesn't ask for an amount (B-718)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/assistant.md · Tests: unit

In `quickEntry.ts`, the `asksAmount` branch ignores the inherited status, so a dose that wasn't given is blocked until an amount is chosen.

- `asksAmount` applies only to a given dose. `skipped lisinopril 10` and a refused dose record without choosing, and record no guessed amount.
- `gave lisinopril 10` at 10 mg with a usual 2 tablets still asks (B-662).
- Unit test in `quickEntry.test.ts`: given, skipped and refused.

### Slice 52: a retried upload can't bring back an undone dose (B-719)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/sync.md, docs/domain/medications.md · Tests: integration

A restore changes `created_by` and only duplicates are recorded in `dose_duplicate_upload`, so A's retried first upload, or B's restoring upload after a time edit, matches no record and restores a dose someone has since undone.

- A restore records the displaced author and the restoring upload, so a retry of either is recognised and leaves an undone dose undone.
- A genuine new log of that dose still works as it does today.
- If this needs a migration, keep it additive.
- Integration test: A's upload loses its response, B restores, someone deletes, A retries: the dose stays deleted. The same for B's retry after a time edit.

### Slice 53: join test passes in New York (B-706)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md · Tests: component

`apps/web/app/routes/account/join/join.browser.test.tsx`, 1 failure: the signUp payload differs. Follow _The zone slices_.

### Slice 54: staff new-group test passes in New York (B-707)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/admin.md · Tests: component

`apps/web/app/routes/admin/new-group/newGroup.browser.test.tsx`, 1 failure: the posted payload differs. Follow _The zone slices_.

### Slice 55: an event draft keeps its day in New York (B-708)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/appointments.md · Tests: component

`apps/web/app/routes/app/groups/entry/entryDraft.browser.test.tsx`, 3 failures: an all-day draft shows Jul 24 where the test expects the 25th, and two writes never reach the entry URL. Follow _The zone slices_, and establish first whether the all-day day is really wrong for this viewer.

### Slice 56: repeat preview test passes in New York (B-709)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/appointments.md · Tests: component

`apps/web/app/routes/app/groups/entry/entryRepeat.browser.test.tsx`, 1 failure: the preview shows 1:00 PM where the test expects 10:00 AM. Follow _The zone slices_.

### Slice 57: medication schedule says whose times they are in New York (B-710)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/medications.md · Tests: component

`apps/web/app/routes/app/groups/medication/medication.browser.test.tsx`, 2 failures on the "Times are … time" label. Follow _The zone slices_.

### Slice 58: Today's slot states are right in New York (B-711)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/medications.md · Tests: component

`apps/web/app/routes/app/groups/medications/today.browser.test.tsx`, 10 failures: slots read `upcoming` where the test expects `due`. Follow _The zone slices_.

### Slice 59: new-group test passes in New York (B-712)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/care-groups.md · Tests: component

`apps/web/app/routes/app/groups/new/newGroup.browser.test.tsx`, 1 failure: the create payload differs. Follow _The zone slices_.

### Slice 60: care period page test passes in New York (B-713)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/care-periods.md · Tests: component

`apps/web/app/routes/app/groups/period/period.browser.test.tsx`, 3 failures on displayed times (00:15 for 03:15). Follow _The zone slices_.

### Slice 61: care periods list test passes in New York (B-714)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/care-periods.md · Tests: component

`apps/web/app/routes/app/groups/periods/periods.browser.test.tsx`, 3 failures: displayed times, a date-only prefill's instant, and an "until" day. Follow _The zone slices_, and establish first whether the date-only prefill and the "until" day are really wrong for this viewer.

### Slice 62: two members' doses for one slot stay two rows again (B-729)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/sync.md, docs/domain/medications.md · Tests: integration

A brake on `dev` (54a43bf1) and on this branch: `packages/api/src/syncMedications.int.test.ts`, "sync.upload: two members' doses for one slot keeps Given and Skipped as two rows, and the earlier reads the slot", fails with `expected undefined to be '<uuid>'` (dev's narrowed run 45259937817; this branch's `components` run 45258699609). The test last changed in 46aa519c (dose-accuracy, B-614, B-616); since then `dev` took fixes-bug wave 11 and member-avatars slice 3, and this branch adds slice 52 (B-719, `timelineEntryService.ts`).

- Find which change broke it first (`git log` on the test and on `timelineEntryService.ts`, and run the test on each candidate): the app or the test.
- If the app is wrong, fix it so two members' doses for one slot keep both rows and the earlier reads the slot, without undoing B-719's retry rule or B-614/B-616's "an upload leaves another member's dose alone".
- If the test is stale, correct its expectation without weakening what it asserts.
- The test passes, and `timelineEntry.int.test.ts` still passes.

## Wave 13

As before: **first confirm the bug with a failing test**; if it doesn't reproduce, say so in the hand-off with the test that shows it and change no app code. Stay out of `routes/app/groups/planner/` and member-avatars' other hot files (`pnpm backlog prd list`), and out of `vitest.config.ts` and `scripts/ci/`.

### Slice 63: a retried dose upload after a time edit can't bring back an undone dose (B-726)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/sync.md, docs/domain/medications.md · Tests: integration

Slice 52 (B-719) records a restore's displaced author and restoring upload in `dose_duplicate_upload`, but two gaps remain (read from the code, no test yet): (1) another member edits the dose's time before the restore, so the displaced row's `occurred_at` no longer matches A's original upload and A's retry isn't recognised; (2) with no restore at all, A's upload loses its response, the time is edited, someone deletes the dose, and A's retry reads as a new tap and brings it back.

- A retry of an accepted dose upload is recognised whatever happened to the row since (a time edit, a restore, a delete), and leaves an undone dose undone. Recording every accepted dose upload is the likely shape; if so, keep any migration additive.
- A genuine new log of that dose still works as it does today, and B-719's, B-614's and B-616's rules still hold (an upload leaves another member's dose alone; two members' doses for one slot stay two rows).
- Integration tests in `packages/api/src/syncMedications.int.test.ts` (or beside it): both scenarios above end with the dose still deleted; a fresh log after a delete still records.

### Slice 64: the repeat preview reads each visit in the viewer's zone (B-728)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/appointments.md · Tests: component

`visitLabel` in `apps/web/app/components/repeat/RepeatField.tsx` formats the series day (the recipient's zone) as the day and the visit's start instant in the viewer's zone as the time, so a Wed 10:00 PM Los Angeles visit reads "Wed, 1:00 AM" in New York. Decided (skeptic s20, ask a168, the user can veto): a timed visit's line shows its day and time both in the viewer's zone, as the Planner and the entry page do.

- A timed visit's line is the start instant's day and time in the viewer's zone ("Thu, 1:00 AM" for that viewer).
- An all-day visit keeps its series day (no zone shift).
- Leave `SeriesEditSheet`'s start and end pickers as they are (they use the series' zone; a separate item if anything).
- Component test in `entryRepeat.browser.test.tsx`: a late-evening Los Angeles visit read in New York shows the next day; it passes under both `TZ=America/New_York` and `TZ=America/Los_Angeles` (with `CARETOOK_TEST_ZONE` set to match).

## Wave 14

As before: **first confirm the bug with a failing test**; if it doesn't reproduce, say so in the hand-off with the test that shows it and change no app code. member-avatars has landed (7d69b3ba), so the Planner folder is free; its author circles there are now `MemberAvatar`/`AuthorCircle` from `components/entry/KindIcon.tsx`: leave them as they are. Stay out of `vitest.config.ts`, `scripts/ci/` and inbox-agent's hot files (`pnpm backlog prd list`). The three slices run at once and all touch the Planner: keep each change to its own item, and put new tests in the slice's own test file (named below) rather than in `planner.browser.test.tsx`, except slice 65, which owns that file.

### Slice 65: the Planner component test passes in New York (B-715)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/appointments.md · Tests: component

`apps/web/app/routes/app/groups/planner/planner.browser.test.tsx` fails under `TZ=America/New_York` (CI zone runs on ef58007e and f57458d5). Wave 12's other zone files (B-706 to B-714) were all test-only: hard-coded Los Angeles times. Decide from evidence: run it in both zones (`TZ=America/New_York` and `TZ=America/Los_Angeles`, with `CARETOOK_TEST_ZONE` set to match), and for each failure say whether the test or the app is wrong.

- The file passes in both zones. A test-only fix builds its times from the group's zone instead of the machine's; an app bug found here gets fixed with a test that shows it.
- Only this file and what it tests; no change to other zone files.

### Slice 66: adding a todo from the Planner lands on Todos (B-689)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/todos.md, docs/domain/app-shell.md · Tests: component

The backlog item's note has the code read: `useCloseTodoSheet` (`routes/app/groups/todos/todoSheet.ts`) goes back (`navigate(-1)`) when `TODO_SHEET_STATE` is set, which the Planner's Add menu sets (`PlannerHeader.tsx`), and lands on the Todos list only without it, so the Todos landing is the fallback, not the design.

- A successful save from the Planner's Add > Todo (from Upcoming or from Past) always lands on `appUrls.todos(groupId, listSearch(search))` with `replace`, so Back doesn't reopen the form. Mark the intent in the link state (its own field).
- Cancel, Escape and a tap outside still return to the opener tab.
- Other openers of the sheet keep returning where they were: quick entry's Edit on the timeline, `LinkedTodos`, a todo's page.
- A kept Todos filter (Mine, Unassigned) doesn't hide the new todo right after landing; if it would, say how you handled it.
- In `PlannerHeader.tsx` change only the Todo menu item (slice 67 changes the Event one).
- Component tests in a new `planner/plannerAddTodo.browser.test.tsx`: save from Upcoming and from Past lands on Todos; cancel returns to the tab.

### Slice 67: Planner events return to the Planner (B-690)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/appointments.md, docs/domain/timeline.md · Tests: component

The backlog item's two notes are the spec (code read and the user's decision). Add > Event (`PlannerHeader.tsx`) opens `entries/new?kind=event&when=pick` with no link state; the entry page autosaves and its only exit is a BackLink to the Timeline (`routes/app/groups/entry/route.tsx`); the first save's `navigate(…, { replace: true })` in `useLiveEntry.ts` (one-off and repeating) drops history state.

- **A new event from the Planner:** mark the Planner as the opener in link state and carry it over the first save's replace. While it's set, the back link reads Planner and goes to `appUrls.plannerPast` when the event is past, else `appUrls.planner`, decided on leaving (a time edited on the page counts), by the Planner's own rule (`isUpcoming`/`entryTiming` in `lib/appointments/upcoming.ts`: in progress and today's all-day count as Upcoming). An abandoned unsaved draft returns to the tab it was opened from.
- **An existing event opened from a Planner row** (Upcoming or Past): the row link passes the opener's full URL (path and search) in history state; the back link reads Planner and returns to that exact URL, filters kept, even after a time edit moves it to the other tab; scroll restored where the router allows.
- Deleting either kind of event opened from the Planner returns to the Planner (the new one by its time, the existing one to its opener), not the Timeline.
- A reload keeps the return path if history state survives; a direct link or bookmark keeps the Timeline link, and so does every other way in.
- In `PlannerHeader.tsx` change only the Event menu item (slice 66 changes the Todo one).
- Component tests in a new `planner/plannerEventReturn.browser.test.tsx` (or beside the entry page's tests): new past, future and in-progress events, a time changed before leaving, opening from Upcoming and from Past with a filter set, Back after a time edit, delete.

## Wave 15

Four fixes, independent, run at once. B-750 (the second-zone overflow umbrella) stays a standing item: it gets slices only once its notes name files.

### Slice 68: the timeline jump browser test can't hang a CI shard (B-752)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/timeline.md · Tests: component

The backlog item's note is the evidence: in CI run 45407562750, `routes/app/groups/timeline/timelineJump.browser.test.tsx` stopped reporting after test 3 ("a fresh load of the URL scrolls…") and never finished, with no test timeout firing; the rerun passed. Suspect a step that leaves the runner's page (the later tests use Back and history, tests 8–10) or an await that never settles.

- Find the cause from the code (history steps that can navigate the runner's top page, an unbounded wait for scroll or a frame, a missing cleanup between tests); say in the hand-off what it was and how you know.
- Fix it so a stuck step fails that test within its timeout instead of hanging the file. Keep every test's assertion; don't skip or loosen one.
- Apply the same fix to `timelineJumpPaging.browser.test.tsx` only if it shares the pattern.
- No app change unless the cause is in the app (then a component test shows it).

### Slice 69: a direct `?day=` load with no entries today lands its heading at the top (B-779)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/timeline.md · Tests: component

From fixes-ui slice 47 (B-736): with no entries for today, a direct `?day=` load ends with the day's heading about 160px down instead of under 40px; something above the list (likely the setup or Today card) grows after the landing scroll (`routes/app/groups/timeline/useJumpLanding.ts`). With today's entries it lands right.

- Find what grows after the landing and make the landing hold through it (land after that content settles, or keep the heading pinned while the layout above changes), without a fixed delay.
- A user scroll after landing still wins: nothing yanks the page back.
- Component test beside the jump tests: a world with no entries today, a direct `?day=` load, the heading ends under 40px from the top; the existing case with today's entries still passes.

### Slice 70: the service worker installs over a flaky network (B-787)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/app-shell.md · Tests: unit

`precache` (`lib/app-shell/serviceWorkerCaches.ts`) calls `cache.addAll` over ~530 paths: one failed fetch rejects the whole install, so a device on a flaky mobile network gets no offline worker until the browser's next try.

- Precache in bounded batches and retry each failed path a few times with a short backoff, so one dropped request no longer fails the install.
- The install still fails (and the old worker keeps serving) if a path stays failed after its retries: a worker that installs without its shell (`SHELL_PATH`), the offline page or any precached asset must not take over. Keep the shell fetched past the HTTP cache.
- Stored answers only when whole and good (status 200), as `addAll` did.
- Unit tests in `serviceWorkerCaches.test.ts` (its fake cache): one path failing once then succeeding installs; a path failing every try fails the install; the shell request keeps `cache: "reload"`; batches never exceed the bound.

### Slice 71: `todays_doses` gives each med time's id for `give_pass` (B-792)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/connectors.md, docs/domain/medications.md · Tests: integration

`give_pass`'s description says to use a med time's id from today's doses, but each `todays_doses` pass (`packages/api/src/connectors/tools/todaysDoses.ts`: name, time, at, state, slots) has no id.

- Add the med time's id to each pass in the structured result (`passId`, the same name `give_pass` takes), and to the text so an AI reading only the text finds it too.
- Keep the other fields and the text's shape otherwise unchanged.
- Integration test in `readTools.int.test.ts`: each pass carries its id, and that id works as `give_pass`'s `passId` (an existing `mcpWrites.int.test.ts` case may cover the write; reuse its setup).
- Update `connectors.md` only if it lists the result's fields (the orchestrator folds docs at landing; note what changed in the hand-off).

## Wave 16

Two fixes, independent, run at once. B-750 (the second-zone overflow umbrella) stays standing until its notes name files; B-752 (the timeline jump hang) waits for B-753's watchdog.

### Slice 72: staging's seeded invite links open (B-830)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/care-groups.md, ops/runbook.md · Tests: unit

The seeded Viewer invite link on staging shows "Couldn't load this link": `.github/workflows/seed-staging.yml` and `reset-staging.yml`'s seed step pass only `APP_ENV`, `DATABASE_URL` and `SEED_USER_PASSWORD`, so `seeds/invites.ts` seals with `utils/linkToken.ts`'s dev key while the staging server opens with the real `INVITE_LINK_KEY` (`careGroupInviteService.copyLink` returns `linkKeyMissing`).

- Pass `INVITE_LINK_KEY` from the staging environment's secrets to both Actions' seed step.
- Make sealing refuse the dev key when `APP_ENV` is `staging` (as production does), so a seed run without the key fails loudly instead of writing links staging can't open. Local dev and tests keep the dev key.
- Unit test beside `linkToken`: staging without the key can't seal; staging with it seals and opens; dev without it still uses the dev key.
- Don't run either Action or touch staging: reseeding is the user's step. Say in the hand-off that staging needs a reseed (or reset) once this lands, and that the secret must exist in the staging environment.

### Slice 73: the offline banner waits out a brief drop (B-840)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/app-shell.md, docs/domain/sync.md · Tests: component

The offline banner (`routes/app/layout/OfflineBanner.tsx`) flashes while the connection is actually up.

- Find what drives it (`navigator.onLine`, PowerSync's connected status from `lib/sync/`, or both) and say in the hand-off which flips while online, and why.
- Show the banner only after the offline state has held for a short grace period (a few seconds, one named constant); hide it as soon as the connection is back. Don't change what counts as offline elsewhere (uploads, page cache).
- Component tests with fake timers: a drop shorter than the grace never shows the banner; one longer shows it; reconnecting hides it at once.

## Wave 17

Two fixes, independent, run at once. B-750 (the second-zone overflow umbrella) stays standing until its notes name files; B-752 (the timeline jump hang) stays open until B-753's watchdog (now in dev) names it on a recurrence.

### Slice 74: Back from an entry returns to the page that opened it (B-936)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/timeline.md, docs/domain/providers.md, docs/domain/todos.md · Tests: component

`routes/app/groups/entry/useLiveEntry.ts` (`backTo`, ~line 390) knows only the Planner (`plannerReturnFrom(location.state)`) and otherwise goes to the Timeline, so an entry opened from a provider's page (`provider/LinkedEntries.tsx`), a todo (`todo/TodoEntryLinks.tsx`) or the visit prep sheet (`components/visitPrep/VisitPrepSheet.tsx`) goes back to the timeline.

- First a failing component test: open an entry from a provider's linked entries, press Back, land on the provider.
- Carry where the entry was opened from in navigation state (as the Planner's `returnTo` does), with the opener's label and URL; Back returns there (a history step when it is the previous entry, as the Planner does). Keep the Planner's behaviour and the Timeline default unchanged; an unknown or missing state still goes to the Timeline.
- Wire the provider, todo and visit prep openers. Tests for each opener's Back, plus the Planner and default cases still passing.

### Slice 75: two devices naming the same tag in different case keep it on the server (B-951)

Stack: yes · Reads: plans/fixes-rules.md, docs/domain/tags.md, docs/domain/sync.md · Tests: integration, browser

The browser check `scripts/browser-checks/roundtrip.spec.mjs:61` fails at its tags step: two devices create the same tag name in different case, both agree on one id with one link each, but the server holds 0 tags and 0 links. Suspect tags-2's d362bd70 (tag colors through sync: `apps/web/app/lib/tags/tags.sync.ts`, `packages/api/src/syncRegistry.ts`).

- Reproduce first: an integration test beside `packages/api/src/syncTags.int.test.ts` that uploads the two devices' creates (same name, different case, as the devices write them since d362bd70) and their links, and expects one tag and both links on the server. Then run the roundtrip check once (`pnpm prd browser` for that spec) to confirm.
- Find why the server drops them (a rejected upload, a conflict path that discards, a color field the server refuses) and say so in the hand-off; fix it in the upload handler or the device write, keeping one tag per case-insensitive name per group.
- Uploads must not silently drop: if the server refuses a write, the test shows the error path, not a missing row.

## Wave 18

Four second-zone failures from dev's release run on 39b4beaf (2026-11-27), independent, run at once. Each slice owns one test file and follows wave 12's _The zone slices_: run it in both zones first (component files: `CARETOOK_TEST_ZONE=America/New_York TZ=America/New_York pnpm exec vitest run --project web:components <file>`, then `America/Los_Angeles`; browser checks: `CARETOOK_TEST_ZONE=America/New_York TZ=America/New_York pnpm prd browser <spec>`, then Los Angeles), find out why each failure happens, then fix the test (it assumed Los Angeles: state or compute its zone, never weaken it, change the runner's zone or skip it) or the app (small and inside the slice's area, with the test proving it; else file a `fixes-bug` item and say so). If it doesn't reproduce in either zone, say so in the hand-off with the runs that show it (three in New York) and change nothing. Stay out of todo-subtasks-3's hot files (`pnpm backlog prd list`), `vitest.config.ts` and `scripts/ci/`. B-750 stays the standing umbrella; B-752 waits on B-753's watchdog.

### Slice 76: Google calendar settings test passes in New York (B-968)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/calendars.md · Tests: component

`apps/web/app/routes/app/groups/settings/calendarGoogle.browser.test.tsx` fails in America/New_York. Follow _The zone slices_ above.

### Slice 77: group settings test passes in New York (B-969)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/app-shell.md · Tests: component

`apps/web/app/routes/app/groups/settings/groupSettings.browser.test.tsx` fails in America/New_York. Follow _The zone slices_ above. Slice 76 runs beside it in the same folder: change only this file and what it tests.

### Slice 78: the offline layout check passes in New York (B-970)

Stack: yes · Reads: plans/fixes-rules.md, docs/domain/app-shell.md, docs/domain/sync.md · Tests: e2e:layout-offline

`scripts/browser-checks/layout-offline.spec.mjs` fails with `CARETOOK_TEST_ZONE=America/New_York`. Follow _The zone slices_ above; first make sure the stack is on dev's migrations (wave 17's B-951 was a stack missing one).

### Slice 79: the roundtrip check passes in New York (B-971)

Stack: yes · Reads: plans/fixes-rules.md, docs/domain/sync.md, docs/domain/timeline.md · Tests: e2e:roundtrip

`scripts/browser-checks/roundtrip.spec.mjs` fails with `CARETOOK_TEST_ZONE=America/New_York`. Follow _The zone slices_ above; first make sure the stack is on dev's migrations (wave 17's B-951 failed this check on a stack missing one), and name the failing step in the hand-off.

## Wave 19

One slice: quick entry vitals with the label after the number.

### Slice 80: a vital's label after its number still counts (B-976)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/assistant.md, docs/domain/timeline.md · Tests: unit

Quick entry reads a vital only when its label comes first: `140/78 74bpm 97 o2` keeps the blood pressure and heart rate but drops the O2 (`o2 97` works), and heart rate as `74 hr` is dropped the same way. These are very common lines. The parsing lives in `packages/data/src/db/schema/assistant/quickEntry.ts` and `timeline/vitals.ts`.

- Each vital quick entry knows (O2/SpO2, heart rate/HR/pulse/bpm, and the others with a short label) reads with its label before or after its number, with or without a space (`97o2`, `97 o2`, `o2 97`, `74 hr`, `hr 74`, `74bpm`). A number between two labels goes to the nearer one; when that's unclear, keep today's label-first reading.
- Nothing that reads today changes: label-first lines, units (`98.6 °F`, `97%`), blood pressure, and the measurement-word rules of slices 20–40 (a number after a label is still no date, an amount or a time).
- Unit tests: `140/78 74bpm 97 o2` gives all three; `97 o2 hr 74`, `74 hr 97 o2` and `bp 140/78 pulse 74 o2 97` each give each vital once with the right value; the preview (`quickEntryPreview.ts`) shows the same.

## Wave 20

One slice: an installed app notices a new version without being reopened.

### Slice 81: an installed app shows the update notice without a restart (B-978)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/app-shell.md · Tests: unit

An installed PWA resumed from the background shows no update notice until it's closed and reopened. `registerServiceWorker` (`apps/web/app/lib/app-shell/serviceWorkerRegister.ts`) registers `/sw.js` once at load and relies on the browser's navigation-time update check; a resumed app never navigates, so `updatefound` never fires and `UpdateNotice` stays hidden. **First confirm with a failing test** (the fake container in `serviceWorkerRegister.test.ts`).

- The page asks the registration for an update (`registration.update()`) when it becomes visible again (`visibilitychange` to visible) and on a slow interval (about hourly) while visible, throttled so a burst of visibility changes asks at most once every few minutes. A failed `update()` (offline) is swallowed quietly and tried again next time.
- A worker found this way shows the existing notice through the existing `updatefound` path; no new notice, control or copy. Nothing changes for a first install or for a page no worker controls.
- The timer and listener are owned in one place (the registration code or its caller), so a second registration or a test doesn't stack them; tests pass the document/clock as parameters the way the container already is.
- Unit tests: becoming visible calls `update()`; two visibility changes inside the throttle call it once; the interval calls it; a rejected `update()` doesn't throw or stop later checks; an update found after resume sets the waiting worker.

## Wave 21

One slice: search results' tag chips follow a rename or recolor from another device.

### Slice 82: search result tag chips stay current after a tag rename or recolor (B-979)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/search.md, docs/domain/tags.md · Tests: component

On the search page, a result's tag chips (`data.namedTags`, from `loadSearch`) keep a tag's old name or color after another device renames or recolors it, while the filter chips update. `useSearchPage` (`apps/web/app/routes/app/groups/search/useSearchPage.ts`) reruns `loadSearch` on the watched tag ids, `linkKey`, index changes and status, but not on tag metadata: tags aren't an index change source. **First confirm with a failing test** (the existing `searchTags.browser.test.tsx` setup).

- A rename or recolor of a tag shown on a result updates that result's chips without a navigation or reload, whichever device made it. Pick the smaller sound fix: rerun the search when the names or colors of the group's tags change (a key built from the live `tags` list), or have the result chips read name and color from the live group tags by id. Note the choice in a comment.
- Typing doesn't flicker the list (the previous results stay up, as today); no extra query per keystroke beyond what the fix needs.
- A deleted or merged tag drops off the chips the same way (if the chosen fix covers it for free; otherwise leave it as today and say so in the hand-off).
- Component test: a result shows tag "Alpha" (fictional data); renaming it in the local database to "Beta" and recoloring it updates the result's chip; the filter chip still updates as before.

## Wave 22

Four slices, Codex follow-ups from connectors-3 on the connector's dose tools (`packages/api/src/connectors/tools/pastDoses.ts`, `logPastDoses.ts`, and `packages/data/src/services/assistantActionService.ts`). They run at once; 84 to 86 change different functions of `assistantActionService.ts`, so keep each change inside its own function and add no reformatting. **First confirm each bug with a failing test**; if it doesn't reproduce, say so in the hand-off with the test that shows it, and change no app code. All test data fictional.

### Slice 83: past_doses reads a bounded window, so old days don't show given doses as missed (B-982)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/connectors.md, docs/domain/medications.md · Tests: integration

`past_doses` (`pastDoses.ts`, about line 123) calls `entriesBetween` with only `from` (the day before the range), newest first, capped at 40 pages of 50. A group logging about 24 doses a day asking for a day 90 days back can run out of pages before it reaches the range, and the doses it never read show as missed.

- Pass `to` as well: the start of the day after the range, plus one day (as `from` takes one day before), so the read covers only the window.
- When the read still fills its last page (the cap reached), don't report the result as a complete record: return an error or a clear note that the range was too busy to read whole, whichever fits the tool's existing error shape (say which in the hand-off).
- Integration test (`packages/api/src/connectors/`): a fictional group with many recent doses and one given dose 90 days back; `past_doses` for that day reports it given, not missed. A second test for the cap note if it can be reached cheaply (lower the page cap through an existing seam if there is one; otherwise say so).

### Slice 84: one dose slot can't take two statuses at once (B-984)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/connectors.md, docs/domain/medications.md · Tests: integration

`log_dose` and `log_past_doses` (`assistantActionService.ts`, about lines 340 to 450 and 891 to 980) lock `doseSlotIdFor`'s id, which includes the status, so a given and a refused for the same medication, day and slot written at once take different locks and both insert.

- Lock a status-free key (medication, day, slot) before the doses are read, in both paths, in a stable sorted order as today; keep the row's id as it is (no change to stored ids or data).
- Integration test: two concurrent writes for one fictional slot, one given and one refused (via both `log_dose` twice and `log_past_doses` against `log_dose`); exactly one dose row results, and the other call returns what a repeat returns today.

### Slice 85: log_past_doses records the dose usual on that day, not today's (B-985)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/connectors.md, docs/domain/medications.md · Tests: integration

`log_past_doses` takes `slot.amount` from `slotAmount`, which falls back to the medication's current dose; `scheduleHistory` rebuilds the schedule as of a past day but not the usual dose. Changing 1 tablet to 2 today and logging yesterday's box records 2. `past_doses` shows the same wrong amount.

- Resolve the usual dose at the slot's time from the medication-change entries (the same source `scheduleHistory` reads), and use it both for what `log_past_doses` writes and for the amount `past_doses` shows. Put the lookup where both can share it (beside `scheduleHistory`), not twice.
- Integration test: a fictional medication changed from 1 tablet to 2 today; logging yesterday's slot records 1 tablet, `past_doses` for yesterday shows 1, and today's slot still shows 2.

### Slice 86: log_past_doses sees every medication, not the first 100 (B-986)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/connectors.md, docs/domain/medications.md · Tests: integration

`log_past_doses` (`assistantActionService.ts`, about line 936) asks `medicationModel.list` for 500, but `paginate` is clamped to `MAX_PAGE_SIZE` 100, so marks for any later medication come back `noSlot`, while `past_doses` (`medicationService.list`) reads all. The same `limit: 500` sits near line 271 (and passes near 272 and 941 at 100): check whether each one has the same cut-off and fix those that do.

- Load the medications the marks name (preferred: a filter by id), or every page; say which in the hand-off.
- Integration test: a fictional group with 101 or more medications; a mark for the last one logs its dose rather than `noSlot`.

## Wave 23

One slice, a follow-up from slice 86 on the connector's dose tools. **First confirm the bug with a failing test**; if it doesn't reproduce, say so in the hand-off with the test that shows it, and change no app code. All test data fictional.

### Slice 87: log_dose sees every pass, not the first 100 (B-987)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/connectors.md, docs/domain/medications.md · Tests: integration

`log_dose`'s `slotDose` (`packages/data/src/services/assistantActionService.ts`, about line 405) reads `medicationPassModel.list` with `includeDeleted` and `paginate: { page: 1, limit: 100 }`, so a group that has ever made over 100 passes (deleted ones count) can miss a pass and resolve the wrong slot.

- Read every pass as slice 86 did for `log_past_doses` and `give_pass` (drop the page, or read only the medication's passes if the model has that filter; say which in the hand-off). Keep the change inside `slotDose`, no reformatting.
- Integration test: a fictional group with 100 or more deleted passes and one live pass made last; `log_dose` against that pass's slot logs it in that pass.

## Wave 24

One slice, a Codex follow-up from todo-links (PR #290). **First confirm the bug with a failing test**; if it doesn't reproduce, say so in the hand-off with the test that shows it, and change no app code. All test data fictional.

### Slice 88: past all-day events don't crowd upcoming ones out of link suggestions (B-993)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/todos.md, docs/domain/appointments.md · Tests: components

`upcomingEvents` (`apps/web/app/lib/todos/linkSearch.sync.ts`, about line 230) admits all-day events that started up to two days ago and takes `LIMIT limit + 10` in `occurred_at` order before `upcomingItems` drops the ones already over, so a group with more than `limit + 10` all-day events in the last two days suggests no upcoming event at all.

- Make the query's limit hold only for what can survive: either filter ended all-day events in SQL first (careful: an all-day event's day is in its own zone, which is why the window is two days), or page in `occurred_at, id` order until `limit` survive `upcomingItems` or the rows run out. Say which in the hand-off. Keep the change inside `upcomingEvents`; Upcoming's order and the in-progress all-day rule stay as they are.
- Test (beside the existing `suggestLinkables` tests, or a new `linkSearch` sync test if none): a fictional group with `limit + 11` or more all-day events from yesterday and the day before (ended) and one timed event tomorrow; the suggestions include tomorrow's event.

## Wave 25

### Slice 89: a symptom entry write can't land on a symptom replace just retired (B-992)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/timeline.md, docs/domain/data-layer.md, docs/domain/sync.md · Tests: integration

`timelineEntryService.update` reads the entry unlocked, and `symptomTypeFor` (`packages/data/src/services/timelineEntryService.ts`, about line 137) skips `ensure` (and its advisory lock) when the stored pointer matches the name-derived id; an edit read before `symptomTypeService.replace`'s bulk UPDATE and written after it puts back the old name and pointer, leaving the entry on a tombstone. A create naming an older tombstone A (A→B) racing replace(B→C) has the same shape: `ensure` locks only A's derived id, resolves to B before replace moves B's entries, and inserts after, so the entry stays on tombstone B.

- One per-group symptom-catalog advisory lock (`pg_advisory_xact_lock` on a `symptom_catalog:<groupId>` key, as `tagService.ts` does for tags): `replace` takes it exclusive; every symptom entry write (create, update, the connector's log, the sync upload's path through the service) takes it shared before resolving the symptom, then checks the resolved row isn't a tombstone (follow it if it is). Non-symptom entry writes take no lock. Keep the change inside `symptomTypeService.ts` and `timelineEntryService.ts` (plus the models they use); don't touch `packages/api/src/sync.ts`.
- Integration tests (fictional group, two transactions on the shared test Postgres): an update read before replace and committed after it ends on the replacement symptom; a create naming a tombstone A (A→B) racing replace(B→C) ends on C. Say in the hand-off how the tests force the interleaving.

## Wave 26

Three sync-safety follow-ups, run in parallel (90 and 91 both touch the repeating-todo code in `todoService.ts` and `todos.sync.ts`, in different functions; the orchestrator merges in plan order). **First confirm each bug with a failing test**; if it doesn't reproduce, say so in the hand-off with the test that shows it, and change no app code. All test data fictional. No migration and no change to existing rows (no backfill).

### Slice 90: reopening a tick made before B-383 finds its successor (B-1002)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/todos.md, docs/domain/sync.md · Tests: integration, component

Repeating todos ticked before sync-safety-2 (B-383) took `done_at` from the app clock after the transaction's `now()`, so their successor's `created_at` can sit slightly before the predecessor's `done_at`. The successor rule in `laterInChain` (server `packages/data/src/services/todoService.ts`, about line 222; device `apps/web/app/lib/todos/todos.sync.ts`, about line 896) then misses it, and reopen leaves both open and repeating.

- Fix without touching data: when the current rule finds no successor, fall back to the old `dueOn` rule (the next row in the chain by `due_on`), on both server and device, the same way in each. Say in the hand-off why the fallback can't pick a wrong row for chains written after B-383.
- Integration test: a fictional chain whose successor's `created_at` is a few milliseconds before the predecessor's `done_at`; reopening the predecessor removes or reopens it as the current rule does for new chains (one open row, still repeating). Component (device) test: the same chain in the local database through `reopenTodo`.

### Slice 91: a stale tick's PATCH can't restore a stopped chain (B-1003)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/todos.md, docs/domain/sync.md · Tests: integration, component

A device holding the Undo's soft-deleted next occurrence that ticks a stale copy writes a PATCH clearing `deleted_at`; the PATCH path in `packages/api/src/syncRegistry.ts` (about line 432) calls `todoService.restoreOccurrence` (`todoService.ts`, about line 849), which still restores for a writer when the chain has no open row, so a stopped chain comes back. B-387's flag covers only the PUT path.

- The device flags that restore update with `TICK_NEXT_METADATA` (as B-387's PUT does); the PATCH path skips `restoreOccurrence` when the op is flagged and the chain has no open row, and the op is accepted with no change (not refused, so the queue drains). An unflagged restore (a member's own Undo) behaves as today. Keep the server change to the todo case of the upload switch and the service.
- Integration test: a fictional stopped chain (no open row, next soft-deleted); a flagged PATCH clearing `deleted_at` leaves it deleted; an unflagged one from a writer still restores. Component test: the device's stale tick writes the flag.

### Slice 92: deleting a pass doesn't resend every medication's schedule (B-1006)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/medications.md, docs/domain/sync.md · Tests: component, integration

`removePass` (`apps/web/app/lib/medications/medicationPasses.sync.ts`, about line 248) rewrites every medication's schedule from the device's copy and queues those medication PATCHes, so an offline delete overwrites another member's schedule edit made meanwhile. The server already rewrites the schedules itself when a pass is deleted (see the `medicationPass` comment in `packages/api/src/syncRegistry.ts`); confirm that first with an integration test.

- The device keeps rewriting its local medication rows (screens stay right offline) but flags those schedule PATCHes with op metadata, as B-387's `TICK_NEXT_METADATA` does; the server's medication case in `syncRegistry.ts` drops the `schedule` field of a flagged op (and accepts the op, so the queue drains), since the pass delete rewrites the schedules itself. Other fields in the op, and unflagged schedule edits, apply as today. (Revised after the first hand-off: no local-only write path fits a synced table.)
- Component test: deleting a pass queues the pass delete and flagged medication ops, and the local medications drop the pass. Integration test: a flagged stale schedule PATCH after the pass delete leaves another member's edit in place. Integration test: the server's pass delete rewrites a medication's schedule and keeps another member's concurrent schedule edit.

## Wave 27

Three onboarding-2 follow-ups (Codex findings on PRs #314 and #318), run in parallel: each touches different files. **First confirm each bug with a failing test**; if it doesn't reproduce, say so in the hand-off with the test that shows it, and change no app code. All test data fictional. No migration.

### Slice 93: a setup nudge toast goes away with its group and its eligibility (B-1008)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/app-shell.md, docs/domain/components.md · Tests: component · Check: apps/web/app/routes/app/groups/layout/setupNudges.browser.test.tsx

`useSetupNudges` (`apps/web/app/routes/app/groups/layout/useSetupNudges.ts`, about line 114) shows a nudge toast and forgets it, so after switching groups or opening a setup page the toast stays, and its Open goes to the old group's setup or new note.

- Track the active nudge's toast id; dismiss it when its group's layout unmounts (switching groups) or the nudge stops being eligible (a setup page is open). Use the shared toast queue's own dismiss (`components/ui/toastQueue.ts`), no new toast path.
- Component tests: a shown nudge is gone after switching to another group; a shown nudge is gone after opening a setup page.

### Slice 94: a medication opened from the setup step goes Back to the setup step (B-1009)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/medications.md · Tests: unit · Check: apps/web/app/lib/medications/medicationOrigin.test.ts

`labelFor` in `apps/web/app/lib/medications/medicationOrigin.ts` doesn't know the setup medications route (`routes/app/groups/setup/medications/`), so a medication opened there goes Back to the Medications list.

- Recognise the setup medications path as an origin, with a label that names the setup step (match the step's own heading), so Back returns there.
- Unit test: an origin of the setup medications path gives that label and that URL back.

### Slice 95: the setup redirect uses the settings that arrive while it reads (B-1010)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/app-shell.md · Tests: component · Check: apps/web/app/routes/app/groups/layout/setupRedirect.browser.test.tsx

In `apps/web/app/routes/app/groups/layout/setupRedirect.ts` (about line 56), settings that arrive during `readSetupFacts` count as known, but the decision uses the defaults captured before the await, so a creator on a new device can be sent back to setup.

- In the known-settings branch, re-read `cachedSettings(userId)` after the await and decide from it.
- Component test: settings that arrive (setup dismissed) while `readSetupFacts` is pending: no redirect to setup.

## Wave 28

One alpha report (B-1046) and two quick-entry-3 follow-ups (Codex findings on PRs #344 and #345), run in parallel: each touches different files. **First confirm each bug with a failing test**; if it doesn't reproduce, say so in the hand-off with the test that shows it, and change no app code. All test data fictional. No migration.

### Slice 96: the timeline's entries show without a scroll, after a resume and with several filters (B-1046)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/timeline.md, docs/domain/sync.md, docs/domain/components.md · Tests: component · Check: apps/web/app/routes/app/groups/timeline/timelineBlank.browser.test.tsx

An alpha tester (mobile Safari and the installed PWA) sees the timeline paint only the Today header (and sometimes the vitals line) until a scroll; once, after tapping the logo, scrolling didn't help and only reopening the app did; once day headers rendered with every day's entries empty until a refresh, after resuming Safari and with several filter categories combined. The backlog notes (`risa backlog show B-1046`) have the three reports. Suspects, in order: the entries query or its subscription not re-running when the local database becomes ready on resume, or when filters combine (`lib/timeline/timeline.sync.ts`, `timelineFilters.ts`, `routes/app/groups/timeline/TimelineEntryList.tsx`); a client navigation to Today (the logo) that keeps a stale window; the list measuring before rows arrive (`offscreenRows.ts`).

- Find which of these paths leaves the list empty, with a failing component test for each one you can reproduce; fix the cause so entries show as soon as they're in the local database, with no scroll or reload.
- Component tests: entries arriving after the first empty read show without a scroll; several filter categories at once still list matching entries; navigating to Today from another page of the same group lists its entries. If a path doesn't reproduce, say so in the hand-off with its test.

### Slice 97: a visit line on a provider's page is an event with that provider (B-1056)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/assistant.md, docs/domain/appointments.md · Tests: unit · Check: packages/data/src/db/schema/assistant/quickEntry.test.ts

On a provider's page, "saw her yesterday" reads as a note while "saw Dr. Lee yesterday" gives an event: the event eligibility check (`packages/data/src/db/schema/assistant/quickEntry.ts`, about line 1856) runs before the page provider counts (`aboutProvider`, line 1109), and the fallback event card has no `providerIds`.

- Only for a visit verb ("saw", "visited", "appointment with"…), let the page provider count as named, so the line is an event linked to that provider. Every other line on a provider's page keeps today's reading (quick-entry-3 kept the page provider out of naming on purpose: "refill sent" stays a note).
- Unit tests: "saw her yesterday" with a page provider gives an event with that provider's id; "refill sent" with a page provider is still not an event; "saw Dr. Lee yesterday" unchanged.

### Slice 98: the quick entry shortcut stays shut while a native dialog is open (B-1058)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/assistant.md, docs/domain/components.md · Tests: component · Check: apps/web/app/components/quick-entry/quickEntryShortcut.browser.test.tsx

`inOtherLayer` in `apps/web/app/components/quick-entry/useQuickEntryShortcut.ts` (line 14) matches only `[role=dialog]` and friends, so `/` and Cmd/Ctrl+K open the quick entry sheet over a native `<dialog>` confirm.

- Add `dialog` elements to the layer guard's selector.
- Component test: with an open native `<dialog>` holding focus, `/` and Cmd/Ctrl+K don't open the sheet.

## Wave 29

One slice, for the alpha report B-1046 (decided in ask a430, skeptic s105, for the user's veto): slice 96 found no repro in Chromium, so this wave takes away the lead it named. All test data fictional. No migration.

### Slice 99: WebKit and the newest days draw every timeline row (B-1046)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/timeline.md, docs/domain/components.md · Tests: unit, component · Check: apps/web/app/routes/app/groups/timeline/offscreenRows.test.ts apps/web/app/routes/app/groups/timeline/timelineBlank.browser.test.tsx apps/web/app/routes/app/groups/timeline/timelineScroll.browser.test.tsx

An alpha tester on iOS Safari and the installed PWA sees the Today header with no entries below it until a scroll (`risa backlog show B-1046` has the reports and slice 96's findings). Slice 96 (`timelineBlank.browser.test.tsx`) found no data path that leaves the list empty in Chromium; its lead is WebKit not painting rows under `content-visibility: auto` (`apps/web/app/routes/app/groups/timeline/offscreenRows.ts`, from B-139, used in `TimelineEntryList.tsx` about line 233) once Today's day counts as settled (after paging, Back, or the logo on a long window).

- Never contain Today's day or any later day: `settledDays` leaves them drawn whatever the tail count.
- On WebKit (Safari, iOS browsers and the installed PWA) apply no `OFFSCREEN_ROWS` at all; detect it once, in one small helper beside `offscreenRows.ts`, with a comment saying why (B-1046). Chromium and Firefox keep B-139's behaviour for the older days.
- Unit tests (`offscreenRows.test.ts`): Today and a later day are never settled, even with many rows after them; the WebKit check turns the offscreen class off. Component tests: keep `timelineBlank.browser.test.tsx` and `timelineScroll.browser.test.tsx` green; add one that Today's rows carry no `content-visibility` after paging an older page in.
- B-1046 stays open after this slice for report 2 (empty after the logo, reopening fixed it: likely the local database not answering after an iOS resume): say so in the hand-off.

## Wave 30

Two small wrong-data fixes moved here at data-rights' close (its hot files are free now). All test data fictional. No migration.

### Slice 100: an old schedule labels a deleted pass instead of showing a blank name (B-1049)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/medications.md, docs/domain/connectors.md · Tests: integration

The connector's `list_medications` (`packages/api/src/connectors/tools/listMedications.ts`) reads deleted passes on purpose so an old schedule keeps its shape, but the data-rights scrub (`0051_scrub_deleted.sql`) now clears a deleted pass's name, so the schedule reads with a blank slot (`risa backlog show B-1049`).

- Decision (kept small, no change to what the scrub removes): a deleted pass whose name was scrubbed reads as a fixed label (for example "Removed time") in the schedule text, never a blank or a stray separator. A live pass reads as before. The scrub is left as it is.
- Integration test: a medication with two passes, one then deleted (so scrubbed), lists through `list_medications` with the live pass's name and the label, and no empty name.

### Slice 101: a note upload that overlaps its delete is refused (B-1053)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/live-notes.md, docs/domain/data-layer.md · Tests: integration

`noteDocumentService.appendUpdate` checks the owner is visible and writable without locking it, so an append in flight can land after the scrub trigger cleared the document and deleted its updates; the stream replicates it and compaction can write the content back (`risa backlog show B-1053`, Codex on PR #341).

- Lock the owner row (`FOR SHARE`) inside `appendUpdate`'s transaction and recheck `deleted_at` under the lock; a deleted owner refuses the append with the same returned error a deleted owner gets today.
- Integration test: an append racing a delete of the owning entry (two connections, the delete committing first under the lock) leaves no `note_update` row and no text on the scrubbed document.

### Slice 102: yjs leaves the app shell's bundle again (B-1071)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/assistant.md, docs/domain/app-shell.md, docs/domain/components.md · Tests: unit, component

Dev's build job fails its budget (`pnpm build && pnpm build:budget`; CI run 46189953770): `assets/noteYjs-*.js contains yjs/dist/yjs.mjs (forbidden: yjs)` in the `app` group, and the app group's gzip is about 488 KB against a 374604 B ceiling (`scripts/build/budget.json`). code-health-4 bisected it (`risa backlog show B-1071`): good at f8b7daa59 (app about 350 KB), first bad 9741f478a (quick-entry-3 wave 1: the quick entry sheet mounted in `routes/app/groups/layout/route.tsx` and `routes/app/layout/route.tsx`). In the built client noteYjs is reached from the entry chunk, `notes.sync`, `mentionProviders.sync`, `dueDoses.sync` and `sync`; the sheet probably reaches `notes.sync` (or the `@caretook/data/domain` barrel, which re-exports live-notes) statically.

- Find the static path from the app shell to yjs (the build's chunk graph or a `vite build` with the module ids), and cut it: load the quick entry sheet's heavy part lazily (`React.lazy` or a dynamic `import()` on open), or import the pure helper from its own module instead of a barrel that drags live-notes in. Keep quick entry working from every group page, opening as fast as it does now on a warm cache.
- `pnpm build && pnpm build:budget` passes locally: no forbidden module in `entry` or `app`, and the app group back under its ceiling. Don't raise the ceiling or edit the forbidden list.
- Tests: keep the quick entry component tests green; add a unit test only if you add a helper. Say the app group's gzip before and after in the hand-off.

## Wave 31

One wrong-data fix, held until code-health-5 (whose hot file it is) landed. All test data fictional. No migration.

### Slice 103: deleting a care group skips its pending join-request emails (B-1066)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/care-groups.md, docs/domain/notifications.md · Tests: integration

`careGroupService.skipGroupMail` (`packages/data/src/services/careGroupService.ts`) skips a deleted group's pending outbox rows by reminder key, by a `/app/groups/<id>` link in the text, and by invite keys. Join mail is keyed `<kind>:<requestId>:<userId>` (`packages/api/src/care-groups/joinRequests.ts`, `joinMailer`), and `joinDeclined` links only to `/app`, so a pending decline email still goes out after the group is gone (`risa backlog show B-1066`, Codex on PR #353).

- Before the cascade removes them, collect the group's join-request ids (`careGroupJoinRequest`) and skip pending rows keyed `joinRequested:<id>:%`, `joinApproved:<id>:%` and `joinDeclined:<id>:%`, the same way invite keys are matched. Another group's join mail stays pending.
- Integration test (`groupDelete.int.test.ts`): a group with a declined join request whose `joinDeclined` email is pending is deleted; that row is `skipped` with `groupDeleted`, and a pending join email for another group is untouched.

## Wave 32

One wrong-data fix, held until tags-4 wave 1 (whose hot file it is) landed in dev. All test data fictional. No migration.

### Slice 104: a settings refresh keeps the server's providers layout (B-1087)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/app-shell.md · Tests: unit

`refresh` in `apps/web/app/lib/app-shell/me.ts` caches the server's settings after `rpc.me.get()`, but its `cacheSettings` call lists every field except `providersView`, so a providers layout changed on another device never reaches this device's cache (`risa backlog show B-1087`, found by tags-4 slice 2).

- Add `providersView: me.providersView` to that `cacheSettings` call, beside `tagsView`. Nothing else in the refresh changes.
- Unit test (`me.test.ts`): a refresh whose `me.get` answers with a `providersView` other than the cached one leaves the server's `providersView` in the cache (the same shape as the existing refresh tests for the other fields).

## Wave 33

One wrong-markup fix found by care-booklet slice 2. It touches only `components/medications/`, outside every running topic's hot files. All test data fictional. No migration.

### Slice 105: print blocks get unique heading ids (B-1094)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/medications.md · Tests: component · Check: apps/web/app/components/medications/printBlocks.browser.test.tsx

`PrintAllergies` and `PrintConditions` (`apps/web/app/components/medications/`) hard-code `id="print-allergies"` / `id="print-conditions"` on their `<h2>` and point `aria-labelledby` at them, so a page that renders either block twice (the care booklet's front page and its medication list) duplicates the ids and each section can be labelled by the other copy's heading (`risa backlog show B-1094`).

- In each block, take the heading id from React's `useId()` and use it for both the `<h2 id>` and the section's `aria-labelledby`. Keep `data-print-section`, `data-print-allergies` and `data-print-conditions` exactly as they are (print CSS, `MedicationSheet.tsx` and tests select on them). Nothing else changes.
- Component test (new `printBlocks.browser.test.tsx`): render each block twice on one page (fictional allergies and conditions); every `id` on the page is unique, and each section's accessible name comes from its own heading (`aria-labelledby` resolves to an `<h2>` inside that same section).

## Wave 34

Three items: the project-data check failing on dev (B-1101), and two from a Codex review of fixes-ui slice 116 (B-1084) on the timeline's ⋯ delete of a med round (B-1100, B-1099). Slice 108 runs after 107 merges (same hook, `usePassLogRemoval.ts`).

### Slice 106: the project-data check passes again after the inbox moved to its store (B-1101)

Stack: no · Reads: plans/fixes-rules.md, docs/agents/project-config.md · Tests: unit · Check: scripts/project/project-data.test.mjs

Since b7de742c5 (the inbox moved to its store, `risa.json`'s top-level `inbox.repo`) the old plans inbox file is gone, but `risa.json` still names it as `paths.inbox`, and `scripts/project/prompt-golden.txt` no longer matches the rendered prompts. `RISA_CONFIG=$PWD/risa.json risa project-check` prints both problems; CI's `project-data.test.mjs` fails on dev (`risa backlog show B-1101`).

- Drop or correct `paths.inbox` as the tool now expects (read `risa doc project-config` for the inbox store's keys; don't recreate the old inbox file). Then regenerate the golden (`project-check.mjs --write-golden`, as the check says) and read its diff: it should show only the inbox move's prompt changes; anything else, say so in the hand-off.
- `RISA_CONFIG=$PWD/risa.json risa project-check` prints `project-check: ok`; `CI=1 pnpm exec vitest run scripts/project/project-data.test.mjs` passes; `pnpm test:tooling` passes. Tooling only: no app code.

### Slice 107: deleting a med round under a filter deletes the whole round (B-1100)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/medications.md, docs/domain/timeline.md · Tests: component

`TimelineEntryList.tsx` hands `usePassLogRemoval` only the doses its tag or search filter shows, so the ⋯ delete removes part of the round while the toast says the log was deleted (`risa backlog show B-1100`; Codex thread on `usePassLogRemoval.ts:33`).

- In `usePassLogRemoval`, resolve all of the round's live doses by group and pass log id from the local database (`passLogDosesQuery` in `lib/medications/passLogs.sync.ts`, as the pass sheet does) before the permission check, the Undo snapshot and `removeDoses`; the caller's filtered list no longer decides which doses go.
- Component test: a round of fictional doses, the timeline filtered so only some show; the ⋯ delete soft-deletes every dose of the round, and Undo brings them all back.

### Slice 108: Undoing a med round's delete restores the same doses (B-1099)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/medications.md, docs/domain/sync.md, docs/domain/data-layer.md · Tests: integration, component

The toast's Undo (`relogPassLog`) re-logs the doses through `logDoses` with new ids, credited to whoever undid it, and drops their `record_tag` links, because the server's `mayRestoreDose` (`packages/data/src/services/timelineEntryService.ts`) refuses a restore by the one who deleted it (`updatedBy === uploader`) and a deleted dose's words are scrubbed (`risa backlog show B-1099`).

- Undo restores the same rows: same ids, `createdBy`, `created_at`, and their tag links, through the services (write through them; RBAC in SQL). Read how other deletes' Undo restores (`todoService.restoreOccurrence` through `syncRegistry.ts`) and follow that shape rather than inventing one; keep the replay rules `mayRestoreDose` guards (B-627, B-719, B-726) intact for uploads that aren't an Undo. If the scrub on delete means the words can't come back on the server, say how the fix handles it in the hand-off.
- Integration test: a member deletes their own round and undoes it; the doses come back with the same ids, author and tags, and a plain replayed upload by the deleter still doesn't restore a dose.
- Component test: the ⋯ delete then Undo calls the restore path, not `logDoses`.

### Slice 109: the build's bundle budget passes again (B-1103)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/live-notes.md, docs/domain/components.md · Tests: unit

CI's build job fails on dev (run 46224088357, dev 763676fc): `pnpm build:budget` says "app: assets/noteYjs-*.js contains yjs (forbidden)" and "app 380897 B gzip over its 374604 B ceiling" (`scripts/build/budget.json`, `budget.mjs`). It blocks every landing (`risa backlog show B-1103`).

- Find what put Yjs in a chunk the `app` group counts (a static import of a live-notes module where a lazy one belongs, or a chunk now named into `app`), and move it back behind the lazy note editor boundary so `yjs`, `y-*`, `@tiptap/` and `prosemirror-` stay out of `entry` and `app`. Fix the cause; don't raise the ceiling or loosen `forbidden` (say in the hand-off what grew if the app group is still over once Yjs is out, and only then propose a ceiling with the numbers).
- `pnpm build && pnpm build:budget` passes on the slice tip; any unit test `budget.mjs` has stays green. Nothing in how notes load or edit changes.

## Wave 37

One item, from med-intervals slice 7's hand-off: the weekly print sheet ignores mid-week schedule changes (B-1120).

### Slice 110: the weekly sheet lays out each day by the schedule it had (B-1120)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/medications.md · Tests: unit · Check: apps/web/app/routes/app/groups/medications/print/week/weeklySheet.test.ts

`loadWeeklyData` loads no schedule changes and `weeklySheet.ts` lays every day out by each medication's present `schedule` (`slotTimes(m.schedule, passes)`), so a clock or interval change mid-week prints the new lines on the days before it (`risa backlog show B-1120`). The med-intervals PRD says the sheet reads the timing each day had.

- Load the group's `medicationChange` entries from the sheet's first day on (as `lib/medications/dueDoses.sync.ts` does for `scheduleHistory`) in `loadWeeklyData` and `useWeeklySheet`, and build each day's lines from `scheduleHistory(...).slotsOn(day)` (`@caretook/data/schema`'s `scheduleHistory.ts`) rather than the present schedule. A week with no change prints exactly as today. Don't edit `packages/data/src/db/` (code-health-12's hot files): use `scheduleHistory` as it is; if it can't serve the sheet, say so in the hand-off.
- Unit test (`weeklySheet.test.ts`, fictional medications): a clock change and an interval change mid-week each give the old lines on the days before and the new lines from the change on; a week with no change is unchanged.

## Wave 39

One item, from fixes-ui slice 122's hand-off (B-1052): a todo Undo toast closed with its x keeps its offer alive (B-1125).

### Slice 111: a closed todo Undo toast ends its offer (B-1125)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/todos.md, docs/domain/components.md · Tests: component

`useTodoTick.ts` shows each tick's Undo in the shared toast, but nothing tells it when that toast closes, so after the user closes it with its x, `lib/todos/todoUndo.ts` keeps the offer for the rest of its 10 s and the next tick joins it: the new toast reads "Done: 2 to-dos" and its Undo reopens the earlier todo too (`risa backlog show B-1125`).

- When the Undo toast closes without its Undo (the x, or any dismissal other than a newer tick replacing it), end its offer (`clearTodoUndo(offer.key)`), so the next tick starts a fresh "Done: <title>" offer. A toast replaced by the next tick keeps joining as today; Undo and timeout behave as today.
- Don't edit `apps/web/app/lib/` (code-health-13's hot files): the fix lives in `components/todos/useTodoTick.ts` and, if the toast needs to say when it closes, a small addition to the shared queue in `components/ui/toastQueue.ts` (an `onClose` on `toast()` or similar, documented there), used through its public API. If it can't be done without touching `lib/`, say so in the hand-off.
- Component test: tick a fictional todo, close its toast with the x, tick another within 10 s; the toast reads "Done: <second title>" and its Undo reopens only the second. A second tick before closing still reads "Done: 2 to-dos".

## Wave 41

One item, from staging's failed reset run 46283259367: the wipe deletes from the append-only audit log (B-1135).

### Slice 112: staging's reset keeps the append-only audit log out of the wipe (B-1135)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/admin.md, docs/domain/data-layer.md · Tests: unit · Check: packages/data/src/db/resetStaging.test.ts

Since the audit log went append-only (B-332), the app role has no DELETE on `admin_audit_log` (`APP_APPEND_ONLY_TABLES` in `packages/data/src/db/roles/rolesSql.ts`), but `wipeStaging` (`packages/data/src/db/resetStaging.ts`) empties every public table not in `KEPT_TABLES`, so `DELETE FROM admin_audit_log` fails with permission denied (42501) and the whole reset rolls back (`risa backlog show B-1135`).

- `wipeStaging` leaves every table in `APP_APPEND_ONLY_TABLES` alone, as it does `KEPT_TABLES` (import the list; don't copy it), and its doc comment says so. Confirm from the migrations that the audit log's references to users and groups are `ON DELETE SET NULL`, so the wipe and the seeded-user delete still pass; if one isn't, say so in the hand-off and change no schema.
- Unit test (`resetStaging.test.ts`): the tables the wipe would empty never include an append-only table (pull the filter into a small exported helper if that's what makes it testable). `KEPT_TABLES`' own test stays as it is.

## Wave 43

### Slice 113: Jot reads a vital's unit or keyword on either side of the number, spaced or not (B-1148)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/assistant.md, docs/domain/timeline.md · Tests: unit · Check: packages/data/src/db/schema/assistant/quickEntry.test.ts

Jot's vitals parsing (`tokenize` and `readVitalValue` in `packages/data/src/db/schema/assistant/quickEntry.ts`) reads "97bpm" and "97 bpm" but not "bpm 97" or "bpm97", and "97 hr" but not "97hr" (`risa backlog show B-1148`). `tokenize` splits a keyword joined before its number only for `VITAL_SINGLE_WORDS`, and a word joined after its number only when it isn't in `UNIT_WORDS`; a unit before its number (`UNIT_WORDS`, `IMPLYING_UNITS`) isn't read at all.

- Every unit and keyword that names or implies a vital reads the same in all four forms: number then word with and without a space, word then number with and without a space. Where a word means two things ("hr": heart rate as a keyword, sleep hours as a unit), the joined form reads exactly as the spaced form does today; say in the hand-off which reading each ambiguous word gets. Readings that pass today keep passing (the existing tests stay as they are).
- Table test (`quickEntry.test.ts`): for every entry in `UNIT_WORDS` and `IMPLYING_UNITS` and every vital keyword, each of the four forms gives the same vital, value and unit; generate the rows from the lists so a new unit is covered without a new test.

## Wave 45

### Slice 114: The care booklet's todo sheet prints a clear, even step at every depth (B-1149)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/booklet.md, docs/domain/todos.md, docs/domain/components.md · Tests: component · Check: apps/web/app/routes/app/groups/booklet/todosPage.browser.test.tsx

The user says the printed todo list's nested indents look wrong (`risa backlog show B-1149`). In `apps/web/app/routes/app/groups/booklet/pages/todos.tsx`, `INDENT` is a fixed three-entry list (a row past depth 2 prints at depth 2's indent), and it pads only the title: the tick box stays in its own left column at every depth. `MAX_TODO_DEPTH` is 3 (depths 0 to 2), so the cap alone can't explain the report; look at the sheet at depths 0, 1 and 2 first (on screen and in print media) and say in the hand-off what was wrong.

- Every depth is indented one equal step further than its parent, computed from the row's depth (no fixed list, no cap), with the same step on screen and in print.
- A row's tick box is indented with its title, so a subtask's box sits under its parent's text as in the app's own trees (`components/todos/TodoTree.tsx`: "each level indented to the row's text"); a wrapped title stays in line with its first line, right of the box. Reuse `TickBox` (`WriteIn.tsx`); the due, who and initials columns and the write-in rows' boxes don't move.
- `todoSheet`'s rows, order and depths, and the `data-*` hooks, stay as they are.
- Component test (`todosPage.browser.test.tsx`): a tree four rows deep (a depth past the cap, as a row can arrive) has equal steps between consecutive depths for both box and title, top-level boxes line up with the write-in rows' boxes, and the same holds with print media emulated if the harness can (say so if not). Existing tests keep passing.

## Wave 46

### Slice 115: the connector's read tools say each record's id in their text (B-1164)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/connectors.md, docs/domain/tags.md · Tests: integration · Check: packages/api/src/connectors/readTools.int.test.ts

`protocol.ts` sends a tool's `text` and `structuredContent`; an assistant that reads only the text gets no record id (the user on staging: it couldn't append to an event) and no cursor ("More: call again with nextCursor." without its value). `risa backlog show B-1164`.

- One shared form for an id on a text line and one for the next page's cursor (its real value), as small helpers (in `readSupport.ts` or a file beside it), used by `list_timeline`, `search`, `upcoming`, `list_todos`, `list_medications`, `list_providers`, `list_tags`, `tagged_items` and `recipient_profile` (its conditions). Every id another tool takes as an input is there: entries, events, todos, medications, providers, tags and conditions, and the member ids `list_timeline`'s `authorId` takes (each author once, not per line).
- Other ids in those tools' structured output (linked events and entries, a todo's parent, a prescriber, pharmacy or practice) are there too where the text mentions that record; the test names any it leaves out, with why.
- The structured output, the page sizes, the tools' inputs and what is never returned (members' contact details and the rest of the doc's _Never returned_) don't change. Say the largest page's text size before and after in the hand-off.
- `todays_doses`, `dose_schedule`, `past_doses`, `latest_vitals` and `group_overview` are not edited (the first two are med-intervals-2's hot files): the test keeps them in one named pending list pointing to B-1167, as do any of `list_groups`' gaps. Don't touch `assistantActionService.ts`.
- Integration test: a loop over every read tool in the registry, each run on a seeded group with data for it, fails when an id in its structured output isn't in its text, or when `nextCursor` is set and its value isn't in the text; a new read tool is covered without editing the test. Update the exact-text assertions the change moves. Keep the diff to about 12 files; say so in the hand-off if it needs more.

### Slice 116: a quoted phrase with a hyphenated word matches after another word (B-1165)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/search.md · Tests: unit, integration · Check: packages/data/src/domain/search/search.test.ts, packages/data/src/services/search.int.test.ts

Postgres indexes "Dentist follow-up visit" as `dentist:1 follow-up:2 follow:3 visit:5`: the compound token takes a position, so `dentist <-> follow` fails and the search `"dentist follow-up"` finds nothing (`risa backlog show B-1165`). `tsTerm` in `packages/data/src/domain/search/search.ts` builds the query, for the app's server search and the connector's `search` alike.

- `"dentist follow-up"` finds "Dentist follow-up visit" on the server, and so do a hyphenated word in the middle or at the end of a phrase, two hyphenated words in one phrase, a typed `x-ray` on its own, and an excluded phrase (`-"dentist follow-up"` leaves it out). A spaced title ("Dentist follow up") still matches the same queries, and `"dentist follow up"` still matches the hyphenated title.
- Fix it in the query, no migration or reindex: take a phrase's words with and without the compound's extra position (alternatives, or a distance), at most a few per term so a long phrase can't grow the query without bound. Keep the hyphen information `parseSearch` needs for that without changing what the device match (`toFtsMatch`) builds. A phrase's words stay in order and near each other: "dentist visit for a follow-up" isn't matched by `"dentist follow-up"`.
- Check the device (FTS5) side with the same cases and fix it only if one fails; say which in the hand-off. Use fictional titles.
- Unit tests for the built query and integration tests against Postgres for the cases above (the same list drives both sides where the harness allows).

## Wave 47

Four code fixes from the 2026-11-21 review, moved here from hosting on the user's word. Anything set or run on a live service (Vercel, Neon) is the user's step: name it in the hand-off, never do it.

### Slice 117: a migration the migrator would skip fails a test and the deploy (B-344)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/data-layer.md · Tests: unit, integration · Check: packages/data/src/db/migrate.test.ts, packages/data/src/db/migrate.int.test.ts

Drizzle 0.45's migrator compares each journal entry's `when` with the last applied row only, so a migration renumbered behind a later one is skipped in silence (`risa backlog show B-344`). Nothing guards it.

- Unit test: in `migrations/meta/_journal.json`, `idx` runs 0..n-1, `when` strictly increases in file order, and every entry has its `.sql` file and every `.sql` file an entry. If today's journal fails, change nothing in `db/migrations/` (med-intervals-2's hot files): stop and report it in the hand-off.
- After `migrate()` applies, it checks that every journal entry's `when` is in `drizzle.__drizzle_migrations` (`created_at`); a missing one returns an `AppError` naming the missing tags (a new code in the db area's error part), so `datastore:migrate` and the deploy fail. Extra rows in the table are fine (a dev database from another branch). It compares `when`, never counts or hashes.
- Integration test: on a migrated database, removing one middle row (inside a rolled-back transaction or a throwaway database) makes the check name that tag; a complete one passes.
- Don't change how drizzle applies migrations (one transaction). `ops/runbook.md` says one each: name the line in the hand-off; the orchestrator fixes it.

### Slice 118: a Vercel server without APP_ENV refuses instead of failing open (B-346)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/api.md, docs/domain/notifications.md · Tests: unit · Check: apps/web/app/.server/deployEnv.test.ts, packages/notifications/src/notifications.test.ts

`serverDeployEnvProblems` (`apps/web/app/.server/deployEnv.ts`) returns no problems when `APP_ENV` is unset, and `packages/notifications/src/config.ts` applies the mail allowlist only when `APP_ENV` is exactly `staging`, so a missing or mistyped `APP_ENV` in Vercel turns off both (`risa backlog show B-346`).

- With `VERCEL` set (Vercel sets it to `1` in its builds and functions) and `APP_ENV` unset or blank, `serverDeployEnvProblems` reports `APP_ENV` and the server answers 503. Without `VERCEL`, unset still checks nothing (dev, tests, check builds). Prerender requests stay exempt, as now; confirm `vercel build` (which may set `VERCEL`) still prerenders.
- Mail: in production the allowlist is off only when `APP_ENV` is exactly `production`, or when it's unset and `VERCEL` is unset as well (say why if a caller needs that second case; drop it if none does). Anything else in production applies the allowlist. A check build keeps its behaviour.
- Unit tests for each case, both files. Names only in logs, never values.
- The seed guard's trust in the label is not in scope: say in the hand-off what `seedRefusal` would need, for a new item.

### Slice 119: the datastore scripts never print a failure's raw cause (B-349)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/data-layer.md · Tests: unit · Check: packages/data/scripts/run.test.ts

`packages/data/scripts/run.ts` prints `res.cause`, which for a database failure carries the query and its parameters (staff emails, reasons, seed password hashes), into public Action logs (`risa backlog show B-349`).

- It prints the error's code and message, and of the cause only what can't hold a value: its class and the Postgres `code` (and constraint or table name when the driver gives them). Never `message`, `detail`, `hint`, `query`, `parameters` or `stack`. Reuse `logError`'s safe form (`packages/data/src/logging`) if it fits, rather than a second one; if the AppError's own `message` can embed the cause's, say so and drop it too.
- Check the other scripts in `packages/data/scripts/` and the workflows' entry points for the same leak (a thrown error reaching Node's default printer counts: `run` should catch it); fix those in scope, list the rest in the hand-off.
- Unit test: a fake failure whose cause holds a marker in `message`, `detail`, `query` and `parameters`, returned and thrown, prints none of the markers and exits 1.

### Slice 120: lock and statement timeouts for migrations and the app role (B-345)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/data-layer.md · Tests: unit, integration · Blocked by: 117 · Check: packages/data/src/db/migrate.int.test.ts, packages/data/src/db/roles/rolesSql.test.ts

No timeout is set anywhere (`git grep lock_timeout` is empty), so a migration waiting behind a long lock blocks every later query on that table (`risa backlog show B-345`).

- `migrate()` runs with `lock_timeout` 5s on the connection that applies the SQL (set in the session it uses, not on the pool for good), so a blocked migration fails and can be rerun; no `statement_timeout` there. Integration test: with another connection holding a lock on a table, a DDL statement run the same way fails with `55P03` instead of waiting.
- `rolesSql` sets on the app role `lock_timeout` 10s, `statement_timeout` 30s and `idle_in_transaction_session_timeout` 60s, only when they differ (a rerun changes nothing). The migrations role may lack the right to alter the app role on Neon: `insufficient_privilege` there raises a warning naming the statement to run as the owner, and never fails `db:roles` or the deploy. Nothing for the migrations or replication roles.
- Check that no app-role work runs past those limits (the seed, `resetStaging`, the cron sweeps, search backfill, the replication role is separate); anything that could is named in the hand-off and, where it's one statement in one place, sets its own longer `SET LOCAL`.
- Out of scope: `NOT VALID` constraints (a new item if you think it's worth one). No change under `db/migrations/`.

## Wave 48

Log leaks and purges found by wave 47's slices. A tool call that's denied is not retried or reached another way: stop and say in the hand-off what was denied. Anything set or run on a live service is the user's step.

### Slice 121: logError keeps no line of a multi-line message (B-1174)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/api.md · Tests: unit · Check: packages/data/src/logging.test.ts

`framesOf` (`packages/data/src/logging.ts`) keeps every stack line matching `^\s+at `, so a message with a line such as `  at 12 Oak Street` reaches the server log (`risa backlog show B-1174`; by reading: confirm with a failing test first).

- A frame is kept only from after the stack's own message (the stack starts with the class name and the message: cut that exact prefix), and only when it has a frame's shape (a path with line and column, or `native`, `<anonymous>`, `index N`). When the prefix isn't there (a message changed after the throw), keep only lines of the strict shape whose text isn't in the message; if that can't be told apart safely, keep none.
- Unit tests: a marker in a message's second line starting with `at`, one shaped like a real frame (`at x (/a/b.ts:1:2)`), the same in a cause, and a message changed after construction: none is printed. A real error's frames still are.

### Slice 122: Better Auth's own log lines carry no values (B-1175)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/auth.md, docs/domain/api.md · Tests: unit, integration · Check: packages/auth/src/authLogger.test.ts

`betterAuth({…})` in `packages/auth/src/auth.ts` sets no `logger`, so its default prints whatever it's given, a raw `DrizzleQueryError` with its query and params included (`risa backlog show B-1175`).

- A `logger` in its own file (`packages/auth/src/authLogger.ts`) whose `log(level, message, ...args)` prints through `logError`/`formatErrorLog`: a fixed event, the first Error among the arguments as that function describes it, nothing else of `args`. Read Better Auth 1.7.25's source for the option's shape and which messages it builds from values: a message isn't a constant, so print it only if it matches a known fixed text, or print none of it. Levels stay as today (what's silent stays silent).
- Find what doesn't go through that option (a plugin with its own logger, the oauth-provider's "could not seed resources", `onAPIError`, better-call's router printing a thrown error): cover what config can cover, list the rest in the hand-off.
- Unit test: an Error whose message, query and params hold a marker, and a message holding one, print none. Integration test: a failing database call through the instance prints no marker.

### Slice 123: the staff access workflows show no email or reason in their logs (B-1176)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/admin.md · Tests: unit · Check: scripts/deploy/workflows.test.mjs, packages/data/src/utils/adminGrantArgs.test.ts, packages/data/src/utils/dbAccessArgs.test.ts

`admin-grant.yml` and `db-access.yml` pass `inputs.email` and `inputs.reason` as a step's `env`, which Actions prints, and the scripts and job summary echo them (`risa backlog show B-1176`).

- Both workflows read the email and the reason inside `run` from `$GITHUB_EVENT_PATH` (`jq -r`), never `env` or `${{ }}` in the script, and mask each non-empty line of them with `::add-mask::` before anything else runs. The job summary names neither.
- The scripts (`adminGrant.ts`, `dbAccess.ts`) don't name the email in the run's name, success lines or errors, and the two `parse*Args` errors don't echo an argument's value. The audit log keeps recording both exactly as now.
- **Nothing about access changes:** no trigger, input, `environment`, `permissions`, secret, role, expiry, audit row, or the encrypted connection string's handling. The private database role name printed today stays (it says which role to revoke) unless it's built from the email: then say so in the hand-off.
- Unit tests in `workflows.test.mjs`: neither workflow has `inputs.email` or `inputs.reason` in any `env` or `run`, and each masks before its `pnpm` line. Args tests: an unknown argument's value isn't in the error. Running a workflow is the user's step.

### Slice 124: the cron purges delete in batches (B-1177)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/notifications.md, docs/domain/data-layer.md · Tests: integration · Check: packages/data/src/services/rateLimit.int.test.ts, packages/notifications/src/outbox.int.test.ts

`purgeSent` (`packages/notifications/src/outbox.ts`) and `rateLimitService.purge` each delete everything old in one statement; under the app role's 30s `statement_timeout` a large backlog would fail every run and never shrink (`risa backlog show B-1177`).

- Each table is purged by a shared helper: delete at most a batch by id (`id IN (SELECT … LIMIT n)`, each batch its own statement and commit), until a batch comes back short or a cap of batches per run is reached; the rest waits for the next run. The sweep's results and the cron's answer keep their shape (counts of what was removed).
- A purge that fails partway keeps what earlier batches removed. No `RETURNING` of more than ids; no migration, no new index.
- Integration tests: with a small batch, more rows than a batch are all removed and newer rows stay; with the cap reached, a run removes exactly the cap and the next run the rest. For the outbox and both rate-limit tables.

## Wave 49

The rest of the log leaks, and the dose tools' ids (free since med-intervals-2 landed). A tool call that's denied is not retried or reached another way: stop and say in the hand-off what was denied. Anything set or run on a live service is the user's step.

### Slice 125: the server render prints no error raw (B-1180)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/api.md · Tests: unit · Model: opus · Check: apps/web/app/entryServer.test.ts

`onError` in `apps/web/app/entry.server.tsx` calls `console.error(error)`, so a render error's message and values reach the server log (`risa backlog show B-1180`). The file exports no `handleError`, so React Router's default also prints a raw error for every failed loader, action and document (read its 8.5.1 source and confirm both, and what `onShellError`'s rejection then prints).

- `onError` logs through `logError` (through `~/.server/data`); an exported `handleError` does the same for what React Router hands it, and stays silent for an aborted request as the default does. Only the fields _Logging_ allows; no path, URL or params (ids and tokens ride in them).
- The native SPA build prerenders through this file: a failed prerender must still fail the build and say why in the build's own output. Keep that working and say in the hand-off how you checked it.
- Put what needs testing in a small module if the entry itself can't be imported in a unit test. Unit tests (in `apps/web/app/entryServer.test.ts`): an Error whose message, cause and extra fields hold a marker prints none of it, from `onError` and from `handleError`; an aborted request prints nothing; a thrown non-Error prints no value.
- The 4xx `ErrorResponse`s React Router passes to `handleError` aren't logged (as `logFailures` does).

### Slice 126: Better Auth's adapter messages outside an endpoint print no values (B-1181)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/auth.md, docs/domain/api.md · Tests: unit, integration · Model: opus · Check: packages/auth/src/authLogger.test.ts, packages/auth/src/authLogger.int.test.ts

Better Auth's core logger (the one its adapters import, not the `logger` option) has no setting outside an endpoint, so a message built there could print values (`risa backlog show B-1181`; by reading, and no path of ours found that reaches it).

- First find every `$context` call in our server code (`staffEmails.ts`, `tickets.ts` and the api test helper at least) and read in Better Auth 1.7.25's source what each reaches: which core-logger lines run, with what in them. List each with its verdict in the hand-off.
- **If none can print a value, change no code**: add an integration test that pins it (a failing database call through each of our `$context` paths prints no marker), and say in the hand-off that the item can be closed.
- If one can, cover it at the call (a fixed event through `logError`, the raw line kept from printing), without patching the package or replacing `console` globally; the unit test shows the marker absent. Anything that would need more than that: stop and say so in the hand-off.

### Slice 127: the connector's dose and overview tools say ids in their text (B-1167)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/connectors.md, docs/domain/medications.md · Tests: integration · Model: opus · Check: packages/api/src/connectors/readTools.int.test.ts

`todays_doses`, `dose_schedule`, `past_doses`, `latest_vitals` and `group_overview` leave record ids out of their text, so an assistant that reads only text can't act on what it read (`risa backlog show B-1167`; the rest of B-1164, slice 115).

- Each says every id in its structured output, and the next page's cursor, through `tools/textIds.ts` (`idSuffix`, `namedIdSuffix`, `moreLines`, `peopleLines`), in the form the other nine tools use. Read two of them first. Nothing about the structured output, the schemas, the scopes or the permissions changes.
- **Dose text stays unambiguous:** an id goes at the end of its line, after the dose, unit and time, never between them; a line's wording is otherwise as it is. Where one medication repeats on many dose lines, say its id once on its heading line if there is one.
- `IDS_PENDING_B1167` is removed with its uses, so the shared test covers all read tools; add a `said(...)` line for each of the five. An id left out needs its reason in `LEFT_OUT`.
- Update only test expectations in this file that the new text changes; another test file that breaks is named in the hand-off.

## Wave 50

The last leftovers of waves 48 and 49. A tool call that's denied is not retried or reached another way: stop and say in the hand-off what was denied. Anything set or run on a live service is the user's step.

### Slice 128: an invite sign-up writes the account and its password together (B-1186)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/auth.md · Tests: integration · Model: opus · Check: packages/auth/src/auth.int.test.ts

`signUpWithTicket` (`packages/auth/src/tickets.ts`) calls `createUser` then `linkAccount` outside a transaction: when the second fails, the new row stays without a password and the catch takes it for a concurrent sign-up (`risa backlog show B-1186`; by reading: confirm with a failing test first).

- The user row and its credential account are written in one transaction, the way `signUpWithAccessCode` does it: a failure leaves neither, and is thrown or returned as an error (never `accountExists` or the link's "new account" answer). What `createUser` and `linkAccount` set or run today (read Better Auth 1.7.25's source: hooks, defaults, normalized email, `emailVerified`, `createdBy`/`updatedBy`) is kept; say in the hand-off what each did and how it's kept.
- A true concurrent sign-up with one inbox (one address, or two aliases) still answers as now, for an email invite and for a link. The legal acceptance stays after the commit, as `recordInviteSignUp` says. The limits, the hashing before the lookup and the link's use count don't move. A failure that isn't the unique email key is never looked up as "taken".
- Keep the error's logging as it is: no value of it printed (docs/domain/api.md, _Logging_; `authLogger.int.test.ts` pins the failing path and may need the new one; name it in the hand-off if so).
- Integration tests: the credential write fails (email invite, and link) and no user row is left, the answer isn't "exists" or "created", and a second try with the same invite then succeeds and can sign in; two concurrent sign-ups with one inbox leave one account with a password.

### Slice 129: a render error inside a Suspense boundary is logged for bots and the SPA shell (B-1187)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/api.md · Tests: unit · Model: opus · Check: apps/web/app/entryServer.test.ts

In `apps/web/app/entry.server.tsx`, `shellRendered` is set only in the ready callback, which is `onAllReady` for bots and the SPA shell, so an error after the shell is neither rejected nor logged there (`risa backlog show B-1187`; by reading: confirm with a failing test first).

- The shell counts as rendered at `onShellReady` in every mode; the response is still sent at the same point as today (`onAllReady` for bots and SPA mode). An error in the shell still rejects and is logged once, by `handleError`, never twice. The answer's status stays 500 for a bot whose content failed.
- A failed prerender of the native SPA shell must still fail the build and say why in the build's output (as slice 125 checked it); say in the hand-off how you checked it, and what an error inside a boundary does to the prerender before and after.
- Unit tests: a bot's document and SPA mode, each with an error inside a boundary, log it once with no marker; a shell error in each logs nothing from `onError`; a normal document is as it was.

## Wave 51

Leftovers of wave 50, and one from data-rights-2's review. A tool call that's denied is not retried or reached another way: stop and say in the hand-off what was denied. Anything set or run on a live service is the user's step.

### Slice 130: an access code's concurrent sign-up answers as an existing account (B-1194)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/auth.md · Tests: integration · Model: opus · Check: packages/auth/src/auth.int.test.ts

`signUpWithAccessCode` (`packages/auth/src/tickets.ts`) looks the inbox up only on `db:transaction`, but the unique email key's failure comes back as `baseModel:create`, so a concurrent sign-up is a 500 (`risa backlog show B-1194`; confirm with a failing test first).

- The lookup runs on `isInboxTaken(result)`, as `signUpWithTicket` does, and on nothing else: any other failure is returned as it is.
- The losing sign-up answers exactly as an address with an account does, in every state: a code the winner's redemption used up or made unusable, or a refused group, must be refused as `accessCodeService.refusal` says for that path, or the hand-off says why the two can't differ. The owner's email is sent once per losing sign-up, as now; nothing is left behind and the code's use count moves once.
- Integration tests: two concurrent sign-ups with one inbox (one address, and two aliases) leave one account, one group and one use, and the loser gets the existing-account answer; an unrelated failed write is returned as its own error with no lookup and no email.

### Slice 131: a one-use invite link can be retried after its account write fails (B-1195)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/auth.md, docs/domain/care-groups.md · Tests: integration · Model: opus · Check: packages/auth/src/auth.int.test.ts, packages/data/src/services/careGroupInvite.int.test.ts

Blocked by slice 130 (same file). A link's use is counted before the account is written, and `careGroupInviteService.ticketFor` refuses a used-up link before `useLinkForSignUp` can recognize the address's earlier use, so the person's retry is `ticket:invalid` (`risa backlog show B-1195`; confirm with a failing test first).

- (Changed at the send-back: letting a counted address retry a used-up link told a holder who had tried.) When this call counted a use and the account write then fails, other than on the taken inbox, the use is given back in one transaction under the link's row lock (marker taken, count less one), and the write's own error is returned. A used-up link answers as before, to every address.
- The use stays counted before the lookup and for an address with an account too; those and a lost race never get it back, and the answers and limits stay alike (B-333).
- Every other caller of `ticketFor` behaves as before. Leave `packages/data/src/services/linkSignUpUses.ts` alone (data-rights-2 changes it); if the fix needs it, stop and say so.
- Integration tests: a failed write gives the use back and the retry counts one; an address with an account and a lost race keep theirs; a release that fails still returns the write's error.

### Slice 132: a first-pass render error inside a Suspense boundary is logged (B-1198)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/api.md · Tests: unit · Model: opus · Check: apps/web/app/entryServer.test.ts

In `apps/web/app/entry.server.tsx`, React calls `onError` before `onShellReady` for an error thrown in a boundary on the first pass; the shell then succeeds, so neither `onError` nor `handleError` logs it (`risa backlog show B-1198`; confirm with a failing test first).

- Errors before the shell are held, logged through `logRenderError` at `onShellReady`, and dropped at `onShellError`, where the rejection reaches `handleError`. Each error is logged once, never twice, in every mode (normal, bot, SPA shell). If a boundary error is held and a different error then fails the shell, the shell's error is logged by `handleError`; say in the hand-off what happens to the held one and why.
- The answer's status and the point it is sent don't change; an aborted request prints nothing.
- The native SPA prerender still fails the build as today on a failing render, and now says why for a first-pass boundary error too; say in the hand-off how you checked it.
- Unit tests: a first-pass boundary error in each mode is logged once with no marker; a shell error logs nothing from `onError`; a boundary error followed by a shell error; the later-content cases of slice 129 stay green.

### Slice 133: mail skipped at a group's deletion is purged (B-1191)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/notifications.md, docs/domain/care-groups.md · Tests: integration · Model: opus · Check: packages/notifications/src/outbox.int.test.ts, packages/data/src/services/groupDelete.int.test.ts

`careGroupService.skipGroupMail` sets no `sent_at`, and `purgeSent` (`packages/notifications/src/outbox.ts`) filters on it, so those rows keep their recipient and bodies for good (`risa backlog show B-1191`; by reading: confirm with a failing test first).

- A row skipped as `groupDeleted` gets `sentAt` now, so it's purged on the usual schedule. Look for every other place that sets a terminal status without `sentAt` and list each in the hand-off.
- Rows already skipped with no `sent_at` are purged too, in the existing sweep and without a migration or a hand-run step: `purgeSent` falls back to the row's `updated_at` for a purgeable status with no `sent_at`. It stays batched and oldest first; say in the hand-off what index the delete uses. `pending`, `sending` and `failed` rows are never purged by this.
- Check what becomes of a row that is `sending` when its group is deleted (`skipGroupMail` touches only `pending`): it must not be sent again after the deletion if its claim goes stale. If that needs more than a small change here, change nothing for it and describe it in the hand-off for its own item.
- Don't edit `accountDeletionService.ts` (data-rights-2's).
- Integration tests: a skipped row gets `sentAt`; an old one with none is purged and a recent one isn't; `pending`, `sending` and `failed` rows of the same age stay.

## Wave 52

Leftovers of wave 51. A tool call that's denied is not retried or reached another way: stop and say in the hand-off what was denied. Anything set or run on a live service is the user's step. The repo is public: keep commit subjects, comments and docs about slice 134 general.

### Slice 134: a sign-up refuses input it can't store before it looks the address up (B-1202)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/auth.md · Tests: integration · Model: opus · Check: packages/auth/src/auth.int.test.ts

Input the sign-up accepts but the database refuses fails only where a row is written (`risa backlog show B-1202`; the confirming test is `git show 3a3e91aa1`, on `slice/fixes-bug/131`: bring the test over, never merge or push that branch).

- Every value a sign-up writes or looks up by is checked before anything is counted, hashed or looked up, so a refusal is the same for every address and spends nothing. Go through each value of each ticket kind (the group's fields too) and say in the hand-off what can still make its write fail.
- The check sits in one place every sign-up passes, not only in a form or an API schema. Reuse an existing error where one fits; `packages/data/src/errors/care-groups.ts` is data-rights-2's, so leave it alone.
- Valid input, non-Latin names and emoji included, signs up as before. An access code's refusals stay alike for both kinds of address.
- Integration tests, for a link and for an access code: the answer, the use count, the accounts and the mail are the same for an address with an account and for a new one.

### Slice 135: mail being sent when its group is deleted isn't sent again (B-1201)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/notifications.md, docs/domain/care-groups.md · Tests: integration · Model: opus · Check: packages/data/src/services/groupDelete.int.test.ts, packages/notifications/src/outbox.int.test.ts

`careGroupService.skipGroupMail` takes only `pending` rows, so a `sending` one with a stale claim, or whose send fails, can go out after the deletion; and the rows it skips keep their body until the purge (`risa backlog show B-1201`; by reading: confirm with failing tests first).

- A `sending` row stays `sending`, so a send that succeeds is still recorded (provider id, later bounces, the redaction), but it gets `expires_at` now: a stale claim or a retry is then skipped as `expired` by the code already there. If that doesn't hold in some order of events (the claim read before the deletion commits, a lock wait), say which and fix only what is small.
- A row skipped at the deletion loses its HTML and text whatever its kind, as redacted mail does. Nothing else about it changes.
- Don't edit `accountDeletionService.ts` (data-rights-2's), add no migration. Note in the hand-off how the purge's undated statement plans (EXPLAIN on the test database); change nothing for it.
- Integration tests: a stale `sending` row and a failed send of a deleted group are never sent again and end blanked; a send that succeeds is recorded as sent; another group's mail is untouched; a skipped row has no body.

## Wave 53

The user asked for both (Status, _From the user_). A tool call that's denied is not retried or reached another way: stop and say in the hand-off what was denied.

### Slice 136: signed-out account pages show the marketing header in a browser (B-1206)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/auth.md, docs/domain/marketing.md, docs/domain/components.md · Tests: component · Model: opus

Sign-in, reset password, verify email, invite and join all sit in `AuthCard` (`apps/web/app/routes/account/AuthCard.tsx`), which has no header. Show the marketing one (`routes/marketing/layout/MarketingHeader.tsx`) above the card, in one place, so all five get it.

- Reuse `MarketingHeader` itself (moved to a shared place only if an import rule needs it); no second header, no copied links.
- Shown in a browser; not in the installed PWA (`display-mode: standalone`, decided in CSS so the server-rendered page never flashes it; the existing `STANDALONE_QUERY` uses the same query), and not in the native build (marketing routes are web only). Native must not bundle links that don't exist there.
- The card stays centered in what's left of the screen, and the page doesn't scroll just because of the header at a phone height where it fits. Hidden, the layout is as today.
- One `main` per page, a skip link if the header puts links before it (reuse marketing's), and the mobile menu works. The header's own Sign in link staying on `/sign-in` is fine.
- `MarketingHeader`'s look on marketing pages is unchanged. Marketing analytics must not load on these pages (Compliance); say in the hand-off how you checked. No new app chunk loads on marketing pages.
- Don't change what any form does, and leave `packages/auth` alone.
- Component tests: each of the five pages shows the header; it's hidden in standalone; absent in the native build.

### Slice 137: text on solid primary in dark reaches 4.5:1 (B-1197)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/ui-kit.md, docs/domain/components.md · Tests: unit, component · Model: opus

`primary-content` on solid `primary` in dark measures about 4.13:1 (slice fixes-ui/143, on the tabs' count badge).

- Measure first, in both themes, with the real computed colors: `btn-primary` (rest, hover, focus, active), `bg-primary` surfaces, the count badge, the Jot pen on its disc. Say which are under 4.5:1 for text (3:1 for icons).
- Fix the token in one place (`apps/web/app/app.css`, the dark theme), by the smallest change that brings every text pair to 4.5:1. Prefer changing `primary-content`; change `primary` itself only if that can't reach it, and then check everything derived from `primary` (`primary-ink`, nav fills, Jot, focus outline). Light is unchanged unless it fails too.
- Put a table in the hand-off: token, old value, new value, and the measured contrast before and after per surface. The orchestrator copies it into the report.
- Test: the contrast of each pair in both themes, computed from the real CSS (look for an existing contrast test to extend).
- Stay out of `components/quick-entry/` and the other hot files of quick-entry-4.

### Slice 138: cancelled by the user before it started (B-1208)

## Wave 54

A tool call that's denied is not retried or reached another way: stop and say in the hand-off what was denied.

### Slice 139: the marketing header's phone menu opens and closes with motion (B-1209)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/marketing.md, docs/domain/components.md · Tests: component · Model: opus

Edits the header slice 136 reuses. `MarketingHeader`'s menu below `md` appears and disappears at once (`hidden={!open}`). The user wants motion, and likes that the menu is fast.

- The panel opens and closes with a short slide or height change plus fade, using `docs/domain/components.md`'s _Motion_ rules and tokens (`--motion` for what opens and closes, unless `--motion-fast` fits "quick" better: say which and why; the existing shared way if there is one, before a new one). Reduced motion: none.
- Closed, the panel is out of the tab order and hidden from assistive technology as today (during the closing motion too), and it adds no height. A tap during the motion works: it reverses, never blocks.
- The menu's content, links, Escape, focus return and close-on-choose don't change, and neither does `md` and up. It works the same on the account pages (slice 136). No script-driven animation, no dependency; a prerendered page shows no flash or motion on load.
- The header doesn't shift the page's content differently from today.
- Component tests: opening and closing end in the right state; a closed menu's links are unreachable by Tab, also mid-close; a quick double tap; reduced motion has no transition.

### Slice 140: deleting a medication leaves its page and sheet, even when the live row is first (B-1214)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/medications.md · Tests: component · Model: opus

Prove it first. The orchestrator's reading says both callers of `MedicationStatusActions` are already safe: `medication/route.tsx` leaves on the live row (`removedHere`, set by `onSubmit`), and `medications/edit/route.tsx` closes on its own `gone` effect and keeps the actions mounted.

- Component tests in `medicationForm.browser.test.tsx` (the page and the sheet): the live query shows the delete before the action answers, and the action answers before the live query; each ends on the list, once, with the medication gone, and the sheet asks no "Discard changes?". Make the order certain (hold the write's answer, or the query), never by timing; check an existing test doesn't already cover a case.
- If all pass, change no app code: hand off with the tests only. If one fails, the smallest fix in that route or the component (the pattern: the caller that stays mounted owns the outcome, as `medication/route.tsx` does), never in `routes/app/groups/period/` (fixes-tooling's).
- A refused delete changes nothing and keeps its message.

## Wave 55

### Slice 141: a refused Delete on the medication page doesn't hide a later delete by someone else (B-1215)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/medications.md · Tests: component · Model: opus

By reading, not tested: `medication/route.tsx` sets `removedHere` when Delete is sent and a refusal never clears it, so another member's later delete goes to the list silently instead of showing the deleted page.

- Prove it first: a component test in `medicationForm.browser.test.tsx` (its `describe("deleting, whichever comes first")` has the harness): a refused delete on the page, the dialog closed, then the row deleted by someone else; the page stays and says it was deleted. If it passes, change no app code and hand off the test.
- The fix: the flag is cleared when the write is refused, and only then: a delete in flight still leaves for the list whichever of the row and the answer is first (the existing tests pass unchanged). A retry after a refusal that succeeds leaves for the list (test). A delete and a refusal that arrive in either order: never two navigations.
- Keep to `routes/app/groups/medication/`, `components/medications/MedicationStatusActions.tsx` and the test. The edit sheet's behaviour doesn't change.

### Slice 142: a refused Delete or skip on the todo page doesn't hide a later delete by someone else (B-1218)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/todos.md · Tests: component · Model: opus

By reading, not tested: `todo/route.tsx` sets `removedHere` from `TodoMenu`'s `onDelete`, called before `removeTodo` or `skipTodo`, and a refused or thrown write never clears it.

- Prove it first: a component test in `todo.browser.test.tsx` (or a file beside it): a refused delete, then the todo deleted by someone else; the page stays and says "This todo was deleted." The same for a refused skip, and for a write that throws. If they pass, change no app code and hand off the tests.
- The fix: the flag is cleared when the write is refused or throws, and only then; a delete in flight still leaves for the list whichever of the row and the answer is first. A retry that succeeds leaves for the list (test). The error message stays as it is.
- Keep to `routes/app/groups/todo/`, `components/todos/TodoMenu.tsx` and the tests, never `lib/todos/` (code-health-7's). Callers of `TodoMenu` without `onDelete` don't change.

### Slice 143: CI's hang watchdog keeps one timer per project and file (B-1219)

Stack: no · Reads: plans/fixes-rules.md · Tests: unit · Model: opus

Confirmed in `scripts/ci/progress-reporter.mjs`: `timers` is keyed by file only, so when `web:components` and `web:components:ny` overlap on one file the second start overwrites the first timer, the first end clears the second's, and the first is never cleared: it stops the shard 300 s after the file's first start with every test passed (runs 46346568248, 46348949183, 46350046576: `timelineHeader.browser.test.tsx`).

- Timers are keyed by the project (`testModule.project.name`) and the file. A truly hung module is still stopped at its own limit, named by its file in `timedOut` as today.
- `hungFiles`: a file started in two projects and finished in one, in a run killed from outside, reads as hung (today the `Set` of finished files hides it), listed once. The progress file's shape stays what `verdict.mjs`, `blame` and the tooling read: paths, no project names in them. A file that ran and finished in both is not hung.
- Tests, beside the existing ones (find them: `test-job.test.mjs` or `verdict.test.mjs` cover this file): two modules of one path overlapping, ending in either order, leave no timer; the same with one that never ends is still stopped at its own limit, and not at the other's; `hungFiles` for a repeated path. Fake timers through `ReporterIo`, never real waits. Show the first test failing on today's code.
- Keep to `scripts/ci/progress-reporter.mjs` and its tests. The limit, the workflow and the other CI files don't change. `pnpm test:tooling` passes.

### Slice 144: a deleted medication's page shows no Edit and no actions menu (B-1220)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/medications.md · Tests: component · Model: opus

By reading, not tested: `medication/route.tsx` gates the header's `actions` on `canWrite` only, so a deleted medication's page still offers Edit and the ⋯ menu, Delete included (Delete there answers ok and writes nothing).

- Prove it first: a component test in `medication/medication.browser.test.tsx`: opened already deleted, and deleted by someone else while open, a writer's page says "This medication was deleted." and shows neither Edit nor the ⋯ menu. If it passes, change no app code and hand off the test.
- The fix: the header's actions need `canWrite && !deleted`, as the tags and editors beside them do.
- The actions then unmount when the row shows the delete. A delete made here still leaves for the list whichever of the row and the answer is first; someone else's delete with the Delete dialog open closes it and the page says it was deleted (test); no error is thrown by an answer that arrives after the unmount. Slice 141's tests in `medicationForm.browser.test.tsx` pass unchanged; if one relies on the actions staying mounted, say so in the hand-off before changing it.
- Check what Edit (its route already sends a deleted one to the tab) and Restart do on a deleted medication, and say so in the hand-off; change nothing there. Correct a comment only where it's still wrong.
- Keep to `routes/app/groups/medication/`, `components/medications/MedicationStatusActions.tsx` (comments only) and the tests.

## Wave 57

### Slice 145: focus goes to the deleted notice when someone else's delete takes the control that had it (B-1223)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/ui-kit.md · Tests: component · Model: opus

By reading, not tested: a record page's header actions (and its notes, tags and editors) unmount when the row shows someone else's delete, so a dialog or menu that closes with them has no trigger to give focus back to, and focus falls to `body`. Five pages say "This … was deleted.": medication, todo, entry, period, provider.

- Prove it first, per page, with component tests beside each page: focus in what unmounts (the ⋯ menu open, its Delete dialog open, or a focused Edit or field), then deleted by someone else. Wait for React Aria's own restore to finish, never a fixed time. A page that doesn't lose focus gets its test and no app change.
- The fix is one shared, opt-in way (an option on `Notice`, or a hook beside it that the pages use), never five copies: when the notice appears, or a dialog closing with it has finished, and focus is on nothing (`document.body`, or an element no longer connected), focus goes to the notice (`tabIndex={-1}`). Its action is then the next Tab. Other `Notice` callers don't change.
- Focus is never taken from someone: in the app's nav, a search box or any control still there, it stays. A page that was deleted from here still leaves for its list with no focus move on the way. Nothing moves on the first load of a page.
- A screen reader hears the notice once: if focus on a `role="alert"` element reads it twice, focus its action or say why not, in the hand-off.
- Look at `Sheet`'s `opener` restore before choosing the timing (it waits two frames); don't change `Sheet`. The focused notice has the app's visible focus ring only when the browser shows one for script focus.
- Keep to `components/ui/Notice.tsx` (and a file beside it), those five pages' `route.tsx` and the tests. Not `lib/todos/`, `lib/appointments/`, `lib/timeline/`, nor `routes/app/groups/todo/todoLinks.browser.test.tsx` (contract-migrations-3's). Past 12 files: stop and say how you'd split it.

## Wave 58

### Slice 146: a verification link with two-factor on goes to the code step (B-1222)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/auth.md, docs/domain/components.md · Tests: component · Model: opus

By reading, not tested: `verify-email/route.tsx`'s `clientLoader` checks only the error of a plain verification. With two-factor on, `twoFactorGate` (`packages/auth/src/twoFactorGate.ts`) confirms the address, makes no session and answers `twoFactorRedirect`; the page says "You're signed in", and Continue leads to sign-in without the code step, though the challenge's cookie is already set.

- Prove it first: a component test in `verifyEmail.browser.test.tsx` that opens a plain link answered `{ twoFactorRedirect: true, … }` and expects the code step with `next` kept. The test there that pins today's Continue link for this answer changes with the fix: say which in the hand-off.
- The fix: as `sign-in.tsx` does, `needsSecondFactor(data)` → `redirect(accountUrls.twoFactor(next))`. Reuse both helpers; `next` stays what `safeRedirect` gave. No new page, copy or state.
- Component tests also: with `next` left out, the code step has no `redirectTo`; a plain verification with no two-factor still says "Email confirmed" with Continue to `next`; a link opened while already signed in (the gate keeps that session, so no `twoFactorRedirect`) still reads as verified; expired and offline stay as they are.
- Read sign-in's own loader: a device with a stale cached user must still reach the code step, not bounce to `/app`. Say what it does; if it bounces, stop and say so before changing `sign-in.tsx` or `lib/auth/`.
- The email-change links (`?change=`) keep their behaviour: `EmailChangeResult.tsx` and `emailChangeLink.ts` don't change, and their tests pass unchanged. If an email change's confirm can also answer `twoFactorRedirect`, say what its page shows, in the hand-off only.
- Correct the route's comment ("confirms the address and signs the user in") where it's now wrong.
- Keep to `routes/account/verify-email/route.tsx` and its test. `packages/auth/` doesn't change.

## Wave 59

### Slice 147: a used verification link opened signed out offers Sign in (B-1227)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/auth.md, docs/domain/components.md · Tests: component · Model: opus

By reading, not tested: Better Auth answers a link whose address is already confirmed with `{ status: true, user: null }` and makes no session. `verify-email/route.tsx` reads that as verified and says "You're signed in", but Continue leads to sign-in. It happens to a link reopened signed out, to Back from the code step, and when a mail scanner opened the link first. The answer alone can't tell this from a fresh confirm (check that in the installed Better Auth), so the page asks for the session.

- Prove it first: a component test in `verifyEmail.browser.test.tsx` that opens a plain link answered `{ status: true, user: null }` with no session, and expects no claim of being signed in.
- The fix: after a successful plain verification that needs no second factor, ask the server for the session (`authClient.getSession`, uncached; a cached user or a stale session cookie cache must not count: say how you made sure). With a session, the page stays exactly as it is. With none, it keeps the "Email confirmed" title, says the address is confirmed and offers Sign in to `accountUrls.signIn("password", next)`, in the same `AuthCard`, `StatusMessage` and primary `Button`.
- When the session can't be read (offline, rate-limited, an error answer), the address is still confirmed: don't say signed in, don't say expired; show the signed-out version.
- Sign-in's own loader must not loop or bounce a signed-out device with a stale cached user; say what it does. If it bounces, stop and say so before changing `sign-in.tsx` or `lib/auth/`.
- Component tests also: with a session, "You're signed in" and Continue to `next`; with none, Sign in keeps `next`, and has no `redirectTo` when `next` is left out; a rejected session read; two-factor still goes to the code step without asking for a session; expired and offline verification unchanged. Existing tests that now need a session answer: name them in the hand-off.
- The email-change links (`?change=`) don't change: `EmailChangeResult.tsx` and `emailChangeLink.ts` stay as they are, and their tests pass unchanged.
- Correct the route's comment where it's now wrong. Keep to `routes/account/verify-email/route.tsx` and its test; `packages/auth/` doesn't change.
