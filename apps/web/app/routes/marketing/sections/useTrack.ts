import type { RefObject, TouchEvent } from "react";

import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import { useLocation } from "react-router";

import type { TourView } from "./types";

/** A track that hasn't moved for this long has stopped. */
const STOPPED_MS = 200;
/** The longest a track at rest on a copy waits for the real view's picture. */
const PICTURE_MS = 1000;
/** How many times a stopped track is moved again to the place asked for. */
const MOST_JUMPS = 3;

/**
 * A swipeable track of `count` views, each as wide as the track, that goes
 * round: once the script runs `copies` is true, and the track has a copy of
 * the last view before the first and one of the first after the last. A move
 * past an end slides on to the copy there, and the track then moves, unseen,
 * to the real view. Places count from the first view (0), so the copies are
 * at -1 and `count`; a place asked for may be past them, further round.
 *
 * The scroll position is the only truth about which view shows: `show` and
 * `step` move the track, and `shown` is read back from wherever it has moved
 * to, by them, a swipe or a trackpad. A change of width keeps the view that
 * shows, or the one the track was on its way to. `events` go on the track's
 * element.
 */
export function useTrack(count: number) {
  const track = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(0);
  const [copies, setCopies] = useState(false);
  /** The width the scroll position was last right for. */
  const width = useRef(0);
  /**
   * The place asked for, only until the track has stopped there: a quick second
   * press counts from it. Forgotten at once when the visitor moves the track.
   */
  const asked = useRef<number>(undefined);
  /** The jumps made to the place asked for since it was asked. */
  const jumps = useRef(0);
  const stopped = useRef<ReturnType<typeof setTimeout>>(undefined);
  const drawn = useRef(0);
  /** Whether a finger is on the track. */
  const held = useRef(false);

  /** The view at a place: a copy's is the one it copies, and further round they go on in turn. */
  const viewAt = (place: number) => ((place % count) + count) % count;
  const isCopy = (place: number) => place !== viewAt(place);
  const isPastCopies = (place: number) => place < -1 || place > count;
  /** How many copies stand before the first view, as drawn now. */
  const lead = (el: HTMLElement) => (el.children.length > count ? 1 : 0);
  const leftOf = (el: HTMLElement, place: number) => el.clientWidth * (place + lead(el));
  const jump = (el: HTMLElement, left: number) => el.scrollTo({ left, behavior: "instant" });

  const cancelStop = () => {
    clearTimeout(stopped.current);
    cancelAnimationFrame(drawn.current);
  };
  const forget = () => {
    cancelStop();
    asked.current = undefined;
    // Off only since `carry`.
    if (track.current) track.current.style.scrollSnapType = "";
  };
  /** Whether the track is at a place. A few pixels are no miss: a view's width may be a fraction, and the track's is read whole. */
  const isAt = (el: HTMLElement, place: number) => Math.abs(el.scrollLeft - leftOf(el, place)) <= 3;

  /** The place at the track's position now. At a new width that names another until `keepView` has moved it. */
  const atPosition = () => {
    const el = track.current;
    if (!el?.clientWidth || el.clientWidth !== width.current) return undefined;
    const place = Math.round(el.scrollLeft / el.clientWidth) - lead(el);
    return Math.max(-lead(el), Math.min(count - 1 + lead(el), place));
  };
  /**
   * From a copy, or on the way to one or past it, to the same spot one time
   * round nearer the views, in the middle of a slide or a swipe, which goes on
   * from there unbroken; the place asked for moves with it. Until the track has
   * passed the last view before the copy there's no such spot: it stays, and
   * this is false. Snapping would move the track to a view, and a swipe's own
   * snap slide pull it back to the copy: it's off until the track stops or the
   * finger lifts.
   */
  const carry = (el: HTMLElement, place: number) => {
    if (!isCopy(place)) return false;
    const round = place < 0 ? count : -count;
    const left = el.scrollLeft + el.clientWidth * round;
    if (left < 0 || left > el.scrollWidth - el.clientWidth) return false;
    el.style.scrollSnapType = "none";
    jump(el, left);
    if (asked.current !== undefined) asked.current += round;
    return true;
  };
  /** From a copy the track is at to the view it copies, once its picture is ready to draw, unless something has moved it or holds it. */
  const leaveCopy = (el: HTMLElement) => {
    const at = atPosition();
    if (at === undefined || !isCopy(at) || !isAt(el, at)) return;
    void pictureReady(el, viewAt(at)).then(() => {
      if (!held.current && atPosition() === at && isAt(el, at)) jump(el, leftOf(el, viewAt(at)));
    });
  };
  /**
   * Once the track stops: finish a move it left short (Chrome can drop one
   * asked for during another), and leave a copy. On a slow machine a slide can
   * draw nothing for as long as a stop, so two frames are waited for: a slide
   * begins after one and scrolls in the next, which starts the wait again. A
   * jump during a slide lands past its place by what was left of it: so the
   * place is forgotten only once the track is there, or after `MOST_JUMPS`.
   * Under a finger it only rests: lifting it asks again.
   */
  const awaitStop = () => {
    cancelStop();
    const frame = (then: () => void) => (drawn.current = requestAnimationFrame(then));
    stopped.current = setTimeout(() => frame(() => frame(finish)), STOPPED_MS);
  };
  const finish = () => {
    const el = track.current;
    if (!el || held.current) return;
    const place = asked.current;
    if (place !== undefined && !isAt(el, place)) {
      if (jumps.current < MOST_JUMPS) {
        jumps.current++;
        asked.current = viewAt(place);
        jump(el, leftOf(el, asked.current));
        awaitStop();
        return;
      }
      console.warn(`The tour's track stopped at ${el.scrollLeft} px, not at ${leftOf(el, place)}`);
    }
    forget();
    leaveCopy(el);
  };

  /** Under a finger: off a copy at once, so the track's end doesn't stop the swipe. */
  const carryHeld = () => {
    const [el, place] = [track.current, atPosition()];
    if (el && place !== undefined && isCopy(place)) carry(el, place);
  };

  const readTrack = () => {
    awaitStop();
    // Until the finger moves, the swipe before it may still slide the track back to the copy.
    if (held.current && track.current?.style.scrollSnapType) carryHeld();
    goOnRound();
    const place = atPosition();
    if (place === undefined) return;
    const view = viewAt(place);
    setShown(view);
    // Coming on to a copy: the real picture starts loading now.
    if (track.current && isCopy(place) && view !== shown) void pictureReady(track.current, view);
  };
  /** The place a move counts from: where the track is going, else where it is. */
  const from = () => asked.current ?? atPosition() ?? shown;

  /**
   * Move to the place `to` gives, counted from where the track is or is going.
   * A neighbour slides (where motion is welcome), any other is there at once,
   * unless the track is sliding already: Chrome can leave a jump made during a
   * slide between two views, so the slide goes on to it. A place past the
   * copies slides as far as the copy, and `goOnRound` takes it from there.
   */
  const go = (to: (at: number) => number, behavior?: "instant") => {
    const el = track.current;
    if (!el) return;
    const sliding = asked.current !== undefined && !isAt(el, asked.current);
    carry(el, from());
    const at = from();
    const slides = !behavior && lead(el) > 0 && getComputedStyle(el).scrollBehavior === "smooth";
    const place = slides ? to(at) : viewAt(to(at));
    const far = !sliding && Math.abs(place - at) > 1;
    asked.current = place;
    jumps.current = 0;
    el.scrollTo({ left: leftOf(el, place), behavior: behavior ?? (far ? "instant" : "auto") });
    awaitStop();
  };
  /** On the way to a place past the copies: on to it by the views, as soon as the track has come where it can be carried. */
  const goOnRound = () => {
    const [el, place] = [track.current, asked.current];
    if (el && place !== undefined && isPastCopies(place) && carry(el, place)) go((at) => at);
  };
  const show = (view: number, behavior?: "instant") => go(() => view, behavior);
  /** Move one view on (1) or back (-1), round the ends. */
  const step = (by: 1 | -1) => go((at) => at + by);

  const keepView = useEffectEvent(() => {
    const el = track.current;
    if (!el || el.clientWidth === width.current) return;
    width.current = el.clientWidth;
    show(viewAt(asked.current ?? shown), "instant");
    // A move made just before this ran scrolled at a width not yet known, so nothing has read it.
    readTrack();
  });
  // The page may have been swiped before its script ran, so the first position is read, not set.
  const start = useEffectEvent(() => {
    width.current = track.current?.clientWidth ?? 0;
    readTrack();
    setCopies(count > 1);
  });
  useEffect(() => {
    const el = track.current;
    if (!el) return;
    start();
    const observer = new ResizeObserver(() => keepView());
    observer.observe(el);
    return () => {
      observer.disconnect();
      cancelStop();
    };
  }, []);
  // A browser may or may not have kept the view in place as the copy came before it, so this says where, not how far.
  const makeRoom = useEffectEvent(() => {
    const el = track.current;
    if (el) jump(el, leftOf(el, asked.current ?? shown));
  });
  useLayoutEffect(() => {
    if (copies) makeRoom();
  }, [copies]);

  /** The visitor moves the track now: it goes nowhere else, and still leaves a copy it's on if nothing moves it. */
  const takeOver = () => {
    forget();
    awaitStop();
  };
  const letGo = (event: TouchEvent) => {
    held.current = event.touches.length > 0;
    if (!held.current) takeOver();
  };
  const events = {
    onScroll: readTrack,
    onPointerDown: takeOver,
    onKeyDown: takeOver,
    onWheel: () => {
      takeOver();
      if (track.current) leaveCopy(track.current);
    },
    onTouchStart: () => {
      held.current = true;
      carryHeld();
    },
    onTouchEnd: letGo,
    onTouchCancel: letGo,
  };
  return { track, shown, show, step, copies, events };
}

/** A view's picture loaded and decoded, so a jump to it draws it in the same frame; a slow or missing one isn't waited for long. */
function pictureReady(track: HTMLElement, view: number) {
  // Not the other theme's, which isn't shown.
  const pictures = [...(viewsOf(track)[view]?.querySelectorAll("img") ?? [])].filter(
    (img) => img.getClientRects().length > 0,
  );
  for (const img of pictures) img.loading = "eager";
  return Promise.race([
    Promise.allSettled(pictures.map((img) => img.decode())),
    new Promise((resolve) => setTimeout(resolve, PICTURE_MS)),
  ]);
}

/** The views in a track, without the copies. */
const viewsOf = (track: HTMLElement) => track.querySelectorAll<HTMLElement>("[data-view]");

/**
 * Where the picture that shows is in its track, in pixels, once measured:
 * `middle`, from the track's top to halfway down it (views' texts differ in
 * height, so their pictures differ in place), and `edge`, from the track's
 * side to its own. The real view is measured, never a copy; one without a
 * picture counts as one.
 */
export function usePicturePlace(track: RefObject<HTMLElement | null>, shown: number) {
  const [place, setPlace] = useState<{ middle: number; edge: number }>();
  useEffect(() => {
    const el = track.current;
    const view = el && viewsOf(el)[shown];
    if (!view) return;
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
