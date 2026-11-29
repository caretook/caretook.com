/**
 * Jot's mark (B-1129, from the pass-4 design): a white pen writing a pale
 * squiggle on a solid disc, filling its box. Its colours are theme tokens
 * from app.css (`--jot-disc`, `--jot-squiggle`, `--jot-pen`: `primary`, a
 * pale `primary`, `primary-content`), so it holds in light and dark. Sized by
 * class; decorative (`aria-hidden`): the button it's on names it (`JotButton`).
 * Its own module, imported by its path, not the folder's index: the /app
 * shell shows it, and the index brings the box (B-1071).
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
      {/* The squiggle it writes. */}
      <path
        d="M23.2 31.8C19.5 35.5 17 39.3 20 40C23 40.7 24 36.5 27 36.5C30 36.5 30 40.5 33 40.5C36 40.5 36.5 37 40.5 37"
        fill="none"
        stroke="var(--jot-squiggle)"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* The pen: its barrel and nib, slanted down to the left. */}
      <g transform="translate(31 24) rotate(45)" fill="var(--jot-pen)" stroke="var(--jot-pen)">
        <path d="M-3.5 -11a2 2 0 0 1 2-2h3a2 2 0 0 1 2 2V2.5h-7Z" stroke="none" />
        <path d="M-3.5 4.5h7L0 11.5Z" strokeWidth="1" strokeLinejoin="round" />
      </g>
    </svg>
  );
}
