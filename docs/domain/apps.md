# Registered apps (sign in with a Caretook account)

Our other first-party apps sign people in with their Caretook account over **OpenID Connect**. An app gets **identity only**: never a care group, a grant or care data. The OAuth server is the connectors' ([connectors](connectors.md)). Staff manage apps in `/admin` ([admin](admin.md)).

## The record (`db/schema/apps/registeredApp.ts`, `registeredAppService`)

- ✅ `registered_app`: `slug` (one DNS label, `APP_SLUG_PATTERN`, ≤ 63, unique, never changes), `name` (≤ 80), `home_url`, `terms_url`, `privacy_url`, `terms_version` (≥ 1, only rises), `disabled_at`, and `logo` (bytea, PNG/JPEG/WebP ≤ 256 KB; the bytes must match the type; never SVG).
- ✅ `client_id` is the app's **one confidential OAuth client** (unique FK, cascade: the app goes with its client). The client holds the redirect addresses (1–10, no fragment), the secret and the on/off state. Every app client has `reference_id` `registered-apps` (`APP_CLIENT_REFERENCE`), so any staff member with `apps.manage` manages each one.
- ✅ `registered_app_admin`: the app's admins, named by staff by account email; goes with the app or the account. Nothing acts on it yet.
- ✅ `registered_app_acceptance`: append-only, one row per acceptance of an app's terms at a version (user, app, `terms_version`).
- ✅ The three tables are `SYSTEM_ONLY_SCHEMA` (`permissions/apps.ts`). They are reached only through `registeredAppService`'s direct, named-column queries and are never synced. Readers never get the logo bytes or the secret. The public shape is `publicBySlug`/`byClientId` (no admins, no secret).

## Staff (`admin.app.*`, `/admin/apps[/:appId]`)

- ✅ `apps.read` (support and admin): `list`, `get` (redirects and admins). `apps.manage` (admin): `create`, `update`, `setLogo`, `rotateSecret`, `disable`, `enable`, `setAdmins`. Each needs a reason and writes one `app.*` audit entry in its transaction (`appId` and the changed fields; for a logo, the type and byte count). A change that changes nothing records nothing.
- ✅ The client is changed through the plugin's own server-side endpoints as the staff member (`appClientIssuer`, `packages/auth/src/registeredApps.ts`, with the request's headers; `requireStaff` passes them). `clientPrivileges` allows `create`, `update` and `rotate` only inside `asStaffClientCall` (its server-side calls) and for a live, enabled account that has `apps.manage`. Over HTTP those paths stay off (`CONNECTOR_DISABLED_PATHS`); a staff cookie on `/oauth2/register` is refused like any session.
- ✅ The client is `client_secret_basic`, `authorization_code` with PKCE (no refresh tokens), `APP_CLIENT_SCOPES` only, `skip_consent: false`. **Redirects are https only**: the issuer refuses others (`insecureRedirect`); the Zod schema alone allows http.
- ✅ **The secret is shown once** (`SecretPanel`: copy it now). Only `create` and `rotateSecret` return it. A rotation ends the old secret at once.
- ✅ `issue` runs before the app's transaction. If the transaction then fails, the client is left with no app, and retention deletes it as unused. The other issuer calls (`update`: name, home address, redirects; `setDisabled`; `rotate`) write on their own connection, so each is the transaction's last step, after the audit; only a failed commit leaves the client changed (rotate again).
- ✅ Raising `terms_version` deletes the client's `oauth_consent` rows in the same transaction, so everyone is asked again. `disable` turns the client off and revokes its access and refresh tokens; they stay dead after `enable`.

## OIDC (`packages/auth/src/connectors.ts`)

- ✅ It is one `oauthProvider` shared with connectors. Scopes are `OAUTH_SCOPES` plus `openid`, `profile`, `email`. **Kept apart from connector scopes:** open registration allows and defaults to connector scopes only, and `connectorRegistrationBody` (a `hooks.before`) drops any identity scope an assistant asks for. `verify` refuses an app's token on `/mcp`, whatever its scopes.
- ✅ The ID token is **HS256, signed with the client's secret** (`disableJwtPlugin`; access tokens stay opaque). Claims are the same in the ID token and at userinfo (`appIdentityClaims`): `sub`, `name`, `email`, `email_verified`, and `picture` when set. `/oauth2/userinfo` is on (it needs `openid`); end-session stays off.
- ✅ Discovery: the plugin's `/.well-known/openid-configuration` under `/api/auth` and at the root (`routes/connectors/well-known/openid-configuration-root.ts`), through `servedDiscovery`: it advertises only `OAUTH_SCOPES` (apps are told theirs) and no `end_session_endpoint`.

## Signing in to an app

- ✅ Authorize sends the person to `/connect`. A registered app's request never shows the consent page: `/connect` redirects it to **`/accounts/<slug>/continue`** with the same signed query; for an app that is off it shows `invalid`. Signed out, the person goes to sign-in and then back there. **`appContinuePath` and `appSignInPath` (`connect.ts`) are the one builder.**
- ✅ Sign-in in the app's name: `sign-in.tsx` reads the slug from a `redirectTo` under `/accounts/<slug>/` (`app.bySlug`, public, only if the app is on). `AuthCard`'s `app` prop shows the logo and name and the line "This is a Caretook account".
- ✅ `/accounts/:slug/logo` serves the image from our origin with its type, `nosniff`, cached a day. It answers 404 when there is no logo or the app is off or unknown.
- ✅ Continue (`packages/api/src/apps/appContinue.ts`, `.server/accounts.ts`): the session is read live. If the app's current terms are already accepted (`hasCurrentTerms`), it consents to the identity scopes and goes on to the app with a code. Otherwise `AppContinueTerms` shows the terms and privacy links and one checkbox. **Continue** records the acceptance (`acceptTerms`; refused once the app is off) and the consent. **Cancel** returns `access_denied` and records nothing. A form whose `forUser` isn't the session's records nothing.

## Invites (`db/schema/apps/appInvite.ts`, `appInviteService`)

- ✅ `app_invite`: an app's email invite (address, `token_hash` only, `pending|accepted|revoked`, 7 days, sender blanked with their account; one pending per app and address). `app_invite_day` counts sends per app per UTC day: `APP_INVITES_PER_DAY` (100), one guarded upsert inside send's savepoint, so a refused send counts nothing. Both system-only; `token_hash` is outside staff's break-glass role.
- ✅ Only an app's named admins send, resend, cancel and list (`*AsAdmin` by slug); anyone else gets the unknown app's answer. The switch `signup.appInvites` (on) is checked first; off refuses send, resend and `ticketFor`. A turned-off app's invites aren't usable.
- ✅ `accept` locks the row and matches the address; it doesn't verify the email (the sign-up ticket does). Account deletion deletes invites to the inbox (`EMAIL_KEY_SQL`).
- ✅ Email `appInvite`: `EmailLayout`'s optional `app` puts the app's name and logo (`/accounts/<slug>/logo`) where Caretook's stands; the link is `/accounts/<slug>/invite/<token>`.
- ✅ `app.invite.*` (`api/src/apps/appInvites.ts`): `send`/`resend` (`limitedProcedure("inviteEmail")`), `list`, `cancel`, `accept` signed in; `preview` and `signUp` public (`forNobody` under a session: `UNAUTHORIZED`). `signUp`'s ticket (`signUpWithAppInvite`, an invite's limits) makes a verified account, its app acceptance `at_sign_up` and the accept in one transaction; no legal row, so it owes Caretook's terms. Mail queued in the invite's transaction, keyed `appInvite:<id>:<token hash>`; only the email carries the token.
- ✅ The sign-up page `/accounts/<slug>/invite/<token>` (`routes/accounts/invite/`, client-only): the app's name, logo and terms; signed out it makes the account (`forNobody`), signs in and goes to the app's home address (from `preview`, checked against the slug); an address with an account is sent to sign in and back; signed in with the address, Continue accepts; as someone else, who and Sign out. A session begun since reloads the page; an account made whose sign-in failed offers sign-in, never the form.
- ✅ The admins' invites page `/accounts/<slug>/invites` (`routes/accounts/invites/`, client-only, in the app's `AuthCard`): send (keeps the address on a refusal), every admin's invites newest first with their sender, Resend and Cancel (asked first) on a waiting or expired one, a refusal by its form or row; signed out to sign-in and back, not an admin 404. `/admin/app` shows its address to copy. **An app's home address must start Sign in with Caretook for someone signed out**, or people who have just signed up arrive signed out (said by the field).

## Elsewhere

- ✅ Retention never deletes a client an app names, however long it goes unused (`retentionService.purge`).
- ✅ Limits: [api](api.md#limits).
- ✅ Tests: `registeredAppService.int.test.ts`, `registeredApps.int.test.ts`, `packages/api/src/apps/*.int.test.ts` (OIDC, routing, continue), `appSignIn.browser.test.tsx`, `admin/apps/apps.browser.test.tsx`, `accounts/logo/logo.test.ts`.

## Open

- ❓ B-2643: an extra `registered_app` lookup on every `/mcp` call.
- 🟡 B-2437: a versioned API (app-accounts-3).
