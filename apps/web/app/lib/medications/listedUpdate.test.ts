import type { MedicationSchedule } from "@caretook/data/schema";
import type { ListedCurrent } from "./listedUpdate";

import { expect, it } from "vitest";
import { dosesADay, listedUpdate, updateAsSaid } from "./listedUpdate";

// All made up.
const MORNING = "0b6f3c1e-5d1a-4c2e-9a77-3f1d2b9e0001";
const COMFORT = "0b6f3c1e-5d1a-4c2e-9a77-3f1d2b9e0002";
const PASSES = [
  { id: MORNING, timing: null },
  {
    id: COMFORT,
    timing: {
      type: "interval" as const,
      everyMinutes: 480,
      from: "due" as const,
      startsAt: "2026-11-01T08:00:00.000Z",
    },
  },
];
const once: MedicationSchedule = { type: "scheduled", slots: [{ passId: MORNING }] };
const twice: MedicationSchedule = { type: "scheduled", slots: [{ time: "08:00" }, { time: "20:00" }] };

const HERE: ListedCurrent = {
  id: "med-1",
  name: "Lisinopril",
  strength: "10 mg",
  directions: "Take 1 tablet by mouth daily",
  schedule: once,
  dose: null,
};
const row = (id: number, values: Record<string, string>, doubt: "stopped" | "missed" | null = null) => ({
  id,
  values,
  doubt,
});
const SAME = row(0, { name: "Lisinopril", strength: "10MG", directions: "take 1 tablet  by mouth daily" });
const update = (
  one: ReturnType<typeof row>,
  { rows = [one], current = [HERE], schedule = null as MedicationSchedule | null } = {},
) => listedUpdate(one, rows, current, PASSES, schedule);

it("offers no strength for a medication that names its ingredients", () => {
  const lines = [
    { name: "lisinopril", strength: "10 mg" },
    { name: "hydrochlorothiazide", strength: "12.5 mg" },
  ];
  const current = [{ ...HERE, ingredients: { lines } }];
  const page = row(0, { name: "Lisinopril", strength: "20 mg", directions: "Take 1 tablet at bedtime" });
  expect(update(page, { current })?.changes.map((c) => c.field)).toEqual(["directions"]);
});

it("takes a liquid's strength for its own with or without what the amount is in", () => {
  const ingredients = { per: "5 mL", lines: [{ strength: "250 mg" }] };
  const current = [{ ...HERE, strength: "250 mg/5 mL", ingredients }];
  const said = (strength: string) => update(row(0, { name: "Lisinopril", strength }), { current })?.changes;
  expect([said("250 mg"), said("250 mg/5mL")]).toEqual([[], []]);
  expect(said("125 mg/5 mL")).toEqual([{ field: "strength", from: "250 mg/5 mL", to: "125 mg/5 mL" }]);
});

it("says new directions, a new strength or both, old and new, and nothing where the page says nothing new", () => {
  expect(update(SAME)).toMatchObject({ id: "med-1", changes: [], patch: {}, before: {}, timesStay: false });

  const directions = row(0, { ...SAME.values, directions: "Take 1 tablet at bedtime" });
  expect(update(directions)).toMatchObject({
    changes: [{ field: "directions", from: HERE.directions, to: "Take 1 tablet at bedtime" }],
    patch: { directions: "Take 1 tablet at bedtime" },
    before: { directions: HERE.directions },
  });

  const both = row(0, { name: "Lisinopril", strength: "20 mg", directions: "Take 1 tablet at bedtime" });
  expect(update(both)?.changes.map((c) => c.field)).toEqual(["strength", "directions"]);
  expect(update(both)?.before).toEqual({ strength: "10 mg", directions: HERE.directions });
  // From none: the group never said its strength.
  expect(update(both, { current: [{ ...HERE, strength: null }] })?.before.strength).toBeNull();
  // What the page leaves out never blanks anything.
  expect(update(row(0, { name: "Lisinopril" }))).toMatchObject({ changes: [], patch: {} });
});

it("is null where it can't tell which medication, or the row isn't one to update", () => {
  const strong = row(0, { name: "Lisinopril", strength: "20 mg" });
  expect(update(strong, { current: [] })).toBeNull();
  expect(update(strong, { current: [HERE, { ...HERE, id: "med-2", strength: "5 mg" }] })).toBeNull();
  expect(update(strong, { rows: [strong, row(1, { name: "lisinopril", strength: "5 mg" })] })).toBeNull();
  // Two rows of different names that are both the one medication.
  const named = { current: [{ ...HERE, name: "Lisinopril (Zestril)" }] };
  const brand = row(1, { name: "Zestril", strength: "5 mg" });
  expect(update(strong, named)).not.toBeNull();
  expect(update(strong, { ...named, rows: [strong, brand] })).toBeNull();
  expect(update(brand, { ...named, rows: [strong, brand] })).toBeNull();
  expect(update(row(0, strong.values, "stopped"))).toBeNull();
  expect(update(row(0, strong.values, "missed"))).toBeNull();
});

it("changes the dose times only with new directions that plainly say another number of doses a day", () => {
  const bid = row(0, { name: "Lisinopril", directions: "Take 1 tablet twice daily" });
  expect(update(bid, { schedule: twice })).toMatchObject({
    changes: [{ field: "directions" }, { field: "schedule", from: once, to: twice }],
    patch: { schedule: twice },
    before: { schedule: once },
    timesStay: false,
  });
  // The same count keeps the group's own times; directions that aren't plain keep them too.
  const morning: MedicationSchedule = { type: "scheduled", slots: [{ time: "09:00" }] };
  const each = row(0, { name: "Lisinopril", directions: "Take 1 tablet every morning" });
  expect(update(each, { schedule: morning })).toMatchObject({
    patch: { directions: each.values.directions },
    timesStay: true,
  });
  expect(update(each, { schedule: morning })?.patch).not.toHaveProperty("schedule");
  expect(update(bid, { schedule: null })).toMatchObject({ timesStay: true });
  // An unknown schedule takes the new one.
  expect(
    update(each, { schedule: morning, current: [{ ...HERE, schedule: { type: "unknown" } }] })?.patch
      .schedule,
  ).toEqual(morning);
  // The directions unchanged never touch the times, whatever the draft proposes.
  expect(update(SAME, { schedule: twice })).toMatchObject({ changes: [], timesStay: false });
  // A med time set to every 8 hours is three doses a day, counted through its med time.
  const inComfort: MedicationSchedule = { type: "scheduled", slots: [{ passId: COMFORT }] };
  expect(dosesADay(inComfort, PASSES)).toBe(3);
  const three: MedicationSchedule = {
    type: "scheduled",
    slots: [{ time: "08:00" }, { time: "14:00" }, { time: "20:00" }],
  };
  const tid = row(0, { name: "Lisinopril", directions: "Take 1 tablet three times a day" });
  expect(update(tid, { schedule: three, current: [{ ...HERE, schedule: inComfort }] })).toMatchObject({
    timesStay: true,
  });
  expect(dosesADay({ type: "asNeeded" }, PASSES)).toBe(0);
});

it("says a stored dose stays, and never patches it", () => {
  const current = [{ ...HERE, dose: "1 tablet" }];
  const two = row(0, { name: "Lisinopril", directions: "Take 2 tablets daily" });
  const changed = update(two, { current });
  expect(changed?.doseStays).toBe("1 tablet");
  expect(changed?.patch).not.toHaveProperty("dose");
  expect(update(SAME, { current })?.doseStays).toBeNull();
  expect(update(two)?.doseStays).toBeNull();
});

it("offers no update from a line that is no plain order", () => {
  const given = { ...row(0, { name: "Lisinopril", strength: "20 mg" }), told: true as const };
  expect(update(given)).toBeNull();
  expect(update({ ...SAME, told: true as const } as typeof SAME)).toMatchObject({ changes: [] });
});

it("writes new directions and the times that follow only once they were said right", () => {
  const both = row(0, { name: "Lisinopril", strength: "20 mg", directions: "Take 1 tablet twice daily" });
  const change = update(both, { schedule: twice });
  expect(updateAsSaid(change, { said: true })).toBe(change);
  expect(updateAsSaid(change, {})).toMatchObject({
    patch: { strength: "20 mg" },
    before: { strength: "10 mg" },
  });
  expect(Object.keys(updateAsSaid(change, {})?.patch ?? {})).toEqual(["strength"]);
});

it("offers no new strength for the same amount in another unit", () => {
  const current = [{ ...HERE, strength: "1 g" }];
  const said = (strength: string) => update(row(0, { name: "Lisinopril", strength }), { current })?.changes;
  expect(said("1000 mg")).toEqual([]);
  expect(said("500 mg")).toEqual([{ field: "strength", from: "1 g", to: "500 mg" }]);
});
