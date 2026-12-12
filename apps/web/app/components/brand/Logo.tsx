import { BRAND } from "./name";

/** The check's outline: a tapered brush stroke, generated, on the mark's 64-unit grid. */
const CHECK =
  "M23.42,29.6 24.13,30.63 24.79,31.84 25.47,33.16 26.23,34.48 27.07,35.79 27.83,37.14 28.56,38.47 29.29,39.73 30.17,40.54 31.33,40.81 32.48,40.46 33.29,39.58 33.56,38.42 33.21,37.27 32.38,36.04 31.43,34.78 30.46,33.51 29.52,32.21 28.51,31 27.44,29.9 26.43,28.87 25.58,27.9 25.02,27.48 24.31,27.39 23.65,27.67 23.23,28.23 23.14,28.94ZM33.02,39.98 33.89,38.96 34.76,37.91 35.63,36.84 36.51,35.73 37.4,34.62 38.31,33.5 39.25,32.38 40.19,31.25 41.12,30.09 42.04,28.91 42.96,27.72 43.9,26.54 44.86,25.37 45.84,24.21 46.84,23.09 47.88,22 48.94,20.94 49.94,19.82 50.88,18.66 51.82,17.5 52.79,16.4 53.84,15.38 53.98,15.16 54,14.9 53.88,14.66 53.66,14.52 53.4,14.5 53.16,14.62 52.02,15.54 50.82,16.41 49.58,17.27 48.35,18.17 47.19,19.14 46.1,20.2 45,21.26 43.88,22.31 42.75,23.34 41.61,24.38 40.47,25.4 39.35,26.44 38.24,27.48 37.17,28.53 36.13,29.61 35.13,30.7 34.12,31.77 33.13,32.83 32.17,33.88 31.23,34.93 30.33,35.97 29.48,37.02 28.97,38.1 29.08,39.29 29.77,40.27 30.85,40.78 32.04,40.67Z";

/**
 * The draft Caretook mark (a heart with a check, in a rounded square) and
 * wordmark, drawn inline so it follows the theme's primary color. The same
 * drawing is in `public/favicon.svg` and the PNG icons; replace all of them
 * together when the brand changes.
 */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" aria-hidden="true" className={className}>
      <rect width="64" height="64" rx="14" className="fill-primary" />
      <path
        d="M32,50.37C14.24,39.27 8.69,29.28 12.02,20.96C15.35,13.19 26.45,12.08 32,20.4C37.55,12.08 48.65,13.19 51.98,20.96C55.31,29.28 49.76,39.27 32,50.37Z"
        fill="none"
        strokeWidth="4.4"
        strokeLinejoin="round"
        className="stroke-primary-content"
      />
      {/* The check, twice: first in the background color, a little wider, to cut a gap where it crosses the heart. */}
      <path
        data-knockout
        d={CHECK}
        strokeWidth="2.4"
        strokeLinejoin="round"
        className="fill-primary stroke-primary"
      />
      <path
        d={CHECK}
        strokeWidth=".6"
        strokeLinejoin="round"
        className="fill-primary-content stroke-primary-content"
      />
    </svg>
  );
}

const SIZES = {
  header: { gap: "gap-2", mark: "size-9", name: "text-xl", tagline: "-mt-px text-xs leading-none" },
  hero: {
    gap: "gap-4 sm:gap-5",
    mark: "size-16 sm:size-24",
    name: "text-5xl sm:text-7xl",
    tagline: "-mt-0.5 text-xl leading-none sm:-mt-1.5 sm:text-3xl",
  },
} as const;

/**
 * The full logo: the mark, "Caretook" in bold, and the tagline tucked just
 * under it, smaller, at the body's weight. `header` fits the 64px bars;
 * `hero` is home's h1 (the caller wraps it; the mark is hidden, so the
 * heading's name is "Caretook Care, taken."). In `header` the tagline is
 * hidden from screen readers, so the link around it is named "Caretook". With `wordHiddenBelow`, the
 * words are screen-reader text below that breakpoint (the mark stays), so a
 * link around it keeps its name on narrow screens.
 */
export function FullLogo({
  size = "header",
  wordHiddenBelow,
}: {
  size?: keyof typeof SIZES;
  wordHiddenBelow?: "sm";
}) {
  const s = SIZES[size];
  const hidden = wordHiddenBelow === "sm" ? "max-sm:sr-only" : "";
  return (
    <span className={`flex items-center ${s.gap}`} data-logo>
      <LogoMark className={`${s.mark} shrink-0`} />
      <span className={`flex flex-col ${hidden}`}>
        <span className={`${s.name} leading-none font-bold tracking-tight`} data-logo-part="name">
          {BRAND.name}
        </span>{" "}
        <span
          className={`${s.tagline} font-normal text-primary-ink`}
          aria-hidden={size === "header" ? true : undefined}
          data-logo-part="tagline"
        >
          {BRAND.tagline}
        </span>
      </span>
    </span>
  );
}
