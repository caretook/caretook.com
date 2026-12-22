import type { ReactNode } from "react";

/**
 * An app's mark: a rounded square in the theme's `primary`, with the app's own
 * drawing on it as `children` (SVG shapes on a 64-unit grid, painted in
 * `fill-primary-content` or `stroke-primary-content`). `className` sets its
 * size (`size-9`). Decorative: the name beside it, or the status under it,
 * says what it is.
 */
export function LogoTile({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <svg viewBox="0 0 64 64" aria-hidden="true" className={className}>
      <rect width="64" height="64" rx="14" className="fill-primary" />
      {children}
    </svg>
  );
}
