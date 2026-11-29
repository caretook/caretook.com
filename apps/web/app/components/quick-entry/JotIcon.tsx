import type { LucideIcon, LucideProps } from "lucide-react";

import { forwardRef } from "react";

/**
 * Jot's mark: a slanted pen above a wavy line, drawn in `currentColor` on
 * lucide's 24-unit grid with its stroke, so it sits beside lucide icons and
 * goes wherever one does (`IconButton`'s `icon`). Sized by class; decorative
 * (`aria-hidden`): the button it's on names it. Its own module, imported by
 * its path, not the folder's index: the /app shell shows it, and the index
 * brings the box (B-1071).
 */
export const JotIcon: LucideIcon = forwardRef<SVGSVGElement, LucideProps>(function JotIcon(
  { className, strokeWidth = 2, ...rest },
  ref,
) {
  return (
    <svg
      ref={ref}
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
      {...rest}
    >
      {/* The pen: its barrel, slanted up to the right, a band near the top, and the nib. */}
      <path d="M17.5 2.5 20.5 5.5 11 15 7 16 8 12Z" />
      <path d="M15 5 18 8" />
      {/* The wave it writes. */}
      <path d="M3 20.5c1.5-1.4 3-1.4 4.5 0s3 1.4 4.5 0 3-1.4 4.5 0 3 1.4 4.5 0" />
    </svg>
  );
});
