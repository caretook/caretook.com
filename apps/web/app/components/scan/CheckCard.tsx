import type { ReactNode } from "react";

import { useEffect, useRef, useState } from "react";

/** How long a card that took another's place lets no tap through, in ms: longer than a double tap. */
const GUARD = 350;
/** What is left clear at the room's edges, in px. */
const EDGE = 8;

/**
 * A card taller than the room it opens in: its first answer is brought clear of the foot, as far as its question
 * stays in view. Nothing scrolls where the answer is in view already.
 */
const clearAnswer = (card: HTMLElement) => {
  const scroller = card.closest<HTMLElement>("[data-scan-scroll]");
  const answer = card.querySelector<HTMLElement>("[data-scan-yes], [data-scan-answer]");
  if (!scroller || !answer) return;
  const room = scroller.getBoundingClientRect();
  const hidden = answer.getBoundingClientRect().bottom + EDGE - room.bottom;
  const above = (card.querySelector("h3") ?? card).getBoundingClientRect().top - EDGE - room.top;
  if (hidden > 0 && above > 0) scroller.scrollTop += Math.min(hidden, above);
};

/**
 * The one thing to check a page's review shows (`ScanReview`). The next one takes the same place at once, its
 * buttons where the last one's were: so the focus goes to its question, never to an answer, and for a moment a
 * second tap reaches nothing. Mounted anew for each question (`key`); `first`: the one the review opened with,
 * which takes no focus.
 */
export function CheckCard({ first, children }: { first: boolean; children: ReactNode }) {
  const root = useRef<HTMLDivElement>(null);
  const [guarded, setGuarded] = useState(!first);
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
    if (own) clearAnswer(own);
    const over = setTimeout(() => setGuarded(false), GUARD);
    return () => clearTimeout(over);
  }, [moves]);
  return (
    <div
      ref={root}
      className={`[&_h3]:outline-none ${guarded ? "pointer-events-none" : ""}`}
      data-scan-look=""
      data-scan-now=""
    >
      {children}
    </div>
  );
}
