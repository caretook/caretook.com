# Plan: Tags, part 4: the Planner's Tags tab

> Source PRD: [`plans/tags-4-prd.md`](tags-4-prd.md). User-story numbers (US) refer to it. Backlog item B-972. Topic `tags-4`, after [`tags-3`](tags-3-plan.md).

## Status

**From the user:** none yet.

**Landing mode:** run everything through (started run-through by the dispatcher, 2026-11-28).

**Now (2026-11-28, wave 3, landing):** slice 5 (opus) merged as 432ea8b5b; components green (run 46208601825); land hit dev brake B-1071 twice: `risa sync --force` as 46bd14aee (green, run 46209318458), then again as 787ec6e6f after care-booklet landed (components rerun out). Codex: one P2 filed as **B-1095** (typing resets Show to All: `tagsFilterBar` needs a query setter that keeps the Tags `?kind=`), thread answered and resolved; fix it in wave 4 beside slice 6. Tags doc folded. PR #374. Slice 5 notes: `useTagsTab`/`loadTagsTab` take a third `filter` arg (slice 6); "See all" adds `?all=<kind>`. Next: land wave 3, rotate; wave 4 = slice 6 (opus) plus B-1095.

**Before (hand-over):** waves 1 (slices 1–3, PR #369) and 2 (slice 4, PR #371) **landed** in dev. Wave 2: merged 6d14b245f, `risa sync --force` past dev brake B-1071 as 7f612bf0d, components green (run 46207361737), Codex clean, tags doc folded; to-test `to-test/2026-11-28-1945-tags-4.md`, report a463. No slice worktrees left. Next session: wave 3 = slice 5 (the bar and its pure filter module; unit tests; model per the handbook's _Models_: opus, it has filter logic). Browser checks: `--changed` only, never `--suite` unasked (the user's standing rule). Filed earlier: B-1087 (fixes-bug), B-1089 (fixes-tooling flake). Notes: slice 1 changed `easyRoleRedirect` (easy roles on `/planner/tags` land on Upcoming; Past still goes to the Timeline); slice 4's row re-read on a row-only edit has no test of its own.

| Slice | Wave | State   | Merge into `prd/tags-4` (slice commits) |
| ----- | ---- | ------- | --------------------------------------- |
| 1     | 1    | merged  | 7e738f7d8 (1363a73c9)                   |
| 2     | 1    | merged  | ee10842f2 (dd68e8369)                   |
| 3     | 1    | merged  | 9efb7b67f (12c7f2d9f)                   |
| 4     | 2    | merged  | 6d14b245f (346d6dd5a)                   |
| 5     | 3    | merged  | 432ea8b5b (ae88d9c6e)                   |
| 6     | 4    | planned |                                         |

## Architectural decisions

- **No migration, no sync change.** Everything the tab reads is on the device; `tagsView` is one more key in the JSON `user.preferences`.
- **One links query per tab, one read per kind for the rows shown**, never one per tag or row (tags-3's rule).
- **Rows are search's result items** (`EntryResultItem`, `TodoResultItem`, `ProviderResultItem`, `MedicationResultItem`: the shared displays `TimelineEntryRow`, `TodoRow`, `ProviderCard`, `MedicationCard` with `QuickTags` and read-only chips), read through search's one row reader, so both pages show a record the same way. Not the medications list's `MedicationListItem` (Log, today's doses) nor `ProviderListItem`.
- **The tab manages nothing:** rename, color, merge and delete stay on the settings Tags page.
- **Easy roles** have no Planner tabs, so no Tags tab; the route sends them to Upcoming.
- **Loops don't edit AGENTS.md or `docs/`.** The orchestrator folds the docs at each landing.

## How to run this plan

- **Waves:** 1 (slices 1, 2 and 3 at once: no shared file, each its own check) → 2 (slice 4) → 3 (slice 5) → 4 (slice 6). Slices 4, 5 and 6 all change the tab's route, so they run one after another.
- **What each slice owns:** 1 the tab, its URL and the header (its tab and an `actions` slot); 2 the `tagsView` setting (data, API, device store); 3 the tag-items query and grouping, and the row reader's export; 4 the items under each tag; 5 the bar and its pure filter module; 6 the Condensed/Full menu and looks.
- **Across PRDs:** no running topic's hot file. Planned or held topics nearby: `care-booklet`'s `lib/app-shell/appUrls.ts` (slice 1 changes `lib/appointments/urls.ts`, which it spreads), `i18n`'s `packages/data/` and `data-rights-2`'s `packages/api/src/app-shell/` (slice 2): if one starts first, `risa sync` before merging.
- **Gates:** screens and a preferences key: the quick check.
- **Docs at landing:** [tags](../docs/domain/tags.md) (_Screens_: the Tags tab), [appointments](../docs/domain/appointments.md) (the Planner's fourth tab), [search](../docs/domain/search.md) (`readResultRows` and the items' `look`), [app-shell](../docs/domain/app-shell.md) (`tagsView` beside `providersView`).
- **When it's done:** `pnpm prd rm tags-4`.

---

## Slice 1: The Tags tab, with every tag and its count

Stack: no · Reads: docs/domain/tags.md, docs/domain/appointments.md, docs/domain/components.md · Tests: component · Blocked by: none · Check: apps/web/app/routes/app/groups/planner/tags/plannerTagsTab.browser.test.tsx

**Backlog:** B-972. **User stories:** 1, 2, 9, 10.

**What to build:** `plannerTags(groupId, search?)` in `apps/web/app/lib/appointments/urls.ts` beside `plannerPast`; `route("planner/tags", …)` in `routes/app/groups/planner/routes.ts`; in `PlannerHeader.tsx`, a fourth tab "Tags" (after Todos, carrying no other tab's filters; the `TabNav` label names all four; `view` takes `"tags"`) and an optional actions node passed to `PageHeader` (slice 6 fills it); new `routes/app/groups/planner/tags/route.tsx`, a shared route (`clientLoader` only) reading the group's tags and counts through `useGroupTagUses`: every tag A to Z as a section headed by its chip (`TagChips` look) and "n items" ("No items" at 0), with "See all" to search's `?tag=` (`appUrls.search` with `SEARCH_TAG_PARAM`) when it has any. For the easy roles the `clientLoader` redirects to Upcoming. Add the route to `PLANNER_ROUTES` in `plannerWorld.tsx` (three of the five files are one-line registrations).

**Acceptance criteria:**

- [ ] Component (new `planner/tags/plannerTagsTab.browser.test.tsx`): the Planner's tabs read Upcoming, Past, Todos, Tags and Tags opens the tab; it lists the group's tags A to Z with live counts ("No items" for an unused one) and a count changes when another device untags; "See all" opens search with `?tag=`; an easy helper opening the URL lands on Upcoming.

**Blocks:** 4.

---

## Slice 2: The tab's saved Condensed/Full setting

Stack: no · Reads: docs/domain/app-shell.md, docs/domain/data-layer.md · Tests: unit · Blocked by: none · Check: packages/data/src/db/schema/app-shell/userPreferences.test.ts

**Backlog:** B-972. **User stories:** 7.

**What to build:** `tagsView: z.enum(TIMELINE_VIEWS).optional()` in `userPreferencesZSchema`, a `TagsView` type, `DEFAULT_TAGS_VIEW` (`rows`: Condensed) and `resolveTagsView` beside `resolveProvidersView` (`packages/data/src/db/schema/app-shell/userPreferences.ts`); the two new names in the exports registry `packages/data/src/db/schema/schemaExports.test.ts`, each in its sorted place (a registry entry, not a second check); `me` returns it (`packages/api/src/app-shell/me.ts`, both places `providersView` is); the device's settings store carries it (`apps/web/app/lib/app-shell/me.ts`: the settings keys, defaults, the sent-value merge, the stored copy), the same way as `providersView`; and the exact `me.get()`/`me.updatePreferences` results in `packages/api/src/router.int.test.ts` gain `tagsView: "rows"` beside `providersView` (an assertion update, not a second check). No screen yet.

**Acceptance criteria:**

- [ ] Unit (`userPreferences.test.ts`): `tagsView` accepts `rows` and `cards`, refuses anything else, and resolves to `rows` when unset.
- [ ] `pnpm typecheck` passes with `tagsView` on `me`'s result and the device's settings.

**Blocks:** 6.

---

## Slice 3: The tag-items query and the shared row reader

Stack: no · Reads: docs/domain/tags.md, docs/domain/search.md, docs/domain/sync.md · Tests: unit · Blocked by: none · Check: apps/web/app/lib/tags/tagItems.test.ts

**Backlog:** B-972. **User stories:** 2, 3, 4.

**What to build:** new `apps/web/app/lib/tags/tagItems.sync.ts`: `tagItemsQuery(groupId)` (one query: every `record_tag` link on a live record of each `TAG_TARGETS` kind, with tag id, record id, kind, time and sort name, ordered as search's `taggedItemsQuery`, built from search's `TAGGED_SOURCES`, exported from `apps/web/app/lib/search/search.sync.ts` rather than copied), `TAG_TAB_ITEMS` (5) and pure `groupTagItems(tags, rows, { limit })` → `{ tag, total, items: { id, type }[] }[]` (A to Z, every tag kept, the first `limit` items of each). In `routes/app/groups/search/loadSearch.ts`, export its private per-kind readers (`readEntries`, `readProviders`, `readMedications`, `readTodos`) as one `readResultRows(db, groupId, idsByType)` and call it from `loadSearch` unchanged. No screen yet.

**Acceptance criteria:**

- [ ] Unit (new `lib/tags/tagItems.test.ts`): `groupTagItems` orders tags A to Z, keeps an unused tag with total 0, keeps each tag's items in the rows' order, cuts at `limit` and keeps the full total; `tagItemsQuery` names every `TAG_TARGETS` kind and filters `deleted_at IS NULL`.
- [ ] `pnpm typecheck` passes with `loadSearch` calling `readResultRows`, its behavior unchanged.

**Blocks:** 4.

---

## Slice 4: Each tag's items, in search's rows

Stack: no · Reads: docs/domain/tags.md, docs/domain/search.md, docs/domain/components.md · Tests: component · Blocked by: 1, 3 · Check: apps/web/app/routes/app/groups/planner/tags/plannerTagsTab.browser.test.tsx

**Backlog:** B-972. **User stories:** 3, 4, 8, 10.

**What to build:** new `routes/app/groups/planner/tags/useTagsTab.ts`: the tab's read (`tagItemsQuery`, `groupTagItems`, then `readResultRows` for the items shown), rerun when the links query or a listed table changes, as the search page's `useSearchPage` does; the tab route's `clientLoader` (slice 1) runs the same read first. New `routes/app/groups/planner/tags/TagItems.tsx` renders one tag's items with search's `EntryResultItem`, `TodoResultItem`, `ProviderResultItem` and `MedicationResultItem` (an empty `parseSearch("")`, no notes; tags from one `useGroupRecordTags` per kind, members read once by the tab through `membersQuery`/`toMember` (`lib/timeline/timeline.sync.ts`) and `useSchedulePasses`, as `SearchResults` does); "See all n" only past five. The tab route shows them under each heading, whose "n items" now comes from `groupTagItems`' totals (no longer `useGroupTagUses`), so slice 5's kind filter recounts it.

**Acceptance criteria:**

- [ ] Component (the tab test from slice 1): a tag on an entry, an event, a todo, a provider and a medication lists each under it in search's row, opening its record; a soft-deleted record is gone; a sixth item shows "See all 6" and five rows; a writer untags from a row and the row leaves the tag with the count; a viewer's rows show chips with no × or Add.

**Blocks:** 5, 6.

---

## Slice 5: The search and filter bar

Stack: no · Reads: docs/domain/tags.md, docs/domain/appointments.md · Tests: unit · Blocked by: 4 · Check: apps/web/app/routes/app/groups/planner/tags/tagsTabFilters.test.ts

**Backlog:** B-972. **User stories:** 5, 6.

**What to build:** new pure `routes/app/groups/planner/tags/tagsTabFilters.ts`: `parseTagsTabFilters(search)` (`?kind=` one of `entry`, `todo`, `provider`, `medication`, else All), `setKind`, `filterTagRows(tags, rows, { q, kind })` (keeps tags whose name matches `q` by `lib/search/tagMatch.ts`'s rule; keeps rows of `kind` and drops tags with none of it, so `groupTagItems`' totals and "See all" follow the kind), and the Filter menu's Show section (All, Timeline, Todos, Providers, Medications; the default All gives no chip). `tagsFilterBar(text, kind)` in `plannerFilters.tsx` beside `pastFilterBar` (Clear filters drops `?kind=`). The tab route passes the bar to the Planner header, keeps the box's text as Past does, and filters as it's typed.

**Acceptance criteria:**

- [ ] Unit (new `tagsTabFilters.test.ts`): `?kind=` parses and an unknown one is All; a typed word keeps the tags whose name has a word starting with it; a kind keeps only its rows and drops tags without it; Clear filters removes `?kind=` and keeps `?q=`.

**Blocks:** 6.

---

## Slice 6: Condensed and Full on the tab

Stack: no · Reads: docs/domain/tags.md, docs/domain/components.md, docs/domain/app-shell.md · Tests: component · Blocked by: 2, 5 · Check: apps/web/app/routes/app/groups/planner/tags/plannerTagsTab.browser.test.tsx

**Backlog:** B-972. **User stories:** 7.

**What to build:** `EntryResultItem.tsx` and `ProviderResultItem.tsx` (`routes/app/groups/search/`) take an optional `look` (`"condensed" | "full"`), defaulting to what search shows today (entries condensed, providers full), passed to `TimelineEntryRow` and `ProviderCard`. Slice 4's TagItems takes the look (`condensed` for `rows`, `full` for `cards`) for entries and providers; todos and medications keep their one look. The tab route reads `tagsView` with `useCachedSettings` and saves with `saveSettings`, as `useProvidersView` does, and passes the shared `LayoutMenu` (`components/settings`) as the header's actions. Condensed is the default.

**Acceptance criteria:**

- [ ] Component (the tab test from slice 1): View options shows Layout with Condensed chosen; Full gives entry and provider rows their full look; the choice survives leaving and reopening the tab.
- [ ] Search passes no `look`, so its rows keep their looks (the defaults; no search test changes).

**Blocks:** none. Its merge runs `pnpm backlog done B-972`.
