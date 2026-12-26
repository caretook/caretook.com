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

let heldAt: number | null = null;
const listeners = new Set<() => void>();

/**
 * When a reload for missing code was last held back over something unsaved (`staleChunk.ts`), for the frame's
 * notice; `null` once the person goes somewhere else. Each one held sets a new time, so a dismissed notice shows again.
 */
export const heldReload = {
  get: () => heldAt,
  set: (next: number | null) => {
    if (next === heldAt) return;
    heldAt = next;
    for (const listener of listeners) listener();
  },
  subscribe: (listener: () => void) => {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  },
};

/**
 * Whether the code of the page at a path loads: `preloadRoutes.ts` puts its `pageLoads` here, so the entry, which
 * asks, doesn't carry it. Until the /app frame has loaded it, nothing can be unsaved.
 */
export const pageCheck = { loads: (_path: string) => Promise.resolve(true) };
