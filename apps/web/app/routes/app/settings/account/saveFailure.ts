import type { ActionResult } from "~/lib/core/api";
import type { AuthError } from "~/lib/auth/authMessages";

import { accountSettings } from "@caretook/data/i18n";
import { authMessages, requestFailure } from "~/lib/auth/authMessages";
import { refuse, toActionResult } from "~/lib/core/api";
import { textOf } from "~/lib/i18n/text";

/** A save that never reached the server, in English (the tests read it; the card says it in the language in use). */
export const SAVE_UNREACHED = accountSettings.text.saveUnreached;

/** A Better Auth refusal: its error answer, a plain object rather than something thrown. */
const isAuthRefusal = (e: unknown): e is NonNullable<AuthError> =>
  typeof e === "object" && e !== null && !(e instanceof Error) && "status" in e;

/** The account cards' failed save: the server's refusal (ours or Better Auth's), else no connection. */
export const saveFailure = (e: unknown): ActionResult => {
  if (isAuthRefusal(e)) return refuse(requestFailure(e) ?? authMessages.failed);
  try {
    return toActionResult(e);
  } catch {
    return refuse(textOf(accountSettings)("saveUnreached"));
  }
};
