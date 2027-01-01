import { expect, test } from "vitest";
import { isStoppedHere, listedStop } from "./listedStop";

const NOW = { today: "2026-12-20", dayFirst: false };
const one = (id: string, name: string, strength: string | null) => ({ id, name, strength });
const row = (id: number, name: string, strength = "", doubt: "stopped" | null = "stopped", said = "") => ({
  id,
  values: { name, ...(strength && { strength }) },
  doubt,
  source: `${name} ${strength} ${said || (doubt ? "Discontinued" : "Active")}`,
});
const LISINOPRIL = one("now", "Lisinopril", "10 mg");
const HAS = { current: [LISINOPRIL], past: [] };
const act = (rows: ReturnType<typeof row>[], has: Parameters<typeof listedStop>[2] = HAS) =>
  listedStop(rows[0]!, rows, has, NOW);

test("the one current medicine of its name is stopped, on the day printed, its other strength said", () => {
  expect(act([row(0, "Lisinopril", "10 MG")])).toMatchObject({
    act: "stop",
    id: "now",
    day: null,
    other: null,
  });
  expect(act([row(0, "Lisinopril", "20 mg", "stopped", "stopped 03/02/2026")])).toMatchObject({
    act: "stop",
    day: "2026-03-02",
    other: "20 mg",
  });
});

test("a day printed before the medicine started is no day it stopped", () => {
  const current = [{ ...LISINOPRIL, startedOn: "2026-05-01" }];
  const line = row(0, "Lisinopril", "10 mg", "stopped", "stopped 03/02/2026");
  expect(act([line], { current, past: [] })).toMatchObject({ act: "stop", day: null });
});

test("nothing is stopped by a plain line, one on hold, or one of a medicine the group lacks", () => {
  expect(act([row(0, "Lisinopril", "10 mg", null)])).toBeNull();
  expect(act([row(0, "Lisinopril", "10 mg", "stopped", "- ON HOLD")])).toBeNull();
  expect(act([row(0, "Warfarin", "5 mg")])).toBeNull();
});

test("where another line is the medicine they take, only the one plainly meant is stopped", () => {
  // Their 10 mg was changed to 20 mg.
  expect(act([row(0, "Lisinopril", "10 mg"), row(1, "Lisinopril", "20 mg", null)])).toMatchObject({
    act: "stop",
  });
  // They take the 10 mg: the 20 mg that was stopped isn't it. Nor is one that says no strength.
  expect(act([row(0, "Lisinopril", "20 mg"), row(1, "Lisinopril", "10 mg", null)])).toBeNull();
  expect(act([row(0, "Lisinopril"), row(1, "Lisinopril", "10 mg", null)])).toBeNull();
  expect(act([row(0, "Lisinopril", "20 mg"), row(1, "Lisinopril", "10 mg")])).toBeNull();
});

test("one the group has as stopped is here as that, also beside another strength they take", () => {
  const past = [one("was", "Lisinopril", "20 mg")];
  expect(act([row(0, "Lisinopril", "20 mg")], { current: [], past })).toMatchObject({
    act: "here",
    id: "was",
  });
  expect(act([row(0, "Lisinopril", "20 mg")], { current: [LISINOPRIL], past })).toMatchObject({
    act: "here",
    id: "was",
  });
  expect(act([row(0, "Lisinopril", "5 mg")], { current: [], past })).toBeNull();
  expect(isStoppedHere({ name: "Lisinopril", strength: "20 mg" }, { current: [], past })).toBe("here");
  expect(isStoppedHere({ name: "Lisinopril", strength: "5 mg" }, { current: [], past })).toBe(false);
});

test("of several current ones none is stopped", () => {
  const current = [LISINOPRIL, one("too", "Lisinopril", "40 mg")];
  expect(act([row(0, "Lisinopril", "10 mg")], { current, past: [] })).toMatchObject({ act: "several" });
});
