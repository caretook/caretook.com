// The filled sheets' names, in one place for the page, the phone's plugin (told its folder by the page) and the
// Mac's scripts. Nothing is imported here, so Node can read it.

/** On the phone, in the app's support folder (not its cache, which the phone may empty). */
export const PHONE_SHEETS_FOLDER = "sheet-scans";
/** On the Mac, inside the recordings' folder. */
export const MAC_SHEETS_FOLDER = "sheets";
/** The Mac's list of the scans it has whole, put in the phone's folder: the phone deletes those. */
export const SHEETS_PULLED_FILE = "pulled.json";
