// /connect's success step: what the member sees after
// Connect, before they go back to their assistant. Pure and client safe.

import type { Words } from "@caretook/data/i18n";

import { connections, ENGLISH } from "@caretook/data/i18n";

/** How long the success step stays before returning to the assistant on its own. */
export const CONNECT_RETURN_DELAY_MS = 5000;

/** Three things to ask first: reads, so they work for a viewer's connection too. */
export const successExamples = (words: Words = ENGLISH) => {
  const t = words.of(connections);
  return [
    t("success.examples.catchUp"),
    t("success.examples.dosesDue"),
    t("success.examples.thisWeek"),
  ] as const;
};

export const CONNECT_SUCCESS_EXAMPLES = successExamples();

export const connectedTitle = (groupName: string, words: Words = ENGLISH) =>
  words.of(connections)("success.title", { group: groupName });

export const returnLabel = (clientName: string, words: Words = ENGLISH) =>
  words.of(connections)("success.return", { client: clientName });

/** The line under the examples: where the member goes, and that it happens on its own. */
export const returningNote = (
  clientName: string,
  delayMs = CONNECT_RETURN_DELAY_MS,
  words: Words = ENGLISH,
) =>
  words.of(connections)("success.returning", {
    client: clientName,
    count: Math.round(delayMs / 1000),
  });
