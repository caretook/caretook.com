// The one toast queue, on React Aria's `ToastQueue`. Screens call `toast(...)`
// and `dismissToast(id)`; `ToastRegion` (Toast.tsx), mounted once in an app's
// frame, shows them. The newest three show together, each with
// its own actions, time and x; older ones wait behind them and come back, with
// their full time, as a shown one goes. Module state, so a toast outlives the
// screen that showed it.

import type { QueuedToast } from "react-aria-components";

import { UNSTABLE_ToastQueue as ToastQueue } from "react-aria-components";
import { KIT_WORDS } from "./kitWords";

/** The most toasts shown at once (one fading out isn't counted). */
export const MAX_TOASTS = 3;
/** How long a toast stays, by default (React Aria asks for 5 s or more). */
export const TOAST_TIMEOUT = 10_000;
/** How long one with Undo stays, by default. */
export const UNDO_TOAST_TIMEOUT = 20_000;

export type ToastAction = { label: string; onAction: () => void };

export type ToastOptions = {
  message: string;
  /** One action button; it runs once and closes the toast. */
  action?: ToastAction;
  /** A second action, after `action`, drawn quieter (a nudge's Don't ask again); it too runs once and closes the toast. */
  secondAction?: ToastAction;
  /** An Undo button (before `action`): it runs once and closes the toast. */
  undo?: () => void;
  /** The Undo button's word; unset, the kit's English (an app's own queue passes its word). */
  undoLabel?: string;
  /** Milliseconds until it closes itself (paused while hovered or focused); `null` stays until dismissed or used. */
  timeout?: number | null;
  /**
   * A nudge or tip: only the newest of these shows, the others wait for it to go; a "first" one goes before the rest, however new.
   * None shows while any other toast (not fading out) is up; one sent back to wait returns with its full time.
   */
  nudge?: boolean | "first";
  /** Data hooks on the toast (`data-*`). */
  data?: Record<`data-${string}`, string>;
  /**
   * Runs once when the toast goes for good, however it goes: dismissed with
   * its x, used, timed out or closed by `dismissToast` (a shown one after its
   * fade). Not on `clearToasts`.
   */
  onClose?: () => void;
};

export type ToastContent = Pick<ToastOptions, "message" | "data" | "nudge"> & {
  /** In the order shown; `second` marks the `secondAction`. */
  actions: (ToastAction & { second?: boolean })[];
};

/** The toasts on screen (their components set them), by key, with their elements. */
const shown = new Map<string, HTMLElement>();
/** The toasts fading out: each stays in the queue until its own fade ends. */
const exiting = new Set<string>();
const exitListeners = new Set<() => void>();
const exitsChanged = () => exitListeners.forEach((l) => l());
/** Told before a toast on screen goes back to waiting (a newer one takes its place). */
let onHide: ((toast: HTMLElement) => void) | null = null;

/** Those to show, of all of them newest first: the newest `MAX_TOASTS`, one nudge among them (a "first" one before any other; none while another toast is up), and any fading out. */
function pick(all: QueuedToast<ToastContent>[]) {
  let room = MAX_TOASTS;
  const otherUp = all.some(({ key, content }) => !content.nudge && !exiting.has(key));
  const nudges = otherUp ? [] : all.filter(({ key, content }) => content.nudge && !exiting.has(key));
  const nudge = nudges.find(({ content }) => content.nudge === "first") ?? nudges[0];
  return all.filter(({ key, content }) => {
    if (exiting.has(key)) return true;
    if (room === 0 || (content.nudge && key !== nudge?.key)) return false;
    room--;
    return true;
  });
}

/**
 * React Aria's queue, but closing a toast on screen (dismissed, used or timed
 * out) first plays its fade out (`finishExit`), so no store read sees it gone
 * early; closing one already fading changes nothing. Anything else closes at
 * once. A fading toast takes no other's place.
 */
class FadingQueue extends ToastQueue<ToastContent> {
  /** The region is hovered or has focus: no toast's time runs, one that comes meanwhile too. */
  paused = false;

  close(key: string) {
    if (exiting.has(key)) return;
    if (!shown.has(key)) return super.close(key);
    exiting.add(key);
    exitsChanged();
  }

  finish(key: string) {
    if (!exiting.delete(key)) return;
    exitsChanged();
    super.close(key);
  }

  /** Narrow React Aria's list (every toast: it has no limit) to those shown. */
  narrow() {
    this.visibleToasts = pick(this.visibleToasts);
    if (!this.visibleToasts.length) this.paused = false;
    const visible = new Set(this.visibleToasts.map(({ key }) => key));
    for (const [key, el] of shown) if (!visible.has(key)) onHide?.(el);
  }

  pauseAll() {
    this.paused = true;
    super.pauseAll();
  }

  resumeAll() {
    this.paused = false;
    // A timer already running would be started twice, and pausing then stops only one of the two.
    super.pauseAll();
    super.resumeAll();
  }
}

export const queue: FadingQueue = new FadingQueue({
  wrapUpdate: (update) => {
    queue.narrow();
    update();
  },
});

/** Show a toast; returns its id, for `dismissToast`. */
export function toast({
  message,
  action,
  secondAction,
  undo,
  undoLabel = KIT_WORDS.undo,
  timeout = undo ? UNDO_TOAST_TIMEOUT : TOAST_TIMEOUT,
  nudge,
  data,
  onClose,
}: ToastOptions): string {
  const actions = [
    ...(undo ? [{ label: undoLabel, onAction: undo }] : []),
    ...(action ? [action] : []),
    ...(secondAction ? [{ ...secondAction, second: true }] : []),
  ];
  return queue.add({ message, nudge, data, actions }, { onClose, ...(timeout === null ? {} : { timeout }) });
}

/** Close a toast, shown or waiting (its fade plays when shown). Nothing for one already gone. */
export function dismissToast(id: string) {
  queue.close(id);
}

/** Close every toast at once (tests, between screens). */
export function clearToasts() {
  exiting.clear();
  exitsChanged();
  queue.clear();
}

/** Run one of a toast's actions: once, closing the toast first. */
export function runToastAction(toastItem: QueuedToast<ToastContent>, action: ToastAction) {
  if (!queue.visibleToasts.some((t) => t.key === toastItem.key) || isExiting(toastItem.key)) return;
  queue.close(toastItem.key);
  action.onAction();
}

/** A toast's component says it is on screen; the returned function, that it has left. */
export function markShown(key: string, el: HTMLElement) {
  shown.set(key, el);
  return () => {
    shown.delete(key);
    queue.finish(key);
  };
}

/** The fade out has ended: close it for good. */
export const finishExit = (key: string) => queue.finish(key);

/** The region's listener for a toast on screen about to wait again. */
export function setOnHide(listener: ((toast: HTMLElement) => void) | null) {
  onHide = listener;
}

export const subscribeExit = (listener: () => void) => {
  exitListeners.add(listener);
  return () => void exitListeners.delete(listener);
};

/** The toast with this id is fading out (for `useSyncExternalStore` too). */
export const isExiting = (id: string) => exiting.has(id);
