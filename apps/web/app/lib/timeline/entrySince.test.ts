import { describe, expect, it } from "vitest";
import { startOfDay } from "@caretook/data/domain";
import { activeWords } from "../i18n/useWords";
import { entrySince, sinceHeading, sinceText } from "./entrySince";

const LA = "America/Los_Angeles";
const AUCKLAND = "Pacific/Auckland";

type Entry = Parameters<typeof entrySince>[0];

const added = (
  after: { sinceYear?: number | null; sinceMonth?: number | null },
  options: { at?: string; timeZone?: string; change?: string } = {},
): Entry => {
  const timeZone = options.timeZone ?? LA;
  const month = String(after.sinceMonth ?? 1).padStart(2, "0");
  return {
    kind: "conditionChange",
    timeZone,
    occurredAt: options.at ?? startOfDay(`${after.sinceYear}-${month}-01`, timeZone).toISOString(),
    details: { conditionId: "c", conditionName: "Asthma", change: options.change ?? "added", after },
  } as unknown as Entry;
};

const words = activeWords("en");

describe("entrySince", () => {
  it("reads a year alone and a month and year", () => {
    expect(entrySince(added({ sinceYear: 2018 }))).toEqual({ year: 2018, month: null });
    expect(entrySince(added({ sinceYear: 2018, sinceMonth: 3 }))).toEqual({ year: 2018, month: 3 });
  });

  it("is null for a since dated by its save, an edit, no since or another kind", () => {
    expect(entrySince(added({ sinceYear: 2018 }, { at: "2026-12-01T10:00:00.000Z" }))).toBeNull();
    expect(entrySince(added({ sinceYear: 2018 }, { change: "changed" }))).toBeNull();
    expect(entrySince(added({}, { at: "2026-12-01T10:00:00.000Z" }))).toBeNull();
    expect(entrySince({ ...added({ sinceYear: 2018 }), kind: "note" })).toBeNull();
  });

  it("goes by the entry's zone, not the viewer's", () => {
    // Midnight in Auckland is the day before in Los Angeles.
    expect(entrySince(added({ sinceYear: 2018, sinceMonth: 3 }, { timeZone: AUCKLAND }))).toEqual({
      year: 2018,
      month: 3,
    });
    const behind = added({ sinceYear: 2018 }, { timeZone: LA });
    expect(entrySince({ ...behind, timeZone: AUCKLAND })).toBeNull();
  });
});

describe("sinceText and sinceHeading", () => {
  it("writes the year, the short month and the long month", () => {
    expect(sinceText({ year: 2018, month: null }, words, "short")).toBe("2018");
    expect(sinceText({ year: 2018, month: 3 }, words, "short")).toBe("Mar 2018");
    expect(sinceText({ year: 2018, month: 3 }, words, "long")).toBe("March 2018");
  });

  it("heads a day by its one since, by the year when they differ, and not at all when mixed", () => {
    const march = added({ sinceYear: 2018, sinceMonth: 3 });
    const year = added({ sinceYear: 2018 });
    const plain = { ...year, kind: "note" } as Entry;
    expect(sinceHeading([march], words)).toBe("March 2018");
    expect(sinceHeading([march, march], words)).toBe("March 2018");
    expect(sinceHeading([march, year], words)).toBe("2018");
    expect(sinceHeading([year, plain], words)).toBeNull();
    // A care period marker is a row with no since.
    expect(sinceHeading([year, null], words)).toBeNull();
    expect(sinceHeading([], words)).toBeNull();
  });
});
