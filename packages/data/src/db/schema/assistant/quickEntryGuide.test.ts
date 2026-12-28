import { describe, expect, test } from "vitest";
import {
  HELP_PHRASES,
  NEW_TAB_PHRASES,
  QUICK_ENTRY_PAGES,
  readCommand,
} from "../../../domain/assistant/quickEntryGoTo";
import { UNIT_WORDS, VITAL_WORDS } from "../../../domain/assistant/quickEntryVitalWords";
import { NUTRITION_UNITS } from "../../../domain/assistant/quickEntryNutritionWords";
import { QUICK_ENTRY_VOCABULARY } from "../../../domain/assistant/quickEntryVocabulary";
import { VITAL_TYPES } from "../timeline/vitals";
import { DOSE_VERBS, KIND_LABELS, parseQuickEntry, PREFIXES, SYMPTOM_STEMS } from "./quickEntry";
import { QUICK_ENTRY_CHEAT_SHEET, QUICK_ENTRY_GUIDE_CONTEXT, QUICK_ENTRY_WORDS } from "./quickEntryGuide";

// The guide against the real parser: every example reads as it says, and the
// words are exactly the tables' rows.

/** Thursday, Nov 19, 2026, 16:00 in Los Angeles: "2pm" and "8am" are earlier today. */
const context = { ...QUICK_ENTRY_GUIDE_CONTEXT, now: new Date("2026-11-20T00:00:00Z") };

const examples = QUICK_ENTRY_CHEAT_SHEET.flatMap((section) => section.examples);
const leads = (line: string) => parseQuickEntry(line, context).parts.map((part) => part.readings[0]!);
const actionsOf = (line: string) => leads(line).flatMap((reading) => reading.actions);

describe("the cheat sheet", () => {
  test.each(examples)("$line", ({ line, reads }) => {
    const command = readCommand(line, context);
    if (reads === "command") {
      expect(command).not.toBeNull();
      if (command?.kind === "day") expect(command.ahead).toBe(false);
      return;
    }
    expect(command).toBeNull();
    expect(leads(line).map((reading) => reading.kind)).toEqual(reads);
    expect(leads(line).flatMap((reading) => reading.warnings.filter((w) => w.blocking))).toEqual([]);
  });

  test("every section has examples, every kind its own", () => {
    for (const section of QUICK_ENTRY_CHEAT_SHEET) expect(section.examples).not.toEqual([]);
    for (const kind of Object.keys(KIND_LABELS)) {
      const section = QUICK_ENTRY_CHEAT_SHEET.find(({ id }) => id === kind);
      expect(section?.examples.length, kind).toBeGreaterThan(0);
      for (const { reads } of section!.examples) expect(reads).toEqual([kind]);
    }
  });

  test("one example gives a whole pass", () => {
    const gives = examples.filter(({ line }) => actionsOf(line).some((a) => a.type === "givePass"));
    expect(gives).toHaveLength(1);
  });

  test("one vital says its unit, over the user's own", () => {
    const temperatures = examples.flatMap(({ line }) =>
      actionsOf(line).flatMap((a) =>
        a.type === "logVital" ? a.readings.flatMap((r) => (r.type === "temperature" ? [r.value] : [])) : [],
      ),
    );
    expect(context.units.temperature).toBe("f");
    expect(temperatures).toEqual([37.4]);
  });

  test("the details read as meant: the med time, the member, the repeat and the past times", () => {
    const [medication, tylenol] = context.medications;
    expect(actionsOf("gave tylenol at 2pm")).toMatchObject([
      { medicationId: tylenol!.id, occurredAt: "2026-11-19T22:00:00.000Z" },
    ]);
    expect(actionsOf("refused metformin")).toMatchObject([
      { medicationId: medication!.id, status: "refused" },
    ]);
    expect(actionsOf("headache yesterday 8pm")).toMatchObject([{ occurredAt: "2026-11-19T04:00:00.000Z" }]);
    expect(actionsOf("Dr Lee Friday 2pm")).toMatchObject([
      { providerIds: [context.providers[0]!.id], occurredAt: "2026-11-20T22:00:00.000Z" },
    ]);
    expect(actionsOf("to-do pick up meds for Sam tomorrow")).toMatchObject([
      { title: "Pick up meds", assigneeId: context.members![0]!.id, dueOn: "2026-11-20" },
    ]);
    expect(actionsOf("to-do water plants every Monday")).toMatchObject([
      { title: "Water plants", dueOn: "2026-11-23", repeatRule: expect.any(String) as string },
    ]);
  });

  test("one example names every help phrase", () => {
    const named = examples.filter(({ line, says }) =>
      HELP_PHRASES.every((phrase) => `${line} ${says}`.toLowerCase().includes(phrase)),
    );
    expect(named.map(({ line }) => readCommand(line, context))).toEqual([
      { kind: "page", page: "cheatSheet", newTab: false },
    ]);
  });

  test("no line or section id appears twice", () => {
    const lines = examples.map(({ line }) => line);
    expect(new Set(lines).size).toBe(lines.length);
    const ids = QUICK_ENTRY_CHEAT_SHEET.map(({ id }) => id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe("the words", () => {
  /** The words of every group whose id opens with `prefix-`, by the rest of the id. */
  const groups = (prefix: string) =>
    Object.fromEntries(
      QUICK_ENTRY_WORDS.filter(({ id }) => id.startsWith(`${prefix}-`)).map(({ id, words }) => [
        id.slice(prefix.length + 1),
        words,
      ]),
    );
  /** Rows collected by key, in the table's order. */
  const byKey = (rows: readonly (readonly [key: string, word: string])[]) => {
    const all: Record<string, string[]> = {};
    for (const [key, word] of rows) (all[key] ??= []).push(word);
    return all;
  };
  const only = (id: string) => QUICK_ENTRY_WORDS.find((group) => group.id === id)?.words;

  test.each([
    [
      "prefix",
      Object.entries(PREFIXES).map(([p, kind]) => [kind, /^(?:[a-z]|labs?)$/.test(p) ? `${p}:` : p] as const),
    ],
    ["vital", VITAL_WORDS.map(([words, type]) => [type, words.join(" ")] as const)],
    [
      "unit",
      [
        ...Object.entries(UNIT_WORDS).flatMap(([word, unit]) =>
          ("fixed" in unit ? unit.fixed : [unit.measure]).map((key) => [key, word] as const),
        ),
        // A food's or drink's units, past those a vital has too.
        ...Object.entries(NUTRITION_UNITS)
          .filter(([word]) => !(word in UNIT_WORDS))
          .map(([word, unit]) => [unit.measure, word] as const),
      ],
    ],
    ["dose", Object.entries(DOSE_VERBS).map(([verb, status]) => [status, verb] as const)],
    ["role", QUICK_ENTRY_VOCABULARY.map(({ role, phrase }) => [role, phrase] as const)],
    ["page", QUICK_ENTRY_PAGES.map(({ page, phrase }) => [page, phrase] as const)],
  ])("%s words are the table's rows", (prefix, rows) => {
    expect(groups(prefix)).toEqual(byKey(rows));
  });

  test("new-tab phrases are the table's rows", () => {
    expect(only("newTab")).toEqual(NEW_TAB_PHRASES.map(({ phrase }) => phrase));
  });

  test("every vital has words, and every group is one a test above reads", () => {
    expect(Object.keys(groups("vital"))).toEqual([...VITAL_TYPES]);
    const known = /^(?:(?:prefix|vital|unit|dose|role|page)-.+|symptoms|newTab)$/;
    for (const { id } of QUICK_ENTRY_WORDS) expect(id).toMatch(known);
  });

  test("no group id or title appears twice, and no word twice in a group", () => {
    for (const key of ["id", "title"] as const)
      expect(new Set(QUICK_ENTRY_WORDS.map((g) => g[key])).size).toBe(QUICK_ENTRY_WORDS.length);
    for (const { id, words } of QUICK_ENTRY_WORDS) expect(new Set(words).size, id).toBe(words.length);
  });

  test("symptom words are the stems, one each", () => {
    expect(only("symptoms")).toHaveLength(SYMPTOM_STEMS.length);
  });

  test.each(SYMPTOM_STEMS.map((stem, i) => [stem, only("symptoms")![i]!]))(
    'the stem "%s" shows as "%s", a symptom on its own',
    (stem, word) => {
      expect(word.startsWith(stem)).toBe(true);
      expect(leads(word).map((reading) => reading.kind)).toEqual(["symptom"]);
    },
  );
});
