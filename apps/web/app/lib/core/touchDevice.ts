/** The parts of `navigator` the rule reads (so tests pass plain objects). */
export type TouchNav = Pick<Navigator, "userAgent"> & Partial<Pick<Navigator, "maxTouchPoints">>;

/** `(pointer: coarse)` on this device; false where it can't be asked. */
export function hasCoarsePointer(): boolean {
  try {
    return typeof window !== "undefined" && window.matchMedia("(pointer: coarse)").matches;
  } catch {
    return false;
  }
}

/**
 * Is this a phone or a tablet: a coarse pointer (a touch screen is the main
 * input) on an iOS or Android user agent? An iPad in desktop mode says
 * "Macintosh", so a Mac with more than one touch point counts as an iPad. A
 * touch Windows laptop, and any desktop, don't.
 */
export function isPhoneOrTablet(nav: TouchNav, coarsePointer = hasCoarsePointer()): boolean {
  if (!coarsePointer) return false;
  const ua = nav.userAgent;
  if (/iPhone|iPad|iPod|Android/i.test(ua)) return true;
  return /Macintosh/i.test(ua) && (nav.maxTouchPoints ?? 0) > 1;
}
