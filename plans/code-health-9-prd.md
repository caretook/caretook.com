# PRD: Code health 9 (the last device SQL, and the medications files onto the shared helpers)

Topic `code-health-9`. Backlog items B-1086 (cut from B-1074 by the code-health-6 planner) and B-1088 (cut from B-1076, B-1077 and B-1078 by the code-health-7 planner). B-1075 moves to a new follow-on topic, `code-health-14` (below). Plan: [`plans/code-health-9-plan.md`](code-health-9-plan.md).

## Decisions

| Decision                                                                                                                                                                                                                                                      | Why                                                                                                                                                                                                                                 | Source                                                    | Cost to change later                   |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- | -------------------------------------- |
| B-1075 (about 84 hand-typed device row types, and about 75 inline `readRows<{ … }>` types, in about 60 files, with a guard refusing new ones) moves whole to a new follow-on topic, `code-health-14`, after this one                                          | B-1086 and B-1088 already fill six slices of about four files; the row types alone need more than six. With `med-intervals` done, `lib/medications/` is no longer hot, so the follow-on can take the medications rows with the rest | preference (a PRD stays small: cut into follow-on topics) | low: backlog moves                     |
| The shared submit-only `shouldRevalidate` is built here, in `lib/core/revalidate.ts`, and only the three medications sheet routes adopt it; `code-health-10` (B-1078) moves the other routes onto it                                                          | B-1088 asks for "the shared one", which doesn't exist yet, and `code-health-10` isn't planned; building it here lets B-1088 finish without waiting                                                                                  | assumed                                                   | low: one module, three re-exports      |
| The topic runs beside the held `code-health-7` with no `After`; its plan is amended on this branch so it leaves the three medications entries in `refusals.test.ts` alone (present or already gone) instead of relabelling them and expecting them at its end | `code-health-7` is held with no date; once amended, each topic deletes only its own entries in `refusals.test.ts`, and in `serviceLayout.test.ts` it drops only todoService (skeptic s152)                                          | assumed                                                   | low: the row's `After`, or a plan edit |
| The moved member-looks and invite-card queries live in `lib/care-groups/members.sync.ts`; the medication page reads its notes with `readNoteStart` and the pass sheet reads its Med time with `passQuery`                                                     | the area's device module and the existing shared readers; no new module where one serves                                                                                                                                            | assumed                                                   | low                                    |
| Each moved query's row type is derived from the device schema with `DeviceRow` (a computed column added to it), as code-health-6 did                                                                                                                          | a renamed column then fails the type check, not the screen                                                                                                                                                                          | preference (code-health-6's rule for moved queries)       | low                                    |
| No behaviour change, no migration, no new dependency                                                                                                                                                                                                          | a refactor topic: every existing test passes unchanged                                                                                                                                                                              | assumed                                                   | high if broken: it would be a bug      |

No question was asked: the cut follows the standing preference (a small PRD), and nothing else is on the planner's _What to ask_ list.

Skeptic: s152 sent it back (`code-health-7`'s plan relabelled the medications entries this topic deletes and expected them at its end). Reworked: `code-health-7`'s plan now leaves them alone; B-1078 is noted that `lib/core/revalidate.ts` is built here; slice 4 names the local `issuesOf` (and `z`, if unused); slice 1 watches the shell chunk.

Skeptic: s153 went go; taken: slice 1's null guard for the nullable derived `user_id`, its budget fallback (a small `memberLooks.sync.ts`), the docs-at-landing targets (`docs/layout.md`, `components.md`), and a line on merging beside `code-health-7`. Declined: relabelling `medicationConditionService` and `medicationPassService` in `serviceLayout.test.ts` (they are `code-health-11`'s lines; this topic deletes only its own).

## Problem

From the side of whoever works on Caretook's code:

- **Four files still hold device SQL** outside the `*.sync.ts` modules (the member looks hook, the invite card, the medication page loader, the pass sheet route), so code-health-3's device SQL guard keeps four exceptions and each carries a hand-typed row type.
- **The medications files kept their copies.** The three `lib/medications/` device writers define their own `refuse`, `invalid` and `canWrite`; `medicationService` its own `invalid`; the two medications form modules their own copy of `formString`; and the three medications sheet routes the same submit-only `shouldRevalidate` that about 25 other routes copy. They waited for `med-intervals`, which has landed.

## Solution

- The last device SQL moves into area device modules, and the device SQL guard lists no exceptions.
- The medications writers refuse with the core helpers and leave the refusals guard; `medicationService` uses the one `invalid` and leaves its guard; the form modules read text with `formString`; the sheet routes export one shared `shouldRevalidate`.

## User stories

1. As a developer renaming a device column, I want every device query in a `*.sync.ts` module with a derived row type, so that the type check finds every read (B-1086).
2. As a reviewer, I want the device SQL guard to list no exceptions, so that any new SQL in a screen stands out (B-1086).
3. As a developer changing how a device refusal reads, I want the medications writers on the core `refuse`, `invalid` and `canWrite`, so that one edit changes every writer (B-1088).
4. As a developer changing a service's invalid error, I want `medicationService` on the one `invalid`, so that its error is built like every other service's (B-1088).
5. As a developer, I want the medications forms to read text with `formString` and the medications sheets to share one `shouldRevalidate`, so that a fix to either is made once (B-1088).

## Implementation decisions

### The last device SQL (B-1086)

- **Member looks:** the looks query (members joined to their user's avatar columns) moves to the care-groups device module beside the member details query, with its row type derived from the member and user tables. The hook keeps its context, its own-choice overlay and `NEUTRAL_LOOK`; only the query and its row type move.
- **Invite card:** the "others in the group" count moves to the same module as a named query; its row is the computed `others` column. The card keeps its `UNKNOWN` starting row and its hide rule.
- **Medication page:** its two note reads go for `readNoteStart` (the Yjs-free reader code-health-6 made), which answers the same `hasDocument` and `initial`.
- **Pass sheet:** its Med time name read goes for the medications device module's `passQuery` (one pass, deleted or not), reading `name` from the row; a deleted pass still reads as the timeline's row does.
- The guard's exceptions list empties; the guard and its stale-exception check stay.

### The medications sweeps (B-1088)

- **Device writers:** the allergy, Med time and medication writers import `refuse` and `invalid` from core and `canWrite` from the timeline device module, and delete their own. A local `invalid` carried its message; each call becomes `invalid("<the same message>", error)`, and the medication writer's optional second message becomes the first argument where it was passed. The refusals guard loses their three entries.
- **`medicationService`:** its `invalid` goes for the shared `invalid("medicationService:invalid", error)`; the invalid guard loses its entry. Its other local errors stay.
- **Forms:** the medication form module's `text` becomes `formString`; the status form's trimming `text` becomes `formString(…).trim()`.
- **Sheets:** a new core module exports `shouldRevalidate`: no revalidation after a form submission (the local write shows through live queries), the default otherwise. The new medication, edit medication and new Med time sheet routes re-export it in place of their copies.

## Testing decisions

- **No existing test changes.** The medications writers' tests (`medications.sync.test.ts`, `medications.sync.browser.test.tsx`, `medicationPasses.sync.test.ts`, `allergies.test.ts`, `allergyActions.test.ts`), the form tests (`medicationFormData.test.ts`, `medicationStatusForm.test.ts`), `medication.int.test.ts`, the medication page and pass sheet browser tests and the timeline welcome test (the invite card) prove behaviour is kept.
- **Guards:** code-health-3's source-reading unit tests (`libLayout.test.ts`, `refusals.test.ts`, `serviceLayout.test.ts`) fail on a stale exception, so each sweep shows there.
- **The shared `shouldRevalidate`:** a new unit test: a submission gives no revalidation; a navigation gives the default.
- No end-to-end or browser checks are added: nothing a screen does changes.

## Out of scope

- B-1075's row types and their guard (`code-health-14`).
- The other routes' `shouldRevalidate` copies and the other FormData reads (`code-health-10`, B-1078); the other services' `invalid` (`code-health-11`, B-1077), `medicationPassService` and `medicationConditionService` included.
- The non-medications device writers (`code-health-7`, B-1076).

## Notes

- For `code-health-14`'s planner (B-1075): the planner's count on 2026-11-29 is 90 `type …Row = {` aliases in 66 files (some aren't device rows: `SlotRow`, `TimeRow`, the devices page's `DeviceRow`, contact form rows) and 75 inline object types passed to `readRows`, `useLiveQuery`, `getAll` and the like; `lib/timeline/timeline.sync.ts` and `lib/todos/` are `undo-first`'s hot files.
- The medications sheet routes with different `shouldRevalidate`s (schedule, print, the weekly print, Med times, the list) aren't submit-only copies; they stay.
- All test data is fictional.
