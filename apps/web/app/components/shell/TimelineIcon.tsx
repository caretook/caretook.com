import type { LucideIcon, LucideProps } from "lucide-react";

import { forwardRef } from "react";

/**
 * The Timeline section's icon (B-1129, from the pass-4 design): a line with
 * three dots, each with an entry's line beside it. Drawn in `currentColor` on
 * lucide's 24-unit grid with its stroke, so it sits among the other sections'
 * lucide icons (`GROUP_SECTIONS`). Decorative (`aria-hidden`): its link names
 * it. Imported by its path, not the folder's index.
 */
export const TimelineIcon: LucideIcon = forwardRef<SVGSVGElement, LucideProps>(function TimelineIcon(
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
      <path d="M6 4v16M11.5 6H20M11.5 12H17M11.5 18H19" />
      <circle cx="6" cy="6" r="2.3" fill="currentColor" stroke="none" />
      <circle cx="6" cy="12" r="2.3" fill="currentColor" stroke="none" />
      <circle cx="6" cy="18" r="2.3" fill="currentColor" stroke="none" />
    </svg>
  );
});
