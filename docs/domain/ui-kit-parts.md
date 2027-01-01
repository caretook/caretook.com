# The UI kit's parts

What each part of the [kit](ui-kit.md) takes and promises; which one to use is there.

## Contracts

- `Button`: flat; `variant` (default `secondary`, the page's own fill: **on the page or a band, `outlined`**; `link`: `LINK` with the hit area), `size`, `shape`, `block` (`buttonClass.ts`, also under `TOOL_CIRCLE`, chips, the date field, `Menu`'s trigger); a `size` is a least height: it grows with wrapped words; `icon` (square unless shaped); `pressed` (`TOGGLE_ON`; `outlined`: its off look), `expanded`, `controls`; `busy`+`busyLabel`; `type=button`; `aria-disabled` keeps focus, its handler ignores it; `to` a router link, `href` an `<a>`. Quiet fills: `OUTLINED`, `GHOST_FILL`, `GHOST_BG` (non-`btn`s). `hitArea`: 44px.
- **Taps show at once:** `PRESS_BG`, `PRESS_OVER` (stretched links); reduced motion too. Code ahead: `PrefetchLink`, `PrefetchPage`, never React Router's.
- `Menu`'s trigger: a `buttonClass` look (`className` outer only); `scrollable`: 320px; `MenuStub` till a press mounts it; one column, ≤ 100vw−1.5rem. Nav link: `navLinkClass`. Solid `danger`: a confirm, a delete-only form, overdue Given all.
- `FormFooter` (forms only): Cancel (`{ label, to }` or `{ label, onCancel }`) then submit; right or `align="start"`; `status` slot.
- `ConfirmDialog`/`useShowModal`: `confirmVariant` `danger` (default) or `primary`; waits out an open menu; `busy`: nothing closes it; ignores a late close. `TypedConfirmDialog` (`ui/typed`, not the shell) adds `typed`: confirm waits for `matches`; `onConfirm(text)`.
- `ChoiceDialog` (≤ 3 `choices`): `ConfirmDialog`'s rules.
- `PageHeader` `icon`, `accent`: soft title chip. `add`: a `label` and `to`, `onPress` or `items`; an icon `+` last, primary (`variant: "outlined"` beside another solid button).
- `Chevron` (`open`; `closed`: `right`|`down`). `Collapse` (`open`, `id`, `axis` `block`|`inline`): closed: inert, hidden, mounted; the toggle keeps `aria-expanded`/`aria-controls`. `ScrollFade`: capped flex.
- `Sheet`: full screen below `sm`, else centred (`placement="center"`: a card under the top inset, over a keyboard); title (or `titleButton`), Close in a 44px band; `SHEET_BLEED` (44px; `inset` `narrow`: 16px under `sm`; `title`: 14px); focus in at mount, back to the opener (after a toast too). Dismissals play the exit (`useSheetExit`), the topmost holding a path change for it (not search, hash, a submission, reduced motion, `isSamePage`, its own close); a save plays it on its caller's move. `guardChanges`: a changed form asks "Discard changes?", not on save. On a phone a swipe down closes a full one as Close does (`useSheetSwipe`; not with `outsideCloses={false}`), so words Close would lose need `guardChanges`, or `data-sheet-unsaved` on a small form's draft (`data-blur-drops` too if leaving its field drops it: a pull then asks, not just puts the keyboard away); a save under way is `busy` (`aria-busy`), and a write made at once goes through `holdSheets`: both hold the swipe; a route sheet that closes once uses `useCloseLatch`; what moves under a finger there is `touch-none`.
- 🟡 **Never a modal over a sheet**, but a confirm or the tag picker. Help (`useHelp`, `HelpButton`, `HelpPanel`): unfolds in a `Sheet` (`inPlace`: Jot's), else a dialog.
- **Accents** (`accentClass`, over the `--color-hue-*` tokens, fixed for every app): nothing else names one, none is a status colour. `IconChip`: `aria-hidden` unless labelled.
- `UserAvatar`: `look` first. `AvatarStack`: initials never covered; on a ground other than base-100, set `--stack-ground` (its rings).
- `Field` gives its control `id`, `aria-invalid`, `aria-describedby`; a `warning` line (not invalid) if no error. `kind` (`input`, `select`, `textarea`): `<kind> w-full`, `<kind>-error` on error (`fieldControlClass`). Resting edge: `--color-field-border` (3:1; notes' box too).
- **Required fields pass `required`** (`Field`, `ChoiceGroup`, `CheckField`, `DateTimeField`, `DayField`, `TimeSelect`): an `aria-hidden` `*` after the label (`text-error-ink`), `aria-required`, no native `required` (`CheckField` `nativeRequired`: consent boxes). No "(optional)".
- `SliderField`: a native range of a few `steps`; `says`: its step in words, `ends`. `CheckField`, `ToggleField`: a native checkbox (toggle: `role="switch"`; `busy` while it saves, `disabled` only if it can't be used). `ChoiceGroup` (an option's look, chosen or `disabled`: `choice-option`, theme.css, the feelings' tiles' too): an `lg` row that doesn't fit stacks whole; `labelAside` (`Field` too): a control by its label.
- `IconSelect`: when tiles make a form scroll.
- `Card`: titled, a `section`.
- `List`: a `ul` box with dividers (`LIST_BOX`: for own rows). `ListRow` (`to?`, `trailing?`): with `to` one stretched link, `trailing` controls above it; for `href` or `state`, hand-write it.
- `DetailHeader`: `icon`, `tone` (`primary`, `neutral`, `muted`) or `media`; `title` the `h1` (`titleProps`; a long word puts actions under it); `badges` (`STATUS_TONE`), `details` (`detailsProps`), `editors`, `actions`: each a `data-region`, empty: nothing.
- `ChipGroup`: links a `nav` (`aria-current`), buttons a `ul` (`aria-pressed`; `wrap`).
- `ComboBox`: the caller filters; `onClose`'s `to`: the control pressed (Safari focuses none); `onCreate?` last; `opensOn` `focus` (default) or `typing`; `control`: in a `Field`.
- `TabNav`: a `nav` of links; a tab claims its path and below (`match` replaces, `current` overrides), the first `aria-current="page"`; `count` a badge; 44px; the current tab in primary ink, over a sliding underline (`label` unique per screen).
- `FormTabs`: hidden panels stay mounted, Save outside; a tab shows filled or errored (`error`, a bad field); `revealField(form, field?)` shows a field's tab (a fold opens on `REVEAL`) and focuses it (or the first `aria-invalid`).
- `Message` (`tone`): `error` `role="alert"`, else `status`; stays mounted empty.
- `Notice`: a soft alert (not daisyUI's), its words in the tone's ink, its icon and role (`role` overrides; `"none"` in a live region); `action`: `to` or `onAction`; `onDismiss`: a close button, the action under the words. `ref`: `useLostFocus(gone)`.
- `EmptyState`: an outlined action (`name`: in full; `state`); `icon`, `accent`.
- `toast({ message, … })` → id, `dismissToast(id)`: newest 3 (1 small `nudge`, alone); actions run once; 10 s, Undo 20 s (`null` stays), hover holds. Phones: room at the end (`--toast-height`).
- `Loading`: `lines?` a `Skeleton`.
- `PageLoading`: `LoadingMark` (the kit's, `brand/` gives the logo `mark`), slow at 10 s. `withParam(search, key, value)`: a list link's one changed choice.
- `Badge`: one size, soft (`badgeClass`; dark `neutral`: `--color-neutral-soft`). **Status tones** (`STATUS_TONE`): current, now `primary`; past, stopped `neutral`; overdue `danger`; due soon `warning`; done `success`.
- `SearchFilterBar`: search (`?q=`, `textFilter.ts`), Filter (the sheet), chips. It refills only when `?q=` changes; search-string changes use `useLatestSearch()`.
