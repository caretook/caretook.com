# API: `packages/api` (oRPC)

- **Procedures:** `publicProcedure`, `authedProcedure`, `staffProcedure` and, **for every new manager action, `managerProcedure`** (`limitedManagerProcedure(name)`), with context `{ authUser?, getAuthUser?, clientIp? }`. `/rpc` passes a memoised lookup (`lazyAuthUser`) only authed and staff procedures resolve; a lookup error is a 500. In-process callers pass `authUser`. Procedures never read requests.
- **Required two-factor:** past `security.twoFactorRequiredFrom`, staff and manager procedures refuse an account that has it off (403 `twoFactor:required`; `ensureTwoFactor`, `asManager` for someone who may manage nothing yet). It asks about the account, whatever the group; in-process callers pass `groupRoles`.
- **Per-user and per-IP limits** (`limitedProcedure`, context `userLimits`, `ipLimits`, `resHeaders`; _Limits_). Past one: 429 `TOO_MANY_REQUESTS` with `retry-after`; the device keeps a 429'd upload queued.
- **Errors:** handlers call services and `unwrap()`. `toORPCError` maps an AppError's `statusCode` (400/401/403/404/409) to an oRPC code with `data: { code, issues? }`. Anything else is a generic 500, the `AppError` on the `ORPCError`'s `cause` (never sent).
- **Logging** (`logError(event, error, fields?)` from `@caretook/data`, server only; in apps/web through `~/.server/data` or `~/.server/api`): server logs carry an error's code (an `AppError`'s, else class and constant code), stack frames (all or none, no message), and only `procedure`, `actorId`, `groupId`, `recordId`, `notification`, `attempts`. Never messages, `meta`, `issues`, bodies or values. `publicProcedure`'s first middleware (`logFailures`) logs every 5xx and throw once, `entry.server.tsx` (`.server/errorLog.ts`) a render's (a boundary's once the shell is ready) or loader's; 4xx aren't. Both count each 5xx, never holding the answer (`countServerError`; [notifications](notifications.md)). **Never `console.error(error)` in server code** (a build's prerender may).
- **DTOs:** `dto.ts` turns timestamps into ISO 8601. Inputs reuse the client-safe Zod schemas (`@caretook/data/schema`).
- **Public profiles only:** `careGroup.members` returns name, image and role, never email; nor may a new procedure.
- **`/mcp`** (`src/connectors/`) is JSON-RPC, not oRPC, behind its web route; `connector.*` is composed in `router.ts`. See [connectors](connectors.md).
- **HTTP:** `createRpcHandler({ prefix, allowedOrigins })`:
  - CSRF: `SimpleCsrfProtection` (`x-csrf-token`). A call naming its user (`context: { forUser }`, fixed at render) is a 401 under another's session; Better Auth's calls too ([auth](auth.md)).
  - CORS for `allowedOrigins()` only (`packages/auth/src/host.ts`, shared with Better Auth): `AUTH_TRUSTED_ORIGINS`, plus Capacitor's origins only with `NATIVE_APP_ORIGINS=1`.
  - `clientIp` is `host.ts` `clientIpOf(headers)`: the configured `CLIENT_IP_HEADER`'s first entry (`x-vercel-forwarded-for` on Vercel; a spoofed `x-forwarded-for` is ignored), else the first `x-forwarded-for` entry, then `x-real-ip`. Better Auth keys on the same header (`ipAddressHeaders`).
  - GET is refused.
- **Mounting:** apps/web mounts it at `/rpc/*` through `app/.server/api.ts`. The client (`app/lib/core/rpc.ts`) imports only the router's type.
- **Procedures** live in `packages/api/src/<area>/`; `router.ts` composes the area routers:
  - `me.get`, `updatePreferences`, `setName`, `twoFactor`; `account.export`, `deleteBlockers`, `delete` (the caller's own);
  - `careGroup.listMine`, `members` and `export` (one group; any member);
  - `careGroup.update` (the name; owners and admins), `careGroup.recipient` (the profile with the date of birth, which is also synced; any member) and `careGroup.updateRecipient` (owners, admins and caretakers; fields left out keep their value, and an empty preferred name clears it). A non-member gets a 404, a member without the role a 403 (`updated()` maps `baseModel:update:nothingUpdated`, which has no status code);
  - `invite.listForGroup`, `invite.createEmail`, `invite.resend`, `invite.revoke` (managers), the public `invite.preview`, `invite.signUp`, `invite.decline`, `undoDecline`; `invite.accept` (`packages/api/src/care-groups/invites.ts`);
  - `invite.listLinks`, `invite.createLink` (its token), `invite.copyLink`; `joinRequest.list`, `mine`, `approve`, `decline`, `withdraw` (`packages/api/src/care-groups/joinRequests.ts`; requesters' name and email: managers only);
  - `careGroup.create` (signed in: the group, its recipient and the creator as owner, one transaction); the public `accessCode.preview` and `accessCode.signUp`; `admin.accessCode.list|get|create|revoke` and `admin.careGroup.createWithOwnerInvite` behind `staffProcedure(capability)`; `admin.audit`, `admin.users`, `admin.groups`, `admin.settings` and the public `public.announcement` (see [admin](admin.md); `packages/api/src/care-groups/groups.ts`);
  - `careGroup.changeRole` and `careGroup.removeMember` (removing yourself is leaving), thin over `careGroupMemberService`, returning public profiles only. `removed()` maps `baseModel:remove:nothingRemoved` to a 403;
  - `timeline.list`, `create`, `update`, `remove` and `latestVitals`;
  - `calendars.settings.get|update`, `group.setDetailsAllowed`, `feed.create|rotate|revoke`, `google.status|disconnect` and `overrides.get|set` (`packages/api/src/calendars/`, over the calendar services; no token or feed secret beyond `feed`'s one-time URL; [calendars](calendars.md)); web-only routes `GET /api/calendar/:token.ics`, `/api/google/connect` and `/api/google/callback` (`feed.ts`, `googleRoutes.ts`; behind `.server/` doors) and `/api/reminders/unsubscribe/:token`;
  - `search.query` (`packages/api/src/search/search.ts`, over `searchService`; see _Search_);
  - `sync.upload` (per op `applied`, `rejected` or `failed`: [sync](sync.md));
  - `admin.suppressions.list` (`users.read`) and `admin.suppressions.clear` (`users.help`; see [admin](admin.md)).

- **Notes' and events' text:** `timelineEntryService.getById`/`list` (and so `timeline.list` and `timeline.update`) fill a note's or event's `body` from its document's **compacted** `text` (`withDocumentText`, one query in the actor's scope). No document or empty text → the stored body (null). Deleted entries never get their text. Pending updates are only in `noteDocumentService.currentText`.
- **Deploy environment** (hosting PRD):
  - `APP_ENV` (`staging` | `production`; unset in dev, tests and check builds) names the deploy target, since both run with `NODE_ENV=production`. Builds bake it in (`vite.config.ts` `envPrefix`), so prerendered pages read it at build time.
  - `checkDeployEnv(target, env, { scope })` (`apps/web/app/.server/deployEnv.ts`, pure, no imports) returns `{ variable, problem }[]`: required variables per target, `APP_URL` https on the target's host (`TARGET_HOSTS`), `BETTER_AUTH_URL === APP_URL`, `POWERSYNC_URL === VITE_POWERSYNC_URL`, Resend with a `mail.` sender, secret lengths, a pooled `DATABASE_URL` that isn't the migrations role, `CLIENT_IP_HEADER` (one header name, both targets), `NATIVE_APP_ORIGINS` unset or `1`, the allowlist set on staging and empty in production, and staging's `SEED_USER_PASSWORD` (`scope: "server"` skips it: only the Action holds it). `DEPLOY_ENV_VARIABLES` lists every name; `pnpm deploy:env <target>` prints names only and exits 1.
  - **The server refuses until it's right:** with `APP_ENV` set, or unset on Vercel (`VERCEL`), `deployEnvRefusal(request)` (entry.server's handlers, the `web` layout middleware) answers a generic 503 and logs the names once, never values. Prerenders are exempt (`IS_RR_BUILD_REQUEST` plus the `X-React-Router-Prerender` header); if an upgrade renames that, staging builds fail at prerender.
  - `pnpm deploy:smoke <target>` (`scripts/deploy/smoke-checks.mjs`, a pure `smoke()` over an injected fetch): `home` (200 with HSTS, CSP, X-Frame-Options), `jwks`, `rpc-unauthenticated` (401), `cron-locked` (401, both crons), `powersync` (`/probes/liveness`), `noindex` on staging. The deploy Action is in [`ops/runbook.md`](../../ops/runbook.md).
- 🟡 **Later, the split:** Vercel for request/response work; AWS for long-running work (AI jobs, a self-hosted sync service).

## Limits

From `CALL_LIMITS` (`callLimits.ts`). Tests fail on a call missing, unlimited or gone, or on `betterAuth.*` or HTTP entries drifting from the auth config, `routes.ts` or the BA pin. **New calls add one.** User · IP · other. BA: Better Auth's per-IP rule.

- `me` `account.deleteBlockers` `careGroup` `timeline` `joinRequest` `admin` `search` `connector` `calendars`, the rest of `invite`: 300/min · 6,000/min
- `account.export` `careGroup.export` (shared), `account.delete`, `problemReports.send`: 10/h · 6,000/min; `demo.joinWaitlist`: 5/h · 6,000/min
- `invite.createEmail` `resend` (shared), `accept`: 30/h · 6,000/min; `sync.upload`: 600/min · 6,000/min
- `invite.preview` `decline` `undoDecline`, `accessCode`, `public.announcement`: · 120/min; `public.waitlist` `contact`: · 120/min, 10/min a form; `invite.signUp` `accessCode.signUp`: · 120/min, 10/h · 20/h a domain, 30/h a link
- `/api/auth/sign-in/magic-link`: · BA 5/min · 5/h an address (`magic-link/verify`: BA 5/min); `sign-in/email-otp`: · BA 3/min · 10/h an address
- `request-password-reset`, `send-verification-email`: · BA 3/min · 5/h an address; `sign-in/email`, `change-email`: · BA 3/10 s · its email's 5/h an address
- `sign-in/social`, `sign-up/email`, `change-password`: · BA 3/10 s
- `two-factor/*` (`send-otp`, `verify-otp` off): · BA 3/10 s
- `oauth2/register`: · 600/min, BA 5/min; `authorize` `token` `introspect` `revoke`: · BA 30, 20, 100, 30/min
- other `/api/auth/*`: · BA 100/10 s (`verify-email`: · 5/h an address); any request with a session: · · 300/min a session
- `/mcp`: · 600/min · 60/min a grant; `/api/calendar/:file`: · 60/min · 30/min a token; `/api/google/connect` `callback`, `/connect`: 300/min · 6,000/min; `/admin/*`: its procedures' 300/min
- `/api/cron/*`: `CRON_SECRET`; `/api/waitlist/demo`: `DEMO_WAITLIST_SECRET`; `/api/webhooks/resend`: Svix's signature
- None: `/api/reminders/unsubscribe/:token` (signed token), `/accounts/:slug/logo` (two reads by slug, cached a day), `/.well-known/*` (static), `/dev/*` (404)
