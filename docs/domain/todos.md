# Todos

**Not entries:** completing one writes none.

## The table and its rules

- **Table `todo`**: `id` (UUID, device-made), `group_id`, `recipient_id` (composite FK), `title`, `assignee_id` (account deleted: null), `assignee_name`, `due_on`, `due_time` (`HH:MM`), `done_at`, `done_by`, `provider_id`, `medication_id` (composite FKs, `NO ACTION`), `deleted_at`, timestamps, audits; unique `(group_id, id)`.
  - Checks: not both assignee columns; `due_time` needs `due_on`; `done_at` with `done_by`.
  - `note_document.todo_id` (the `todo` subject; [live-notes](live-notes.md)).
- **Due time is wall-clock in the recipient's zone.** `db/schema/todos/todoRules.ts` (pure, both sides) has `todoState`, `todoOrder` (overdue first, undated last), `doneOrder`, `assigneeOf`, `TODO_WRITER_ROLES`/`isTodoWriter`, `canCompleteTodo` and `completionOnly`.
- **Permissions** (`PERMISSIONS.todo`): read any member; create, delete (soft) writers; update writers, viewers. **The service limits viewers, easy roles** to completing their own todos (`completionOnly`, 403). Free-text assignee: writers.
- **`todoService`** (`todoModel`): checks assignee and links are the group's (`todoService:badLink`). `via` is server-only ([connectors](connectors.md)).
  - **Claims**: `todo.claimed` (server-set), the assignee took it. Any member may `claim` an open unassigned one, `release` their own (not done); `taken` names the holder, `notClaimed`: assigned. Upload: a PATCH flagged `TODO_CLAIM_METADATA`/`TODO_RELEASE_METADATA`, columns ignored; releasing a deleted todo applies. Read via `isOwnTodoClaim`. A changed assignee clears it. A claimed repeat's next is unassigned; a claimed next is touched. `undoNextMetadata(reopenedId)`: its claimer may undo the next. Device: `todoClaims.sync.ts`; claim, tick, reopen, skip, delete decide in the write (`liveTodoIn`).
  - **The leaver:** `letGo` names their open todos (`assignee_name`, else "Former member"), unassigns claimed; done/deleted as they reopen (`letGoIfLeft`).
- **Sync:** [sync](sync.md) (`care_groups`, soft-deleted too; `todoOp`).

## Entry links

- ✅ **`timeline_entry_todo`** links entries and todos: id `entryTodoId` (UUID v5 of the pair), cascading composite FKs, unique pair, hard-delete unlink; PUT/DELETE via `linkTable`. Only notes and events (`NOTE_DOCUMENT_KINDS`). Soft deletes keep link rows. Who links: `WRITERS`.
- Old clients' `event_id`: ignored (`serverSet`).
- **Touched:** a next with a link row (`isTouched`, `reopenTodo`).
- ✅ **Device** (`lib/todos/entryTodos.sync.ts`): `linkTodo`, `unlinkTodo`, `entryTodoRow`; `entryTodosQuery`, `todoEntriesQuery`, `openTodoCountsQuery`. `createTodo`, `updateTodo` write link rows in their transaction.

## Repeating todos

- **Columns** (`0033_todo_repeats`): `repeat_rule` (RRULE text, `appointment_series.rule`'s grammar), `repeat_starts_on` (the anchor) and `repeat_id` (the chain; the first todo's id). Checks: all three or none; a rule needs `due_on` (`REPEAT_NEEDS_DAY_ISSUE`). `repeatColumnsFor`: a new rule starts a chain; a changed rule or due day moves the anchor; no rule clears all three.
- **`todoRepeat`** (pure, `@caretook/data/series`): `nextDueDay` (first rule day after due day and today; null once ended), `nextTodoId` (UUID v5 of chain and day), `nextOccurrence` (not entry links, notes or done), `isUntouchedNext` (open, live, as the tick made it).
- **A repeating todo is one open row.** `complete` makes the next as the system in its transaction (`doneAt` in recipient's zone), unless a live row has its id (a deleted one restored). `reopen` soft-deletes an untouched next, else stops repeating. **Locked** (`FOR UPDATE`): `update`, `complete`, `reopen`, `skip`, `removeUndoneNext`, `restoreOccurrence`; one assigning holds the membership first (`holdMember`; a removal reruns on deadlock) and writes a `HeldMember` (`holdCurrentMember`; `update`: if changed). **Reopen's successor** (`laterInChain`, both sides): the chain's other live row made no earlier than `done_at` and this row, by `created_at` then id; else `due_on` (old). Needs `done_at` clamped to `now()` and a next (restored too) made ≥1 ms after the tick (`stampMadeAfter`, `planNext`). `skip` (writers) deletes, makes the next; stop deletes.
- **The screens:** `TodoRepeat` opens `RepeatSheet` (lazy; needs a due day). `TodoRepeatMark` on every row and the Today card; `todoRepeatLine` in details. `RepeatDeleteDialog` (Skip this one: no Undo; Delete and stop repeating): `TodoMenu`'s Delete on an open repeat. Other Deletes: Undo (`restoreTodo`, `restoreOwn`).
- **The device's next is a twin** with the same id, written in the tick's transaction (`completeTodo`, `reopenTodo`, `skipTodo`). `todoOp`: a PUT whose `repeat_id` is another todo's goes to `upsertOccurrence` (an existing row is done for any role; a tick's (`TICK_NEXT_METADATA`) never creates; another open todo in the chain makes it a no-op; else a writer's skip creates it); `deleted_at` to null restores, with content (`restoreOccurrence`; a tick's ends there; never with no open row). An Undo's delete of the next (`UNDO_NEXT_METADATA`): `removeUndoneNext` checks the role, applies it only if `reopen` would.

## Subtasks

- ✅ **A subtask is a todo with `parent_id`** (`0047_todo_subtasks`, indexed), set on create and upsert only.
- **Tree rules** (`todoTree.ts`, both sides): `MAX_TODO_DEPTH` 3, `depthOf`, `canHaveSubtask`, `rollupOf`, `subtaskProgress`, `inheritedDue`, `clampDue`, `upcomingListsSubtask` (connectors), `siblingOrder`. Trees: `todoTreeView.ts` (`todoTrees`, `todoDayTrees`).
- **Due:** a new subtask takes its parent's; never after the direct parent's day. The server clamps a writer's edit (a parent's new day clamps open descendants); the device refuses a moved day (`todos:dueAfterParent`).
- **Service:** a bad parent (missing, deleted, other group, repeating, too deep) is `todoService:badParent`; a rule on a subtask or a parent is `todoService:repeatWithSubtasks`. `parentId` is in `completionOnly`'s fields.
- **Rollup** (`todoService.rollUp(tx, parentId)`): only reopens (B-1050; old done ones stay), after a child's create, reopen or remove, to the top. `complete` with an open subtask: `todoService:openSubtasks`. `remove` cascades to live descendants, rolls up, returns `{ ids }`.
- **Device:** `parentId` in the device schema; `createTodo` checks `canHaveSubtask`, `updateTodo` refuses a new repeat or late day; `removeTodo` takes live descendants along. `subtasksQuery`, `subtaskProgressQuery(groupId)`, `progressByParent`. `planRollup`: the reopen chain in the change's transaction, flagged `ROLLUP_METADATA`, to `rollUpUploaded` (server rows decide). `parentReady`: an open parent, all subtasks done, `canCompleteTodo` allows.
- ✅ **The page:** `TodoSubtasks`: "n of m done" (children), the descendants' `TodoTree` (`todoDescendantsQuery`, `rootId`), `TodoQuickAdd` (full); "Part of" links up.
- ✅ **The parent's tick** ticks open descendants too (deepest first, one transaction, Undo) if `canCompleteTodo` allows each; else `waitsOnSubtasks` disables it, "n of m" (rows' `openAssignees`; writers never wait). Last subtask's toast: Mark done. No Repeat on a tree.
- ✅ **Lists:** the Todos page sections trees (`todoTreesQuery`); Done trees (`doneTreePage`: newest first, paged; a done subtask of an open parent stays); Filter's `?status=done`: Done alone. Planner, easy: day trees ([appointments](appointments.md)). **Subtasks on their own** (`todoView.ts`, `?subtasks=own`; Todos and Upcoming's Filter; easy roles keep trees): `splitTrees` (one row each, by own due), "Part of" via `parentOf`, quick-add depth: `ancestorChain`.

## On the device (`lib/todos/todos.sync.ts`)

- An unflagged done PATCH maps to `complete` or `reopen`.
- `dueTodosQuery`, `dueTodosThrough`: the Today card; `linkedTodosQuery`, `linkOf`, `TodoLink`: provider and medication links.
- Undo: [app-shell](app-shell.md).

## Screens

- **The Todos tab** (`routes/app/groups/todos/`, the Planner's): no Add. Filters: Assigned to (`?who=`), Tag, Subtasks; Overdue, Today, by day, No date; Done, 20 trees a page.
- **Sheets:** `todos/new` (`appUrls.newTodo`), `todos/:todoId/edit` (`TodoForm`; `TodoLinkFields`: `LinkToBox`, chips; posts `providerId`, `medicationId`, `entryIds`; edit: `addEntryIds`/`removeEntryIds`, the assignee if changed). They close to their opener (`TODO_SHEET_STATE`; Planner Add: `PLANNER_TODO_STATE`). `todos/new` prefills from `TODO_PREFILL_PARAMS` or quick entry's history state.
- **One row, one menu:** `TodoRow` (Todos and Upcoming share its `list` look, plain chips) with writers' `TodoMenu` ⋯ (Add step: `TodoQuickAdd` as last step; Edit, Manage tags, Reopen once done, Delete; the page's lacks Add subtask). Assignee: `TodoAssignee` (24px). **Trees:** `todoGuides.ts` lines; a step's claim under its text; context ticks greyed.
- **The todo page** (`routes/app/groups/todo/`), banded: `TodoHeader` (writers' `TodoMenu`), Details, Linked to (shared displays; writers' `LinkToBox`, Remove; a deleted one is `RemovedLinkRow`), Status (`TodoCompletion`), Notes (`useTodoNotes`, live); missing or deleted: 404.
- **Claim** (`TodoClaim`) where a row ticks and on the page: "I'll take it", my chip with ×, else children. `useClaimMoves`: focus, Undo; filtered out: `focusNearTodo`/`focusNearRow`; refusals toast.
- **The tick** (`TodoTick`, `useTodoTick`): its box is `TickBox`, every tick's and the greyed ones' (B-2427): daisyUI's checkbox whose check is the logo's heart and brush check (`MARK_HEART`, `MARK_CHECK`), drawn in on a tick (none on mount or under reduced motion); a tap shows at once, before the local write answers; a busy box is disabled but never fades. A done top's steps draw in one after another down the tree (`TodoTree`'s `tickDelayMs`, within 700 ms); a step ticked alone draws at once. **Leaving a list of open todos** (one way everywhere: the Todos tab's `useHeldRows`, else `useTickHold`: Upcoming, easy mode's My todos, `LinkedTodos`, `EntryTodos`): the list holds `TICK_HOLD_MS` (1.2 s) past the last tick's write, the ticked tree shown done in place; then for `LEAVE_MS` it fades and folds (`data-todos-leaving`, `data-ticked-out`, a section of only leaving rows with it; `useFoldFrom`); then it moves. A reopen leaves its toast.
- **Link to box** (`LinkToBox`; `linkSearch.sync.ts`, pure `linkOptions.ts`): the device search index, `compareHits` order, linked ones out; type chips, a type word (`linkTypeWord`). Empty or a type word: `linkSuggestions`. `LinkedTodos` (provider, medication pages): open ones; writers' `TodoQuickAdd`.
- **An entry's Todos** (`entry/EntryTodos.tsx`): open, done (newest 20); writers' add, link, Remove.

## Seeds and checks

- **Seeds** (`seeds/todos.ts`): every state, a linked one, a weekly one, one with subtasks; viewer@'s "Pick up groceries".
- **Tests:** unit, integration, component; `roundtrip` (`todo`, `timeline_entry_todo`): viewer@ ticks offline and a weekly one.
