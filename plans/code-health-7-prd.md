# PRD: Code health 7 (device writers and todoService onto code-health-3's shared helpers)

Topic `code-health-7`. Backlog items B-1076, B-1079 (cut from B-1055 by the code-health-3 planner). Plan: [`plans/code-health-7-plan.md`](code-health-7-plan.md).

## Decisions

| Decision                                                                                                                                                                                                                                                                                    | Why                                                                                                                                                                                                                       | Source                                                    | Cost to change later              |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- | --------------------------------- |
| B-1077 (19 services onto the one `invalid`) moves whole to a new follow-on topic, `code-health-11`; B-1078 (the copied `shouldRevalidate` in 28 routes, FormData reads off `formString` in about 21 modules) to another, `code-health-10`, both after `code-health-6`                       | at about four files a slice, with one shared guard per sweep, the three items need about fifteen slices; this topic keeps the device writers and todoService (five)                                                       | preference (a PRD stays small: cut into follow-on topics) | low: backlog moves                |
| The medications device writers (and the other sweeps' medications files) move to a new item, B-1088, in `code-health-9` (after `med-intervals`); the refusals guard lists them with "swept in code-health-9"                                                                                | `lib/medications/` is `med-intervals`' hot folder; `code-health-6` cut its medication files to the same topic                                                                                                             | preference (hot files wait)                               | low: backlog moves                |
| The topic runs after `code-health-6` too                                                                                                                                                                                                                                                    | both change `lib/tags/tags.sync.ts` and `lib/todos/todos.sync.ts`                                                                                                                                                         | assumed                                                   | low: the row's `After`            |
| `upsertOccurrence` moves onto `createIfAbsent` with `upsert`, and `createIfAbsent` gains an opt-in "wrote nothing" marker: a `create` that returns the exported `WROTE_NOTHING` value gets `null` back; every other caller, a model create's `null` included, keeps today's answer and type | B-1079 asks for the `todoService` exception gone; `upsertOccurrence` is the other import keeping it. A plain `null` would change the answer and type for callers whose model create already returns `null` (skeptic s118) | asked: as recommended                                     | low                               |
| Quick entry's refusal, which also carries the failing action's index, becomes `refuseAt(error, index, issues)` built on the core `refuse`                                                                                                                                                   | it isn't the shared shape, so it gets its own name instead of an exception                                                                                                                                                | assumed                                                   | low                               |
| No behaviour change, no migration, no new dependency                                                                                                                                                                                                                                        | a refactor topic: every existing test passes unchanged                                                                                                                                                                    | assumed                                                   | high if broken: it would be a bug |

No question was asked: the cuts follow the standing preferences (a small PRD; another topic's hot files wait), and nothing else is on the planner's _What to ask_ list.

Skeptic: s117 sent it back (service slices of seven to eight files; slices in one wave sharing a guard while naming other Check files; the todoService slice with two test files and an unstated dependency). Reworked: the services moved to `code-health-11`, each wave holds at most one slice per guard and each slice's Check is the test it edits, the `null` create is its own slice that the todoService slice waits on, and the type rule for existing callers is stated. s118 sent it back again (a plain `null` create would change existing callers whose model create returns `null`); the topic was held and the user chose the opt-in marker (ask a459); reworked to it.

## Problem

From the side of whoever works on Caretook's code:

- **Device writers still write their own refusals.** Eleven `*.sync.ts` writers define their own `refuse`, `invalid` or `canWrite` beside the shared ones code-health-3 landed; a change to how a refusal reads must be made twelve times.
- **`todoService` builds its own create-if-absent.** Its `upsert` and `upsertOccurrence` repeat what `createIfAbsent` does, so the services guard keeps an exception for it.

## Solution

- Every device writer but the medications ones refuses with the core `refuse` and `invalid` and checks `canWrite` from its home; the refusals guard lists only the medications writers.
- `todoService`'s two upserts go through `createIfAbsent` and its `invalid` through the shared one, and it leaves both services guards.

## User stories

1. As a developer changing how a device refusal reads, I want every device writer to use the core `refuse` and `invalid`, so that one edit changes them all (B-1076).
2. As a developer adding a device writer, I want `canWrite` in one place, so that the writer roles are checked the same way everywhere (B-1076).
3. As a reviewer, I want the refusals guard to list only files waiting on another topic, so that a new local helper stands out (B-1076).
4. As a developer changing how a PowerSync PUT is answered, I want `todoService` on `createIfAbsent`, so that a todo's create replay follows the same rule as every other row (B-1079).

## Implementation decisions

### The device writers (B-1076)

- Each writer imports `refuse` and `invalid` from core and `canWrite` from the timeline device module (code-health-3's homes), and deletes its own. A writer's own `invalid` carried its message (`"The todo is invalid"`); the call becomes `invalid("The todo is invalid", error)`, the same text.
- A writer whose result type is wider than `Refusal` (a reschedule's, a series create's) keeps its type: the core refusal is assignable to it.
- Quick entry's refusal carries the failing action's index; it becomes `refuseAt(error, index, issues)`, spreading the core `refuse`.
- The refusals guard's exceptions keep only the three medications writers, "swept in code-health-9".

### `createIfAbsent` and `todoService` (B-1079)

- `createIfAbsent` gains an opt-in marker: `upserted.ts` exports `WROTE_NOTHING` (a unique value), and a `create` that returns it makes `createIfAbsent` return `null` (no `created` wrapper). Its result type adds `null` only when the given `create`'s type includes the marker's type. A `create` returning a model's `null` still gets `asCreated(null)`, as today, so no existing caller's answer or type changes.
- `upsert` passes the todo model's `getById`, the create and an `immutable` check (group, and the recipient when given) to `createIfAbsent`.
- `upsertOccurrence`, after its parse and occurrence check, passes the group check as `immutable` and the rest as `create`: the role check, `WROTE_NOTHING` for a tick and for an open chain, the writer, recipient and assignee checks, the create (a model's `null` or error mapped as today: `WROTE_NOTHING` for `null`, the error as it is), and `(await enqueueCalendarPush(…)) ?? created`, so a calendar push error still comes back and every path answers what it does now.
- `todoService`'s own `invalid` goes (`invalid("todoService:invalid", …)`). Its entries in both services guards go; `timelineEntryService` stays on the upsert list.

## Testing decisions

- **No existing test changes.** The device writers' tests (`lib/todos/todos.sync.browser.test.tsx`, `lib/care-periods/carePeriods.sync.test.ts` and the like) and the todo and replay integration tests (`todo.int.test.ts`, `todoRepeat.int.test.ts`, `todoRaces.int.test.ts`, `upsertReplay.int.test.ts`) prove behaviour is kept.
- **Guards:** code-health-3's unit tests reading source (`apps/web/app/lib/core/refusals.test.ts`, `packages/data/src/services/serviceLayout.test.ts`) fail on a stale exception, so each sweep shows there.
- **`createIfAbsent`'s marker:** one case added to `upserted.int.test.ts` (fictional data): a `create` returning `WROTE_NOTHING` gives `null` and writes nothing.
- No end-to-end or browser checks: nothing a screen does changes.

## Out of scope

- The services onto the one `invalid` (B-1077, `code-health-11`): there `assistantActionService` and `symptomTypeService` keep their exceptions (they take issues they build themselves, code-health-3's reason).
- B-1078's `shouldRevalidate` and FormData sweeps (`code-health-10`).
- The medications files (B-1088, `code-health-9`).
- `timelineEntryService`'s upsert: its exception's reason stands.

## Notes

- Counts on 2026-11-28 (the planner's): 11 device writers on the refusals list (8 here, 3 medications). Each slice re-derives its list on its base.
- For `code-health-11`'s planner (B-1077): 19 services swap their local `invalid` for `invalid(code, error)` with the code their local one used (`accountAdmin:invalid` and `emailSuppression:invalid` lack the `Service` suffix; the rest are `<file name>:invalid`); each local one already joins paths by dots, so the swap is byte for byte. `medicationService` goes to B-1088. Every service slice edits `serviceLayout.test.ts` `INVALID_EXCEPTIONS`, so one per wave.
- For `code-health-10`'s planner (B-1078): 28 routes carry the identical submit-only `shouldRevalidate` (three under `routes/app/groups/medications/`, B-1088's); local `text` helpers copying `formString` sit in `contactForm.ts`, `periodFormData.ts`, `providerFormData.ts`, `todoFormData.ts`, `detailsFormData.ts`, `basicsFormData.ts`, `helpActions.ts`, `accountActions.ts`, `suppressionsData.ts` (and the two medications form modules, B-1088's), with inline typeof-checked reads in `devices.ts`, `assistants.ts`, `home/route.tsx`, `memberContact.ts`, `PublicForm.tsx`. Checkbox, intent, file and `getAll` reads aren't text reads.
- Running topics' hot files: none is touched (`fixes-bug`'s `careGroupService.ts`; `tags-4`'s and `care-booklet`'s screens).
