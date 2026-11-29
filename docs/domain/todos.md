# Todos

PRD: [`tasks-prd`](../../plans/tasks-prd.md). A todo: title, assignee, due day and time, done, notes, links. **Not entries:** completing one writes none.

## The table and its rules

- **Table `todo`**: `id` (UUID, device-made), `group_id`, `recipient_id` (composite FK), `title`, `assignee_id` (null when the account is deleted), `assignee_name`, `due_on`, `due_time` (`HH:MM`), `done_at`, `done_by`, `provider_id`, `medication_id` (composite FKs, `NO ACTION`), `event_id` (legacy, below), `deleted_at`, timestamps, audits; unique `(group_id, id)`.
  - Checks: not both assignee columns; `due_time` needs `due_on`; `done_at` with `done_by`.
  - **Hand edits in the SQL:** `event_id`'s FK `ON DELETE SET NULL ("event_id")`; the `ALTER PUBLICATION`.
  - `note_document.todo_id` (the `todo` subject; see [live-notes](live-notes.md)).
- **Due time is wall-clock in the recipient's zone.** `db/schema/todos/todoRules.ts` (pure, both sides) has `todoState`, `todoOrder` (overdue first, undated last), `doneOrder`, `assigneeOf`, `TODO_WRITER_ROLES`/`isTodoWriter`, `canCompleteTodo` and `completionOnly`.
- **Permissions** (`PERMISSIONS.todo`): read any member; create, delete (soft) writers; update writers, viewers. **The service limits viewers and easy roles** to completing their own todos (`completionOnly`, 403). Free-text assignee: writers only.
- **`todoService`** (`todoModel`): checks assignee and links are in the group (`todoService:badLink`). `via` is server-only ([connectors](connectors.md)).
  - **The leaver:** `releaseAssignee` (`careGroupMemberService.remove`) sets their open todos' `assignee_name` to their name ("Former member" if none).
  - **A deleted event:** its link rows and `event_id` stay.
- **Sync:** [sync](sync.md) (`care_groups`, soft-deleted too; `todoOp`).

## Entry links

- ✅ **`timeline_entry_todo`** links entries and todos many-to-many: id `entryTodoId` (UUID v5 of the pair), cascading composite FKs, unique pair, hard-delete unlink; PUT/DELETE via `linkTable`. Only notes and events (`NOTE_DOCUMENT_KINDS`). Soft deletes keep link rows. Who links: `WRITERS`.
- ✅ **`todo.event_id` is legacy**: out of Drizzle and the scrub; column and FK stay in the database and device schema until `-3`. No stream carries it (`REPLICATION_WHOLE_TABLES`); an old client's upload is ignored (`serverSet`).
- ✅ **Touched:** a next with any link row is touched (`isTouched`, `reopenTodo`).
- ✅ **Device** (`lib/todos/entryTodos.sync.ts`): `linkTodo`, `unlinkTodo`, `entryTodoRow`; `entryTodosQuery`, `todoEntriesQuery`, `openTodoCountsQuery`. `createTodo`, `updateTodo` write link rows in their transaction; never `eventId`.

## Repeating todos

- **Columns** (`0033_todo_repeats`): `repeat_rule` (RRULE text, `appointment_series.rule`'s grammar), `repeat_starts_on` (the anchor) and `repeat_id` (the chain; the first todo's id). Checks: all three or none; a rule needs `due_on` (`REPEAT_NEEDS_DAY_ISSUE`). `repeatColumnsFor`: a new rule starts a chain; a changed rule or due day moves the anchor; no rule clears all three. `todoRepeatText` says the rule.
- **`todoRepeat`** (pure, `@caretook/data/series`): `nextDueDay` (first rule day after the due day and today; null once ended), `nextTodoId` (UUID v5 of chain and day), `nextOccurrence` (not entry links, notes or done), `isUntouchedNext` (open, live, as the tick made it).
- **A repeating todo is one open row.** `complete` makes the next as the system in its transaction ("today": the tick's `doneAt` in the recipient's zone), unless a live row has its id (a soft-deleted one is restored). `reopen` soft-deletes an untouched next, else stops repeating. **Locked:** `complete`, `reopen`, `skip`, `removeUndoneNext`, `restoreOccurrence` read it `FOR UPDATE` and decide from it. **Reopen's successor** (`laterInChain`, server and device): the chain's other live row made at or after this `done_at` and after this row, earliest by `created_at` then id; else by `due_on` (old ticks). Needs `done_at` clamped to `now()` and a next (restored too) made ≥1 ms after the tick (`stampMadeAfter`, `planNext`). `skip` (writers) deletes, makes the next; stop is a delete.
- **The screens:** `TodoRepeat` opens `RepeatSheet` (lazy; needs a due day). `TodoRepeatMark` on every row and the Today card; `todoRepeatLine` in details. `RepeatDeleteDialog` (Skip this one: no Undo; Delete and stop repeating): `TodoMenu`'s Delete on an open repeating todo. Other Deletes act at once; Undo: `restoreTodo`, `todoService.restoreOwn`.
- **The device's next is a twin** with the same id, written in the tick's local transaction (`completeTodo`, `reopenTodo`, `skipTodo`). `todoOp`: a PUT whose `repeat_id` is another todo's goes to `upsertOccurrence` (an existing row is done for any role; a tick's (`TICK_NEXT_METADATA`) never creates; another open todo in the chain makes it a no-op; else a writer's skip creates it); a PATCH of `deleted_at` to null restores, with content (`restoreOccurrence`; a tick's never with no open row). An Undo's delete of the next carries `UNDO_NEXT_METADATA`: `removeUndoneNext` checks the role, applies it only if `reopen` would.

## Subtasks

- ✅ **A subtask is a todo with `parent_id`** (`0047_todo_subtasks`, indexed), set on create and upsert only.
- ✅ **Tree rules** (`todoTree.ts`, both sides): `MAX_TODO_DEPTH` 3, `depthOf`, `canHaveSubtask`, `rollupOf`, `subtaskProgress`, `inheritedDue`, `clampDue`, `upcomingListsSubtask` (connectors), `siblingOrder`. Trees: `todoTreeView.ts` (`todoTrees`, `todoDayTrees`).
- ✅ **Due:** a new subtask takes its parent's; never after the direct parent's day. The server clamps a writer's edit (a parent's new day clamps open descendants); the device refuses a moved day (`todos:dueAfterParent`).
- ✅ **Service:** a bad parent (missing, deleted, other group, repeating, too deep) is `todoService:badParent`; a rule on a subtask or a parent is `todoService:repeatWithSubtasks`. `parentId` is in `completionOnly`'s fields.
- ✅ **Rollup** (`todoService.rollUp(tx, parentId)`): only reopens, never completes (B-1050; parents done the old way stay done). After a child's create, reopen or remove, to the top, as the system. A hand reopen reopens just that todo. `complete` with an open subtask: `todoService:openSubtasks`. `remove` cascades to live descendants, then rolls up; returns `{ ids }`.
- ✅ **Device:** `parentId` in the device schema; `createTodo` checks `canHaveSubtask` locally, `updateTodo` refuses a new repeat or a late day; `removeTodo` takes live descendants along. `subtasksQuery`, `subtaskProgressQuery(groupId)`, `progressByParent`. Rollup: `planRollup` writes the reopen chain in the change's transaction, flagged `ROLLUP_METADATA`; `todoOp` sends it to `rollUpUploaded` (any member; server rows decide). `completeTodo` returns `parentReady` when the tick left an open parent with every live subtask done and `canCompleteTodo` lets this member tick it.
- ✅ **The page:** the Subtasks band (`TodoSubtasks`): "n of m done" (children), the descendants' `TodoTree` (`todoDescendantsQuery`, `rootId`), `TodoQuickAdd` (full); "Part of" links up.
- ✅ **The parent's tick:** `TodoTick`'s `progress` (`waitsOnSubtasks`): open subtasks disable it, "n of m" (server-enforced). Ticking the last subtask's toast asks "Mark “Parent” done too?" with Mark done (its own action; Undo reopens only the subtask). `repeatable` hides Repeat on a tree.
- ✅ **Lists:** the Todos page sections trees (`todoTreesQuery`); Done trees (`doneTreePage`: newest done first, paged on the device; a done subtask of an open parent stays there). Planner, easy view: day trees ([appointments](appointments.md)). **Subtasks on their own** (`todoView.ts`, `?subtasks=own`; a Filter section on Todos and Upcoming, easy roles stay on trees): `splitTrees` (one row each, by own due), "Part of" via `parentOf`, quick-add depth via `ancestorChain`.

## On the device (`lib/todos/todos.sync.ts`)

- `todosQuery`/`todoQuery` read; `createTodo`, `updateTodo`, `completeTodo`, `reopenTodo`, `removeTodo` write. An unflagged done PATCH maps to `complete` or `reopen`.
- `dueTodosQuery`, `dueTodosThrough`: the Today card; `linkedTodosQuery`, `linkOf`, `TodoLink`: provider and medication links.
- Wording: `todoDisplay.ts`; sections: `todoList.ts`; Undo: the store ([app-shell](app-shell.md)); ticks join while the toast is up.

## Screens

- **The Todos tab** (`routes/app/groups/todos/`, `appUrls.todos`; the Planner's): no Add button. "Assigned to" (Everyone, Mine, Unassigned; `?who=`); Overdue, Today, by day, No date; Done, 20 trees a page.
- **Sheets:** `todos/new` (`appUrls.newTodo`), `todos/:todoId/edit` (`TodoForm`; `TodoLinkFields`: a `LinkToBox`, chips; posts `providerId`, `medicationId`, `entryIds`; edit: `addEntryIds`, `removeEntryIds`). They close to their opener (`TODO_SHEET_STATE`); a save from the Planner's Add menu (`PLANNER_TODO_STATE`) lands on Todos. `todos/new` prefills from `TODO_PREFILL_PARAMS`.
- **One todo menu** (`TodoMenu`, B-1022): writers' ⋯ (Edit, Reopen once done, Delete) on `list`-look rows and the page header; each closes back where opened.
- **The todo page** (`routes/app/groups/todo/`), banded: `TodoHeader` (writers' `TodoMenu`), Details, Linked to (shared displays; writers' `LinkToBox`, Remove; a deleted provider or medication is `RemovedLinkRow`/`REMOVED_ITEM`, a written exception to the shared card: a scrubbed row has nothing for it to show), Status (`TodoCompletion`), Notes (`useTodoNotes`, live); missing or deleted: 404.
- **The tick** (`TodoTick`, `useTodoTick`) everywhere. **Easy roles:** the Planner (read-only), a todo's page (no edit or delete); they tick only their own.
- **Links and backlinks:** **Link to box** (`LinkToBox`; `linkSearch.sync.ts`, pure `linkOptions.ts`): site search's device index; providers, medications, live notes and events, `compareHits` order, linked ones out; type chips and a first or last type word (`linkTypeWord`). Empty or a type word: `linkSuggestions`. `LinkedTodos` (provider, medication pages): open linked todos; writers' `TodoQuickAdd` with the link, compact per open row.
- **An entry's Todos** (`entry/EntryTodos.tsx`): open, done (newest 20); writers' quick add, Link a todo, Remove.

## Seeds and checks

- **Seeds** (`seeds/todos.ts`): every state, a linked one, a weekly one, one with subtasks; viewer@'s "Pick up groceries".
- **Tests:** unit, integration, component; `roundtrip` (`todo`, `timeline_entry_todo`): viewer@ ticks offline and a weekly one.
