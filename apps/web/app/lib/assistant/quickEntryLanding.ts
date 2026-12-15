// A save (or Edit) in quick entry that opens an entry's page, keeping the
// phone's keyboard up until the page's empty field has focus: begun in the
// tap, taken by the page that opens. Module state, like `quickEntryOpen`:
// the box and the page share no parent that outlives the navigation. No
// React and no device queries.

/** How long a landing waits for its page, then for the page's field. */
const LANDING_MS = 3000;

let landing: { field: HTMLInputElement; taken: boolean; timer: ReturnType<typeof setTimeout> } | null = null;

/**
 * A text field nobody sees: on screen (iOS raises no keyboard for one that isn't), 16 px so iOS doesn't zoom.
 * It's outside the quick entry sheet, whose containment pulls focus back into
 * the box and makes what's added to the page inert. React Aria's top-layer
 * mark (its toasts') exempts it from both, so it can hold focus from the tap
 * on, with the sheet open, closing or gone. A close then has no focus to send
 * to the opener.
 */
const hiddenField = () => {
  const field = document.createElement("input");
  field.type = "text";
  field.tabIndex = -1;
  field.autocomplete = "off";
  field.dataset.landingField = "";
  field.dataset.reactAriaTopLayer = "true";
  Object.assign(field.style, {
    position: "fixed",
    top: "0",
    left: "0",
    width: "1px",
    height: "1px",
    padding: "0",
    border: "0",
    outline: "none",
    opacity: "0",
    fontSize: "16px",
    pointerEvents: "none",
  });
  return field;
};

/**
 * Begin a landing, for the next entry page to take: call it in the tap's (or
 * Enter's) own handler, before any `await`. iOS raises or keeps the keyboard
 * only for a `focus()` inside that handler, so a hidden stand-in takes focus
 * until the page's field can. `openQuickEntry` chose against a stand-in
 * because its sheet mounts inside the tap; the entry page can't, as it opens
 * after the write, a navigation and its loader's reads. Focus goes back to
 * `box` if no page takes the landing in time.
 */
export const beginLanding = (box?: HTMLElement | null) => {
  releaseLanding();
  const field = hiddenField();
  const expire = () => releaseLanding(landing?.taken ? null : box);
  document.body.append(field);
  landing = { field, taken: false, timer: setTimeout(expire, LANDING_MS) };
  field.focus({ preventScroll: true });
};

/** Whether a landing waits for a page: only a look, so a render may ask. */
export const landingWaits = () => !!landing && !landing.taken;

/** Take the landing: true once, for the page that takes it. */
export const takeLanding = () => {
  if (!landing || landing.taken) return false;
  landing.taken = true;
  return true;
};

/**
 * Move the keyboard to `el`, the taken landing's field, then drop the hidden
 * one (which stays if `el` couldn't take focus). Nothing once it's been
 * released: by then the person may be elsewhere.
 */
export const handOver = (el: HTMLElement) => {
  if (!landing?.taken) return;
  el.focus();
  if (document.activeElement === el) releaseLanding();
};

/**
 * Drop the landing and its hidden field (nothing opens, or nothing there to
 * write in). Its focus goes to `box` first, when there's one; focus that has
 * since gone elsewhere stays there.
 */
export const releaseLanding = (box?: HTMLElement | null) => {
  if (!landing) return;
  if (box && document.activeElement === landing.field) box.focus();
  const { field, timer } = landing;
  landing = null;
  clearTimeout(timer);
  field.remove();
};
