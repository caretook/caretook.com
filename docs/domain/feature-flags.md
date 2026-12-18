# Feature flags

Release flags hide unready work so a release to production can go out without it: the area's rules and the guide for putting work behind a flag. Part of the [app shell](app-shell.md).

- **What a flag is for:** unready work only, fixed per environment. Never per group or per user, never switched in production without a release, no outside flag service, no database or server check (an unready feature's API stays reachable).
- **The module** (`lib/app-shell/flags.ts`, client-safe, the same on web and native): the registry `FLAGS` (name → `{ description, production }`), the resolver `flagOn`, `isFlagOn`, `useFlag`, and the per-device overrides (`caretook:flags`, a name-to-boolean map; `setFlagOverride`, `clearFlagOverrides`, `subscribeFlags`; `subscribeStore` adds other tabs). Storage that is missing, throws or holds malformed JSON reads as no overrides and logs a `console.warn` naming the key.
- **The environments** (`APP_ENV`, read when called): outside production (dev, staging, tests, check builds, an unset `APP_ENV`) every flag is on, and a tester can switch one off and on for this device on the Flags settings page. Production and the demo are fixed (`flagsTestable`: `isDemoEnv` from `@caretook/data/deployedEnvs`, and `production`): each flag's own `production` value, overrides never read, no Flags page. The server renders the default, so SSR and hydration agree.
- **The switches** (`routes/app/settings/flags/FlagSwitches.tsx`): a `CheckField` per flag; a change stores an override only when it differs from `flagOn`'s default (else drops it), a changed mark in the field's help, and Reset while the registry has an override.
- **The Flags page** (`/app/settings/flags`, last in account settings): listed only where `flagsTestable` holds (`accountSettings(appEnv)` in `settingsPages.ts`; `ACCOUNT_SETTINGS` is its build-time list); its `clientLoader` throws a 404 in production and the demo, so the URL is closed there too.
- **Native:** the native build reads `APP_ENV` the same way. A native release build must set `APP_ENV=production`, or it counts as outside production and shows unready work (B-564, App-store prerequisites for the Capacitor apps).

## Putting work behind a flag

1. Add an entry to `FLAGS` with a description and `production: false`.
2. Check it with `useFlag("name")` in screens (live: follows the Flags page and other tabs) and `isFlagOn("name")` elsewhere (loaders, Jot, search).
3. Flag every way in, not just the screen: links, menu items, search results, Jot commands, nudges, redirects. A path left open reaches the unready feature in production.
4. Tests pass their own registry (`flagOn(registry, …)`, `useFlag(name, registry)`) with fictional flags; `FLAGS` holds only real ones.

## Shipping it

In the release that turns the feature on for good, remove its entry from `FLAGS` and every check of it: a flag lives only until its feature ships. (`production: true` is for a flag kept briefly after it ships, say to watch it in production before the cleanup.)
