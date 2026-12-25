/**
 * Jot's mark (B-2878, the "Looped j" design): the word "jot" in a hand-drawn
 * lowercase script (a looped j, an open o, a crossed t), filled solid on a
 * full-size disc. The lettering is outlines (the ink's width varies inside
 * them): no font, no stroke. It sits at 98% and turns -5° about the centre
 * (the group's transform); each letter keeps its own offset, and the o is
 * even-odd so its counter stays open. Its colours are theme tokens from
 * app.css (`--jot-disc`, `--jot-ink`: `primary`, `primary-content`), so it
 * holds in light and dark. Sized by class; decorative (`aria-hidden`): the
 * button it's on names it (`JotButton`). Its own module, imported by its
 * path, not the folder's index: the /app shell shows it, and the index brings
 * the box (B-1071).
 */
export function JotIcon({ className }: { className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 56 56"
      aria-hidden="true"
      data-jot-icon
      className={className}
    >
      <circle cx="28" cy="28" r="28" fill="var(--jot-disc)" />
      <g transform="translate(28 28) rotate(-5) scale(.98) translate(-28 -28)" fill="var(--jot-ink)">
        {/* The j's stem and loop. */}
        <path d="M17.2 22C16.8 27 16.7 41.9 11 41.6C9.1 41.5 9.2 38.5 12.8 36.7Q13.9 35.6 12.1 35.7C6.1 37.5 7.1 43.9 11.9 43.8C19.8 43.5 20.2 29.1 20.5 22.6Q19.8 19.3 17.2 22Z" />
        {/* The j's dot. */}
        <path
          transform="translate(-1.5 .8)"
          d="M19 15.2C18.5 12.8 21.8 10.8 23.1 12.8C24.3 14.7 22.5 17.1 20.5 16.8Q19.2 16.6 19 15.2Z"
        />
        {/* The o, its counter cut out. */}
        <path
          transform="translate(.3 1.1)"
          fillRule="evenodd"
          d="M30.3 20.7C25.4 19.8 20.8 25.4 20.9 30.8C21 38.9 30.2 38.4 33.9 30.2C36 25.5 34.5 21.1 30.3 20.7ZM30.1 22.6C33.6 22.6 32.1 29.5 29.1 32.5C26.5 35.1 24.5 34.5 24.8 30.7C25.1 27.5 27.7 22.6 30.1 22.6Z"
        />
        {/* The t's stem. */}
        <path
          transform="translate(41 34) rotate(-6) translate(-41 -34)"
          d="M42.3 14.7C39.9 19.5 36.1 29.2 36.6 33.6C37.2 39.1 43.3 36.9 46.2 32.4C46.9 31.3 46.2 30.7 45.4 31.4C41 35.1 39.7 34.4 40.7 30.2C41.8 25.4 44.5 19.1 45.1 15.9C45.6 13.3 43.3 12.7 42.3 14.7Z"
        />
        {/* The t's crossbar. */}
        <path d="M35.5 20.9C38.9 19.8 45.3 20.7 48.7 20.1Q49.7 20.7 48.6 21.5C44.5 23 39.1 22 36.3 23.4Q34.3 23.4 35.5 20.9Z" />
      </g>
    </svg>
  );
}

/** How many lines wait in Jot, on the corner of a button that opens it: none shows nothing, past nine "9+". */
export function JotCount({ count }: { count: number }) {
  if (count <= 0) return null;
  return (
    <span
      aria-hidden="true"
      className="bg-warning text-warning-content pointer-events-none absolute -top-1 -right-1 flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-xs font-bold tabular-nums"
      data-jot-waiting=""
    >
      {count > 9 ? "9+" : count}
    </span>
  );
}
