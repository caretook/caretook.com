import type { ActionResult, Refusal } from "~/lib/core/api";

import { ORPCError } from "@orpc/client";
import { data } from "react-router";
import { formString } from "~/lib/core/form";
import { whoseSession } from "../../../settings/account/whoseSession";

// An invite, link or request call names the user the page was shown to, so
// it's refused once the session is someone else's (signed in from another tab).

/** The field that names the user the form was shown to. */
export const FOR_USER_FIELD = "forUser";

/** A form's call, as the user it was shown to: the session's check may have found someone else since. */
export const asShownTo = (form: FormData) => ({ context: { forUser: formString(form, FOR_USER_FIELD) } });

/** A save's refusal; with a 401 status, one after which nothing loads again. */
export type Refused = Refusal | ReturnType<typeof data<Refusal>>;

/**
 * What an action answers when its call threw `e` (`result`: what that says).
 * Refused because someone else has signed in (or perhaps has), nothing loads
 * again: that would put what's theirs in the place of what was typed.
 */
export const refusedAs = async (e: unknown, form: FormData, result: ActionResult): Promise<Refused> => {
  // Never so: a call that threw wasn't saved.
  if (result.ok) throw e;
  if (!(e instanceof ORPCError) || e.code !== "UNAUTHORIZED") return result;
  const whose = await whoseSession(formString(form, FOR_USER_FIELD));
  return whose === "another" || whose === "unknown" ? data(result, { status: 401 }) : result;
};
