# Runbook: hosting Caretook

How staging and production are set up, deployed, rotated and recovered. Written for whoever rebuilds or takes over the setup (the hosting PRD, in the inbox store). The register of where care data lives is [`data-copies.md`](data-copies.md); who may look at it, and how, is [`break-glass.md`](break-glass.md); what to do when someone asks for a deletion or a copy is [`data-requests.md`](data-requests.md); the way back from a database loss, rehearsed on staging, is [`restore-drill.md`](restore-drill.md). The iPhone's App Store page, every word and answer, is in [`app-store.md`](app-store.md).

- **No secret, password, connection string or real address goes in this folder.** Values are placeholders: `<…>`.
- Cells marked **to confirm** are checked during the [restore drill](restore-drill.md) and filled in here.
- Set up **staging first, then production**, following the same checklist. Everything is per environment unless it says otherwise.

## The shape of it

| Piece               | Staging                                  | Production                                     |
| ------------------- | ---------------------------------------- | ---------------------------------------------- |
| Branch that deploys | `staging`                                | `main`                                         |
| Web origin          | `https://staging.caretook.com`           | `https://caretook.com` (`www` redirects to it) |
| Vercel              | its own Pro project, functions in `cle1` | its own Pro project, `cle1`                    |
| Postgres            | its own Neon project, `aws-us-east-2`    | its own Neon project, `aws-us-east-2`          |
| Sync                | its own PowerSync Cloud instance (US)    | its own PowerSync Cloud instance (US)          |
| Email               | Resend, allowlisted recipients only      | Resend, everyone                               |
| GitHub environment  | `staging`                                | `production`                                   |
| Data                | fictional seed only                      | real users                                     |

The demo is a third environment (`demo`, below): its own database on staging's Neon server, Vercel project, PowerSync instance and GitHub environment.

- `APP_ENV` (`staging` | `production` | `demo`) names the target; all run with `NODE_ENV=production`. The deploy derives it from the branch; a push to `main` deploys `production`, then `demo`.
- **The demo** (`APP_ENV=demo`, `demo.caretook.com`; `deployEnv.ts`'s third target; [set up below](#the-demo)): staging's variables, with an **empty** `MAIL_ALLOWLIST` as production (only sign-in mail and the team's problem-report mail go out, [notifications](../docs/domain/notifications.md)) and `SEED_USER_PASSWORD` as staging (the demo seed needs it). `/` is the start page; it is noindex.
- **The app's deploy** (`.github/workflows/deploy.yml`, its steps in `deploy-environment.yml`, on a push to `staging` or `main`, unless it changes only `apps/docs/`, which [Vercel publishes by itself](#the-docs-site)): env check (`pnpm deploy:env`) → `vercel pull`, `vercel build` → migrate (`pnpm datastore:migrate`, as the migrations role) → roles (`pnpm db:roles`) → sync config (PowerSync CLI) → note the live deployment (`vercel inspect <APP_URL>`; inspect, promote and rollback pass `--scope "$VERCEL_ORG_ID"`; any failure but not-found, the first deploy, stops the run before deploying) → `vercel deploy --prebuilt --prod` → `vercel promote <that url>` (a 409 saying it is "already the current production deployment" passes: the deploy moved the domain itself) → smoke check (`pnpm deploy:smoke`) → on a failure after the deploy, `vercel rollback <the noted deployment>`. A failed step stops the run and the previous deploy stays live (after a failed promote or smoke, the rollback puts it back). One deploy per environment at a time; a newer push waits. **The demo follows production**: a push to `main` deploys it from the same commit once production's deploy is green, with no reset; a failed demo deploy shows the run as failed and leaves production as it is.
- **Manual Actions** (GitHub → Actions → Run workflow): `First account` (`first-account.yml`), `Grant staff` (`admin-grant.yml`), `Remove passkeys` (`remove-passkeys.yml`, [below](#a-staff-member-lost-their-passkey)), `Seed staging` (`seed-staging.yml`), `Reset staging or demo` (`reset-staging.yml`), `Database access` (`db-access.yml`), `Rotate JWT keys` (`rotate-jwks.yml`).
- **CI** (`.github/workflows/ci.yml`) runs only when requested: `risa ci run <tier>` pushes the commit to a `ci/<tier>/<name>` ref. No PR or push to `dev`, `staging` or `main` starts it. It reads no secrets, its env is fictional and generated per job, and its logs are public. Every whole run, from `static` up, has a `build` job (build budget, `build:native`, a grep of both built clients for `caretookSync`; then Jot's phrase rates when the diff can change them, which can't fail it; its env from `node scripts/ci/env.mjs build`), so each landing is measured; `full` adds no job of its own. The `components` tier adds nine Chromium shards (`components-1` to `-9`); `candidate` adds a `browser` job (35-minute limit, about 7 in practice): the Docker stack, then the served check build and `browser.sh --suite` in America/Los_Angeles, with its env from `node scripts/ci/env.mjs browser`. A narrowed run starts neither `build` nor `browser`, and a failure before its setup finishes reads as `infra`. Both lint jobs run with an 8 GB heap, since type-aware ESLint outgrew Node's default on the runner.
- **A run's verdict** has a kind, and `risa ci run --wait` exits by it: 0 green, 1 brake, 2 file, 3 flake, 4 infra, 5 unknown, 64 usage, 75 timeout. A failed test file reruns once in its job. A flake's GitHub run shows `success`, so read the verdict, not the colour.
  - `scripts/ci/brake-list.txt` (edited by hand; a line matching no test fails `lists.test.mjs`) names the tests whose failure is a brake, and with `check:<name>` a whole browser check (the five sync checks). Its flakes are filed and never quarantined.
  - **Browser checks** reach the verdict by name as `pass`, `flake`, `fail` or `not-run`. A failed check reruns once in the job, unless the runner already retried it; a pass on the rerun, or the runner's FLAKY, is a `flake`. Browser flakes are filed, never quarantined. A check the job never reached reads as `infra`. Blaming a browser failure needs a whole `candidate` run on dev.
  - **The `release` tier** adds two more browser suite jobs (`browser-2`, `browser-3`, each with its own 35-minute limit) and a second-zone run in America/New_York (`zone-browser`, `zone-components-1`, `zone-components-2`). A check failing in all three suites blocks, and failing in some is a flake. `SECOND_ZONE_MODE` in `scripts/ci/zones.mjs` is `report` (the default) or `block`. On `report`, zone failures can't fail the verdict, so **GitHub can show a release run red under a green verdict**. `risa ci zone-file [<branch>] [--run <id>]` files one `fixes-bug` item per test file, at most 10 a run, with the rest on B-372. A rerun of the same commit files nothing new.
  - **The main gate:** `risa ci release [--wait <min>] [--rerun]` runs or reads the `release` tier on the head of the open staging to main PR, writes the `release-gate` status from its verdict and files the zone failures. With no open PR it refuses. A newer commit needs a new run. **Agents write `release-gate` no other way**; `risa ci release-test <commit>` writes only `error`, only on a throwaway commit, and refuses anything on `staging` or `main`.
  - **Before the release that brings the mobile apps or scanning** (a scan switch in `flags.ts` on in production counts): B-4742 is answered by the user.
  - **The override (the user's, for an emergency):** `risa ci override <commit> --reason "…"` needs a real terminal, the typed short commit and the PR's head. It writes `release-gate` as passing with `OVERRIDE` in its description, comments on the PR and leaves a notice. The reason is public, so leave out health details and names. A later `ci release` on that commit replaces the override's status (B-722). It guards against accidents and isn't a security boundary.
  - `risa ci run candidate --force-flake <check>` proves the flake path: it forces one failure through a marker in a throwaway commit on its own ref. Its verdict never passes a gate and writes no status.
  - `scripts/ci/quarantine.txt` (`<file><TAB><full test name><TAB>B-n`) is skipped everywhere except a run's quarantine step, which can't fail the run. Closing an entry's item removes the entry.
  - `--files …` narrows a run: a throwaway commit adds `.ci-narrowed.json` on its own `ci/` ref, and its verdict never counts as the branch's.
  - An infra verdict is rerun once, and a rerun replaces the `verdict` artifact. A waiting whole-tier run writes the commit status `caretook-ci/<tier>`. `risa status` shows each branch's verdict, cached in the main checkout's `.loops/.ci-status/`.
  - `risa ci blame` compares a `file` or `brake` verdict with dev's tip and exits 0 all dev's, 2 some the branch's, 5 unknown (an infra, truncated or flaky dev result, a quarantined test that didn't pass on dev, or a named test in a file dev couldn't load stays unknown). `risa ci file` files flakes.
  - Filing keeps a `[ci-key <key>]` in the item's first note. `backlog ci-file` is one locked commit, never amended, pushed without force. A dev brake posts one notice, withdrawn by a later blame that passes its key. Done items' quarantine entries leave on any write and in `risa tidy`.
  - A dev commit changing only the brake list or the quarantine isn't drift and keeps a check pass; a branch changing only a list still needs a check.
- **CodeQL** (`.github/workflows/codeql.yml`; its alerts are under Security → Code scanning): JavaScript/TypeScript, the workflows and Java on every push to `staging` and `main`, on each release candidate and weekly, without a build. Swift, which needs a macOS build with the packages installed, only when `apps/web/ios`, the lockfile or the workflow changes (a candidate: from `staging`), and weekly. No pull request starts it: a candidate is scanned from its `ci/candidate/` push, and its results go to its PR into `staging`. `risa ci promote` doesn't wait for them, so a finding can arrive after the merge. [GitHub's default setup must stay off](#1-github).
- Vercel's own Git deploys are off (`apps/web/vercel.json`: `git.deploymentEnabled: false`). The app's deploy Action is the only way the app's code goes live. The help site is the exception: Vercel deploys it from Git, `staging` and `main` only ([The docs site](#the-docs-site)). There are no per-PR previews.
- Tool versions: the Vercel and PowerSync CLIs are pinned in `tools/deploy/package.json` (its own pnpm settings, `minimumReleaseAge` kept) and the deploy jobs install them from its lockfile. The Vercel CLI is a native binary, so its lockfile leaves out the JavaScript fallback (`pnpm-workspace.yaml` there) and GitHub's alerts can't see what the binary bundles: keep its pin current. Node comes from `.nvmrc`, pnpm from `package.json`'s `packageManager`.

## Secrets and variables

Every secret the workflows and `checkDeployEnv` (`apps/web/app/.server/deployEnv.ts`) name. Each app variable lives **twice**: in the GitHub environment (the deploy's env check reads it) and in the Vercel project's Production environment (the server reads it). Keep the two equal: the server checks itself on its first request and answers 503, logging the missing or wrong names (never values), until they are.

### GitHub environment secrets (both `staging` and `production`)

| Name                      | Where it comes from                                                                                                          | Also in Vercel |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------------- | -------------- |
| `APP_URL`                 | the origin: `https://staging.caretook.com` or `https://caretook.com` (https, no path, the target's host)                     | yes            |
| `BETTER_AUTH_SECRET`      | `openssl rand -base64 32` (at least 32 characters)                                                                           | yes            |
| `BETTER_AUTH_URL`         | the same value as `APP_URL`                                                                                                  | yes            |
| `DATABASE_URL`            | Neon's **pooled** URL (host ends in `-pooler`) as `caretook_app`, with `?sslmode=verify-full`                                | yes            |
| `POWERSYNC_URL`           | the PowerSync Cloud instance URL (https)                                                                                     | yes            |
| `VITE_POWERSYNC_URL`      | the same value as `POWERSYNC_URL`                                                                                            | yes            |
| `MAIL_SENDER`             | `resend`                                                                                                                     | yes            |
| `RESEND_API_KEY`          | Resend → API keys: a sending-only key restricted to this environment's domain                                                | yes            |
| `MAIL_FROM`               | e.g. `Caretook <no-reply@mail.caretook.com>`; the domain must start with `mail.`                                             | yes            |
| `SUPPORT_EMAIL`           | the team's real support inbox (not `@example.com`)                                                                           | yes            |
| `CRON_SECRET`             | `openssl rand -base64 32`; Vercel sends it as the crons' bearer                                                              | yes            |
| `HEALTH_SECRET`           | `openssl rand -base64 32` (32+ chars); `/api/cron/health`'s bearer, opens nothing else (also `production-watch`)             | yes            |
| `DEMO_WAITLIST_SECRET`    | `openssl rand -base64 32` (32+ chars); the bearer for `/api/waitlist/demo` and the one the demo sends; opens only that route | yes            |
| `INVITE_LINK_KEY`         | `openssl rand -base64 32`                                                                                                    | yes            |
| `GOOGLE_CLIENT_ID`        | optional until Google Calendar launches: Google Cloud → APIs & Services → Credentials → the OAuth client (step 5a)           | yes            |
| `GOOGLE_CLIENT_SECRET`    | the same OAuth client's secret                                                                                               | yes            |
| `GOOGLE_TOKEN_KEY`        | `openssl rand -base64 32`; seals Google refresh tokens. Connect is refused in production without it                          | yes            |
| `RESEND_WEBHOOK_SECRET`   | Resend → Webhooks → this environment's endpoint → signing secret (`whsec_…`)                                                 | yes            |
| `CLIENT_IP_HEADER`        | `x-vercel-forwarded-for`                                                                                                     | yes            |
| `NATIVE_APP_ORIGINS`      | **leave unset** until the native app ships; then `1`. Anything else fails the check.                                         | same           |
| `BETTER_AUTH_SECRETS`     | **unset** until the first rotation of `BETTER_AUTH_SECRET`; then `<version>:<secret>`, current first (see _Rotation_)        | same           |
| `BLOB_READ_WRITE_TOKEN`   | optional, all three or none: the private Blob store's token (see _Documents storage_)                                        | yes            |
| `FILES_KMS_KEY_ARN`       | the KMS master key's ARN (its region is in it; no `AWS_REGION`)                                                              | yes            |
| `FILES_AWS_ROLE_ARN`      | the AWS role Vercel signs in to with its OIDC token                                                                          | yes            |
| `MIGRATIONS_DATABASE_URL` | Neon's **direct** URL (no `-pooler`) as `caretook_migrations`, with `?sslmode=verify-full`. Only here, never in Vercel.      | **no**         |
| `VERCEL_TOKEN`            | Vercel → Account settings → Tokens, scoped to the team; CI only                                                              | no             |
| `POWERSYNC_ADMIN_TOKEN`   | PowerSync dashboard → personal access token; the Action passes it to the CLI as `PS_ADMIN_TOKEN`; CI only                    | no             |

Staging only:

| Name                 | Where it comes from                                                                                          | Also in Vercel |
| -------------------- | ------------------------------------------------------------------------------------------------------------ | -------------- |
| `MAIL_ALLOWLIST`     | comma-separated addresses or `@domain`s that staging may mail (the team's). Must be **empty** in production. | yes            |
| `SEED_USER_PASSWORD` | random, 16+ characters, set by [`staging.mjs rotate`](#agents-on-staging). The seed Action uses it.          | **no**         |

### GitHub environment variables (not secret)

| Name                    | Where it comes from                                                          |
| ----------------------- | ---------------------------------------------------------------------------- |
| `VERCEL_ORG_ID`         | the Vercel team id (`.vercel/project.json` after `vercel link`, or Settings) |
| `VERCEL_PROJECT_ID`     | this environment's Vercel project id                                         |
| `POWERSYNC_INSTANCE_ID` | this environment's PowerSync instance id (its dashboard URL)                 |
| `SUPPORT_PAYMENT_LINK`  | optional: the Stripe Payment Link ([below](#support-payments-stripe))        |

`SUPPORT_PAYMENT_LINK` lives only here, never in Vercel: the deploy Action passes it to the env check and to `vercel build`, and the pages read it at build.

### Vercel only

| Name                     | Value                                                                                                                                                                                                    |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `APP_ENV`                | `staging` or `production` (GitHub derives it from the branch, Vercel needs it set)                                                                                                                       |
| `DATABASE_MAX_POOL`      | optional, e.g. `5`: each function instance has its own pool (the default is 10)                                                                                                                          |
| `PUSH_VAPID_PUBLIC_KEY`  | optional, with the private key: staff notifications ([below](#staff-notifications)); plain                                                                                                               |
| `PUSH_VAPID_PRIVATE_KEY` | the pair's private key: mark it sensitive                                                                                                                                                                |
| `APNS_KEY_P8`            | optional, with `APNS_KEY_ID` and `APNS_TEAM_ID`: event reminders on iPhones; the APNs key file, base64; sensitive ([native apps](native-apps.md#hand-off-c-at-wave-2s-start-push-and-the-store-records)) |
| `APNS_KEY_ID`            | the APNs key's Key ID, plain                                                                                                                                                                             |
| `APNS_TEAM_ID`           | the Apple Developer team id, plain                                                                                                                                                                       |
| `FCM_SERVICE_ACCOUNT`    | optional: event reminders on Android phones; the Firebase service account's JSON key file, base64; sensitive                                                                                             |
| `ADMIN_PASSKEY_ONLY`     | **leave unset**, never on the demo; `1`: staff with a passkey sign in with nothing else ([when](#staff-sign-in-with-a-passkey-alone))                                                                    |
| `OPENAI_APPS_CHALLENGE`  | the code from OpenAI's plugin dashboard, not a secret: production only and only in Vercel, redeploy after setting it; unset, `/.well-known/openai-apps-challenge` answers 404                            |
| `APPLE_TEAM_ID`          | optional, also without `ANDROID_CERT_SHA256`: the Apple Developer team id, not a secret; serves `/.well-known/apple-app-site-association` ([native apps](native-apps.md))                                |
| `ANDROID_CERT_SHA256`    | optional: the Android signing keys' SHA-256 fingerprints, comma-separated, not secret; serves `/.well-known/assetlinks.json`                                                                             |

- **Build-time values must not be Vercel "sensitive" variables.** `vercel pull` leaves sensitive values empty, and the build reads `APP_ENV`, `APP_URL` and `VITE_POWERSYNC_URL` (prerendered pages and the client bundle). Mark the real secrets sensitive; leave those plain.
- Never set in Vercel: `FIRST_ACCOUNT_EMAIL` (GitHub only, set for the [first account](#7-first-deploy-staff-seed) and deleted after), `MIGRATIONS_DATABASE_URL`, `SEED_USER_PASSWORD`, `VERCEL_TOKEN`, `POWERSYNC_ADMIN_TOKEN`.

## Setup checklist (per environment)

### 1. GitHub

0. **The plan:** environments, environment secrets and rulesets need a **public** repository on GitHub Free, or GitHub Team for a private one. `caretook/caretook.com` is **public** (org on Free). So nothing secret is ever committed, and no workflow may run on `pull_request` or `pull_request_target` (forks could then reach the Actions); every workflow is `push` to `staging`/`main` (CI and candidate scans: to `ci/**`), a `schedule` or `workflow_dispatch`.
1. Make the repository visible to `gh` (`gh auth login`, `gh repo view` works). If it says "not found", the token lacks the org: `gh auth refresh -h github.com -s repo,admin:org`.
2. **Environments** (Settings → Environments): `staging` and `production`.
   - Deployment branches: `staging` only for `staging`, `main` only for `production` and [`demo`](#the-demo). This also limits the manual Actions to those branches' code.
   - `production` has the dev keeper as **required reviewer** (self-review allowed). Each workflow has one job in the environment, so it's one Approve per production deploy and per manual Action there. `staging` has none.
3. Every secret and variable in the tables above, in each environment.
4. **Ruleset** (Settings → Rules) `main and staging: PR only`, on `main` and `staging`: require a pull request (0 approvals: one maintainer can't approve their own PR), block force pushes, block deletion, no bypass. `staging` takes release candidates (`rc/*`, cut from `dev`), `main` takes PRs from `staging`; the ruleset doesn't check the source branch, so that and the local hooks (`.githooks/`) are the guard. **The user's step, once a real green `release-gate` exists on a staging to main PR:** add `release-gate` as a required status check on `main` (from any source), with "require branches to be up to date" **off**, because `main` holds merge commits `staging` lacks. Until then the check is visible but not enforced. No tool edits a ruleset.
   4b. **Ruleset** `dev: no force push`, on `dev`: block force pushes and deletion, no bypass, **no** PR requirement (landings and tooling commits are pushed straight to `dev`). The user's manual step.
   4c. **Codex** (ChatGPT's GitHub connector, bot `chatgpt-codex-connector`) auto-reviews every PR into `dev` and each push to it; `risa review` reads its verdict, and AGENTS.md's _Review guidelines_ steer it.
5. Actions settings: default workflow permissions read-only; artifact and log retention 7 days; fork PR workflows need approval for all outside contributors.
   - **Run logs are public** (public repo) for those 7 days. Secrets are masked, but a manual Action's inputs print: never put health details or anyone else's address in one, and delete a run that shows a staff email (`gh run delete <id>`) until B-183 masks the inputs.
   - **CodeQL** (Settings → Advanced Security → Code scanning): GitHub's **default setup stays off**, since `codeql.yml` does the scanning and GitHub refuses a workflow's uploads while default setup is on. **The switch, once** (the user's step, B-3205): before the first candidate that holds `codeql.yml` is cut (its scan uploads too), turn it off with `gh api -X PATCH repos/caretook/caretook.com/code-scanning/default-setup -f state=not-configured`; once merged, check that the CodeQL run on `staging` is green in all four languages (`gh run list --workflow codeql.yml`; if it ran too early, `gh workflow run codeql.yml --ref staging`).
6. Org security: **require two-factor** for members (Settings → Authentication security; the web UI only, the API ignores it).

### 2. Neon (Postgres)

0. **A Neon-managed org, not a Vercel-managed one.** An org made through Vercel's Neon integration can only create projects from Vercel, which connects them to Vercel projects and injects the owner's `DATABASE_URL`, `POSTGRES_URL`, `PG*` vars there, and puts the contract through Vercel. Caretook's Neon org is a direct Neon account (console.neon.tech, billed by Neon); never connect Neon to the Vercel projects through the integration.
1. A project per environment in **AWS us-east-2**, Postgres at the same major version as local development (18, which Neon offers). Plan: the one that gives the restore window and compliance features below (**to confirm**).
2. **Logical replication on** (Project settings → Logical replication). It restarts the compute and can't be turned off.
3. **The migrations role**: create `caretook_migrations` in Neon's console (console-made roles get Neon's `neon_superuser` membership, which gives `CREATEROLE` and the right to make `REPLICATION` roles; **to confirm** on the plan). Create the database (e.g. `caretook`) **owned by `caretook_migrations`**, so it owns the tables it creates and the default privileges for the app role apply.
   - On Neon's create-project screen keep the default database name (it belongs to `neondb_owner`) and leave every other service off (object storage, functions, AI gateway, realtime, Neon's Better Auth): only Postgres. Create `caretook` afterwards, owned by `caretook_migrations`.
   - Don't create `caretook_app` or `caretook_replication` in the console: `pnpm db:roles` creates them with SQL, without `neon_superuser` and without passwords.
4. **The other two roles (bootstrap, once):** the deploy runs `db:roles` after every migration, but the first deploy needs the roles to exist with passwords first. From a laptop, once per environment, with the migrations role's **direct** URL:

   ```sh
   cd <repo or worktree> && nvm use
   read -rs 'MIGRATIONS_DATABASE_URL?Direct URL: ' && export MIGRATIONS_DATABASE_URL   # zsh; bash: read -rsp
   export APP_ENV=<staging|production>
   pnpm datastore:migrate
   pnpm db:roles

   read -rs 'APP_PW?caretook_app password: ' && echo && export APP_PW
   read -rs 'REPL_PW?caretook_replication password: ' && echo && export REPL_PW
   psql "$MIGRATIONS_DATABASE_URL&sslrootcert=system" <<'SQL'
   \getenv app_pw APP_PW
   \getenv repl_pw REPL_PW
   ALTER ROLE caretook_app PASSWORD :'app_pw';
   ALTER ROLE caretook_replication PASSWORD :'repl_pw';
   SQL
   unset APP_PW REPL_PW MIGRATIONS_DATABASE_URL
   ```

   - The direct URL with `?sslmode=verify-full` (nothing else after `?`); `psql` also needs `sslrootcert=system` to trust the system CAs.
   - **Neon rejects `\password`** ("Neon only supports being given plaintext passwords"): it checks strength (about 60 bits; 32 random characters), so it takes the plaintext over TLS. `read -s` and `\getenv` keep it out of shell history, `~/.psql_history`, the process list and Neon's SQL editor. Store both in the password manager.
   - This first migrate marks the database as `APP_ENV`'s environment (below, _The environment marker_).
   - Then **reset `caretook_migrations`' password** in Neon's console and put the new direct URL in `MIGRATIONS_DATABASE_URL` (GitHub). From now on only the Action holds it.

5. **URLs:** the pooled one (`-pooler` host) as `caretook_app` → `DATABASE_URL`; the direct one as `caretook_migrations` → `MIGRATIONS_DATABASE_URL`; the direct one as `caretook_replication` → PowerSync (step 3). All with `sslmode=verify-full`.
6. **Restore window** (Neon's history retention, which is PITR): production at least 7 days; staging the plan minimum. The plans' limits are in `data-copies.md`: record the value we set there.
7. **Compute:** turn **scale to zero off for production**. The pool waits 10 s for a connection (`DATABASE_CONNECT_TIMEOUT_MS`, default 10000, `packages/data/src/config.ts`; B-342), which covers most wakes from suspend. Watch for connection timeouts after quiet periods on staging.
8. **Logs and audit:** pgaudit, or Neon's own records, if the plan offers it (**to confirm**). Write in `data-copies.md` exactly what is recorded and for how long, so the legal pages promise only that. Don't create production branches except for a restore: a branch is a full copy.
9. **Console access:** only the named people (`break-glass.md`), with two-factor sign-in. The SQL editor is not a way to read care data.

### 3. PowerSync Cloud

1. An instance per environment in the **US region** (us-east-1, the closest Cloud offers). Ask PowerSync:
   - whether Cloud can run in **us-east-2**, beside the database;
   - whether Cloud's first snapshot of a table runs `SELECT *` as the self-hosted service does (it's why the replication role reads `note_document`, `timeline_entry`, `recipient_document_text`, `care_recipient` and `care_recipient_details` whole: `REPLICATION_WHOLE_TABLES`);
   - whether Cloud serves `/probes/liveness` (the smoke check's `powersync` step uses it);
   - where bucket storage lives, how it's encrypted, how long it keeps removed rows, and the breach-notification terms (for `data-copies.md`).
2. **Create and deploy the instance once in the dashboard** before the first Action run; the Action only pushes sync configs to an instance that exists. `powersync/service.production.example.yaml` is the reference for every setting:
   - Database connection: the **direct** Neon host, the database, `caretook_replication` and its password, SSL mode **verify-full**. The publication is `powersync`, kept by `db:roles`.
   - Client auth: JWKS URI `<APP_URL>/api/auth/jwks`; audience = the instance's own URL (the value of `POWERSYNC_URL`). Development tokens off. PowerSync fetches the keys on its first request, so this can be set before the app is up.
   - A first sync config: paste `powersync/sync-config.yaml` (the Action replaces it on every deploy).
3. `POWERSYNC_INSTANCE_ID` (variable) and the personal access token `POWERSYNC_ADMIN_TOKEN` (secret) into the GitHub environment. The CLI needs only the instance id (`deploy sync-config --dry-run --instance-id <id>` with `PS_ADMIN_TOKEN` set checks the token without deploying).
4. Dashboard access: only the named people, with two-factor sign-in. The dashboard can show synced data.

### 4. Vercel (Pro)

1. **A project per environment** (e.g. `caretook-staging`, `caretook-production`) on the team, linked to the repository.
   - Root Directory `apps/web`; framework React Router; Node 24. Confirmed on staging: `vercel build` from the repo root follows the Root Directory, and installs with the workflow's pnpm 12.21.0 (its "Using pnpm@10.x based on project creation date" line is only detection; the install runs on the `pnpm` on `PATH`).
   - Functions run in `cle1` (`vercel.json` `regions`, Pro).
   - Auto-deploy is off through `vercel.json`; also leave "Ignored build step" alone, since the Action builds itself.
2. **Env vars** in each project's Production environment: the "Also in Vercel" rows above, plus `APP_ENV`.
3. **Domains:**
   - production: `caretook.com`, and `www.caretook.com` redirecting (308) to it;
   - staging: `staging.caretook.com`. Its noindex comes from `APP_ENV=staging` (robots.txt and the page meta) and `vercel.json`'s `X-Robots-Tag` on that host.
4. **Off:** Web Analytics, Speed Insights and log drains (no analytics that can see health data). Don't buy longer log retention (Observability Plus). The runtime log retention is in `data-copies.md`.
5. **Cron:** `vercel.json` runs `/api/cron/outbox` (email) and `/api/cron/calendar` (the calendar steps in order: reminders, dose pings, Google push, Google pull, Google cleanup, staff notifications, series top-up) every minute, and `/api/cron/files` (the documents purge, see _Documents storage_) daily at 04:17 UTC; Vercel sends `CRON_SECRET` as the bearer. Crons run on production deployments only, which is what both projects deploy.
6. **Headers:** confirmed on staging: on a function's response the function's own header wins (one `Content-Security-Policy`, the full nonce policy; `/app`, `/sign-in`); prerendered and static files (`/`, `/features/`) get `vercel.json`'s short policy plus the page's `<meta>` CSP. Both match `docs/domain/security-headers.md`.
7. `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID` and `VERCEL_TOKEN` into the GitHub environment.

### 5. Resend

1. **Separate settings per environment.** Prefer a separate Resend team (or account) for staging: webhooks belong to the account, so a shared account would send production's bounces, with real addresses, to staging's endpoint (**to confirm** whether Resend can filter webhooks by domain).
2. **Domains:** production `mail.caretook.com`; staging e.g. `mail.staging.caretook.com` (any `mail.` subdomain passes the check). Sending region us-east-1.
3. **Records:** add the SPF, DKIM and return-path (MX) records Resend shows to DNS (step 6), plus DMARC. Wait until the domain shows verified.
4. **Open and click tracking off** on each domain (they're domain settings, not per message).
5. **Webhook:** `https://<host>/api/webhooks/resend` for `email.bounced` and `email.complained` only. Its signing secret (`whsec_…`) → `RESEND_WEBHOOK_SECRET`. A hard bounce or a complaint suppresses the address (`/admin/suppressions` lists and clears them); sign-in, reset and verification mail still go.
6. **API key:** sending access, restricted to the environment's domain → `RESEND_API_KEY`.
7. Resend's message retention is in `data-copies.md`.

### 5a. Google Calendar (the user's setup)

Members connect their own Google account per care group; Caretook makes a "Caretook: <recipient>" calendar there and pushes to it. Until the three `GOOGLE_*` values are set, the Google card says it isn't set up.

1. **A Google Cloud project** per environment (or one with a client per environment). Enable the **Google Calendar API**.
2. **OAuth consent screen:** external; app name Caretook, support email, the privacy policy and home page; the only scope `https://www.googleapis.com/auth/calendar.app.created` (make secondary calendars and manage their events; it covers `calendars.insert` and `events.insert`, `update`, `delete` and `list` with a sync token, checked 2026-11-20). Until Google verifies the app, add the testers as **test users** (fine for staging).
3. **Credentials:** an OAuth client ID, type Web application, authorised redirect URI `<APP_URL>/api/google/callback` (e.g. `https://staging.caretook.com/api/google/callback`). Its id and secret → `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`.
4. `GOOGLE_TOKEN_KEY`: `openssl rand -base64 32`. Rotating it makes every member reconnect (their sealed tokens no longer open; the card says "Reconnect Google").
5. Pushes run right after a save and every minute from `/api/cron/calendar` (`googlePush`); pulls (members' changes in Google: moves, deletes, new events) run from the same cron (`googlePull`), each connection at most every 5 minutes; so does ending what's left at Google (`googleCleanup`: deletes and revokes, retried for up to 7 days). Nothing else to schedule.
6. **Smoke check before launch** (`pnpm calendar:google-smoke`, manual, never in `pnpm check`; `--help` lists its flags). It connects a member, adds two made-up appointments and pushes the group, then, through Google's API, moves one, deletes the other and makes a new event, pulls, checks Caretook took each change (the move, a cancel, a new appointment tagged as ours), and removes what it made. Run it from a checkout against a local stack, with the staging OAuth client:
   1. In Google Cloud, add `http://localhost:5173/api/google/callback` to the staging client's authorised redirect URIs, and the Google account you'll use as a test user.
   2. `pnpm datastore:reset`, then put `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` (staging's) in `packages/data/.env`; dev seals tokens with its fixed key, so `GOOGLE_TOKEN_KEY` can stay unset. The dev server needn't run.
   3. `pnpm calendar:google-smoke --email caretaker@example.com` (a writer in All the bells and whistles only). Open the URL it prints, allow access, and paste back the address Google sends you to (the page itself may not load). Every line should be ✓; `--keep` leaves the appointments to look at in Google, `--disconnect` disconnects at the end.
   4. Then on staging itself, as a test member: Connect on Calendar & reminders, move an event in "Caretook: <recipient>" in Google, and within about 6 minutes see the new time in Caretook; remove the localhost redirect URI when done.

### 6. DNS

`caretook.com`'s DNS is on **Cloudflare**. Every record below is **DNS only** (grey cloud), never proxied: a proxied record puts Cloudflare in front of Vercel, which breaks Vercel's certificate issuance and lets Cloudflare cache or rewrite responses (headers included).

| Record                             | Type       | Value                                                                                      |
| ---------------------------------- | ---------- | ------------------------------------------------------------------------------------------ |
| `caretook.com`                     | A or ALIAS | what Vercel shows for the domain                                                           |
| `www.caretook.com`                 | CNAME      | what Vercel shows (the redirect is set in Vercel)                                          |
| `staging.caretook.com`             | CNAME      | what Vercel shows for the staging project                                                  |
| Resend's DKIM, SPF and MX records  | TXT, MX    | exactly as Resend shows them, for `mail.` and `mail.staging.`                              |
| `_dmarc.mail.caretook.com`         | TXT        | `v=DMARC1; p=none; rua=mailto:<reports inbox>`, then `p=quarantine` once reports are clean |
| `_dmarc.mail.staging.caretook.com` | TXT        | the same                                                                                   |

- The apex's own mail records follow whoever hosts `SUPPORT_EMAIL`'s inbox. If nothing sends from the apex, publish `v=spf1 -all` there.
- Optional: a CAA record allowing the certificate authorities Vercel uses.

### 7. First deploy, staff, seed

1. **Deploy:** staging gets code from a release candidate. `risa ci candidate cut --wait` fixes a `dev` commit on an `rc/*` branch, opens its PR into `staging` and runs the `candidate` tier; `risa ci candidate fix <commit>` adds a `fix` already in `dev`; `risa ci promote` merges only a tip that passes, and that merge runs the deploy. Agents never merge a candidate any other way; the user's hand merge on GitHub is the override. Watch the run; the smoke check's table is in its last step. `origin/dev` must hold the deploy tooling (push `dev` first if the local one is ahead): a push without `.github/workflows/deploy.yml` runs nothing.
   - **Manual Actions need the workflows on `main`** (GitHub runs `workflow_dispatch` only for workflows on the default branch). Before production exists, merge `staging` into `main` by PR once and **cancel** the production Deploy run it starts (it waits for the required reviewer). Then run each manual Action with the branch of its environment (`gh workflow run seed-staging.yml --ref staging`). `gh run list --workflow …` also 404s until then.
2. **The first account** (a new environment has no staff, and only staff make access codes), once the deploy is live:
   - Set the address that gets the code as a secret of that environment: `gh secret set FIRST_ACCOUNT_EMAIL --env production` (it prompts, so the address stays out of your shell history and the public log).
   - Run **First account** (`first-account.yml`) with the environment, from its branch (`gh workflow run first-account.yml --ref main -f environment=production`), and approve it. It makes one access code, good for one sign-up within a day, and records it in the audit log with the system as actor. The log shows neither the address nor the code.
   - The app emails the code and its link to that address within a few minutes (staging: only an address on `MAIL_ALLOWLIST`). Nothing came: check the address, the spam folder and Resend's log, then run it again; a new run stops an unused code working.
   - Open the link, make the account and its care group, and confirm the address from the next email. Then delete the secret: `gh secret delete FIRST_ACCOUNT_EMAIL --env production`.
   - It refuses once any staff account exists (use `/admin`'s access codes) and isn't offered for the demo.

   **Staff:** first add a passkey to the account (Account settings, **Sign-in**, **Add a passkey**): a staff role is refused without one. Then run **Grant staff** (`admin-grant.yml`): environment, the account's email, role `admin`. It's recorded in the audit log with the system as actor. `/admin` then opens for that account.

3. **Staging only: Seed staging** (`seed-staging.yml`). The fictional seed, idempotent; seeded accounts use `SEED_USER_PASSWORD`, the seeded invite link is sealed with `INVITE_LINK_KEY` (the staging environment's secret, Vercel's value; without it the seed and reset refuse). The seed refuses production, and any database whose environment marker names another environment than `APP_ENV` (or, on a hosted database, has no marker: migrate it first).
   - **To start staging over: Reset staging** (`reset-staging.yml`; type `staging` to confirm). It deletes every row except real sign-ins (accounts that aren't `@example.com` keep their user, staff role, password and sessions; staff settings, bounced addresses, the signing keys and the admin audit log stay too), then seeds again. Once the wipe commits it deletes the stored files the wiped rows named (each document file and preview, and any queued for removal) from the file store, so it needs `BLOB_READ_WRITE_TOKEN` and refuses (`db:reset:noFileStore`, nothing deleted) with files stored but no store. Groups people made by hand, connector and Google links all go, so reconnect those afterwards. Nothing is dropped, so devices empty and refill through sync on their own.
   - On staging both Actions make every real account an **owner of each seeded group**, so a new tester sees the fictional data after the next seed without an invite.
4. **Hand checks on staging:** sign in on two devices as seeded users and see an edit sync; send an invite to an allowlisted address and check it arrives in the inbox with SPF, DKIM and DMARC passing and no tracking; `robots.txt` disallows everything.
   - **Connectors** ([connectors](../docs/domain/connectors.md)): as All the bells and whistles's owner (its switch is seeded on), add `https://<staging host>/mcp` as a custom connector in Claude (Settings → Connectors) and in ChatGPT (Plugins, Add custom MCP server). Each should register, send you to `/connect`, and come back connected. Ask it to read today's timeline, then to log a vital: the client asks before the write, and the entry shows "via <client>". Then disconnect in Settings → Devices, and the next call fails.
5. **Staging only, your step: try Database access** ([`break-glass.md`](break-glass.md)): with a staff account, run **Database access** (`db-access.yml`) with action `grant` for 1 hour, connect with the decrypted string, run `SELECT current_user`, then run it with action `revoke`. The grant sends its random password as plain text over TLS, the only form Neon takes.
6. Production: the same, by a PR from `staging` into `main`, then First account, a passkey and Grant staff (step 2) for the dev keeper's account. No seed.

## The demo

The demo (`demo.caretook.com`, `APP_ENV=demo`) runs `main`'s code with its own data, on staging's Neon server. It deploys with production, right after it, and its data stays as it is. Everything here is the user's to create; no value goes in this folder.

1. **The database, on staging's Neon server.** Create the database `caretook_demo`, owned by a new Neon-console role `caretook_demo_migrations` (as _Setup checklist_ step 2.3). Roles are server-wide, so the demo's three roles are named for it: `caretook_demo_migrations`, `caretook_demo_app`, `caretook_demo_replication` (`roleNamesFor` in `packages/data/src/db/roles/rolesSql.ts`). Run the bootstrap of step 2.4 with `APP_ENV=demo` and the demo's direct URL, setting passwords for `caretook_demo_app` and `caretook_demo_replication`; the first migrate marks the database `demo`.
2. **CONNECT revoked from PUBLIC.** So that a role of one environment can't connect to the other, each as its own database's owner (`caretook_demo_migrations` for `caretook_demo`, `caretook_migrations` for staging's `caretook`):

   ```sql
   -- as caretook_demo_migrations, connected to the demo's database
   REVOKE CONNECT ON DATABASE caretook_demo FROM PUBLIC;
   -- as caretook_migrations, connected to staging's database
   REVOKE CONNECT ON DATABASE caretook FROM PUBLIC;
   ```

   `db:roles` grants each environment's roles CONNECT on their own database only. Check by connecting as `caretook_demo_app` to `caretook`: it must be refused.

3. **The `demo` GitHub environment.** Deployment branch: `main` only ([the clicks](#the-demos-branch-rule)), no required reviewer. Secrets: staging's set (the deploy workflow's header lists them), with no `MAIL_ALLOWLIST` (it is staging's only; the demo sends only sign-in mail, and problem-report mail to `SUPPORT_EMAIL`), `SEED_USER_PASSWORD` a secret of its own, and the demo's own `DATABASE_URL` (pooled, `caretook_demo_app`), `MIGRATIONS_DATABASE_URL` (direct, `caretook_demo_migrations`), `BETTER_AUTH_SECRET`, `INVITE_LINK_KEY`, `APP_URL` and `BETTER_AUTH_URL` (`https://demo.caretook.com`), `POWERSYNC_URL`, `VITE_POWERSYNC_URL`, `BLOB_READ_WRITE_TOKEN` and `VERCEL_TOKEN`. Variables (not secret): `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID` and `POWERSYNC_INSTANCE_ID` for its own instance.
4. **The Vercel project and domain.** A project of its own (e.g. `caretook-demo`), set up as _Setup checklist_ step 4 with `APP_ENV=demo` among its env vars; add the domain `demo.caretook.com` (DNS as step 6: a CNAME to Vercel). The app already sends noindex on every demo page; `vercel.json` adds the header to its static files by host, so a new demo address needs its own block there.
5. **The PowerSync instance.** One of its own (step 3), with the direct Neon host, database `caretook_demo`, role `caretook_demo_replication` and its password, SSL mode verify-full, and the demo's JWKS URL (`https://demo.caretook.com/api/auth/jwks`).
6. **Deploying.** By itself, after each green production deploy. By hand, to try a failed one again: GitHub → Actions → **Deploy** → Run workflow → _Use workflow from_: `main` (the form starts on `staging`, the default branch, which the guard refuses) → environment `demo` → Run workflow. The other manual Actions on `demo` (steps 7, 8 and 10) run from `main` too: the branch rule refuses the rest.
7. **First reset.** The demo database starts empty: run **Reset staging or demo** (`reset-staging.yml`) with environment `demo` and `demo` typed to confirm. It seeds the demo part (the fake users and the two groups), so the first seed of a new demo database is its first reset.
8. **Staff.** Sign in on the demo with your address, add a passkey in Account settings, **Sign-in**, then run **Grant staff** (`admin-grant.yml`) with environment `demo`, your email and role `admin`. Staff accounts survive every reset and aren't made owners of the template groups.
9. **The waitlist secret (optional).** Make `DEMO_WAITLIST_SECRET` (`openssl rand -base64 32`) and set the same value where `HEALTH_SECRET`'s rows say runtime secrets go (Vercel's Production environment and the demo's project) and in GitHub's `production` and `demo` environments, then redeploy both. Unset, the demo's "Ask to join" box sends nothing.
10. **Resetting later.** Run **Reset staging or demo** with `demo` whenever you like. It deletes every account except staff, every group and the stored files, then seeds again. Problem reports stay (`/admin/reports`), from "Removed demo visitor"; each visitor's demo and account goes, and they get a new one by entering their address again. **Rotate JWT keys** (`rotate-jwks.yml`) offers `demo` too; **Database access** doesn't.

### The demo's branch rule

The demo moves from `staging` to `main` with B-2549, which missed the launch. The user switches its rule once, **after** the first staging to main PR that carries B-2549 has merged (`main` then has the guard that lets the demo through, and no migration behind the demo's database) and before the demo's first deploy from `main`. Until then the rule stays on `staging`, and the demo deploys from `staging` only while `staging` doesn't have B-2549 either: between B-2549 reaching `staging` and reaching `main`, the demo can't be deployed (`staging`'s guard refuses `staging`, and `main`'s still refuses `main`). The switch:

1. GitHub → the repository → **Settings** → **Environments** → **demo**.
2. Under **Deployment branches and tags**, leave the menu on **Selected branches and tags** and click **Add deployment branch or tag rule**.
3. Ref type **Branch**, name pattern `main`, then **Add rule**.
4. On the `staging` rule, click the delete (trash) icon and confirm, so that `main` is the only rule left.
5. Deploy the demo as in step 6 above.

## Agents on staging

A release's quickcheck signs in on staging as a seeded account ([how](../docs/seed-accounts.md#on-staging)) through `scripts/project/staging.mjs`, on one Mac.

- **The password** is `SEED_USER_PASSWORD` in GitHub's `staging` environment, and the same value in `~/.caretook-quickcheck/staging/password` on that Mac, readable by its user only. It opens every seeded account, the staff one (`/admin`) included. GitHub never shows a secret again, so whoever needs it reads that file.
- **To rotate it** (or set up another Mac): `node scripts/project/staging.mjs rotate`. It makes a new random one, gives it to GitHub, writes the file and starts **Seed staging**, which moves the seeded accounts to it; the old one works until that run is green, then stops for everyone. Never during a walk-through of staging. The demo has its own secret, which this leaves alone. If Seed staging didn't start, run it by hand.
- **Vercel's firewall** has stopped a robot browser after a few page loads (the script then says "Vercel's firewall stopped"). It doesn't always: `staging.mjs check` has loaded its 16 pages unblocked. The first thing to try is a **System Bypass Rule** for that Mac's fixed IP address: Vercel → the staging project → Firewall → Add New → System Bypass → the IP address, Domain `staging.caretook.com`, never `*` → Add Bypass Rule. The address is written nowhere in this repo. If it changes, delete the rule and add the new one.

## Production watch

Two watches fetch the front page and `/api/cron/health`, and alert when either is not 200:

- **The watch:** `scripts/deploy/watch/production-watch.mjs`, every 15 minutes by a timer on a machine of ours, off GitHub. A failure is tried again after a minute, then emailed through Resend: one email when it starts, a reminder every 4 hours while it lasts, one when it recovers. An unsent email goes with the next run. It says nothing when the machine itself has no network.
- **The fallback:** `.github/workflows/watch.yml`, about every 6 hours, for when that machine is offline or Resend is down. GitHub delays and drops scheduled runs, so count on no exact time. The health check looks back only 15 minutes for server errors and 30 for failed mail, so the fallback misses most of those.

1. **Secret:** `HEALTH_SECRET` (`openssl rand -base64 32`), the same value in Vercel's Production environment (then redeploy; without it the endpoint answers 503), in the fallback's environment and in the watch's settings file. A new value goes in all three.
2. **The watch:** set up the machine by [its README](../scripts/deploy/watch/README.md): one settings file only its account can read, with a Resend key of its own that can only send, then the launchd or systemd timer.
3. **The fallback:** in GitHub, make the environment `production-watch` (Settings → Environments): deployment branch `main` only, **no** required reviewer (the `production` reviewer would hold every run), with the secrets `APP_URL` (production's value) and `HEALTH_SECRET`. Until it has `APP_URL` the run is `exit 0` with "watch not set up". GitHub emails a failed run only to the account that last changed the schedule.
4. **Test one failure and its recovery:** on the machine, just after a run, `node ~/.caretook-watch/production-watch.mjs --test-failure`. It sends production nothing: one `[Test]` email says it is failing, and the next run, within 15 minutes, sends one `[Test]` recovery. Never test by breaking production or its secret.
5. **Is it running?** On macOS `tail ~/.caretook-watch/watch.log`, on Linux `journalctl --user -u caretook-production-watch`: a line every 15 minutes, `healthy` or what failed. Nothing alerts when the machine stops; only the fallback still watches then.
6. **Reading a failure:** the email, or the fallback's log, gives the status and, on a 503, only the failing check names: `job:<name>:stale` (the job has not succeeded lately: outbox and calendar 10 minutes, files 26 hours), `job:<name>:failed` (its last run failed), `server-errors` (10 or more in 15 minutes), `failed-mail` (mail failed for good in 30 minutes), `slot:missing`, `slot:inactive`, `slot:lag` (the `powersync` replication slot is absent, idle or 256 MB behind). A 401 means a wrong secret; a 503 with no names means Vercel has no `HEALTH_SECRET`.

## Documents storage

Profile documents and files on notes and events are sealed on the device, then kept in a **private** Vercel Blob store; each group's key is wrapped by one AWS KMS master key per environment, and Vercel signs in to AWS with its OIDC token (no stored AWS keys). Set up staging first; production is the same steps with its own store, key and role, later. Dev, tests and CI keep the stand-in store and key (`FILES_DIR`, `FILES_MASTER_KEY`), which a deployed environment ignores.

The three settings are **all or none**: with none, documents stay off ("storage isn't available"); with only some, `pnpm deploy:env` fails and the server answers 503, naming the missing ones (never values).

1. **The Blob store:** Vercel → Storage → Create → Blob, access **Private**, in the staging project's region. Connect it to the project's **staging** (Production) environment only. Vercel adds `BLOB_READ_WRITE_TOKEN` to the project; also put the same value in the GitHub `staging` environment secrets. This is a different store from the public marketing pictures one below: never share a token.
2. **The KMS key:** in the AWS account and region you choose, create a **symmetric** key (usage: encrypt and decrypt), e.g. alias `caretook-staging-files`, with automatic rotation on. Its ARN (`arn:aws:kms:<region>:<account>:key/<id>`) is `FILES_KMS_KEY_ARN`; the app reads the region from it, so don't set `AWS_REGION`.
3. **Vercel as an identity provider:** IAM → Identity providers → Add → OpenID Connect. Team issuer URL: `https://oidc.vercel.com/<team slug>` (Vercel → Settings → Security shows the issuer mode; use the team one), audience `https://vercel.com/<team slug>`.
4. **The role:** IAM → Roles → Create → Web identity, that provider and audience. Edit the trust policy so the `sub` condition matches the staging environment only: `owner:<team slug>:project:<staging project name>:environment:production` (the project's deploys run as Vercel's "production" environment). Attach an inline policy allowing `kms:Encrypt` and `kms:Decrypt` on **that key's ARN alone**, nothing else. The role's ARN is `FILES_AWS_ROLE_ARN`.
5. **The variables:** `BLOB_READ_WRITE_TOKEN`, `FILES_KMS_KEY_ARN` and `FILES_AWS_ROLE_ARN` in the staging Vercel project (mark the token sensitive) and in the GitHub `staging` environment secrets, then redeploy. `pnpm deploy:env staging` (or the deploy Action's first step) is the check.
6. **Try it:** on staging, add a document to a profile and a photo to a note, then open each as another member. Add and open each take a call to AWS; if either fails, check the role's trust `sub` and the key policy first.
7. **The purge:** `/api/cron/files` runs daily at 04:17 UTC behind `CRON_SECRET` and deletes, for good, files removed more than 30 days ago (including those of deleted notes and events) and uploads never confirmed after a day, each row and then its stored objects. A file restored in between is kept. A deleted group's objects are queued by its deletion and go in a daily run at least an hour later.
8. **Production, later:** repeat steps 1 to 5 with a separate store, key and role trusting the production project's subject only. Never reuse staging's key.

Rotating: replacing the Blob token is a new value in both places and a redeploy (existing objects stay readable only if the store is the same). Never replace `FILES_KMS_KEY_ARN` with another key while files exist: their wrapped group keys open only under the key that wrapped them.

## Staff notifications

Staff get a phone notification for a new problem report or invite request, from `/admin`. It needs a key pair (VAPID) in Vercel; unset, or only one half set, the feature is off and the page says so. The keys live only in Vercel, not in GitHub.

Do these steps **once for production and once for the demo**, each with its own pair:

1. Make a pair, from the repo root: `pnpm --filter @caretook/notifications exec web-push generate-vapid-keys`.
2. In that environment's Vercel project (production's, or the demo's): **Settings** → **Environment Variables**, environment **Production**: add `PUSH_VAPID_PUBLIC_KEY` (the public key, plain) and `PUSH_VAPID_PRIVATE_KEY` (the private key, **sensitive**).
3. Redeploy.
4. On the phone, in the home-screen app: `/admin` → **Notifications** → **Turn on**, then **Send a test**.

Changing a pair means each device turns notifications off and on again.

## Marketing pictures (Vercel Blob)

The public site's app pictures live on one public Vercel Blob store, shared by staging and production; the repo holds only their URLs (`apps/web/app/routes/marketing/site/screenshotManifest.ts`, written by the uploader). The pictures are fictional seed data, never health data.

1. **The store:** the **staging public store**, a Vercel Blob store with **public** access (its host is `SCREENSHOT_ORIGIN` in the manifest). Whether it is connected to Vercel's staging project is unknown (the `vercel` CLI wasn't installed to check; the user can look in Vercel under Storage, the store, Projects); either way staging and production need nothing from it: the deployed site only reads the URLs, and the security policy allows the store's host from the manifest. Connected or not, never add its token to a deployment.
2. **The token:** the store's read-write token as `BLOB_STAGING_PUBLIC_READ_WRITE_TOKEN=<token>` in the **main checkout's** `apps/web/.env` on the machine that takes the pictures, and nowhere else (not GitHub, not Vercel, not CI). The uploader finds that file through git, so a run from a loop worktree (whose own `.env` files `new.sh` rewrites) reads it too; `BLOB_READ_WRITE_TOKEN` in the environment overrides it. It never prints the token. Rotate it in the store's settings; nothing deployed changes.
   Blob storage and transfer are billed by Vercel past the plan's allowance; the pictures are a few megabytes, well inside it.
3. **Taking pictures:** **the user runs the upload; agents never read the token** (an agent may take the pictures and ask for the upload). On a freshly reset stack (`pnpm datastore:reset`) with a check build running (`risa serve --built`), run the generator, then the uploader:

   ```sh
   BASE=http://localhost:<WEB_PORT> PG_CONTAINER=<container> [LANGS=en,es] node scripts/browser-checks/marketing-screenshots.mjs
   node scripts/project/screenshots-upload.mjs [--only name,…]
   ```

   Seed and shoot at one instant: `SEED_NOW=<ISO time> pnpm datastore:reset`, then the generator with `SHOT_NOW=<the same time>` (the seed lays its rows around `SEED_NOW`; the phones' clock starts at `SHOT_NOW`). Pick a past time from 9 AM to 1 PM in Los Angeles, the seed's zone (the generator refuses other hours), at most a day back (the morning round is given, the day's events are ahead), never a future time: sign-in tokens would look expired. The generator moves the live pictures' edit times to that clock itself.

   **Jot's picture (`quick-entry`) and the `easy-` pairs need the iPhone app's own screens first.** Without their folders the generator leaves them out with one log line, and the uploader keeps the old ones. For Jot, on a Mac with Xcode:

   1. Take the screen per language with `scripts/browser-checks/app-store-screenshots.mjs` (its header has the command), `SHOTS_ONLY=jot`, and `SHOTS_LANG=es` for Spanish.
   2. It shoots light only. For dark, change `"light"` to `"dark"` in its `simctl("ui", udid, "appearance", …)` line for one more run per language, and put it back.
   3. Each run overwrites the last one's theme, so copy its JPEG out of the folder it prints, into one folder of your own, as `quick-entry-light.jpg`, `quick-entry-dark.jpg`, `quick-entry-light.es.jpg` and `quick-entry-dark.es.jpg`. All four are read, or only the two of the one language in `LANGS`.
   4. Run the generator with `JOT_RESULTS=<that folder>`. The pairs' folder is `PAIR_RESULTS` (`easy-entry-app.mjs`).

   The generator shoots every other picture once per language in `LANGS` (default `en,es`): the Spanish pass sets the seed users' saved language, the browser locale and the language cookie to Spanish, stages `marketing-chat.es.html`, and names its files `<name>-<theme>-<width>.es.webp` (the uploader stores them as `…-es-<hash>.webp` in the manifest's `es` set). Both tools refuse a WebP whose width isn't its name's.

   The uploader reads the token itself; to set it explicitly instead (from any checkout of the repo, never echoing it):

   ```sh
   BLOB_READ_WRITE_TOKEN="$(sed -n 's/^BLOB_STAGING_PUBLIC_READ_WRITE_TOKEN=//p' "$(git rev-parse --path-format=absolute --git-common-dir)/../apps/web/.env" | tr -d '"')" node scripts/project/screenshots-upload.mjs [--only name,…]
   ```

   To see new pictures in the real pages before any upload, add `--preview` (no token, nothing sent): it copies them to `apps/web/public/picture-preview/`, which git ignores, and points the manifest there. `screenshots.test.ts` fails until an upload replaces every preview; an upload that would leave one, or that includes a stand-in, is refused.

   The generator writes WebP files to a `caretook-screenshots` folder in the OS temp folder; the uploader reads them (or `--dir`: an agent's capture lands in its own session temp folder, so its upload ask gives the command with `--dir <that folder>`), refuses any over 150 KB, uploads each under a name with a hash of its bytes, and rewrites the manifest (the pictures not uploaded stay as they were). Commit the manifest: a new picture reaches staging and production only through the normal promotion.

4. **Sample files** (the made-up documents and pictures the seed attaches to "All the bells and whistles"; none enters the repo): `node scripts/project/sample-files.mjs` draws six into `caretook-sample-files` in the OS temp folder, then `node scripts/project/screenshots-upload.mjs --samples <that folder>` (the user runs it) uploads each as `samples/<name>-<hash>.<ext>` and rewrites `packages/data/src/db/seeds/sampleFiles.ts`. Commit that manifest.

5. **Old uploads stay:** the tooling never deletes one, since an older release may still point at it. The store stays small.

### Home's film

The film in Home's section on Jot is on the same store, in two sizes; no video file enters git.

1. **Make the files** from the finished cut (needs `ffmpeg`) with `scripts/project/home-film.mjs`; its head gives the command. It also writes the still, `home/jot-film.jpg`, which is committed.
2. **The user uploads:** `node scripts/project/screenshots-upload.mjs --film <folder>`. It refuses a file over 10 MB, and writes `HOME_FILM` in the manifest. Commit the manifest; until then Home shows the still alone.
3. **A new cut** changes the words that tell it (`film.story` in `home/content.ts` and `content.es.ts`) and the caption files (`apps/web/public/film/`) in the same commit.

## Support payments (Stripe)

The Support Caretook page (`/support`, `/es/support`) links out to a Stripe Payment Link: Stripe's own page takes the payment and sends the receipt, and Caretook holds no Stripe key. With no link set, the footer link, the FAQ line and the page's button are absent.

1. **Make the Payment Link**, in Stripe's test mode first, then again in live mode (each mode has its own links):
   - a one-time payment, **Customers choose what to pay**, product "Support Caretook";
   - collect no address and no phone number;
   - after payment, show Stripe's confirmation page (no redirect to us).
2. **Receipts** (Stripe's settings):
   - turn on email receipts for successful payments;
   - in the public business details, give the Google Voice number as the support phone and support@caretook.com as the support email, **never a home address or phone**;
   - set the statement descriptor, so the giver knows the charge on their card statement.
3. **Set it per site:** the test-mode link on staging, the live link on production, none on the demo.
   - Set `SUPPORT_PAYMENT_LINK` as a variable (not a secret) of that GitHub environment, and nowhere else: no Vercel copy.
   - `pnpm deploy:env <target>` checks it, as the deploy's first step (run by hand, it reads only your shell's environment). It refuses a link that isn't a URL, isn't https or isn't on `buy.stripe.com`, and production refuses a test-mode link (a path starting `/test_`). Unset or blank passes.
   - Redeploy: the pages read the link at build, so a changed or removed link shows only after a new deploy.
4. **Check it end to end.**
   - **Staging:** the footer and the FAQ's cost answer link to the page; its button opens Stripe's test page, and from `/es/support` the page is in Spanish. Make a gift with a Stripe test card (`4242 4242 4242 4242`, any future date and code). Check the receipt shows the right name and contact details (test mode doesn't email it by itself: send it from the payment in the dashboard), then refund the payment there.
   - **Production:** the button opens the live page. Make no test gift there.

## The docs site

The help site (`apps/docs`) is static pages with no personal or health data, published apart from the app by Vercel's own Git deploys, from one Vercel project. No GitHub workflow, environment, token or variable is involved.

|         | Staging                                           | Live                          |
| ------- | ------------------------------------------------- | ----------------------------- |
| Branch  | `staging`                                         | `main`                        |
| Address | `https://help-staging.caretook.com`               | `https://help.caretook.com`   |
| Vercel  | a preview; the address is tied to `staging` there | the same project's production |

The rules are in `apps/docs/vercel.json`:

- **Branches** (`git.deploymentEnabled`): `main` and `staging` deploy, every other branch is off (`**`: a lone `*` would miss names with a slash). Vercel holds a fork's pull request until a team member authorizes it (Git Fork Protection): never authorize one.
- **Unchanged pushes** (`ignoreCommand`): Vercel skips a push (the deployment shows as Canceled) when `apps/docs/` is the same as in the branch's last successful deployment, so a failed publish is retried by the next push. With nothing to compare it builds: a branch's first deployment, or a last one older than the ten levels of history Vercel clones (now and then a release rebuilds the same pages).

**Setup (the user's, once)**, when `apps/docs` with these rules is on `staging`; `main` can come later.

1. **Import the project** (Vercel → Create New → Project → the caretook repository): name `caretook-help`, Root Directory `apps/docs`, framework Astro, build settings as detected, no environment variables. Deploy. Vercel makes a project's first deployment production, from `main`. While `main` has no `apps/docs` it fails, which is fine: a failed one still counts as the first.
2. **Settings:**
   - Environments → Production → Branch Tracking: `main`.
   - Build and Deployment → Root Directory → **Skip deployment**: Disabled (it reads the root pnpm workspace, which leaves `apps/docs` out; `ignoreCommand` does this job).
   - Environment Variables → **Automatically expose System Environment Variables**: on (`ignoreCommand` reads one).
   - Security → **Git Fork Protection**: on.
   - Web Analytics and Speed Insights: off.
3. **The staging address:** Settings → Domains → add `help-staging.caretook.com`, then Edit → Connect to an environment → **Preview**, Git Branch `staging`. Never leave it on Production: the next live publish would take it.
4. **DNS** (Cloudflare, DNS only, as in _DNS_ above): the CNAME Vercel shows for it.
5. **Publish staging:** Deployments → Create Deployment → `staging`. It must show as **Preview**; if it shows as Production (it was the project's first), create it once more.
6. **The live address, only once `main` has published** (a Ready production deployment from `main`): add `help.caretook.com` on Production, and the CNAME Vercel shows for it.
7. **Check that a live publish leaves staging alone**: with a docs change on `staging` that isn't on `main`, redeploy the live one (Deployments → … → Redeploy, "Use project's Ignore Build Step" unticked), and see the change still on `help-staging.caretook.com` and not on `help.caretook.com`.

- **Vercel's login may stand before the staging address** (Deployment Protection covers previews by default). That's fine: sign in as a team member. The live address must open signed out.
- **A docs fix outside a release:** a branch off `main` with only the fix, by PR into `staging` (look at it there), then by PR into `main` (live), then merged into `dev` so the next release keeps it. Neither push deploys the app if every changed file is under `apps/docs/`. Help for a new feature travels with that feature's release instead.
- **The old addresses:** the site was first set up on `docs.caretook.com` and `docs-staging.caretook.com`. Once the help addresses answer, remove both docs domains in Vercel and their CNAMEs in Cloudflare. While `docs-staging` answers, `vercel.json` keeps it noindex too.
- **A staging push with no docs deployment:** a push Vercel skips still leaves a sign (a Canceled deployment, or a "Vercel – caretook-help" status on the commit). If there is none, Vercel never took the push: in the project, check Deployments filtered to `staging`, Settings → Git (connected to this repository), and the team's Activity Log. Then publish it by hand (Deployments → Create Deployment → `staging`).
- **After an Instant Rollback** of the docs, Vercel no longer moves the domain by itself: promote the next production deployment in Vercel.

## Rotation

Rotate on a schedule you choose, when someone with access leaves, and at once on any suspicion. Change the value in **both** GitHub and Vercel where it lives in both, then redeploy (Vercel's env changes only with a new deploy): re-run the last Deploy run, or push.

| Secret                                  | How                                                                                                                                             | What breaks                                                                                                                                                                                                                                                                                                                                              |
| --------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `BETTER_AUTH_SECRET`                    | the versioned list, below                                                                                                                       | **everyone is signed out** (session cookies and bearer tokens are checked against the current secret alone), and unused email-verification links stop working; sync carries on (below)                                                                                                                                                                   |
| `INVITE_LINK_KEY`                       | new value, both places, redeploy                                                                                                                | links already shared still work (they're checked by hash), but owners can't **copy an active link again** (`linkKeyMissing`); they make a new link instead; problem report pictures already stored can't be opened (`pictureUnavailable`), their words can                                                                                               |
| `GOOGLE_TOKEN_KEY`                      | new value, both places, redeploy                                                                                                                | every Google connection stops (its sealed token no longer opens) and shows "Reconnect Google"; members connect again and keep their calendar                                                                                                                                                                                                             |
| `GOOGLE_CLIENT_SECRET`                  | Google Cloud → the OAuth client → add a secret, both places, redeploy, then delete the old secret                                               | nothing if done in that order                                                                                                                                                                                                                                                                                                                            |
| `CRON_SECRET`                           | new value, both places, redeploy                                                                                                                | nothing (Vercel sends the new one); the outbox sweep pauses until the deploy is live                                                                                                                                                                                                                                                                     |
| `DEMO_WAITLIST_SECRET`                  | new value on production and the demo together, redeploy both                                                                                    | demo sign-ups don't join the waitlist (the route answers 401) between the first deploy and the second                                                                                                                                                                                                                                                    |
| `RESEND_WEBHOOK_SECRET`                 | Resend → the endpoint → roll the secret; both places; redeploy                                                                                  | webhooks between the roll and the deploy get 401 and Resend retries them                                                                                                                                                                                                                                                                                 |
| `RESEND_API_KEY`                        | create a new key, both places, redeploy, then delete the old key                                                                                | nothing if done in that order                                                                                                                                                                                                                                                                                                                            |
| `caretook_app` password                 | `ALTER ROLE caretook_app` as in Neon step 4 (psql as the migrations role), new `DATABASE_URL` both places, redeploy                             | the live deploy can't connect between the two steps: do it right before the redeploy                                                                                                                                                                                                                                                                     |
| `caretook_replication` password         | `ALTER ROLE caretook_replication` as in Neon step 4, then update the PowerSync dashboard's connection                                           | sync pauses until PowerSync reconnects                                                                                                                                                                                                                                                                                                                   |
| `caretook_migrations` password          | Neon console → reset, new `MIGRATIONS_DATABASE_URL` in GitHub                                                                                   | nothing at runtime                                                                                                                                                                                                                                                                                                                                       |
| `VERCEL_TOKEN`, `POWERSYNC_ADMIN_TOKEN` | make a new one, update GitHub (`VERCEL_TOKEN` in the docs' two environments too, if they share it), revoke the old                              | nothing at runtime                                                                                                                                                                                                                                                                                                                                       |
| `SEED_USER_PASSWORD` (staging)          | `node scripts/project/staging.mjs rotate` ([Agents on staging](#agents-on-staging)); by hand: GitHub, then **Seed staging**                     | nothing: the seed moves every seeded (`@example.com`) password account to the current value (`accounts.rotateStagingPasswords`) and changes nothing else                                                                                                                                                                                                 |
| JWKS signing key                        | **Rotate JWT keys** (`rotate-jwks.yml`: environment and reason), or `pnpm auth:rotate-jwks --reason "…"` with that environment's `DATABASE_URL` | nothing: devices fetch a new token every 15 minutes, signed by the new key, and tokens the old key signed verify until they expire (its public key stays in the JWKS for an hour). PowerSync should fetch the JWKS again when a token names a key it hasn't seen (**to confirm** on staging: rotate, then check a device still syncs within 15 minutes). |

### Rotating `BETTER_AUTH_SECRET`

Better Auth (1.7.25) encrypts the JWT signing key's private half (`jwks.private_key`) with the current secret. A new `BETTER_AUTH_SECRET` alone can't read it, so device tokens, and sync, would fail until the key was rotated. `BETTER_AUTH_SECRETS` (`<version>:<secret>`, comma-separated, **current first**) keeps the old one readable: the current entry signs cookies and encrypts new keys (recording its version), every listed version and the legacy `BETTER_AUTH_SECRET` still decrypt. The deploy's env check refuses a malformed list, a repeated version, or an entry under 32 characters.

1. **New secret current.** `openssl rand -base64 32`. Set `BETTER_AUTH_SECRETS` to `<n+1>:<new>` (the first time, `1:<new>`; later, `<n+1>:<new>,<n>:<current>`), and leave `BETTER_AUTH_SECRET` as it is. Both places; redeploy. Everyone is signed out (no way round it: cookies are checked against the current secret alone). After signing back in, sync works at once: the old key still decrypts.
2. **Rotate the key**: run **Rotate JWT keys** with the reason (e.g. "BETTER_AUTH_SECRET rotation"). The next token makes a key encrypted with the new version. It's in the audit log (`auth.jwksRotated`).
3. **Retire the old secret** (any later deploy): set `BETTER_AUTH_SECRET` to `<new>` and drop older entries from `BETTER_AUTH_SECRETS` (leaving `<n+1>:<new>`). Both places; redeploy. Nothing breaks. Keep the list from now on: the key is encrypted with its version.

- **In a hurry** (a leaked secret): leave the leaked value nowhere. Set `BETTER_AUTH_SECRETS` to `<n+1>:<new>` alone and `BETTER_AUTH_SECRET` to `<new>`, redeploy, and run **Rotate JWT keys** as soon as the deploy is live. Nothing can read the old key, so tokens fail between the two and sync pauses for those minutes.
- **A Vercel rollback** past a rotation brings back the older secret, which can't read the new key: run **Rotate JWT keys** again after the rollback (and again after the next deploy).
- Without Actions: `pnpm auth:rotate-jwks --reason "…"` from a laptop with that environment's `DATABASE_URL` (the app role: it's an ordinary write, and needs no auth secret).

## Staff roles need a passkey

A staff role, admin or support, is given only to an account that has a passkey, by the Grant staff Action and in `/admin` alike. A change between the two is a grant too: an admin with no passkey can't be made support, only a member. Staff who have a role and no passkey keep it.

## Staff sign in with a passkey alone

`ADMIN_PASSKEY_ONLY=1` (Vercel): admins and support who have a passkey can't sign in with a password or an emailed link or code. Nobody is signed out; it counts from the next sign-in after a redeploy. Before setting it in production: the app link files are live (`APPLE_TEAM_ID`, `ANDROID_CERT_SHA256`; without them no phone app can use a passkey), each staff member has a passkey on two devices, and the user has said yes. The demo's sign-in page has no passkey button, so the env check refuses it there. Their two-factor backup codes help only once another admin has [removed their lost passkeys](#a-staff-member-lost-their-passkey); the card that shows the codes says so. To undo, unset it and redeploy.

## A staff member lost their passkey

`/admin` asks staff for a passkey, so someone who lost their only one needs it taken off. (Anyone else signs in with an emailed link and removes it in Account settings.)

1. **Be sure who is asking:** call them on a number you already have. Never on an email or a message alone: whoever holds their inbox could send it.
2. **Run Remove passkeys** (`remove-passkeys.yml`) from the environment's branch: the environment, the account's email and why (the audit log keeps the reason; the public log shows neither). It removes every passkey of that account, signs it out everywhere, disconnects its assistants and emails its owner (not on the demo, nor a disabled account: tell them yourself). After half a minute it looks again, and takes off any passkey, session signed in with one, or assistant added meanwhile, until a look finds nothing (three minutes at most). So **they wait until it's green** before adding a passkey or connecting an assistant. If it fails saying to run it again, do. It refuses an account that isn't staff, or that has no passkey, session signed in with one, or assistant.
3. **They sign in** with an emailed link or code (and their two-factor code, if on), add a new passkey in Account settings, **Sign-in**, then sign in with it. Their role is unchanged.

## A parent takes back their consent

Someone under 18 needs a parent's or guardian's yes to use Caretook ([terms](../apps/web/app/routes/marketing/terms/content.ts)). When a parent writes that they take it back, an admin locks the account by hand and **keeps the data until someone who may ask wants it deleted** (the founder, 1 January 2027). No lawyer has read these steps.

**What arrives:** a message to privacy@caretook.com, or by the contact page. Nothing comes by itself: Caretook doesn't listen for an app store's own notice that a parent said no, and acting on one waits for a lawyer.

1. **Open a case** and write down the day it arrived, as for any [data request](data-requests.md#when-a-request-comes-in). Names and addresses stay in the case.
2. **Check who asks, before locking.** We can see neither who is under 18 nor who the parent is, so:
   - Ask the parent for the account's email address, and to write from an address the account's holder can confirm. Then write to the account's address and ask its holder whether this is their parent or guardian.
   - No answer, or a no: an admin judges, and writes in the case why they locked it or didn't. If asking could put someone at risk, ask the founder first.
   - Never ask for an identity document or health details, and don't tell the writer whether the address has an account until this is settled.
   - **A child under 13** is another matter: the privacy page promises to delete that account. A deletion can't be undone and the claim may be false, so check it the same way first. If it looks true, lock the account while you check, then go by [Deleting an account](data-requests.md#deleting-an-account); but where the account's holder didn't confirm the parent, the founder decides before anything is deleted.
3. **Is the person the only owner of a shared care group?** The group goes on, but with nobody to run it. Ask whom the family wants, and make that member an owner on the group's page. The lock doesn't wait for it.
4. **Lock it:** `/admin/users`, the account, **Disable account**. The reason names the case, nothing else. Never **Delete account** here.
5. **Write to both** that it is locked, that the data is kept, how it is lifted and how to ask for deletion. The app tells the person nothing: a right password reads as a wrong one.

**What the lock does:**

- It signs the account out everywhere, the website and the phone apps alike, and refuses every way back in (password, passkey, emailed link or code).
- It disconnects their AI assistants, and stops their reminders, their calendar links and the updates to their Google Calendar. The calendar already in Google stays there.
- Sync already under way can last up to 15 minutes, and a phone that is offline keeps its copy until it is next online (one with unsent changes, up to 30 days).
- It doesn't stop a new account under another address.

**What stays:** everything. In a shared group the person is still listed as a member, and the notes, events, doses and todos they added stay, under their name, for the others. A group's owner can still remove them.

**Lifting it:** the parent writes again, from the address in the case, that they agree. Then **Re-enable account**, with the case as the reason. The person signs in as before, with their groups as they were, and connects their assistants again. Anyone else who asks (the person says they are 18 now, or that the writer isn't their parent): the founder decides.

**Deleting it:** only when asked, by the person or by a parent the account's holder confirmed in step 2, and within the **45 days** the privacy page gives, counted from the day that request arrived. Go by [Deleting an account](data-requests.md#deleting-an-account), which also says what stays in a shared group. A parent the holder didn't confirm, a child under 13's too: the founder decides before anything is deleted, within the same 45 days. The person can't download a copy while it is locked. If they want one first, the parent has to agree to lifting the lock for it.

## Rollback

- **Vercel instant rollback** (the project → Deployments → a previous one → Instant Rollback). Seconds, no rebuild.
- It's safe because **migrations are additive**: expand in one deploy (new tables, nullable columns), contract (drop, rename, make required) in a later one, once no live or rollback-able code uses the old shape. A migration that drops or renames something waits a deploy, and a dropped column leaves the Drizzle schema a deploy earlier ([data-layer](../docs/domain/data-layer.md)).
- Rolling back doesn't roll back the database or the sync config. The previous code must work with the newer schema and streams, which the additive rule guarantees.
- **The one exception:** `0032_todos` renamed `task` to `todo` in one step, so its migration and the sync config change (`FROM todo`) must deploy together (one `deploy.yml` run does both). A device offline across that deploy loses its queued `task` uploads, which the server refuses as an unknown table (accepted: production isn't live). Rolling back past it is not supported.
- A rollback turns off Vercel's automatic domain assignment, which is why the deploy promotes the URL it deployed after every deploy. While the assignment is on, `vercel deploy --prod` has already moved the domain and the promote's 409 ("already the current production deployment") counts as success; every other promote failure is fatal and rolls back. After a rollback, fix forward with a new push: its promote moves the domain to the new deploy.

## The environment marker

Each database names its own environment in the one-row `database_environment` table (`name`, `written_at`). `pnpm datastore:migrate` reads it before any migration and refuses (`db:environment:mismatch`, naming both) when it names another environment than `APP_ENV` (`local` when unset), so a staging URL in production's secrets (or the reverse) stops the deploy before the database changes. After migrating it writes `APP_ENV`'s name when the table is empty; a database without the table yet counts as unmarked, so the first migrate after it lands (a deploy, or the bootstrap) marks it with no manual step. A marker is never rewritten: a refused migrate means the URL and `APP_ENV` don't belong together, so fix the secret, never the row. The staging reset keeps the table, and break-glass access may read it.

## A failed deploy

The previous deploy is still live. GitHub emails the pusher. What a failure leaves behind: before migrate (env check, `vercel pull`, `vercel build`), nothing changed (the build runs first so a build error never leaves the database ahead of the code); at migrate or later, the database is ahead of the live code (safe, since migrations are additive), and a failure at roles or sync config leaves those unchanged or partly applied; at deploy, the new code isn't live on the domain; at promote, `vercel deploy --prod` may already have moved the domain, so the rollback runs as after a smoke failure. Look at the run's failed step:

| Step      | Usual causes                                                                                                                                                                                                                                                            |
| --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| env check | a missing or malformed secret: the log names the variable (never the value)                                                                                                                                                                                             |
| migrate   | a migration error, or `MIGRATIONS_DATABASE_URL` wrong. All pending migrations run in one transaction. `55P03`: a lock wait passed 5 s; rerun. Skipped migrations (`db:migrate:skipped`): the newer ones stay applied, so give the skipped one a newer `when` and push.  |
| roles     | a stream column the schema doesn't have, a `*` in `sync-config.yaml`, or a synced table the replication role can't `SELECT *` (add its columns to the stream or to `REPLICATION_WHOLE_TABLES`). A warning naming an `ALTER ROLE`: run it as the owner.                  |
| powersync | the instance id or token, or the instance not set up yet (it must be deployed once in the dashboard), or a sync config PowerSync rejects                                                                                                                                |
| vercel    | pull, build (before migrate: a build error stops the run with the database untouched; reproduce with `pnpm build`), deploy or promote: the token or project ids                                                                                                         |
| smoke     | the check's table names what failed: `home` (status or security headers), `jwks`, `rpc-unauthenticated`, `cron-locked` (every cron route answers 401), `mcp-unauthenticated` (`/mcp` without a token is 401 with `resource_metadata`), `powersync`, `noindex` (staging) |

- **Promote or smoke fails after the Vercel deploy:** the new code was live for a moment; the run's last step (`vercel rollback <id>`) puts the domain back on the deployment the run noted as live before it deployed (its "Vercel's live deployment" step), the migration stays applied, and the job still fails. The rollback needs that deployment named: a bare `vercel rollback` only reports the rollback status. If no deployment was live (the first deploy; that step warns), there is nothing to return to; if the rollback step itself failed, roll back in Vercel by hand (_Rollback_, above). Then investigate. A failing check is retried for about two minutes first (the canonical host can serve the previous deployment for a few seconds, so a new route reads 404); the table shows the attempts a check took.
- **A 503 "configuration is incomplete":** the server's own env check; Vercel's function log names the variables. Fix them in Vercel and redeploy.
- Connection timeouts right after a quiet spell: the Neon compute waking (see Neon, step 7).
