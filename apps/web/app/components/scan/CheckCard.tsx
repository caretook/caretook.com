import type { ReactNode } from "react";

import { useEffect, useRef, useState } from "react";

/** How long nothing takes a tap once a question gave way to another, in ms: longer than a double tap. */
export const GUARD = 350;
/** What is left clear at the room's edges, in px. */
const EDGE = 8;

/**
 * A card that opens partly under the foot: its answers are brought clear of it, as far as its question stays in view.
 * Nothing scrolls where they are in view already.
 */
const clearAnswers = (card: HTMLElement) => {
  const scroller = card.closest<HTMLElement>("[data-scan-scroll]");
  const answer = [
    ...card.querySelectorAll("[data-scan-yes], [data-scan-answer], [data-scan-other], [data-scan-leave-out]"),
  ].at(-1);
  if (!scroller || !answer) return;
  const room = scroller.getBoundingClientRect();
  const hidden = answer.getBoundingClientRect().bottom + EDGE - room.bottom;
  const above = card.getBoundingClientRect().top - room.top;
  if (hidden > 0 && above > 0) scroller.scrollTop += Math.min(hidden, above);
};

/**
 * The one thing to check a page's review shows (`ScanReview`). The next one takes the same place at once, its
 * buttons where the last one's were: so the focus goes to its question, never to an answer, and the review lets no
 * tap through for a moment (`GUARD`). Mounted anew for each question (`key`); `first`: the one the review opened
 * with, which takes no focus. `anew`: one asked again under "Checked", beside the card.
 */
export function CheckCard({
  first,
  anew = false,
  children,
}: {
  first: boolean;
  anew?: boolean;
  children: ReactNode;
}) {
  const root = useRef<HTMLDivElement>(null);
  const [moves] = useState(!first);
  useEffect(() => {
    if (!moves) return;
    const own = root.current;
    // A row opened to fix has the focus in its box already.
    if (own && !own.contains(document.activeElement)) {
      const asks = own.querySelector<HTMLElement>("h3");
      if (asks) {
        asks.tabIndex = -1;
        asks.focus({ preventScroll: true });
      }
    }
    if (own) clearAnswers(own);
  }, [moves]);
  return (
    <div
      ref={root}
      className="[&_h3]:outline-none"
      data-scan-look=""
      {...(anew ? { "data-scan-asks-anew": "" } : { "data-scan-now": "" })}
    >
      {children}
    </div>
  );
}
