# Caretook: Project Context

The **core**: every session's rules, and pointers to other docs. ✅ built · 🟡 proposed · ❓ open.

## Working rules

- **Build only what the user asks for.** Planned work is in the backlog and PRDs; start one only when the user says so.
- **No new dependencies without the user's approval.** Pin approved ones exactly (`scripts/build/pins.test.mjs` refuses ranges).
- **Commit only when the user explicitly asks** ("run before committing" isn't asking). Exceptions: loops on their `slice/` branch; `risa backlog`; an orchestrator's `risa land` on the user's word (or landing mode). Never commit on `staging`/`main`.
- **Small changes go straight onto `dev`** in the main checkout (docs, tooling, config, small fixes). Work needing a stack, running alongside other work, touching a running PRD's hot file or adding a migration is a PRD or fixes slice; a small fix in its own worktree is a [hotfix](docs/agents/hotfix.md). **Unsure? Ask.**
- **Checks** before handing off: only Markdown or tooling (`scripts/project/`, `.githooks/`, `risa.json`): `pnpm exec prettier --check <files>` and `pnpm test:tooling`; only pictures or `docs/brand/`: [these](docs/agents/check.md); all else, even a comment: `pnpm check` (`risa check` in a worktree).
- **Commit subjects are Conventional Commits**, merges included (the hook refuses others): `<type>(<scope>)!: <description>`. Types: `feat` (user-visible), `fix`, `docs` (plans, AGENTS.md, `docs/`), `test`, `refactor`, `perf`, `style`, `build`, `ci`, `chore` (tooling, syncs, backlog), `revert`. Scope: the PRD topic, else the area. Backlog ids in parentheses at the end; `!` and a `BREAKING CHANGE:` footer if breaking. A merge says what it brings: `feat(app-shell): theme choice (slice 2, B-8)`.
- **All seed and test data is fictional.** No real health information, even anonymized.
- **At landing:** an area's lasting decisions go into its area doc, process into the role's doc (the generic one, Risa's `loops/docs/`, when any repo would need it, else Caretook's file in `risa.json`'s `roles`), and only rules every session needs into this core. Delete what went stale.

## Branches and roles

- `main` (live) and `staging` change only by PR on GitHub. `dev` is the trunk. `prd/<topic>` (an orchestrator's), `slice/<topic>/<n>` (a loop's), `plan/<topic>` (docs) and `hotfix/<name>` land in `dev` through `risa land`: `prd/` by a Codex-reviewed PR, a hotfix by PR or locally (ask).
- **The main checkout is the user's and stays on `dev`.** Agents reach it only via `risa backlog`, `risa dev-sync` and `land`.
- Each role has a doc (`risa doc <role> [section]`); your prompt names yours.

## Review guidelines

Codex, on PRs into `dev`: review code, not docs prose. Codex and slices check the [bug kinds](docs/bug-kinds.md), the _Compliance_ rules, non-fictional test data.

## Product and stack

Mobile-first tools for caretakers: a timeline (real-time **and** offline sync is a hard requirement), medications, providers, calendars; later AI.

- ✅ **TypeScript 5.9**, types inferred end to end (no codegen). **pnpm 12.21.0** workspaces on **Node 24**. pnpm settings only in `pnpm-workspace.yaml` (no `.npmrc`; unknown keys fail); keep `minimumReleaseAge` (wait a day for a new package); build scripts need `allowBuilds` (only `esbuild`).
- ✅ **ESLint 10** (type-aware; `jsx-a11y` as is, not the `-x` fork without the user), **Prettier 3** (width 110), **Vitest 5** projects ([loop](docs/agents/loop.md#tests)).
- ✅ **React Router 8.5.1** (framework mode), Vite 8, **Tailwind v4 + daisyUI 5**, **React Aria Components** only where HTML falls short and only in `ui/`, `lucide-react`; native elements first (`<dialog>` for confirms); **Drizzle 0.45**, Zod 4, **oRPC 1.16.2**, **Better Auth 1.7.25**, **PowerSync** web 2.7.2, **Yjs 13.6.33**, **Tiptap 3.34.0**, **rrule 2.8.1**, **i18next 27.2.10**, **react-i18next 18.0.3**, **ical-generator 11.1.4**, **@googleapis/calendar 20.2.0**, **google-auth-library 11.3.4** (last three server only).
- ✅ Playwright, print CSS, Capacitor 9. 🟡 The Vercel AI SDK.

## Architecture

- **Two targets** (`BUILD_TARGET`): **web** (SSR on Vercel) and **native** (a static Capacitor SPA). `/app/*`, `/sign-in`, `/sign-out` are shared; `/`, `/api/auth/*`, `/rpc/*` web only. **Shared routes never export a server `loader` or `action`** (`clientLoader`/`clientAction`, local database, oRPC); `HydrateFallback` only in `root.tsx`.
- **Data** ([data-layer](docs/domain/data-layer.md)): `@caretook/data` is server only (`/schema`, `/domain`, `/errors`, `/permissions`, `/series` are client-safe; pure logic lives in `/domain`). Errors are returned; models enforce RBAC in SQL; **write through the services**; UUID keys, `timestamps`, `audits`.
- **Sync** ([sync](docs/domain/sync.md)): Postgres is the truth; devices keep a PowerSync SQLite copy and upload through our API. Last write wins per row; live notes merge through Yjs. Device queries are `lib/<area>/*.sync.ts`. Screens read the local database; server work is oRPC ([api](docs/domain/api.md)).
- **Hosting** ([ops](ops/runbook.md)): Vercel, Neon, PowerSync Cloud; staging and production, deployed only by `deploy.yml`. Migrations stay additive (expand, contract later).

## Compliance

✅ **Outside HIPAA scope** (no BAAs or covered entities). The FTC Health Breach Notification Rule and state laws (Washington's MHMDA) apply: no ad or analytics tools that see health data; consent before sharing; user data deletion ([group data](docs/domain/care-groups.md) is the group's); encryption at rest (native: none until PowerSync can, B-145); AI vendors that don't retain or train on our data.

## Commands

From the repo root, after `nvm use`: `pnpm dev`, `build`, `build:native`; `pnpm datastore:start` (migrate, seed), `reset`, `generate`, `start:test`; `pnpm lint`, `format`, `typecheck`, `test`, and `pnpm check` (all); `test:jot` (Jot's); `pnpm log` (no backlog commits unless `--grep`); `pnpm docs:budget`, `build:budget`; `risa backlog`, `risa help`; `pnpm deploy:env`, `db:roles`, `db:access` ([ops](ops/runbook.md)); `pnpm hooks:install` (once).

## Area index

A slice's `Reads` names its docs. A new area adds a doc and an entry.

- **Roles** (`risa doc <role>`; a `Reads` naming a role's file means this): loop, orchestrator (and the rules across PRDs), planner, backlog, inbox, hotfix, recovery, machinery (worktrees, leases, sessions, asks), project-config (`risa.json`), orchestration (human guide). [layout](docs/layout.md): where code lives.
- **UI:** [components](docs/domain/components.md) (any UI, component tests), [ui-kit](docs/domain/ui-kit.md) (the `ui/` primitives), [app-shell](docs/domain/app-shell.md) (`/app` frame, theme, group route, `appUrls`, settings, flags), [marketing](docs/domain/marketing.md) (public pages), [docs-site](docs/domain/docs-site.md).
- **Features:** [timeline](docs/domain/timeline.md), [live-notes](docs/domain/live-notes.md), [care-groups](docs/domain/care-groups.md) (roles, permissions, invites), [calendars](docs/domain/calendars.md) (feed, reminders, Google), [providers](docs/domain/providers.md), [medications](docs/domain/medications.md), [scan](docs/domain/scan.md) (reading a label), [lab-results](docs/domain/lab-results.md), [appointments](docs/domain/appointments.md), [care-periods](docs/domain/care-periods.md), [todos](docs/domain/todos.md), [tags](docs/domain/tags.md), [profiles](docs/domain/profiles.md), [search](docs/domain/search.md), [assistant](docs/domain/assistant.md) (quick entry), [connectors](docs/domain/connectors.md) (MCP), [booklet](docs/domain/booklet.md) (print), [documents](docs/domain/documents.md).
- **Platform:** [platform](docs/domain/platform.md) (who may import whom), [api](docs/domain/api.md), [data-layer](docs/domain/data-layer.md), [sync](docs/domain/sync.md), [auth](docs/domain/auth.md), [native](docs/domain/native.md), [notifications](docs/domain/notifications.md) (email), [admin](docs/domain/admin.md) (`/admin`, audit), [apps](docs/domain/apps.md) (OIDC for our apps), [security-headers](docs/domain/security-headers.md), [usage-analytics](docs/domain/usage-analytics.md), [i18n](docs/domain/i18n.md) (catalogs), [ops](ops/runbook.md) (deploys, secrets).
