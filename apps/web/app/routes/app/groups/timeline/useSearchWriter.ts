import { useCallback } from "react";
import { useNavigate } from "react-router";
import { useLatestSearch } from "~/components/ui";

/**
 * Changes the timeline's search string from the router's at the moment of
 * the call, a pending one first (an Undo seconds later sees what changed
 * since; a chip's x right after a day jump keeps the day), replacing the
 * history entry and keeping the scroll, as every filter does.
 */
export function useSearchWriter() {
  const latestSearch = useLatestSearch();
  const navigate = useNavigate();
  return useCallback(
    (change: (search: string) => string) => {
      void navigate({ search: change(latestSearch()) }, { replace: true, preventScrollReset: true });
    },
    [latestSearch, navigate],
  );
}
