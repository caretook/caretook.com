import type { PassLike } from "@caretook/data/schema";
import type { Pill } from "./pillTimes";

import { medications } from "@caretook/data/i18n";
import { expect, it } from "vitest";
import spanish from "../../../../../packages/data/src/i18n/es/medications";
import { PILL_NAMES, PILLS, pillChoice, pillSchedule, pillSlots } from "./pillTimes";

const LABELS = { morning: "Morning", noon: "Noon", evening: "Evening", bedtime: "Bedtime" };
const pass = (id: string, name: string, time: string, more: Partial<PassLike> = {}): PassLike => ({
  id,
  name,
  time,
  sortOrder: 0,
  ...more,
});
const GROUP = [pass("p-morning", "Morning", "07:30"), pass("p-evening", "evening ", "19:00")];

it("uses the group's med time of the name, and makes one at the usual time where it has none", () => {
  expect(pillSlots(["morning", "noon", "evening", "bedtime"], GROUP, LABELS)).toEqual({
    morning: { passId: "p-morning" },
    noon: { time: "12:00", name: "Noon" },
    evening: { passId: "p-evening" },
    bedtime: { time: "21:00", name: "Bedtime" },
  });
});

it("finds a med time named in the other language, and names a new one in this device's", () => {
  const spanish = [pass("p-1", "mañana", "08:00"), pass("p-2", "Al acostarse", "22:00")];
  const labels = { morning: "Mañana", noon: "Mediodía", evening: "Noche", bedtime: "Al acostarse" };
  expect(pillSlots(["morning", "bedtime"], spanish, LABELS)).toEqual({
    morning: { passId: "p-1" },
    bedtime: { passId: "p-2" },
  });
  expect(pillSlots(["noon"], GROUP, labels)).toEqual({ noon: { time: "12:00", name: "Mediodía" } });
});

it("sends a plain time once the group has all the med times it may", () => {
  const seven = [...GROUP, ...[1, 2, 3, 4, 5].map((n) => pass(`p-${n}`, `Time ${n}`, `1${n}:00`))];
  expect(pillSlots(["noon", "bedtime"], seven, LABELS)).toEqual({
    noon: { time: "12:00", name: "Noon" },
    bedtime: { time: "21:00", name: "" },
  });
  // A deleted med time takes no room and gives no match.
  const gone = [...seven, pass("p-gone", "Noon", "12:00", { deletedAt: "2026-01-01T00:00:00.000Z" })];
  expect(pillSlots(["noon"], gone, LABELS)).toEqual({ noon: { time: "12:00", name: "Noon" } });
});

it("sends a plain time where a med time has the name but is as needed or every few hours", () => {
  const taken = [pass("p-bed", "Bedtime", "21:00", { timing: { type: "asNeeded" } })];
  expect(pillSlots(["bedtime"], taken, LABELS)).toEqual({ bedtime: { time: "21:00", name: "" } });
});

it("shows a schedule as times of day only when they say all of it", () => {
  expect(pillChoice(null, GROUP)).toEqual({ pills: [], asNeeded: false });
  expect(pillChoice({ type: "unknown" }, GROUP)).toEqual({ pills: [], asNeeded: false });
  expect(pillChoice({ type: "asNeeded" }, GROUP)).toEqual({ pills: [], asNeeded: true });
  expect(pillChoice({ type: "asNeeded", maxPerDay: 4 }, GROUP)).toBeNull();
  expect(
    pillChoice({ type: "scheduled", slots: [{ time: "21:00" }, { passId: "p-morning" }] }, GROUP),
  ).toEqual({ pills: ["morning", "bedtime"], asNeeded: false });
  // The afternoon, a med time's own amount, and the usual time of a name the group keeps at another.
  for (const slots of [
    [{ time: "14:00" }],
    [{ passId: "p-morning", amount: "2 tablets" }],
    [{ time: "08:00" }],
  ])
    expect(pillChoice({ type: "scheduled", slots }, GROUP)).toBeNull();
  expect(
    pillChoice(
      { type: "interval", everyMinutes: 360, from: "due", startsAt: "2026-01-01T08:00:00.000Z" },
      GROUP,
    ),
  ).toBeNull();
});

it("makes a whole schedule of what is chosen, which reads back as the same choice", () => {
  let n = 0;
  const made = (pills: readonly Pill[], passes: readonly PassLike[], asNeeded = false) => {
    const choice = { pills, asNeeded };
    const said = pillSchedule(choice, passes, LABELS, () => `new-${++n}`);
    const all = [...passes, ...said.passes.map((p) => pass(p.id, p.name, p.time))];
    expect(pillChoice(said.schedule, all)).toEqual(choice);
    return said;
  };
  expect(made([], GROUP)).toEqual({ schedule: { type: "unknown" }, passes: [] });
  expect(made([], GROUP, true)).toEqual({ schedule: { type: "asNeeded" }, passes: [] });
  expect(made(["morning", "noon"], GROUP)).toEqual({
    schedule: { type: "scheduled", slots: [{ passId: "p-morning" }, { passId: "new-1" }] },
    passes: [{ id: "new-1", name: "Noon", time: "12:00" }],
  });
  // No room for a new med time, and a name one of another rhythm has: plain times.
  const full = [...GROUP, ...[1, 2, 3, 4, 5, 6].map((i) => pass(`p-${i}`, `Time ${i}`, `1${i}:00`))];
  const taken = [pass("p-bed", "Bedtime", "21:00", { timing: { type: "asNeeded" } })];
  for (const passes of [full, taken])
    expect(made(["bedtime"], passes)).toEqual({
      schedule: { type: "scheduled", slots: [{ time: "21:00" }] },
      passes: [],
    });
});

it("shows no time of day for a med time it wouldn't post, where two have the name in two languages", () => {
  const both = [pass("p-en", "Morning", "07:00"), pass("p-es", "Mañana", "08:00")];
  const on = (passId: string) => pillChoice({ type: "scheduled", slots: [{ passId }] }, both);
  expect(pillSlots(["morning"], both, LABELS).morning).toEqual({ passId: "p-en" });
  expect(on("p-en")).toEqual({ pills: ["morning"], asNeeded: false });
  expect(on("p-es")).toBeNull();
});

it("knows each time of day by its name in every language's catalog", () => {
  for (const pill of PILLS)
    expect(PILL_NAMES[pill]).toEqual([medications.text.pills[pill], spanish.text.pills[pill]]);
});
