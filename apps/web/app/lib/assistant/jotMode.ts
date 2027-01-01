import type { Language } from "@caretook/data/language";

// Every group page loads this, so it reaches neither the parser nor its words (`plainNote.ts` does).

/**
 * How Jot takes a line: `parse` reads it into cards (vitals, doses, events…),
 * with its suggestions, completions and tips; `plain` saves it as one note,
 * as typed, and offers nothing that reads it. The parser and its vocabulary
 * read English only, so any other language gets the plain box.
 */
export type JotMode = "parse" | "plain";

export const jotMode = (language: Language): JotMode => (language === "en" ? "parse" : "plain");
