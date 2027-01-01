// Where every box of the printed Timeline sheet is: the booklet prints the sheet from it, and a photo of a filled
// one is read by it (the label check's sheetReader.ts). The front and the back of the accepted sheet (version 4 of
// 31 December 2026), and no other. The places were measured once off the drawing. All are in its own units, 2112
// across the paper's long edge, from its top left.
//
// A box's id is its name for good (`front.1.pain.7`, `back.4.void`): kept scans are scored by it across builds.
// When a place or an id changes, `SHEET_MAP_VERSION` changes with it, and `boxIdNow` knows the old id. The boxes
// for words (other symptom, other vital, food or drink, notes, what the next person needs to know, new to-dos) are
// left out: nothing reads them.
//
// Nothing is imported here, so Node can read it.

export const SHEET_MAP_VERSION = 2;

/** Units a millimetre: a Letter page, 279.4 mm across. */
const UNITS_PER_MM = 2112 / 279.4;

export type SheetRect = { x: number; y: number; width: number; height: number };
export type SheetSideName = "front" | "back";
/** A check-in, from the top, or the front's shift handoff. */
export type SheetBlock = "1" | "2" | "3" | "4" | "handoff";
/** The strip of the sheet a box is shown in. */
export type SheetRowKind = "when" | "symptoms" | "vitals" | "nutrition" | "void" | "handoff";

export type SheetBox = {
  id: string;
  kind: "square" | "digit";
  rect: SheetRect;
  block: SheetBlock;
  row: SheetRowKind;
  field: string;
  /** What it is, in words. */
  name: string;
};
/** A strip of the page: `rect` is the part of the page it shows. */
export type SheetRow = { id: string; block: SheetBlock; row: SheetRowKind; name: string; rect: SheetRect };
export type SheetCorner = "topLeft" | "topRight" | "bottomLeft" | "bottomRight";
export type SheetSide = {
  side: SheetSideName;
  /** What this side's two codes may say. */
  texts: readonly string[];
  width: number;
  height: number;
  unitsPerMm: number;
  /** The two codes, each with its quiet zone: 4 parts on every side of the symbol's 21. */
  codes: readonly SheetRect[];
  /** The four corner marks: one is solid, which tells the way up. */
  marks: readonly { corner: SheetCorner; rect: SheetRect; solid: boolean }[];
  rows: readonly SheetRow[];
  boxes: readonly SheetBox[];
};

const at = (x: number, y: number, width: number, height: number): SheetRect => ({ x, y, width, height });

/** From one box of a run to the next. */
const PITCH = 49.094;
const run = (first: number, count: number) => Array.from({ length: count }, (_, i) => first + PITCH * i);

/** One field of a block: `xs` its boxes from the left, `y` from the block's top. */
type Field = {
  field: string;
  row: SheetRowKind;
  name: string;
  y: number;
  xs: readonly number[];
  /** A square's own word, in the id and in words, one a box. None: a field of digits, named by their places. */
  options?: readonly (readonly [id: string, name: string])[];
  /** The field is one square alone: its id has no last part. */
  alone?: true;
};

// The initials printed on the test sheet; by their places in the ids, since another family's are others.
const PEOPLE = [
  ["1", "AA"],
  ["2", "BO"],
  ["3", "CD"],
] as const;
const HALVES = [
  ["am", "AM"],
  ["pm", "PM"],
] as const;

const CHECK_IN_TOPS = [254.69, 538.13, 821.56, 1105];
const CHECK_IN: readonly Field[] = [
  { field: "date", row: "when", name: "Date", y: 26.9, xs: [114.63, 163.72, 224.91, 274] },
  { field: "time", row: "when", name: "Time", y: 109.28, xs: [114.63, 163.72, 224.91, 274] },
  { field: "half", row: "when", name: "Time", y: 135.75, xs: run(334.44, 2), options: HALVES },
  { field: "by", row: "when", name: "Written by", y: 191.65, xs: run(217.56, 3), options: PEOPLE },
  {
    field: "symptom",
    row: "symptoms",
    name: "Symptoms",
    y: 9.53,
    xs: [559.09, 732.94, 906.78, 1080.63],
    options: [
      // By their places: each sheet prints its own person's symptoms there.
      ["1", "Symptom 1"],
      ["2", "Symptom 2"],
      ["3", "Symptom 3"],
      ["4", "Symptom 4"],
    ],
  },
  {
    field: "pain",
    row: "symptoms",
    name: "Pain",
    y: 66.56,
    xs: run(621.03, 11),
    options: Array.from({ length: 11 }, (_, i) => [String(i), String(i)] as const),
  },
  { field: "bpTop", row: "vitals", name: "Blood pressure, top", y: 124.72, xs: run(559.09, 3) },
  { field: "bpBottom", row: "vitals", name: "Blood pressure, bottom", y: 124.72, xs: run(718.47, 3) },
  { field: "temperature", row: "vitals", name: "Temperature", y: 124.72, xs: [871.81, 920.91, 970, 1031.19] },
  { field: "oxygen", row: "vitals", name: "Oxygen", y: 124.72, xs: run(1109.06, 3) },
  { field: "sleep", row: "vitals", name: "Sleep hours", y: 124.72, xs: run(1285.63, 2) },
  {
    field: "sleepHalf",
    row: "vitals",
    name: "Sleep hours, + ½",
    y: 151.19,
    xs: [1388.38],
    alone: true,
  },
  {
    field: "amount",
    row: "nutrition",
    name: "How much they had",
    y: 236.87,
    xs: run(1201.03, 5),
    options: [
      ["none", "None"],
      ["quarter", "¼"],
      ["half", "½"],
      ["most", "¾"],
      ["all", "All"],
    ],
  },
  { field: "calories", row: "nutrition", name: "Calories", y: 210.4, xs: run(1447.25, 4) },
  { field: "void", row: "void", name: "Void this row", y: 12.34, xs: [1972.47], alone: true },
];

const HANDOFF_TOP = 1105;
const HANDOFF: readonly Field[] = [
  { field: "date", row: "handoff", name: "Date", y: 55.66, xs: [113.09, 162.19, 223.38, 272.47] },
  { field: "time", row: "handoff", name: "Time", y: 55.66, xs: [336.69, 385.78, 446.97, 496.06] },
  { field: "half", row: "handoff", name: "Time", y: 82.13, xs: run(556.5, 2), options: HALVES },
  { field: "from", row: "handoff", name: "From", y: 138.78, xs: run(192.44, 3), options: PEOPLE },
  { field: "to", row: "handoff", name: "To", y: 195.44, xs: run(192.44, 3), options: PEOPLE },
];

/** The check-in's strips, from its top. */
const STRIPS: readonly (readonly [SheetRowKind, string, SheetRect])[] = [
  ["when", "When", at(98, 2, 332.59, 274.16)],
  ["symptoms", "Symptoms", at(430.59, 2, 1220.59, 104.31)],
  ["vitals", "Vitals", at(430.59, 106.31, 1220.59, 86.16)],
  ["nutrition", "Nutrition", at(430.59, 192.47, 1220.59, 83.69)],
  ["void", "Void this row", at(1829.34, 2, 184.66, 52.91)],
];

const boxesOf = (side: SheetSideName, block: SheetBlock, top: number, fields: readonly Field[]) =>
  fields.flatMap(({ field, row, name, y, xs, options, alone }) =>
    xs.map((x, i): SheetBox => {
      const option = options?.[i];
      const square = !!option || !!alone;
      return {
        id: [side, block, field, ...(alone ? [] : [option?.[0] ?? String(i + 1)])].join("."),
        kind: square ? "square" : "digit",
        rect: square ? at(x, top + y, 30.22, 30.22) : at(x, top + y, 41.56, 56.69),
        block,
        row,
        field,
        name: option ? `${name}: ${option[1]}` : alone ? name : `${name}, digit ${i + 1}`,
      };
    }),
  );

function makeSide(side: SheetSideName, texts: readonly string[], checkIns: number): SheetSide {
  const rows: SheetRow[] = [];
  const boxes: SheetBox[] = [];
  for (const [i, top] of CHECK_IN_TOPS.slice(0, checkIns).entries()) {
    const block = String(i + 1) as SheetBlock;
    for (const [row, name, { x, y, width, height }] of STRIPS)
      rows.push({ id: `${side}.${block}.${row}`, block, row, name, rect: at(x, top + y, width, height) });
    boxes.push(...boxesOf(side, block, top, CHECK_IN));
  }
  if (side === "front") {
    // As far as its boxes go: the words' space beside them isn't shown.
    const rect = at(96, HANDOFF_TOP, 564, 272.13);
    rows.push({
      id: `${side}.handoff.handoff`,
      block: "handoff",
      row: "handoff",
      name: "Shift handoff",
      rect,
    });
    boxes.push(...boxesOf(side, "handoff", HANDOFF_TOP, HANDOFF));
  }
  const solid: SheetCorner = side === "front" ? "topLeft" : "topRight";
  const mark = (corner: SheetCorner, x: number, y: number) => ({
    corner,
    rect: at(x, y, 37.78, 37.78),
    solid: corner === solid,
  });
  return {
    side,
    texts,
    width: 2112,
    height: 1632,
    unitsPerMm: UNITS_PER_MM,
    codes: [at(side === "front" ? 1864.84 : 1845.97, 96, 151.16, 151.16), at(96, 1384.84, 151.16, 151.16)],
    marks: [
      mark("topLeft", 73.34, 73.34),
      mark("topRight", 2000.88, 73.34),
      mark("bottomLeft", 73.34, 1520.88),
      mark("bottomRight", 2000.88, 1520.88),
    ],
    rows,
    boxes,
  };
}

const SIDES = [
  makeSide("front", ["7KQ4M2XP", "EXAMPLE"], 3),
  makeSide("back", ["7KQ4M2XP-B", "EXAMPLEB"], 4),
];

/** The front or the back, by name. */
export const sheetSide = (name: SheetSideName): SheetSide => SIDES[name === "front" ? 0 : 1] as SheetSide;

/** The places of the four symptoms version 1 named its squares by, in the drawn order. */
const DRAWN_SYMPTOMS = ["dizziness", "nausea", "breath", "swelling"];

/** What a box kept under `mapVersion` is called now. */
export const boxIdNow = (id: string, mapVersion: number): string => {
  if (mapVersion !== 1) return id;
  const [, start, name = ""] = /^(.+\.symptom\.)(\w+)$/.exec(id) ?? [];
  const place = DRAWN_SYMPTOMS.indexOf(name);
  return start && place >= 0 ? `${start}${place + 1}` : id;
};

/** A print's own code (`newSheetCode`'s shape, written again here since this file imports nothing), `-B` on the back. */
const PRINTED = /^[23456789A-HJKMNP-Z]{8}(-B)?$/;

/**
 * The side of the sheet a code names; null for a code of no Timeline sheet. A to-do list's first sheet has a code of
 * the same shape and would be taken for a Timeline's front: only the print's record tells them apart.
 */
export const sheetFor = (code: string): SheetSide | null => {
  const known = SIDES.find(({ texts }) => texts.includes(code));
  if (known) return known;
  const printed = PRINTED.exec(code);
  return printed && { ...sheetSide(printed[1] ? "back" : "front"), texts: [code] };
};
