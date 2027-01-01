import type { PaperFindField, ScanRow } from "@caretook/data/domain";
import type { PaperGroup } from "./paperFinds";
import type { CheckValues } from "./paperKinds";

import { describe, expect, it } from "vitest";
import { reviewRows } from "../scan/reviewRows";
import { carriedOver } from "./paperCheck";
import { EMPTY_GROUP, findHere, findKey, findRows, planFinds, stayPeriods } from "./paperFinds";

// A paper's stay, visits, things to book and conditions, against what a made-up group has. Nobody here is real.

const ZONE = "America/Chicago";
const clock = { timeZone: ZONE, now: new Date("2026-12-23T18:00:00Z") };
const STAY: CheckValues = {
  part: "stay",
  name: "hospital",
  from: "2026-12-18T15:40",
  to: "2026-12-21T11:15",
};
const VISIT: CheckValues = {
  part: "visit",
  name: "Dr. Ada Sample, Cardiology",
  when: "2027-01-05T10:30",
  who: "Dr. Ada Sample",
};
const DAYLESS: CheckValues = { part: "visit", name: "Lab check", soon: "in 2 weeks" };
const CONDITION: CheckValues = { part: "condition", name: "High blood pressure (hypertension)" };

const row = (values: CheckValues, unsure: PaperFindField[] = []): ScanRow<PaperFindField> => ({
  reading: { values, unsure },
  source: Object.values(values).join(" "),
  ...(unsure.length && { doubt: "unsure" as const, byField: true as const }),
});
const period = (type: string, startsAt: string, endsAt: string | null, over = {}) => ({
  id: `${type}-${startsAt}`,
  type,
  label: null,
  placeProviderId: null,
  placeDetail: null,
  startsAt,
  endsAt,
  ...over,
});
const group = (over: Partial<PaperGroup>): PaperGroup => ({ ...EMPTY_GROUP, ...over });

describe("what the group has already", () => {
  it("is a stay of its kind over the same days, and none that ended before", () => {
    const at = (type: string, from: string, to: string | null) =>
      findHere(STAY, group({ periods: [period(type, from, to)] }), ZONE);
    expect(at("hospital", "2026-12-19T06:00:00.000Z", null)).toBeTruthy();
    expect(at("hospital", "2026-12-01T06:00:00.000Z", "2026-12-18T06:00:00.000Z")).toBeNull();
    expect(at("home", "2026-12-19T06:00:00.000Z", null)).toBeNull();
  });

  it("is an event of the visit's day with its person, by the contact or the title", () => {
    const event = { id: "seen", title: "Heart check", day: "2027-01-05", people: ["Ada Sample, MD"] };
    const at = (over: Partial<typeof event>) =>
      findHere(VISIT, group({ events: [{ ...event, ...over }] }), ZONE);
    expect(at({})).toBe("seen");
    expect(at({ people: [], title: "Dr. Ada Sample" })).toBe("seen");
    expect(at({ people: [] })).toBeNull();
    expect(at({ day: "2027-01-06" })).toBeNull();
  });

  it("is a condition by any of its names, and never a visit with no day", () => {
    const conditions = [{ id: "bp", name: "Hypertension" }];
    expect(findHere(CONDITION, group({ conditions }), ZONE)).toBe("bp");
    expect(
      findHere({ ...CONDITION, name: "Pulmonary hypertension" }, group({ conditions }), ZONE),
    ).toBeNull();
    // The same brackets on two names say where, not what.
    const leg = [{ id: "leg", name: "Cellulitis (left leg)" }];
    const inLeg = (name: string) => findHere({ ...CONDITION, name }, group({ conditions: leg }), ZONE);
    expect(inLeg("Deep vein thrombosis (left leg)")).toBeNull();
    expect(inLeg("Skin infection (cellulitis)")).toBe("leg");
    const events = [{ id: "lab", title: "Lab check", day: "2027-01-05", people: [] }];
    expect(findHere(DAYLESS, group({ events }), ZONE)).toBeNull();
  });
});

describe("how the rows open", () => {
  it("puts the visits by day, one with none last, and one already past aside, asking nothing", () => {
    const past = row({ ...VISIT, name: "Wound check", when: "2026-12-22" }, ["when"]);
    const rows = findRows([row(DAYLESS), row(VISIT), past], EMPTY_GROUP, clock);
    expect(rows.map(({ reading }) => reading.values.name)).toEqual(
      [past, row(VISIT), row(DAYLESS)].map(({ reading }) => reading.values.name),
    );
    expect(rows[0]).toMatchObject({ doubt: "past", reading: { unsure: [] } });
    expect(rows[1]).not.toHaveProperty("doubt");
    // With no day it is theirs to take, asking nothing, and has a name where the paper gives none.
    expect(rows[2]).toMatchObject({ doubt: "choice", reading: { unsure: [] } });
    expect(
      findRows([row({ part: "visit", soon: "in 3 months" })], EMPTY_GROUP, clock)[0]!.reading.values.name,
    ).toBe("Follow-up visit");
    // Today's is still to come.
    expect(findRows([row({ ...VISIT, when: "2026-12-23" })], EMPTY_GROUP, clock)[0]).not.toHaveProperty(
      "doubt",
    );
  });

  it("holds a stay for a look where another period starts in the middle of it, or it is still to come", () => {
    const periods = [period("rehab", "2026-12-20T06:00:00.000Z", null)];
    expect(findRows([row(STAY)], group({ periods }), clock)[0]).toMatchObject({ doubt: "unsure" });
    expect(findRows([row({ ...STAY, from: "2027-12-18" })], EMPTY_GROUP, clock)[0]).toMatchObject({
      doubt: "unsure",
    });
    expect(findRows([row(STAY)], EMPTY_GROUP, clock)[0]).not.toHaveProperty("doubt");
  });
});

describe("the periods of a stay", () => {
  const periodsOf = (values: CheckValues, has = EMPTY_GROUP, now = clock.now) =>
    stayPeriods(values, has, [{ id: "elm", type: "practice", name: "Elm", deletedAt: null }], {
      ...clock,
      now,
    });

  it("are the stay, then where they were before it, home where nothing says", () => {
    expect(periodsOf(STAY)).toMatchObject([
      { type: "hospital", startedAt: "2026-12-18T21:40:00.000Z", dateOnly: false },
      { type: "home", startedAt: "2026-12-21T17:15:00.000Z", dateOnly: false },
    ]);
    const before = [
      period("assistedLiving", "2026-01-01T06:00:00.000Z", "2026-12-18T10:00:00.000Z", {
        placeProviderId: "elm",
      }),
      period("emergency", "2026-12-18T10:00:00.000Z", null),
    ];
    expect(periodsOf(STAY, group({ periods: before }))[1]).toMatchObject({
      type: "assistedLiving",
      placeProviderId: "elm",
    });
  });

  it("are the stay alone with no last day read, one to come, or what came next on record", () => {
    expect(periodsOf({ ...STAY, to: undefined })).toHaveLength(1);
    expect(periodsOf(STAY, EMPTY_GROUP, new Date("2026-12-20T18:00:00Z"))).toHaveLength(1);
    // Added by hand that evening.
    const next = [period("home", "2026-12-22T01:00:00.000Z", null)];
    expect(periodsOf(STAY, group({ periods: next }))).toHaveLength(1);
  });

  it("are never one still going on where the paper prints one day for both, and the hour is asked", () => {
    const day = { ...STAY, from: "2026-12-18", to: "2026-12-18" };
    const misread = { ...day, from: "2026-12-18T15:40", to: "2026-12-18T11:15" };
    for (const values of [day, { ...day, from: "2026-12-18T15:40" }, misread]) {
      expect(periodsOf(values)).toMatchObject([
        { type: "hospital" },
        { type: "home", startedAt: "2026-12-19T06:00:00.000Z", dateOnly: true },
      ]);
      expect(findRows([row(values)], EMPTY_GROUP, clock)[0]).toMatchObject({
        reading: { unsure: ["to"] },
        doubt: "unsure",
        byField: true,
      });
    }
    // Read on that very day, as papers mostly are: they are home from now, not from a day still to come.
    const noon = new Date("2026-12-18T18:00:00Z");
    for (const from of ["2026-12-18", "2026-12-18T08:00"])
      expect(periodsOf({ ...day, from }, EMPTY_GROUP, noon)).toMatchObject([
        { type: "hospital" },
        { type: "home", startedAt: noon.toISOString(), dateOnly: false },
      ]);
    // Begun later than now it is still to come, and has no end yet.
    expect(periodsOf({ ...day, from: "2026-12-18T15:40" }, EMPTY_GROUP, noon)).toHaveLength(1);
    // With the hour it is as any other, and asks nothing.
    const told = { ...day, from: "2026-12-18T08:00", to: "2026-12-18T21:15" };
    expect(periodsOf(told)[1]).toMatchObject({ startedAt: "2026-12-19T03:15:00.000Z", dateOnly: false });
    expect(findRows([row(told)], EMPTY_GROUP, clock)[0]).not.toHaveProperty("doubt");
  });

  it("end on the day alone where the hour is still ahead, and start on it where none is printed", () => {
    expect(periodsOf(STAY, EMPTY_GROUP, new Date("2026-12-21T15:00:00Z"))[1]).toMatchObject({
      startedAt: "2026-12-21T06:00:00.000Z",
      dateOnly: true,
    });
    expect(periodsOf({ ...STAY, from: "2026-12-18" })[0]).toMatchObject({
      startedAt: "2026-12-18T06:00:00.000Z",
      dateOnly: true,
    });
  });
});

describe("two rows of one visit", () => {
  it("are told by the day and the person, with no day by the paper's words for when", () => {
    expect(findKey(DAYLESS)).toBe(findKey({ ...DAYLESS, where: "Suite 2" }));
    expect(findKey(DAYLESS)).not.toBe(findKey({ ...DAYLESS, soon: "in 3 months" }));
    expect(findKey({ part: "visit", soon: "in 3 months" })).toBe("");
  });
});

describe("the plan", () => {
  const ticked = [STAY, VISIT, CONDITION].map((values, key) => ({ key, values }));
  let made = 0;
  const plan = (has: PaperGroup) =>
    planFinds(
      ticked,
      {
        group: has,
        contacts: [{ id: "ada", type: "clinician", name: "Ada Sample, MD", deletedAt: null }],
        clock,
      },
      () => `new-${made++}`,
    );

  it("adds each, the visit with its contact, and links the visit", () => {
    const { finds, events } = plan(EMPTY_GROUP);
    expect(finds.periods.map(({ row }) => row)).toEqual([0, 0]);
    expect(finds.conditions).toEqual([{ row: 2, name: CONDITION.name }]);
    expect(finds.visits).toMatchObject([
      {
        row: 1,
        content: { title: VISIT.name, occurredAt: "2027-01-05T16:30:00.000Z", allDay: false },
        people: ["ada"],
      },
    ]);
    expect(events).toEqual([finds.visits[0]!.id]);
  });

  it("writes none a second time: the group's own visit is linked", () => {
    const { finds, events } = plan({
      periods: [period("hospital", "2026-12-18T21:40:00.000Z", "2026-12-21T17:15:00.000Z")],
      events: [{ id: "seen", title: VISIT.name!, day: "2027-01-05", people: [] }],
      conditions: [{ id: "bp", name: "High blood pressure" }],
    });
    expect(Object.values(finds).flat()).toEqual([]);
    expect(events).toEqual(["seen"]);
  });
});

describe("such a row among a paper's", () => {
  it("keeps its tick through another reading, wherever it is printed then", () => {
    const rules = { name: "name" as const, isHere: () => false as const, same: () => "" };
    const [was] = reviewRows(findRows([row(VISIT)], EMPTY_GROUP, clock), rules);
    const again = reviewRows(
      findRows([{ ...row(VISIT), source: "another line" }], EMPTY_GROUP, clock),
      rules,
    );
    expect(carriedOver([{ ...was!, ticked: false, unticked: true }], again)[0]?.ticked).toBe(false);
  });
});
