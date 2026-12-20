# The UI kit (`apps/web/app/components/ui/`)

Rules, tests: [components](components.md).

## What's in it

- **Primitives** import no feature folder; **only `ui/` imports React Aria** (lint).
- `ui/tooltip`, `ui/date`, `ui/combobox`: own indexes. `DateTimeField`: the zone only when not the device's; `InlineCalendars`: one open; `onCalendarPick`: picks only. **A form's day is `ui/date`'s `DayField`** (`min`; Clear unless `required`). With either, submit asks `ui`'s `unfinishedDay(form)` first (a blank keeps the old). In a `ConfirmDialog`: `InlineCalendars`.
- **`ui/plain`**, the light entry (no React Aria): sign-in, account, `/connect`, marketing; never `ui`.
- **Append-only:** both indexes, `ui/styles.ts`, the gallery registry.
- **The gallery** `/dev/ui` (web): each primitive, both themes, a `sections/` file in `registry.ts`; a new primitive (**only a repeated pattern**) adds one.

## Which to use

- **Every labelled form control is a `Field`** (`kind` owns the control's classes; only `ChoiceGroup` callers style one); checkboxes and switches are `CheckField` and `ToggleField`; a card a `Card`, a list box a `List` of `ListRow`s; one of a few a `ChoiceGroup` (radios; a joined row, `layout`: `"grid"` two columns, `"list"` one a row, `"scale"` numbers (`trailing` last), `"five"`, `"seven"`: boxes, drawing an option's decorative `icon`, then `short`; `size="lg"`: easy mode; `value` nullable); **every button a `Button`** (icon only: `icon`, required `label`; `IconButton`: ghost `sm`); a form's end a `FormFooter`, its add-a-row button `AddRow`; a sheet's row under Save a `FormRow`; a back link a `BackLink`; an expander a `Chevron` and `Collapse`. Not a `Button`: nav, inline and row links, expand toggles, `Menu` parts, tabs, chips, form controls, avatars.
- **Messages:** an error or status line `Message`, a box `Notice`, a "No … yet." line `EmptyState`, a wait `Loading` (page: `PageLoading`), a `Badge`.

## Contracts

- `Button`: `variant` (default `secondary`), `size`, `shape`, `block` (`buttonClass.ts`); `icon` (square unless shaped); `pressed` (toggle look; `outlined`: its off look), `expanded`, `controls`; `busy`+`busyLabel` (disabled, `aria-busy`); type `button`. Dark: default, `OUTLINED` a step above the card (`--color-quiet-btn`, `--quiet-outlined`/`-border`). An `aria-disabled` one keeps focus; its handler ignores it. `to`: a router link; `href`: a plain `<a>`. `buttonClass` (pure) underlies `TOOL_CIRCLE`, chips, the date field, `Menu`'s trigger. `OUTLINED`: filled on hover and press; ghosts: `GHOST_FILL` (base-300 `--btn-bg`; an own `bg-` wins); non-`btn`s: `GHOST_BG`. `IconButton`/`Menu` `hitArea`: 44px.
- `Menu`'s trigger: a `buttonClass` look, `className` only outer classes; `scrollable`: 320px `maxHeight`; `MenuStub` till a press mounts it (`EntryMenu`); one column, ≤ 100vw−1.5rem; `Popover`'s a look or a string. Nav link: `navLinkClass`. Solid `danger`: a confirm, a delete-only form, overdue Given all.
- `FormFooter` (forms only): Cancel (`{ label, to }` or `{ label, onCancel }`) then submit (`submitLabel`, `busy`, `busyLabel`, `submitDisabled`, `danger`, `size`); right or `align="start"`; `status` slot.
- `ConfirmDialog`/`useShowModal`: `confirmVariant` `danger` (default) or `primary`; waits out an open menu; `busy`: nothing closes it; ignores a late close. `TypedConfirmDialog` (`ui/typed`, not the shell) adds `typed` (`{ label, matches, inputMode?, name? }`): confirm waits for `matches`; `onConfirm(text)`.
- `ChoiceDialog` (up to 3 `choices`, `onChoose(id)`): `ConfirmDialog`'s rules; stacked, then Cancel.
- `PageHeader` `icon`, `accent`: soft title chip. `add`: a `label` and `to`, `onPress` or `items` (`menuLabel`); a primary `sm` icon `+` after `actions`.
- `Chevron` (`open`, `closed` `right`|`down`). `Collapse` (`open`, `id`, `axis` `block`|`inline`): closed: inert, hidden, mounted; the toggle keeps `aria-expanded`/`aria-controls`. `ScrollFade`: capped flex.
- `Sheet` is full screen below `sm`, centred from it, above the tab bar (`placement="center"`: a card below the top inset, above the keyboard), on a blurred tint; title (or `titleButton`), Close in a 44px band; `SHEET_BLEED`: centred padding (44px; `inset="narrow"`: 16px below `sm`); focus: in at mount, back to the opener. Dismissals play the exit (`useSheetExit`). The topmost sheet holds a path change for the exit (not search, hash, a submission, reduced motion, `isSamePage`); a save plays it on its caller's navigation. `guardChanges`: a changed form asks "Discard changes?" on those or Back, not on save.
- 🟡 **Never a modal over a sheet**, but a confirm or the tag picker. Help (`useHelp`, `HelpButton`, `HelpPanel`): unfolds in a `Sheet` (`inPlace`: Jot's), else a dialog.
- **Accents** (`ui/accents.ts`): `ACCENTS`, `accentClass(accent | "neutral", "solid" | "soft" | "text")` over the `--color-hue-*` tokens; nothing else names one, none is a status colour. `IconChip`: `aria-hidden` unless labelled.
- `UserAvatar` `look` beats `image`; `AvatarSpace`: empty.
- `Field` gives its control `id`, `aria-invalid`, `aria-describedby`; a `warning` line (not invalid) if no error. `kind` (`input`, `select`, `textarea`): `<kind> w-full`, `<kind>-error` on error (`fieldControlClass`). Resting edge: `--color-field-border` (3:1; notes' box too).
- **Required fields pass `required`** (`Field`, `ChoiceGroup`, `CheckField`, `DateTimeField`, `DayField`, `TimeSelect`): an `aria-hidden` `*` after the label (`text-error-ink`), `aria-required`, no native `required` (`CheckField` `nativeRequired`: consent boxes). No "(optional)".
- `CheckField`, `ToggleField` (input props, `label`, `help?`, `error?`, `size="sm"`: small, one line): a native checkbox (toggle: `role="switch"`), label beside, help and error describe it; `aria-label` replaces the label. `ChoiceGroup` `help?`: under its label; `labelAside` (`Field` too): a control beside it.
- `IconSelect` (`options` `{ value, label, icon }`, `value`, `onChange`, `placeholder`): a dropdown with icons, for when tiles would make a phone's form scroll.
- `Card` (`{ id?, title?, headingId?, actions? }`): `base-100`; titled, a `section` named by its `h2` (`TITLE_SECTION`), `data-section`, `actions` by the title.
- `List` (`{ label? }`): a `ul` box with dividers (`LIST_BOX`: for own rows). `ListRow` (`{ to?, trailing? }`, `data-*` on the `li`): with `to` one stretched link, `trailing` controls above it; for `href` or `state`, hand-write it.
- `DetailHeader`: `icon`, `tone` (`primary`, `neutral`, `muted`) or `media`; `title` the `h1` (`titleProps`; wraps beside the actions); `badges` (`STATUS_TONE`), `details` (`detailsProps`), `editors`, `actions`: each a `data-region`, empty: nothing.
- `ChipGroup`: links a `nav` (`aria-current`), buttons a `ul` (`aria-pressed`; `wrap`).
- `ComboBox`: `options`, controlled `inputValue`, `onSelect`, `onCreate?` (last), `sections`; caller filters. `opensOn` `focus` (default; a pick closes) or `typing`; `reopenOn` reopens. `focusOnMount`. `control`: in a `Field`; `multiline`: textarea.
- `TabNav` (`tabLook.tsx`, with `FormTabs`) (`{ label, tabs: [{ label, to, match?, current?, icon?, count?, replace? }] }`): a `nav` of links. A tab claims its path and below (`match` replaces, `current` overrides); the first claimant gets `aria-current="page"`, pending too. `count`: a badge in the name. 44px; current: a sliding underline (`useTabBar`; `label` unique per screen).
- `FormTabs` (`{ label, tabs: [{ id, label, panel, hasContent?, error?, icon?, count? }], defaultTab? }`): hidden panels stay mounted; Essentials first, Save outside it. Tabs show filled (`hasContent`) or errored (`error`, a native `invalid` or `aria-invalid` field on its panel); `revealField(form, field?)` shows a field's tab (a fold opens on `REVEAL`), focuses it (or the first `aria-invalid`); in an effect, via `requestAnimationFrame`.
- `Message` (`{ tone, children }`): `error` `role="alert"`, else `status`; stays mounted empty.
- `Notice` (`{ tone, icon?, action? }`): a soft alert, its icon (or `icon`) and role (`role` overrides; `"none"` in a live region); `action`: `to` or `onAction`. `ref`: `useLostFocus(gone)`.
- `EmptyState`: optional action; `icon`, `accent`: circle.
- `toast({ message, action?, secondAction?, undo?, timeout?, nudge? })` → id, `dismissToast(id)`: newest 3 (1 `nudge`, small, alone); actions run once; 10 s, Undo 20 s (`null` stays), hover holds; `secondAction` ghost. Phones: room at the end (`--toast-height`).
- `Loading` (`{ label, lines? }`): a spinner; with `lines`, a `Skeleton`.
- `PageLoading` (`{ message, back?, onRetry?, startup? }`): `LoadingMark`, slow at 10 s.
- `Badge` (`{ tone, icon? }`): one size, soft (`badgeClass`; dark `neutral`: `--color-neutral-soft`); `neutral`, `primary`, `success`, `warning`, `danger`, `info`. **Status tones** (`STATUS_TONE`): current, now `primary`; past, stopped `neutral`; overdue `danger`; due soon `warning`; done `success`.
- `SearchFilterBar`: search (`?q=`, `textFilter.ts`), Filter (the sheet), chips. It refills only when `?q=` changes; search-string changes use `useLatestSearch()`.

## Page, headings and tokens (`/app` only; marketing, print, `/admin` keep theirs)

- `Page` is a page's one `main` (`max-w-2xl`; `width="wide"` `max-w-4xl`). All `/app` pages but print, error, first sync.
- **Section pages open with a `PageHeader`.**
- **Heading scale** (`ui/styles.ts`): `TITLE_PAGE`, `TITLE_DAY` (days, Todos' sections), `TITLE_SECTION` (sections, cards), `TITLE_SUB`.
- **Tokens:** `text-muted`, `text-faint` (`app.css`); text on solid `primary` is white in dark. `LINK` (`link text-primary-ink`); text and icons take `text-<tone>-ink`, never `text-<tone>`. `ui/styles.ts`: `ICON_SM`/`ICON`/`ICON_LG`, `COUNT_BADGE`, `CHOICE_BUTTON`, `CHOICE_TILE`. `no-stepper`: no arrows.

## Bands

- `Page bands` is a `main[data-bands]`, no column; every child a `Section`: a full-width band, alternating `base-200`/`base-100`, `base-300` rules between, an inner `max-w-2xl` column. A `Section`: `title` (`h2`), `id` (`data-section`), `actions`, `description`.
- **Banded:** medication, provider, care period, to-do, profile. The first band holds `BackLink` and `DetailHeader`; **each part component is the `Section` itself**, never wrapped, with its role checks and hooks. No cards in it. Parts shared with unbanded pages take `band` (`LinkedTodos`, `AllergiesRegion`). Tests read bands with `test/bands.ts`.
