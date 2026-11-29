# Plan: Code health 10

> Source PRD: [`plans/code-health-10-prd.md`](code-health-10-prd.md). User-story numbers (US) refer to it. Backlog item B-1078 (its `shouldRevalidate` half). Topic `code-health-10`, after `code-health-9`. Cut at planning: B-1078's FormData half to `code-health-15`.

## Status

**From the user:**

- 2026-11-29 (start prompt): "Landing mode: run everything through."

**Landing mode:** run everything through: start every ready slice, land each green wave, ask only real questions (`risa ask`, skeptic first).

**Now:** wave 1 landed in dev as 1c14635ae (PR #455, run 46320722867 green at components, `--no-review`: Codex out of credits; report filed; slices 1 to 5 removed). Wave 2 (slice 6, reviewed by the orchestrator; its agent reported the guard failing with a copy put back, not rerun here) is merged as 77a1764be, not yet checked. No agent, run or review is out.

**Next:** `risa backlog ingest`, `doctor`, `list`; fold the docs first (`docs/domain/components.md` line 8 already says a sheet re-exports it: add that `routes/shouldRevalidate.test.ts` refuses a local copy, trimming as much); `risa sync` (`fixes-nit` touched components.md, so expect it); `risa ci run components --wait`; `risa backlog done B-1078`; `risa pr`, `risa review --wait` (exit 4 lands `--no-review`); `risa browser --changed --base dev` (wave 1's mapped to none); `risa serve code-health-10 --restart`, `risa ready`; land; `risa ask --report`; `risa status-trim`; `risa rm code-health-10-6`, then `risa rm code-health-10` last. `verify-email` stays out (PRD).

**Open:** slice checks run no component test here (no `testFile` in risa.json); slice 6's period browser test counts as unrun until wave 2's CI run.

| Slice | Wave | State  | Merge into `prd/code-health-10` (slice commits) |
| ----- | ---- | ------ | ----------------------------------------------- |
| 1     | 1    | merged | f97666722 (0d1e221c8)                           |
| 2     | 1    | merged | 394914f03 (0afc6650e)                           |
| 3     | 1    | merged | 928312fb4 (35873906c)                           |
| 4     | 1    | merged | 702feccdb (2a4b31cf7)                           |
| 5     | 1    | merged | f65d5f9c1 (894279047)                           |
| 6     | 2    | merged | 77a1764be (b238fa0ef)                           |

**Backlog:** claim B-1078 when the first slice starts and `risa backlog done` it after slice 6.

## Architectural decisions

- **No behaviour change, no migration, no new dependency.** Every existing test passes unchanged. A sheet that would revalidate differently means stop and tell the orchestrator.
- **The shared helper is `code-health-9`'s** `shouldRevalidate` in `apps/web/app/lib/core/revalidate.ts`; no slice edits it. If it isn't on the slice's base, stop: the topic runs after `code-health-9`.
- **The move, in every route slice:** delete the local `export function shouldRevalidate({ formMethod, defaultShouldRevalidate }: ShouldRevalidateFunctionArgs) { if (formMethod) return false; return defaultShouldRevalidate; }` and the doc comment directly above it; put `export { shouldRevalidate } from "<relative path to>/lib/core/revalidate";` where the function was (the settings routes' `export { shouldRevalidate } from "../api";` pattern; match how the file imports other `lib/core` modules); delete `ShouldRevalidateFunctionArgs` from the `react-router` type import when nothing else in the file uses it (and the whole import line when it was the only name).
- **Only identical copies.** Each slice checks its files on its base: a route whose `shouldRevalidate` is not exactly the submit-only rule is left alone and named in the slice's report.
- **Docs at landing (the orchestrator):** `docs/domain/components.md`: a sheet that writes locally re-exports the shared submit-only `shouldRevalidate`, and `apps/web/app/routes/shouldRevalidate.test.ts` refuses a local copy.

## How to run this plan

- **Wave 1:** slices 1 to 5, side by side: each owns its routes and runs a different existing component test.
- **Wave 2:** slice 6, the guard, once every route has moved.
- No stack for any slice. Slices 1 to 5 are mechanical (`Model: sonnet`).

## Slice 1: Profile sheets, part one

Stack: no · Reads: docs/domain/components.md, docs/domain/profiles.md · Tests: component · Blocked by: none · Check: apps/web/app/routes/app/groups/profile/allergies.browser.test.tsx · Model: sonnet

US 1, 3.

**Build:** the move (_Architectural decisions_) in `apps/web/app/routes/app/groups/profile/allergies/route.tsx`, `apps/web/app/routes/app/groups/profile/basics/route.tsx`, `apps/web/app/routes/app/groups/profile/contact/route.tsx` and `apps/web/app/routes/app/groups/profile/emergency/route.tsx`.

**Acceptance criteria:**

- [ ] None of the four defines `shouldRevalidate`; each re-exports the core one.
- [ ] The existing `profile/allergies.browser.test.tsx` passes unchanged; typecheck and lint are clean (no unused import).

**Blocks:** slice 6.

## Slice 2: Profile sheets, part two

Stack: no · Reads: docs/domain/components.md, docs/domain/profiles.md · Tests: component · Blocked by: none · Check: apps/web/app/routes/app/groups/profile/conditions.browser.test.tsx · Model: sonnet

US 1, 3.

**Build:** the move in `apps/web/app/routes/app/groups/profile/conditions/new/route.tsx`, `apps/web/app/routes/app/groups/profile/conditions/edit/route.tsx`, `apps/web/app/routes/app/groups/profile/conditions/view/route.tsx` and `apps/web/app/routes/app/groups/profile/insurance/route.tsx`.

**Acceptance criteria:**

- [ ] None of the four defines `shouldRevalidate`; each re-exports the core one.
- [ ] The existing `profile/conditions.browser.test.tsx` passes unchanged; typecheck and lint are clean.

**Blocks:** slice 6.

## Slice 3: Provider sheets

Stack: no · Reads: docs/domain/components.md, docs/domain/providers.md · Tests: component · Blocked by: none · Check: apps/web/app/routes/app/groups/providers/providerSheets.browser.test.tsx · Model: sonnet

US 1, 3.

**Build:** the move in `apps/web/app/routes/app/groups/provider/route.tsx`, `apps/web/app/routes/app/groups/providers/new/route.tsx`, `apps/web/app/routes/app/groups/providers/edit/route.tsx` and `apps/web/app/routes/app/groups/providers/import/route.tsx`.

**Acceptance criteria:**

- [ ] None of the four defines `shouldRevalidate`; each re-exports the core one.
- [ ] The existing `providers/providerSheets.browser.test.tsx` passes unchanged; typecheck and lint are clean.

**Blocks:** slice 6.

## Slice 4: Setup routes

Stack: no · Reads: docs/domain/components.md, docs/domain/app-shell.md · Tests: component · Blocked by: none · Check: apps/web/app/routes/app/groups/setup/setup.browser.test.tsx · Model: sonnet

US 1, 3.

**Build:** the move in `apps/web/app/routes/app/groups/setup/layout/route.tsx`, `apps/web/app/routes/app/groups/setup/medications/route.tsx`, `apps/web/app/routes/app/groups/setup/period/route.tsx`, `apps/web/app/routes/app/groups/setup/profile/route.tsx` and `apps/web/app/routes/app/groups/setup/providers/route.tsx`. Five files, one line each (see the PRD's note under _Decisions_).

**Acceptance criteria:**

- [ ] None of the five defines `shouldRevalidate`; each re-exports the core one.
- [ ] The existing `setup/setup.browser.test.tsx` passes unchanged; typecheck and lint are clean.

**Blocks:** slice 6.

## Slice 5: Todo sheets and the medication page

Stack: no · Reads: docs/domain/components.md, docs/domain/todos.md · Tests: component · Blocked by: none · Check: apps/web/app/routes/app/groups/todo/todo.browser.test.tsx · Model: sonnet

US 1, 3.

**Build:** the move in `apps/web/app/routes/app/groups/todo/route.tsx`, `apps/web/app/routes/app/groups/todos/new/route.tsx`, `apps/web/app/routes/app/groups/todos/edit/route.tsx` and `apps/web/app/routes/app/groups/medication/route.tsx`.

**Acceptance criteria:**

- [ ] None of the four defines `shouldRevalidate`; each re-exports the core one.
- [ ] The existing `todo/todo.browser.test.tsx` passes unchanged, and `medication/medication.browser.test.tsx` too; typecheck and lint are clean.

**Blocks:** slice 6.

## Slice 6: Period sheets and the guard

Stack: no · Reads: docs/domain/components.md, docs/domain/care-periods.md · Tests: unit · Blocked by: 1, 2, 3, 4, 5 · Check: apps/web/app/routes/shouldRevalidate.test.ts

US 1, 2, 3.

**Build:**

- The move in `apps/web/app/routes/app/groups/period/route.tsx`, `apps/web/app/routes/app/groups/periods/new/route.tsx` and `apps/web/app/routes/app/groups/periods/edit/route.tsx`.
- `apps/web/app/routes/shouldRevalidate.test.ts` (new): a header comment saying the rule (a route with the submit-only rule re-exports the core revalidate module's, so a fix is made once); a pure `ownSubmitOnlyCopy(source)` that is true when the source defines a `shouldRevalidate` (function or const) whose body, whitespace ignored, is `if (formMethod) return false; return defaultShouldRevalidate;`; one test reading every TypeScript module under the app's routes folder (not tests) and expecting no file to have one, listing the offenders by path; and matcher tests on inline samples: a submit-only copy is caught, a copy that also skips on `onlyQueryChanged` is not, a re-export line is not. No exceptions list.

**Acceptance criteria:**

- [ ] The three period routes re-export the core `shouldRevalidate`.
- [ ] `routes/shouldRevalidate.test.ts` passes on the branch, and fails (checked by hand, not committed) when one route gets its local copy back.
- [ ] The existing `period/period.browser.test.tsx` passes unchanged; typecheck and lint are clean.

**Blocks:** none.
