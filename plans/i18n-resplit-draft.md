# Re-split of slices 3 to 7 (draft, 2026-11-30)

How it was counted: a TypeScript AST pass over the non-test `.ts`/`.tsx` files of `apps/web/app/routes/{app,account,connectors}`, `components` and `lib` (as of efef91fe4, before slice 12 merges): JSX text, word attributes and literals or templates that read as words. Left out: `.sync.ts` files (SQL; their refusals are slice 13's), suggestion lists, thrown errors. Tokens = 40k fixed (cold start, docs, checks, hand-off) + 0.28k per kB of files with strings + 0.11k per string (two catalog entries and the edit). The rate isn't calibrated against a finished sweep: recheck after wave 5. Slice 12 will lower some counts (its builders, `components/repeat`, tags, `lib/`).

The fields lines below name no build files in backticks beyond examples: `check-plan.mjs` counts files only in a bold "What to build" paragraph, which this plan doesn't use, so it can't judge a sweep's file count; the sizes above do.

## 1. State-table rows (replacing the rows of 3 to 11 and 12; 1 and 2 stay)

| Slice | Wave | State       | Merge into `prd/i18n` (slice commits) |
| ----- | ---- | ----------- | ------------------------------------- |
| 12    | 3    | started     |                                       |
| 13    | 4    | not started |                                       |
| 14    | 5    | not started |                                       |
| 15    | 5    | not started |                                       |
| 16    | 5    | not started |                                       |
| 17    | 5    | not started |                                       |
| 18    | 6    | not started |                                       |
| 19    | 6    | not started |                                       |
| 20    | 6    | not started |                                       |
| 21    | 6    | not started |                                       |
| 22    | 7    | not started |                                       |
| 23    | 7    | not started |                                       |
| 24    | 7    | not started |                                       |
| 25    | 7    | not started |                                       |
| 26    | 8    | not started |                                       |
| 27    | 8    | not started |                                       |
| 28    | 8    | not started |                                       |
| 29    | 8    | not started |                                       |
| 8     | 9    | not started |                                       |
| 9     | 9    | not started |                                       |
| 10    | 9    | not started |                                       |
| 30    | 9    | not started |                                       |
| 31    | 10   | not started |                                       |
| 11    | 11   | not started |                                       |

## 2. Waves and ownership (replacing the lines of waves 4 to 6 and "Ownership")

- **Wave 4: slice 13** (the sweeps' ground: every shared file, registered and split, so the sweeps are file-disjoint).
- **Wave 5: slices 14, 15, 16, 17** (shared pieces: entries; events and care periods; todos and tags; medications).
- **Wave 6: slices 18, 19, 20, 21** (frame; providers; profile; account settings).
- **Wave 7: slices 22, 23, 24, 25** (medication screens; quick entry; timeline; entry page).
- **Wave 8: slices 26, 27, 28, 29** (timeline forms; Planner and todos; group settings; joining, setup and conditions).
- **Wave 9: slices 8, 9, 10, 30** (emails and invites; calendar text; the public site; search, calendar settings and connectors).
- **Wave 10: slice 31** (the booklet; it ends the sweeps with the every-folder check).
- **Wave 11: slice 11** (close out).
- **Ownership:** a slice owns exactly the paths and namespaces (English and Spanish) its _Owns_ line names, and its own list in `scripts/eslint/translated/`; nothing else. Namespaces: 13: `consents`; 14: `entries`; 15: `events`, `carePeriods`; 16: `todos`, `tags`; 17: `medications`; 18: `frame`; 19: `providers`; 20: `profile`; 21: `settings`; 22: `medicationPages`; 23: `jot`; 24: `timeline`; 25: `entryPage`; 26: `timelineForms`; 27: `planner`; 28: `groupSettings`; 29: `joining`, `setup`; 30: `search`, `connections`; 31: `booklet`; 8: `emails`; 9: `calendar`; 10: `marketing`. The registration files, `common`, `labels`, `errors`, `consents`, the glossary, `components/ui`, `components/i18n`, `lib/i18n` and `packages/data` (but a slice's own namespaces) belong to slices 12 and 13: a sweep reports a gap in its hand-off, keeps a word it needs in its own namespace, and lists glossary additions for the orchestrator to append at the wave boundary.

Put _Standing rules_ (section 4) after _How to run this plan_, before slice 1. In the "The lint rule" line, "for the folders it owns" also means "in its own list under `scripts/eslint/translated/`".

## 3. Replaced sections (each replaces the whole old section)

## Slice 3: The app frame and groups (retired)

Replaced by slices 18 (frame), 21 (settings), 28 (group settings, members) and 29 (account routes) (2026-11-30).

## Slice 4: The timeline (retired)

Replaced by slices 14, 24, 25, 26 (timeline and entries) and 23 (quick entry) (2026-11-30).

## Slice 5: Medications (retired)

Replaced by slices 17 and 22 (2026-11-30).

## Slice 6: The Planner side (retired)

Replaced by slices 15 (events, repeats, care periods), 16 and 27 (todos, tags, Planner) and 19 (providers) (2026-11-30).

## Slice 7: The rest of the app (retired)

Replaced by slices 20 (profile, emergency list), 29 (conditions), 30 (search, calendar settings, connectors) and 31 (booklet) (2026-11-30).

## 4. New sections

## Standing rules (slices 14 to 31)

- **Text:** every user-facing string of the owned folders, plain `.ts` files included (the guard doesn't see those: list in the hand-off the literal strings left in them and why), route `meta` titles through slice 13's title helper. English stays word for word; no test's expected text changes.
- **Dates, numbers, lists, plurals** through `useFormat`, `lib/core/format` and plural keys; whole sentences, no concatenation. `routes/` builders slice 12 left are the owner's.
- **A builder called from another slice's files** keeps its callers working: a new translate or language parameter is optional and defaults to the language in use (`textOf`), or to English where a server or the connector calls it. Callers outside the owned folders that should pass it are listed under _Callers_ in the hand-off; slice 11 finishes them.
- **Messages:** only the kit's fields, error `Message`s and `errorText` translate what they're given; a message shown another way goes through `messageText` or becomes a key.
- **Suggestion lists** that fill in what people write (medication names, allergens, conditions, specialties) and English recognizers (event titles, the quick entry vocabulary) stay English; the hand-off names them.
- **Spanish** follows the glossary; `reviewed: false`.
- **Standing user stories** (every slice, for its own folders): 1, 10–13, 18–25, 48. The slice named in _Coverage_ proves each.
- **Standing acceptance criteria:** the lint rule is on, as an error, for every owned folder, with any disable justified in the hand-off; no hardcoded locale or hand-rolled plural remains in them; the hand-off has a _Review_ list of Spanish entries the loop was unsure of (medical, consent and gendered wording called out); every existing test passes with its expected text unchanged; `pnpm check` and `pnpm test:components --changed prd/i18n` pass, and `pnpm build:budget` if a layout, `components/shell` or `lib/app-shell` changed.
- **Over budget:** commit complete folders only, turn the guard on for those, and hand back the rest by name; never leave a folder half in the catalog.

---

## Slice 13: The sweeps' ground

Stack: no · Model: opus · Reads: docs/domain/components.md, docs/domain/data-layer.md, docs/domain/care-groups.md, docs/domain/i18n.md · Tests: unit, component · Blocked by: 12 · Check: packages/data/src/i18n/consents.test.ts

**User stories:** 21, 48 (proved here).

**Owns:** `packages/data/src/i18n/` (its registration files, every stub, `errors`), `scripts/eslint/text-guard.mjs`, the new `scripts/eslint/translated/`, a new title helper in `lib/app-shell`. Size: about 25 new namespaces' stubs, 32 messages and 6 consent texts, about 75k tokens. If it won't fit, hand back part 4 last (parts 1, 2 and 5 block every sweep).

### What to build

Everything the sweeps would otherwise all edit, so that no two of them share a file. It extracts no screen's text. Start by reading what slice 12 moved (its hand-off) and follow it.

1. **Namespaces:** an empty stub, English and Spanish, of every namespace the sweeps and slices 8 to 10 own (_Ownership_ lists them), registered once wherever slice 12 left registration (`types.ts`, the index, `server.ts`, the Spanish text chunks). `joining`, `consents` and `marketing` load with the signed-out pages, `emails` and `calendar` on the server only, the rest with the app. A stub a sweep fills needs no other file edited. Slice 12's `labels` and `common` split stays as it is.
2. **The guard:** `TRANSLATED_FILES` becomes the sum of one list per owning slice, a file each in `scripts/eslint/translated/` (empty here, named by the slice's first namespace); a slice edits only its own. The tests that name untranslated files as examples move to dev routes, which stay untranslated.
3. **Titles:** one helper for a page's `meta` title (the words, an optional section, "· Caretook"; the name is never translated), with unit tests. Each route's owner adopts it.
4. **Device refusals:** the messages the local writes (`lib/**/*.sync.ts`) return and no `errors` entry holds yet (32 counted on 2026-11-30, such as "That med time is gone. It may have been deleted.") get Spanish in `errors`, matched by their English like the rest, with a test that takes them from the code. The sweeps don't edit `errors` or the `.sync.ts` messages.
5. **Consents:** the new namespace `consents` holds the English of `CONSENT_TEXT`, `ATTESTATION_TEXT`, `SHARED_WITH_MEMBERS`, `DETAILS_CONSENT_TEXT`, `CONNECTOR_CONSENT_TEXT` and the legal checkbox's parts with a Spanish rendering, and a test that its English equals the constants. The constants and their versions don't change; the server, the connector and records keep using them. All of it is on the legal-review list.

### Acceptance criteria

- [ ] Unit tests: `consents`' English equals each versioned constant; every device refusal in `lib/**/*.sync.ts` has Spanish; the title helper.
- [ ] Every namespace in _Ownership_ is registered once and passes `typecheck` and the parity test while empty.
- [ ] No sweep needs to edit a registration file, `text-guard.mjs`, `common`, `labels`, `errors` or `consents` (shown in the hand-off by filling one stub and reverting).
- [ ] The _Review_ section lists `consents` for legal review.
- [ ] `pnpm build:budget` passes, with the sizes in the hand-off.
- [ ] Every existing test passes with its expected text unchanged (the guard's two example paths aside). `pnpm check` passes.

**Blocked by:** slice 12. **Blocks:** slices 8–11 and 14–31.

---

## Slice 14: Entries, shared

Stack: no · Model: opus · Reads: docs/domain/components.md, docs/domain/timeline.md, docs/domain/live-notes.md, docs/domain/i18n.md · Tests: unit, component · Blocked by: 13 · Check: apps/web/app/lib/timeline/entryLabels.test.ts

**User stories:** 10 (proved here), and the standing ones (_Standing rules_).

**Owns:** `components/entry/`, `components/notes/`, `components/members/`, `lib/timeline/`, `lib/live-notes/`, `routes/app/groups/settings/symptoms/` (under `apps/web/app/`); namespaces `entries`. Size: 122 strings in 27 files (123 kB), about 88k tokens.

### What to build

Extract every user-facing string these folders own, in both languages, under the _Standing rules_. The shared entry rows, menus, dialogs and the remind-me sheet; the live-note editor's chrome, mentions and "live now"; the timeline's pure wording (labels, day headings, jumps, origins); the Symptoms settings page.

### Acceptance criteria

- [ ] The standing criteria (_Standing rules_).
- [ ] Unit tests: entry labels and day headings in `es`, with the weekday and month in Spanish order.

**Blocked by:** slice 13. **Blocks:** slices 11, 18, 19, 20, 21.

---

## Slice 15: Events, repeats and care periods

Stack: no · Model: opus · Reads: docs/domain/components.md, docs/domain/appointments.md, docs/domain/care-periods.md, docs/domain/i18n.md · Tests: unit, component · Blocked by: 13 · Check: apps/web/app/lib/appointments/repeatChoice.test.ts

**User stories:** the standing ones (_Standing rules_).

**Owns:** `components/repeat/`, `components/schedule/`, `components/care-periods/`, `lib/appointments/`, `lib/care-periods/`, `routes/app/groups/period/`, `routes/app/groups/periods/` (under `apps/web/app/`); namespaces `events`, `carePeriods`. Size: 174 strings in 29 files (123 kB), about 94k tokens.

### What to build

Extract every user-facing string these folders own, in both languages, under the _Standing rules_. The repeat field, sheet and series scope words, rescheduling, upcoming labels, the visit-prep wording in `lib/appointments`, and care periods (form, list, page, its sheets and titles). The repeat sentences ("every 2 weeks on Monday") are whole-sentence keys with plurals, slice 12's builder; this slice uses it and fills its gaps. `periodSuggestions` reads event titles in English: its patterns stay, the chip it offers is slice 25's.

### Acceptance criteria

- [ ] The standing criteria (_Standing rules_).
- [ ] Unit tests for the repeat sentences in both languages: daily, weekly on several days, every n weeks, monthly on a date, monthly on the last weekday (a case slice 12 already tests is named in the hand-off, not repeated).

**Blocked by:** slice 13. **Blocks:** slices 11, 18, 19, 20, 21.

---

## Slice 16: Todos and tags, shared

Stack: no · Model: opus · Reads: docs/domain/components.md, docs/domain/todos.md, docs/domain/tags.md, docs/domain/i18n.md · Tests: unit, component · Blocked by: 13 · Check: apps/web/app/components/todos/todoRow.browser.test.tsx

**User stories:** 12 (proved here), and the standing ones (_Standing rules_).

**Owns:** `components/todos/`, `components/tags/`, `lib/todos/`, `lib/tags/`, `routes/app/groups/settings/tags/` (under `apps/web/app/`); namespaces `todos`, `tags`. Size: 127 strings in 26 files (98 kB), about 81k tokens.

### What to build

Extract every user-facing string these folders own, in both languages, under the _Standing rules_. The shared todo row, tick and its undo toast, tree, quick add, links and repeat-delete dialog; tag chips, editor, picker, merge and delete dialogs; the Tags settings page; the todo and tag wording in `lib/`.

### Acceptance criteria

- [ ] The standing criteria (_Standing rules_).
- [ ] Unit tests: one and several in `es` for the todo and tag counts this slice extracts.

**Blocked by:** slice 13. **Blocks:** slices 11, 18, 19, 20, 21.

---

## Slice 17: Medications, shared

Stack: no · Model: opus · Reads: docs/domain/components.md, docs/domain/medications.md, docs/domain/i18n.md · Tests: unit, component · Blocked by: 13 · Check: apps/web/app/components/medications/medicationCard.browser.test.tsx

**User stories:** 14, 19 (proved here), and the standing ones (_Standing rules_).

**Owns:** `components/medications/`, `lib/medications/` (under `apps/web/app/`); namespaces `medications`. Size: 147 strings in 22 files (96 kB), about 83k tokens.

### What to build

Extract every user-facing string these folders own, in both languages, under the _Standing rules_. The medication card, form, schedule and interval fields, status actions, dose marks, pass card, allergies and conditions regions, and the wording in `lib/medications`. Units stay the user's choice. The name and allergy suggestion lists stay English (see _Standing rules_).

### Acceptance criteria

- [ ] The standing criteria (_Standing rules_).
- [ ] The hand-off's _Review_ section lists every medical term's Spanish in `medications`.

**Blocked by:** slice 13. **Blocks:** slices 11, 18, 19, 20, 21.

---

## Slice 18: The app frame

Stack: no · Model: opus · Reads: docs/domain/components.md, docs/domain/app-shell.md, docs/domain/care-groups.md, docs/domain/sync.md, docs/domain/i18n.md · Tests: unit, component · Blocked by: 14, 15, 16, 17 · Check: apps/web/app/routes/app/layout/appLoading.browser.test.tsx

**User stories:** 9, 22 (proved here), and the standing ones (_Standing rules_).

**Owns:** `routes/app/layout/`, `routes/app/home/`, `routes/app/groups/layout/`, `routes/app/groups/index/`, `routes/app/groups/new/`, `components/brand/`, `components/shell/`, `components/groups/`, `lib/app-shell/`, `lib/sync/`, `lib/core/`, `lib/care-groups/`, `root.tsx` (under `apps/web/app/`); namespaces `frame`. Size: 146 strings in 26 files (105 kB), about 86k tokens.

### What to build

Extract every user-facing string these folders own, in both languages, under the _Standing rules_. The `/app` layout, navigation, group menu and user menu, sync and offline notices, update notice, pull to refresh, home, creating a care group, nudges and the getting-started card's words, "Changes not saved" wording, "Former member", and root's error page. Keep `frame` small: it is in the `app` budget group.

`AppLoading`'s `STARTUP_WORDS` (and its bar's label) with this hydration plan: both languages' words sit in `lib/sync/startup.ts` as a `Record<Language, …>` (a new language fails `typecheck`), not in a catalog, because the Spanish chunk arrives too late. The first render, on the server and the device alike, uses the shell's own `<html lang>`, so hydration always matches, whichever language's shell the service worker kept; an effect after hydration switches to the resolved language. The native file's shell is `en`, so it starts English and switches. The exported `STARTUP_WORDS` the tests read stays the English map.

### Acceptance criteria

- [ ] The standing criteria (_Standing rules_).
- [ ] Component tests: the start-up screen in a Spanish shell is Spanish at first render with no hydration warning; in an English shell with Spanish resolved it switches after hydration; English is unchanged.
- [ ] The hand-off gives entry, root and app sizes before and after (`pnpm build:budget`).

**Blocked by:** slices 14, 15, 16, 17. **Blocks:** slices 11, 22, 23, 24, 25.

---

## Slice 19: Providers

Stack: no · Model: opus · Reads: docs/domain/components.md, docs/domain/providers.md, docs/domain/i18n.md · Tests: unit, component · Blocked by: 14, 15, 16, 17 · Check: apps/web/app/routes/app/groups/providers/providers.browser.test.tsx

**User stories:** 24 (proved here), and the standing ones (_Standing rules_).

**Owns:** `components/providers/`, `components/contact/`, `lib/providers/`, `routes/app/groups/providers/`, `routes/app/groups/provider/` (under `apps/web/app/`); namespaces `providers`. Size: 167 strings in 28 files (124 kB), about 93k tokens.

### What to build

Extract every user-facing string these folders own, in both languages, under the _Standing rules_. The directory, a provider's page, forms, import and mention sheets, pickers, contact actions and phone fields. `SPECIALTY_SUGGESTIONS` stays English (see _Standing rules_).

### Acceptance criteria

- [ ] The standing criteria (_Standing rules_).

**Blocked by:** slices 14, 15, 16, 17. **Blocks:** slices 11, 22, 23, 24, 25.

---

## Slice 20: The profile and the emergency list

Stack: no · Model: opus · Reads: docs/domain/components.md, docs/domain/profiles.md, docs/domain/i18n.md · Tests: unit, component · Blocked by: 14, 15, 16, 17 · Check: apps/web/app/lib/profiles/emergencyList.test.ts

**User stories:** 13 (proved here), and the standing ones (_Standing rules_).

**Owns:** `lib/profiles/`, `routes/app/groups/profile/` (but not its conditions/) (under `apps/web/app/`); namespaces `profile`. Size: 162 strings in 27 files (113 kB), about 89k tokens.

### What to build

Extract every user-facing string these folders own, in both languages, under the _Standing rules_. The profile page, its sections and forms (basics, contact, insurance, emergency, allergies), vital averages, its print page's own words, and the wording in `lib/profiles`. The emergency list's "A and B" joins and count-dependent verbs are list formatting and plural keys (slice 12's builder; this slice uses it and fills its gaps). `CONDITION_NAMES` stays English (see _Standing rules_).

### Acceptance criteria

- [ ] The standing criteria (_Standing rules_).
- [ ] Unit tests for the emergency list's sentences in both languages (one, two and three names; singular and plural verbs; a case slice 12 already tests is named in the hand-off, not repeated).
- [ ] The _Review_ section lists the medical and emergency wording.

**Blocked by:** slices 14, 15, 16, 17. **Blocks:** slices 11, 22, 23, 24, 25.

---

## Slice 21: Account and device settings

Stack: no · Model: opus · Reads: docs/domain/components.md, docs/domain/app-shell.md, docs/domain/auth.md, docs/domain/i18n.md · Tests: unit, component · Blocked by: 14, 15, 16, 17 · Check: apps/web/app/routes/app/settings/settings.browser.test.tsx

**User stories:** 23 (proved here), and the standing ones (_Standing rules_).

**Owns:** `routes/app/settings/`, `components/settings/`, `lib/auth/` (under `apps/web/app/`); namespaces `settings`. Size: 192 strings in 29 files (86 kB), about 85k tokens.

### What to build

Extract every user-facing string these folders own, in both languages, under the _Standing rules_. Account and device settings: units, language, timeline layout, contact, account (name, email, password, two-factor, export, deletion), devices, not saved, theme words, the save-status lines shared by every settings page, and the wording in `lib/auth` (auth messages' remaining words, sign-out). The Language entry's words in the settings list, its save messages and the "· Settings ·" part of the page titles are here.

### Acceptance criteria

- [ ] The standing criteria (_Standing rules_).

**Blocked by:** slices 14, 15, 16, 17. **Blocks:** slices 11, 22, 23, 24, 25.

---

## Slice 22: Medication screens and prints

Stack: no · Model: opus · Reads: docs/domain/components.md, docs/domain/medications.md, docs/domain/providers.md, docs/domain/i18n.md · Tests: component · Blocked by: 18, 19, 20, 21 · Check: apps/web/app/routes/app/groups/medications/medicationsSpanish.browser.test.tsx

**User stories:** 15 (proved here), and the standing ones (_Standing rules_).

**Owns:** `routes/app/groups/medications/`, `routes/app/groups/medication/`, `components/print/medications/`, `components/print/weekly/`, `components/print/controls/` (under `apps/web/app/`); namespaces `medicationPages`. Size: 163 strings in 28 files (134 kB), about 95k tokens.

### What to build

Extract every user-facing string these folders own, in both languages, under the _Standing rules_. The Schedule and Medications tabs, the list and its filters, a medication's page and form routes, med times (passes), allergies, history, and the print views (list, chart, weekly sheet) with the print controls.

### Acceptance criteria

- [ ] The standing criteria (_Standing rules_).
- [ ] A component test renders the medications list in Spanish: type, form and status labels and a plural count are Spanish; a dose amount keeps the user's units.
- [ ] The _Review_ section lists every medical term's Spanish in `medicationPages`.
- [ ] `medicationsSpanish.browser.test.tsx` is new and holds this slice's Spanish render test.

**Blocked by:** slices 18, 19, 20, 21. **Blocks:** slices 11, 26, 27, 28, 29.

---

## Slice 23: Quick entry

Stack: no · Model: opus · Reads: docs/domain/components.md, docs/domain/assistant.md, docs/domain/timeline.md, docs/domain/i18n.md · Tests: unit, component · Blocked by: 18, 19, 20, 21 · Check: apps/web/app/components/quick-entry/quickEntryPlain.browser.test.tsx

**User stories:** 26, 27, 28 (proved here), and the standing ones (_Standing rules_).

**Owns:** `components/quick-entry/`, `lib/assistant/`, `routes/app/groups/jot/` (under `apps/web/app/`); namespaces `jot`. Size: 100 strings in 19 files (83 kB), about 74k tokens.

### What to build

Extract every user-facing string these folders own, in both languages, under the _Standing rules_. Quick entry's own interface (Jot) and its help pages, easy mode's tile wording, and the refusals shown on cards.

The plain box: one switch read from the language, a new pure function in `lib/assistant`. When it isn't English, typed text is saved as a plain note and the box shows no suggestions, preview cards, kind chips, prefix hints, completions, predictions, tips or other parser-driven affordances; its placeholder and help say so plainly. The Jot help pages in Spanish say the same and show no English example lines or word list. English is unchanged. The parser, vocabulary, cheat sheet and time grammar (`packages/data`) are not touched.

### Acceptance criteria

- [ ] The standing criteria (_Standing rules_).
- [ ] A unit test for the switch: `en` keeps the parser; `es` gives the plain mode.
- [ ] A component test: in Spanish, typing "fell at 3pm" and saving makes one note with that text and shows no preview card or suggestion; in English the existing quick entry tests pass unchanged.
- [ ] `quickEntryPlain.browser.test.tsx` is new and holds this slice's Spanish render test.

**Blocked by:** slices 18, 19, 20, 21. **Blocks:** slices 11, 26, 27, 28, 29.

---

## Slice 24: The timeline's screen, Today and the easy timeline

Stack: no · Model: opus · Reads: docs/domain/components.md, docs/domain/timeline.md, docs/domain/live-notes.md, docs/domain/i18n.md · Tests: unit, component · Blocked by: 18, 19, 20, 21 · Check: apps/web/app/routes/app/groups/timeline/timelineSpanish.browser.test.tsx

**User stories:** 11 (proved here), and the standing ones (_Standing rules_).

**Owns:** `routes/app/groups/timeline/`: only `BackToToday.tsx` `DayHeader.tsx` `daySummary.ts` `DaySummaryLine.tsx` `EasyModeToggle.tsx` `EasyNext.tsx` `EasyNow.tsx` `EasyTiles.tsx` `EasyTimeline.tsx` `EasyTodos.tsx` `easyTodoTrees.ts` `easyUpcoming.ts` `LiveNowBanner.tsx` `NewerEntries.tsx` `PassLogItem.tsx` `PeriodMarkerItem.tsx` `removeLast.ts` `RemoveLastEntry.tsx` `route.tsx` `TimelineEntryList.tsx` `TimelineHeader.tsx` `TimelineWelcome.tsx` `TodayCard.tsx` `TodayMedicationsRow.tsx` `TodayRow.tsx` `todayStatus.ts` `useDaySummaryMode.ts` `useEasyTiles.ts` `useEasyTodos.ts` `useEasyUpcoming.ts` `usePassLogRemoval.ts` `useTimelineData.ts` `useTodayCard.ts` `WelcomeCard.tsx` (under `apps/web/app/`); namespaces `timeline`. Size: 80 strings in 25 files (139 kB), about 88k tokens.

### What to build

Extract every user-facing string these folders own, in both languages, under the _Standing rules_. The route, list, day headers and summaries, the Today card, newer entries, live now, welcome, and the easy timeline (now, next, tiles, todos).

### Acceptance criteria

- [ ] The standing criteria (_Standing rules_).
- [ ] A component test renders the timeline in Spanish: the day header, a relative time, a count ("2 …") and an entry kind are Spanish.
- [ ] `timelineSpanish.browser.test.tsx` is new and holds this slice's Spanish render test.

**Blocked by:** slices 18, 19, 20, 21. **Blocks:** slices 11, 26, 27, 28, 29.

---

## Slice 25: The entry page and visit prep

Stack: no · Model: opus · Reads: docs/domain/components.md, docs/domain/timeline.md, docs/domain/live-notes.md, docs/domain/appointments.md, docs/domain/i18n.md · Tests: component · Blocked by: 18, 19, 20, 21 · Check: apps/web/app/routes/app/groups/entry/entry.browser.test.tsx

**User stories:** the standing ones (_Standing rules_).

**Owns:** `routes/app/groups/entry/`, `components/visitPrep/` (under `apps/web/app/`); namespaces `entryPage`. Size: 84 strings in 20 files (106 kB), about 79k tokens.

### What to build

Extract every user-facing string these folders own, in both languages, under the _Standing rules_. The entry page of every kind: header, title and time chips, With row, place, repeat, linked todos, cancelled banner, sharing, the care-period suggestion chip, the print view of an entry, and the visit-prep sheet.

### Acceptance criteria

- [ ] The standing criteria (_Standing rules_).

**Blocked by:** slices 18, 19, 20, 21. **Blocks:** slices 11, 26, 27, 28, 29.

---

## Slice 26: The timeline's forms and filters

Stack: no · Model: opus · Reads: docs/domain/components.md, docs/domain/timeline.md, docs/domain/i18n.md · Tests: unit, component · Blocked by: 22, 23, 24, 25 · Check: apps/web/app/routes/app/groups/timeline/formIssues.test.ts

**User stories:** 20 (proved here), and the standing ones (_Standing rules_).

**Owns:** `routes/app/groups/timeline/`: everything else, with its edit/, new/, new-dose/ and pass/ (under `apps/web/app/`); namespaces `timelineForms`. Size: 139 strings in 26 files (103 kB), about 84k tokens.

### What to build

Extract every user-facing string these folders own, in both languages, under the _Standing rules_. Entry forms of every kind (notes, events, symptoms, vitals, doses, passes), the symptom gate, quick add, the filter sheet and view menu, the day picker, search in the timeline. `formIssues` writes its own messages, which no shared field translates: they become keys here.

### Acceptance criteria

- [ ] The standing criteria (_Standing rules_).
- [ ] Unit tests of `formIssues` in `es`.

**Blocked by:** slices 22, 23, 24, 25. **Blocks:** slices 8, 9, 10, 11, 30.

---

## Slice 27: The Planner and todo screens

Stack: no · Model: opus · Reads: docs/domain/components.md, docs/domain/todos.md, docs/domain/appointments.md, docs/domain/tags.md, docs/domain/i18n.md · Tests: component · Blocked by: 22, 23, 24, 25 · Check: apps/web/app/routes/app/groups/planner/plannerSpanish.browser.test.tsx

**User stories:** the standing ones (_Standing rules_).

**Owns:** `routes/app/groups/planner/`, `routes/app/groups/todo/`, `routes/app/groups/todos/` (under `apps/web/app/`); namespaces `planner`. Size: 136 strings in 33 files (148 kB), about 96k tokens.

### What to build

Extract every user-facing string these folders own, in both languages, under the _Standing rules_. The Planner (list, past, tags tab, filters, header), the todo list, page and forms, repeat, assignee, done todos and links.

### Acceptance criteria

- [ ] The standing criteria (_Standing rules_).
- [ ] A component test renders the Planner in Spanish: a day heading, a repeat line and the todo undo message are Spanish.
- [ ] `plannerSpanish.browser.test.tsx` is new and holds this slice's Spanish render test.

**Blocked by:** slices 22, 23, 24, 25. **Blocks:** slices 8, 9, 10, 11, 30.

---

## Slice 28: Group settings and members

Stack: no · Model: opus · Reads: docs/domain/components.md, docs/domain/care-groups.md, docs/domain/assistant.md, docs/domain/i18n.md · Tests: component · Blocked by: 22, 23, 24, 25 · Check: apps/web/app/routes/app/groups/settings/members/membersSpanish.browser.test.tsx

**User stories:** 18 (proved here), and the standing ones (_Standing rules_).

**Owns:** `routes/app/groups/settings/` (its own files), `routes/app/groups/settings/layout/`, `routes/app/groups/settings/index/`, `routes/app/groups/settings/details/`, `routes/app/groups/settings/members/` (under `apps/web/app/`); namespaces `groupSettings`. Size: 196 strings in 22 files (99 kB), about 89k tokens.

### What to build

Extract every user-facing string these folders own, in both languages, under the _Standing rules_. Group settings' frame and "· Group settings ·" titles, Details (easy tiles, details outside Caretook, deleting the group), Members: roles and their descriptions, invites, invite and join links, join requests, sharing, member status. Not the invite email or the invite's language field (slice 8). The attestation's Spanish comes from `consents` (slice 13).

### Acceptance criteria

- [ ] The standing criteria (_Standing rules_).
- [ ] A component test renders the Members page in Spanish: role names, descriptions and the page title are Spanish.
- [ ] `membersSpanish.browser.test.tsx` is new and holds this slice's Spanish render test.

**Blocked by:** slices 22, 23, 24, 25. **Blocks:** slices 8, 9, 10, 11, 30.

---

## Slice 29: Joining, setup and conditions

Stack: no · Model: opus · Reads: docs/domain/components.md, docs/domain/auth.md, docs/domain/care-groups.md, docs/domain/profiles.md, docs/domain/i18n.md · Tests: unit, component · Blocked by: 22, 23, 24, 25 · Check: apps/web/app/routes/account/invite/invite.browser.test.tsx

**User stories:** the standing ones (_Standing rules_).

**Owns:** `routes/account/`, `components/profiles/`, `routes/app/groups/setup/`, `routes/app/groups/profile/conditions/` (under `apps/web/app/`); namespaces `joining`, `setup`. Size: 231 strings in 25 files (104 kB), about 95k tokens.

### What to build

Extract every user-facing string these folders own, in both languages, under the _Standing rules_. The bodies of join, invite, reset and verify (`AuthCard` and `TwoFactorStep` are slice 1's and done), the legal agreement's line, the setup pages and their progress, and the conditions and allergies sections and conditions screens. `joining` is in the `public` text group; `setup` (which also holds the conditions' words) in `app`. Consent, attestation and the legal checkbox show the Spanish of `consents`; their English and versions don't change.

### Acceptance criteria

- [ ] The standing criteria (_Standing rules_).
- [ ] A component test of the invite page in Spanish: the consent label is `consents`' Spanish and accepting sends what it sends in English.
- [ ] The _Review_ section lists the joining and medical wording.

**Blocked by:** slices 22, 23, 24, 25. **Blocks:** slices 8, 9, 10, 11, 30.

---

## Slice 30: Search, calendar settings and connectors

Stack: no · Model: opus · Reads: docs/domain/components.md, docs/domain/search.md, docs/domain/connectors.md, docs/domain/calendars.md, docs/domain/i18n.md · Tests: unit, component · Blocked by: 26, 27, 28, 29 · Check: apps/web/app/routes/app/groups/search/searchSpanish.browser.test.tsx

**User stories:** 29, 51 (proved here), and the standing ones (_Standing rules_).

**Owns:** `routes/app/groups/search/`, `lib/search/`, `lib/calendars/`, `lib/connectors/`, `components/connectors/`, `routes/app/groups/settings/calendar/`, `routes/app/groups/settings/assistants/`, `routes/connectors/` (under `apps/web/app/`); namespaces `search`, `connections`. Size: 209 strings in 31 files (124 kB), about 98k tokens.

### What to build

Extract every user-facing string these folders own, in both languages, under the _Standing rules_. The search screen and result kinds (matching unchanged), the Calendar & reminders settings page and its cards, the Assistants settings page, the connection guide, and the connectors' consent screen's own words. The connector's MCP text and the consent texts' English wording and versions are not touched; their Spanish renderings are `consents`' (slice 13). `routes/connectors/mcp` and `routes/connectors/well-known` have no screen text and stay as they are.

### Acceptance criteria

- [ ] The standing criteria (_Standing rules_).
- [ ] A component test renders search in Spanish with an English-stemmed match still found.
- [ ] The connector's tool text and tests are unchanged.
- [ ] `searchSpanish.browser.test.tsx` is new and holds this slice's Spanish render test.

**Blocked by:** slices 26, 27, 28, 29. **Blocks:** slices 11, 31.

---

## Slice 31: The booklet and the emergency sheet

Stack: no · Model: opus · Reads: docs/domain/components.md, docs/domain/booklet.md, docs/domain/profiles.md, docs/domain/i18n.md · Tests: component · Blocked by: 30 · Check: apps/web/app/routes/app/groups/booklet/booklet.browser.test.tsx

**User stories:** 1, 25 (proved here), and the standing ones (_Standing rules_).

**Owns:** `routes/app/groups/booklet/`, `lib/booklet/`, `components/print/emergency/` (under `apps/web/app/`); namespaces `booklet`. Size: 133 strings in 18 files (103 kB), about 83k tokens.

### What to build

Extract every user-facing string these folders own, in both languages, under the _Standing rules_. The care booklet: its setup screen, every printed page and the photo instructions; the printed emergency sheet.

### Acceptance criteria

- [ ] The standing criteria (_Standing rules_).
- [ ] The lint rule's lists cover every `/app` route folder and every `components/` folder: a unit test in `scripts/eslint/rules.test.mjs` walks them and fails on one with no entry (exemptions named).

**Blocked by:** slice 30. **Blocks:** slices 11.

## 5. Changed "Blocked by" for 8 to 11 (and the fields lines check-plan wants, 12's too)

- **Slice 8** fields line: `Stack: no · Model: opus · Reads: docs/domain/notifications.md, docs/domain/care-groups.md, docs/domain/auth.md, docs/domain/data-layer.md, docs/domain/i18n.md · Tests: unit, integration, component · Blocked by: 26, 27, 28, 29 · Check: packages/data/src/services/careGroupInvite.int.test.ts`
  Last line: **Blocked by:** slices 26–29 (28: the invite form). **Blocks:** slice 11.
- **Slice 9** fields line: `Stack: no · Model: opus · Reads: docs/domain/calendars.md, docs/domain/notifications.md, docs/domain/i18n.md · Tests: unit, integration · Blocked by: 26, 27, 28, 29 · Check: packages/data/src/domain/calendars/calendarText.test.ts`
  Last line: **Blocked by:** slices 26–29. **Blocks:** slice 11.
- **Slice 10** fields line: `Stack: no · Model: opus · Reads: docs/domain/marketing.md, docs/domain/components.md, docs/domain/security-headers.md, docs/domain/i18n.md · Tests: unit, component · Blocked by: 26, 27, 28, 29 · Check: apps/web/app/routes/marketing/site/meta.test.ts`
  Last line: **Blocked by:** slices 26–29. **Blocks:** slice 11.
- **Slice 11** fields line: `Stack: no · Model: opus · Reads: docs/domain/components.md, docs/domain/i18n.md, docs/agents/loop.md · Tests: unit, component · Blocked by: 8, 9, 10, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31 · Check: apps/web/test/pseudoLanguage.browser.test.tsx`
  Last line: **Blocked by:** slices 8–10 and 12–31. **Blocks:** none.
- **Slice 12** fields line: `Stack: no · Model: opus · Reads: docs/domain/components.md, docs/domain/data-layer.md, docs/domain/i18n.md · Tests: unit, component · Blocked by: 2 · Check: packages/data/src/i18n/schemaMessages.test.ts`
  (Its Check is this draft's guess: name the test file slice 12 really wrote.)

Slice 8 builds its migration on the base then; its invite form is slice 28's file by then, merged. Slice 8's and 10's own strings use `emails`, `groupSettings` (the language choice) and `marketing`. Slice 11 also finishes the _Callers_ lists, and "Gather the slices' _Review_ sections" covers 13 to 31.

## 6. Coverage

Every folder: a script matched every non-test file under the three route roots, `components/`, `lib/` and `root.tsx` (936 files) to exactly one slice, or to: slice 1's and 2's done files (`components/ui`, `components/i18n`, `lib/i18n`, `AuthCard`, `TwoFactorStep`), no screen text of the app (`lib/admin`, `lib/security-headers`), slice 10 (`lib/marketing`).

| Old slice | What it named                                                                                 | New slice |
| --------- | --------------------------------------------------------------------------------------------- | --------- |
| 3         | `/app` layout and navigation, update notice, group switcher, theme words, care group creation | 18        |
| 3         | account and device settings, units page                                                       | 21        |
| 3         | account routes; access-code and invite landing screens                                        | 29        |
| 3         | group settings: Details, Members, roles; invite screens                                       | 28        |
| 4         | timeline route, Today card, day headers and summaries, rows, easy timeline                    | 24        |
| 4         | shared entry rows and cards; live-note editor's chrome                                        | 14        |
| 4         | filters, view menu, entry forms of every kind                                                 | 26        |
| 4         | entry pages and print views of entries                                                        | 25        |
| 4         | quick entry's interface and plain box                                                         | 23        |
| 5         | shared card, form, strip and status text                                                      | 17        |
| 5         | tabs, list, filters, page, passes, history, print views                                       | 22        |
| 6         | providers directory, page, forms, import, mentions                                            | 19        |
| 6         | appointments and series, care periods                                                         | 15        |
| 6         | shared todo pieces, todo undo                                                                 | 16        |
| 6         | Planner, todo list, page, form                                                                | 27        |
| 7         | profiles, emergency list                                                                      | 20        |
| 7         | conditions                                                                                    | 29        |
| 7         | search, calendar settings, assistants, connection guide, consent screen                       | 30        |
| 7         | "any remaining `/app` route": booklet, printed emergency sheet                                | 31        |
| new       | tags                                                                                          | 16        |
| new       | setup                                                                                         | 29        |
| new       | getting-started card                                                                          | 18        |
| new       | jot                                                                                           | 23        |
| new       | care-periods                                                                                  | 15        |
| new       | account security                                                                              | 21        |

| Old criterion                                                                                                        | New slice                                             |
| -------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- |
| 3: Members page in Spanish (role names, descriptions, title)                                                         | 28                                                    |
| 4: unit test for the quick entry switch                                                                              | 23                                                    |
| 4: quick entry plain box component test ("fell at 3pm")                                                              | 23                                                    |
| 4: timeline in Spanish (day header, relative time, count, kind)                                                      | 24                                                    |
| 5: medications list in Spanish, units kept                                                                           | 22                                                    |
| 5: medical terms' Spanish in _Review_: a list per slice's own terms                                                  | 17 (shared), 22 (screens); 20 and 29 list theirs      |
| 6: repeat sentences in both languages                                                                                | 15                                                    |
| 6: Planner in Spanish (day heading, repeat line, todo undo)                                                          | 27                                                    |
| 7: emergency list sentences in both languages                                                                        | 20                                                    |
| 7: search in Spanish, English-stemmed match found                                                                    | 30                                                    |
| 7: connector's tool text and tests unchanged                                                                         | 30                                                    |
| 7: no `/app` route folder has the rule off                                                                           | 31                                                    |
| 7: consent's Spanish rendering, listed for legal review                                                              | 13 (the text; 30 and 29 show it)                      |
| 3–7: lint rule on per folder; no hardcoded locale or plural; a _Review_ list; existing tests unchanged; `pnpm check` | each of 14–31 for its own folders (standing criteria) |

Stories are proved once; the standing ones apply to every slice's own folders.

| User story | In old slices | Proved in |
| ---------- | ------------- | --------- |
| 1          | 3, 4, 5, 6, 7 | 31        |
| 9          | 3             | 18        |
| 10         | 4, 6          | 14        |
| 11         | 4, 6          | 24        |
| 12         | 4, 5, 6       | 16        |
| 13         | 4, 6          | 20        |
| 14         | 4, 5          | 17        |
| 15         | 5             | 22        |
| 18         | 3             | 28        |
| 19         | 5             | 17        |
| 20         | 4             | 26        |
| 21         | 3, 7          | 13        |
| 22         | 3, 7          | 18        |
| 23         | 3, 4, 6, 7    | 21        |
| 24         | 3, 4, 6, 7    | 19        |
| 25         | 4, 5, 7       | 31        |
| 26         | 4             | 23        |
| 27         | 4             | 23        |
| 28         | 4             | 23        |
| 29         | 7             | 30        |
| 48         | 3, 4, 5, 6, 7 | 13        |
| 51         | 7             | 30        |

## 7. _Status_ rulings and where they go

- "The bodies of join, invite, reset and verify go to slice 3": slice 29.
- "For slice 3: the settings entry, the title suffix and the save messages for Language": entry, save messages and "· Settings ·" to slice 21; the "· Caretook" suffix helper to slice 13; "· Group settings ·" to slice 28 (30 for its two pages, 14 and 16 for theirs, through the same helper).
- "`AppLoading`'s words (`STARTUP_WORDS`)": slice 18, with the hydration plan.
- "`formIssues.ts` writes its own (slice 4)": slice 26.
- "For the sweeps: only `Field`, … translate a message": _Standing rules_.
- "Plan drift … owner to settle": booklet 31; tags 16 (shared, settings) and 27 (Planner tab); setup 29; getting-started card 18; jot 23; care-periods 15; account security 21; connectors' consent screens 30 (consent texts 13). Remove the paragraph's "slice 7 takes any remaining route".
- Slice 2's Review list (code status, Bristol, discontinued, hospice; gendered and consent wording): slice 11 gathers it.
- "`lang` stays `en` on marketing and `/admin`": marketing's part to slice 10; `/admin` stands.
- "Spanish chunks stay out of the service worker's install list": stands (13 keeps the chunk names' pattern).
- "Re-split (in progress)", next step (3) and "Recheck sizes of slices 3 to 7": drop once applied.
- Slice 12's "**Blocks:** slices 3–11" reads "slices 8–11 and 13–31", and slice 2's "slices 12 and 3–11" reads "slices 8–31". "Slices 3 to 7: nothing lasting … (slice 4)" under _Fold_ reads "Slices 13 to 31: … the ownership of `scripts/eslint/translated/` in the i18n doc; quick entry's plain box in assistant (slice 23)".

## Questions

1. **Suggestion lists** (condition names, allergens, medication names, specialties): Spanish suggestions for a Spanish user, or English? Drafted: stay English (they fill in stored text, and the PRD says what people write isn't translated).
2. **Jot's help pages in Spanish:** the plan doesn't say. Drafted: they say Jot saves a plain note, and show no example lines or word list.
3. **Care-period suggestions** come from English words in event titles: drafted as unchanged (a Spanish title gets no suggestion), like quick entry's parser.
