# PRD: Data rights 2 (delete your account, download your data, staff deletion on request)

Topic `data-rights-2`. Items: B-53 (the account half), B-52, B-356, B-565. B-358, B-562 and B-831 move to the follow-on topic `data-rights-3`, and B-1066 to `fixes-bug` (_Out of scope_).

## Decisions

The costliest to change first.

| Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                             | Why                                                                                                                | Source                              | Cost to change later                |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ | ----------------------------------- | ----------------------------------- |
| A deleted account's care records in groups that still have members stay with the group as "Former member"; staff delete them too when the person asks before their account goes                                                                                                                                                                                                                                                                                      | the family's shared history stays whole; the privacy draft already promises "unless you ask us to delete them too" | asked (a443): as recommended        | high: records kept or gone          |
| Deleting an account is one transaction as `system`: each sole-member group is deleted (`deleteGroup`); each shared group is left by the same steps as leaving; assistant grants revoked; Google disconnected; invites addressed to the account's email deleted; its mail rows cleared (recipient, subject and bodies emptied, waiting ones skipped); `user.deleted` audited; then the account row, whose sessions, sign-in methods, contacts and preferences cascade | nothing personal outlives the account except the kept evidence (data-rights)                                       | assumed                             | high: content is gone for good      |
| On account deletion, open todos assigned to the account become unassigned, not the person's name as a typed-in assignee (leaving still keeps the name)                                                                                                                                                                                                                                                                                                               | a deleted person's name shouldn't stay behind in the group                                                         | assumed                             | medium: names gone                  |
| A last owner of a shared group is refused until they hand over or delete it; the delete card lists those groups with a link to each one's Members page                                                                                                                                                                                                                                                                                                               | the user's answer in data-rights (a239)                                                                            | asked: as recommended (data-rights) | high                                |
| No new hand-over control: an owner makes another member owner in the role menu, then steps down or leaves; B-565 is that path, pinned by a test and reached from the delete card                                                                                                                                                                                                                                                                                     | one control per job; the role menu already does it                                                                 | assumed                             | low: one slice could add a shortcut |
| Export: any member downloads one JSON file of everything they can read: their account (profile, contacts, preferences, their own legal acceptances and consent rows) and each group's live records, live notes as plain text; deleted rows, tokens, hashes, invites and mail left out                                                                                                                                                                                | access is a consumer right; a member can already read all of it in the app                                         | assumed                             | medium: a format others may read    |
| Export is built on the server as the member (RBAC in SQL), online only, rate limited; no import                                                                                                                                                                                                                                                                                                                                                                      | the server holds what the device may not; export is server work                                                    | assumed                             | low                                 |
| Deleting your account asks you to type your email; no fresh-session check (the API context carries no session time; a step-up check is a follow-up)                                                                                                                                                                                                                                                                                                                  | hard to do by accident; the plumbing for a session age would be a slice of its own                                 | assumed                             | low: one slice adds it              |
| Staff (admins only, new capability `users.delete`, a reason, audited) delete an account on request through the same step and the same last-owner rule (staff recover an owner first, an existing tool); no staff export, since staff see no care data and the person exports for themselves. A staff account (admin or support) can't delete itself: its role is taken off first, so the last admin is never deleted                                                 | B-356's need, now that self-service exists                                                                         | assumed                             | medium                              |
| Email suppression rows for a deleted address are left as they are; how long they may keep it is the retention question `data-rights-3` asks with its sweep                                                                                                                                                                                                                                                                                                           | keeping or purging a raw address is retention, a compliance question for the sweep's planner                       | assumed (skeptic s109)              | low                                 |
| B-1066 (a deleted group's join-request mail) goes to `fixes-bug` as a one-slice fix                                                                                                                                                                                                                                                                                                                                                                                  | it touches only `skipGroupMail`; keeps this PRD at six slices                                                      | assumed (skeptic s109)              | low: a row move                     |
| Legal pages that promise only what's built (B-358), notice before a material legal change (B-562), the inactive-group scrub (B-831), the retention sweep and removing Caretook's Google calendar move to `data-rights-3`                                                                                                                                                                                                                                             | a PRD stays about six slices; the legal text is rewritten once deletion and export exist                           | preference                          | low: a row move                     |
| No migration, no new synced table, no new dependency                                                                                                                                                                                                                                                                                                                                                                                                                 | the audit action list has no database check; created_by is a bare id                                               | assumed                             | low                                 |

Skeptic (plan, send-back s109), what changed: the 24-hour session check is dropped (nothing carries a session's age to the API; a step-up check is out of scope); B-1066 moved to `fixes-bug`; slice 1 names its errors part; the export spec lives in its service, not a new domain folder; email suppression's retention moved to `data-rights-3`; a staff account can't delete itself.

## Problem

Nobody can delete their Caretook account or take a copy of their data. The privacy draft says deletion means writing in, yet staff have no tool to do it either: a hand-written row delete would leave a group ownerless and tokens live (B-356). A last owner is told to make someone else an owner first, but nothing leads them there from anywhere but the members list.

## Solution

Settings → Account gets two cards. **Download my data** saves one file with everything the member can see. **Delete account** lists the shared groups they must hand over or delete first, then, once the email is typed, removes the account, leaves every shared group, deletes the groups only they were in, and signs the device out with its copy wiped. Staff get the same delete on an account's admin page, with a reason, for people who write in.

## User stories

1. As a member, I want to delete my account myself, so that my personal information is gone without writing to anyone.
2. As a member deleting my account, I want the groups only I was in deleted with it, so that nothing of mine is left behind.
3. As the last owner of a shared group, I want to be told which groups I must hand over or delete first, with a way there, so that the family isn't left without an owner.
4. As an owner, I want to hand my group to another member, so that I can step away and the group goes on.
5. As a member of a group whose co-member deleted their account, I want the records they added to stay, shown as "Former member", so that the care history stays whole.
6. As a member, I want to download everything I can see in Caretook to a file, so that I have a backup or can take it elsewhere.
7. As a person who wrote in asking to be deleted, I want staff to delete my account (and, if I ask, my records) within the promised time, so that my request is honoured even if I can't sign in.
8. As an admin, I want deletion to follow the same rules as the app, with a reason recorded, so that a request is handled safely and provably.

## Implementation decisions

- **Account deletion** (a new data-layer service):
  - `blockers(ctx)`: the shared groups (another member exists) where the actor is the only owner, with their names.
  - `deleteAccount(tx, { userId, actorId, withRecords })`, the inner step, as `system` inside the caller's transaction:
    - lock the account row and recheck the blockers (`lastOwner`, naming the groups);
    - each group where the account is the only member: `careGroupService.deleteGroup`;
    - each shared group: the leave steps `careGroupMemberService.remove` runs (grants, calendar settings, Google, invites made), exported as one inner step, except that their open todos become unassigned instead of carrying the name;
    - `withRecords` (staff, on request): every live row they created in those groups is soft-deleted, so the data-rights scrub clears it;
    - invites addressed to the account's email are deleted; mail rows to it have recipient, subject and bodies emptied, and waiting ones are skipped (`accountDeleted`);
    - `user.deleted` in the audit log (the actor, the bare target id, a reason for staff, no content);
    - the account row is deleted; Better Auth's sessions, sign-in methods and verifications, and the account's contacts and preferences cascade. Evidence stays (data-rights).
  - `remove(ctx, { confirmEmail })`, the self-service call: the email must match (`wrongEmail`), a staff account is refused (`staffAccount`), then the inner step with `withRecords: false`.
  - Errors live in the care-groups errors part (`accountDeletionService:*`); staff refusals in the admin part.
  - **Hand-over (B-565):** unchanged code; an owner promotes another member with the role menu, then demotes themselves or leaves. A test pins the sequence end to end.
- **Export** (a new data-layer service and a pure spec):
  - **The spec** (server only, in the export service's module; nothing on a device needs it): for each table with a group id, whether it's exported and which columns are left out (tokens, hashes, ciphertext); tables never exported say why (invites: addresses; outbox; Google and sync jobs; connector grants). A unit-level check in the service's test fails when a table with a group id is in neither list.
  - `exportService.forAccount(ctx)` returns `{ format: "caretook-export", version: 1, exportedAt, account, groups: [{ group, recipient, members, tables }] }`, read as the member (RBAC in SQL), deleted rows left out, members by their public profile fields, each live note as its plain text.
- **Procedures** (online, oRPC): `account.export` (rate limited, the existing limiter) and `account.delete` (`{ confirmEmail }`), plus `account.deleteBlockers`. Staff: `admin.users.delete` (`users.delete`, admins; `{ userId, reason, withRecords }`), through `accountAdminService`, which checks the capability, then calls the inner step with the staff actor and reason.
- **Screens:**
  - Settings → Account: **Download my data** (a button; saves `caretook-export-<date>.json`; offline, it says it needs a connection) and **Delete account** (blockers with links to each group's Members page; else a confirm that asks for the email). After deletion the device signs out the way Sign out does, its local copy wiped, and lands on `/sign-in`.
  - Admin → user: a **Delete account** action beside Disable, with a reason and an "also delete their records in shared groups" choice; the last-owner refusal names the groups (the group admin page's recover-owner is the way through).
- **No migration, no new synced table, no new dependency.**

## Testing decisions

- **Integration** (services, `createWorld`; prior art `groupDelete.int.test.ts`, `careGroupMember.int.test.ts`, `consentEvidence.int.test.ts`):
  - deleting an account: sole-member groups gone, shared groups left (grants revoked, Google revoked after commit, todos unassigned), invites to the email gone, mail rows emptied and waiting ones skipped, evidence kept, `user.deleted` audited, the account and its sessions gone; created rows in shared groups kept, with `withRecords` scrubbed; a last owner refused with the group named; a wrong email and a staff account refused;
  - hand-over: promote, then step down and leave, then delete the account;
  - export: each table's rows for a member, nothing from another group, no deleted row, no left-out column; the spec covers every table with a group id;
  - staff delete: admins only, reason required and audited, the same refusals.
- **Component:** the Account page's two cards (offline, blockers, confirm, after delete); the admin user page's delete action (prior art `user.browser.test.tsx`).
- **End to end:** none. The flows cross no sync path a lean check doesn't already cover (sign-out's wipe is `signout-wipe`).

## Out of scope

To `data-rights-3` (to write, after this topic):

- legal pages that promise only what's built, with the placeholders the user fills (B-358);
- notice before a material legal change (B-562);
- the inactive-group scrub (B-831);
- the retention sweep for kept evidence and tombstones;
- removing Caretook's calendar from members' Google accounts on delete.

- a fresh-session (step-up) check before deleting an account;
- what email suppression rows of a deleted address become (retention).

To `fixes-bug`: B-1066, a deleted group's waiting join-request mail.

Also out: import, staff deleting a whole group, staff export, a one-tap hand-over shortcut.

## Notes

- The privacy draft (privacy `content.ts`, _Deleting your information_) still says deletion means writing in. `data-rights-3` rewrites it; until then the claim is narrower than what's built, which is allowed.
- Group deletion's outbox matching (reminder key, `/app/groups/<id>`, invite keys) has no group id to lean on; account deletion matches by recipient address.
