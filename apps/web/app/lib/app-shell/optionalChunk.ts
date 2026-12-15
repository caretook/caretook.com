/**
 * Loads a chunk the page does without when it fails. While it loads, a failed
 * chunk doesn't reload the page (lib/app-shell/staleChunk.ts reads the count),
 * which would lose what's on it. A count on the window, not a module both
 * import: that would move from the entry to a chunk of its own, which every
 * page would load.
 */
export async function optionalChunk<T>(
  load: () => Promise<T>,
  win: Pick<Window, "optionalChunks"> = window,
): Promise<T> {
  win.optionalChunks = (win.optionalChunks ?? 0) + 1;
  try {
    return await load();
  } finally {
    win.optionalChunks--;
  }
}
