import type { ReactNode } from "react";

/** What the ribbon says, for the logo's text: the same word in English and Spanish. */
export const DEMO_WORD = "Demo";

/** The ink of the outline, folds and letters: the same in both themes, since the band is yellow in both. */
const INK = "#1c1400";
/** The tails' duller gold, mixed toward the page so the words over the long tail read in both themes. */
const TAIL =
  "color-mix(in oklab, color-mix(in oklab, var(--color-warning) 70%, #7a2a00) 62%, var(--color-base-100))";

const LEFT_TAIL = {
  shape: "M10 44C3 43-6 46-14.5 43L-10 52L-14.5 61C-6 63 3 60 10 62Z",
  ticks: "M-1 54.5L-6 54M0 58L-3 57.8",
};
const RIGHT_TAILS = {
  short: { shape: "M54 12C60 15 66 11 73 13L68.5 21.5L73 30C66 29 60 31 54 30Z", ticks: "" },
  long: {
    shape: "M54 12C62 16 72 8 84 10C96 12 104 7 118 9L112 17.5L118 26C106 25 96 30 84 27C74 25 62 32 54 30Z",
    ticks: "M70 15.5L76.5 14M71 19.5L75 18.7",
  },
};
const FOLDS = "M-6 52.5L4 62V47ZM66 23.5L56 12V27Z";
const BAND = "M-6 29.5C18 35.5 42 17.5 66 23.5V46.5C42 40.5 18 58.5 -6 52.5Z";
/** "DEMO", drawn along the band. */
const LETTERS =
  "M1.6 34.9L1.6 49.4L5.2 49.5C8.9 49.3 10.6 46.3 10.6 41.9C10.6 37.6 8.9 34.8 5.2 35ZM24.4 32.1L16.4 33.8L16.4 48.3L24.4 46.6M16.4 41.1L22.9 39.7M30.2 45.2L30.2 30.7L36.7 38.7L43.2 27.8L43.2 42.3M54.2 26.5C57.8 26.6 59.5 29.6 59.5 33.9C59.5 38.3 57.8 41.1 54.2 41C50.6 41.2 49 38.5 49 34.1C49 29.8 50.6 26.7 54.2 26.5Z";

/** One layer on the mark's 64-unit grid, spilling over its edges; never in the way of a tap. */
function Layer({ className = "", children }: { className?: string; children: ReactNode }) {
  return (
    <svg
      viewBox="0 0 64 64"
      aria-hidden="true"
      className={`pointer-events-none absolute inset-0 size-full overflow-visible ${className}`}
    >
      <g
        transform="rotate(-3 32 32)"
        fill="none"
        stroke={INK}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {children}
      </g>
    </svg>
  );
}

function RightTail({ length, className }: { length: keyof typeof RIGHT_TAILS; className?: string }) {
  const { shape, ticks } = RIGHT_TAILS[length];
  return (
    <g className={className} data-demo-tail={length}>
      <path d={shape} fill={TAIL} />
      {ticks && <path d={ticks} strokeWidth="1.1" />}
    </g>
  );
}

/**
 * The demo build's stamp (B-2603): a tattoo-style "DEMO" ribbon tied round the
 * logo's mark, the band over it and the tails out from behind. An overlay: it
 * moves nothing and takes no taps. Only under `import.meta.env.DEMO_BUILD`, so
 * no other build holds it (`scripts/build/budget.json` forbids it).
 *
 * `words` says whether the logo's words stand beside the mark: the right tail
 * then runs on behind them (the caller isolates the whole logo, as `FullLogo`
 * does, so the tail is under the words and over the page). Below `sm` with
 * `"sm"`, and without words, the tail is short, clear of what's next to the mark.
 */
export function DemoRibbon({ words, children }: { words?: "always" | "sm"; children: ReactNode }) {
  return (
    <span className={`relative shrink-0 ${words ? "" : "isolate"}`} data-demo-ribbon="">
      <Layer className="-z-10">
        <path d={LEFT_TAIL.shape} fill={TAIL} />
        <path d={LEFT_TAIL.ticks} strokeWidth="1.1" />
        {words !== "always" && <RightTail length="short" className={words && "sm:hidden"} />}
        {words && <RightTail length="long" className={words === "sm" ? "max-sm:hidden" : undefined} />}
        <path d={FOLDS} fill={INK} />
      </Layer>
      {children}
      <Layer>
        <path d={BAND} className="fill-warning" />
        <path d={LETTERS} strokeWidth="3.6" strokeLinecap="butt" />
      </Layer>
    </span>
  );
}
