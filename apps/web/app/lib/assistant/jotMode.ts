import type { Language } from "@caretook/data/language";
import type { QuickEntryPart } from "@caretook/data/schema";

import { fieldsFor } from "@caretook/data/domain";
import { KIND_LABELS, TIMELINE_LIMITS } from "@caretook/data/schema";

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

/**
 * Words from elsewhere (a scan) as one note can hold them: past the note's limit they end at the last whole
 * line that fits, never mid-line, and `cut` says so. One line longer than a note is cut where the note ends.
 */
export const noteWords = (
  from: string,
  max: number = TIMELINE_LIMITS.body,
): { words: string; cut: boolean } => {
  const all = from.trim();
  if (all.length <= max) return { words: all, cut: false };
  const end = all.slice(0, max + 1).lastIndexOf("\n");
  return { words: (end > 0 ? all.slice(0, end) : all.slice(0, max)).trimEnd(), cut: true };
};
