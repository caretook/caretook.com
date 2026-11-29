# PRD: Editable name and password, and limits on the last unlimited routes (account-security-3)

Items: B-338 (change name, email and password on the account settings page; this topic does name and password), B-1072 (`/connect` and the Google Calendar connect and callback have no rate limit). Changing your email is cut to `account-security-5` (after this topic), as its own item (B-1142); its design is under _Notes_. Two-factor sign-in and the breached-password check (B-85) stay in `account-security-4`, after this topic: its enrollment goes on this page and its check on this password change.

## Decisions

| Decision                                                                                                                                                                                                                                | Why                                                                                                                                                          | Source                         | Cost to change later    |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------ | ----------------------- |
| Changing your email moves to a follow-on topic, `account-security-5`, after this one, as a new item cut from B-338. B-338 is done once name and password ship                                                                           | Name, password and the route limits fill six slices, and email alone needs three (emails, server, page); split into vertical slices, the whole would be nine | preference (a PRD stays small) | low: reorder the rows   |
| A password change always signs every other device out and ends every connected assistant; this device stays signed in. The server forces it, whatever the client sends                                                                  | The reset's rule (B-329): whoever changes the password may be shutting out someone who took the account over                                                 | assumed                        | low: one hook           |
| Changing your password needs your current one. If you don't know it (you sign in with the emailed code), the card links to the existing password reset                                                                                  | Better Auth's `/change-password` asks for it; the reset already proves the inbox                                                                             | assumed                        | low                     |
| Your name is 1 to 100 characters, trimmed (sign-up's rule), changed through a new `me.setName`; co-members see the new name through sync, as with the avatar                                                                            | B-335 closed Better Auth's `/update-user`; names change only through our validated procedures                                                                | assumed                        | low                     |
| `/connect`, `/api/google/connect` and `/api/google/callback` count like a signed-in `/rpc` call: the per-IP ceiling before anything is read, then the per-user default once the session is known. Past either, a 429 with `retry-after` | B-1072; the limits the rest of the signed-in surface already has (`callLimits.ts`), no new numbers                                                           | assumed                        | low                     |
| Staff still can't edit someone else's name; they keep "send reset"                                                                                                                                                                      | The item asks for your own settings (its note only observes that staff can't either)                                                                         | assumed                        | low: a later admin item |
| No "your password was changed" notice email                                                                                                                                                                                             | Not asked                                                                                                                                                    | assumed                        | low: one template       |
| No migration, no new dependency                                                                                                                                                                                                         | Better Auth 1.7.25 serves `/change-password` already                                                                                                         | assumed                        | —                       |

Skeptic s141 (send-back): the `/change-email` hook as first written answered for a caller with no session, so it showed which addresses have accounts; the verify step didn't check the address again; the device kept the old address; slices bundled password with email and name with password; `/connect`'s limit had no test. Reworked: email change is cut to `account-security-5` with those three fixes in its design (_Notes_). Slices are now one change each, and `/connect`'s limit is its own slice, tested.

## Problem

The account settings page shows your name but can't change it, and the password changes only through "forgot password". A typo in your name at sign-up follows you into every care group and every owner email. Separately, three web routes that read a session (`/connect`, and Google Calendar's connect and callback) are the only signed-in calls with no rate limit at all.

## Solution

The account page gets two small forms. **Name**: save it, and the header and every co-member see it. **Password**: give the current one and a new one, and every other device and assistant is signed out. The three routes count against the same per-IP and per-user limits as `/rpc`.

## User stories

1. As a member, I want to fix my name on the account page, so that my care groups see the right name.
2. As a member, I want my new name to show in the header at once and to co-members after sync, so that I know it took.
3. As a member, I want to change my password by giving my current one and a new one, so that I don't have to go through "forgot password".
4. As a member who changed their password because something looked wrong, I want every other device and every connected assistant signed out, so that whoever else had access loses it.
5. As a member who signs in with the emailed code and doesn't know my password, I want a way to the reset from the password form, so that I'm not stuck.
6. As the operator, I want `/connect` and the Google connect and callback routes rate limited per IP and per user, so that a script can't hammer them.

## Implementation decisions

### Name

- A user service function changes only the signed-in user's own name (the id from the session, as `updateOwnAvatar` does) and returns it; null when the account is gone.
- `me.setName` takes `{ name }` (trimmed, 1 to 100) and returns `{ name }`; the limits manifest lists it as an ordinary signed-in call.
- The device's session user (`lib/auth/session`) gets a way to take the new name, so the header and the cached user show it without a reload or a fresh session check.

### Password

- `/change-password` is already served (current password, new password, 12 characters at least). A before hook forces `revokeOtherSessions: true`. The after hook that ends assistants on `/revoke-sessions` and `/revoke-other-sessions` (`sessionsEnded`) also runs on a successful `/change-password`.
- Better Auth replaces the current session with a new one and sets its cookie. The device must stay signed in and must not wipe itself: the session check reads the new session live. On success the password card runs a session check at once, so the remembered session id (which an offline sign-out names) is the new session's.

### The settings page

- The account page's read-only name becomes a form, and a password form joins it. Each is its own settings card with the shared save row, and failures read as the other settings cards' do. The email stays read-only (until `account-security-5`); Sign out and Legal stay.

### Limits on the three routes (B-1072)

- One helper in the API's rate-limit module counts a web route as a signed-in call. It counts `ip.signedInCeiling` on the request's client IP (keyed through `clientIpKey`; in production, no client IP is a 400) and, given the user, `user.default`. It returns nothing or a 429 Response with `retry-after`; tests inject the limits.
- The Google handlers call it first (the IP count, before the state or session read) and again with the user once read.
- `/connect`'s member check moves into the API package beside `loadConnectPage` (session reader and limits injected, so it tests without the web app), with the same two counts around its live session read. The web loader and action call it.
- The manifest's three entries lose `unlimited` and list `ip.signedInCeiling` and `user.default`; the api doc's _Limits_ follows.

## Testing decisions

- **Integration:** `me.setName` in the existing `me.int.test.ts` (own row only, trimming, bounds, a co-member reads the new name). The password change against Better Auth in a new auth integration test (other sessions gone and grants revoked, revoke forced, a wrong password changes nothing); prior art `rotation.int.test.ts`. The helper and the Google handlers in the existing `rateLimit.int.test.ts`.
- **Unit:** `/connect`'s member check in the existing `connectors/connect.test.ts`, with memory limits and a stub session reader.
- **Component:** the name card and the password card, each in its own new browser test beside `avatarCard.browser.test.tsx`.
- No browser check: nothing new crosses sync beyond the user row, which already syncs.

## Out of scope

- Changing your email (`account-security-5`, its design below).
- Two-factor sign-in and the breached-password check (B-85, `account-security-4`).
- Staff editing another account's name.
- A "your password was changed" notice email.
- Native (Capacitor) bearer refresh after a password change: the bearer client already stores the `set-auth-token` header; checked when native ships.

## Notes

- Source: the items and their notes; Better Auth 1.7.25's `update-user.mjs`, `email-verification.mjs` and `dispatch.mjs` (read for this plan). `/change-password` with `revokeOtherSessions` deletes every session and creates a new one in a transaction, then sets the cookie; `ctx.context.session` is set for the after hook.
- No running topic holds these files (`fixes-ui` holds the app layout, not settings). The held `data-rights-2` lists `apps/web/app/routes/app/settings/account/` and `packages/api/src/app-shell/` as hot files: whoever lifts its hold orders it after this topic, or plans a regions slice first.
- **For `account-security-5`'s planner (email change), from this planner and skeptic s141:**
  - Use Better Auth's two-step flow: `user.changeEmail: { enabled: true, sendChangeEmailConfirmation }`, with `updateEmailWithoutVerification` off. The current address approves (`change-email-confirmation`), then the new address confirms (`change-email-verification`, sent through `emailVerification.sendVerificationEmail`). Only the second click changes the address; every signed-in account is verified, so the approval always applies. It needs two new notifications (approve and confirm, both suppression-exempt), and `sendVerificationEmail` tells the change verification apart by the token's `requestType`.
  - Better Auth's existing-account check is `findUserByEmail`, which matches the exact address only. An alias by `emailKey` must also answer `{ status: true }` with nothing sent. **Don't do this in a `hooks.before`:** it runs before the endpoint's session middleware, so a caller with no session would learn which addresses have accounts. Do it in `sendChangeEmailConfirmation`, in the background, once the session is known. Test that a caller with no session gets the same 401 for any address.
  - The verify step (`change-email-verification`) calls `updateUser` with no existence check. If the address (or an alias) was taken within the token's hour, the unique `email_key` index fails with a 500. Check again before the update, for example with a before hook on `/verify-email` for that request type, and answer as an expired link.
  - After the confirm step on a signed-in device, merge the new email into the session user (`updateSessionUser`, added by slice 3 here) or run a fresh session check.
  - Both sends go through the `verificationEmail` per-address limit; `/change-email` moves to `email-sending` in the limits manifest.
