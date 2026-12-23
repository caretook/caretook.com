/** How often the local copy is read again while waiting. */
const POLL_MS = 150;

/**
 * After an online save, wait (up to `ms`) until `synced` finds the change in
 * this device's copy. True once it does; false on a timeout, offline or on a
 * slow sync (the change shows when it lands). It always looks at least once.
 */
export const untilSynced = async (synced: () => Promise<boolean>, ms: number): Promise<boolean> => {
  const end = Date.now() + ms;
  for (;;) {
    if (await synced()) return true;
    if (Date.now() >= end) return false;
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  }
};
