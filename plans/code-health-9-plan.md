# Plan: Code health 9

> Source PRD: [`plans/code-health-9-prd.md`](code-health-9-prd.md). User-story numbers (US) refer to it. Backlog items B-1086, B-1088. Topic `code-health-9`. Cut at planning: B-1075 to `code-health-14`.

## Status

**From the user:** (none yet)

**Landing mode:** run everything through (started run-through by the dispatcher, 2026-11-29). Slice agents on opus (no slice marked `Model: sonnet`).

**Wave 1:** slices 1, 3, 4, 5, 6 worktrees made and agents spawned (opus, 2026-11-29); B-1086, B-1088 claimed. Slice 2 started once slice 1 merged, so it lands with wave 1 (run-through: every ready slice).

| Slice | Wave | State                | Merge into `prd/code-health-9` (slice commits) |
| ----- | ---- | -------------------- | ---------------------------------------------- |
| 1     | 1    | merged               | bded9b488 (0e78b6861)                          |
| 3     | 1    | merged               | 7fd270778 (35730374e)                          |
| 4     | 1    | merged               | b834f0414 (5a6c8c78d)                          |
| 5     | 1    | merged               | c46e2f1c9 (f4dd18d6c)                          |
| 6     | 1    | merged               | d8b7ae954 (bd9e9b500)                          |
| 2     | 2    | merged (with wave 1) | 81002b4e1 (25e120f5d)                          |

**Wave 1 run:** components green on dd253e62 (run 46317697567); dev sync needed no merge; slice worktrees removed; PR #450 open; Codex out of credits (lands --no-review); docs folded (layout.md, components.md). Browser checks roundtrip, app-shell, first-sync, invites: 4/4 pass. First land refused (dev brake B-1103 live, unsynced); synced dev (e391482b2), components rerun out; then land --no-review, then `risa rm code-health-9` (last wave).

**Backlog:** B-1086, B-1088 done. Was: claim B-1086 when slice 1 starts and `risa backlog done` it after slice 2; claim B-1088 when slice 3 starts and done it after the last of slices 3 to 6.

## Architectural decisions

Durable decisions every slice follows:

- **No behaviour change, no migration, no new dependency.** Every existing test passes unchanged. A refusal's message, an error's code or issues, a form's parsed value or a sheet's revalidation that would differ means stop and tell the orchestrator.
- **Use the shared helper, delete the copy.** Device writers: `refuse` and `invalid` from `apps/web/app/lib/core/api.ts`, `canWrite` from `apps/web/app/lib/timeline/timeline.sync.ts`. Services: `invalid(code, error)` from `packages/data/src/services/invalid.ts`. Forms: `formString` from `apps/web/app/lib/core/form.ts`. No re-export shims.
- **Moved queries type their rows with `DeviceRow`** (`apps/web/app/lib/sync/schema.ts`): `DeviceRow<typeof table, "col" | …>`, with a computed or joined column added to the derived type; the hand-typed row type goes.
- **Other topics' guard entries are theirs.** In `refusals.test.ts` and `serviceLayout.test.ts` (the held `code-health-7`'s hot files) a slice deletes only the lines naming its own files; it never relabels or reorders the rest.
- **Comments say what the code does** (code-health-3's plan-reference guard): no comment names a slice, a PRD or this plan.
- **Loops don't edit AGENTS.md or existing docs.** The orchestrator folds the docs at landing (below).

## How to run this plan

- **Waves:** (1, 3, 4, 5, 6) → (2). Slice 2 follows slice 1 only because both edit `libLayout.test.ts`'s exceptions.
- **Gates:** the tier the check plan proposes; no browser checks (nothing a screen does changes).
- **What each slice owns:** the files its Build names; no file is shared within a wave. Slice 2 imports `passQuery` from `lib/medications/medicationPasses.sync.ts` (slice 3's) without editing it.
- **Other topics' hot files:** none running is touched (`undo-first`'s `lib/medications/passUndo` and `lib/timeline/timeline.sync.ts` are read, not edited). The held `code-health-7` lists `refusals.test.ts` and `serviceLayout.test.ts`: slices 3 and 4 delete only the medications lines (_Architectural decisions_).
- **Docs at landing (the orchestrator):** `docs/layout.md` (the device SQL rule): its guard lists no exceptions. `docs/domain/components.md`: a sheet that writes locally re-exports the submit-only `shouldRevalidate` from `lib/core/revalidate.ts`.
- **Merging beside `code-health-7`:** both topics delete their own lines from `refusals.test.ts` and `serviceLayout.test.ts` `INVALID_EXCEPTIONS`; a conflict there is trivial: keep both deletions.
- **When it's done:** `libLayout.test.ts` `SQL_EXCEPTIONS` is empty; no `medications/` entry in `refusals.test.ts` `EXCEPTIONS`; no `medicationService.ts` entry in `serviceLayout.test.ts` `INVALID_EXCEPTIONS`.

---

## Slice 1: The member looks and invite card queries into the care-groups device module

Stack: no · Reads: docs/domain/sync.md, docs/domain/care-groups.md · Tests: unit · Blocked by: none · Check: apps/web/app/libLayout.test.ts

**Backlog:** B-1086. **User stories:** 1, 2.

**What to build:**

- `apps/web/app/lib/care-groups/members.sync.ts`: new `memberLooksQuery(groupId)` (moved unchanged from the hook) and `MemberLookRow` (`DeviceRow<typeof careGroupMembers, "id" | "user_id" | "created_at">` with `avatar_color` and `avatar_icon` from `DeviceRow<typeof users, …>`); new `otherMembersQuery(groupId, userId)` (the invite card's count, unchanged SQL) with its row `{ others: number }`.
- `apps/web/app/lib/care-groups/useMemberLooks.tsx`: imports the query and row type; its `LookRow` and `memberLooksQuery` go. The derived `user_id` is `string | null` (the device column is nullable) where `LookMember.userId` is a string: skip a row with no `user_id` (a null guard, as code-health-6's loops did; real member rows always carry one, so nothing a screen shows changes). Everything else stays.
- `apps/web/app/routes/app/groups/timeline/InviteSomeoneCard.tsx`: imports `otherMembersQuery`; its `othersQuery` goes.
- `apps/web/app/libLayout.test.ts` `SQL_EXCEPTIONS`: drop the hook's and the card's entries.

**Acceptance criteria:**

- [ ] `libLayout.test.ts` passes without the two entries.
- [ ] The group layout route now imports the care-groups device module through the hook: `pnpm build:budget` passes. If the budget moves beyond the moved query, put the two queries in their own small `lib/care-groups/memberLooks.sync.ts` instead (same exports) rather than loosening the budget.
- [ ] `lib/care-groups/memberLooks.test.ts` and `routes/app/groups/timeline/timelineWelcome.browser.test.tsx` pass unchanged; `pnpm typecheck` passes; `risa check` passes.

**Blocks:** 2.

## Slice 2: The medication page and pass sheet onto the shared readers

Stack: no · Reads: docs/domain/sync.md, docs/domain/medications.md, docs/domain/live-notes.md · Tests: unit · Blocked by: 1 · Check: apps/web/app/libLayout.test.ts

**Backlog:** B-1086. **User stories:** 1, 2.

**What to build:**

- `apps/web/app/routes/app/groups/medication/loadMedication.ts` `loadMedication`: its two note reads go for `readNoteStart(db, medicationId, groupId)` from the live-notes `noteStart.sync` module; it returns the same `hasDocument` and `initial`.
- `apps/web/app/routes/app/groups/timeline/pass/route.tsx` `clientLoader`: `passNameSql` goes; the Med time is read with `passQuery(passId)` from the medications `medicationPasses.sync` module (typed `PassRow`; imported, not edited), and `passLabel({ name: pass.name ?? "" })` as today.
- `apps/web/app/libLayout.test.ts` `SQL_EXCEPTIONS`: drop the last two entries, leaving it empty (the constant, the guard and its stale-exception check stay).

**Acceptance criteria:**

- [ ] `libLayout.test.ts` passes with `SQL_EXCEPTIONS` empty.
- [ ] `routes/app/groups/medication/medication.browser.test.tsx`, `routes/app/groups/timeline/pass/passSheet.browser.test.tsx` and `passSheet.test.ts` pass unchanged; `pnpm typecheck` passes; `risa check` passes.

**Blocks:** nothing.

## Slice 3: The medications device writers onto the shared refusals

Stack: no · Reads: docs/domain/sync.md, docs/domain/medications.md · Tests: unit · Blocked by: none · Check: apps/web/app/lib/core/refusals.test.ts

**Backlog:** B-1088. **User stories:** 3.

**What to build:**

Delete each local `refuse`, `invalid` and `canWrite`; import `refuse` and `invalid` from the core `api` module and `canWrite` from the timeline `timeline.sync` module (imported, not edited):

- `apps/web/app/lib/medications/allergies.sync.ts`: calls become `invalid("The allergy is invalid", error)`.
- `apps/web/app/lib/medications/medicationPasses.sync.ts`: `invalid("The med time is invalid", error)`.
- `apps/web/app/lib/medications/medications.sync.ts`: `invalid("The medication is invalid", error)`, and `invalid(error, "The dose is invalid")` becomes `invalid("The dose is invalid", error)` (the multi-line call too).

In `apps/web/app/lib/core/refusals.test.ts` `EXCEPTIONS`: drop the three `medications/` entries (and nothing else).

**Acceptance criteria:**

- [ ] `refusals.test.ts` passes without the three.
- [ ] `lib/medications/medications.sync.test.ts`, `medications.sync.browser.test.tsx`, `medicationPasses.sync.test.ts`, `allergies.test.ts` and `allergyActions.test.ts` pass unchanged; `pnpm typecheck` passes; `risa check` passes.

**Blocks:** nothing.

## Slice 4: medicationService onto the one invalid

Stack: no · Reads: docs/domain/data-layer.md, docs/domain/medications.md · Tests: unit · Blocked by: none · Check: packages/data/src/services/serviceLayout.test.ts

**Backlog:** B-1088. **User stories:** 4.

**What to build:**

- `packages/data/src/services/medicationService.ts`: the local `invalid` goes; each call becomes `invalid("medicationService:invalid", error)` from the shared `invalid` module. the local `issuesOf` (used only by it) goes too, and the `z` import if nothing else uses it; the other local errors stay.
- `packages/data/src/services/serviceLayout.test.ts` `INVALID_EXCEPTIONS`: drop medicationService's entry (and nothing else).

**Acceptance criteria:**

- [ ] `serviceLayout.test.ts` passes without the entry.
- [ ] `medication.int.test.ts` and `assistantActionManyMedications.int.test.ts` pass unchanged; `pnpm typecheck` passes; `risa check` passes.

**Blocks:** nothing.

## Slice 5: The medications forms onto formString

Stack: no · Reads: docs/domain/medications.md · Tests: unit · Blocked by: none · Check: apps/web/app/lib/medications/medicationFormData.test.ts

**Backlog:** B-1088. **User stories:** 5.

**What to build:**

- `apps/web/app/lib/medications/medicationFormData.ts`: the local `text` goes; its calls use the core `formString`.
- `apps/web/app/lib/medications/medicationStatusForm.ts`: the local trimming `text` goes; its calls become `formString(form, name).trim()`.

**Acceptance criteria:**

- [ ] `medicationFormData.test.ts` and `medicationStatusForm.test.ts` pass unchanged; `pnpm typecheck` passes; `risa check` passes.

**Blocks:** nothing.

## Slice 6: One submit-only shouldRevalidate for the medications sheets

Stack: no · Reads: docs/domain/components.md, docs/domain/medications.md · Tests: unit · Blocked by: none · Check: apps/web/app/lib/core/revalidate.test.ts

**Backlog:** B-1088. **User stories:** 5.

**What to build:**

- `apps/web/app/lib/core/revalidate.ts` (new) `shouldRevalidate({ formMethod, defaultShouldRevalidate })`: `false` after a form submission (the local write shows through live queries), `defaultShouldRevalidate` otherwise; typed with React Router's `ShouldRevalidateFunctionArgs`.
- `apps/web/app/routes/app/groups/medications/new/route.tsx`, `apps/web/app/routes/app/groups/medications/edit/route.tsx` and `apps/web/app/routes/app/groups/medications/passes/new/route.tsx`: the local function goes for a re-export of the core one (the settings routes' `export { shouldRevalidate } from …` pattern); the `ShouldRevalidateFunctionArgs` import goes where unused.

**Acceptance criteria:**

- [ ] New `lib/core/revalidate.test.ts`: a submission (`formMethod: "POST"`) gives `false` even when the default is `true`; no `formMethod` gives the default, `true` and `false`.
- [ ] `pnpm typecheck` passes (React Router's route types accept the re-export); `risa check` passes.

**Blocks:** nothing.
