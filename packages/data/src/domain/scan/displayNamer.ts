// Names the numbers the phone's own model listed off a photo of a blood pressure cuff's, pulse oximeter's,
// thermometer's or scale's screen. The model is asked for a plain list, a number a line, twice (a third ask caught no more on photos never seen before, and cost two seconds); these rules say which number is
// which: a word printed beside a number names it first; a memory number, a clock, a date or a row the photo cut
// off is no reading; numbers with no word are named by the kind's screen order, each inside a human range; a
// line the model marked "?" (a number it could not read, as it is asked to) holds its place, and nothing from
// it on is named, so no later number moves up into its name; a row
// of single digits is cut into numbers only when exactly one cut fits; one extra beside a cuff's whole reading
// (a user or memory number) is dropped only when exactly one reading then fits. A point the answer left out of a
// temperature is placed where the number then lies in a fever thermometer's range, which says its unit too
// ("973" is 97.3); a temperature with no digit after its point ("102") may have dropped one. A weight has one digit after its point unless the answer wrote more ("2507" is 250.7); a
// whole weight with no point ("172") is given, never as sure; its unit is the one read beside it, never guessed
// from its size.
//
// The asks together: a number is given as sure only when every answer names it the same. Some are given with
// a mark to look at them, each for a reason of its own (B-3913: a mark on every number teaches people to pass
// over it): a temperature whose point the answer did not write where it is placed (placed here, a digit
// dropped, or no digit after it), a weight with no decimal, and a cuff's numbers where the answer holds a digit
// that is none of them. Anything else is left empty for the person, never guessed: an oximeter's two numbers too,
// where each could be the other, no printed word tells them apart, and the first is the lower (on the kept photos
// every such pair showed the pulse first, and no pair with the higher first did). Nothing named here is saved unseen: each number is shown beside its
// photo first.
//
// A display is not a page: it has no text read, so it is no scan target and no reader (whatIsIt.ts).
// This file imports nothing at run time, so the Mac's scorer (scripts/scan-check/displaySets.mjs) loads it as
// it is. The rules are the ones proven on photos never seen before; change one only on a made-up case that shows
// it wrong.

import type { VitalReading } from "../../db/schema/timeline/vitals";

/** The kinds of device whose screen a photo scan reads. */
export type DisplayKind = "cuff" | "oximeter" | "thermometer" | "scale";
/** A number such a screen shows. */
export type DisplayField = "systolic" | "diastolic" | "heartRate" | "spo2" | "temperature" | "weight";
/** The unit a thermometer's or a scale's number is in, as its screen shows it. */
export type DisplayUnit = "C" | "F" | "lb" | "kg";

/** Each kind's numbers, in screen order. */
export const DISPLAY_FIELDS: Record<DisplayKind, readonly DisplayField[]> = {
  cuff: ["systolic", "diastolic", "heartRate"],
  oximeter: ["spo2", "heartRate"],
  thermometer: ["temperature"],
  scale: ["weight"],
};

/**
 * The range a number must lie in to be named, lowest and highest. Narrower than the vitals form's hard limits on
 * purpose: they are for cutting and naming only, never for refusing what a person types.
 */
export const DISPLAY_RANGES: Record<Whole, readonly [number, number]> = {
  systolic: [70, 250],
  diastolic: [40, 150],
  heartRate: [30, 220],
  spo2: [70, 100],
};

/**
 * The range a temperature must lie in, per unit. The two share no number, so a temperature's place in one says
 * its unit.
 */
export const DISPLAY_TEMPERATURES: Record<"C" | "F", readonly [number, number]> = {
  F: [95, 108],
  C: [35, 42],
};

/** The range a weight must lie in, in pounds or kilograms alike: its size never says its unit. */
export const DISPLAY_WEIGHTS: readonly [number, number] = [2, 700];

type Values = Partial<Record<DisplayField, number>>;
/** The numbers with no point: a cuff's and an oximeter's. */
type Whole = "systolic" | "diastolic" | "heartRate" | "spo2";
type Label = Whole | DisplayUnit | "cutoff" | "memory" | "time";
/**
 * A line's digits, its number as written (a point kept), what stands beside it, and whether a point stands
 * before one of its digits (`fraction`: a decimal number, or a point on a line of its own).
 */
type Row = { digits: string; text: string; label: Label | null; fraction: boolean; unread?: true };
/** `unsure`: names whose value this one answer already doubts (a temperature with no decimal). */
type Named = { values: Values; several: DisplayField[]; unit?: DisplayUnit; unsure?: DisplayField[] };

const TIME = /\d\s*:\s*\d|\d\s*[-/]\s*\d/;
const CUT_OFF = /cut\s*off/i;
const MEMORY = /(^|[^a-z])m(em(ory)?)?([^a-z]|$)/i;
const LABELS: readonly (readonly [Label, RegExp])[] = [
  ["cutoff", CUT_OFF],
  ["memory", MEMORY],
  ["systolic", /sys/i],
  ["diastolic", /dia/i],
  ["spo2", /sp\s*[o0]\s*2|%|[o0]2/i],
  ["heartRate", /pul|bpm|\/\s*min|heart|[♥❤♡]|(^|[^a-z])(hr|pr)([^a-z]|$)/i],
  ["F", /(°|º|deg[a-z]*)\s*f|(^|[^a-z])f([^a-z]|$)/i],
  ["C", /(°|º|deg[a-z]*)\s*c|(^|[^a-z])c([^a-z]|$)/i],
  ["lb", /(^|[^a-z])lbs?([^a-z]|$)/i],
  ["kg", /(^|[^a-z])kg([^a-z]|$)/i],
];

/** A comma between two digits, once in a line, is a decimal point; a comma between numbers is not. */
const decimalComma = (line: string) =>
  (line.match(/,/g) ?? []).length === 1 ? line.replace(/(\d),(\d)(?!\d)/, "$1.$2") : line;

/**
 * An answer's rows: each line's digits, and what the row is by what stands beside it (a name, `memory`, `time`,
 * `cutoff`, a thermometer's or a scale's unit), or no label. A line holding "?" is a number the model could not
 * read: a row with no digits, `unread`, that holds its place. A line with neither a digit nor "cut off" is left
 * out. A time or a date is told before any label.
 */
function rowsOf(answer: string): Row[] {
  const rows: Row[] = [];
  for (const written of answer.split(/\n+/)) {
    const line = decimalComma(written);
    const words = line.replace(/[0-9.,\s]+/g, " ").trim();
    // A point on a line of its own is kept: a model that gives a digit a line gives the point one too.
    const alone = /^\s*\.\s*$/.test(line);
    const text = alone ? "." : line.replace(/[^0-9.]/g, "").replace(/^\.+|(?<!\.)\.+$/g, "");
    const digits = text.replace(/\./g, "");
    const label = TIME.test(line) ? "time" : (LABELS.find(([, shape]) => shape.test(words))?.[0] ?? null);
    const fraction = alone || /\.\d/.test(line.replace(/[^0-9.]/g, ""));
    if (line.includes("?")) rows.push({ digits: "", text: "", label, fraction: false, unread: true });
    else if (digits || alone || label === "cutoff") rows.push({ digits, text, label, fraction });
  }
  return rows;
}

const inside = (value: number | undefined, field: Whole) =>
  value !== undefined &&
  Number.isFinite(value) &&
  value >= DISPLAY_RANGES[field][0] &&
  value <= DISPLAY_RANGES[field][1];
const whole = (part: string | undefined) => (part && /^[1-9]\d{1,2}$/.test(part) ? Number(part) : NaN);
/** A cuff's top pressure at or under its bottom one is no reading. */
const upsideDown = (kind: DisplayKind, values: Values) =>
  kind === "cuff" &&
  values.systolic !== undefined &&
  values.diastolic !== undefined &&
  values.systolic <= values.diastolic;

/** Every way the digits are cut into these names in order, each number two or three digits and in its range. */
function fits(kind: DisplayKind, names: readonly Whole[], digits: string, held: Values): number[][] {
  const found: number[][] = [];
  const walk = (rest: string, parts: number[]) => {
    if (parts.length === names.length) {
      if (rest.length) return;
      const all: Values = { ...held };
      names.forEach((name, at) => (all[name] = parts[at]));
      if (!upsideDown(kind, all)) found.push(parts);
      return;
    }
    const name = names[parts.length];
    if (!name) return;
    for (const size of [2, 3]) {
      const value = whole(rest.slice(0, size));
      if (rest.length >= size && inside(value, name)) walk(rest.slice(size), [...parts, value]);
    }
  };
  walk(digits, []);
  return found;
}

/** A row that may be a reading: not a clock, a date, a memory's row or a cuff's cut-off. */
const reads = (row: Row) => row.label !== "memory" && row.label !== "time" && row.label !== "cutoff";

/**
 * What one answer comes to: `values` by name (only what stands) and `several` (names with more than one fit:
 * the person's to fill, never chosen here).
 */
export function nameAnswer(kind: DisplayKind, text: string): Named {
  const pair = kind === "cuff" ? namePair(text) : null;
  if (pair) return pair;
  const kept = rowsOf(text).filter(reads);
  if (kind === "thermometer" || kind === "scale") return nameOne(kind, kept);
  const named = nameWhole(kind, kept);
  // An oximeter's two numbers with no printed word or heart sign beside either, where each could be the other:
  // which is which rests on their order alone. With the one named oxygen the lower, that order is likely the
  // other way round (a screen that shows the pulse first): neither is named. On the kept photos (2026-12-27)
  // it was so every time (2 of 2); turned round instead, a truly low oxygen level would show as a good one.
  const { spo2, heartRate } = named.values;
  const told = kept.some((row) => row.label === "spo2" || row.label === "heartRate");
  const lower = spo2 !== undefined && heartRate !== undefined && spo2 < heartRate;
  if (kind === "oximeter" && !told && lower && [spo2, heartRate].every((value) => either(value)))
    return { values: {}, several: [] };
  if (kind === "cuff" && isAlone(kept, named.values)) return { values: {}, several: [] };
  if (kind === "cuff" && Object.keys(named.values).length && !isAccounted(text, named.values))
    return { ...named, unsure: [...DISPLAY_FIELDS.cuff] };
  return named;
}

/**
 * The pairs in an answer, wherever they stand, several on one line too: two numbers with a slash between that are a
 * top and a bottom pressure ("135/85") and no day and month, a whole reading written in one. `fits` is false for one
 * outside the ranges a cuff's numbers must lie in ("65/38"), or the wrong way up ("85/135"): no date either, so it
 * is never dropped as one (B-4187).
 */
const pairsIn = (answer: string) =>
  answer.split(/\n+/).flatMap((line) =>
    [...line.matchAll(/(?<![\d/])(\d{2,3})\s*\/\s*(\d{2,3})(?!\d|\s*\/)/g)].flatMap(([found, ...parts]) => {
      const [top, bottom] = [whole(parts[0]), whole(parts[1])];
      // Every month is 12 or under.
      if (!(top > 12 && bottom > 12)) return [];
      const fits = top > bottom && inside(top, "systolic") && inside(bottom, "diastolic");
      return [{ line, found, top, bottom, fits }];
    }),
  );

/**
 * A cuff's answer whose reading is one pair, with at most the pulse beside it (B-4186): the pair is the top and the
 * bottom, the other number the pulse, all for the person to look at (no kept photo shows this form). Nothing is
 * named, the number beside it least of all, by a pair outside the ranges, by one whose own line says it wasn't
 * read whole ("?", "cut off") or that it is a memory's, or where there are several: which is this reading's, nobody
 * can say. Null for any other answer.
 */
function namePair(text: string): Named | null {
  const [pair, second] = pairsIn(text);
  if (!pair) return null;
  const nothing: Named = { values: {}, several: [] };
  if (second) return nothing;
  const { line, found, top, bottom, fits: inRange } = pair;
  const unfit = !inRange || line.includes("?") || CUT_OFF.test(line) || MEMORY.test(line);
  const others = rowsOf(text.replace(unfit ? line : found, " ")).filter(reads);
  const beside = others.filter((row) => !row.unread);
  if (beside.length > 1 || beside.some(({ label }) => label && label !== "heartRate")) return null;
  if (unfit) return nothing;
  // A "?" before it holds the pulse's place: the number after it is the pulse only by its own word (B-4235).
  const [other] = beside;
  const its = other && !other.fraction && (other === others[0] || other.label === "heartRate");
  const pulse = whole(its ? other.digits : undefined);
  return {
    values: {
      systolic: top,
      diastolic: bottom,
      ...(inside(pulse, "heartRate") ? { heartRate: pulse } : {}),
    },
    several: [],
    unsure: [...DISPLAY_FIELDS.cuff],
  };
}

/**
 * The last word on a cuff's numbers, whichever rule named them: sure only where every digit the answer holds is one
 * of them, or in a line positively known for something else: a clock, a day and month, a memory's row. Any other
 * digit left over (a second reading's row, a pair, a number half read or cut off, one that fits no name) means the
 * screen held something nobody understood, so which numbers are this reading's is for the person to look at. On the
 * kept cuffs (2026-12-26, 37) it marks both that were sure and wrong, and three whole ones that were right.
 */
const isAccounted = (answer: string, values: Values) => {
  // A top with no bottom may be another number. A row the photo cut off over a number may be this
  // reading's own.
  if (pairsIn(answer).length || values.diastolic === undefined || /cut\s*off[^]*\d/i.test(answer))
    return false;
  const left = answer
    .split(/\n+/)
    .filter((line) => !MEMORY.test(line))
    .join("\n")
    .replace(/(?<!\d)\d{1,2} ?: ?\d{2}(?: ?: ?\d{2})?(?!\d)/g, " ")
    .replace(/(?<!\d)\d{1,4}(?: ?[-/] ?\d{1,4}){1,2}(?!\d)/g, (said) => (isDate(said) ? " " : said));
  return left.replace(/\D/g, "").length === Object.values(values).join("").length;
};
/** A month and a day in either order, and a year (two digits, or four) beside them or not. */
const isDate = (said: string) => {
  const parts = said.split(/[-/]/).map(Number);
  const month = parts.findIndex((part) => part >= 1 && part <= 12);
  const rest = parts.filter((_, at) => at !== month);
  const day = rest.findIndex((part) => part >= 1 && part <= 31);
  const year = rest.filter((_, at) => at !== day);
  return month >= 0 && day >= 0 && year.every((part) => part < 100 || (part >= 2000 && part < 2100));
};

/**
 * Whether a cuff's top is a number that stands alone, with no word beside it and no row under it that holds the
 * bottom one's place: the pulse, as likely as the top, so it is named neither (B-4224).
 */
const isAlone = (kept: readonly Row[], values: Values) => {
  if (values.systolic === undefined || values.diastolic !== undefined) return false;
  // A row that can be none of a cuff's numbers (a stray digit, a decimal) is no company.
  const numbers = kept.filter(
    (row) => !row.fraction && DISPLAY_FIELDS.cuff.some((name) => inside(whole(row.digits), name as Whole)),
  );
  return numbers.length === 1 && !numbers[0]?.label && !kept.some((row) => row.unread);
};

/** Whether a number could be an oximeter's oxygen or its pulse alike. */
const either = (value: number | undefined) =>
  value !== undefined && value >= OXIMETER_EITHER[0] && value <= 100;
/** From here up to 100 a pulse and an oxygen level look the same. */
const OXIMETER_EITHER = [50, 100] as const;

/** A cuff's or an oximeter's numbers from an answer's rows. */
function nameWhole(kind: "cuff" | "oximeter", kept: Row[]): Named {
  const names = DISPLAY_FIELDS[kind] as readonly Whole[];
  // A cuff and an oximeter show whole numbers: a decimal number beside them (an oximeter's small second figure)
  // is no reading, and neither is the digit after a point on a line of its own.
  const pointed = kept.some((row) => row.fraction);
  const rows = kept.filter(
    (row, at) =>
      row.unread || (row.digits && !row.fraction && !(kept[at - 1]?.text === "." && row.digits.length === 1)),
  );
  const values: Values = {};
  for (const name of names) {
    const labelled = rows.filter((row) => row.label === name);
    const value = labelled.length === 1 ? whole(labelled[0]?.digits) : NaN;
    if (inside(value, name)) values[name] = value;
  }
  if (upsideDown(kind, values)) return { values: {}, several: [] };
  // The numbers no label named, in screen order, from the rows no label claimed.
  const open = names.filter((name) => values[name] === undefined);
  const free = rows.filter((row) => !names.some((name) => name === row.label && values[name] !== undefined));
  if (free.some((row) => row.digits.length > 1)) {
    // Rows as the model gave them are numbers: each stands for the next name while it is in its range; the
    // first that isn't (an unread row too) ends it, and the rest is left to the person. A row is never cut
    // again.
    for (const [at, name] of open.entries()) {
      const value = whole(free[at]?.digits);
      if (!inside(value, name) || upsideDown(kind, { ...values, [name]: value })) break;
      values[name] = value;
    }
    return { values, several: [] };
  }
  // A digit a line: the digits are cut. All the open names when exactly one cut fits; else as many from the top
  // as fit one way alone, but never one number alone from the top (a digit dropped would shift into it unseen).
  // Only the digits above an unread row: what stands under it has lost its place.
  const unread = free.findIndex((row) => row.unread);
  const digits = (unread < 0 ? free : free.slice(0, unread)).map((row) => row.digits).join("");
  for (let count = open.length; count > 0 && digits; count -= 1) {
    if (count < open.length && count < 2) break;
    const wanted = open.slice(0, count);
    const ways = new Map<string, number[]>();
    for (let end = count === open.length ? digits.length : 2 * count; end <= digits.length; end += 1)
      for (const parts of fits(kind, wanted, digits.slice(0, end), values)) ways.set(parts.join(), parts);
    const [parts] = ways.values();
    if (ways.size === 1 && parts) {
      wanted.forEach((name, at) => (values[name] = parts[at]));
      return { values, several: [] };
    }
    if (ways.size > 1) return { values, several: wanted };
    // A cuff's whole reading with one extra beside it (a user or memory number: one digit at the very end, or
    // a zero and a digit that is none after the top pressure): the extra is dropped only when exactly one reading then
    // fits. Never where a point stood: what is extra there is not known.
    if (count === open.length && kind === "cuff" && !pointed && unread < 0) {
      const without = new Set([digits.slice(0, -1)]);
      for (let at = 2; at < digits.length - 1; at += 1)
        if (digits[at] === "0" && digits[at + 1] !== "0")
          without.add(digits.slice(0, at) + digits.slice(at + 2));
      for (const rest of without)
        for (const parts of fits(kind, wanted, rest, values)) ways.set(parts.join(), parts);
      const [only] = ways.values();
      if (ways.size === 1 && only) {
        wanted.forEach((name, at) => (values[name] = only[at]));
        return { values, several: [] };
      }
      if (ways.size > 1) return { values, several: wanted };
    }
  }
  return { values, several: [] };
}

/** The unit whose range a temperature lies in. */
const unitOf = (value: number): "C" | "F" | undefined =>
  (["F", "C"] as const).find(
    (unit) => value >= DISPLAY_TEMPERATURES[unit][0] && value <= DISPLAY_TEMPERATURES[unit][1],
  );

/** Every temperature the digits make with these many digits after the point, and its unit. */
function temperatures(
  digits: string,
  decimals: readonly number[],
): { value: number; text: string; unit: "C" | "F" }[] {
  const found: { value: number; text: string; unit: "C" | "F" }[] = [];
  for (const unit of ["F", "C"] as const)
    for (const after of decimals) {
      if (after >= digits.length) continue;
      const head = digits.slice(0, digits.length - after);
      if (head.length > 1 && head.startsWith("0")) continue;
      const text = after ? `${head}.${digits.slice(-after)}` : head;
      const value = Number(text);
      if (value >= DISPLAY_TEMPERATURES[unit][0] && value <= DISPLAY_TEMPERATURES[unit][1])
        found.push({ value, text, unit });
    }
  return found;
}

type One = { value: number; unit?: DisplayUnit; unsure?: boolean };

/**
 * A temperature from a row's number as written: as sure only where the answer wrote the point itself, one digit
 * from the end (on the kept photos every such temperature the asks agreed on was right). Any other is `unsure`,
 * for the person to look at: the point is placed one digit
 * from the end, where the number then lies in a range, which says the unit too; a number that only fits with no
 * digit after its point may have dropped one. A number with one digit too many, where one digit stands twice
 * in a row (the model saying a digit twice), loses that double when only one number comes of it; any other such
 * number is left to the person. A unit read beside the number that its range does not agree with leaves it too.
 */
function temperatureOf(text: string, label: DisplayUnit | undefined): One | null {
  const digits = text.replace(/\./g, "");
  const agrees = (cut: { unit: DisplayUnit }) => !label || cut.unit === label;
  const pointed = (from: string) => temperatures(from, [1]).filter(agrees);
  const [one, ...others] = pointed(digits);
  if (one) return others.length ? null : { value: one.value, unit: one.unit, unsure: text !== one.text };
  // No digit after the point, but only as the answer wrote it: "982" is never 982.
  const [bare, ...more] = temperatures(digits, [0]).filter(agrees);
  if (bare && !more.length) return { value: bare.value, unit: bare.unit, unsure: true };
  const without = new Set<string>();
  for (let at = 1; at < digits.length; at += 1)
    if (digits[at] === digits[at - 1]) without.add(digits.slice(0, at) + digits.slice(at + 1));
  const [mended, ...rest] = [...without].flatMap(pointed);
  return mended && !rest.length ? { value: mended.value, unit: mended.unit, unsure: true } : null;
}

/**
 * A weight from a row's number as written: with its point where the answer wrote one (one or two digits after
 * it). With no point, a whole number in the range may have lost a digit or its point: `unsure`; digits too many
 * for a whole weight have one digit after the point. The unit is the one read beside it, or none.
 */
function weightOf(text: string, label: DisplayUnit | undefined): One | null {
  const unit = label === "lb" || label === "kg" ? label : undefined;
  const inside = (value: number) => value >= DISPLAY_WEIGHTS[0] && value <= DISPLAY_WEIGHTS[1];
  if (!/^[1-9]\d*(\.\d{1,2})?$/.test(text)) return null;
  if (text.includes(".")) return inside(Number(text)) ? { value: Number(text), unit } : null;
  if (inside(Number(text))) return { value: Number(text), unit, unsure: true };
  const pointed = Number(`${text.slice(0, -1)}.${text.slice(-1)}`);
  return inside(pointed) ? { value: pointed, unit } : null;
}

/** A kind with one number: its field, the units that may stand beside it, and its rule. */
const ONE = {
  thermometer: { field: "temperature", units: ["F", "C"], name: temperatureOf },
  scale: { field: "weight", units: ["lb", "kg"], name: weightOf },
} as const;

/**
 * A one-number kind's number: the row its unit names, else every row together (a model that gives a digit a
 * line gives one number). A row named as another kind's number (a percentage beside a scale's body fat) is
 * never it.
 */
function nameOne(kind: keyof typeof ONE, rows: Row[]): Named {
  const { field, units, name } = ONE[kind];
  const isUnit = (label: Label | null): label is DisplayUnit => units.some((unit) => unit === label);
  // A unit beside a number the model could not read is that number's, never a neighbour's.
  const said = rows.filter((row) => !row.unread && isUnit(row.label));
  const whole: readonly (Label | null)[] = ["systolic", "diastolic", "heartRate", "spo2"];
  // A unit beside one digit of a digit-a-line answer names no number by itself.
  const named = said.length === 1 && (said[0]?.digits.length ?? 0) > 1;
  const all = named ? said : rows.filter((row) => !whole.includes(row.label));
  const picked = all.filter((row) => !row.unread);
  // An unread line among the digits of one number, or above the one number read (its head may be what was
  // not read): nothing is named. Under one number read whole it is another number on the screen; under one
  // lone digit it may be the rest of a number given a digit a line, so nothing is named there either.
  const unread = all.findIndex((row) => row.unread);
  const last = picked.at(-1);
  if (
    unread >= 0 &&
    (picked.length > 1 || (last && (unread < all.indexOf(last) || last.digits.length === 1)))
  )
    return { values: {}, several: [] };
  // Rows are joined only when they are one number a digit a line; several whole numbers with no unit to
  // pick one (a scale's weight beside another measure) name nothing.
  if (picked.length > 1 && picked.some((row) => row.digits.length > 1)) return { values: {}, several: [] };
  const text = picked
    .map((row) => row.text)
    .join("")
    .replace(/^\.+|(?<!\.)\.+$/g, "");
  const beside = said.length === 1 ? said[0]?.label : undefined;
  const one = name(text, beside && isUnit(beside) ? beside : undefined);
  if (!one) return { values: {}, several: [] };
  return {
    values: { [field]: one.value },
    several: [],
    ...(one.unit ? { unit: one.unit } : {}),
    ...(one.unsure ? { unsure: [field] } : {}),
  };
}

/**
 * What the asks together come to. `answers` holds each ask's text, `null` for an ask that failed (it named
 * nothing). `values` holds a field only when every answer names it and all are equal; `look` lists the fields
 * for the person to look at: every field with no value, and a value an answer itself doubts (a temperature or a
 * weight with no decimal), the one case where a field in `look` holds a value. With no answer at all, every
 * field is in `look`. A temperature comes with its `unit`; a weight with the one every answer read beside it,
 * or none (the person picks).
 */
export function nameDisplay(
  kind: DisplayKind,
  answers: readonly (string | null)[],
): { values: Values; look: DisplayField[]; unit?: DisplayUnit } {
  const named = answers.map((answer) => (answer === null ? null : nameAnswer(kind, answer)));
  const values: Values = {};
  const look: DisplayField[] = [];
  for (const name of DISPLAY_FIELDS[kind]) {
    const first = named[0]?.values[name];
    const agreed = first !== undefined && named.every((one) => one?.values[name] === first);
    if (agreed) values[name] = first;
    if (!agreed || named.some((one) => one?.unsure?.includes(name))) look.push(name);
  }
  const read = named[0]?.unit;
  const unit =
    values.temperature !== undefined
      ? unitOf(values.temperature)
      : values.weight !== undefined && named.every((one) => one?.unit === read)
        ? read
        : undefined;
  return unit ? { values, look, unit } : { values, look };
}

/** A pound in kilograms, exactly. */
const KG_PER_LB = 0.45359237;

const KINDS = Object.keys(DISPLAY_FIELDS) as DisplayKind[];

/**
 * How often a photo is asked each question: the kind once, the list twice, and a third time (`most`) only
 * where `thirdListOwed` says so. On the kept sets (2026-12-26, 77 photos) the second kind answer never differed
 * from the first, and a third list that followed two naming the same changed no cuff's, oximeter's or
 * thermometer's reading for the worse; a scale's did, so a scale keeps three.
 * In one place for the app's reader and for the scorer of its sets, so the counts describe the app.
 */
export const DISPLAY_ASKS = { kind: 1, list: 2, most: 3 } as const;
/**
 * What a set's read keeps of each photo: the kind once more than the app asks, and every list the app could ask
 * (`most`, never a count of its own), so a change to the asks is scored on kept answers and the scorer, which
 * takes up to `most`, is never short of one.
 */
export const DISPLAY_ASKS_KEPT = { kind: 2, list: DISPLAY_ASKS.most } as const;

/**
 * Whether the numbers are listed a third time, after two: always for a scale; else only when the two, each by
 * itself, name different values or units (one that failed names nothing, so it differs from one that named).
 */
export function thirdListOwed(kind: DisplayKind, answers: readonly (string | null)[]): boolean {
  if (kind === "scale") return true;
  const [first, second] = answers.slice(0, 2).map((answer) => nameDisplay(kind, [answer]));
  if (!first || !second) return true;
  const fields = DISPLAY_FIELDS[kind];
  return first.unit !== second.unit || fields.some((name) => first.values[name] !== second.values[name]);
}

/** Whether the kind's answers all say the same, so no further ask is made. */
export const kindAnswersAgree = (answers: readonly (string | null)[]): boolean =>
  new Set(answers.map((answer) => answer?.trim().toLowerCase())).size <= 1;

/**
 * Which kind the model's kind answers say: a kind at least two answers name (the one answer, where only one was
 * asked), as long as no answer names another of the kinds; else `null`. An ask that failed is `null` and names
 * nothing.
 */
export function displayKind(answers: readonly (string | null)[]): DisplayKind | null {
  const said = answers.map((answer) => answer?.trim().toLowerCase());
  const named = KINDS.filter((kind) => said.includes(kind));
  const [kind] = named;
  const needed = Math.min(2, said.length);
  return named.length === 1 && kind && said.filter((one) => one === kind).length >= needed ? kind : null;
}

/**
 * The vital readings a checked set of values makes: a cuff gives blood pressure (both pressures needed) and,
 * with a pulse, heart rate; an oximeter gives oxygen and, with a pulse, heart rate; a thermometer gives its
 * temperature and a scale its weight, stored in Celsius and kilograms as every one is: `unit` says what
 * `values` holds it in, and without one of the kind's own there is no reading (a weight's unit is never
 * guessed). Nothing when the kind's first reading is not whole. The form's own limits judge them after; none is
 * judged here.
 */
export function displayReadings(kind: DisplayKind, values: Values, unit?: DisplayUnit): VitalReading[] {
  const { systolic, diastolic, heartRate, spo2, temperature, weight } = values;
  if (kind === "thermometer") {
    if (temperature === undefined || (unit !== "C" && unit !== "F")) return [];
    return [{ type: "temperature", value: unit === "F" ? ((temperature - 32) * 5) / 9 : temperature }];
  }
  if (kind === "scale") {
    if (weight === undefined || (unit !== "lb" && unit !== "kg")) return [];
    return [{ type: "weight", value: unit === "lb" ? weight * KG_PER_LB : weight }];
  }
  const first: VitalReading | null =
    kind === "cuff"
      ? systolic !== undefined && diastolic !== undefined
        ? { type: "bloodPressure", systolic, diastolic }
        : null
      : spo2 !== undefined
        ? { type: "spo2", value: spo2 }
        : null;
  if (!first) return [];
  return heartRate === undefined ? [first] : [first, { type: "heartRate", value: heartRate }];
}
