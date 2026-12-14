import type { Combo, Pool, Sizes } from "./combos";
import type { Entry, JotList, Phrase } from "./phrases";
import type { Reader, ReadEntry } from "./score";

import { describe, expect, test } from "vitest";
import {
  checkInvariants,
  drawCombos,
  lineOf,
  poolOf,
  reversed,
  scoreCombo,
  scorePin,
  separatorsFor,
  shrink,
} from "./combos";
import { CAST, checkPinned } from "./phrases";
import { scorePhrase, summarize } from "./score";

// Combining and shrinking, on a small made-up reader: never Jot's parser, so
// a change to how Jot reads can't fail these.

const phrase = (entry: Entry, line: string, over: Partial<Phrase> = {}): Phrase => ({
  id: line,
  line,
  expected: [entry],
  ...over,
});
const dose = (medication: (typeof CAST.medications)[number]["name"], over: Partial<Phrase> = {}) =>
  phrase(
    { kind: "dose", medication, status: "given", time: "now" },
    `gave ${medication.toLowerCase()}`,
    over,
  );
const symptom = (name: string, over: Partial<Phrase> = {}) =>
  phrase({ kind: "symptom", name, severity: 4, time: "now" }, `${name.toLowerCase()} 4`, over);

const PHRASES = [
  ...CAST.medications.map((m) => dose(m.name)),
  ...["Pain", "Nausea", "Cough", "Swelling"].map((name) => symptom(name)),
];
const ENTRIES = new Map(PHRASES.map((p) => [p.line, p.expected[0]!]));

/** Reads a line of the phrases above right, whatever stands between them. */
const reader: Reader = (line) =>
  [...line.matchAll(/gave \w+|\w+ 4/g)].flatMap(([said]) => {
    const entry = ENTRIES.get(said);
    return entry ? [entry] : [];
  });
/** Loses the entry of `second` when `first` comes anywhere before it. */
const losing =
  (first: string, second: string): Reader =>
  (line) => {
    const lost = line.includes(first) && line.indexOf(first) < line.indexOf(second);
    return reader(lost ? line.replace(second, "") : line);
  };

const combo = (...phrases: Phrase[]): Combo => ({
  voice: "typed",
  phrases,
  separators: phrases.slice(1).map(() => ", "),
});
const list = (phrases: Phrase[], over: Partial<JotList> = {}): JotList => ({
  name: "made-up",
  kind: "dose",
  voice: "typed",
  version: 1,
  date: "2026-11-19",
  prompt: "Made up",
  phrases,
  ...over,
});
const [metformin, lisinopril, pain, cough] = [
  dose("Metformin"),
  dose("Lisinopril"),
  symptom("Pain"),
  symptom("Cough"),
];

describe("drawing", () => {
  const SIZES: Sizes = { 2: 40, 3: 40, 4: 40 };
  const pool: Pool = { typed: PHRASES, dictated: PHRASES.map((p) => ({ ...p, id: `spoken ${p.id}` })) };
  const lines = (from: Pool, seed: number) => drawCombos(from, seed, SIZES).map(lineOf);

  test("the same seed draws the same lines, another seed others", () => {
    expect(lines(pool, 7)).toEqual(lines(pool, 7));
    expect(lines(pool, 7)).not.toEqual(lines(pool, 8));
  });

  test("a line has one voice, and one entry for a medication or a symptom by any of its names", () => {
    const sore = phrase({ kind: "symptom", name: ["Soreness", "Pain"], time: "now" }, "sore");
    const drawn = drawCombos({ ...pool, typed: [...PHRASES, sore] }, 1, SIZES);
    expect(drawn).toHaveLength(240);
    for (const { voice, phrases } of drawn) {
      expect(new Set(phrases.map((p) => p.id.startsWith("spoken")))).toEqual(new Set([voice === "dictated"]));
      const about = phrases.flatMap((p) =>
        p.expected.flatMap((e) => (e.kind === "dose" ? e.medication : e.kind === "symptom" ? e.name : [])),
      );
      expect(new Set(about).size).toBe(about.length);
    }
  });

  test("a dose with no verb never stands where it would take its neighbour's status", () => {
    const skipped = phrase(
      { kind: "dose", medication: "Metformin", status: "skipped", time: "now" },
      "skipped metformin",
    );
    const bare = phrase(
      { kind: "dose", medication: "Lisinopril", status: "given", time: "now" },
      "lisinopril 1 tablet",
    );
    const drawn = drawCombos({ typed: [skipped, bare], dictated: [skipped, bare] }, 1, SIZES);
    expect(new Set(drawn.flatMap((c) => c.separators))).toEqual(new Set(["; ", ". ", "\n"]));
  });

  test("a time or a severity set off by a comma never stands where it would end the phrase before it", () => {
    const led = { ...pain, line: "Four out of ten, pain" };
    expect(separatorsFor("dictated", metformin, led)).toEqual([". "]);
    expect(separatorsFor("typed", { ...cough, line: "Yesterday, cough" }, metformin)).toEqual([
      "; ",
      ". ",
      "\n",
    ]);
    expect(separatorsFor("dictated", metformin, { ...pain, line: "Pain, the left knee" })).toContain(" and ");
  });

  test("the known misreadings and the lines still in question are left out", () => {
    const asked = { ...pain, sorted: { as: "question" as const, ask: "Which?" } };
    expect(poolOf([list([metformin, asked]), list([cough], { name: "known", kind: "known" })])).toEqual({
      typed: [metformin],
      dictated: [],
    });
  });
});

test("a phrase's own end punctuation doesn't pile up with what follows, and 'a.m.' keeps its period", () => {
  const morning = { ...metformin, line: "Gave metformin at 8 a.m." };
  const ended = { ...pain, line: "Pain 4!" };
  expect(lineOf({ phrases: [morning, ended, cough], separators: [". ", ", "] })).toBe(
    "Gave metformin at 8 a.m. Pain 4, cough 4",
  );
});

describe("shrinking", () => {
  test("finds the failing pair inside a four, in its order", () => {
    const four = combo(cough, metformin, lisinopril, pain);
    const read = losing("gave metformin", "pain 4");
    expect(shrink(four, read)).toMatchObject([
      {
        phrases: ["gave metformin", "pain 4"],
        differences: [{ entry: "symptom", mismatch: "missing" }],
      },
    ]);
    expect(scoreCombo(reversed(four), read, { pass: "fixed", order: "reversed" }).right).toBe(true);
  });

  test("a phrase that fails alone counts under its own problem, sorted as it is", () => {
    const bug = symptom("Pain", { sorted: { as: "bug", item: "B-1" } });
    const read: Reader = (line) => reader(line.replace("pain 4", ""));
    const lists = [list([metformin, bug])];
    const { problems } = summarize(lists, [
      scorePhrase(lists[0]!, bug, read),
      scoreCombo(combo(metformin, bug), read, { pass: "fixed", order: "forward" }),
    ]);
    expect(problems).toMatchObject([
      { signature: "symptom · missing", status: "sorted", count: 2, items: ["B-1"], ids: ["pain 4"] },
    ]);
  });
});

test("a phrase's own failure doesn't hide what the joining does to its neighbour", () => {
  // "pain 4" is always a note; "gave metformin" reads right, but not beside another phrase.
  const read: Reader = (line) => (line.includes("pain 4") ? [{ kind: "note", text: line }] : reader(line));
  const bug = symptom("Pain", { sorted: { as: "bug", item: "B-1" } });
  const result = scoreCombo(combo(metformin, bug), read, { pass: "fixed", order: "forward" });
  expect(result.causes).toMatchObject([
    { phrases: ["pain 4"], differences: [{ entry: "symptom" }, { entry: "note", mismatch: "extra" }] },
    { phrases: ["gave metformin", "pain 4"], differences: [{ entry: "dose", mismatch: "missing" }] },
  ]);
  // Two symptoms lost, one of them the known bug's: the same signature, and still new.
  const alike = scoreCombo(combo(cough, bug), read, { pass: "fixed", order: "forward" });
  expect(summarize([], [alike]).problems).toMatchObject([
    { signature: "symptom · missing", status: "new", count: 1, ids: ["cough 4 + pain 4", "pain 4"] },
    { signature: "note · extra", status: "sorted" },
  ]);
});

describe("pinned combinations", () => {
  const lists = [list([metformin, lisinopril, pain, cough])];
  const pinned = (sorted: object) =>
    checkPinned([{ phrases: ["gave metformin", "pain 4"], separators: [", "], sorted }], lists);
  const run = (sorted: object, read: Reader) => {
    const pins = pinned(sorted);
    const result = scoreCombo(combo(lisinopril, cough), read, { pass: "fixed", order: "forward" }, pins);
    return summarize(
      lists,
      [result],
      pins.map((pin) => scorePin(pin, read)),
    );
  };
  /** Loses any symptom after a dose. */
  const broken: Reader = (line) => reader(line.replace(/(gave .*?)\w+ 4/, "$1"));
  const bug = { as: "bug", item: "B-2" };

  test("one that still fails marks its problem sorted; one that reads right is fixed", () => {
    const failing = run(bug, broken);
    expect(failing.problems).toMatchObject([{ status: "sorted", count: 2, items: ["B-2"] }]);
    expect(failing.fixed).toEqual([]);
    const partly = run(bug, losing("gave lisinopril", "cough 4"));
    expect(partly.problems).toMatchObject([{ status: "new", count: 1 }]);
    expect(partly.fixed).toMatchObject([{ id: "gave metformin + pain 4", item: "B-2" }]);
  });

  describe("with a phrase that has its own bug", () => {
    // "pain 4" is always a note.
    const noted = (read: Reader): Reader => {
      return (line) => [
        ...read(line.replace("pain 4", "")),
        ...(line.includes("pain 4") ? [{ kind: "note" as const, text: "pain 4" }] : []),
      ];
    };
    /** "gave metformin" is skipped beside another phrase. */
    const joinedWrong = noted((line) =>
      reader(line).map((e) => (e.kind === "dose" && line.includes(",") ? { ...e, status: "skipped" } : e)),
    );
    const STATUS = "dose · status · wrong";

    test("sorts only what the joining breaks", () => {
      const [pin] = pinned(bug).map((p) => scorePin(p, joinedWrong));
      expect(pin).toMatchObject({ sorts: [STATUS], fixed: false, right: false });
      const { problems, fixed } = run(bug, joinedWrong);
      expect(problems.filter((p) => p.status === "sorted")).toMatchObject([
        { signature: STATUS, count: 2, items: ["B-2"] },
      ]);
      expect(problems.filter((p) => p.status === "new")).toMatchObject([
        { signature: "symptom · missing", items: [], ids: ["pain 4"] },
        { signature: "note · extra", items: [], ids: ["pain 4"] },
      ]);
      expect(fixed).toEqual([]);
    });

    test("is fixed once the joining is repaired, while the phrase still fails alone", () => {
      const repaired = noted(reader);
      const [pin] = pinned(bug).map((p) => scorePin(p, repaired));
      expect(pin).toMatchObject({ sorts: [], fixed: true, right: false });
      expect(run(bug, repaired).fixed).toMatchObject([{ id: "gave metformin + pain 4", item: "B-2" }]);
    });
  });

  test("an exception sorts its joining's signature only while it reads as the second reading", () => {
    const skipping: Reader = (line) =>
      reader(line).map((e) => (e.kind === "dose" && line.includes(",") ? { ...e, status: "skipped" } : e));
    const second = skipping("gave metformin, pain 4");
    const exception = { as: "exception", why: "Either is fine", accept: second };
    expect(run(exception, skipping)).toMatchObject({ problems: [{ status: "sorted", count: 1 }], fixed: [] });
    const third = run(exception, broken);
    expect(third.problems).toMatchObject([{ signature: "symptom · missing", status: "new", count: 2 }]);
    expect(third.fixed).toEqual([]);
    expect(run(exception, reader).fixed).toMatchObject([{ id: "gave metformin + pain 4" }]);
  });

  describe("an exception whose phrases have bugs of their own", () => {
    const aching = phrase({ kind: "symptom", name: ["Pain", "Ache"], severity: 4, time: "now" }, "pain 4");
    const own = [list([metformin, lisinopril, aching, cough])];
    /** Loses each phrase's entry wherever it stands, and what's left of two phrases is read wrong by `joining`. */
    const reading =
      (lost: string[], joining: (entry: ReadEntry) => ReadEntry): Reader =>
      (line) => {
        const left = reader(lost.reduce((rest, said) => rest.replace(said, ""), line));
        return line.includes(",") ? left.map(joining) : left;
      };
    const skipped = (e: ReadEntry): ReadEntry => (e.kind === "dose" ? { ...e, status: "skipped" } : e);
    const noted: Entry = { kind: "note", text: "both" };
    const score = (phrases: string[], accept: Entry[], read: Reader) => {
      const separators = phrases.slice(1).map(() => ", ");
      const sorted = { as: "exception", why: "Either is fine", accept };
      const [pin] = checkPinned([{ phrases, separators, sorted }], own);
      return { pin: pin!, result: scorePin(pin!, read) };
    };
    const skippedDose: Entry = { kind: "dose", medication: "Metformin", status: "skipped", time: "now" };

    test.each([
      ["as its phrase spells it", ["Pain", "Ache"]],
      ["by another of its names", "Ache"],
    ])("the second phrase's bug stays its own, its symptom named %s", (_, name) => {
      const accept: Entry[] = [skippedDose, { kind: "symptom", name, severity: 4, time: "now" }];
      const read = reading(["pain 4"], skipped);
      const { pin, result } = score(["gave metformin", "pain 4"], accept, read);
      expect(result).toMatchObject({ sorts: ["dose · status · wrong"], fixed: false, right: false });
      expect(result.causes).toMatchObject([
        { phrases: ["pain 4"], differences: [{ entry: "symptom", mismatch: "missing" }] },
      ]);
      // The same inside a longer line.
      const four = combo(cough, metformin, aching, lisinopril);
      const longer: Reader = (line) =>
        read(line).map((e) =>
          e.kind === "dose" && e.medication === "Lisinopril" ? { ...e, status: "given" } : e,
        );
      const { causes } = scoreCombo(four, longer, { pass: "fixed", order: "forward" }, [pin]);
      expect(causes).toMatchObject([{ phrases: ["pain 4"] }]);
    });

    test("both phrases' bugs stay their own", () => {
      // Both entries are lost, and the joining makes a note beside them.
      const read: Reader = (line) => (line.includes(",") ? [noted] : []);
      const accept = [...metformin.expected, ...aching.expected, noted];
      const { result } = score(["gave metformin", "pain 4"], accept, read);
      expect(result).toMatchObject({ sorts: ["note · extra"], fixed: false });
      expect(result.causes).toMatchObject([{ phrases: ["gave metformin"] }, { phrases: ["pain 4"] }]);
    });

    test("an entry no phrase asked for belongs to the first", () => {
      const read = (text: string): Reader => {
        return (line) => (line.includes(",") ? [{ kind: "note", text }] : reader(line));
      };
      const settled = score(["gave metformin", "pain 4"], [noted], read("both")).result;
      expect(settled).toMatchObject({ causes: [], right: true, fixed: false });
      expect(settled.sorts).toContain("note · extra");
      // Read a third way, it is the joining's failure.
      const third = score(["gave metformin", "pain 4"], [noted], read("neither")).result;
      expect(third).toMatchObject({ sorts: [], fixed: false });
      expect(third.causes).toMatchObject([
        { phrases: ["gave metformin", "pain 4"], differences: [{ entry: "note", field: "text" }] },
      ]);
    });
  });

  test("a question sorts its joining's signature and is never fixed", () => {
    const question = { as: "question", ask: "Which?" };
    expect(run(question, broken)).toMatchObject({
      problems: [{ status: "sorted", count: 2, items: [] }],
      questions: [{ id: "gave metformin + pain 4" }],
    });
    expect(run(question, reader)).toMatchObject({ fixed: [], questions: [{ ask: "Which?" }] });
  });

  test("an exception's second reading is right inside a longer line too", () => {
    const [pin] = pinned({ as: "exception", why: "Either is fine", accept: metformin.expected });
    const score = (phrases: Phrase[]) =>
      scoreCombo(combo(...phrases), losing("gave metformin", "pain 4"), { pass: "fixed", order: "forward" }, [
        pin!,
      ]).right;
    expect(score([cough, metformin, pain])).toBe(true);
    expect(score([metformin, cough, pain])).toBe(false);
  });

  test("refuses an id no list has, and phrases of two voices", () => {
    const pin = { phrases: ["gave metformin", "pain 4"], separators: [", "], sorted: bug };
    expect(() => checkPinned([{ ...pin, phrases: ["gave metformin", "gone"] }], lists)).toThrow(/id gone/);
    const apart = [list([metformin]), list([pain], { name: "spoken", voice: "dictated" })];
    expect(() => checkPinned([pin], apart)).toThrow(/two voices/);
  });
});

describe("what holds without an expected answer", () => {
  const checks = (read: Reader, c = combo(metformin, pain)) => checkInvariants(c, read).map((v) => v.check);

  test("nothing is found when the line reads as its phrases do alone", () => {
    expect(checks(reader)).toEqual([]);
    // Wrong alone and together alike: the phrase's failure, not the combination's.
    expect(checks((line) => reader(line.replace("pain 4", "")))).toEqual([]);
  });

  test("dropped words", () => {
    const noted: Reader = (line) => {
      const note = line.includes(",") ? "knee" : "left knee";
      return reader(line).map((e) => (e.kind === "symptom" ? { ...e, note } : e));
    };
    expect(checkInvariants(combo(metformin, pain), noted)).toEqual([{ check: "words", detail: "left" }]);
  });

  test("a swap that changes the entries", () => {
    const late: Reader = (line) =>
      reader(line).map((e, i) => (i === 1 && e.kind === "dose" ? { ...e, status: "skipped" } : e));
    expect(checks(late)).toEqual(["order"]);
  });

  test("an entry of another kind, one too many, and a crash", () => {
    const extra: Reader = (line) => [
      ...reader(line),
      ...(line.includes(",") ? [{ kind: "note" as const, text: "" }] : []),
    ];
    expect(checks(extra)).toEqual(["count", "kind"]);
    const crashing: Reader = (line) => {
      if (line.includes(",")) throw new Error("boom");
      return reader(line);
    };
    expect(checks(crashing)).toEqual(["crash"]);
  });
});
