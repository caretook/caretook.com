import type { QuickEntryContext } from "./quickEntry";

import { describe, expect, test } from "vitest";
import { parseQuickEntry } from "./quickEntry";

// A note piece beside a bare medication name takes that dose back only when its refusal, hold or "no" is
// about the medication ("metformin, she said no"): a piece cued as a note, or a refusal of something
// else, stays a note beside the dose as typed.

const MET = "11111111-1111-4111-8111-111111111111";
const LIS = "22222222-2222-4222-8222-222222222222";

const context: QuickEntryContext = {
  now: new Date("2026-11-19T16:00:00Z"),
  timeZone: "America/Los_Angeles",
  units: { temperature: "f", weight: "lb", glucose: "mg/dL", volume: "mL" },
  medications: [
    { id: MET, name: "Metformin", strength: "500 mg", dose: "1 tablet" },
    { id: LIS, name: "Lisinopril", strength: "10 mg", dose: "1 tablet" },
  ],
  providers: [],
};

/** Each dose's medication and status, in order. */
const doses = (line: string) =>
  parseQuickEntry(line, context).parts.flatMap((p) =>
    p.readings[0]!.actions.flatMap((a) => (a.type === "logDose" ? [[a.medicationId, a.status]] : [])),
  );

describe("a dose taken back by the piece beside it", () => {
  test.each([
    // A piece cued as a note stays a note.
    ["metformin, n: she refused it", [MET, "given"]],
    ["Gave lisinopril, metformin, note: she said no", [LIS, "given"], [MET, "given"]],
    // A refusal of something else, said before or after, refuses no medication.
    ["metformin, she refused lunch"],
    ["she refused her bath, metformin"],
    ["Gave lisinopril, metformin, she skipped the walk", [LIS, "given"], [MET, "given"]],
    ["d: metformin, she refused lunch", [MET, "given"]],
    // A refusal of the medication, or of a word standing for it, still refuses it.
    ["metformin, she refused it", [MET, "refused"]],
    ["metformin, she said no", [MET, "refused"]],
    ["d: she refused, metformin", [MET, "refused"]],
    ["metformin, it was not given", [MET, "skipped"]],
    // A reason or a time after the refusal is no other thing refused.
    ["Gave lisinopril, metformin, she refused because of nausea", [LIS, "given"], [MET, "refused"]],
    ["d: metformin, she refused today", [MET, "refused"]],
    ["she refused again this morning, metformin", [MET, "refused"]],
    ["she declined due to nausea, metformin", [MET, "refused"]],
    ["metformin, after lunch she refused", [MET, "refused"]],
    // So does any word after it that isn't an everyday thing besides the medication.
    ["Gave lisinopril, metformin, she simply refused", [LIS, "given"], [MET, "refused"]],
    ["d: metformin, she refused outright", [MET, "refused"]],
    ["metformin, she refused flat out", [MET, "refused"]],
    ["metformin, she completely refused", [MET, "refused"]],
    ["metformin, she refused zorblatt", [MET, "refused"]],
  ])("%s", (line, ...expected) => {
    expect(doses(line)).toEqual(expected);
  });
});
