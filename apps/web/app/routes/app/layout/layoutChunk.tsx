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

/**
 * A lazy part, while `on` and once it has loaded. If its chunk can't load, the page goes on without it;
 * a `needed` one (it does work nobody would miss on the screen) is logged, and asked for again each
 * minute and as the device comes online.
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
    const ask = () => {
      clearTimeout(timer);
      window.removeEventListener("online", ask);
      load().then(
        (loaded) => live && setView(() => loaded),
        (error: unknown) => {
          if (!needed || !live) return;
          console.warn("A part of the frame didn't load; it's asked for again", error);
          timer = setTimeout(ask, RETRY_MS);
          window.addEventListener("online", ask);
        },
      );
    };
    ask();
    return () => {
      live = false;
      clearTimeout(timer);
      window.removeEventListener("online", ask);
    };
  }, [on, load, needed]);
  return on && View ? <View {...props} /> : null;
}
