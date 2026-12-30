// A click on an element that is ready for it now skips Playwright's own wait.
//
// Playwright's click first waits for its target to be visible, enabled,
// stable (the same box over two animation frames) and the one hit at its
// centre, which costs about two frames even when all of that already holds:
// about 50 ms a click against 17 ms with `force`. Component tests click
// thousands of times: that wait was about a quarter of the slowest files'
// time. Here `userEvent.click` checks the same things in the page first, in
// one go: connected, visible, enabled, wholly on screen, its centre's hit the
// element itself or inside it, nothing running that could move it (a
// transition or animation on the layout, or a transform on it or around it;
// colours, shadows and opacity move nothing), and not on a centred sheet's
// card, whose resize to what it holds starts only a frame later. When all hold it clicks with
// `force`, which still scrolls and presses the real mouse at the centre; when
// any doesn't (or the call passes options, or a locator that doesn't match
// one element), Playwright's own click runs and waits as before.

import { userEvent, type Locator } from "vitest/browser";

type ClickTarget = Parameters<typeof userEvent.click>[0];

const isLocator = (target: ClickTarget): target is Locator => !(target instanceof Element);

/** Properties whose change moves nothing and covers nothing new: colours, shadows, opacity. */
const PAINT_ONLY = /(^|-)(color|shadow)$|^opacity$/;
/** Properties that move only their own element and what it holds, never the layout around it. */
const OWN_MOVE = /^(transform|translate|scale|rotate)$/;

/** A keyframe's keys that aren't properties. */
const NOT_PROPERTIES = new Set(["offset", "computedOffset", "easing", "composite"]);

/** The properties an animation or transition changes ("?" when it can't tell, which counts as moving). */
const animated = (a: Animation): string[] => {
  if (a instanceof CSSTransition) return [a.transitionProperty];
  const effect = a.effect;
  if (!(effect instanceof KeyframeEffect)) return ["?"];
  return [...new Set(effect.getKeyframes().flatMap((k) => Object.keys(k)))].filter(
    (p) => !NOT_PROPERTIES.has(p),
  );
};

/**
 * Whether a running animation or transition could still move `el` or what's at its centre: one on any
 * element's layout (a height, a visibility), or a transform on it or a box around it. Colours, shadows
 * and opacity don't count, nor a transform elsewhere (it moves only its own box), nor a looping or
 * scroll-driven one (it never settles).
 */
const moving = (el: Element) =>
  document.getAnimations().some((a) => {
    if (a.playState !== "running" || a.timeline !== document.timeline) return false;
    if (a.effect?.getComputedTiming().iterations === Infinity) return false;
    const target = a.effect instanceof KeyframeEffect ? a.effect.target : null;
    const holdsEl = !target || target === el || target.contains(el);
    return animated(a).some((p) => !PAINT_ONLY.test(p) && (!OWN_MOVE.test(p) || holdsEl));
  });

/**
 * On a sheet's centred card (Jot's). It measures what it holds after layout, then moves to its new height: just
 * after a change nothing runs yet, and a button could leave the mouse between its press and its release.
 */
const onCentredSheet = (el: Element) => !!el.closest('[data-sheet="overlay"][data-placement="center"]');

/** The element, if a click on its centre would land on it now with nothing left to wait for. */
const readyNow = (target: ClickTarget): Element | null => {
  let el: Element;
  if (isLocator(target)) {
    const matched = target.elements();
    if (matched.length !== 1) return null;
    el = matched[0]!;
  } else el = target;
  if (!el.isConnected || !el.checkVisibility({ visibilityProperty: true })) return null;
  if (el.matches(":disabled") || el.closest("[aria-disabled='true'], [inert]")) return null;
  const box = el.getBoundingClientRect();
  if (box.width === 0 || box.height === 0) return null;
  if (box.top < 0 || box.left < 0 || box.bottom > innerHeight || box.right > innerWidth) return null;
  const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
  if (!hit || (hit !== el && !el.contains(hit))) return null;
  if (onCentredSheet(el) || moving(el)) return null;
  return el;
};

const playwrightClick = userEvent.click.bind(userEvent);

// The forced click gets the caller's own target, never the element a locator resolved to: Vitest names a
// bare element by a selector of its own (its role and name), which can match another element too.
userEvent.click = (target, options) => {
  const ready = (!options || Object.keys(options).length === 0) && readyNow(target);
  return playwrightClick(target, ready ? { force: true } : options);
};
