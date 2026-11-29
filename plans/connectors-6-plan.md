# Plan: Connectors 6 (one assistant, several care groups)

> Source PRD: [`plans/connectors-6-prd.md`](connectors-6-prd.md). User-story numbers (US) refer to it. Item: B-340. Topic `connectors-6`, after `account-security-2`.

## Status

### From the user

- 2026-11-29 (run-through start): "run everything through" (the dispatcher's run-through start; the whole plan runs without prompting).

**Landing mode:** run everything through. **Models:** every slice on opus (no `Model:` lines). **Item:** B-340.

**Now (2026-11-29):** waves 1-2 (slices 1, 2, 3, 5) **landed** in dev through PR #444 (land commit on dev 1f4dfec; tier full green, run 46309592494; `--no-review`: Codex out of credits; report a569). Their worktrees are removed. **Wave 3 running** (started 2026-11-29 after `risa backlog ingest`/`list`, nothing new for this topic): slices 4 and 6, worktrees `connectors-6-4` and `connectors-6-6` made, one opus agent each spawned. Slice 4 handed off and merged (600f4f4a4). Slice 6 merged (793d5b615); it added `Tool.acrossGroups` (list_groups needs no `group`, stamps no grant): fold into the doc at landing. Wave CI green (full, run 46312318887 on 66a782eb). Slice worktrees removed. `risa pr` wanted a sync: `risa sync --force` merged dev (15adf3c0f). Full CI green on the synced tip (run 46312977573 on 171cc45c). PR #447 open; Codex out of credits (review exit 4): lands `--no-review`. No browser checks needed (`risa browser --changed --list`). Docs folded into connectors.md. Next: `risa land connectors-6 --tier full --no-review`, then B-340 done, `risa rm connectors-6`. Follow-up filed: B-1155 (drop connect's plain `scope` fallback, fixes-nit).

**For wave 3's agents:** slice 3 kept a plain `scope` field for one ticked group until slice 4; slice 4 posts `scope:<id>` per group (it may drop the plain `scope` from `submitConnectPage`). `ToolContext` lacks the connection: slice 6 sets `connectionGroups` in `protocol.ts`'s `contextFor` from `connection.groups` (`VerifiedGroup` has `name`). Only `tools/call` stamps `last_used_at`: slice 6's "stamps only B" test uses a tool call. The migration is `0059_connector_grant_per_group.sql` (renumbered at the sync).

**At the last landing:** fold slice 4 (the consent page ticks) and slice 6 (`list_groups`) into `docs/domain/connectors.md` (at 10,184 B of 10 KB: trim what you add); B-340 done; `risa rm connectors-6`.

| Slice | Wave | State  | Merge into `prd/connectors-6` (slice commits) |
| ----- | ---- | ------ | --------------------------------------------- |
| 1     | 1    | merged | b1fcd0458 (cb356688b, 527dda8e0)              |
| 2     | 1    | merged | 111733ea4 (80734287c, da0b1fcbb)              |
| 3     | 2    | merged | f089ccbbc (2ce3f35f2)                         |
| 4     | 3    | merged | 600f4f4a4 (e0b2c7706)                         |
| 5     | 2    | merged | c1339eda7 (ea33d966a, be11f0e03)              |
| 6     | 3    | merged | 793d5b615 (60e7c68ee, 66bca98b7, 8511aad53)   |

## Architectural decisions

Durable decisions every slice follows:

- **Grants stay one row per group;** a connection is a member and an OAuth client, with its live grants. Every rule that is per group today (role, switch, read only, leaving) stays per group. Adds a migration (slice 1): the live unique index only, no rows changed.
- **`groupId` never reaches a service from tool input unchecked:** the protocol resolves `group` against the connection's verified groups and builds today's per-group `ToolContext`. Tool handlers don't change.
- **Tokens end with the last live grant** of a member and client; a per-group end drops the plugin's consent row only (Better Auth 1.7.25's refresh grant doesn't check consent, so the other groups keep refreshing).
- **No new dependency, no new route, no sync change.** No running topic's hot files.

## How to run this plan

- **Wave 1: slices 1 and 2 at once.** Slice 1 owns the grant schema, model and service, and `verify`'s new shape (with `http.ts` taking the one group meanwhile); slice 2 owns the consent words and the privacy copy. They share no file.
- **Wave 2: slices 3 and 5 at once,** after slice 1. Slice 3 owns `connect.ts` and the test helper; slice 5 owns `protocol.ts` and `http.ts`. They share no file.
- **Wave 3: slices 4 and 6 at once.** Slice 4 (after 2 and 3) owns the consent page; slice 6 (after 3 and 5) owns `list_groups`, `registry.ts` and the end-to-end test.
- **Until slice 3 lands no connection has two groups,** so slice 1's interim (`http.ts` uses the connection's only group) never misroutes a call.
- **Checks:** stackless slices hand off on `pnpm prd check --quick`. The landing runs the full check once and `pnpm prd browser --changed --base dev` (no flow across sync changes; the consent page's component test covers slice 4).
- **Docs at landing:** fold into [connectors](../docs/domain/connectors.md): the intro ("one care group" becomes the groups ticked), _Consent_ (the accepted limit: a live connection gains a group only after one is disconnected, as the plugin skips `/connect` while its consent stands), _Grants_ (unique key, verify's groups, per-group ending), _`/mcp`_ (`group`, the limit per connection), _Tools_ (`list_groups`). It is at its 10 KB budget: trim what you add.
- **When it's done:** `pnpm prd rm connectors-6` sets the row done.

## Slice 1: Grants per group

Stack: no · Reads: docs/domain/connectors.md, docs/domain/data-layer.md · Tests: integration · Blocked by: none · Check: packages/data/src/services/connectorGrant.int.test.ts

User stories: 7, 8, 10, 11.

What to build (PRD _Implementation decisions_, "Grants per group (data)", "Ending grants" and "Verify returns a connection"):

- `packages/data/src/db/schema/connectors/connectorGrant.ts`: the live unique index on member, client and group (its comment says so). Adds a migration (`pnpm datastore:generate`).
- `packages/data/src/models/connectorGrant/connectorGrantModel.ts`: `listLive(userId, clientId, tx?)` (new, replacing `getLive`); split `revokeTokens` into `endConsent(userId, clientId, tx)` (new: the `oauth_consent` row) and `revokeTokens` (access and refresh tokens only).
- `packages/data/src/services/connectorGrantService.ts`:
  - `grantGroups(ctx, { clientId, redirectUri, groups: { groupId, scope }[] })` (new): checks each group as today, refuses the whole list on the first failure (its code), replaces the member and client's live set with one grant per group, returns their views. `grant` keeps its signature and return as a one-group call of it, so its callers (`connect.ts`, `consentEvidence.int.test.ts`, `groupDelete.int.test.ts`) don't change.
  - `endGrants` drops each touched member and client's consent and ends their tokens only when no live grant is left.
  - `verify` returns `VerifiedConnection` (new type: `authUser`, `clientName`, `connectionKey`, `groups: VerifiedGroup[]`, each with `groupId`, `role`, `scope`, `readOnlyByOwner`, `grantId`) from `listLive`, each group checked as today; none left: `invalidToken`. It no longer stamps; `touchGrant(grantId)` (new export) does.
- `packages/api/src/connectors/http.ts` `createMcpHandler` (interim, slice 5 replaces it): builds today's context from `groups[0]` and stamps its grant.

Acceptance criteria:

- Integration test `packages/data/src/services/connectorGrant.int.test.ts` (its verify cases move to the new shape): `grantGroups` with two groups makes two live grants; a failing group (switch off, not a member, a scope the role lacks) refuses the whole call and keeps the old set; granting again replaces the set and ends the old tokens; `revoke` of one of two leaves the tokens and drops the consent; revoking the last ends the tokens; `revokeForGroup` and `revokeForMember` end only that group's grant; `revokeAllForUser` ends all and the tokens; `verify` lists both groups, drops one whose switch is off or that the member left, and refuses when none is left.

Blocks: 3, 5.

## Slice 2: Consent words for several groups

Stack: no · Reads: docs/domain/connectors.md, docs/domain/marketing.md · Tests: unit · Blocked by: none · Check: packages/data/src/db/schema/connectors/connectorRules.test.ts

User stories: 1, 12.

What to build (PRD _Decisions_, the consent and privacy rows):

- `packages/data/src/db/schema/connectors/connectorRules.ts`: `CONNECTOR_CONSENT_TEXT` says "the care groups I tick" for "this care group"; `CONNECTOR_CONSENT_VERSION` moves to the day it lands.
- `apps/web/app/routes/marketing/privacy/content.ts`: "to one care group" becomes "to one or more of their care groups"; the disconnect paragraph says disconnecting from one group leaves the others.
- `apps/web/app/routes/marketing/health-data-privacy/content.ts`: the same in its connector paragraphs. A "last updated" date on either page moves too.

Acceptance criteria:

- Unit test `packages/data/src/db/schema/connectors/connectorRules.test.ts`: the new version pins the new text's hash (the old versions stay listed).

Blocks: 4.

## Slice 3: Connect reads several groups

Stack: no · Reads: docs/domain/connectors.md, docs/domain/auth.md · Tests: integration · Blocked by: 1 · Check: packages/api/src/connectors/oauth.int.test.ts

User stories: 1, 2, 3, 6.

What to build (PRD _Implementation decisions_, "Consent"):

- `packages/api/src/connectors/connect.ts` `submitConnectPage`: reads the repeated `groupId` and each `scope:<groupId>` (none ticked: "Choose a care group."); calls `grantGroups`; the OAuth scopes it accepts are the union over the ticked groups (`acceptedOAuthScopes` of `readWrite` when any group is readWrite and the client asked to write), and each group's effective scope is narrowed as today; if the plugin refuses, every new grant is revoked. `ConnectedTo.groupName` becomes the names joined ("A and B", "A, B and C"), so the route and its success title don't change.
- `packages/api/src/connectors/testing.ts` `connectAssistant`: takes `groups: { groupId, scope }[]` (keeps `groupId` and `scope` as the one-group shorthand); `connectForm` writes the new fields.

Acceptance criteria:

- Integration test `packages/api/src/connectors/oauth.int.test.ts`: connecting two groups makes two grants and one token; read in A and write in B: the token carries `group:write` and a write to B works while A stays read; the joined name in the outcome; no tick refused; a plugin refusal leaves no live grant. The one-group cases still pass.

Blocks: 4, 6.

## Slice 4: The consent page ticks several groups

Stack: no · Reads: docs/domain/connectors.md, docs/domain/components.md · Tests: component · Blocked by: 2, 3 · Check: apps/web/app/routes/connectors/connect/connect.browser.test.tsx

User stories: 1, 2, 3.

What to build (PRD _Decisions_, the consent page row):

- `apps/web/app/routes/connectors/connect/ConnectConsent.tsx` `ConnectConsent`: each eligible group with a tick (the only group ticked by default), and under each ticked group its scope choice (today's `ChoiceGroup`, named `scope:<groupId>`); Connect needs a tick and the consent box. The success step shows the joined names it gets.

Acceptance criteria:

- Component test `apps/web/app/routes/connectors/connect/connect.browser.test.tsx`: two groups listed with ticks; ticking shows that group's scope choice (a viewer's group offers read only); Connect disabled with no tick or no consent; the posted form carries both groups and their scopes; the new consent text shows. The one-group cases still pass.

Blocks: none.

## Slice 5: Calls name their group

Stack: no · Reads: docs/domain/connectors.md, docs/domain/api.md · Tests: unit · Blocked by: 1 · Check: packages/api/src/connectors/protocol.test.ts

User stories: 4, 5, 6, 8, 9.

What to build (PRD _Implementation decisions_, "The MCP layer resolves the group"):

- `packages/api/src/connectors/protocol.ts`: `handleMcp(message, connection, tools, prompts)`; `resolveGroup(connection, value)` (new, exported: id, or a case-folded name matching exactly one; `mcp:groupRequired`, `mcp:groupNotConnected` as `isError` results naming each group's name and id); `tools/list` and `prompts/list` by the union of scopes; `tools/list` adds the optional `group` property to each tool's schema here (`withGroupArgument`, new, over `registry.ts`'s `describeTool`, which stays as is); `callTool` strips `group`, builds the per-group `ToolContext`, then today's scope answers; the reply carries `usedGrantId`.
- `packages/api/src/connectors/http.ts` `createMcpHandler`: passes the connection (slice 1's interim goes); the per-grant limiter counts by `connectionKey`; stamps `usedGrantId` through `touchGrant`.

Acceptance criteria:

- Unit test `packages/api/src/connectors/protocol.test.ts` (its fixtures move to a one-group connection): one group, `group` left out, works; two groups: by id, by a name in another case; an ambiguous name and none named answer `mcp:groupRequired`, a foreign id `mcp:groupNotConnected`, each naming the groups; a write named at a read group gets the 403 challenge, at an owner's read-only group `mcp:groupReadOnly`; `tools/list` shows writes when any group may write; every listed tool's schema has an optional `group`; the reply's `usedGrantId` is the named group's grant.

Blocks: 6.

## Slice 6: List the groups, end to end

Stack: no · Reads: docs/domain/connectors.md · Tests: integration · Blocked by: 3, 5 · Check: packages/api/src/connectors/groups.int.test.ts

User stories: 4, 7, 8, 9, 10, 11.

What to build (PRD _Implementation decisions_, "`list_groups`"):

- `packages/api/src/connectors/registry.ts` `ToolContext`: `connectionGroups` (new optional field; `callTool` in `protocol.ts` sets it, one line).
- `packages/api/src/connectors/tools/listGroups.ts` (new): `list_groups` (read; no input of its own): the connection's groups with id, name, the recipient's preferred name, scope and `readOnlyByOwner`.
- `packages/api/src/connectors/tools/index.ts`: `list_groups` (new) first among the reads.

Acceptance criteria:

- Integration test `packages/api/src/connectors/groups.int.test.ts` (new), one member in two groups connected once through `connectAssistant`: `list_groups` lists both (no email, phone or address in its answer); a read names each group and gets that group's data only; an owner of A disconnects A: calls for A answer `mcp:groupNotConnected`, B still works (a refresh too), and a fresh authorize comes back to `/connect`; A's switch off, the member leaving A and A's read-only setting touch only A; disconnecting B too ends the token (401); a call on B stamps only B's `last_used_at`; the 60-a-minute limit counts both groups' calls together; `/revoke-sessions` ends both.

Blocks: none.
