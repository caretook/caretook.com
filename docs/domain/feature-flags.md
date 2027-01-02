# Feature flags

Release flags hide unready work so a release to production can go out without it: the area's rules and the guide for putting work behind a flag. Part of the [app shell](app-shell.md).

- **What a flag is for:** unready work only, fixed per environment. Never per group or per user, never switched in production without a release, no outside flag service, no database or server check (an unready feature's API stays reachable).
- **The module** (`lib/app-shell/flags.ts`, client-safe, the same on web and native): the registry `FLAGS` (name → `{ description, production }`), the resolver `flagOn`, `isFlagOn`, `useFlag`, and the per-device overrides (`caretook:flags`, a name-to-boolean map; `setFlagOverride`, `clearFlagOverrides`, `subscribeFlags`; `subscribeStore` adds other tabs). Storage that is missing, throws or holds malformed JSON reads as no overrides and warns once per stored value, naming the key.
- **The environments** (`APP_ENV`, read when called): outside production (dev, staging, tests, check builds, an unset `APP_ENV` but in a native release build) every flag is on, and a tester can switch one off and on for this device on the Flags settings page. Production and the demo are fixed (`flagsTestable`: `isDemoEnv` from `@caretook/data/deployedEnvs`, and `production`): each flag's own `production` value, overrides never read, no Flags page. The server renders the default, so SSR and hydration agree.
- **The switches** (`routes/app/settings/flags/FlagSwitches.tsx`): a `CheckField` per flag; a change stores an override only when it differs from `flagOn`'s default (else drops it), a changed mark in the field's help, and Reset while the registry has an override.
- **The Flags page** (`/app/settings/flags`, last in account settings): listed only where `flagsTestable` holds (`accountSettings(appEnv)` in `settingsPages.ts`; `ACCOUNT_SETTINGS` is its build-time list); its `clientLoader` throws a 404 in production and the demo, so the URL is closed there too.
- **Native:** reads `APP_ENV` the same way; a release build (`BUILD_TARGET=native`, not dev) with it unset counts as production (B-2677).

## Putting work behind a flag

1. Add an entry to `FLAGS` with a description and `production: false`.
2. Check it with `useFlag("name")` in screens (live: follows the Flags page and other tabs) and `isFlagOn("name")` elsewhere (loaders, Jot, search).
3. Flag every way in, not just the screen: links, menu items, search results, Jot commands, nudges, redirects. A path left open reaches the unready feature in production.
4. Tests pass their own registry (`flagOn(registry, …)`, `useFlag(name, registry)`) with fictional flags; `FLAGS` holds only real ones.

## The flags now

**On in production for the store release** (B-5283), all but `listAsk`, `nutritionScan`, `usageCounts` and `jotMicAndroid`; that release isn't promoted before the user has answered B-4742 ([ops](../../ops/runbook.md)). A change to which are on is read against [the App Store's answers](../../ops/app-store.md).

- **`labelScan`, `listScan`, `labScan`** ([scan](scan.md), B-3512): a label into the form; a list or a page of contacts, by camera, photo, PDF or pasted text, and Jot's Scan button; a lab report into its entry. `ScanButton` shows nothing where its way is off (`scans`, `pastes`), and the scan screens are handed only the readers that are on, so a label is not read through the list's flag nor a list through the label's.
- **`listAsk`** ([scan](scan.md)): one question for a scanned medication list (the lines nothing read, word for word, and whether any stops or changes a medication) in place of holding every row for them; a No ticks the rows read whole. Off in production until tried on real lists.
- **`nutritionScan`** ([a food's package](scan-food.md), B-4631): Jot's scanner reads a Nutrition Facts panel into a food or drink entry. Off in production until the user has tried it on their phone; off, a food's package is read as it was before.
- **`cuffScan`, `oximeterScan`, `thermometerScan`, `scaleScan`** ([a device's display](scan-displays.md); B-3472, B-3696): that device's numbers read from its photo, on iPhones with Apple's own model; off, the photo is taken all the same and its numbers typed. One a kind, so a kind that fails its photos can go off alone. Only a release built with Xcode 27 reads any.
- **`jotMic`, `jotMicAndroid`** ([Jot's microphone](jot-microphone.md)): Android's stays off in production until a try on a phone passes (B-5110).
- **`paperwork`** ([paperwork](paperwork.md), B-3474): every way to add a paper (the timeline's add menu, `/entries/new?kind=paperwork`); a paper that exists always shows, so none is seeded.

## Left out of the store apps

Apple bans an app from holding hidden or switched-off features (guideline 2.5.19), so a production build of the phone apps leaves out `listAsk` and `usageCounts` whole (B-5300), `nutritionScan`'s words and way in, the iPhone's `jotMicAndroid` too (B-5318), and the sentences that say Google Calendar is coming (B-5326). Comments in the sources mark the lines (`// store-build: …` to `// store-build end`; `store-build(ios):` for the iPhone app alone); no other build sees them. `scripts/build/leftOut.mjs` takes them out and refuses a build whose files still hold their words, events or names. To ship one in the apps, delete its marks and its names there. `nutritionScan` has a fourth piece that carries no marks: the iPhone's camera prompt (`Info.plist`, both `InfoPlist.strings`) names food labels. So before a store archive, its switch, marks, names there and that prompt go together: all on, or all out. The list reader's own branches on its `ask` option stay in: no words, nothing on screen, no way to turn them on.

## Shipping it

In the release that turns the feature on for good, remove its entry from `FLAGS` and every check of it: a flag lives only until its feature ships. (`production: true` is for a flag kept briefly after it ships, say to watch it in production before the cleanup.)
