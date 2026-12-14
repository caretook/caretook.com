# Components (`apps/web/app/components/`)

## Layout

- **`ui/`** holds the primitives, sole importers of `react-aria-components`; contracts: [ui-kit](ui-kit.md). **The guard** (`caretook/no-kit-classes` and a restricted import) fails lint on React Aria or a raw `btn`, `card`, `badge` or `alert` class outside `ui/`, marketing, printed sheets, `/dev/ui`.
- **Feature folders**, one per area (`entry/`: `RepeatMark`, `SeriesScopeDialog`, `RemindMeSheet`; `repeat/`: `RepeatField`, `RepeatSheet`, `SeriesEditSheet`; `providers/`: [providers](providers.md)).
- **Import through a folder's `index.ts`**, never a file in it or another route's folder. An index brings its whole chunk: keep heavy pieces out of light routes' indexes.
- **A component lives beside its route** until a second needs it (then a feature folder, `ui/`). Locally writing sheets re-export `lib/core/revalidate`'s `shouldRevalidate`; `routes/shouldRevalidate.test.ts` refuses a copy. Form text: `lib/core/form`'s `formString` (`formReads.test.ts`).
- `components/members/people` (`EntryPeople` sheets, `PeopleSummary`, `PeopleStack`, `CardPeople`). Gave, Measured replace (`replaceMember`); removing a former member or blank name asks. `members/claim`: `ClaimControl`, take one. Rows' and cards' people: bottom right (`entry/RowEnd`), a lone avatar under the ⋯ (top right), counts before avatars.
- `components/todos/` (`TodoTick`, `useTodoTick`, `LinkedTodos`, `useLinkedTodos`, `TodoTreeMarks`; `TodoRow` (looks `list`, `card`, `easy`, `context`), `TodoTree` (`adding`: quick add per row), `TodoQuickAdd` (a parent, a `link`, or both), `LinkToBox`).

## Rules

- **One look, one way, everywhere:** one shared display per record kind, one shared control per job, varied slightly (the Planner's: `entry/UpcomingEntryCard`). Exceptions need a reason.
  - **Shared displays**: entries `entry/TimelineEntryRow` (`look`; `elsewhere` off the timeline: search, a provider's or todo's links; `trailing`: a link's Remove), medications `medications/MedicationCard`, providers `providers/ProviderCard` (`look: "full" | "condensed"`, `contact` and `actions` slots; `ProviderListItem`: the directory's and setup's thin caller), todos `todos/TodoRow` (`search` marks the title, `footer`). The cards share optional `title` (a node), `open` (omitted: its page; a callback: a button, easy roles' sheets; `null`: text), `removed` (greyed "(removed)", no link or actions; `trailing` kept), `label` (a quiet line above the name) and `trailing` (above the stretched link). All displays pass `data-*` to their row and take `tagsReadOnly`; tags come from one `useGroupRecordTags` per list. Exceptions: `MedicationHistory`, quick-entry drafts, the Today card and easy Now/Next, the easy result sheet, entry With chips.
- **Callers pass data, labels and callbacks** (no React Aria parts) and at most an outer `className` (`Field`, `ChoiceGroup`: the control's too). Primitives own ARIA naming, presses, focus, layers (sheets, modals `z-50`; tab bar `z-40`; sticky headers `z-10`). daisyUI classes and tokens only. **Surfaces:** `base-200` is the page (`body`), `base-100` a card on it, `base-300` a card's border, its dividers and a quiet fill. Every `input`, `select` and `textarea` takes `--color-field` (light 94%, dark 18%, white in print), as do the notes editor's frame and toolbar by hand; ghost inputs transparent, disabled ones `base-200` edged `base-300`, placeholders `text-faint`; overlays share `SURFACE`, tool buttons `TOOL_CIRCLE`.
- **Every menu is `ui/Menu`**: callers pass `label`, `menuLabel` (the menu's name), `items` (pure `menuModel.ts`); the trigger takes `title`, `data-*`. An item has a label, description, icon, danger tone, disabled, and `onAction` or `href` (a link's `state` via `linkOptions`). Sections take a title, a non-interactive `header`, `selection` (`menuitemradio`). A group (`MenuGroup`) expands in place, indented (`aria-expanded`, menu stays open, closed on each open), no flyouts.
- **Filters** (`filterModel.ts`): `ui/filters`' `FilterSheet` (lazy, not in the `ui` index; `short`: a centred card) and `ui/ActiveFilters` (chips, Undo). A list hands `ui/SearchFilterBar` a `sheet` (sections, `ListChoiceSpec`s, state, count, its rows' `noun`, extra chips, `available`: the choices that show something; `keepAvailable` drops the rest); `readListChoices`/`writeListChoices` map it to the URL (any-of repeats its parameter; unknown values drop). The result line shows with any chip; `?q=` is no filter.
- **Use the kit** ([which to use](ui-kit.md#which-to-use)).
- **One press, one save:** adding forms and buttons: `lib/core/useSaveOnce` (not `busy`); `lib/core/useHold` holds a pressed row 500 ms past its last write.
- **Toasts** (`toast()`): done actions, Undo, news, nudges; never errors, medical facts, an action's only path, unsynced changes.
- **One entry actions menu** (`entry/EntryActions`, pure `entryActionItems(kind, { canEdit })`): Edit, Delete (symptoms, vitals); Delete only (notes, events).
- **Hooks own state (data, callbacks, no JSX); components, markup.** Live data: hooks over `useLiveQuery`, never `getSync()` in render. Pure logic: modules. Cache `Intl` formatters per zone.
- **A main page's add control is the header's `+`** (`PageHeader` `add`, writers); others left of it.
- **Motion:** `--motion-fast` (120 ms), `--motion` (240 ms), one ease-out, under `prefers-reduced-motion: no-preference`; buttons fade and press to 0.97. Overlays fade on `--motion` (popovers: `motion-overlay`), tooltips don't. Tests: reduced motion per file (`cdp()`), else a tenth (`setup.ts`; to time it, `realMotion()`).
- **Size:** route ~100 lines, component 150.
- **Settings pages:** `SettingsPage` (heading, `offlineNotice`), `SettingsCard` (a `Card`), `SettingsFrame`, `SaveRow`.
- **Light pages** (sign-in, account forms, `/connect`, marketing) import `~/components/ui/plain`, not `~/components/ui` ([ui-kit](ui-kit.md)).

## Component tests

- **Project** `web:components`: Vitest browser mode, Chromium. Files `*.browser.test.tsx` sit by subject; `pnpm test:components` (`--changed <base>`). Defaults (`test/setup.ts`): 420×900, Los Angeles, en-US, ticking clock 2027-06-09 12:00 (`VITE_TEST_CLOCK=HH:MM`); `CARETOOK_BROWSER_UNTHROTTLED=1` uncaps frames.
- **CI:** nine shards, a GHCR Chromium+fonts image. Durations `scripts/ci/component-durations.json` (unit files too; `shards.mjs refresh <run>…`; keys omit `apps/web/`); cutoffs at runner pace (≤ 1.35). **The ceiling** (`ceilings.json`) sums table seconds: a speed-up shows on refresh, which lowers it (total + 3%); within 2% warns; over it adding seconds fails; only the user raises it. Pace: `shards.mjs pace <run>…`/`--days <n>`.
- **A second zone:** `web:components:ny` runs files importing `test/zone.ts` on a New York device (release's `zone-components-N`: all files); node projects pin `TZ`. `test/zone.ts`: worlds build the recipient's day with `recipientTime`, viewer-zone expectations with `deviceTime`, and `inSecondZone("B-n")` is the only New York skip.
- **Primitives' tests:** `ui/primitives.browser.test.tsx`; in screens, `ui/inScreens.browser.test.tsx`. Frame and primitive tests mount `PROBE`.
- **The test device** (`apps/web/test/`) is the only data source. `renderWithDevice({ route: { path, module } | element, url, role, fixtures: [fx.note(…)], width, theme, frame, api })` renders real routes on a never-connecting in-memory database (`storedDatabases()`: IndexedDB, for speed races). Offline unless `api` answers oRPC; `connected: true`/`device.connect(bool)` if online-only. `openDevice`: database only; `renderInRouter`: primitives.
- **Settle:** `device.settle()` (after a write, sync, save) waits for live queries, held sync results, then a frame and task without DOM change, commit or flush; it settles at mount (`settle: false`: first paint; `{ timeout }` caps the mount wait). After a saving click, poll (settle sees only the database). `closeDevices` waits out a session check. Cap idle waits (`requestIdleCallback` `timeout`).
- **Server-loaded and auth routes:** a `DeviceRoute` with a server `loader`/`action` takes `loaderData`, `actionResult` (value or function), else throws. `~/.server/*` resolves to throwing stubs (`apps/web/test/server/`). An `api` key starting with `/` answers that path with plain JSON (Better Auth).
- **Fixtures:** `fx` builders cover every synced kind (fictional, checked). Worlds (`*World.tsx`) sit by routes. Helpers: `refusal(code)`, `apiCalls()`, `commands.colorScheme(...)`, `commands.media("print" | "screen" | null)`.
- **Keep files cheap** (render ~200 ms): one screen, many checks; forms sharing a save path (`failedSaveFor`) run once.
- **No fixed copy** (B-907): find controls by role and name, other text by the code's constant or builder, `data-*` hook or state. `toHaveTextContent(str)` is exact.
- **Gotchas:**
  - Test Back with a `BackProbe` capturing `navigate(-1)`, not `history.back()` (`createRoutesStub`); a pending one needs loaders.
  - On a route whose `clientLoader` calls the `api`, or before the first rows, wait on an element: `await found(() => X()?.querySelector(…))` (`test/found.ts`: `found`, `waitUntil`, `stopsMoving`, `fixClock`, one 5 s `WAIT_TIMEOUT`) before acting; `expect.poll` for values. For a `data-` hook, `getByCss(sel, { within? })` (`test/locators.ts`) strictly retries.
  - **Lint (`caretook/*`, `scripts/eslint/plugin.mjs`):** `no-call-timeout`, `no-fixed-sleep`, `no-non-null-user-event`, `no-non-null-in-expect`. Disable per line `-- <reason>`.
  - A centred `Sheet` grows ~40 ms late: fit it (`test/sheet.ts`) first.
  - A closed `<dialog>` leaves `getByRole` (assert `dialog.open`; poll `dialog[open]` after a `ConfirmDialog`). A menu popover is a `dialog`: find sheets by name.
  - Click a row's text `{ force: true }` (a link covers it); `hover` takes a locator. Before pressing a renamed button, wait for its new name.
  - Set a caret with `setSelectionRange`/Selection; `{Home}`/`{End}` scroll on macOS.
  - A `DeviceRoute` child on its parent's path takes an `id`.
  - Encode with `toDataURL`, not `toBlob` (~1 s idle wait in CI).
  - The pointer stays across files: `unhover` before asserting unhovered. A hovered marketing `.btn` lifts 2 px: before measuring one, hover the title and wait out `:hover` and `getAnimations()`.
  - Clipped sr-only text needs `relative`.
