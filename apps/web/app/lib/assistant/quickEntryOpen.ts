import { useEffect, useSyncExternalStore } from "react";
import { flushSync } from "react-dom";
import { nativePlatform } from "../native/platform";

// Whether the quick entry sheet is open, and whether the frame offers it:
// module state, like the toast queue, so the opener (the /app frame's header
// button) needn't sit under the group layout that mounts the sheet
// (`QuickEntrySheet`). Its own module, not the quick entry folder's index
// (B-1071): the /app shell imports it, and the index brings the box, which
// reaches the device queries and, through them, yjs.

let open = false;
let offered = false;
const listeners = new Set<() => void>();
const notify = () => {
  for (const listener of listeners) listener();
};
const setOpen = (next: boolean) => {
  if (open === next) return;
  open = next;
  notify();
};
const setOffered = (next: boolean) => {
  if (offered === next) return;
  offered = next;
  notify();
};
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};
const isOpen = () => open;
const isOffered = () => offered;
const no = () => false;

// Asking the sheet to get ready (`warmQuickEntry`): a signal, not a state, so
// each group layout's sheet hears it while it's mounted.
const warmers = new Set<() => void>();

/**
 * Get the quick entry sheet ready to open, as an opener is pressed (its
 * `pointerdown`, before the click): the group layout's sheet opens the box's
 * device reads now (`QuickEntrySheet`), if it hasn't on idle already.
 */
export const warmQuickEntry = () => {
  for (const warm of warmers) warm();
};
/** Hear `warmQuickEntry` (the sheet); returns the cleanup. */
export const onWarmQuickEntry = (warm: () => void) => {
  warmers.add(warm);
  return () => void warmers.delete(warm);
};

// The sheet's field, as the mounted sheet hands it over (`holdQuickEntryField`).
let field: (() => HTMLElement | null) | null = null;

/** The sheet hands over its field while mounted, for `openQuickEntry` to focus; returns the cleanup. */
export const holdQuickEntryField = (get: () => HTMLElement | null) => {
  field = get;
  return () => {
    if (field === get) field = null;
  };
};

/**
 * Run `focus` once the sheet may take it: at once, but in the iPhone app after
 * the sheet has been drawn. Focusing the field there brings up the keyboard,
 * which holds the page for about 300 ms, so focused first the tap showed
 * nothing until then. Whoever focuses the opening sheet's field goes through it.
 */
export const afterSheetPaints = (focus: () => void) => {
  if (nativePlatform() !== "ios") focus();
  // The frame that draws the sheet, then the next, by which the phone has it.
  else requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(focus)));
};

/**
 * Watch for a press on something in the sheet other than its field, from now until `stop`: it wins over a focus
 * still on its way to the field. A key's or a screen reader's press is a click alone. A press outside the panel is the opener's own second tap (`useOpeningTapGuard`).
 */
export const watchForPress = (get: () => HTMLElement | null) => {
  let came = false;
  const onPress = ({ target }: Event) => {
    if (!(target instanceof Element) || !target.closest('[data-sheet="panel"]')) return;
    if (get()?.contains(target)) return;
    came = true;
    stop();
  };
  const stop = () => {
    for (const type of ["pointerdown", "click"]) window.removeEventListener(type, onPress, true);
  };
  for (const type of ["pointerdown", "click"]) window.addEventListener(type, onPress, true);
  return { came: () => came, stop };
};

/**
 * Open the quick entry sheet (on a group page; elsewhere nothing shows it)
 * with its field focused, the one way every opener opens it (Jot, Add an
 * entry, the keys). iOS raises the keyboard only for a `focus()` inside the
 * tap's own handler, so the open renders at once (`flushSync`: the sheet
 * mounts its window and field in that render, and its focus effects run
 * before `flushSync` returns) and the field takes focus right after, still in
 * the handler. Chosen over focusing a hidden stand-in field and moving focus
 * once the sheet mounts: the field is there synchronously, so there's
 * nothing to hand over. The iPhone app alone shows the sheet first
 * (`afterSheetPaints`): Capacitor turns off its web view's rule about the
 * tap's handler (`setKeyboardShouldRequireUserInteraction(false)` in its
 * CAPBridgeViewController), so the keyboard comes up from a later focus too.
 * Called again while open, it brings focus back to the field at once
 * (Cmd/Ctrl+K in the sheet, a second tap).
 */
export const openQuickEntry = () => {
  const again = open;
  resumed = false;
  flushSync(() => setOpen(true));
  const focus = () => {
    if (open) field?.()?.focus();
  };
  if (again) return focus();
  const press = watchForPress(() => field?.() ?? null);
  afterSheetPaints(() => {
    press.stop();
    if (!press.came()) focus();
  });
};
/** Whether the sheet is open because it came back (`resumeQuickEntry`), not by an opener. */
let resumed = false;
export const quickEntryResumed = () => resumed;
/**
 * Bring the sheet back after a page it left for (a scanned label's full form), where the frame offers it: with
 * no keyboard, since what waits in it is looked at first.
 */
export const resumeQuickEntry = () => {
  if (open || !offered) return;
  resumed = true;
  setOpen(true);
};
/** Close the quick entry sheet. */
export const closeQuickEntry = () => setOpen(false);
/** Whether the quick entry sheet is open, now. */
export const quickEntryIsOpen = isOpen;
/** Whether the frame offers quick entry here, now. */
export const quickEntryIsOffered = isOffered;
/** Whether the quick entry sheet is open, live. */
export const useQuickEntryOpen = () => useSyncExternalStore(subscribe, isOpen, no);
/** Whether the frame offers quick entry here (its keys follow it), live. */
export const useQuickEntryOffered = () => useSyncExternalStore(subscribe, isOffered, no);

/** Hold the offer while `on` (exported for the unit test; the hook below is the API). */
export const offerQuickEntry = (on: boolean) => {
  setOffered(on);
  return () => setOffered(false);
};

/**
 * The frame says whether it offers quick entry here (its header button: on
 * group routes, not in the easy frame); the shortcut follows it.
 */
export function useOfferQuickEntry(on: boolean) {
  useEffect(() => offerQuickEntry(on), [on]);
}
