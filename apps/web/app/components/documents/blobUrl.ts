import { useEffect, useState } from "react";

/** The type of every preview's blob URL (the device stores previews as JPEG). */
export const PREVIEW_TYPE = "image/jpeg";

export type PreviewState = { url: string | null; settled: boolean };
export const NOT_SETTLED: PreviewState = { url: null, settled: false };
export const NO_PREVIEW: PreviewState = { url: null, settled: true };

/**
 * A blob URL of `PREVIEW_TYPE` for the bytes `load` gives (null: none), and
 * whether it has settled. Revoked on unmount or when `load` changes, so pass
 * a stable `load` (`useCallback`). Any failure (the load, or making the URL)
 * settles with no URL and is logged as `what`'s preview with the error:
 * `what` names the document by id, never a key or its bytes.
 */
export function useBlobUrl(load: () => Promise<Uint8Array<ArrayBuffer> | null>, what: string): PreviewState {
  const [state, setState] = useState(NOT_SETTLED);
  useEffect(() => {
    let cancelled = false;
    let made: string | null = null;
    load()
      .then((bytes) => {
        if (cancelled) return;
        if (!bytes) return setState(NO_PREVIEW);
        made = URL.createObjectURL(new Blob([bytes], { type: PREVIEW_TYPE }));
        setState({ url: made, settled: true });
      })
      .catch((e: unknown) => {
        // No preview (offline, an expired link, a wrong key): the icon stays.
        console.error(`Couldn't show ${what}'s preview`, e);
        if (!cancelled) setState(NO_PREVIEW);
      });
    return () => {
      cancelled = true;
      if (made) URL.revokeObjectURL(made);
      setState(NOT_SETTLED);
    };
  }, [load, what]);
  return state;
}
