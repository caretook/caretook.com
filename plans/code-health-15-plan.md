# Plan: Code health 15

> Source PRD: [`plans/code-health-15-prd.md`](code-health-15-prd.md). User-story numbers (US) refer to it. Backlog item B-1162. Topic `code-health-15`, after `code-health-6`.

## Status

**From the user:**

- 2026-11-29: "Landing mode: run everything through."

**Landing mode:** run everything through (started by the dispatcher). Wave 1's slice agents run on sonnet, as the plan marks.

| Slice | Wave | State  | Merge into `prd/code-health-15` (slice commits) |
| ----- | ---- | ------ | ----------------------------------------------- |
| 1     | 1    | merged | 7910ed72f (a6941b4f6)                           |
| 2     | 1    | merged | 38b32c270 (719bc31e0)                           |
| 3     | 1    | merged | 8c429ac0f (89fef9f70)                           |
| 4     | 1    | merged | a375e248f (e2e7bb74f)                           |
| 5     | 2    | merged | 77e48007a (8fb264fb8)                           |

**Landing:** both waves land together (slice 5 came back before wave 1's CI verdict). `first-sync` and `marketing` browser checks passed on wave 1's tip. Then: docs folded, `risa sync --force` (so the guard reads dev's modules), `risa ci run components`, PR, Codex, land.

**Backlog:** claim B-1162 when the first slice starts and `risa backlog done` it after slice 5.

## Architectural decisions

- **No behaviour change, no migration, no new dependency, no new helper** (the PRD's first _Decisions_ row is the one exception). Every existing test passes unchanged; a read that would give a different value means stop and tell the orchestrator.
- **The shared read is `formString(form, name)`** in `apps/web/app/lib/core/form.ts`; no slice edits it.
- **Imports:** a relative path to `lib/core/form` in modules that unit tests load (what they do for their other `lib/core` imports); `~/lib/core/form` in routes and components.
- **Leave** `getAll` reads, `form.get(x) === "on"`-style comparisons and truthiness checks as they are.
- **Docs at landing (the orchestrator):** `docs/domain/components.md`, _Layout_: a form's text is read with `lib/core/form`'s `formString`, and `apps/web/app/formReads.test.ts` refuses a local type check.

## How to run this plan

- **Wave 1:** slices 1 to 4, side by side: no file or Check is shared.
- **Wave 2:** slice 5, the guard, once every module has moved.
- No stack for any slice. Slices 1 to 4 spell out each edit (`Model: sonnet`).

## Slice 1: The lib forms

Stack: no · Reads: docs/domain/providers.md, docs/domain/care-periods.md · Tests: unit · Blocked by: none · Check: apps/web/app/lib/core/contactForm.test.ts · Model: sonnet

US 1, 4.

**Build:**

- `apps/web/app/lib/core/contactForm.ts`: delete `text`; its calls in `contactFromForm` become `formString`. `texts` (repeated fields) stays.
- `apps/web/app/lib/providers/providerFormData.ts`: delete `text`; its calls in `providerFromForm` become `formString`.
- `apps/web/app/lib/care-periods/periodFormData.ts`: delete the trimming `text`; its calls in `periodFromForm` become `formString(form, …).trim()`.
- `apps/web/app/lib/profiles/memberContact.ts` `sharingFromForm`: `relationship` becomes `formString(form, SHARING_FIELD.relationship)`.

**Acceptance criteria:**

- [ ] None of the four checks a single field's type itself.
- [ ] `contactForm.test.ts` passes unchanged, and `providerFormData.test.ts`, `periodFormData.test.ts` and `memberContact.test.ts` too; typecheck and lint are clean.

**Blocks:** slice 5.

## Slice 2: The profile and todo sheets

Stack: no · Reads: docs/domain/profiles.md, docs/domain/todos.md · Tests: unit · Blocked by: none · Check: apps/web/app/routes/app/groups/todos/todoFormData.test.ts · Model: sonnet

US 1, 4.

**Build:**

- `apps/web/app/routes/app/groups/profile/detailsFormData.ts`: delete `text`; its calls in `parseRecipientContact` and `plansFromForm` become `formString`. The `getAll(PLAN_KEY)` loop and its key check stay.
- `apps/web/app/routes/app/groups/profile/basicsFormData.ts` `basicsValues`: delete `read`; each field is `formString(form, field)`.
- `apps/web/app/routes/app/groups/todos/todoFormData.ts`: `value` becomes `formString(form, name).trim() || null`; `todoFromForm`'s title becomes `formString(form, FIELD.title)` (untrimmed, as now). `idsOf` stays.

**Acceptance criteria:**

- [ ] None of the three checks a single field's type itself.
- [ ] `todoFormData.test.ts` passes unchanged, and `detailsFormData.test.ts` and `basicsFormData.test.ts` too; typecheck and lint are clean.

**Blocks:** slice 5.

## Slice 3: The staff forms

Stack: no · Reads: docs/domain/admin.md · Tests: unit · Blocked by: none · Check: apps/web/app/routes/admin/user/accountActions.test.ts · Model: sonnet

US 1, 4.

**Build:**

- `apps/web/app/routes/admin/user/accountActions.ts` `parseAccountActionForm` and `apps/web/app/routes/admin/user/helpActions.ts` `parseHelpForm`: each local `text` becomes `(name: string) => formString(form, name).trim()`.
- `apps/web/app/routes/admin/suppressions/suppressionsData.ts`: delete the trimming `text`; its calls in `clearSuppressionAction` become `formString(form, …).trim()`.

**Acceptance criteria:**

- [ ] None of the three checks a field's type itself.
- [ ] `accountActions.test.ts` passes unchanged, and `helpActions.test.ts` and `suppressions.browser.test.tsx` too; typecheck and lint are clean.

**Blocks:** slice 5.

## Slice 4: The inline reads

Stack: no · Reads: docs/domain/auth.md, docs/domain/connectors.md, docs/domain/marketing.md · Tests: unit · Blocked by: none · Check: apps/web/app/routes/app/settings/devices/devices.test.ts · Model: sonnet

US 2, 4.

**Build:**

- `apps/web/app/routes/app/settings/devices/devices.ts` `devicesIntent` and `connectionIntent`: `id` becomes `formString(form, "id")`, and `typeof id === "string" && id` becomes `id`. `intent` stays.
- `apps/web/app/routes/app/groups/settings/assistants/assistants.ts` `assistantsIntent`: the same for `id`; `intent`, `enabled` and `readOnly` stay.
- `apps/web/app/routes/app/home/route.tsx` `clientAction`: `requestId` becomes `formString(form, "requestId")`, and `typeof requestId !== "string"` becomes `!requestId`.
- `apps/web/app/routes/marketing/sections/PublicForm.tsx` `usePublicForm`: `website` in the guard becomes `formString(form, HONEYPOT_FIELD)`; the local goes.

**Acceptance criteria:**

- [ ] None of the four checks a field's type itself.
- [ ] `devices.test.ts` passes unchanged, and the assistants settings page's `assistants.browser.test.tsx` (in `groups/settings/`), home's `pendingRequests.browser.test.tsx` and the marketing home page's `waitlist.browser.test.tsx` (not the admin one) too; typecheck and lint are clean.

**Blocks:** slice 5.

## Slice 5: The guard

Stack: no · Reads: none · Tests: unit · Blocked by: 1, 2, 3, 4 · Check: apps/web/app/formReads.test.ts

US 3.

**Build:** `apps/web/app/formReads.test.ts` (new), modelled on the routes' `shouldRevalidate` guard test:

- A header comment saying the rule: a form's text is read with the core form module's `formString`, so a fix to it is made once.
- A pure `ownFormRead(source)`, parsed with `typescript`. Only for a source that mentions `FormData` or `formData(`, it's true when a `typeof … === "string"` or `!== "string"` tests either a one-argument `.get(…)` call directly, or an identifier that a variable declaration in the same function initialises with one.
- One test reading every TypeScript module under the app folder (no tests, no test worlds, not the core form module itself), expecting none, the offenders listed by path, and that it read some. No exceptions list.
- Matcher tests on inline samples. Caught: a `text` helper, a trimming helper, an inline read into a local, a direct `typeof form.get("a") === "string"`. Spared: `formString` calls, a `getAll` read, `form.get("a") === "on"`, a `typeof` of another value, the same code in a source with no form data.

**Acceptance criteria:**

- [ ] `formReads.test.ts` passes on the branch, and fails (checked by hand, not committed) when one module gets its local read back.
- [ ] Typecheck and lint are clean.

**Blocks:** none.
