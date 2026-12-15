import type { ActionResult } from "~/lib/core/api";

import { ORPCError } from "@orpc/client";
import { data } from "react-router";
import { whoseSession } from "~/lib/auth/whoseSession";

/** The field that names the user a form was shown to, whom its call names. */
export const FOR_USER_FIELD = "forUser";

/** An action's answer; with a 401 status, one after which nothing loads again. */
export type Answered<R extends ActionResult = ActionResult> = R | ReturnType<typeof data<R>>;

/**
 * What an action answers when its call for `forUser` threw `e` (`result`:
 * what that says). Refused because someone else has signed in (or perhaps
 * has), nothing loads again: that would put what's theirs in the place of
 * what was typed.
 */
export const refusedFor = async <R extends ActionResult>(
  e: unknown,
  forUser: string,
  result: R,
): Promise<Answered<R>> => {
  if (!(e instanceof ORPCError) || e.code !== "UNAUTHORIZED") return result;
  const whose = await whoseSession(forUser);
  return whose === "another" || whose === "unknown" ? data(result, { status: 401 }) : result;
};
