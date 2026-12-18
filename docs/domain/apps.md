# Registered apps (sign in with a Caretook account)

Our other first-party apps sign people in with their Caretook account over **OpenID Connect** and, through **the API** (`/api/v1`), reach the care groups a manager turns them on for. Never a grant or care records: of the recipient only the name, preferred name and time zone; of people no email but the caller's. Staff manage apps in `/admin` ([admin](admin.md)). `/accounts/` and `/api/v1` are web only.

## The record (`db/schema/apps/registeredApp.ts`, `registeredAppService`)

- ✅ `registered_app`: `slug` (one DNS label, `APP_SLUG_PATTERN`, ≤ 63, unique, never changes), `name` (≤ 80), `home_url`, `terms_url`, `privacy_url`, `terms_version` (≥ 1, only rises), `disabled_at`, and `logo` (bytea, PNG/JPEG/WebP ≤ 256 KB; the bytes must match the type; never SVG).
- ✅ `client_id` is the app's **one confidential OAuth client** (unique FK, cascade). The client holds the redirect addresses (1–10, no fragment), the secret and the on/off state. Every app client has `reference_id` `registered-apps` (`APP_CLIENT_REFERENCE`), so any staff member with `apps.manage` manages each one.
- ✅ `registered_app_admin`: the app's admins, named by staff by account email. `registered_app_acceptance`: append-only, one row per acceptance of an app's terms at a version.
- ✅ All app tables are `SYSTEM_ONLY_SCHEMA` (`permissions/apps.ts`), reached only through their service's named-column queries, never synced (group ones never exported or demo-copied). Readers never get the logo bytes or the secret (`publicBySlug`/`byClientId`).

## Staff (`admin.app.*`, `/admin/apps[/:appId]`)

- ✅ `apps.read` (support and admin): `list`, `get`. `apps.manage` (admin): `create`, `update`, `setLogo`, `rotateSecret`, `disable`, `enable`, `setAdmins`. Each needs a reason and writes one `app.*` audit entry in its transaction. A no-op records nothing.
- ✅ The client is changed through the plugin's server-side endpoints as the staff member (`appClientIssuer`, `packages/auth/src/registeredApps.ts`, the request's headers). `clientPrivileges` allows `create`, `update` and `rotate`, and `resourcePrivileges` linking to `/api/v1`, only inside `asStaffClientCall` and for a live, enabled account with `apps.manage`. Over HTTP those paths stay off (`CONNECTOR_DISABLED_PATHS`, `SERVER_ONLY`).
- ✅ The client: `client_secret_basic`, `authorization_code` with PKCE and rotating refresh tokens, `APP_CLIENT_SCOPES` (identity, `app_groups`, `offline_access`), `skip_consent: false`, linked once to the `/api/v1` resource. Each change writes the whole definition, so **an existing client gains new scopes only when staff save its app's name, home address or redirects**. **Redirects are https only** (`insecureRedirect`; Zod alone allows http).
- ✅ **The secret is shown once** (`SecretPanel`); only `create` and `rotateSecret` return it. A rotation ends the old secret at once.
- ✅ `issue` runs before the app's transaction (a failed one leaves an unused client retention deletes). `update`, `setDisabled` and `rotate` write on their own connection: each is the transaction's last step, after the audit.
- ✅ Raising `terms_version` deletes the client's `oauth_consent` rows in the same transaction. `disable` turns the client off and revokes its tokens; they stay dead after `enable`.

## OIDC (`packages/auth/src/connectors.ts`)

- ✅ One `oauthProvider` shared with [connectors](connectors.md). Scopes are `OAUTH_SCOPES` plus the apps' (`openid`, `profile`, `email`, `app_groups`). **Kept apart:** open registration allows and defaults to connector scopes only, and `connectorRegistrationBody` drops any app scope an assistant asks for. `verify` refuses an app's token on `/mcp`; `/api/v1` an assistant's.
- ✅ The ID token is **HS256, signed with the client's secret** (`disableJwtPlugin`; access tokens opaque). Claims in the ID token and at userinfo (`appIdentityClaims`): `sub`, `name`, `email`, `email_verified`, `picture` when set. End-session stays off.
- ✅ Discovery (`servedDiscovery`, also at the root): only `OAUTH_SCOPES` (apps are told theirs), no `end_session_endpoint`.

## Signing in to an app

- ✅ `/connect` redirects a registered app's authorize to **`/accounts/<slug>/continue`** with the same signed query (an app that is off: `invalid`); signed out, sign-in first. **`appContinuePath` and `appSignInPath` (`connect.ts`) are the one builder.** `sign-in.tsx` shows the app's logo and name (`AuthCard`'s `app`) for a `redirectTo` under `/accounts/<slug>/`.
- ✅ `/accounts/:slug/logo` serves the image from our origin with its type, `nosniff`, cached a day; 404 for no logo or an app off or unknown.
- ✅ Continue (`appContinue.ts`): the session read live. Current terms accepted (`hasCurrentTerms`): consent to the scopes asked (within the client's) and on to the app. Else `AppContinueTerms`: terms and privacy links, one checkbox; **Continue** records the acceptance and consent, **Cancel** returns `access_denied`. A form whose `forUser` isn't the session's records nothing.

## App groups and roles (`registeredAppGroup.ts`, `appGroupService`)

- ✅ `registered_app_group`: an app on for a care group (`turned_off_at` empty). Off keeps the roles and hides the group from the app at once; on again brings them back. `registered_app_member`: someone's role in the app there (`APP_ROLE_PATTERN`, never `owner`/`admin`), hung on the app group row (cascade).
- ✅ A role (`roleIn`): `owner` or `admin` from the membership, else the app role, else none, and then the group doesn't exist for them in that app (`notFound`, never "not allowed"). **An app role gives nothing in Caretook.** Owners and admins `setRole`/`removeRole`, never on a manager's row (`managedInCaretook`). `members`: managers see everyone (with `caretookRole`), others only people in the app.
- ✅ `start`: `careGroupService.create` (its limit, read first) with the app on, all or nothing.
- ✅ **App roles end with a manager's role** (removal, leaving, demotion; `registeredAppGroupModel.endRolesOf`); a lower role's stay. For account deletion an app-only member makes a group shared.

## Turning on (`/accounts/<slug>/groups`, `appGroupsPage.ts`)

- ✅ A switch per group the person owns or administers (`managed`). **Turning on waits for two-factor** (`needsTwoFactor`, `asManager`); off never does. A post from another origin: 403. Counted per IP and per person (`connectMember`). Signed out: the app's sign-in and back; Done goes to the app's home address, never the link's.

## The API (`packages/api/src/apps/v1/`)

- ✅ Tokens: a code exchange naming `/api/v1` gives an access and a refresh token. **`appCallerService.verify` is the only way in:** `verifyAppToken` (must name `/api/v1`), the app on, the account enabled; the person acts as a plain member. Signing out of Caretook ends the access token; `revokeAllForUser` ends both.
- ✅ `http.ts` (`createAppApiHandler`): JSON, server to server, no cookies or CORS. In order: IP limit, route (404; 405 with `Allow`), token (401, `WWW-Authenticate`), person-and-app limit (429, `Retry-After`), scope (403 `insufficientScope`), input (a non-UUID id 404; 400 naming the field), handler, output through its schema. **Our codes never leave:** `APP_API_ERRORS` maps them to `APP_API_CODES`; a code in neither is a logged 500.
- ✅ `endpoints.ts`: one table (method, path, access `public`/`token`/`app_groups`, schemas, status, handler) that the handler routes by and `/openapi.json` (3.1, public) describes, limits from `limits.ts`. **v1 only adds**; a breaking change is v2. `GET /me`: `id` (the ID token's `sub`), `name`, `email`, `picture`.

## Invites (`db/schema/apps/appInvite.ts`, `appInviteService`)

- ✅ `app_invite`: an app's email invite (address, `token_hash` only, `pending|accepted|revoked`, 7 days; one pending per app and address). `app_invite_day` caps sends per app per UTC day (`APP_INVITES_PER_DAY`, 100; a refused send counts nothing). `token_hash` is outside staff's break-glass role.
- ✅ Only an app's named admins send, resend, cancel and list (`*AsAdmin`, never a group's invite); anyone else gets the unknown app's answer. The switch `signup.appInvites` (on) is checked first. A turned-off app's invites aren't usable.
- ✅ **To a group:** `group_id` (cascade), `role` (`admin` or an app role), and an `admin` one's sender attestation (`attested_at`, `_version`); one pending per app, group and address. `sendToGroup` (an owner or admin, membership held), `cancelInGroup` (any of them). `accept`: `admin` a membership and consent with the attestation (`noConsent` without the joiner's), else the app role; locks accounts, group (`lockForJoin`), invite, then the app group row. It stops working once the app is off for the group or its sender no longer manages it; deletion treats it as a Caretook invite.
- ✅ `accept` matches the address; the sign-up ticket verifies it. Email `appInvite` carries the app's name and logo; the link is `/accounts/<slug>/invite/<token>`. `app.invite.*`: `send`/`resend` (`inviteEmail`), `list`, `cancel`, `accept`; `preview`, `signUp` public (a verified account, the app's acceptance `at_sign_up` and the accept, one transaction; it owes Caretook's terms). Mail keyed `appInvite:<id>:<token hash>`.
- ✅ `/accounts/<slug>/invite/<token>` (client-only): the app's terms; makes the account or sends an address with one to sign in, then the app's home address; signed in as someone else, who and Sign out. A group invite names the group; an `admin` one shows Caretook's consent words, required at sign-up and Continue. `/accounts/<slug>/invites`: the admins' send, Resend, Cancel (asked). **An app's home address must start Sign in with Caretook for someone signed out.**

## Elsewhere

- ✅ Retention never deletes a client an app names. Limits: [api](api.md#limits).
- ✅ Tests: `registeredApp*.int.test.ts`, `packages/api/src/apps/**/*.int.test.ts`, `appGroup*.int.test.ts`, `appSignIn`/`appInvite`/`admin/apps/apps` `.browser.test.tsx`.

## Open

- ❓ B-2643: an extra `registered_app` lookup on every `/mcp` call.
- 🟡 B-2437 (app-accounts-3): sending group invites. ✅ `/groups` (list, start), one group, recipient, members (`PUT`/`DELETE` an app role).
