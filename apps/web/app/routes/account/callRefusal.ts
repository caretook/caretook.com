import type { Language } from "@caretook/data/language";
import type { PlainAuthMessage } from "~/lib/auth/authMessages";
import type { FieldIssue } from "~/lib/core/api";

import { joining } from "@caretook/data/i18n";
import { ORPCError } from "@orpc/client";
import { authMessageIn } from "~/lib/auth/authMessages";
import { toActionResult } from "~/lib/core/api";
import { textOf } from "~/lib/i18n/text";

/**
 * A sign-up call that failed, kept as what happened rather than in words, so the page says it in its
 * own language where it's shown (a public page's is its address's, not the device's): a message of
 * the account pages', or the API's refusal.
 */
export type CallRefusal = { said: PlainAuthMessage } | { refused: ORPCError<string, unknown> };

/**
 * The call's refusal, after the caller has told offline apart (how it does depends on what the page
 * may import): too many tries, or the API's answer. Anything else still throws.
 */
export const callRefusal = (e: unknown): CallRefusal => {
  if (!(e instanceof ORPCError)) throw e;
  return e.code === "TOO_MANY_REQUESTS" ? { said: "tooManyTries" } : { refused: e };
};

/** The refusal in `language`: its message (a refusal about fields asks to check the form) and the fields it marks. */
export const refusalIn = (
  refusal: CallRefusal,
  language: Language,
): { error: string; issues: FieldIssue[] } => {
  if ("said" in refusal) return { error: authMessageIn(refusal.said, language), issues: [] };
  const result = toActionResult(refusal.refused, language);
  if (result.ok) return { error: "", issues: [] };
  return {
    error: result.issues.length ? textOf(joining)("form.checkForm", { lng: language }) : result.error,
    issues: result.issues,
  };
};
