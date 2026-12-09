import type { Language } from "@caretook/data/language";
import type { QuickEntryPart } from "@caretook/data/schema";

import { fieldsFor } from "@caretook/data/domain";
import { KIND_LABELS } from "@caretook/data/schema";

/**
 * How Jot takes a line: `parse` reads it into cards (vitals, doses, events…),
 * with its suggestions, completions and tips; `plain` saves it as one note,
 * as typed, and offers nothing that reads it. The parser and its vocabulary
 * read English only, so any other language gets the plain box.
 */
export type JotMode = "parse" | "plain";

export const jotMode = (language: Language): JotMode => (language === "en" ? "parse" : "plain");

/**
 * The plain box's one part: the whole text as a note, dated `now` (a time in
 * it is only words). Short, one line, it's the note's title; else its text,
 * as a parsed note's (`fieldsFor`). Nothing typed, no part.
 */
export const plainParts = (typed: string, now: Date): QuickEntryPart[] => {
  const words = typed.trim();
  if (!words) return [];
  const { title, text } = fieldsFor(words, { lineBreak: words.includes("\n") });
  const action = {
    type: "addNote" as const,
    title,
    text: text ?? "",
    occurredAt: now.toISOString(),
    providerIds: [],
  };
  return [
    {
      text: words,
      readings: [{ kind: "note", label: KIND_LABELS.note, actions: [action], confidence: 1, warnings: [] }],
    },
  ];
};
