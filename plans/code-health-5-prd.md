# PRD: Code health 5 — the last role-name checks onto the role module

Backlog item B-1060. Topic `code-health-5`, cut from `code-health-4` (B-363), which built the role module's capability table, its checks (`isOwnerRole`, `isManagerRole`, `isWriterRole`, …) and the role-name guard (`caretook/no-role-names`). The guard still exempts nine files, marked "swept by code-health-5"; this topic moves them onto the checks and empties those entries.

## Decisions

| Decision                                                                                                                                                                                  | Why                                                                                       | Source  | Cost to change later                          |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- | ------- | --------------------------------------------- |
| No behaviour change: every comparison swaps one for one onto the role module's check, and every existing test passes unchanged                                                            | a refactor; a role gaining or losing access is a bug here                                 | assumed | low: a slice stops and tells the orchestrator |
| Only comparisons move; a role named as data stays (a filter's `value: "owner"`, an invite made with role `"owner"`, the system acting as `"owner" as const`, the audit's `role: "owner"`) | the guard checks comparisons only, and data must name the role it writes or reads         | assumed | low                                           |
| The connector overview's "You are a/an …" picks its article from the role name's first letter, not from a list of role names                                                              | the current list says "a easy_helper"; the role's name in the text stays as today         | assumed | low: one line                                 |
| The profile test world's writer check becomes the role module's `isWriterRole`, so its easy roles no longer get the writers-only recipient details                                        | the item names it: the world treats easy roles as writers, unlike the server's sync rules | assumed | low: a test helper                            |
| The guard's list loses its "swept by code-health-5" entries and the reason itself in a last slice, after the five sweeps                                                                  | the sweeps share no file; one slice owns the list                                         | assumed | low                                           |
| Topic runs after `code-health-4`, `data-rights` and `account-security-2` (all done); no running topic's hot file is touched                                                               | the item's own cut note                                                                   | assumed | low: row order                                |

## Problem

A member's role decides what they may do, and `code-health-4` made the role module the one place that says so. Nine files still compare a role with a role's name (`role === "owner"`, `mine !== "owner" && mine !== "admin"`): the member, invite, group, staff-admin, assistant-request and calendar-setting services, the connector consent page and overview tool, and the group details settings page. Each is a spot a new role, or a changed one, could miss. The profile screens' test world decides who sees the writers-only recipient details with `role !== "viewer"`, so its easy roles see what the real sync rules hide from them, and a test of an easy role there would pass against the wrong world.

## Solution

Every one of those checks asks the role module (`isOwnerRole`, `isManagerRole`, `isWriterRole`), the guard's exempt list keeps only the staff-role files, and the profile test world matches the server on who is a writer. Nothing changes for any member; the connector overview stops saying "a easy_helper".

## User stories

1. As a maintainer adding or changing a group role, I want the services' and the API's owner and manager checks to come from the role module, so that one table change reaches every one of them.
2. As a maintainer, I want the role-name guard to exempt only the staff-role files, so that a new comparison with a group role's name anywhere else fails lint.
3. As a maintainer writing a profile screen test for an easy role, I want the test world to hide the writers-only details the way the sync rules do, so that the test proves what the member really sees.
4. As a member's own AI reading the group overview through a connector, I want a grammatical "You are an easy_helper", so that the line reads right for every role.
5. As a group owner, I want the delete-group and details-shared-outside cards to stay mine alone, so that the refactor of the details page changes nothing I see.

## Implementation decisions

### The swaps

- **Owner checks** (`x === "owner"`, `x !== "owner"`) become `isOwnerRole(x)` / `!isOwnerRole(x)`: in the member service (the actor-is-owner check and the create, change-role and remove rules), the invite service (who may invite an owner, the staff-owner-invite test), the group service (connectors and delete owner-only), the staff-admin service (the former owner on a role change and removal), the assistant-request service (an owner can't ask), the calendar-setting service (details owner-only), the connector consent page (only a non-owner's last request is looked up) and the details settings page (its two owner-only cards).
- **Manager check:** the invite service's link-invite rule (`mine !== "owner" && mine !== "admin"`) becomes `!isManagerRole(mine)`; `null` (not a member) is still refused.
- **The connector overview's article:** `an` when the role name starts with a vowel, else `a`. Same output for the four regular roles; "an easy_helper", "an easy_viewer" for the easy ones.
- **The profile test world's `isWriter`** becomes the role module's `isWriterRole`.

### The guard

The exempt list (the role guard's lists module) keeps the six "staff roles" entries; the reason's type is "staff roles" alone, and the guard's own test refuses any other reason.

No schema, API contract, migration or dependency changes.

## Testing decisions

- **Services:** the existing integration tests for members, invites, the staff group admin and group deletion cover each check; they pass unchanged (prior art: `careGroupMember.int.test.ts`, `groupsAdmin.int.test.ts`).
- **Connectors:** the MCP integration test that reads the overview's text gains one assertion on the owner's "You are an owner" line (prior art: its existing `Time zone:` match).
- **Screens:** the profile screens' browser tests pass with the corrected world; the details page's owner-only cards keep their existing coverage.
- **Guard:** the guard's rule test (the role guard's lists) asserts every exempt entry's reason is "staff roles".
- No browser checks: no flow across the server and sync changes.

## Out of scope

- Role names written as data (filters, inserts, audits, the system's role), and the admin console's role sort order (`ROLE_ORDER`): not checks.
- The staff-role files (`admin` and `support` are account roles): they stay exempt for good.
- The device side's refusals and the services' one `invalid` (`code-health-7`), and plan-reference comments (`code-health-8`).

## Notes

- `careGroupMemberService.ts` is also a hot file of `data-rights-2` (on hold); this topic's change there is four one-line swaps, so a later sync is trivial.
- `code-health-4`'s plan status lists the same nine files; `groupDisplay.ts`'s `ROLE_ORDER` is a sort order, not a check, and stays.
