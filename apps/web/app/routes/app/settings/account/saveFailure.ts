import type { ActionResult } from "~/lib/core/api";
import type { AuthError } from "~/lib/auth/authMessages";

import { authMessages, requestFailure } from "~/lib/auth/authMessages";
import { refuse, toActionResult } from "~/lib/core/api";

/** A save that never reached the server. */
export const SAVE_UNREACHED = "Couldn't save that. Check your connection and try again.";

/** A Better Auth refusal: its error answer, a plain object rather than something thrown. */
const isAuthRefusal = (e: unknown): e is NonNullable<AuthError> =>
  typeof e === "object" && e !== null && !(e instanceof Error) && "status" in e;

/** The account cards' failed save: the server's refusal (ours or Better Auth's), else no connection. */
export const saveFailure = (e: unknown): ActionResult => {
  if (isAuthRefusal(e)) return refuse(requestFailure(e) ?? authMessages.failed);
  try {
    return toActionResult(e);
  } catch {
    return refuse(SAVE_UNREACHED);
  }
};
