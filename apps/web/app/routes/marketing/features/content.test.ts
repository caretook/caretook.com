import { describe, expect, it } from "vitest";

import { JOT } from "~/components/quick-entry/quickEntryCopy";

import { GROUP_SECTIONS } from "~/lib/app-shell/groupSections";

import { MARKETING_LINKS, waitlistPath } from "../site/pages";
import { content as faq } from "../faq/content";
import { contentEs as faqEs } from "../faq/content.es";
import { homeContent } from "../home/content";
import { homeContentEs } from "../home/content.es";
import { content, featureSections } from "./content";
import { contentEs } from "./content.es";

const nonEmpty = (s: string | undefined) => typeof s === "string" && s.trim().length > 0;

/** Every string in a value, however deep. */
function strings(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (Array.isArray(value)) return value.flatMap(strings);
  if (value && typeof value === "object") return Object.values(value).flatMap(strings);
  return [];
}

describe("features content", () => {
  it("has a title and a search-length description", () => {
    expect(nonEmpty(content.meta.title)).toBe(true);
    expect(content.meta.description.length).toBeGreaterThanOrEqual(70);
    expect(content.meta.description.length).toBeLessThanOrEqual(200);
  });

  it("has one h1 (the intro heading) and a lead", () => {
    expect(nonEmpty(content.intro.heading) && nonEmpty(content.intro.lead)).toBe(true);
  });

  it("covers the timeline, notes written together, sharing and roles, and offline", () => {
    const ids = featureSections.map((s) => s.id);
    for (const id of ["timeline", "notes-together", "sharing", "offline"]) expect(ids).toContain(id);
  });

  it("puts every section in a headed group, with no id used twice among groups and sections", () => {
    for (const group of content.groups) {
      expect(group.id).toMatch(/^[a-z][a-z-]*$/);
      expect(nonEmpty(group.heading), group.id).toBe(true);
      expect(group.sections.length, group.id).toBeGreaterThan(0);
    }
    // An id merged into a section counts too.
    const ids = [...content.groups, ...featureSections].flatMap((block) => [
      block.id,
      ...("alsoAt" in block ? (block.alsoAt ?? []) : []),
    ]);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("has the ways in second, Jot's first: the same pictures in both languages, and Jot only there", () => {
    const pictures = ({ groups }: Pick<typeof content, "groups">) =>
      groups[1]?.sections.map((s) => s.image?.name);
    expect(pictures(contentEs)).toEqual(pictures(content));
    for (const { groups } of [content, contentEs]) {
      const [day, ways, ...rest] = groups;
      expect(ways?.id).toBe("easy-entry");
      expect(ways?.sections[0]?.id).toBe("quick-entry");
      expect([day, ...rest].flatMap((g) => g?.sections.map((s) => s.id))).not.toContain("quick-entry");
    }
  });

  // Every part of the app the phone's bottom bar opens is on the page.
  it("has the bottom bar's parts", () => {
    const ids = featureSections.map((s) => s.id);
    expect(ids).toEqual(expect.arrayContaining(GROUP_SECTIONS.map((s) => s.id)));
  });

  // The app calls quick entry Jot, so the marketing pages do too.
  it("names Jot in the quick entry block and home's Jot view", () => {
    const quick = featureSections.find((s) => s.id === "quick-entry");
    expect([quick?.heading, ...(quick?.paragraphs ?? [])].join(" ")).toMatch(new RegExp(`\\b${JOT}\\b`));
    const jot = homeContent.tour.views.find((v) => v.id === "jot");
    expect(jot?.label).toMatch(new RegExp(`\\b${JOT}\\b`, "i"));
  });

  it("gives every section a heading and text", () => {
    for (const s of featureSections) {
      expect(s.id).toMatch(/^[a-z][a-z-]*$/);
      expect(nonEmpty(s.heading)).toBe(true);
      expect(s.paragraphs.length).toBeGreaterThan(0);
      for (const p of s.paragraphs) expect(nonEmpty(p)).toBe(true);
    }
  });

  // Everything built is a main block.
  it("has a block for every part of the app that exists today", () => {
    const ids = featureSections.map((s) => s.id);
    for (const id of [
      "quick-entry",
      "symptoms",
      "vitals",
      "medications",
      "med-schedules",
      "med-details",
      "med-changes",
      "todos",
      "planner",
      "providers",
      "care-periods",
      "profile",
      "booklet",
      "search",
      "assistants",
    ]) {
      expect(ids, id).toContain(id);
    }
  });

  // The user's four-screen tour (B-2161): Today keeps the old #medications address.
  it("tours Medications in four screens, in both languages, each with its own picture", () => {
    for (const { groups } of [content, contentEs]) {
      const sections = groups.find((g) => g.id === "meds")?.sections ?? [];
      expect(sections.map((s) => s.id)).toEqual([
        "medications",
        "med-schedules",
        "med-details",
        "med-changes",
      ]);
      expect(new Set(sections.map((s) => s.image.name)).size).toBe(sections.length);
    }
  });

  // What the app doesn't do: remind about doses, check interactions or block a dose.
  it("claims no dose reminders, interaction checks or blocked doses for medications", () => {
    for (const { groups } of [content, contentEs]) {
      for (const text of strings(groups.find((g) => g.id === "meds"))) {
        expect(
          /remind|interact|prevent|block|stops you|recordatori|recuerd|interacci|impid|bloque/i.test(text),
          text,
        ).toBe(false);
      }
    }
  });

  it("names Claude and ChatGPT in the assistants section", () => {
    const assistants = featureSections.find((s) => s.id === "assistants");
    const text = [assistants?.heading, ...(assistants?.paragraphs ?? [])].join(" ");
    for (const word of ["Claude", "ChatGPT"]) expect(text).toContain(word);
  });

  // The app's word for a calendar item is "event" (docs/domain/appointments.md);
  // marketing says "appointment", never "visit" (user, 2026-12-17, B-2625).
  // Picture alt texts may say "event" where they describe the app's screen.
  it("says appointment, never visit or event, on features, home and the FAQ, in both languages", () => {
    const copy = (value: unknown): string[] => {
      if (typeof value === "string") return [value];
      if (Array.isArray(value)) return value.flatMap(copy);
      if (value && typeof value === "object")
        return Object.entries(value).flatMap(([key, part]) => (key === "alt" ? [] : copy(part)));
      return [];
    };
    for (const text of copy([content, homeContent, faq]))
      expect(/\b(visits?|events?)\b/i.test(text), text).toBe(false);
    // "Consulta" the verb ("check") stays: only the noun, after its article, is an appointment.
    for (const text of copy([contentEs, homeContentEs, faqEs]))
      expect(/\bvisitas?\b|\beventos?\b|\b(la|las|una|cada) consultas?\b/i.test(text), text).toBe(false);
  });

  it("lists nothing as coming: no band for it, and no built feature said to be on its way", () => {
    expect(content).not.toHaveProperty("coming");
    for (const [page, value] of [
      ["features", content],
      ["home", homeContent],
      ["FAQ", faq],
    ] as const) {
      for (const text of strings(value)) {
        // "as soon as you're back online" and "too soon for another dose" stay.
        expect(
          /coming[\s-]+soon|(?<!\b(?:as|too) )\bsoon\b|\bnot yet\b|\bon the way\b/i.test(text),
          `${page}: "${text}"`,
        ).toBe(false);
      }
    }
  });

  it("ends with the waitlist, the demo, then an access code, in both languages", () => {
    const { waitlist, demo, join } = MARKETING_LINKS;
    expect(content.cta.actions.map((a) => a.href)).toEqual([waitlist, demo, join]);
    expect(contentEs.cta.actions.map((a) => a.href)).toEqual([waitlistPath("es"), demo, join]);
  });
});
