# PRD: Code health 15: one way to read a form's text

Backlog item B-1162. Topic `code-health-15`, after `code-health-6`.

## Decisions

| Decision                                                                                                                                                                             | Why                                                                                                                                | Source  | Cost to change later |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------- | ------- | -------------------- |
| A withdraw post on the home page with an empty request id is now refused on the device like a missing one, instead of being sent to the API; every other read keeps its exact result | the shared read gives "" for both; the page always posts the id, so nobody meets it                                                | assumed | low: one condition   |
| A guard test, added last with no exceptions, fails any app module that checks a form value's type itself                                                                             | the pattern of each earlier sweep (code-health-7, 10): the sweep stays done. B-1162 doesn't name one, so veto here to drop slice 5 | assumed | low: one test file   |
| Reads of repeated fields (`getAll`), comparisons against a fixed value (a ticked box, an intent) and the emergency sheet's JSON field stay as they are                               | the shared read is for one field's text; these need no text or read a list                                                         | assumed | low                  |
| The connector consent's own copy in the API package stays                                                                                                                            | B-1162 lists the web app's modules, and the API package can't import from the app                                                  | assumed | low: its own item    |
| No new helper: a trimmed read is the shared read and `.trim()`, an empty-is-none read adds `\|\| null`                                                                               | what the medications forms did in code-health-9                                                                                    | assumed | low                  |
| The moves add no tests of their own; each runs its existing ones unchanged                                                                                                           | no behaviour to add                                                                                                                | assumed | low                  |

Skeptic: go. Acted on: slice 4 says which page's test each one is, and the topic's row has hot files. Nothing declined.

## Problem

The app has one function that reads a text field from a submitted form, and fourteen other modules that each carry their own copy of it. A fix to that rule means fifteen edits, and a new form copies it once more.

## Solution

All fourteen read through the shared function. A guard test then keeps new copies from appearing. Nothing a user sees changes.

## User stories

1. As a developer, I want the contact, period, provider and member contact forms, the profile and todo sheets, and the staff forms to read text with the shared function, so that a fix to it is made once (B-1162).
2. As a developer, I want the inline type checks in devices, assistants, the home page and the public form to use it too, so that there is one spelling (B-1162).
3. As a developer, I want a test that fails when a module checks a form value's type itself, so that the sweep stays done (B-1162).
4. As a caretaker, I want every form to save exactly as it does now, so that the cleanup costs me nothing (B-1162).

## Implementation decisions

- **The shared read** is the core form module's `formString(form, name)`: the field's text untrimmed, "" when missing or a file. Nothing in it changes.
- **Plain copies** (contact, provider, details, basics, member contact's relationship, the public form's honeypot) become `formString(form, name)`.
- **Trimming copies** (period, suppressions, account actions, help actions) become `formString(form, name).trim()`; a local closure that only shortens repeated calls may stay if it calls `formString`.
- **The todo sheet's** null-or-text read keeps its local name and becomes `formString(form, name).trim() || null`; its title becomes the untrimmed `formString`.
- **Ids in devices, assistants and the home page:** `formString`, with "" meaning none.

## Testing decisions

- **Moves:** no new tests; the form modules' unit tests and the pages' component tests pass unchanged.
- **The guard:** a unit test that parses the app's modules, after the `shouldRevalidate` guard, with samples that show its matcher catches and spares the right things.

## Out of scope

- The medications form modules' remaining `getAll` reads (the single-field reads moved in `code-health-9`).
- Repeated fields, fixed-value comparisons, the API package's copy (_Decisions_), and type checks of values that don't come from a form.

## Notes

- Counts re-derived on dev, 2026-11-29: the item's fourteen modules, and no others in the app.
