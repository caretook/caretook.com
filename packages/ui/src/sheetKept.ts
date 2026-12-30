import { useCallback, useEffect, useRef } from "react";

// "Keep editing" calls off a close its caller has already made (a Cancel that
// left the route, held by the sheet), so whoever counts its close once has to
// be able to close again.
const listeners = new Set<() => void>();

/** Hear of the next "Keep editing"s; returns the way to stop. */
export function onSheetKept(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** The person chose "Keep editing". */
export const sheetKept = () => {
  for (const listener of listeners) listener();
};

/**
 * For a caller whose close must count once (a save and a dismissal together
 * would go back twice): the function answers true the first time, then false,
 * until the sheet is kept.
 */
export function useCloseLatch(): () => boolean {
  const closed = useRef(false);
  useEffect(() => {
    const reopen = () => {
      closed.current = false;
    };
    return onSheetKept(reopen);
  }, []);
  return useCallback(() => {
    if (closed.current) return false;
    closed.current = true;
    return true;
  }, []);
}
