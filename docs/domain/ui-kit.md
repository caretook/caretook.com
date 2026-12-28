# The UI kit (`packages/ui`, through `apps/web/app/components/ui/`)

Rules, tests: [components](components.md).

## What's in it

- **`@caretook/ui`** (`packages/ui`): primitives, `./test`, `./gallery`; no app import (`boundary.test.ts`). **Screens import `~/components/ui`**: the kit and the app's parts (avatars, filters, `TimeSelect`, …).
- **Words:** `KitWords`, error text, date `locale` from `KitProvider` (English: `kitWords.ts`); `AppKit` (root, `test/device.tsx`) passes `useSettings`, a hook each part calls where it renders (a page's language); no React Aria.
- **Theme:** an app's CSS: `tailwindcss`, `@caretook/ui/theme.css`, then its own colour, unlayered on `:root, [data-theme]`, each a `light-dark()`: `--color-primary`, `--color-primary-content`, `--primary-ink` (not `--color-primary-ink`). Dark surfaces mix from it. `--focus-ring?`: the keyboard ring's.
- **Extending a part, from outside:** theme tokens; `className` (its outer element; a dialog's, sheet's, popover's or hint's panel; `!` to beat the kit's class); passed-through props; the exported classes and pieces (`buttonClass`, `fieldControl`, `PopoverPanel`); else the app's own wrapper. An extension never drops a label or role. A new kit option: only once two places need it.
- **Logo:** `LogoTile` holds an app's drawing (64-unit grid), `Logo` its `mark`, `name`, `tagline?`; ours: `brand/`. The favicon is each app's file.
- **`./types`** (`kitTypes.ts`, pure): avatar and tag ids, `highlightParts`. `@caretook/data` reads it: a new id needs a migration.
- **Versions:** `packages/ui/package.json`'s `version`, raised for another app; on a released `main` commit `pnpm ui:tag --push` tags `ui-v<version>`. Another app: `"@caretook/ui": "github:caretook/caretook.com#ui-v<version>&path:packages/ui"`, the same peer pins, `ssr.noExternal: ["@caretook/ui"]`.
- **Primitives** import no feature folder; **only the kit and `ui/` import React Aria** (lint).
- `ui/tooltip`, `ui/date`, `ui/combobox`, `ui/typed`: own entries. `DateTimeField`: a zone if not the device's; `InlineCalendars`: one open. **A form's day is `ui/date`'s `DayField`** (`min`; Clear unless `required`). With either, submit asks `ui`'s `unfinishedDay(form)` first (a blank keeps the old). In a `ConfirmDialog`: `InlineCalendars`.
- **`ui/plain`**, the light entry (no React Aria): sign-in, account, `/connect`, marketing; never `ui`.
- **Append-only:** the indexes, `styles.ts`, the gallery registry.
- **The gallery**: `/dev/ui` (web).

## Which to use

- **Every labelled form control is a `Field`** (`kind` owns the control's classes; only `ChoiceGroup` callers style one); checkboxes and switches are `CheckField` and `ToggleField`; a card a `Card`, a list box a `List` of `ListRow`s; one of a few a `ChoiceGroup` (radios; `layout`, `size="lg"`: easy mode; `value` nullable); **every button a `Button`** (icon only: `icon` and `label`; `IconButton`: ghost `sm`); a form's end a `FormFooter`, add-a-row `AddRow`; a sheet's row below Save `FormRow`; a back link a `BackLink`; expanders `Chevron`, `Collapse`. Not a `Button`: links, toggles that expand, `Menu` parts, tabs, chips, fields.
- **Messages:** an error or status line `Message`, a box `Notice`, a "No … yet." line `EmptyState`, a wait `Loading` (page: `PageLoading`), a `Badge`.

## Contracts

- `Button`: `variant` (default `secondary`, the page's own fill: **on the page or a band, `outlined`**; `link`: `LINK` with the hit area), `size`, `shape`, `block` (`buttonClass.ts`, also under `TOOL_CIRCLE`, chips, the date field, `Menu`'s trigger); `icon` (square unless shaped); `pressed` (`TOGGLE_ON`; `outlined`: its off look), `expanded`, `controls`; `busy`+`busyLabel`; `type=button`; `aria-disabled` keeps focus, its handler ignores it; `to` a router link, `href` an `<a>`. Quiet fills: `OUTLINED`, `GHOST_FILL`, `GHOST_BG` (non-`btn`s). `hitArea`: 44px.
- **Taps show at once:** `PRESS_BG`, `PRESS_OVER` (stretched links); reduced motion too. Code ahead: `PrefetchLink`, `PrefetchPage`, never React Router's.
- `Menu`'s trigger: a `buttonClass` look (`className` outer only); `scrollable`: 320px; `MenuStub` till a press mounts it; one column, ≤ 100vw−1.5rem. Nav link: `navLinkClass`. Solid `danger`: a confirm, a delete-only form, overdue Given all.
- `FormFooter` (forms only): Cancel (`{ label, to }` or `{ label, onCancel }`) then submit; right or `align="start"`; `status` slot.
- `ConfirmDialog`/`useShowModal`: `confirmVariant` `danger` (default) or `primary`; waits out an open menu; `busy`: nothing closes it; ignores a late close. `TypedConfirmDialog` (`ui/typed`, not the shell) adds `typed`: confirm waits for `matches`; `onConfirm(text)`.
- `ChoiceDialog` (≤ 3 `choices`): `ConfirmDialog`'s rules.
- `PageHeader` `icon`, `accent`: soft title chip. `add`: a `label` and `to`, `onPress` or `items`; a primary icon `+` last.
- `Chevron` (`open`; `closed`: `right`|`down`). `Collapse` (`open`, `id`, `axis` `block`|`inline`): closed: inert, hidden, mounted; the toggle keeps `aria-expanded`/`aria-controls`. `ScrollFade`: capped flex.
- `Sheet`: full screen below `sm`, else centred (`placement="center"`: a card under the top inset, over a keyboard); title (or `titleButton`), Close in a 44px band; `SHEET_BLEED` (44px; `inset` `narrow`: 16px under `sm`; `title`: 14px); focus in at mount, back to the opener (after a toast too). Dismissals play the exit (`useSheetExit`), the topmost holding a path change for it (not search, hash, a submission, reduced motion, `isSamePage`, its own close); a save plays it on its caller's move. `guardChanges`: a changed form asks "Discard changes?", not on save.
- 🟡 **Never a modal over a sheet**, but a confirm or the tag picker. Help (`useHelp`, `HelpButton`, `HelpPanel`): unfolds in a `Sheet` (`inPlace`: Jot's), else a dialog.
- **Accents** (`accentClass`, over the `--color-hue-*` tokens, fixed for every app): nothing else names one, none is a status colour. `IconChip`: `aria-hidden` unless labelled.
- `UserAvatar`: `look` first.
- `Field` gives its control `id`, `aria-invalid`, `aria-describedby`; a `warning` line (not invalid) if no error. `kind` (`input`, `select`, `textarea`): `<kind> w-full`, `<kind>-error` on error (`fieldControlClass`). Resting edge: `--color-field-border` (3:1; notes' box too).
- **Required fields pass `required`** (`Field`, `ChoiceGroup`, `CheckField`, `DateTimeField`, `DayField`, `TimeSelect`): an `aria-hidden` `*` after the label (`text-error-ink`), `aria-required`, no native `required` (`CheckField` `nativeRequired`: consent boxes). No "(optional)".
- `CheckField`, `ToggleField`: a native checkbox (toggle: `role="switch"`). `ChoiceGroup` `help?` under its label; `labelAside` (`Field` too): a control beside it.
- `IconSelect`: when tiles make a form scroll.
- `Card`: titled, a `section`.
- `List`: a `ul` box with dividers (`LIST_BOX`: for own rows). `ListRow` (`to?`, `trailing?`): with `to` one stretched link, `trailing` controls above it; for `href` or `state`, hand-write it.
- `DetailHeader`: `icon`, `tone` (`primary`, `neutral`, `muted`) or `media`; `title` the `h1` (`titleProps`; a long word puts actions under it); `badges` (`STATUS_TONE`), `details` (`detailsProps`), `editors`, `actions`: each a `data-region`, empty: nothing.
- `ChipGroup`: links a `nav` (`aria-current`), buttons a `ul` (`aria-pressed`; `wrap`).
- `ComboBox`: the caller filters; `onCreate?` last; `opensOn` `focus` (default) or `typing`; `control`: in a `Field`. In a native `<dialog>` its list opens inside it, as `Menu`'s does.
- `TabNav`: a `nav` of links; a tab claims its path and below (`match` replaces, `current` overrides), the first `aria-current="page"`; `count` a badge; 44px; a sliding underline (`label` unique per screen).
- `FormTabs`: hidden panels stay mounted, Save outside; a tab shows filled or errored (`error`, a bad field); `revealField(form, field?)` shows a field's tab (a fold opens on `REVEAL`) and focuses it (or the first `aria-invalid`).
- `Message` (`tone`): `error` `role="alert"`, else `status`; stays mounted empty.
- `Notice`: a soft alert (not daisyUI's), its icon and role (`role` overrides; `"none"` in a live region); `action`: `to` or `onAction`. `ref`: `useLostFocus(gone)`.
- `EmptyState`: an outlined action (`name`: in full; `state`); `icon`, `accent`.
- `toast({ message, … })` → id, `dismissToast(id)`: newest 3 (1 small `nudge`, alone); actions run once; 10 s, Undo 20 s (`null` stays), hover holds. Phones: room at the end (`--toast-height`).
- `Loading`: `lines?` a `Skeleton`.
- `PageLoading`: `LoadingMark` (the kit's, `brand/` gives the logo `mark`), slow at 10 s. `withParam(search, key, value)`: a list link's one changed choice.
- `Badge`: one size, soft (`badgeClass`; dark `neutral`: `--color-neutral-soft`). **Status tones** (`STATUS_TONE`): current, now `primary`; past, stopped `neutral`; overdue `danger`; due soon `warning`; done `success`.
- `SearchFilterBar`: search (`?q=`, `textFilter.ts`), Filter (the sheet), chips. It refills only when `?q=` changes; search-string changes use `useLatestSearch()`.

## Page, headings and tokens (`/app` only)

- `Page`: a page's one `main` (not print, error, first sync). `width`: default (640px of content), `frame` (`lg`: 1024px: **the tabs, Profile, Search, Care periods, Lab results, items**), `wide` (settings). No page caps it; **free text on a framed page takes `TEXT_CAP`** (75ch).
- Section pages: `PageHeader`.
- **Heading scale** (`ui/styles.ts`): `TITLE_PAGE`, `TITLE_DAY` (days, Todos' sections), `TITLE_SECTION` (sections, cards), `TITLE_SUB`.
- **Tokens:** `text-muted`, `text-faint`; text on solid `primary` is white in dark. `LINK` (`link text-primary-ink`); text and icons take `text-<tone>-ink`, never `text-<tone>`. `ui/styles.ts`: `ICON_SM`/`ICON`/`ICON_LG`, `COUNT_BADGE`, `CHOICE_BUTTON`, `CHOICE_TILE`.

## Bands

- `Page bands`: a `main[data-bands]` of `Section`s: full-width alternating, ruled bands in its column (`width`). A `Section`: `title` (`h2`), `id` (`data-section`), `anchor`, `actions`, `description`.
- **Banded:** medication, provider, care period, to-do, profile. The first band: `BackLink`, `DetailHeader`; **each part is the `Section` itself**, never wrapped, no cards. Parts shared with unbanded pages take `band`. Tests: `test/bands.ts`.
