import type { RefObject } from "react";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import { useLocation } from "react-router";

import type { TourView } from "./types";

/** A track that hasn't moved for this long has stopped. */
const STOPPED_MS = 200;

/**
 * A swipeable track of `count` views, each as wide as the track. Its scroll
 * position is the only truth about which view shows: `show` and `step` move
 * the track, and `shown` is read back from wherever it has moved to, by them,
 * a swipe or a trackpad. A change of width keeps the view that shows, or the
 * one the track was on its way to. `events` go on the track's element.
 */
export function useTrack(count: number) {
  const track = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(0);
  /** The width the scroll position was last right for. */
  const width = useRef(0);
  /**
   * The view asked for, only until the track has stopped there: a quick second
   * press counts from it. Forgotten at once when the visitor moves the track.
   */
  const asked = useRef<number>(undefined);
  const stopped = useRef<ReturnType<typeof setTimeout>>(undefined);

  const forget = () => {
    clearTimeout(stopped.current);
    asked.current = undefined;
  };
  /** Whether the track is at a view. A few pixels are no miss: a view's width may be a fraction, and the track's is read whole. */
  const isAt = (el: HTMLElement, index: number) => Math.abs(el.scrollLeft - el.clientWidth * index) <= 3;
  /** Once the track stops, finish a move it left short (Chrome can drop one asked for during another). */
  const awaitStop = () => {
    clearTimeout(stopped.current);
    if (asked.current === undefined) return;
    stopped.current = setTimeout(() => {
      const el = track.current;
      const index = asked.current;
      if (el && index !== undefined && !isAt(el, index))
        el.scrollTo({ left: el.clientWidth * index, behavior: "instant" });
      forget();
    }, STOPPED_MS);
  };

  /** The view at the track's position now. At a new width that names another view until `keepView` has moved it. */
  const atPosition = () => {
    const el = track.current;
    if (!el?.clientWidth || el.clientWidth !== width.current) return undefined;
    return Math.max(0, Math.min(count - 1, Math.round(el.scrollLeft / el.clientWidth)));
  };
  const readTrack = () => {
    awaitStop();
    const index = atPosition();
    if (index !== undefined) setShown(index);
  };
  /** The view a move counts from: where the track is going, else where it is. */
  const from = () => asked.current ?? atPosition() ?? shown;

  /**
   * Move to a view: a neighbour slides (where motion is welcome), any other is
   * there at once, unless the track is sliding already: Chrome can leave a
   * jump made during a slide between two views, so the slide goes on to it.
   */
  const show = (index: number, behavior?: "instant") => {
    const el = track.current;
    if (!el) return;
    const sliding = asked.current !== undefined && !isAt(el, asked.current);
    const far = !sliding && Math.abs(index - from()) > 1;
    asked.current = index;
    el.scrollTo({ left: el.clientWidth * index, behavior: behavior ?? (far ? "instant" : "auto") });
    awaitStop();
  };
  /** Move one view on (1) or back (-1); past an end, nothing. */
  const step = (by: 1 | -1) => {
    const to = from() + by;
    if (to >= 0 && to < count) show(to);
  };

  const keepView = useEffectEvent(() => {
    const el = track.current;
    if (!el || el.clientWidth === width.current) return;
    width.current = el.clientWidth;
    show(asked.current ?? shown, "instant");
    // A move made just before this ran scrolled at a width not yet known, so nothing has read it.
    readTrack();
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

  const events = { onScroll: readTrack, onPointerDown: forget, onWheel: forget, onKeyDown: forget };
  return { track, shown, show, step, events };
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
