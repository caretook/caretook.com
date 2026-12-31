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

- **Every labelled form control is a `Field`** (`kind` owns the control's classes; only `ChoiceGroup` callers style one); checkboxes and switches are `CheckField` and `ToggleField`; a card a `Card`, a list box a `List` of `ListRow`s; one of a few a `ChoiceGroup` (radios; `layout` (`scale`: a symptom's Severity, with a Clear), `size="lg"`: easy mode; `value` nullable); **every button a `Button`** (icon only: `icon` and `label`; `IconButton`: ghost `sm`); a form's end a `FormFooter`, add-a-row `AddRow`; a sheet's row below Save `FormRow`; a back link a `BackLink`, in `/app` a `PageBack` (one link: below `sm` in the header, styled there, else in place); expanders `Chevron`, `Collapse`. Not a `Button`: links, toggles that expand, `Menu` parts, tabs, chips, fields.
- **Messages:** an error or status line `Message`, a box `Notice`, a "No … yet." line `EmptyState`, a wait `Loading` (page: `PageLoading`), a `Badge`.

What each part takes and promises: [ui-kit-parts](ui-kit-parts.md).

## Page, headings and tokens (`/app` only)

- `Page`: a page's one `main` (not print, error, first sync). `width`: default (640px of content), `frame` (`lg`: 1024px: **the tabs, Profile, Search, Care periods, Lab results, items**), `wide` (settings). No page caps it; **free text on a framed page takes `TEXT_CAP`** (75ch), a Timeline row's too.
- Section pages: `PageHeader`.
- **Heading scale** (`ui/styles.ts`): `TITLE_PAGE`, `TITLE_DAY` (days, Todos' sections), `TITLE_SECTION` (sections, cards), `TITLE_SUB`.
- **Tokens:** `text-muted`, `text-faint`; text on solid `primary` is white in dark. `LINK` (`link text-primary-ink`); text and icons take `text-<tone>-ink`, never `text-<tone>`. `ui/styles.ts`: `ICON_SM`/`ICON`/`ICON_LG`, `COUNT_BADGE`, `CHOICE_BUTTON`, `CHOICE_TILE`.

## Bands

- `Page bands`: a `main[data-bands]` of `Section`s: full-width alternating, ruled bands in its column (`width`). A `Section`: `title` (`h2`), `id` (`data-section`), `anchor`, `actions`, `description`.
- **Banded:** medication, provider, care period, to-do, profile. The first band: `PageBack`, `DetailHeader`; **each part is the `Section` itself**, never wrapped, no cards. Parts shared with unbanded pages take `band`. Tests: `test/bands.ts`.
