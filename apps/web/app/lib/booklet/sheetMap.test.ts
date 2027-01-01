import type { SheetRect, SheetSet, SheetSide } from "./sheetMap";
import { newSheetCode } from "@caretook/data/domain";
import { SHEET_CHOICE_SYMPTOMS_MAX, UNIT_OPTIONS, VITAL_TYPES, VITALS } from "@caretook/data/schema";
import { describe, expect, it } from "vitest";
import {
  boxIdNow,
  fitsSheet,
  SHEET_MAP_VERSION,
  sheetCheckIns,
  sheetFor,
  sheetLines,
  sheetSide,
} from "./sheetMap";

const within = (inner: SheetRect, outer: SheetRect) =>
  inner.x >= outer.x &&
  inner.y >= outer.y &&
  inner.x + inner.width <= outer.x + outer.width &&
  inner.y + inner.height <= outer.y + outer.height;

describe("the sheet's map", () => {
  it("knows the front and the back by the printed code and the example's, and no other sheet", () => {
    expect(["7KQ4M2XP", "EXAMPLE"].map((code) => sheetFor(code)?.side)).toEqual(["front", "front"]);
    expect(["7KQ4M2XP-B", "EXAMPLEB"].map((code) => sheetFor(code)?.side)).toEqual(["back", "back"]);
    expect(sheetFor("https://example.com")).toBeNull();
  });

  it("takes any print's own code, each side alone with what its two codes may say", () => {
    // Every byte there is, so every character a code can have.
    let next = 0;
    const codes = Array.from({ length: 40 }, () =>
      newSheetCode((size) => Uint8Array.from({ length: size }, () => next++ % 256)),
    );
    for (const code of codes) {
      expect(sheetFor(code)).toMatchObject({ side: "front", texts: [code] });
      expect(sheetFor(`${code}-B`)).toMatchObject({ side: "back", texts: [`${code}-B`] });
    }
    for (const other of ["K7QMX2P4-2", "K7QMX2P", "K7QMX2P45", "K7QMX2P0", "K7QMX2PI", "k7qmx2p4"])
      expect(sheetFor(other)).toBeNull();
  });

  it.each([
    ["EXAMPLE", 89, 16],
    ["EXAMPLEB", 108, 20],
  ])("has every box of %s once, in a strip on the page", (code, each, strips) => {
    const side = sheetFor(code)!;
    const page = { x: 0, y: 0, width: side.width, height: side.height };
    expect(side.boxes.filter(({ kind }) => kind === "square")).toHaveLength(each);
    expect(side.boxes.filter(({ kind }) => kind === "digit")).toHaveLength(each);
    expect(new Set(side.boxes.map(({ id }) => id)).size).toBe(2 * each);
    expect(side.rows).toHaveLength(strips);
    expect(side.rows.filter(({ rect }) => !within(rect, page))).toEqual([]);
    const lost = side.boxes.filter(
      ({ block, row, rect }) =>
        !side.rows.some((one) => one.block === block && one.row === row && within(rect, one.rect)),
    );
    expect(lost).toEqual([]);
  });

  it("names the symptom squares by their places, and finds them under version 1's names", () => {
    expect(SHEET_MAP_VERSION).toBe(2);
    const now = sheetSide("back")
      .boxes.filter(({ block, field }) => block === "4" && field === "symptom")
      .map(({ id }) => id);
    expect(now).toEqual(["1", "2", "3", "4"].map((place) => `back.4.symptom.${place}`));
    const old = ["dizziness", "nausea", "breath", "swelling"].map((name) => `back.4.symptom.${name}`);
    expect(old.map((id) => boxIdNow(id, 1))).toEqual(now);
    expect(boxIdNow("front.1.pain.7", 1)).toBe("front.1.pain.7");
    expect(now.map((id) => boxIdNow(id, 2))).toEqual(now);
  });

  it("numbers a field's digits from left to right, whatever stands between them", () => {
    for (const side of [sheetFor("EXAMPLE")!, sheetFor("EXAMPLEB")!]) {
      const digits = side.boxes.filter(({ kind }) => kind === "digit");
      const nameOf = ({ block, field }: (typeof digits)[number]) => `${side.side}.${block}.${field}`;
      for (const field of new Set(digits.map(nameOf))) {
        const boxes = digits.filter((box) => nameOf(box) === field);
        expect(boxes.map(({ id }) => id)).toEqual(boxes.map((_, i) => `${field}.${i + 1}`));
        const lefts = boxes.map(({ rect }) => rect.x);
        expect(lefts).toEqual([...lefts].sort((a, b) => a - b));
      }
    }
  });
});

/** Each vital in each of its printed units. */
const unitsOf = (type: (typeof VITAL_TYPES)[number]) => {
  const measure = VITALS[type].fields.flatMap(({ unit }) => (typeof unit === "string" ? [unit] : []))[0];
  return measure ? UNIT_OPTIONS[measure] : [null];
};
/** Every set of vitals there is, in the app's order. `unit`: which of each one's units. */
const vitalSets = (unit: number): SheetSet["vitals"][] =>
  Array.from({ length: 2 ** VITAL_TYPES.length }, (_, bits) =>
    VITAL_TYPES.filter((_, i) => (bits >> i) & 1).map((type) => ({
      type,
      unit: unitsOf(type)[unit] ?? null,
    })),
  );
const SYMPTOMS = [0, 1, 4, 5, 6, 12, 18].flatMap((symptoms) =>
  [true, false].map((pain) => ({ symptoms, pain })),
);

const apart = (a: SheetRect, b: SheetRect) =>
  a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y;
/** What is wrong with a side: a box out of its strip or off the page, two things on one place, an id twice. */
const faults = (side: SheetSide) => {
  const wrong: string[] = [];
  const page = { x: 96, y: 96, width: side.width - 192, height: side.height - 192 };
  const strips = new Map(side.rows.map((row) => [`${row.block} ${row.row}`, row.rect]));
  for (const { block, row, id, rect } of side.boxes)
    if (!within(rect, strips.get(`${block} ${row}`)!) || !within(rect, page)) wrong.push(`${id} is out`);
  if (new Set(side.boxes.map(({ id }) => id)).size !== side.boxes.length) wrong.push("an id twice");
  for (const block of new Set(side.boxes.map((box) => box.block))) {
    const words =
      block === "handoff"
        ? [{ id: "next", rect: side.band!.next }]
        : side.checkIns
            .find((one) => one.block === block)!
            .words.map(({ name, rect }) => ({ id: name, rect }));
    const own = [...side.boxes.filter((box) => box.block === block), ...words];
    for (const [i, one] of own.entries()) {
      if (one.rect.width < 20 || one.rect.height < 20) wrong.push(`${one.id} is too small`);
      for (const other of own.slice(i + 1))
        if (!apart(one.rect, other.rect)) wrong.push(`${one.id} on ${other.id}`);
    }
  }
  const blocks = side.checkIns.map(({ rect }) => rect);
  if (side.band) blocks.push(side.band.handoff);
  for (const [i, rect] of blocks.entries()) {
    if (!within(rect, page)) wrong.push(`block ${i + 1} is off the page`);
    if (i && !apart(blocks[i - 1]!, rect)) wrong.push(`block ${i + 1} on the one before`);
  }
  return wrong;
};

describe("a chosen sheet", () => {
  const STANDARD: SheetSet = {
    symptoms: 4,
    pain: true,
    vitals: (["bloodPressure", "temperature", "spo2", "sleep"] as const).map((type) => ({
      type,
      unit: null,
    })),
  };
  const all = VITAL_TYPES.map((type) => ({ type }));

  it("of the standard's own set has the standard's boxes, each within a tenth of a millimeter", () => {
    for (const name of ["front", "back"] as const) {
      const [standard, chosen] = [sheetSide(name), sheetSide(name, STANDARD)];
      expect(chosen.boxes.map(({ id }) => id)).toEqual(standard.boxes.map(({ id }) => id));
      const off = chosen.boxes.map(({ rect }, i) => {
        const to = standard.boxes[i]!.rect;
        return Math.max(Math.abs(rect.x - to.x), Math.abs(rect.y - to.y)) / standard.unitsPerMm;
      });
      expect(Math.max(...off)).toBeLessThan(0.1);
    }
  });

  it.each([0, 1])(
    "of any set that fits has every box in its place and none on another, in unit %i",
    (unit) => {
      const wrong: string[] = [];
      for (const vitals of vitalSets(unit))
        for (const part of SYMPTOMS) {
          const set = { ...part, vitals };
          if (!fitsSheet(set)) continue;
          const sides = [sheetSide("front", set), sheetSide("back", set)];
          const counts = sheetCheckIns(set);
          const said = `${part.symptoms}${part.pain ? "+pain" : ""} ${vitals.map(({ type }) => type).join()}`;
          for (const side of sides) {
            if (side.checkIns.length !== counts[side.side]) wrong.push(`${said}: another count of check-ins`);
            wrong.push(...faults(side).map((fault) => `${said}: ${fault}`));
          }
          if (!["3,4", "2,3"].includes(sides.map(({ checkIns }) => checkIns.length).join()))
            wrong.push(`${said}: fewer check-ins`);
        }
      expect(wrong.slice(0, 10)).toEqual([]);
    },
  );

  it("gives any vitals two lines at most, and never another line for one taken away", () => {
    const lines = (vitals: SheetSet["vitals"]) => sheetLines({ symptoms: 0, pain: false, vitals });
    for (const vitals of vitalSets(0)) {
      expect(lines(vitals)).toBeLessThanOrEqual(2);
      for (const { type } of vitals)
        expect(lines(vitals.filter((one) => one.type !== type))).toBeLessThanOrEqual(lines(vitals));
    }
  });

  it("is full at six symptoms, pain and every vital; twelve symptoms leave one line of vitals", () => {
    expect(fitsSheet({ symptoms: 6, pain: true, vitals: all })).toBe(true);
    expect(fitsSheet({ symptoms: 7, pain: false, vitals: all })).toBe(false);
    expect(fitsSheet({ symptoms: 12, pain: true, vitals: all.slice(0, 4) })).toBe(true);
    expect(fitsSheet({ symptoms: 12, pain: true, vitals: all.slice(0, 5) })).toBe(false);
    // The most the server saves is the most that fits.
    expect(fitsSheet({ symptoms: SHEET_CHOICE_SYMPTOMS_MAX, pain: true, vitals: [] })).toBe(true);
    expect(fitsSheet({ symptoms: SHEET_CHOICE_SYMPTOMS_MAX + 1, pain: true, vitals: [] })).toBe(false);
  });

  it("leaves a part with nothing chosen out whole, and has a box for another vital until all are chosen", () => {
    const of = (set: SheetSet) => sheetSide("front", set);
    const words = (set: SheetSet) => of(set).checkIns[0]!.words.map(({ name }) => name);
    const none = { symptoms: 0, pain: false, vitals: [] };
    expect(new Set(of(none).rows.map(({ row }) => row))).toEqual(
      new Set(["when", "nutrition", "void", "handoff"]),
    );
    expect(words(none)).toEqual(["food", "moreNotes"]);
    expect(words({ ...none, pain: true })).toContain("otherSymptom");
    const every = all.map(({ type }) => ({ type, unit: null }));
    expect(words({ ...none, vitals: every })).not.toContain("otherVital");
    expect(words({ ...none, vitals: every.slice(1) })).toContain("otherVital");
  });

  it("keeps every other box where it is when a vital's unit changes", () => {
    const placed = (unit: number, but: string) =>
      sheetSide("front", { symptoms: 6, pain: true, vitals: vitalSets(unit).at(-1)! })
        .checkIns[0]!.labels.filter(({ name }) => name !== but)
        .map(({ name, x, y }) => `${name} ${x} ${y}`);
    expect(placed(1, "")).toEqual(placed(0, ""));
  });
});
