# Plan: Free plan sign-up limits (free-limits-2)

> Source PRD: [`plans/free-limits-2-prd.md`](free-limits-2-prd.md). User-story numbers (US) refer to it. Backlog item B-1013.

## Status

### From the user

- 2026-11-29, a507 answer (via the asks list): "Land wave 3 now. Holding it guards nothing: migration 0055 and its unique index have been in dev since wave 1 … The count moves to the staging promotion: it is filed in the backlog to run before the next candidate cut". Record: 'staging gate moved to the next staging promotion (backlog session, 2026-11-29)'.

### Orchestrator

- Landing mode: **run everything through** (run-through start by the dispatcher, 2026-11-29): start every ready slice, land each green wave, ask only real questions via `risa ask`.
- Models: slices 1–3 on **opus** (migration, auth logic, limits).
- 2026-11-29: wave boundary backlog check: nothing new for free-limits-2 (only B-1013). Wave 1 (slice 1) started: worktree `.loops/free-limits-2-1`, agent spawned on opus (first spawn had an empty prompt; stopped and respawned, worktree untouched).
- Slice 1 handed off (check green); merged f295c07cf. Migration 0055 (dev has 0054). Notes: unique index fails if staging holds two accounts per inbox (the plan's staging gate before wave 3 lands; consider for wave 1 too); non-ASCII lower() may differ JS vs SQL. B-1013 stays open until slice 3. Wave 1 CI: full tier green (run 46238473911, c6ad56b2). Sync: no merge needed. PR #395 open; Codex review and lean browser suite running (`caffeinate -i` was refused by the permission classifier; ran plain `risa browser --suite`). First suite run failed everywhere: serve DB lacked 0055 (needs `pnpm datastore:reset` after a migration merge); after reset 11/11 pass. Codex out of credits on PR #395: landing `--no-review`. First land refused (dev brake B-1103 live, unsynced): `risa sync --force` merged dev as 6b7f5e23a; components recheck green (run 46242002027).
- **Wave 1 landed** in dev through PR #395 (no Codex review: out of credits), dev at 7c86c6e; to-test `to-test/2026-11-29-0326-free-limits-2.md`. Slice 1 worktree removed. Inbox key folded into docs/domain/auth.md (trimmed to stay under budget).
- 2026-11-29 (new session): wave boundary backlog check: nothing new for free-limits-2. **Wave 2 (slice 2) started:** worktree `.loops/free-limits-2-2`, agent spawned on opus. After a merge with a migration, run `pnpm datastore:reset` before the browser suite. Staging gate still due before wave 3 lands.
- Slice 2 handed off (check green, f2814c3f9); merged 25a4ad93f. Note: an access-code sign-up by alias emails the account's stored address (answer names the typed alias). B-1013 stays open until slice 3. Wave 2 CI: integration green (run 46243269269); 4/4 changed browser checks pass. Codex out of credits on PR #399: `--no-review`. Land refused (dev brake B-1103, unsynced): `risa sync --force` → d86d26ec0; integration recheck green (run 46243924416).
- **Wave 2 landed** in dev through PR #399 (no Codex review: out of credits), dev at 0bf8fd3; to-test `to-test/2026-11-29-0348-free-limits-2.md`. Slice 2 worktree removed. Inbox lookup folded into docs/domain/auth.md (trimmed).
- 2026-11-29 (new session, after an interruption): no landing journal; git matches _Status_. Wave boundary backlog check: nothing new. **Wave 3 (slice 3) started:** worktree `.loops/free-limits-2-3`, agent spawned on opus.
- Staging gate: no staging credentials here (local env read refused); filed as `--waits` question a507 (skeptic s130 ask). Wave 3 lands nothing in dev before the answer.
- Slice 3 handed off (check green, bd0fdf112); merged 74cb6f83e. `invites` browser check: run 1 passed, run 2 (48 s later) hit `USER_LIMITS.default` 429s (per-user 300/min, from run 1's calls), not this slice's limits: rerun more than a minute apart. Docs at landing: api.md _Limits_ (invite.signUp 10/h IP, 20/h domain, 30/h link; accessCode.signUp 10/h IP, 20/h domain), auth.md link sign-up bullet covers every kind.
- Wave 3 CI: integration green (run 46245224635, c81e5822). Slice 3 worktree removed. Sync: no merge needed. Docs folded (auth.md, api.md). PR #402 open. Codex out of credits on PR #402: `--no-review`. Changed browser checks 4/4 pass (sign-in, first-sync, session-end, invites); invites passed again on the same database (twice in a row). Staging gate moved to the next staging promotion (backlog session, 2026-11-29); landing.
- Land refused (dev moved in branch files): `risa sync --force` → 2df16c23 (no new migrations); integration recheck green (run 46277503611).
- **Wave 3 (slice 3).** Before it lands in dev: the staging gate (_How to run this plan_). `risa anchors` warns slice 3 names 5 files (budget ~4); plan as is unless the planner splits it. Expect the dev brake B-1103 refusal at land: `risa sync --force`, recheck.

| Slice | Wave | State  | Merge into `prd/free-limits-2` (slice commits) |
| ----- | ---- | ------ | ---------------------------------------------- |
| 1     | 1    | landed | f295c07cf (69981c5e4, cac6c1fdc)               |
| 2     | 2    | landed | 25a4ad93f (f2814c3f9)                          |
| 3     | 3    | merged | 74cb6f83e (bd0fdf112)                          |

## Architectural decisions

- **One key, two places that agree:** `emailKey` (pure, client-safe) and the generated `user.email_key` column's SQL hold the same rules; slice 1's test pins them together. Nothing else normalizes aliases.
- **The database decides "taken":** a unique index on `email_key`; code looks up by the key and falls back on the index in a race.
- **One sign-up limit function for every ticket kind** (`signUpRefusal` in `tickets.ts`); past a limit, the answer is a used-up ticket's, as `limits.ts` states for every limit.
- **Adds one migration** (slice 1). Registries take additive edits at the end (`AUTH_LIMITS`, `CALL_LIMITS`, the schema export list).
- Stays clear of the running topics' hot files (fixes-bug, code-health-8, med-intervals).
- All test data is fictional (`@example.com`; any `@gmail.com` local part made up).

## How to run this plan

- One slice per wave, in order: 2 and 3 both change `packages/auth/src/tickets.ts` and share `auth.int.test.ts`, and 2 needs 1's column.
- **Hot files:** `packages/auth/src/tickets.ts`, `packages/auth/src/limits.ts`, `packages/data/src/db/schema/auth/`, `packages/data/src/db/schema/care-groups/inviteRules.ts`, `packages/data/src/db/migrations/`, `packages/api/src/callLimits.ts`, `packages/api/src/care-groups/groups.ts`.
- **Gate before the last wave lands in `dev`** (PRD _Notes_, _The staging gate_): a read-only count on staging, returning a number only:
  `SELECT count(*) FROM (SELECT email_key_of(email) FROM "user" GROUP BY 1 HAVING count(*) > 1) t;` with `email_key_of` replaced by slice 1's expression (`EMAIL_KEY_SQL` written out over `email`). 0: record "staging gate: 0 shared keys" under _Status_ and land. Above 0, or no way to run it: a `--waits` question; land nothing before the answer.
- At landing: the key and the limits into [auth](../docs/domain/auth.md); the manifest's two sign-up lines into [api](../docs/domain/api.md)'s _Limits_ list (from slice 3's `CALL_LIMITS`).

## Slice 1: The inbox key

Stack: no · Reads: docs/domain/data-layer.md, docs/domain/auth.md · Tests: integration · Blocked by: none · Check: packages/data/src/services/emailKey.int.test.ts

**User stories:** US 1, 3.

**Build:** _The inbox key (`emailKey`, new, client-safe)_ and _Schema_.

- `packages/data/src/db/schema/auth/emailKey.ts` (new): `emailKey`, `emailDomain`, and `EMAIL_KEY_SQL(column)` (the generated column's expression, built once here). Exported through the auth schema index; add both names to `SCHEMA_EXPORTS` in `schemaExports.test.ts` (a frozen list, one line each, not a test of its own).
- `packages/data/src/db/schema/auth/user.ts` `userSchema`: `emailKey` (`email_key`, text, not null, `generatedAlwaysAs(EMAIL_KEY_SQL(...))`), and a unique index `user_email_key_unique`. **Adds a migration** (`pnpm datastore:generate`; check the SQL says `GENERATED ALWAYS AS (…) STORED`).
- `packages/data/src/db/schema/care-groups/inviteRules.ts` `emailMatches`: compare `emailKey`s.
- Confirm `userInsertZSchema`, `userUpdateZSchema` and Better Auth's adapter never write `email_key` (a generated column refuses writes). Confirm no two seed users share a key, and the sync config's `user` stream still names its columns (no change expected).

**Acceptance criteria:**

- Integration (`emailKey.int.test.ts` (new)):
  - one table of cases, each checked as `emailKey(x)` equal to the column written for a user with email `x`: `Pat.Lee@Gmail.com`, `p.a.t.lee+care@googlemail.com` and `patlee@gmail.com` share a key; `sam+x@example.com` keys as `sam@example.com`; `s.am@example.com` keeps its dot; spaces and case; an address with no `@`;
  - creating a second user whose email is an alias of the first's is refused by the unique index;
  - `emailMatches`: an invite to an alias matches the account's address; a different inbox doesn't.
- `pnpm prd check --quick` green (`schemaExports.test.ts` with the two names).

**Blocks:** slice 2.

## Slice 2: Sign-up by inbox

Stack: no · Reads: docs/domain/auth.md, docs/domain/care-groups.md · Tests: integration · Blocked by: 1 · Check: packages/auth/src/auth.int.test.ts

**User stories:** US 1, 2, 3.

**Build:** _Sign-up (`signUpWithTicket`, in auth)_, its **The lookup** bullet.

- `packages/auth/src/tickets.ts` `signUpWithTicket` (invite and link): replace both `findUserByEmail(address)` checks with a lookup on `email_key = emailKey(address)` (`userModel.get` as the system, as the access-code path does). Answers unchanged: `ticket:accountExists` for an email invite, the new-account look-alike for a link.
- `signUpWithAccessCode`: the existing-account check and the race fallback look up by key; an alias gets the existing-account answer and email.
- The stored email stays as typed (the invite's for an email invite).

**Acceptance criteria:**

- Integration (`auth.int.test.ts`, a new describe "sign-up by inbox" beside _link sign-up_):
  - through a link, an alias of an existing account's address answers as a new account and creates nothing;
  - through an access code, an alias answers as a new account, creates no account or group, leaves the use count, and queues the existing-account email;
  - an email invite to an alias of an existing account answers `ticket:accountExists`; that account then accepts the invite (`careGroupInviteService.accept`);
  - two link sign-ups at once with two aliases of one new inbox: exactly one account.
- `pnpm prd check --quick` green.

**Blocks:** slice 3.

## Slice 3: Sign-up limits per IP and per domain, every ticket kind

Stack: yes · Reads: docs/domain/auth.md, docs/domain/api.md, docs/agents/loop.md · Tests: integration, e2e:invites · Blocked by: 2 · Check: packages/auth/src/auth.int.test.ts

**User stories:** US 4, 5, 6.

**Build:** _Sign-up (`signUpWithTicket`, in auth)_, its **The limits** bullet and the `AUTH_LIMITS` bullet; _API_.

- `packages/auth/src/limits.ts` `AUTH_LIMITS`: rename `linkSignUpIp` to `signUpIp` (10 an hour); add `signUpDomain` (20 an hour) at the end; `PUBLIC_MAIL_DOMAINS` (new, the PRD's list); update the header comment.
- `packages/auth/src/tickets.ts`: `linkSignUpRefusal` becomes `signUpRefusal(kind, address, opts)`, called on every kind before the hash; `signUpWithAccessCode` takes `opts` (`clientIp`, `limits`) as the invite path does. Refused: `ticket:invalid` (invite, link) or `accessCodeService:unusable` with `meta: { state: "usedUp" }` (code).
- `packages/api/src/care-groups/groups.ts` `accessCode.signUp`: pass `{ clientIp: context.clientIp }`.
- `packages/api/src/callLimits.ts`: `AUTH_LIMIT_PER` (`signUpIp: "ip"`, `signUpDomain: "domain"`), `LimitPer` gains `"domain"`; `invite.signUp` and `accessCode.signUp` list their limits (PRD _API_).

- `scripts/browser-checks/invites.spec.mjs` cleanup: also delete the `example.com` domain's `signUpDomain` hits (`rate_limit_hit` rows whose `key` is that limiter's key for `example.com`, as `postgresStore` writes it), so check builds (limits on) don't refuse its sign-ups after a few runs in an hour. Test data only; no product change.

**Acceptance criteria:**

- Integration (`auth.int.test.ts`; the _link sign-up_ per-IP test moves to the new limit name, plus a describe "sign-up limits (limits on, low counts)"):
  - past `signUpIp`, a second sign-up from one IP is refused on another kind (a link, then an access code, then an email invite), each with its used-up answer; another IP passes;
  - past `signUpDomain`, `@example.com` sign-ups are refused from fresh IPs; `@gmail.com` (in `PUBLIC_MAIL_DOMAINS`) aren't;
  - an address with an account counts as a new one does;
  - a refused access-code sign-up creates nothing and leaves the use count.
- The `invites` browser check passes twice in a row on one database (`pnpm prd browser --changed`).
- `callLimits.int.test.ts` passes unchanged (the manifest matches the router).
- `pnpm prd check --quick` green.

**Blocks:** none.
