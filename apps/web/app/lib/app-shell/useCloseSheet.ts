import { useCallback, useRef } from "react";
import { useLocation, useNavigate } from "react-router";

/**
 * Close a sheet by leaving its route: back, when the page that opens it did
 * (`openedFrom` reads the history state its link carried); otherwise (a
 * bookmark, a reload) `fallbackUrl` replaces it, so Back never reopens it.
 * Only the first call counts.
 */
export function useCloseSheet(openedFrom: (state: unknown) => boolean, fallbackUrl: string) {
  const navigate = useNavigate();
  const { state } = useLocation() as { state: unknown };
  const closed = useRef(false);
  return useCallback(() => {
    if (closed.current) return;
    closed.current = true;
    if (openedFrom(state)) void navigate(-1);
    else void navigate(fallbackUrl, { replace: true, preventScrollReset: true });
  }, [navigate, state, openedFrom, fallbackUrl]);
}
