// Apart from documentRules so the i18n setup, in the first chunk, reads the limit without that file's imports.
export const MB = 1024 * 1024;

/** The largest file a document may hold, in bytes. */
export const MAX_FILE_BYTES = 20 * MB;

/**
 * The largest file in whole MB with its unit (`"20 MB"`), rounded down so it never
 * promises more than the limit: the one text the catalogs' `maxFileSize` and the
 * server's too-large message both say.
 */
export const MAX_FILE_SIZE_TEXT = `${Math.floor(MAX_FILE_BYTES / MB)} MB`;
