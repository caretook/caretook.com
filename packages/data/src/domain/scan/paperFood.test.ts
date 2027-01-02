import { describe, expect, it } from "vitest";
import { paperListsOf } from "./paperLists.fixture";
import { h, p, paper, title } from "./papers.fixture";
import { paperOf } from "./paperTarget";

// An oil the lists of medicines have, in a paper's words about food and in its words about a medicine. All made up.

const LISTS = paperListsOf(["Coconut oil", "Krill oil", "Lisinopril", "Olive oil"]);
const read = (heading: string, line: string) =>
  paperOf(
    { lines: paper([[title("After Visit Summary"), h(heading), p(line)]]), barcodes: [] },
    LISTS,
  ).rows.map(({ reading }) => reading.values.name);

describe.each(["Medications", "Medication changes", "What to do next", "Instructions"])(
  "under %s",
  (heading) => {
    it.each([
      "Cook with olive oil instead of butter.",
      "Start using olive oil instead of butter.",
      "Avoid coconut oil and butter.",
      "Use 2 tablespoons of olive oil a day when cooking.",
      "Replace lard with olive oil.",
      "Limit coconut oil.",
      "Coconut oil raises cholesterol.",
      "Use olive oil every day for a healthy heart.",
      "Use olive oil instead of other oils.",
      "Use olive oil on bread.",
      "Use olive oil for your meals.",
      "Use extra virgin olive oil.",
    ])("a sentence about food is no medicine: %s", (line) => {
      expect(read(heading, line)).toEqual([]);
    });

    it.each([
      ["Take olive oil 1 tablespoon by mouth daily", "Olive oil"],
      ["Coconut oil 1000 mg capsule, 1 daily after you eat", "Coconut oil"],
      ["Put 2 drops of olive oil in the ear twice a day.", "Olive oil"],
      ["Stop olive oil capsules", "Olive oil"],
      ["Olive oil as needed for ear wax", "Olive oil"],
      ["Coconut oil, apply to dry skin", "Coconut oil"],
      ["Stop using coconut oil on the rash", "Coconut oil"],
      ["Stop taking olive oil", "Olive oil"],
      ["Start olive oil", "Olive oil"],
      ["Olive oil 1 tablespoon daily before eating", "Olive oil"],
      ["Take krill oil 500 mg daily", "Krill oil"],
      ["Take lisinopril 10 mg daily and cook with olive oil.", "Lisinopril"],
    ])("a dose of it is one: %s", (line, name) => {
      expect(read(heading, line)).toEqual([name]);
    });
  },
);

it.each([
  "Do not take olive oil",
  "Olive oil for ear wax",
  "Olive oil as needed",
  "Olive oil for constipation",
  "Stop olive oil today",
  "Olive oil 5 mL daily, avoid fried foods",
  "Extra virgin olive oil 1 tablespoon daily",
  "Virgin coconut oil 1 tbsp twice daily",
  "Olive oil 1 tablespoon daily for cholesterol",
  "Virgin coconut oil, apply to dry skin twice a day",
  "Olive oil 1 tablespoon daily with meals",
  "Olive oil for high cholesterol",
  "Olive oil 1 tablespoon between meals",
  "Olive oil daily at meals",
  "Olive oil in the morning instead of laxative",
  "Start olive oil instead of mineral oil",
  "Olive oil 1 tablespoon daily, limit 2 a day",
])("a list's line keeps its medicine: %s", (line) => {
  expect(read("Medications", line)).toHaveLength(1);
});

it("is one where a list of medicines has its name alone", () => {
  expect(read("Medications", "Olive oil")).toEqual(["Olive oil"]);
});
