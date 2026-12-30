# Connectors (a member's own Claude or ChatGPT, over MCP)

A member's assistant reads what they see in the groups they tick, writes by quick entry's rules. Web only (`routes/connectors/routes.ts`): `/mcp`, `/connect` (a server loader), `/.well-known/`. Directories: `ops/directories/`.

## OAuth (`packages/auth/src/connectors.ts`)

- `@better-auth/oauth-provider`: PKCE S256, open dynamic registration of public clients (600/min per IP), scopes `group:read`, `group:write`, `offline_access`; 1 h access, 30-day rotating refresh. A replay revokes the family.
- Opaque tokens (`disableJwtPlugin: true`); two resources: `${BETTER_AUTH_URL}/mcp` (assistants'; no audience counts) and `/api/v1` (apps', `verifyAppToken`).
- `CONNECTOR_DISABLED_PATHS` turns off client and consent admin, end-session; `clientPrivileges` and `resourcePrivileges` refuse all but staff's app clients.
- [Registered apps](apps.md) share it (OIDC), scopes and tokens apart. The `caretook-connectors` plugin's `SERVER_ONLY` endpoints 404.

## Consent (`/connect`)

- `/connect?…&sig=…` (signed, 10 min) or sign-in.
- `ConnectConsent.tsx`: client and redirect host, a tick per group switched on, its scope by role, the checkbox (`CONNECTOR_CONSENT_TEXT`, `_VERSION`; new words, new version, hash-pinned). None on: the off groups, an ask button or (owners) Assistants' link.
- Server side (`submitConnectPage`): `forUser` must be the session's. Refusals: `connectPage.refused`. `groupId`s, a `scope:<groupId>` each; one `grantGroups`; OAuth scopes: the union (write if a group may and the client asked); a refusal revokes the new. Limit: a live connection disconnects to gain a group (the plugin skips `/connect` while consent stands).
- Needs JS (CSP `form-action 'self'`).

## Grants (`connector_grant`, `connectorGrantService`)

- A grant (`scope` `read|readWrite`, `consent_version`, `revoked_at`): one live per connection (member and client) and group. `grantGroups`: all or none, replaces the live set.
- `PERMISSIONS.connector_grant`: read, delete: the member, owners, admins; create, update: `system`.
- **`verify(token)` is the only way into `/mcp`**, rechecking account, membership, role (`scopesForRole`: viewers read, easy none), the switch, read only; token scopes narrow it (`effectiveScope`). Returns `VerifiedConnection` (the member, `clientName`, `connectionKey`, `groups`; a failing group drops out, none: `invalidToken`).
- Ending (`endGrants`): each drops its `oauth_consent` row; tokens end with the last grant. `revoke` ends one. `revokeForMember` runs in `careGroupMemberService.remove`/`leave`. `revokeAllForUser`, every grant and app token: session revokes, password changes, `onPasswordReset`, staff sign-out-all, disable. `/revoke-session` ends none.
- The switch `care_group.connectors_enabled` (off; All the bells and whistles: on): owners (`careGroupService.update`); off revokes all grants.
- Files `connectors_files_enabled` (synced, off; owners only): survives the switch, revokes nothing. `ToolContext.files`: `allowed` needs it and `consentCoversFiles`, else `off`, `reconnect`.
- Read only `connectors_read_only` (synced): owners only, survives the switch, revokes nothing; `verify` narrows each call. A blocked write is `mcp:groupReadOnly`, not a 403; only `readOnlyByOwner` names the owner.

## Asking owners (`assistant_request`, `assistantRequestService`)

- Unsynced; read: member, owners, admins.
- `request`: not owners or while on; within 7 days of the last ask `created: false`; else a row and `assistantsRequested`.

## Import keys (`connector_import_key`)

- (group, kind, external id) → record, unique; `system` writes, unsynced. `importEach`: a savepoint per new key, in `WRITTEN_FIRST` order, then by key. Writers return errors (a throw fails all); a deadlock reruns once, undo too.
- `import_records` (≤ 100): `{ kind, externalId, …its tool's input }`, each by its tool in `tx` (`KINDS`; `links` also by `…ExternalId(s)`, `idOf`); `isRefusal` refuses one; a tool's `alreadyThere` keeps its id. Lists `undated` (now), `repeatedDoses`, `warnings`.
- A trial (`dryRun`): the same transaction, undone by its own error (`trialRun`). `wouldAdd`, `alreadyThere` (no id on a `repeatInCall`), `refused`, `notImportedYet` (a link or med time may come later; no other fault found; a `notFound` link gets a stand-in id).
- `connector_import`: made by the first call that adds; a key's `import_id` only on a record it added. `importId` joins it (row locked): its importer's, for `CONNECTOR_IMPORT_UNDO_DAYS` (30), up to `_RECORDS_MAX` (1,000 added).
- `useOf` (`connectorImportUse`): `gone`, `changed` since the import's times, `neededBy` a live record (an unreadable schedule needs every med time) or `free`. New foreign keys to an imported table go in `FOREIGN_KEY_USES`. A contact naming an account counts as needed.
- Undo (`connectorImportUndoService.undo`): a writer's own, any for owners and admins; one transaction, import locked, then `lockForDoses`. Deletes `free` records (`removeMany`), naming ones first, and their keys. Work on a medication's or condition's change entry keeps both (`changed`). Contacts: else `managersOnly`. Tools: `tools/imports.ts`.

## `/mcp` (`packages/api/src/connectors/`)

- `protocol.ts` (`handleMcp`, pure): stateless JSON-RPC. Tools take an optional `group` (`withGroupArgument`), id or name (`resolveGroup`), else `mcp:groupRequired`/`groupNotConnected` naming the groups. Lists by the scopes' union. Tool failures are `isError: true` (code, message, issues).
- `http.ts` (`createMcpHandler`): GET 405; foreign `Origin` refused; 600/min per client IP (none in production: 400) before the token; no or bad token 401; a write on a read grant 403 `insufficient_scope`; 60/min per connection; past either, 429.
- `registry.ts`: `defineTool`; adds take `WRITE_ANNOTATIONS`, other writes `OVERWRITE_ANNOTATIONS`.

## Tools

- **Reads:** `list_groups` (`acrossGroups`: no `group`, stamps no grant), `list_timeline` (90d), `list_lab_results`, `search` (no todos), `list_medications`, `todays_doses` (as Today), `dose_schedule` and `past_doses` (7d, max 14; 90 back), `upcoming` (30d, 90 max), `list_todos` (done 90d; `mine`), plain lists. Pages of 50; times at the recipient's offset. Text ends with each id, the cursor (`textIds.ts`).
- **Files** (`tools/files.ts`): both check `ctx.files` before any read. `documentService.listForAssistant`/`openForAssistant` read as the member, no `WRITERS_ONLY_KINDS`, no deleted owner's: one `notFound`. The server opens a picture in memory (type sniffed); over `ASSISTANT_PICTURE_MAX_BYTES` its preview; a PDF by name. `ToolOutput.images` follow the text.
- Tags (`tagSupport.ts`): `list_tags` (counts by kind), `tagged_items` (`tag` a name or id, `kinds`; unknown or another group's: `tagFound: false`); `tag_record`, `untag_record` (`tagWrites.ts`: `canTagRecord` on a live record first; names fold (`tagKey`)). Lists' records carry `tags`.
- **Never returned:** members', the recipient's and emergency contacts' emails, phones, addresses (City, State: `livesIn`, if `consentCoversHome`; places, `withoutHomeAddress`: the home "Home", a member's name-prefixed place or (street of) shared address their name; `search`: no place); invite and access-code data; birth date (age only); ID and insurance files; `rxNumber`, quantity; a provider's email; contacts of `other` providers, linked and emergency people (`sharesContactDetails`, Jot's place too).
- **Writes** (answers: `actionPreview` words, a link): `log_vitals`/`_symptom`/`_nutrition` (≤ 20 items, an entry each; nutrition: as had), `give_pass` (`givenByName`; as needed: its round's `warnings(at)`), `add_lab_results` (`results`, text or both; `allDay`), `add_provider` (no repeat), `update_provider` (`status`; past clears primary), `add_medication` (`everyHours`, `from`, `nextDoseAt`; `minHoursBetween`), as member; quick entry's by `assistantActionService.run` (one transaction), rest by services. `add_todo`: assignee's name, `repeat`. `log_dose`: a stopped one's to its stop day (else before today; `doseMedication`); a slot's id; a repeat: `alreadyThere` (interval from given: same details in its window); a given dose: slot warnings (`doseWarnings.ts`).
  - Medications: `add_medication`: any Med time, a timed one alone (`intervalPassMixIssue`), or unknown (never "already given"); a past `status` (an entry at `startedOn`, else `stoppedOn`). `update_medication`: details, stop, `schedule`. Both take `ingredients` (the whole list; null clears it on an update) and `amountsPer`, by `ingredientsInput.ts`; a repeat with named lines is told by them all (`isSameIngredients`). `list_medications` gives them as lines.
  - `restore_med_time` takes `remove_med_time`'s `undo`. `cancel_event`: `scope` `only|later` (else `onlyEvents`); a series visit by `applySeriesEdit`.
  - Profile and directory (`*Writes.ts`): **check the record's group against the grant** (services allow all the member's). `remove_*`: ask first.
  - `log_past_doses` (≤ `SHEET_DOSE_MARKS_MAX` marks) runs `assistantActionService.logPastDoses`: ids from `doseSlotIdFor`, 14 days; each slot locked (`lockDoseSlot`; an interval medication's day too); rounds by `passKeyOf`. By `sheetDosePlan` (`cantPlace`: none). A repeated time: the earlier, or `at`. Changes no dose. Adding tools take `eventIds` (≤ `EVENT_LINKS_MAX`, checked first): only what's added links, never an existing dose; `list_timeline`'s `eventId`: one event's.
  - Notes are past only: `add_note`, `update_entry`, `append_to_entry` refuse one ahead (use `add_todo`), `append_to_entry` a stored one.
- Edits and conditions are server-only (`runnableActionZSchema`). `append_to_entry`: one with text. `update_entry`: title, time (a series visit detaches), [lab results](lab-results.md)' first values. `resolve_condition`: no end keeps its own; a year replaces. Refused: deleted (`…Deleted`), symptoms, vitals, doses (`notEditable`), another group's (`…NotFound`).

## The "via" tag

- `timeline_entry.via`, `todo.via` (condition changes too) come only from the grant's `client_name`: `create(…, { via })` is server-only; create schemas and uploads drop it, update is `SYSTEM_ONLY`.

## Managing connections

- oRPC: `connector.listMine`, `listForGroup` (owners and admins; 404 non-members), `revoke`.
- Group settings → Assistants (owners' switches; admins: Disconnect), guide; Devices links to it.

## Tests

- `testing.ts`; browser: `mintToken.ts`.
