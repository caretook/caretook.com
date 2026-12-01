/**
 * Loads a chunk the page does without when it fails. While it loads, a failed
 * chunk doesn't reload the page (lib/app-shell/staleChunk.ts's
 * `vite:preloadError` listener), which would lose what's on it: a capturing
 * listener on the window runs before that one. Not `loadingText`, the same for a
 * language's text: a route importing it would move it from the entry to a
 * chunk of its own, which every page would load.
 */
export async function optionalChunk<T>(load: () => Promise<T>): Promise<T> {
  const hold = (event: Event) => event.stopImmediatePropagation();
  window.addEventListener("vite:preloadError", hold, true);
  try {
    return await load();
  } finally {
    window.removeEventListener("vite:preloadError", hold, true);
  }
}
