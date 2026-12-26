import type * as Part from "./quickEntryPart";

import { useEffect, useState } from "react";
import { optionalChunk } from "~/lib/app-shell/optionalChunk";

export type QuickEntryPart = typeof Part;

/** The chunk: how it is had (a test holds it back), and once here, kept for every later sheet's first render. */
export const boxChunk = {
  load: (): Promise<QuickEntryPart> => import("./quickEntryPart"),
  loaded: null as QuickEntryPart | null,
};

/**
 * The sheet's box and what it needs, a chunk of its own (`quickEntryPart.ts`): asked for once `on`, null until it is
 * here. `failed`: it couldn't be had (offline before the app kept its files, or gone in a deploy). It is asked for
 * again by `retry` and when the device comes online; the page is never reloaded under what was typed, only the
 * next time it's come back to with nothing open (`reloadOnReturn`), since a browser may keep a failed import.
 */
export function useQuickEntryPart(on: boolean) {
  const [part, setPart] = useState(() => boxChunk.loaded);
  const [failed, setFailed] = useState(false);
  const [tries, setTries] = useState(0);
  const retry = () => {
    setFailed(false);
    setTries((n) => n + 1);
  };
  useEffect(() => {
    if (!on || part) return;
    let live = true;
    void optionalChunk(boxChunk.load).then(
      (chunk) => {
        boxChunk.loaded = chunk;
        if (!live) return;
        if (tries) window.reloadOnReturn = false;
        setPart(() => chunk);
      },
      () => {
        if (!live) return;
        window.reloadOnReturn = true;
        setFailed(true);
      },
    );
    return () => {
      live = false;
    };
  }, [on, part, tries]);
  useEffect(() => {
    if (!failed) return;
    window.addEventListener("online", retry);
    return () => window.removeEventListener("online", retry);
  }, [failed]);
  return { part, failed: failed && !part, retry };
}
