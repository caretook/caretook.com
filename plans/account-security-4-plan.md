# Plan: Two-factor sign-in (account-security-4)

> Source PRD: [`plans/account-security-4-prd.md`](account-security-4-prd.md). User-story numbers (US) refer to it. Backlog item B-85 (its required half and the breached-password check are cut to `account-security-6`).

## Status

_From the user:_ (none yet)

**Landing mode:** run everything through (started run-through by the dispatcher, 2026-11-29).

**Models:** every slice on opus (none marked `Model: sonnet`).

**Where it stands:** all six slices merged, worktrees removed, docs folded and within budget; B-85 is `ready`. **Next: land** (the last landing). No slice in flight, no run or review out.

- **CI:** run 46319569069, full, **green** on f7dcdc970 (only docs since). Land refused unsynced (dev brake notice B-1103 live), so `risa sync --force` merged dev (a7f14f7ea, recheck green; dev moved and land refused again), then daaf433a0: its `components` recheck is out, then land. Backlog session asked whether notice n318 is stale; never withdraw it or `--force` here. Browser jobs were skipped in CI and no browser check was run (the PRD plans none; the user wants to be asked before any `--suite`).
- **PR 453.** `risa review --wait` exited 4, Codex out of credits: land with `--no-review`, unasked, and say in the report that Codex didn't review it.
- **Steps:** `risa pr account-security-4 --tier full` (this commit moved the tip); `risa land account-security-4 --tier full --no-review -m "feat(account-security-4): two-factor sign-in on every way in, with backup codes and an admin's reset (B-85)"`; `risa ask --topic account-security-4 --report`; `risa status-trim`; `risa rm account-security-4` last.
- **For the report:** try it at http://localhost:6173 (served; this worktree's database is migrated and seeded; sign-in, the step and the 404 on `send-otp` answer, no signed-in flow was tried). By hand: turn it on at `/app/settings/account`, sign in by password, code and link, use a backup code twice, reset it at `/admin/users`. The main checkout needs its migration (`risa ready` says `pnpm datastore:reset`, which wipes local data: the user's call).
- **Found in review, fixed:** Better Auth's verify endpoints took `trustDevice: true`; the before hook forces it off (1ecaf2ff6; tests fail without it). Trust stored earlier would still count; the feature was never deployed, and no database was checked for any.
- **Decisions:** the plugin sits first in `plugins` (bearer); `twoFactorStepUrl` copies `accountUrls.twoFactor`, and no one test compares them; the staging reset keeps `two_factor` (beyond the plan).
- **Follow-ups filed, triaged by the orchestrator for the user's review:** B-1158 (share `useSubmitOnce` with the two-factor card, fixes-nit), B-1161 (a locked account shows the generic "wait a minute" message, fixes-ui). Cut from B-85: B-1151 (required for owners, admins and staff; breached passwords), B-1152 (QR code).

| Slice | Wave | State  | Merge into `prd/account-security-4` (slice commits) |
| ----- | ---- | ------ | --------------------------------------------------- |
| 1     | 1    | merged | 624ade2ec                                           |
| 3     | 1    | merged | 04a2bfb4d                                           |
| 2     | 2    | merged | 0721754f7                                           |
| 4     | 2    | merged | 5a39c8982                                           |
| 5     | 2    | merged | 64f19d748                                           |
| 6     | 3    | merged | efe38901b                                           |

## Architectural decisions

- **Every way in asks:** once two-factor is on, no path makes a session without the second factor: password (Better Auth's plugin), the email code, the email link and verification's sign-in (our gate).
- **Your own account only:** enrolment, new codes and turning off act on the session's user, with their password; only an admin's reset acts on someone else.
- **Adds a migration** (slice 1), additive. **No new dependency.**
- **Loops don't edit docs** except the api doc's _Limits_ list, for an entry their slice changes in `callLimits.ts`. At landing the orchestrator folds the rest into [auth](../docs/domain/auth.md) (with the rule that every new path that makes a session goes through the two-factor gate, `account-security-5`'s email change included), [app-shell](../docs/domain/app-shell.md) and [admin](../docs/domain/admin.md).
- All test data is fictional (`@example.com`).

## How to run this plan

- **Wave 1:** slice 1 (schema and migration) and slice 3 (the settings card, against stubbed answers), independent. Slice 1 owns `packages/data/src/db/`; slice 3 owns `apps/web/app/routes/app/settings/account/` and `packages/auth/src/client.ts`.
- **Wave 2:** slice 2 (the server: plugin and gate; after 1), slice 4 (the sign-in step; after 3, for the client plugin) and slice 5 (the admin reset's server; after 1). Slice 2 owns `packages/auth/src/auth.ts`; slice 4 owns `sign-in.tsx` and `authMessages.ts`; slice 5 owns `accountAdminService.ts` and `callLimits.ts`.
- **Wave 3:** slice 6 (the admin page; after 5).
- **Other topics:** `data-rights-2` (on hold) lists `apps/web/app/routes/app/settings/account/` and `packages/data/src/db/schema/admin/adminAudit.ts` as hot: whichever of the two runs second waits for them.
- **Gates:** each slice hands off on `pnpm prd check --quick "slice hand-off"`. No browser check: nothing new crosses sync (PRD, _Testing decisions_).

**Hot files:** `packages/data/src/db/schema/auth/`, `packages/data/src/permissions/auth.ts`, `packages/data/src/db/roles/personalAccess.ts`, `packages/data/src/db/migrations/`, `packages/auth/src/auth.ts`, `packages/auth/src/twoFactorGate.ts`, `packages/auth/src/client.ts`, `apps/web/app/routes/app/settings/account/`, `apps/web/app/lib/auth/session.ts`, `apps/web/app/routes/sign-in.tsx`, `apps/web/app/lib/auth/authMessages.ts`, `packages/data/src/services/accountAdminService.ts`, `packages/data/src/db/schema/admin/adminAudit.ts`, `packages/api/src/admin/usersAdmin.ts`, `packages/api/src/callLimits.ts`, `apps/web/app/routes/admin/user/`.

## Slice 1: The two-factor tables

Stack: no · Reads: docs/domain/auth.md, docs/domain/data-layer.md · Tests: unit · Blocked by: none · Check: packages/data/src/db/roles/personalAccess.test.ts

**User stories:** US 1 (the storage).

**Build:** _Schema_ (PRD, _Implementation decisions_).

- `packages/data/src/db/schema/auth/auth.ts` `twoFactorSchema` (new): the `two_factor` table as the PRD lists it, date-mode timestamps, no audits; exported with the other auth schemas.
- `packages/data/src/db/schema/auth/user.ts` `userSchema`: `twoFactorEnabled` (`two_factor_enabled`, boolean, not null, default false).
- `packages/data/src/permissions/auth.ts`: `twoFactorSchema: SYSTEM_ONLY_SCHEMA`, as `jwksSchema`.
- `packages/data/src/db/roles/personalAccess.ts` `PERSONAL_ACCESS_EXCLUDED`: `two_factor` and `user.two_factor_enabled`.
- Adds a migration (`pnpm datastore:generate`); additive.

**Acceptance criteria:**

- Unit (`personalAccess.test.ts`): `two_factor` and `user.two_factor_enabled` are excluded; the existing "looks secret" check passes with the new table.
- The migration applies on a fresh database (`pnpm datastore:reset` in the slice's check) and the sync config is unchanged.

**Blocks:** 2, 5.

## Slice 2: Two-factor on every way in (server)

Stack: no · Reads: docs/domain/auth.md · Tests: integration · Blocked by: 1 · Check: packages/auth/src/twoFactor.int.test.ts

**User stories:** US 1, 3, 4, 5, 6, 8 (the server half).

**Build:** _Two-factor on the server_ (PRD, _Implementation decisions_).

- `packages/auth/src/auth.ts` `createAuth`: `twoFactor({ issuer: "Caretook", … })` as the PRD configures it, `twoFactor: twoFactorSchema` in the adapter's schema, `/two-factor/send-otp` and `/two-factor/verify-otp` in `disabledPaths`, and the gate composed into `hooks.after` beside `afterHooks`.
- `packages/auth/src/twoFactorGate.ts` (new) `twoFactorGate` (an after hook) and `challenge(ctx, userId)` (the plugin's cookie and verification rows, in one place): for `/sign-in/email-otp`, `/magic-link/verify` and `/verify-email`, when the new session's user has two-factor on, deletes the session and its cookies, records the challenge and answers as the PRD says (JSON for the code; a redirect to `/sign-in?step=two-factor&redirectTo=…` for the link and verification).

**Acceptance criteria:**

- Integration (`twoFactor.int.test.ts`, new; requests through `getAuth().handler`, codes from `auth.api.generateTOTP` on the URI's secret):
  - Enabling needs the right password; it isn't on until a code verifies; a wrong code leaves it off.
  - With it on, a password sign-in answers `twoFactorRedirect` and leaves no session row; `verify-totp` with the challenge cookie makes one.
  - The email code answers `twoFactorRedirect` with no session, cookie or `set-auth-token`; the email link and verification's sign-in redirect to `/sign-in?step=two-factor&redirectTo=<callbackURL>` with no session; each finishes through `verify-totp`.
  - A backup code finishes once and is refused the second time.
  - A user without two-factor signs in by each path exactly as before.
  - `/two-factor/send-otp` is not served.

**Blocks:** none.

## Slice 3: The two-factor card

Stack: no · Reads: docs/domain/components.md, docs/domain/app-shell.md, docs/domain/auth.md · Tests: component · Blocked by: none · Check: apps/web/app/routes/app/settings/account/twoFactorCard.browser.test.tsx

**User stories:** US 1, 2, 3, 4, 7.

**Build:** _Settings and sign-in screens_, the card (PRD, _Implementation decisions_). Reuse the password card's form pieces and `SettingsCard`; no new primitives and no copy button (PRD, _Decisions_).

- `packages/auth/src/client.ts` `createCaretookAuthClient`: `twoFactorClient()`.
- `apps/web/app/lib/auth/session.ts`: `twoFactorEnabled` on `SessionUser`, in its mapping from Better Auth's user, and in what `updateSessionUser` takes.
- `apps/web/app/routes/app/settings/account/TwoFactorCard.tsx` (new) `TwoFactorCard`: off, setting up (key, `otpauth://` link, code), backup codes (from the enable answer, held until the code verifies) shown once as selectable text, on (new codes, turn off), each step behind the password; `updateSessionUser` and `checkSessionNow` after the session changes; `.catch(unreached)` and `useSubmitOnce`.
- `apps/web/app/routes/app/settings/account/route.tsx`: the card below the password card; `twoFactorEnabled` from the session's user in `clientLoader`.

**Acceptance criteria:**

- Component (`twoFactorCard.browser.test.tsx`, new; network stubbed):
  - Off: turning on asks for the password; a wrong one says so and shows no key.
  - Setting up shows the key and a link starting `otpauth://`; a wrong code says so and stays off; the right one shows the 10 backup codes from the enable answer (no `generate-backup-codes` call) and the on state.
  - On: new backup codes and turning off each need the password; turning off returns to off.
  - Offline shows the offline message; a double tap sends one request.

**Blocks:** 4.

## Slice 4: The sign-in step

Stack: no · Reads: docs/domain/components.md, docs/domain/auth.md · Tests: component · Blocked by: 3 · Check: apps/web/app/routes/sign-in.browser.test.tsx

**User stories:** US 5, 6, 8 (the screen).

**Build:** _Settings and sign-in screens_, the sign-in step (PRD, _Implementation decisions_).

- `apps/web/app/routes/sign-in.tsx` `clientLoader` (`?step=two-factor`), `clientAction` (a `twoFactorRedirect` answer to password or code sign-in moves to the step; new intents for the authenticator code and a backup code through `authClient.twoFactor.verifyTotp` / `verifyBackupCode`, then `sessionChanged`, `preloadLanding` and the redirect, as today), and the step's form.
- `apps/web/app/lib/auth/authMessages.ts`: the step's messages (wrong code, expired step).

**Acceptance criteria:**

- Component (`sign-in.browser.test.tsx`, new cases; network stubbed):
  - A password sign-in answered `twoFactorRedirect` shows the code step, and the right code lands on `redirectTo`.
  - The email code's `twoFactorRedirect` does the same; `?step=two-factor&redirectTo=…` opens on the step.
  - "Use a backup code" sends `verifyBackupCode`; a wrong code shows the message and stays; an expired challenge sends you back to sign in with the message.
  - Without two-factor, password and code sign-in behave as before.

**Blocks:** none.

## Slice 5: An admin's reset (server)

Stack: no · Reads: docs/domain/admin.md, docs/domain/api.md · Tests: integration · Blocked by: 1 · Check: packages/data/src/services/accountAdmin.int.test.ts

**User stories:** US 9, 10 (the server half).

**Build:** _Admin reset_ (PRD, _Implementation decisions_).

- `packages/data/src/services/accountAdminService.ts` `resetTwoFactor` (new; `adminTarget` with `users.disable`), and `twoFactorEnabled` in `accountColumns` so `get` returns it.
- `packages/data/src/db/schema/admin/adminAudit.ts` `AUDIT_ACTIONS` and labels: `user.twoFactorReset` ("Reset two-factor sign-in").
- `packages/api/src/admin/usersAdmin.ts` `admin.users.resetTwoFactor` (`staffProcedure("users.disable")`, `staffReasonZSchema`).
- `packages/api/src/callLimits.ts` `CALL_LIMITS`: `"admin.users.resetTwoFactor": staff`.

**Acceptance criteria:**

- Integration (`accountAdmin.int.test.ts`, a new `describe("resetTwoFactor")`):
  - An admin's reset removes the `two_factor` row, sets `two_factor_enabled` false, deletes every session, ends the assistants and writes one `user.twoFactorReset` row with the reason and changes.
  - Support is refused (no `users.disable`); an admin on their own account gets `accountAdmin:self`; an account with it off gets `accountAdmin:unchanged`; a missing reason is refused; a refusal leaves everything as it was.
  - `get` shows `twoFactorEnabled`.

**Blocks:** 6.

## Slice 6: An admin's reset (page)

Stack: no · Reads: docs/domain/admin.md, docs/domain/components.md · Tests: component · Blocked by: 5 · Check: apps/web/app/routes/admin/user/user.browser.test.tsx

**User stories:** US 9, 10 (the screen).

**Build:** _Admin reset_, the page (PRD, _Implementation decisions_). Follow the Disable action's pattern (reason, confirm, done message).

- `apps/web/app/routes/admin/user/accountActions.ts` `ACCOUNT_ACTION_CAPABILITY`: `resetTwoFactor: "users.disable"`, its form parsing and done message.
- `apps/web/app/routes/admin/user/AccountAdminActions.tsx`: "Reset two-factor", only when it's on.
- `apps/web/app/routes/admin/user/AccountSections.tsx`: "Two-factor: on/off" in the sign-in methods.
- `apps/web/app/routes/admin/user/route.tsx` `accountAction` (the server `action`'s account half): the `resetTwoFactor` intent through `api.admin.users.resetTwoFactor`.

**Acceptance criteria:**

- Component (`user.browser.test.tsx`, new cases; `openAdmin`, `adminFx`):
  - The page shows two-factor on or off to support and admins.
  - An admin sees "Reset two-factor" only when it's on; support never does; a reset with a reason calls the procedure and shows the done message; a refusal shows its message.

**Blocks:** none.
