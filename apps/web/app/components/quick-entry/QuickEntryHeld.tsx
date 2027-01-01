import type { ComponentType } from "react";
import type { WaitingScan } from "~/lib/scan/waitingScans";

import { createElement, useEffect, useEffectEvent, useState } from "react";
import { optionalChunk } from "~/lib/app-shell/optionalChunk";

type LinesProps = {
  lines: readonly WaitingScan[];
  /** A check closed, or a note was added: the focus goes to the next scan's button. */
  onBack: () => void;
  /** Closes Jot, where a note was all it held. */
  onClose?: () => void;
  /** The box has a typed line to save: its button is the filled one, so Check all is outlined (only ever one). */
  typed: boolean;
};
let loaded: ComponentType<LinesProps> | null = null;

/**
 * Jot's lines (`QuickEntryLines`), with the readers and the reviews they need: fetched only once Jot holds
 * something. `onFail`: they couldn't be had (offline before their first use), so the box takes back what it can;
 * the page stays as it is, with what was typed on it. `reading` is what it says meanwhile: the box's words, not
 * its own, since this module is one of the /app load's helpers, whose chunk can't wait for a catalog's
 * (`scripts/build/chunks.mjs`; the native app didn't start with it here).
 */
export function QuickEntryHeld({
  onFail,
  reading,
  ...props
}: LinesProps & { onFail: () => void; reading: string }) {
  const [part, setPart] = useState(() => loaded);
  const failed = useEffectEvent(onFail);
  useEffect(() => {
    if (part) return;
    let live = true;
    void optionalChunk(() => import("./heldChunk").then((chunk) => chunk.lines())).then(
      (lines) => {
        loaded = lines;
        if (live) setPart(() => lines);
      },
      () => live && failed(),
    );
    return () => {
      live = false;
    };
  }, [part]);
  return part ? (
    createElement(part, props)
  ) : (
    <p role="status" className="text-muted text-sm">
      {reading}
    </p>
  );
}
