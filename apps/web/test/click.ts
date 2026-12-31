// A click waits for its target here, in the page, frame by frame, not in Playwright.
//
// Playwright's click first waits for its target to be visible, enabled, stable (the same box over two
// animation frames) and the one hit at its centre. That costs about two frames even when all of it already
// holds, and when something doesn't (a sheet still sliding in, a button about to be enabled, a row below the
// fold) it pauses between tries: 20, 100, 100, then 500 ms each. Component tests click thousands of times.
//
// Here `userEvent.click` and a locator's own `click` check the same things in the page: connected, visible,
// enabled, wholly on screen (scrolled there as Playwright scrolls), its centre's hit the element itself or
// inside it, and nothing running that could move it (a transition or animation on the layout, or a transform
// on it or around it; colours, shadows and opacity move nothing). All of it true at once, they click. Else they
// look again each frame, and then the target must also have stood still for a frame, as it must on a centred
// sheet's card, whose resize to what it holds starts only a frame later. Then the real mouse is pressed at the
// centre just checked (`commands.pressAt`): one trip to the browser, where Playwright's click makes several. As in Playwright's, a press that lands on
// something else, as the target moved meanwhile, or that this page never heard is made again (kept from the page in the
// first case), within the same second. One whose target moved away under the mouse, so its click went elsewhere, throws. A target not ready within a second, one that matches more than one element and a
// call that passes options are left to Playwright's own click, with its own waits and its own errors.

import { commands, page, userEvent, type Locator } from "vitest/browser";
import { clock } from "./found";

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

/** Chromium's own, which Playwright scrolls by too: to the middle, and only what isn't in view. */
type Scrolls = Element & { scrollIntoViewIfNeeded: (center?: boolean) => void };

const offScreen = ({ top, left, bottom, right }: DOMRect) =>
  top < 0 || left < 0 || bottom > innerHeight || right > innerWidth;

/** The one element a click is for: none yet, or several, which only Playwright can answer for. */
const targetOf = (target: ClickTarget): Element | "none" | "several" => {
  if (!isLocator(target)) return target;
  const [first, ...more] = target.elements();
  return more.length > 0 ? "several" : (first ?? "none");
};

/**
 * The box a click aims at the middle of: a link that wraps is one a line, and the middle of them all may be on none.
 * Playwright's click takes the first too.
 */
const boxOf = (el: Element): DOMRect | undefined =>
  [...el.getClientRects()].find((box) => box.width > 0 && box.height > 0);

/** Its box, if a click on its centre would land on it now; "scrolled" when it had to be brought on screen first, "covered" when another is hit. */
const readyBox = (el: Element): DOMRect | "scrolled" | "covered" | null => {
  if (!el.isConnected || !el.checkVisibility({ visibilityProperty: true })) return null;
  if (el.matches(":disabled") || el.closest("[aria-disabled='true'], [inert]")) return null;
  const box = boxOf(el);
  if (!box) return null;
  if (offScreen(box)) {
    // Not yet: the page hears of the scroll a frame later, and an open list closes on it.
    (el as Scrolls).scrollIntoViewIfNeeded(true);
    return "scrolled";
  }
  const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
  if (!hit || (hit !== el && !el.contains(hit))) return "covered";
  return box;
};

/** The browser's own, read as this file loads: a test's fake timers can hold the page's. */
const frame = window.requestAnimationFrame.bind(window);
const nextFrame = () => new Promise((resolve) => frame(resolve));

/**
 * The page has done what it had queued (a render, a query's answer, an effect's own update), as it has by the time
 * Playwright's several trips to it are over: a press right after a change would come before a finger could. A
 * background task runs only once nothing else waits to; idle time would come some 50 ms later. A page that is never
 * done (a scan's reads on a slow machine) is waited for no longer than `BUSY`.
 */
const caughtUp = async () => {
  let over = false;
  const queueEmpty = async () => {
    for (let i = 0; i < TURNS && !over; i++)
      await scheduler.postTask(() => undefined, { priority: "background" });
  };
  await Promise.race([queueEmpty(), new Promise((resolve) => later(resolve, BUSY))]);
  over = true;
};
/** The browser's own, as `frame` is. */
const later = window.setTimeout.bind(window);
const BUSY = 200;
/** Chromium's task queue, which TypeScript's own types don't have yet. */
const { scheduler } = window as unknown as {
  scheduler: { postTask: (run: () => void, options: { priority: "background" }) => Promise<void> };
};
/** How many times over: what a task was waiting for can queue the next. */
const TURNS = 3;

/** How long a click waits for its target here before it is Playwright's. */
const PATIENCE = 1000;
/** How many times it is brought on screen before that is left to Playwright too. */
const SCROLLS = 2;
/** After this many frames covered it is scrolled to another place, out from under a bar that stays, as Playwright does. */
const COVERED = 5;
const PLACES = ["end", "center", "start"] as const;

/** The target's box once it can be clicked, waited for frame by frame; null: Playwright's to wait for or refuse. */
const readyBoxOf = async (target: ClickTarget, until: number): Promise<DOMRect | null> => {
  let last: DOMRect | null = null;
  let scrolls = 0;
  let covered = 0;
  for (let first = true; ; first = false) {
    const el = targetOf(target);
    if (el === "several") return null;
    const found = el === "none" ? null : readyBox(el);
    // Too large to be wholly on screen, or on a page that scrolls it away again.
    if (found === "scrolled" && ++scrolls > SCROLLS) return null;
    if (found === "covered" && ++covered % COVERED === 0 && el !== "none") {
      const place = PLACES[(covered / COVERED - 1) % PLACES.length]!;
      el.scrollIntoView({ block: place, inline: place });
    }
    const box = typeof found === "string" ? null : found;
    if (box && el !== "none") {
      if (first && !onCentredSheet(el) && !moving(el)) return box;
      if (last && sameBox(last, box)) return box;
    }
    last = box;
    if (clock() > until) return null;
    await nextFrame();
  }
};

/** What one press sends. */
const PRESS = ["pointerdown", "mousedown", "pointerup", "mouseup", "click"] as const;

/** The target's elements, as the page stands now. */
const elementsOf = (target: ClickTarget) => (isLocator(target) ? target.elements() : [target]);
/** Whether `at` is `el` or inside it. */
const holds = (el: Element, at: EventTarget | null) => at instanceof Node && el.contains(at);

const SIDES = ["top", "left", "width", "height"] as const;
const sameBox = (a: DOMRect, b: DOMRect) => SIDES.every((side) => a[side] === b[side]);
/** Whether the middle of `box` is still on `now`: a button that only gives a little as it is pressed hasn't moved. */
const stillUnder = (box: DOMRect, now: DOMRect) => {
  const x = box.left + box.width / 2;
  const y = box.top + box.height / 2;
  return x >= now.left && x <= now.right && y >= now.top && y <= now.bottom;
};

/**
 * The mouse pressed at the middle of `box`, a box of this frame, as the page around it counts. False when the
 * press came down on something other than the target, which then heard nothing of it, or never reached this page.
 * It throws when the target took the press but moved away before the release, so no click reached it: pressed again it
 * could act twice, and passed over in silence a test that expects nothing to happen would pass.
 */
const press = async (target: ClickTarget, box: DOMRect): Promise<boolean> => {
  // The keys go to the element clicked only while its frame has the focus.
  if (!document.hasFocus()) window.focus();
  const frameBox = window.frameElement?.getBoundingClientRect();
  const scale = frameBox ? frameBox.width / innerWidth : 1;
  let heard = false;
  let clicked = false;
  /** The target's element the press came down on. */
  let pressed: Element | undefined;
  const hear = (e: Event) => {
    if (e.type === "pointerdown") {
      pressed = elementsOf(target).find((el) => holds(el, e.target));
      heard = true;
    }
    // Whatever it is now called: a press can rename its target.
    if (e.type === "click" && pressed && holds(pressed, e.target)) clicked = true;
    if (!heard || pressed) return;
    e.preventDefault();
    e.stopImmediatePropagation();
  };
  for (const type of PRESS) window.addEventListener(type, hear, true);
  try {
    await commands.pressAt(
      (frameBox?.left ?? 0) + (box.left + box.width / 2) * scale,
      (frameBox?.top ?? 0) + (box.top + box.height / 2) * scale,
    );
  } finally {
    for (const type of PRESS) window.removeEventListener(type, hear, true);
  }
  // Gone (from the page, or hidden with no box left), or still under the mouse: the press itself did something (a menu
  // opened over it), and its click had nowhere to go.
  const stands = !!pressed?.isConnected && pressed.getClientRects().length > 0;
  if (pressed && stands && !clicked && ![...pressed.getClientRects()].some((now) => stillUnder(box, now)))
    throw new Error("The click's target moved between its press and its release, so it was never clicked.");
  await caughtUp();
  return !!pressed;
};

type ClickOptions = Parameters<typeof userEvent.click>[1];
/** Clicks the target here if it can: false when the click is Playwright's (its options, or never ready). */
const clickHere = async (target: ClickTarget, options: ClickOptions): Promise<boolean> => {
  if (options && Object.keys(options).length > 0) return false;
  await caughtUp();
  const until = clock() + PATIENCE;
  for (;;) {
    const box = await readyBoxOf(target, until);
    if (!box) return false;
    if (await press(target, box)) return true;
    // A target ready at once is never waited for, so its misses are counted against the time here.
    if (clock() > until) return false;
  }
};

// `userEvent.click` ends in the locator's `click`, at once: true while it does, so no click is waited for twice.
let waited = false;

const userClick = userEvent.click.bind(userEvent);
userEvent.click = async (target, options) => {
  if (await clickHere(target, options)) return;
  waited = true;
  try {
    return userClick(target, options);
  } finally {
    waited = false;
  }
};

// The class every locator is of.
const locators = Object.getPrototypeOf(page.getByRole("button")) as Locator;
// eslint-disable-next-line @typescript-eslint/unbound-method -- called with its locator
const locatorClick = locators.click;
locators.click = async function (this: Locator, options) {
  if (waited || !(await clickHere(this, options))) await locatorClick.call(this, options);
};
