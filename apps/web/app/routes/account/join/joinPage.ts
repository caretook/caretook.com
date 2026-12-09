// The pure parts of `/join/:code`: what a code that can't be used says.
// Plain words, and nothing about who made the code or how often it was used.

import type { Words } from "@caretook/data/i18n";

import { joining } from "@caretook/data/i18n";
import { activeWords } from "~/lib/i18n/useWords";

export type CodePreview =
  | { state: "usable"; code: string }
  | { state: "notFound" | "expired" | "revoked" | "usedUp" | "unavailable" };

const CLOSED_STATES = ["notFound", "expired", "revoked", "usedUp", "unavailable"] as const;

/** What a code that can't be used says, in the language in use unless `words` says otherwise. */
export const closedCode = (state: Exclude<CodePreview["state"], "usable">, words: Words = activeWords()) => {
  const t = words.of(joining);
  return { title: t(`join.closed.${state}.title`), message: t(`join.closed.${state}.message`) };
};

/** Each state's words, read where they're shown. */
export const CLOSED_CODE = Object.fromEntries(
  CLOSED_STATES.map((state) => [
    state,
    {
      get title() {
        return closedCode(state).title;
      },
      get message() {
        return closedCode(state).message;
      },
    },
  ]),
) as Record<Exclude<CodePreview["state"], "usable">, { title: string; message: string }>;

/** The two steps of the form: your account, then who you care for. */
export const JOIN_STEPS = ["account", "recipient"] as const;
export type JoinStep = (typeof JOIN_STEPS)[number];

/** Fields of each step, so a refused sign-up opens the step with the problem. */
const RECIPIENT_FIELDS = [
  "group.recipientName",
  "group.preferredName",
  "group.groupName",
  "recipientName",
  "legal",
];
export const stepForIssues = (paths: string[]): JoinStep =>
  paths.some((p) => RECIPIENT_FIELDS.includes(p)) ? "recipient" : "account";
