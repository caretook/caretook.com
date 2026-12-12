# The UI kit (`apps/web/app/components/ui/`)

Rules, tests: [components](components.md).

## What's in it

- **Primitives** import no feature folder; **only `ui/` imports React Aria** (lint).
- `ui/tooltip/`, `ui/date/`: own indexes. `DateTimeField`: hour arrows cross AM/PM; `InlineCalendars`: one inline calendar at once; `onCalendarPick` fires on a pick only.
- **`ui/plain`**, the light entry (no React Aria): sign-in, account, `/connect` and marketing import it, never `ui`.
- **Append-only:** both indexes, `ui/styles.ts`, the gallery registry.
- **The gallery** `/dev/ui` (`routes/dev/ui/`, web only): each primitive in both themes, a `sections/` file each in `registry.ts`. A new primitive (**only a repeated pattern**) adds one.

## Which to use

- **Every labelled form control is a `Field`** (`kind` owns the control's classes; only `ChoiceGroup` callers style one); checkboxes and switches are `CheckField` and `ToggleField`; a card a `Card`, a list box a `List` of `ListRow`s; every one-of-a-few choice a `ChoiceGroup` (native radios in a named `radiogroup`, a joined row, or `layout="grid"` two columns; `value` may be null); **every button a `Button`** (icon only: `icon` and required `label`, name and tooltip; `IconButton`: ghost `sm`); a form's Cancel and submit a `FormFooter`; a back link a `BackLink`; two or three answers a `ChoiceDialog`; an expander a `Chevron` and `Collapse`. Not a `Button`: nav bars, inline links, site header/footer, expand toggles, `Menu` triggers, tabs, chips, row links, menu items, form controls, avatars.
- **Messages:** an inline error or status line `Message`, a box `Notice`, a "No … yet." line `EmptyState`, a wait `Loading` (full page: `PageLoading`), a `Badge`.

## Contracts

- `Button`: `variant` (default `secondary`), `size`, `shape`, `block` (`buttonClass.ts`); `icon` (square unless shaped); `pressed` (toggle look; `outlined`: its off look), `expanded`, `controls`; `busy`+`busyLabel` (disabled, `aria-busy`); type `button`. An `aria-disabled` `<button>` keeps focus, no hover look; its handler ignores it. `to`: a router link (its props); `href`: a plain `<a>`. `buttonClass` (pure) underlies `TOOL_CIRCLE`, chips, the date field, `Menu`'s trigger. `OUTLINED`: filled on hover and press; ghosts: `GHOST_FILL` (base-300 `--btn-bg`; an own `bg-` wins); non-`btn`s: `GHOST_BG`. `IconButton`/`Menu` `hitArea`: 44px `HIT_AREA` (header, `Sheet` Close, rows' ⋯).
- `Menu`'s trigger is a `buttonClass` look, `className` only outer classes; `scrollable`: 320px `maxHeight`; `Popover`'s a look or a string. Nav link: `navLinkClass`. Solid `danger` only in a confirm, a delete-only form, or overdue Given all.
- `FormFooter` (forms only): Cancel (`{ label, to }` or `{ label, onCancel }`) then submit `Button` (`submitLabel`, `busy`, `busyLabel`, `submitDisabled`, `danger`, `size`); right-aligned or `align="start"`; `status` slot.
- `ConfirmDialog`/`useShowModal`: `confirmVariant` `danger` (default) or `primary`; waits out an open menu; `busy` (running): nothing closes it (`closedby`); `onClose` drops the late close event of its own `close()` when asked again at once (`ownClose()`, B-2001). `TypedConfirmDialog` (`ui/typed`, never in the shell) adds `typed` (`{ label, matches, inputMode?, name? }`): confirm waits for `matches`; `onConfirm(text)`.
- `ChoiceDialog` (`title`, `message`, up to 3 `choices` `{ id, label, tone }`, `onChoose(id)`): `ConfirmDialog`'s rules; stacked, then Cancel.
- `PageHeader` `icon`, `accent`: soft title chip. `add`: a `label` and `to`, `onPress` or `items` (`menuLabel`); a primary `sm` icon-only `+`, last, after `actions`.
- `Chevron` (`open`, `closed` `right`|`down`). `Collapse` (`open`, `id`, `axis` `block`|`inline`): closed is inert, hidden, mounted; the toggle keeps `aria-expanded`/`aria-controls`.
- `ScrollFade` (a capped `flex flex-col` box).
- `Sheet` is full screen below `sm`, centred from it, above the tab bar (`placement="center"`: a card below the top inset, above the keyboard), on a blurred `primary` tint (`--sheet-scrim`); title (or `titleButton`) and Close in a 44px top band; `SHEET_BLEED` passes a centred one's padding; focus enters at mount, returns to its opener. Dismissals play the exit (`useSheetExit`). The topmost sheet holds a path change for the exit (not search, hash, a submission, reduced motion, `isSamePage`); a save plays it on its caller's navigation. `guardChanges`: a changed form asks "Discard changes?" on those or Back, not a save.
- **Accents** (`ui/accents.ts`): `ACCENTS`, `accentClass(accent | "neutral", "solid" | "soft" | "text")` over the `--color-hue-*` tokens; nothing else names one, none is a status colour. `IconChip` is `aria-hidden` unless labelled.
- `UserAvatar` `look` beats `image`.
- `Field` gives its control `id`, `aria-invalid`, `aria-describedby`; a `warning` line (not invalid) if no error. `kind` (`input`, `select`, `textarea`): `<kind> w-full`, `<kind>-error` on error (`fieldControlClass`).
- **Required fields pass `required`** (`Field`, `ChoiceGroup`, `CheckField`, `DateTimeField`, `TimeSelect`): an `aria-hidden` `*` after the label (`text-error-ink`), `aria-required`, not native `required` (`CheckField` `nativeRequired`: consent boxes). No "(optional)" help.
- `CheckField`, `ToggleField` (input props, `label`, `help?`, `error?`): a native checkbox (toggle: `role="switch"`), label beside it, help and error describing it; `aria-label` replaces the label.
- `Card` (`{ id?, title?, headingId?, actions? }`): `base-100`; titled, a `section` named by its `h2` (`TITLE_SECTION`), `data-section`, `actions` by the title.
- `List` (`{ label? }`): a `ul` box with dividers. `ListRow` (`{ to?, trailing? }`, `data-*` on the `li`): with `to` one stretched link, `trailing` controls above it; for `href` or `state`, hand-write it.
- `DetailHeader`: `icon`, `tone` (`primary`, `neutral`, `muted`) or `media`; `title` the `h1` (`titleProps`; `min-w-0`, wraps beside the actions, which are Edit and a ⋯); `badges` (`STATUS_TONE`), `details` (`detailsProps`), `editors`, `actions`: each a `data-region`, empty: nothing.
- `ChipGroup`: links a `nav` (`aria-current`), buttons a `ul` (`aria-pressed`; `wrap`).
- `ComboBox`: `options`, a controlled `inputValue`, `onSelect`, `onCreate?` (last), `sections`; the caller filters. `opensOn` `focus` (default; a pick closes it) or `typing`; `reopenOn` reopens it. `focusOnMount` (read once) opens it a frame late. `control`: in a `Field`. Its list caps by `maxHeight`.
- `TabNav` (`tabLook.tsx`, with `FormTabs`) (`{ label, tabs: [{ label, to, match?, current?, icon?, count?, replace? }] }`): a `nav` of links. A tab claims its path and below (`match` replaces that, `current` overrides both); the first claimant gets `aria-current="page"`, pending too. `count`: a badge in the name. Footer nav look: 48px, current tab's pill (`[data-tab-pill]`, 4px in) sliding there (`useTabBar`; `label` unique per screen); text black, white in dark; `accent` tints the pill and counts. Equal on phones, `sm:w-fit`.
- `FormTabs` (`{ label, tabs: [{ id, label, panel, hasContent?, error?, icon?, count? }], defaultTab? }`): hidden panels stay mounted (keep values, submit); Essentials first, Save outside it. Tabs show filled (`hasContent`) or errored (`error`, a native `invalid` field or any `aria-invalid` field on its panel); `revealField(form, field?)` shows a field's tab, focuses it (no field: the first `aria-invalid`); from a `useEffect` wrap it in `requestAnimationFrame` (its `flushSync` is ignored there). Long forms only.
- `Message` (`{ tone, children }`): `error` `role="alert"`, others `status`; empty, it stays mounted.
- `Notice` (`{ tone, icon?, action? }`): a soft alert, the tone's icon (or `icon`) and role (`role` overrides; `"none"` in a live region); `action`: `to` or `onAction`. `ref` from `useLostFocus(gone)`: lost focus goes there.
- `EmptyState`: optional action; `icon`, `accent`: soft circle.
- `toast({ message, action?, secondAction?, undo?, timeout?, nudge? })` → id, `dismissToast(id)`: newest 3 show (1 `nudge`); actions run once; 10 s, Undo 20 s (`null` stays), hover holds all; `secondAction` ghost. Phones: room at the page's or sheet's end (`--toast-height`, the stack's).
- `Loading` (`{ label, lines? }`): a spinner, or with `lines` a `Skeleton` (`aria-hidden`, `data-skeleton`).
- `PageLoading` (`{ message, back? }`): `LoadingMark`, Go back, a slow prompt at 10 s.
- `Badge` (`{ tone, icon? }`): one size, soft (`badgeClass`); `neutral`, `primary`, `success`, `warning`, `danger`, `info`. **Status tones** (`STATUS_TONE`): current, now `primary`; past, stopped `neutral`; overdue `danger`; due soon `warning`; done `success`.
- `SearchFilterBar`: search (`?q=`, `textFilter.ts`), Filter (the sheet), chips. It refills only when `?q=` changes; a search-string change is made over `useLatestSearch()` (pending first). `Highlight` (`MARK_CLASS`).

## Page, headings and tokens (`/app` only; marketing, print, `/admin` keep theirs)

- `Page` is a page's one `main` (`max-w-2xl`; `width="wide"` `max-w-4xl`), passes `data-*`, `id`, `className`. Every `/app` page but print, error screen, first sync.
- **Every section page starts with a `PageHeader`** (the `h1`).
- **Heading scale** (`ui/styles.ts`): `TITLE_PAGE`, `TITLE_SECTION` (sections, cards), `TITLE_SUB`.
- **Tokens:** `text-muted` (70%), `text-faint` (62%) in `app.css`; text on solid `primary` is white in dark. `LINK` (`link text-primary-ink`); text and icons take `text-<tone>-ink`, never `text-<tone>`. `ui/styles.ts`: `ICON_SM`/`ICON`/`ICON_LG` (`size-3.5`, `4`, `5`), `COUNT_BADGE`, `CHOICE_BUTTON`, `CHOICE_TILE`.

## Bands

- `Page bands` is a `main[data-bands]` with no column; every child is a `Section`: a full-width band, alternating `base-200`/`base-100` (CSS), a `base-300` rule above all but the first, `py-6`, an inner `max-w-2xl px-4` column. A `Section` takes `title` (an `h2`: a named `section`), `id` (`data-section`), `actions`, `description`, `aria-label`.
- **Banded pages:** medication, provider, care period, to-do, profile. The first band holds the `BackLink` and the `DetailHeader`; **each part component is the `Section` itself**, never wrapped, with its role checks and hooks. No cards in a band. Parts shared with unbanded pages take `band` (`LinkedTodos`, `AllergiesRegion`). Tests read bands with `test/bands.ts`.
