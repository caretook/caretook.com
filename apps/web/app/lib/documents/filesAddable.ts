import { BUILD_APP_ENV, isDemoBuild } from "~/lib/marketing/noindex";

/**
 * Whether this build lets anyone add a file (a profile document, an entry's
 * file or a note's photo). Not the demo, whose server refuses uploads, so it
 * offers no add-file control; existing files still show and open there. Read
 * when called, so a test can stand in another build's `APP_ENV`.
 */
export const filesAddable = () => !isDemoBuild(BUILD_APP_ENV);
