// The display try's names, in one place for the page, the phone's plugin (which is told its folder by the page)
// and the Mac's fetch (scripts/scan-check/pullDisplayTry.mjs): a name changed here changes everywhere.
// Nothing is imported here, so Node can read it.

/** What a file of the try's counts says it is. */
export const DISPLAY_TRY_KIND = "caretook-display-try" as const;
/** What a counted photo's note says it is. */
export const DISPLAY_PHOTO_KIND = "caretook-display-photo" as const;
/** The counts, in the app's cache. */
export const RESULT_FOLDER = "display-try";
export const RESULT_FILE = "result.json";
/** The counted photos, in the app's support folder (not its cache, which the phone may empty). */
export const PHOTOS_FOLDER = "display-try/photos";
/**
 * Sets of pictures copied in from the Mac over wifi (scripts/scan-check/displaySets.mjs), each a folder beside
 * the kept photos with the same files a kept photo has: read by the phone's model as the kept ones are, the
 * answers written in the set's own folder. A name is small letters and hyphens only (the plugin refuses others).
 */
export const SETS_FOLDER = "display-try/sets";
export const SETS = ["tuning", "held-out"] as const;
export const SET_NAMES: Record<(typeof SETS)[number], string> = {
  tuning: "Read the tuning set",
  "held-out": "Read the held-out set",
};
