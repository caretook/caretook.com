import type { RefObject } from "react";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import { useLocation } from "react-router";

import type { TourView } from "./types";

/**
 * A swipeable track of `count` views, each as wide as the track. Its scroll
 * position is the only truth about which view shows: `show` moves the track,
 * and `shown` is read back from wherever it has moved to, by `show`, a swipe
 * or a trackpad. A change of width keeps the view that shows.
 */
export function useTrack(count: number) {
  const track = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(0);
  /** The width the scroll position was last right for. */
  const width = useRef(0);

  const readTrack = () => {
    const el = track.current;
    // At a new width the old position names another view until `keepView` has moved it.
    if (!el?.clientWidth || el.clientWidth !== width.current) return;
    setShown(Math.max(0, Math.min(count - 1, Math.round(el.scrollLeft / el.clientWidth))));
  };

  /** Move to a view: a neighbour slides (where motion is welcome), any other is there at once. */
  const show = (index: number, behavior?: "instant") => {
    const el = track.current;
    el?.scrollTo({
      left: el.clientWidth * index,
      behavior: behavior ?? (Math.abs(index - shown) > 1 ? "instant" : "auto"),
    });
  };

  const keepView = useEffectEvent(() => {
    const el = track.current;
    if (!el || el.clientWidth === width.current) return;
    width.current = el.clientWidth;
    show(shown, "instant");
  });
  // The page may have been swiped before its script ran, so the first position is read, not set.
  const start = useEffectEvent(() => {
    width.current = track.current?.clientWidth ?? 0;
    readTrack();
  });
  useEffect(() => {
    const el = track.current;
    if (!el) return;
    start();
    const observer = new ResizeObserver(() => keepView());
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return { track, shown, readTrack, show };
}

/**
 * Where the picture that shows is in its track, in pixels, once measured:
 * `middle`, from the track's top to halfway down it (views' texts differ in
 * height, so their pictures differ in place), and `edge`, from the track's
 * side to its own. A view without a picture counts as one.
 */
export function usePicturePlace(track: RefObject<HTMLElement | null>, shown: number) {
  const [place, setPlace] = useState<{ middle: number; edge: number }>();
  useEffect(() => {
    const el = track.current;
    const view = el?.children[shown];
    if (!el || !view) return;
    const observer = new ResizeObserver(() => {
      const picture = (view.querySelector("figure") ?? view).getBoundingClientRect();
      setPlace({
        middle: picture.top + picture.height / 2 - el.getBoundingClientRect().top,
        // From the view, as the track may still be moving.
        edge: picture.left - view.getBoundingClientRect().left,
      });
    });
    // It measures at once, and again when the track or anything above the picture changes size.
    for (const part of [el, ...view.children]) observer.observe(part);
    return () => observer.disconnect();
  }, [track, shown]);
  return place;
}

/**
 * Open the view the address's hash names, by its id or one in its `alsoAt`:
 * on load, and each time a link to it is chosen, the same link again too.
 */
export function useAddressedView(views: TourView[], on: boolean, open: (index: number) => void) {
  const location = useLocation();
  const follow = useEffectEvent((hash: string) => {
    const id = hash.slice(1);
    const index = views.findIndex((view) => view.id === id || view.alsoAt?.includes(id));
    if (on && index >= 0) open(index);
  });
  // The location is a new one on every navigation, to the same address too.
  useEffect(() => follow(location.hash), [location]);
}

/**
 * A row that may scroll sideways: the child at `index` stays in sight, in the
 * middle when it can be. The row alone scrolls, never the page.
 */
export function useRowInSight<T extends HTMLElement>(index: number) {
  const row = useRef<T>(null);
  useEffect(() => {
    const el = row.current;
    const child = el?.children[index];
    if (!el || !child || el.scrollWidth <= el.clientWidth) return;
    const [at, from] = [child.getBoundingClientRect(), el.getBoundingClientRect()];
    el.scrollLeft += at.left - from.left + (at.width - from.width) / 2;
  }, [index]);
  return row;
}
