// How links open a provider sheet (`contacts/new`, `contacts/:providerId/edit`):
// with this history state, closing the sheet goes back to where it was opened
// (the directory or the provider page); without (a typed URL, a reload), it
// goes to the directory. Used by the directory, the provider page and the sheets
// themselves, so it lives here rather than in a route folder.

/** History state on a link that opens a provider sheet. */
export const PROVIDER_SHEET_STATE = { sheetOverProviders: true } as const;

/** The same on a link from the provider's own page, which a delete takes away: closing then goes to the directory. */
export const OWN_PAGE_SHEET_STATE = { ...PROVIDER_SHEET_STATE, fromOwnPage: true } as const;

/** Whether a provider sheet was opened from the provider's own page (`OWN_PAGE_SHEET_STATE`). */
export const openedFromOwnPage = (state: unknown) =>
  typeof state === "object" && state !== null && "fromOwnPage" in state;

/** Whether a provider sheet was opened by a link carrying `PROVIDER_SHEET_STATE`. */
export const openedOverProviders = (state: unknown) =>
  typeof state === "object" && state !== null && "sheetOverProviders" in state;
