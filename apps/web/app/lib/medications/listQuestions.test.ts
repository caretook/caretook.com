import type { ListedField, ScanRow } from "@caretook/data/domain";

import { describe, expect, it } from "vitest";
import {
  checkListed,
  listedAsSaid,
  listQuestions,
  printedDirections,
  saysTwoOftens,
  strengthsIn,
} from "./listQuestions";

const WORDS = {
  ask: (key: string) => `${key}?`,
  label: (key: string) => key,
  form: (form: string) => form,
  leaveOut: "none",
  nearName: "like it",
};
const near = (text: string) => (text === "Lisinoprl" ? ["Lisinopril", "Fosinopril", "Moexipril"] : []);
const asks = (values: Partial<Record<ListedField, string>>, unsure: ListedField[], source: string) =>
  listQuestions({ values, unsure, source }, near, WORDS);
const answers = (...args: Parameters<typeof asks>) => asks(...args)[0]?.answers.map(({ value }) => value);

describe("listQuestions", () => {
  it("asks a name on no list with the nearest listed ones first, then the word as printed", () => {
    expect(answers({ nameRead: "Lisinoprl" }, ["name"], "Lisinoprl 10 mg")).toEqual([
      "Lisinopril",
      "Fosinopril",
      "Lisinoprl",
    ]);
    expect(answers({ nameRead: "Zorbline" }, ["name"], "Zorbline 10 mg")).toEqual(["Zorbline"]);
  });
  it("says which names are only like the printed one", () => {
    expect(asks({ nameRead: "Lisinoprl" }, ["name"], "Lisinoprl 10 mg")[0]?.answers).toEqual([
      { value: "Lisinopril", under: "like it" },
      { value: "Fosinopril", under: "like it" },
      { value: "Lisinoprl" },
    ]);
  });
  it("asks a strength with the one read, then the entry's others, each once", () => {
    const [strength] = asks({ name: "Metoprolol", strength: "25 mg" }, ["strength"], "Metoprolol 25mg 50 mg");
    expect(strength?.answers).toEqual([{ value: "25 mg" }, { value: "50 mg" }]);
    expect(strength?.printed).toBe("Metoprolol 25mg 50 mg");
  });
  it("opens the box where there is nothing to offer, and never asks directions among them", () => {
    expect(asks({ name: "Warfarin" }, ["strength", "directions"], "Warfarin")).toMatchObject([
      { key: "strength", answers: [], typed: true, none: "none" },
    ]);
  });
  it("offers a form among all there are, the one read first", () => {
    const [form] = asks({ name: "Warfarin", form: "patch" }, ["form"], "Warfarin patch");
    expect(form).toMatchObject({ only: true });
    expect(form?.answers[0]?.value).toBe("patch");
  });
});

it("finds the strengths a line prints, and no count or time", () => {
  expect(strengthsIn("Amoxicillin 250 mg/5 mL take 2 tablets at 9 AM")).toEqual(["250 mg/5 mL"]);
});

it("shows directions over the lines that say them, not the whole of a long entry", () => {
  const source = "Lisinopril 10 mg\nTablet\nTake 1 tablet by mouth\nevery morning\nQty 30";
  expect(printedDirections(source, "Take 1 tablet by mouth every morning")).toBe(
    "Take 1 tablet by mouth\nevery morning",
  );
  expect(printedDirections("Lisinopril\nOnce daily", "Once daily")).toBe("Lisinopril\nOnce daily");
});

describe("directions that say how often in two ways", () => {
  it.each([
    "1 tablet daily, once a week",
    "weekly, daily",
    "every other day, daily",
    "al día, una vez por semana",
    "Take 1 tablet twice daily At bedtime",
    "every 4 to 6 hours for pain At bedtime",
    "Take 1 tablet nightly every morning",
    "four times a day in the morning",
    "twice daily once daily",
  ])("are in doubt: %s", (directions) => expect(saysTwoOftens(directions)).toBe(true));
  it.each([
    "Take 1 tablet daily at bedtime",
    "Take 1 tablet once daily in the morning",
    "Take 1 tablet twice a day, morning and evening",
    "Take 1 tablet in the morning and at bedtime",
    "Take 1 tablet nightly at bedtime",
    "Three times a day with meals and at bedtime",
    "once a week on Sunday",
    "twice a week",
    "Take 1 tablet every 8 hours",
    "Tomar 1 tableta dos veces al día",
  ])("are plain: %s", (directions) => expect(saysTwoOftens(directions)).toBe(false));
  it("are marked on their row, and nothing else is", () => {
    const row = (directions: string): ScanRow<ListedField> => ({
      reading: { values: { name: "Metoprolol", directions }, unsure: [] },
      source: directions,
    });
    expect(checkListed([row("weekly, daily"), row("Once daily")]).map((one) => one.reading.unsure)).toEqual([
      ["directions"],
      [],
    ]);
  });
});

it("saves directions only once they were said right", () => {
  const values = { name: "Warfarin", strength: "5 mg", directions: "Once daily" };
  expect(listedAsSaid({ values })).toEqual({ name: "Warfarin", strength: "5 mg" });
  expect(listedAsSaid({ values, said: true })).toEqual(values);
});
