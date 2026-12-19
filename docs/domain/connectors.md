# Connectors (a member's own Claude or ChatGPT, over MCP)

A member connects their own assistant to **the care groups they tick**: it reads what they see, writes by quick entry's rules. **Web only:** `/mcp`, `/connect` (a server loader), `/.well-known/` (`routes/connectors/routes.ts`). Directories: `ops/directories/`.

## OAuth (`packages/auth/src/connectors.ts`)

- `@better-auth/oauth-provider`: PKCE S256, open dynamic registration of public clients (600/min per IP), scopes `group:read`, `group:write`, `offline_access`; 1 h access, 30-day rotating refresh. A replayed refresh or code revokes the family.
- **Opaque tokens** (`disableJwtPlugin: true`); two resources: `${BETTER_AUTH_URL}/mcp` (assistants'; no audience counts) and `/api/v1` (apps', `verifyAppToken`).
- `CONNECTOR_DISABLED_PATHS` turns off client and consent admin, end-session; `clientPrivileges` and `resourcePrivileges` refuse all but staff's app clients.
- **[Registered apps](apps.md)** share it (OIDC), scopes and tokens apart. The `caretook-connectors` plugin's `SERVER_ONLY` endpoints 404.

## Consent (`/connect`)

- Authorize sends to `/connect?…&sig=…` (signed, 10 min) or sign-in.
- `ConnectConsent.tsx`: client and redirect host, a tick per group with the switch on, its scope by role, the consent checkbox (`CONNECTOR_CONSENT_TEXT`, `_VERSION`; new words, new version, hash-pinned), Connect (a tick and the box), Cancel. None on: the off groups, an ask button (non-owners) or Assistants' link.
- **Server side** (`submitConnectPage`): `forUser` must be the session's. Refusals: `connectPage.refused` keys. `groupId`s, a `scope:<groupId>` each; one `grantGroups` call; OAuth scopes: the union (write if a group may and the client asked); a refusal revokes every new grant. **Limit:** a live connection gains a group only once disconnected (the plugin skips `/connect` while consent stands).
- **Needs JS:** `form-action 'self'` blocks a cross-origin 302.

## Grants (`connector_grant`, `connectorGrantService`)

- One grant per group (`scope` `read|readWrite`, `consent_version`, `revoked_at`); a connection (member and client) has one live grant per group. `grantGroups` checks each, refuses all on the first failure, replaces the live set.
- `PERMISSIONS.connector_grant`: read, delete: the member, owners, admins; create, update: `system`.
- **`verify(token)` is the only way into `/mcp`.** Each call rechecks account, membership, role (`scopesForRole`: viewers read, easy none), the switch, read only; token scopes narrow it (`effectiveScope`). It returns a `VerifiedConnection` (the member, `clientName`, `connectionKey`, `groups`; a failing group drops out, none: `invalidToken`). `touchGrant` stamps the grant a tool call used.
- **Ending** (`endGrants`): each drops its `oauth_consent` row; tokens end with the last grant. `revoke` ends one. `revokeForMember` runs in `careGroupMemberService.remove`/`leave`. `revokeAllForUser` ends every grant and app token: after session revokes, password changes, `onPasswordReset`, staff sign-out-all, disable. `/revoke-session` ends none.
- **The switch** `care_group.connectors_enabled` (off; All the bells and whistles: on): owners only (`careGroupService.update`); off revokes all grants.
- **Read only** `connectors_read_only` (synced): owners only, survives the switch, revokes nothing; `verify` narrows each call. A blocked write is `mcp:groupReadOnly`, not a 403; only `readOnlyByOwner` names the owner.

## Asking owners (`assistant_request`, `assistantRequestService`)

- Unsynced; read: member, owners, admins; `system` writes.
- `request`: not owners or while on; within 7 days of the last ask `created: false`; else a row and `assistantsRequested`.
- oRPC `connector.requestEnable`, `myRequest`.

## Import keys (`connector_import_key`)

- (group, kind, external id) → record, unique; `system` writes, unsynced. `importEach`: a savepoint per new key, ordered; writers return errors (a throw fails all); a deadlock reruns it once.
- **`import_records`** (≤ 100): `{ kind, externalId, …its tool's input }`, each by its tool in `tx` (`KINDS`); `isRefusal` refuses one; a tool's `alreadyThere` keeps its id. `nutrition`: `nutritionRecord`. Listed: a `dated` kind with no `occurredAt` (now: `undated`); a dose taken as logged (`repeatedDoses`); a dose's `warnings`.

## `/mcp` (`packages/api/src/connectors/`)

- `protocol.ts` (`handleMcp`, pure): stateless JSON-RPC POST. Each tool gains an optional `group` (`withGroupArgument`); `resolveGroup` takes an id or name (any case), else `mcp:groupRequired`/`groupNotConnected` naming the groups. Lists by the union of scopes; replies carry `usedGrantId`. **Tool failures are `isError: true` results** (code, message, issues); a server fault 500.
- `http.ts` (`createMcpHandler`): GET 405; foreign `Origin` refused; 600/min per client IP (`CONNECTOR_IP_LIMIT`; none in production: 400) before the token; no or bad token 401 (`WWW-Authenticate`); a write on a read grant 403 `insufficient_scope`; 60/min per connection; past either, 429 (`Retry-After: 60`).
- `registry.ts`: `defineTool`, inputs `z.toJSONSchema` (`listedInput` in its place); reads `readOnlyHint`, writes that only add `WRITE_ANNOTATIONS` (all false), others `OVERWRITE_ANNOTATIONS` (destructive).
- `prompts.ts`: four; `log_what_happened` writes.

## Tools

- **Reads:** `list_groups` (id, name, recipient's name, scope, `readOnlyByOwner`; `acrossGroups`: no `group`, stamps no grant), `group_overview`, `list_timeline` (90d; text has readings, severity, nutrition), `latest_vitals`, `search` (≤ 25, no todos), `list_medications` (`includePast`; `type`), `todays_doses` (as Today; `passId`, `nextAllowedAt`), `dose_schedule` and `past_doses` (7d, 14 max; past 90 back), `upcoming` (30 days, 90 max), `list_todos` (open; done 90 days; `mine`), `list_providers` and the other lists, `recipient_profile`. Pages of 50; the recipient's offset. **Text has every record id and the cursor** (`textIds.ts`), last.
  - **`upcoming`**: events plus open dated todos, overdue first, then by day, time; subtasks by `upcomingListsSubtask`.
- **Tags** (`tagSupport.ts`): `list_tags` (counts by kind), `tagged_items` (`tag` a name or id, `kinds`; unknown or another group's: `tagFound: false`); `tag_record`, `untag_record` (`tagWrites.ts`: `canTagRecord` on a live record first; names fold (`tagKey`)). Lists' records carry `tags`.
- **Never returned:** members', the recipient's and emergency contacts' emails, phones, addresses (City, State: `livesIn`, if `consentCoversHome`; places, `withoutHomeAddress`: the home "Home", a member's name-prefixed place or (street of) shared address their name; `search`: no place); invite and access-code data; birth date (age only); `rxNumber`, quantity; a provider's email; `other` providers' contacts (`sharesContactDetails`, Jot's place too).
- **Writes** (`tools/writes.ts`): `log_vitals`, `log_symptom`, `log_nutrition` (≤ 20 items, an entry each; other kind's field refused), `log_dose`, `give_pass` (`givenByName`), `add_note`, `add_lab_results` (text; `allDay`), `add_event`, `add_todo`, `append_to_entry`, `update_entry`, `add_`/`update_`/`resolve_condition`, `add_provider` (no type-and-name repeat; `update_provider` too: `status`, past clears primary), `add_medication` (interval: `everyHours`, `from`, `nextDoseAt`; as needed: `minHoursBetween`), as member; quick entry's by **`assistantActionService.run`** (one transaction; errors: `meta.index`), the rest via services. Notes, labs, events: `providerIds`. `add_todo`: assignee's name, `repeat` (`todoRepeatInput`). `log_dose`: a stopped medication's up to its stop day (unknown: before today), by `doseMedication`; a slot's id; a repeat: `alreadyThere` (interval from given: same details in its window); a given dose: its slot's warnings (`doseWarnings.ts`); `give_pass` as needed, its round's `warnings(at)`.
  - **Medications:** `add_medication`: any Med time, a timed one alone (`intervalPassMixIssue`); a past `status` (an entry at `startedOn`, else `stoppedOn`). `update_medication`: details, stop and `schedule` (`add_medication`'s shape).
  - **Care periods, contacts, Med times** `add_`/`update_`/`remove_` `care_period`, `outside_contact`, `med_time`; `set_emergency_contacts`; `restore_med_time` takes `remove_med_time`'s `undo`. `cancel_event` takes `scope` `only|later` (else `onlyEvents`); a series visit by `seriesEditService.applySeriesEdit`.
  - **Profile and directory** (`*Writes.ts`): `update_recipient_profile`, `add_`/`update_`/`remove_allergy`, `mark_no_known_allergies`, `update_`/`remove_provider`, `remove_condition`, `set_condition_providers`. **Check the record's group against the grant** (services scope to every group the member writes in). `remove_*`: soft, ask first.
  - **`log_past_doses`** (≤ `SHEET_DOSE_MARKS_MAX` marks) runs `assistantActionService.logPastDoses`: ids from `doseSlotIdFor`, 14 days; each slot locked whatever its answer (`lockDoseSlot`; an interval medication's day too); rounds by `passKeyOf`. Outcomes and times by `sheetDosePlan` (`cantPlace`: none). A repeated time: the earlier, or `at`. Never changes a dose.
  - **Notes are past only:** `add_note`, `update_entry`, `append_to_entry` refuse one ahead (pointing to `add_todo`); `append_to_entry` a stored one too.
  - Answers: `actionPreview` wording, a link.
- **Edits and conditions** are server-only (`runnableActionZSchema`). `append_to_entry`: a live entry with text. `update_entry`: title, time (a series visit detaches). Refused: deleted (`entryDeleted`, `conditionDeleted`), symptoms, vitals, doses (`notEditable`), another group's (`…NotFound`).

## The "via" tag

- `timeline_entry.via`, `todo.via` (condition changes too) come only from the grant's `client_name`: `create(…, { via })` is server-only; create schemas strip it, update is `SYSTEM_ONLY`, uploads drop it.

## Managing connections

- oRPC: `connector.listMine`, `listForGroup` (owners and admins; 404 non-members), `revoke`.
- **Group settings → Assistants**: the switch (owners), Disconnect (owners, admins), else the status. **Settings → Devices:** "Connected assistants"; Disconnect asks.

## Tests

- `testing.ts`; browser checks: `mintToken.ts`. By hand: [runbook](../../ops/runbook.md).
