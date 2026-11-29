# PRD: Code health 10: one submit-only shouldRevalidate

Backlog item B-1078 (its `shouldRevalidate` half). Topic `code-health-10`, after `code-health-9`.

## Decisions

| Decision                                                                                                                                                                                                 | Why                                                                                                                                                 | Source                                                    | Cost to change later          |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- | ----------------------------- |
| B-1078's FormData half (local `text` helpers and inline typeof reads onto `formString`) is cut to a new item on a follow-on topic, `code-health-15`; this topic moves only the `shouldRevalidate` copies | the 24 route files and a guard fill six slices at about four files each; the FormData sweep is another dozen files                                  | preference (a PRD stays small: cut into follow-on topics) | low: a backlog item and a row |
| The topic runs after `code-health-9`                                                                                                                                                                     | `code-health-9` slice 6 builds `lib/core/revalidate.ts`, the one helper these routes re-export, and moves the three medications sheets onto it      | assumed                                                   | low: the row's `After`        |
| Only the identical copies move: a route module whose `shouldRevalidate` is exactly "no revalidation after a submission, the default otherwise"                                                           | B-1078 asks for "the identical shouldRevalidate"; routes that also skip on a query or sheet change, or look at the action result, do something else | assumed                                                   | low                           |
| The account `verify-email` route (the same rule written as a ternary) stays as it is                                                                                                                     | B-1078 names the group routes; it is outside them and not textually identical                                                                       | assumed                                                   | low: one re-export later      |
| A guard test, added last with no exceptions, fails any route module that defines its own submit-only copy                                                                                                | the sweep stays done; added last, it needs no shrinking exceptions list, so the moves run side by side in one wave                                  | assumed                                                   | low: one test file            |
| The route moves change no behaviour and add no tests of their own; each runs its area's existing component test                                                                                          | a re-export of the same rule; the shared helper has its own unit test from `code-health-9`                                                          | assumed                                                   | low                           |

Check-plan flag kept: slice 4 names five files (budget about four). They are five one-line swaps in one folder (`routes/app/groups/setup/`); splitting them would make a seventh slice past the six-slice cap for one route file.

Skeptic: s154 said go. Acted on: the row's `After` is set to `code-health-9`, and the FormData half is filed as its own item on `code-health-15` with a note on B-1078. Slice 5's Check names the todo test only; its criteria also run the medication page's test.

## Problem

About 25 group routes each carry their own copy of the same `shouldRevalidate`: after a form submission, don't load again (the local write already shows through live queries); otherwise do the default. A fix to that rule today means 25 edits, and a new sheet copies it once more.

## Solution

Every group route with that exact rule re-exports the one shared `shouldRevalidate` from the core revalidate module (`code-health-9` builds it and moves the medications sheets). A guard test then keeps new copies from appearing. Nothing a user sees changes.

## User stories

1. As a developer, I want every group sheet route with the submit-only rule to re-export the one shared `shouldRevalidate`, so that a fix to it is made once (B-1078).
2. As a developer, I want a test that fails when a route defines its own submit-only copy, so that the sweep stays done (B-1078).
3. As a caretaker, I want sheets to save and close exactly as they do now, so that the cleanup costs me nothing (B-1078).

## Implementation decisions

- **The shared helper** is `code-health-9`'s: the core revalidate module's `shouldRevalidate`, false when the navigation carries a form method, the default otherwise. This topic changes nothing in it.
- **Each route** drops its local function (and the doc comment over it) for a one-line re-export of the core one, the pattern the settings routes use for theirs (`export { shouldRevalidate } from …`). The `ShouldRevalidateFunctionArgs` type import goes where nothing else uses it.
- **The routes** (24, on dev at planning): profile (allergies, basics, contact, emergency, insurance, conditions new, edit and view), providers (provider page, new, edit, import), setup (layout, medications, period, profile, providers), todos (todo page, new, edit), periods (period page, new, edit) and the medication page. Each slice re-derives its list on its base: a route that no longer has the identical copy is skipped and named in the slice's report.
- **The guard**: a new unit test reads every route module under the app's routes and fails, naming the file, for any that defines a `shouldRevalidate` whose body (whitespace ignored) is the submit-only rule: `if (formMethod) return false; return defaultShouldRevalidate;`. It also checks its matcher on a sample copy and on a sample that also skips on a query change, so it can't pass by matching nothing. No exceptions list.

## Testing decisions

- **Route moves:** no new tests. Each slice runs one existing component test of its area (prior art: the settings routes' re-export, covered by their sheets' tests), plus typecheck and lint for the unused import.
- **The guard:** a unit test in the app's unit project, after the pattern of the refusals guard (`lib/core/refusals.test.ts`) and the lib layout guard.

## Out of scope

- B-1078's FormData half: the local `text` helpers in the contact, period, provider, todo, details, basics, help, account and suppressions form modules, and the inline typeof reads in devices, assistants, the home route, member contact and the public form. Filed as its own item on `code-health-15`.
- The medications sheets (`code-health-9`, B-1088).
- Routes whose `shouldRevalidate` does more (planner, todos list, providers list, profile, periods list, timeline, entry, search, booklet, print, invite, join, connect, settings' own) and `verify-email`.

## Notes

- Counts on 2026-11-29: 27 routes carry the identical copy; three are the medications sheets (`code-health-9`), 24 are this topic's.
- **Docs at landing (the orchestrator):** `docs/domain/components.md`: a sheet that writes locally re-exports the shared submit-only `shouldRevalidate`, and the guard test refuses a local copy.
