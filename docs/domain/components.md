# Components (`apps/web/app/components/`)

## Layout

- **`ui/`** holds the primitives, sole importers of `react-aria-components`; contracts: [ui-kit](ui-kit.md). **The guard** (`caretook/no-kit-classes`, a restricted import) fails lint on React Aria or raw `btn`, `card`, `badge` or `alert` class outside `ui/`, marketing, printed sheets, `/dev/ui`.
- **Feature folders**, one per area (`entry/`: `RepeatMark`, `SeriesScopeDialog`, `RemindMeSheet`; `repeat/`: `RepeatField`, `RepeatSheet`, `SeriesEditSheet`; `providers/`: [providers](providers.md)).
- **Import through a folder's `index.ts`**, never a file in it or another route's folder. An index brings its whole chunk: keep heavy pieces out of light routes' indexes.
- **A component lives beside its route** until a second needs it (then a feature folder, `ui/`). Locally writing sheets re-export `lib/core/revalidate`'s `shouldRevalidate` (a copy fails `routes/shouldRevalidate.test.ts`). Form text: `lib/core/form`'s `formString` (`formReads.test.ts`).
- `components/members/people` (`EntryPeople` sheets, `PeopleSummary`, `PeopleStack`, `CardPeople`). Gave, Measured replace (`replaceMember`); removing a former member or blank name asks. `members/claim`: `ClaimControl`, take one. Rows' and cards' people: bottom right (`entry/RowEnd`; a card's: `end`), a lone avatar under the ⋯, counts before avatars.
- `components/todos/` (`TodoTick`, `useTodoTick`, `LinkedTodos`, `useLinkedTodos`, `TodoTreeMarks`; `TodoRow` (looks `list`, `card`, `easy`, `context`), `TodoTree` (`adding`: per-row quick add), `TodoQuickAdd` (parent, `link` or both), `LinkToBox`).

## Rules

- **One look, one way, everywhere:** one shared display per record kind, one shared control per job, varied slightly (the Planner's: `entry/UpcomingEntryCard`). Exceptions need a reason.
  - **Shared displays**: entries `entry/TimelineEntryRow` (`look`; `elsewhere` off the timeline: search, links; `trailing`: a link's Remove), medications `medications/MedicationCard`, providers `providers/ProviderCard` (`look: "full" | "condensed"`, `contact` and `actions` slots; `ProviderListItem`: directory, setup), todos `todos/TodoRow` (`search` marks the title, `footer`). Cards share optional `title` (a node), `open` (omitted: its page; a callback: a button; `null`: text), `removed` (greyed, no link or actions), `label` (above the name), `trailing` (over the link). All displays pass `data-*` to their row and take `tagsReadOnly`; tags come from one `useGroupRecordTags` per list. Exceptions: `MedicationHistory`, quick-entry drafts, the Today card and easy Now/Next, the easy result sheet, entry With chips.
- **Callers pass data, labels and callbacks** (no React Aria parts) and at most an outer `className` (`Field`, `ChoiceGroup`: the control's too). Primitives own ARIA naming, presses, focus, layers (sheets, modals `z-50`; tab bar `z-40`; sticky headers `z-10`). daisyUI classes and tokens only. **Surfaces:** `base-200` is the page (`body`), `base-100` a card on it, `base-300` its border, dividers and a quiet fill. Every `input`, `select` and `textarea` takes `--color-field` (light 94%, dark 18%, white in print), as do the notes editor's frame and toolbar; ghost inputs transparent, disabled `base-200` edged `base-300`, placeholders `text-faint`; overlays share `SURFACE`, tool buttons `TOOL_CIRCLE`.
- **Every menu is `ui/Menu`**: callers pass `label`, `menuLabel` (the menu's name), `items` (pure `menuModel.ts`); the trigger takes `title`, `data-*`. An item has a label, description, icon, danger tone, disabled, and `onAction` or `href` (a link's `state` via `linkOptions`). Sections take a title, a non-interactive `header`, `selection` (`menuitemradio`). A group (`MenuGroup`) expands in place, indented (`aria-expanded`, menu stays open, closed on each open), no flyouts.
- **Filters** (`filterModel.ts`): `ui/filters`' `FilterSheet` (lazy, not in the `ui` index; `short`: a centred card) and `ui/ActiveFilters` (chips, Undo). A list hands `ui/SearchFilterBar` a `sheet` (sections, `ListChoiceSpec`s, state, count, its rows' `noun`, extra chips, `available`: the choices that show something; `keepAvailable` drops the rest); `readListChoices`/`writeListChoices` map it to the URL (any-of repeats its parameter; unknown values drop). The result line shows with any chip; `?q=` is no filter.
- **Use the kit** ([which to use](ui-kit.md#which-to-use)).
- **One press, one save:** adding forms and buttons: `lib/core/useSaveOnce` (not `busy`); `lib/core/useHold` holds a pressed row 500 ms past its last write.
- **Toasts** (`toast()`): done actions, Undo, news, nudges; never errors, medical facts, an action's only path, unsynced changes.
- **One entry actions menu** (`entry/EntryActions`, pure `entryActionItems(kind, { canEdit })`): Edit, Delete (symptoms, vitals); Delete only (notes, events).
- **Hooks own state (data, callbacks, no JSX); components, markup.** Live data: hooks over `useLiveQuery`, never `getSync()` in render. Pure logic: modules. Cache `Intl` formatters per zone.
- **List rows: `memo` by content** (`TimelineRowItem`, `UpcomingCardItem`), plain props, callbacks once per list; a sheet renders no row.
- **A main page's add control is the header's `+`** (`PageHeader` `add`, writers); others left of it.
- **Motion:** `--motion-fast` (120 ms), `--motion` (240 ms), one ease-out, under `prefers-reduced-motion: no-preference`; buttons fade and press to 0.97. Overlays fade on `--motion` (popovers: `motion-overlay`), tooltips don't. Tests: reduced motion per file (`cdp()`), else a tenth (`setup.ts`; real: `realMotion()`).
- **Size:** route ~100 lines, component 150.
- **Settings pages:** `SettingsPage` (heading, `offlineNotice`), `SettingsCard` (a `Card`), `SettingsFrame`, `SaveRow`.
- **Light pages** (sign-in, account forms, `/connect`, marketing) import `~/components/ui/plain`, not `~/components/ui` ([ui-kit](ui-kit.md)).

## Component tests

- **Project** `web:components`: Vitest browser mode, Chromium. Files `*.browser.test.tsx`; `pnpm test:components` (`--changed <base>`). Defaults (`test/setup.ts`): 420×900, Los Angeles, en-US, ticking clock 2027-06-09 12:00 (`VITE_TEST_CLOCK=HH:MM`); `CARETOOK_BROWSER_UNTHROTTLED=1` uncaps frames.
- **CI:** nine shards, a GHCR Chromium+fonts image. Durations `scripts/ci/component-durations.json` (unit files too; `shards.mjs refresh <run>…`); cutoffs at runner pace (≤ 1.35). **The ceiling** (`ceilings.json`) sums table seconds: a refresh shows speed-ups (tier-wide: `--no-pace`, several runs) and lowers it (total + 3%); within 2% warns; over it, added seconds fail; only the user raises it. Pace: `shards.mjs pace <run>…`/`--days <n>`.
- **A second zone:** `web:components:ny` runs files importing `test/zone.ts` on a New York device (release: all files); node projects pin `TZ`. `test/zone.ts`: worlds build the recipient's day with `recipientTime`, viewer-zone expectations with `deviceTime`, and `inSecondZone("B-n")` is the only New York skip.
- **Primitives' tests:** `ui/primitives.browser.test.tsx`; in screens, `ui/inScreens.browser.test.tsx`. They mount `PROBE`.
- **The test device** (`apps/web/test/`) is the only data source. `renderWithDevice({ route: { path, module } | element, url, role, fixtures: [fx.note(…)], width, theme, frame, api })` renders real routes on an in-memory database (`storedDatabases()`: IndexedDB), offline unless `api` answers oRPC; online-only: `connected: true`/`device.connect(bool)`. `openDevice`: database only; `renderInRouter`: primitives.
- **Settle:** `device.settle()` (after a write or sync) waits for live queries, held sync results, then a quiet frame and task; settles at mount (`settle: false`: first paint; `{ timeout }` caps the mount wait). After a saving click, poll the screen (settle sees the database), its added list or line too (it moves rows); read a faded color once `getAnimations()` is empty. `closeDevices` waits out a session check; cap idle waits (`requestIdleCallback` `timeout`).
- **Server-loaded and auth routes:** a `DeviceRoute` with a server `loader`/`action` takes `loaderData`, `actionResult` (value or function), else throws. `~/.server/*` resolves to throwing stubs (`apps/web/test/server/`). An `api` key starting with `/` answers that path with plain JSON.
- **Fixtures:** `fx` builders cover every synced kind. Worlds (`*World.tsx`) by routes. Helpers: `refusal(code)`, `apiCalls()`, `commands.colorScheme(...)`, `commands.media("print" | "screen" | null)`.
- **Keep files cheap** (render ~200 ms): one screen, many checks; forms sharing a save path (`failedSaveFor`) once; reduced motion unless a slide is the claim.
- **No fixed copy** (B-907): find controls by role and name, other text by the code's constant or builder, `data-*` hook or state. `toHaveTextContent(str)` is exact.
- **Gotchas:**
  - Test Back by a `BackProbe` (`navigate(-1)`), not `history.back()`.
  - On a route whose `clientLoader` calls the `api`, or before the first rows, wait on an element: `await found(() => X()?.querySelector(…))` (`test/found.ts`: `found`, `waitUntil`, `stopsMoving`, `fixClock`, 5 s `WAIT_TIMEOUT`) first; `expect.poll` for values. `data-` hooks: `getByCss(sel, { within? })` (`test/locators.ts`), also to `fill` a field whose placeholder changes (an element is found by it).
  - **Lint** (`scripts/eslint/plugin.mjs`) bans call timeouts, fixed sleeps and `!`; disable per line `-- <reason>`.
  - A centred `Sheet` grows ~40 ms late: fit it (`test/sheet.ts`) first.
  - A closed `<dialog>` leaves `getByRole` (assert `dialog.open`; poll `dialog[open]` after a `ConfirmDialog`). So is a menu popover: find sheets by name.
  - Click a row's text `{ force: true }` (a link covers it); `hover` needs a locator. Await a renamed button.
  - `preventScrollReset`: only by `keepsScroll` (`lib/app-shell`).
  - Set a caret by `setSelectionRange`/Selection: `{Home}`/`{End}` scroll on macOS.
  - A `DeviceRoute` child on its parent's path takes an `id`.
  - Encode with `toDataURL`, not `toBlob` (~1 s idle).
  - The pointer stays across files: `unhover` first. A hovered marketing `.btn` lifts 2 px.
  - Clipped sr-only text needs `relative`.
  - A request can be answered in the next test: mind it in stand-ins that patch `fetch`.
