/**
 * The /app header's sizes (px; `routes/app/layout/route.tsx`, and app.css's
 * `--app-header-h`, which must agree): `full` at the top of the page,
 * `compact` once the page has scrolled past `compactPast`.
 */
export const APP_HEADER = { full: 64, compact: 48, compactPast: 8 } as const;

/**
 * How much of the top of a scrolled page the /app header covers: its compact
 * height (`[data-app-header]`; `data-compact` while compact), or 0 where there's no header (a screen mounted outside the frame).
 * For code that scrolls something to the top of the screen by measurement.
 */
export const appHeaderCover = () =>
  typeof document !== "undefined" && document.querySelector("[data-app-header]") ? APP_HEADER.compact : 0;
