// Whether a finger (or a mouse button) is down on the page. Live rows wait for
// it to lift (`flushResults`, ./index): a row coming or going mid-press moves
// the others, so the finger lifts over another element than it went down on, and
// the browser makes no click of it: the tap is lost (B-3319). The minute's
// turn and anyone's synced change could do that to a row's ⋯.

/** The longest a press holds rows back, ms: a tap is far shorter, and a long press isn't one. */
export const PRESS_HOLD_MS = 700;
/** How long after the finger lifts its click may still come, ms (a phone sends it a moment later). */
const CLICK_WAIT_MS = 100;

/** When the hold ends at the latest (`performance.now()`), 0 with nothing pressed. */
let heldUntil = 0;

const press = () => {
  heldUntil = performance.now() + PRESS_HOLD_MS;
};
const lift = () => {
  heldUntil = Math.min(heldUntil, performance.now() + CLICK_WAIT_MS);
};
const release = () => {
  heldUntil = 0;
};

const followed = new WeakSet<EventTarget>();

/** Follow the page's presses (once per `page`; nothing where there are no events, on the server). */
export const followPresses = (page: Partial<EventTarget> | undefined = globalThis.window) => {
  if (!page?.addEventListener || followed.has(page as EventTarget)) return;
  followed.add(page as EventTarget);
  const options = { capture: true, passive: true };
  page.addEventListener("pointerdown", press, options);
  page.addEventListener("pointerup", lift, options);
  page.addEventListener("click", release, options);
  // The press became a scroll.
  page.addEventListener("pointercancel", release, options);
};

/** A press is under way (or its click still to come): rows wait. */
export const isPressing = () => performance.now() < heldUntil;
