// The one map from a button's look to its daisyUI classes (pure, unit-tested).
// `Button` uses it, and so do the kit's other button-shaped controls (the chip
// style, the tool circle, `IconButton`, a `Menu`'s trigger, the date field's
// buttons), so nobody writes `btn` strings by hand.

/**
 * - `primary`: the one main action of a form or screen.
 * - `secondary` (the default): a plain secondary action (Cancel).
 * - `ghost`: a quiet action with no box until hover.
 * - `danger`: solid red, only in a confirm dialog or a form whose one job is
 *   the destructive act.
 * - `dangerQuiet`: red text on a ghost button, for a destructive action
 *   anywhere else.
 * - `warning`: solid amber, for an action on something due now (Given all).
 * - `outlined`: a toggle's off look (`OUTLINED`) on a button that isn't a
 *   toggle, so it sits among toggles looking like them (a toolbar's action);
 *   and another way to do a form's one job, under its primary (sign-in's
 *   passkey button).
 */
export type ButtonVariant =
  "primary" | "secondary" | "ghost" | "danger" | "dangerQuiet" | "warning" | "outlined";
export type ButtonSize = "lg" | "md" | "sm" | "xs";
/**
 * The box: `rounded` (the default, the theme's field radius), `pill` (fully
 * rounded ends), and for an icon-only button `square` or `round` (a circle).
 */
export type ButtonShape = "rounded" | "pill" | "square" | "round";

export type ButtonLook = {
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Full width. */
  block?: boolean;
  shape?: ButtonShape;
  /**
   * A toggle's state, which replaces the variant: on is filled (`TOGGLE_ON`),
   * off an outlined ghost. Leave it out for a button that isn't a toggle.
   */
  pressed?: boolean;
};

/**
 * A ghost button's hover, keyboard-focus and press fill: `base-300`. daisyUI's
 * own is `base-200` darkened about 7%, and `base-200` is the page, so on the
 * page it barely shows (B-1564). It sets daisyUI's `--btn-bg` rather than the
 * background, so a ghost button with its own `bg-` (a tinted chip, the current
 * nav link) keeps that fill; an `aria-disabled` one shows none (`theme.css`).
 */
export const GHOST_FILL = [
  "hover:[--btn-bg:var(--color-base-300)]",
  "focus-visible:[--btn-bg:var(--color-base-300)]",
  "active:[--btn-bg:var(--color-base-300)]",
].join(" ");

/**
 * The pressed fill, from the moment a finger lands: `base-300`, for a control
 * with a surface of its own to fill (a tab, a quiet button). A colour, not
 * movement, so it shows under reduced motion too.
 */
export const PRESS_BG = "active:bg-base-300";
/** The pressed fill laid over what's there: a link stretched over its row, a tab of the phone's tab bar. */
export const PRESS_OVER = "active:bg-base-content/10";

/**
 * The same fill for a control that isn't a `btn` (an expand toggle, a chip,
 * the Jot circle), which has no `--btn-bg`: its background on hover, keyboard
 * focus and press is `base-300`, as a ghost button's is, so every quiet
 * control shows one hover look on the page and on a card.
 */
export const GHOST_BG = ["hover:bg-base-300", "focus-visible:bg-base-300", PRESS_BG].join(" ");

/**
 * The outlined rest look (a toggle off, an unselected chip, the list tools'
 * circle): a card fill and edge in light, the quiet button fill and a visible
 * edge in dark, filled with `base-300` on hover and press.
 * Its plain `bg-` and `border-` utilities beat daisyUI's layered `.btn:hover`,
 * so the hover and press fills are named here too (B-617); `.btn`'s own
 * transition fades them (`--motion-fast`, none under reduced motion).
 */
export const OUTLINED = "border-quiet-border bg-quiet-outlined hover:bg-base-300 active:bg-base-300";

const VARIANT: Record<ButtonVariant, string> = {
  primary: "btn-primary",
  secondary: "",
  ghost: `btn-ghost ${GHOST_FILL}`,
  danger: "btn-error",
  dangerQuiet: `btn-ghost ${GHOST_FILL} text-error-ink`,
  warning: "btn-warning",
  outlined: `btn-ghost ${GHOST_FILL} ${OUTLINED}`,
};

const SIZE: Record<ButtonSize, string> = { lg: "btn-lg", md: "", sm: "btn-sm", xs: "btn-xs" };

/** The size of a leading icon beside a button's words. */
export const TEXT_ICON: Record<ButtonSize, string> = {
  lg: "size-5",
  md: "size-4",
  sm: "size-4",
  xs: "size-3.5",
};

const SHAPE: Record<ButtonShape, string> = {
  rounded: "",
  pill: "rounded-full",
  square: "btn-square",
  round: "btn-circle",
};

/** A toggle that is on, and the current chip: near-black in light, near-white in dark (`--toggle-on`, theme.css). */
export const TOGGLE_ON = "btn-neutral";
const TOGGLE_OFF = OUTLINED;

export const buttonClass = ({
  variant = "secondary",
  size = "md",
  block = false,
  shape = "rounded",
  pressed,
}: ButtonLook = {}) => {
  const tone = pressed === undefined ? variant : pressed ? "secondary" : "ghost";
  const toggle = pressed === undefined ? "" : pressed ? TOGGLE_ON : TOGGLE_OFF;
  return ["btn", VARIANT[tone], SIZE[size], block ? "btn-block" : "", SHAPE[shape], toggle]
    .filter(Boolean)
    .join(" ");
};
