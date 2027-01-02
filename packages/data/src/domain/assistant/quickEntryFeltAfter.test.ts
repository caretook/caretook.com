import { describe, expect, test } from "vitest";

import { parseQuickEntry, type QuickEntryContext } from "../../db/schema/assistant/quickEntry";

// How someone was after what a line tells: a symptom of its own beside the note, where the line says it plainly.

const context: QuickEntryContext = {
  now: new Date("2026-11-20T18:30:00.000Z"),
  timeZone: "America/Los_Angeles",
  units: { temperature: "f", weight: "lb", glucose: "mg/dL", volume: "mL", energy: "kcal" },
  medications: [],
  providers: [],
};
const read = (line: string) =>
  parseQuickEntry(line, context).parts.map((part) => {
    const action = part.readings[0]!.actions[0]!;
    if (action.type === "logSymptom") return { symptom: action.name, severity: action.severity };
    return action.type === "addNote" ? action.title : action.type;
  });

describe("a symptom after what a note tells", () => {
  test.each([
    ["She walked to the mailbox and was dizzy after", "She walked to the mailbox", "Dizziness"],
    ["Mom walked around the block, then felt a bit nauseous", "Mom walked around the block", "Nausea"],
    [
      "My wife climbed the stairs and was short of breath",
      "My wife climbed the stairs",
      "Shortness of breath",
    ],
    ["At 9am she walked to the park and she was dizzy", "At 9am she walked to the park", "Dizziness"],
    ["This morning he walked the dog but got tired afterwards.", "This morning he walked the dog", "Fatigue"],
    ["Yesterday Mom walked to the park and she was dizzy", "Yesterday Mom walked to the park", "Dizziness"],
    ["Mom walked to Target and she was dizzy after", "Mom walked to Target", "Dizziness"],
    ["Mom sat in Central Park and she was dizzy after", "Mom sat in Central Park", "Dizziness"],
    ["Mom flew to Boston and she was tired after", "Mom flew to Boston", "Fatigue"],
    ["Mom splashed at Lakeside and she was tired after", "Mom splashed at Lakeside", "Fatigue"],
    ["Mom walked to Ann Arbor and she was tired after", "Mom walked to Ann Arbor", "Fatigue"],
    // Any of the parser's own symptom words that say how somebody was.
    ["Mom walked to the park and was coughing after", "Mom walked to the park", "Cough"],
    ["She walked to the mailbox and was constipated after", "She walked to the mailbox", "Constipation"],
  ])("%s", (line, note, symptom) => {
    expect(read(line)).toEqual([note, { symptom, severity: null }]);
  });

  test("is of the day the line says", () => {
    const at = parseQuickEntry("Yesterday she walked to the park and was dizzy after", context).parts.map(
      (part) => {
        const action = part.readings[0]!.actions[0]!;
        return "occurredAt" in action ? action.occurredAt.slice(0, 10) : null;
      },
    );
    expect(at).toEqual(["2026-11-19", "2026-11-19"]);
  });

  test("somebody of the group is no place", () => {
    const line = "Mom walked over to Ann and she was dizzy";
    const group = { ...context, members: [{ id: "a", name: "Ann Lee" }] };
    expect(parseQuickEntry(line, group).parts).toHaveLength(1);
  });

  test.each([
    "She walked to the mailbox and wasn't dizzy",
    "She never walked to the mailbox and was dizzy",
    "She walked to the mailbox and was dizzy last week",
    "Last week she walked to the mailbox and was dizzy",
    "Dr. Lee said she walked and was dizzy",
    "She might walk to the mailbox and get dizzy",
    "We walked to the mailbox and I was dizzy after",
    "Her sister visited and was tired after",
    "Mom's friend visited and was tired after",
    "The nurse came and was sick",
    "Mom visited her sister and she was tired after",
    "Mom talked to Ann and she was tired after",
    "Mom waved at Ann and she was tired after",
    "Mom snapped back at Tess and she was tearful",
    "Mom confided in Tess and she was tearful",
    "Mom walked to Ann and she was tired after",
    "She walked to the clinic and was hurt after",
    "She walked to the clinic and was exhausting after",
    "Mom walked to the park with Ann and she was dizzy",
    "Mom went to Ann's and she was dizzy after",
    "She saw her friend Ann. Ann walked in and was tired",
    "She walked to the mailbox and was less dizzy",
    "She walked to the store and was sick of waiting",
    "She took a walk and was dizzy after?",
  ])("stays one note: %s", (line) => {
    expect(read(line)).toEqual([line]);
  });
});
