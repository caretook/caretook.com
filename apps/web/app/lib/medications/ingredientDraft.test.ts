import type { DraftLine, IngredientDraft } from "./ingredientDraft";

import { describe, expect, it } from "vitest";
import {
  addLine,
  draftOf,
  filledFrom,
  ingredientsFromName,
  putBack,
  removeLine,
  savedName,
  spreadStrength,
} from "./ingredientDraft";
import { MEDICATION_NAMES } from "./medicationNameList";

const HYDROCODONE = "Hydrocodone-acetaminophen (Norco, Vicodin)";
/** A draft without its keys: [name, strength] per line, or the box's text. */
const said = ({ lines, strength }: IngredientDraft) =>
  lines.length ? lines.map((line) => [line.name, line.strength]) : strength;
const lined = (...lines: [name: string, strength: string][]) =>
  draftOf({ lines: lines.map(([name, strength]) => ({ name, strength })) });
const boxed = (strength: string) => draftOf(null, strength);

describe("ingredientsFromName", () => {
  it("splits every combination on the short list, and nothing else on it", () => {
    for (const name of MEDICATION_NAMES) {
      const parts = ingredientsFromName(name);
      if (parts.length) expect(parts.join("-")).toBe(name.replace(/ \(.*/, "").toLowerCase());
      else expect(name).not.toMatch(/^[a-z]{4,}-[a-z]{4,}( \(|$)/i);
    }
    expect(ingredientsFromName(HYDROCODONE)).toEqual(["hydrocodone", "acetaminophen"]);
  });

  it("never splits a name that only has a hyphen in it", () => {
    for (const name of ["Omega-3 fatty acids", "Co-trimoxazole", "Insta-Glucose", "Lisinopril", ""])
      expect(ingredientsFromName(name)).toEqual([]);
  });
});

describe("spreadStrength", () => {
  const typed = (strength: string) => lined(["hydrocodone", strength], ["acetaminophen", ""]);

  it("gives each line its amount, for a name written in the label's order", () => {
    const each = [
      ["Hydrocodone", "5 mg"],
      ["Acetaminophen", "325 mg"],
    ];
    expect(said(spreadStrength(typed("5-325 mg"), HYDROCODONE))).toEqual(each);
    expect(said(spreadStrength(typed("5-325 mg"), "hydrocodone-acetaminophen"))).toEqual(each);
  });

  it("leaves it as typed for any other name, another number of amounts, or a second strength typed", () => {
    for (const [draft, name] of [
      [typed("5-325 mg"), "Acetaminophen-hydrocodone"],
      [typed("5-325-40 mg"), HYDROCODONE],
      [typed("5 mg"), HYDROCODONE],
      [lined(["hydrocodone", "5-325 mg"], ["acetaminophen", "325 mg"]), HYDROCODONE],
      // Its lines in another order than the name's.
      [lined(["acetaminophen", "5-325 mg"], ["hydrocodone", ""]), HYDROCODONE],
    ] as const)
      expect(spreadStrength(draft, name)).toBe(draft);
  });
});

describe("filledFrom", () => {
  const NAMES = [
    ["Hydrocodone", ""],
    ["Acetaminophen", ""],
  ];

  it("fills a picked combination's names, and the typed strength by position", () => {
    expect(said(filledFrom(boxed(""), HYDROCODONE))).toEqual(NAMES);
    expect(said(filledFrom(boxed("5-325 mg"), HYDROCODONE))).toEqual([
      ["Hydrocodone", "5 mg"],
      ["Acetaminophen", "325 mg"],
    ]);
    // A line added before the pick, with no name yet, is filled too.
    expect(said(filledFrom(addLine(boxed("")), HYDROCODONE))).toEqual(NAMES);
  });

  it("leaves a named line, and a strength it can't place, alone", () => {
    for (const [draft, name] of [
      [lined(["zinc", ""]), HYDROCODONE],
      [boxed("5 mg"), HYDROCODONE],
      // The long list's order isn't the label's.
      [boxed("50-300 mg"), "Butalbital-acetaminophen"],
      [boxed("10 mg"), "Lisinopril"],
    ] as const)
      expect(filledFrom(draft, name)).toBe(draft);
  });
});

describe("savedName", () => {
  /** The lines' names as the form's save has them. */
  const saved = ({ lines }: IngredientDraft) =>
    lines.map(({ name, stored }) => savedName(name, stored ?? ""));
  const loaded = lined(["zinc", "9 mg"], ["Zinc", "2 mg"], ["iron", ""]);
  const [first, second] = loaded.lines as [DraftLine, DraftLine];
  const typed = (name: string): IngredientDraft => ({
    ...loaded,
    lines: loaded.lines.map((line) => (line === first ? { ...line, name } : line)),
  });

  it("leaves each line's own name as it was stored, with one removed and put back too", () => {
    expect(loaded.lines.map(({ name }) => name)).toEqual(["Zinc", "Zinc", "Iron"]);
    expect(saved(loaded)).toEqual(["zinc", "Zinc", "iron"]);
    const without = removeLine(loaded, first.key, "Daily Multi");
    expect(saved(without)).toEqual(["Zinc", "iron"]);
    expect(saved(putBack(without, first, 2))).toEqual(["Zinc", "iron", "zinc"]);
    expect(saved(removeLine(loaded, second.key, "Daily Multi"))).toEqual(["zinc", "iron"]);
  });

  it("takes a name typed over it, and a line added since has none of its own", () => {
    expect(saved(typed("Copper"))).toEqual(["Copper", "Zinc", "iron"]);
    const added = addLine(typed("Copper"));
    const last = added.lines.at(-1)!;
    expect(last.stored).toBeUndefined();
    const named = {
      ...added,
      lines: added.lines.map((line) => (line === last ? { ...line, name: "Zinc" } : line)),
    };
    expect(saved(named)).toEqual(["Copper", "Zinc", "iron", "Zinc"]);
  });
});

describe("adding and removing lines", () => {
  it("takes the box's strength onto the first line, and back when that line goes", () => {
    const added = addLine(boxed("10 mg"));
    expect(said(added)).toEqual([["", "10 mg"]]);
    expect(said(addLine(added))).toEqual([
      ["", "10 mg"],
      ["", ""],
    ]);
    expect(said(removeLine(added, added.lines[0]!.key, "Lisinopril"))).toBe("10 mg");
    const own = lined(["lisinopril", "10 mg"]);
    expect(said(removeLine(own, own.lines[0]!.key, "Lisinopril (Zestril)"))).toBe("10 mg");
  });

  it("never leaves one ingredient's strength as the whole medication's", () => {
    const draft = lined(["hydrocodone", "5 mg"], ["acetaminophen", "325 mg"]);
    const [first, second] = draft.lines;
    const one = removeLine(draft, first!.key, HYDROCODONE);
    expect(said(removeLine(one, second!.key, HYDROCODONE))).toBe("");
  });

  it("puts a removed line back in its place, once, keeping a strength typed since", () => {
    const draft = lined(["zinc", "11 mg"], ["iron", "8 mg"], ["iodine", "150 mcg"]);
    const iron = draft.lines[1]!;
    const without = removeLine(draft, iron.key, "Daily Multi");
    expect(putBack(without, iron, 1)).toEqual(draft);
    expect(putBack(draft, iron, 1)).toBe(draft);

    const alone = lined(["zinc", "11 mg"]);
    const none = removeLine(alone, alone.lines[0]!.key, "Daily Multi");
    expect(said(putBack({ ...none, strength: "20 mg" }, alone.lines[0]!, 0))).toEqual([
      ["Zinc", "11 mg"],
      ["", "20 mg"],
    ]);
  });
});
