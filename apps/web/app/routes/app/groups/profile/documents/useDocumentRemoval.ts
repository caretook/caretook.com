import type { ActionResult } from "~/lib/core/api";

import { useEffect, useState } from "react";
import { useFetcher } from "react-router";
import { FOR_USER_FIELD } from "~/lib/auth/refusedFor";

/**
 * A document sheet's Remove: posts to the sheet's own route for `userId`, and
 * closes the sheet once that removal succeeds. `removedHere` says this sheet
 * removed it (so its vanishing shows nothing rather than the gone notice);
 * `removed` once it is done; `refusal` is a refused Remove's error.
 */
export function useDocumentRemoval(close: () => void, userId: string) {
  const fetcher = useFetcher<ActionResult>();
  // Removing it here closes the sheet (rather than saying it's gone); a refused
  // Remove drops the mark, so a later removal elsewhere does say so.
  const [asked, setAsked] = useState(false);
  const result = fetcher.state === "idle" ? fetcher.data : undefined;
  const removed = asked && result?.ok === true;
  useEffect(() => {
    if (removed) close();
  }, [removed, close]);
  const remove = () => {
    setAsked(true);
    void fetcher.submit({ [FOR_USER_FIELD]: userId }, { method: "post" });
  };
  return {
    remove,
    removedHere: asked && !(result && !result.ok),
    removed,
    busy: fetcher.state !== "idle",
    refusal: result && !result.ok ? result.error : null,
  };
}
