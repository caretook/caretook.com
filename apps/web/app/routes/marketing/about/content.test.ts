import { describe, expect, it } from "vitest";

import type { ProseContent } from "../sections/types";
import { MARKETING_LINKS, pagePath, waitlistPath } from "../site/pages";
import { content } from "./content";
import { contentEs } from "./content.es";

const subsOf = (s: ProseContent) => s.subsections ?? [];

const nonEmpty = (s: string | undefined) => typeof s === "string" && s.trim().length > 0;

describe("about content", () => {
  it.each([
    ["English", content],
    ["Spanish", contentEs],
  ])("in %s has a title, a search-length description naming Caretook, and one h1", (_, words) => {
    expect(nonEmpty(words.meta.title)).toBe(true);
    expect(words.meta.description).toMatch(/caretook/i);
    expect(words.meta.description.length).toBeGreaterThanOrEqual(70);
    expect(words.meta.description.length).toBeLessThanOrEqual(200);
    expect(nonEmpty(words.intro.heading) && nonEmpty(words.intro.lead)).toBe(true);
  });

  it("in Spanish keeps the English sections' ids and order", () => {
    expect(contentEs.sections.map((s) => s.id)).toEqual(content.sections.map((s) => s.id));
    expect(contentEs.sections.map((s) => s.paragraphs.length)).toEqual(
      content.sections.map((s) => s.paragraphs.length),
    );
  });

  it("ends with Contact, the waitlist, then the demo, in both languages", () => {
    for (const [language, { cta }] of [
      ["en", content],
      ["es", contentEs],
    ] as const) {
      expect(cta.actions.map((a) => a.href)).toEqual([
        pagePath("contact", language),
        waitlistPath(language),
        MARKETING_LINKS.demo,
      ]);
    }
  });

  it("says why Caretook exists and who's behind it", () => {
    const ids = content.sections.map((s) => s.id);
    expect(ids).toContain("why");
    expect(ids).toContain("who");
    expect(new Set(ids).size).toBe(ids.length);
    for (const s of content.sections) {
      expect(nonEmpty(s.heading)).toBe(true);
      expect(s.paragraphs.length + subsOf(s).length).toBeGreaterThan(0);
    }
  });

  it("puts the bios under Who we are and the thanks after them", () => {
    const ids = content.sections.map((s) => s.id);
    expect(ids.slice(ids.indexOf("who"))).toEqual(["who", "who-we-are", "thanks"]);
    for (const id of ["who-we-are", "thanks"]) {
      const s = content.sections.find((s) => s.id === id);
      expect(s && subsOf(s).length).toBeGreaterThan(0);
    }
  });

  it("uses no pronoun in a sentence that names Tedder", () => {
    const sentences = content.sections
      .flatMap((s) => [
        s.heading,
        ...s.paragraphs,
        ...subsOf(s).flatMap((sub) => [sub.heading, ...sub.paragraphs]),
      ])
      .flatMap((p) => p.split(/(?<=\.)\s+/));
    const third = /\b(he|him|his|she|her|hers|they|them|their|theirs)\b/i;
    for (const s of sentences.filter((s) => s.includes("Tedder"))) expect(third.test(s), s).toBe(false);
  });
});
