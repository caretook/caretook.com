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
