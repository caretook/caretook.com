# Plan: Translations (i18n)

> Source PRD: [`plans/i18n-prd.md`](i18n-prd.md). User-story numbers (US) refer to it. Backlog item B-209 (multiple languages for all text). Topic `i18n`.

## Status

**From the user**

- 2026-11-30 (relayed by the backlog session): "tell Freeman to hold after slices merge or whenever it makes sense so we can finish risa upgrade to private repo safely."
- 2026-11-30 (relayed by the backlog session): "I want to hold everything and get risa full updated everywhere. don't release anything until we get there."
- 2026-11-30 (relayed by the backlog session): "i think freeman can go ahead and exit out and be restarted by dispatch after all of the upgrade work, right?"
- 2026-11-30 (relayed by the backlog session, on when the hold ends): "after we are sure everything is working. not until my order".
- 2026-11-30 (start prompt): "Landing mode: run everything through." "the user asked for the whole plan to run without prompting."

**Landing mode:** run everything through: start every ready slice, land each green wave, ask only real questions (`risa ask`, skeptic first).

**HOLD, for whoever starts next: read this before anything else.** The user's lines above stand over your start prompt and the landing mode. **Being started (by the dispatcher or by hand) is not the order that lifts it**: the order is the user's own, typed here or passed on by the backlog session (Adm Satie since 2026-11-30, Adm Marcus before). Until then: no CI run, PR, push, landing, sync, rotation or new slice, and no `risa slice --restart` or respawn (every slice agent is done). Reconcile, read, tell the backlog session you are here and at the hold, and wait. Keep the four slice worktrees and branches (19, 20, 21, 59).

**When it lifts:** (1) read the Risa in use afresh (`risa doc orchestrator`; the upgrade may move plans or the backlog into a store: the backlog session says before it touches `plans/i18n-*`); (2) `risa backlog ingest` and `list`; (3) `risa sync`; (4) `risa tier`, then that CI run (hold back anything that fails on time alone: B-1230); (5) `risa serve i18n --restart`, then the browser checks named below, one name each; (6) `risa pr i18n`, `risa review i18n --wait` (exit 4: land `--no-review` and say so); (7) `risa land`; (8) fold the docs from the wave's carried notes (From slices 19, 20, 21, 59, each _Docs_ part) into docs/domain/i18n.md, providers.md, profiles.md and app-shell.md, trimming as much; (9) `risa rm i18n-19`, -20, -21, -59 once green; (10) the landing report, `risa status-trim i18n`, `risa rotate`. Then wave 15 (22, 23, 52, 60).

**Now (2026-11-30): wave 14 merged, HELD before its CI run.** 19, 20, 21 and 59 are merged (worktrees kept until the wave is green); no agent, CI run or PR out. All four slice checks passed on their tips (read from each job's record, `risa job show`); CI has not run on the merged tip. When the hold is lifted: `risa sync` if needed, the CI run at the tier `risa tier` proposes, then the browser checks by name on the integration stack (sign-in, app-shell, layout-offline, first-sync, roundtrip, invites; `risa serve i18n --restart` first), PR, review, landing. Waves 1 to 13 are in `dev`. B-1230 (CI's components shards near the 360 s cutoff): the backlog session is asking the user; a run that fails on time alone with every test passing goes to that session, never raise the cutoff. B-1232: a fresh stack's first browser check fails (PowerSync). 882c5d9d3 (Risa v0.5.0) is on local dev, not on origin: the next `risa pr` pushes it. Asks go through Adm Marcus's session. B-209 stays claimed until slice 11 merges; B-378 goes with slice 11. Spanish review list for B-378: the carried notes, safety wording first (slices 17's and 20's). Tell agents to use their own `mktemp -d` and read only their own job's result (the scratchpad is shared).

**Decided before wave 13:** `common.actions` holds Save, Saving…, Edit, Done, Delete and Loading… (added by the orchestrator, both languages; entry): later sweeps use it where the word stands alone on a plain control. Slices 14 to 17 keep their own copies (no churn). "Note" stays per area.

**Plan skeptic:** **go** (s167); the re-split is final, the `assumed` choices need no question.

**Browser checks:** never the suite unasked: when `--changed` names the whole lean set, run the touched ones by name and report the rest as not run.

**Next:** wave 14. Wave 12's first agents each spent about 180k tokens on reading before an edit and came back partial: each prompt names the few carried notes and doc sections to read (the sweep rules, _From slice 13_, the notes naming its files), reads a file just before editing it, and commits whole folders. `risa browser --changed` needs a stack (`risa stack up` then down): say so in the prompt; `pnpm test:components --changed prd/i18n` picks all 304 files, so leave it to CI, and ask for the `Check:` file and the component tests beside the changed files by name. `risa serve i18n --restart` (it needs the name) before browser checks. `RichText` costs about 250 B once (root and app). A wave touching `scripts/build/` is tier full.

**Issues:** The anchors listed belong to slices not built yet; no bad `Model:`.

**Browser (wave 13):** `sign-in`, `live-notes`, `app-shell` pass on the integration stack; the rest of the lean set not run. `risa browser` takes one name.

**Sizes:** merged wave 14: `app` 391,974 (ceiling 392,954: 980 left); entry 133,085 (139,984); root 144,231 (148,730). Next waves must find room before adding to `app`: measure first, then move words out of it (50's `suggestionText`), else ask.

| Slice | Wave | State        | Merge     |
| ----- | ---- | ------------ | --------- |
| 1     | 1    | landed       | 2011a9c90 |
| 2     | 2    | landed, part | 0896cbaf1 |
| 12    | 3    | landed, part | f7ff6ee79 |
| 32    | 4    | landed       | a27e55530 |
| 61    | 5    | landed       | 70c2824d3 |
| 33    | 6    | landed       | 8c3ce6fe7 |
| 34    | 7    | landed       | 0ee62a45e |
| 13    | 8    | landed       | fbf44c35d |
| 43    | 8    | landed       | 9a8cef2a5 |
| 35    | 9    | landed       | 5d7516fde |
| 36    | 9    | landed       | a16721cbe |
| 37    | 9    | landed       | 4626a7c84 |
| 38    | 9    | landed       | 8c324f0c7 |
| 39    | 10   | landed       | 235700ffc |
| 40    | 10   | landed       | 071a1c523 |
| 41    | 10   | landed       | a58b28569 |
| 42    | 10   | landed       | affc6ca5e |
| 44    | 11   | landed       | 87dfebd92 |
| 45    | 11   | landed       | 6b3664f0e |
| 46    | 11   | landed       | 570e20dd5 |
| 47    | 11   | landed       | 4c193bafe |
| 48    | 11   | landed       | 6315e185e |
| 14    | 12   | landed       | de2dcb2f4 |
| 15    | 12   | landed       | 50d0cb7cb |
| 16    | 12   | landed       | 2dced0bd3 |
| 17    | 12   | landed       | 3ae10738a |
| 18    | 13   | landed       | 7b1132473 |
| 49    | 13   | landed       | a2c07c5bf |
| 50    | 13   | landed       | a24fd6936 |
| 51    | 13   | landed       | 40b823eb8 |
| 19    | 14   | merged       | 80a4743bd |
| 20    | 14   | merged       | 18745b917 |
| 21    | 14   | merged       | 00b033a81 |
| 59    | 14   | merged       | 74b5fe714 |
| 22    | 15   | not started  |           |
| 23    | 15   | not started  |           |
| 52    | 15   | not started  |           |
| 60    | 15   | not started  |           |
| 24    | 16   | not started  |           |
| 25    | 16   | not started  |           |
| 53    | 16   | not started  |           |
| 54    | 16   | not started  |           |
| 62    | 16   | not started  |           |
| 26    | 17   | not started  |           |
| 27    | 17   | not started  |           |
| 28    | 17   | not started  |           |
| 29    | 17   | not started  |           |
| 30    | 18   | not started  |           |
| 55    | 18   | not started  |           |
| 56    | 18   | not started  |           |
| 57    | 18   | not started  |           |
| 9     | 19   | not started  |           |
| 10    | 19   | not started  |           |
| 58    | 19   | not started  |           |
| 8     | 20   | not started  |           |
| 64    | 20   | not started  |           |
| 31    | 21   | not started  |           |
| 63    | 21   | not started  |           |
| 65    | 21   | not started  |           |
| 66    | 22   | not started  |           |
| 67    | 23   | not started  |           |
| 11    | 24   | not started  |           |

Slice commits: 1 ae4155442..70e6d4252; 2 4ead1f67e..d3fd0a67b; 12 804f4a234..688a4d156. Slices 3 to 7 are retired (_Retired slices_).

**Backlog:** claim B-209 when slice 1 starts; `done B-209` after the last slice merges. Slice 11 files the follow-ups.

## Architectural decisions

- **Languages:** `en` (source, fallback) and `es` (neutral Latin American, "tú"). One client-safe list in `@caretook/data`'s schema; nothing else names a language.
- **The choice:** `language` in `user.preferences` (optional; no migration). `resolveLanguage({ preference, cookie, browserLanguages })` is pure: preference, then cookie, then browser list, then `en`; regional variants map to their base; unsupported values are ignored.
- **The cookie** `caretook:lang` (not HttpOnly, one year, `SameSite=Lax`, a language code only) lets the server render in the right language and signed-out pages remember it. Saving the preference and signing in set it. The device also keeps the last choice locally (the offline and native start).
- **Instances:** one i18next instance per server request, one on the device; never a shared mutable server instance. `<html lang>` follows it. Missing keys fall back to English; in development and tests a missing key throws.
- **Catalogs** are TypeScript modules in a workspace location both the web app and the server packages import (decided in slice 1; client-safe). One namespace per area, plus `common`, `errors`, `emails`, `marketing`. English is the source and types the keys (module augmentation, no codegen); each Spanish namespace is typed against the English one, so a missing or extra key fails `typecheck`.
- **Message format:** i18next v4 JSON (`_one`, `_other`, `_many`; `{{name}}`). `Trans` for sentences with links or emphasis. One key per whole sentence: no concatenating translated fragments, no `n === 1 ? … : …`.
- **Keys** are named by meaning, not by English text (`medications.list.empty`, not `noMedicationsYet`), and never reused across unrelated screens; shared words live in `common`.
- **Loading:** English is bundled, each namespace with the routes that use it, never in the entry, root or app groups but for the few `budget.json`'s `textIn` names (slice 33). Spanish is one lazy chunk per namespace group, precached by the service worker once Spanish is chosen, and never in the entry, root or app budget groups. The server holds every language.
- **Formatting:** dates, times, numbers, lists and relative times only through the central format helpers, which take the active language. Machine formats (ISO days, the `en-CA` day trick, iCal fields) stay and are named as machine formats. Zones and units are untouched.
- **Server text:** services keep codes and English messages; the client translates by code through `errors` and falls back to the server's message. Zod messages stay English; the display matches them to the `errors` namespace (decided 2026-11-30). Emails and calendar text are rendered in the recipient's or member's saved language, else English.
- **Tests stay English:** the test defaults pin `en`, `en-US` and Los Angeles. A slice doesn't edit a test's expected English text; if it must, the hand-off says why.
- **Not translated:** `/admin`, the connector (MCP text, consent text), seeds, dev routes, logs, audits, user-written content. Quick entry's parser and search's matching stay English.
- **Spanish drafts:** written by the loop from the English catalog and the glossary (slice 1). Each Spanish namespace carries a review marker (`reviewed: false`); medical and legal entries are listed for a qualified reviewer in slice 11.
- **The glossary** (beside the catalogs): care group, care recipient, helper, owner, viewer, todo, dose, pass, care period, timeline, entry, note, event, provider, Planner, and the voice rules. Every sweep slice reads it and may append, never redefine.
- **Sweep rules** (slices 14 to 31 but 23, 49 to 60 and 62; the standing criteria and stories their sections name):
  - **Text:** every user-facing string of the owned folders, plain `.ts` files included (the guard doesn't see those: list in the hand-off the literal strings left in them and why), route `meta` titles through slice 13's title helper. English stays word for word; no test's expected text changes.
  - **Dates, numbers, lists, plurals** through `useFormat`, `lib/core/format` and plural keys; whole sentences, no concatenation. A shared builder gets `words` (`useWords()`, `activeWords()`); a label comes from `labelWords`. `routes/` builders slice 12 left are the owner's.
  - **A builder called from another slice's files** keeps its callers working: a new translate or language parameter is optional and defaults to the language in use (`textOf`), or to English where a server or the connector calls it. Callers outside the owned folders that should pass it are listed under _Callers_ in the hand-off; slice 66 finishes them.
  - **The app group's files** (what `pnpm build:budget` loads for `/app`: the layout, `lib/app-shell`, some of `lib/`) take words only from the namespaces `budget.json`'s `textIn` allows there (slice 33): one import of another namespace brings all of it to every first load, and the budget fails, naming the importer. No module in `app-helpers` (what the group layout reaches too, chiefly `components/quick-entry` and `lib/assistant`) imports a namespace outside `textIn` either, and neither it nor the group imports `RichText`. A page's own namespace loads with the page and costs the app group nothing. Screens import `RichText` from `lib/i18n/RichText`.
  - **Messages:** only the kit's fields, error `Message`s and `errorText` translate what they're given; a message shown another way goes through `useMessageText` or becomes a key.
  - **Suggestion lists** that fill in what people write (medication names, allergens, conditions, specialties) and English recognizers (event titles, the quick entry vocabulary) stay English (`assumed`); the hand-off names them.
  - **Spanish** follows the glossary; `reviewed: false`.
  - **Standing user stories** (every slice, for its own folders): 1, 10–13, 18–25, 48. _Coverage_ names the slice that proves each.
  - **Standing acceptance criteria:** the lint rule is on, as an error, for every owned folder, with any disable justified in the hand-off; no hardcoded locale or hand-rolled plural remains in them; the hand-off has a _Review_ list of Spanish entries the loop was unsure of (medical, consent and gendered wording called out); every existing test passes with its expected text unchanged; `pnpm check`, `pnpm test:components --changed prd/i18n` and `pnpm build:budget` (nine seconds; the three sizes in the hand-off) pass, and no ceiling is raised.
  - **Over budget:** commit complete folders only, turn the guard on for those, and hand back the rest by name; never leave a folder half in the catalog.
- **Assumed** (2026-11-30, the skeptic to judge): suggestion lists stay English; Jot's Spanish help says it saves a plain note, with no example lines or word list; event-title recognition (care-period suggestions) stays English.

## How to run this plan

- **Wave 1: slice 1**, **wave 2: slice 2**, **wave 3: slice 12** (done).
- **Wave 4: slice 32** (alone: the bundle, labels).
- **Wave 5: slice 61** (alone: the bundle, messages and `RichText`).
- **Wave 6: slice 33** (alone: the bundle, sentences and the guard).
- **Wave 7: slice 34** (alone: which page loads which text).
- **Wave 8: slices 13, 43** (the sweeps' and builders' ground; the language setting's save order).
- **Wave 9: slices 35, 36, 37, 38** (builders).
- **Wave 10: slices 39, 40, 41, 42** (builders).
- **Wave 11: slices 44, 45, 46, 47, 48** (refusals, consents, label maps, locales).
- **Wave 12: slices 14, 15, 16, 17** (shared pieces).
- **Wave 13: slices 18, 49, 50, 51** (the frame and more shared pieces).
- **Wave 14: slices 19, 20, 21, 59** (providers, the profile, settings, home).
- **Wave 15: slices 22, 23, 52, 60** (medications, the plain box, profile and account screens).
- **Wave 16: slices 24, 25, 53, 54, 62** (the timeline, the entry page, prints, Jot's text).
- **Wave 17: slices 26, 27, 28, 29** (timeline forms, the Planner, members, joining).
- **Wave 18: slices 30, 55, 56, 57** (search, todos, group settings, setup).
- **Wave 19: slices 9, 10, 58** (calendar text, the public site's addresses, connectors).
- **Wave 20: slices 8, 64** (emails, the product pages).
- **Wave 21: slices 31, 63, 65** (the booklet, which ends the sweeps with the every-folder check; the invite's language; the legal pages).
- **Wave 22: slice 66** (alone: the guard, callers and leftovers).
- **Wave 23: slice 67** (alone: the pseudo-language).
- **Wave 24: slice 11** (close out).
- **Order:** a slice waits for the whole wave before it. Waves 4 to 7 are the bundle and run alone: nothing else fits under the ceiling. Every sweep waits for what slice 12 left (slices 32 to 48 and 61). The calendar's text (9) goes a wave before the emails (8), which pass it the language. Two slices in a wave share no file and no Check file.
- **Ownership:** a slice owns exactly the paths and namespaces (English and Spanish) its section names, its own test files beside them, and, in a sweep, its own list in `scripts/eslint/translated/`; nothing else. Slices 35 to 48 own the files they name, their namespace and their new test; a builder or locale slice edits a file a later sweep owns, in an earlier wave. Namespaces: `conditionText` 35; `vitalText` 36; `visitText` 37; `careText` 38; `shellText`, `importText` 39; `tallyText` 40; `findText` 41; `consents` 45; `entries` 14; `events` 15; `todos`, `tags` 16; `medications` 17; `frame`, `shellPages` 18; `providers` 19; `profile` 20; `settings` 21; `medicationPages` 22; `jot` 23, then 62; `timeline` 24; `entryPage` 25; `timelineForms` 26; `planner` 27; `members` 28; `joining` 29; `search` 30; `booklet` 31; `entryWords`, `entryShell` 49; `carePeriods`, `periodShell` 50; `providerParts`, `providerShell` 51; `profilePages` 52; `medicationPrint` 53; `timelineToday` 54; `todoPages` 55; `groupSettings` 56; `setup` 57; `connections` 58; `groupPages` 59; `accountSettings` 60; `emails` 8 (63 adds the invite's words a wave later, and `members` and `joining` words, 28 and 29 being done); `calendar` 9; `marketing` 10, then 64 and 65 (each a wave later). The registration files, `common`, the glossary, `components/ui`, `components/i18n` and `lib/i18n` belong to slices 13, 32 to 34 and 61 (then `lib/i18n/documentLanguage.ts` and its tests pass to slice 10), `errors` to 44, `labels` to 46: a sweep reports a gap in its hand-off, keeps a word it needs in its own namespace, and lists glossary additions for the orchestrator to append at the wave boundary.
- **The lint rule** is installed in slice 1 and switched on folder by folder: each sweep slice turns it on (as an error) for the folders it owns, in its own list under `scripts/eslint/translated/`, once they're clean. Slice 66 turns it on for everything left.
- **Stacks:** slice 1 needs a stack (server rendering, the cookie, a browser check). The rest are stackless.
- **Checks:** every slice runs `pnpm check` and `pnpm test:components --changed prd/i18n`, and `risa browser --changed` once before hand-off, reporting what it named. The sweep changes no English, so a failing existing test is a regression to fix, not a test to update.
- **Sync:** `risa sync` at every wave boundary. Anything that lands in `dev` during the run arrives with new hardcoded English; the wave's owner of that folder extracts it, and slice 66 catches the rest. "Appointment" is "Event" on screens.
- Every slice ends with a hand-off (`risa doc loop`), plus a _Docs_ section listing what the orchestrator should fold into the area docs, and a _Review_ list of Spanish entries the loop was unsure of.
- **Start conditions:** `list-filters` (last item B-249), `planner-2` (last item B-248), the current `quick-fixes` wave and `simple-mode` (last item B-221; it renames every `simple*` file to `easy*`) are in `dev`. This PRD sweeps every user-facing file, so it **runs alone**: beside it only tooling-only work, and `quick-fixes` slices that the orchestrator checks against the wave's folders first.
- **Landing notes:** slice 63 adds a migration (one nullable column on the invite). Three new dependencies, approved by the user on 2026-11-21: `i18next`, `react-i18next`, `eslint-plugin-i18next` (dev). The landing mode (ask, run through, or chosen waves) is the orchestrator's first question unless the PRD was queued; record it here. Landing wave by wave is encouraged: every wave leaves English unchanged and Spanish more complete, and a long-lived branch over every file invites conflicts. Never `--suite` without asking.

### Fold into the area docs at landing

- **Slices 32 to 34 and 61:** where English lives and `textIn`, the label maps, the loading groups, in the i18n doc.
- **Slices 13 to 60 and 62:** the ownership of `scripts/eslint/translated/`, builders and `labelWords` in the i18n doc; quick entry's plain box in [assistant](../docs/domain/assistant.md) (slice 23).
- **Slices 8 and 63:** the recipient-language rule (8) and the invite's language (63) in [notifications](../docs/domain/notifications.md) and [care-groups](../docs/domain/care-groups.md).
- **Slice 9:** the member's-language rule and the re-push in [calendars](../docs/domain/calendars.md).
- **Slices 10, 64 and 65:** the `/es/` pages, how a page is listed once translated, `hreflang` (10) and the governing-language notice (65) in [marketing](../docs/domain/marketing.md).
- **Slices 66, 67 and 11:** the guard, the pseudo-language and the review list in the i18n doc; a working rule in the core only if every session needs it ("no literal user-facing text; add the key in both languages").

### Coverage

| Left by slice 12                                                                                             | Slice                                                   |
| ------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------- |
| (a) labels, messages; `words`, `repeatRule` at startup; the public/app split and a failing `app` chunk       | 32, 61; 33; 34                                          |
| (b) `conditionChange`; vitals' readings, `quickEntryPreview`; `visitPrep`                                    | 35; 36; 37                                              |
| (b) `emergencyList`, `memberContact`; `liveNow`, `EditorAvatars`, `importWording`                            | 38; 39                                                  |
| (b) `todoUndo`, `todoRepeatText`, `TagChips`, `DeleteTagDialog`; `searchResults`, `allergies`, `RepeatField` | 40; 41                                                  |
| (b) leftover joins, untested Spanish of the converted builders                                               | 42                                                      |
| (c) locales                                                                                                  | 47, 48; 37; 53, 31, 58 (prints, guide); 9               |
| (d) label maps                                                                                               | 46; the English constants with their owners' sweeps, 66 |
| (e) Settings save order                                                                                      | 43                                                      |
| Gaps: `*.sync.ts` refusals, Zod's defaults                                                                   | 44                                                      |
| Gap: Jot's warnings without `useMessageText`                                                                 | 62                                                      |
| Checked by slice 12: quick entry reaches no `assistantActionService` code                                    | none needed                                             |

| Old slice                            | New slices                     |
| ------------------------------------ | ------------------------------ |
| 3 (frame, groups, settings, account) | 13, 18, 21, 28, 29, 56, 59, 60 |
| 4 (timeline, entries, quick entry)   | 14, 23, 24, 25, 26, 49, 54, 62 |
| 5 (medications)                      | 17, 22, 53                     |
| 6 (Planner side)                     | 15, 16, 19, 27, 50, 51, 55     |
| 7 (the rest)                         | 20, 30, 31, 45, 52, 57, 58     |

| Old criterion                                                             | Slice                              |
| ------------------------------------------------------------------------- | ---------------------------------- |
| 3: Members in Spanish                                                     | 28                                 |
| 4: the quick entry switch and plain box; the timeline in Spanish          | 23; 24                             |
| 5: the medications list in Spanish, units kept; medical terms in _Review_ | 22; 17, 22, 53 (20, 52, 57 theirs) |
| 6: repeat sentences; the Planner in Spanish                               | 15; 27                             |
| 7: emergency sentences; search in Spanish; connector unchanged            | 20; 30; 58                         |
| 7: no `/app` folder off; the consents' Spanish                            | 31; 45 (28, 29, 58 show it)        |
| 3–7: lint, locales, plurals, _Review_, tests unchanged                    | each sweep (standing criteria)     |

| Split on 2026-11-30 (the plan skeptic) | Parts                                                                                            |
| -------------------------------------- | ------------------------------------------------------------------------------------------------ |
| 32                                     | 32 labels; 61 messages, `RichText`                                                               |
| 23                                     | 23 the plain box; 62 Jot's text                                                                  |
| 8                                      | 8 emails; 63 the invite's language                                                               |
| 10                                     | 10 addresses, meta, switcher, About; 64 product pages, forms; 65 legal pages, "every page", lint |
| 11                                     | 66 lint, _Callers_, dead helpers; 67 the pseudo-language; 11 review list, follow-ups, numbers    |
| Gap: the offline page, English only    | 59                                                                                               |
| Gap: root's error page                 | 13 (its words), 18                                                                               |

User story, and the slice that proves it: 1 and 25: 31; 9: 59; 10: 49; 11: 24; 12: 16; 13: 20; 14 and 19: 17; 15: 22; 18: 28; 20: 26; 21 and 48: 13; 22: 18; 23: 21; 24: 19; 26 to 28: 23; 29: 30; 30, 31: 8; 32 to 35: 63; 36, 37: 9; 38, 41: 65; 39, 40: 10; 42: 64; 43, 44, 46, 53: 11; 45: 67; 47, 50, 52: 66; 51: 58. Builders' stories (slices 35 to 48) are proved by their unit tests and shown by the sweeps.

## Retired slices

Retired 2026-11-30, nothing of theirs started: slice 3 (the app frame and groups), 4 (the timeline), 5 (medications), 6 (the Planner side), 7 (the rest of the app). _Coverage_ says where each part went.

---

## Slice 1: The machinery, end to end

Stack: yes · Reads: docs/domain/components.md, docs/domain/app-shell.md, docs/domain/auth.md, docs/domain/security-headers.md, docs/layout.md · Tests: unit, component, e2e:sign-in

**User stories:** 2–8, 22, 45, 46, 52, 53.

### What to build

Add `i18next` and `react-i18next` (and `eslint-plugin-i18next` as a dev dependency), each pinned exactly at the newest release at least a day old. If the lint plugin doesn't work with ESLint 10's flat config, write a small local rule with the same job and don't add the plugin; say which in the hand-off.

The language core in the data package's schema: the supported list, the `language` preference field with its resolver, and `resolveLanguage`. The catalog package or folder, its typing (English types the keys; Spanish is checked against English), the `common` namespace's skeleton with one region per sweep slice, and the glossary.

The wiring: an instance per request on the server, reading the cookie and `Accept-Language`; one on the device, reading the saved preference, the local copy and `navigator.languages`; `<html lang>`; the provider at the root for both build targets; lazy Spanish chunks and their service-worker caching; the missing-key rule (fallback in production, throw in development and tests); the test setup pinning English.

The language picker: in Settings beside units (saves the preference, sets the cookie and the local copy, applies at once) and on the sign-in and sign-up pages (cookie and local copy only). Translate the sign-in, sign-up and sign-out pages fully, English and Spanish, as the proof.

Install the lint rule with every folder off except the sign-in routes. Record the bundle sizes before and after and raise the budget only by the libraries' cost.

### Acceptance criteria

- [ ] Unit tests for `resolveLanguage`: preference wins; cookie next; the browser list in order; `es-MX` gives `es`; unsupported and malformed values are skipped; nothing gives `en`.
- [ ] A type-level proof: a Spanish namespace missing a key, or with an extra one, fails `typecheck` (shown once in the hand-off, not committed).
- [ ] A catalog parity unit test: every Spanish entry has the same interpolation placeholders as English and the plural forms Spanish needs.
- [ ] Component tests: the Settings picker saves and the page switches without a reload; the sign-in page renders in Spanish with the cookie set; a missing key throws in tests.
- [ ] `e2e:sign-in` gains one step: with a Spanish `Accept-Language` and no cookie, the server-rendered sign-in page is Spanish with `<html lang="es">`; choosing English sets the cookie and survives a reload.
- [ ] The native build starts in the locally saved language with no server (a unit or component test of the device resolver's inputs is enough).
- [ ] The CSP is unchanged or its change is explained ([security-headers](../docs/domain/security-headers.md)).
- [ ] `pnpm build:budget` passes; Spanish chunks are outside the entry, root and app groups; the hand-off gives the before and after sizes.
- [ ] Every existing test passes with its expected text unchanged. `pnpm check` passes.

**Blocked by:** the start conditions. **Blocks:** every other slice.

---

## Slice 2: The shared pieces

Stack: no · Reads: docs/domain/components.md, docs/domain/data-layer.md, docs/domain/api.md, docs/domain/i18n.md · Tests: unit, component

**User stories:** 10–24, 49.

### What to build

The format helpers take the active language (dates, times, zoned times, relative times, day labels, lists, numbers), with one way for screens to get them already bound to it. Replace hardcoded English locales in the helpers themselves and in shared code; leave and name the machine formats.

The `errors` namespace and the lookup by code with the server-message fallback, used wherever the client shows a service error. Spanish entries for the codes a user can see (those thrown by procedures reachable from the app's screens); list the ones left to fall back.

Validation: Zod messages that reach users become keys, resolved by the shared form helpers at display. Schemas stay client-safe and language-free.

The label maps (roles and descriptions, medication type, form, status, stop reason and field labels, vitals, entry kinds, search result kinds, conditions, repeat choices) return keys or take a translate function; collapse the duplicated role label maps into one (the staff area keeps reading English through it).

The shared `ui/` components and the `common` namespace: every literal in `components/ui/` (default labels, `aria-label`s, the confirm dialog's buttons, toasts, undo) in both languages. Turn the lint rule on for `components/ui/`.

### Acceptance criteria

- [ ] Unit tests for each format helper in `en` and `es` at the pinned zone: a day, a time, a relative time on both sides of now, a list of one, two and three, a decimal number.
- [ ] Unit tests for the error lookup: a known code in Spanish; an unknown code gives the server's message; a 500 gives the generic message in the user's language.
- [ ] Unit tests for the label maps: every value of each enum has an entry in both languages (driven from the enum, so a new value fails).
- [ ] A component test: a form's validation error renders in Spanish when the language is Spanish, in English otherwise.
- [ ] No `n === 1 ? … : …` plural or sentence concatenation remains in shared code.
- [ ] Every existing test passes with its expected text unchanged. `pnpm check` passes.

**Blocked by:** slice 1. **Blocks:** slice 12, and through it 8–11 and 13–67.

---

## Slice 12: The rest of the shared pieces

Stack: no · Model: opus · Reads: docs/domain/components.md, docs/domain/data-layer.md, docs/domain/i18n.md · Tests: unit, component · Blocked by: 2 · Check: packages/data/src/i18n/schemaMessages.test.ts

Added 2026-11-30: slice 2 came back over budget, and this is what it left. Runs before every sweep. Landed in part: the schema-message test and five builders; slices 32 to 48 and 61 hold the rest. If it won't fit one slice, do part 5's schema-message test and parts 1 and 2 first and hand back the rest.

### What to build

1. **Sentence builders** (`medicationDisplay`, `medicationPass`, `repeatRule`, `todoDisplay`, `conditionChange`, `intervalRule`, vitals' readings, `quickEntryPreview`, `searchResults`, `todoUndo`, `visitPrep`, `liveNow`, `memberContact`, `emergencyList`, `importWording`, `allergies`, `RepeatField`, `TagChips`, `DeleteTagDialog`, `EditorAvatars`): whole-sentence keys with plural forms, through a translate function and language that default to English, so the connector, emails and calendar text don't change. Screen-only ones under `routes/` stay for their sweep slice.
2. **Locales:** shared code under `lib/`, `components/` and `packages/data/src/domain/` formats through `lib/core/format` (or takes a locale); machine formats are named in a comment. `formatRelative`, `formatList` and `formatNumber` gain callers or are removed.
3. **Label maps:** one way for a screen to ask for a translated label; the missing maps (roles' `sees`, `changes`, `inProse`, months, reminder leads, list and filter labels); drop the English-constant route where no server or staff caller needs it.
4. **Bundle and loading:** find what grew the `app` group by 4,649 and split `labels` (or load it lazily) so the sweeps have room; signed-out Spanish pages load only `public`, and a failing `app` chunk doesn't fail a signed-out switch.
5. **Gaps:** a test that every schema message a screen can show has its Spanish (reworded messages must fail it); in Settings, a newer language choice mustn't report the older one as failed, nor a failed save put back the wrong language, with a component test of the save order; check which `assistantActionService` codes quick entry reaches.

### Acceptance criteria

- [ ] No `n === 1 ? … : …` plural or sentence concatenation remains in shared code (list any exception with why).
- [ ] Unit tests of the builders in `en` and `es`, one, two and zero.
- [ ] **Can't be handed back:** the schema-message test of part 5. It takes the messages from the schemas themselves (a copied list wouldn't fail on a rewording) and covers composed ones (`medicationDisplay`, `careRecipientDetails`), whose captured English must not leak into the Spanish.
- [ ] `app` is under 388,500 gzip after `pnpm build:budget`, with the figures in the hand-off.
- [ ] Every existing test passes with its expected text unchanged. `pnpm check` passes.

**Blocked by:** slice 2. **Blocks:** slice 32, and through it 8–11 and 13–67.

---

## Slice 32: Bundle: labels by map

Stack: no · Model: opus · Reads: docs/domain/data-layer.md, docs/domain/i18n.md · Tests: unit · Blocked by: 12 · Check: packages/data/src/i18n/labels.test.ts

**User stories:** 53. **Size:** about 65k; mostly mechanical imports.

### What to build

Runs alone, first. `app` is 392,000 of 392,954 gzip; slices 32, 61 and 33 together bring it under 388,500 without raising a ceiling (measured: labels about 1,000 B, slice 61's messages about 700 B).

**Labels by map:** `packages/data/src/i18n/en/labels.ts` becomes a folder of one small module per area's maps, each exported as a plain value. The `labels` namespace (same name, same keys, assembled from them) is imported only by the server, the tests and the Spanish chunk, which brings its English (`english`, as today). Its readers (`constants/roles.ts`, `quickEntry.ts`, `medicationDisplay.ts`, `vitals.ts`, `conditionChange.ts`, `medicationTypeDisplay.ts` in `packages/data`; the eleven in `apps/web/app` that import `labels`) import their own maps. `labelWords` moves out of `words.ts` to `labelWords.ts` (new) and takes the English of the one map it reads, so no builder brings the others'.

### Acceptance criteria

- [ ] `labels.test.ts`: every enum value has both languages, still driven from the enums; the assembled English has the same keys and values as before.
- [ ] A label inside a message still reads as the existing tests say.
- [ ] `pnpm build:budget`: entry and root no bigger, `app` smaller, figures in the hand-off (slice 61 checks the sum).
- [ ] Every existing test passes with its expected text unchanged. `pnpm check` passes.

**Blocked by:** slice 12. **Blocks:** slices 11, 61.

---

## Slice 61: Bundle: messages with the language

Stack: no · Model: opus · Reads: docs/domain/i18n.md, docs/domain/data-layer.md · Tests: unit · Blocked by: 32 · Check: apps/web/app/lib/i18n/errorText.test.ts

**User stories:** 53. **Size:** about 55k.

**Owns:** `packages/data/src/i18n/messageKey.ts`, `messageText.ts` and their exports and tests, `apps/web/app/lib/i18n/`, the Spanish text chunks.

### What to build

Runs alone, after slice 32.

1. **Messages:** `messageKey` and `messageText` come with the Spanish chunk (the translation group carries its lookup, which `applyLanguage` hands to `errorText.ts`), so English loads neither. `@caretook/data/i18n` stops exporting them; tests import them directly. English behaviour and `useMessageText`'s shape don't change, including a message shown before the chunk arrives (English) and after a switch.
2. **`RichText`** moves from `lib/i18n/useText.tsx` to `lib/i18n/RichText.tsx` (new): `useText.tsx` is in the root group and the first screen to use it would bring `Trans` and its parser there (nothing uses it today).

### Acceptance criteria

- [ ] An error, a label inside a message and a switch back to English behave as the existing `errorText` tests say.
- [ ] `pnpm build:budget`: entry and root no bigger; `app` at least 1,500 B smaller than the 392,000 before slice 32 (the sum of 32 and 61), with each part's figure in the hand-off.
- [ ] Every existing test passes with its expected text unchanged. `pnpm check` passes.

**Blocked by:** slice 32. **Blocks:** slices 11, 33.

---

## Slice 33: Bundle: sentences apart from rules, and the guard on English

Stack: no · Model: opus · Reads: docs/domain/data-layer.md, docs/domain/i18n.md · Tests: unit · Blocked by: 61 · Check: scripts/build/budget.test.mjs

**User stories:** 53. **Size:** about 80k.

### What to build

Runs alone. Three causes, and a check that keeps them fixed. Estimate (minified and gzipped piece by piece, 2026-11-30; a real build decides): `app` is about 390,300 after slices 32 and 61, and this slice takes off 2,000 to 2,900 B, so it ends between 387,400 and 388,300; the margin under 388,500 is 200 to 1,100 B.

1. **Sentences apart from rules.** The local tables and `timeline.sync` need rules and schemas, and their files also hold the sentence builders, so startup loads `words`, `passText`, `planText` and the wording. Move the text functions, unchanged, to their own modules, exported from the same indexes: `intervalText` out of `intervalRule.ts` (`intervalText.ts`, new); `ordinal` to `repeatEnd` out of `repeatRule.ts` (`repeatText.ts`, new; what is left imports no text); the wording half of `conditionChange.ts` (`conditionChangeText.ts`, new, still with today's English; slice 35 converts it). **The importer too:** `apps/web/app/lib/timeline/timeline.sync.ts` imports `isEntryKind` from `entryDisplay.ts`, the app group's only way to that file and so to `conditionChangeText` and `formatReading`: moving the wording alone saves nothing. It imports `isTimelineKind` from `timelineFilters.ts` instead (already in the group; `isEntryKind` only calls it, over the same seven kinds). The group layout also reaches `entryDisplay.ts` (through `QuickEntrySheet`): if that puts it in `app-helpers`, part 3 keeps it out.
2. **English loads with its route; keep it so.** An English namespace is one module: screens import it, so it sits in the chunks of the routes that use it and costs the app group nothing, unless one file the app group loads imports it, which brings the whole namespace. So: `scripts/build/budget.json` gains `textIn`, the namespaces each of entry, root and app may hold (`common`; for app also `frame`, `shellText`, `entryShell`, `periodShell`, `providerShell`), and `checkBudget` reports any other module under `packages/data/src/i18n/en/` in those groups, but the label maps (`en/labels/`). No module in `app-helpers` may import one outside `textIn` either (the chunk is in the app group, so its imports load with it). The violation names the namespace and the modules that import it: `chunk-modules.json` lists only names, so `chunkModules` in `apps/web/vite.config.ts` also writes those importers, in a separate key or file: the listing's shape (`{chunk: [id]}`) and its tests stay (`manifest.mjs`, which reads it, is in scope). `lib/i18n/RichText.tsx` joins the `forbidden` list. Module ids in the listing are absolute, so today's prefix match never matches a file of ours, whatever `budget.mjs`'s comment says: match it by its path in the repo. Namespace names that don't exist yet are fine.
3. **Chunks:** `scripts/build/chunks.mjs` `helperGroups` never puts a module of `packages/data/src/i18n/`, `apps/web/app/lib/i18n/RichText.tsx` or `apps/web/app/lib/timeline/entryDisplay.ts`, in `app-helpers` or `landing-helpers`: `app-helpers` is in the app group and would take any namespace the group layout reaches. The fixed rule, not the accident that the index makes them look public today.

No existing ceiling changes.

### Acceptance criteria

- [ ] Unit tests in `budget.test.mjs`: a namespace outside `textIn` in the app group is a violation, an allowed one and one only a route chunk holds are not; in `chunks.test.mjs`: an English namespace, `RichText.tsx` or `entryDisplay.ts`, reached by the group layout joins no helper group; `RichText.tsx` in the app group, with an absolute id, is a `forbidden` violation; a violation of `textIn` names the importer.
- [ ] `entryDisplay.ts` is in no chunk of the app group (the listing, in the hand-off).
- [ ] `app` is under 388,500 after `pnpm build:budget`, entry at most 132,881, root at most 143,463, with the figures in the hand-off. If it is over, say what is left and which module holds it; never raise a ceiling. A miss doesn't block landing if `app` is under its ceiling and smaller than after slice 61: the hand-off's figure then replaces 388,500 in slice 34, and the orchestrator decides at the boundary.
- [ ] A throwaway proof in the hand-off (reverted): a 200-string namespace used by a route leaves `app` within 100 B; imported by `lib/live-notes/liveNow.ts`, the budget fails naming it.
- [ ] Every existing test passes with its expected text unchanged. `pnpm check` passes.

**Blocked by:** slice 61. **Blocks:** slices 11, 34.

---

## Slice 34: Loading: signed-out pages load only their text

Stack: no · Model: opus · Reads: docs/domain/app-shell.md, docs/domain/auth.md, docs/domain/i18n.md · Tests: unit, component · Blocked by: 33 · Check: apps/web/app/lib/i18n/language.test.ts

**User stories:** 4, 7, 8, 52. **Size:** about 70k.

### What to build

Runs alone (it edits the loaders slice 13 registers into). A signed-out Spanish page loads only `public`; the `app` group loads where the app's screens do.

`applyLanguage` takes the groups the page needs: `public` always, `app` on the app's pages (the same rule as `scripts/build/chunks.mjs` `routeKind`: `/app`, `/admin`, invite and join). Entering `/app` from a signed-out page, and a switch there, load `app` before its screens show it (the layout's `clientLoader`, a shared route's: no server `loader`). That wait is at most `START_WAIT_MS`: past it, or on a failure, the app opens in English, and Spanish shows when the text arrives. A failing `app` chunk doesn't fail a signed-out switch; on an app page the page stays as it was, as today, and a later start tries again. `errors` (its English and lookup with it) moves to `public`, so form and service errors on signed-out pages stay Spanish; its label words need `labels` only where the app is. The service worker keeps both groups for a chosen language, so a first offline start in the app is Spanish. English loads nothing, as now.

### Acceptance criteria

- [ ] Unit tests: a signed-out start or switch asks for `public` only; an app start asks for both; a failing `app` chunk leaves a signed-out switch done; entering the app then loads it; a load that never settles lets the app open in English after `START_WAIT_MS`.
- [ ] Component test (`language.browser.test.tsx`): a validation error on a signed-out page is Spanish with only `public` loaded.
- [ ] `tellWorkerLanguage` still lists both groups. `pnpm build:budget` passes, with the figures in the hand-off; `app` stays under 388,500 (or slice 33's figure, if it missed).
- [ ] Every existing test passes with its expected text unchanged. `pnpm check` passes.

**Blocked by:** slice 33. **Blocks:** slices 11, 13, 43.

---

## Slice 13: The sweeps' ground

Stack: no · Model: opus · Reads: docs/domain/components.md, docs/domain/data-layer.md, docs/domain/i18n.md · Tests: unit · Blocked by: 34 · Check: apps/web/app/lib/app-shell/pageTitle.test.ts

**User stories:** 21, 48 (proved here). **Size:** about 70k.

### What to build

Everything the builders and sweeps would otherwise all edit, so that no two of them share a file. It extracts no screen's text and reads what slices 32, 61, 33 and 34 left first.

1. **Namespaces:** an empty stub, English and Spanish, of every namespace _Ownership_ lists, registered once in `packages/data/src/i18n/index.ts`, `types.ts`, `server.ts` and the Spanish text chunks, English always re-exported through the index (slice 33's chunk rule). `joining`, `consents` and `marketing` load with the signed-out pages (`public`), `emails` and `calendar` on the server only (no client chunk, English or Spanish), the rest with the app. A stub its owner fills needs no other file edited. Stubs stay out of the startup chunks (slice 33's guard).
2. **The guard:** `scripts/eslint/text-guard.mjs` `TRANSLATED_FILES` becomes the sum of one list per owning slice, a file each in `scripts/eslint/translated/` (new, empty here, named by the slice's first namespace); a slice edits only its own. The tests in `scripts/eslint/rules.test.mjs` that name untranslated files as examples move to dev routes, which stay untranslated.
3. **Titles:** one helper, `apps/web/app/lib/app-shell/pageTitle.ts` (new), for a page's `meta` title (the words, an optional section, "· Caretook"; the name is never translated). Each route's owner adopts it.
4. **The error page's words:** `common` gains the keys of root's `ErrorBoundary` (its title, "404", "Page not found.", "An unexpected error occurred."), in both languages. It is in the root group, where `textIn` allows only `common`, and signed-out pages don't load the app's text; slice 18 uses them.

### Acceptance criteria

- [ ] Unit tests of the title helper (`pageTitle.test.ts` is new).
- [ ] Every namespace in _Ownership_ is registered once and passes `typecheck` and the parity test while empty.
- [ ] No builder or sweep needs to edit a registration file, `text-guard.mjs` or `common` (shown in the hand-off by filling one stub and reverting).
- [ ] `pnpm build:budget` passes and `app` grew by under 300 B, with the sizes in the hand-off.
- [ ] The error page's words are in `common` in both languages (the parity test), and the hand-off names their keys for slice 18.
- [ ] Only the guard's two example paths change in existing tests.
- [ ] Every existing test passes with its expected text unchanged. `pnpm check` passes.

**Blocked by:** slice 34. **Blocks:** slices 11, 35, 36, 37, 38.

---

## Slice 43: The language setting's save order

Stack: no · Model: opus · Reads: docs/domain/app-shell.md, docs/domain/components.md, docs/domain/i18n.md · Tests: component · Blocked by: 34 · Check: apps/web/app/routes/app/settings/language/languageSave.browser.test.tsx

**User stories:** 3, 6. **Size:** about 55k.

### What to build

In `apps/web/app/routes/app/settings/language/route.tsx`: a newer choice mustn't report the older one as failed (`applyLanguage` says false both for a failed load and for a newer choice; `chooseLanguage` tells them apart), and a failed save mustn't put back a language that a newer choice has already replaced, nor one that wasn't the last saved. `useSavedChoice` and its words stay as they are. `languageSave.browser.test.tsx` is new.

### Acceptance criteria

- [ ] Component tests of the order: choose A then B while A loads (B shown and saved, no error); A's save fails after B was chosen (B stays); the only save fails (the saved language is back, the error shows).
- [ ] Every existing test passes with its expected text unchanged. `pnpm check` passes.

**Blocked by:** slice 34. **Blocks:** slices 11, 35, 36, 37, 38.

---

## Slice 35: Builders: a condition's changes

Stack: no · Model: opus · Reads: docs/domain/data-layer.md, docs/domain/profiles.md, docs/domain/i18n.md · Tests: unit · Blocked by: 13, 43 · Check: packages/data/src/i18n/conditionText.test.ts

**User stories:** 11, 12, 13. **Size:** about 65k.

### What to build

`conditionChangeText.ts` (slice 33 split it out of `conditionChange.ts`): titles, summaries and field lines, "Managed by …", the month of "since" (months through the words' locale). Namespace `conditionText`; `conditionText.test.ts` is new. Whole-sentence keys with plural forms. `words` is the last argument, `ENGLISH` by default, so the connector, emails and calendar text don't change; no sentence goes in a file the app group loads unless its namespace may be there (slice 33).

### Acceptance criteria

- [ ] Unit tests in both languages: none, one, two and many, with the English asserted equal to today's.
- [ ] No `n === 1 ? … : …` plural and no joined fragments remain in the converted functions (exceptions named with why).
- [ ] `pnpm build:budget` passes; `app` grew by under 200 B.
- [ ] Every existing test passes with its expected text unchanged. `pnpm check` passes.

**Blocked by:** slices 13, 43. **Blocks:** slices 11, 39, 40, 41, 42.

---

## Slice 36: Builders: vitals' readings and quick entry's preview

Stack: no · Model: opus · Reads: docs/domain/data-layer.md, docs/domain/timeline.md, docs/domain/i18n.md · Tests: unit · Blocked by: 13, 43 · Check: packages/data/src/i18n/vitalText.test.ts

**User stories:** 14, 20. **Size:** about 80k.

### What to build

The readings' wording in `packages/data/src/db/schema/timeline/vitals.ts` (moved to `vitalText.ts`, new, where the app group would otherwise load it) and its numbers, and `packages/data/src/db/schema/assistant/quickEntryPreview.ts`. The parser and its words stay English. Namespace `vitalText`; `vitalText.test.ts` is new. If it won't fit, hand back the preview. Whole-sentence keys with plural forms. `words` is the last argument, `ENGLISH` by default, so the connector, emails and calendar text don't change; no sentence goes in a file the app group loads unless its namespace may be there (slice 33).

### Acceptance criteria

- [ ] Unit tests in both languages: none, one, two and many, with the English asserted equal to today's.
- [ ] No `n === 1 ? … : …` plural and no joined fragments remain in the converted functions (exceptions named with why).
- [ ] `pnpm build:budget` passes; `app` grew by under 200 B.
- [ ] Units stay what the user chose; a decimal is in the words' locale.
- [ ] Every existing test passes with its expected text unchanged. `pnpm check` passes.

**Blocked by:** slices 13, 43. **Blocks:** slices 11, 39, 40, 41, 42.

---

## Slice 37: Builders: visit prep

Stack: no · Model: opus · Reads: docs/domain/data-layer.md, docs/domain/appointments.md, docs/domain/i18n.md · Tests: unit · Blocked by: 13, 43 · Check: apps/web/app/lib/appointments/visitText.test.ts

**User stories:** 10, 12, 13. **Size:** about 75k.

### What to build

`apps/web/app/lib/appointments/visitPrep.ts`: its counts, "once"/"n times", lists and numbers, and its locales ("en-US" sorting is a machine order: say so in a comment). Namespace `visitText`; `visitText.test.ts` is new. `visitPrep.test.ts` stays as it is. Whole-sentence keys with plural forms. `words` is the last argument, `ENGLISH` by default, so the connector, emails and calendar text don't change; no sentence goes in a file the app group loads unless its namespace may be there (slice 33).

### Acceptance criteria

- [ ] Unit tests in both languages: none, one, two and many, with the English asserted equal to today's.
- [ ] No `n === 1 ? … : …` plural and no joined fragments remain in the converted functions (exceptions named with why).
- [ ] `pnpm build:budget` passes; `app` grew by under 200 B.
- [ ] Every existing test passes with its expected text unchanged. `pnpm check` passes.

**Blocked by:** slices 13, 43. **Blocks:** slices 11, 39, 40, 41, 42.

---

## Slice 38: Builders: the emergency list and member contacts

Stack: no · Model: opus · Reads: docs/domain/data-layer.md, docs/domain/profiles.md, docs/domain/i18n.md · Tests: unit · Blocked by: 13, 43 · Check: apps/web/app/lib/profiles/careText.test.ts

**User stories:** 13. **Size:** about 75k.

### What to build

`apps/web/app/lib/profiles/emergencyList.ts` (the joined names, "doesn't"/"don't") and `memberContact.ts`. Namespace `careText`; `careText.test.ts` is new. Whole-sentence keys with plural forms. `words` is the last argument, `ENGLISH` by default, so the connector, emails and calendar text don't change; no sentence goes in a file the app group loads unless its namespace may be there (slice 33).

### Acceptance criteria

- [ ] Unit tests in both languages: none, one, two and many, with the English asserted equal to today's.
- [ ] No `n === 1 ? … : …` plural and no joined fragments remain in the converted functions (exceptions named with why).
- [ ] `pnpm build:budget` passes; `app` grew by under 200 B.
- [ ] The _Review_ section lists the emergency wording.
- [ ] Every existing test passes with its expected text unchanged. `pnpm check` passes.

**Blocked by:** slices 13, 43. **Blocks:** slices 11, 39, 40, 41, 42.

---

## Slice 39: Builders: who is writing, with whom, imports

Stack: no · Model: opus · Reads: docs/domain/data-layer.md, docs/domain/live-notes.md, docs/domain/providers.md, docs/domain/i18n.md · Tests: unit · Blocked by: 35, 36, 37, 38 · Check: apps/web/app/lib/live-notes/liveText.test.ts

**User stories:** 12, 13, 22. **Size:** about 60k.

### What to build

`apps/web/app/lib/live-notes/liveNow.ts`, `components/notes/EditorAvatars.tsx`, `lib/providers/entryProviders.ts` ("with … and n more") and `lib/providers/importWording.ts`. The first three are `shellText` (small: the app group loads it), imports are `importText`. `liveText.test.ts` is new. Whole-sentence keys with plural forms. `words` is the last argument, `ENGLISH` by default, so the connector, emails and calendar text don't change; no sentence goes in a file the app group loads unless its namespace may be there (slice 33).

### Acceptance criteria

- [ ] Unit tests in both languages: none, one, two and many, with the English asserted equal to today's.
- [ ] No `n === 1 ? … : …` plural and no joined fragments remain in the converted functions (exceptions named with why).
- [ ] `pnpm build:budget` passes; `app` grew by under 200 B.
- [ ] Every existing test passes with its expected text unchanged. `pnpm check` passes.

**Blocked by:** slices 35, 36, 37, 38. **Blocks:** slices 11, 44, 45, 46, 47, 48.

---

## Slice 40: Builders: todos and tags, counted

Stack: no · Model: opus · Reads: docs/domain/data-layer.md, docs/domain/todos.md, docs/domain/tags.md, docs/domain/i18n.md · Tests: unit · Blocked by: 35, 36, 37, 38 · Check: apps/web/app/lib/todos/tallyText.test.ts

**User stories:** 12, 23. **Size:** about 65k.

### What to build

`apps/web/app/lib/todos/todoUndo.ts`, `lib/todos/entryTodoDisplay.ts`, `components/todos/TodoMenu.tsx`, `components/tags/TagChips.tsx`, `components/tags/DeleteTagDialog.tsx` (`recordCount`) and `todoRepeatText` in `packages/data/src/domain/todos/todoRules.ts`: short functions, one or two sentences each. Namespace `tallyText`; `tallyText.test.ts` is new. Whole-sentence keys with plural forms. `words` is the last argument, `ENGLISH` by default, so the connector, emails and calendar text don't change; no sentence goes in a file the app group loads unless its namespace may be there (slice 33).

### Acceptance criteria

- [ ] Unit tests in both languages: none, one, two and many, with the English asserted equal to today's.
- [ ] No `n === 1 ? … : …` plural and no joined fragments remain in the converted functions (exceptions named with why).
- [ ] `pnpm build:budget` passes; `app` grew by under 200 B.
- [ ] Every existing test passes with its expected text unchanged. `pnpm check` passes.

**Blocked by:** slices 35, 36, 37, 38. **Blocks:** slices 11, 44, 45, 46, 47, 48.

---

## Slice 41: Builders: allergies, search, meds and the repeat field

Stack: no · Model: opus · Reads: docs/domain/data-layer.md, docs/domain/medications.md, docs/domain/search.md, docs/domain/appointments.md, docs/domain/i18n.md · Tests: unit · Blocked by: 35, 36, 37, 38 · Check: apps/web/app/lib/medications/findText.test.ts

**User stories:** 12, 13, 29. **Size:** about 75k.

### What to build

`apps/web/app/lib/medications/allergies.ts` (`matchText`, "Matches an allergy on file"), `lib/medications/medicationStrip.ts` (`medCountText`), `lib/search/searchResults.ts` (`countText` and its list) and `components/repeat/RepeatField.tsx` with `UNIT_LABELS` in `lib/appointments/repeatChoice.ts` (its two date formats too). Matching is unchanged. Namespace `findText`; `findText.test.ts` is new. Whole-sentence keys with plural forms. `words` is the last argument, `ENGLISH` by default, so the connector, emails and calendar text don't change; no sentence goes in a file the app group loads unless its namespace may be there (slice 33).

### Acceptance criteria

- [ ] Unit tests in both languages: none, one, two and many, with the English asserted equal to today's.
- [ ] No `n === 1 ? … : …` plural and no joined fragments remain in the converted functions (exceptions named with why).
- [ ] `pnpm build:budget` passes; `app` grew by under 200 B.
- [ ] Every existing test passes with its expected text unchanged. `pnpm check` passes.

**Blocked by:** slices 35, 36, 37, 38. **Blocks:** slices 11, 44, 45, 46, 47, 48.

---

## Slice 42: Builders: slice 12's leftovers

Stack: no · Model: opus · Reads: docs/domain/data-layer.md, docs/domain/medications.md, docs/domain/todos.md, docs/domain/i18n.md · Tests: unit · Blocked by: 35, 36, 37, 38 · Check: packages/data/src/i18n/builderGaps.test.ts

**User stories:** 12, 13, 19. **Size:** about 75k.

### What to build

What slice 12 converted but left joined or untested. `medicationDisplay.ts` still joins fields, counts and the "… are also given at other times" message; `repeatText.ts` and `todoDisplay.ts` still join weekday and other lists: each becomes `listWords` or a whole key. A schema's own message stays English, as `errors` matches it (say which). Then tests of the Spanish nothing covers: `doseWarningText`, `extraDoseText`, `dueSlotLabel`, `slotStateText`, `passMovedText`, `doseSlotText`, `medicationSummaryLine`, `dayHeading`, `completedText`. `builderGaps.test.ts` is new.

### Acceptance criteria

- [ ] Unit tests of those nine functions in both languages, English equal to today's.
- [ ] A list of the remaining joins in the five converted builders, each with why it stays.
- [ ] Every existing test passes with its expected text unchanged. `pnpm check` passes.

**Blocked by:** slices 35, 36, 37, 38. **Blocks:** slices 11, 44, 45, 46, 47, 48.

---

## Slice 44: Refusals and default messages

Stack: no · Model: opus · Reads: docs/domain/sync.md, docs/domain/i18n.md · Tests: unit · Blocked by: 39, 40, 41, 42 · Check: packages/data/src/i18n/deviceRefusals.test.ts

**User stories:** 16, 17. **Size:** about 75k.

### What to build

The messages no test reaches today. (1) **Device refusals:** what the local writes (`apps/web/app/lib/**/*.sync.ts`) return and no `errors` entry holds (32 counted on 2026-11-30, such as "That med time is gone. It may have been deleted.", "This event was already rescheduled", "Choose one of the tag colors.", and the counted one in `providers.sync.ts`) get Spanish in `errors`, matched by their English, with a test that takes them from the code. (2) **Zod's default messages** ("Invalid input", "Invalid UUID" and the others a screen can show) get Spanish, taken from Zod itself in the test. The `.sync.ts` messages and schemas stay English; a counted one is matched by one pattern per form. `deviceRefusals.test.ts` is new.

### Acceptance criteria

- [ ] Unit test: every refusal in `lib/**/*.sync.ts` and every Zod default a screen can show has Spanish, or a reasoned exception; a reworded refusal fails it (shown once).
- [ ] The sweeps need edit neither `errors` nor a `.sync.ts` message.
- [ ] Every existing test passes with its expected text unchanged. `pnpm check` passes.

**Blocked by:** slices 39, 40, 41, 42. **Blocks:** slices 11, 14, 15, 16, 17.

---

## Slice 45: Consents in Spanish

Stack: no · Model: opus · Reads: docs/domain/care-groups.md, docs/domain/connectors.md, docs/domain/i18n.md · Tests: unit · Blocked by: 39, 40, 41, 42 · Check: packages/data/src/i18n/consents.test.ts

**User stories:** 21. **Size:** about 50k.

### What to build

The namespace `consents` holds the English of `CONSENT_TEXT`, `ATTESTATION_TEXT`, `SHARED_WITH_MEMBERS`, `DETAILS_CONSENT_TEXT`, `CONNECTOR_CONSENT_TEXT` and the legal checkbox's parts, with a Spanish rendering. The constants and their versions don't change; the server, the connector and records keep using them. `consents.test.ts` is new.

### Acceptance criteria

- [ ] Unit test: `consents`' English equals each versioned constant.
- [ ] The _Review_ section lists all of `consents` for legal review.
- [ ] Every existing test passes with its expected text unchanged. `pnpm check` passes.

**Blocked by:** slices 39, 40, 41, 42. **Blocks:** slices 11, 14, 15, 16, 17.

---

## Slice 46: Label maps

Stack: no · Model: opus · Reads: docs/domain/care-groups.md, docs/domain/calendars.md, docs/domain/i18n.md · Tests: unit · Blocked by: 39, 40, 41, 42 · Check: packages/data/src/constants/roles.test.ts

**User stories:** 15, 18, 19, 20. **Size:** about 75k.

### What to build

One way for a screen to ask for a label: `labelWords(map, value, useWords())`, said in the module's own comment. The maps that are missing, in `packages/data/src/i18n/en/labels/` and the Spanish: roles' `sees`, `changes` and `inProse` (`constants/roles.ts` reads their English), reminder leads (`domain/calendars/reminderPlan.ts`, `lib/calendars/reminderChoices.ts`), and the list and filter labels shared by more than one area (`WHO_LABELS`, the timeline's and the medication list's filter names). `CONNECTOR_SCOPE_LABELS` (the connector's) and the staff's stay English. The English constants the web reads (`PRESET_LABELS`, `SEVERITY_LABELS`, `SECTION_LABELS`, `CODE_STATUS_LABELS`, …) go with their owner's sweep: the hand-off lists each with its readers and whether a server or staff caller keeps it. `labels.test.ts` covers the new maps.

### Acceptance criteria

- [ ] Unit tests: every value of each new map has both languages, driven from the enum.
- [ ] The _Review_ section lists the role wording (gendered in Spanish).
- [ ] `pnpm build:budget` passes; `app` grew by under 300 B.
- [ ] Every existing test passes with its expected text unchanged. `pnpm check` passes.

**Blocked by:** slices 39, 40, 41, 42. **Blocks:** slices 11, 14, 15, 16, 17.

---

## Slice 47: Locales: the timeline and the shared core

Stack: no · Model: opus · Reads: docs/domain/timeline.md, docs/domain/i18n.md · Tests: unit · Blocked by: 39, 40, 41, 42 · Check: apps/web/app/lib/timeline/timelineLocale.test.ts

**User stories:** 10, 11, 49. **Size:** about 65k.

### What to build

`apps/web/app/lib/timeline/timelineDays.ts`, `timelineJump.ts`, `entryLabels.ts` (its "or" list too) and `lib/core/timeOfDay.ts` format through `lib/core/format` (or take its locale), and a machine format (the `en-CA` day, a year compare, a key) says so in a comment. A function keeps its callers: the language is the last argument and defaults to the one in use. The domain's (`packages/data/src/domain/`: `zonedDay`, `entryTiming`, `todoRules`, `conditionOrder`, `dayLabel`, `quickEntryTime`) are machine formats or take a locale: comment or fix each. `formatRelative`, `formatList` and `formatNumber` in `lib/core/format.ts` gain callers here or in slice 48, or the hand-off says which to remove and slice 66 removes it. `timelineLocale.test.ts` is new. `calendarText` is slice 9's; the print sheets' are 53's and 31's; `connectGuide`'s 58's.

### Acceptance criteria

- [ ] Unit tests in `en` and `es` of each changed function; English equal to today's.
- [ ] A list of every locale left in `packages/data/src/domain/` with why.
- [ ] Every existing test passes with its expected text unchanged. `pnpm check` passes.

**Blocked by:** slices 39, 40, 41, 42. **Blocks:** slices 11, 14, 15, 16, 17.

---

## Slice 48: Locales: events, periods and the profile

Stack: no · Model: opus · Reads: docs/domain/appointments.md, docs/domain/profiles.md, docs/domain/i18n.md · Tests: unit · Blocked by: 39, 40, 41, 42 · Check: apps/web/app/lib/appointments/eventLocale.test.ts

**User stories:** 10, 14, 49. **Size:** about 60k.

### What to build

`apps/web/app/lib/appointments/upcomingLabels.ts` and `eventCancel.ts`, `lib/care-periods/periodDisplay.ts`, `lib/profiles/recipientDisplay.ts` and `vitalAverages.ts` format through `lib/core/format` (or take its locale), and a machine format (the `en-CA` day, a year compare, a key) says so in a comment. A function keeps its callers: the language is the last argument and defaults to the one in use. `eventLocale.test.ts` is new. (Dates and numbers only; the sentences are the sweeps'.)

### Acceptance criteria

- [ ] Unit tests in `en` and `es` of each changed function; English equal to today's.
- [ ] `pnpm build:budget` passes; `app` grew by under 200 B (`periodDisplay` is in it).
- [ ] Every existing test passes with its expected text unchanged. `pnpm check` passes.

**Blocked by:** slices 39, 40, 41, 42. **Blocks:** slices 11, 14, 15, 16, 17.

---

## Slice 14: Entries: rows, menus and dialogs

Stack: no · Model: opus · Reads: docs/domain/components.md, docs/domain/timeline.md, docs/domain/live-notes.md, docs/domain/i18n.md · Tests: unit, component · Blocked by: 44, 45, 46, 47, 48 · Check: apps/web/app/components/entry/entryRemoval.browser.test.tsx

**User stories:** the standing ones (_Sweep rules_).

**Owns:** `components/entry/` (under `apps/web/app/`); namespaces `entries`. Size: about 66k

### What to build

Extract every user-facing string these folders own, in both languages, under the _Sweep rules_. The shared entry rows, menus, dialogs and the remind-me sheet.

### Acceptance criteria

- [ ] The standing criteria (_Sweep rules_).

**Blocked by:** slices 44, 45, 46, 47, 48. **Blocks:** slices 11, 18, 49, 50, 51.

---

## Slice 15: Events and repeats

Stack: no · Model: opus · Reads: docs/domain/components.md, docs/domain/appointments.md, docs/domain/i18n.md · Tests: unit, component · Blocked by: 44, 45, 46, 47, 48 · Check: apps/web/app/lib/appointments/repeatChoice.test.ts

**User stories:** the standing ones (_Sweep rules_).

**Owns:** `components/repeat/`, `components/schedule/`, `lib/appointments/` (under `apps/web/app/`); namespaces `events`. Size: about 70k

### What to build

Extract every user-facing string these folders own, in both languages, under the _Sweep rules_. The repeat field, sheet and series scope words, rescheduling, upcoming labels, the visit-prep wording in `lib/appointments`. The repeat sentences ("every 2 weeks on Monday") are whole-sentence keys with plurals, slices 12 and 41's builders; this slice uses them and fills their gaps.

### Acceptance criteria

- [ ] The standing criteria (_Sweep rules_).
- [ ] Unit tests for the repeat sentences in both languages: daily, weekly on several days, every n weeks, monthly on a date, monthly on the last weekday (a case slice 12 already tests is named in the hand-off, not repeated).

**Blocked by:** slices 44, 45, 46, 47, 48. **Blocks:** slices 11, 18, 49, 50, 51.

---

## Slice 16: Todos and tags, shared

Stack: no · Model: opus · Reads: docs/domain/components.md, docs/domain/todos.md, docs/domain/tags.md, docs/domain/i18n.md · Tests: unit, component · Blocked by: 44, 45, 46, 47, 48 · Check: apps/web/app/components/todos/todoRow.browser.test.tsx

**User stories:** 12 (proved here), and the standing ones (_Sweep rules_).

**Owns:** `components/todos/`, `components/tags/`, `lib/todos/`, `lib/tags/`, `routes/app/groups/settings/tags/` (under `apps/web/app/`); namespaces `todos`, `tags`. Size: 127 strings in 26 files (98 kB), about 81k tokens.

### What to build

Extract every user-facing string these folders own, in both languages, under the _Sweep rules_. The shared todo row, tick and its undo toast, tree, quick add, links and repeat-delete dialog; tag chips, editor, picker, merge and delete dialogs; the Tags settings page; the todo and tag wording in `lib/`.

### Acceptance criteria

- [ ] The standing criteria (_Sweep rules_).
- [ ] Unit tests: one and several in `es` for the todo and tag counts this slice extracts.

**Blocked by:** slices 44, 45, 46, 47, 48. **Blocks:** slices 11, 18, 49, 50, 51.

---

## Slice 17: Medications, shared

Stack: no · Model: opus · Reads: docs/domain/components.md, docs/domain/medications.md, docs/domain/i18n.md · Tests: unit, component · Blocked by: 44, 45, 46, 47, 48 · Check: apps/web/app/components/medications/medicationCard.browser.test.tsx

**User stories:** 14, 19 (proved here), and the standing ones (_Sweep rules_).

**Owns:** `components/medications/`, `lib/medications/` (under `apps/web/app/`); namespaces `medications`. Size: 147 strings in 22 files (96 kB), about 83k tokens.

### What to build

Extract every user-facing string these folders own, in both languages, under the _Sweep rules_. The medication card, form, schedule and interval fields, status actions, dose marks, pass card, allergies and conditions regions, and the wording in `lib/medications`. Units stay the user's choice. The name and allergy suggestion lists stay English (see _Sweep rules_).

### Acceptance criteria

- [ ] The standing criteria (_Sweep rules_).
- [ ] The hand-off's _Review_ section lists every medical term's Spanish in `medications`.

**Blocked by:** slices 44, 45, 46, 47, 48. **Blocks:** slices 11, 18, 49, 50, 51.

---

## Slice 18: The app frame

Stack: no · Model: opus · Reads: docs/domain/components.md, docs/domain/app-shell.md, docs/domain/care-groups.md, docs/domain/sync.md, docs/domain/i18n.md · Tests: unit, component · Blocked by: 14, 15, 16, 17 · Check: apps/web/app/routes/app/layout/appLoading.browser.test.tsx

**User stories:** 22 (proved here), and the standing ones (_Sweep rules_).

**Owns:** `routes/app/layout/`, `components/brand/`, `components/shell/`, `lib/app-shell/`, `lib/sync/`, `lib/core/`, `root.tsx` (under `apps/web/app/`); namespaces `frame` (what the app group loads), `shellPages` (the rest). Size: about 72k. If it runs over, the named hand-back is the `AppLoading` hydration work (all of it, with its two tests).

### What to build

Extract every user-facing string these folders own, in both languages, under the _Sweep rules_. The `/app` layout, navigation, group menu and user menu, sync and offline notices, update notice, pull to refresh, the getting-started card's words, "Changes not saved" wording, and root's error page, with slice 13's `common` keys (no other namespace: it is in the root group and signed-out pages show it). Keep `frame` small: it is in the `app` budget group.

`AppLoading`'s `STARTUP_WORDS` (and its bar's label) with this hydration plan: both languages' words sit in `lib/sync/startup.ts` as a `Record<Language, …>` (a new language fails `typecheck`), not in a catalog, because the Spanish chunk arrives too late. The first render, on the server and the device alike, uses the shell's own `<html lang>`, so hydration always matches, whichever language's shell the service worker kept; an effect after hydration switches to the resolved language. The native file's shell is `en`, so it starts English and switches. The exported `STARTUP_WORDS` the tests read stays the English map.

### Acceptance criteria

- [ ] The standing criteria (_Sweep rules_).
- [ ] Component tests: the start-up screen in a Spanish shell is Spanish at first render with no hydration warning; in an English shell with Spanish resolved it switches after hydration; English is unchanged.
- [ ] A component test: the error page is Spanish with only `public` loaded.
- [ ] The hand-off gives entry, root and app sizes before and after (`pnpm build:budget`).

**Blocked by:** slices 14, 15, 16, 17. **Blocks:** slices 11, 19, 20, 21, 59.

---

## Slice 49: Entries: the timeline's wording and live notes

Stack: no · Model: opus · Reads: docs/domain/components.md, docs/domain/timeline.md, docs/domain/live-notes.md, docs/domain/i18n.md · Tests: unit, component · Blocked by: 14, 15, 16, 17 · Check: apps/web/app/lib/timeline/entryLabels.test.ts

**User stories:** 10 (proved here), and the standing ones (_Sweep rules_).

**Owns:** `components/notes/`, `components/members/`, `lib/timeline/`, `lib/live-notes/`, `routes/app/groups/settings/symptoms/` (under `apps/web/app/`); namespaces `entryWords`, `entryShell`. Size: about 62k

### What to build

Extract every user-facing string these folders own, in both languages, under the _Sweep rules_. The live-note editor's chrome, mentions and "live now"; the timeline's pure wording (labels, day headings, jumps, origins); the Symptoms settings page. `liveEntry`, `liveNow` and `entryDisplay` are in the app group: their own words are `entryShell`.

### Acceptance criteria

- [ ] The standing criteria (_Sweep rules_).
- [ ] Unit tests: entry labels and day headings in `es`, with the weekday and month in Spanish order.

**Blocked by:** slices 14, 15, 16, 17. **Blocks:** slices 11, 19, 20, 21, 59.

---

## Slice 50: Care periods

Stack: no · Model: opus · Reads: docs/domain/components.md, docs/domain/care-periods.md, docs/domain/i18n.md · Tests: unit, component · Blocked by: 14, 15, 16, 17 · Check: apps/web/app/lib/care-periods/periodDisplay.test.ts

**User stories:** the standing ones (_Sweep rules_).

**Owns:** `components/care-periods/`, `lib/care-periods/`, `routes/app/groups/period/`, `routes/app/groups/periods/` (under `apps/web/app/`); namespaces `carePeriods`, `periodShell`. Size: about 64k

### What to build

Extract every user-facing string these folders own, in both languages, under the _Sweep rules_. Care periods: form, list, page, its sheets and titles. `periodDisplay` is in the app group: its words are `periodShell`. `periodSuggestions` reads event titles in English: its patterns stay, the chip it offers is slice 25's.

### Acceptance criteria

- [ ] The standing criteria (_Sweep rules_).

**Blocked by:** slices 14, 15, 16, 17. **Blocks:** slices 11, 19, 20, 21, 59.

---

## Slice 51: Providers, shared

Stack: no · Model: opus · Reads: docs/domain/components.md, docs/domain/providers.md, docs/domain/i18n.md · Tests: unit, component · Blocked by: 14, 15, 16, 17 · Check: apps/web/app/lib/providers/contactActions.test.ts

**User stories:** the standing ones (_Sweep rules_).

**Owns:** `components/providers/`, `components/contact/`, `lib/providers/` (under `apps/web/app/`); namespaces `providerParts`, `providerShell`. Size: about 67k

### What to build

Extract every user-facing string these folders own, in both languages, under the _Sweep rules_. The shared pickers, cards and sheets' parts, contact actions and phone fields, the wording in `lib/providers`. `contactActions` and `entryProviders` are in the app group: their words are `providerShell`. `SPECIALTY_SUGGESTIONS` stays English (see _Sweep rules_).

### Acceptance criteria

- [ ] The standing criteria (_Sweep rules_).

**Blocked by:** slices 14, 15, 16, 17. **Blocks:** slices 11, 19, 20, 21, 59.

---

## Slice 19: Provider screens

Stack: no · Model: opus · Reads: docs/domain/components.md, docs/domain/providers.md, docs/domain/i18n.md · Tests: unit, component · Blocked by: 18, 49, 50, 51 · Check: apps/web/app/routes/app/groups/providers/providers.browser.test.tsx

**User stories:** 24 (proved here), and the standing ones (_Sweep rules_).

**Owns:** `routes/app/groups/providers/`, `routes/app/groups/provider/` (under `apps/web/app/`); namespaces `providers`. Size: about 66k

### What to build

Extract every user-facing string these folders own, in both languages, under the _Sweep rules_. The directory, a provider's page, forms, import and mention sheets.

### Acceptance criteria

- [ ] The standing criteria (_Sweep rules_).

**Blocked by:** slices 18, 49, 50, 51. **Blocks:** slices 11, 22, 23, 52, 60.

---

## Slice 20: The profile's wording and the emergency list

Stack: no · Model: opus · Reads: docs/domain/components.md, docs/domain/profiles.md, docs/domain/i18n.md · Tests: unit, component · Blocked by: 18, 49, 50, 51 · Check: apps/web/app/lib/profiles/emergencyList.test.ts

**User stories:** 13 (proved here), and the standing ones (_Sweep rules_).

**Owns:** `lib/profiles/`, `routes/app/groups/profile/print/` (under `apps/web/app/`); namespaces `profile`. Size: about 62k

### What to build

Extract every user-facing string these folders own, in both languages, under the _Sweep rules_. The profile's print page's own words, and the wording in `lib/profiles`. The emergency list's "A and B" joins and count-dependent verbs are list formatting and plural keys (slice 38's builder; this slice uses it and fills its gaps). `CONDITION_NAMES` stays English (see _Sweep rules_).

### Acceptance criteria

- [ ] The standing criteria (_Sweep rules_).
- [ ] Unit tests for the emergency list's sentences in both languages (one, two and three names; singular and plural verbs; a case slice 12 already tests is named in the hand-off, not repeated).
- [ ] The _Review_ section lists the medical and emergency wording.

**Blocked by:** slices 18, 49, 50, 51. **Blocks:** slices 11, 22, 23, 52, 60.

---

## Slice 21: Device and display settings

Stack: no · Model: opus · Reads: docs/domain/components.md, docs/domain/app-shell.md, docs/domain/auth.md, docs/domain/i18n.md · Tests: unit, component · Blocked by: 18, 49, 50, 51 · Check: apps/web/app/routes/app/settings/settings.browser.test.tsx

**User stories:** 23 (proved here), and the standing ones (_Sweep rules_).

**Owns:** `routes/app/settings/` but its `account/` (slice 60), `components/settings/` (under `apps/web/app/`); namespaces `settings`. Size: about 59k

### What to build

Extract every user-facing string these folders own, in both languages, under the _Sweep rules_. Account and device settings: units, language, timeline layout, contact, devices, not saved, theme words, the save-status lines shared by every settings page. The Language entry's words in the settings list, its save messages and the "· Settings ·" part of the page titles are here.

### Acceptance criteria

- [ ] The standing criteria (_Sweep rules_).

**Blocked by:** slices 18, 49, 50, 51. **Blocks:** slices 11, 22, 23, 52, 60.

---

## Slice 59: Home and creating a care group

Stack: no · Model: opus · Reads: docs/domain/components.md, docs/domain/app-shell.md, docs/domain/care-groups.md, docs/domain/i18n.md · Tests: unit, component · Blocked by: 18, 49, 50, 51 · Check: apps/web/app/routes/app/groups/layout/setupNudges.browser.test.tsx

**User stories:** 9 (proved here), and the standing ones (_Sweep rules_).

**Owns:** `routes/app/home/`, `routes/app/groups/layout/`, `routes/app/groups/index/`, `routes/app/groups/new/`, `components/groups/`, `lib/care-groups/` (under `apps/web/app/`), and `apps/web/public/offline.html`; namespaces `groupPages`. Size: about 54k

### What to build

Extract every user-facing string these folders own, in both languages, under the _Sweep rules_. Home, the group layout and its nudges, creating a care group, "Former member".

The offline page (`offline.html`) is one static file with no scripts, so it says everything in both languages: English first, then Spanish in an element with `lang="es"`. Its title, its policy and the service worker don't change.

### Acceptance criteria

- [ ] `offline.html` has every sentence in both languages, the Spanish marked `lang="es"`, and still no script and nothing loaded; the English is unchanged.
- [ ] The standing criteria (_Sweep rules_).

**Blocked by:** slices 18, 49, 50, 51. **Blocks:** slices 11, 22, 23, 52, 60.

---

## Slice 22: The medications screens

Stack: no · Model: opus · Reads: docs/domain/components.md, docs/domain/medications.md, docs/domain/providers.md, docs/domain/i18n.md · Tests: component · Blocked by: 19, 20, 21, 59 · Check: apps/web/app/routes/app/groups/medications/medicationsSpanish.browser.test.tsx

**User stories:** 15 (proved here) and the standing ones (_Sweep rules_).

**Owns:** `routes/app/groups/medications/` but its `print/` (slice 53) (under `apps/web/app/`); namespaces `medicationPages`. Size: about 70k

### What to build

Extract every user-facing string these folders own, in both languages, under the _Sweep rules_. The Schedule and Medications tabs, the list and its filters, the form routes, med times (passes), allergies.

### Acceptance criteria

- [ ] The standing criteria (_Sweep rules_).
- [ ] A component test renders the medications list in Spanish: type, form and status labels and a plural count are Spanish; a dose amount keeps the user's units.
- [ ] The _Review_ section lists every medical term's Spanish in `medicationPages`.
- [ ] `medicationsSpanish.browser.test.tsx` is new and holds this slice's Spanish render test.

**Blocked by:** slices 19, 20, 21, 59. **Blocks:** slices 11, 24, 25, 53, 54, 62.

---

## Slice 23: Quick entry's plain box

Stack: no · Model: opus · Reads: docs/domain/components.md, docs/domain/assistant.md, docs/domain/timeline.md, docs/domain/i18n.md · Tests: unit, component · Blocked by: 19, 20, 21, 59 · Check: apps/web/app/components/quick-entry/quickEntryPlain.browser.test.tsx

**User stories:** 26, 27, 28 (proved here).

**Owns:** `components/quick-entry/`, `lib/assistant/` (under `apps/web/app/`), handed to slice 62 at the wave boundary; namespaces `jot` (the plain box's words; 62 adds the rest). Not its list in `scripts/eslint/translated/` (62). Size: about 65k

### What to build

One switch read from the language, a new pure function in `lib/assistant`. When it isn't English, typed text is saved as a plain note and the box shows no suggestions, preview cards, kind chips, prefix hints, completions, predictions, tips or other parser-driven affordances; its placeholder and its own short help say so plainly. English is unchanged. The parser, vocabulary, cheat sheet and time grammar (`packages/data`) are not touched. The rest of Jot's text stays as it is here: slice 62 extracts it.

### Acceptance criteria

- [ ] A unit test for the switch: `en` keeps the parser; `es` gives the plain mode.
- [ ] A component test: in Spanish, typing "fell at 3pm" and saving makes one note with that text and shows no preview card or suggestion, and the placeholder is Spanish; in English the existing quick entry tests pass unchanged.
- [ ] `quickEntryPlain.browser.test.tsx` is new and holds both.
- [ ] `pnpm test:components --changed prd/i18n` and `pnpm build:budget` pass, the three sizes in the hand-off.
- [ ] Every existing test passes with its expected text unchanged. `pnpm check` passes.

**Blocked by:** slices 19, 20, 21, 59. **Blocks:** slices 11, 24, 25, 53, 54, 62.

---

## Slice 52: The profile screens

Stack: no · Model: opus · Reads: docs/domain/components.md, docs/domain/profiles.md, docs/domain/i18n.md · Tests: component · Blocked by: 19, 20, 21, 59 · Check: apps/web/app/routes/app/groups/profile/profile.browser.test.tsx

**User stories:** the standing ones (_Sweep rules_).

**Owns:** `routes/app/groups/profile/` but its `print/` (slice 20) and `conditions/` (slice 57) (under `apps/web/app/`); namespaces `profilePages`. Size: about 67k

### What to build

Extract every user-facing string these folders own, in both languages, under the _Sweep rules_. The profile page, its sections and forms (basics, contact, insurance, emergency, allergies) and vital averages.

### Acceptance criteria

- [ ] The standing criteria (_Sweep rules_).
- [ ] The _Review_ section lists the medical wording.

**Blocked by:** slices 19, 20, 21, 59. **Blocks:** slices 11, 24, 25, 53, 54, 62.

---

## Slice 60: Account settings

Stack: no · Model: opus · Reads: docs/domain/components.md, docs/domain/app-shell.md, docs/domain/auth.md, docs/domain/i18n.md · Tests: unit, component · Blocked by: 19, 20, 21, 59 · Check: apps/web/app/routes/app/settings/account/accountSpanish.browser.test.tsx

**User stories:** the standing ones (_Sweep rules_).

**Owns:** `routes/app/settings/account/`, `lib/auth/` (under `apps/web/app/`); namespaces `accountSettings`. Size: about 66k

### What to build

Extract every user-facing string these folders own, in both languages, under the _Sweep rules_. Account: name, email, password, two-factor, export, deletion, and the wording in `lib/auth` (auth messages' remaining words, sign-out).

### Acceptance criteria

- [ ] The standing criteria (_Sweep rules_).
- [ ] A component test renders the account page in Spanish, with a confirm dialog and the deletion warning; `accountSpanish.browser.test.tsx` is new and holds it.

**Blocked by:** slices 19, 20, 21, 59. **Blocks:** slices 11, 24, 25, 53, 54, 62.

---

## Slice 24: The timeline's screen

Stack: no · Model: opus · Reads: docs/domain/components.md, docs/domain/timeline.md, docs/domain/live-notes.md, docs/domain/i18n.md · Tests: unit, component · Blocked by: 22, 23, 52, 60 · Check: apps/web/app/routes/app/groups/timeline/timelineSpanish.browser.test.tsx

**User stories:** 11 (proved here), and the standing ones (_Sweep rules_).

**Owns:** `routes/app/groups/timeline/`: only `BackToToday.tsx` `DayHeader.tsx` `daySummary.ts` `DaySummaryLine.tsx` `NewerEntries.tsx` `PassLogItem.tsx` `PeriodMarkerItem.tsx` `route.tsx` `TimelineEntryList.tsx` `TimelineHeader.tsx` `useDaySummaryMode.ts` `usePassLogRemoval.ts` `useTimelineData.ts` (under `apps/web/app/`); namespaces `timeline`. Size: about 66k

### What to build

Extract every user-facing string these folders own, in both languages, under the _Sweep rules_. The route, list, day headers and summaries and newer entries.

### Acceptance criteria

- [ ] The standing criteria (_Sweep rules_).
- [ ] A component test renders the timeline in Spanish: the day header, a relative time, a count ("2 …") and an entry kind are Spanish.
- [ ] `timelineSpanish.browser.test.tsx` is new and holds this slice's Spanish render test.

**Blocked by:** slices 22, 23, 52, 60. **Blocks:** slices 11, 26, 27, 28, 29.

---

## Slice 25: The entry page and visit prep

Stack: no · Model: opus · Reads: docs/domain/components.md, docs/domain/timeline.md, docs/domain/live-notes.md, docs/domain/appointments.md, docs/domain/i18n.md · Tests: component · Blocked by: 22, 23, 52, 60 · Check: apps/web/app/routes/app/groups/entry/entry.browser.test.tsx

**User stories:** the standing ones (_Sweep rules_).

**Owns:** `routes/app/groups/entry/`, `components/visitPrep/` (under `apps/web/app/`); namespaces `entryPage`. Size: 84 strings in 20 files (106 kB), about 79k tokens.

### What to build

Extract every user-facing string these folders own, in both languages, under the _Sweep rules_. The entry page of every kind: header, title and time chips, With row, place, repeat, linked todos, cancelled banner, sharing, the care-period suggestion chip, the print view of an entry, and the visit-prep sheet.

### Acceptance criteria

- [ ] The standing criteria (_Sweep rules_).

**Blocked by:** slices 22, 23, 52, 60. **Blocks:** slices 11, 26, 27, 28, 29.

---

## Slice 53: A medication's page and the prints

Stack: no · Model: opus · Reads: docs/domain/components.md, docs/domain/medications.md, docs/domain/i18n.md · Tests: unit, component · Blocked by: 22, 23, 52, 60 · Check: apps/web/app/components/print/weekly/weeklySheet.test.ts

**User stories:** the standing ones (_Sweep rules_).

**Owns:** `routes/app/groups/medication/`, `routes/app/groups/medications/print/`, `components/print/medications/`, `components/print/weekly/`, `components/print/controls/` (under `apps/web/app/`); namespaces `medicationPrint`. Size: about 65k

### What to build

Extract every user-facing string these folders own, in both languages, under the _Sweep rules_. A medication's page and history, and the print views (list, chart, weekly sheet) with the print controls; `printSheet`'s and `weeklySheet`'s locales.

### Acceptance criteria

- [ ] The standing criteria (_Sweep rules_).
- [ ] The _Review_ section lists every medical term's Spanish in `medicationPrint`.

**Blocked by:** slices 22, 23, 52, 60. **Blocks:** slices 11, 26, 27, 28, 29.

---

## Slice 54: Today and the easy timeline

Stack: no · Model: opus · Reads: docs/domain/components.md, docs/domain/timeline.md, docs/domain/live-notes.md, docs/domain/i18n.md · Tests: unit, component · Blocked by: 22, 23, 52, 60 · Check: apps/web/app/routes/app/groups/timeline/timelineEasyNow.browser.test.tsx

**User stories:** the standing ones (_Sweep rules_).

**Owns:** `routes/app/groups/timeline/`: only `EasyModeToggle.tsx` `EasyNext.tsx` `EasyNow.tsx` `EasyTiles.tsx` `EasyTimeline.tsx` `EasyTodos.tsx` `easyTodoTrees.ts` `easyUpcoming.ts` `LiveNowBanner.tsx` `RemoveLastEntry.tsx` `removeLast.ts` `TimelineWelcome.tsx` `WelcomeCard.tsx` `TodayCard.tsx` `TodayMedicationsRow.tsx` `TodayRow.tsx` `todayStatus.ts` `useEasyTiles.ts` `useEasyTodos.ts` `useEasyUpcoming.ts` `useTodayCard.ts` (under `apps/web/app/`); namespaces `timelineToday`. Size: about 62k

### What to build

Extract every user-facing string these folders own, in both languages, under the _Sweep rules_. The Today card, live now, welcome, removing the last entry, and the easy timeline (now, next, tiles, todos).

### Acceptance criteria

- [ ] The standing criteria (_Sweep rules_).

**Blocked by:** slices 22, 23, 52, 60. **Blocks:** slices 11, 26, 27, 28, 29.

---

## Slice 62: Jot's text

Stack: no · Model: opus · Reads: docs/domain/components.md, docs/domain/assistant.md, docs/domain/timeline.md, docs/domain/i18n.md · Tests: unit, component · Blocked by: 22, 23, 52, 60 · Check: apps/web/app/routes/app/groups/jot/jotSpanish.browser.test.tsx

**User stories:** the standing ones (_Sweep rules_).

**Owns:** `components/quick-entry/`, `lib/assistant/`, `routes/app/groups/jot/` (under `apps/web/app/`); namespaces `jot` (with slice 23's words). Size: 100 strings in 19 files (83 kB), about 74k tokens.

### What to build

Extract every user-facing string these folders own, in both languages, under the _Sweep rules_. Quick entry's own interface (Jot) and its help pages, easy mode's tile wording, and the refusals shown on cards (Jot's warnings in `QuickEntryCard` and `QuickEntryCommandCard` go through `useMessageText`). Counted text in `quickEntryCards`, `QuickEntryCard` and `QuickEntryBox` becomes plural keys. The Jot help pages in Spanish say what slice 23's box says (it saves a plain note) and show no English example lines or word list; in English they are unchanged. The parser, vocabulary, cheat sheet and time grammar (`packages/data`) are not touched.

### Acceptance criteria

- [ ] The standing criteria (_Sweep rules_).
- [ ] A component test: the Jot help pages in Spanish say it saves a plain note and show no English example line or word list; a card's warning is Spanish through `useMessageText`.
- [ ] `jotSpanish.browser.test.tsx` is new and holds this slice's Spanish render test.

**Blocked by:** slices 22, 23, 52, 60. **Blocks:** slices 11, 26, 27, 28, 29.

---

## Slice 26: The timeline's forms and filters

Stack: no · Model: opus · Reads: docs/domain/components.md, docs/domain/timeline.md, docs/domain/i18n.md · Tests: unit, component · Blocked by: 24, 25, 53, 54, 62 · Check: apps/web/app/routes/app/groups/timeline/formIssues.test.ts

**User stories:** 20 (proved here), and the standing ones (_Sweep rules_).

**Owns:** `routes/app/groups/timeline/`: everything slices 24 and 54 don't name, with its edit/, new/, new-dose/ and pass/ (under `apps/web/app/`); namespaces `timelineForms`. Size: 139 strings in 26 files (103 kB), about 84k tokens.

### What to build

Extract every user-facing string these folders own, in both languages, under the _Sweep rules_. Entry forms of every kind (notes, events, symptoms, vitals, doses, passes), the symptom gate, quick add, the filter sheet and view menu, the day picker, search in the timeline. `formIssues` writes its own messages, which no shared field translates: they become keys here.

### Acceptance criteria

- [ ] The standing criteria (_Sweep rules_).
- [ ] Unit tests of `formIssues` in `es`.

**Blocked by:** slices 24, 25, 53, 54, 62. **Blocks:** slices 11, 30, 55, 56, 57.

---

## Slice 27: The Planner

Stack: no · Model: opus · Reads: docs/domain/components.md, docs/domain/todos.md, docs/domain/appointments.md, docs/domain/tags.md, docs/domain/i18n.md · Tests: component · Blocked by: 24, 25, 53, 54, 62 · Check: apps/web/app/routes/app/groups/planner/plannerSpanish.browser.test.tsx

**User stories:** the standing ones (_Sweep rules_).

**Owns:** `routes/app/groups/planner/` (under `apps/web/app/`); namespaces `planner`. Size: about 66k

### What to build

Extract every user-facing string these folders own, in both languages, under the _Sweep rules_. The Planner (list, past, tags tab, filters, header).

### Acceptance criteria

- [ ] The standing criteria (_Sweep rules_).
- [ ] A component test renders the Planner in Spanish: a day heading, a repeat line and the todo undo message are Spanish.
- [ ] `plannerSpanish.browser.test.tsx` is new and holds this slice's Spanish render test.

**Blocked by:** slices 24, 25, 53, 54, 62. **Blocks:** slices 11, 30, 55, 56, 57.

---

## Slice 28: Members

Stack: no · Model: opus · Reads: docs/domain/components.md, docs/domain/care-groups.md, docs/domain/i18n.md · Tests: component · Blocked by: 24, 25, 53, 54, 62 · Check: apps/web/app/routes/app/groups/settings/members/membersSpanish.browser.test.tsx

**User stories:** 18 (proved here), and the standing ones (_Sweep rules_).

**Owns:** `routes/app/groups/settings/members/` (under `apps/web/app/`); namespaces `members`. Size: about 70k

### What to build

Extract every user-facing string these folders own, in both languages, under the _Sweep rules_. Members: roles and their descriptions, invites, invite and join links, join requests, sharing, member status. Not the invite email (slice 8) or the invite's language field (slice 63). The attestation's Spanish comes from `consents` (slice 45).

### Acceptance criteria

- [ ] The standing criteria (_Sweep rules_).
- [ ] A component test renders the Members page in Spanish: role names, descriptions and the page title are Spanish.
- [ ] `membersSpanish.browser.test.tsx` is new and holds this slice's Spanish render test.

**Blocked by:** slices 24, 25, 53, 54, 62. **Blocks:** slices 11, 30, 55, 56, 57.

---

## Slice 29: Joining

Stack: no · Model: opus · Reads: docs/domain/components.md, docs/domain/auth.md, docs/domain/care-groups.md, docs/domain/i18n.md · Tests: component · Blocked by: 24, 25, 53, 54, 62 · Check: apps/web/app/routes/account/invite/invite.browser.test.tsx

**User stories:** the standing ones (_Sweep rules_).

**Owns:** `routes/account/` (under `apps/web/app/`); namespaces `joining`. Size: about 68k

### What to build

Extract every user-facing string these folders own, in both languages, under the _Sweep rules_. The bodies of join, invite, reset and verify (`AuthCard` and `TwoFactorStep` are slice 1's and done), the legal agreement's line. `joining` is in the `public` text group. Consent, attestation and the legal checkbox show the Spanish of `consents`; their English and versions don't change.

### Acceptance criteria

- [ ] The standing criteria (_Sweep rules_).
- [ ] A component test of the invite page in Spanish: the consent label is `consents`' Spanish and accepting sends what it sends in English.
- [ ] The _Review_ section lists the joining wording.

**Blocked by:** slices 24, 25, 53, 54, 62. **Blocks:** slices 11, 30, 55, 56, 57.

---

## Slice 30: Search

Stack: no · Model: opus · Reads: docs/domain/components.md, docs/domain/search.md, docs/domain/i18n.md · Tests: component · Blocked by: 26, 27, 28, 29 · Check: apps/web/app/routes/app/groups/search/searchSpanish.browser.test.tsx

**User stories:** 29 (proved here), and the standing ones (_Sweep rules_).

**Owns:** `routes/app/groups/search/`, `lib/search/` (under `apps/web/app/`); namespaces `search`. Size: about 57k

### What to build

Extract every user-facing string these folders own, in both languages, under the _Sweep rules_. The search screen and result kinds (matching unchanged).

### Acceptance criteria

- [ ] The standing criteria (_Sweep rules_).
- [ ] A component test renders search in Spanish with an English-stemmed match still found.
- [ ] `searchSpanish.browser.test.tsx` is new and holds this slice's Spanish render test.

**Blocked by:** slices 26, 27, 28, 29. **Blocks:** slices 9, 10, 11, 58.

---

## Slice 55: The todo screens

Stack: no · Model: opus · Reads: docs/domain/components.md, docs/domain/todos.md, docs/domain/i18n.md · Tests: component · Blocked by: 26, 27, 28, 29 · Check: apps/web/app/routes/app/groups/todos/todos.browser.test.tsx

**User stories:** the standing ones (_Sweep rules_).

**Owns:** `routes/app/groups/todo/`, `routes/app/groups/todos/` (under `apps/web/app/`); namespaces `todoPages`. Size: about 70k

### What to build

Extract every user-facing string these folders own, in both languages, under the _Sweep rules_. The todo list, page and forms, repeat, assignee, done todos and links.

### Acceptance criteria

- [ ] The standing criteria (_Sweep rules_).

**Blocked by:** slices 26, 27, 28, 29. **Blocks:** slices 9, 10, 11, 58.

---

## Slice 56: Group settings and Details

Stack: no · Model: opus · Reads: docs/domain/components.md, docs/domain/care-groups.md, docs/domain/assistant.md, docs/domain/i18n.md · Tests: component · Blocked by: 26, 27, 28, 29 · Check: apps/web/app/routes/app/groups/settings/settingsSpanish.browser.test.tsx

**User stories:** the standing ones (_Sweep rules_).

**Owns:** `routes/app/groups/settings/` (its own files), and its `layout/`, `index/` and `details/` (under `apps/web/app/`); namespaces `groupSettings`. Size: about 59k

### What to build

Extract every user-facing string these folders own, in both languages, under the _Sweep rules_. Group settings' frame and "· Group settings ·" titles, and Details (easy tiles, details outside Caretook, deleting the group).

### Acceptance criteria

- [ ] The standing criteria (_Sweep rules_).
- [ ] A component test renders Details in Spanish, its title included; `settingsSpanish.browser.test.tsx` is new and holds it.

**Blocked by:** slices 26, 27, 28, 29. **Blocks:** slices 9, 10, 11, 58.

---

## Slice 57: Setup and conditions

Stack: no · Model: opus · Reads: docs/domain/components.md, docs/domain/care-groups.md, docs/domain/profiles.md, docs/domain/i18n.md · Tests: component · Blocked by: 26, 27, 28, 29 · Check: apps/web/app/routes/app/groups/setup/setup.browser.test.tsx

**User stories:** the standing ones (_Sweep rules_).

**Owns:** `components/profiles/`, `routes/app/groups/setup/`, `routes/app/groups/profile/conditions/` (under `apps/web/app/`); namespaces `setup`. Size: about 67k

### What to build

Extract every user-facing string these folders own, in both languages, under the _Sweep rules_. The setup pages and their progress, the conditions and allergies sections, and the conditions screens.

### Acceptance criteria

- [ ] The standing criteria (_Sweep rules_).
- [ ] The _Review_ section lists the medical wording.

**Blocked by:** slices 26, 27, 28, 29. **Blocks:** slices 9, 10, 11, 58.

---

## Slice 8: Emails in the recipient's language

Stack: no · Model: opus · Reads: docs/domain/notifications.md, docs/domain/auth.md, docs/domain/calendars.md, docs/domain/i18n.md · Tests: unit, integration · Blocked by: 9, 10, 58 · Check: packages/notifications/src/outbox.int.test.ts

**User stories:** 30, 31. **Size:** about 85k.

**Owns:** `packages/notifications/`, the auth mail in `packages/auth/src/` (`emails.ts`, `staffEmails.ts`, `emailChange.ts`, and the mail callbacks in `auth.ts`), the recipient's language in the `notify` calls that need it (`packages/api/src/care-groups/groups.ts`, `joinRequests.ts` and `invites.ts`, `packages/api/src/marketing/publicForms.ts`; check `connectors/connector.ts` and `admin/groupsAdmin.ts`); namespaces `emails`. The invite's own language is slice 63's: here an invite email to someone with no account is English.

### What to build

The notification registry's `email` function receives the recipient's language in its context (their saved preference, else English; for a signed-out auth email, the request's resolved language). Every template's subject and body come from the `emails` namespace in both languages; the layout's `lang` follows. Dates in emails go through the format helpers in the recipient's language and zone rule as today.

`packages/notifications/src/reminders.ts` passes the member's language to `calendarText` (slice 9's parameter, a wave before). Mail to staff and support stays English.

### Acceptance criteria

- [ ] Integration tests: for each notification, a recipient with `es` gets a Spanish subject and body, one with no preference gets English; a sign-in link requested from a Spanish page is Spanish.
- [ ] An integration test: a reminder email to a member with `es` is Spanish throughout, the words from `calendarText` included.
- [ ] All data in tests is fictional.
- [ ] Every existing test passes with its expected text unchanged. `pnpm check` passes.

**Blocked by:** slices 9, 10, 58. **Blocks:** slices 11, 31, 63, 65.

---

## Slice 63: The invite's language

Stack: no · Model: opus · Reads: docs/domain/notifications.md, docs/domain/care-groups.md, docs/domain/auth.md, docs/domain/data-layer.md, docs/domain/i18n.md · Tests: integration, component · Blocked by: 8, 64 · Check: packages/data/src/services/careGroupInvite.int.test.ts

**User stories:** 32, 33, 34, 35. **Size:** about 75k.

**Owns:** the invite's schema, migration, model and service in `packages/data`, `packages/api/src/care-groups/invites.ts`, the invite's send and template in `packages/notifications` and any acceptance hook in `packages/auth` (from slice 8, merged a wave before), `routes/app/groups/settings/members/` and `routes/account/invite/` (under `apps/web/app/`, from slices 28 and 29, merged); the `members` and `joining` words it needs.

### What to build

Adds a migration (one nullable column on the invite), generated on the base then. The invite form (slice 28's, merged) gains a language choice defaulting to the inviter's language, with its `members` words; the service stores it; the invite email uses it; accepting as a new user sets it as their starting preference, which they can change later in Settings; an existing user's preference is never changed. RBAC is unchanged (who may invite).

### Acceptance criteria

- [ ] Integration tests: an invite made with `es` sends a Spanish email; a new user accepting it starts with `es`, and changing it later sticks; an existing user with `en` accepting it keeps `en`; an invite with no language behaves as before.
- [ ] A component test: the invite form's language choice defaults to the inviter's language and is sent.
- [ ] The migration is additive and passes `check-migration`.
- [ ] All data in tests is fictional.
- [ ] Every existing test passes with its expected text unchanged. `pnpm check` passes.

**Blocked by:** slices 8, 64. **Blocks:** slices 11, 66.

---

## Slice 9: Calendar text

Stack: no · Model: opus · Reads: docs/domain/calendars.md, docs/domain/notifications.md, docs/domain/i18n.md · Tests: unit, integration · Blocked by: 30, 55, 56, 57 · Check: packages/data/src/domain/calendars/calendarText.test.ts

**User stories:** 36, 37.

**Owns:** `packages/data/src/domain/calendars/`, `packages/data/src/google/`, `packages/api/src/calendars/`, the calendar and Google services (`calendar*Service.ts`, `googleConnectionService.ts`) and the preference save that queues the push (`userService.ts`, `packages/api/src/app-shell/me.ts`) in `packages/`; namespaces `calendar`.

### What to build

`calendarText` takes the member's language: the feed, Google Calendar events and the reminder wording are written in it, at the member's share level as today. Its dates go through the format helpers. Changing the language preference queues a push for each of that member's live Google connections (the existing job, a new or reused reason). The feed needs nothing queued: it renders on request. The language is an optional last parameter, English by default, so `packages/notifications/src/reminders.ts` (slice 8's, a wave later) keeps working untouched and stays English until slice 8 passes the recipient's language. This slice owns the wording reminder emails take from `calendarText`, not their templates.

### Acceptance criteria

- [ ] Unit tests for `calendarText` in both languages at each share level.
- [ ] `packages/notifications` is untouched; a call without the language reads as today.
- [ ] A Spanish golden `.ics` beside the English ones; the English goldens are unchanged.
- [ ] Integration tests: a member with `es` gets a Spanish feed; changing language queues one push per live connection and none for a member without Google; the fake Google client then holds Spanish event text.
- [ ] Every existing test passes with its expected text unchanged. `pnpm check` passes.

**Blocked by:** slices 30, 55, 56, 57. **Blocks:** slices 8, 11, 64.

---

## Slice 10: The public site in Spanish: the addresses

Stack: no · Model: opus · Reads: docs/domain/marketing.md, docs/domain/components.md, docs/domain/security-headers.md, docs/domain/i18n.md · Tests: unit, component · Blocked by: 30, 55, 56, 57 · Check: apps/web/app/routes/marketing/site/meta.test.ts

**User stories:** 38, 39, 40 (with slices 64 and 65, which add the rest of the pages). **Size:** about 80k.

**Owns:** `routes/marketing/`, `lib/marketing/`, and `lib/i18n/documentLanguage.ts` with its tests in `lib/i18n/language.test.ts` (slice 34's until then, handed over: 13 and 32 to 34 and 61 are done; under `apps/web/app/`), `apps/web/react-router.config.ts`; namespaces `marketing`. Slices 64 and 65 take `routes/marketing/` over in the waves after.

### What to build

The way every page gets Spanish, proven on one: About, at `/es/about`, with the frame around it.

- **Addresses and content:** each page has an English content module and, once translated, a Spanish one of the same typed shape (a missing section fails `typecheck`). English addresses don't change. The `/es/` route reuses the page's own module under its own route id, and `documentLanguage` gives `es` for it (`lang` was `en` on every marketing route; `/admin` stays).
- **A page is listed once translated:** `site/pages.ts` says which pages have Spanish. Only those have an `/es/` route and prerender path, appear in the sitemap in both languages, carry `hreflang` alternates (`en`, `es`, `x-default`) and are linked from a Spanish frame at their `/es/` address. A page without Spanish has no `/es/` address (it 404s), no alternate and no switcher, and the Spanish frame links its English one. So each wave lands whole, with no dead link, whatever is still missing.
- **Meta:** a per-language canonical and `og:locale`.
- **Words follow the address,** not the device's language (`deviceText`, `activeText()`): the frame's and the pages' words come from the content modules or `marketing`, by the route's language.
- **Switcher:** in the public frame, linking to the same page in the other language and setting the cookie; no redirect by browser language. The header, footer and menu words are in both languages.

### Acceptance criteria

- [ ] Unit tests: a page with Spanish has the three alternates and its own canonical in each language; one without has none; the sitemap, the prerender paths and the `/es/` routes list exactly the pages with Spanish; removing a section from a Spanish content module fails `typecheck` (shown once).
- [ ] Component tests: `/es/about` renders Spanish with `lang="es"`; the switcher there links to `/about` and back and sets the cookie; a page without Spanish shows no switcher; the Spanish frame links a page without Spanish at its English address.
- [ ] `/` for a Spanish browser with no cookie is still English (no redirect).
- [ ] Every existing test passes with its expected text unchanged. `pnpm check` passes.

**Blocked by:** slices 30, 55, 56, 57. **Blocks:** slices 8, 11, 64.

---

## Slice 64: The public site in Spanish: product pages and forms

Stack: no · Model: opus · Reads: docs/domain/marketing.md, docs/domain/components.md, docs/domain/security-headers.md, docs/domain/i18n.md · Tests: unit, component · Blocked by: 9, 10, 58 · Check: apps/web/app/routes/marketing/contact/contact.browser.test.tsx

**User stories:** 38, 42. **Size:** about 85k. If it runs over, hand back whole pages (accessibility first): an unlisted page stays English only.

**Owns:** `routes/marketing/` but its three legal pages and `sections/legal*`, `sections/LegalPage*` (slice 65; under `apps/web/app/`), `components/contact/` if the form needs it; namespaces `marketing`.

### What to build

Spanish content for home, features, FAQ, contact and accessibility, each listed as having Spanish when its content is in. The contact form's and the waitlist's labels, validation and confirmation in both languages, by the page's language: the kit's `useMessageText` reads the device's, so the forms translate their errors before handing them to a field (or this slice edits `lib/i18n/errorText.ts` for it, and its test).

### Acceptance criteria

- [ ] Unit test: the five pages are listed with Spanish and pass slice 10's list tests.
- [ ] Component tests: `/es/` renders Spanish with `lang="es"`; the Spanish contact form shows a Spanish validation error and confirmation; `/es/contact` with the device in English shows the Spanish error, and `/contact` with it in Spanish the English one.
- [ ] The English pages and forms are unchanged.
- [ ] Every existing test passes with its expected text unchanged. `pnpm check` passes.

**Blocked by:** slices 9, 10, 58. **Blocks:** slices 11, 31, 63, 65.

---

## Slice 65: The public site in Spanish: the legal pages

Stack: no · Model: opus · Reads: docs/domain/marketing.md, docs/domain/components.md, docs/domain/security-headers.md, docs/domain/i18n.md · Tests: unit, component · Blocked by: 8, 64 · Check: apps/web/app/routes/marketing/sections/LegalPage.browser.test.tsx

**User stories:** 38, 41. **Size:** about 80k.

**Owns:** `routes/marketing/`, `lib/marketing/` (under `apps/web/app/`, from slices 10 and 64) and its list in `scripts/eslint/translated/`; namespaces `marketing`.

### What to build

Spanish content for the privacy policy, terms and health-data privacy pages, each with a notice at the top of the Spanish version that the English version governs, linking to it. The English texts and their versions don't change. Then every page has Spanish, so this slice holds the criteria about all of them. Turn the lint rule on for the marketing routes and `lib/marketing`. List the three legal pages in the hand-off's _Review_ section.

### Acceptance criteria

- [ ] Unit tests: every page in the page list has both languages; each page's meta has the three alternates and its own canonical; the sitemap lists both.
- [ ] Component tests: each Spanish legal page shows the governing-language notice; the switcher on every page links to the same page in the other language.
- [ ] The lint rule is on, as an error, for the marketing routes.
- [ ] Every existing test passes with its expected text unchanged. `pnpm check` passes.

**Blocked by:** slices 8, 64. **Blocks:** slices 11, 66.

---

## Slice 58: Calendar settings and connectors

Stack: no · Model: opus · Reads: docs/domain/components.md, docs/domain/connectors.md, docs/domain/calendars.md, docs/domain/i18n.md · Tests: unit, component · Blocked by: 30, 55, 56, 57 · Check: apps/web/app/routes/app/groups/settings/assistants/readOnlyLabels.browser.test.tsx

**User stories:** 51 (proved here), and the standing ones (_Sweep rules_).

**Owns:** `lib/calendars/`, `lib/connectors/`, `components/connectors/`, `routes/app/groups/settings/calendar/`, `routes/app/groups/settings/assistants/`, `routes/connectors/` (under `apps/web/app/`); namespaces `connections`. Size: about 81k

### What to build

Extract every user-facing string these folders own, in both languages, under the _Sweep rules_. The Calendar & reminders settings page and its cards, the Assistants settings page, the connection guide (`connectGuide`'s dates too), and the connectors' consent screen's own words. The connector's MCP text and the consent texts' English wording and versions are not touched; their Spanish renderings are `consents`' (slice 45). `routes/connectors/mcp` and `routes/connectors/well-known` have no screen text and stay as they are.

### Acceptance criteria

- [ ] The standing criteria (_Sweep rules_).
- [ ] The connector's tool text and tests are unchanged.

**Blocked by:** slices 30, 55, 56, 57. **Blocks:** slices 8, 11, 64.

---

## Slice 31: The booklet and the emergency sheet

Stack: no · Model: opus · Reads: docs/domain/components.md, docs/domain/booklet.md, docs/domain/profiles.md, docs/domain/i18n.md · Tests: component · Blocked by: 8, 64 · Check: apps/web/app/routes/app/groups/booklet/booklet.browser.test.tsx

**User stories:** 1, 25 (proved here), and the standing ones (_Sweep rules_).

**Owns:** `routes/app/groups/booklet/`, `lib/booklet/`, `components/print/emergency/` (under `apps/web/app/`); namespaces `booklet`. Size: 133 strings in 18 files (103 kB), about 83k tokens.

### What to build

Extract every user-facing string these folders own, in both languages, under the _Sweep rules_. `emergencyPrintSheet`'s locale. The care booklet: its setup screen, every printed page and the photo instructions; the printed emergency sheet.

### Acceptance criteria

- [ ] The standing criteria (_Sweep rules_).
- [ ] The lint rule's lists cover every `/app` route folder and every `components/` folder: a unit test in `scripts/eslint/rules.test.mjs` walks them and fails on one with no entry (exemptions named).

**Blocked by:** slices 8, 64. **Blocks:** slices 11, 66.

---

## Slice 66: Close out: the guard, callers and leftovers

Stack: no · Model: opus · Reads: docs/domain/components.md, docs/domain/i18n.md · Tests: unit · Blocked by: 31, 63, 65 · Check: scripts/eslint/rules.test.mjs

**User stories:** 47, 50, 52. **Size:** about 80k. If it runs over, hand back _Callers_ lists by area.

**Owns:** what is left of the lint switch-on, the hand-offs' _Callers_ and the dead helpers: the last waves are merged and it runs alone.

### What to build

Turn the lint rule on, as an error, for every remaining folder, with the standing exemptions written into the config: the staff area, tests, seeds, dev routes. Extract whatever it finds (including English that landed in `dev` during the run).

Finish the hand-offs' _Callers_ lists, and the English label constants no server or staff caller reads (slice 46's list). Remove a format helper with no caller.

### Acceptance criteria

- [ ] The lint config has no folder switched off except the named exemptions; `pnpm lint` passes.
- [ ] No `n === 1 ? … : …` plural or sentence concatenation remains in shared code (a grep in the hand-off; each exception with why); every shared builder a screen calls gets its `words`.
- [ ] A grep in the hand-off shows no hardcoded `"en-US"`-style locale outside machine formats, tests, seeds, the staff area and the connector.
- [ ] The staff area and the connector behave and test as before.
- [ ] Every existing test passes with its expected text unchanged. `pnpm check` passes.

**Blocked by:** slices 31, 63, 65. **Blocks:** slices 11, 67.

---

## Slice 67: Close out: the pseudo-language

Stack: no · Model: opus · Reads: docs/domain/components.md, docs/domain/i18n.md · Tests: component · Blocked by: 66 · Check: apps/web/test/pseudoLanguage.browser.test.tsx

**User stories:** 45, 47. **Size:** about 70k.

**Owns:** the pseudo-language's helper and tests in `apps/web/test/`, and the fixes its four screens need: it runs alone.

### What to build

The pseudo-language: generated from the English catalog at test time (accented, about a third longer, never shipped), with a test helper to render in it, and component tests that render the timeline, the medications list, Settings and sign-in in it and fail on any plain-English text that isn't user data.

### Acceptance criteria

- [ ] The pseudo-language tests pass on the four screens (`apps/web/test/pseudoLanguage.browser.test.tsx`, new).
- [ ] The pseudo-language is in no build (the hand-off says how that is checked).
- [ ] Every existing test passes with its expected text unchanged. `pnpm check` passes.

**Blocked by:** slice 66. **Blocks:** slice 11.

---

## Slice 11: Close out: review, follow-ups and numbers

Stack: no · Model: opus · Reads: docs/domain/components.md, docs/domain/i18n.md, docs/agents/loop.md · Tests: unit · Blocked by: 8, 9, 10, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39, 40, 41, 42, 43, 44, 45, 46, 47, 48, 49, 50, 51, 52, 53, 54, 55, 56, 57, 58, 59, 60, 61, 62, 63, 64, 65, 66, 67 · Check: packages/data/src/i18n/catalogs.test.ts

**User stories:** 43, 44, 46, 53. **Size:** about 50k.

**Owns:** the review list, the follow-up items and the final numbers: it runs alone, last.

### What to build

The review list, in the i18n area doc or beside the catalogs: every Spanish namespace with its marker; the medical entries and the legal texts (the three legal pages, the consent renderings) called out for a qualified reviewer. Gather the _Review_ sections of slices 2 and 12 to 67 into it (slice 2's: code status, Bristol, discontinued, hospice, gendered and consent wording).

Final bundle budget numbers, and the size of the `es` `app` text chunks (gzip) with how long they take on a slow connection (the hand-off names the throttle), against `START_WAIT_MS`. If it comes near that (three quarters or more), file a follow-up: people on slow connections would start in English. File the follow-ups (B-378 goes with this slice) through `risa backlog`: Spanish quick entry (vocabulary and time grammar), language-aware search matching, the connector's text and answering language, a human review of the Spanish before launch.

### Acceptance criteria

- [ ] A unit test: no Spanish namespace is missing its review marker.
- [ ] `pnpm build:budget` passes; the hand-off gives the final sizes against slice 1's.
- [ ] The hand-off gives the Spanish `app` text's size and its time on a slow connection against `START_WAIT_MS`, and the follow-up's id if it is near.
- [ ] The follow-up items are filed and named in the hand-off.
- [ ] Every existing test passes with its expected text unchanged. `pnpm check` passes.

**Blocked by:** slices 8–10, 13–67. **Blocks:** none.

## Carried notes

From built slices, for the slices and sweeps after them (read before starting one).

**From slice 13** (137k tokens, planned 70k): a sweep fills its list on the `export default` line only (a `**/*` glob in the comment above closes it and the guard says nothing: check it fires). `pageTitle(words, section)` in `meta`, with `textOf` words; watch `app` when 18, 29 and 58 adopt it; slices 10 and 24 replace their own local `pageTitle`. Slice 18's keys: `common.errorPage` (`title`, `notFoundTitle`, `notFound`, `unexpected`). `emails` and `calendar` are exported from the index: no screen may import them (8, 9).

**From slice 34:** child loaders run beside the layout's `enterApp()`: text built in a loader can be English, so the sweeps build it where it's shown. A signed-out message with `{{vital}}` or `{{kind}}` keeps the English word: known, accepted.

**From slice 35:** `entryDisplay.ts`'s `conditionChangeRow` should pass `words` (its "Removed condition" and "… changed" are still English: slice 49); `lib/profiles/conditions.ts` has its own `conditionText` (alias one), `MONTH_NAMES` and `sinceText` in English: slice 20. Review: "Se resolvió", "Resuelta", "Diagnóstico de".

**From slice 36:** pass `words` to `formatReading` (`entryDisplay.ts`, `TodayCard.tsx`, `useTodayCard.ts`) and `actionPreview` (`useQuickEntry.ts`: in its `useMemo` dependencies; its assignee "You" and `newItemPreview` are still literal). `visitPrep.ts` and `daySummary.ts` have their own `withUnit` and `en-US` `shown`: use the exported `withUnit` and `vitalNumber` (round an integer field's averages first). Review: "sin medir", "Evac. tipo 4", "Todo dado", "Medicamentos de {{pass}}", bpm and h.

**From slice 38** : **trap:** `MemberItem.tsx` compares `badge === "Primary contact"` for tone and `data-badge`: whoever passes `words` uses `member.is_primary_contact`. `SharingForm.tsx` uses `SHARING_HELP` and `NO_CONTACT_YET` (English): use `useText(careText)`, then delete them. Pass `words` in `MemberItem`, `YourSharing`, `SharingForm`, `EmergencySection`, `EmergencyForm` (its "removed from the list." too), `DetailsSections`, `emergencyPrintSheet`, `contactsSheet`; `callAction`/`textAction` (providers) need `words`, then `memberContactLines` and `emergencyPhoneLines`. App-group code imports `emergencyMatches` and `phones`, never `emergencyList` or `memberContact` as values (docs fold). Review: emergency and sharing wording, "Miembro".

**From wave 10:** sizes `app` 387,893, entry 132,936, root 143,495.

**From slice 37:** pass `words` in `useVisitPrepPreview.ts` (memo dependencies) and the booklet's `visitNotes.tsx` (its aria-label takes `visitText.heading`). `visitPrep.ts`'s `dayText` and `stayTitle` repeat `periodDisplay`'s: merge once those take `words` (slice 48's). A reworded Spanish `heading` also goes in `HEADINGS`, beside the old one. App-group code imports `visitWindow`, not `visitPrep`. Review: "sin registrar", "lectura", "intensidad máxima", "estancias", "síntoma nuevo".

**From slice 39** (handed off e0e74767a; `app` 387,898, entry 132,935, root 143,494): `listNames`, `writingLabel`, `liveDotLabel`, `announcementText`, `editingLabel` live in `liveText.ts` (apart from `liveNow.ts`), `chipLabel` and `withText` in `entryProvidersText.ts` (apart from `entryProviders.ts`): app-group code imports only `liveNow` and `entryProviders`; a builder in an `app-helpers` module costs about 750 B (`words.ts` isn't loaded there). `withText`'s `words` is its third argument. **Trap:** never `.map(chipLabel)`. `EditorAvatars` already uses `useWords()`. Pass `words` in `LiveNowBanner`, `useTimelineData.ts`, `LinkedEntries`, `EntryBody` (`withText`, `chipLabel` twice), `EntryWithRow`, `EntryPrintView`, `providerPicker.ts` (`chosenLabel`), `fromGroups.ts`, `ImportList`, `CopyToGroup`; `REMOVED_PROVIDER` becomes `useText(shellText)("removedProvider")` in `ProviderCard`, `ProviderHeader`, `ConditionProviders`; `IMPORT_*`, `ALREADY_HERE`, `COPY_*` become `useText(importText)`. Review: "Profesional de salud eliminado", "está escribiendo aquí ahora", `notesStayIn`, "Importar de/desde", "con … y N más".

**From slice 40** (handed off 38fe65f7e; `app` +4 B): no screen passes `words` yet. Pass it in `useTodoTick.ts` (`todoUndoLabel` twice, `activeWords()`), `TodoMenu.tsx` (`deletedLabel`), `OpenTodosMark.tsx`, `lib/todos/linkOptions.ts` (its own `dayLabel`; `useLinkSearch.ts` passes them), `TodoEntryLinks.tsx`, `TodoLinkFields.tsx`, `TagChips.tsx` (`moreTagsText`), `DeleteTagDialog.tsx` (`deleteTagMessage`). **Trap:** `MergeTagDialog` joins `recordCount` into its sentence: give it one whole counted key, then delete `recordCount` and `tag.noRecords`/`tag.records_*`. `entryLinkOptions` has no screen caller (maybe dead). Docs fold: `tallyText`'s contents; a tick of one todo is `planText.todo.completed`, of several `tallyText.todo.ticked`. Review: "elemento" for a tagged record, "Hecha(s)", "Se eliminó", `tag.deleteUnused`, "todas las personas del grupo".

**From slice 42** (handed off 4b9eb4e8d; `app` 388,099, entry 132,937, root 143,496): Docs fold: a run of facts (" · "), of edits ("; ") or a plain comma list is punctuation and may be joined; a sentence, a label with its value or an amount in parentheses is a key. Joins kept with why: `passOtherSlotsIssue` (a service refusal `errors` matches), `medicationSummaryLine`, `editsText`, `passLogText`, `changeText`, `repeatPattern`, `ordinal`. Callers without `words`: the medication, todo, entry, search, period, booklet and print screens, `EasyNow`, `usePassLog.ts`, `medicationEntries.ts`, `todoList.ts` (`dayHeading`), `repeatChoice.ts` (`weekdayName`, and `ordinal` without a language): each owner's, or slice 66's. Review: `dose.most`, `change.timing` (both reworded), `dose.missed` (medical), `dayHeading`'s lower-case weekday beside "Mañana", "se agregó/se quitó", "Cada lun, mié, 6:00", "nada".

**From slice 41** (handed off 32c916086; `app` 388,108, entry 132,939, root 143,498): counted maps read through `labelWords({ searchCount }, { value, count }, words)` (an overload; docs fold: replaces "never a counted one"; slice 32's note is settled). Pass `words` in `NameField.tsx` (`allergyWarning`), `TodayMedicationsRow.tsx` (`medicationStripText`; `findText.strip.line` is the whole sentence), `SearchResults.tsx` (`resultCountText`, fourth argument; `section.label.toLowerCase()` is its own), `RepeatField.tsx` (`monthlyOptions`, `unitText`, `endLabels`, `visitLabel`, `repeatText`, `weekdayName`: its fixed labels too, slice 52). Call them in render, never in a loader. **Trap:** `allergySummary` uses `.map(allergyText)`: call it through an arrow before giving it `words`. `findText` may not be imported by what the app group loads (`allergies.ts`, `medicationStrip.ts`, `searchResults.ts`, `repeatChoice.ts` import it). The Spanish preview time in `RepeatField` is English until it passes `words`. Still English: `allergyText` and its kin, `SECTION_LABELS`, `PRESET_LABELS`. Review: "Coincide con una alergia registrada", severities (medical), strip "Próxima/Pendiente/Atrasada", "queda(n)", "Nada tiene la etiqueta", "visitas" against the glossary's "evento".

**From slice 33:** `passText` is not in `textIn`: nothing the app group loads may import it. `todoRules.ts` imports `repeatText` (so `planText`): if the app group comes to load it, the budget fails naming the importers.

**From slice 45** (handed off 5afe43da6; `app` 387,900, entry 132,936, root 143,495): no screen passes it yet. Swap in `useText(consents)` in `account/invite/route.tsx` (`join`, `shared.*`, `attestation`; "The person who invited you confirmed: “…”" needs its own key with the attestation as `{{value}}`), `InviteSheet.tsx` (`attestation`), `DetailsCard.tsx` (`calendarDetails`), `ConnectConsent.tsx` (`connector`), `lib/auth/legalLinks.ts` (an optional translate parameter, called in render), and `LegalAgreement.tsx` through `RichText` (`legal.agree`; keep `legalHref`, `target`, `rel`). **Ruling:** `/connect` shows the Spanish rendering (PRD's consent note, _Coverage_, slice 58); "the connector's consent text stays English" means the constant, the server, `/mcp` and records. **Trap:** recorded versions come from the constants in any language; `consents` isn't in `textIn`. Docs fold: `consents` copies the versioned constants (the test holds them equal), a new wording changes constant, version, English and Spanish together and goes back to legal review. Review (legal, all of it): "a su/nuestro cuidado" against `errors.notAttested`'s "a tu cuidado", "aceptó" against "dio su consentimiento", "suscripción de calendario" (9 and 58 use the same word), "citas" in `connector`, the MHMDA policy's official Spanish name, whether agreeing in Spanish to English pages is enough.

**From slice 46** (handed off 40e40c532; `app` 387,968, entry 132,935, root 143,494): a label is `labelWords(map, value, useWords())`, never the English constant; it gives "" for a value it doesn't know, so check `isGroupRoleName` first; `roleLabel(null)` ("Member") is in no map. A label leaf a `/domain` module in the app group imports must be in `LAYOUT_LABELS` (`scripts/build/chunks.mjs`, as `calendars` is), or `app` grows about 1 KB. `filterName`, `filterAny` (`.tag` "Any", `.tags` "All tags", `.all` "All") wait for the timeline, medications, providers, Planner and todos sweeps. **Trap:** `remindMe.ts` uses `leads.map(reminderLeadLabel)`: replace the call, never give it `words`. Spanish `roleInProse` has no article ("como cuidador"). Left to their owners: `TAGS_KIND_LABELS`, `UPCOMING_SHOW_LABELS`, the "Filter …" menu names, the sentences in `reminderChoices.ts` and `remindMe.ts`. English constants **kept** by a server or staff reader: `groupRoleInProse`, `groupRoleLabel`, `medicationTypeLabel`, `MEDICATION_TYPE_LABELS`, `VITALS[].label`, `FORM_LABELS`, `KIND_LABELS`, `CONTACT_TOPIC_LABELS`, `CARING_FOR_LABELS`, `CONNECTOR_SCOPE_LABELS`. **Web only (delete with the owner's sweep; grep first):** `ROLE_GROUP_LABELS`, `reminderLeadLabel`, `WHO_LABELS`, `VIEW_LABELS`, `PRESET_LABELS`, `SEVERITY_LABELS`, `CODE_STATUS_LABELS`, `bloodTypeLabel`, `STATUS_LABELS`, `STOP_REASON_LABELS`, `medicationTypeBadge`, `medicationTypeDetail`, `medicationTypeGroupHeading`, `INSURANCE_RANK_LABELS`, `CONDITION_STATUS_LABELS`, `PROVIDER_TYPE_META`, `PERIOD_TYPE_META`, `periodTypeMeta`, `KIND_META`, `BRISTOL_TYPES` (their labels; `SECTION_LABELS`, `QUICK_ENTRY_PAGE_NAMES` are read in their own files only). `domain.test.ts` and `schemaExports.test.ts` list some exports. Review: the roles' generic masculine ("propietario", "cuidador", "observador", "los miembros"), "persona a tu cuidado" said to a manager, "contactos externos", lead times with 24-hour clock ("a las 18:00"), filter names ("Por", "Asignada a", "Tipo de registro", "Todos", "Cualquiera", "Las mías", "En su árbol").

**From slice 48** (handed off 55d7b867c; `app` 387,976, entry 132,936, root 143,495): event, period and profile builders take `language` last (the one in use by default); an explicit `locale` beats it for formats only. **Trap:** never pass them straight to `.map`. **Stale after a live switch** (a memo lacks the language): `useVitalAverages` (`vitalAverages.sync.ts`: slice 20), `useSearchPeriods` (`periodSearch.sync.ts`, with a `language` argument for `periodDates` and `periodChoices`: slice 50); check `booklet/pages/schedule.tsx`'s and `visitNotes.tsx`'s (31). **Days that don't follow the language yet:** `entrySchedule.ts` (`scheduleText`: 15), `todoLinks.ts` (`eventWhen`: 55), `booklet/pages/schedule.tsx` (31). `lib/core/format.ts` has no zoned `formatTime`: one would replace `timeOf` in `upcomingLabels.ts` and `eventCancel.ts` (66). Literal sentences left in all five files for their sweeps; `suggestionText` needs one key per period type; slice 37's merge with `visitPrep.ts` still waits on `words`. English dates now follow `localeFor` (an `en-GB` device reads "12 Nov"; an English app on a Spanish device writes English).

**From slice 44** (handed off ed3d68964; `app` 387,903, entry 132,938, root 143,497): `errors.device` and `errors.zod` hold the local writes' refusals and Zod's defaults; `messageKey` cuts Zod's technical part ("Invalid input: expected …") before the lookup. `deviceRefusals.test.ts` reads them from the code: a new `.sync.ts` refusal needs an entry or a reasoned `NOT_REFUSALS` line, and English words in a placeholder go in its `WORDS`. **Sweeps make their own routes' refusals keys** (outside `.sync.ts`, not covered): "Nothing to do", "Unknown action.", "Choose a role.", "Check the link's settings.", "Check the invitation.", "Pick four tiles.", "Choose a unit for each measurement.", "That log is gone…", `LiveNotesEditor`'s "That provider is gone from the other group."; "Former member" (`memberNames.sync.ts`) and "This med time" too. Slice 19: `deleteBlockedNote` (`providers/edit/route.tsx`) is shown through a `Message` or `useMessageText`. Docs fold: i18n _Errors_. Review: "afecciones" (`device.conditions`) against `consents`' "condiciones médicas", "profesional que receta", "visitas" against "evento", "Este valor no es válido", "Esta tarjeta".

**From slice 47** (handed off 599f2a959; `app` 388,082, entry 132,936, root 143,495): `lib/core/format.ts` has `formatDate(at, style, timeZone, language)`, `formatDayLabel`, `formatOrList`; `jumpNotice` is in `timelineJumpText.ts`. **Trap:** what `quickEntryCopy` imports may not import `lib/i18n/text`, `lib/i18n/locale` or `lib/core/format` (+1.7 kB in the app group: `JotButton` imports `JOT` from it); so `jumpDayText(day, locale?)` takes a locale (62 passes it through `commandTarget`, or moves `JOT` to its own file). **Trap:** never pass these builders straight to `.map`. Pass `useLanguage()` in: `TimelineEntryRow.tsx`, `EntryAside.tsx`, `EntryOpenTarget.tsx` (14); `useTimelineData.ts`, `TimelineEntryList.tsx` (24; check its hand-built "Today" section's full label); `timeline/edit/route.tsx` (26). `dayLabel` callers with English day words: `upcomingDays.ts`, `entrySchedule.ts`, `linkOptions.ts`, `plannerTodos.ts`, `todoLinks.ts` (use `formatDayLabel`). No caller yet: `formatRelative`, `formatList`; 48 calls `formatNumber` (66 removes what stays unused; `useFormat.dayLabel` repeats `formatDayLabel`). Domain locales left, all machine formats or parameters but `calendarText`'s two `en-US` (slice 9); `conditionOrder` sorts ñ with n on purpose. Review: dates from `es-419` ("dom, 15 nov", "miércoles, 31 de dic de 2025").

**From slice 15, `lib/appointments`** (5a9264f5c): event builders take `language` last and default to the one in use, so these callers work but need it passed to follow a live switch. `scopeQuestion`: `SeriesScopeDialog`. `cancelledLabel`, `nowLabel`, `timeRange`, `upcomingTitle`: `TimelineEntryRow`, `UpcomingEntryCard`, `EasyNext`, `TodayCard`, `EasyTimeline`, `TimelineEntryList`, `UpcomingList`, `VisitPrepSheet` (also "From the last visit: …"), `ProviderVisitPrep` (also "Next: …"), `linkOptions.ts`, `TodoLinkFields`, `booklet/pages/schedule.tsx`, `visitNotes.tsx`. `nextEventTitle`, `nextStripText`: `TodayCard`'s `nextTitle` (no default builder). `upcomingSections`, `pastSections` (fifth argument; memo dependencies): `plannerTodos.ts`, `useUpcomingData.ts`, `easyUpcoming.ts`. `scheduleText`: `EntryHeader`, `EntryPrintView`. `cancelledByLine`, `rescheduledLabel`: `EntryCancelledBanner`, `UpcomingList`. `placeMapAction`: `EntryPlaceRow`; check `upcomingContact.ts`, `EntryPrintView`, `visitNotes.tsx` (its aria-label should use `visitText.heading`). An event's default title is stored "Event" and shown "Evento": rows that print the stored title directly still say "Event" (14, 49).

**From slice 16, `components/tags`** (0518a699a): import as `tags as tagText` where a component has its own `tags`. Callers to pass `words` or `language` once `lib/todos` is done: `OpenTodosMark`, `EntryTodos` (memo), `TodoEntryLinks`, `TodoLinkFields`, `TodoFilters`, `useTodoList.ts` (memo), `routes/app/groups/todos/route.tsx`, `upcomingFilters.ts`, `useUpcomingData.ts`, `easyUpcoming.ts`, `TodayCard`. `planText.todo.done` needs its own "done by you" key ("ti"; the chip says "tú"). "Former member" repeats across screens.

**From slice 17, `components/medications`** (c33b787e8; `app` 388,738, entry 132,938, root 143,747): for 51, `ProviderPickerField` builds "Find a / Clear the / Add … as a new / Chosen {noun}" itself, and needs whole-sentence keys per role (`noun` left English). For 20, `conditionText`, `sinceText` and `conditionChoices`' "Resolved" take no words. For 52, `SEVERITY_LABELS` in `AllergyForm`. For 22, `doseUndoLabel` in `AsNeededLog`. Callers of `medicationLabel`, `medicationEntryText`, `allergyText`, `allergySummary`: 14, 24, 26, 31, 53, 57. `removedChangeText` (49) takes no words. `common` has no shared Save, Edit, Done, Delete or Note (16 and 17 each hold their own): decide before wave 13. Docs: a dose row's "by {{name}}" takes no verb in Spanish ("Por: {{name}}", the name may be "tú"); an undo label keeps the language it was logged in.

**Review (slice 17), safety wording first, for the human review (B-378):** "Dosis repetida" (Double dose), "Máximo al día", "Registrar más muestra una advertencia, pero nunca lo impide"; then Dada/Omitida/Rechazada, Suspender, Concentración, Resurtidos, "Afecciones para las que es", "Quien lo receta", "Según se necesite", "La próxima dosis se cuenta / Desde la hora prevista / Desde que se dio", "Rondas"; `noPasses` says "Mañana o Noche" beside stored "Morning"/"Evening". The other terms are listed in `es/medications.ts`.

**From slice 14** (265e216d4; `app` 388,278, entry 132,939, root 143,748): pass `language` to `scopeQuestion` in `SeriesScopeDialog` (15), `words` to `entrySummary`, `conditionChangeRow`, `medicationEntryText` in `EntryBody`, `medicationLabel` in `MedicationEntryText`, `remindSummary` in `RemindMeSheet` (58), `cancelledLabel` and `upcomingTitle` in the row and card. Outside: `planner/past/route.tsx`'s own `endText` (27), `DayHeader`'s copy-link `label` (24), `EntryPageHeader`'s "Actions for this …" (25). Reword with `entries`: `LEADS_CAP_NOTE` (`RemindersCard`), `TIMELINE_END_TEXT` and "Loading older…" (`lib/core/paging.ts`, 18/66); `REMIND_OFFLINE` has no caller (58). Edit, Delete, Save, Saving…, Loading…, Done, Print, Copy link and Repeats sit in `entries`, as `common` has none. Docs: a sentence around nodes is `RichText` with an empty tag (`with <names/>`), the nodes given as the part's children; an undo label or a stored error keeps the language it was made in.

**From slice 16, the rest** (ff45a2d6b; `app` 388,741, entry 132,938, root 143,747; `RichText` in `TodoPartOf`): still English until passed `words`: `OpenTodosMark`, `EntryTodos` (`doneText`, `dueText`), `todo/todoPage.ts` (`dueText`), `todo/TodoEntryLinks` and `todos/TodoLinkFields` (`linkedEntryName`). Following the language in use but to be passed it: `EntryTodos` (`todoPickerOptions`), `todos/route.tsx`, `useTodoList.ts`, `TodoFilters`, `upcomingFilters.ts`, `useUpcomingData.ts`, `easyUpcoming.ts`, `TodayCard` (it writes its own ":" and "·" around `lead` and `rest`; `strip.*.line` is the whole sentence). 55: `eventWhen` in `todoLinks.ts`. `LINK_TYPE_CHIPS` is `linkTypeChips(words)`; `WHO_LABELS` stays for `TodoFilters` (55); `matchingText` is the Planner's only. Trap: the guard flags string arguments to helpers called inside JSX (make them locals). Docs: `linkTypeChips`, `dayNames(words)`. Review: "Suspendido" shows for any non-current medication, a completed one too; "Anterior", "Exmiembro", the chip "Todos", "{{done}} de {{count}} hecha", the color names.

**From slice 17, the rest** (a3d6309e9; `app` 388,730, entry 132,934, root 143,743): the growth was two one-time costs: `RichText` (about 250 B in root and app, the `useText` chunk; `Trans` keeps more of react-i18next) and `useWords.ts` with `i18n/words.ts` joining `app-helpers` (about 460 B, one more chunk), reached through a barrel (`components/medications`). Any sweep whose barrel reaches the layouts could pay it again without the `chunks.mjs` line. Callers to pass `words`: `MedicationEntryText`, `EntryBody`, `emergencyPrintSheet`, `AllergiesSection`, `profile/allergies/AllergyList` (the last two show English `NO_KNOWN_ALLERGIES`/`ALLERGIES_NOT_RECORDED`: use `medications.allergies.none`/`.notRecorded`), `timeline/` (`PassLogItem`, `doseFormData`, `pass/PassLogForm`, `pass/route`, `edit/route`, `AddedMedicationToast`), `medication/route`, `medications/AsNeededLog`. `REMOVED_MEDICATION` has no caller outside tests. Docs: a builder's "X changed" is a whole key in the area that shows it; `allergies.ts`'s collator is fixed to `en` on purpose. Review: "Se terminó el", "Cambió un medicamento eliminado", "{{substance}} ({{reaction}}, leve/moderada/grave)", the back labels.

**From slice 49** (handed off cd33220a1; `app` 388,695, entry 133,088, root 143,910 on its branch): the guard doesn't watch `confirmLabel="…"`: check that prop by hand (66 too). Callers: `EntryBody` (`words` to `entrySummary`, `conditionChangeRow`); `entryPage.ts` (`useText(entryShell)` to `titleField`: English until then, 25); `language` in `TimelineEntryList` (`emptyTimelineText`), `useTimelineData` (`jumpNotice`), `timeline/edit/route` (`entryLabel`); `useLiveEntry` keeps `entryOriginFrom`'s label in state; `KIND_META[…].label`/`.plural` shown directly (use `labelWords`): `QuickAddMenu`, `FilterSheet`, `TimelineFilters`, `useTimelineData`, `removeLast`, `timeline/edit/route`, `MedicationHistory`, `entry/route`, `EntryPageHeader`, `loadEntry`, maybe more; `useMentionPopup` passes `words` once `mentionChoices` (51) takes them; `LiveNotesEditor`'s `label` and `fullScreen.title` come from callers; `quickEntryCopy` calls `jumpDayText` with no locale. `.ts` literals: refusals in `timeline.sync.ts`, `liveEntry.sync.ts` and "Unknown action." in `symptoms/route.tsx` (not each checked for an `errors` entry). Docs: a builder that can't import the text in use takes an optional `t` and falls back to its English namespace (`titleField`). Review: "Afección eliminada: hubo un cambio", "lecturas de {{vital}}", `deleteSymptom.*`, "{{author}} todavía no ha registrado {{what}}", `matchBy`, `matchTaggedBy`, "Recuperar", "Ningún profesional de salud coincide". Its one `live-notes` browser run failed: rerun before landing.

**From slice 51** (handed off d70ce0529; `app` 389,570 (+1,216), entry and root unchanged): **trap:** `providerText.ts` and `contactActions.ts` sit in `app-helpers` (only `providerShell` words), and `shellText` shares the `contact` chunk: an `app-helpers` module importing `shellText` loads `contact` and `tags` (406 kB). Check `build:budget` after the wave's merges. Handed back: `deleteBlockedNote` (slice 19 shows it through `useMessageText` in `providers/edit/route.tsx`, the ConfirmDialog's `message`; `errors` holds its forms). Callers, English until passed `words`: `useMentionPopup` (`mentionChoices`, with the memo's deps), `EntryWithRow` (`fromGroupSections(others, providers, text, undefined, words)`, `chipLabel` twice), `EntryPrintView` (`chipLabel`), `medicationProviders.ts` (`pickerOptions`), `ProviderHeader` and `ConditionProviders` (`REMOVED_PROVIDER` becomes `shellText`), `ImportList`, `CopyToGroup`, `ProviderActions`, `providers/route`, `providers/import/route` (`importText`); `withProviders.ts` and `periodPlaces.ts` repeat `providerDescription`; `PROVIDER_TYPE_META` readers use `labelWords` (`providerType`, `providerTypes`): `DirectoryFilters`, `DirectoryResults` (lowercases a label), `ImportList`, `ProviderHeader`, `ProviderResultItem`, `EasyResultSheet`, booklet `pages/providers.tsx`, `emergencyPrintSheet`. For a live switch: `TodoLinks`, `MedicationProviders`, `PeriodPlace`, `ContactList`, `EasyResultSheet`, `upcomingContact` (its "Directions to …" is its own), `memberContact`, `emergencyList`, `recipientDetails`. `phone.label` captions use `phoneLabelText`: `memberContact`, `emergencyList`; check `ContactList`, the booklet, the emergency print. `ContactForm` passes `labelPlaceholder="Mobile"`. `ConditionForm` legends are English. `.ts` literals: `REMOVED_PROVIDER`, `PHONE_LABEL_KEYS`, `SPECIALTY_SUGGESTIONS`, `providers.sync.ts` refusals, `PROVIDER_TYPE_META`, `importWording`. Docs: phone labels are saved in English, shown by `phoneLabelText`; `providerDescription` is the one description line; pickers take `noun: ProviderNoun`. Review: "Resurtidos", "Línea de enfermería", "Fuera de horario", "Asistente de salud en el hogar", `pastHelp` (match 19's heading), "Quien lo receta", "Llamar a Dr. …" (no article), "Consultorio" twice, "(sin guardar)".

**From slice 50** (handed off 566475fbb; `app` 389,703 (+1,349, 3 chunks, untraced), entry and root unchanged): the app group now loads `activeWords` and `labelWords` through `periodDisplay`; its `suggestionText` keys could move to their own file once 25 sweeps `PeriodSuggestionChip`. It changed three Spanish expectations in slice 15's `eventLocale.test.ts` (they were English words with Spanish dates). Callers (right language, not yet reactive): `GroupMenu` (`periodName`, 18), `DayHeader` (`currentLineText`), `PeriodMarkerItem` (`markerText`, `markerSentence`), `TimelineFilters` (`duringText`, `duringChipName`), `PeriodField`'s own words, `PeriodSuggestionChip`, `VisitPrepSheet` (`dateText`); English today: `setup/period/route` (`scheduleZoneNote`). Slice 37's merge of `dayText` and `stayTitle` can now be done. `.ts` literals: `carePeriods.sync.ts` refusals, `loadPeriod.ts` "Not found", `periodSuggestions.ts`; `placeText` lowercases the detail. Docs: names come from `periodName`, `periodTitle`, `periodTypeText`; `PERIOD_TYPE_META`'s words are English, screens use its icon; `periodShell` is `periodDisplay`'s alone; a deleted place is `placeName` (no constant). Review, medical first: "instrucciones del alta", "unidad", the suggestions ("en hospicio en casa", "en cuidado de la memoria", "en un hogar de ancianos", "en una residencia asistida"), "¿Dónde se recibe el cuidado ahora?", "Cambio de Casa a Hospital", "a las {{time}}" (wrong for 01:xx), "{{name}} (nuevo)", `_many` forms. Browser: `sign-in` failed twice on its stack (PowerSync `PSYNC_S2302`, then "Publication 'powersync' does not exist"): rerun before landing, with 49's `live-notes`; two slices met this on new stacks, so if it doesn't recur file it as tooling.

**From slice 18** (handed off 24a76674a; `app` 390,468, entry 133,105, root 144,262 on its branch, before the others): the start-up words live in `startup.ts` (both languages); the first render is the shell's `<html lang>`, then the language on screen. Not finished: `matchingText` (`lib/core/textFilter.ts`) is still an English fragment, 27 (planner, `upcomingFilters.ts`) needs whole keys there and can then drop it; `endOfListText` takes `loadingText` beside `endText`, English defaults. Callers: `useWords()` in `UnsavedLineText` (`unsavedSentence`, 21) and `TimelineWelcome` (`timelineWelcome`, 24); `OlderEntries` may pass `loadingText`. Not tested: a production build with a real service-worker shell, the native file. Docs: a new group section adds its id to `FrameSection` and a `frame` key; `/app`'s error page is English if it appears before the app's Spanish loads; `AnnouncementBanner` on `/admin/settings` follows the staff member's language for its two labels. `GROUP_SECTIONS` `label` stays English; screens show `sections.<id>`. `.ts` literals: `startup.ts`, `paging.ts`'s two defaults, `textFilter.ts`, 404 data. Review, data loss first: `signOut.*`, `sync.*`, "horario de medicamentos", "afección del medicamento", `welcome.easy_helper`, the gendered `unsaved.reason.*` and `failed`, "Profesionales", "Del sistema", "Aplicación completa", "etiqueta del elemento", "Desliza hacia abajo para actualizar".

**From slice 15, the components** (da010a7b4): callers none new. `repeatText.ts`'s `clock` gives 24-hour time in both languages while `visitLabel` uses `formatTime` (English did so too). A message in a bare `<p>` needs `useMessageText`; the guard flags literal arrays in JSX (use the domain constant). `useSeriesScope`, `useEventReschedule`, `EntryTimeChip`, `EntryRepeat`, `TodoRepeat` pass `startLabel`, `error` and `kind`, unread by the slice: check them. Review: "Repetición", "Cada", "Siguientes:", "Hora", "visitas".

**From slice 20** (handed off 1ec82bc63, complete, slice check passed; reviewed by the orchestrator, merges after 19; `app` 391,946 (-5), entry 133,086, root 144,232): builders in `emergencyList` and `memberContact` now default to the language in use (slice 38's default was English), all but `emergencyBadges` (the MemberItem trap); so unswept screens can mix Spanish sentences into English, the printed emergency sheet among them. **Safety:** `NO_KNOWN_CONDITIONS` and `CONDITIONS_NOT_RECORDED` stay English on the Spanish printed sheet until `emergencyPrintSheet` and `ConditionsSection` use `profile`'s `conditions.none` and `conditions.notRecorded`. Callers, right language but not live (pass `useWords()`): `DetailsSections`, `ProfileHeader`, `ProfileSections`, `EmergencySection`, `EmergencyForm` (`initialDraft` in state; "removed from the list." is English), `ConditionsSection`, `ConditionDetails`, `ProviderConditions`, `ConditionResultItem`, `EasyResultSheet`, `PrintConditions`, `ConditionsField` (memo), `MemberItem`, `YourSharing`, `SharingForm`, `booklet/pages/front.tsx`, `booklet/contactsSheet.ts`, `emergencyPrintSheet` (one `words` throughout). English until changed: `VIEWER_DETAILS_LINE`, `PROFILE_NEEDS_CONNECTION` (`profile`'s `viewerDetails`, `needsConnection`; `profile.browser.test` imports the latter constant); `MONTH_NAMES` in `ConditionForm` (`monthNames(words)`); `CODE_STATUS_LABELS` (`BasicsForm`), `CONDITION_STATUS_LABELS` (`ConditionDetails`, `ConditionResultItem`, `EasyResultSheet`; three browser tests import it), `INSURANCE_RANK_LABELS` (`DetailsSections`, `InsuranceForm`, `emergencyPrintSheet`): `labelWords`; `SHARING_HELP`, `NO_CONTACT_YET`; `emergencyBadges` with `is_primary_contact`. Not tested: Spanish `conditionChoices`, `vitalAverages` labels, `insuranceCall`, the print title; component tests of the other screens using these builders (CI's run). `.ts` literals: `conditionNames.ts`, the three `*.sync.ts` refusals. Browser: `--changed` names `sign-in`. Docs: a `lib/profiles` builder defaults to the language in use, except `emergencyBadges`; months are `monthNames(words)`; `profile` holds profiles' shared words. Review, safety first: "Indicación de reanimación" (with "Reanimación completa", "No reanimar (DNR)", "No reanimar (DNR/POLST)"), "Hoja de emergencia", "Tipo de sangre", "Sin afecciones conocidas" against "Afecciones sin registrar" (never confused), "resuelta", the emergency list's sentences, "Contacto principal", "Contacto de emergencia", "Miembro", "Los cuidadores pueden ver más datos."

**From slice 19** (handed off 1a985febe, complete, slice check passed on it; 9 component files, 107 tests, on e59fc4d99; `app` 391,942 (-8), entry 133,084, root 144,230): callers: `ProviderConditions`' `sinceText` (20's default now gives the language in use; pass `words` for a live switch); `ConditionProviders` is the last screen on `REMOVED_PROVIDER` (`provider.browser.test` imports it too); `IMPORT_ACTION`, `IMPORT_TITLE`, `ALREADY_HERE`, `COPY_ACTION`, `COPY_BUTTON` are unused by screens (tests use some); `linked.empty` names the With row "Con": the `EntryWithRow` sweep uses "Con". `.ts` literals: `loadProvider.ts` "Not found". Docs: the directory's empty lines are whole keys per type (`directory.noMatch.*`, `directory.none.*`): a new provider type needs one in each; "Primary", "Past", "Removed provider" come from `providerParts`, `providerShell`, `shellText`. Review, medical first: "La diagnosticó / La trata / La diagnosticó y la trata", "Lo receta / Lo surte / Lo receta y lo surte", "Alguien que ya no está en el grupo", "…anteriores", the masculine "profesionales de salud", "Profesional clínico", "otros contactos", "Profesionales de salud" against the nav's "Profesionales", "Preparar una visita", "{{count}} de profesionales de salud" (`importText` has no "de"). Browser: `--changed` names `sign-in`. Agents of one session share the scratchpad: trust a check only from its own job (`risa job show`), with the SHA and branch on the pass line.

**From slice 59** (handed off 6df15eb25, complete, slice check passed on it; 13 component files, 138 tests, on 6a81b6f38; `app` 391,960 (+10 net; room-making saved 116), entry 133,088, root 144,234): `suggestionText` is in `periodSuggestionText.ts`, its words in `carePeriods.suggest` (replaces slice 50's note). It edited `deviceRefusals.test.ts` (a stale `NOT_REFUSALS` line out). The nudge toasts use `frame.nudge`, read when shown. Callers: "you"/"tú" goes inside sentences in `TodaySection`, `medications/passes`, `timeline/new-dose` (check the verb agrees: 22, 25, 26); "Former member" is still a literal in `EntryTodos`, `useUpcomingData` (twice), `planner/tags/route`, `LinkedEntries` (19 may have done it), `booklet/pages/todos`, `TodoLinks`, `useTodoPage`, `SearchResults`, `loadSearch`, `MedicationHistory`, `useTodoList`, `AssigneeField`, `useTimelineData` (a page outside the app group can use `groupPages.members.former`). **Trap:** `daySummary.ts:202` compares a name with "Former member": change it with `useTimelineData` (24). `todoService.ts:1083` stores it in English. `NewGroupFields` keeps `defaultGroupName` English (the server stores it). Docs: member names are `groupPages.members`; nudge words are `frame.nudge`; offline.html says everything in both languages, English first; a guard probe isn't named `X` (the ALL_CAPS exemption). Review, consent first: `requests.declinedHelp`, `requests.confirmHelp`, `new.intro`, `requests.pendingHelp`, "Exmiembro", `preferredHelp`, "Retirar", "Cómo le dices", `nameHelp`, `nudge.*`, offline.html's "lo que hay en él". Not tested automatically: offline.html. Browser: `--changed` names app-shell, layout-offline, sign-in, first-sync, invites.

**From slice 21** (handed off ff49db568, complete, slice check passed on it; `app` 391,949 (-2), entry 133,088, root 144,234): callers: 60: `account/route.tsx` uses `settingsMeta("account")` and `pages.account.label`, AvatarCard's `PENDING_TEXT` is `settings.saved.pending`, `deviceLabel` (`lib/auth`, also `/admin`) is English: the row should carry the user agent and DeviceList build the name (`devices.ts`, DeviceList, the expected rows in `devices.test.ts`; DeviceList's `MOBILE` regex reads the label); 24: `TimelineViewMenu` passes `useText(settings)` as `layoutSection`'s third argument, its "View options" is `layout.options`; 58: `ConnectConsent` and group `assistants.ts`/`route.tsx` use the words in `settings.assistants.scope` (move to a shared map if reused); "Check the highlighted fields." is literal in `basicsFormData`, `emergencySheet`, `detailsFormData` (52). **Trap:** `settings.browser.test.tsx`'s Language test expects "Saved." after the switch to Spanish because the test page isn't under `/app` (read in code, not seen running): anything in that file that loads the `app` Spanish first breaks it. The guard's list can't use brace globs (`rules.test.mjs`): list folders by name. `.ts` literals: `settingsPages.ts`, `devices.ts` (`OFFLINE_DEVICES`), `authCalls.ts`, `UNIT_LABEL`. Docs: settings page titles come from `settingsMeta(page)`, a new page adds `settings.pages.<id>`; `layoutSection` takes an optional `t`; an action's result keeps the language it was made in. Review, data loss first: `saved.*`, `notSaved.*` ("Descartar" deletes the notice, not the data), `devices.signOut*`, `assistants.disconnectMessage`, `contact.help`, `scope.readWrite`, `scope.readOnlyByOwner`, "propietario", "Aún sin usar", "Azúcar en la sangre", "Volumen de líquidos", "Fecha de conexión: {{when}}"; English kept word for word: "The other device goes to sign-in the next time they're online." Browser: `--changed` names roundtrip, layout-offline, sign-in.
