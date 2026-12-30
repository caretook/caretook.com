import { expect, test } from "vitest";
import { parseQuickEntry, type QuickEntryContext } from "../../db/schema/assistant/quickEntry";

// A half right after a reading's number: its own card asks which was meant. Every line is made up.

const context: QuickEntryContext = {
  now: new Date("2026-11-20T18:30:00Z"),
  timeZone: "America/Los_Angeles",
  units: { temperature: "f", weight: "kg", glucose: "mg/dL", volume: "mL", energy: "kcal" },
  medications: [
    { id: "11111111-1111-4111-8111-111111111111", name: "Metformin", strength: "500 mg", dose: "1 tablet" },
  ],
  providers: [],
};
const parts = (line: string) => parseQuickEntry(line, context).parts;
/** Each part's best reading, short: its values and note, a dose's amount, "?" where Save waits for a pick. */
const shown = (line: string) =>
  parts(line).map(({ readings: [best] }) => {
    const action = best!.actions[0]!;
    const asks = best!.asksAmount ? "?" : "";
    if (action.type === "logDose") return `dose ${action.amount}${asks}`;
    if (action.type !== "logVital") return best!.kind;
    const values = action.readings.map((r) => ("value" in r ? r.value : r.type));
    return `${values.map((v) => (typeof v === "number" ? Math.round(v * 10) / 10 : v)).join("+")}${asks}${action.note ? ` (${action.note})` : ""}`;
  });

test.each([
  ["She weighs 72 1/2", "72 1/2", ["72.5", "72"], "1/2"],
  ["She weighs 72½", "72½", ["72.5", "72"], "½"],
  ["She weighs 72 and a half", "72 and a half", ["72.5", "72"], "a half"],
  ["She weighs 72, and a half", "72, and a half", ["72.5", "72"], "a half"],
  ["Weight 72 and a half kilos", "72 and a half", ["72.5 kilos", "72 kilos"], "a half"],
  ["72 1/2 kg", "72 1/2", ["72.5 kg", "72 kg"], "1/2"],
  ["Weight 72 kg and 1/2 at 8am", "72 kg and 1/2", ["72.5 kg", "72 kg"], "1/2"],
  ["v: 72 1/2 kg", "72 1/2", ["72.5 kg", "72 kg"], "1/2"],
])("asks which was meant, and saves neither unasked: %s", (line, heard, choices, half) => {
  const all = parts(line);
  expect(all).toHaveLength(1);
  const [ask, more, less, ...rest] = all[0]!.readings;
  const blocking = ask!.warnings.filter((w) => w.blocking);
  expect(blocking).toHaveLength(1);
  expect(blocking[0]!.message).toContain(`“${heard}”`);
  expect([more!.amountChoice, less!.amountChoice]).toEqual(choices);
  expect(more!.actions).toMatchObject([{ readings: [{ type: "weight", value: 72.5 }], note: null }]);
  // What was typed stays with the number alone: "1/2" may have been a date.
  expect(less!.actions).toMatchObject([{ readings: [{ type: "weight", value: 72 }], note: half }]);
  expect([...more!.warnings, ...less!.warnings].some((w) => w.blocking)).toBe(false);
  expect(more!.actions[0]).toHaveProperty(
    "occurredAt",
    (less!.actions[0] as { occurredAt: string }).occurredAt,
  );
  expect(rest.map((r) => r.kind)).toContain("note");
});

test.each([
  // Each half on its own card, whatever else the line says read as it is without the half.
  ["Weight 72 and a half, temp 99 1/2, hr 70", ["72? (a half)", "37.2? (1/2)", "70"]],
  ["Weight 72 and a half and gave metformin", ["72? (a half)", "dose 1 tablet"]],
  ["Gave metformin 1 and a half, weight 72 and a half", ["dose 1 and a half tablets", "72? (a half)"]],
  ["bp 120/80 weight 72 1/2", ["bloodPressure+72? (1/2)"]],
  ["Weight 72 1/2 after breakfast", ["72? (1/2, after breakfast)"]],
  ["Weight 72 1/2 kg @0830", ["72? (1/2)"]],
  ["Weight 72 and a half yesterday at 8pm", ["72? (a half)"]],
  ["Weight 72 1/2 hr 70", ["72? (1/2)", "70"]],
  ["Weight 72 and a half, gave metformin", ["72? (a half)", "dose 1 tablet"]],
  ["Weight 72 and a half, then gave metformin 1 tablet", ["72? (a half)", "dose 1 tablet"]],
  ["Weight 72 and a half and then metformin 2 tablets", ["72?", "note"]],
  ["bp 120/80 weight 72 1/2 temp 99 1/2", ["bloodPressure+72? (1/2)", "37.2? (1/2)"]],
  // A half that may be the dose's too: the reading asks, and the dose stays as it is read without the question.
  ["Weight 72, and a half, metformin at 8", ["72?", "dose half a tablet"]],
  ["Weight 72 kg, and a half, metformin at 8", ["72?", "dose half a tablet"]],
  ["Weight 72 and a half, tablet of metformin at 8", ["72?", "dose a half, tablet"]],
  ["Weight 72 and a half given, metformin at 8", ["72?", "note"]],
  // Only the second of two that say the same.
  ["Weight 72, weight 72 and a half, gave metformin", ["72", "72? (a half)", "dose 1 tablet"]],
])("a half keeps to its own card: %s", (line, cards) => {
  expect(shown(line)).toEqual(cards);
});

test.each([
  // A half of something else, a time's, a date's or a dose's; and a note asked for.
  ["Weight 72 and a half tablet of metformin", ["72", "dose a half tablet"]],
  ["Temp 99 1/2 hour after meds", ["37.2 (1/2 hour after meds)"]],
  ["Pulse 72 1/2 hour ago", ["72 (1/2 hour ago)"]],
  ["labs: glucose 100 1/2", ["note"]],
  ["Weight 72, and half her lunch", ["72", "note"]],
  ["Weight 72 and a half cup of soup", ["72", "note"]],
  ["Weight 72 and half and half in her coffee", ["72", "note"]],
  ["Weight 72 2 and a half hours ago", ["72"]],
  ["Pulse 72 half an hour ago", ["72"]],
  ["Weight 72 1/2/26", ["72"]],
  ["Weight 72\nand a half", ["72", "note"]],
  ["n: weight 72 1/2", ["note"]],
])("no question where the half isn't surely beside the reading's number: %s", (line, cards) => {
  expect(shown(line)).toEqual(cards);
});
