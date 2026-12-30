import type * as Part from "./quickEntryPart";

import { useEffect, useEffectEvent, useState } from "react";
import { optionalChunk } from "~/lib/app-shell/optionalChunk";

export type QuickEntryPart = typeof Part;

/** The chunk: how it is had (a test holds it back), and once here, kept for every later sheet's first render. */
export const boxChunk = {
  load: (): Promise<QuickEntryPart> => import("./quickEntryPart"),
  loaded: null as QuickEntryPart | null,
};

/** Whether this chunk is one of those the page waits to reload for (`reloadOnReturn`), across the groups' sheets. */
let askedReload = false;
const askReload = (on: boolean) => {
  if (askedReload !== on) window.reloadOnReturn = (window.reloadOnReturn ?? 0) + (on ? 1 : -1);
  askedReload = on;
};

/**
 * The sheet's box and what it needs, a chunk of its own (`quickEntryPart.ts`): asked for once `on`, null until it is
 * here. `failed`: it couldn't be had (offline before the app kept its files, or gone in a deploy). It is asked for
 * again by `retry` and when the device comes online; the page is never reloaded under what was typed, only the
 * next time it's come back to with nothing open (`reloadOnReturn`), since a browser may keep a failed import.
 * `onFailed` runs as it fails.
 */
export function useQuickEntryPart(on: boolean, onFailed: () => void) {
  const [part, setPart] = useState(() => boxChunk.loaded);
  const [failed, setFailed] = useState(false);
  const [tries, setTries] = useState(0);
  const retry = () => {
    setFailed(false);
    setTries((n) => n + 1);
  };
  const tellFailed = useEffectEvent(onFailed);
  useEffect(() => {
    if (!on || part) return;
    let live = true;
    void optionalChunk(boxChunk.load).then(
      (chunk) => {
        boxChunk.loaded = chunk;
        askReload(false);
        if (!live) return;
        setPart(() => chunk);
      },
      (error: unknown) => {
        if (!live) return;
        console.error("Jot's box didn't load", error);
        askReload(true);
        tellFailed();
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
