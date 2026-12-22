import type { ReactNode } from "react";

/**
 * The logo's classes at each size, for an app's own variation on the layout
 * too: `mark` sizes the mark, `tuck` pulls the tagline up under the name.
 */
export const LOGO_SIZES = {
  header: { gap: "gap-2", mark: "size-9", name: "text-xl", tagline: "text-xs", tuck: "-mt-px" },
  /** A few steps below `header`, for a footer's logos, so they don't compete with it. */
  footer: {
    gap: "gap-1.5",
    mark: "size-7",
    name: "text-base",
    tagline: "text-[0.625rem]",
    tuck: "-mt-px",
  },
  hero: {
    gap: "gap-4 sm:gap-5",
    mark: "size-16 sm:size-24",
    name: "text-5xl sm:text-7xl",
    tagline: "text-xl sm:text-3xl",
    tuck: "-mt-0.5 sm:-mt-1.5",
  },
} as const;

export type LogoSize = keyof typeof LOGO_SIZES;

/** The logo's two lines, at any size: the name, and the tagline's look. */
export const LOGO_NAME = "leading-none font-bold tracking-tight";
export const LOGO_TAGLINE = "leading-none font-normal text-primary-ink";

export type LogoProps = {
  /** The app's mark: a function component with no hooks (its drawing in a `LogoTile`), given its size here as `className`. */
  mark: (props: { className: string }) => ReactNode;
  /** The app's name. */
  name: string;
  tagline?: string;
  size?: LogoSize;
  /** Below this breakpoint the words are screen-reader text and only the mark shows. */
  wordHiddenBelow?: "sm";
  /** Classes for the outer element. */
  className?: string;
};

/**
 * An app's full logo: its mark, its name in bold, and its tagline, if any,
 * tucked just under it, smaller, at the body's weight. `header` fits a 64px
 * bar, `footer` a small footer line, `hero` a page's `h1` (the caller wraps
 * it; the tagline is part of the heading's name). In `header` and `footer` the
 * tagline is hidden from screen readers, so a link around the logo is named by
 * the app's name alone, also with `wordHiddenBelow` on a narrow screen.
 */
export function Logo({ mark, name, tagline, size = "header", wordHiddenBelow, className = "" }: LogoProps) {
  const s = LOGO_SIZES[size];
  return (
    <span className={`flex items-center ${s.gap} ${className}`.trim()} data-logo>
      {mark({ className: `${s.mark} shrink-0` })}
      <span className={`flex flex-col ${wordHiddenBelow ? "max-sm:sr-only" : ""}`}>
        <span className={`${s.name} ${LOGO_NAME}`} data-logo-part="name">
          {name}
        </span>
        {/* The space parts the two in a heading's name. */}{" "}
        {tagline && (
          <span
            className={`${s.tagline} ${s.tuck} ${LOGO_TAGLINE}`}
            aria-hidden={size !== "hero" || undefined}
            data-logo-part="tagline"
          >
            {tagline}
          </span>
        )}
      </span>
    </span>
  );
}
