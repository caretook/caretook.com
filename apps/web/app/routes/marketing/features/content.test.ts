import { describe, expect, it } from "vitest";

import { JOT } from "~/components/quick-entry/quickEntryCopy";

import { MARKETING_ICONS } from "../sections/icons";
import { MARKETING_LINKS } from "../site/pages";
import { content as faq } from "../faq/content";
import { homeContent } from "../home/content";
import { content, featureSections } from "./content";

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

  // The app calls quick entry Jot, so the marketing pages do too.
  it("names Jot in the quick entry block and home's quick entry item", () => {
    const quick = featureSections.find((s) => s.id === "quick-entry");
    expect([quick?.heading, ...(quick?.paragraphs ?? [])].join(" ")).toMatch(new RegExp(`\\b${JOT}\\b`));
    const jot = homeContent.helps.items.find((i) => i.icon === "quickEntry");
    expect(jot?.title).toMatch(new RegExp(`\\b${JOT}\\b`, "i"));
  });

  it("gives every section a heading, text and a known icon", () => {
    for (const s of featureSections) {
      expect(s.id).toMatch(/^[a-z][a-z-]*$/);
      expect(nonEmpty(s.heading)).toBe(true);
      expect(s.paragraphs.length).toBeGreaterThan(0);
      for (const p of s.paragraphs) expect(nonEmpty(p)).toBe(true);
      // Lists are for the docs page (docs/drafts/features-page-removed-copy.md).
      expect(s.points, s.id).toBeUndefined();
      expect(MARKETING_ICONS).toHaveProperty(s.icon);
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

  it("shows the care booklet with a known icon and no unshipped sheet", () => {
    const booklet = featureSections.find((s) => s.id === "booklet");
    expect(MARKETING_ICONS).toHaveProperty(booklet?.icon ?? "");
    expect(strings(booklet).join(" ")).not.toMatch(/as-needed|visit notes|timeline sheet/i);
  });

  it("names Claude and ChatGPT in the assistants section", () => {
    const assistants = featureSections.find((s) => s.id === "assistants");
    const text = [assistants?.heading, ...(assistants?.paragraphs ?? [])].join(" ");
    for (const word of ["Claude", "ChatGPT"]) expect(text).toContain(word);
  });

  // The app's word for a calendar item is "event" (docs/domain/appointments.md).
  // One exception: the body of home's planner item, whose wording is the
  // user's (card a1680, 2026-12-11).
  // The other exception: the paragraphs of four features sections, also the
  // user's words (card a1687, 2026-12-11).
  it("says event or visit, never appointment, on features and home", () => {
    const planner = homeContent.helps.items.find((i) => i.icon === "planner");
    const home = strings(homeContent).filter((text) => text !== planner?.body);
    expect(home).toHaveLength(strings(homeContent).length - 1);
    const theirs = ["notes-together", "planner", "todos", "assistants"];
    const features = featureSections.filter((s) => theirs.includes(s.id));
    expect(features.map((s) => s.id).sort()).toEqual([...theirs].sort());
    const mine = strings(content).filter((text) => !features.some((s) => s.paragraphs.includes(text)));
    for (const text of [...mine, ...home]) {
      expect(/appointment/i.test(text), text).toBe(false);
    }
  });

  it("lists nothing as coming: no band for it, and no built feature said to be on its way", () => {
    expect(content).not.toHaveProperty("coming");
    for (const [page, value] of [
      ["features", content],
      ["home", homeContent],
      ["FAQ", faq],
    ] as const) {
      for (const text of strings(value)) {
        // "as soon as you're back online" is the one "soon" that stays.
        expect(
          /coming[\s-]+soon|(?<!\bas )\bsoon\b|\bnot yet\b|\bon the way\b/i.test(text),
          `${page}: "${text}"`,
        ).toBe(false);
      }
    }
  });

  it("ends with both calls to action", () => {
    expect(content.cta.actions.map((a) => a.href)).toEqual([MARKETING_LINKS.waitlist, MARKETING_LINKS.join]);
  });
});
