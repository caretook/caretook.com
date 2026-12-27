import type { RowStrips } from "~/lib/scan/rowStrip";
import type { ScanPicture } from "~/lib/scan/scanFound";

import { useEffect, useState } from "react";
import { cutPrinted } from "~/lib/scan/rowStrip";

/** A question's printed words, and which of the photos they were read from: the only one, where it isn't said. */
export type WantedStrip = { name: string; printed: string; photo?: number };

const NONE: RowStrips = {};

/**
 * The printed words of a page's questions as pictures, by question: cut once as the check opens, for the questions
 * there are then. A question with none shows its words. In memory only, gone with the check.
 */
export function useRowStrips(
  pictures: readonly ScanPicture[] | undefined,
  wanted: () => readonly WantedStrip[],
): RowStrips {
  const [asked] = useState(wanted);
  const [strips, setStrips] = useState(NONE);
  useEffect(() => {
    let gone = false;
    const cut = async () => {
      // One photo after the other: each is decoded whole.
      for (const [at, picture] of (pictures ?? []).entries()) {
        const own = asked.filter(({ photo }) => (photo ?? (pictures?.length === 1 ? 0 : -1)) === at);
        if (!own.length) continue;
        const more = await cutPrinted(
          picture,
          Object.fromEntries(own.map(({ name, printed }) => [name, printed])),
        );
        if (gone) return;
        setStrips((now) => ({ ...now, ...more }));
      }
    };
    void cut();
    return () => {
      gone = true;
    };
  }, [pictures, asked]);
  return strips;
}
