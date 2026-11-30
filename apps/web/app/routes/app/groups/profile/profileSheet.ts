import type { ActionResult, FieldIssue } from "~/lib/core/api";

import { ORPCError } from "@orpc/client";
import { useCallback, useRef } from "react";
import { data, useLocation, useNavigate } from "react-router";
import { toActionResult } from "~/lib/core/api";
import { appUrls } from "~/lib/app-shell/appUrls";
import { openedFromProfile } from "~/lib/profiles/profileSheetLink";
import { PROFILE_NEEDS_CONNECTION } from "~/lib/profiles/recipientDisplay";
import { useSyncState } from "~/lib/sync";
import { whoseSession } from "../../settings/account/whoseSession";

// The profile's edit sheets are child routes (`profile/basics`, and later
// slices' `profile/contact`, …): the profile stays mounted underneath. Every
// profile write is online only, through oRPC.

// The history state that lets a sheet go back where it was opened (lib, since the medication page uses it too).
export { openedFromProfile, PROFILE_SHEET_STATE } from "~/lib/profiles/profileSheetLink";

/**
 * Close the sheet by leaving its route: back, when the profile opened it;
 * otherwise (a bookmark, a reload) the profile replaces it, so Back never
 * reopens it. Only the first call counts.
 */
export function useCloseProfileSheet(groupId: string) {
  const navigate = useNavigate();
  const { state } = useLocation() as { state: unknown };
  const closed = useRef(false);
  return useCallback(() => {
    if (closed.current) return;
    closed.current = true;
    if (openedFromProfile(state)) void navigate(-1);
    else void navigate(appUrls.profile(groupId), { replace: true, preventScrollReset: true });
  }, [navigate, state, groupId]);
}

/**
 * Whether this device reaches the server now (PowerSync's connection), for
 * the online-only edit controls. False until the connection is known.
 */
export function useOnline() {
  return useSyncState()?.connected ?? false;
}

/** fetch fails with a TypeError when there's no connection. */
const isNetworkError = (e: unknown) => e instanceof TypeError;

/** The field that names the user the sheet was shown to (`SheetButtons`), whom its save names. */
export const FOR_USER_FIELD = "forUser";

/** A save's result; with a 4xx status, one after which nothing loads again. */
export type ProfileSaved = ActionResult | ReturnType<typeof data<ActionResult>>;

/**
 * What a save made for `forUser` that threw says: "Needs a connection" without
 * one, else the API's error (`mapIssues` moves its field issues onto the
 * form's rows). Refused because someone else has signed in (or perhaps has),
 * nothing loads again, since that would put theirs in the place of what was typed.
 */
export const failedProfileSave = async (
  e: unknown,
  forUser: string,
  mapIssues: (issues: FieldIssue[]) => FieldIssue[] = (issues) => issues,
): Promise<ProfileSaved> => {
  if (isNetworkError(e)) return { ok: false, error: PROFILE_NEEDS_CONNECTION, issues: [] };
  const result = toActionResult(e);
  if (e instanceof ORPCError && e.code === "UNAUTHORIZED") {
    const whose = await whoseSession(forUser);
    if (whose === "another" || whose === "unknown") return data(result, { status: 401 });
  }
  return result.ok ? result : { ...result, issues: mapIssues(result.issues) };
};
