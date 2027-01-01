// Where everything on the printed Timeline sheet is: the booklet prints the sheet from it, and a photo of a filled
// one is read by it (the label check's sheetReader.ts). The standard sheet is the accepted one (version 4 of
// 31 December 2026), its places measured once off the drawing; a family's own choice of symptoms and vitals is laid
// out by the rule below, from the set alone, never from how long a name is. All are in the drawing's own units, 2112
// across the paper's long edge, from its top left.
//
// A box's id is its name for good (`front.1.pain.7`, `back.4.void`): kept scans are scored by it across builds.
// When a place or an id changes, the version changes with it, and `boxIdNow` knows the old id. The boxes for words
// (other symptom, other vital, food or drink, more notes, what the next person needs to know, new to-dos) are kept
// apart from the boxes: nothing reads them.
//
// Nothing is imported here at run time, so Node can read it.

import type { VitalType } from "@caretook/data/schema";

/**
 * The layout of the standard sheet, and of a chosen one: what a print's record says it was laid out by. The two count
 * in one line, so the next change to either takes the next free number.
 */
export const SHEET_MAP_VERSION = 2;
export const CHOSEN_SHEET_VERSION = 3;

/** Units a millimeter: a Letter page, 279.4 mm across. */
const UNITS_PER_MM = 2112 / 279.4;
const mm = (millimeters: number) => millimeters * UNITS_PER_MM;

export type SheetRect = { x: number; y: number; width: number; height: number };
export type SheetSideName = "front" | "back";
/** A check-in, from the top, or the front's shift handoff. */
export type SheetBlock = "1" | "2" | "3" | "4" | "handoff";
/** The strip of the sheet a box is shown in. */
export type SheetRowKind = "when" | "symptoms" | "vitals" | "nutrition" | "void" | "handoff";

/** What a check-in has room for: how many symptom squares, the pain strip, and the vitals, each in its printed unit. */
export type SheetSet = {
  symptoms: number;
  pain: boolean;
  /** In the sheet's order. `unit`: as the record keeps it; null where a vital has only one. */
  vitals: readonly { type: VitalType; unit: string | null }[];
};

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

/** Printed words, by what they say: the top left of their line, and the room they have. */
export type SheetLabelName =
  | "date"
  | "time"
  | "writtenBy"
  | "symptoms"
  | "pain"
  | "otherSymptom"
  | "vitals"
  | "otherVital"
  | "nutrition"
  | "food"
  | "amount"
  | "calories"
  | "moreNotes"
  | "notes"
  | "void"
  | VitalType;
export type SheetLabelPlace = { name: SheetLabelName; x: number; y: number; width: number };
/** The unit beside a vital's digits. */
export type SheetUnitPlace = { type: VitalType; x: number; y: number; width: number };
/** What parts two fields of digits: its middle, and the top of its line. */
export type SheetSign = { sign: "/" | ":" | "."; x: number; y: number };
/** A box for words; `moreNotes` is an open strip. */
export type SheetWords = { name: "otherSymptom" | "otherVital" | "food" | "moreNotes"; rect: SheetRect };

/** One check-in, all it has but its boxes. */
export type SheetCheckIn = {
  block: SheetBlock;
  rect: SheetRect;
  /** Each symptom's name, beside its square. */
  names: readonly SheetRect[];
  labels: readonly SheetLabelPlace[];
  units: readonly SheetUnitPlace[];
  signs: readonly SheetSign[];
  words: readonly SheetWords[];
};
/** The front's foot: the shift handoff with its box for words, and the new to-dos with the height of each one's box. */
export type SheetBand = { handoff: SheetRect; next: SheetRect; newTodos: SheetRect; newTodoHeight: number };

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
  checkIns: readonly SheetCheckIn[];
  /** Null on the back. */
  band: SheetBand | null;
};

const at = (x: number, y: number, width: number, height: number): SheetRect => ({ x, y, width, height });

const SQUARE = 30.22;
const DIGIT = { width: 41.56, height: 56.69 };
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

// ---------------------------------------------------------------------------
// The parts every check-in has: who and when on the left, notes on the right.
// ---------------------------------------------------------------------------

const WHEN: readonly Field[] = [
  { field: "date", row: "when", name: "Date", y: 26.9, xs: [114.63, 163.72, 224.91, 274] },
  { field: "time", row: "when", name: "Time", y: 109.28, xs: [114.63, 163.72, 224.91, 274] },
  { field: "half", row: "when", name: "Time", y: 135.75, xs: run(334.44, 2), options: HALVES },
  { field: "by", row: "when", name: "Written by", y: 191.65, xs: run(217.56, 3), options: PEOPLE },
];
const VOID: Field = {
  field: "void",
  row: "void",
  name: "Void this row",
  y: 12.34,
  xs: [1972.47],
  alone: true,
};
const EDGE_LABELS: readonly SheetLabelPlace[] = [
  { name: "date", x: 114.6, y: 7.5, width: 312 },
  { name: "time", x: 114.6, y: 89.9, width: 200 },
  { name: "writtenBy", x: 114.6, y: 196, width: 100 },
  { name: "notes", x: 1666.8, y: 15.5, width: 155 },
  { name: "void", x: 1834, y: 16.4, width: 127 },
];
const EDGE_SIGNS: readonly SheetSign[] = [
  { sign: "/", x: 209.3, y: 34.9 },
  { sign: ":", x: 210.3, y: 117.3 },
];

/** A check-in's border, which its strips stand inside. */
const BORDER = 2;
/** What a first strip with words over its boxes keeps from the border. */
const CLEAR = 6;
/** The middle of a check-in, where the strips of what was chosen are: from its heading to its right edge. */
const MIDDLE = { x: 430.59, width: 1220.59, headingX: 444.2, headingWidth: 114 };
/** Where the strips' own parts start and end, across. */
const LEFT = 559.09;
const RIGHT = 1636.1;
/** From a strip's top to its heading. */
const HEADING = 7.8;

// ---------------------------------------------------------------------------
// Symptoms: squares with a name each, pain's strip, and a box for another.
// ---------------------------------------------------------------------------

/** Six to a line, a line this far under the one before. */
const SYMPTOMS_A_LINE = 6;
const SYMPTOM_LINE = mm(5);
const SYMPTOM_XS = [559.09, 732.94, 906.78, 1080.63, 1254.48, 1428.33];
/** The most symptoms, and with them pain, for which the accepted sheet's own places hold. */
const ACCEPTED_SYMPTOMS = 4;
/** A symptom's name: its room across, its two lines' height, and how far right of its square it starts. */
export const SYMPTOM_NAME = { width: mm(15.3), height: SYMPTOM_LINE, x: 39.3 };
/** A strip of one line; each line more adds `SYMPTOM_LINE`. */
const SYMPTOMS_HEIGHT = 104.31;
/** From the strip's top, with one line of symptoms. */
const SYMPTOM_Y = 7.53;
const PAIN_Y = 64.56;

/** The lines of a check-in the symptoms and pain take. */
const symptomLines = ({ symptoms, pain }: Pick<SheetSet, "symptoms" | "pain">) =>
  symptoms || pain ? Math.max(1, Math.ceil(symptoms / SYMPTOMS_A_LINE)) : 0;

/** What a strip holds, its places from the check-in's top. */
type Strip = {
  row: SheetRowKind | "moreNotes";
  height: number;
  fields: Field[];
  names?: SheetRect[];
  labels: SheetLabelPlace[];
  units?: SheetUnitPlace[];
  signs?: SheetSign[];
  words: SheetWords[];
};

const heading = (name: SheetLabelName, top: number): SheetLabelPlace => ({
  name,
  x: MIDDLE.headingX,
  y: top + HEADING,
  width: MIDDLE.headingWidth,
});

function symptomStrip({ symptoms, pain }: SheetSet, top: number): Strip {
  const lines = symptomLines({ symptoms, pain });
  const more = (lines - 1) * SYMPTOM_LINE;
  const squares = Array.from({ length: symptoms }, (_, i) => ({
    x: SYMPTOM_XS[i % SYMPTOMS_A_LINE]!,
    y: top + SYMPTOM_Y + Math.floor(i / SYMPTOMS_A_LINE) * SYMPTOM_LINE,
  }));
  const painY = top + PAIN_Y + more;
  const accepted = pain && symptoms <= ACCEPTED_SYMPTOMS;
  const otherLeft = pain ? 1195 : LEFT;
  // Under the squares, its words beside it: lower than the accepted sheet's, its foot at the pain squares' foot.
  const otherBox = accepted
    ? at(1274.1, top + 38.1, 362, 56.7)
    : at(otherLeft + 151, painY + SQUARE - mm(6.7), RIGHT - otherLeft - 151, mm(6.7));
  return {
    row: "symptoms",
    height: SYMPTOMS_HEIGHT + more,
    fields: [
      // A field a line, since a field's boxes stand side by side. By their places: each sheet prints its own there.
      ...Array.from({ length: Math.ceil(symptoms / SYMPTOMS_A_LINE) }, (_, line): Field => {
        const from = line * SYMPTOMS_A_LINE;
        const own = squares.slice(from, from + SYMPTOMS_A_LINE);
        return {
          field: "symptom",
          row: "symptoms",
          name: "Symptoms",
          y: own[0]!.y,
          xs: own.map(({ x }) => x),
          options: own.map((_, i) => [String(from + i + 1), `Symptom ${from + i + 1}`] as const),
        };
      }),
      ...(pain
        ? [
            {
              field: "pain",
              row: "symptoms" as const,
              name: "Pain",
              y: painY,
              xs: run(621.03, 11),
              options: Array.from({ length: 11 }, (_, i) => [String(i), String(i)] as const),
            },
          ]
        : []),
    ],
    names: squares.map(({ x, y }) =>
      at(x + SYMPTOM_NAME.x, y + (SQUARE - SYMPTOM_NAME.height) / 2, SYMPTOM_NAME.width, SYMPTOM_NAME.height),
    ),
    labels: [
      heading("symptoms", top),
      ...(pain ? [{ name: "pain" as const, x: LEFT, y: painY + 1.94, width: 60 }] : []),
      accepted
        ? { name: "otherSymptom", x: 1274.1, y: top + 18.7, width: 362 }
        : { name: "otherSymptom", x: otherLeft, y: painY + 5, width: 147 },
    ],
    words: [{ name: "otherSymptom", rect: otherBox }],
  };
}

// ---------------------------------------------------------------------------
// Vitals: each in a box of its own fixed width, the same in every unit.
// ---------------------------------------------------------------------------

/** A line of vitals, and the room between two of them. */
const VITALS_WIDTH = mm(143);
const VITAL_GAP = mm(1.8);
const VITAL_LINE = mm(11.4);
/** The least width of the box for another vital. */
const OTHER_VITAL = mm(20);
/** From a line's top to its digits, and from a digit's top to what stands by it. */
const DIGITS_Y = 18.41;
const LABEL_Y = -19.4;
const SIGN_Y = 8;
const UNIT_Y = 34.7;
const HALF_Y = 26.47;

/** A vital's boxes, from its left. */
type VitalForm = {
  digits: { field: string; name: string; xs: readonly number[] }[];
  square?: { field: string; name: string; x: number };
  sign?: { sign: SheetSign["sign"]; x: number };
  /** Its unit's left; none: nothing stands beside the digits. */
  unitX?: number;
};
const digits = (field: string, name: string, xs: readonly number[]) => ({ field, name, xs });
/** The digit after a slash or a point, from the first of `before`. */
const after = (before: number) => 159.38 - PITCH * (3 - before);
/** Whole numbers, the unit beside them. */
const whole = (field: string, name: string, count: number): VitalForm => ({
  digits: [digits(field, name, run(0, count))],
  unitX: PITCH * (count - 1) + 46.06,
});
/** A number with one digit after its point, the unit beside it. */
const tenths = (field: string, name: string, before: number): VitalForm => ({
  digits: [digits(field, name, [...run(0, before), after(before)])],
  sign: { sign: ".", x: 144.7 - PITCH * (3 - before) },
  unitX: after(before) + 46.12,
});

/**
 * Each vital by the app's own type: its width in millimeters, and its boxes, named by their fields. `unit` is the
 * printed one. The one place the two names of a vital meet.
 */
const VITAL_FORMS: Record<VitalType, { width: number; form: (unit: string | null) => VitalForm }> = {
  bloodPressure: {
    width: 39.6,
    form: () => ({
      digits: [
        digits("bpTop", "Blood pressure, top", run(0, 3)),
        digits("bpBottom", "Blood pressure, bottom", run(after(3), 3)),
      ],
      sign: { sign: "/", x: 143.8 },
    }),
  },
  heartRate: { width: 24.1, form: () => whole("heartRate", "Heart rate", 3) },
  temperature: { width: 29.6, form: () => tenths("temperature", "Temperature", 3) },
  spo2: { width: 21.6, form: () => whole("oxygen", "Oxygen", 3) },
  respiratoryRate: { width: 17.6, form: () => whole("breathing", "Breathing rate", 2) },
  weight: { width: 30.2, form: () => tenths("weight", "Weight", 3) },
  bloodGlucose: {
    width: 29.1,
    form: (unit) =>
      unit === "mmol/L" ? tenths("glucose", "Blood sugar", 2) : whole("glucose", "Blood sugar", 3),
  },
  bowelMovement: {
    width: 21,
    form: () => ({
      digits: [digits("bowelType", "Bowel movement, type", [68])],
      square: { field: "bowel", name: "Bowel movement, had one", x: 15.1 },
      unitX: 114,
    }),
  },
  urineOutput: {
    width: 31.8,
    form: (unit) =>
      unit === "fl oz" ? tenths("urine", "Urine output", 3) : whole("urine", "Urine output", 4),
  },
  sleep: {
    width: 17.6,
    form: () => ({
      digits: [digits("sleep", "Sleep hours", run(0, 2))],
      square: { field: "sleepHalf", name: "Sleep hours, + ½", x: 102.75 },
    }),
  },
};
const VITAL_COUNT = Object.keys(VITAL_FORMS).length;
const widthOf = (type: VitalType) => mm(VITAL_FORMS[type].width);

/** The vitals a line each, in order, a line filled before the next; and the line with the box for another, if any. */
function vitalLines(types: readonly VitalType[]): { lines: VitalType[][]; other: number | null } {
  if (!types.length) return { lines: [], other: null };
  const lines: VitalType[][] = [];
  const used = (line: readonly VitalType[]) => line.reduce((sum, type) => sum + widthOf(type) + VITAL_GAP, 0);
  for (const type of types) {
    const last = lines.at(-1);
    if (last && used(last) + widthOf(type) <= VITALS_WIDTH) last.push(type);
    else lines.push([type]);
  }
  if (types.length === VITAL_COUNT) return { lines, other: null };
  const other = lines.map((line) => VITALS_WIDTH - used(line) >= OTHER_VITAL).lastIndexOf(true);
  return other < 0 ? { lines: [...lines, []], other: lines.length } : { lines, other };
}

/** `lefts`: where each vital of the first line starts, and the box for another; none: as the widths add up. */
function vitalStrip({ vitals }: SheetSet, top: number, lefts?: readonly number[]): Strip {
  const { lines, other } = vitalLines(vitals.map(({ type }) => type));
  const unitOf = new Map(vitals.map(({ type, unit }) => [type, unit]));
  const strip: Strip & Required<Pick<Strip, "units" | "signs">> = {
    row: "vitals",
    height: VITAL_LINE * lines.length,
    fields: [],
    labels: [heading("vitals", top)],
    units: [],
    signs: [],
    words: [],
  };
  for (const [n, line] of lines.entries()) {
    const y = top + VITAL_LINE * n + DIGITS_Y;
    let x = LEFT;
    for (const [i, type] of line.entries()) {
      x = lefts?.[i] ?? x;
      const unit = unitOf.get(type) ?? null;
      const { digits: runs, square, sign, unitX } = VITAL_FORMS[type].form(unit);
      const room = widthOf(type) + VITAL_GAP;
      for (const { field, name, xs } of runs)
        strip.fields.push({ field, row: "vitals", name, y, xs: xs.map((one) => x + one) });
      if (square)
        strip.fields.push({
          field: square.field,
          row: "vitals",
          name: square.name,
          y: y + HALF_Y,
          xs: [x + square.x],
          alone: true,
        });
      if (sign) strip.signs.push({ sign: sign.sign, x: x + sign.x, y: y + SIGN_Y });
      if (unitX !== undefined) strip.units.push({ type, x: x + unitX, y: y + UNIT_Y, width: room - unitX });
      strip.labels.push({ name: type, x, y: y + LABEL_Y, width: room });
      x += room;
    }
    if (n !== other) continue;
    x = lefts?.[line.length] ?? x;
    strip.labels.push({ name: "otherVital", x, y: y + LABEL_Y, width: RIGHT - x });
    strip.words.push({ name: "otherVital", rect: at(x, y, RIGHT - x, 56.7) });
  }
  return strip;
}

// ---------------------------------------------------------------------------
// Nutrition, always there, and the room left over.
// ---------------------------------------------------------------------------

const NUTRITION_HEIGHT = mm(11);
/** Room left this high is a strip for more notes; less makes the food's box taller, and a little goes nowhere. */
const MORE_NOTES = mm(8);
const TALLER = mm(1.5);
/** From a strip's foot, or the line under it, up to its boxes' foot. */
const FOOT = 9.06;

function nutritionStrip(top: number, height: number, taller: boolean): Strip {
  // All but a taller food box stand from the strip's foot.
  const digitsY = top + height - FOOT - 56.7;
  const foodY = taller ? top + 22.7 : digitsY;
  return {
    row: "nutrition",
    height,
    fields: [
      {
        field: "amount",
        row: "nutrition",
        name: "How much they had",
        y: digitsY + HALF_Y,
        xs: run(1201.03, 5),
        options: [
          ["none", "None"],
          ["quarter", "¼"],
          ["half", "½"],
          ["most", "¾"],
          ["all", "All"],
        ],
      },
      { field: "calories", row: "nutrition", name: "Calories", y: digitsY, xs: run(1447.25, 4) },
    ],
    labels: [
      heading("nutrition", top),
      { name: "food", x: LEFT, y: foodY + LABEL_Y, width: 620 },
      { name: "amount", x: 1201, y: digitsY - 10.3, width: 240 },
      { name: "calories", x: 1447.3, y: digitsY + LABEL_Y, width: 200 },
    ],
    words: [{ name: "food", rect: at(LEFT, foodY, 622.3, top + height - FOOT - foodY) }],
  };
}

// ---------------------------------------------------------------------------
// A check-in, and how many a side has.
// ---------------------------------------------------------------------------

/** The most lines of symptoms and vitals a check-in has room for. */
const MOST_LINES = 3;
/** Lines up to which a check-in is the accepted sheet's height. */
const SHORT_LINES = 2;
const FIRST_TOP = 254.69;
const SHORT = { front: 3, back: 4, height: 278.17, tops: [FIRST_TOP, 538.13, 821.56, 1105] };
const TALL_PITCH = mm(49.3 + 0.7);
const TALL = {
  front: 2,
  back: 3,
  height: mm(49.3),
  tops: [FIRST_TOP, FIRST_TOP + TALL_PITCH, FIRST_TOP + 2 * TALL_PITCH],
};

type SheetAmounts = Pick<SheetSet, "symptoms" | "pain"> & { vitals: readonly { type: VitalType }[] };
/** How many lines of a check-in its symptoms and vitals take together. */
export const sheetLines = (set: SheetAmounts) =>
  symptomLines(set) + vitalLines(set.vitals.map(({ type }) => type)).lines.length;
/** Whether a check-in has room for them all. */
export const fitsSheet = (set: SheetAmounts) => sheetLines(set) <= MOST_LINES;
/** How many check-ins each side has. */
export const sheetCheckIns = (set: SheetAmounts) => {
  const { front, back } = sheetLines(set) <= SHORT_LINES ? SHORT : TALL;
  return { front, back };
};

/** The vitals of the standard sheet. */
export const STANDARD_VITALS = ["bloodPressure", "temperature", "spo2", "sleep"] as const;
const STANDARD: SheetSet = {
  symptoms: ACCEPTED_SYMPTOMS,
  pain: true,
  vitals: STANDARD_VITALS.map((type) => ({ type, unit: null })),
};
/** Where the accepted sheet's vitals start, and its box for another. */
const STANDARD_LEFTS = [559.09, 871.81, 1109.06, 1285.63, 1432.2];

/** The strips of a check-in from the top, each with where it starts. */
function strips(set: SheetSet, height: number, lefts?: readonly number[]): (Strip & { top: number })[] {
  const made: (Strip & { top: number })[] = [];
  // Symptoms stand clear of the border; the words over another strip's boxes would touch it.
  let top = symptomLines(set) ? BORDER : BORDER + CLEAR;
  const add = (strip: Strip) => {
    made.push({ ...strip, top });
    top += strip.height;
  };
  if (symptomLines(set)) add(symptomStrip(set, top));
  if (set.vitals.length) add(vitalStrip(set, top, lefts));
  const foot = height - BORDER;
  const left = foot - top - NUTRITION_HEIGHT;
  if (left < MORE_NOTES) {
    add(nutritionStrip(top, foot - top, left >= TALLER));
    return made;
  }
  add(nutritionStrip(top, NUTRITION_HEIGHT, false));
  add({
    row: "moreNotes",
    height: foot - top,
    fields: [],
    labels: [{ ...heading("moreNotes", top), width: 300 }],
    words: [{ name: "moreNotes", rect: at(MIDDLE.x, top, MIDDLE.width, foot - top) }],
  });
  return made;
}

const ROW_NAMES: Record<SheetRowKind, string> = {
  when: "When",
  symptoms: "Symptoms",
  vitals: "Vitals",
  nutrition: "Nutrition",
  void: "Void this row",
  handoff: "Shift handoff",
};

const HANDOFF: readonly Field[] = [
  { field: "date", row: "handoff", name: "Date", y: 55.66, xs: [113.09, 162.19, 223.38, 272.47] },
  { field: "time", row: "handoff", name: "Time", y: 55.66, xs: [336.69, 385.78, 446.97, 496.06] },
  { field: "half", row: "handoff", name: "Time", y: 82.13, xs: run(556.5, 2), options: HALVES },
  { field: "from", row: "handoff", name: "From", y: 138.78, xs: run(192.44, 3), options: PEOPLE },
  { field: "to", row: "handoff", name: "To", y: 195.44, xs: run(192.44, 3), options: PEOPLE },
];
/** The foot of the front's last boxes, where the back's last check-in ends too. */
const BAND_FOOT = 1377.13;

const boxesOf = (side: SheetSideName, block: SheetBlock, top: number, fields: readonly Field[]) =>
  fields.flatMap(({ field, row, name, y, xs, options, alone }) =>
    xs.map((x, i): SheetBox => {
      const option = options?.[i];
      const square = !!option || !!alone;
      return {
        id: [side, block, field, ...(alone ? [] : [option?.[0] ?? String(i + 1)])].join("."),
        kind: square ? "square" : "digit",
        rect: square ? at(x, top + y, SQUARE, SQUARE) : at(x, top + y, DIGIT.width, DIGIT.height),
        block,
        row,
        field,
        name: option ? `${name}: ${option[1]}` : alone ? name : `${name}, digit ${i + 1}`,
      };
    }),
  );

/** `places` moved down the page. */
const down = <T extends { y: number }>(places: readonly T[], top: number): T[] =>
  places.map((one) => ({ ...one, y: one.y + top }));

function makeSide(
  side: SheetSideName,
  texts: readonly string[],
  set: SheetSet,
  lefts?: readonly number[],
): SheetSide {
  const { height, tops, ...counts } = sheetLines(set) <= SHORT_LINES ? SHORT : TALL;
  const made = strips(set, height, lefts);
  const fields = [...WHEN, ...made.flatMap((strip) => strip.fields), VOID];
  const inner = height - 2 * BORDER;
  const stripRows: (readonly [SheetRowKind, SheetRect])[] = [
    ["when", at(98, BORDER, 332.59, inner)],
    ...made.flatMap((strip) =>
      strip.row === "moreNotes"
        ? []
        : [[strip.row, at(MIDDLE.x, strip.top, MIDDLE.width, strip.height)] as const],
    ),
    ["void", at(1829.34, BORDER, 184.66, 52.91)],
  ];

  const rows: SheetRow[] = [];
  const boxes: SheetBox[] = [];
  const checkIns: SheetCheckIn[] = [];
  for (const [i, top] of tops.slice(0, counts[side]).entries()) {
    const block = String(i + 1) as SheetBlock;
    for (const [row, rect] of stripRows)
      rows.push({
        id: `${side}.${block}.${row}`,
        block,
        row,
        name: ROW_NAMES[row],
        rect: { ...rect, y: top + rect.y },
      });
    boxes.push(...boxesOf(side, block, top, fields));
    checkIns.push({
      block,
      rect: at(96, top, 1920, height),
      names: down(
        made.flatMap((strip) => strip.names ?? []),
        top,
      ),
      labels: down([...EDGE_LABELS, ...made.flatMap((strip) => strip.labels)], top),
      units: down(
        made.flatMap((strip) => strip.units ?? []),
        top,
      ),
      signs: down([...EDGE_SIGNS, ...made.flatMap((strip) => strip.signs ?? [])], top),
      words: made.flatMap((strip) =>
        strip.words.map(({ name, rect }) => ({ name, rect: { ...rect, y: top + rect.y } })),
      ),
    });
  }

  let band: SheetBand | null = null;
  if (side === "front") {
    const top = tops[counts.front] ?? BAND_FOOT;
    const high = BAND_FOOT - top;
    band = {
      handoff: at(96, top, 990.2, high),
      next: at(672.4, top + 55.7, 396.7, high - 64.33),
      newTodos: at(1091.5, top, 924.5, high),
      newTodoHeight: (high - mm(12)) / 3,
    };
    // As far as its boxes go: the words' space beside them isn't shown.
    rows.push({
      id: `${side}.handoff.handoff`,
      block: "handoff",
      row: "handoff",
      name: ROW_NAMES.handoff,
      rect: at(96, top, 564, high),
    });
    boxes.push(...boxesOf(side, "handoff", top, HANDOFF));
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
    checkIns,
    band,
  };
}

const TEXTS = { front: ["7KQ4M2XP", "EXAMPLE"], back: ["7KQ4M2XP-B", "EXAMPLEB"] } as const;
const SIDES = [
  makeSide("front", TEXTS.front, STANDARD, STANDARD_LEFTS),
  makeSide("back", TEXTS.back, STANDARD, STANDARD_LEFTS),
];

/** The front or the back, by name: the standard sheet's, or the one of a chosen `set`, which fits (`fitsSheet`). */
export const sheetSide = (name: SheetSideName, set?: SheetSet): SheetSide =>
  set ? makeSide(name, [], set) : (SIDES[name === "front" ? 0 : 1] as SheetSide);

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
 * the same shape and would be taken for a Timeline's front: only the print's record tells them apart. So would
 * a chosen sheet, whose boxes stand elsewhere: this knows only the standard one's places.
 */
export const sheetFor = (code: string): SheetSide | null => {
  const known = SIDES.find(({ texts }) => texts.includes(code));
  if (known) return known;
  const printed = PRINTED.exec(code);
  return printed && { ...sheetSide(printed[1] ? "back" : "front"), texts: [code] };
};
