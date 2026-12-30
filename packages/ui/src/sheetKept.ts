import { useCallback, useEffect, useRef } from "react";

// "Keep editing" calls off a close its caller has already made (a Cancel that
// left the route, held by the sheet), so whoever counts its close once has to
// be able to close again.
const listeners = new Set<() => void>();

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
    listeners.add(reopen);
    return () => void listeners.delete(reopen);
  }, []);
  return useCallback(() => {
    if (closed.current) return false;
    closed.current = true;
    return true;
  }, []);
}
