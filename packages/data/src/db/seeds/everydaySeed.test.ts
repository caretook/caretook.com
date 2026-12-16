import { describe, expect, it } from "vitest";
import { DEV_FAMILY_APPOINTMENTS, timesOf } from "./appointments";
import { DEV_FAMILY_CARE_PERIODS } from "./carePeriods";
import { DEV_FAMILY_DOSES, DEV_FAMILY_MEDICATIONS } from "./medications";
import { DEV_FAMILY_PROVIDERS } from "./providers";
import { DEV_GROUP_ID, DEV_GROUP_NAME } from "./careGroups";
import { MORE_GROUPS } from "./moreGroups";
import { SECOND_GROUP_NAME } from "./secondGroup";
import { BASICS_GROUP_NAME } from "./basicsGroup";
import { DEV_FAMILY_TAGS } from "./tags";
import { seedRows } from "./todos";
import { addDays, localDate } from "../../domain/core/entryTiming";
import { seedNowOf } from "./now";
import { SAMPLE_FILES } from "./sampleFiles";
import { SEED_ENTRIES } from "./timelineEntries";

// All the bells and whistles is what the marketing pictures show, so its story stays
// everyday: no alarming word in any text a screen can show.

const ALARMING = [
  /\b(falls?|falling|fell)\b/i,
  /\bER\b/,
  /\bemergency\b/i,
  /\burgent care\b/i,
  /\bambulance\b/i,
  /\bcardiac\b/i,
  /\bICU\b/i,
  /\b911\b/,
  /\blightheaded\b/i,
  /\bhospice\b/i,
  /\bDNR\b/,
  // Clinical advice: a nurse or doctor telling her to skip or stop a dose.
  /\b(said|told|advised)\b.*\bto (skip|stop|hold)\b/i,
];

/** Each text holding an alarming word. */
const alarming = (texts: (string | null | undefined)[]) =>
  texts.filter((text): text is string => !!text && ALARMING.some((word) => word.test(text)));

describe("All the bells and whistles' seed stays everyday", () => {
  it("in its timeline entries", () => {
    expect(
      alarming(
        SEED_ENTRIES.flatMap((e) => [
          e.title,
          e.body,
          e.details && "name" in e.details ? String(e.details.name) : null,
        ]),
      ),
    ).toEqual([]);
  });

  it("in its events' titles, places, notes and cancel reasons", () => {
    expect(
      alarming(DEV_FAMILY_APPOINTMENTS.flatMap((a) => [a.title, a.place, a.text, a.cancelled?.reason])),
    ).toEqual([]);
  });

  it("in its care periods", () => {
    expect(
      alarming(DEV_FAMILY_CARE_PERIODS.flatMap((p) => [p.type, p.label, p.placeDetail, p.notes])),
    ).toEqual([]);
  });

  it("in its tags and what they're on", () => {
    expect(alarming(DEV_FAMILY_TAGS.flatMap((t) => [t.name, ...t.on.map((o) => o.key)]))).toEqual([]);
  });

  it("in its providers' names and phone labels", () => {
    expect(
      alarming(
        DEV_FAMILY_PROVIDERS.flatMap((p) => [
          p.name,
          p.specialty,
          p.notes,
          ...(p.phones ?? []).map((ph) => ph.label),
        ]),
      ),
    ).toEqual([]);
  });

  it("in its medications and their doses' notes", () => {
    expect(
      alarming([
        ...DEV_FAMILY_MEDICATIONS.flatMap((m) => [
          m.content.name,
          m.content.directions,
          m.content.reason,
          m.notes,
          ...(m.saves ?? []).map((s) => s.patch.stopNote),
        ]),
        ...DEV_FAMILY_DOSES.map((d) => d.note),
      ]),
    ).toEqual([]);
  });

  it("with exactly one overdue todo", () => {
    const now = Date.parse("2026-06-15T20:00:00Z");
    const today = localDate(now, "America/Los_Angeles");
    const overdue = seedRows(now).filter(
      (todo) => todo.groupId === DEV_GROUP_ID && !todo.doneAt && todo.dueOn && todo.dueOn < today,
    );
    expect(overdue).toHaveLength(1);
  });
});

describe("All the bells and whistles' sample pictures on notes", () => {
  it("each name exactly one live seeded note by its slot", () => {
    const slots = new Set([
      ...SAMPLE_FILES.filter((f) => f.slot.startsWith("note-")).map((f) => f.slot),
      ...SEED_ENTRIES.flatMap((e) => (e.fileSlot ? [e.fileSlot] : [])),
    ]);
    // A slot on no entry, on two, or on a deleted entry or a non-note leaves its picture unseeded.
    const namesOneNote = (slot: string) => {
      const holders = SEED_ENTRIES.filter((e) => e.fileSlot === slot);
      return holders.length === 1 && holders[0]?.kind === "note" && !holders[0].deleted;
    };
    expect([...slots].filter((slot) => !namesOneNote(slot))).toEqual([]);
  });
});

describe("the seeded groups' names", () => {
  it("never read as a dev fixture", () => {
    const names = [
      DEV_GROUP_NAME,
      SECOND_GROUP_NAME,
      BASICS_GROUP_NAME,
      ...MORE_GROUPS.map((group) => group.name),
    ];
    expect(names.filter((name) => /Dev/.test(name))).toEqual([]);
  });
});

describe("All the bells and whistles' seed at a given 'now'", () => {
  it("lays its time-of-day rows on SEED_NOW's Los Angeles day", () => {
    // 9 PM in Los Angeles, already the next day in UTC.
    const now = seedNowOf({ SEED_NOW: "2030-03-12T04:00:00Z" }, () => 0);
    expect(now).toBe(Date.parse("2030-03-12T04:00:00Z"));
    if (now === null) throw new Error("SEED_NOW refused");
    for (const event of DEV_FAMILY_APPOINTMENTS) {
      const { occurredAt } = timesOf(event, now);
      expect(localDate(occurredAt, "America/Los_Angeles")).toBe(addDays("2030-03-11", event.daysAhead));
      expect(new Date(occurredAt).toLocaleTimeString("en-GB", { timeZone: "America/Los_Angeles" })).toBe(
        `${event.time}:00`,
      );
    }
  });

  it("takes the clock when SEED_NOW is unset, and refuses one that is no time", () => {
    expect(seedNowOf({}, () => 42)).toBe(42);
    expect(seedNowOf({ SEED_NOW: "teatime" })).toBeNull();
  });
});
