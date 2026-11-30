# Plan: Data rights 2

> Source PRD: [`plans/data-rights-2-prd.md`](data-rights-2-prd.md). User-story numbers (US) refer to it. Items B-53 (the account half), B-52, B-565 (B-1066 went to `fixes-bug`, B-356 to `data-rights-3`). Topic `data-rights-2`.

## Status

**From the user:**

- (none yet beyond the start prompt, 2026-11-29: "Landing mode: run everything through.")

**Landing mode:** run everything through (started by the dispatcher, 2026-11-29): start every ready slice, land each green wave, ask only real questions (`risa ask`). Wave gate: a requested CI run (`risa ci run <tier> --wait`), which replaces the quick checks named below.

**Now (hand-over, 2026-11-29):** waves 1 and 2 landed (wave 2: 11cc4f673, PR #474, `--no-review`, Codex out of credits; CI components green on 8d739c4dc). Its docs are folded (api, app-shell, care-groups, auth) and its report is filed. Wave 3 (the last): slice 5 handed off and merged (348d24180); its agent is idle, its worktree kept until the verdict. CI run 46339840988 on 402f60759: 4 failures of slice 5's (avatarCard.browser, settings.browser at 420 and 1280: the new card's blockers call and status), fixed (004e09e71), merged d9d50b826; CI rerun requested. Browser checks (app-shell, layout-offline, marketing) pass; a real deletion was tried once in the browser (account, sessions and memberships gone, device copy wiped, on /sign-in). Next: merge the fix, rerun CI (components), then land, fold docs, `risa rm data-rights-2`. Not run by the slice: `callLimits.int`, `procedureSweep.int`, the other account component tests (CI's). `meta.groups` doesn't reach the client (the card reloads `blockers`).

- Pass to slice 5: `remove` refuses staff but `deleteAccount` doesn't; whether `lastOwner`'s `meta.groups` reaches the client is unchecked (`blockers` gives the same list); the card reads `useSyncState().connected`, as ExportCard does; new procedures need a `CALL_LIMITS` entry.
- Browser checks: `risa browser --changed --base dev` only, never `--suite` unasked (the user's standing rule).
- Docs at wave 3's landing: api.md _Limits_ and procedures, app-shell's Account cards (`DeleteAccountCard`), care-groups. All four docs sit at 10,199-10,239 of 10,240 bytes: trim more than you add.
- Slice 3: viewers and Easy roles get no `careRecipientDetailsSchema` rows (RBAC); the criterion was corrected.
- Follow-ups filed: B-1191 (fixes-bug), B-1192, B-1193 (data-rights-3), B-1199 (export size, data-rights-3), B-1200 (native download, hosting). Reports: a602 (wave 1), a605 (wave 2).

| Slice | Wave | State  | Merge into `prd/data-rights-2` (slice commits) |
| ----- | ---- | ------ | ---------------------------------------------- |
| 1     | 1    | landed | a68ca5054 (7b1f2b057, b9177f9c4)               |
| 2     | 2    | landed | 59c2e7671 (3afb44855)                          |
| 3     | 1    | landed | 473a5b7d8 (6011a2fde, 21faeaec1)               |
| 4     | 2    | landed | bca2f6572 (cb203b5f8, 8d721aff9)               |
| 5     | 3    | merged | 348d24180 (713093d83, fa0b9fb7c, b8a1a9b17)    |

**Backlog:** claim each slice's item when it starts. `done` B-565 after slice 1, B-52 after slice 4, B-53 after slice 5.

## Architectural decisions

Durable decisions every slice follows:

- **One deletion step.** `accountDeletionService.deleteAccount(tx, …)` is the only code that deletes an account; self-service calls it now, staff in `data-rights-3`. It reuses `careGroupService.deleteGroup` and the leave steps of `careGroupMemberService`, never copies them.
- **Deletion is server work:** online only, as `system` in one transaction; Google is revoked after commit and never blocks.
- **Evidence never goes:** consent, legal acceptance and the audit log keep bare ids (data-rights).
- **One export spec** (server only, in the export service's module) says what each table with a group id gives the file; a check fails when a table is in neither list.
- **The role menu is the hand-over.** No new control for it.
- **No migration, no new synced table, no new dependency.**
- **New procedures** follow `account-security-2`'s limits manifest (this topic runs after it): add each one where its sweep asks.
- **Loops don't edit docs.** At landing the orchestrator folds the rules into [care-groups](../docs/domain/care-groups.md) (account deletion, hand-over), [auth](../docs/domain/auth.md), [app-shell](../docs/domain/app-shell.md) (the Account cards).

## How to run this plan

- **Waves:** (1, 3) → (2, 4) → 5.
- **Gates:** each slice hands off on `pnpm prd check --quick "slice hand-off"`. Wave gates are quick checks; no browser check is named.
- **Ownership:**
  - slice 1: the leave steps and the hand-over pin;
  - slice 2: the account deletion step;
  - slice 3: the export spec and service;
  - slice 4: `account.export` and the Download card;
  - slice 5: `account.delete` and the Delete card.
- **Shared files:** `packages/data/src/services/index.ts`, `packages/api/src/router.ts`, the errors parts and `account-security-2`'s limits manifest (slices 4 and 5 each add their entries at the end): append only. Slices 4 and 5 both edit `apps/web/app/routes/app/settings/account/route.tsx` and `packages/api/src/app-shell/account.ts`, so 5 waits for 4.
- **Beside other topics:** this topic runs after `account-security-2` (its hot `models/careGroupMember/`, `procedures.ts`, `rateLimit.ts` and the limits manifest). `contract-migrations` is hot on `db/schema/care-groups/`, `migrations/`, `todoService.ts` and `timelineEntryService.ts`: this topic edits none of them (slice 1 skips `releaseAssignee` rather than changing it).

---

## Slice 1: Leave steps for a deleted account, and the hand-over

Stack: no · Reads: docs/domain/care-groups.md, docs/domain/todos.md · Tests: integration · Blocked by: none · Check: packages/data/src/services/careGroupMember.int.test.ts

**Backlog:** B-565. **User stories:** 4, 5.

### What to build

- `packages/data/src/services/careGroupMemberService.ts`: export the leave steps of `remove` as one inner function, `leaveSteps(tx, { groupId, userId, keepName })`. `remove` calls it unchanged (`keepName: true`); with `keepName: false` it skips `releaseAssignee` (the todo's `assignee_id` already nulls when the account row goes), so `todoService.ts` is not edited.

### Acceptance criteria

- [ ] Integration (`careGroupMember.int.test.ts`): `leaveSteps` with `keepName: false` revokes grants, calendar settings, Google and the member's invites, and leaves their open todos with no typed-in name; `remove` still keeps the name; hand-over: an owner makes another member owner, demotes themselves, then leaves.

**Blocks:** 2.

---

## Slice 2: Delete an account (the step)

Stack: no · Reads: docs/domain/care-groups.md, docs/domain/data-layer.md, docs/domain/auth.md, docs/domain/notifications.md · Tests: integration · Blocked by: 1 · Check: packages/data/src/services/accountDelete.int.test.ts (new)

**Backlog:** B-53. **User stories:** 1, 2, 3, 5.

### What to build

- `packages/data/src/services/accountDeletionService.ts` (new): `blockers`, `deleteAccount(tx, { userId, actorId, reason })` and `remove(ctx, { confirmEmail })` as _Implementation decisions_, **Account deletion** says. `reason` (optional, for `data-rights-3`'s staff call) goes to the audit entry.
- Each shared group is left through slice 1's `leaveSteps` with `keepName: false`.
- `packages/data/src/errors/care-groups.ts`: `accountDeletionService:wrongEmail`, `:staffAccount`, `:lastOwner` (with the groups).
- `packages/data/src/db/schema/admin/adminAudit.ts`: `user.deleted` in `AUDIT_ACTIONS` and its label in `AUDIT_ACTION_LABELS` (no database check, so no migration).
- `packages/data/src/services/index.ts`: export the service.

### Acceptance criteria

- [ ] Integration (`accountDelete.int.test.ts`):
  - a member in one sole-member group and one shared group: the sole group is gone, the shared one keeps its other members and the records the account created (author unknown, so "Former member"), their grants revoked, Google revoked after commit, open todos unassigned;
  - invites addressed to the account's email are gone; its mail rows have empty recipient, subject and bodies, and waiting ones are `skipped` (`accountDeleted`);
  - consent, legal acceptance and audit rows remain with bare ids; `user.deleted` is recorded; the user, sessions and sign-in methods are gone;
  - a last owner of a shared group is refused (`lastOwner`, naming the group) and nothing changes;
  - a wrong email (`wrongEmail`) and an admin or support account (`staffAccount`) are refused;
  - after a hand-over (another member made owner, the actor demoted) the account deletes.

**Blocks:** 5.

## Slice 3: Export (the file)

Stack: no · Reads: docs/domain/data-layer.md, docs/domain/care-groups.md, docs/domain/live-notes.md · Tests: integration · Blocked by: none · Check: packages/data/src/services/accountExport.int.test.ts (new)

**Backlog:** B-52. **User stories:** 6.

### What to build

- `packages/data/src/services/exportService.ts` (new): `EXPORT_SPEC`, per table with a group id, exported with its left-out columns, or never exported with a reason (_Implementation decisions_, **Export**); and `forAccount(ctx)`, which builds the file as the member, through the models (RBAC in SQL): the account part, then each group's recipient, members (public profile fields) and tables; deleted rows out; live notes as their text.
- `packages/data/src/services/index.ts`: export it.

### Acceptance criteria

- [ ] Integration (`accountExport.int.test.ts`):
  - every table in the Drizzle schema with a group id is in the spec's exported or never-exported list, and every listed column exists;
  - a member of two groups gets both, with a row of each exported table; nothing from a group they're not in; no deleted row; no left-out column (token, hash, ciphertext);
  - a viewer and an Easy viewer get the same group rows as an owner, except what their role can't read (the recipient's details: the PRD's RBAC rule wins) and each member's own calendar and reminder rows;
  - a live note comes as plain text; the account part has their profile, contacts, preferences, own legal acceptances and consent rows, and no one else's.

**Blocks:** 4.

## Slice 4: Download my data

Stack: no · Reads: docs/domain/components.md, docs/domain/app-shell.md, docs/domain/api.md · Tests: component · Blocked by: 3 · Check: apps/web/app/routes/app/settings/account/exportCard.browser.test.tsx (new)

**Backlog:** B-52. **User stories:** 6.

### What to build

- `packages/api/src/app-shell/account.ts` (new): `account.export`, a signed-in procedure calling `exportService.forAccount`, rate limited with the existing limiter; `packages/api/src/router.ts`: register `account`.
- `apps/web/app/routes/app/settings/account/ExportCard.tsx` (new): a **Download my data** card; the button calls `account.export` and saves `caretook-export-<YYYY-MM-DD>.json`; offline, it says it needs a connection; a failure shows the server's reason.
- `apps/web/app/routes/app/settings/account/route.tsx`: the card after the profile card.

### Acceptance criteria

- [ ] Component (`exportCard.browser.test.tsx`): the button calls `account.export` and saves a file named for today with the returned JSON; offline, the button is disabled with the reason; a refusal shows its message.

**Blocks:** 5.

## Slice 5: Delete my account

Stack: no · Reads: docs/domain/components.md, docs/domain/app-shell.md, docs/domain/auth.md, docs/domain/sync.md · Tests: component · Blocked by: 2, 4 · Check: apps/web/app/routes/app/settings/account/deleteAccount.browser.test.tsx (new)

**Backlog:** B-53, B-565. **User stories:** 1, 2, 3, 4.

### What to build

- `packages/api/src/app-shell/account.ts`: `account.deleteBlockers` and `account.delete` (`{ confirmEmail }`) calling `accountDeletionService`.
- `apps/web/app/routes/app/settings/account/DeleteAccountCard.tsx` (new): the last card. Online, it loads the blockers: with any, it lists each group with a link to its Members page (`appUrls`) and says to make someone else an owner or delete the group; with none, **Delete account** opens a `<dialog>` that asks for the email and names what goes (the account, the groups only they're in) and what stays (records in shared groups). On success the device signs out the way Sign out does (its local copy wiped) and lands on `/sign-in`.
- `apps/web/app/routes/app/settings/account/route.tsx`: the card last.

### Acceptance criteria

- [ ] Component (`deleteAccount.browser.test.tsx`): blockers list their groups with links to Members and no delete button; with none, a wrong email keeps the button disabled, the right one calls `account.delete` and then signs out (the sign-out path is reached); a `staffAccount` refusal shows its message; offline, the card says it needs a connection.

**Blocks:** none.
