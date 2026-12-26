// Class strings the primitives share, so menus, popovers and sheets look alike.
// Internal to ui/: callers never pass class strings.

import { buttonClass, OUTLINED, TOGGLE_ON } from "./buttonClass";

/** A floating surface: menus and popovers (exported for quick entry's matching names). */
export const SURFACE = "rounded-box border-base-300 bg-base-100 border shadow-lg";

/** A field's label, and its help, error and warning lines (daisyUI `fieldset`). */
export const FIELD_LABEL = "fieldset-legend";
export const FIELD_HELP = "label text-muted text-xs whitespace-normal";
export const FIELD_ERROR = "text-error-ink text-sm";
export const FIELD_WARNING = "text-warning-ink text-sm";

/** A chip: a small rounded button or link; the current one is filled. */
export const chipClass = (current: boolean) =>
  `${buttonClass({ variant: current ? "secondary" : "ghost", size: "sm" })} rounded-full px-3 ${current ? TOGGLE_ON : OUTLINED}`;

/**
 * The list tools' one control shape: an outlined, icon-only circle (the
 * timeline's magnifier, Filter and View options; every list's Filter).
 * `CIRCLE` is the shape for an `IconButton` (which adds the `btn` part);
 * `TOOL_CIRCLE` the whole of it, for a control that isn't one (a menu's trigger).
 * Outlined at rest, filled on hover and press (`OUTLINED`, B-617).
 */
export const CIRCLE = `${OUTLINED} shrink-0 rounded-full`;
export const TOOL_CIRCLE = `${buttonClass({ variant: "ghost", size: "sm", shape: "square" })} ${CIRCLE}`;

/**
 * A 44×44px hit area around a smaller button without growing its look: a
 * transparent `::before`, centred, at least the button's own size. The /app
 * header's controls use it (`IconButton` and `Menu` `hitArea`), where a 32px
 * button keeps the header's height and fit. Neighbours need about 6px of room
 * each side so the areas don't overlap.
 */
export const HIT_AREA =
  "relative before:absolute before:top-1/2 before:left-1/2 before:size-full before:min-h-11 before:min-w-11 before:-translate-x-1/2 before:-translate-y-1/2";

// The heading scale for /app (marketing, print and /admin keep
// their own), the one inline link style and the three icon sizes.
/** A page's title (the `h1`). */
export const TITLE_PAGE = "text-xl font-semibold";
/** A section's or card's title. */
export const TITLE_SECTION = "text-base font-semibold";
/** A day's heading (Timeline, Planner, Medications) and the Todos tab's section headings. */
export const TITLE_DAY = "text-lg font-semibold";
/** Readable lines on wide screens: free text (a note, a title, a snippet) stops at `--text-cap` (theme.css), about 75 characters. */
export const TEXT_CAP = "max-w-(--text-cap)";
/** A sub-heading inside a section. */
export const TITLE_SUB = "text-sm font-semibold";
/** The one inline link style (primary, lifted in dark to keep 4.5:1; underlined, never a button); it fades while pressed. */
export const LINK = "link text-primary-ink active:opacity-60";
export const ICON_SM = "size-3.5";
export const ICON = "size-4";
export const ICON_LG = "size-5";
// The count on a filter button, at its corner.
export const COUNT_BADGE = "badge badge-neutral badge-xs absolute -top-1 -right-1 min-w-4 px-1 font-semibold";
// A native radio that looks like a button, joined in a row
// (`ChoiceGroup`), and a radio's label as a tall tile (the feelings scale):
// outlined until chosen, then filled like any chosen option (only an unchecked
// tile is `btn-outline`, whose transparent fill would win over the primary one).
export const CHOICE_BUTTON = `join-item ${buttonClass({ size: "sm" })}`;
export const CHOICE_TILE = `${buttonClass()} not-has-checked:btn-outline has-checked:btn-primary has-focus-visible:outline-2 has-focus-visible:outline-offset-2`;
// A link in a navigation bar, which is not a `Button` (the header's sections).
// The current one takes the nav tint (`--nav-current-*`, theme.css; B-1129).
export const navLinkClass = (current: boolean) =>
  `${buttonClass({ variant: "ghost", size: "sm" })} gap-1.5 ${
    current
      ? "bg-(--nav-current-fill) font-semibold text-(--nav-current-ink) hover:bg-(--nav-current-fill) forced-colors:border-[Highlight]"
      : "font-medium"
  }`.trim();

/**
 * A panel that spans past its centred `Sheet`'s side padding, to an even 8px
 * from the sheet's edges. Outside one it keeps its container's width.
 */
export const SHEET_BLEED = "mx-[calc(0.5rem-var(--sheet-inset,0.5rem))]";
