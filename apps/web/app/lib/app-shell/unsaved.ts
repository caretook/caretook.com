// What a page holds in memory that is neither saved nor on the screen, which a reload would lose: a list pasted
// into Jot, once Jot is closed. The reload guard (`lib/sync/resumeCheck.ts`) may not import a product's module,
// so whoever holds such a thing says so here.

const asks = new Set<() => boolean>();

/** Add a question the reload guard asks: whether something unsaved is held now. Returns its removal. */
export const addUnsaved = (ask: () => boolean) => {
  asks.add(ask);
  return () => void asks.delete(ask);
};

/** Whether anything unsaved is held off the screen. */
export const anyUnsaved = () => [...asks].some((ask) => ask());
