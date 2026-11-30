/** The app's name: the same in every language. */
const APP_NAME = "Caretook";

/**
 * A page's title, for its route's `meta`: "Med times · Medications · Caretook".
 * Missing words (a record not loaded, a name not given) are left out. Call it
 * in `meta` with words from `textOf`, so the title follows a switch of language.
 */
export const pageTitle = (words?: string | null, section?: string): string =>
  [words, section, APP_NAME].filter(Boolean).join(" · ");
