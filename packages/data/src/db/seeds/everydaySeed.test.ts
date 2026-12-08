import { describe, expect, it } from "vitest";
import { DEV_FAMILY_APPOINTMENTS } from "./appointments";
import { DEV_FAMILY_CARE_PERIODS } from "./carePeriods";
import { DEV_FAMILY_PROVIDERS } from "./providers";
import { DEV_FAMILY_TAGS } from "./tags";
import { SEED_ENTRIES } from "./timelineEntries";

// Dev Family is what the marketing pictures show, so its story stays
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
];

/** Each text holding an alarming word. */
const alarming = (texts: (string | null | undefined)[]) =>
  texts.filter((text): text is string => !!text && ALARMING.some((word) => word.test(text)));

describe("Dev Family's seed stays everyday", () => {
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
});
