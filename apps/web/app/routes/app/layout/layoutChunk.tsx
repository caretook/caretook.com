import type { ComponentType } from "react";
import type * as Chunks from "./lazyChunks";

import { useEffect, useState } from "react";
import { optionalChunk } from "~/lib/app-shell/optionalChunk";

type Load<P> = () => Promise<ComponentType<P>>;

/** How to load one of the frame's lazy parts (`lazyChunks.ts`). */
export const layoutChunk =
  <P extends object>(pick: (chunks: typeof Chunks) => Promise<ComponentType<P>>): Load<P> =>
  () =>
    optionalChunk(() => import("./lazyChunks").then(pick));

/** Start loading one with the layout's own code (in a browser), before the page is there. */
export const startChunk = (load: () => Promise<unknown>, when = () => true) => {
  if (typeof window !== "undefined" && when()) load().catch(() => {});
};

/** How long after a failed load a `needed` part is asked for again. */
const RETRY_MS = 60_000;
/** How many times a `needed` part is asked for in a row before it gives up. */
const TRIES = 3;

/**
 * A lazy part, while `on` and once it has loaded. If its chunk can't load, the page goes on without it;
 * a `needed` one (it does work nobody would miss on the screen) is asked for again, a minute apart. After
 * `TRIES` it is logged and left: its file may be gone in a deploy, or the browser may keep a failed import, so
 * the page reloads the next time it's come back to (`reloadOnReturn`). Coming online starts the tries over.
 */
export function LayoutChunk<P extends object>({
  on,
  load,
  props,
  needed = false,
}: {
  on: boolean;
  load: Load<P>;
  props: P;
  needed?: boolean;
}) {
  const [View, setView] = useState<ComponentType<P> | null>(null);
  useEffect(() => {
    if (!on) return;
    let live = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let gaveUp = false;
    const giveUp = (on: boolean) => {
      if (gaveUp !== on) window.reloadOnReturn = (window.reloadOnReturn ?? 0) + (on ? 1 : -1);
      gaveUp = on;
    };
    const stop = () => {
      clearTimeout(timer);
      window.removeEventListener("online", ask);
    };
    const ask = (left: number | Event = TRIES) => {
      const tries = typeof left === "number" ? left : TRIES;
      stop();
      load().then(
        (loaded) => {
          if (!live) return;
          giveUp(false);
          setView(() => loaded);
        },
        (error: unknown) => {
          if (!needed || !live) return;
          window.addEventListener("online", ask);
          if (tries > 1) timer = setTimeout(ask, RETRY_MS, tries - 1);
          else {
            console.error("A part of the frame didn't load", error);
            giveUp(true);
          }
        },
      );
    };
    ask();
    return () => {
      live = false;
      stop();
      giveUp(false);
    };
  }, [on, load, needed]);
  return on && View ? <View {...props} /> : null;
}
