import type { ActionResult, Refusal } from "~/lib/core/api";
import type { Answered } from "../../../settings/account/refusedFor";

import { formString } from "~/lib/core/form";
import { FOR_USER_FIELD, refusedFor } from "../../../settings/account/refusedFor";

// An invite, link or request call names the user the page was shown to, so
// it's refused once the session is someone else's (signed in from another tab).

export { FOR_USER_FIELD };

/** A form's call, as the user it was shown to: the session's check may have found someone else since. */
export const asShownTo = (form: FormData) => ({ context: { forUser: formString(form, FOR_USER_FIELD) } });

/** A save's refusal; with a 401 status, one after which nothing loads again. */
export type Refused = Answered<Refusal>;

/**
 * What an action answers when its call threw `e` (`result`: what that says;
 * see `refusedFor`).
 */
export const refusedAs = async (e: unknown, form: FormData, result: ActionResult): Promise<Refused> => {
  // Never so: a call that threw wasn't saved.
  if (result.ok) throw e;
  return refusedFor(e, formString(form, FOR_USER_FIELD), result);
};
