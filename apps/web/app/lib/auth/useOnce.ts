import { useCallback, useRef } from "react";

/**
 * One request at a time: runs the async request it's given, and ignores any
 * call made while one is out. It frees itself when that one finishes or
 * throws (the error still reaches the caller). A ref decides, not state:
 * state only lands on the next render, which two quick taps can beat.
 */
export function useOnce() {
  const pending = useRef(false);
  return useCallback(async (request: () => Promise<void>) => {
    if (pending.current) return;
    pending.current = true;
    try {
      await request();
    } finally {
      pending.current = false;
    }
  }, []);
}
