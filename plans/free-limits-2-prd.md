# PRD: Free plan sign-up limits (free-limits-2)

Backlog: B-1013. Follows [free-limits](free-limits-prd.md) (the per-account cap on starting care groups) and account-security (the limiter, `clientIpKey`, link sign-up's per-IP and per-link limits).

## Decisions

| Decision                                                                                                                                                                                                                                              | Why                                                                                                                                                                                                                   | Source                                                        | Cost to change later                                     |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- | -------------------------------------------------------- |
| One account per inbox: a generated `user.email_key` column with a unique index; a sign-up whose key has an account gets that kind's existing-account answer                                                                                           | the item: "limit account creation per address", "normalize email aliases"; an alias reaches the same inbox, so a second account on it is only a way past the free limits; a unique index covers every insert path     | assumed                                                       | medium: adds a migration (a unique index)                |
| No device limit: sign-ups are limited per inbox, per email domain and per IP only                                                                                                                                                                     | a browser-kept id is reset by clearing site data; anything stronger is a tracking identifier (_Compliance_)                                                                                                           | asked (a484): as recommended, defaulted on silence            | low: a later slice adds one                              |
| The key: trimmed and lower-cased; a `+tag` dropped from the local part on every domain; for Gmail (`gmail.com`, `googlemail.com` read as `gmail.com`) dots dropped too                                                                                | the item names plus-addressing and Gmail dots; `+` is a tag on nearly every provider                                                                                                                                  | assumed                                                       | medium: the generated column's expression is a migration |
| The stored `email` stays as typed; sign-in, reset and verification keep using it                                                                                                                                                                      | the key only decides "is this inbox taken"; nothing a member sees changes                                                                                                                                             | assumed                                                       | low                                                      |
| Email invites match by key: an invite to `pat+care@gmail.com` is accepted by the account `pat@gmail.com`, and its sign-up answers `ticket:accountExists`                                                                                              | the same inbox is the same person; otherwise the person could neither sign up nor accept; accepting still needs the invite's token, mailed to the invited address, so where `+` isn't a tag nobody gains a new way in | assumed                                                       | low: one pure function                                   |
| Per IP: one `signUpIp` limit, 10 an hour, on every ticket kind (email invite, link, access code); it replaces link sign-up's `linkSignUpIp` (same count)                                                                                              | a household on one network, with room for typos, as account-security chose for links                                                                                                                                  | assumed                                                       | low: a constant                                          |
| Per domain: `signUpDomain`, 20 an hour per email domain, except a fixed list of large public mail providers (`PUBLIC_MAIL_DOMAINS`)                                                                                                                   | closes the catch-all hole (`anything@my-domain.example`) the key can't; big providers' inboxes are already one each                                                                                                   | assumed                                                       | low: a constant and a list                               |
| Windows stay at most an hour (the limiter's `RATE_LIMIT_LONGEST_WINDOW_MS`); no daily window                                                                                                                                                          | no client IP kept past an hour; the alias key is the lasting limit                                                                                                                                                    | assumed                                                       | low                                                      |
| Past a sign-up limit the answer is a used-up ticket's: `ticket:invalid` for invites and links, `accessCodeService:unusable` for a code                                                                                                                | the rule `limits.ts` states for every limit: past it, the answer is one a used-up ticket gets                                                                                                                         | assumed                                                       | low                                                      |
| Every attempt counts (before the account lookup), an address with an account too                                                                                                                                                                      | answers stay alike, so a limit reveals no account                                                                                                                                                                     | assumed                                                       | low                                                      |
| No data change for existing rows: the migration adds the column and the index alone; before the topic lands in `dev`, a read-only count of shared keys among staging's kept accounts must be 0, and any collision is a `--waits` question to the user | production has no data, but Reset staging keeps real (non-`@example.com`) sign-ins, so two aliases there would fail the index on the staging deploy                                                                   | preference (no data migration), plus a gate the skeptic added | none while the count is 0                                |

**Skeptic changes** (s125 send-back, s126 go): the staging gate on the unique index (s125); the `invites` browser check clears its domain-limit hits (s126), so slice 3's Build names 5 files: the fifth is one cleanup line in a check, not worth a slice of its own (check-plan's flag, declined).

## Problem

The free plan caps each account at a few care groups it starts (free-limits). Nothing stops one person from making more accounts to get past it: through an invite link they share, or a multi-use access code, they can sign up `pat+1@gmail.com`, `p.at@gmail.com` and so on, all landing in one inbox, or any number of addresses on a catch-all domain, from one network.

## Solution

An inbox has one account: Gmail's dotted and `googlemail.com` forms and `+tag` aliases count as the address they deliver to, and signing up with one answers as an existing account does. Sign-up through any invitation is also limited per network (IP) and per email domain (big public providers aside), within an hour. Past a limit, sign-up answers as a used-up invitation does, so the limits never reveal who has an account.

## User stories

1. As Caretook, I want one account per inbox, so that aliases of one address can't each claim the free plan's groups.
2. As a person signing up with an alias of the address I already use, I want the same answer as for my own address (sign in instead), so that I use the account I have.
3. As a person invited by email at an alias of my account's address, I want to accept the invite with my existing account, so that the alias doesn't lock me out.
4. As Caretook, I want sign-ups through any invitation limited per network within an hour, so that one person can't script many accounts from one place.
5. As Caretook, I want sign-ups limited per email domain within an hour (big public providers aside), so that a catch-all domain can't mint accounts without end.
6. As a person signing up, I want a limit to answer as a used-up invitation does, so that nobody learns from it whether an address has an account.

## Implementation decisions

### The inbox key (`emailKey`, new, client-safe)

- `emailKey(email)`: pure, in the schema's auth folder beside the user table, exported from `@caretook/data/schema`. Trim and lower-case; split at the last `@`; drop everything from the first `+` in the local part; `googlemail.com` becomes `gmail.com`; for `gmail.com` drop the local part's dots. An address with no `@` keys as itself, lower-cased.
- `emailDomain(email)`: the key's domain part (for the per-domain limit).
- The same rules in SQL as the generated column's expression (`lower`, `btrim`, `split_part`, `regexp_replace`: all immutable), so the database and the code agree; a test pins the two together on a table of cases.
- `emailMatches(invite, user)` compares keys instead of trimmed lower-case addresses (the web's invite page and `careGroupInviteService.accept` use it).

### Schema

- **Adds a migration:** `user.email_key` text, `GENERATED ALWAYS AS (<the expression>) STORED`, not null, with a unique index. The column is never written by code (Drizzle's `generatedAlwaysAs`), never synced (the sync config names its `user` columns), not in `PUBLIC_PROFILE_FIELDS`. `email` keeps its own unique constraint.

### Sign-up (`signUpWithTicket`, in auth)

- **The lookup:** every "has this address an account" check in both paths (invite and link, access code), and the race fallback after a failed insert, looks up by `email_key = emailKey(address)`. The unique index decides a race between two aliases at once, and the fallback answers as an existing account.
- **The limits** (`signUpRefusal(ticketKind, address, opts)`, one function for every kind, after the ticket and password checks and before the hash and lookup): `signUpIp` on `clientIpKey(clientIp, "auth.signUp")` (no client IP in production: refused), then `signUpDomain` on `emailDomain(address)` unless it is in `PUBLIC_MAIL_DOMAINS`, then a link's `linkSignUpLink` as today. Refused: `ticket:invalid` for an invite or link, `accessCodeService:unusable` (state `usedUp`) for a code.
- `AUTH_LIMITS`: `linkSignUpIp` becomes `signUpIp` (10 an hour); `signUpDomain` (20 an hour) is new. `PUBLIC_MAIL_DOMAINS` (gmail.com, outlook.com, hotmail.com, live.com, msn.com, yahoo.com, icloud.com, me.com, mac.com, aol.com, proton.me, protonmail.com, gmx.com, fastmail.com) sits beside them.

### API

- `accessCode.signUp` passes `context.clientIp`, as `invite.signUp` does.
- The limits manifest (`CALL_LIMITS`): `invite.signUp` lists `auth.signUpIp`, `auth.signUpDomain`, `auth.linkSignUpLink`; `accessCode.signUp` lists `auth.signUpIp`, `auth.signUpDomain`. `LimitPer` gains `domain`. [api](../docs/domain/api.md)'s _Limits_ list follows.

## Testing decisions

- **Integration** (`packages/data`, a new `emailKey.int.test.ts`): `emailKey` against the generated column on one table of cases (Gmail dots, `googlemail.com`, `+tag` on Gmail and on another domain, case and spaces, no `@`); a second account on an alias refused by the unique index; `emailMatches` by key.
- **Integration** (`packages/auth`, `auth.int.test.ts`, the existing _link sign-up_ describe and a new one beside it, with `createAuthLimits({ enabled: true, limits })` as today): alias sign-ups answer as existing accounts on each kind and create nothing; an email invite to an alias is accepted by the account; per-IP across kinds; per-domain with a public provider exempt; each refusal's answer.
- No component test: no screen changes (the screens already show these answers). No new end-to-end step; the `invites` check (limits on in check builds) clears its own `signUpDomain` hits so repeated runs pass.
- All test data fictional (`@example.com`, and `@gmail.com` local parts made up, never real people).

## Out of scope

- A device limit (see _Decisions_).
- Mapping sign-in, reset or verification from an alias to the account (the stored address is used as typed).
- Daily or longer windows.
- Limits on staff-made accounts (`createWithOwnerInvite`), which go through an email invite and so get the key and the limits anyway.
- Disposable-domain blocklists.

## Notes

- **The staging gate:** staging's Reset keeps real sign-ins (ops runbook, _Reset staging_), so before the last wave lands in `dev` the orchestrator gets a read-only count of keys shared by two or more staging users (the query in the plan's _How to run this plan_; through `pnpm db:access` or, without access, as a `--waits` question asking the user to run it). It returns a count only, no addresses. 0: noted in the plan's _Status_; above 0: a `--waits` question (which account keeps the inbox), and nothing lands before the answer.
- Email changes: Better Auth's `/email-otp/change-email` and `/update-user` are disabled, so sign-up is the only path that writes `email`; a unique-key error elsewhere stays a database error.
- The seeds: no two seed users may share a key (the migration's index would fail `pnpm datastore:reset`); slice 1 checks them.
- At landing, the key and the sign-up limits go into [auth](../docs/domain/auth.md) (_Sign-up only with a ticket_, _Our own limiter_).
