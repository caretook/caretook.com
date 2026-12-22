/** The /app header's height (px), the notch's inset aside; app.css's `--app-header-h` must agree. */
export const APP_HEADER_HEIGHT = 48;

/**
 * How much of the top of a scrolled page the /app header covers: its
 * height (`[data-app-header]`) and the notch's inset it reaches up behind (its top padding, app.css), or 0 where there's no header (a screen mounted outside the frame).
 * For code that scrolls something to the top of the screen by measurement.
 */
export const appHeaderCover = () => {
  if (typeof document === "undefined") return 0;
  const header = document.querySelector("[data-app-header]");
  if (!header) return 0;
  return APP_HEADER_HEIGHT + (parseFloat(getComputedStyle(header).paddingTop) || 0);
};
