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
// something else, as the target moved meanwhile, is kept from the page and made again. A target not ready within a second, one that matches more than one element and a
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

/** Its box, if a click on its centre would land on it now. */
const readyBox = (el: Element): DOMRect | null => {
  if (!el.isConnected || !el.checkVisibility({ visibilityProperty: true })) return null;
  if (el.matches(":disabled") || el.closest("[aria-disabled='true'], [inert]")) return null;
  let box = el.getBoundingClientRect();
  if (box.width === 0 || box.height === 0) return null;
  if (offScreen(box)) {
    (el as Scrolls).scrollIntoViewIfNeeded(true);
    box = el.getBoundingClientRect();
    if (offScreen(box)) return null;
  }
  const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
  if (!hit || (hit !== el && !el.contains(hit))) return null;
  return box;
};

/** The browser's own, read as this file loads: a test's fake timers can hold the page's. */
const frame = window.requestAnimationFrame.bind(window);
const nextFrame = () => new Promise((resolve) => frame(resolve));

/** How long a click waits for its target here before it is Playwright's. */
const PATIENCE = 1000;

/** The target's box once it can be clicked, waited for frame by frame; null: Playwright's to wait for or refuse. */
const readyBoxOf = async (target: ClickTarget, until: number): Promise<DOMRect | null> => {
  let last: DOMRect | null = null;
  for (let first = true; ; first = false) {
    const el = targetOf(target);
    if (el === "several") return null;
    const box = el === "none" ? null : readyBox(el);
    if (box && el !== "none") {
      if (first && !onCentredSheet(el) && !moving(el)) return box;
      if (last && (["top", "left", "width", "height"] as const).every((side) => last![side] === box[side]))
        return box;
    }
    last = box;
    if (clock() > until) return null;
    await nextFrame();
  }
};

/** What one press sends. */
const PRESS = ["pointerdown", "mousedown", "pointerup", "mouseup", "click"] as const;

/** Whether `at` is the target or inside it, as the page stands now. */
const lands = (target: ClickTarget, at: EventTarget | null) =>
  at instanceof Node && (isLocator(target) ? target.elements() : [target]).some((el) => el.contains(at));

/**
 * The mouse pressed at the middle of `box`, a box of this frame, as the page around it counts. False when the
 * press came down on something other than the target, which then heard nothing of it.
 */
const press = async (target: ClickTarget, box: DOMRect): Promise<boolean> => {
  // The keys go to the element clicked only while its frame has the focus.
  if (!document.hasFocus()) window.focus();
  const frameBox = window.frameElement?.getBoundingClientRect();
  const scale = frameBox ? frameBox.width / innerWidth : 1;
  let missed = false;
  const hear = (e: Event) => {
    if (e.type === "pointerdown") missed = !lands(target, e.target);
    if (!missed) return;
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
  return !missed;
};

type ClickOptions = Parameters<typeof userEvent.click>[1];
/** Clicks the target here if it can: false when the click is Playwright's (its options, or never ready). */
const clickHere = async (target: ClickTarget, options: ClickOptions): Promise<boolean> => {
  if (options && Object.keys(options).length > 0) return false;
  const until = clock() + PATIENCE;
  for (;;) {
    const box = await readyBoxOf(target, until);
    if (!box) return false;
    if (await press(target, box)) return true;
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
