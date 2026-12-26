// The made-up papers the label check has the phone's own model summarize (B-3474), in one place for the phone's
// screen (paperSummaryRead.tsx) and the Mac's script (scripts/scan-check/paperSummaries.mjs): a name changed
// here changes in both. Nothing is imported here, so Node can read it.

/** The papers' folder on the phone, in the app's support folder: the APP makes it and keeps it out of backups. */
export const PAPER_FOLDER = "display-try/paper-sets/papers" as const;
/** Where the Mac keeps what it fetched, in the private recordings folder, never committed. */
export const PAPER_MAC_FOLDER = "paper-summaries" as const;
export const PAPER_BUTTON = "Summarize the made-up papers" as const;
/** The questions' file beside the papers, which the Mac sends: what to ask is changed with no new build. */
export const PAPER_ASKS_FILE = "asks.json" as const;
/** What a file of the model's answers about a paper says it is. */
export const PAPER_ANSWERS_KIND = "caretook-paper-summary" as const;
/** A paper longer than this many characters is read in parts, unless the questions' file says another size. */
export const PAPER_PART_CHARS = 6000;
/** No part is cut smaller than this, however often the model says a part is too long. */
export const PAPER_PART_FLOOR = 1500;
