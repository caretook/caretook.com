# Plan: Act first, Undo after

> Source PRD: [`plans/undo-first-prd.md`](undo-first-prd.md). User-story numbers (US) refer to it. Backlog items B-1040, B-1050. Topic `undo-first`; follow-on `undo-first-2` (PRD, _The whole plan_).

## Status

**From the user:** none yet in this topic.

**Landing mode:** run everything through (started run-through by the dispatcher, 2026-11-29). Slice agents on opus (real logic in every slice).

**Now:** wave 3 under way (2026-11-29): prd/undo-first synced with dev (CI lists only); B-1050 claimed; slice 6 worktree `undo-first-6` made, its agent (opus) handed off and merged as `30888a137`; B-1050 done. Gate: CI components run out; `roundtrip` failed at 6f (still expects the old rollup to finish the parent): slice 6 updated 6f (`a87eef1e2`), merged as `930b29640`; roundtrip passes. CI components run 46313191761 (`2db173b1`): brake: plan format (fixed here) and `todos.sync.browser.test.tsx` two tick tests deep-equal `completeTodo` without `parentReady`: fixed (`0a9729065`), merged; rerunning the gate. Docs to fold at landing: todos.md (rollup only reopens, `rollUp(tx, parentId)`, `completeTodo`'s `parentReady` incl. the `canCompleteTodo` check, moved from the hook to the sync layer), app-shell.md (`recordAction`'s `prompt`). Before: wave 2 landed in dev as `89d7b0744` (2026-11-29; PR #445, tier components, run 46311261140 verdict flake: `print.browser.test.tsx` weekly chart, not this branch's, filed B-1156; Codex out of credits, `--no-review`; browser checks phase2, roundtrip, live-notes passed; to-test `2026-11-29-1623-undo-first.md`). Docs folded (app-shell, medications, assistant, live-notes, timeline, todos). Wave 3 (slice 6, B-1050) is ready: slices 1 and 5 merged. Slice 6 notes: `todoRestore.int.test.ts`'s third test relies on the rollup completing a parent when its last open subtask is deleted: hand-complete the parent instead; `todos.sync.ts`'s `removeTodo`/`restoreTodo` call `planRollup`. The gate of wave 3 reruns `roundtrip`. Left for undo-first-2: `QuickEntryBox.tsx:32`, `EasyNow.tsx:17` comments still say 10 s (fixes-ui hot); `UpcomingList` still confirms its delete. Next plan: slices 4 (20 files) and 5 (13) were over the size hook's 12.

| Slice | Wave | State  | Merge into `prd/undo-first` (slice commits) |
| ----- | ---- | ------ | ------------------------------------------- |
| 1     | 1    | merged | `0da35f7da` (`b8d8f956e`, `58e91d506`)      |
| 2     | 2    | merged | `fcce9c580` (`17c18c9fc`)                   |
| 3     | 1    | merged | `f69657e1e` (`bf9c91f3b`)                   |
| 4     | 2    | merged | `ed3be760a`                                 |
| 5     | 2    | merged | `60fc096f8` (`9007100de`, `a569429f5`)      |
| 6     | 3    | merged | `30888a137` (`f9c9dd3bf`)                   |

**Backlog:** claim a slice's item when it starts; `risa backlog done` an item when its last slice merges. B-1040 is not done when this topic lands: its rest is `undo-first-2`'s item (the report names it).

| Item                            | Slices        |
| ------------------------------- | ------------- |
| B-1040 act first, Undo after    | 1, 2, 3, 4, 5 |
| B-1050 the parent waits for you | 6             |

## Architectural decisions

- **One Undo store** (`lib/app-shell/recentActions.ts`): every Undo on the device records an action there, and its toast is the one Undo display. Nothing else keeps an Undo's state; `passUndo`'s exports stay as a view over it so `useQuickEntry` doesn't change.
- **A delete stays a real soft delete.** The device keeps what the delete clears (content, rows changed alongside, the note's document as one Yjs update) in memory, and the Undo writes it back. No delayed or pending delete.
- **Only your own delete comes back:** one SQL rule in the soft-delete model (still deleted, `updated_by` is the actor, within the delete permission). A refused restore is `applied` with no write.
- **The rollup never completes:** `rollupOf` decides it, on both sides.
- **No migration, no new dependency, no new browser check. Loops don't edit docs.**

## How to run this plan

- **Waves:** (1, 3) → (2, 4, 5) → (6).
- **Gates:** each slice hands off on `risa check --quick "slice hand-off"`; quick checks between waves; the gate of wave 3 reruns `roundtrip` (todo steps) as it is.
- **Ownership:** slice 1 the store and the todo tick's use of it; slice 2 `passUndo`; slice 3 the server restore (soft-delete model, upload handler, timeline entry service); slice 4 the device entry restore and the entry delete hook; slice 5 the todo restore on both sides and `TodoMenu`; slice 6 the rollup and the tick's parent offer. Slices 1 and 6 both touch `useTodoTick.ts`, and slices 5 and 6 `todos.sync.ts`, in different waves. Slices 3 and 5 both touch `syncRegistry.ts`, in different waves.
- **Beside other topics:** `fixes-ui` (running) holds `components/quick-entry/`, `components/ui/Sheet`, `components/ui/Toast`, the keyboard hook, `lib/assistant/`, `routes/app/layout/`, `routes/app/groups/layout/`, `routes/app/groups/timeline/` and `app.css`. Only slice 4 edits there: `TimelineEntryList.tsx` and `timelineDoses.browser.test.tsx`, each only in a region of its own (the test: its `confirmDelete` helper and calls); its delete handler and `ConfirmDialog` block become one call to `useEntryRemoval` (all logic lives in `components/entry/`). No slice edits `components/ui/Toast*`: `toast()`'s `undo` and `action` already carry Undo and Mark done. `fixes-bug` holds `resetStaging` only.

---

## Slice 1: One Undo store, todo ticks first

Stack: no · Reads: docs/domain/app-shell.md, docs/domain/components.md, docs/domain/todos.md · Tests: unit, component · Blocked by: none · Check: apps/web/app/lib/app-shell/recentActions.test.ts

**User stories:** 4.

### What to build

`lib/app-shell/recentActions.ts` (new), as the PRD's _Implementation decisions_ (the recent-actions store) says. It provides `recordAction`, `undoAction`, `recentActions`, the subscribe/snapshot pair, `clearRecentActions`, `RECENT_UNDO_TOAST_MS` (20 s), `RECENT_ACTION_MS` (30 min) and a cap of 20 per user and group. The toast call and the clock are injected (default: `toast`/`dismissToast` from `components/ui`, `Date.now`). Fold `lib/todos/todoUndo.ts`'s joining into it as `join`: one key, the newest tick restarts the time, a tick in another group starts afresh. Keep `todoUndoLabel` (in `todoUndo.ts`, now holding only the label). `components/todos/useTodoTick.ts` records each tick through it, keeping B-1125's rule that a toast closed with its x ends the offer. `lib/auth/forgetUserData.ts` gains a call to the store's clear (the new export above). Move `todoUndo.test.ts`'s joining cases into the new test.

### Acceptance criteria

- [ ] Unit test `recentActions.test.ts` (new): record, list newest first, expiry at 30 min, the cap, `join` (two ticks within 20 s share one entry and label; another group's doesn't), `undoAction` runs once, a failed undo records a retry toast, `clearRecentActions`.
- [ ] The existing `todoUndoClose.browser.test.tsx` and `todoTickFailure.browser.test.tsx` pass unchanged apart from the 20 s time.

**Blocks:** 2, 4, 5, 6.

## Slice 2: Doses, passes and quick entry on the one store

Stack: no · Reads: docs/domain/medications.md, docs/domain/assistant.md, docs/domain/components.md · Tests: unit · Blocked by: 1 · Check: apps/web/app/lib/medications/passUndo.test.ts

**User stories:** 4.

### What to build

`lib/medications/passUndo.ts` keeps every export and signature (`offerUndo`, `undoFor`, `clearUndo`, `subscribeUndo`, `undoSnapshot`, `doseUndoLabel`, `UNDO_MS`) but stores its offer as a recent action (`recordAction` with `data` carrying `doseIds`, `entryIds` and `place`), so a newer action replaces it as today. `UNDO_MS` is 20 s. An offer with a `place` shows only in its `PassUndoStatus` (no toast, as today); one without shows where it does today. `components/medications/usePassLog.ts` keeps calling `offerUndo`. `components/quick-entry/` and `routes/app/groups/timeline/` (`fixes-ui`'s hot folders) are not edited: `usePassLogRemoval` keeps its own toast until `undo-first-2`.

### Acceptance criteria

- [ ] Unit test `passUndo.test.ts` (updated): its cases pass at 20 s; an offer appears in `recentActions(groupId)` with its label; `clearUndo` removes it from the store; `clearRecentActions` ends it.
- [ ] The existing quick entry and Given all component tests pass unchanged apart from the 20 s time.

**Blocks:** none.

## Slice 3: The server brings back your own delete

Stack: no · Reads: docs/domain/data-layer.md, docs/domain/sync.md, docs/domain/timeline.md, docs/domain/live-notes.md · Tests: integration · Blocked by: none · Check: packages/data/src/services/restoreOwnDelete.int.test.ts

**User stories:** 2, 5, 6.

### What to build

As the PRD's _Implementation decisions_ (restoring your own delete) says. `packages/data/src/models/base/softDeleteModel.ts` gains `restoreOwnDelete(id, content, args)`, generalised from `timelineEntryModel.restoreOwnDelete`, which then uses it. The rule, in SQL: the row is deleted, `updated_by` is the actor, and it is inside the table's delete permission. `packages/data/src/services/timelineEntryService.ts` gains `restoreOwn(ctx, id, content)` for every kind: a dose keeps `restoreOwnDose`'s checks (fold it in), an event queues its calendar push as the dose's does, and a refused or non-own restore returns null. `packages/api/src/syncRegistry.ts`: the soft-delete spec gains an optional `restore`; a PATCH with `deleted_at` cleared and content calls it (the timeline entry's spec names `restoreOwn`), and a null means `applied`. The note's document comes back through the ordinary `note_update` upload once the entry is live (the existing `appendUpdate`): this slice's test proves that order.

### Acceptance criteria

- [ ] Integration test `restoreOwnDelete.int.test.ts` (new): a caretaker's deleted note comes back with its title and body, and an `appendUpdate` after it restores the document's text. A dose's own Undo still works. Another member's delete, a live entry and a viewer change nothing. An Easy helper restores their own entry but not someone else's. The upload PATCH (`deleted_at: null` with content) through the registry reaches it.

**Blocks:** 4, 5.

## Slice 4: Entries delete at once, with Undo

Stack: no · Reads: docs/domain/timeline.md, docs/domain/live-notes.md, docs/domain/components.md · Tests: component · Blocked by: 1, 3 · Check: apps/web/app/components/entry/entryRemoval.browser.test.tsx

**User stories:** 1, 2, 5.

### What to build

`lib/timeline/timeline.sync.ts`: `removeEntry` returns what it kept, as the PRD's _Implementation decisions_ (device restores) says: the entry's row, the visits whose `rescheduled_to` it cleared, and its document (snapshot plus pending updates, encoded as one Yjs update with the helpers in `noteYjs.ts`). `restoreEntry(db, kept)` (new) writes the row back with `deleted_at` null and its content, puts back the reschedule links, then appends the document as a `note_update`, all in one local transaction. It refuses what `canChangeEntry` refuses. `components/entry/useEntryRemoval.ts` (new) deletes, records "Note deleted" / "Event deleted" / "<Kind> deleted" with `restoreEntry` as its undo, and reports a refusal. `routes/app/groups/entry/EntryPageHeader.tsx` drops its delete `ConfirmDialog` and uses the hook. `routes/app/groups/timeline/TimelineEntryList.tsx` is `fixes-ui`'s hot file: edit only its delete region (the handler and its `ConfirmDialog` block become one `useEntryRemoval` call), nothing else in it. The planner's `UpcomingList` is left for `undo-first-2`. Tests that waited for the removed dialogs change too: `routes/app/groups/timeline/timelineDoses.browser.test.tsx` (hot: only its `confirmDelete` helper and its two calls, a second region edit), `routes/app/groups/entry/entry.browser.test.tsx` (the entry page's Delete) and `routes/app/groups/planner/plannerEventReturn.browser.test.tsx` (`deleteFromMenu`, which goes through the entry page). A series visit still asks Only this visit or This and later; Only this visit acts at once, This and later keeps its confirm (PRD _Decisions_).

### Acceptance criteria

- [ ] Component test `entryRemoval.browser.test.tsx` (new): the timeline's ⋯ Delete on a note opens no dialog, the note leaves the list and the toast shows Undo; Undo brings it back with its words and notes text in the local database. Deleting an event that a visit was rescheduled to, then Undo, puts the link back. The entry page's Delete goes back to the timeline with the same toast. An Easy helper's own entry works the same way; a viewer sees no Delete.

**Blocks:** none.

## Slice 5: Todos delete at once, with Undo

Stack: no · Reads: docs/domain/todos.md, docs/domain/sync.md, docs/domain/data-layer.md · Tests: integration, component · Blocked by: 1, 3 · Check: packages/data/src/services/todoRestore.int.test.ts

**User stories:** 3, 6.

### What to build

`packages/data/src/services/todoService.ts`: `restoreOwn(ctx, id, content)` on the soft-delete model's rule, then the rollup for its parent. `packages/api/src/syncRegistry.ts`: the todo spec's PATCH, with `deleted_at` cleared on a row that isn't a repeating occurrence, calls `restoreOwn`. A repeating occurrence stays `restoreOccurrence`. `apps/web/app/lib/todos/todos.sync.ts`: `removeTodo` returns the todo and the live descendants it takes, as they were (before the device scrubs its own copy), plus their documents. `restoreTodo(db, kept)` (new) writes them back parents first, each one an upload of its own, then their documents. `components/todos/TodoMenu.tsx` drops its `ConfirmDialog`: Delete acts at once and records "Deleted: <title>" (and "and n subtasks") with `restoreTodo`. `RepeatDeleteDialog`'s choice stays: Delete and stop repeating acts at once with this Undo; Skip this one (`skipTodo`) acts as today and records no Undo (its restore would go through `restoreOccurrence`, which keeps a skipped row deleted while the chain has an open next).

### Acceptance criteria

- [ ] Integration test `todoRestore.int.test.ts` (new): a writer's deleted todo with two subtasks comes back row by row with titles and notes. Another member's delete and a viewer change nothing. A restored subtask under a done parent reopens it.
- [ ] The existing todo menu component tests are updated: no dialog, the toast's Undo brings the tree back in the local database; Skip this one shows no Undo.

**Blocks:** 6.

## Slice 6: The parent waits for you

Stack: no · Reads: docs/domain/todos.md, docs/domain/connectors.md · Tests: unit, integration, component · Blocked by: 1, 5 · Check: packages/data/src/domain/todos/todoTree.test.ts

**User stories:** 7, 8.

### What to build

`packages/data/src/domain/todos/todoTree.ts`: `rollupOf` returns `reopen` or null, never `complete` (its doc comment says why: B-1050). `todoService.rollUp`, `rollUpUploaded` and the device's `planRollup` follow unchanged. `apps/web/app/lib/todos/todos.sync.ts`: `completeTodo` returns `parentReady: { id, title }` when the tick left its parent open with every live subtask done. `components/todos/useTodoTick.ts`: such a tick's action carries "Mark <parent> done too?" with a Mark done button when `canCompleteTodo` allows the parent for this member. The button completes the parent through the same `complete` and records its own action; the toast's Undo still reopens the subtask. `packages/api/src/connectors/tools/listTodos.ts`: its description drops "a todo with steps is done once they all are".

### Acceptance criteria

- [ ] Unit test `todoTree.test.ts` (updated): every live child done leaves an open parent open; one open child reopens a done parent; no live child leaves it as it is.
- [ ] `todoSubtasks.int.test.ts` and the todo component tests that expected a parent to complete on its own are updated to expect it open. A component case in `todoTree.browser.test.tsx`: ticking the last subtask shows Mark done, and its button ticks the parent; a viewer under someone else's parent gets no Mark done.

**Blocks:** none.
