# Plan: Editable name and password, and limits on the last unlimited routes (account-security-3)

> Source PRD: [`plans/account-security-3-prd.md`](account-security-3-prd.md). User-story numbers (US) refer to it. Backlog items B-338 (name and password; email is cut to `account-security-5` as B-1142), B-1072.

## Status

_From the user:_ (none yet in this run)

**Landing mode:** run everything through (started run-through by the dispatcher, 2026-11-29).

**Where it stands:** waves 1 and 2 **landed** in dev 2026-11-29: wave 1 via PR #431, wave 2 via PR #434 (tier components, CI run 46290700769 on 64fb94b4 after `risa sync --force` (64fb94b48); `--no-review`, Codex out of credits; report a553). **Wave 3 merged** (the last wave): slice 4 at ef177e8d8, slice 6 at 327b88f68 (api doc conflict on the _Limits_ "None" line resolved: `/connect` off it). B-338 and B-1072 marked done. Worktrees account-security-3-4 and -6 kept until wave 3 is green. Agents were opus.

**Wave 3 landing under way in this session** (rotate refused while slice worktrees exist): docs folded (702c6ad21); browser checks `--changed` 4/4 pass (layout-offline, sign-in, first-sync, session-end); components CI run 46291458058 on 86495f9b **failed**: `settings.browser.test.tsx` Account test (line 89 counts the page's non-radio inputs: 3, with the Password card's two), sent to slice 4's agent; its fix (a8303caee) merged at 423c47d5c; a components CI rerun is out. **If interrupted:** `risa tier` and `risa ci run <tier> --wait` on the tip; on a failure `risa ci blame` and a `--continue` fix agent in that slice's worktree. Green: `risa rm account-security-3-4` and `-6`, `risa sync`, `risa serve account-security-3 --restart`, `risa browser --changed --base dev` (no `--suite`, the user's standing rule; slice 4 maps to layout-offline, sign-in, first-sync, session-end), `risa pr`, `risa review` (exit 4 out of credits: land `--no-review`), fold docs (auth: `checkSessionNow` in `lib/auth/session.ts`, the password change's session check; app-shell: `PasswordCard` on Account, its reset link; connectors: `connectMember` in `packages/api/src/connectors/connect.ts`, both counts around the live session read; keep each doc within its dev size, budget 10 KB), `risa status-trim`, land at the tier, report with the to-test file, then `risa rm account-security-3` last.

**Open notes:** `connect.browser.test.tsx` wasn't run by slice 6 (it only imports types): the wave 3 CI run covers it. B-1103's dev-brake notice is stale (fixed, at staging) but land still refuses an unsynced tip while it shows: `risa sync --force` then a CI run.

**Items:** slices 1 to 4 B-338 (done; its email half is B-1142, filed for `account-security-5`) · slices 5 and 6 B-1072 (done).

| Slice | Wave | State  | Merge into `prd/account-security-3` (slice commits) |
| ----- | ---- | ------ | --------------------------------------------------- |
| 1     | 1    | merged | df4cbbaf5 (0273c155a)                               |
| 2     | 1    | merged | cc7aa1d97 (5bdc73570)                               |
| 3     | 2    | merged | 948229564 (350639950)                               |
| 5     | 2    | merged | 0a18561c6 (7ffd56e81..899c95269)                    |
| 4     | 3    | merged | ef177e8d8 (6fcd41fe8)                               |
| 6     | 3    | merged | 327b88f68 (21c8290a5..4950512fd)                    |

## Architectural decisions

- **Your own row only:** the name and password change only for the signed-in account; the id always comes from the session.
- **Ending access is total:** a password change ends every other session and every connector grant, as a reset does (`disconnectAssistants`).
- **Limits use what exists:** `ip.signedInCeiling` and `user.default` for the three routes. No new limit names.
- **No migration, no new dependency.**
- **Loops don't edit docs** except the api doc's _Limits_ list, for an entry their slice changes in `callLimits.ts`. At landing the orchestrator folds the rest into [auth](../docs/domain/auth.md), [app-shell](../docs/domain/app-shell.md), [connectors](../docs/domain/connectors.md), [calendars](../docs/domain/calendars.md) and [api](../docs/domain/api.md).
- All test data is fictional (`@example.com`).

## How to run this plan

- **Wave 1:** slices 1 (the name procedure) and 2 (the password server), independent. Slice 1 owns `callLimits.ts` this wave; slice 2 owns `packages/auth/`.
- **Wave 2:** slice 3 (the name card; after 1) and slice 5 (the Google route limits; after 1, the last writer of `callLimits.ts` before it). Slice 3 owns the account route and `session.ts`.
- **Wave 3:** slice 4 (the password card; after 2, and after 3, which edits the same route first) and slice 6 (`/connect`'s limits; after 5 for its helper and `callLimits.ts`).
- **Gates:** each slice hands off on `pnpm prd check --quick "slice hand-off"`. No browser check: nothing new crosses the server and sync.

**Hot files:** `packages/data/src/services/userService.ts`, `packages/api/src/app-shell/me.ts`, `packages/api/src/callLimits.ts`, `packages/api/src/rateLimit.ts`, `packages/api/src/calendars/googleRoutes.ts`, `packages/api/src/connectors/connect.ts`, `packages/auth/src/auth.ts`, `packages/auth/src/sessionsEnded.ts`, `apps/web/app/routes/app/settings/account/`, `apps/web/app/lib/auth/session.ts`, `apps/web/app/.server/connectors.ts`.

## Slice 1: Change your name (server)

Stack: no · Reads: docs/domain/api.md, docs/domain/data-layer.md · Tests: integration · Blocked by: none · Check: packages/api/src/app-shell/me.int.test.ts

**User stories:** US 1, 2 (the server half).

**Build:** _Name_ (PRD, _Implementation decisions_).

- `packages/data/src/services/userService.ts` `updateOwnName` (new): as `updateOwnAvatar`, the id comes from `ctx.authUser`. It writes `name` and returns the saved name, or null when the account is gone.
- `packages/api/src/app-shell/me.ts` `me.setName` (new): input `{ name: z.string().trim().min(1).max(100) }` (sign-up's rule), returns `{ name }`; `UNAUTHORIZED` when the service returns null.
- `packages/api/src/callLimits.ts` `CALL_LIMITS`: `"me.setName": signedIn`.

**Acceptance criteria:**

- Integration (`me.int.test.ts`, a new `describe("me.setName")`):
  - It saves the name trimmed.
  - It refuses an empty name, a blank one and 101 characters (`BAD_REQUEST`).
  - It changes only the caller's row: a second user's name is unchanged.
  - `me.get`, and a co-member's read of the user's public profile, show the new name.
- `callLimits.int.test.ts` stays green unchanged (the entry is there).

**Blocks:** slices 3, 5.

## Slice 2: A password change ends every other session and assistant

Stack: no · Reads: docs/domain/auth.md, docs/domain/connectors.md · Tests: integration · Blocked by: none · Check: packages/auth/src/changePassword.int.test.ts

**User stories:** US 3, 4 (the server half).

**Build:** _Password_ (PRD, _Implementation decisions_).

- `packages/auth/src/auth.ts` `beforeHooks`: on `/change-password`, set `revokeOtherSessions: true` on the body, whatever was sent.
- `packages/auth/src/sessionsEnded.ts`: `/change-password` joins the paths `afterHooks` ends assistants on, once it succeeds. Update the file's comment (it now lists three paths).

**Acceptance criteria:**

- Integration (`changePassword.int.test.ts`, new; prior art `rotation.int.test.ts`, `auth.int.test.ts`). Set up one account with two sessions and a connector grant, then call `/change-password` with `revokeOtherSessions: false`:
  - it succeeds, and the other session's row is gone (checked live, with `disableCookieCache` or by the table: the 180 s cookie cache would still pass it);
  - the grant is revoked;
  - the caller's new session works, and the new password signs in.
- A wrong current password changes nothing: both sessions and the grant stay, and the old password still signs in.

**Blocks:** slice 4.

## Slice 3: Name on the account page

Stack: no · Reads: docs/domain/components.md, docs/domain/app-shell.md · Tests: component · Blocked by: 1 · Check: apps/web/app/routes/app/settings/account/nameCard.browser.test.tsx

**User stories:** US 1, 2.

**Build:** _The settings page_ and _Name_ (PRD, _Implementation decisions_).

- `apps/web/app/routes/app/settings/account/NameCard.tsx` (new): a settings card with the name field (required, 100 at most) and the shared `SaveRow`, saving as `AvatarCard` does.
  - On success, it calls `updateSessionUser`, so the header shows the name.
  - A refusal, or being offline, says so as the Avatar card does. There's no offline queue: a name change needs the server.
- `apps/web/app/routes/app/settings/account/route.tsx`: the read-only name row goes, and the Name card joins. The email row stays.
- `apps/web/app/lib/auth/session.ts` `updateSessionUser` (new): merges `{ name }` or `{ email }` into the known and cached session user.

**Acceptance criteria:**

- Component (`nameCard.browser.test.tsx`, new; prior art `avatarCard.browser.test.tsx`):
  - Saving calls `me.setName` once with the trimmed value and shows a status.
  - The framed header shows the new name, and so does a fresh render (the cached user).
  - An empty name doesn't submit.
  - A refusal shows an alert and keeps the text.

**Blocks:** slice 4.

## Slice 4: Password on the account page

Stack: no · Reads: docs/domain/components.md, docs/domain/auth.md · Tests: component · Blocked by: 2, 3 · Check: apps/web/app/routes/app/settings/account/passwordCard.browser.test.tsx

**User stories:** US 3, 4, 5.

**Build:** _The settings page_ and _Password_ (PRD, _Implementation decisions_).

- `apps/web/app/routes/app/settings/account/PasswordCard.tsx` (new): current and new password (the new one 12 characters at least), sent as `authClient.changePassword({ currentPassword, newPassword, revokeOtherSessions: true })`.
  - Success says other devices and assistants were signed out.
  - `INVALID_PASSWORD` says the current password is wrong.
  - A link to the existing password reset, for anyone who doesn't know their password; it shows on `CREDENTIAL_ACCOUNT_NOT_FOUND` too.
  - Offline and rate-limited read as the account forms' do (`requestFailure`).
- `apps/web/app/routes/app/settings/account/route.tsx`: the Password card joins.
- After a success the card runs a session check at once, so the remembered session id is the new session's (an offline sign-out must name it, not the deleted one), and the page doesn't sign out or wipe the device.

**Acceptance criteria:**

- Component (`passwordCard.browser.test.tsx`, new):
  - The card sends `revokeOtherSessions: true`.
  - A new password under 12 characters doesn't submit.
  - A wrong current password shows an alert.
  - Success shows a status, and the page stays (no sign-out navigation, nothing wiped); a session check ran after it.
  - The reset link is there.

**Blocks:** nothing.

## Slice 5: Rate limits on the Google Calendar routes

Stack: no · Reads: docs/domain/api.md, docs/domain/calendars.md · Tests: integration · Blocked by: 1 · Check: packages/api/src/rateLimit.int.test.ts

**User stories:** US 6 (Google).

**Build:** _Limits on the three routes (B-1072)_ (PRD, _Implementation decisions_), the helper and the Google points.

- `packages/api/src/rateLimit.ts` `limitSignedInRoute` (new): `(request, route, { authUser?, ipLimits?, userLimits? }) => Promise<Response | null>`.
  - With no user, it counts `ip.signedInCeiling` on `clientIpOf(request.headers)`; given one, it counts `user.default`. It uses the process's `createIpLimits` and `createUserLimits` unless injected.
  - Past a limit it answers 429 with `retry-after`; on `"noClientIp"`, 400.
- `packages/api/src/calendars/googleRoutes.ts` `handleGoogleConnect`, `handleGoogleCallback`: the IP count runs first, before the state or session read, and the user count once the session is read. A limit's Response is returned as is; `Deps` takes the limits for tests.
- `packages/api/src/callLimits.ts`: `/api/google/connect` and `/api/google/callback` lose `unlimited` and list `["ip.signedInCeiling", "user.default"]`. The api doc's _Limits_ lines follow.

**Acceptance criteria:**

- Integration (`rateLimit.int.test.ts`, a new `describe("signed-in web routes")`), with tight limits:
  - `limitSignedInRoute` passes under a limit and answers 429 with `retry-after` past it, both per IP and per user.
  - In production, a request with no client IP is a 400.
  - Past the IP limit, `handleGoogleConnect` and `handleGoogleCallback` answer 429 before any session read (a `getAuthUser` spy is never called). Past the user limit, they answer 429.
- `callLimits.test.ts` and `callLimits.int.test.ts` stay green.

**Blocks:** slice 6.

## Slice 6: Rate limits on /connect

Stack: no · Reads: docs/domain/api.md, docs/domain/connectors.md · Tests: unit · Blocked by: 5 · Check: packages/api/src/connectors/connect.test.ts

**User stories:** US 6 (`/connect`).

**Build:** _Limits on the three routes (B-1072)_ (PRD, _Implementation decisions_), the `/connect` point.

- `packages/api/src/connectors/connect.ts` `connectMember` (new): `(request, { getAuthUser, ipLimits?, userLimits? })` resolves to the member, `null` when signed out, an `AppError`, or a limit's Response.
  - It calls `limitSignedInRoute` before the session read and again with the user after.
  - The session reader is injected; the web app passes `getAuthUser(headers, { live: true })`.
- `apps/web/app/.server/connectors.ts` `requireMember`: calls `connectMember`. It throws a limit's Response as is, and keeps today's sign-in redirect and 500.
- `packages/api/src/callLimits.ts`: `/connect` loses `unlimited` and lists `["ip.signedInCeiling", "user.default"]`. The api doc's _Limits_ line follows.

**Acceptance criteria:**

- Unit (`connect.test.ts`, a new `describe("connectMember")`), with stub `IpLimits` and `UserLimits` objects (their own `hit`; the real ones always use the Postgres store) and a stub session reader:
  - Under the limits it returns the member, and `null` when signed out.
  - Past the IP limit it returns a 429 with `retry-after`, and the session reader is never called.
  - Past the user limit it returns a 429.
- `connect.browser.test.tsx` and `callLimits.test.ts` stay green.

**Blocks:** nothing.
