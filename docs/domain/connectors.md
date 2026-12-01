# Connectors (a member's own Claude or ChatGPT, over MCP)

A member connects their own assistant to **the care groups they tick**: it reads what they see, writes by quick entry's rules. **No MCP SDK**. **Web only:** `/mcp`, `/connect` (a server loader), `/.well-known/` (`routes/connectors/routes.ts`).

## OAuth (`packages/auth/src/connectors.ts`)

- `@better-auth/oauth-provider` (`1.7.25`): PKCE S256, open dynamic registration of public clients (`/oauth2/register`, 600 a minute per IP), scopes `group:read`, `group:write`, `offline_access`; 1 h access, 30-day rotating refresh. A replayed refresh token or code revokes the family.
- **Opaque tokens** (`disableJwtPlugin: true`). The resource is `${BETTER_AUTH_URL}/mcp`.
- `CONNECTOR_DISABLED_PATHS` turns off client, consent admin, userinfo, end-session; `clientPrivileges`, `resourcePrivileges` refuse all. The `caretook-connectors` plugin's `SERVER_ONLY` endpoints (`/connector/verify-token`, `/connector/check-query`) 404 over HTTP.
- The plugin's 7 tables: `db/schema/auth/oauth.ts`.

## Consent (`/connect`)

- Authorize sends to `/connect?…&sig=…` (signed, 10 min); signed out, `/sign-in`. It reads the session live: it mints tokens. `connectMember` (`connect.ts`) rate-limits it.
- `ConnectConsent.tsx`: client and redirect host, a tick per group with the switch on (a lone one is), each ticked one's scope by role, the consent checkbox (`CONNECTOR_CONSENT_TEXT`, `_VERSION`; new words, new version, pinned by hash), Connect (a tick and the box), Cancel. None on: the off groups, the ask button (non-owners) or Assistants' link (owners).
- **Server side** (`submitConnectPage`): `forUser` must be the session's. A repeated `groupId`, a `scope:<groupId>` each; one `grantGroups` call; OAuth scopes are the union (write when any group may and the client asked); a plugin refusal revokes every new grant. **Limit:** a live connection gains a group only after one is disconnected (the plugin skips `/connect` while consent stands).
- **Success:** `{ connected }`: "Connected to A and B" (`joinedNames`), return. **Needs JS:** CSP `form-action 'self'` blocks a cross-origin 302, so `window.location`.

## Grants (`connector_grant`, `connectorGrantService`)

- One grant per group (`scope` `read|readWrite`, `consent_version`, `revoked_at`); a connection (member and client) holds one live grant per group (unique). `grantGroups` checks each, refuses all on the first failure, replaces the live set; `grant` is its one-group form.
- `PERMISSIONS.connector_grant`: read, delete: the member, owners, admins; create, update: `system`.
- **`verify(token)` is the only way into `/mcp`.** Each call rechecks account, membership, role (`scopesForRole`: viewers read, easy roles none), the switch and read only; token scopes narrow it (`effectiveScope`). It returns a `VerifiedConnection` (the member, `clientName`, `connectionKey`, `groups` with id, name, role, scope, `readOnlyByOwner`, `grantId`; a failing group drops out, none: `invalidToken`). It doesn't stamp: `touchGrant` does, for the grant a tool call used.
- **Ending** (`endGrants`): each drops the `oauth_consent` row; the tokens end only with the connection's last live grant (refresh skips consent, so other groups go on). `revoke` ends one. `revokeForMember` runs in `careGroupMemberService.remove`/`leave`. `revokeAllForUser` ends every grant: after `/revoke-sessions`, `/revoke-other-sessions`, `/change-password` (`sessionsEnded.ts`), `onPasswordReset`, staff sign-out-all and disable. `/revoke-session` ends none (refresh keeps it).
- **The switch** `care_group.connectors_enabled` (default off; Dev Family on): owners only (`careGroupService.update`); off revokes every grant.
- **Read only** `connectors_read_only` (synced): owners only, survives the switch, revokes nothing; `verify` narrows each call. A blocked write: `mcp:groupReadOnly`, not a 403; only `readOnlyByOwner` names the owner.

## Asking owners (`assistant_request`, `assistantRequestService`)

- Cascades from group and membership; not synced. Read: member, owners, admins; `system` writes.
- `request`: not owners or while on; within 7 days the last ask (`created: false`); else a row and `assistantsRequested` (names only).
- oRPC `connector.requestEnable`, `myRequest`. The button (`components/connectors/ask/`) is under the off note.

## `/mcp` (`packages/api/src/connectors/`)

- `protocol.ts` (`handleMcp(message, connection, …)`, pure): stateless JSON-RPC, POST. Each tool's schema gains an optional `group` (`withGroupArgument`); `resolveGroup` takes an id or a name matching one (case folded), else `mcp:groupRequired`/`groupNotConnected` naming the groups; the tool gets that group's context. Lists by the union of scopes; replies carry `usedGrantId`. `initialize`, notifications 202, `ping`, `tools/*`, `prompts/*` (bad: -32602). Batches, non-2.0: -32600. **Tool failures are `isError: true` results** (code, message, issues); only protocol faults are JSON-RPC errors; a server fault: 500.
- `http.ts` (`createMcpHandler`): GET 405; foreign `Origin` refused; 600 a minute per client IP (`CONNECTOR_IP_LIMIT`, `clientIpKey`; none in production: 400), before the token is read; no or bad token 401 with `WWW-Authenticate: Bearer resource_metadata=…`; a write on a read grant: 403 `insufficient_scope`; 60 a minute per connection (`connectionKey`); past either, 429 (`Retry-After: 60`).
- `registry.ts`: `defineTool`, inputs by `z.toJSONSchema`. Reads `readOnlyHint`; writes `WRITE_ANNOTATIONS` (all false).
- `prompts.ts`: `definePrompt` (Zod string args, one user message), `CONNECTOR_PROMPTS`: `catch_me_up` (`since`), `prepare_for_event` (`event`), `weekly_summary`, `log_what_happened` (`account`, write only).

## Tools

- **Reads:** `list_groups` (the connection's groups: id, name, recipient's preferred name, scope, `readOnlyByOwner`; `acrossGroups`: no `group`, stamps no grant), `group_overview`, `list_timeline` (day, kind, author; 90 days), `latest_vitals`, `search` (≤ 25, no todos), `list_medications` (`includePast`; `type`), `todays_doses` (as Today; `passId` for `give_pass`), `dose_schedule` (`doseSchedule`; 7 days, 14 max), `past_doses` (`doseRecord`; 7 days, 14 max, 90 back; `TOO_BUSY_REFUSAL`), `upcoming` (30 days, 90 max), `list_todos` (open; done 90 days back; `mine`; `repeats`, `eventId`, `linkedEntryIds`, `parentId`), `list_providers`, `recipient_profile` (`conditions` by `sortConditions`, `noKnownConditions`). Pages of 50; times carry the recipient's offset. **Text has every record id and the cursor** (`textIds.ts`), last on the line.
  - **`upcoming`**: events plus open dated todos, overdue first, then by day (untimed first) and time; subtasks by `upcomingListsSubtask`.
- **Tags** (`tagSupport.ts`): `list_tags` (counts by kind), `tagged_items` (`tag` a name or id, `kinds`; unknown or another group's: `tagFound: false`); `tag_record`, `untag_record` (`tagWrites.ts`: `canTagRecord` on a live record before any write; names fold (`tagKey`)). List tools' records carry `tags`.
- **Never returned:** members', the recipient's and emergency contacts' emails, phones, addresses; invite and access-code data; the date of birth (age only); `rxNumber`, quantity; a provider's email.
- **Writes** (`tools/writes.ts`): `log_vitals` (canonical units), `log_symptom` (a catalog spelling, else adds it), `log_dose`, `give_pass` (the `currentRound`), `add_note`, `add_event`, `add_todo`, `append_to_entry`, `update_entry`, `add_condition`, `update_condition`, `resolve_condition`, `add_provider` (no repeat of type and name), `add_medication` (interval: `everyHours`, `from`, `nextDoseAt` (now)), as the member. Each runs through **`assistantActionService.run(ctx, groupId, actions, { via })`**, `runActions`' server twin: one transaction, checked first; errors have `meta.index`. `add_note` needs text. It and `add_event` take `providerIds`. `add_todo` takes an assignee's name and a structured `repeat` (`todoRepeatInput`, never RRULE). `log_dose` takes a slot's id; a repeat says "Already logged, nothing added".
  - **`log_past_doses`** (≤ `SHEET_DOSE_MARKS_MAX` marks) runs `assistantActionService.logPastDoses` (shared `openBatch`): ids from `doseSlotIdFor`, reach 14 days; each slot locked whatever its answer (`lockDoseSlot`; an interval medication's day too), then its id; rounds by `passKeyOf`. Outcomes and times by `sheetDosePlan` (`cantPlace`: none). A repeated time: the earlier, or `at`. Never changes a dose.
  - **Notes are for what has happened:** `add_note`, `update_entry` and `append_to_entry` refuse a note ahead, pointing to `add_todo`; `append_to_entry` also refuses a stored future note.
  - Answers: `actionPreview` wording, a link (`links.ts`).
- **Edits and conditions** are server-only (`runnableActionZSchema`). `append_to_entry`: a live note or event (`appendNoteSection`). `update_entry`: title, time (a series visit detaches). Conditions use `recipientConditionService` (no provider links). Refused: deleted (`entryDeleted`, `conditionDeleted`), symptoms, vitals, doses (`notEditable`); another group's id: `entryNotFound`/`conditionNotFound`. No `via`.

## The "via" tag

- `timeline_entry.via`, `todo.via` (condition changes too) come only from the grant's `client_name`: `create(…, { via })` is server-only; create schemas strip it, update is `SYSTEM_ONLY`, uploads drop it.

## Managing connections

- oRPC (`connectors/connector.ts`): `connector.listMine`, `listForGroup` (owners and admins; 404 non-members), `revoke`; `careGroup.update` takes `connectorsEnabled`. No token is returned.
- **Group settings → Assistants**: owners the switch; owners and admins the connections (Disconnect); others the status. Online.
- **Settings → Devices:** "Connected assistants" after the sessions; Disconnect asks (`ConfirmDialog`).
- **The connect guide** (`ConnectGuide`): the `/mcp` URL with Copy, vendor steps, on Assistants and Devices.

## Tests

- `testing.ts`: `connectAssistant` runs the OAuth flow in process; `/mcp` calls use `mcpPost`, `callTool`, `toolResultOf`, `textOf`.
- `groups.int.test.ts`: one connection, two groups. Browser checks mint a token (`mintToken.ts`); `roundtrip` writes via `/mcp`. By hand: Claude, ChatGPT ([runbook](../../ops/runbook.md)).
