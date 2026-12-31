import type { Language } from "@caretook/data/language";

import type { PageMeta } from "./types";
import { dateTimeFormat } from "@caretook/data/domain";

/**
 * The legal pages' content shape (privacy policy, terms, consumer health data
 * notice) and the pure helpers `LegalPage` renders with. Each page's copy is
 * in its own `content.ts`; the layout is `LegalPage.tsx`.
 *
 * Text is plain strings. An internal link is written `[text](/path)` or
 * `[text](#section-id)`, one to the demo `[text](https://demo.caretook.com/path)` and an email address
 * `[text](mailto:address)`; anything else in square brackets, such as `[privacy email]`, is a
 * placeholder and shows as written.
 */

/** A block of formal text: a paragraph, a bulleted list, numbered steps, or a subheading. */
export type LegalBlock = string | { list: string[] } | { steps: string[] } | { subheading: string };

export type LegalSection = {
  /** The heading's anchor id: lowercase words joined by hyphens, unique on the page. */
  id: string;
  heading: string;
  /** The plain-language summary, shown first ("In plain words"); none when the text is plain already. */
  summary?: string;
  /** The formal text below the summary. */
  formal: LegalBlock[];
  /** A section to act on: the page sets it on a tinted card. */
  callout?: boolean;
};

export type LegalPageContent = {
  meta: PageMeta;
  /** The page's only `h1`. */
  heading: string;
  /** ISO date (`YYYY-MM-DD`) of the last change to the text. */
  lastUpdated: string;
  /** True while the text isn't final: the page shows the DRAFT banner. */
  draft: boolean;
  /** Paragraphs before the sections. */
  intro: string[];
  sections: LegalSection[];
};

/** Pages with at least this many sections get a table of contents. */
export const TOC_MIN_SECTIONS = 4;

/** A words string with its `{name}` slots filled in. */
export const fillWords = (words: string, values: Record<string, string>): string =>
  words.replace(/\{(\w+)\}/g, (slot, name: string) => values[name] ?? slot);

export type InlinePart = string | { text: string; href: string };

const LINK = /\[([^\]]+)\]\(((?:\/|#|https:\/\/demo\.caretook\.com\/|mailto:)[^)\s]*)\)/g;

/** Splits text into plain runs and links: `[text](/path)`, `[text](#id)`, an email link or the demo's own address. */
export function inlineParts(text: string): InlinePart[] {
  const parts: InlinePart[] = [];
  let last = 0;
  for (const match of text.matchAll(LINK)) {
    const [whole, label = "", href = ""] = match;
    if (match.index > last) parts.push(text.slice(last, match.index));
    parts.push({ text: label, href });
    last = match.index + whole.length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}

/** "2026-11-18" → "November 18, 2026" or "18 de noviembre de 2026" (UTC, so prerender and the browser agree). */
export function formatLegalDate(iso: string, language: Language = "en"): string {
  return dateTimeFormat(language === "en" ? "en-US" : language, {
    year: "numeric",
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${iso}T00:00:00Z`));
}
