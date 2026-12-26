// The sets of display pictures the label check reads with the app's own reader, in one place for the phone's
// screen (displaySetRead.tsx) and the Mac's script (scripts/scan-check/displaySets.mjs): a name changed here
// changes in both. Nothing is imported here, so Node can read it.

/**
 * A set: its folder on the phone (in the app's support folder, a folder the APP makes and keeps out of the
 * phone's backups), its folder on the Mac (in the private recordings folder, never committed), its button, and
 * whether the Mac sends its pictures over (`own` is the photos the person took and counted on the phone).
 */
export type DisplaySet = { phone: string; mac: string; button: string; sent: boolean };

export const DISPLAY_SETS = {
  "held-out": {
    phone: "display-try/picture-sets/held-out",
    mac: "display-sets/held-out",
    button: "Read the held-out set",
    sent: true,
  },
  tuning: {
    phone: "display-try/picture-sets/tuning",
    mac: "display-sets/tuning",
    button: "Read the tuning set",
    sent: true,
  },
  unseen: {
    phone: "display-try/picture-sets/unseen",
    mac: "display-sets/unseen",
    button: "Read the unseen set",
    sent: true,
  },
  // Glucose meters, a kind the app does not read yet: read to measure the question that tells the model so.
  glucose: {
    phone: "display-try/picture-sets/glucose",
    mac: "display-sets/glucose",
    button: "Read the glucose set",
    sent: true,
  },
  own: { phone: "display-try/photos", mac: "display-photos", button: "Read my kept photos", sent: false },
} as const satisfies Record<string, DisplaySet>;

/**
 * Sets of made-up pages (drawn lab reports, labels, lists; never a real one), read by the app's still reader
 * the way a photo from the camera roll is. Their pictures are `<name>.jpg` or `<name>.png`, a plain name.
 */
export const TEXT_SETS = {
  "typical-labs": {
    phone: "display-try/text-sets/typical-labs",
    mac: "page-sets/typical1-labs",
    button: "",
    sent: true,
  },
  "typical-meds": {
    phone: "display-try/text-sets/typical-meds",
    mac: "page-sets/typical1-meds",
    button: "",
    sent: true,
  },
  "typical-labels": {
    phone: "display-try/text-sets/typical-labels",
    mac: "page-sets/typical1-labels",
    button: "",
    sent: true,
  },
  "lab-photos-large": {
    phone: "display-try/text-sets/lab-photos-large",
    mac: "text-sets/lab-photos/large",
    button: "",
    sent: true,
  },
} as const satisfies Record<string, DisplaySet>;
/**
 * The printed sheets filled in by hand (B-3813, a test only): `<id>.jpg` with a note `<id>.json`
 * (`{sheet, columns, ask?}`), read whole and in strips by the phone's own model (`<id>.sheet.json`) and by the
 * still reader (`<id>.text.json`, `<id>.full.text.json`). Private as every set: never committed.
 */
export const SHEET_SET_NAME = "sheets" as const;
export const SHEET_SET = {
  phone: "display-try/sheet-sets/sheets",
  mac: "sheet-sets/sheets",
  button: "Read the sheets with the phone's model",
  sent: true,
} as const satisfies DisplaySet;
export const SHEET_TEXT_BUTTON = "Read the sheets as text";
/**
 * And single cuts of them (B-3813): the Mac finds where the writing is (`scripts/scan-check/sheetTry`) and sends
 * each place as its own small picture with a note (`{sheet, whole: true, ask}`); the phone only reads, the whole
 * cut and no strips of it, into the same files as a sheet's.
 */
export const CUT_SET_NAME = "cuts" as const;
export const CUT_SET = {
  phone: "display-try/sheet-sets/cuts",
  mac: "sheet-sets/cuts",
  button: "Read the cuts with the phone's model",
  sent: true,
} as const satisfies DisplaySet;
export const CUT_TEXT_BUTTON = "Read the cuts as text";
/** What a file of the model's answers about a sheet says it is, and which asks made it. */
export const SHEET_ANSWERS_KIND = "caretook-sheet-model" as const;
export const SHEET_ANSWERS_ASKS = "sheet-1" as const;

/**
 * Stills taken from the app's own live camera view in the label check (B-3803, a test of their size and
 * sharpness): `live-<time>.jpg`, kept on the phone and fetched by the Mac, never sent to it.
 */
export const LIVE_SET_NAME = "live" as const;
export const LIVE_SET = {
  phone: "display-try/live-photos",
  mac: "live-photos",
  button: "Photo from the live view",
  sent: false,
} as const satisfies DisplaySet;

/**
 * The photos the label check's camera guide took (B-3472): on the phone alone, each as the whole still
 * (`g-<time>-whole.jpg`), a wide cut that shows the device's body (`-wide`) and the outline's own cut (`-tight`),
 * with what was asked of each and read (`g-<time>.model.json`). Fetched by the Mac, never sent to it.
 */
export const GUIDE_SET_NAME = "camera-guide" as const;
export const GUIDE_SET = {
  phone: "display-try/camera-guide",
  mac: "camera-guide",
  button: "Try the camera guide",
  sent: false,
} as const satisfies DisplaySet;
/** What a file of the guide's answers says it is, and which asks made it. */
export const GUIDE_ANSWERS_KIND = "caretook-camera-guide" as const;
export const GUIDE_ANSWERS_ASKS = "guide-1" as const;

/** One button reads them all, and the Mac sends and fetches them all under this one name. */
export const TEXT_SETS_ALL = "pages" as const;
export const TEXT_SETS_BUTTON = "Read the made-up pages as text";
/**
 * A measure: Apple's reader of documents (iOS 26 and later) over the made-up lab pages, its tables' cells kept
 * as `<name>.doc.json` beside the text reader's answers.
 */
export const DOCUMENT_BUTTON = "Read the made-up lab pages as documents";
export const NO_DOCUMENT_READER = "This phone's iOS has no reader of documents: it came with iOS 26.";
export type TextSetName = keyof typeof TEXT_SETS;
export const TEXT_SET_NAMES = Object.keys(TEXT_SETS) as TextSetName[];
/** What a file of the still reader's answer says it is, and which read made it. */
export const TEXT_ANSWERS_KIND = "caretook-still-text" as const;
export const TEXT_ANSWERS_ASKS = "read-picture-1" as const;

export type DisplaySetName = keyof typeof DISPLAY_SETS;
/** One tap for a sitting's reads, one after the other, with nothing more asked: the glucose set, then the papers. */
export const SITTING_BUTTON = "Run today's reads: glucose, then the papers" as const;
export const DISPLAY_SET_NAMES = Object.keys(DISPLAY_SETS) as DisplaySetName[];

/** What a file of the model's answers says it is. */
export const DISPLAY_ANSWERS_KIND = "caretook-display-model" as const;
/**
 * Which asks an answers file holds: the app's own reader's (two kind asks, three list asks), then the same two
 * questions with more told, twice each (B-3472). Answers under another mark (an earlier try's) are asked again.
 */
export const DISPLAY_ANSWERS_ASKS = "display-photo-2" as const;

/**
 * The answer files a picture may have beside it other than the model's (`<id>.<name>.json`): the still reader's
 * two reads, a sheet's, and the reader of documents'. The one list: the phone's Swift (`DisplaySets.swift`,
 * `answersName`) is held to it by a test, and a name not in it would be kept as the model's.
 */
export const ANSWER_FILES = ["text", "full.text", "sheet", "doc"] as const;
