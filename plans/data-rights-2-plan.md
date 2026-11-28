# Plan: Data rights 2

> Source PRD: [`plans/data-rights-2-prd.md`](data-rights-2-prd.md). User-story numbers (US) refer to it. Items B-53 (the account half), B-52, B-356, B-565 (B-1066 went to `fixes-bug`). Topic `data-rights-2`.

## Status

| Slice | Wave | State   | Merge into `prd/data-rights-2` (slice commits) |
| ----- | ---- | ------- | ---------------------------------------------- |
| 1     | 1    | planned |                                                |
| 2     | 1    | planned |                                                |
| 3     | 2    | planned |                                                |
| 4     | 3    | planned |                                                |
| 5     | 2    | planned |                                                |
| 6     | 3    | planned |                                                |

**Backlog:** claim each slice's item when it starts. `done` B-565 after slice 1, B-52 after slice 3, B-53 after slice 4, B-356 after slice 6.

## Architectural decisions

Durable decisions every slice follows:

- **One deletion step.** `accountDeletionService.deleteAccount(tx, …)` is the only code that deletes an account; self-service and staff call it with their actor. It reuses `careGroupService.deleteGroup` and the leave steps of `careGroupMemberService`, never copies them.
- **Deletion is server work:** online only, as `system` in one transaction; Google is revoked after commit and never blocks.
- **Evidence never goes:** consent, legal acceptance and the audit log keep bare ids (data-rights).
- **One export spec** (server only, in the export service's module) says what each table with a group id gives the file; a check fails when a table is in neither list.
- **The role menu is the hand-over.** No new control for it.
- **No migration, no new synced table, no new dependency.**
- **New procedures** follow `account-security-2`'s limits manifest (this topic runs after it): add each one where its sweep asks.
- **Loops don't edit docs.** At landing the orchestrator folds the rules into [care-groups](../docs/domain/care-groups.md) (account deletion, hand-over), [auth](../docs/domain/auth.md), [admin](../docs/domain/admin.md) (`users.delete`), [app-shell](../docs/domain/app-shell.md) (the Account cards) and [ops](../ops/runbook.md) (the staff procedure for a deletion request: confirm the person by their account's email, recover an owner first if the refusal names groups, delete with the reason, reply within 45 days).

## How to run this plan

- **Waves:** (1, 2) → (3, 5) → (4, 6).
- **Gates:** each slice hands off on `pnpm prd check --quick "slice hand-off"`. Wave gates are quick checks; no browser check is named.
- **Ownership:**
  - slice 1: the account deletion step and the hand-over pin;
  - slice 2: the export spec and service;
  - slice 3: `account.export` and the Download card;
  - slice 4: `account.delete` and the Delete card;
  - slice 5: staff delete (service and procedure, `withRecords`);
  - slice 6: the admin user page's delete action.
- **Shared files:** `packages/data/src/services/index.ts`, `packages/api/src/router.ts`, the errors parts and `account-security-2`'s limits manifest (slices 3 and 5 each add their entries at the end): append only. Slices 3 and 4 both edit `apps/web/app/routes/app/settings/account/route.tsx` and `packages/api/src/app-shell/account.ts`, so 4 waits for 3.
- **Beside other topics:** this topic runs after `account-security-2` (its hot `models/careGroupMember/`, `procedures.ts`, `rateLimit.ts` and the limits manifest). `contract-migrations` is hot on `db/schema/care-groups/` and `migrations/`: this topic touches neither.

---

## Slice 1: Delete an account (the step)

Stack: no · Reads: docs/domain/care-groups.md, docs/domain/data-layer.md, docs/domain/auth.md, docs/domain/notifications.md · Tests: integration · Blocked by: none · Check: packages/data/src/services/accountDelete.int.test.ts (new)

**Backlog:** B-53, B-565. **User stories:** 1, 2, 3, 4, 5.

### What to build

- `packages/data/src/services/accountDeletionService.ts` (new): `blockers`, `deleteAccount(tx, { userId, actorId, withRecords, reason })` and `remove(ctx, { confirmEmail })` as _Implementation decisions_, **Account deletion** says. `withRecords` is accepted and passed through but only slice 5 implements it (until then a `true` returns `notImplemented`); `reason` goes to the audit entry.
- `packages/data/src/services/careGroupMemberService.ts`: export the leave steps of `remove` as one inner function (`leaveSteps(tx, groupId, userId, { keepName })`), used by `remove` unchanged (`keepName: true`) and by account deletion (`keepName: false`: todos unassigned).
- `packages/data/src/errors/care-groups.ts`: `accountDeletionService:wrongEmail`, `:staffAccount`, `:lastOwner` (with the groups), `:notImplemented`.
- `packages/data/src/db/schema/admin/adminAudit.ts`: `user.deleted` in `AUDIT_ACTIONS` and its label in `AUDIT_ACTION_LABELS` (no database check, so no migration).
- `packages/data/src/services/index.ts`: export the service.

### Acceptance criteria

- [ ] Integration (`accountDelete.int.test.ts`):
  - a member in one sole-member group and one shared group: the sole group is gone, the shared one keeps its other members and the records the account created (author unknown, so "Former member"), their grants revoked, Google revoked after commit, open todos unassigned;
  - invites addressed to the account's email are gone; its mail rows have empty recipient, subject and bodies, and waiting ones are `skipped` (`accountDeleted`);
  - consent, legal acceptance and audit rows remain with bare ids; `user.deleted` is recorded; the user, sessions and sign-in methods are gone;
  - a last owner of a shared group is refused (`lastOwner`, naming the group) and nothing changes;
  - a wrong email (`wrongEmail`) and an admin or support account (`staffAccount`) are refused;
  - hand-over: the owner makes another member owner, demotes themselves, then deletes their account.

**Blocks:** 4, 5.

## Slice 2: Export (the file)

Stack: no · Reads: docs/domain/data-layer.md, docs/domain/care-groups.md, docs/domain/live-notes.md · Tests: integration · Blocked by: none · Check: packages/data/src/services/accountExport.int.test.ts (new)

**Backlog:** B-52. **User stories:** 6.

### What to build

- `packages/data/src/services/exportService.ts` (new): `EXPORT_SPEC`, per table with a group id, exported with its left-out columns, or never exported with a reason (_Implementation decisions_, **Export**); and `forAccount(ctx)`, which builds the file as the member, through the models (RBAC in SQL): the account part, then each group's recipient, members (public profile fields) and tables; deleted rows out; live notes as their text.
- `packages/data/src/services/index.ts`: export it.

### Acceptance criteria

- [ ] Integration (`accountExport.int.test.ts`):
  - every table in the Drizzle schema with a group id is in the spec's exported or never-exported list, and every listed column exists;
  - a member of two groups gets both, with a row of each exported table; nothing from a group they're not in; no deleted row; no left-out column (token, hash, ciphertext);
  - a viewer and an Easy viewer get the same group rows as an owner;
  - a live note comes as plain text; the account part has their profile, contacts, preferences, own legal acceptances and consent rows, and no one else's.

**Blocks:** 3.

## Slice 3: Download my data

Stack: no · Reads: docs/domain/components.md, docs/domain/app-shell.md, docs/domain/api.md · Tests: component · Blocked by: 2 · Check: apps/web/app/routes/app/settings/account/exportCard.browser.test.tsx (new)

**Backlog:** B-52. **User stories:** 6.

### What to build

- `packages/api/src/app-shell/account.ts` (new): `account.export`, a signed-in procedure calling `exportService.forAccount`, rate limited with the existing limiter; `packages/api/src/router.ts`: register `account`.
- `apps/web/app/routes/app/settings/account/ExportCard.tsx` (new): a **Download my data** card; the button calls `account.export` and saves `caretook-export-<YYYY-MM-DD>.json`; offline, it says it needs a connection; a failure shows the server's reason.
- `apps/web/app/routes/app/settings/account/route.tsx`: the card after the profile card.

### Acceptance criteria

- [ ] Component (`exportCard.browser.test.tsx`): the button calls `account.export` and saves a file named for today with the returned JSON; offline, the button is disabled with the reason; a refusal shows its message.

**Blocks:** 4.

## Slice 4: Delete my account

Stack: no · Reads: docs/domain/components.md, docs/domain/app-shell.md, docs/domain/auth.md, docs/domain/sync.md · Tests: component · Blocked by: 1, 3 · Check: apps/web/app/routes/app/settings/account/deleteAccount.browser.test.tsx (new)

**Backlog:** B-53, B-565. **User stories:** 1, 2, 3, 4.

### What to build

- `packages/api/src/app-shell/account.ts`: `account.deleteBlockers` and `account.delete` (`{ confirmEmail }`) calling `accountDeletionService`.
- `apps/web/app/routes/app/settings/account/DeleteAccountCard.tsx` (new): the last card. Online, it loads the blockers: with any, it lists each group with a link to its Members page (`appUrls`) and says to make someone else an owner or delete the group; with none, **Delete account** opens a `<dialog>` that asks for the email and names what goes (the account, the groups only they're in) and what stays (records in shared groups). On success the device signs out the way Sign out does (its local copy wiped) and lands on `/sign-in`.
- `apps/web/app/routes/app/settings/account/route.tsx`: the card last.

### Acceptance criteria

- [ ] Component (`deleteAccount.browser.test.tsx`): blockers list their groups with links to Members and no delete button; with none, a wrong email keeps the button disabled, the right one calls `account.delete` and then signs out (the sign-out path is reached); a `staffAccount` refusal shows its message; offline, the card says it needs a connection.

**Blocks:** none.

## Slice 5: Staff delete an account

Stack: no · Reads: docs/domain/admin.md, docs/domain/care-groups.md · Tests: integration · Blocked by: 1 · Check: packages/api/src/admin/usersAdmin.int.test.ts

**Backlog:** B-356. **User stories:** 5, 7, 8.

### What to build

- `packages/data/src/db/schema/admin/staffRules.ts`: `users.delete` for admins.
- `packages/data/src/services/accountDeletionService.ts` `deleteAccount`: `withRecords` soft-deletes every live row the account created in the shared groups it leaves (the soft-delete tables, through their models as `system`), so the data-rights triggers scrub them.
- `packages/data/src/services/accountAdminService.ts`: `deleteAccount(ctx, { userId, reason, withRecords })`: the capability and reason checks as `disable` does, never yourself, then the inner step with the staff actor and reason.
- `packages/api/src/admin/usersAdmin.ts`: `delete` (`staffProcedure("users.delete")`).
- `packages/data/src/errors/admin.ts`: the staff refusals (`accountAdmin:deleteSelf`, the reason).

### Acceptance criteria

- [ ] Integration (`usersAdmin.int.test.ts`): an admin deletes an account with a reason (audited with it); support and members are refused; no reason, yourself and a last owner (groups named) are refused; with `withRecords`, the account's rows in a shared group are scrubbed tombstones, without it they stay.

**Blocks:** 6.

## Slice 6: Delete from the admin user page

Stack: no · Reads: docs/domain/components.md, docs/domain/admin.md · Tests: component · Blocked by: 5 · Check: apps/web/app/routes/admin/user/user.browser.test.tsx

**Backlog:** B-356. **User stories:** 7, 8.

### What to build

- `apps/web/app/routes/admin/user/accountActions.ts`: the `delete` action (reason, `withRecords`) calling `admin.users.delete`.
- `apps/web/app/routes/admin/user/AccountAdminActions.tsx`: **Delete account** beside Disable for admins: a `<dialog>` with the reason, an "also delete their records in shared groups" checkbox and a typed email confirm; a `lastOwner` refusal names the groups with links to their admin pages. After deletion the page returns to the users list.

### Acceptance criteria

- [ ] Component (`user.browser.test.tsx`): admins see the action and support doesn't; the confirm needs a reason and the email; it sends `withRecords` as ticked; a `lastOwner` refusal lists the groups with links; success goes to the users list.

**Blocks:** none.
