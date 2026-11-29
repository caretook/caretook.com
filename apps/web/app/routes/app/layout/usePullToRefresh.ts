import { useEffect, useState, useSyncExternalStore } from "react";

/** The installed app (opened from the home screen), which has no reload control of its own. */
export const STANDALONE_QUERY = "(display-mode: standalone)";

/**
 * What a pull does, and how far it must go: `reload` is a property so tests
 * can stub it (`window.location.reload` can't be). The finger travels twice
 * the indicator's distance (`DAMPING`), so `threshold` is about 140px of drag.
 */
export const pullRefresh = {
  reload: () => window.location.reload(),
  threshold: 70,
};

const DAMPING = 0.5;
/** How far the indicator follows the finger past the threshold. */
const MAX_PULL = 100;

export type PullState = { distance: number; armed: boolean; refreshing: boolean };

const IDLE: PullState = { distance: 0, armed: false, refreshing: false };

const subscribeStandalone = (onChange: () => void) => {
  const query = window.matchMedia(STANDALONE_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
};

/** True in the installed app; false in a browser tab and on the server. */
const useStandalone = () =>
  useSyncExternalStore(
    subscribeStandalone,
    () => window.matchMedia(STANDALONE_QUERY).matches,
    () => false,
  );

/** An open sheet, modal, confirm or menu popover: a pull there belongs to it. */
const overlayOpen = () => !!document.querySelector('dialog[open], [role="dialog"]');

/** The touch started inside a list or panel that has scrolled down from its own top. */
function insideScrolled(target: EventTarget | null) {
  for (let el = target instanceof Element ? target : null; el; el = el.parentElement) {
    if (el === document.body || el === document.documentElement) return false;
    if (el.scrollTop > 0) return true;
  }
  return false;
}

/**
 * Pull down to refresh, only in the installed app (a browser tab keeps its
 * own): a one-finger drag down that starts with the page at its top, outside
 * any overlay and any scrolled inner list, follows the finger; let go past
 * the threshold and the page reloads. Scrolling up mid-pull, a sideways drag
 * or a second finger drops it. Outside the installed app no listener is
 * attached. Listeners are passive: the page's own scrolling is never held up.
 */
export function usePullToRefresh(): PullState {
  const standalone = useStandalone();
  const [state, setState] = useState<PullState>(IDLE);
  useEffect(() => {
    if (!standalone) return;
    let start: { x: number; y: number } | null = null;
    let armed = false;
    const drop = () => {
      start = null;
      armed = false;
      setState(IDLE);
    };
    const onStart = (e: TouchEvent) => {
      // Every new touch, a rejected one too (a second finger), ends the gesture before it.
      drop();
      const touch = e.touches.length === 1 ? e.touches.item(0) : null;
      if (!touch || window.scrollY > 0 || overlayOpen() || insideScrolled(e.target)) return;
      start = { x: touch.clientX, y: touch.clientY };
    };
    const onMove = (e: TouchEvent) => {
      if (!start) return;
      const touch = e.touches.length === 1 ? e.touches.item(0) : null;
      if (!touch) return drop();
      const dy = touch.clientY - start.y;
      const dx = Math.abs(touch.clientX - start.x);
      if (window.scrollY > 0 || dy <= 0 || dx > dy) return drop();
      const distance = Math.min(dy * DAMPING, MAX_PULL);
      armed = distance >= pullRefresh.threshold;
      setState({ distance, armed, refreshing: false });
    };
    const onEnd = () => {
      if (!start) return;
      if (!armed) return drop();
      start = null;
      setState({ distance: pullRefresh.threshold, armed: true, refreshing: true });
      pullRefresh.reload();
    };
    const opts = { passive: true };
    window.addEventListener("touchstart", onStart, opts);
    window.addEventListener("touchmove", onMove, opts);
    window.addEventListener("touchend", onEnd, opts);
    window.addEventListener("touchcancel", drop, opts);
    return () => {
      window.removeEventListener("touchstart", onStart);
      window.removeEventListener("touchmove", onMove);
      window.removeEventListener("touchend", onEnd);
      window.removeEventListener("touchcancel", drop);
      setState(IDLE);
    };
  }, [standalone]);
  return state;
}
