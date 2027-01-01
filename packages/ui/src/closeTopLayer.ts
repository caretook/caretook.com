// The phone's Back over whatever is open (Android's button and edge swipe): one press closes one
// layer, the way that layer's own Escape does. A real Escape can't be sent from a page, and one
// key reaches more than the top layer (a text editor takes it, an open list lets it on to the
// sheet), so the top layer is found here and only it is asked.

/** React Aria's popovers: menus, lists, a button's small dialog. `data-exiting`: on its way out. */
const POPOVER = "[data-trigger]:not([data-exiting])";

/** The native modal dialog on top: the one a tap in the middle of the screen reaches, or its backdrop. */
function topDialog(): HTMLDialogElement | null {
  const open = [...document.querySelectorAll<HTMLDialogElement>("dialog:modal")];
  if (open.length < 2) return open[0] ?? null;
  for (const hit of document.elementsFromPoint(window.innerWidth / 2, window.innerHeight / 2)) {
    const dialog = hit.closest<HTMLDialogElement>("dialog:modal");
    if (dialog) return dialog;
  }
  return open.at(-1) ?? null;
}

const escape = (target: Element) =>
  target.dispatchEvent(
    new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true, cancelable: true }),
  );

/** As the browser does for Escape: ask (`cancel`), then close unless the dialog keeps itself open. */
function closeDialog(dialog: HTMLDialogElement) {
  // Its action is running: Escape does nothing either (`ConfirmDialog`'s `busy`).
  if (dialog.getAttribute("closedby") === "none") return;
  if (dialog.dispatchEvent(new Event("cancel", { cancelable: true }))) dialog.close();
}

function closePopover(popover: Element) {
  const field = document.activeElement;
  // A combo box's list, with the focus still in its field: leaving the field closes it, and nothing round it.
  if (field instanceof HTMLElement && field.getAttribute("role") === "combobox" && !popover.contains(field))
    return field.blur();
  escape(popover);
}

/**
 * A box that takes Escape before the layer it stands in does (a row open for editing in a scan's
 * check) says so with `data-escape-first`. The one in hand, else the last; none while it is off.
 */
const FIRST = "[data-escape-first]:not(:disabled)";
/** A calendar open inline (`InlineCalendars`): no layer of its own, but it closes before what it stands in. */
const CALENDAR = '[data-escape-first="calendar"]';

function closeCalendar(layer: Element | Document): boolean {
  const calendar = [...layer.querySelectorAll(CALENDAR)].at(-1);
  if (calendar) escape(calendar);
  return !!calendar;
}

function closeInside(layer: Element | Document): boolean {
  if (closeCalendar(layer)) return true;
  const inHand = document.activeElement;
  const box =
    inHand?.matches(FIRST) && layer.contains(inHand) ? inHand : [...layer.querySelectorAll(FIRST)].at(-1);
  if (box) escape(box);
  return !!box;
}

/**
 * Close the top layer: a menu, list or popover, else a box that takes Escape first, else a dialog, else a sheet
 * (which may ask "Discard changes?" first, and closing that question keeps editing). A calendar open inline in
 * one closes before it. False when nothing is open, so the press is the page's. A layer that refuses for now, or is already on its way out, still takes it.
 */
export function closeTopLayer(): boolean {
  const dialog = topDialog();
  const popover = [...(dialog ?? document).querySelectorAll(POPOVER)].at(-1);
  if (popover) {
    if (!closeCalendar(popover)) closePopover(popover);
    return true;
  }
  if (dialog) {
    if (!closeInside(dialog)) closeDialog(dialog);
    return true;
  }
  const sheets = [...document.querySelectorAll('[data-sheet="overlay"]')];
  const sheet = sheets.filter((one) => !one.hasAttribute("data-closing")).at(-1);
  if (sheets.length ? sheet && closeInside(sheet) : closeInside(document)) return true;
  // React Aria hears it on the sheet itself, so no field in it can take it first.
  if (sheet) escape(sheet.querySelector('[data-sheet="panel"]') ?? sheet);
  return sheets.length > 0;
}
