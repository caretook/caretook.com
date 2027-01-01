import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { appHeaderCover } from "~/lib/app-shell/appHeader";

/** The header's place for it (`FrameHeader`). */
const findSlot = () => document.querySelector<HTMLElement>("[data-title-slot]");

/** The least room a name is shown in, in px: app.css's `--bar-name-least`, which the group's name has too. */
const leastRoom = () => {
  const root = getComputedStyle(document.documentElement);
  return parseFloat(root.getPropertyValue("--bar-name-least")) * parseFloat(root.fontSize);
};

/** The page's visible title: a heading, or the field it is typed in. */
const TITLE = "[data-page-title]";
const nameIn = (title: Element) =>
  (title instanceof HTMLTextAreaElement || title instanceof HTMLInputElement
    ? title.value
    : (title.textContent ?? "")
  ).trim();

/**
 * The page's name in the phone's bar, while the page's own title
 * (`data-page-title`) is under the bar: never both at once. `PageBack` mounts
 * it beside the Back it puts there. It follows the page: a title that comes
 * late, is replaced or renamed, or goes. A page with no marked title, or an
 * empty one, shows none; nor does a bar with too little room for it (`leastRoom`),
 * which stays as it is at the top of the page. Hidden from screen readers: the heading names the page.
 */
export function BarTitle() {
  const [slot] = useState(findSlot);
  // `leaving`: it fades out, then goes.
  const [name, setName] = useState<{ text: string; leaving: boolean } | null>(null);
  const shown = useRef<HTMLSpanElement>(null);
  // The width of the bar's own part (its neighbours are sized in rem, so the text size changes it too), and the one
  // a name had too little room in. Any other is tried anew, and so is the same one once the name has gone.
  const bar = slot?.parentElement;
  const [width, setWidth] = useState(() => bar?.clientWidth ?? 0);
  const [tight, setTight] = useState<number | null>(null);
  const named = name !== null;

  useEffect(() => {
    if (!bar) return;
    const sized = new ResizeObserver(() => setWidth(bar.clientWidth));
    sized.observe(bar);
    return () => sized.disconnect();
  }, [bar]);

  // Before the paint, so a name that doesn't fit never shows.
  useLayoutEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the room is known only once the bar is laid out with a name
    if (!named) return setTight(null);
    if (!slot || tight === width) return;
    if (slot.clientWidth < leastRoom()) setTight(width);
  }, [slot, named, tight, width]);

  useEffect(() => {
    const main = document.querySelector("main");
    if (!main) return;
    const cover = appHeaderCover();
    let title: Element | null = null;
    let under = false;

    const show = () => {
      const text = under && title ? nameIn(title) : "";
      setName((was) => {
        if (text) return was?.text === text && !was.leaving ? was : { text, leaving: false };
        // Another page's title, or none: the old name goes at once.
        if (!was || !title || nameIn(title) !== was.text) return null;
        return was.leaving ? was : { ...was, leaving: true };
      });
    };
    // Its area reaches far below the screen, so a title out of it is above: under the bar.
    const scrolled = new IntersectionObserver(
      (entries) => {
        const last = entries.filter((entry) => entry.target === title).at(-1);
        if (!last) return;
        under = !last.isIntersecting && last.boundingClientRect.height > 0;
        show();
      },
      { root: document, rootMargin: `-${cover}px 0px 1000000px 0px` },
    );
    const follow = () => {
      const found = main.querySelector(TITLE);
      if (found !== title) {
        if (title) scrolled.unobserve(title);
        title = found;
        const box = found?.getBoundingClientRect();
        under = !!box && box.height > 0 && box.bottom <= cover;
        if (found) scrolled.observe(found);
      }
      show();
    };
    follow();
    const changed = new MutationObserver(follow);
    changed.observe(main, { childList: true, characterData: true, subtree: true });
    return () => {
      changed.disconnect();
      scrolled.disconnect();
    };
  }, []);

  const leaving = name?.leaving ?? false;
  useEffect(() => {
    if (!leaving) return;
    let live = true;
    const fades = shown.current?.getAnimations() ?? [];
    void Promise.allSettled(fades.map((fade) => fade.finished)).then(() => live && setName(null));
    return () => {
      live = false;
    };
  }, [leaving]);

  if (!slot || !name || tight === width) return null;
  return createPortal(
    <span
      ref={shown}
      data-bar-title=""
      aria-hidden="true"
      className={`block truncate text-base font-semibold transition-opacity duration-(--motion-fast) starting:opacity-0 motion-reduce:transition-none ${leaving ? "opacity-0" : ""}`}
    >
      {name.text}
    </span>,
    slot,
  );
}
