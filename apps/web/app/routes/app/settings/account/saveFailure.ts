import type { ActionResult } from "~/lib/core/api";

import { toActionResult } from "~/lib/core/api";

/** The account cards' failed save: the server's refusal, else no connection. */
export const saveFailure = (e: unknown): ActionResult => {
  try {
    return toActionResult(e);
  } catch {
    return { ok: false, error: "Couldn't save that. Check your connection and try again.", issues: [] };
  }
};
