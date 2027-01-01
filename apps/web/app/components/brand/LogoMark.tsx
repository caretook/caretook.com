// Apart from the logo with its words (`Logo.tsx`): every page's first load holds the mark (the start-up screen's),
// and the words come with the pages that show them.
import { LogoTile } from "@caretook/ui/plain";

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
