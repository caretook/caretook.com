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

/** A lazy part, while `on` and once it has loaded. If its chunk can't load, the page goes on without it. */
export function LayoutChunk<P extends object>({ on, load, props }: { on: boolean; load: Load<P>; props: P }) {
  const [View, setView] = useState<ComponentType<P> | null>(null);
  useEffect(() => {
    if (!on) return;
    let live = true;
    load().then(
      (loaded) => live && setView(() => loaded),
      () => {},
    );
    return () => void (live = false);
  }, [on, load]);
  return on && View ? <View {...props} /> : null;
}
