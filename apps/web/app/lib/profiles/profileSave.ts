import type { FieldIssue } from "~/lib/core/api";
import type { Answered } from "~/lib/auth/refusedFor";

import { profile as profileText, profilePages } from "@caretook/data/i18n";
import { toActionResult } from "~/lib/core/api";
import { textOf } from "~/lib/i18n/text";
import { refusedFor } from "~/lib/auth/refusedFor";

/** fetch fails with a TypeError when there's no connection. */
const isNetworkError = (e: unknown) => e instanceof TypeError;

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
