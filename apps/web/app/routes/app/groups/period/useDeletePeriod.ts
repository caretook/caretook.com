import type { ActionResult } from "~/lib/core/api";

import { useCallback, useEffect } from "react";
import { useFetcher, useNavigate } from "react-router";

/** The page's delete intent, posted to its clientAction. */
export const DELETE_INTENT = "delete";

/**
 * Deletes the period through the page's clientAction, then goes to `listUrl`
 * (the page would only say it's gone). Call it in the page, not in its
 * actions: the live track can drop the period before the action answers,
 * which takes the actions away, and a fetcher there would never see its result.
 */
export function useDeletePeriod(listUrl: string) {
  const fetcher = useFetcher<ActionResult>();
  const navigate = useNavigate();
  const result = fetcher.state === "idle" ? fetcher.data : undefined;

  useEffect(() => {
    if (result?.ok) void navigate(listUrl, { replace: true });
  }, [result, navigate, listUrl]);

  const { submit } = fetcher;
  const remove = useCallback(() => void submit({ intent: DELETE_INTENT }, { method: "post" }), [submit]);
  return { remove, removeError: result && !result.ok ? result.error : null };
}
