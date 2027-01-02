import type { ReactNode, Ref } from "react";

import { scan } from "@caretook/data/i18n";
import { createContext, useEffect, useRef, useState } from "react";
import { useText } from "~/lib/i18n/useText";

/** A card's question: the one asked in it, else what heads it. */
export const questionOf = (card: Element) =>
  card.querySelector<HTMLElement>("[data-scan-ask] h3") ?? card.querySelector<HTMLElement>("h3");
/**
 * Under "Checked": what a row there leaves in doubt was answered or left out, so nothing on it is marked. Asked
 * again by "Change", it has its marks back.
 */
export const Settled = createContext(false);
/** What is left clear at the room's edges, in px. */
const EDGE = 8;

/**
 * A card that opens partly under the foot: its answers are brought clear of it, as far as its question stays in view.
 * Nothing scrolls where they are in view already. In view is clear of the fade under the head (the scroll padding).
 */
const clearAnswers = (card: HTMLElement) => {
  const scroller = card.closest<HTMLElement>("[data-scan-scroll]");
  const answer = [
    ...card.querySelectorAll("[data-scan-yes], [data-scan-answer], [data-scan-other], [data-scan-leave-out]"),
  ].at(-1);
  if (!scroller || !answer) return;
  const room = scroller.getBoundingClientRect();
  const hidden = answer.getBoundingClientRect().bottom + EDGE - room.bottom;
  const fade = parseFloat(getComputedStyle(scroller).scrollPaddingTop) || 0;
  const top = card.getBoundingClientRect().top - room.top;
  // The answers come first: for them its edge may go under the fade.
  if (hidden > 0 && top > 0) scroller.scrollTop += Math.min(hidden, top);
  // The last one was scrolled through (a photo over its question): the next is seen from its top.
  else if (top < fade) scroller.scrollTop += Math.max(top - fade, Math.min(top, hidden));
};

/**
 * The one thing to check a page's review shows (`ScanReview`). The next one takes the same place at once, its
 * buttons where the last one's were: so the focus goes to its question, never to an answer, and the review lets no
 * tap through for a moment (`tapGuard`). Mounted anew for each question (`key`); `first`: the one the review opened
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
      const asks = questionOf(own);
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

/** The section "To check": its one card (`name`), with which it is of how many over it. */
export function CheckPart({
  name,
  first,
  aside,
  done,
  left,
  next,
  children,
}: {
  name: string;
  first: boolean;
  /** It waits, out of sight with what was typed in it, while an answer is changed under "Checked". */
  aside: boolean;
  done: number;
  left: number;
  /** What is asked after it, said under the card. */
  next?: ReactNode;
  children: ReactNode;
}) {
  const t = useText(scan);
  return (
    <section className="pt-4 pb-2" hidden={aside} data-scan-part="to-check">
      <div className="flex items-baseline justify-between gap-2 pb-1">
        <h3 className="font-semibold">{t("review.toCheckTitle")}</h3>
        <span className="text-muted text-sm" role="status" data-scan-at="">
          {t("review.step", { at: done + 1, of: done + left })}
        </span>
      </div>
      <CheckCard key={name} first={first}>
        {children}
      </CheckCard>
      {next && (
        <p className="text-muted pt-2 text-sm wrap-anywhere" data-scan-next="">
          {next}
        </p>
      )}
    </section>
  );
}

/**
 * The section "Checked": what was answered, a list item each with what parts it from the next, the newest first.
 * `foot`: under them, what is said of them all.
 */
export function CheckedPart({
  head,
  foot,
  hidden,
  children,
}: {
  head: Ref<HTMLHeadingElement>;
  foot?: ReactNode;
  /** All of it waits for the card. */
  hidden?: boolean;
  children: ReactNode;
}) {
  const t = useText(scan);
  return (
    <section className="pt-4 pb-2" hidden={hidden} data-scan-part="checked">
      <h3 ref={head} tabIndex={-1} className="pb-1 font-semibold outline-none">
        {t("review.checked")}
      </h3>
      <Settled value>
        <ul>{children}</ul>
      </Settled>
      {foot}
    </section>
  );
}
