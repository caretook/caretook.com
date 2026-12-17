import { describe, expect, it } from "vitest";
import { timelineEntryContentZSchema } from "../schema";
import { SECOND_GROUP_ENTRIES } from "./secondGroup";
import {
  laidEntries,
  occurredAtOf,
  SEED_ENTRIES as DEV_FAMILY_ENTRIES,
  seedContentOf,
} from "./timelineEntries";

// Every seeded group's entries: All the bells and whistles', then Lou's Family's.
const SEED_ENTRIES = [...DEV_FAMILY_ENTRIES, ...SECOND_GROUP_ENTRIES];

// Seeds write straight to the table, skipping the service's validation, so
// check them against the same rules the API enforces.
describe("timeline seed entries", () => {
  it("are valid content for their kind", () => {
    const now = Date.now();
    const problems = SEED_ENTRIES.flatMap((entry, index) => {
      const { title, body, details } = seedContentOf(entry);
      const parsed = timelineEntryContentZSchema.safeParse({
        kind: entry.kind,
        title,
        body,
        details,
        occurredAt: occurredAtOf(entry, now).toISOString(),
        timeZone: "America/Los_Angeles",
      });
      return parsed.success
        ? []
        : [{ index, issues: parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`) }];
    });
    expect(problems).toEqual([]);
  });

  it("put every note's text in its live document, not its body", () => {
    const notes = SEED_ENTRIES.filter((e) => e.kind === "note").map(seedContentOf);
    expect(notes.length).toBeGreaterThan(0);
    expect(notes.every((n) => n.body === null && !!n.documentText?.trim())).toBe(true);
  });

  it("give every event a live document, and no body", () => {
    const events = SEED_ENTRIES.filter((e) => e.kind === "event").map(seedContentOf);
    expect(events.length).toBeGreaterThan(0);
    expect(events.every((e) => e.body === null && typeof e.documentText === "string")).toBe(true);
    // Some events have notes in their document.
    expect(events.some((e) => !!e.documentText?.trim())).toBe(true);
  });

  it("give symptoms and vitals no document", () => {
    const others = SEED_ENTRIES.filter((e) => e.kind !== "note" && e.kind !== "event").map(seedContentOf);
    expect(others.every((n) => n.documentText === null)).toBe(true);
  });

  it("places `at` entries at that local time", () => {
    const now = Date.UTC(2026, 10, 17, 20, 0); // 12:00 PM in Los Angeles
    const when = occurredAtOf(
      { at: { daysAgo: 2, time: "07:45" }, author: "member@example.com", kind: "note" },
      now,
    );
    expect(when.toISOString()).toBe("2026-11-15T15:45:00.000Z");
  });

  it("stamps the sample Confusion symptom at 4 PM Los Angeles time whenever it is seeded", () => {
    const entry = DEV_FAMILY_ENTRIES.find(
      (e) => e.kind === "symptom" && (e.details as { name?: string } | undefined)?.name === "Confusion",
    );
    expect(entry).toBeDefined();
    const hourInLa = (d: Date) =>
      new Intl.DateTimeFormat("en-US", {
        timeZone: "America/Los_Angeles",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      }).format(d);
    for (const now of [Date.UTC(2026, 10, 17, 20, 0), Date.UTC(2026, 10, 18, 9, 30)]) {
      expect(hourInLa(occurredAtOf(entry!, now))).toBe("16:00");
    }
  });

  it("fill today and yesterday with every everyday kind, today's before 9:00, whatever the hour", () => {
    const midnight = Date.UTC(2026, 10, 17, 8, 0); // in Los Angeles
    for (const hour of [0, 5, 9, 14, 23]) {
      const now = midnight + hour * 60 * 60 * 1000;
      const laid = laidEntries(now).filter(({ entry }) => !entry.deleted);
      expect(laid.every(({ occurredAt }) => Date.parse(occurredAt) <= now)).toBe(true);
      const recent = laid.filter(
        ({ occurredAt }) => Date.parse(occurredAt) >= midnight - 24 * 60 * 60 * 1000,
      );
      expect([...new Set(recent.map(({ entry }) => entry.kind))].sort()).toEqual([
        "event",
        "note",
        "nutrition",
        "symptom",
        "vital",
      ]);
      const today = recent.filter(({ occurredAt }) => Date.parse(occurredAt) >= midnight);
      expect(today.length > 0).toBe(hour >= 9);
      expect(today.every(({ occurredAt }) => Date.parse(occurredAt) < midnight + 9 * 60 * 60 * 1000)).toBe(
        true,
      );
    }
  });
});
