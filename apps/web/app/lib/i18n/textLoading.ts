/** How many loads of a language's text are in flight. */
let loads = 0;

/**
 * Whether a language's text is loading now. A failed load only leaves the page
 * in the language it has, so it must not reload the page
 * (lib/app-shell/staleChunk.ts), which would lose what's typed on it.
 */
export const isTextLoading = () => loads > 0;

/**
 * Runs a load of a language's text, marked as one until it has finished or failed. Also for
 * another chunk a page does without when it fails (two-factor setup's QR code).
 */
export const loadingText = async <T>(load: () => Promise<T>): Promise<T> => {
  loads++;
  try {
    return await load();
  } finally {
    loads--;
  }
};
