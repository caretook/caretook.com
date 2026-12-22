import type { LogoProps } from "@caretook/ui/plain";

import { Logo, LOGO_NAME, LOGO_SIZES, LOGO_TAGLINE, LogoTile } from "@caretook/ui/plain";
import { DEMO_WORD, DemoRibbon } from "./DemoRibbon";
import { BRAND } from "./name";

/** The check's outline: a tapered brush stroke, on the mark's 64-unit grid (the todo tick's mark too, `TickBox`). */
export const MARK_CHECK =
  "M22 28.6C21.7 27.2 23.4 26.6 24.7 27.6Q27.8 30 30.8 34C38 25.5 48 16.8 56.5 12.7L52.9 15.4L55.3 14.1C46 21.5 39.3 31.3 33.7 39.2C32.6 40.8 30 42 28.7 40.4C26.6 37.4 25 32.9 22.5 29.6Z";

/** The heart's line, from its point, on the same grid. */
export const MARK_HEART =
  "M32 51C26 47 11 36.5 11 25.5C11 14 24.5 10 32 20C39.5 10 53 14 53 25.5C53 36.5 38 47 32 51Z";

/**
 * The draft Caretook mark (a heart with a check, in a rounded square) and
 * wordmark, drawn inline on the kit's `LogoTile` so it follows the theme's primary color. The same
 * drawing is in `public/favicon.svg` and the PNG icons, in `public/logo.svg`
 * (`FullLogo` at `header` size, light colors; `Logo.test.ts`), and in the help site's
 * (`apps/docs/`) `public/favicon.svg`, `src/assets/mark-light.svg` and
 * `src/assets/mark-dark.svg`; replace all of them together when the brand changes.
 */
export function LogoMark({ className }: { className?: string }) {
  return (
    <LogoTile className={className}>
      <path
        d={MARK_HEART}
        fill="none"
        strokeWidth="3.5"
        strokeLinejoin="round"
        className="stroke-primary-content"
      />
      {/* The check, twice: first in the background color, a little wider, to cut a gap where it crosses the heart. */}
      <path
        data-knockout
        d={MARK_CHECK}
        strokeWidth="6"
        strokeLinejoin="round"
        className="fill-primary stroke-primary"
      />
      <path
        d={MARK_CHECK}
        strokeWidth=".6"
        strokeLinejoin="round"
        className="fill-primary-content stroke-primary-content"
      />
    </LogoTile>
  );
}

/**
 * The header logo mirrored, for the demo's link back to the real site: `lead`
 * in the tagline's look above the name, then the plain mark, never with the
 * `DemoRibbon`. The text reads as one phrase ("Go back to Caretook"). `footer` is the demo footer's smaller size.
 */
export function BackLogo({ lead, size = "header" }: { lead: string; size?: "header" | "footer" }) {
  const s = LOGO_SIZES[size];
  return (
    <span className={`flex items-center ${s.gap}`}>
      {/* Tuned by eye: the short letters ("aretoo") as far below the line above as the logo's ("are, taken"). */}
      <span className="flex flex-col items-end pt-px whitespace-nowrap">
        <span className={`${s.tagline} -mb-0.75 ${LOGO_TAGLINE}`}>{lead}</span>{" "}
        <span className={`${s.name} ${LOGO_NAME}`}>{BRAND.name}</span>
      </span>
      <LogoMark className={`${s.mark} shrink-0`} />
    </span>
  );
}

/**
 * The full logo (the kit's `Logo`): the mark, "Caretook" in bold, and the tagline tucked just
 * under it. `header` fits the 64px bars, `footer` the demo footer;
 * `hero` is home's h1 (the caller wraps it; the mark is hidden, so the
 * heading's name is "Caretook Care, taken."). In `header` and `footer` the tagline is
 * hidden from screen readers, so the link around it is named "Caretook". With `wordHiddenBelow`, the
 * words are screen-reader text below that breakpoint (the mark stays), so a
 * link around it keeps its name on narrow screens. On the demo build the mark
 * wears the `DemoRibbon` and the logo's text ends in "Demo".
 */
export function FullLogo({ size, wordHiddenBelow }: Pick<LogoProps, "size" | "wordHiddenBelow">) {
  const logo = (
    <Logo
      name={BRAND.name}
      tagline={BRAND.tagline}
      size={size}
      wordHiddenBelow={wordHiddenBelow}
      mark={(className) => {
        const mark = <LogoMark className={className} />;
        return import.meta.env.DEMO_BUILD ? (
          <DemoRibbon words={wordHiddenBelow ?? "always"}>{mark}</DemoRibbon>
        ) : (
          mark
        );
      }}
    />
  );
  // `DEMO_BUILD` is a literal at build: no other build holds the ribbon or this wrapper.
  return import.meta.env.DEMO_BUILD ? (
    <span className="relative isolate block">
      {logo} <span className="sr-only">{DEMO_WORD}</span>
    </span>
  ) : (
    logo
  );
}
