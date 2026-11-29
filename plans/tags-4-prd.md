# PRD: Tags, part 4: the Planner's Tags tab

> Backlog: B-972. Topic `tags-4`, the follow-on of [`tags-3`](tags-3-plan.md) (one tag control, the Tags page in settings, search by tag), which it runs after. Area docs: [tags](../docs/domain/tags.md), [appointments](../docs/domain/appointments.md) (the Planner's tabs), [search](../docs/domain/search.md), [components](../docs/domain/components.md).

## Decisions

| Decision                                                                                                                                                                                                                                   | Why                                                                                                                         | Source  | Cost to change later                           |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------- | ------- | ---------------------------------------------- |
| The tab's Condensed/Full choice is a per-user saved setting (`tagsView`, default Condensed), like the timeline's and providers'                                                                                                            | one way everywhere: every list's View options save the viewer's choice                                                      | assumed | medium: a preferences key the server validates |
| Every tag is a section, A to Z: its chip, "n items", then its items; the first 5 of each, then "See all n" opening search with `?tag=`                                                                                                     | the item's "all tags and the items tagged with each"; search already lists everything a tag carries, so no second full list | assumed | low: one constant and a link                   |
| Items show as search's results do: search's result items over the shared displays (`TimelineEntryRow`, `TodoRow`, `ProviderCard`, `MedicationCard`, each with `QuickTags`: 2 chips, "+N"), with no text to mark; no Log or tick on the tab | the item: "uses the shared component to display items"                                                                      | assumed | low                                            |
| Condensed and Full are the displays' own two looks (entries and providers have both: search's entry and provider items gain a `look` prop, search keeping its own); todos and medications keep their one look in both                      | the existing Condensed/Full meaning; no new row look                                                                        | assumed | low                                            |
| The bar is the shared `SearchFilterBar`: the box narrows to tags whose name matches (search's tag-name rule, `tagMatch`), and the Filter menu has one section, Show (All, Timeline, Todos, Providers, Medications; `?kind=`)               | the item: "has the common search/filter bar"; matching item text would need the search index, which search already does     | assumed | low: pure filter module                        |
| Tab order: Upcoming, Past, Todos, Tags; the tab carries none of the other tabs' filters                                                                                                                                                    | the newest tab last; tag sections aren't narrowed by an author or a todo view                                               | assumed | low                                            |
| Easy roles get no Tags tab (they have no Planner tabs today); a typed URL goes to Upcoming                                                                                                                                                 | the easy Planner's rule                                                                                                     | assumed | low                                            |
| Tags with no live items still show, with "No items"                                                                                                                                                                                        | the tab lists all tags                                                                                                      | assumed | low                                            |
| Tag management (rename, color, merge, delete) stays on the settings Tags page; the tab has no tag actions                                                                                                                                  | the item asks for a view, not a second management page                                                                      | assumed | low                                            |
| One links query per tab (every link on a live record) and one read per kind for the rows shown, never one per tag or row                                                                                                                   | tags-3's rule: one live query per list                                                                                      | assumed | low                                            |
| No migration, no sync change                                                                                                                                                                                                               | everything is on the device already; `user.preferences` is JSON                                                             | assumed | —                                              |

Skeptic: round 1 send-back (medication row, slice size, a missed registry file), reworked; round 2 go, its four small fixes applied (the API test's exact results, `TAGGED_SOURCES` shared, members read directly, headings counted by the grouping). None declined.

Nothing met the handbook's _What to ask_: no scope change, no new role or permission (any member reads tags), no existing data, no compliance, no dependency.

## Problem

Tags are on entries, events, todos, providers and medications, but the only way to see what a tag gathers is one tag at a time in search. A caretaker can't look over all their tags and what sits under each in one place.

## Solution

A fourth Planner tab, **Tags**, after Todos. It lists every tag in the group A to Z; under each, the tag's colored chip and "n items", then its first few items in the same rows the rest of the app shows them in (timeline rows, todo rows, provider and medication items), each opening its record, and a "See all" into search for the rest. The common search and filter bar narrows it: the box by tag name, the Filter menu by kind. A View options menu switches between Condensed (the default) and Full, and remembers the choice.

## User stories

1. As a caretaker, I want a Tags tab on the Planner, so that I can find my tags next to my events and todos.
2. As a caretaker, I want every tag listed A to Z with how many items carry it, so that I see at a glance what I've tagged.
3. As a caretaker, I want each tag's items under it, shown as they are elsewhere in the app, so that I recognize them and open one with a tap.
4. As a caretaker, I want "See all" on a tag with more items than shown, so that I reach the rest without the tab growing endless.
5. As a caretaker, I want to type in the search box to narrow the tab to the tags I name, so that I find one tag among many.
6. As a caretaker, I want to filter the tab to one kind (timeline, todos, providers or medications), so that I see, say, only the todos under each tag.
7. As a caretaker, I want Condensed and Full views, Condensed first, and my choice remembered, so that I scan quickly or read more as I like.
8. As a writer, I want to add and remove tags on the rows here as on any list, so that I tidy tags while I look over them.
9. As a viewer, I want to see the tags and items without controls I can't use, so that the tab stays simple.
10. As anyone offline, I want the tab to work from my device's copy, so that it works without a connection.

## Implementation decisions

- **Route:** `planner/tags` under the Planner section, a shared route (`clientLoader` only, local database). `appUrls.plannerTags(groupId, search?)` beside `plannerPast`. The Planner header gains the fourth tab and, for this tab, a View options menu.
- **The tag-items module** (new, device side, in the tags area): one live query listing every `record_tag` link on a live record of any taggable kind (tag id, record id, kind, its time and sort name), the same ordering search's `taggedItemsQuery` uses (kind, then newest, then name). A pure function groups those rows under the group's tags A to Z, each with its total and its first `TAG_TAB_ITEMS` (5) items. Its interface: `tagItemsQuery(groupId)`, `groupTagItems(tags, rows, { limit })` → `{ tag, total, items: { id, type }[] }[]`.
- **Row reads:** search's page reader already reads entries (with medication, linked providers and author), providers (with practice), medications and todos by id, one query per kind. It's exported as one function (`readResultRows(db, groupId, idsByType)`) and the tab reuses it for the items shown, with search's result items, so both pages show a record identically.
- **Live:** the tab reruns its read when the links query or any listed table changes, as the search page does (`useSearchPage`'s pattern), so a tag, untag, rename or edit on another device shows.
- **Filters (pure module, the tab's own):** `?q=` (the shared box) keeps tags whose name matches by `matchingTagIds`'s rule; `?kind=` (`entry`, `todo`, `provider`, `medication`; anything else is All) keeps each tag's items of that kind and drops tags with none of it. Totals and "See all" follow the filtered kind. The bar is built in `plannerFilters` beside Upcoming's and Past's (`tagsFilterBar`).
- **Layout setting:** `tagsView` in `userPreferences` (the `TIMELINE_VIEWS` enum, default `rows`, i.e. Condensed), resolved by `resolveTagsView` and returned by `me` like `providersView`; the device's settings store saves it the same way (`useCachedSettings`, `saveSettings`). The tab reads it through a small hook like `useProvidersView` and shows the shared `LayoutMenu`.
- **Rows:** search's result items (`EntryResultItem`, `TodoResultItem`, `ProviderResultItem`, `MedicationResultItem`), each over its shared display with `QuickTags` (`max` 2, one `useGroupRecordTags` per kind read once by the tab), given an empty search so nothing is marked. They open as on search. Members' names and medications' passes are read once by the tab, as `SearchResults` does. `EntryResultItem` and `ProviderResultItem` take an optional `look` (search keeps condensed entries and full providers).
- **Who:** any member but the easy roles (who have no Planner tabs) reads; tagging on rows follows `canTagRecord` as everywhere. No new permission.

## Testing decisions

- **Component** (one new test, `planner/tags/plannerTagsTab.browser.test.tsx`, prior art `plannerTags.browser.test.tsx` and `searchTags.browser.test.tsx`): the tab shows; tags A to Z with counts; items of every kind under their tag through the shared rows; "See all" past five; a writer untags from a row and the count follows; a viewer sees no tag controls; Full changes entry and provider rows and is remembered.
- **Unit:** the grouping (`lib/tags/tagItems.test.ts`, prior art `search.sync.test.ts`), the filter module (`planner/tags/tagsTabFilters.test.ts`, prior art `upcomingFilters.test.ts`), and `tagsView` in `userPreferences.test.ts`; search's own tests (`searchRows.browser.test.tsx`) keep search's looks.
- No end-to-end step: nothing crosses the server and sync that `roundtrip` doesn't already cover.

## Out of scope

- Managing tags from the tab (it stays on the settings Tags page).
- Matching item text in the box (search does it).
- Tags as a filter on the tab (it shows them all; search narrows to one).
- Tagging conditions, allergies or care periods.

## Notes

- `tags-3`'s slices changed 14–19 files each; this plan keeps each slice near four.
- The medications list's own `MedicationListItem` (Log, today's doses) and `ProviderListItem` aren't used: they need list-only reads and have no read-only tags; search's items are the shared displays without them (skeptic, round 1).
