import { expect, test } from "vitest";

import { parseQuickEntry, type QuickEntryContext } from "../../db/schema/assistant/quickEntry";

// The rule for a dose's amount, over lines made from its parts rather than a list of wordings: the amount said is
// read whole, on the medication it was said of, or it is asked for. Plain lines never ask.

const MET = "0190a0a0-0000-7000-8000-000000000001";
const LIS = "0190a0a0-0000-7000-8000-000000000002";
const context: QuickEntryContext = {
  now: new Date("2026-11-20T06:30:00.000Z"),
  timeZone: "America/Los_Angeles",
  units: { temperature: "f", weight: "lb", glucose: "mg/dL", volume: "mL", energy: "kcal" },
  medications: [
    { id: MET, name: "Metformin", strength: "500 mg", dose: "2 tablets" },
    { id: LIS, name: "Lisinopril", strength: "10 mg", dose: "1 tablet" },
  ],
  providers: [],
};

/** Each dose the line saves unless changed: its medication and amount, "asks" for one that waits. */
const doses = (line: string) =>
  parseQuickEntry(line, context).parts.flatMap(({ readings: [top] }) =>
    top!.actions.flatMap((action) =>
      action.type === "logDose"
        ? [[action.medicationId, top!.asksAmount ? "asks" : action.amount] as const]
        : [],
    ),
  );

const WHEN = [
  ...["", "at 8", "at 8:30 pm", "around 9", "this morning", "half an hour ago", "2 hours ago", "before bed"],
  ...["at a quarter past 8", "30 minutes before dinner"],
];
const WHY = [
  ...["", "with food", "for pain", "for pain 4/5", "with half a glass of water", "crushed in applesauce"],
  ...["and she ate half her lunch", "and pain 5", "and bp 120/80"],
];
const around = WHEN.flatMap((when) => WHY.map((why) => (when + " " + why).trim()));

test("a plain amount is read, whatever else the line tells", () => {
  const wrong = around.flatMap((rest) =>
    ["1 tablet", "2 tablets", "half a tablet", "one tablet", "500 mg"].flatMap((amount) =>
      [`gave metformin ${amount} ${rest}`, `gave ${amount} of metformin ${rest}`].filter((line) => {
        const [dose, ...more] = doses(line);
        return more.length > 0 || dose?.[0] !== MET || dose[1] !== amount;
      }),
    ),
  );
  expect(wrong).toEqual([]);
});

test("an amount with a half is read whole or asked for", () => {
  const wrong = [...around, "a day", "the usual", "slowly", "and a nap", "room 4", "to be safe"].flatMap(
    (rest) =>
      ["1 1/2", "1½", "1-1/2", "one and a half", "1 and 1/2"].flatMap((amount) =>
        [
          `gave metformin ${amount} tablets ${rest}`,
          `gave ${amount} tablets of metformin ${rest}`,
          `gave metformin ${amount} ${rest}`,
          `gave ${amount} metformin ${rest}`,
        ].filter((line) => {
          const [dose, ...more] = doses(line);
          return (
            more.length > 0 || dose?.[0] !== MET || ![`${amount} tablets`, "asks"].includes(dose[1] ?? "")
          );
        }),
      ),
  );
  expect(wrong).toEqual([]);
});

test("a range, or a half given besides, is asked for", () => {
  const ranges = [
    "1-2",
    "1/2-1",
    "1 to 2",
    "1 or 2",
    "one or two",
    "half to one",
    "1 maybe 2",
    "1-1½",
  ].flatMap((range) => [`${range} tablets`, range]);
  const later = [
    "and another half",
    "and later a half",
    "plus another half",
    "and half crushed",
    "and dad gave a half",
  ];
  const lines = ["", "at 8", "crushed", "with food", "for pain", "slowly", "a day"].flatMap((rest) => [
    ...ranges.map((range) => `gave metformin ${range} ${rest}`),
    ...later.map((half) => `gave metformin 1 tablet ${half} ${rest}`),
  ]);
  expect(lines.filter((line) => doses(line).every(([, amount]) => amount !== "asks"))).toEqual([]);
});

test("no amount is saved on the other of two medications, and neither is dropped unasked", () => {
  const amounts = ["", "1 tablet", "3 tablets", "1 1/2 tablets"];
  const wrong = ["and", "&", ",", "then", "plus", "with", "along with", "y", "con"].flatMap((joiner) =>
    amounts.flatMap((a) =>
      amounts.flatMap((b) =>
        [
          `gave metformin ${a} ${joiner} lisinopril ${b}`,
          `gave ${a && `${a} of`} metformin ${joiner} ${b && `${b} of`} lisinopril`,
        ].filter((line) => {
          const read = doses(line);
          if (read.some(([, amount]) => amount === "asks")) return false;
          const said = new Map(read);
          return said.get(MET) !== (a || "2 tablets") || said.get(LIS) !== (b || "1 tablet");
        }),
      ),
    ),
  );
  expect(wrong).toEqual([]);
});
