import type { QuickEntryMedication, QuickEntryProvider } from "@caretook/data/schema";

import { DEFAULT_UNITS, parseQuickEntry } from "@caretook/data/schema";
import { describe, expect, test } from "vitest";
import { jot } from "@caretook/data/i18n";
import {
  GO_TO_AHEAD,
  QUICK_ENTRY_PLACEHOLDER,
  quickEntryExamples,
  READER_REFUSAL,
  TRY_JOT_TITLE,
  TRY_LINE_WITHOUT_RECORDS,
  tryJotLines,
} from "./quickEntryCopy";
import { quickEntryRules } from "./quickEntryText";

// The tips' example lines (B-833): the group's own provider and medication,
// else the fictional defaults; never "appt"; each parses as the kind
// it shows.

const KINDS = [["vital"], ["dose"], ["symptom"], ["event"], ["todo"], ["dose", "vital", "note"]];

const medication = (id: string, name: string): QuickEntryMedication => ({
  id: `00000000-0000-4000-8000-00000000000${id}`,
  name,
  strength: "10 mg",
  dose: "1 tablet",
  directions: null,
  reason: null,
});
const provider = (id: string, name: string, type: QuickEntryProvider["type"]): QuickEntryProvider => ({
  id: `00000000-0000-4000-8000-00000000001${id}`,
  name,
  type,
  address: null,
});
const LISINOPRIL = medication("1", "Lisinopril");
const OKAFOR = provider("1", "Dr. Maya Okafor", "clinician");
const PRACTICE = provider("2", "Riverside Family Practice", "practice");

type Names = { medications: QuickEntryMedication[]; providers: QuickEntryProvider[] };
const kinds = (lines: readonly string[], names: Names) =>
  lines.map((line) => {
    const { parts } = parseQuickEntry(line, {
      now: new Date("2026-11-25T12:00:00Z"),
      timeZone: "America/Los_Angeles",
      units: DEFAULT_UNITS,
      ...names,
    });
    return parts.map((part) => part.readings[0]!.kind);
  });

describe("quickEntryExamples", () => {
  test("with none of the group's own, the fictional defaults, saying event", () => {
    const lines = quickEntryExamples();
    expect(lines).toHaveLength(KINDS.length);
    expect(lines[1]).toContain("metformin");
    expect(lines[3]).toMatch(/^event Dr Lee/);
    expect(lines.join(" ")).not.toMatch(/\bappt\b/);
    expect(quickEntryExamples({ providers: [provider("3", " ", "other")], medications: [] })).toEqual(lines);
  });

  test("they name the group's first clinician and first medication", () => {
    const lines = quickEntryExamples({ providers: [PRACTICE, OKAFOR], medications: [LISINOPRIL] });
    expect(lines[1]).toBe("gave Lisinopril at 8am");
    expect(lines[3]).toBe("Dr. Maya Okafor Friday 2pm");
    expect(lines[5]).toBe("gave Lisinopril, bp 130/85, slept well");
    expect(quickEntryRules(lines)).toContain("gave Lisinopril at 8am; pain 4 left knee; Dr. Maya Okafor");
    // No clinician: the first provider.
    expect(quickEntryExamples({ providers: [PRACTICE] })[3]).toBe("Riverside Family Practice Friday 2pm");
  });

  test("each default parses as the kind it shows (the dose once the group has metformin)", () => {
    expect(
      kinds(quickEntryExamples(), { medications: [medication("2", "Metformin")], providers: [] }),
    ).toEqual(KINDS);
    // With no names at all, the event still reads as one, linked to nobody.
    expect(kinds(quickEntryExamples().slice(2, 5), { medications: [], providers: [] })).toEqual([
      ["symptom"],
      ["event"],
      ["todo"],
    ]);
  });

  test.each([
    ["a clinician", OKAFOR],
    ["a practice", PRACTICE],
  ])("with the group's own names (%s), each parses as its kind, the event linked", (_, linked) => {
    const names = { medications: [LISINOPRIL], providers: [linked] };
    const lines = quickEntryExamples(names);
    expect(kinds(lines, names)).toEqual(KINDS);
    const { parts } = parseQuickEntry(lines[3], {
      now: new Date("2026-11-25T12:00:00Z"),
      timeZone: "America/Los_Angeles",
      units: DEFAULT_UNITS,
      ...names,
    });
    expect(parts[0]!.readings[0]!.actions[0]).toMatchObject({ type: "addEvent", providerIds: [linked.id] });
  });
});

describe("tryJotLines", () => {
  const condition = (name: string, status: "active" | "resolved" = "active") => ({
    id: name,
    name,
    status,
    sinceYear: null,
    sinceMonth: null,
  });
  const ASTHMA = condition("Asthma");
  const all = { medications: [LISINOPRIL], providers: [PRACTICE, OKAFOR], conditions: [ASTHMA] };

  test("one of each: four lines, in order, each parsing as the kind it shows; a missing record's lines are left out", () => {
    const lines = tryJotLines(all);
    expect(lines).toEqual([
      "gave Lisinopril at 8am",
      "Dr. Maya Okafor Friday 2pm",
      "note: Asthma was worse this morning",
      "gave Lisinopril at 8am, bp 130/85, slept well",
    ]);
    expect(kinds(lines, all)).toEqual([["dose"], ["event"], ["note"], ["dose", "vital", "note"]]);
    expect(tryJotLines({ ...all, medications: [] })).toEqual([lines[1], lines[2]]);
    expect(tryJotLines({ ...all, providers: [] })).toEqual([lines[0], lines[2], lines[3]]);
    expect(tryJotLines({ ...all, conditions: [condition("Asthma", "resolved")] })).toEqual([
      lines[0],
      lines[1],
      lines[3],
    ]);
    const none = tryJotLines({ medications: [], providers: [], conditions: [] });
    expect(none).toEqual([TRY_LINE_WITHOUT_RECORDS]);
    expect(kinds(none, all)).toEqual([["vital"]]);
  });

  test.each(["Alpha, Beta", "Alpha\nBeta", "Alpha and Beta", "Alpha THEN Beta"])(
    "a name the parser would split (%j) is passed over for the next",
    (name) => {
      const lines = tryJotLines({
        medications: [medication("8", name), LISINOPRIL],
        providers: [provider("8", name, "clinician"), PRACTICE],
        conditions: [condition(name), ASTHMA],
      });
      expect(lines).toEqual(
        tryJotLines({ medications: [LISINOPRIL], providers: [PRACTICE], conditions: [ASTHMA] }),
      );
    },
  );

  test("a word only containing and or then is no split", () => {
    expect(tryJotLines({ ...all, medications: [medication("8", "Candesarthen")] })[0]).toContain(
      "Candesarthen",
    );
  });
});

// `quickEntryCopy` can't import the catalog (the app layout's Jot button imports it), so its English
// constants are copies: they must not drift from the words the screens show.
describe("quickEntryCopy's English constants", () => {
  test("are the catalog's English", () => {
    expect({ QUICK_ENTRY_PLACEHOLDER, TRY_JOT_TITLE, GO_TO_AHEAD, READER_REFUSAL }).toEqual({
      QUICK_ENTRY_PLACEHOLDER: jot.text.box.placeholder,
      TRY_JOT_TITLE: jot.text.tryJot.title,
      GO_TO_AHEAD: jot.text.command.ahead,
      READER_REFUSAL: jot.text.reader.refusal,
    });
  });
});
