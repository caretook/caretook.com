import { createContext, useCallback, useContext, useEffect, useState } from "react";

/** How long a print asked for waits for the page's photos before printing without them. */
export const PRINT_WAIT_MS = 5_000;

/** Holds the page's Print until the function it returns is called. */
type Hold = () => () => void;

const HoldPrint = createContext<Hold>(() => () => undefined);
export const HoldPrintProvider = HoldPrint.Provider;

/** Holds the page's Print while `waiting`: what this part prints isn't drawn yet. */
export function useHoldPrint(waiting: boolean) {
  const hold = useContext(HoldPrint);
  useEffect(() => (waiting ? hold() : undefined), [hold, waiting]);
}

/**
 * Print (`usePrint`'s `print`) for a page whose parts may hold it
 * (`HoldPrintProvider`, `useHoldPrint`). With nothing held it prints straight
 * from the tap, which a phone's browser may ask of it; else `waiting` until
 * the last part is drawn, or `PRINT_WAIT_MS` at most, then it prints by
 * itself. `cancel` drops a waiting print.
 */
export function usePrintWhenReady(print: () => void) {
  const [held, setHeld] = useState(0);
  const [waiting, setWaiting] = useState(false);
  const hold = useCallback<Hold>(() => {
    setHeld((n) => n + 1);
    return () => setHeld((n) => n - 1);
  }, []);
  const ready = held === 0;
  useEffect(() => {
    if (!waiting) return;
    // Drawn: once the page has laid it out.
    const timer = setTimeout(
      () => {
        setWaiting(false);
        print();
      },
      ready ? 50 : PRINT_WAIT_MS,
    );
    return () => clearTimeout(timer);
  }, [waiting, ready, print]);
  return {
    hold,
    waiting,
    print: () => (ready ? print() : setWaiting(true)),
    cancel: useCallback(() => setWaiting(false), []),
  };
}
