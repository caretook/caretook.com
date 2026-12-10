import type { FieldIssue } from "~/lib/core/api";
import type { Answered } from "../../settings/account/refusedFor";

import { profile as profileText, profilePages } from "@caretook/data/i18n";
import { useCallback, useRef } from "react";
import { useLocation, useNavigate } from "react-router";
import { toActionResult } from "~/lib/core/api";
import { appUrls } from "~/lib/app-shell/appUrls";
import { openedFromProfile } from "~/lib/profiles/profileSheetLink";
import { textOf } from "~/lib/i18n/text";
import { refusedFor } from "../../settings/account/refusedFor";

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

/** fetch fails with a TypeError when there's no connection. */
const isNetworkError = (e: unknown) => e instanceof TypeError;

/** The field that names the user the sheet was shown to (`SheetButtons`), whom its save names. */
export { FOR_USER_FIELD } from "../../settings/account/refusedFor";

/** A save's result; with a 4xx status, one after which nothing loads again. */
export type ProfileSaved = Answered;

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
  if (isNetworkError(e)) return { ok: false, error: textOf(profileText)("needsConnection"), issues: [] };
  const result = toActionResult(e);
  return refusedFor(e, forUser, result.ok ? result : { ...result, issues: mapIssues(result.issues) });
};

/**
 * What a direct (not form) save for `forUser` that threw says, as one line of
 * text: `failedProfileSave`'s error (a refusal for another signed-in user
 * unwrapped from its status), else "Something went wrong" (an unexpected
 * error is logged), so the caller's busy state always ends.
 */
export const failedSaveText = async (e: unknown, forUser: string): Promise<string> => {
  try {
    const answered = await failedProfileSave(e, forUser);
    const failed = "data" in answered ? answered.data : answered;
    if (!failed.ok) return failed.error;
  } catch (unexpected) {
    console.error("Couldn't save", unexpected);
  }
  return textOf(profilePages)("errors.wentWrong");
};
