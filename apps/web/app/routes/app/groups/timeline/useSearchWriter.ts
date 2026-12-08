import { useCallback, useEffect, useRef } from "react";
import { useLocation, useNavigate } from "react-router";

/**
 * Changes the timeline's search string from the one in the URL at the
 * moment of the call (an Undo seconds later sees what changed since),
 * replacing the history entry and keeping the scroll, as every filter does.
 */
export function useSearchWriter() {
  const { search } = useLocation();
  const navigate = useNavigate();
  const latest = useRef(search);
  useEffect(() => {
    latest.current = search;
  }, [search]);
  return useCallback(
    (change: (search: string) => string) => {
      const next = change(latest.current);
      latest.current = next;
      void navigate({ search: next }, { replace: true, preventScrollReset: true });
    },
    [navigate],
  );
}
