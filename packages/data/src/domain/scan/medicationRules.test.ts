import type { ScannedField, ScannedProduct } from "./medicationTarget";
import type { ScanBarcode, ScanLine } from "./scanText";
import type { ScanLanguage } from "./words";

import { describe, expect, it } from "vitest";
import { DIRECTIONS_WORDS } from "./directionsWords";
import { drugNames, matchDrug, nearDrug, nearestDrugs } from "./drugMatch";
import { SCAN_LABELS } from "./labels.fixture";
import { asForm, directionsInDoubt } from "./medicationRules";
import { medicationTarget } from "./medicationTarget";
import { keepRead } from "./provenance";
import { cutParts, scanTokens } from "./scanText";
import { scanLanguagesFor } from "./words";

const NAMES = drugNames([
  "Amlodipine (Norvasc)",
  "Atorvastatin (Lipitor)",
  "Gabapentin (Neurontin)",
  "Hydrocodone",
  "Acetaminophen (Tylenol)",
  "Aspirin",
  "Levothyroxine (Synthroid)",
  "Lisinopril (Zestril)",
  "Losartan (Cozaar)",
  "Metformin (Glucophage)",
  "Metoprolol (Lopressor, Toprol)",
  "Omeprazole (Prilosec)",
  "Potassium chloride",
  "Sertraline (Zoloft)",
]);

const target = (
  products: Record<string, ScannedProduct> = {},
  fillFirst = false,
  languages?: readonly ScanLanguage[],
) =>
  medicationTarget({
    fillFirst,
    languages,
    matchName: (text) => matchDrug(text, NAMES),
    nearestNames: (text) => nearestDrugs(text, NAMES),
    nearName: (text) => nearDrug(text, NAMES),
    lookUpBarcode: ({ value }: ScanBarcode) => products[value] ?? null,
    passes: [],
    now: () => new Date("2026-12-23T18:00:00Z"),
  });

const linesOf = (...texts: string[]): ScanLine[] => texts.map((text) => ({ text }));
const read = (...texts: string[]) => target().read({ lines: linesOf(...texts), barcodes: [] });
const wordsOf = (values: Partial<Record<ScannedField, string>>) =>
  Object.fromEntries(Object.entries(values).map(([key, value]) => [key, scanTokens(value).join(" ")]));

describe("medicationTarget's rules", () => {
  it.each(SCAN_LABELS.map((label) => [label.id, label] as const))("reads label %s", (_, label) => {
    const { values } = target().read({ lines: label.lines, barcodes: [] });
    const right = Object.fromEntries(
      Object.entries(label.fields).filter(([key]) => !label.empty.includes(key as ScannedField)),
    );
    expect(wordsOf(values)).toEqual(wordsOf(right));
    // Whatever the rules say is on the label.
    const text = label.lines.map((line) => line.text).join("\n");
    const { type: _type, name: _name, ...printed } = values;
    expect(keepRead(target(), printed, text)).toEqual(printed);
  });

  const fromOf = (fillFirst: boolean, lines: ScanLine[], barcodes: ScanBarcode[] = [], products = {}) => {
    const text = { lines, barcodes };
    return target(products, fillFirst).toDraft(target(products, fillFirst).read(text), text).from ?? {};
  };

  it.each([true, false])("says which printed row each value was read from (fill first: %s)", (fillFirst) => {
    const [a, b] = SCAN_LABELS;
    expect(fromOf(fillFirst, [...a!.lines])).toEqual({
      name: ["LISINOPRIL 10 MG TABLET"],
      strength: ["LISINOPRIL 10 MG TABLET"],
      form: ["LISINOPRIL 10 MG TABLET"],
      directions: ["TAKE 1 TABLET BY MOUTH", "ONCE DAILY IN THE MORNING"],
      quantity: ["QTY: 30"],
      refillsLeft: ["REFILLS: 2"],
      rxNumber: ["Rx# 6104427"],
      lastFilledOn: ["DATE FILLED: 12/04/2026"],
      pharmacyName: ["MAPLE EXAMPLE PHARMACY"],
    });
    expect(fromOf(fillFirst, [...b!.lines])).toMatchObject({
      name: ["METFORMIN HCL 500 MG TAB"],
      prescriberName: ["Prescriber: DR. R. PLACEHOLDER"],
      refillsLeft: ["Refills: 5 before 11/18/2027"],
    });
  });

  // A word a letter off a plain one is shown as the camera read it, never changed: "WHITE" is no "WHILE" (Codex).
  it("fills directions as read, a word a letter off a plain one too, asked about with its row", () => {
    for (const read of ["TAKE 1 TABLFT BY MOUTH ONCE DAILY", "APPLY TO WHITE PATCHES TWICE DAILY"]) {
      const text = { lines: linesOf("LISINOPRIL 10 MG TABLET", read, "QTY: 30"), barcodes: [] };
      const draft = target({}, true).toDraft(target({}, true).read(text), text);
      expect(draft.directions).toBe(read);
      expect(draft.from?.directions).toEqual([read]);
    }
    expect(directionsInDoubt("TAKE 1 TABLFT BY MOUTH ONCE DAILY")).toBe(true);
  });

  it("says whether the label's own words gave the type, or only its number did (B-4023)", () => {
    const draft = (...more: string[]) => {
      const text = { lines: linesOf("ASPIRIN 81 MG TABLET", "Rx# 6104427", ...more), barcodes: [] };
      return target({}, true).toDraft(target({}, true).read(text), text);
    };
    expect(draft("Rx only")).toMatchObject({ type: "prescription", typeSaid: true });
    expect(draft().type).toBe("prescription");
    expect(draft().typeSaid).toBeUndefined();
  });

  it.each(SCAN_LABELS.map((label) => [label.id, label] as const))(
    "shows no row of label %s that fed no value, and each shown row is the label's own",
    (_, label) => {
      const from = fromOf(true, [...label.lines]);
      const shown = Object.values(from).flat();
      const printed = label.lines.map((line) => line.text);
      // A row a narrow label wrapped is shown as one, so each shown row is made of printed ones.
      for (const row of shown)
        expect(printed.some((line) => row.includes(line) || line.includes(row))).toBe(true);
      // The directions, where the label has them, always have their rows.
      if (label.fields.directions && !label.empty.includes("directions"))
        expect(from.directions).toBeDefined();
    },
  );

  it("keeps the patient's row, a number alone under its word, and a barcode's values right", () => {
    const from = fromOf(
      true,
      linesOf("SAMPLEWOOD, AVERY", "LISINOPRIL 10 MG TABLET", "REFILLS", "3", "QTY: 30"),
    );
    expect(Object.values(from).flat()).not.toContain("SAMPLEWOOD, AVERY");
    expect(from.refillsLeft).toEqual(["REFILLS", "3"]);
    expect(fromOf(true, linesOf("NO REFILLS", "QTY: 30")).refillsLeft).toEqual(["NO REFILLS"]);
    // A name only read has its row under the name; a barcode's product was read from no row.
    expect(fromOf(true, linesOf("EXAMPLOL 5 MG TABLET")).name).toEqual(["EXAMPLOL 5 MG TABLET"]);
    const boxed = fromOf(true, linesOf("QTY: 30"), [{ kind: "upc", value: "1" }], {
      "1": { name: "Aspirin", strength: "81 mg", form: "tablet", type: "otc" },
    });
    expect(boxed).toEqual({ quantity: ["QTY: 30"] });
    // A value three rows give has none: which it was can't be said.
    expect(
      fromOf(true, linesOf("QTY: 30", "QTY: 30 ", "QTY:  30", "LISINOPRIL 10 MG")).quantity,
    ).toBeUndefined();
  });

  it("never takes the brand a generic stands for as the name, on its line or the next", () => {
    expect(read("GENERIC FOR LIPITOR", "ATORVASTATIN 20 MG TABLET").values.name).toBe("Atorvastatin");
    expect(read("GENERIC FOR", "LIPITOR 20 MG", "ATORVASTATIN 20 MG TABLET").values.name).toBe(
      "Atorvastatin",
    );
    expect(read("SERTRALINE 20 MG TABLET GENERIC FOR ZOLOFT").values.name).toBe("Sertraline");
  });

  it("says a name it doesn't know as read, never the nearest", () => {
    const reading = read("LISINOPRI1 10 MG TABLET");
    expect(reading.values.name).toBeUndefined();
    expect(target().toDraft(reading)).toMatchObject({
      name: "",
      nameRead: { text: "LISINOPRI1", nearest: ["Lisinopril"] },
    });
  });

  it("keeps a person's name above a lone strength out of every field", () => {
    expect(read("SAMPLEWOOD, AVERY", "10 MG TABLET").values).toEqual({ strength: "10 mg", form: "tablet" });
  });

  it("keeps a release printed after the strength, and a combination's every part", () => {
    expect(read("POTASSIUM CHLORIDE 10 MEQ TABLET ER").values).toMatchObject({
      name: "Potassium chloride ER",
      strength: "10 mEq",
    });
    expect(read("HYDROCODONE-ACETAMINOPHEN 5-325 MG TAB").values).toMatchObject({
      name: "Hydrocodone-acetaminophen",
      strength: "5-325 mg",
    });
  });

  it.each([
    [["METOPROLOL SUCCINATE", "ER 25 MG TABLET"], "Metoprolol succinate ER"],
    [["METOPROLOL SUCCINATE", "25 MG TABLET ER"], "Metoprolol succinate ER"],
    [["METOPROLOL", "SUCCINATE", "ER 25 MG TABLET"], "Metoprolol succinate ER"],
    [["METOPROLOL 25 MG", "SUCCINATE ER TABLET"], "Metoprolol succinate ER"],
    [["METOPROLOL 25 MG SUCCINATE"], "Metoprolol succinate"],
    [["METOPROLOL 25 MG EXTENDED-RELEASE TABLET"], "Metoprolol extended-release"],
    [["HYDROCODONE-", "ACETAMINOPHEN 5-325 MG TAB"], "Hydrocodone-acetaminophen"],
  ])("keeps every part of a name printed apart: %j", (lines, name) => {
    const { values, unsure } = read(...lines);
    expect(values.name).toBe(name);
    expect(values.nameRead).toBeUndefined();
    expect(unsure).toEqual([]);
  });

  it.each([
    [["HYDROCODONE 5 MG ACETAMINOPHEN 325 MG TABLET"]],
    [["METOPROLOL 25 MG SUSTAINED RELEASE TABLET"]],
    [["METOPROLOL", "SUCC1NATE 25 MG TABLET"]],
    [["HYDROCODONE-", "ACETAMlNOPHEN 5-325 MG TAB"]],
    [["METOPROLOL 25 MG", "SUCCINATE LUPN TABLET"]],
  ])("fills no name when a part of it can't be told: %j", (lines) => {
    const reading = read(...lines);
    expect(reading.values.name).toBeUndefined();
    // A shorter name ticked before this line came into view goes too.
    expect(reading.unsure).toContain("name");
    expect(target().toDraft(reading).nameRead?.text).toBeTruthy();
  });

  it("leaves directions unsure when the medicine's line ran in on the same line", () => {
    const run = read("TAKE 1 TABLET BY MOUTH ONCE DAILY IN THE MORNING LISINOPRIL 10 MG TABLET");
    expect(run.values.directions).toBeUndefined();
    expect(run.unsure).toContain("directions");
    expect(read("TAKE 1 TABLET (10 MG) BY MOUTH DAILY").values.directions).toBeDefined();
  });

  it("leaves directions unsure when two of their lines stand on top of each other", () => {
    const at = (text: string, y: number) => ({ text, box: { x: 0, y, width: 200, height: 20 } });
    const from = (y: number) =>
      target().read({ lines: [at("TAKE 1 TABLET BY MOUTH", 0), at("2 TABLETS DAILY", y)], barcodes: [] });
    expect(from(24).values.directions).toBe("TAKE 1 TABLET BY MOUTH 2 TABLETS DAILY");
    expect(from(4).values.directions).toBeUndefined();
    expect(from(4).unsure).toContain("directions");
  });

  it("reads no name, date or directions from a part of a row, and says nothing against the rest", () => {
    const part = (text: string, y: number) => ({
      text,
      box: { x: 0, y, width: 200, height: 20 },
      part: true as const,
    });
    const { values, unsure } = target().read({
      lines: [
        part("METFORMIN HCL", 0),
        part("TAKE 1 TABLET BY", 40),
        part("NT BY MOUTH", 40),
        part("DATE FILLED:", 80),
        part("1/30/2026", 80),
      ],
      barcodes: [],
    });
    for (const key of ["name", "directions", "lastFilledOn"] as const) {
      expect(values[key]).toBeUndefined();
      expect(unsure).not.toContain(key);
    }
  });

  it("keeps the name two readings of a row agree on, not one with more of it beside", () => {
    const named = (...texts: string[]) =>
      target().read({
        lines: texts.map((text) => ({
          text,
          box: { x: 0, y: 0, width: 200, height: 20 },
          part: true as const,
        })),
        barcodes: [],
      }).values.name;
    expect(named("LISINOPRIL 10 MG TABLET", "LISINOPRIL 16 MG TABLET")).toBe("Lisinopril");
    expect(named("LISINOPRIL 10 MG TABLET", "GLIPIZIDE-LIS")).toBeUndefined();
    expect(named("METFORMIN HCL 500 MG TAB", "ER 500 MG TAB")).toBeUndefined();
  });

  it("leaves a strength unsure when its start may be cut: a part of a row, on top of another", () => {
    const at = (text: string, x: number) => ({ text, box: { x, y: 0, width: 200, height: 20 } });
    const { values, unsure } = target().read({
      lines: [at("ATORVASTATIN", 0), at("0 MG TABLET", 40)],
      barcodes: [],
    });
    expect(values.strength).toBeUndefined();
    expect(unsure).toContain("strength");
  });

  it("leaves a strength unsure when another part of its row says a number it lacks, a cut one aside", () => {
    const strength = (...texts: string[]) => {
      const { values, unsure } = target().read({
        lines: texts.map((text) => ({
          text,
          box: { x: 0, y: 0, width: 200, height: 20 },
          part: true as const,
        })),
        barcodes: [],
      });
      return values.strength ?? (unsure.includes("strength") ? "unsure" : undefined);
    };
    expect(strength("LISINOPRIL 2.5", "LISINOPRIL 25 MG TABLET")).toBe("unsure");
    expect(strength("LISINOPRIL 20 M", "LISINOPRIL 25 MG TABLET")).toBe("unsure");
    expect(strength("LISINOPRIL 25 MG TABLET", "15 TABLET")).toBe("unsure");
    // The edge cut it: no other number.
    expect(strength("LISINOPRIL 2", "LISINOPRIL 25 MG TABLET")).toBe("25 mg");
    expect(strength("LISINOPRIL 25 MG TABLET", "5 TABLET")).toBe("25 mg");
    expect(strength("LISINOPRIL 25 MG TABLET", "5 MG TABLET")).toBe("unsure");
  });

  it("reads no count or number that ends or starts a part of a row: the edge may have cut it", () => {
    const part = (text: string, y: number) => ({
      text,
      box: { x: 0, y, width: 200, height: 20 },
      part: true as const,
    });
    const from = (...lines: ScanLine[]) => target().read({ lines, barcodes: [] });
    for (const cut of [
      from(part("QTY: 3", 0), part("TABLETS REFILLS: 1", 0), part("Rx# 61044", 40)),
      from(part("2 REFILLS LEFT", 0)),
    ]) {
      expect(cut.values).toEqual({});
      expect(cut.unsure).toEqual([]);
    }
    // One number cut leaves the other no more the only one.
    const two = from(part("RX# 44209", 0), { text: "RX# 8812064", box: part("", 40).box });
    expect(two.values.rxNumber).toBeUndefined();
    // Inside a part it is whole.
    const whole = from(
      part("QTY: 30 TABLETS REF", 0),
      part("Rx# 6104427 SAMPLEW", 40),
      part("ILLS: 2 BEFORE", 80),
    );
    expect(whole.values).toMatchObject({ quantity: "30", rxNumber: "6104427" });
  });

  it("reads no name from a part by itself: the edge of view may have cut what stood before it", () => {
    const lines = [
      { text: "TOPROL XL 25 MG", box: { x: 0, y: 0, width: 200, height: 20 }, part: true as const },
    ];
    expect(target().read({ lines, barcodes: [] }).values.name).toBeUndefined();
  });

  it("reads a name a narrow label broke with a hyphen, and a unit printed under its number, as one row", () => {
    expect(read("TAKE 1 TABLET DAILY", "LISINO-", "PRIL 10 MG TABLET", "QTY: 30").values).toMatchObject({
      name: "Lisinopril",
      strength: "10 mg",
      form: "tablet",
      directions: "TAKE 1 TABLET DAILY",
    });
    expect(read("TAKE 1 CAPSULE DAILY", "GABAPENTIN 300", "MG CAPSULE", "QTY: 30").values).toMatchObject({
      name: "Gabapentin",
      strength: "300 mg",
      form: "capsule",
    });
    // A hyphen between two names stays, and halves that make no known word aren't joined.
    expect(read("LOSARTAN-", "HYDROCHLOROTHIAZIDE 50 MG TABLET").values.name).toBeUndefined();
    expect(read("LISINO-", "FAKE 10 MG TABLET").values.name).toBeUndefined();
    // A number that ends a row with no unit under it is no strength.
    expect(read("GABAPENTIN 300", "QTY: 30").values.strength).toBeUndefined();
    // A part of a row is still a part once joined.
    const lines = [{ text: "GABAPENTIN 300", part: true as const }, { text: "MG CAPSULE" }];
    expect(target().read({ lines, barcodes: [] }).values.strength).toBeUndefined();
  });

  it("reads a wrapped name with only three rows in view: a row under a broken word starts where it is printed", () => {
    const rows = ["LISINO-", "PRIL 10 MG TABLET", "TAKE 1 TABLET DAILY"].map((text, i) => ({
      text,
      box: { x: 20, y: 26 * i, width: 9 * text.length, height: 20 },
    }));
    const lines = cutParts(rows, target().knowsWord);
    expect(lines.map(({ part }) => part)).toEqual([undefined, undefined, undefined]);
    expect(target().read({ lines, barcodes: [] }).values).toMatchObject({
      name: "Lisinopril",
      strength: "10 mg",
    });
    // Pieces of words at the left are still cut.
    const cut = ["SINO-", "IL 10 MG TABLET", "KE 1 TABLET DAILY"].map((text, i) => ({ ...rows[i]!, text }));
    expect(cutParts(cut, target().knowsWord).every(({ part }) => part)).toBe(true);
  });

  it("never takes a unit that is the end of another for the unit under a number: G may be MG with its M unread", () => {
    const read3 = (...texts: string[]) => {
      const rows = texts.map((text, i) => ({
        text,
        box: { x: 20, y: 26 * i, width: 9 * text.length, height: 20 },
      }));
      return target().read({ lines: cutParts(rows, target().knowsWord), barcodes: [] }).values;
    };
    expect(read3("GABAPENTIN 300", "G CAPSULE", "TAKE 1 CAPSULE").strength).toBeUndefined();
    expect(
      read("GABAPENTIN 300", "G CAPSULE", "TAKE 1 CAPSULE", "QTY: 30", "REFILLS: 2").values.strength,
    ).toBeUndefined();
    expect(read3("GABAPENTIN 300", "MG CAPSULE", "TAKE 1 CAPSULE").strength).toBe("300 mg");
    const knows = target().knowsWord!;
    expect(knows("300", "end", "G CAPSULE")).toBe(false);
    expect(knows("G", "start", "GABAPENTIN 300")).toBe(false);
  });

  it("knows a row's end by the row under it: a hyphen before letters, a number over its unit", () => {
    const knows = target().knowsWord!;
    expect(knows("LISINO-", "end", "PRIL 10 MG TABLET")).toBe(true);
    expect(knows("300", "end", "MG CAPSULE")).toBe(true);
    expect(knows("300", "end", "QTY: 30")).toBe(false);
    // A unit is a whole word.
    for (const word of ["GENERIC", "GIVE", "MGR", "UNITED"]) expect(knows("300", "end", word)).toBe(false);
    // And a row's start by the row over it.
    expect(knows("PRIL", "start", "LISINO-")).toBe(true);
    expect(knows("MG", "start", "GABAPENTIN 300")).toBe(true);
    expect(knows("PRIL", "start", "QTY: 30")).toBe(false);
    expect(knows("MG", "start", "TAKE DAILY")).toBe(false);
    expect(knows("300", "end")).toBe(false);
    expect(knows("LISINO-", "end", "30 TABLETS")).toBe(false);
    expect(knows("LISINO", "end", "PRIL 10 MG TABLET")).toBe(false);
  });

  it("knows the words a label's rows start and end with, never a number or a short piece of a word", () => {
    const knows = target().knowsWord!;
    const known = (at: "start" | "end", ...said: string[]) => said.map((word) => knows(word, at));
    expect(known("start", "TAKE", "Rx", "LISINOPRIL", "Refills")).toEqual([true, true, true, true]);
    expect(known("start", "ON", "ISINOPRIL", "30", "12/04/2026", "MG", "ARMACY")).toEqual(
      Array(6).fill(false),
    );
    expect(known("end", "MOUTH", "TABLET", "MG", "12/04/2026", "SODIUM")).toEqual(Array(5).fill(true));
    expect(known("end", "MOU", "TAB", "30", "12/04/20", "6104427")).toEqual(Array(5).fill(false));
  });

  it("reads no directions that stop short: at a word that needs another, or at a number with more under it", () => {
    const directions = (...texts: string[]) => {
      const { values, unsure } = target().read({ lines: texts.map((text) => ({ text })), barcodes: [] });
      return values.directions ?? (unsure.includes("directions") ? "unsure" : undefined);
    };
    expect(directions("TAKE 1 TABLET DAILY FOR", "7", "DAYS")).toBeUndefined();
    expect(directions("TAKE 1 TABLET DAILY", "7", "DAYS")).toBeUndefined();
    expect(directions("TOME 1 TABLETA CADA")).toBeUndefined();
    expect(directions("TAKE 1 TABLET DAILY", "7", "QTY: 30")).toBe("TAKE 1 TABLET DAILY");
  });

  it("takes no release for the name from a second reading of its row", () => {
    const at = (text: string, x: number) => ({ text, box: { x, y: 0, width: 300, height: 20 } });
    const lines = [at("METFORMIN HCL 500 MG TAB", 0), at("XL 500 MG TAB", 40)];
    expect(target().read({ lines, barcodes: [] }).values.name).toBeUndefined();
  });

  it("leaves a prescriber, a pharmacy and a date unsure when a part of the row never joined", () => {
    const at = (text: string, x: number) => ({ text, box: { x, y: 0, width: 300, height: 20 } });
    for (const [key, whole, part] of [
      ["prescriberName", "PRESCRIBER: HOLLIN PLACEHOLD MD", "ACEHOLD MD"],
      ["pharmacyName", "ASPEN INVENTED PHARMACY", "NTED PHARMACY"],
      ["lastFilledOn", "DATE FILLED: 11/30/20", "FILLED: 11/30/2026"],
    ] as const) {
      const { values, unsure } = target().read({ lines: [at(whole, 0), at(part, 40)], barcodes: [] });
      expect(values[key]).toBeUndefined();
      expect(unsure).toContain(key);
    }
  });

  it("reads no prescriber or pharmacy with a word twice running: two parts joined a word too far", () => {
    expect(read("Prescriber: DR. R. R. PLACEHOLDER", "ASPEN ASPEN PHARMACY").values).toEqual({});
  });

  it("leaves a name unsure when a word of it comes twice", () => {
    const { values, unsure } = read("METFORMIN HCL\nHCL 500 MG TABLET");
    expect(values.name).toBeUndefined();
    expect(unsure).toContain("name");
  });

  it("reads the strength of a delayed-release medicine, whose DR is no doctor's", () => {
    expect(read("OMEPRAZOLE DR 20 MG CAPSULE").values).toMatchObject({
      name: "Omeprazole DR",
      strength: "20 mg",
      form: "capsule",
    });
  });

  it("takes no person, place or other line under a name for a part of it", () => {
    for (const next of ["DR PLACEHOLDER", "LA SALLE PHARMACY", "QTY: 30", "SAMPLEWOOD, AVERY"])
      expect(read("LISINOPRIL 10 MG TABLET", next).values.name, next).toBe("Lisinopril");
  });

  it.each([
    ["AMLODIPINE 5 MG / 325 MG TABLET", "5 mg/325 mg"],
    ["GABAPENTIN 250 MG/5 ML SOLUTION", "250 mg/5 mL"],
    ["OMEPRAZOLE 0.5MG CAPSULE", "0.5 mg"],
    ["OMEPRAZOLE 1,000 UNITS CAPSULE", "1,000 units"],
    // A part of a strength is another strength, so it stays empty.
    ["OMEPRAZOLE .5 MG CAPSULE", undefined],
    ["AMLODIPINE 5 MG/ TABLET", undefined],
  ])("reads the whole strength in %s, or none", (line, strength) => {
    expect(read(line).values.strength).toBe(strength);
  });

  it("leaves a strength said two ways empty", () => {
    expect(read("LISINOPRIL 10 MG TABLET", "LISINOPRIL 20 MG TABLET")).toMatchObject({
      values: { name: "Lisinopril" },
      unsure: ["strength"],
    });
  });

  it("takes no expiry, refill or later date as the fill date, nor its digits as refills", () => {
    expect(
      read(
        "REFILL BY 11/02/2027",
        "EXP 12/01/2027",
        "WRITTEN 10/01/2026",
        "DATE 12/01/2027",
        "FILLED 27/10/2026",
      ).values,
    ).toEqual({});
  });

  it.each(["2 REFILLS BEFORE 11/02/2027", "REFILLS LEFT: 2", "Refills\n2", "REPETICIONES 2"])(
    "reads the refills in %s",
    (text) => {
      expect(read(...text.split("\n")).values).toEqual({ refillsLeft: "2" });
    },
  );

  it("doesn't take a phone number for a prescription's, nor a used count for what's left", () => {
    expect(read("RX 555-0142", "REFILL 1 OF 5").values).toEqual({});
  });

  it("stops directions at a person, a place, a phone, a date or words that aren't plain", () => {
    for (const next of [
      "PHARMCY OF FAKETOWN",
      "DR PLACEHOLDER",
      "CALL 555-0142",
      "12/04/2026",
      "XQ7 LLM0N VBTT",
      "AVERY SAMPLEWOOD",
      "LISINOPRIL 10 MG TABLET",
    ])
      expect(read("TAKE 1 TABLET", "BY MOUTH DAILY", next).values.directions, next).toBe(
        "TAKE 1 TABLET BY MOUTH DAILY",
      );
  });

  it("stops directions at a medicine's line it can't name, which it then says as read", () => {
    const { values } = read("TAKE 1 TABLET BY MOUTH", "AS DIRECTED", "LISINOPRII 10 MG TABLET");
    expect(values.directions).toBe("TAKE 1 TABLET BY MOUTH AS DIRECTED");
    expect(values).toMatchObject({ nameRead: "LISINOPRII", strength: "10 mg", form: "tablet" });
    // A medicine named inside the sentence is part of it.
    const named = "METOPROLXL 25 MG BY MOUTH DAILY";
    expect(read("TAKE 1 TABLET OF", named).values.directions).toBe(`TAKE 1 TABLET OF ${named}`);
    // The phone's model is held to the same.
    const text = "TAKE 1 TABLET DAILY\nLISINOPRII 10 MG TABLET";
    expect(keepRead(target(), { directions: text.replace("\n", " ") }, text)).toEqual({});
  });

  it("reads directions down their column, past a field beside them", () => {
    const at = (text: string, x: number, y: number) => ({ text, box: { x, y, width: 100, height: 10 } });
    const lines = [
      at("TAKE 1 TABLET BY MOUTH", 0, 0),
      at("QTY: 30", 150, 0),
      at("ONCE DAILY AS NEEDED", 0, 12),
      at("REFILLS: 2", 150, 12),
    ];
    expect(target().read({ lines, barcodes: [] }).values).toMatchObject({
      directions: "TAKE 1 TABLET BY MOUTH ONCE DAILY AS NEEDED",
      quantity: "30",
      refillsLeft: "2",
    });
  });

  it("prefers directions with a dose to a sticker, and two that differ are unsure", () => {
    expect(read("TAKE WITH FOOD", "REFILLS: 1", "TAKE 1 TABLET DAILY").values.directions).toBe(
      "TAKE 1 TABLET DAILY",
    );
    expect(read("TAKE 1 TABLET DAILY", "QTY: 3", "TAKE 2 TABLETS DAILY").unsure).toEqual(["directions"]);
  });

  it("keeps a sentence that holds a dose in the directions, and proposes no schedule", () => {
    const drafted = (...texts: string[]) => {
      const reading = target({}, true).read({ lines: linesOf(...texts), barcodes: [] });
      return { ...reading.values, schedule: target({}, true).toDraft(reading).schedule };
    };
    // On the next line, on the same line, and with another verb.
    expect(drafted("TAKE 1 TABLET ONCE DAILY", "DO NOT TAKE IF PULSE IS BELOW 60", "QTY: 30")).toMatchObject({
      directions: "TAKE 1 TABLET ONCE DAILY DO NOT TAKE IF PULSE IS BELOW 60",
      schedule: null,
    });
    expect(drafted("Take 1 tablet once daily. Do not take if pulse is below 60", "QTY: 30")).toMatchObject({
      directions: "Take 1 tablet once daily. Do not take if pulse is below 60",
      schedule: null,
    });
    expect(drafted("USE 1 PATCH DAILY", "DON'T USE ON THE FACE", "REFILLS: 1").directions).toBe(
      "USE 1 PATCH DAILY DON'T USE ON THE FACE",
    );
    // "Hold" and Spanish say the same.
    for (const hold of [
      "HOLD IF PULSE IS BELOW 60",
      "HOLD IF SYSTOLIC BP IS UNDER 100",
      "HOLD WHEN PULSE IS BELOW 60",
      "HOLD UNLESS PULSE IS ABOVE 60",
      "HOLD UNTIL PULSE IS ABOVE 60",
    ]) {
      expect(drafted("TAKE 1 TABLET ONCE DAILY", hold, "QTY: 30")).toMatchObject({
        directions: `TAKE 1 TABLET ONCE DAILY ${hold}`,
        schedule: null,
      });
      expect(drafted(`TAKE 1 TABLET ONCE DAILY ${hold}`, "QTY: 30")).toMatchObject({
        directions: `TAKE 1 TABLET ONCE DAILY ${hold}`,
        schedule: null,
      });
    }
    for (const hold of ["NO TOME SI EL PULSO ES MENOR DE 60", "NO USE SI EL PULSO ES MENOR DE 60"]) {
      expect(drafted("TOME 1 TABLETA AL DIA", hold, "Cantidad: 30").directions).toBe(
        `TOME 1 TABLETA AL DIA ${hold}`,
      );
      expect(drafted(`TOME 1 TABLETA AL DIA ${hold}`, "Cantidad: 30").directions).toBe(
        `TOME 1 TABLETA AL DIA ${hold}`,
      );
    }
    expect(drafted("TOME 1 TABLETA AL DIA", "NO CONDUZCA", "Cantidad: 30").directions).toBe(
      "TOME 1 TABLETA AL DIA",
    );
    expect(drafted("TOME 1 TABLETA AL DIA", "NO TRITURE", "Cantidad: 30").directions).toBe(
      "TOME 1 TABLETA AL DIA",
    );
    // A discard line is another field's, as before: the directions end, and their schedule stands.
    expect(drafted("TAKE 1 TABLET ONCE DAILY", "DO NOT USE AFTER 12/2027", "QTY: 30")).toMatchObject({
      directions: "TAKE 1 TABLET ONCE DAILY",
      schedule: { type: "scheduled" },
    });
    expect(drafted("TAKE 1 TABLET ONCE DAILY DO NOT USE AFTER 12/2027", "QTY: 30").directions).toBe(
      "TAKE 1 TABLET ONCE DAILY",
    );
    // A warning is no part of them, as before, and a hold sentence alone starts none.
    expect(
      drafted("TAKE 1 TABLET ONCE DAILY", "DO NOT DRIVE UNTIL YOU KNOW HOW THIS AFFECTS YOU"),
    ).toMatchObject({
      directions: "TAKE 1 TABLET ONCE DAILY",
      schedule: { type: "scheduled" },
    });
    expect(drafted("TAKE 1 TABLET ONCE DAILY", "DO NOT CRUSH OR CHEW").directions).toBe(
      "TAKE 1 TABLET ONCE DAILY",
    );
    expect(drafted("DO NOT TAKE MORE THAN 2 TABLETS A DAY", "QTY: 30").directions).toBeUndefined();
    // The careful way never ticks the directions without their hold sentence.
    expect(read("TAKE 1 TABLET ONCE DAILY", "DO NOT TAKE IF PULSE IS BELOW 60").values.directions).not.toBe(
      "TAKE 1 TABLET ONCE DAILY",
    );
  });

  it("reads no name from a warning", () => {
    expect(read("DO NOT TAKE WITH ASPIRIN", "ASK YOUR DOCTOR ABOUT TYLENOL").values).toEqual({});
  });
});

describe("medicationTarget's barcodes and draft", () => {
  const box: ScannedProduct = { name: "Aspirin", strength: "81 mg", form: "tablet", type: "otc" };
  const codes = (...values: string[]) => values.map((value) => ({ value, kind: "ean13" }));

  it("guesses the type from all that was read: the words, then a prescription's number, then the product", () => {
    const type = (lines: string[], barcodes: ReturnType<typeof codes> = []) =>
      target({ "1": box }).read({ lines: linesOf(...lines), barcodes }).values.type;
    // A name sold both ways, and nothing else: no guess.
    expect(type(["ASPIRIN 81 MG", "TAKE 1 TABLET DAILY"])).toBeUndefined();
    expect(type(["ASPIRIN 81 MG", "Drug Facts", "Active ingredient"])).toBe("otc");
    expect(type(["ASPIRIN 81 MG", "Rx only"])).toBe("prescription");
    expect(type(["ASPIRIN 81 MG", "TAKE 1 TABLET DAILY", "RX# 8812064"])).toBe("prescription");
    // A prescription's number says more than the box's code does.
    expect(type(["ASPIRIN 81 MG", "TAKE 1 TABLET DAILY", "RX# 8812064"], codes("1"))).toBe("prescription");
    expect(type(["ASPIRIN 81 MG", "TAKE 1 TABLET DAILY"], codes("1"))).toBe("otc");
    // A name only ever sold by prescription.
    expect(type(["LISINOPRIL 10 MG", "TAKE 1 TABLET DAILY"])).toBe("prescription");
    // Another medicine's code in view fills nothing, the type included.
    expect(type(["OMEPRAZOLE 20 MG", "TAKE 1 CAPSULE DAILY"], codes("1"))).toBeUndefined();
  });

  it("fills name, strength, form and type from one product, over the words read", () => {
    const reading = target({ "1": box }).read({
      lines: linesOf("ASPIRN 80 MG", "TAKE 1 TABLET DAILY"),
      barcodes: codes("1", "9"),
    });
    expect(reading).toEqual({
      values: {
        name: "Aspirin",
        strength: "81 mg",
        form: "tablet",
        type: "otc",
        directions: "TAKE 1 TABLET DAILY",
      },
      unsure: [],
    });
  });

  // The words' doubt went on standing on a barcode's sure value (B-3565).
  it("keeps no doubt of the words on a value the barcode gave, nor on one two products took away", () => {
    const words = linesOf("5 mg of it in", "TAKE 1 TABLET DAILY");
    expect(target({}, true).read({ lines: words, barcodes: [] }).doubt).toContain("strength");
    const one = target({ "1": box }, true).read({ lines: words, barcodes: codes("1") });
    expect(one.values.strength).toBe("81 mg");
    expect(one.doubt ?? []).not.toContain("strength");
    const two = target({ "1": box, "2": { ...box, name: "Omeprazole" } }, true).read({
      lines: words,
      barcodes: codes("1", "2"),
    });
    expect(two.values.strength).toBeUndefined();
    expect(two.doubt ?? []).not.toContain("strength");
  });

  it("fills none of them from two products in view", () => {
    const other = { ...box, name: "Omeprazole" };
    const { values } = target({ "1": box, "2": other }).read({
      lines: linesOf("ASPIRIN 81 MG TABLET"),
      barcodes: codes("1", "2"),
    });
    expect(values).toEqual({});
  });

  // A barcode still held from another bottle named the one in view (B-3671): the words say whose label it is.
  it("never names the label by a barcode whose product the printed name contradicts", () => {
    const other = { ...box, name: "Metformin", strength: "500 mg" };
    const reading = target({ "1": other }).read({
      lines: linesOf("LISINOPRIL 10 MG TABLET", "TAKE 1 TABLET DAILY"),
      barcodes: codes("1"),
    });
    expect(reading.values.name).toBeUndefined();
    expect(reading.values.strength).toBeUndefined();
    expect(reading.unsure).toEqual(expect.arrayContaining(["name", "strength"]));
    expect(reading.values.directions).toBe("TAKE 1 TABLET DAILY");
    // The same product under its own printed name fills as before, a longer printed name too.
    for (const printed of ["METFORMIN 500 MG TABLET", "METFORMIN HCL 500 MG TABLET"])
      expect(
        target({ "1": other }).read({ lines: linesOf(printed), barcodes: codes("1") }).values,
      ).toMatchObject({ name: "Metformin", strength: "500 mg" });
  });

  it("turns a reading into the form's values", () => {
    const [label] = SCAN_LABELS;
    const draft = target().toDraft(target().read({ lines: label!.lines, barcodes: [] }));
    expect(draft).toMatchObject({
      name: "Lisinopril",
      nameRead: null,
      refillsLeft: 2,
      lastFilledOn: "2026-12-04",
      type: "prescription",
      schedule: { type: "scheduled", slots: [{ time: "08:00" }] },
      pharmacyName: "Maple Example Pharmacy",
      prescriberName: null,
    });
  });

  it("proposes no schedule from directions a model found", () => {
    const values = { directions: "TAKE 1 TABLET TWICE DAILY" };
    expect(target().toDraft({ values, unsure: [] }).schedule).toMatchObject({ type: "scheduled" });
    expect(target().toDraft({ values, unsure: [], found: ["directions"] })).toMatchObject({
      directions: values.directions,
      schedule: null,
    });
  });
});

// Fill first (the user, 2026-12-23): where the careful reading holds a field back, the rules give their best.
describe("medicationTarget's rules, filling first", () => {
  const fill = (...lines: (string | ScanLine)[]) =>
    target({}, true).read({
      lines: lines.map((line) => (typeof line === "string" ? { text: line } : line)),
      barcodes: [],
    }).values;
  const row = (text: string, y: number): ScanLine => ({
    text,
    box: { x: 10, y, width: 9 * text.length, height: 20 },
  });

  it.each(SCAN_LABELS.filter((label) => !label.hard).map((label) => [label.id, label] as const))(
    "reads label %s as the careful way does",
    (_, label) => {
      const { values } = target({}, true).read({ lines: label.lines, barcodes: [] });
      // And more: what the careful way leaves empty for doubt (the first of two prescription numbers).
      expect(wordsOf(values)).toMatchObject(wordsOf(label.fields));
    },
  );

  it("gives directions the camera read twice in one place, as it first read them", () => {
    const values = fill(
      row("LISINOPRIL 10 MG TABLET", 0),
      row("TAKE 1 TABLET BY MOUTH", 30),
      row("TAKF 1 TABLET BY MOUTH", 31),
      row("ONCE DAILY", 60),
      row("QTY: 30", 90),
    );
    expect(values.directions).toBe("TAKE 1 TABLET BY MOUTH ONCE DAILY");
    expect(values).toMatchObject({ name: "Lisinopril", strength: "10 mg", quantity: "30" });
  });

  it("goes on along a row the camera saw in two pieces", () => {
    const piece = (text: string, x: number, y: number): ScanLine => ({
      text,
      box: { x, y, width: 9 * text.length, height: 20 },
    });
    const values = fill(
      piece("TAKE 1", 10, 0),
      piece("TABLET BY MOUTH", 80, 0),
      piece("ONCE DAILY", 10, 30),
      piece("IN THE MORNING", 120, 30),
      piece("QTY: 30", 10, 60),
    );
    expect(values.directions).toBe("TAKE 1 TABLET BY MOUTH ONCE DAILY IN THE MORNING");
  });

  it("gives directions that aren't whole, and stops them where another field's words run in", () => {
    expect(fill("TAKE 1 TABLET DAILY FOR", "QTY: 30").directions).toBe("TAKE 1 TABLET DAILY FOR");
    expect(fill("TAKE 1 TABLET BY MOUTH", "ONCE DAILY QTY: 30 REFILLS: 2").directions).toBe(
      "TAKE 1 TABLET BY MOUTH ONCE DAILY",
    );
    expect(fill("ON AN EMPTY STOMACH, TAKE 1 TABLET", "EVERY MORNING").directions).toBe(
      "ON AN EMPTY STOMACH, TAKE 1 TABLET EVERY MORNING",
    );
    expect(fill("RX# 6104427 TAKE 1 TABLET BY MOUTH", "ONCE DAILY").directions).toBe(
      "TAKE 1 TABLET BY MOUTH ONCE DAILY",
    );
  });

  it("starts directions at a verb misread by a letter or cut by the edge, when a dose follows", () => {
    expect(fill("T4KE 1 TABLET BY MOUTH", "ONCE DAILY").directions).toBe("T4KE 1 TABLET BY MOUTH ONCE DAILY");
    expect(fill("AKE 1 TABLET BY MOUTH", "ONCE DAILY").directions).toBe("AKE 1 TABLET BY MOUTH ONCE DAILY");
    expect(fill("LAKE VIEW PHARMACY", "MAKE SURE TO EAT").directions).toBeUndefined();
  });

  it("starts directions with no verb at how many of what, when the row says when", () => {
    expect(fill("LISINOPRIL 10 MG TABLET", "One tablet at bedtime for dizziness.").directions).toBe(
      "One tablet at bedtime for dizziness.",
    );
    expect(fill("LISINOPRIL 10 MG TABLET", "2 capsules twice daily").directions).toBe(
      "2 capsules twice daily",
    );
    // A count of what is in the bottle says no when.
    expect(fill("LISINOPRIL 10 MG TABLET", "30 TABLETS", "ONE TABLET PER BOX").directions).toBeUndefined();
  });

  it("takes the first of two numbers, and a medicine's name from a row that lost its unit", () => {
    expect(fill("RX# 4420917", "SERTRALINE 50 MG TABLET", "RX# 8812064").rxNumber).toBe("4420917");
    expect(fill("LISINOPRIL 10 M", "TABLET")).toMatchObject({ name: "Lisinopril", form: "tablet" });
  });

  it("fills a name read a letter or two off with the one listed medicine that near, its salt kept", () => {
    expect(fill("LISINOPRII 10 MG TABLET").name).toBe("Lisinopril");
    expect(fill("METF0RMIN HCL 500 MG TAB").name).toBe("Metformin HCl");
    expect(fill("ATORVASTATlM 20 MG TABLET").name).toBe("Atorvastatin");
    // Too far, or too short to tell: what was read is shown.
    expect(fill("LISXXOPRXX 10 MG TABLET")).toMatchObject({ nameRead: "LISXXOPRXX" });
    expect(fill("ASPIRN 81 MG TABLET").name).toBe("Aspirin");
    expect(fill("ASPN 81 MG TABLET").name).toBeUndefined();
  });

  it("never takes what the pill looks like for its name", () => {
    const values = fill("TABLET Imprinted with L 10 MG", "ROUND WHITE 5 MG", "QTY: 30");
    expect(values.name).toBeUndefined();
    expect(values.nameRead).toBeUndefined();
  });

  it("reads a prescriber and a pharmacy a narrow label wrapped over two rows", () => {
    expect(fill("Prescriber: DR. R.", "PLACEHOLDER", "QTY: 30").prescriberName).toBe("DR. R. PLACEHOLDER");
    expect(fill("PRESCRIBED BY:", "LANE EXAMPLESON, MD").prescriberName).toBe("LANE EXAMPLESON, MD");
    expect(fill("MAPLE EXAMPLE", "PHARMACY", "QTY: 30").pharmacyName).toBe("MAPLE EXAMPLE PHARMACY");
    expect(fill("Birch Pretend", "Drugs 555-0167").pharmacyName).toBe("Birch Pretend Drugs");
  });

  it("never joins a prescriber or a pharmacy with a row that only comes next: another column's, or other print", () => {
    const at = (text: string, x: number, y: number, height = 14): ScanLine => ({
      text,
      box: { x, y, width: 8 * text.length, height },
    });
    // Small print under another column, the patient's row under the first column, a word beside it on its own row.
    expect(
      fill(at("Refills: 4", 0, 100), at("Dr. Sam Pretend", 300, 100), at("KEEP COLD ALWAYS", 0, 118, 9))
        .prescriberName,
    ).toBe("Dr. Sam Pretend");
    expect(
      fill(at("Rx 4420917", 0, 100), at("Dr. E. Madeup", 300, 100), at("Mrs. Ann Example", 0, 118))
        .prescriberName,
    ).toBe("Dr. E. Madeup");
    expect(
      fill(at("Prescriber: Lee Sample, FNP", 0, 100), at("Written", 300, 100), at("QTY: 30", 0, 118))
        .prescriberName,
    ).toBe("Lee Sample, FNP");
    // A strip down the side prints the pharmacy over two rows, the patient's name beside the first.
    expect(
      fill(at("LOWLAND", 0, 0), at("MADEUP, ANN", 160, 0), at("PHARMACY", 0, 18), at("Rx# 58-20931", 160, 18))
        .pharmacyName,
    ).toBe("LOWLAND PHARMACY");
    // A row that does go on under itself still does.
    expect(
      fill(at("Prescriber: DR. R.", 0, 100), at("QTY: 30", 300, 100), at("PLACEHOLDER", 0, 118))
        .prescriberName,
    ).toBe("DR. R. PLACEHOLDER");
  });

  it("never keeps a heading's word as part of a prescriber's name", () => {
    expect(fill("PRSCBR: A. PRETEND, MD").prescriberName).toBe("A. PRETEND, MD");
    expect(fill("MD: C. MADEUP", "QTY: 30").prescriberName).toBe("C. MADEUP");
    expect(fill("Kara Sample, APRN", "QTY: 30").prescriberName).toBe("Kara Sample, APRN");
  });

  // labels2 (2026-12-24): a table of headings over their values put a number in the wrong field, or in none.
  it("takes the value of a heading alone on its row from the row under it in its column, by its shape", () => {
    const at = (text: string, x: number, y: number, height = 12): ScanLine => ({
      text,
      box: { x, y, width: 7 * text.length, height },
    });
    const table = [
      at("LISINOPRIL 10 MG TABLET", 0, 0, 14),
      at("RX NUMBER", 0, 40, 9),
      at("FILLED", 180, 40, 9),
      at("QTY", 340, 40, 9),
      at("REFILLS", 460, 40, 9),
      at("0318-662045", 0, 56),
      at("01/13/2026", 180, 56),
      at("90", 340, 56),
      at("3", 460, 56),
    ];
    expect(fill(...table)).toMatchObject({ rxNumber: "0318-662045", quantity: "90", refillsLeft: "3" });
    // Read in another order, as a turning bottle gives them, each value is still its own heading's.
    expect(fill(...[...table].reverse())).toMatchObject({
      rxNumber: "0318-662045",
      quantity: "90",
      refillsLeft: "3",
    });
    // A rail down the right: each heading over its value, a count with its unit.
    const rail = fill(
      at("TAKE ONE TABLET BY MOUTH", 0, 0, 14),
      at("QTY", 460, 0, 9),
      at("TWICE DAILY WITH FOOD AS", 0, 18, 14),
      at("60 ML", 460, 18),
      at("NEEDED FOR PAIN", 0, 36, 14),
      at("REFILLS", 460, 36, 9),
      at("LISINOPRIL 10 MG TABLET", 0, 54, 14),
      at("1", 460, 54),
    );
    expect(rail).toMatchObject({
      quantity: "60",
      refillsLeft: "1",
      directions: "TAKE ONE TABLET BY MOUTH TWICE DAILY WITH FOOD AS NEEDED FOR PAIN",
    });
  });

  it("gives a value under two headings to the one right over it, and followed live to neither", () => {
    const at = (text: string, x: number, y: number, height = 12): ScanLine => ({
      text,
      box: { x, y, width: 7 * text.length, height },
    });
    // A heading that stands a little off the next column's value, its own value unread.
    const read = fill(
      at("LISINOPRIL 10 MG TABLET", 0, 0, 14),
      at("FILLED", 160, 40, 9),
      at("QUANTITY", 340, 40, 9),
      at("REFILL", 322, 40, 9),
      at("01/13/2026", 160, 56),
      at("30", 340, 56),
    );
    expect(read.quantity).toBe("30");
    expect(read.refillsLeft).toBeUndefined();
    // Followed live, no row's place says which heading it is under: neither takes it (the one that read it while
    // it stood alone over it has it already, and keeps it).
    const live = fill(
      ...[
        at("FILLED", 160, 40, 9),
        at("QUANTITY", 313, 40, 9),
        at("REFILLS", 340, 40, 9),
        at("30", 340, 56),
      ].map((line) => ({ ...line, held: 800 })),
    );
    expect(live.refillsLeft).toBeUndefined();
    expect(live.quantity).toBeUndefined();
    expect(
      fill(...[at("QUANTITY", 340, 40, 9), at("30", 340, 56)].map((line) => ({ ...line, held: 800 })))
        .quantity,
    ).toBe("30");
  });

  // labels2 (2026-12-24): directions lost their last row, or their second sentence.
  describe("directions that go on under a row that cannot end them", () => {
    const at = (text: string, y: number, x = 0, height = 14): ScanLine => ({
      text,
      box: { x, y, width: 8 * text.length, height },
    });
    const read = (...lines: ScanLine[]) => target({}, true).read({ lines, barcodes: [] });

    it("asks about them only where the row under opens on a word read wrong (B-3751)", () => {
      const rows = (head: string) =>
        read(at("TAKE 1 TABLET BY MOUTH AS NEEDED FOR", 0), at(head, 20), at("EXAMPLOL 10 MG TABLET", 70));
      // A whole word the list doesn't hold is the label's own, a letter from a counting word or not.
      for (const head of ["MIGRAINE", "TOE PAIN", "DOG BITES"]) {
        expect(rows(head).values.directions, head).toBe(`TAKE 1 TABLET BY MOUTH AS NEEDED FOR ${head}`);
        expect(rows(head).doubt ?? [], head).not.toContain("directions");
      }
      for (const head of ["MORNIMG SICKNESS", "WICE DAILY"])
        expect(rows(head).doubt ?? [], head).toContain("directions");
    });

    it("takes the row under a row that ends in a word needing more, whatever its words", () => {
      const reason = read(
        at("TAKE 1 TABLET BY MOUTH 3 TIMES A", 0),
        at("DAY AS NEEDED FOR", 20),
        at("WOBBLY KNEES", 40),
        at("EXAMPLOL 10 MG TABLET", 70),
      );
      expect(reason.values.directions).toBe(
        "TAKE 1 TABLET BY MOUTH 3 TIMES A DAY AS NEEDED FOR WOBBLY KNEES",
      );
      // Whole words the list doesn't hold are the label's own: what it is for is said in any (B-3721).
      expect(reason.doubt ?? []).not.toContain("directions");
      expect(
        read(at("Apply 1 patch to skin every", 0), at("24 hours. Rotate sites.", 20), at("QTY: 28", 50))
          .values.directions,
      ).toBe("Apply 1 patch to skin every 24 hours. Rotate sites.");
      // A reason begun in words that are no plain ones goes on too.
      expect(
        read(
          at("SPRAY ONCE INTO ONE NOSTRIL FOR SUSPECTED", 0),
          at("WOBBLE OVERLOAD. CALL 911.", 20),
          at("QTY: 2", 50),
        ).values.directions,
      ).toBe("SPRAY ONCE INTO ONE NOSTRIL FOR SUSPECTED WOBBLE OVERLOAD. CALL 911.");
    });

    it("never takes another field's row, small print, or a row under directions that read whole", () => {
      expect(
        read(at("TAKE 1 TABLET DAILY FOR", 0), at("QTY: 30", 20), at("EXAMPLOL 10 MG TABLET", 50)).values
          .directions,
      ).toBe("TAKE 1 TABLET DAILY FOR");
      expect(
        read(at("TAKE 1 TABLET DAILY FOR", 0), at("WOBBLY KNEES ZZ", 18, 0, 8), at("QTY: 30", 50)).values
          .directions,
      ).toBe("TAKE 1 TABLET DAILY FOR");
      // What a camera follows live (its rows say how long they were held) shows a neighbour's piece there for a
      // while: left as it was.
      const live = (text: string, y: number): ScanLine => ({ ...at(text, y), held: 800 });
      expect(
        read(live("TAKE 1 TABLET DAILY FOR", 0), live("WOBBLY KNEES", 20), live("QTY: 30", 50)).values
          .directions,
      ).toBe("TAKE 1 TABLET DAILY FOR");
      expect(
        read(at("TAKE 1 TABLET DAILY FOR", 0), at("Pres: Sam Madeup", 20), at("QTY: 30", 50)).values
          .directions,
      ).toBe("TAKE 1 TABLET DAILY FOR");
      const whole = read(at("TAKE 1 TABLET DAILY FOR PAIN", 0), at("WOBBLY KNEES", 20), at("QTY: 30", 50));
      expect(whole.values.directions).toBe("TAKE 1 TABLET DAILY FOR PAIN");
      expect(whole.doubt ?? []).not.toContain("directions");
    });

    it("keeps a second sentence that a row's last words begin", () => {
      const two = read(
        at("Take 1 tablet by mouth once daily. Do not", 0),
        at("crush or chew.", 20),
        at("Examplol 50 mg tablet", 50),
      );
      expect(two.values.directions).toBe("Take 1 tablet by mouth once daily. Do not crush or chew.");
      expect(two.doubt ?? []).not.toContain("directions");
      // With nothing of theirs under it, the row's "Do not" begins a warning and is left out, as before.
      expect(
        read(
          at("Take 1 tablet by mouth once daily. Do not", 0),
          at("drive until your doctor says so.", 20),
          at("QTY: 30", 50),
        ).values.directions,
      ).toBe("Take 1 tablet by mouth once daily.");
      // A warning's own row is still no part of them.
      expect(
        read(at("Take 1 tablet by mouth once daily.", 0), at("Do not drive.", 20), at("QTY: 30", 50)).values
          .directions,
      ).toBe("Take 1 tablet by mouth once daily.");
    });
  });

  // labels3 (2026-12-24): the three kinds small enough for the morning's try.
  it("reads a prescription's number with letters before it, or short with a hyphen, only beside its heading", () => {
    const drug = "LISINOPRIL 10 MG TABLET";
    expect(fill("Rx: QP-7735102", drug).rxNumber).toBe("QP-7735102");
    expect(fill("PRESCRIPTION NUMBER: NB-204-9917", drug).rxNumber).toBe("NB-204-9917");
    expect(fill("RX# LS-55180", drug).rxNumber).toBe("LS-55180");
    // A number in a local phone's shape is the prescription's right after the heading that starts its row (B-3721).
    expect(fill("Rx: 660-1842", drug).rxNumber).toBe("660-1842");
    expect(
      target({}, true).read({ lines: linesOf("Rx: 660-1842", drug), barcodes: [] }).doubt ?? [],
    ).not.toContain("rxNumber");
    // Under the heading alone on its row, when it says "number"; never under a shop's name.
    const under = (head: string, x = 400) =>
      target({}, true).read({
        lines: [
          { text: "PATIENT NAME", box: { x: 0, y: 0, width: 100, height: 9 } },
          { text: head, box: { x, y: 0, width: 130, height: 9 } },
          { text: "Madeup, Ann", box: { x: 0, y: 16, width: 110, height: 14 } },
          { text: "660-1842", box: { x, y: 16, width: 80, height: 14 } },
          { text: drug, box: { x: 0, y: 60, width: 230, height: 14 } },
        ],
        barcodes: [],
      });
    expect(under("PRESCRIPTION NO.").values.rxNumber).toBe("660-1842");
    expect(under("PRESCRIPTION NO.").doubt ?? []).not.toContain("rxNumber");
    expect(under("PRETEND MARKET RX").values.rxNumber).toBeUndefined();
    expect(under("PHONE").values.rxNumber).toBeUndefined();
    // Never a shop's phone after its name, nor such a number with no heading, nor a refill line's words.
    expect(fill("PRETEND RX 555-0117", drug).rxNumber).toBeUndefined();
    expect(fill("QP-7735102", drug).rxNumber).toBeUndefined();
    expect(fill("660-1842", drug).rxNumber).toBeUndefined();
    expect(fill("RX NO REFILLS", drug).rxNumber).toBeUndefined();
  });

  it("reads a powder that is inhaled as an inhaler", () => {
    expect(fill("EXAMPLOL 62.5-25 MCG INHALATION POWDER").form).toBe("inhaler");
    expect(fill("EXAMPLOL 17 G POWDER").form).toBe("powder");
  });

  it("never calls a spray a liquid for the word beside it", () => {
    expect(fill("EXAMPLOL 50 MCG NASAL SPRAY SUSPENSION").form).not.toBe("liquid");
  });

  it("keeps both rows of a hospital's own pharmacy, and asks of such a row with no house over it", () => {
    const at = (text: string, x: number, y: number, height = 14): ScanLine => ({
      text,
      box: { x, y, width: 8 * text.length, height },
    });
    const read = (...lines: ScanLine[]) => target({}, true).read({ lines, barcodes: [] });
    const house = read(
      at("ST. PRETEND MEDICAL CENTER", 0, 0),
      at("MRN 00482-117", 400, 0, 9),
      at("OUTPATIENT PHARMACY", 0, 18),
      at("LISINOPRIL 10 MG TABLET", 0, 60),
    );
    expect(house.values.pharmacyName).toBe("ST. PRETEND MEDICAL CENTER OUTPATIENT PHARMACY");
    expect(house.doubt ?? []).not.toContain("pharmacyName");
    // A person's row over it is no part of it, and the row alone names no pharmacy: it asks.
    const alone = read(
      at("MADEUP, ANN", 0, 0),
      at("OUTPATIENT PHARMACY", 0, 18),
      at("LISINOPRIL 10 MG TABLET", 0, 60),
    );
    expect(alone.values.pharmacyName).toBe("OUTPATIENT PHARMACY");
    expect(alone.doubt).toContain("pharmacyName");
    // A pharmacy with a name of its own is as sure as ever.
    const named = read(at("MAPLE EXAMPLE PHARMACY", 0, 0), at("LISINOPRIL 10 MG TABLET", 0, 60));
    expect(named.doubt ?? []).not.toContain("pharmacyName");
  });

  it("knows more of a label's own words (labels2)", () => {
    expect(
      fill("UNWRAP AND INSERT 1 SUPPOSITORY", "RECTALLY EVERY 6 HOURS AS NEEDED", "QTY: 12"),
    ).toMatchObject({
      directions: "UNWRAP AND INSERT 1 SUPPOSITORY RECTALLY EVERY 6 HOURS AS NEEDED",
      form: "other",
    });
    expect(fill("DR: Ines Sample", "QTY: 30").prescriberName).toBe("Ines Sample");
    expect(fill("Ordered by: Dr. Kwame Madeup", "QTY: 30").prescriberName).toBe("Dr. Kwame Madeup");
    expect(fill("M. PRETEND, PMHNP", "QTY: 30").prescriberName).toBe("M. PRETEND, PMHNP");
    expect(fill("NO: 15093", "LISINOPRIL 10 MG TABLET").rxNumber).toBe("15093");
    expect(fill("Rx 9426", "LISINOPRIL 10 MG TABLET").rxNumber).toBe("9426");
    expect(fill("QTY 28", "RF 1")).toMatchObject({ quantity: "28", refillsLeft: "1" });
    expect(fill("Amount: 45 g", "LISINOPRIL 10 MG TABLET").quantity).toBe("45");
    expect(fill("#9      2 refills      8-18-26")).toMatchObject({ quantity: "9", refillsLeft: "2" });
    expect(fill("PRETENDER'S DRUG STORE", "QTY: 30").pharmacyName).toBe("PRETENDER'S DRUG STORE");
    expect(fill("NYSTATIN 100,000 UNITS/G POWDER").strength).toBe("100,000 units/g");
    expect(fill("NITROGLYCERIN 0.4 MG/HR PATCH").strength).toBe("0.4 mg/hr");
  });

  it("fills a date no word names, and always asks about it; one named as another, or an old one, never", () => {
    const filledOn = (...rows: string[]) => {
      const { values, doubt } = target({}, true).read({
        lines: linesOf("LISINOPRIL 10 MG TABLET", ...rows),
        barcodes: [],
      });
      return [values.lastFilledOn, !!doubt?.includes("lastFilledOn")];
    };
    expect(filledOn("01/13/2026")).toEqual(["01/13/2026", true]);
    expect(filledOn("01/13/2026", "11/02/2025")).toEqual(["01/13/2026", true]);
    expect(filledOn("01/13/2026", "DISCARD AFTER 12/13/2026")).toEqual(["01/13/2026", true]);
    expect(filledOn("DATE FILLED 01/13/2026", "DISCARD AFTER 02/13/2026")).toEqual(["01/13/2026", false]);
    for (const rows of [
      ["DOB", "03/04/1950"],
      ["DATE OF BIRTH", "03/04/1950"],
      ["BIRTHDATE: 03/04/1950"],
      ["D.O.B. 03/04/1950"],
      ["SAMPLEWOOD, AVERY 03/04/1950"],
      ["DISCARD AFTER", "01/12/2026"],
      ["USE BY", "01/12/2026"],
      ["EXP", "01/12/2026"],
      ["DATE WRITTEN", "01/12/2026"],
      ["ORIG DATE", "01/12/2026"],
      ["VENCE", "01/12/2026"],
      ["EXPIRY 01/12/2026"],
      ["BUD: 01/12/2026"],
      ["MFG DATE 01/12/2026"],
      ["DATE ORDERED: 01/12/2026"],
      ["DATE PRESCRIBED: 01/12/2026"],
      ["Vencimiento: 01/12/2026"],
      ["FECHA DE EXPIRACIÓN: 01/12/2026"],
      ["FECHA DE EMISION", "01/12/2026"],
      ["FECHA DE RECETA: 01/12/2026"],
      ["DATE ISSUED 01/12/2026"],
      ["PRESCRIPTION DATE: 01/12/2026"],
      ["RX DATE: 01/12/2026"],
      ["FIRST FILL: 01/12/2026"],
      ["PRIMER DESPACHO: 01/12/2026"],
      ["FECHA DE DESCARTE: 01/12/2026"],
    ])
      expect(filledOn(...rows), rows.join(" / ")).toEqual([undefined, false]);
    expect(filledOn("PREV FILL: 11/02/2025", "DATE FILLED: 01/12/2026")).toEqual(["01/12/2026", false]);
    // Named by every word before it: one that names another date makes it that, whatever fill's word it has.
    for (const label of [
      "DISCARD 1 YEAR AFTER DATE FILLED:",
      "EXP 1 YR AFTER FILL",
      "DISCARD 6 MONTHS AFTER DISPENSED",
      "REFILL 30 DAYS AFTER FILL DATE",
      "VENCE 1 ANO DESPUES DE LA FECHA DE SURTIDO",
      "REFILLS: 2 NEXT FILL:",
      "QTY: 30 PRIOR FILL",
      "RX 6104427 INITIAL FILL",
      "MFR EXAMPLOR EARLIEST FILL",
      "REFILL DATE:",
    ]) {
      expect(filledOn(`${label} 11/01/2026`), label).toEqual([undefined, false]);
      expect(filledOn(label, "11/01/2026"), label).toEqual([undefined, false]);
      expect(filledOn(`${label} 11/01/2026`, "DATE FILLED: 10/13/2026"), label).toEqual([
        "10/13/2026",
        false,
      ]);
      expect(filledOn("DATE FILLED: 10/13/2026", `${label} 11/01/2026`), label).toEqual([
        "10/13/2026",
        false,
      ]);
    }
    // One letter of it misread: shown, and asked about. So is one with a word nobody knows; never sure.
    for (const label of [
      "DAQE FILLED",
      "DATE FILXED:",
      "FILLQD",
      "FECHA DE SURTIOO",
      "DAQE FILXED",
      "ZZQ FILLED",
    ])
      expect(filledOn(`${label} 01/13/2026`), label).toEqual(["01/13/2026", true]);
    for (const label of ["PAST FILL", "NEXT DAQE FILLED", "REFILL"])
      expect(filledOn(`${label} 01/13/2026`), label).toEqual([undefined, false]);
    // A guess with a fill's word goes before one without.
    expect(filledOn("ZZQ 01/14/2026", "DAQE FILLED 01/13/2026")).toEqual(["01/13/2026", true]);
    expect(filledOn("DAQE FILLED 01/13/2026 DISCARD AFTER 01/14/2027")).toEqual(["01/13/2026", true]);
    // Each date by its own label: a fill date still to come lends none to the one before it.
    expect(filledOn("EXP: 12/04/2026 FILLED: 12/24/2026")).toEqual([undefined, false]);
    // Another field said whole before it, its value too, is no word of the date's.
    for (const row of [
      "MFR EXAMPLOR FILLED 01/12/2026",
      "MADE IN SAMPLELAND DATE FILLED 01/12/2026",
      "PRESCRIPTION DATE FILLED: 01/12/2026",
      "PRESCRIPTION FILL DATE: 01/12/2026",
      "REFILLS: 2 LAST FILLED: 01/12/2026",
    ])
      expect(filledOn(row), row).toEqual(["01/12/2026", false]);
    expect(filledOn("RECETA: 6104427 FECHA: 01/13/2026")).toEqual(["01/13/2026", false]);
    expect(filledOn("RX# DATE FILLED REFILLS", "6104427 01/12/2026 2")).toEqual(["01/12/2026", false]);
    expect(filledOn("MFR: EXAMPLOR", "01/12/2026")).toEqual(["01/12/2026", true]);
    // An earlier fill, or a day counted from one, is not this one.
    expect(filledOn("PREV RX FILLED 11/02/2025", "DATE FILLED: 01/12/2026")).toEqual(["01/12/2026", false]);
    expect(filledOn("DISCARD 1 YEAR FROM DATE FILLED", "12/12/2026")).toEqual([undefined, false]);
    // Two headings read as one row, over their dates: the last word names no first date.
    expect(filledOn("DATE OF BIRTH PATIENT DATE FILLED", "03/04/2025 01/12/2026")).toEqual([
      undefined,
      false,
    ]);
    expect(filledOn("DATE WRITTEN DATE FILLED", "01/10/2026", "01/12/2026")).toEqual(["01/12/2026", true]);
  });

  it("names each date of a table by the heading over it", () => {
    const at = (text: string, x: number, y: number): ScanLine => ({
      text,
      box: { x, y, width: 7 * text.length, height: 12 },
    });
    for (const [other, date] of [
      ["DISCARD AFTER", "01/11/2026"],
      ["DATE WRITTEN", "11/20/2025"],
      ["DOB", "03/04/1950"],
    ] as const)
      for (const [left, right] of [
        [0, 150],
        [150, 0],
      ] as const) {
        const { values, doubt } = target({}, true).read({
          lines: [
            at("LISINOPRIL 10 MG TABLET", 0, 0),
            at(left ? "DATE FILLED" : other, 0, 40),
            at(left ? other : "DATE FILLED", 150, 40),
            at(left ? "12/04/2025" : date, 0, 56),
            at(left ? date : "12/04/2025", 150, 56),
          ],
          barcodes: [],
        });
        expect(values.lastFilledOn, `${other} ${left} ${right}`).toBe("12/04/2025");
        expect(doubt ?? []).not.toContain("lastFilledOn");
      }
  });

  it("names a date by the heading on its own line, whatever stands over it", () => {
    const at = (text: string, x: number, y: number): ScanLine => ({
      text,
      box: { x, y, width: 7 * text.length, height: 12 },
    });
    for (const over of ["NO REFILLS", "MFR EXAMPLOR", "DOB", "QTY: 30", "DISCARD AFTER 12/12/2026"]) {
      const { values, doubt } = target({}, true).read({
        lines: [
          at("LISINOPRIL 10 MG TABLET", 0, 0),
          at(over, 150, 40),
          at("DATE FILLED:", 0, 56),
          at("12/04/2025", 150, 56),
        ],
        barcodes: [],
      });
      expect([values.lastFilledOn, doubt?.includes("lastFilledOn") ?? false], over).toEqual([
        "12/04/2025",
        false,
      ]);
    }
    // Another field's words on its left don't hide the fill date's heading over it.
    for (const beside of ["NO REFILLS", "DOB", "REFILLS: 2", "MFR EXAMPLOR"]) {
      const { values, doubt } = target({}, true).read({
        lines: [
          at("LISINOPRIL 10 MG TABLET", 0, 0),
          at("DATE FILLED", 150, 40),
          at(beside, 0, 56),
          at("12/04/2025", 150, 56),
        ],
        barcodes: [],
      });
      expect([values.lastFilledOn, doubt?.includes("lastFilledOn") ?? false], beside).toEqual([
        "12/04/2025",
        false,
      ]);
    }
    // Another date's heading counts without its colon too, where no fill date's stands over the date.
    expect(
      target({}, true).read({
        lines: [
          at("LISINOPRIL 10 MG TABLET", 0, 0),
          at("QTY: 30", 150, 40),
          at("DISCARD AFTER", 0, 56),
          at("12/04/2025", 150, 56),
        ],
        barcodes: [],
      }).values.lastFilledOn,
    ).toBeUndefined();
  });

  it("takes each count by its own label, on either side of it", () => {
    const counts = (...rows: string[]) => {
      const { values, doubt } = target({}, true).read({
        lines: linesOf("LISINOPRIL 10 MG TABLET", ...rows),
        barcodes: [],
      });
      const said = (key: "refillsLeft" | "quantity") =>
        `${values[key] ?? "-"}${doubt?.includes(key) ? "?" : ""}`;
      return [said("refillsLeft"), said("quantity")];
    };
    for (const [row, refills, quantity] of [
      ["NO REFILLS QTY: 30", "0", "30"],
      ["0 REFILLS QTY: 30", "0", "30"],
      ["2 REFILLS QTY: 30", "2", "30"],
      ["1 REFILL QTY: 90", "1", "90"],
      ["REFILLS: NO QTY: 30", "0", "30"],
      ["REFILLS: O QTY: 30", "0", "30"],
      ["REFILLS: 2 QTY: 30", "2", "30"],
      ["QTY: 30 REFILLS: 2", "2", "30"],
      ["QTY: 30 2 REFILLS", "2", "30"],
      ["QTY: 30 NO REFILLS", "0", "30"],
      ["REFILLS: QTY: 30", "-", "30"],
      ["QTY: 30 REFILLS", "-", "30"],
      ["30 REFILLS: 2", "2", "-"],
      ["NO REFILLS 30 TABLETS", "0", "-"],
      ["2 REFILLS 30 TABLETS", "2", "-"],
      ["REFILLS CALL 24 HOURS A DAY", "-", "-"],
      ["ORDER REFILLS 5 DAYS BEFORE YOU RUN OUT", "-", "-"],
      // A zero read as the letter O, another letter in a number, a number in two parts: each asks.
      ["QTY: 3O", "-", "30?"],
      ["QTY 1OO", "-", "100?"],
      ["QTY: 3B", "-", "3?"],
      ["QTY: 3 0", "-", "3?"],
      ["REFILLS: 1O", "10?", "-"],
      ["QTY: 30EA", "-", "30"],
      ["QTY: 30TABS", "-", "30"],
      ["QTY: 60ML", "-", "60"],
      // What is left, beside what was allowed.
      ["REFILLS: 5 REMAINING: 2", "2?", "-"],
      ["REFILLS REMAINING: 2", "2", "-"],
      ["NO REFILLS LEFT: 3", "0?", "-"],
      ["REFILLS: 2 PILLS LEFT: 9", "9?", "-"],
      ["REFILLS 5 / 2 LEFT", "2?", "-"],
      ["REFILLS: 5 LEFT:", "5?", "-"],
      ["RESURTIDOS: 5 RESTANTES: 2", "2?", "-"],
      ["QTY 30 REFILLS 5 LEFT", "5", "30"],
      // The days supply, a number of its own, on either side of the refills'.
      ["REFILLS: 3 DAYS SUPPLY: 7", "3", "-"],
      ["QTY: 21 REFILLS: 0 DAYS SUPPLY: 7", "0", "21"],
      ["QTY 21 REFILLS 3 DAYS SUPPLY 7", "3", "21"],
      ["REFILLS 2 DAYS 7 QTY 14", "2", "14"],
      ["REFILLS: 2 TABS: 10", "2", "-"],
      ["CANTIDAD: 21 RESURTIDOS: 1 DIAS: 7", "1", "21"],
      ["2 REFILLS DAYS SUPPLY: 7", "2", "-"],
      ["REFILLS AUTHORIZED: 2 DAYS SUPPLY: 7", "2?", "-"],
      ["REFILLS - 2 DAYS SUPPLY: 7", "2", "-"],
      ["RESURTIDOS: 3 DIAS DE SUMINISTRO: 7", "3", "-"],
      ["2 REFILLS: 7 DAYS SUPPLY", "2", "-"],
      ["REFILLS 7 DAYS SUPPLY", "-", "-"],
      ["RX# 6104427 REFILLS: 2 DAYS SUPPLY: 7", "2", "-"],
      ["RX 6104427 REFILLS 3 DAYS SUPPLY 7", "3", "-"],
      ["RECETA 6104427 RESURTIDOS: 2 DIAS: 7", "2", "-"],
      ["STORE 12 REFILLS: 3 DAYS SUPPLY: 10", "3", "-"],
      ["REFILLS: 2 DAYS SUPPLY: 100", "2", "-"],
      ["REFILLS: 2 DAYS SUPPLY:", "2", "-"],
      ["REFILLS REMAINING ON THIS RX: 3 DAYS SUPPLY: 10", "3", "-"],
      ["2 REFILLS 7 DAYS SUPPLY 14 TABLETS", "2", "-"],
      ["REFILL EVERY 7 DAYS 2 REFILLS", "2", "-"],
      ["REFILLS 7 DAYS SUPPLY (555) 555-0142", "-", "-"],
      ["REFILLS OPEN 7 DAYS 9 AM TO 5 PM", "-", "-"],
      ["REFILLS: 2 DAYS SUPP: 7", "2", "-"],
      ["REFILLS; 2 DAYS SUPPIY: 7", "2", "-"],
      ["REPETICIONES: 2 DIAS SUPLIDOS: 7", "2", "-"],
      ["REFILLS: 2 DAY'S SUPPLY: 7", "2", "-"],
      ["REFILLS, 3 DAYS SUPPLY 10", "3", "-"],
      ["REFILLS 7 DAYS SUPPLY JAN 12, 2026", "-", "-"],
      ["2 REFILLS DS: 7", "2", "-"],
      ["DS 7 REFILLS", "-", "-"],
      // A number past another one, which the refills' word may not name: each asks.
      ["REFILLS: 2 DAY SVPPLY 7", "7?", "-"],
      ["REFILLS: 2 DAYS LEFT: 7", "2", "-"],
      ["2 REFILLS CALL 555-0142 DAYS LEFT: 7", "2", "-"],
      ["REFILLS: 2 DAY SVPPLY 7 REFILL BY 03/04/2027", "7?", "-"],
      ["COPAY 5 REFILLS: 2 UNIT 5", "5?", "-"],
      ["REFILLS OPEN 7 DAYS 8AM-9PM", "9?", "-"],
      ["REFILLS NEED 2 DAYS NOTICE CALL 9 TO 5", "9?", "-"],
      ["REFILLS 7 DAYS SUPPLY 1 800 555 0142", "1?", "-"],
      ["REFILL EVERY 28 DAYS. 5 REFILLS", "5", "-"],
      ["2 OF 5 REFILLS", "2?", "-"],
      ["QTY: 6O.0", "-", "60.0?"],
      ["QTY: 3O.5 ML", "-", "30.5?"],
      ["QTY: 3.5O7 ML", "-", "3.507?"],
      ["QTY: 3.5 OZ", "-", "3.5"],
      ["30 DS 3 REFILLS", "3", "-"],
      ["2 REFILLS: 7 TABLETS", "2?", "-"],
      ["REFILLS AUTH 2 UNIT 5 REFILL BY 03/04/2027", "5?", "-"],
      ["REFILL WHEN 7 PILLS REMAINING", "-", "-"],
      ["REFILLS: 2 QTY REMAINING: 14", "2", "-"],
      // What is left of what was allowed.
      ["REFILLS: 2 OF 5 REMAINING", "2", "-"],
      ["2 OF 5 REFILLS LEFT", "2", "-"],
      ["REFILLS: 5 REMAINING: 2 DAYS SUPPLY: 7", "2?", "-"],
      // It may be the refills' or the supply's.
      ["REFILLS: 2 DAYS SUPPLY QTY: 30", "2?", "30"],
      ["2 RESURTIDOS DIAS 10", "2", "-"],
      ["DAYS SUPPLY: 9 REFILLS", "-", "-"],
      ["DAYS SUPPLY 30 REFILLS", "-", "-"],
      ["30 DAYS SUPPLY 2 REFILLS", "2", "-"],
      // A zero read as the letter O, apart from its digit.
      ["QTY: 3 O REFILLS: 2", "2", "3?"],
      ["QTY: 3 O TABLETS", "-", "3?"],
      ["QTY: 30 O REFILLS", "0", "30"],
      ["QTY: 3OCT", "-", "3?"],
      ["CANTIDAD: 3OTABLETAS", "-", "3?"],
      ["QTY: 30OZ", "-", "30"],
      ["QTY: 30ODT", "-", "30"],
      ["QTY: 30 2 REFILLS", "2", "30"],
      ["NO REFILLS: 3", "0?", "-"],
      ["QTY: 1KIT", "-", "1"],
      ["QTY: 473MLS", "-", "473"],
      // A letter read for a number's first digit, and more refills than there are.
      ["REFILLS: l0", "0?", "-"],
      ["REFILLS: 3l", "3?", "-"],
      ["REFILLS: 30", "30?", "-"],
      ["REFILLS: 11", "11", "-"],
    ] as const)
      expect(counts(row), row).toEqual([refills, quantity]);
    // What is left beats a plain count, on rows of their own too, and asks beside it (B-4261).
    expect(counts("REFILLS AUTHORIZED: 5", "REFILLS REMAINING: 2")).toEqual(["2?", "-"]);
    expect(counts("REFILLS LEFT: 2", "REFILLS: 5")).toEqual(["2?", "-"]);
    expect(counts("REFILLS: 5", "NO REFILLS LEFT")[0]).toBe("0?");
    expect(counts("RESURTIDOS: 5", "QUEDAN 2 RESURTIDOS")[0]).toBe("2?");
    // What was allowed at first is never sure to be left, a cut word of it too.
    for (const row of ["REFILLS AUTHORIZED: 5", "THORIZED REFILLS: 5", "TOTAL REFILLS: 5", "ORIG REFILLS: 5"])
      expect(counts(row)[0], row).toBe("5?");
    expect(counts("RESURTIDOS AUTORIZADOS: 5")[0]).toBe("5?");
    expect(counts("REFILLS: 5", "REMAINING: 2")[0]).toMatch(/\?$/);
    expect(counts("REFILLS: 5", "REFILLS LEFT:")[0]).toBe("5?");
    expect(counts("REFILLS: 2", "REFILLS LEFT: 5")[0]).toBe("5?");
    expect(counts("REFILLS LEFT: 2", "REFILLS LEFT: 3")[0]).toMatch(/\?$/);
    // A sentence about running out counts none.
    expect(counts("REFILLS: 2", "CALL WHEN 1 REFILL IS LEFT")[0]).toMatch(/^2/);
    expect(counts("REFILLS: 2", "IF NO REFILLS LEFT CALL YOUR DOCTOR")[0]).toMatch(/^2/);
    expect(counts("REFILLS REMAINING", "2")[0]).toBe("2");
    // The quantity's "remaining" is not the refills'.
    expect(counts("REFILLS: 2", "REFILLS AUTHORIZED: 5 QTY REMAINING: 30")[0]).not.toBe("5");
    expect(counts("REFILLS: 2", "NO REFILLS")[0]).toMatch(/\?$/);
    expect(counts("REFILLS: 3", "REFILLS: 2")[0]).toMatch(/\?$/);
    expect(counts("REFILLS: 2", "2 REFILLS LEFT")).toEqual(["2", "-"]);
  });

  it("leaves no word of a refill's row in the directions over it", () => {
    for (const [row, refills, quantity] of [
      ["NO REFILLS", "0", undefined],
      ["NO REFILLS LEFT", "0", undefined],
      ["NO REFILLS QTY: 30", "0", "30"],
      ["2 REFILLS QTY: 30", "2", "30"],
      ["SIN REPETICIONES", "0", undefined],
    ] as const) {
      const under = target({}, true).read({
        lines: linesOf("LISINOPRIL 10 MG TABLET", "TAKE 1 TABLET BY MOUTH DAILY", row),
        barcodes: [],
      });
      expect(under.values, row).toMatchObject({
        directions: "TAKE 1 TABLET BY MOUTH DAILY",
        refillsLeft: refills,
      });
      expect(under.values.quantity, row).toBe(quantity);
    }
    expect(fill("TAKE 1 TABLET BY MOUTH DAILY. NO REFILLS", "QTY: 30").directions).toMatch(/DAILY\.?$/);
  });

  it("gives a number to no field its shape can't be", () => {
    const at = (text: string, x: number, y: number): ScanLine => ({
      text,
      box: { x, y, width: 7 * text.length, height: 12 },
    });
    // A shop named "... RX" with its phone beside it; a heading with another's value under it.
    expect(fill(at("SAMPLE HEALTH RX", 0, 0), at("1-855-555-0121", 400, 0)).rxNumber).toBeUndefined();
    expect(fill(at("REFILLS", 0, 0), at("8127354", 0, 16)).refillsLeft).toBeUndefined();
    expect(fill(at("QUANTITY", 0, 0), at("8127354", 0, 16)).quantity).toBeUndefined();
    expect(fill("QTY: 8127354").quantity).toBeUndefined();
  });

  it("knows the words a label says a shop, a count, a number and a form by", () => {
    expect(fill("MAPLE EXAMPLE DRUG", "QTY: 30").pharmacyName).toBe("MAPLE EXAMPLE DRUG");
    expect(fill("Birch Pretend Drug Co.", "QTY: 30").pharmacyName).toBe("Birch Pretend Drug Co");
    expect(fill("SAMPLEFIELD MARKET RX", "RX 4420917")).toMatchObject({
      pharmacyName: "SAMPLEFIELD MARKET RX",
      rxNumber: "4420917",
    });
    expect(fill("Pretend Street Chemists & Gifts").pharmacyName).toBe("Pretend Street Chemists & Gifts");
    // A shop that says it is a pharmacy is that one; a sentence, a heading or a medicine's row is none.
    expect(fill("MAPLE EXAMPLE PHARMACY", "GENERIC DRUG CO").pharmacyName).toBe("MAPLE EXAMPLE PHARMACY");
    expect(fill("Drug Facts", "DRUG: LISINOPRIL", "KEEP THIS DRUG AWAY").pharmacyName).toBeUndefined();
    expect(fill("RX ONLY", "LISINOPRIL DRUG").pharmacyName).toBeUndefined();

    // Such a shop is a guess, marked: a warning's row misread may say "drug" after a word too.
    const guessed = target({}, true).read({ lines: linesOf("MAPLE EXAMPLE DRUG", "QTY: 30"), barcodes: [] });
    expect(guessed.doubt).toContain("pharmacyName");
    // With its address or phone on the row under it, it is the label's shop (B-3721).
    for (const place of ["12 Sample St, Anytown, NC 27000", "Tel 555-0142"]) {
      const placed = target({}, true).read({
        lines: linesOf("MAPLE EXAMPLE DRUG", place, "QTY: 30"),
        barcodes: [],
      });
      expect(placed.values.pharmacyName).toBe("MAPLE EXAMPLE DRUG");
      expect(placed.doubt ?? [], place).not.toContain("pharmacyName");
    }
    const said = target({}, true).read({ lines: linesOf("MAPLE EXAMPLE PHARMACY", "QTY: 30"), barcodes: [] });
    expect(said.doubt ?? []).not.toContain("pharmacyName");

    expect(fill("LISINOPRIL 10 MG TABLET", "#30").quantity).toBe("30");
    expect(fill("Lisinopril 10 mg Tab   #45").quantity).toBe("45");
    // A shop's own number is no count.
    expect(fill("MAPLE EXAMPLE PHARMACY #227", "LISINOPRIL 10 MG TABLET").quantity).toBeUndefined();

    expect(fill("No. 44817", "LISINOPRIL 10 MG TABLET").rxNumber).toBe("44817");
    expect(fill("No 7719", "RX# 4420917").rxNumber).toBe("4420917");

    expect(fill("INSULIN EXAMPLE 100 UNITS/ML PEN").form).toBe("injection");
    // An ointment is no cream, and the app has no form for it, a spray or a powder yet.
    expect(fill("MUPIROCIN 2 % OINTMENT").form).toBe("ointment");
    expect(fill("FLUTICASONE 50 MCG NASAL SPRAY").form).toBe("spray");
    expect(fill("ESTRADIOL 0.05 MG/24 HR PATCH")).toMatchObject({ strength: "0.05 mg/24 hr", form: "patch" });
  });

  // Wholly made up, in the layout a turning bottle gives: directions in large print over three rows, small print
  // beside and between them, rows read twice, a time grid, the prescriber under a short word, a part fill's count.
  it("reads a turned bottle's scattered rows: large directions among small print, and its short words", () => {
    const at = (text: string, x: number, y: number, width: number, height: number): ScanLine => ({
      text,
      box: { x, y, width, height },
    });
    const values = fill(
      at("* Maple Example Pharmacy.", 40, 10, 200, 14),
      at("LISINOPRIL 10", 40, 40, 200, 20),
      at("MG TABLET", 40, 62, 150, 20),
      at("RY 6104427", 40, 90, 120, 12),
      at("QTY: 45/90", 40, 105, 80, 10),
      at("- Take with a meal", 300, 105, 90, 8),
      at("REFILL: 2 by 3/01/27", 40, 118, 120, 10),
      at("PRZCBR: R. Placeholder", 40, 131, 110, 8),
      at("PRSCBR: R. Placeholder", 41, 132, 110, 8),
      at("PRSCDR R Placeholder", 40, 131, 110, 8),
      at("Tske 1 tablet by", 40, 150, 180, 20),
      at("Take 1 tablet by", 40, 150, 180, 20),
      at("ake 1 tabl", 120, 152, 90, 16),
      at("and a full glass", 300, 152, 80, 8),
      at("FILLED 12/04/26", 40, 163, 90, 8),
      at("XG TABLET", 10, 164, 90, 16),
      at("NOON", 300, 166, 30, 8),
      at("mouth two times a", 40, 174, 200, 20),
      at("Shake well. Do", 300, 178, 70, 8),
      at("NOON", 40, 198, 60, 18),
      at("day", 150, 228, 30, 18),
      at("XO TABLET by mouth", 20, 270, 150, 18),
      at("This is a GREEN", 40, 300, 70, 8),
      at("inprinted with 5G on it", 40, 310, 90, 8),
    );
    expect(values).toMatchObject({
      name: "Lisinopril",
      strength: "10 mg",
      form: "tablet",
      directions: "Take 1 tablet by mouth two times a day",
      quantity: "45",
      refillsLeft: "2",
      rxNumber: "6104427",
      lastFilledOn: "12/04/26",
      prescriberName: "R. Placeholder",
      pharmacyName: "Maple Example Pharmacy",
    });
    expect(values.nameRead).toBeUndefined();
  });

  it("takes the name in the larger print over a brand noted in small print", () => {
    const at = (text: string, y: number, height: number): ScanLine => ({
      text,
      box: { x: 40, y, width: 200, height },
    });
    expect(fill(at("Common brand(s): Zestril", 10, 7), at("LISINOPRIL 10 MG TABLET", 40, 18)).name).toBe(
      "Lisinopril",
    );
    // Its name wrapped, a word of it read on both rows.
    expect(fill(at("METOPROLOL ER", 32, 12), at("ER 25 MG", 44, 11), at("Lopressor", 60, 5)).name).toBe(
      "Metoprolol ER",
    );
  });

  it("shows the name from a row the edge cut or read a letter off, before the row is read whole", () => {
    expect(fill("LISINOPR", "QTY: 30").name).toBe("Lisinopril");
    expect(fill("LISINOPRIC", "QTY: 30").name).toBe("Lisinopril");
    // The row read whole then stands, salt and release kept.
    expect(fill("METOPRO", "METOPROLOL SUCCINATE ER 25 MG TABLET").name).toBe("Metoprolol succinate ER");
    // Never from a sentence, nor from a piece too short to be one name.
    expect(fill("LISIN", "QTY: 30").name).toBeUndefined();
    expect(fill("Keep lisinop away from heat and light", "QTY: 30").name).toBeUndefined();
  });

  it("takes, of two readings of a row, the one a live scan saw longer, wherever each sits", () => {
    const seen = (text: string, held: number): ScanLine => ({ text, held });
    const values = fill(
      seen("LISINOPRIL 10 MG TABLET", 4000),
      seen("L 8 REFILLS", 300),
      seen("REFILL: 2 REFILLS", 5200),
      seen("RX 6104421", 400),
      seen("RX 6104427", 3600),
      seen("DATE FILLED 12/09/26", 500),
      seen("DATE FILLED 12/04/26", 4100),
      seen("QTY: 80", 200),
      seen("QTY: 30", 2900),
    );
    expect(values).toMatchObject({
      refillsLeft: "2",
      rxNumber: "6104427",
      lastFilledOn: "12/04/26",
      quantity: "30",
    });
  });

  // B-3485, each wholly made up, in the layouts real bottles gave.
  describe("directions on a turned bottle", () => {
    const at = (text: string, x: number, y: number, width: number, height: number): ScanLine => ({
      text,
      box: { x, y, width, height },
    });
    const reading = (...lines: ScanLine[]) => target({}, true).read({ lines, barcodes: [] });

    it("keeps a short last row, whose box is lower than the rows over it, past another field's rows between", () => {
      const { values, doubt } = reading(
        at("Take 1 tablet by", 90, 180, 130, 24),
        at("QTY: 30/90", 160, 195, 60, 10),
        at("mouth two times a", 92, 200, 140, 20),
        at("REFILL: 2 Refills", 170, 207, 70, 11),
        at("day", 100, 218, 28, 16),
        at("PRSCBR: R. Placeholder", 150, 228, 70, 10),
      );
      expect(values.directions).toBe("Take 1 tablet by mouth two times a day");
      expect(doubt).toBeUndefined();
    });

    it("fills a row cut at its start as read, with the row over it, and puts the directions in doubt", () => {
      const { values, doubt } = reading(
        at("Take 1 tablet by mouth", 134, 139, 112, 21),
        at("RX: 6104427", 178, 144, 61, 12),
        at("ghtly with food", 114, 158, 113, 15),
      );
      expect(values.directions).toBe("Take 1 tablet by mouth ghtly with food");
      expect(doubt).toEqual(["directions"]);
    });

    it("never takes the medicine's own row for directions when every row starts mid-word", () => {
      const { values, doubt } = reading(
        at("LISINOPRIL", 118, 219, 120, 16),
        at("10 MG TABLET", 99, 237, 70, 18),
        at("Imprinted with L 10", 136, 256, 91, 11),
        at("ave 1 tablet by", 84, 275, 132, 21),
        at("outh twice daily", 121, 295, 98, 20),
      );
      expect(values.directions).toBe("ave 1 tablet by outh twice daily");
      expect(doubt).toEqual(["directions"]);
      expect(values).toMatchObject({ name: "Lisinopril", strength: "10 mg", form: "tablet" });
      // A piece of the verb's row alone, over the medicine's.
      expect(
        reading(at("Take", 99, 215, 40, 18), at("10 MG TABLET", 99, 237, 70, 18)).values.directions,
      ).toBe("Take");
    });

    it("puts directions in doubt that end needing more, hold a cut word, or begin at their second step", () => {
      const doubtOf = (...texts: string[]) =>
        target({}, true).read({ lines: linesOf(...texts), barcodes: [] }).doubt;
      expect(doubtOf("TAKE 1 TABLET BY MOUTH TWO TIMES A", "QTY: 30")).toEqual(["directions"]);
      expect(doubtOf("TAKE 1 TABLET BY MOUT TWICE DAILY", "QTY: 30")).toEqual(["directions"]);
      expect(doubtOf("TAKE 2 CAPSULES BY MOUTH EVER", "HOURS AS NEEDED")).toEqual(["directions"]);
      expect(doubtOf("THEN TAKE 1 CAPSULE AT BEDTIME", "QTY: 30")).toEqual(["directions"]);
      expect(doubtOf("TAKE 1 TABLET BY MOUTH ONCE DAILY FOR BLOOD PRESSURE", "QTY: 30")).toBeUndefined();
      // A number lost with no word cut: "every N hours" without its N, "N times" without it.
      expect(doubtOf("TAKE 2 CAPSULES BY MOUTH EVERY", "HOURS AS NEEDED")).toEqual(["directions"]);
      expect(doubtOf("TAKE 2 CAPSULES BY MOUTH EVERY HOURS", "QTY: 30")).toEqual(["directions"]);
      expect(doubtOf("TAKE 1 TABLET BY MOUTH", "TIMES A DAY")).toEqual(["directions"]);
      expect(doubtOf("TAKE 1 TABLET BY MOUTH 3 TIMES A DAY", "QTY: 30")).toBeUndefined();
      expect(doubtOf("TAKE 1 TABLET BY MOUTH TWO TIMES A DAY", "QTY: 30")).toBeUndefined();
      expect(doubtOf("TAKE 1 TABLET BY MOUTH EVERY DAY", "QTY: 30")).toBeUndefined();
      expect(doubtOf("TAKE 1 TABLET BY MOUTH EVERY 6 HOURS", "QTY: 30")).toBeUndefined();
      // A last row too cut to read is left out, and what stands is then not whole.
      for (const cutRow of ["WICE DAILY", "TWICE DAI", "AILY"])
        expect(doubtOf("TAKE 1 TABLET BY MOUTH", cutRow), cutRow).toEqual(["directions"]);
      // Sure only when they read whole: a last row lost or cut anywhere, a number lost anywhere, a strange word.
      for (const cutRow of ["CE DAILY", "E DAILY", "TW", "TWICE DA", "EVERY BEDT", "T BEDTIME", "NOON"])
        expect(doubtOf("TAKE 1 TABLET BY MOUTH", cutRow, "QTY: 30"), cutRow).toEqual(["directions"]);
      for (const end of ["EVERY 12 HO", "3 TIMES A D", "IN THE MORN", "EVERY 4 TO HOURS", "EVERY TO 6 HOURS"])
        expect(doubtOf(`TAKE 1 TABLET BY MOUTH ${end}`, "QTY: 30"), end).toEqual(["directions"]);
      expect(doubtOf("TAKE 1 TABLET BY MOUTH HOURS AS NEEDED", "QTY: 30")).toEqual(["directions"]);
      expect(doubtOf("TAKE 1 TABLET TWICE DAILY FOR", "DAYS")).toEqual(["directions"]);
      expect(doubtOf("TAKE 1 TABLET TWICE DAILY FOR DAYS", "QTY: 30")).toEqual(["directions"]);
      // A counted form with no count, a range with one end, and ends that need more.
      for (const lost of [
        "TAKE TABLETS BY MOUTH TWICE DAILY",
        "TAKE TABLET BY MOUTH DAILY",
        "GIVE ML BY MOUTH TWICE DAILY",
        "TAKE 1 TABLET EVERY MORNING AND TABLETS AT BEDTIME",
        "TAKE TO 2 TABLETS BY MOUTH DAILY",
        "TAKE 1 TABLET BY MOUTH EVERY OTHER",
        "TAKE 2 TABLETS BY MOUTH DAILY FOR 3 DAYS THEN",
        "TAKE 1 TABLET EVERY 6 HOURS NO MORE THAN",
        "TAKE 1 TABLET BY MOUTH 3 TIMES",
        "TAKE 1 TABLET BY MOUTH TWICE",
      ])
        expect(doubtOf(lost, "QTY: 30"), lost).toEqual(["directions"]);
      expect(doubtOf("TAKE", "TABLETS BY MOUTH TWICE DAILY", "QTY: 30")).toEqual(["directions"]);
      // Any row under them that is no other field's went unread: the end is not sure.
      for (const under of ["A D", "A WE", "LY", "7 DA", "AND BED", "VENING", "WITH MEA", "EXCEPT SUNDA"])
        expect(doubtOf("TAKE 1 TABLET BY MOUTH TWICE DAILY", under, "QTY: 30"), under).toEqual([
          "directions",
        ]);
      // And whole ones stay sure.
      for (const whole of [
        "TAKE 1 TABLET BY MOUTH EVERY 4 TO 6 HOURS AS NEEDED FOR PAIN",
        "TAKE 1 TABLET BY MOUTH TWICE DAILY FOR 7 DAYS",
        "TAKE 1 CAPSULE BY MOUTH AT BEDTIME",
        "TAKE 1 TABLET BY MOUTH EVERY OTHER DAY",
        "TAKE 2 TABLETS BY MOUTH EVERY MORNING WITH FOOD",
        "TOME 1 TABLETA POR LA BOCA DOS VECES AL DIA",
        "TAKE 1 TABLET BY MOUTH EVERY MONDAY",
        "TAKE 1 TABLET BY MOUTH EVERY AM",
        "TAKE 1 TABLET BY MOUTH DAILY WITH PLENTY OF WATER",
        "APPLY TO AFFECTED AREA TWICE DAILY",
        "TAKE 1 TO 2 TABLETS BY MOUTH EVERY 6 HOURS AS NEEDED",
      ])
        expect(doubtOf(whole, "QTY: 30"), whole).toBeUndefined();
      const sized = (text: string, y: number, height: number) => ({
        text,
        box: { x: 40, y, width: 200, height },
      });
      const boxed = (...lines: ScanLine[]) => target({}, true).read({ lines, barcodes: [] });
      // A cut last row in lower print, and one the careful reading stops at after a row the best one passes over.
      expect(boxed(sized("TAKE 1 TABLET BY MOUTH", 100, 20), sized("WICE DAILY", 124, 13)).doubt).toEqual([
        "directions",
      ]);
      expect(
        boxed(
          sized("TAKE 1 TABLET BY MOUTH", 100, 20),
          sized("with a full glass of water", 124, 10),
          sized("WICE DAILY", 138, 20),
          sized("QTY: 30", 170, 20),
        ).doubt,
      ).toEqual(["directions"]);
      expect(
        boxed(
          sized("TAKE 1 TABLET EVERY MORNING", 100, 20),
          sized("with a full glass of water", 124, 10),
          sized("AND BED", 138, 20),
          sized("QTY: 30", 170, 20),
        ).doubt,
      ).toEqual(["directions"]);
      // A sticker's own "take" row lower down is no row of theirs: the row right under them is still looked at.
      for (const sticker of ["TAKE WITH FOOD", "Take with food or milk", "TAKE WITH PLENTY OF WATER"])
        for (const under of ["AND BED", "A WE", "7 DA", "LY"])
          expect(
            boxed(
              sized("LISINOPRIL 10 MG TABLET", 70, 20),
              sized("TAKE 1 TABLET BY MOUTH DAILY", 100, 20),
              sized(under, 126, 20),
              sized("QTY: 30", 160, 20),
              sized(sticker, 230, 12),
            ).doubt,
            `${under} over ${sticker}`,
          ).toEqual(["directions"]);
      expect(
        boxed(
          sized("LISINOPRIL 10 MG TABLET", 70, 20),
          sized("TAKE 1 TABLET BY MOUTH DAILY", 100, 20),
          sized("QTY: 30", 160, 20),
          sized("TAKE WITH FOOD", 230, 12),
        ).doubt,
      ).toBeUndefined();
      // The label printed twice: the row under the first print is still looked at.
      expect(
        boxed(
          sized("TAKE 1 TABLET BY MOUTH DAILY", 100, 20),
          sized("AND BED", 126, 20),
          sized("QTY: 30", 165, 20),
          sized("TAKE 1 TABLET BY MOUTH DAILY", 230, 12),
        ).doubt,
      ).toEqual(["directions"]);
      // A note the directions pass over, between them and a cut row, takes its own height of the way.
      for (const note of ["may cause drowsiness", "Rx only", "Keep out of reach"])
        expect(
          boxed(
            sized("TAKE 1 TABLET BY MOUTH DAILY", 100, 20),
            sized(note, 124, 10),
            sized("AND BED", 140, 20),
            sized("QTY: 30", 170, 20),
          ).doubt,
          note,
        ).toEqual(["directions"]);
      // A whole row of theirs left out, and another field's short row that is none of theirs.
      for (const under of ["X7 DAYS", "EXCEPT SUNDAYS"])
        expect(doubtOf("TAKE 1 TABLET BY MOUTH TWICE DAILY", under, "QTY: 30"), under).toEqual([
          "directions",
        ]);
      for (const other of ["REF: 2", "NO REF", "30 EA", "30 CT"])
        expect(
          boxed(
            sized("LISINOPRIL 10 MG TABLET", 70, 20),
            sized("TAKE 1 TABLET BY MOUTH DAILY", 100, 20),
            sized(other, 126, 20),
            sized("TAKE WITH FOOD", 230, 12),
          ).doubt,
          other,
        ).toBeUndefined();
      // A note in small print is their last row: the reach under it is by their own print, not the note's.
      for (const under of ["AND DINNE", "VENING", "WITH MEA"])
        for (const [note, cut] of [
          [130, 150],
          [124, 145],
          [126, 156],
        ] as const)
          expect(
            boxed(
              sized("TAKE 1 TABLET EVERY MORNING", 100, 20),
              sized("with a full glass of water", note, 10),
              sized(under, cut, 20),
              sized("QTY: 30", cut + 30, 20),
            ).doubt,
            `${under} at ${cut}`,
          ).toEqual(["directions"]);
      // No refills left is a count read, and a printed 0 is often read as the letter O.
      const refillsOf = (row: string) =>
        target({}, true).read({
          lines: linesOf("LISINOPRIL 10 MG TABLET", "TAKE 1 TABLET BY MOUTH DAILY", "QTY: 30", row),
          barcodes: [],
        }).values.refillsLeft;
      for (const none of [
        "Refills: 0",
        "Refills: O",
        "No refills",
        "REFILL: O Refills",
        "REFILL. O Refills",
        "O REFILLS",
        "REFILLS: O BEFORE 01/02/2027",
        "REFILLS LEFT: O",
        "REFILLS REMAINING: O",
      ])
        expect(refillsOf(none), none).toBe("0");
      for (const other of [
        "RESURTIDOS O REPETICIONES",
        "CALL DR O REFILLS",
        "REFILLS: ON FILE",
        "REFILLS: O. SAMPLE MD",
        "REFILLS: O'BRIEN PHARMACY",
        "REFILL O PREGUNTAS LLAME",
        "Refills - o llame a su farmacia",
      ])
        expect(refillsOf(other), other).toBeUndefined();
      // A count on the row wins over a letter O after the word.
      expect(refillsOf("QTY: 30 REFILLS: O")).toBe("0");
      expect(refillsOf("REFILLS O 3")).toBe("3");
      expect(refillsOf("2 REFILLS O MENOS")).toBe("2");
      expect(refillsOf("3 REFILLS O. SAMPLE MD")).toBe("3");
      expect(
        target({}, true).toDraft(
          target({}, true).read({ lines: linesOf("LISINOPRIL 10 MG", "Refills: O"), barcodes: [] }),
        ).refillsLeft,
      ).toBe(0);
      // An address's number is no strength, and one after a word that is no name is in doubt.
      const strengthOf = (...texts: string[]) => {
        const { values, doubt } = target({}, true).read({ lines: linesOf(...texts), barcodes: [] });
        return [values.strength, doubt?.includes("strength") ?? false];
      };
      expect(strengthOf("LISINOPRIL", "Anytown NC 27g", "QTY: 30")).toEqual([undefined, false]);
      expect(strengthOf("LISINOPRIL", "14 Maple St Anytown 27 g", "QTY: 30")).toEqual([undefined, false]);
      expect(strengthOf("LISINOPRIL", "Anytown 27 g", "QTY: 30")).toEqual(["27 g", true]);
      expect(strengthOf("LISINOPRIL 10 MG", "Anytown 27 g", "QTY: 30")).toEqual(["10 mg", false]);
      expect(strengthOf("VITAMIN D3", "Vitamin D 25 mcg (1000 IU)", "QTY: 30")).toEqual(["25 mcg", false]);
      // A state's letters alone before it, and a medicine no list knows beside a place's number.
      expect(strengthOf("LISINOPRIL", "NC 27 G", "QTY: 30")).toEqual(["27 g", true]);
      expect(strengthOf("LISINOPRIL", "Anytown", "NC 27g", "QTY: 30")).toEqual(["27 g", true]);
      expect(strengthOf("Maple Example Pharmacy", "Anytown 27 g", "EXAMPLOL 5 MG", "QTY: 30")[1]).toBe(true);
      expect(strengthOf("ANYTOWN 27 G", "EXAMPLOL 5 MG TABLET", "QTY: 30")[1]).toBe(true);
      expect(strengthOf("EXAMPLOL HCL", "ANYTOWN 27 G", "QTY: 30")).toEqual(["27 g", true]);
      // The other row may be the name whatever form or cut number stands beside its word, in either order.
      for (const row of [
        "EXAMPLOL TABLET",
        "EXAMPLOL TABLETS",
        "EXAMPLOL 5 M",
        "EXAMPLOL ER",
        "EXAMPLOL 5",
        "EXAMPLOL-HCTZ",
        "EXAMPLOL PLUS",
        "EXAMPLOL TABLET USP",
        "EXAMPLOL ORAL TABLET",
        "EXAMPLOL NASAL SPRAY",
      ]) {
        expect(strengthOf(row, "ANYTOWN 27 G", "QTY: 30"), row).toEqual(["27 g", true]);
        expect(strengthOf("ANYTOWN 27 G", row, "QTY: 30"), row).toEqual(["27 g", true]);
      }
      // What the pill looks like is no name: the medicine's own row stays sure beside it.
      expect(strengthOf("EXAMPLOL 5 MG TABLET", "ROUND WHITE TABLET", "QTY: 30")).toEqual(["5 mg", false]);
      // "LA" alone before it is a state's as well as a release's.
      expect(strengthOf("LISINOPRIL", "Anytown", "LA 27g", "QTY: 30")).toEqual(["27 g", true]);
      expect(strengthOf("LISINOPRIL", "LA 27 G", "QTY: 30")[1]).toBe(true);
      expect(strengthOf("EXAMPLOL LA 27 MG", "QTY: 30")).toEqual(["27 mg", false]);
      // And the name that took those letters for its release is asked about with it (B-3575); a release on the
      // name's own row, or before a strength its form follows, is the medicine's.
      const nameOf = (...texts: string[]) => {
        const { values, doubt } = target({}, true).read({ lines: linesOf(...texts), barcodes: [] });
        return [values.name, doubt?.includes("name") ?? false];
      };
      expect(nameOf("LISINOPRIL", "LA 27 G", "QTY: 30")).toEqual(["Lisinopril LA", true]);
      expect(nameOf("LISINOPRIL", "LA 27 G", "TOME 1 TABLETA POR LA BOCA CADA DIA")).toEqual([
        "Lisinopril LA",
        true,
      ]);
      expect(nameOf("LISINOPRIL", "LA 27 G", "ANYTOWN LA 70112", "QTY: 30")).toEqual(["Lisinopril LA", true]);
      expect(nameOf("LISINOPRIL", "LA 27 G", "14 MAPLE ST, ANYTOWN, LA", "QTY: 30")).toEqual([
        "Lisinopril LA",
        true,
      ]);
      expect(nameOf("LISINOPRIL", "Anytown", "LA 27g", "QTY: 30")).toEqual(["Lisinopril", false]);
      expect(nameOf("METOPROLOL LA 80 MG CAP", "QTY: 30")).toEqual(["Metoprolol LA", false]);
      expect(nameOf("METOPROLOL", "LA 80 MG CAPSULE", "QTY: 30")).toEqual(["Metoprolol LA", false]);
      expect(nameOf("METOPROLOL LA", "80 MG CAPSULE", "QTY: 30")).toEqual(["Metoprolol LA", false]);
      expect(nameOf("LISINOPRIL", "ER 25 MG", "QTY: 30")).toEqual(["Lisinopril ER", false]);
      // The town after the number, a medicine no list knows, and no medicine's row at all.
      expect(strengthOf("LISINOPRIL", "27 G Anytown", "QTY: 30")).toEqual(["27 g", true]);
      expect(strengthOf("EXAMPLOL", "ANYTOWN 27 G", "QTY: 30")).toEqual(["27 g", true]);
      expect(strengthOf("EXAMPLOL 27 G", "QTY: 30")).toEqual(["27 g", false]);
      expect(strengthOf("LISINOPRIL", "10 MG TABLETS", "QTY: 30")).toEqual(["10 mg", false]);
      // The name's row read a letter off, more joined to it, and a form two letters off.
      expect(strengthOf("LISINOPRIL", "LISINOPRAL-HC 10 MG", "QTY: 30")).toEqual(["10 mg", false]);
      expect(strengthOf("LISINOPRIL", "ER 10 MG TABIFTS", "QTY: 30")).toEqual(["10 mg", false]);
      expect(strengthOf("EXAMPLOL-NE 1 MG", "QTY: 30")).toEqual(["1 mg", false]);
      // Which of them a turn cures: a row cut at an end, never a garbled word or a step missing.
      const cutOf = (...texts: string[]) =>
        target({}, true).read({ lines: linesOf(...texts), barcodes: [] }).cut;
      expect(cutOf("TAKE 1 TABLET BY MOUTH TWO TIMES A", "QTY: 30")).toEqual(["directions"]);
      expect(cutOf("AKE 1 TABLET BY MOUTH", "ONCE DAILY")).toEqual(["directions"]);
      expect(cutOf("TAKE 1 TABLET BY MOUT TWICE DAILY", "QTY: 30")).toEqual(["directions"]);
      expect(cutOf("THEN TAKE 1 CAPSULE AT BEDTIME", "QTY: 30")).toBeUndefined();
      expect(cutOf("TAKE 1 TABLAT BY MOUTH TWICE DAILY", "QTY: 30")).toBeUndefined();
      expect(doubtOf("TAKE 1 TABLAT BY MOUTH TWICE DAILY", "QTY: 30")).toEqual(["directions"]);
      expect(doubtOf("TAKE 1 TABLET BY MOUTH EVERY 6 HOURS AS NEEDED FOR PAIN")).toBeUndefined();
      expect(doubtOf("TAKE 1 TABLET EVERY 6 HOURS AS NEEDED FOR PAIN ON A SCALE OF 5 - 8")).toBeUndefined();
      // The release a wrapped name ends with stands before its strength: the medicine's own row, no doubt.
      const wrapped = target({}, true).read({
        lines: linesOf("METOPROLOL SUCCINATE", "ER 25 MG", "QTY: 30"),
        barcodes: [],
      });
      expect(wrapped.values.strength).toBe("25 mg");
      expect(wrapped.doubt).toBeUndefined();
      // The only row with a strength, its other words misread: still a medicine's row.
      expect(
        target({}, true).read({ lines: linesOf("FR 25 MG TABLFT", "QTY: 30"), barcodes: [] }).doubt,
      ).toBeUndefined();
    });

    // What the rules can see, in every place of every label: a strange word or row, and a row cut inside a word.
    // What no rule on the words can see is not tried here: an edge that takes exactly a word ("BY MOUTH" read "BY")
    // or a digit, and a row never seen, leave a value that reads whole. The form never calls a scanned value
    // confirmed: each is the person's to compare with the label.
    it("leaves no direction or strength changed by a strange row or a word cut short unmarked", () => {
      const readOf = (texts: readonly string[]) =>
        target({}, true).read({ lines: linesOf(...texts), barcodes: [] });
      const unmarked: string[] = [];
      for (const label of SCAN_LABELS) {
        const rows = label.lines.map((line) => line.text);
        const whole = readOf(rows).values;
        const tried = new Map<string, string[]>();
        rows.forEach((row, at) => {
          const put = (how: string, ...rowsNow: string[]) =>
            tried.set(`${label.id} row ${at} ${how}`, [
              ...rows.slice(0, at),
              ...rowsNow,
              ...rows.slice(at + 1),
            ]);
          put("a strange row before", "ZORBLAT", row);
          put("a strange row after", row, "ZORBLAT");
          const said = row.split(" ");
          said.forEach((word, i) => {
            // A plain word of five letters or more, less one or two at an end.
            if (!/^[A-Za-z]{5,}$/.test(word)) return;
            // But a piece that is a plain word itself ("TIME" of "TIMES"): that no rule can see either.
            for (const piece of [word.slice(1), word.slice(2), word.slice(0, -1), word.slice(0, -2)])
              if (!DIRECTIONS_WORDS.has(piece.toLowerCase()))
                put(`"${piece}" for word ${i}`, [...said.slice(0, i), piece, ...said.slice(i + 1)].join(" "));
          });
        });
        for (const [how, texts] of tried) {
          const { values, doubt } = readOf(texts);
          for (const key of ["directions", "strength"] as const) {
            const now = values[key];
            if (now === undefined || doubt?.includes(key)) continue;
            if (scanTokens(now).join(" ") !== scanTokens(whole[key] ?? "").join(" "))
              unmarked.push(`${how}: ${key} "${now}"`);
          }
        }
      }
      expect(unmarked).toEqual([]);
    });

    it("takes the strength of the name's row, its unit wrapped under it, never one from an address row", () => {
      const { values } = reading(
        { ...at("14g Anytown NC 27g", 143, 170, 83, 8), held: 6000 },
        at("LISINOPRIL 10", 110, 192, 128, 19),
        at("Maple Example Pharmacy", 140, 193, 89, 14),
        at("Anytown NC", 162, 203, 49, 9),
        at("MG TABLET", 132, 206, 107, 16),
        at("TEL: 555-0142", 162, 213, 124, 22),
      );
      expect(values).toMatchObject({ name: "Lisinopril", strength: "10 mg", form: "tablet" });
    });
  });

  it("takes a date with no name for the fill date, but none named as another or still to come", () => {
    expect(fill("12/04/2026", "QTY: 30").lastFilledOn).toBe("12/04/2026");
    expect(fill("DISCARD AFTER 12/04/2026", "EXP 11/01/2026", "06/01/2027").lastFilledOn).toBeUndefined();
  });
});

// Values the rules can't be sure of are filled and marked, never shown as read (B-3673).
describe("medicationTarget's rules, filling first: what is guessed is marked", () => {
  const filled = (...texts: string[]) => target({}, true).read({ lines: linesOf(...texts), barcodes: [] });
  const doubted = (...texts: string[]) => filled(...texts).doubt ?? [];
  const drug = "LISINOPRIL 10 MG TABLET";

  it("marks a name it took from a near one, cut or a letter off; never one read whole, or whole once a hyphen is joined", () => {
    // The card's promise: a name is sure only on an exact match. A near one fills the listed name, asked about.
    for (const row of [
      "LISINOP 10 MG TABLET",
      "LISINOPRII 10 MG TABLET",
      "METFORNIN 500 MG TABLET",
      "METOPRO SUCCINATE 25 MG TABLET",
    ]) {
      const reading = filled(row, "TAKE 1 TABLET DAILY");
      expect(reading.values.name, row).toBeTruthy();
      expect(reading.doubt ?? [], row).toContain("name");
    }
    expect(filled("LISINOP 10 MG TABLET", "TAKE 1 TABLET DAILY").values.name).toBe("Lisinopril");
    expect(doubted("LISINOPR-IL 10 MG TABLET", "TAKE 1 TABLET DAILY")).not.toContain("name");
    expect(doubted(drug, "TAKE 1 TABLET DAILY")).not.toContain("name");
  });

  it("takes no doctor's title for a release: 'Dr.' before a name is left out, and one that may be either is asked about", () => {
    const nameOf = (...texts: string[]) => {
      const { values, doubt } = filled(...texts, "QTY: 30");
      return [values.name, doubt?.includes("name") ?? false];
    };
    // The title on the medicine's own row, in a piece by itself, or before a surname that is a salt's word.
    for (const rows of [
      ["LISINOPRIL 10 MG TABLET Dr. Placeholder"],
      ["LISINOPRIL 10 MG TABLET DR. A. PLACEHOLDER"],
      ["LISINOPRIL 10 MG TABLET DR.PLACEHOLDER"],
      ["LISINOPRIL 10 MG TABLET DR . PLACEHOLDER"],
      ["LISINOPRIL Dr. Placeholder", "10 MG TABLET"],
      ["LISINOPRIL 10 MG TABLET", "Dr. Placeholder"],
      ["LISINOPRIL 10 MG TABLET", "Dr. Sodium"],
    ])
      expect(nameOf(...rows), rows.join(" / ")).toEqual(["Lisinopril", false]);
    // With no name after it, nothing proves it a title.
    for (const rows of [["LISINOPRIL 10 MG TABLET Dr."], ["LISINOPRIL 10 MG TABLET", "Dr.", "Placeholder"]])
      expect(nameOf(...rows), rows.join(" / ")).toEqual(["Lisinopril", true]);
    // Capitals with no point after them may be either.
    expect(nameOf("LISINOPRIL 10 MG TABLET DR PLACEHOLDER")).toEqual(["Lisinopril", true]);
    expect(nameOf("LISINOPRIL 10 MG TABLET", "DR", "PLACEHOLDER")[1]).toBe(true);
    for (const doctor of [
      "Dr Placeholder",
      "DR, PLACEHOLDER",
      "DR: PLACEHOLDER",
      "DR-PLACEHOLDER",
      "DR MAY",
      "DR. PATCH",
    ])
      expect(nameOf(`LISINOPRIL 10 MG TABLET ${doctor}`), doctor).toEqual(["Lisinopril", true]);
    // A release stays one, wherever it is printed.
    for (const rows of [
      ["OMEPRAZOLE DR 20 MG CAPSULE", "Dr. Placeholder"],
      ["Omeprazole Dr 20 mg capsule"],
      ["Omeprazole Dr Capsule 20 mg"],
      ["OMEPRAZOLE 20 MG CAPSULE DR"],
      ["OMEPRAZOLE 20 MG CAPSULE DR GENERIC FOR PRILOSEC"],
      ["OMEPRAZOLE 20 MG", "DR CAPSULE"],
      ["OMEPRAZOLE", "DR 20 MG CAPSULE"],
    ])
      expect(nameOf(...rows), rows.join(" / ")).toEqual(["Omeprazole DR", false]);
  });

  it("takes a release only from a row that says more of the medicine, and never Spanish's article", () => {
    const nameOf = (...texts: string[]) => {
      const { values, doubt } = filled(...texts, "QTY: 30");
      return [values.name, doubt?.includes("name") ?? false];
    };
    for (const rows of [
      ["LOSARTAN 50 MG TABLETA", "TOME 1 TABLETA POR LA BOCA"],
      ["LOSARTAN 50 MG", "TRAGUE LA TABLETA ENTERA"],
    ])
      expect(nameOf(...rows), rows.join(" / ")).toEqual(["Losartan", false]);
    // Alone on its row it may be a piece of anything, and so may the end of a person's name.
    for (const rows of [
      ["LOSARTAN 50 MG TABLETA", "LA", "BOCA"],
      ["LISINOPRIL 10 MG TABLET", "ER"],
      ["LISINOPRIL 10 MG TABLET JANE PARK ER"],
    ])
      expect(nameOf(...rows)[1], rows.join(" / ")).toBe(true);
    // The medicine's own row says it, or the row its name goes on to.
    for (const rows of [
      ["METOPROLOL ER 25 MG TABLET", "ER"],
      ["METOPROLOL", "ER 25 MG TABLET"],
      ["METOPROLOL 25 MG TABLET ER"],
    ])
      expect(nameOf(...rows), rows.join(" / ")).toEqual(["Metoprolol ER", false]);
    expect(nameOf("METOPROLOL 60 MG", "LA CAPSULE")).toEqual(["Metoprolol LA", false]);
    expect(nameOf("METOPROLOL 60 MG LA SUSPENSION")).toEqual(["Metoprolol LA", false]);
    // Surely the article only after a verb of directions: any other row keeps the release, or asks.
    for (const row of ["LOSARTAN 50 MG TABLETA POR LA BOCA", "LOSARTAN 50 MG POR LA"])
      expect(nameOf(row), row).toEqual(["Losartan", true]);
    for (const [first, second] of [
      ["24 HORAS LA CAPSULA", ""],
      ["ORAL LA TABLETA", ""],
      ["LA CADA 24 HORAS", ""],
      ["LA PARA PRESION", ""],
      ["LA UNA CAPSULA", ""],
      ["CAPSULA LA DIARIA", ""],
      ["", "LA CAPSULA CADA 24 HORAS"],
      ["", "24 HORAS LA CAPSULA"],
      ["POR 24 HORAS LA", "CAPSULA"],
    ] as const) {
      const rows = [`METOPROLOL 60 MG ${first}`.trim(), second].filter(Boolean);
      const [name, asks] = nameOf(...rows);
      expect(name === "Metoprolol LA" || asks, `${rows.join(" / ")}: ${name}`).toBe(true);
    }
    // Whatever stands round it: with no verb before it, a "LA" on the medicine's row is never gone unasked.
    const round = [
      "",
      "ORAL",
      "24 HORAS",
      "TABLETA",
      "POR",
      "CADA",
      "DIARIA",
      "PARA",
      "UNA",
      "CAPSULA ORAL",
      "BOCA",
    ];
    for (const over of round)
      for (const under of round)
        for (const rows of [
          [`METOPROLOL 60 MG ${over} LA ${under}`],
          [`METOPROLOL LA ${under} 60 MG ${over}`],
          ["METOPROLOL", `60 MG ${over} LA ${under}`],
          ["METOPROLOL 60 MG", `${over} CAPSULA LA ${under}`],
          ["METOPROLOL 60 MG", `${over} LA CAPSULA ${under}`],
        ]) {
          // Words of directions, on a row with no name or strength, lead to the article: "POR LA CAPSULA".
          if (/^(?:UNA CAPSULA|(?:POR|CADA|DIARIA|PARA|UNA|BOCA) LA) /.test(rows[1] ?? "")) continue;
          const said = rows.map((row) => row.replace(/\s+/g, " ").trim());
          const [name, asks] = nameOf(...said);
          expect(name !== "Metoprolol" || asks, `${said.join(" / ")}: ${name}`).toBe(true);
        }
    // Another release kept, an English verb, or a sentence that ended before it proves nothing of a "LA".
    for (const rows of [
      ["METOPROLOL ER 60 MG POR LA"],
      ["METOPROLOL 60 MG ORAL SPRAY LA CAPSULA"],
      ["METOPROLOL 60 MG NO MASTIQUE. LA CAPSULA"],
      ["METOPROLOL 60 MG TAKE DAILY LA A DAY"],
    ]) {
      const [name, asks] = nameOf(...rows);
      expect(/ LA$/.test(name as string) || asks, `${rows.join(" / ")}: ${name}`).toBe(true);
    }
    // A release on the row under the medicine's, after other words of it.
    for (const row of [
      "FILM-COATED ER TABLET",
      "COATED TABLET ER",
      "ENTERIC COATED DR CAPSULE",
      "24 HR ER",
      "24HR ER",
      "ORAL ER",
      "24 HR LA",
      "24 HR LA CAPSULE",
      "COATED LA TABLET",
      "ONCE-DAILY LA CAPSULE",
      "CLORHIDRATO LA CAPSULA",
      "12 H LA CAPSULA",
    ]) {
      const [name, asks] = nameOf("METOPROLOL 60 MG", row, "TAKE 1 TABLET DAILY");
      expect(name !== "Metoprolol" || asks, `${row}: ${name}`).toBe(true);
    }
    // A row of directions or a place's, under the medicine's.
    for (const row of [
      "NO TRITURE LA TABLETA",
      "TAKE 1 TABLET BY MOUTH EVERY 24 HOURS",
      "DR. PLACEHOLDER 24 HR PHARMACY",
      "UNA TABLETA POR LA BOCA AL DIA",
      "AGITE BIEN LA SUSPENSION",
      "TOME 5 ML POR LA BOCA CADA DIA",
      "EXAMPLE TABLETS INC, ANYTOWN, LA 70112",
    ])
      expect(nameOf("METOPROLOL 60 MG TABLETA", row), row).toEqual(["Metoprolol", false]);
    // The article before more than one is "las".
    for (const rows of [["METOPROLOL 60 MG LA CAPSULAS"], ["METOPROLOL 60 MG", "LA TABLETAS"]])
      expect(nameOf(...rows), rows.join(" / ")).toEqual(["Metoprolol LA", false]);
  });

  it.each(["ER", "XL", "SR", "LA", "CR", "DR"])("keeps %s before a form's word, or asks", (release) => {
    const title = release[0]! + release[1]!.toLowerCase();
    for (const form of [
      ...["TABLET", "CAPSULE", "ORAL CAPSULE", "ORAL TABLET", "SUSPENSION", "INJECTION", "24 HR CAPSULE"],
      ...["TABLETA", "CAPSULA", "CAPSULA ORAL", "SOLUCION", "INYECCION", "CREMA"],
    ])
      for (const said of [release, title, release.toLowerCase()])
        for (const rows of [
          [`METOPROLOL 30 MG ${said} ${form}`],
          [`METOPROLOL ${said} 30 MG ${form}`],
          ["METOPROLOL", `30 MG ${said} ${form}`],
          ["METOPROLOL 30 MG", `${said} ${form}`],
          [`Metoprolol 30 mg ${said} ${form.toLowerCase()}`],
        ]) {
          const { values, doubt } = filled(...rows, "QTY: 30");
          const kept = values.name === `Metoprolol ${release}` || !!doubt?.includes("name");
          expect(kept, `${rows.join(" / ")}: ${values.name}`).toBe(true);
        }
  });

  it("never drops a release unasked, on the row a name wrapped to either", () => {
    const nameOf = (...texts: string[]) => {
      const { values, doubt } = filled(...texts, "QTY: 30");
      return [values.name, doubt?.includes("name") ?? false];
    };
    expect(nameOf("METOPROLOL", "25 MG 24 HR TABLET ER")).toEqual(["Metoprolol ER", false]);
    expect(nameOf("METOPROLOL", "SUCCINATE 25 MG 24 HR TABLET ER")).toEqual([
      "Metoprolol succinate ER",
      false,
    ]);
    expect(nameOf("METOPROLOL 25 MG 24 HR TABLET ER")).toEqual(["Metoprolol ER", false]);
    expect(nameOf("METOPROLOL", "25 MG TABLET ER MFG EXAMPLOR")).toEqual(["Metoprolol ER", false]);
    expect(nameOf("OMEPRAZOLE", "20 MG DR ORAL CAPSULE")).toEqual(["Omeprazole DR", false]);
    for (const rows of [
      ["OMEPRAZOLE", "20 MG CAPSULE DR EXAMPLOR"],
      ["OMEPRAZOLE 20 MG", "CAPSULE Dr"],
      ["OMEPRAZOLE 20 MG CAPSULE Dr EXAMPLOR"],
      ["OMEPRAZOLE 20 MG CAPSULE DR EXAMPLOR"],
      ["METOPROLOL", "25 MG TABLET EXAMPLOR ER"],
      ["OMEPRAZOLE", "20 MG CAPSULE DR EXAMPLOR LABORATORIES"],
      ["OMEPRAZOLE", "20 MG DR EXAMPLOR LABORATORIES"],
      ["METOPROLOL 25 MG", "ER TABLET EXAMPLOR LABORATORIES"],
      ["METOPROLOL 25 MG", "24 HR ORAL TABLET ER EXAMPLOR"],
      // A doctor's initial with no point, a word of directions too.
      ["LISINOPRIL 10 MG TABLET DR A PLACEHOLDER"],
      // A town's state, or a person's name, bears no release out.
      ["LOSARTAN 50 MG TABLETA", "LA", "BOCA", "ANYTOWN LA 70112"],
      ["LISINOPRIL 10 MG TABLET", "ER", "JANE PARK ER"],
    ])
      expect(nameOf(...rows)[1], rows.join(" / ")).toBe(true);
    expect(nameOf("LISINOPRIL 10 MG TABLET DR A PLACEHOLDER")[0]).toBe("Lisinopril");
    // The careful way ticks no name it lost a release of.
    expect(read("OMEPRAZOLE", "20 MG CAPSULE DR EXAMPLOR").values.name).toBeUndefined();
    // A doctor's own row, clear of the medicine's, says nothing of its name.
    expect(nameOf("LISINOPRIL 10 MG TABLET", "DR PLACEHOLDER")).toEqual(["Lisinopril", false]);
  });

  it("asks about a date on a refill count's row, and beside another no word names", () => {
    expect(doubted(drug, "TAKE 1 TABLET DAILY", "#9 2 refills 8-18-26", "7-02-26")).toContain("lastFilledOn");
    expect(doubted(drug, "TAKE 1 TABLET DAILY", "#9 2 refills 8-18-26")).toContain("lastFilledOn");
  });

  it("reads a quantity with a comma whole, and marks it", () => {
    expect(filled(drug, "Cantidad: 1,5")).toMatchObject({ values: { quantity: "1.5" }, doubt: ["quantity"] });
    expect(filled(drug, "QTY: 1,000")).toMatchObject({ values: { quantity: "1000" }, doubt: ["quantity"] });
    expect(doubted(drug, "QTY: 30, REFILLS: 2")).not.toContain("quantity");
    expect(filled(drug, "QTY: 30, REFILLS: 2").values.quantity).toBe("30");
    // The careful way ticks neither.
    for (const row of ["Cantidad: 1,5", "QTY: 1,000"])
      expect(target().read({ lines: linesOf(drug, row), barcodes: [] }).values.quantity).toBeUndefined();
  });

  it("marks a quantity where the label says two", () => {
    expect(doubted(drug, "QTY: 30", "QTY: 90")).toContain("quantity");
    expect(doubted(drug, "QTY: 30", "QTY: 30")).not.toContain("quantity");
  });

  it("marks a fill date that no word names, and one a Spanish label may say day first", () => {
    // One alone too: a birth or discard date whose own word went unread looks the same.
    expect(doubted(drug, "TAKE 1 TABLET DAILY", "11/02/2026", "10/02/2026")).toContain("lastFilledOn");
    expect(doubted(drug, "TAKE 1 TABLET DAILY", "11/02/2026")).toContain("lastFilledOn");
    expect(filled(drug, "TAKE 1 TABLET DAILY", "REFILLS: 2", "11/02/2026").values.lastFilledOn).toBeTruthy();
    expect(
      doubted("LISINOPRIL 10 MG TABLETA", "TOME 1 TABLETA AL DIA", "Fecha de surtido: 04/03/2026"),
    ).toContain("lastFilledOn");
    // Said one way only, or on a label in English: as read.
    expect(doubted("LISINOPRIL 10 MG TABLETA", "Fecha de surtido: 04/23/2026")).not.toContain("lastFilledOn");
    expect(doubted(drug, "TAKE 1 TABLET DAILY", "Filled: 04/03/2026")).not.toContain("lastFilledOn");
  });
});

// The coordinator, 2026-12-24 (m367): "Mix 1 packet in water once daily" stayed "packet".
it("directions open on every verb a label gives: to mix, sprinkle, swallow or rub, in Spanish too", () => {
  for (const directions of [
    "MIX 1 PACKET IN WATER ONCE DAILY",
    "SPRINKLE 1 CAPSULE ON FOOD TWICE DAILY",
    "SWALLOW 1 TABLET WHOLE ONCE DAILY",
    "RUB A THIN LAYER ON THE SKIN TWICE DAILY",
    "DISSOLVE 1 TABLET UNDER THE TONGUE ONCE DAILY",
    "CHEW 1 TABLET TWICE DAILY",
    "PLACE 1 PATCH ON THE SKIN ONCE DAILY",
    "SPRAY 1 SPRAY IN EACH NOSTRIL ONCE DAILY",
    "INSTILL 1 DROP IN EACH EYE TWICE DAILY",
    "MEZCLE 1 SOBRE EN AGUA UNA VEZ AL DIA",
    "DISUELVA 1 TABLETA BAJO LA LENGUA UNA VEZ AL DIA",
    "MASTIQUE 1 TABLETA DOS VECES AL DIA",
    "ESPOLVOREE 1 CAPSULA SOBRE LA COMIDA DOS VECES AL DIA",
    "COLOQUE 1 PARCHE SOBRE LA PIEL UNA VEZ AL DIA",
    "ROCIE 1 VEZ EN CADA FOSA NASAL UNA VEZ AL DIA",
    "INSTILE 1 GOTA EN CADA OJO DOS VECES AL DIA",
    "TRAGUE 1 TABLETA ENTERA UNA VEZ AL DIA",
    "FROTE UNA CAPA FINA SOBRE LA PIEL DOS VECES AL DIA",
  ])
    expect(read("EXAMPLOL 5 MG", directions, "QTY: 30").values.directions, directions).toBe(directions);
});

// The bottle scan marked right values unsure (B-3721, with B-3572 and B-3576): what reads whole is sure.
describe("medicationTarget's rules, filling first: a value read off the edge of view", () => {
  const drug = "LISINOPRIL 10 MG TABLET";
  const off = (...lines: ScanLine[]) =>
    target({}, true).read({
      lines: [{ text: drug }, { text: "TAKE 1 TABLET DAILY" }, ...lines],
      barcodes: [],
    }).edge ?? [];

  it("marks a number, a count and a shop's name that end a row cut at its right, whatever the field", () => {
    expect(off({ text: "RX 7741203", edge: "right" })).toEqual(["rxNumber"]);
    expect(off({ text: "REFILLS: 2", edge: "right" })).toEqual(["refillsLeft"]);
    expect(off({ text: "QTY: 30", edge: "both" })).toEqual(["quantity"]);
    expect(off({ text: "ANYTOWN PHARMACY NOR", edge: "right" })).toEqual(["pharmacyName"]);
    // However the row spells the unit: the number at the cut end may be the end of a longer one.
    for (const unit of ["mcg", "µg"])
      expect(
        target({}, true).read({
          lines: [
            { text: "LEVOTHYROXINE" },
            { text: `5 ${unit} TABLET`, edge: "left" },
            { text: "TAKE 1 TABLET DAILY" },
          ],
          barcodes: [],
        }).edge,
        unit,
      ).toEqual(["strength"]);
    // The row's other end was cut: its number stands at the end that wasn't.
    expect(off({ text: "RX 7741203", edge: "left" })).toEqual([]);
  });

  it("marks no strength whose whole unit ends the cut row, in any spelling", () => {
    for (const unit of ["MCG", "µg", "UG", "GM", "IU"])
      expect(off({ text: `LEVOTHYROXINE 50 ${unit}`, edge: "right" }), unit).toEqual([]);
  });

  it("marks none in the middle of a cut row, and none that another row says whole", () => {
    expect(off({ text: "RX 7741203 QTY: 30", edge: "right" })).toEqual(["quantity"]);
    expect(off({ text: "RX 7741203", edge: "right" }, { text: "RX 7741203 QTY: 30" })).toEqual([]);
  });

  it("marks no value whose word at the cut end is one a label's rows end or start with whole", () => {
    // A listed name, a unit and "pharmacy" are no pieces of longer words: an edge cuts a word into none of them.
    const cut = target({}, true).read({
      lines: [
        { text: drug, edge: "left" },
        { text: "TAKE 1 TABLET DAILY" },
        { text: "ANYTOWN PHARMACY", edge: "right" },
        { text: "LISINOPRIL 10 MG", edge: "right" },
      ],
      barcodes: [],
    });
    expect(cut.edge).toBeUndefined();
    expect(cut.values).toMatchObject({
      name: "Lisinopril",
      strength: "10 mg",
      pharmacyName: "ANYTOWN PHARMACY",
    });
  });

  it("marks a name wrapped over two rows where the second was cut at its end, or the first at its start", () => {
    const over = { text: "Prescriber: DR. R." };
    const under = { text: "PLACEHOL", edge: "right" as const };
    expect(off(over, under)).toEqual(["prescriberName"]);
    expect(off({ ...over, edge: "right" }, { text: "PLACEHOLDER" })).toEqual([]);
    // Said on one row away from a cut end, it was read whole.
    expect(off(over, under, { text: "DR. R. PLACEHOL, MD" })).toEqual([]);
    expect(off({ text: "APLE EXAMPLE", edge: "left" }, { text: "PHARMACY" })).toEqual(["pharmacyName"]);
    expect(off({ text: "MAPLE EXAMPLE" }, { text: "PHARMACY", edge: "right" })).toEqual([]);
  });

  it("marks a count cut at its end though another field's row says the same number whole", () => {
    expect(off({ text: "REFILLS: 2" }, { text: "QTY: 2", edge: "right" })).toEqual(["quantity"]);
    expect(off({ text: "QTY: 2" }, { text: "REFILLS: 2", edge: "right" })).toEqual(["refillsLeft"]);
    // Both on one row: only the one at the cut end may go on past it.
    expect(off({ text: "REFILLS: 2 QTY: 2", edge: "right" })).toEqual(["quantity"]);
    expect(off({ text: "QTY: 2 REFILLS: 2", edge: "right" })).toEqual(["refillsLeft"]);
    expect(off({ text: "2 REFILLS QTY: 2", edge: "left" })).toEqual(["refillsLeft"]);
    // Its count on the row under its label: the label's row says the other field's.
    expect(off({ text: "REFILLS: 2 QTY:" }, { text: "2", edge: "right" })).toEqual(["quantity"]);
    expect(off({ text: "QTY: 2 REFILLS:" }, { text: "2", edge: "right" })).toEqual(["refillsLeft"]);
    expect(off({ text: "QTY: 2 REFILLS:" }, { text: "2" })).toEqual([]);
    // The field's own row, seen whole beside its cut, settles it.
    expect(off({ text: "QTY: 30" }, { text: "QTY: 30", edge: "right" })).toEqual([]);
  });

  it("marks a count of refills cut after its zero", () => {
    expect(off({ text: "REFILLS: 02", edge: "right" })).toEqual(["refillsLeft"]);
    expect(off({ text: "REFILLS: 02" })).toEqual([]);
    // Another number on the row is not its count.
    expect(off({ text: "RX 02 REFILLS: 2", edge: "right" })).toEqual(["refillsLeft"]);
  });

  it("marks a strength whose number a cut row ends with, its unit on the row under it, unless a row says it whole", () => {
    const strength = (...lines: ScanLine[]) => {
      const reading = target({}, true).read({
        lines: [...lines, { text: "TAKE 1 TABLET DAILY" }],
        barcodes: [],
      });
      return [reading.values.strength, reading.edge ?? []];
    };
    const [cut, under]: ScanLine[] = [{ text: "LISINOPRIL 1", edge: "right" }, { text: "MG TABLET" }];
    expect(strength(cut!, under!)).toEqual(["1 mg", ["strength"]]);
    expect(strength({ text: "LISINOPRIL 1" }, under!)).toEqual(["1 mg", []]);
    expect(strength(cut!, under!, { text: "LISINOPRIL 1 MG" })).toEqual(["1 mg", []]);
  });

  it("empties nothing, and is in doubt as a cut row is", () => {
    const text = {
      lines: [
        { text: drug },
        { text: "TAKE 1 TABLET DAILY" },
        { text: "RX 7741203", edge: "right" as const },
      ],
      barcodes: [],
    };
    const reading = target({}, true).read(text);
    expect(reading.values.rxNumber).toBe("7741203");
    expect(reading).toMatchObject({ doubt: ["rxNumber"], cut: ["rxNumber"], edge: ["rxNumber"] });
  });

  it("marks a name no list has that starts a row cut at its left, and never twice one in doubt already", () => {
    const read = (...lines: ScanLine[]) => target({}, true).read({ lines, barcodes: [] });
    const unlisted = read({ text: "XAMPLOL 10 MG TABLET", edge: "left" }, { text: "TAKE 1 TABLET DAILY" });
    expect(unlisted.values.nameRead).toBe("XAMPLOL");
    expect(unlisted).toMatchObject({ doubt: ["nameRead"], cut: ["nameRead"], edge: ["nameRead"] });
    // A name a letter off is in doubt by its own rule: the edge adds nothing, and names nothing as its alone.
    const near = read({ text: "ISINOPRIL 10 MG TABLET", edge: "left" }, { text: "TAKE 1 TABLET DAILY" });
    expect(near.doubt).toEqual(["name"]);
    expect(near.edge).toBeUndefined();
  });
});

describe("medicationTarget's rules, filling first: what reads whole is not asked about", () => {
  const filled = (...texts: string[]) => target({}, true).read({ lines: linesOf(...texts), barcodes: [] });
  const doubted = (...texts: string[]) => filled(...texts).doubt ?? [];

  it.each([
    "APPLY A THIN COAT TO THE AFFECTED SKIN ONCE DAILY",
    "APPLY SPARINGLY TO BOTH KNEES TWICE DAILY",
    "APPLY FROM CHIN TO ANKLES, LEAVE ON FOR 8 HOURS, THEN WASH OFF",
    "TAKE 1 CAPSULE BY MOUTH AT BEDTIME FOR RESTLESSNESS",
    "TAKE 1 TABLET AT ONSET OF HICCUPS. MAY REPEAT IN 2 HOURS. MAXIMUM 3 TABLETS IN 24 HOURS",
    "TAKE 1 TABLET BY MOUTH EVERY OTHER DAY WITH GRAPE JUICE",
    "TAKE 1 TABLET BY MOUTH 3 TIMES A DAY AS NEEDED FOR MUSCLE TWITCHES",
    "Spray 2 times in each nostril twice daily",
    "APPLY A THIN LAYER TO AFFECTED AREA TWICE DAILY FOR UP TO 14 DAYS",
    "TAKE 1 TABLET BY MOUTH 1 TIME A DAY",
    "TAKE 1 TABLET BY MOUTH DAILY NOT TO EXCEED 4 TABLETS",
    "TAKE 1 TABLET BY MOUTH EVERY MONDAY",
    "TAKE 1 TABLET BY MOUTH EVERY AM",
    "TAKE 1 TABLET BY MOUTH DAILY WITH PLENTY OF WATER",
    "TOME 1 TABLETA TODOS LOS DIAS",
  ])("is sure of the whole directions %s", (directions) => {
    const reading = filled("LISINOPRIL 10 MG TABLET", directions, "QTY: 30");
    expect(reading.values.directions).toBe(directions);
    expect(reading.doubt ?? []).not.toContain("directions");
  });

  it.each([
    "TAKE 1 TABLFT BY MOUTH ONCE DAILY",
    "TAKE 1 TABLET BY MOUTH ONCE DAlLY FOR HICCUPS",
    "TAKE 1 TABLET BY MOUTH ONCE DAILY FOR HI",
    "TAKE 1 TABLET BY MOUTH ONCE DAILY F0R HICCUPS",
    "TAKE 1 TABLET BY MOUTH",
    "TAKE 1 TABLET BY MOUTH ONCE DAILY FOR",
  ])("still asks about the directions %s", (directions) => {
    expect(doubted("LISINOPRIL 10 MG TABLET", directions, "QTY: 30")).toContain("directions");
  });

  // A word a letter off a plain one is asked about and never changed: a right word may stand a letter from one.
  it.each([
    "TAKE 1 TABLFT BY MOUTH ONCE DAILY",
    "TAKE 1 TABLET BY MOUTH ONCE DAlLY",
    "take 1 capsvle by mouth twice daily",
  ])("leaves %s as read, and asks", (read) => {
    const reading = filled("LISINOPRIL 10 MG TABLET", read, "QTY: 30");
    expect(reading.values.directions).toBe(read);
    expect(reading.doubt).toContain("directions");
  });

  it("asks about directions where most words are unknown ones, or one is a plain word a letter off", () => {
    expect(directionsInDoubt("TAKE 1 ZORBLAT QUIBBLE FLARN WUGGET DAILY")).toBe(true);
    expect(directionsInDoubt("TAKE 1 TABLET BY MOUTH EVERY MORNIMG")).toBe(true);
    // A short word a letter off is misread as surely as a long one.
    for (const text of [
      "TAKE 1 TABLET BY MOUTH TWICE DALY",
      "TAKE 1 TABLET WITN FOOD ONCE DAILY",
      "TAKF 1 TABLET BY MOUTH ONCE DAILY",
      "TAKE 1 TABLET BY MOUTH EVERY 8 NOUR",
      // A counting word of three letters with one changed: the dose itself.
      "TAKE TWP TABLETS BY MOUTH DAILY",
      "TAKE OME TABLET BY MOUTH DAILY",
      // The same in a range, before "time", and right after the verb with no unit said.
      "TAKE 1 TO TWP TABLETS BY MOUTH DAILY",
      "TAKE 1 TABLET BY MOUTH OME TIME A DAY",
      "TAKE TWP BY MOUTH DAILY",
      "TAKE TWP AT BEDTIME",
    ])
      expect(directionsInDoubt(text), text).toBe(true);
    // A whole four-letter word a letter from a plain one is itself: no camera takes those letters for each other.
    for (const word of "FOOT COLD SORE CALF BONE MOOD MOLE SIZE TAPE DIET CALM FEAR".split(" "))
      expect(directionsInDoubt(`APPLY TO THE AREA TWICE DAILY FOR ${word}`), word).toBe(false);
    // A whole three-letter word a letter from a counting word is itself (B-3750): the rule knows them by one list.
    for (const word of "DOG FED DOT FIX SIT TOO".split(" "))
      expect(directionsInDoubt(`APPLY TO THE AREA TWICE DAILY FOR ${word}`), word).toBe(false);
    // Nor a whole word right after the verb.
    for (const text of ["TAKE SIP OF WATER WITH 1 TABLET DAILY", "TAKE SIP OF WATER DAILY", "USE TIN DAILY"])
      expect(directionsInDoubt(text), text).toBe(false);
    expect(directionsInDoubt("USE DOT DAILY")).toBe(false);
    // After a later verb too: the second step's count is as lost as the first's.
    expect(directionsInDoubt("TAKE 1 TABLET DAILY THEN TAKE TWP AT BEDTIME")).toBe(true);
    expect(directionsInDoubt("TAKE 1 TABLET DAILY THEN USE TIN AT BEDTIME")).toBe(false);
    // A later step with no verb said again, and a limit.
    expect(directionsInDoubt("TAKE 1 TABLET DAILY THEN TWP AT BEDTIME")).toBe(true);
    expect(directionsInDoubt("TAKE UP TO TWP DAILY")).toBe(true);
    expect(directionsInDoubt("TAKE 1 TABLET DAILY FOR PAIN THEN TWP AT BEDTIME")).toBe(true);
    expect(directionsInDoubt("TAKE 1 TABLET DAILY FOR PAIN IN THE TOE")).toBe(false);
    // A length of time or a count of doses after "for", and a step joined by "and".
    expect(directionsInDoubt("TAKE 1 TABLET DAILY FOR TWP DOSES")).toBe(true);
    expect(directionsInDoubt("TAKE 1 TABLET BY MOUTH DAILY AS NEEDED FOR PAIN AND TWP AT BEDTIME")).toBe(
      true,
    );
    // A whole word a letter from a counting word is itself, wherever it stands.
    for (const text of [
      "APPLY 1 NEW PATCH EVERY 72 HOURS",
      "TAKE 1 TABLET BY MOUTH DAILY WHEN FED",
      "TAKE 1 TABLET BY MOUTH DAILY WITH A FEW SIPS OF WATER",
      "TAKE 1 TABLET DAILY USE NEW PATCH WEEKLY",
      "TOME 1 TABLETA POR BOCA CADA DIA DURANTE 1 AÑO",
    ])
      expect(directionsInDoubt(text), text).toBe(false);
    // Where a range ends with no unit said, and where the hour stands.
    expect(directionsInDoubt("TAKE 1 TO TWP BY MOUTH DAILY")).toBe(true);
    expect(directionsInDoubt("TAKE 1 TABLET AT TWP PM DAILY")).toBe(true);
    expect(directionsInDoubt("TAKE 1 TO 2 TABLETS BY MOUTH AT 8 PM DAILY")).toBe(false);
    expect(directionsInDoubt("APPLY TO THE LEG TWICE DAILY")).toBe(false);
    expect(directionsInDoubt("TAKE 1 TABLET BY MOUTH EVERY MORNING FOR HICCUPS")).toBe(false);
  });

  it("is sure of a strength with its form right after it, whatever the name before", () => {
    for (const row of [
      "EXAMPLOZOLE MONO-MACRO 100 MG CAP",
      "EXAMPLOZOLE 40 mg/0.4 mL pen",
      "EXAMPLOZOLE-HCTZ 20-12.5 MG TAB",
      "EXAMPLOZOLE 4 G POWDER PACKET",
    ]) {
      const reading = filled(row, "TAKE 1 DAILY", "QTY: 30");
      expect(reading.values.strength, row).toBeTruthy();
      expect(reading.doubt ?? [], row).not.toContain("strength");
    }
    const under = filled("Lisinopril", "250 mg/5 mL Oral Solution", "TAKE 5 ML DAILY");
    expect(under.values.strength).toBe("250 mg/5 mL");
    expect(under.doubt ?? []).not.toContain("strength");
    // Never a number with no form after it on a row that isn't the medicine's.
    expect(doubted("EXAMPLOZOLE HCL", "ANYTOWN 27 G", "TAKE 1 DAILY")).toContain("strength");
  });

  // A maker's package says how much it holds and what each gram is made of: neither is the strength (flow2).
  it.each([
    [["LISINOPRIL", "INHALATION AEROSOL", "90 MCG PER ACTUATION", "NET CONTENTS 8.5 G"], "90 mcg"],
    [["LISINOPRIL", "OPHTHALMIC SOLUTION", "0.005%", "2.5 ML STERILE"], "0.005%"],
    [["NET WT 30 G", "LISINOPRIL", "CREAM USP, 0.1%", "EACH GRAM CONTAINS 1 MG LISINOPRIL"], "0.1%"],
  ])("reads the strength of a package %j, not what it holds", (rows, strength) => {
    const reading = filled(...rows);
    expect(reading.values).toMatchObject({ name: "Lisinopril", strength });
    expect(reading.values.nameRead).toBeUndefined();
  });

  it("names a maker's package by the row over its form's own row, and never by the form or its standard", () => {
    for (const rows of [
      ["NET WT 30 G", "ZORBLAXIN ACETONIDE", "CREAM USP, 0.1%"],
      ["Rx only", "ZORBLAXIN ACETONIDE", "CREAM USP, 0.1%"],
    ])
      expect(filled(...rows).values, rows.join(" / ")).toMatchObject({
        nameRead: "ZORBLAXIN ACETONIDE",
        strength: "0.1%",
        form: "cream",
      });
    expect(filled("LISINOPRIL", "CREAM USP, 0.1%", "NET WT 15 G").values.name).toBe("Lisinopril");
    expect(filled("ZORBLAXIN OINTMENT USP, 2%", "NET WT 22 G").values.nameRead).toBe("ZORBLAXIN");
    // The package's contents row over the form's row is no name, the medicine's own row out of view.
    expect(filled("NET WT 30 G", "CREAM USP, 0.1%").values.nameRead).toBeUndefined();
    // Nor a row of plain words: a warning, how to keep it, who made it.
    for (const over of [
      "FOR EXTERNAL USE ONLY",
      "KEEP OUT OF REACH OF CHILDREN",
      "STORE AT ROOM TEMPERATURE",
    ])
      expect(filled(over, "CREAM USP, 0.1%", "NET WT 30 G").values.nameRead, over).toBeUndefined();
    // A pharmacy's label may have a person's name over the form's row: nothing is read as the name.
    for (const rows of [
      ["SAMPLEWOOD, AVERY", "CREAM USP, 0.1%", "APPLY TO THE AFFECTED AREA TWICE DAILY"],
      ["SAMPLEWOOD, AVERY", "CREAM 0.1%", "APPLY TO THE AFFECTED AREA TWICE DAILY"],
    ])
      expect(filled(...rows).values.nameRead, rows.join(" / ")).toBeUndefined();
  });

  it("reads the small misses of usual labels (B-3794)", () => {
    const rest = ["TAKE 1 TABLET BY MOUTH DAILY", "QTY: 30", "RX# 1234567"];
    // A patch's strength by the day; a salt's short word before the release's letters, which are no doctor's.
    expect(filled("LISINOPRIL 0.05 MG/DAY PATCH", ...rest).values.strength).toBe("0.05 mg/day");
    expect(filled("LISINOPRIL SOD DR 40MG TAB", ...rest).values).toMatchObject({
      name: "Lisinopril sod DR",
      strength: "40 mg",
    });
    // A heading the reader doesn't know before a doctor's title; a sentence with one names nobody.
    expect(filled("LISINOPRIL 10 MG TABLET", "PRSCBR: DR. INES SAMPLE", ...rest).values.prescriberName).toBe(
      "DR. INES SAMPLE",
    );
    expect(
      filled("LISINOPRIL 10 MG TABLET", "NOTE: DR SAMPLE APPROVED THIS REFILL", ...rest).values
        .prescriberName,
    ).toBeUndefined();
    // A mail pharmacy's name, which says no "pharmacy"; the word elsewhere names no shop.
    for (const shop of ["PRETEND SCRIPTS BY MAIL", "PRETEND SCRIPTS"])
      expect(filled(shop, "LISINOPRIL 10 MG TABLET", ...rest).values.pharmacyName, shop).toBe(shop);
    for (const row of ["SCRIPTS FILLED: 3", "TRANSFER YOUR SCRIPTS", "ASK ABOUT TRANSFERRING SCRIPTS"])
      expect(filled(row, "LISINOPRIL 10 MG TABLET", ...rest).values.pharmacyName, row).toBeUndefined();
  });

  it("reads a concentration that ends its row with 'sterile' as the strength", () => {
    expect(filled("LISINOPRIL", "5 MG/5 ML STERILE", "NET CONTENTS 100 ML").values.strength).toBe(
      "5 mg/5 mL",
    );
  });

  it("reads what each tablet contains as the strength, beside what the package holds", () => {
    expect(filled("LISINOPRIL", "EACH TABLET CONTAINS 10 MG", "NET WT 30 G").values.strength).toBe("10 mg");
  });

  it("still reads a pharmacy label's strength by weight or volume", () => {
    expect(filled("LISINOPRIL 2.5 ML", "TAKE 1 TABLET BY MOUTH ONCE DAILY").values.strength).toBe("2.5 mL");
    expect(filled("LISINOPRIL CREAM 30 G", "APPLY TO THE AFFECTED AREA TWICE DAILY").values.strength).toBe(
      "30 g",
    );
  });
});

describe("medicationTarget's rules, filling first: what a small shop prints", () => {
  const filled = (...texts: string[]) => target({}, true).read({ lines: linesOf(...texts), barcodes: [] });
  const drug = "LISINOPRIL 10 MG TABLET";
  const take = "TAKE 1 TABLET BY MOUTH ONCE DAILY";

  it("reads a listed name the camera broke with a hyphen as that name, its strength the medicine's", () => {
    const reading = filled("LISINO-PRIL 10 MG", take, "QTY: 30");
    expect(reading.values).toMatchObject({ name: "Lisinopril", strength: "10 mg" });
    expect(reading.doubt ?? []).toEqual([]);
    // Two names joined by a hyphen are no one name.
    expect(filled("LISINOPRIL-HCTZ 20-12.5 MG TAB", take).values.strength).toBe("20-12.5 mg");
  });

  it("takes a shop named with The, and a clinic's dispensary; never a sentence about the pharmacy", () => {
    expect(
      filled("THE BRASS EXAMPLE APOTHECARY", "6 Sample Alley, Faketown", drug, take).values.pharmacyName,
    ).toBe("THE BRASS EXAMPLE APOTHECARY");
    expect(filled("EXAMPLE FAMILY CLINIC DISPENSARY", drug, take).values.pharmacyName).toBe(
      "EXAMPLE FAMILY CLINIC DISPENSARY",
    );
    for (const row of [
      "THE PHARMACY MAY SUBSTITUTE",
      "ASK THE PHARMACY ABOUT REFILLS",
      "THE DISPENSARY IS CLOSED SUNDAY",
    ])
      expect(filled(row, drug, take).values.pharmacyName, row).toBeUndefined();
  });

  it("takes a number with its letters after No. alone on a row, where no row says Rx", () => {
    expect(filled("EXAMPLE CLINIC DISPENSARY", "No. FF-7042", drug, take).values.rxNumber).toBe("FF-7042");
    expect(filled("EXAMPLE PHARMACY", "No. FF-7042", "Rx 6104427", drug, take).values.rxNumber).toBe(
      "6104427",
    );
    expect(filled("EXAMPLE PHARMACY", "No. 12 Sample Lane", drug, take).values.rxNumber).toBeUndefined();
  });

  it("takes a past date after a count of refills as the fill date, never one named as another", () => {
    expect(filled(drug, take, "#9 2 refills 8-18-26").values).toMatchObject({
      quantity: "9",
      refillsLeft: "2",
      lastFilledOn: "8-18-26",
    });
    expect(filled(drug, take, "2 refills before 8-18-26").values.lastFilledOn).toBeUndefined();
    expect(filled(drug, take, "Refills expire 8-18-26").values.lastFilledOn).toBeUndefined();
  });

  it("takes a weight alone on a row as how much of a cream, powder or liquid was given, never of tablets", () => {
    const powder = filled(
      "Rx 9426",
      "60 g",
      "APPLY TO THE SKIN FOLDS 2 TIMES DAILY",
      "NYSTATIN 100,000 UNITS/G POWDER",
    );
    expect(powder.values).toMatchObject({ quantity: "60", strength: "100,000 units/g" });
    expect(filled("Rx 9426", "60 g", take, drug).values.quantity).toBeUndefined();
    // With no strength on the medicine's row, the weight may be its strength: not a quantity.
    expect(
      filled("Rx 9426", "4 g", "APPLY TO THE SKIN TWICE DAILY", "EXAMPLOZOLE GEL").values.quantity,
    ).toBeUndefined();
  });

  it("carries directions on to a row that says when or how long, in words the list lacks", () => {
    expect(
      filled("Take 1 tablet by mouth twice daily", "during a gout flare", "Colchicine 0.6 mg tablet").values
        .directions,
    ).toBe("Take 1 tablet by mouth twice daily during a gout flare");
    expect(
      filled("Take 1 tablet by mouth twice daily", "until the rash clears", drug).values.directions,
    ).toBe("Take 1 tablet by mouth twice daily until the rash clears");
    // Another field's row, a person's or a warning's is no part of them.
    expect(
      filled("Take 1 tablet by mouth twice daily", "If you miss a dose, call your doctor", drug).values
        .directions,
    ).toBe("Take 1 tablet by mouth twice daily");
  });
});

// B-3785's one table: what each form word says beside its neighbours. The last column is what the rules said before
// the table (word by word, two forms saying none), kept beside each answer to show what it changed.
describe("the form a label's words say, each beside its neighbours", () => {
  it.each<[string, string | null, string | null]>([
    ["GEL", "cream", "cream"],
    ["TOPICAL GEL", "cream", "cream"],
    ["GELS", null, null],
    ["LIQUID GELS", "capsule", "liquid"],
    ["LIQUID GEL", "capsule", null],
    ["LIQUI-GELS", "capsule", null],
    ["LIQUIGELS", "capsule", null],
    ["SOFT GELS", "capsule", null],
    ["SOFT GEL", "capsule", "cream"],
    ["SOFTGELS", "capsule", null],
    ["SOFTGEL", "capsule", null],
    ["GEL CAPS", "capsule", null],
    ["GELCAPS", "capsule", null],
    ["SOFT GEL CAPSULES", "capsule", null],
    ["LIQUID FILLED CAPSULES", "capsule", null],
    ["LIQUID CAPSULES", "capsule", null],
    ["SOFT CAPSULES", "capsule", "capsule"],
    ["CAPSULE", "capsule", "capsule"],
    ["CAPS", "capsule", "capsule"],
    ["TABLET", "tablet", "tablet"],
    ["CHEWABLE TABLET", "tablet", "tablet"],
    ["TABLET FOR ORAL SUSPENSION", null, null],
    ["ORAL SOLUTION", "liquid", "liquid"],
    ["ORAL SUSPENSION", "liquid", "liquid"],
    ["SOLN", "liquid", null],
    ["SUSP", "liquid", null],
    ["ORAL SOLN", "liquid", null],
    ["SYRUP", "liquid", "liquid"],
    ["LIQUID", "liquid", "liquid"],
    ["SOLUTION", "liquid", "liquid"],
    ["OPHTHALMIC SOLUTION", "liquid", "liquid"],
    ["OPHTHALMIC SOLUTION (EYE DROPS)", "drops", null],
    ["EYE DROPS", "drops", "drops"],
    ["OPHTHALMIC SUSP DROPS", "drops", "drops"],
    ["OTIC SUSPENSION DROPS", "drops", null],
    ["DROPS", "drops", "drops"],
    ["SOLUTION FOR INJECTION", "injection", null],
    ["INJECTION SOLUTION", "injection", null],
    ["INJ SOLN", "injection", null],
    ["INJ", "injection", null],
    ["NEB SOLN", "liquid", null],
    ["SOLN PEN", "injection", "injection"],
    ["SOLUTION PEN-INJECTOR", "injection", null],
    ["PEN", "injection", "injection"],
    ["PENS", "injection", "injection"],
    ["SUSP SYRINGE", "injection", "injection"],
    ["VIAL", "injection", "injection"],
    ["ORAL SOLUTION SYRINGE", null, null],
    ["ORAL SOLN USE ORAL SYRINGE", null, "injection"],
    ["INHALATION POWDER", "inhaler", "inhaler"],
    ["INHALATION SOLUTION", "inhaler", null],
    ["INHALATION SOLN", "inhaler", "inhaler"],
    ["INHALATION SUSPENSION", "inhaler", null],
    ["INHALATION AEROSOL", "inhaler", "inhaler"],
    ["INHALATION SPRAY", "inhaler", "inhaler"],
    ["INHALER", "inhaler", "inhaler"],
    ["INHALATION CAPSULES", null, null],
    // Ointment, spray and powder are forms of their own (B-3692); before, each was "other".
    ["NASAL SPRAY", "spray", "other"],
    ["NASAL SPRAY SUSPENSION", "spray", null],
    ["NASAL SOLN SPRAY", "spray", "other"],
    ["SPRAY", "spray", "other"],
    ["TOPICAL SPRAY", "spray", "other"],
    ["POWDER", "powder", "other"],
    ["TOPICAL PWD", "powder", null],
    ["POLVO", "powder", null],
    ["ATOMIZADOR NASAL", "spray", null],
    ["POLVO PARA INHALACIÓN", "inhaler", null],
    ["POWDER FOR ORAL SUSPENSION", null, null],
    ["POWDER FOR SUSPENSION", null, null],
    ["CREAM", "cream", "cream"],
    ["TOPICAL CREAM", "cream", "cream"],
    ["OINTMENT", "ointment", "other"],
    ["OINT", "ointment", null],
    ["UNGÜENTO", "ointment", null],
    ["POMADA", "ointment", "other"],
    ["CREAM OINTMENT", null, null],
    ["SUPPOSITORY", "other", "other"],
    ["PATCH", "patch", "patch"],
    ["PATCHES", "patch", "patch"],
    ["TOPICAL SOLUTION", "liquid", "liquid"],
    ["TOPICAL SOLN", "liquid", null],
    ["GEL PATCH", null, null],
    ["CAPSULAS", "capsule", "capsule"],
    ["SOLUCION ORAL", "liquid", "liquid"],
    ["GOTAS", "drops", "drops"],
    ["SOLUCION GOTAS", "drops", null],
    ["TABLETAS", "tablet", "tablet"],
    ["JARABE", "liquid", "liquid"],
    ["INYECCION SOLUCION", "injection", null],
  ])("%s says %s", (said, form) => {
    expect(asForm(said)).toBe(form);
  });

  it("reads the form with the medicine's row, its name and strength as before", () => {
    const filled = (...texts: string[]) => target({}, true).read({ lines: linesOf(...texts), barcodes: [] });
    for (const [row, form] of [
      ["LISINOPRIL 10 MG SOFT GELS", "capsule"],
      ["LISINOPRIL 10 MG LIQUID GELS", "capsule"],
      ["LISINOPRIL 100-10 MG/5 ML SOLN", "liquid"],
      ["LISINOPRIL 250 MG/5 ML SUSP", "liquid"],
    ] as const) {
      const reading = filled(row, "TAKE 1 BY MOUTH ONCE DAILY", "QTY: 30");
      expect(reading.values, row).toMatchObject({ name: "Lisinopril", form });
      expect(reading.values.strength, row).toBeDefined();
      expect(reading.doubt ?? [], row).not.toContain("name");
    }
    expect(filled("LISINOPRIL 0.5 %", "OPHTHALMIC SOLUTION (EYE DROPS)", "QTY: 5 ML").values.form).toBe(
      "drops",
    );
  });
});

// The user, 2026-12-24: "we should assume an EN user is reading EN. For now, We are U.S focused, so we should
// assume an ES speaker is multilingual". A label is read by the words of the person's language setting.
describe("the words a label is read by are the setting's", () => {
  const readIn = (
    languages: readonly ScanLanguage[] | undefined,
    lines: readonly ScanLine[],
    fillFirst = false,
  ) => target({}, fillFirst, languages).read({ lines: [...lines], barcodes: [] });
  const SPANISH = SCAN_LABELS.filter(({ lines }) =>
    lines.some(({ text }) => /\b(?:tome|tomar|cantidad|receta|fecha|resurtidos?|aplique|cada)\b/i.test(text)),
  );

  it("the setting chooses them: English alone, or English and Spanish", () => {
    expect(scanLanguagesFor("en")).toEqual(["en"]);
    expect(scanLanguagesFor(undefined)).toEqual(["en"]);
    expect(scanLanguagesFor("es")).toEqual(["en", "es"]);
    expect(scanLanguagesFor("es-MX")).toEqual(["en", "es"]);
  });

  it("an English label reads the same under both settings, the careful way and fill first", () => {
    const english = SCAN_LABELS.filter((label) => !SPANISH.includes(label));
    expect(english.length).toBeGreaterThan(10);
    for (const { id, lines } of english)
      for (const fillFirst of [false, true]) {
        const both = readIn(["es", "en"], lines, fillFirst);
        expect(readIn(["en"], lines, fillFirst), id).toEqual(both);
        // And as it read before the setting chose.
        expect(readIn(undefined, lines, fillFirst), id).toEqual(both);
      }
  });

  it("a Spanish label reads under a Spanish setting as it did", () => {
    expect(SPANISH.length).toBeGreaterThan(0);
    for (const { id, lines } of SPANISH)
      for (const fillFirst of [false, true])
        expect(readIn(["es", "en"], lines, fillFirst), id).toEqual(readIn(undefined, lines, fillFirst));
  });

  it("under an English setting a Spanish word is an unknown word: no directions open on it, no refill, no quantity", () => {
    const spanish = linesOf(
      "EXAMPLOL 5 MG",
      "TOME 1 TABLETA POR LA BOCA DOS VECES AL DIA",
      "CANTIDAD: 30",
      "RESURTIDOS: 2",
    );
    for (const fillFirst of [false, true]) {
      const asSpanish = readIn(["es", "en"], spanish, fillFirst).values;
      expect(asSpanish.directions).toBe("TOME 1 TABLETA POR LA BOCA DOS VECES AL DIA");
      expect(asSpanish.quantity).toBe("30");
      expect(asSpanish.refillsLeft).toBe("2");
      const asEnglish = readIn(["en"], spanish, fillFirst).values;
      expect(asEnglish.strength).toBe("5 mg");
      expect(asEnglish.directions).toBeUndefined();
      expect(asEnglish.quantity).toBeUndefined();
      expect(asEnglish.refillsLeft).toBeUndefined();
      // A held dose in Spanish is no directions either.
      expect(
        readIn(["en"], linesOf("EXAMPLOL 5 MG", "NO TOME SI EL PULSO ES MENOR DE 60"), fillFirst).values
          .directions,
      ).toBeUndefined();
    }
  });
});
