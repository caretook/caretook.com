# Connectors (a member's own Claude or ChatGPT, over MCP)

A member connects their own assistant to **the care groups they tick**: it reads what they see, writes by quick entry's rules. **No MCP SDK**. **Web only:** `/mcp`, `/connect` (a server loader), `/.well-known/` (`routes/connectors/routes.ts`).

## OAuth (`packages/auth/src/connectors.ts`)

- `@better-auth/oauth-provider`: PKCE S256, open dynamic registration of public clients (600/min per IP), scopes `group:read`, `group:write`, `offline_access`; 1 h access, 30-day rotating refresh. A replayed refresh token or code revokes the family.
- **Opaque tokens** (`disableJwtPlugin: true`); the resource is `${BETTER_AUTH_URL}/mcp`.
- `CONNECTOR_DISABLED_PATHS` turns off client, consent admin, userinfo, end-session (7 tables: `db/schema/auth/oauth.ts`); `clientPrivileges`, `resourcePrivileges` refuse all. The `caretook-connectors` plugin's `SERVER_ONLY` endpoints 404.

## Consent (`/connect`)

- Authorize sends to `/connect?…&sig=…` (signed, 10 min); signed out, `/sign-in`. It reads the session live. `connectMember` (`connect.ts`) rate-limits it.
- `ConnectConsent.tsx`: client and redirect host, a tick per group with the switch on (a lone one is), its scope by role, the consent checkbox (`CONNECTOR_CONSENT_TEXT`, `_VERSION`; new words, new version, hash-pinned), Connect (a tick and the box), Cancel. None on: the off groups, the ask button (non-owners) or Assistants' link (owners).
- **Server side** (`submitConnectPage`): `forUser` must be the session's. A repeated `groupId`, a `scope:<groupId>` each; one `grantGroups` call; OAuth scopes are the union (write when any group may and the client asked); a refusal revokes every new grant. **Limit:** a live connection gains a group only after one is disconnected (the plugin skips `/connect` while consent stands).
- **Success:** "Connected to A and B". **Needs JS:** CSP `form-action 'self'` blocks a cross-origin 302.

## Grants (`connector_grant`, `connectorGrantService`)

- One grant per group (`scope` `read|readWrite`, `consent_version`, `revoked_at`); a connection (member and client) holds one live grant per group (unique). `grantGroups` checks each, refuses all on the first failure, replaces the live set; `grant` is the one-group form.
- `PERMISSIONS.connector_grant`: read, delete: the member, owners, admins; create, update: `system`.
- **`verify(token)` is the only way into `/mcp`.** Each call rechecks account, membership, role (`scopesForRole`: viewers read, easy none), the switch, read only; token scopes narrow it (`effectiveScope`). It returns a `VerifiedConnection` (the member, `clientName`, `connectionKey`, `groups`; a failing group drops out, none: `invalidToken`). `touchGrant` stamps the grant a tool call used.
- **Ending** (`endGrants`): each drops its `oauth_consent` row; tokens end with the last grant. `revoke` ends one. `revokeForMember` runs in `careGroupMemberService.remove`/`leave`. `revokeAllForUser` ends every grant: after session revokes, password changes (`sessionsEnded.ts`), `onPasswordReset`, staff sign-out-all and disable. `/revoke-session` ends none (refresh keeps it).
- **The switch** `care_group.connectors_enabled` (default off; Dev Family on): owners only (`careGroupService.update`); off revokes all grants.
- **Read only** `connectors_read_only` (synced): owners only, survives the switch, revokes nothing; `verify` narrows each call. A blocked write is `mcp:groupReadOnly`, not a 403; only `readOnlyByOwner` names the owner.

## Asking owners (`assistant_request`, `assistantRequestService`)

- Cascades from group and membership; not synced; read: member, owners, admins; `system` writes.
- `request`: not owners or while on; within 7 days of the last ask `created: false`; else a row and `assistantsRequested` (names only).
- oRPC `connector.requestEnable`, `myRequest`; the button sits under the off note.

## `/mcp` (`packages/api/src/connectors/`)

- `protocol.ts` (`handleMcp`, pure): stateless JSON-RPC POST. Each tool gains an optional `group` (`withGroupArgument`); `resolveGroup` takes an id or name (case folded), else `mcp:groupRequired`/`groupNotConnected` naming the groups. Lists by the union of scopes; replies carry `usedGrantId`. `initialize`, notifications (202), `ping`, `tools/*`, `prompts/*` (bad: -32602); batches, non-2.0: -32600. **Tool failures are `isError: true` results** (code, message, issues); a server fault 500.
- `http.ts` (`createMcpHandler`): GET 405; foreign `Origin` refused; 600/min per client IP (`CONNECTOR_IP_LIMIT`; none in production: 400) before the token is read; no or bad token 401 (`WWW-Authenticate: Bearer resource_metadata=…`); a write on a read grant 403 `insufficient_scope`; 60/min per connection (`connectionKey`); past either, 429 (`Retry-After: 60`).
- `registry.ts`: `defineTool`, inputs `z.toJSONSchema`; reads `readOnlyHint`, writes `WRITE_ANNOTATIONS` (all false).
- `prompts.ts` (`CONNECTOR_PROMPTS`): `catch_me_up`, `prepare_for_event`, `weekly_summary`, `log_what_happened` (write only).

## Tools

- **Reads:** `list_groups` (id, name, recipient's name, scope, `readOnlyByOwner`; `acrossGroups`: no `group`, stamps no grant), `group_overview`, `list_timeline` (day, kind, author; 90 days), `latest_vitals`, `search` (≤ 25, no todos), `list_medications` (`includePast`; `type`), `todays_doses` (as Today; `passId` for `give_pass`; `nextAllowedAt`), `dose_schedule` and `past_doses` (7 days, 14 max; past 90 back), `upcoming` (30 days, 90 max), `list_todos` (open; done 90 days; `mine`), `list_providers`, `list_care_periods`, `list_outside_contacts`, `emergency_contacts`, `list_med_times`, `recipient_profile` (`conditions` by `sortConditions`). Pages of 50; times in the recipient's offset. **Text has every record id and the cursor** (`textIds.ts`), last.
  - **`upcoming`**: events plus open dated todos, overdue first, then by day (untimed first), time; subtasks by `upcomingListsSubtask`.
- **Tags** (`tagSupport.ts`): `list_tags` (counts by kind), `tagged_items` (`tag` a name or id, `kinds`; unknown or another group's: `tagFound: false`); `tag_record`, `untag_record` (`tagWrites.ts`: `canTagRecord` on a live record first; names fold (`tagKey`)). Lists' records carry `tags`.
- **Never returned:** members', the recipient's and emergency contacts' emails, phones (given to add or update a contact, never returned), addresses; invite and access-code data; birth date (age only); `rxNumber`, quantity; a provider's email.
- **Writes** (`tools/writes.ts`): `log_vitals`, `log_symptom` (a catalog spelling, else adds), `log_dose`, `give_pass` (`givenByName`), `add_note`, `add_event`, `add_todo`, `append_to_entry`, `update_entry`, `add_`/`update_`/`resolve_condition`, `add_provider` (no repeat of type and name), `add_medication` (interval: `everyHours`, `from`, `nextDoseAt`; as needed: `minHoursBetween`), as the member; quick entry's through **`assistantActionService.run`** (one transaction; errors have `meta.index`), the rest through services (`asMember`). `add_note` (needs text), `add_event` take `providerIds`. `add_todo` takes an assignee's name and a structured `repeat` (`todoRepeatInput`). `log_dose` takes a slot's id; a repeat says "Already logged, nothing added"; a given dose gets the Dose sheet's warnings (`doseWarnings.ts`) for its slot; `give_pass` as needed, its round's `warnings(at)`.
  - **Medications:** `add_medication`: any Med time, a timed one alone (`intervalPassMixIssue`); a past `status` (a started entry dated `startedOn`, else `stoppedOn`). `update_medication`: details, stop and `schedule` (`add_medication`'s shape).
  - **Care periods, contacts, Med times** `add_`/`update_`/`remove_` `care_period`, `outside_contact`, `med_time`; `set_emergency_contacts` (the order, optional primary); `restore_med_time` takes back a delete from `remove_med_time`'s `undo`. `cancel_event` takes `scope` `only|later`; a series visit is applied on the server (`seriesEditService.applySeriesEdit`).
  - **Profile and directory** (`*Writes.ts`): `update_recipient_profile`, `add_`/`update_`/`remove_allergy`, `mark_no_known_allergies`, `update_`/`remove_provider`, `remove_condition`, `set_condition_providers`. **Check the record's group against the grant** (services scope to every group the member writes in). `remove_*`: soft, `destructiveHint`, ask first.
  - **`log_past_doses`** (≤ `SHEET_DOSE_MARKS_MAX` marks) runs `assistantActionService.logPastDoses` (shared `openBatch`): ids from `doseSlotIdFor`, 14 days; each slot locked whatever its answer (`lockDoseSlot`; an interval medication's day too); rounds by `passKeyOf`. Outcomes and times by `sheetDosePlan` (`cantPlace`: none). A repeated time: the earlier, or `at`. Never changes a dose.
  - **Notes are for what has happened:** `add_note`, `update_entry`, `append_to_entry` refuse a note ahead (pointing to `add_todo`); `append_to_entry` a stored future one too.
  - Answers: `actionPreview` wording, a link (`links.ts`).
- **Edits and conditions** are server-only (`runnableActionZSchema`). `append_to_entry`: a live note or event. `update_entry`: title, time (a series visit detaches). Conditions use `recipientConditionService`. Refused: deleted (`entryDeleted`, `conditionDeleted`), symptoms, vitals, doses (`notEditable`), another group's id (`entryNotFound`/`conditionNotFound`).

## The "via" tag

- `timeline_entry.via`, `todo.via` (condition changes too) come only from the grant's `client_name`: `create(…, { via })` is server-only; create schemas strip it, update is `SYSTEM_ONLY`, uploads drop it.

## Managing connections

- oRPC (`connectors/connector.ts`): `connector.listMine`, `listForGroup` (owners and admins; 404 non-members), `revoke`; `careGroup.update` takes `connectorsEnabled`. No token is returned.
- **Group settings → Assistants**: owners the switch; owners and admins Disconnect; others the status. **Settings → Devices:** "Connected assistants"; Disconnect asks.
- **`ConnectGuide`**: the `/mcp` URL (Copy), vendor steps.

## Tests

- `testing.ts`: `connectAssistant` (OAuth in process), `callTool`, `toolResultOf`, `textOf`, `withoutIds` (ids masked: use it to assert digits are absent).
- Browser checks mint a token (`mintToken.ts`). By hand: [runbook](../../ops/runbook.md).
