/** What failed, never what was read: an error's name and, for our own, its words. */
export const errorKind = (error: unknown) =>
  error instanceof Error ? `${error.name}: ${error.message}` : "unknown error";
