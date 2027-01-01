import type { PaperField, ScanRow } from "@caretook/data/domain";
import type { PaperContext, PaperPlan, PaperTicked } from "./paperPlan";
import type { PaperMedication } from "./paperRows";
import type { ReviewRules } from "../scan/reviewRows";

import {
  drugNames,
  genericOfDrug,
  matchDrug,
  nearDrug,
  nearestDrugs,
  paperTarget,
} from "@caretook/data/domain";
import { PAPER_DRUGS, PAPERS } from "@caretook/data/scan-papers";
import { describe, expect, it } from "vitest";
import {
  carriedOver,
  checkRows,
  goneRows,
  newLast,
  printedIn,
  strayRows,
  type CheckField,
} from "./paperCheck";
import { asksLook, doneRow, editRow, reviewRows, settleRow, tickRow } from "../scan/reviewRows";
import { NO_FINDS } from "./paperFinds";
import { logsNew, planPaper } from "./paperPlan";
import { medicationReaders } from "../medications/medicationReaders";
import { hasField, headingOf } from "./paperKinds";
import { contactDraft } from "../providers/contactReader";
import { paperActs } from "./paperRows";

// The acts of a paper's rows and the plan of its save, over the made-up papers. Nobody here is real.

const names = drugNames(PAPER_DRUGS);
const target = paperTarget({
  matchName: (text: string) => matchDrug(text, names),
  nearestNames: (text: string) => nearestDrugs(text, names),
  genericOf: (name: string) => genericOfDrug(name, names),
  nearName: (text: string) => nearDrug(text, names),
  passes: [],
  now: () => new Date("2026-12-23T18:00:00Z"),
});

const NOTE = "Last dose before home";
const context = (over: Partial<PaperContext> = {}): PaperContext => ({
  canWrite: true,
  paper: { title: "Discharge Instructions", day: "2026-12-21", time: null, summary: null },
  timeZone: "America/Chicago",
  given: {},
  passes: [],
  tags: [],
  hospitalTag: { name: "In hospital", names: ["In hospital", "En el hospital"] },
  lastDoseNote: NOTE,
  ...over,
});

/** A paper's rows, with every row's act against the group and the rows as ticked ones. */
function read(id: string, group: readonly PaperMedication[] = [], picks?: ReadonlyMap<number, string>) {
  const paper = PAPERS.find((one) => one.id === id)!;
  const found = target.readRows({ lines: [...paper.lines], barcodes: [] });
  const rows = found.map(({ reading, source }) => ({ values: reading.values, source }));
  const acts = paperActs(rows, group, picks);
  const all = found.map(({ reading }, key): PaperTicked => ({
    key,
    act: acts[key]!,
    draft: target.toDraft(reading),
  }));
  const named = (name: string, part = "home") =>
    all.find(({ draft }) => draft.medication.name === name && draft.part === part)!;
  return { acts, all, named };
}

const medication = (id: string, name: string, strength: string | null, status = "current") =>
  ({
    id,
    name,
    strength,
    directions: null,
    schedule: { type: "unknown" },
    dose: null,
    status,
  }) as PaperMedication;

/** The group and its given doses as a save of the plan leaves them. */
function saved(group: readonly PaperMedication[], given: PaperContext["given"], plan: PaperPlan) {
  const idOf = (ref: PaperPlan["links"][number]) => ("id" in ref ? ref.id : `new-${ref.row}`);
  const after: PaperMedication[] = [
    ...group.map((one) => {
      const patch = plan.changes.find(({ id }) => id === one.id)?.patch;
      if (!patch) return one;
      return {
        ...one,
        status: patch.status ?? one.status,
        strength: patch.strength ?? one.strength,
        directions: patch.directions ?? one.directions,
        schedule: (patch.schedule ?? one.schedule) as PaperMedication["schedule"],
      };
    }),
    ...plan.medications.map(({ row, content }) => ({
      id: `new-${row}`,
      name: content.name,
      strength: content.strength ?? null,
      directions: content.directions ?? null,
      schedule: content.schedule as PaperMedication["schedule"],
      dose: null,
      status: content.status ?? "current",
    })),
  ];
  const doses: Record<string, string[]> = Object.fromEntries(
    Object.entries(given).map(([id, at]) => [id, [...at]]),
  );
  for (const { medication: ref, dose } of plan.doses) (doses[idOf(ref)] ??= []).push(dose.occurredAt);
  return { group: after, given: doses };
}

const GROUP = [
  medication("atorvastatin", "Atorvastatin (Lipitor)", "20mg"),
  medication("lisinopril", "Lisinopril", "10 mg"),
  medication("acetaminophen", "Acetaminophen (Tylenol)", "325 mg"),
  medication("metoprolol-50", "Metoprolol", "50 mg"),
  medication("metoprolol-100", "Metoprolol", "100 mg"),
  medication("ondansetron-old", "Ondansetron", "4 mg", "completed"),
];

describe("paperActs", () => {
  it("says each row's act by what the group has", () => {
    const { acts, named } = read("DischargeTable", GROUP);
    const act = (name: string, part?: string) => acts[named(name, part).key];
    expect(act("Furosemide")).toEqual({ act: "add" });
    expect(act("Atorvastatin")).toEqual({ act: "here", id: "atorvastatin" });
    expect(act("Acetaminophen")).toMatchObject({
      act: "change",
      id: "acetaminophen",
      was: { strength: "325 mg" },
      now: { strength: "500 mg" },
    });
    expect(act("Lisinopril")).toMatchObject({ act: "stop", id: "lisinopril", was: { strength: "10 mg" } });
    // The same strength taken another way is a change to offer, not "already here".
    const other = GROUP.map((one) =>
      one.id === "atorvastatin" ? { ...one, directions: "1 tablet every morning" } : one,
    );
    const again = read("DischargeTable", other);
    expect(again.acts[again.named("Atorvastatin").key]).toMatchObject({
      act: "change",
      id: "atorvastatin",
      now: { directions: "1 tablet at bedtime" },
    });
    expect(act("Metoprolol")).toEqual({ act: "pick", ids: ["metoprolol-50", "metoprolol-100"] });
    // Nobody knows which of two: its hospital doses wait for the same word, and make no third.
    expect(act("Metoprolol", "given")).toEqual({ act: "pick", ids: ["metoprolol-50", "metoprolol-100"] });
    expect(act("Ceftriaxone", "given")).toEqual({ act: "given", onto: "new", goesOn: false });
    // A stopped one of that name takes the doses, never a second stopped copy.
    expect(act("Ondansetron", "given")).toEqual({
      act: "given",
      onto: { id: "ondansetron-old" },
      goesOn: false,
    });
  });

  it("judges a picked row, and the same medicine's given row, by the picked one alone", () => {
    const first = read("DischargeTable", GROUP);
    const key = first.named("Metoprolol").key;
    const { acts, named } = read("DischargeTable", GROUP, new Map([[key, "metoprolol-50"]]));
    expect(acts[key]).toMatchObject({ act: "change", id: "metoprolol-50", now: { strength: "25 mg" } });
    expect(acts[named("Metoprolol", "given").key]).toEqual({
      act: "given",
      onto: { id: "metoprolol-50" },
      goesOn: true,
    });
  });

  it("knows a brand the group has for the generic the paper says", () => {
    const row = [{ values: { part: "home", name: "Sertraline", said: "stop" } as const, source: "" }];
    const zoloft = [medication("zoloft", "Zoloft", "50 mg")];
    const { sameMedicine } = medicationReaders({
      labelWords: { label: (key) => key, value: (_key, value) => value },
      names: drugNames([...PAPER_DRUGS, "Sertraline (Zoloft)"]),
      passes: [],
    });
    expect(paperActs(row, zoloft, undefined, sameMedicine)).toMatchObject([{ act: "stop", id: "zoloft" }]);
  });

  it("asks which of two medications a row that fits both means, and takes the one it fits alone", () => {
    const two = [medication("low", "Metoprolol", "25 mg"), medication("high", "Metoprolol", "50 mg")];
    const row = (strength?: string) => ({
      values: { part: "home", name: "Metoprolol", said: "continue", ...(strength && { strength }) } as const,
      source: "",
    });
    expect(paperActs([row()], two)).toEqual([{ act: "pick", ids: ["low", "high"] }]);
    expect(paperActs([row("50 mg")], two)).toEqual([{ act: "here", id: "high" }]);
  });

  it("links a stop to the stopped one it fits alone, and asks which of several, its hospital doses too", () => {
    const old = [
      medication("low", "Metoprolol", "25 mg", "completed"),
      medication("high", "Metoprolol", "50 mg", "discontinued"),
    ];
    const stop = (strength?: string) => ({
      values: { part: "home", name: "Metoprolol", said: "stop", ...(strength && { strength }) } as const,
      source: "",
    });
    const given = { values: { part: "given", name: "Metoprolol" } as const, source: "" };
    expect(paperActs([stop("50 mg"), given], old)).toEqual([
      { act: "here", id: "high" },
      { act: "given", onto: { id: "high" }, goesOn: false },
    ]);
    const asks = { act: "pick", ids: ["low", "high"] };
    expect(paperActs([stop(), given], old)).toEqual([asks, asks]);
    // None of theirs: the strength is another's, and nobody guesses whose.
    expect(paperActs([stop("100 mg")], old)).toEqual([asks]);
    expect(paperActs([stop(), given], old, new Map([[0, "low"]]))).toEqual([
      { act: "here", id: "low" },
      { act: "given", onto: { id: "low" }, goesOn: false },
    ]);
    // One alone is the one meant, whatever its strength.
    expect(paperActs([stop("100 mg")], old.slice(0, 1))).toEqual([{ act: "here", id: "low" }]);
  });

  it("gives hospital doses to a medicine only where the rows for home are that one alone", () => {
    const row = (part: "home" | "given", strength?: string) => ({
      values: { part, name: "Warfarin", ...(strength && { strength }) } as const,
      source: "",
    });
    const alone = { act: "given", onto: "new", goesOn: false };
    expect(paperActs([row("home", "5 mg"), row("home", "2 mg"), row("given")], [])[2]).toEqual(alone);
    const five = medication("five", "Warfarin", "5 mg");
    expect(paperActs([row("home", "5 mg"), row("home", "2 mg"), row("given")], [five])[2]).toEqual(alone);
    const two = medication("two", "Warfarin", "2 mg");
    expect(paperActs([row("home", "5 mg"), row("home", "2 mg"), row("given")], [five, two])[2]).toEqual({
      act: "pick",
      ids: ["five", "two"],
    });
    expect(paperActs([row("home", "5 mg"), row("given")], [five, two])[1]).toMatchObject({
      onto: { id: "five" },
    });
  });

  describe("two forms of one medicine", () => {
    const { sameMedicine } = medicationReaders({
      labelWords: { label: (key) => key, value: (_key, value) => value },
      names: drugNames([
        ...PAPER_DRUGS,
        "Metoprolol tartrate (Lopressor)",
        "Metoprolol succinate (Toprol XL)",
      ]),
      passes: [],
    });
    const row = (part: "home" | "given", name: string, said?: "stop") => ({
      values: { part, name, ...(said && { said }) },
      source: `${part} ${name}`,
    });
    const tartrate = medication("tartrate", "Metoprolol tartrate", "25 mg");

    it("are two medicines where each says which it is", () => {
      expect(sameMedicine("Metoprolol tartrate", "Metoprolol succinate ER")).toBe(false);
      expect(sameMedicine("Lopressor", "Metoprolol tartrate")).toBe(true);
      expect(sameMedicine("Metoprolol", "Metoprolol succinate ER")).toBe(true);
      const rows = [row("home", "Metoprolol tartrate", "stop"), row("home", "Metoprolol succinate")];
      expect(paperActs(rows, [tartrate], undefined, sameMedicine)).toMatchObject([
        { act: "stop", id: "tartrate" },
        { act: "add", beside: "tartrate" },
      ]);
    });

    it("the second waits for a look, for it may take the first one's place", () => {
      const [found] = checkRows(
        [{ reading: { values: row("home", "Metoprolol succinate").values, unsure: [] }, source: "" }],
        [tartrate],
        sameMedicine,
      );
      expect(found?.doubt).toBe("unsure");
    });

    it("the second's hospital doses wait with it, the paper scanned again too", () => {
      const found = [row("home", "Metoprolol succinate"), row("given", "Metoprolol succinate")].map(
        ({ values, source }) => ({ reading: { values, unsure: [] }, source }),
      );
      const copy = medication("copy", "Metoprolol succinate", "50 mg", "discontinued");
      for (const group of [[tartrate], [tartrate, copy]])
        expect(checkRows(found, group, sameMedicine).map(({ doubt }) => doubt)).toEqual(["unsure", "unsure"]);
      expect(checkRows(found, [], sameMedicine).map(({ doubt }) => doubt)).toEqual([undefined, undefined]);
    });
  });

  describe("hospital doses of a medicine the group has more than once", () => {
    const given = { values: { part: "given", name: "Metoprolol" } as const, source: "given" };
    const [day, night] = [
      medication("day", "Metoprolol", "25 mg"),
      medication("night", "Metoprolol", "50 mg"),
    ];
    const old = medication("old", "Metoprolol", "25 mg", "discontinued");

    it("never go to a stopped one where two are current, and wait for the person's word", () => {
      expect(paperActs([given], [day, night, old])).toEqual([{ act: "pick", ids: ["day", "night"] }]);
      expect(paperActs([given], [day, night, old], new Map([[0, "night"]]))).toMatchObject([
        { act: "given", onto: { id: "night" }, goesOn: true },
      ]);
    });

    it("wait too where two are stopped, and make no third", () => {
      const other = { ...old, id: "older" };
      expect(paperActs([given], [old, other])).toEqual([{ act: "pick", ids: ["old", "older"] }]);
      expect(paperActs([given], [old, other], new Map([[0, "older"]]))).toEqual([
        { act: "given", onto: { id: "older" }, goesOn: false },
      ]);
    });

    it("go to the one the paper's own row for home is", () => {
      const home = {
        values: { part: "home", name: "Metoprolol", strength: "50 mg" } as const,
        source: "home",
      };
      expect(paperActs([home, given], [day, night])[1]).toMatchObject({ onto: { id: "night" } });
      const rows = checkRows(
        [home, given].map(({ values, source }) => ({ reading: { values, unsure: [] }, source })),
        [day, night],
      );
      expect(rows[1]).toMatchObject({ reading: { values: { which: "night" }, unsure: [] } });
    });
  });

  it("adds a second strength beside the one the group has, and changes neither", () => {
    const row = (strength: string) => ({
      values: { part: "home", name: "Warfarin", strength } as const,
      source: strength,
    });
    const warfarin = [medication("five", "Warfarin", "5 mg")];
    expect(paperActs([row("5 mg"), row("2 mg")], warfarin)).toEqual([
      { act: "here", id: "five" },
      { act: "add", beside: "five" },
    ]);
    expect(paperActs([row("2 mg")], warfarin)).toMatchObject([{ act: "change", id: "five" }]);
  });

  it("offers no change from a line that is no plain order", () => {
    const row = {
      values: { part: "home", name: "Warfarin", strength: "2 mg" } as const,
      source: "Warfarin 2 mg tablet - refused",
      told: true as const,
    };
    expect(paperActs([row], [medication("five", "Warfarin", "5 mg")])).toEqual([{ act: "here", id: "five" }]);
  });

  it("changes nothing the group has for a medicine on hold, and saves one it hasn't as no current one", () => {
    const row = {
      values: { part: "home", name: "Warfarin", strength: "5 mg", said: "hold" } as const,
      source: "HOLD warfarin 5 mg",
    };
    expect(paperActs([row], [medication("five", "Warfarin", "5 mg")])).toEqual([{ act: "here", id: "five" }]);
    expect(paperActs([row], [])).toEqual([{ act: "addStopped" }]);
    const given = { values: { part: "given", name: "Warfarin", amount: "5 mg" } as const, source: "" };
    expect(paperActs([row, given], [medication("five", "Warfarin", "5 mg")])[1]).toMatchObject({
      goesOn: false,
    });
  });

  it("never offers a medicine the paper stops as a current one", () => {
    const { acts, named } = read("DischargeTable");
    expect(acts[named("Lisinopril").key]).toEqual({ act: "addStopped" });
    // The paper stops the one the group has: its hospital doses go on it, and it doesn't go on at home.
    const warfarin = { part: "home", name: "Warfarin", strength: "5 mg", said: "stop" } as const;
    const rows = [
      { values: warfarin, source: "STOP warfarin 5 mg" },
      { values: { part: "given", name: "Warfarin", amount: "5 mg" } as const, source: "" },
    ];
    expect(paperActs(rows, [medication("five", "Warfarin", "5 mg")])).toMatchObject([
      { act: "stop", id: "five" },
      { act: "given", goesOn: false },
    ]);
  });
});

describe("a contact among a paper's rows", () => {
  it("is never a medicine, though it is called as one", () => {
    const rows = [
      { values: { part: "contact", name: "Lisinopril" }, source: "Lisinopril" },
      { values: { part: "home", name: "Lisinopril", strength: "10 mg" }, source: "Lisinopril 10 mg" },
    ];
    expect(paperActs(rows, GROUP).map(({ act }) => act)).toEqual(["none", "here"]);
    expect(paperActs(rows, []).map(({ act }) => act)).toEqual(["none", "add"]);
  });

  it("has a contact's fields and heading, and a medicine none of them", () => {
    expect(hasField({ part: "contact" }, "phone")).toBe(true);
    expect(hasField({ part: "contact" }, "strength")).toBe(false);
    expect(hasField({ part: "home" }, "phone")).toBe(false);
    expect(headingOf({ part: "contact" }) < headingOf({ part: "given" })).toBe(true);
  });
});

describe("checkRows", () => {
  it("holds a medicine's hospital doses where its row for home waits for a look", () => {
    const row = (part: "home" | "given", doubt?: "unsure"): ScanRow<PaperField> => ({
      reading: { values: { part, name: "Metoprolol" }, unsure: [] },
      source: part,
      ...(doubt && { doubt }),
    });
    const doubts = (rows: ScanRow<PaperField>[], group: PaperMedication[] = []) =>
      checkRows(rows, group).map(({ doubt }) => doubt);
    // Alone they would save it as a stopped medicine.
    expect(doubts([row("home", "unsure"), row("given")])).toEqual(["unsure", "unsure"]);
    expect(doubts([row("home"), row("given")])).toEqual([undefined, undefined]);
    expect(doubts([row("given")])).toEqual([undefined]);
  });

  it("holds hospital doses whose medicine the home list may spell another way", () => {
    const row = (part: "home" | "given", name: string): ScanRow<PaperField> => ({
      reading: { values: { part, name }, unsure: [] },
      source: `${part} ${name}`,
    });
    const { sameMedicine } = medicationReaders({
      labelWords: { label: (key) => key, value: (_key, value) => value },
      names: drugNames([...PAPER_DRUGS, "Sertraline (Zoloft)"]),
      passes: [],
    });
    const doubts = (home: string, given: string) =>
      checkRows([row("home", home), row("given", given)], [], sameMedicine).map(({ doubt }) => doubt);
    expect(doubts("Metoprolol succ ER", "Metoprolol succinate ER")).toEqual([undefined, "unsure"]);
    expect(doubts("Metoprolol tartrate", "Metoprolol tart")).toEqual([undefined, "unsure"]);
    expect(doubts("Metoprolol succinate ER", "Metoprolol succinate ER")).toEqual([undefined, undefined]);
    expect(doubts("Metoprolol succ ER", "Ceftriaxone")).toEqual([undefined, undefined]);
  });

  it("never opens a copy ticked where the rows for home are several of the medicine", () => {
    const row = (part: "home" | "given", strength: string): ScanRow<PaperField> => ({
      reading: { values: { part, name: "Warfarin", ...(part === "home" && { strength }) }, unsure: [] },
      source: `${part} ${strength}`,
    });
    const five = medication("five", "Warfarin", "5 mg");
    const copy = medication("copy", "Warfarin", "5 mg", "discontinued");
    for (const group of [[], [five], [five, copy]])
      for (const other of ["2 mg", "5 mg"]) {
        const rows = checkRows([row("home", "5 mg"), row("home", other), row("given", "")], group);
        const own = paperActs(
          rows.map(({ reading, source }) => ({ values: reading.values, source })),
          group,
        )[2];
        // On the group's own it may open ticked; a record made for it waits for a look.
        if (own?.act === "given" && own.onto === "new") expect(rows[2]!.doubt).toBe("unsure");
        else expect(own).toMatchObject({ act: "given", onto: { id: "five" } });
      }
    expect(checkRows([row("home", "5 mg"), row("home", "2 mg"), row("given", "")], [])[2]!.doubt).toBe(
      "unsure",
    );
  });
});

describe("carriedOver", () => {
  const row = (name: string, source: string, more: object = {}) => ({
    ...reviewRows<CheckField>([{ reading: { values: { part: "home", name }, unsure: [] }, source }], {
      name: "name",
      isHere: () => false,
      same: () => "",
    })[0]!,
    ...more,
  });

  it("keeps a row's work on its own medicine where one line names several", () => {
    const line = "STOP: ibuprofen, naproxen";
    const before = [row("Ibuprofen", line, { ticked: true, own: true }), row("Naproxen", line)];
    const now = [row("Ibuprofen", `${line}\nibuprofen 200 mg`), row("Naproxen", line)];
    expect(carriedOver(before, now).map(({ values }) => values.name)).toEqual(["Ibuprofen", "Naproxen"]);
  });

  it("knows a row whose line goes on for longer with more pages read, and counts it as no new one", () => {
    const line = "Losartan 50 mg tablet - 1 tablet daily";
    const before = [row("Losartan", line, { ticked: false, own: true })];
    const now = [row("Amlodipine", "Amlodipine 5 mg tablet"), row("Losartan", `${line} Take with food.`)];
    expect(carriedOver(before, now).map(({ ticked }) => ticked)).toEqual([true, false]);
    expect(newLast(before, now)).toEqual({ turn: [1, 0], added: 1 });
  });

  it("knows a worked row whose medicine a further page prints in other words, on the made-up papers", () => {
    for (const [id, name] of [
      ["EmergencyVisit", "Amlodipine"],
      ["AfterVisit", "Lisinopril"],
    ] as const) {
      const { lines } = PAPERS.find((one) => one.id === id)!;
      const rowsOf = (to: number) =>
        checkRows(target.readRows({ lines: lines.filter(({ page = 0 }) => page < to), barcodes: [] }), []);
      const rules: ReviewRules<CheckField> = { name: "name", isHere: () => false, same: () => "" };
      const typed = "Half a tablet, says the nurse";
      const first = reviewRows<CheckField>(rowsOf(1), rules).map((one) =>
        one.values.name === name && one.values.part === "home"
          ? {
              ...one,
              values: { ...one.values, directions: typed },
              edited: true,
              unticked: true,
              ticked: false,
            }
          : one,
      );
      expect(first.filter(({ edited }) => edited)).toHaveLength(1);
      const all = rowsOf(Infinity);
      const kept = carriedOver(first, reviewRows<CheckField>(all, rules));
      const own = kept.filter(({ values }) => values.name === name && values.part === "home");
      expect(own.map(({ values, ticked }) => [values.directions, ticked])).toEqual([[typed, false]]);
      expect(strayRows(first, all)).toEqual([]);
    }
  });

  it("tells a renamed row by the name its line prints, and keeps one that no page gives as a row of its own", () => {
    const line = "Losartan 50 mg tablet";
    const mine = row("Losartan", line, { edited: true });
    const renamed = { ...mine, values: { ...mine.values, name: "Cozaar XR" } };
    const now = (name: string, strength: string) => {
      const { values, source } = row(name, `${name} ${strength}, one daily`);
      return { reading: { values: { ...values, strength }, unsure: [] }, source };
    };
    expect(strayRows([renamed], [now("Losartan", "50 mg")])).toEqual([]);
    const before = { ...mine, values: { ...mine.values, strength: "50 mg" } };
    // Another strength may be a change of dose: both stand.
    expect(strayRows([before], [now("Losartan", "100 mg")])).toMatchObject([
      { reading: { values: { name: "Losartan", strength: "50 mg" } }, source: line },
    ]);
    // One nobody touched goes with the reading it was of.
    expect(strayRows([{ ...before, edited: false }], [now("Amlodipine", "5 mg")])).toEqual([]);
  });

  it("keeps a contact's tick through another reading, by who it is", () => {
    const contact = (name: string, source: string, more: object = {}) => {
      const made = row(name, source, more);
      return { ...made, values: { ...made.values, part: "contact", kind: "clinician" } };
    };
    const before = [contact("Mira Lark, MD", "Attending: Mira Lark, MD", { ticked: false, own: true })];
    const now = [contact("Mira Lark", "Dr. Mira Lark"), contact("Ola Fenn", "Ola Fenn, NP")];
    expect(carriedOver(before, now).map(({ ticked }) => ticked)).toEqual([false, true]);
  });

  const given = (source: string, times: string, more: object = {}) => {
    const made = row("Ketorolac", source, more);
    return { ...made, values: { ...made.values, part: "given", times } };
  };
  const [first, both] = ["2026-12-18T21:00", "2026-12-18T21:00 2026-12-19T09:00"];
  const [LINE, LINES] = ["ketorolac 9:00 PM", "ketorolac 9:00 PM\nketorolac 9:00 AM"];
  const rules: ReviewRules<CheckField> = { name: "name", isHere: () => false, same: () => "" };

  it("gives a worked row the doses a further page prints, unless the person set its times", () => {
    const now = [given(LINES, both)];
    const [ticked] = tickRow([given(LINE, first)], 0, rules);
    expect(carriedOver([ticked!], now)[0]).toMatchObject({ values: { times: both }, ticked: false });
    const [done] = doneRow([given(LINE, first)], 0, rules);
    expect(carriedOver([done!], now)[0]).toMatchObject({ values: { times: both }, ticked: true });
    const edited = (key: CheckField, value: string) =>
      carriedOver(editRow([given(LINE, first)], 0, key, value, rules), now)[0]!.values;
    expect(edited("amount", "15 mg")).toMatchObject({ amount: "15 mg", times: both });
    expect(edited("times", "2026-12-18T21:30")).toMatchObject({ times: "2026-12-18T21:30" });
  });

  it("unticks a row for further doses that are in doubt, though the person ticked or answered it in doubt", () => {
    const doubt = { doubt: "unsure", byField: true, unsure: ["times"], ticked: false };
    const now = [given(LINES, both, doubt)];
    const [ticked] = tickRow([given(LINE, first, doubt)], 0, rules);
    expect(ticked).toMatchObject({ ticked: true, doubt: "unsure" });
    expect(carriedOver([ticked!], now)[0]).toMatchObject({ ticked: false, unsure: ["times"] });
    const [done] = doneRow([given(LINE, first, doubt)], 0, rules);
    expect(carriedOver([done!], now)[0]).toMatchObject({ ticked: false, unsure: ["times"], doubt: "unsure" });
    expect(carriedOver([done!], now)[0]!.checked).toBeFalsy();
    // In doubt by its lines alone, too.
    const lines = { doubt: "unsure", ticked: false };
    const [byLines] = tickRow([given(LINE, first, lines)], 0, rules);
    expect(carriedOver([byLines!], [given(LINES, both, lines)])[0]!.ticked).toBe(false);
    expect(carriedOver([byLines!], [given(LINES, first, lines)])[0]!.ticked).toBe(true);
    // And for an amount, a route or a strength its new lines say, the times being the same.
    for (const [key, value] of [
      ["amount", "15 mg"],
      ["route", "IV"],
      ["strength", "30 mg/mL"],
    ]) {
      for (const [was, how] of [
        [byLines!, lines],
        [ticked!, doubt],
      ] as const) {
        const again = given(LINES, first, how);
        const now = { ...again, values: { ...again.values, [key!]: value } };
        expect(carriedOver([was], [now])[0]).toMatchObject({ ticked: false, values: { [key!]: value } });
      }
    }
    expect(carriedOver([ticked!], [given(LINES, first, doubt)])[0]!.ticked).toBe(true);
    // The same doses in doubt on lines read anew are the ones already answered.
    expect(carriedOver([done!], [given(LINES, first, doubt)])[0]).toMatchObject({ ticked: true, unsure: [] });
  });

  it("keeps the tick of a row whose one doubt was answered, when a further page doubts it again beside clear doses", () => {
    const doubt = { doubt: "unsure", byField: true, unsure: ["amount"], ticked: false };
    const withAmount = (one: ReturnType<typeof given>) => ({
      ...one,
      values: { ...one.values, amount: "15 mg" },
    });
    const opened = [withAmount(given(LINE, first, doubt))];
    const answers = [
      settleRow(opened, 0, "amount", rules),
      editRow(opened, 0, "amount", "30 mg", rules),
      doneRow(opened, 0, rules),
    ];
    for (const [was] of answers) {
      const amount = was!.values.amount;
      expect(was).toMatchObject({ ticked: true, doubt: null });
      const again = (more: object) => carriedOver([was!], [withAmount(given(LINES, both, more))])[0];
      expect(again(doubt)).toMatchObject({
        ticked: true,
        doubt: null,
        unsure: [],
        values: { times: both, amount },
      });
      // The new doses in doubt themselves, or by their lines, still wait for a look.
      expect(again({ ...doubt, unsure: ["amount", "times"] })).toMatchObject({
        ticked: false,
        doubt: "unsure",
        unsure: ["times"],
      });
      expect(again({ doubt: "unsure", ticked: false })).toMatchObject({ ticked: false, doubt: "unsure" });
    }
  });

  it("keeps a row waiting whose times nobody had answered, when a further page prints clear ones", () => {
    const doubt = { doubt: "unsure", byField: true, unsure: ["times"], ticked: false };
    const [was] = editRow([given(LINE, first, doubt)], 0, "amount", "15 mg", rules);
    const [kept] = carriedOver([was!], [given(LINES, both)]);
    expect(kept).toMatchObject({ ticked: false, values: { times: both, amount: "15 mg" } });
    expect(asksLook(kept!, rules)).toBe(true);
    expect(doneRow([kept!], 0, rules)[0]).toMatchObject({ ticked: true, doubt: null });
  });

  it("holds no old copy of a row that still stands, so its later untick outlives a file taken out", () => {
    const [long, short] = [[given(LINES, both)], [given(LINE, first)]];
    const own = tickRow(tickRow(short, 0, rules), 0, rules);
    const kept = carriedOver(own, long);
    expect(goneRows(own, long, kept)).toEqual([]);
    const other = row("Losartan", "losartan 50 mg");
    expect(goneRows([...own, other], long, kept)).toEqual([other]);
  });

  it("tells the rows of a file taken out by their printed words", () => {
    const text = { lines: [{ text: "Losartan  50 mg" }, { text: "one tablet daily" }], barcodes: [] };
    const rows = [row("Losartan", "losartan 50 mg one\ntablet daily"), row("Naproxen", "naproxen 50 mg")];
    const still = { text: { ...text, pages: 1, pagesRead: 1 }, photo: false };
    expect(printedIn(rows, still)).toEqual([rows[0]]);
    expect(printedIn(rows, null)).toEqual([]);
    // Its words scattered over a long paper are no line of it.
    const apart = ["Losartan 50", ...Array.from({ length: 9 }, () => "advice"), "mg one tablet daily"];
    const long = { ...still, text: { ...still.text, lines: apart.map((text) => ({ text })) } };
    expect(printedIn(rows, long)).toEqual([]);
    // A wide table's row has a line for each cell, and for each wrapped line in one.
    const cells = [
      "Losartan",
      "50 mg",
      "tablet",
      "by",
      "mouth",
      "daily",
      "—",
      "blood",
      "pressure",
      "8 AM",
      "Lark",
    ];
    const wide = { ...still, text: { ...still.text, lines: cells.map((text) => ({ text })) } };
    const [one, other] = [row("Losartan", cells.join(" ")), row("Naproxen", `naproxen ${cells.join(" ")}`)];
    expect(printedIn([one, other], wide)).toEqual([one]);
  });

  it("keeps what is half-typed in a row's box, which is the new reading's in all else", () => {
    const typed = { name: "Losar" };
    const now = [row("Losartan", "losartan 50 mg", { doubt: "unsure", ticked: false })];
    const kept = carriedOver([row("Losartan", "losartan 50 mg", { typed })], now);
    expect(kept).toEqual([{ ...now[0], typed }]);
  });

  it("holds an edited row that the new page puts in doubt, but not one the person looked at", () => {
    const now = [row("Losartan", "losartan 50 mg", { doubt: "unsure", ticked: false })];
    const kept = (more: object) =>
      carriedOver([row("Losartan", "losartan 50 mg", { edited: true, ...more })], now)[0];
    expect(kept({})).toMatchObject({ doubt: "unsure", ticked: false });
    expect(kept({ checked: true })).toMatchObject({ doubt: null, ticked: true });
  });
});

describe("planPaper", () => {
  it("knows doses logged already, minute by minute in the paper's zone", () => {
    const given = ["2026-12-18T14:00:00.000Z"];
    expect(logsNew(["2026-12-18T08:00"], given, "America/Chicago")).toBe(false);
    expect(logsNew(["2026-12-18T08:00", "2026-12-18T20:00"], given, "America/Chicago")).toBe(true);
    expect(logsNew([], given, "America/Chicago")).toBe(false);
  });

  it("logs both of two amounts printed at one minute, and neither again", () => {
    const { named } = read("DischargeTable", [medication("ceftriaxone", "Ceftriaxone", "1 g")]);
    const given = named("Ceftriaxone", "given");
    const of = (amount: string, key: number) => ({
      ...given,
      key,
      draft: { ...given.draft, amount, doses: ["2026-12-18T08:00"] },
    });
    const rows = [of("6 units", 1), of("2 units", 2), of("2 units", 3)];
    const amounts = (before: string[] = []) =>
      planPaper(rows, context({ given: { ceftriaxone: before } })).doses.map(({ dose }) => dose.amount);
    expect(amounts()).toEqual(["6 units", "2 units"]);
    expect(amounts(["2026-12-18T14:00:00.000Z"])).toEqual([]);
  });

  it("puts a home medicine's hospital doses on the home medicine, the last one noted", () => {
    const { all, named } = read("DischargeTable");
    const plan = planPaper(all, context());
    const home = named("Metoprolol").key;
    expect(plan.medications.filter(({ content }) => content.name === "Metoprolol")).toHaveLength(1);
    const doses = plan.doses.filter(({ row }) => row === named("Metoprolol", "given").key);
    expect(doses.map(({ medication: ref }) => ref)).toEqual([{ row: home }, { row: home }]);
    expect(doses.map(({ dose }) => [dose.occurredAt, dose.amount, dose.note])).toEqual([
      ["2026-12-21T02:00:00.000Z", "25 mg", null],
      ["2026-12-21T14:00:00.000Z", "25 mg", NOTE],
    ]);
    // A medicine that stays in the hospital has no last dose before home.
    expect(plan.doses.filter(({ dose }) => dose.note)).toHaveLength(1);
  });

  it("saves a hospital medicine as stopped, from its first printed day to its last", () => {
    const { all, named } = read("DischargeTable");
    const plan = planPaper(all, context());
    const of = (name: string) => plan.medications.find(({ content }) => content.name === name)!;
    expect(of("Ceftriaxone")).toMatchObject({
      row: named("Ceftriaxone", "given").key,
      tagged: true,
      content: {
        strength: "1 g",
        status: "discontinued",
        stopReason: "other",
        startedOn: "2026-12-18",
        stoppedOn: "2026-12-20",
        schedule: { type: "unknown" },
      },
    });
    // No dose it prints can be placed: no day is claimed for it.
    expect(of("Heparin").content).not.toHaveProperty("startedOn");
    expect(of("Metoprolol")).toMatchObject({ tagged: false, content: { schedule: { type: "scheduled" } } });
    expect(of("Lisinopril").content).toMatchObject({ status: "discontinued" });
    expect(plan.links).toHaveLength(plan.medications.length);
  });

  it("makes a given medicine a stopped one of its own while its home row is unticked", () => {
    const { all, named } = read("DischargeTable");
    const plan = planPaper(
      all.filter((row) => row !== named("Metoprolol")),
      context(),
    );
    const given = named("Metoprolol", "given").key;
    expect(plan.medications.find(({ row }) => row === given)?.content.status).toBe("discontinued");
    expect(plan.doses.filter(({ row }) => row === given).map(({ dose }) => dose.note)).toEqual([null, null]);
  });

  it.each(PAPERS.map(({ id }) => id))("logs no dose twice, and nothing on a second save: %s", (id) => {
    for (const group of [[], GROUP]) {
      const first = planPaper(read(id, group).all, context());
      const minutes = first.doses.map(
        ({ medication: ref, dose }) => `${JSON.stringify(ref)} ${dose.occurredAt}`,
      );
      expect(new Set(minutes).size).toBe(minutes.length);

      const after = saved(group, {}, first);
      const second = planPaper(read(id, after.group).all, context({ given: after.given }));
      expect(second.medications).toEqual([]);
      expect(second.doses).toEqual([]);
      expect(second.changes).toEqual([]);
    }
  });

  it("changes or stops only a medication whose row is ticked", () => {
    const { all, named } = read("DischargeTable", GROUP);
    const rows = [named("Lisinopril"), named("Acetaminophen")];
    const without = planPaper(
      all.filter((row) => !rows.includes(row)),
      context(),
    );
    expect(without.changes).toEqual([]);
    expect(without.links).not.toContainEqual({ id: "lisinopril" });
    expect(without.links).not.toContainEqual({ id: "acetaminophen" });

    const { changes } = planPaper(rows, context());
    expect(changes).toEqual([
      {
        row: named("Lisinopril").key,
        id: "lisinopril",
        judged: { strength: "10 mg", directions: null, status: "current" },
        patch: { status: "discontinued", stopReason: "prescriberStopped", stoppedOn: "2026-12-21" },
      },
      {
        row: named("Acetaminophen").key,
        id: "acetaminophen",
        judged: {
          strength: "325 mg",
          directions: null,
          schedule: { type: "unknown" },
          status: "current",
        },
        // Its new directions plainly say a schedule, so that goes with them.
        patch: {
          strength: "500 mg",
          directions: "2 tablets every 6 hours if needed for pain",
          schedule: { type: "asNeeded", minMinutes: 360 },
        },
      },
    ]);
  });

  it("leaves the dose times the family set where the paper's directions ask for as many a day", () => {
    const set = { type: "scheduled" as const, slots: [{ time: "06:40" }] };
    const has = {
      ...medication("water", "Furosemide", "40 mg"),
      directions: "1 every morning",
      schedule: set,
    };
    const { all, named } = read("DischargeTable", [has]);
    const row = named("Furosemide");
    const once = {
      ...row.draft,
      medication: {
        ...row.draft.medication,
        schedule: { type: "scheduled" as const, slots: [{ time: "08:00" }] },
      },
    };
    const change = (draft: typeof row.draft) =>
      planPaper([{ ...all[row.key]!, draft }], context()).changes[0]!;
    expect(row.act.act).toBe("change");
    expect(change(once).patch).not.toHaveProperty("schedule");
    expect(change(once).judged).not.toHaveProperty("schedule");
    const twice = { type: "scheduled" as const, slots: [{ time: "08:00" }, { time: "20:00" }] };
    const more = change({ ...once, medication: { ...once.medication, schedule: twice } });
    expect(more.patch.schedule).toEqual(twice);
    // Times changed since the check opened stop the save: it is judged by them.
    expect(more.judged.schedule).toEqual(set);
  });

  it("takes the group's tag in either language, makes one where there is none, and tags nothing when off", () => {
    const { all } = read("DischargeTable");
    const tags = [{ id: "tag-1", name: "en el  Hospital" }];
    expect(planPaper(all, context({ tags })).tag).toEqual({ id: "tag-1" });
    expect(planPaper(all, context({ tags: [{ id: "tag-2", name: "Hospital" }] })).tag).toEqual({
      create: "In hospital",
    });
    const off = planPaper(all, context({ tags, hospitalTag: null }));
    expect(off.tag).toBeNull();
    expect(off.medications.some((one) => one.tagged)).toBe(false);
    // A paper with nothing given in a hospital tags nothing.
    expect(planPaper(read("AfterVisit").all, context()).tag).toBeNull();
  });

  it("gives who isn't a writer the paper alone", () => {
    const paper = { title: "Discharge", day: "2026-12-21", time: "14:30", summary: "Home on Monday." };
    expect(planPaper(read("DischargeTable", GROUP).all, context({ canWrite: false, paper }))).toEqual({
      entry: { ...paper, timeZone: "America/Chicago" },
      medications: [],
      changes: [],
      doses: [],
      tag: null,
      links: [],
      contacts: { rows: [], links: [] },
      about: [],
      events: [],
      finds: NO_FINDS,
    });
  });

  it("adds a new contact and its place, and only links the one the group has", () => {
    const clinic = { id: "hill", type: "practice", name: "Hillside Clinic", deletedAt: null } as const;
    const lark = { id: "lark", type: "clinician", name: "Mira Lark, MD", deletedAt: null } as const;
    const draft = (name: string) => contactDraft({ values: { name, kind: "clinician" }, unsure: [] });
    const plan = planPaper(
      [],
      context({
        contacts: [
          { key: 4, draft: draft("Mira Lark"), here: "lark" },
          { key: 6, draft: { ...draft("Ola Fenn, NP"), placeName: "Hillside Clinic" }, here: null },
        ],
        contactsHere: [clinic, lark],
      }),
    );
    // Its row is the paper's own, so a refusal names it there.
    expect(plan.contacts.rows).toMatchObject([{ sourceId: "6", content: { name: "Ola Fenn, NP" } }]);
    expect(plan.contacts.links).toHaveLength(1);
    expect(plan.about).toEqual(["lark", plan.contacts.rows[0]!.id]);
  });

  it("links what the person took of what was suggested, once", () => {
    const plan = planPaper([], context({ taken: { about: "lark", event: "visit" } }));
    expect(plan).toMatchObject({ about: ["lark"], events: ["visit"] });
    expect(planPaper([], context({ taken: { about: null, event: null } }))).toMatchObject({
      about: [],
      events: [],
    });
  });

  it("keeps nothing of the paper where it isn't kept, and all that is ticked", () => {
    const { all } = read("DischargeTable");
    const [on, off] = [true, false].map((keep) =>
      planPaper(all, context({ keep, taken: { about: "lark", event: "visit" } })),
    );
    expect(off).toMatchObject({ entry: null, links: [], about: [], events: [] });
    expect(off).toEqual({ ...on, entry: null, links: [], about: [], events: [] });
    expect(off!.medications.length).toBeGreaterThan(0);
  });

  it("makes a visit with the contact the same save adds, and links it only where the paper is kept", () => {
    const draft = contactDraft({ values: { name: "Ola Fenn, NP", kind: "clinician" }, unsure: [] });
    const planOf = (keep: boolean) =>
      planPaper(
        [],
        context({
          keep,
          now: new Date("2026-12-23T18:00:00Z"),
          contacts: [{ key: 4, draft, here: null }],
          finds: [
            {
              key: 7,
              values: { part: "stay", name: "hospital", from: "2026-12-18T15:40", to: "2026-12-21T11:15" },
            },
            {
              key: 9,
              values: { part: "visit", name: "Heart check", when: "2027-01-05T10:30", who: "Ola Fenn, NP" },
            },
          ],
        }),
      );
    for (const keep of [true, false]) {
      const { contacts, finds, events } = planOf(keep);
      const [visit] = finds.visits;
      expect(visit).toMatchObject({ row: 9, people: [contacts.rows[0]!.id] });
      expect(finds.periods.map(({ row, content }) => [row, content.type])).toEqual([
        [7, "hospital"],
        [7, "home"],
      ]);
      expect(events).toEqual(keep ? [visit!.id] : []);
    }
  });

  it("places a dose on a day the clocks change once, at a moment that exists", () => {
    const { named } = read("DischargeTable", [medication("ceftriaxone", "Ceftriaxone", "1 g")]);
    const given = named("Ceftriaxone", "given");
    const on = (doses: string[], before: string[] = []) =>
      planPaper(
        [{ ...given, draft: { ...given.draft, doses } }],
        context({ given: { ceftriaxone: before } }),
      ).doses.map(({ dose }) => dose.occurredAt);
    // 2:30 is skipped that night in Chicago: it is 3:30, and the 3:30 printed beside it is the same dose.
    expect(on(["2026-03-08T02:30", "2026-03-08T03:30"])).toEqual(["2026-03-08T08:30:00.000Z"]);
    // 1:30 happens twice: the first, and never again once it is logged.
    expect(on(["2026-11-01T01:30"])).toEqual(["2026-11-01T06:30:00.000Z"]);
    expect(on(["2026-11-01T01:30"], ["2026-11-01T06:30:12.000Z"])).toEqual([]);
  });
});
