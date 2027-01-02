import type { RefObject } from "react";
import type { Blocker, BlockerFunction } from "react-router";

import { useCallback, useContext, useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import {
  NavigationType,
  UNSAFE_DataRouterContext,
  UNSAFE_DataRouterNavigationContext,
  useBlocker,
} from "react-router";
import { isSamePage } from "./samePage";
import { sheetKept } from "./sheetKept";

// A sheet's exit, owned here so none of its callers change. A dismissal
// (Close, Escape, a tap outside) plays the exit and then tells the caller; a
// navigation that changes the path is held for the exit and then let go (not
// one that only renames the page: `isSamePage`). A link followed while a
// dismissal's exit plays goes after the close: the caller closes first (a
// route sheet goes back), then the link opens from the page under the sheet,
// so the history keeps no closed sheet and the new page mounts afresh.
// Under "reduce motion" nothing is held. The router takes one blocker at a
// time and sheets stack, so only the topmost open sheet holds.

/** `open`, the exit playing, or played and waiting for the caller or router to remove it. */
type Phase = "open" | "exiting" | "gone";

/** A sheet still here this long after its exit, with no navigation under way, comes back. */
export const STILL_HERE_MS = 300;

let openSheets: readonly string[] = [];
const listeners = new Set<() => void>();
const setOpenSheets = (next: readonly string[]) => {
  openSheets = next;
  for (const listener of listeners) listener();
};
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};
const topmost = () => openSheets.at(-1) ?? null;
const noSheet = () => null;

/** Each open sheet's "would this lose changes?": a path change takes the sheets under the top one too. */
const sheetChanges = new Map<string, () => boolean>();
const changedUnder = (id: string) =>
  openSheets.some((sheet) => sheet !== id && sheetChanges.get(sheet)?.() === true);

const animates = () => window.matchMedia("(prefers-reduced-motion: no-preference)").matches;

/** The longest transition computed on the panel or the overlay around it (the one that fades), in ms. */
export function exitMs(panel: Element | null) {
  if (!panel) return 0;
  const overlay = panel.closest('[data-sheet="overlay"]');
  const durations = [panel, overlay].flatMap((el) =>
    el
      ? getComputedStyle(el)
          .transitionDuration.split(",")
          .map((s) => parseFloat(s) * 1000)
      : [],
  );
  return Math.max(0, ...durations);
}

/** While the exit plays, a key or a submit in the sheet can't start anything (a save runs once). */
function useInertWhileClosing(panelRef: RefObject<HTMLElement | null>, closing: boolean) {
  useEffect(() => {
    const panel = panelRef.current;
    if (!closing || !panel) return;
    const swallow = (e: Event) => {
      if (e instanceof KeyboardEvent && e.key !== "Enter" && e.key !== " ") return;
      e.preventDefault();
      e.stopPropagation();
    };
    panel.addEventListener("keydown", swallow, true);
    panel.addEventListener("submit", swallow, true);
    return () => {
      panel.removeEventListener("keydown", swallow, true);
      panel.removeEventListener("submit", swallow, true);
    };
  }, [panelRef, closing]);
}

export function useSheetExit({
  isOpen,
  onOpenChange,
  panelRef,
  hasChanges,
}: {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  panelRef: RefObject<HTMLElement | null>;
  /** Asked before a dismissal or a held navigation: true opens "Discard changes?". */
  hasChanges?: () => boolean;
}) {
  const id = useId();
  const [phase, setPhaseState] = useState<Phase>("open");
  const phaseRef = useRef<Phase>("open");
  const discarded = useRef(false);
  /** Counts the Discards that went with no exit (reduced motion): each may yet find the sheet kept open. */
  const [wentAtOnce, setWentAtOnce] = useState(0);
  /** How the held navigation was made: only a new page (PUSH) waits for the close. */
  const heldAction = useRef<NavigationType | null>(null);
  /** A dismissal started this exit (Close, Escape, a tap outside, or the Discard it asked). */
  const closeAsked = useRef(false);
  /** The caller was told to close with a navigation still held: it goes once the sheet has. */
  const afterClose = useRef(false);
  /** The exit has ended and told the caller to close: the sheet is on its way out. */
  const closeSent = useRef(false);
  /**
   * How many of the caller's `onOpenChange(false)` calls are running. A caller
   * whose close is a plain `navigate(url)` (a PUSH, checked by the router before
   * `navigate` returns) would otherwise be held as if it were a link the person
   * tapped: it would replace the link held before it, or wait out
   * `STILL_HERE_MS`. A count, so a close inside a close still counts.
   */
  const ownCloses = useRef(0);
  const setPhase = useCallback((next: Phase) => {
    if (next === "open") {
      discarded.current = false;
      closeAsked.current = false;
      afterClose.current = false;
      closeSent.current = false;
    }
    phaseRef.current = next;
    setPhaseState(next);
  }, []);
  const held = useRef<Blocker | null>(null);
  const latest = useRef({ isOpen, onOpenChange, hasChanges });
  useEffect(() => {
    latest.current = { isOpen, onOpenChange, hasChanges };
  });
  const [asking, setAskingState] = useState(false);
  const askingRef = useRef(false);
  const setAsking = useCallback((next: boolean) => {
    askingRef.current = next;
    setAskingState(next);
  }, []);
  const wouldAsk = useCallback(() => !discarded.current && (latest.current.hasChanges?.() ?? false), []);
  const leavingLoses = useCallback(
    () => wouldAsk() || (!discarded.current && changedUnder(id)),
    [wouldAsk, id],
  );

  useEffect(() => {
    if (!isOpen) return;
    sheetChanges.set(id, wouldAsk);
    setOpenSheets([...openSheets, id]);
    return () => {
      sheetChanges.delete(id);
      setOpenSheets(openSheets.filter((sheet) => sheet !== id));
    };
  }, [isOpen, id, wouldAsk]);

  // Opened again after an exit.
  useEffect(() => {
    if (isOpen && phaseRef.current === "gone") setPhase("open");
    // Closed with no exit (reduced motion), so the phase never left "open".
    if (!isOpen) discarded.current = false;
    if (!isOpen && askingRef.current) setAsking(false);
  }, [isOpen, setPhase, setAsking]);

  // The exit's end: the latest held navigation goes, else the caller hears.
  // Read from the router too: a tap just before the end can be held before
  // the hold has rendered (`onHeld`).
  const router = useContext(UNSAFE_DataRouterContext)?.router;
  useEffect(() => {
    if (phase !== "exiting") return;
    const timer = setTimeout(() => {
      setPhase("gone");
      const blocker =
        held.current ?? [...(router?.state.blockers.values() ?? [])].find((b) => b.state === "blocked");
      held.current = null;
      /** The caller's close, never held itself (`ownCloses`). */
      const close = () => {
        ownCloses.current++;
        try {
          latest.current.onOpenChange(false);
        } finally {
          ownCloses.current--;
        }
      };
      if (blocker?.state === "blocked" && closeAsked.current && heldAction.current === NavigationType.Push) {
        // Kept blocked through the close's own navigation (`NavigationHold`) and let go as the sheet leaves.
        afterClose.current = true;
        closeSent.current = true;
        if (latest.current.isOpen) close();
      } else if (blocker?.state === "blocked") blocker.proceed();
      else if (latest.current.isOpen) {
        closeSent.current = true;
        close();
      }
    }, exitMs(panelRef.current));
    return () => clearTimeout(timer);
  }, [phase, panelRef, setPhase, router]);

  // A caller that kept the sheet open, or a navigation that left it mounted.
  // A link held for a close the caller didn't make goes instead.
  const navigation = useContext(UNSAFE_DataRouterNavigationContext)?.navigation?.state ?? "idle";
  useEffect(() => {
    if (phase !== "gone" || !isOpen || navigation !== "idle") return;
    const timer = setTimeout(() => {
      const pending = afterClose.current;
      setPhase("open");
      if (!pending) return;
      for (const blocker of router?.state.blockers.values() ?? [])
        if (blocker.state === "blocked") blocker.proceed();
    }, STILL_HERE_MS);
    return () => clearTimeout(timer);
  }, [phase, isOpen, navigation, setPhase, router]);

  // The same with no exit (reduced motion), where the phase never left "open": a sheet still here asks again.
  useEffect(() => {
    if (!wentAtOnce || !isOpen || navigation !== "idle") return;
    const timer = setTimeout(() => (discarded.current = false), STILL_HERE_MS);
    return () => clearTimeout(timer);
  }, [wentAtOnce, isOpen, navigation]);

  useInertWhileClosing(panelRef, phase !== "open");

  const dismiss = useCallback(
    (open: boolean) => {
      if (open) return latest.current.onOpenChange(open);
      if (phaseRef.current === "open") closeAsked.current = true;
      if (phaseRef.current === "open" && wouldAsk()) return setAsking(true);
      if (!animates()) {
        // Only an exit reads it, and there is none.
        closeAsked.current = false;
        return latest.current.onOpenChange(open);
      }
      if (phaseRef.current === "open") setPhase("exiting");
    },
    [setPhase, setAsking, wouldAsk],
  );
  const shouldHold = useCallback<BlockerFunction>(
    ({ currentLocation, nextLocation, historyAction }) => {
      // The caller's own close is never held (`ownCloses`).
      if (ownCloses.current > 0) return false;
      // A link tapped after the exit, while the caller's close is still under way, waits for it too.
      const closing =
        phaseRef.current === "gone" && closeSent.current && historyAction === NavigationType.Push;
      const holds =
        (phaseRef.current !== "gone" || closing) &&
        currentLocation.pathname !== nextLocation.pathname &&
        !isSamePage(currentLocation.pathname, nextLocation, historyAction) &&
        (animates() || leavingLoses());
      if (holds) heldAction.current = historyAction;
      // Set now, not when the hold renders: the close's navigation may complete first.
      if (holds && closing) afterClose.current = true;
      return holds;
    },
    [leavingLoses],
  );
  const onHeld = useCallback(
    (blocker: Blocker) => {
      held.current = blocker;
      // Held behind the caller's close (`shouldHold`): it goes as the sheet leaves.
      if (phaseRef.current === "gone") return;
      if (askingRef.current) {
        if (leavingLoses()) return;
        // What it asked about is gone (the record was deleted elsewhere).
        setAsking(false);
      }
      if (phaseRef.current === "open" && leavingLoses()) return setAsking(true);
      if (!animates()) {
        held.current = null;
        if (blocker.state === "blocked") blocker.proceed();
        return;
      }
      if (phaseRef.current === "open") setPhase("exiting");
    },
    [setPhase, setAsking, leavingLoses],
  );

  // "Keep editing": the sheet stays and a held navigation is called off.
  const keepEditing = useCallback(() => {
    if (!askingRef.current) return;
    setAsking(false);
    closeAsked.current = false;
    const blocker = held.current;
    held.current = null;
    if (blocker?.state === "blocked") blocker.reset();
    sheetKept();
  }, [setAsking]);

  // "Discard": the close that was asked about goes ahead, with its exit.
  const discard = useCallback(() => {
    setAsking(false);
    discarded.current = true;
    if (animates()) return setPhase("exiting");
    closeAsked.current = false;
    setWentAtOnce((n) => n + 1);
    const blocker = held.current;
    held.current = null;
    if (blocker?.state === "blocked") blocker.proceed();
    else latest.current.onOpenChange(false);
  }, [setAsking, setPhase]);

  // Whatever removed the hold (the caller closing the sheet) took the exit with it.
  const onReleased = useCallback(() => {
    held.current = null;
    if (askingRef.current) setAsking(false);
  }, [setAsking]);

  const keepsHeld = useCallback(() => afterClose.current, []);

  const inDataRouter = useContext(UNSAFE_DataRouterContext) !== null;
  const isTopmost = useSyncExternalStore(subscribe, topmost, noSheet) === id;
  return {
    closing: phase !== "open",
    dismiss,
    asking,
    keepEditing,
    discard,
    hold: inDataRouter && isOpen && isTopmost ? { shouldHold, onHeld, onReleased, keepsHeld } : null,
  };
}

/** Rendered only by the topmost open sheet: the router's one blocker. */
export function NavigationHold({
  shouldHold,
  onHeld,
  onReleased,
  keepsHeld,
}: {
  shouldHold: BlockerFunction;
  onHeld: (blocker: Blocker) => void;
  onReleased: () => void;
  /** True while the caller's close runs ahead of a held navigation. */
  keepsHeld: () => boolean;
}) {
  // A caller may navigate and close in one go: unmounting would drop the held
  // navigation, so it goes now. Declared before `useBlocker`, whose cleanup
  // unregisters the blocker, and read from the router, as this render may
  // never have seen it blocked.
  const router = useContext(UNSAFE_DataRouterContext)?.router;
  useEffect(
    () => () => {
      onReleased();
      for (const held of router?.state.blockers.values() ?? []) {
        if (held.state === "blocked") held.proceed();
      }
    },
    [router, onReleased],
  );
  // A navigation that completes drops whatever is held, even one that only
  // renamed the page or the caller's own close: what was held while it loaded
  // is held still.
  useEffect(() => {
    if (!router) return;
    let { location, blockers } = router.state;
    return router.subscribe((next) => {
      if (
        next.location !== location &&
        (keepsHeld() || isSamePage(location.pathname, next.location, next.historyAction))
      )
        for (const [key, held] of blockers) if (held.state === "blocked") next.blockers.set(key, held);
      ({ location, blockers } = next);
    });
  }, [router, keepsHeld]);
  const blocker = useBlocker(shouldHold);
  useEffect(() => {
    if (blocker.state === "blocked") onHeld(blocker);
  }, [blocker, onHeld]);
  return null;
}
