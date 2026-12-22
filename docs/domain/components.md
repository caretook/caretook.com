# Components (`apps/web/app/components/`)

## Layout

- **`ui/`** holds the primitives, sole importers of `react-aria-components`; contracts: [ui-kit](ui-kit.md) ([which to use](ui-kit.md#which-to-use)). **Lint** (`caretook/no-kit-classes`) refuses React Aria or raw `btn`, `card`, `badge` or `alert` class outside `ui/`, marketing, printed sheets, `/dev/ui`.
- **Feature folders**, one per area (`entry/`: `RepeatMark`, `SeriesScopeDialog`, `RemindMeSheet`; `repeat/`: `RepeatField`, `RepeatSheet`, `SeriesEditSheet`; `providers/`: [providers](providers.md); `facts/`: `Facts`, `Fact`, label above value, `wide` a row).
- **Import through a folder's `index.ts`**, never a file in it or another route's. Keep heavy pieces out of light indexes.
- **A component lives beside its route** until a second needs it (then a feature folder, `ui/`). Locally writing sheets re-export `lib/core/revalidate`'s `shouldRevalidate`. Form text: `lib/core/form`'s `formString`.
- `components/members/people` (`EntryPeople`: sheets, a `FormRow` per role, its add on Gave's, Measured's or People's; `PeopleSummary`, `PeopleStack`, `CardPeople`). Gave, Measured replace; removing a lost name asks. `members/claim`: `ClaimControl`. Rows' and cards' people: bottom right (`entry/RowEnd`; a card's: `end`), a lone avatar under the ⋯, counts before avatars.
- `components/todos/` (`TodoTick`, `useTodoTick`, `LinkedTodos`, `useLinkedTodos`, `TodoTreeMarks`; `TodoRow` (looks `list`, `card`, `easy`, `context`), `TodoTree` (`adding`: Add step in the ⋯), `TodoQuickAdd` (parent, `link` or both), `LinkToBox`).

## Rules

- **One look, one way, everywhere:** one display per record kind, one control per job (the Planner's: `entry/UpcomingEntryCard`). Exceptions: with a reason.
  - **Shared displays**: entries `entry/TimelineEntryRow` (`look`; `elsewhere` off it: search, links; `trailing`: a link's Remove), medications `medications/MedicationCard`, providers `providers/ProviderCard` (`look: "full" | "condensed"`, `contact`, `actions` slots; `ProviderListItem`: directory, setup), todos `todos/TodoRow` (`search` marks titles, `footer`), linked names `links/RecordLink` (`comma`: runs). Optional on cards: `title` (a node), `open` (none: its page; a callback: a button; `null`: text), `removed` (grey, no link, actions), `label` (over the name), `trailing` (over the link). All pass `data-*` to their row and take `tagsReadOnly`; tags: one `useGroupRecordTags` per list. Exceptions: `MedicationHistory`, quick-entry drafts, the Today card and easy Now/Next, the easy result sheet, entry With chips. Shown amounts: `lib/core/keepUnits`.
- **Callers pass data, labels and callbacks**, at most an outer `className` (`Field`, `ChoiceGroup`: the control's too). Primitives own ARIA names, presses, focus, layers (sheets, modals `z-50`; tab bar `z-40`; sticky `z-10`). daisyUI classes, tokens only. **Surfaces:** `base-200` is the page (`body`), `base-100` a card on it, `base-300` its border, dividers, quiet fill. Every `input`, `select`, `textarea` takes `--color-field` (light 94%, dark 18%, white in print), as do the notes editor's frame and toolbar; ghost inputs transparent, disabled `base-200` edged `base-300`, placeholders `text-faint`; overlays share `SURFACE`, tool buttons `TOOL_CIRCLE`.
- **Every menu is `ui/Menu`**: callers pass `label`, `menuLabel`, `items` (pure `menuModel.ts`); its trigger `title`, `data-*`. An item has a label, description, icon (`chip`: a record kind's), danger tone, disabled, and `onAction` or `href` (a link's `state` via `linkOptions`). Sections take a title, a non-interactive `header`, `selection` (`menuitemradio`). A `MenuGroup` expands in place, indented (menu stays open; opens closed).
- **Filters** (`filterModel.ts`): `ui/filters`' `FilterSheet` (lazy, not in the `ui` index; `short`: a centred card) and `ui/ActiveFilters` (chips, Undo). A list hands `ui/SearchFilterBar` a `sheet` (sections, `ListChoiceSpec`s, state, count, rows' `noun`, extra chips, `available`: the choices that show something; `keepAvailable` drops the rest); `readListChoices`/`writeListChoices` map it to the URL (any-of repeats its parameter; unknowns drop). The result line shows with any chip; `?q=` is no filter.
- **One press, one save:** adding forms, buttons: `lib/core/useSaveOnce` (no `busy`); `lib/core/useHold` holds a pressed row 500 ms past its write.
- **Toasts** (`toast()`): done actions, Undo, news, nudges; never errors, medical facts, an action's only path, unsynced changes (but a first failed sync; the header badge stays).
- **One entry actions menu** (`entry/EntryActions`, `entryActionItems`): Edit, Delete (symptoms, vitals); Delete only (notes, events).
- **Hooks own state (data, callbacks, no JSX); components, markup.** Live data: hooks over `useLiveQuery`, never `getSync()` in render. Pure logic: modules. `Intl` formatters cached per zone.
- **List rows: `memo` by content** (`TimelineRowItem`, `UpcomingCardItem`), plain props, callbacks once per list; sheets render no rows.
- **A main page's add control is the header's `+`** (`PageHeader` `add`, writers); others left of it.
- **Motion:** `--motion-fast` (120 ms), `--motion` (240 ms), one ease-out, under `prefers-reduced-motion: no-preference`; buttons fade and press to 0.97. Overlays fade on `--motion` (popovers `motion-overlay`); tooltips don't. Tests: reduced motion per file (`cdp()`), else a tenth (`setup.ts`; real: `realMotion()`).
- **A row that opens on tap has no link in its text** (a viewer's name may stay one); anything else tappable in it looks like a control.
- **Forms:** logging sheets: compact, required fields first; 🟡 set-up forms: commonest first, record links on the first screen. 🟡 One Tags row everywhere, held until an add's first save.
- **Size:** route ~100 lines, component 150.
- **Settings pages:** `SettingsPage` (`offlineNotice`), `SettingsCard`, `SettingsFrame`, `SaveRow`.
- **Light pages** (sign-in, account forms, `/connect`, marketing) import `~/components/ui/plain`, not `~/components/ui` ([ui-kit](ui-kit.md)).

## Component tests

- **Project** `web:components`: Vitest browser, Chromium. `*.browser.test.tsx`; `pnpm test:components` (`--changed <base>`). Defaults (`test/setup.ts`): 420×900, Los Angeles, en-US, ticking clock 2027-06-09 12:00 (`VITE_TEST_CLOCK`); `CARETOOK_BROWSER_UNTHROTTLED=1` uncaps frames. React devtools off (`test/reactDebug.ts`).
- **CI:** nine shards, a GHCR Chromium image; `component-durations.json` (`shards.mjs refresh <run>…`); cutoffs at pace ≤ 1.35. **The ceiling** (`ceilings.json`) sums table seconds; a refresh books speed-ups (suite: `--pace <n> --change <sha>`; prune: `--changed-since <sha>`), lowers it (total + 3%); within 2% warns; over it, added seconds fail; only the user raises it.
- **A second zone:** `web:components:ny` runs files importing `test/zone.ts` on a New York device (release: all files). `test/zone.ts`: worlds build the recipient's day with `recipientTime`, viewer-zone expectations with `deviceTime`, and `inSecondZone("B-n")` is the only New York skip.
- **Primitives' tests:** `ui/primitives.browser.test.tsx`; in screens, `ui/inScreens.browser.test.tsx`.
- **The test device** (`apps/web/test/`) is the only data source. `renderWithDevice({ route: { path, module } | element, url, role, fixtures: [fx.note(…)], width, theme, frame, api })` renders real routes on an in-memory database (`storedDatabases()`: IndexedDB), offline unless `api` answers oRPC; online-only: `connected: true`/`device.connect(bool)`. `openDevice`: database; `renderInRouter`: primitives.
- **Settle:** `device.settle()` (after a write or sync) waits for live queries, held sync results, then a quiet frame and task; settles at mount (`settle: false`: first paint; `{ timeout }` caps it). After a saving click, poll the screen (settle sees the database), its added list or line too (it moves rows); read a faded color once `getAnimations()` is empty. `closeDevices` waits out a session check; cap idle waits (`requestIdleCallback` `timeout`).
- **Server-loaded and auth routes:** a `DeviceRoute` with a server `loader`/`action` takes `loaderData`, `actionResult` (value or function), else throws. `~/.server/*` resolves to throwing stubs (`apps/web/test/server/`). An `api` key starting with `/` answers that path with plain JSON.
- **Fixtures:** `fx` builders cover every synced kind. Worlds (`*World.tsx`) by routes. Helpers: `refusal(code)`, `apiCalls()`, `commands.colorScheme(...)`, `commands.media("print" | "screen" | null)`.
- **Keep files cheap** (render ~200ms): one screen, many checks; siblings, one file; `shortHold` timers; shared paths' matrix (`failedSaveFor`, roles) once, one elsewhere; reduced motion unless a slide is claimed; merging spares `quarantine.txt`'s tests. A shared control (tags, files, Undo, claims) is proved in full once; another screen proves only its wiring. CI is CPU-bound (B-2035): uncapped frames and faster clicks saved nothing, fewer mounts and clicks do.
- **No fixed copy** (B-907): find controls by role and name, other text by the code's constant or builder, `data-*` hook or state. `toHaveTextContent(str)` is exact.
- **Gotchas:**
  - Test Back by a `BackProbe` (`navigate(-1)`), not `history.back()`.
  - Where a `clientLoader` calls the `api`, or before the first rows, wait on an element: `await found(() => X()?.querySelector(…))` (`test/found.ts`: `found`, `waitUntil`, `stopsMoving`, `fixClock`, 5 s `WAIT_TIMEOUT`) first; `expect.poll` for values. `data-` hooks: `getByCss(sel, { within? })` (`test/locators.ts`), also to `fill` a field whose placeholder changes.
  - **Lint** (`scripts/eslint/plugin.mjs`) bans call timeouts, fixed sleeps and `!`; disable per line `-- <reason>`.
  - A centred `Sheet` grows ~40 ms late: fit it (`test/sheet.ts`) first.
  - A closed `<dialog>` leaves `getByRole` (assert `dialog.open`; poll `dialog[open]` after a `ConfirmDialog`). So does a menu popover: find sheets by name.
  - Click a row's text `{ force: true }` (a link covers it); `hover` needs a locator. Await a renamed button.
  - `preventScrollReset`: only `keepsScroll` (`lib/app-shell`).
  - Set a caret by `setSelectionRange`/Selection: `{Home}`/`{End}` scroll on macOS.
  - A `DeviceRoute` child on its parent's path takes an `id`.
  - Encode by `toDataURL`: `toBlob` idles ~1 s.
  - Pointer stays: `unhover` first.
  - Clipped sr-only: `relative`.
  - A patched `fetch` can be answered in the next test.
