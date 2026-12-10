/** The router state a file's link carries from its entry's page, so closing its sheet goes back there. */
export const ENTRY_FILE_STATE = { fromEntry: true } as const;

/** Whether a file's sheet was opened from its entry's page (so closing goes back). */
export const openedFromEntry = (state: unknown) =>
  typeof state === "object" && state !== null && "fromEntry" in state && state.fromEntry === true;
