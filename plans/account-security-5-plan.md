# Plan: Change your email (account-security-5)

> Source PRD: [`plans/account-security-5-prd.md`](account-security-5-prd.md). User-story numbers (US) refer to it. Backlog item B-1142.

## Status

_From the user:_ (none yet)

**Landing mode:** run everything through (every ready slice, each green wave landed, cleaned up; only real questions asked).

**Models:** every slice on opus (none is marked sonnet).

**Don't land before slices 2 and 3 are merged:** the Email card's save fails until slice 2 enables `/change-email`, and slice 2 without 3 answers a taken address with a 500. So all three waves land as one.

**On landing:** SendMessage prd-fixes-bug's orchestrator (ListAgents): its B-1222 (verification link with two-factor on skips the code step) waits for `verify-email/route.tsx`.

**Where it stands:** all five slices landed as one wave (2026-11-30, PR #494). CI components on 66eeca757: flake (`device.browser.test.tsx`, untouched here). Browser checks layout-offline, sign-in, first-sync, session-end, invites passed. Codex was out of credits (`--no-review`). Follow-ups: B-1222 (fixes-bug), B-1224 (fixes-nit). After the land: message prd-fixes-bug, file the report, `risa rm account-security-5`.

| Slice | Wave | State  | Merge into `prd/account-security-5` (slice commits) |
| ----- | ---- | ------ | --------------------------------------------------- |
| 1     | 1    | merged | cc2f67f24 (5c80dfb4a)                               |
| 4     | 1    | merged | 0d6e67b20 (cef70013c)                               |
| 5     | 1    | merged | 6b23d7bb9 (38288a882)                               |
| 2     | 2    | merged | 0aa416ec9 (2c6fe8037)                               |
| 3     | 3    | merged | d5ffe697b (5e91fb7d0)                               |

## Architectural decisions

- **Only the second click changes the address:** the current inbox approves, the new inbox confirms (Better Auth's two-step flow, `updateEmailWithoutVerification` off).
- **No answer says whether an address has an account:** every check that could tell runs after the session is known, in the background, or as an expired link.
- **Runs after `account-security-4`** (two-factor): its gate is on `/verify-email`, and slice 3 proves the confirm step isn't taken for a sign-in.
- **No migration, no new dependency.** All test data is fictional (`@example.com`).
- **Loops don't edit docs** except the api doc's _Limits_ lines for `/change-email` and `/verify-email` (slice 2). At landing the orchestrator folds the rest into [auth](../docs/domain/auth.md) (the change flow, the two checks, the gate's skip), [notifications](../docs/domain/notifications.md) (the two emails) and [app-shell](../docs/domain/app-shell.md) (the Email card).

## How to run this plan

- **Wave 1:** slice 1 (the two emails), slice 4 (the Email card, against a stubbed `authClient`) and slice 5 (the `/verify-email` results), independent. Slice 1 owns `packages/notifications/`; slice 4 owns `routes/app/settings/account/`; slice 5 owns `routes/account/verify-email/` and `authMessages.ts`.
- **Wave 2:** slice 2 (sending; after 1). It owns `packages/auth/src/emails.ts`, `callLimits.ts` and creates `packages/auth/src/emailChange.ts`.
- **Wave 3:** slice 3 (the confirm step's checks and the two-factor gate; after 2, which it shares `auth.ts` and `emailChange.ts` with).
- **Other topics:** `account-security-4` runs first (the row's `After`). `push-notifications` (held) lists `packages/notifications/`, and `data-rights-2` (held) lists `routes/app/settings/account/`: whichever runs second waits.
- **Gates:** each slice hands off on `pnpm prd check --quick "slice hand-off"`. No browser check (PRD, _Testing decisions_).

**Hot files:** `packages/notifications/src/registry.ts`, `packages/notifications/src/outbox.ts`, `packages/notifications/src/templates/`, `packages/auth/src/auth.ts`, `packages/auth/src/emails.ts`, `packages/auth/src/emailChange.ts`, `packages/auth/src/twoFactorGate.ts`, `packages/api/src/callLimits.ts`, `apps/web/app/routes/app/settings/account/`, `apps/web/app/routes/account/verify-email/`, `apps/web/app/lib/auth/authMessages.ts`.

## Slice 1: The two emails

Stack: no · Reads: docs/domain/notifications.md · Tests: unit · Blocked by: none · Check: packages/notifications/src/notifications.test.ts

**User stories:** US 2, 3 (the emails).

**Build:** _Emails (`@caretook/notifications`)_ (PRD, _Implementation decisions_).

- `packages/notifications/src/templates/emailChange.tsx` (new) `approveEmailChange` and `confirmNewEmail`: `sensitive`, data as the PRD lists, links `/verify-email?token=…&change=approve|confirm` through `link`, the `verifyEmail` template's layout.
- `packages/notifications/src/registry.ts` `NOTIFICATIONS`: both appended at the end.
- `packages/notifications/src/outbox.ts` `SUPPRESSION_EXEMPT`: both appended.
- The registry test's samples: one for each (fictional addresses).

**Acceptance criteria:**

- Unit (`notifications.test.ts`): each renders its button link with its token and `change` param; the approval names the new address; both are in `SUPPRESSION_EXEMPT` and `sensitive`; a bad token or a non-email `newEmail` is refused before rendering.

**Blocks:** 2.

## Slice 2: Sending the approval and the confirm link

Stack: no · Reads: docs/domain/auth.md, docs/domain/api.md · Tests: integration · Blocked by: 1 · Check: packages/auth/src/changeEmail.int.test.ts

**User stories:** US 1, 2, 3, 6, 8.

**Build:** _Sending (`packages/auth`)_ (PRD, _Implementation decisions_).

- `packages/auth/src/emailChange.ts` (new) `changeTokenOf(token)`: the token's `email`, `updateTo`, `requestType` and `userId`, from the base64url payload (unverified, for routing only; Better Auth verifies), or null.
- `packages/auth/src/emails.ts` `sendChangeEmailConfirmation` (new): background, the current address's `verificationEmail` limit, the disabled check, and the alias check (another account whose `email_key` is `emailKey(newEmail)`; your own alias goes through), then `approveEmailChange`. `sendVerificationEmail`: a `change-email-verification` token queues `confirmNewEmail` instead of `verifyEmail`.
- `packages/auth/src/auth.ts` `createAuth`: `user.changeEmail: { enabled: true, sendChangeEmailConfirmation }`.
- `packages/api/src/callLimits.ts`: `/api/auth/change-email` as `email-sending` with `auth.session`, `auth.verificationEmail` and `betterAuth.signIn`; `/api/auth/verify-email` as `email-sending` with `auth.verificationEmail`; the api doc's _Limits_ lines to match.

**Acceptance criteria:**

- Integration (`changeEmail.int.test.ts`, new; prior art `changePassword.int.test.ts`): a signed-in change queues one `approveEmailChange` to the current address; an exact match and an alias of another account answer `{ status: true }` and queue nothing; the member's own alias (Gmail dots) queues the approval; with no session, a taken and a free address get the same 401; past the limit nothing is queued; approving queues one `confirmNewEmail` to the new address; confirming sets `user.email` to the new address.
- `callLimits.test.ts` passes with the two changed entries.

**Blocks:** 3.

## Slice 3: The confirm step's checks

Stack: no · Reads: docs/domain/auth.md · Tests: integration · Blocked by: 2 · Check: packages/auth/src/emailChangeVerify.int.test.ts

**User stories:** US 7, 9.

**Build:** _The confirm step (`packages/auth`)_ (PRD, _Implementation decisions_).

- `packages/auth/src/emailChange.ts` `refuseTakenAddress` (new): the before hook on `/verify-email` exactly; for a change token (either request type) whose `updateTo` key belongs to another account, the expired answer (`UNAUTHORIZED`, `TOKEN_EXPIRED`, or the `?error=` redirect with a `callbackURL`).
- `packages/auth/src/auth.ts` `beforeHooks`: calls it.
- `packages/auth/src/twoFactorGate.ts` (account-security-4's): skips a `/verify-email` whose token carries `updateTo` (no session is made there), if the test shows it misfires.

**Acceptance criteria:**

- Integration (`emailChangeVerify.int.test.ts`, new): an address taken exactly, and by alias, between the approval and the confirm answers as an expired token (not a 500) and leaves the address as it was; approving for a taken address queues nothing; a signed-in member with two-factor on confirms and keeps the same session id, with the new address on it.

**Blocks:** none.

## Slice 4: The Email card

Stack: no · Reads: docs/domain/components.md, docs/domain/app-shell.md · Tests: component · Blocked by: none · Check: apps/web/app/routes/app/settings/account/emailCard.browser.test.tsx

**User stories:** US 1.

**Build:** _The page (`apps/web`)_, its first point (PRD, _Implementation decisions_).

- `apps/web/app/routes/app/settings/account/EmailCard.tsx` (new) `EmailCard`: the current address, a new-address `Field`, the shared `SaveRow`; `authClient.changeEmail({ newEmail })`; the same address refused on the client; failures through `saveFailure`.
- `apps/web/app/routes/app/settings/account/route.tsx`: `EmailCard` in place of the read-only email; Sign out in its own card.

**Acceptance criteria:**

- Component (`emailCard.browser.test.tsx`, new; prior art `nameCard.browser.test.tsx`): saving calls `changeEmail` with the trimmed address and shows the check-your-inbox line; the current address is refused without a call; offline and rate-limited answers show the shared failure and keep the text.

**Blocks:** none.

## Slice 5: The link's results

Stack: no · Reads: docs/domain/auth.md, docs/domain/components.md · Tests: component · Blocked by: none · Check: apps/web/app/routes/account/verify-email/verifyEmail.browser.test.tsx

**User stories:** US 4, 5, 7.

**Build:** _The page (`apps/web`)_, its second point (PRD, _Implementation decisions_).

- `apps/web/app/routes/account/verify-email/route.tsx` `clientLoader` and the page: `change=approve|confirm` states; on confirm, `updateSessionUser({ email })` when the response's user is the cached one; an expired change link links back to account settings instead of offering a new link.
- `apps/web/app/lib/auth/authMessages.ts`: the approved, changed and change-expired lines.

**Acceptance criteria:**

- Component (`verifyEmail.browser.test.tsx`): an approval shows the "open the link at your new address" line; a confirm shows the changed line and updates the cached user's email; a confirm for another account's cached user leaves it; an expired change link shows the expired message and the settings link, with no "Send a new link"; a plain verification behaves as today.

**Blocks:** none.
