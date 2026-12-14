## No-go areas

Caretook's own, on top of Risa's:

- `packages/data` services, models and permissions (RBAC in SQL);
- sync: PowerSync, `lib/<area>/*.sync.ts`, the upload path;
- Yjs and live notes;
- migrations and the schema;
- auth (`packages/auth`, Better Auth config, sign-in and sign-out);
- a send's retries: its ids and attempts, and what stays on the device when it fails;
- `apps/web/app/root.tsx`, a layout's `ErrorBoundary` and the app's oRPC client (`lib/core/rpc.ts`);
- the CSP (`securityHeaders.ts`) and the service worker.

## Done referees

Caretook's own, on top of Risa's:

- ESLint, the `i18next` literal-text rule included;
- `pnpm typecheck`;
- a named Vitest test file;
- a named browser check.

Not a golden file: Caretook keeps no text-to-text tests (the user, 2026-12-08).

## Code checks

- **Health data that isn't fictional** in a test, seed or fixture: a blocker.
