// Names the numbers the phone's own model listed off a photo of a blood pressure cuff's, pulse oximeter's or
// thermometer's screen. The model is asked for a plain list, a number a line, three times; these rules say which number is
// which: a word printed beside a number names it first; a memory number, a clock, a date or a row the photo cut
// off is no reading; numbers with no word are named by the kind's screen order, each inside a human range; a row
// of single digits is cut into numbers only when exactly one cut fits. A point the answer left out of a
// temperature is placed where the number then lies in a fever thermometer's range, which says its unit too
// ("973" is 97.3); a temperature with no digit after its point ("102") may have dropped one, so it is given
// but never as sure.
//
// The asks together: a number is given as sure only when every answer names it the same. One case is given
// with a mark to look at it: a temperature every answer names the same with no decimal. Anything else is left
// empty for the person, never guessed. Nothing named here is saved unseen: each number is shown beside its
// photo first.
//
// A display is not a page: it has no text read, so it is no scan target and no reader (whatIsIt.ts).
// This file imports nothing at run time, so the Mac's scorer (scripts/scan-check/displaySets.mjs) loads it as
// it is. The rules are the ones proven on photos never seen before; change one only on a made-up case that shows
// it wrong.

import type { VitalReading } from "../../db/schema/timeline/vitals";

/** The kinds of device whose screen a photo scan reads. */
export type DisplayKind = "cuff" | "oximeter" | "thermometer";
/** A number such a screen shows. */
export type DisplayField = "systolic" | "diastolic" | "heartRate" | "spo2" | "temperature";
/** The unit a thermometer's number is in, as its screen shows it. */
export type DisplayUnit = "C" | "F";

/** Each kind's numbers, in screen order. */
export const DISPLAY_FIELDS: Record<DisplayKind, readonly DisplayField[]> = {
  cuff: ["systolic", "diastolic", "heartRate"],
  oximeter: ["spo2", "heartRate"],
  thermometer: ["temperature"],
};

/**
 * The range a number must lie in to be named, lowest and highest. Narrower than the vitals form's hard limits on
 * purpose: they are for cutting and naming only, never for refusing what a person types.
 */
export const DISPLAY_RANGES: Record<Exclude<DisplayField, "temperature">, readonly [number, number]> = {
  systolic: [70, 250],
  diastolic: [40, 150],
  heartRate: [30, 220],
  spo2: [70, 100],
};

/**
 * The range a temperature must lie in, per unit. The two share no number, so a temperature's place in one says
 * its unit.
 */
export const DISPLAY_TEMPERATURES: Record<DisplayUnit, readonly [number, number]> = {
  F: [95, 108],
  C: [35, 42],
};

type Values = Partial<Record<DisplayField, number>>;
type Whole = Exclude<DisplayField, "temperature">;
type Label = Whole | DisplayUnit | "cutoff" | "memory" | "time";
/** A line's digits, its number as written (a point kept) and what stands beside it. */
type Row = { digits: string; text: string; label: Label | null };
/** `unsure`: names whose value this one answer already doubts (a temperature with no decimal). */
type Named = { values: Values; several: DisplayField[]; unit?: DisplayUnit; unsure?: DisplayField[] };

const TIME = /\d\s*:\s*\d|\d\s*[-/]\s*\d/;
const LABELS: readonly (readonly [Label, RegExp])[] = [
  ["cutoff", /cut\s*off/i],
  ["memory", /(^|[^a-z])m(em(ory)?)?([^a-z]|$)/i],
  ["systolic", /sys/i],
  ["diastolic", /dia/i],
  ["spo2", /sp\s*[o0]\s*2|%|[o0]2/i],
  ["heartRate", /pul|bpm|\/\s*min|heart|(^|[^a-z])(hr|pr)([^a-z]|$)/i],
  ["F", /(°|º|deg[a-z]*)\s*f|(^|[^a-z])f([^a-z]|$)/i],
  ["C", /(°|º|deg[a-z]*)\s*c|(^|[^a-z])c([^a-z]|$)/i],
];

/** A comma between two digits, once in a line, is a decimal point; a comma between numbers is not. */
const decimalComma = (line: string) =>
  (line.match(/,/g) ?? []).length === 1 ? line.replace(/(\d),(\d)(?!\d)/, "$1.$2") : line;

/**
 * An answer's rows: each line's digits, and what the row is by what stands beside it (a name, `memory`, `time`,
 * `cutoff`, a thermometer's unit), or no label. A line with neither a digit nor "cut off" is left out (a "?" line too). A time or a
 * date is told before any label.
 */
function rowsOf(answer: string): Row[] {
  const rows: Row[] = [];
  for (const written of answer.split(/\n+/)) {
    const line = decimalComma(written);
    const words = line.replace(/[0-9.,\s]+/g, " ").trim();
    // A point on a line of its own is kept: a model that gives a digit a line gives the point one too.
    const alone = /^\s*\.\s*$/.test(line);
    const text = alone ? "." : line.replace(/[^0-9.]/g, "").replace(/^\.+|\.+$/g, "");
    const digits = text.replace(/\./g, "");
    const label = TIME.test(line) ? "time" : (LABELS.find(([, shape]) => shape.test(words))?.[0] ?? null);
    if (digits || alone || label === "cutoff") rows.push({ digits, text, label });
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

/**
 * What one answer comes to: `values` by name (only what stands) and `several` (names with more than one fit:
 * the person's to fill, never chosen here).
 */
export function nameAnswer(kind: DisplayKind, text: string): Named {
  const kept = rowsOf(text).filter(
    (row) => row.label !== "memory" && row.label !== "time" && row.label !== "cutoff",
  );
  if (kind === "thermometer") return nameTemperature(kept);
  const names: readonly Whole[] =
    kind === "cuff" ? ["systolic", "diastolic", "heartRate"] : ["spo2", "heartRate"];
  const rows = kept.filter((row) => row.digits);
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
    // first that isn't ends it, and the rest is left to the person. A row is never cut again.
    for (const [at, name] of open.entries()) {
      const value = whole(free[at]?.digits);
      if (!inside(value, name) || upsideDown(kind, { ...values, [name]: value })) break;
      values[name] = value;
    }
    return { values, several: [] };
  }
  // A digit a line: the digits are cut. All the open names when exactly one cut fits; else as many from the top
  // as fit one way alone, but never one number alone from the top (a digit dropped would shift into it unseen).
  const digits = free.map((row) => row.digits).join("");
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
  }
  return { values, several: [] };
}

/** The unit whose range a temperature lies in. */
const unitOf = (value: number): DisplayUnit | undefined =>
  (["F", "C"] as const).find(
    (unit) => value >= DISPLAY_TEMPERATURES[unit][0] && value <= DISPLAY_TEMPERATURES[unit][1],
  );

/** Every temperature the digits make with these many digits after the point, and its unit. */
function temperatures(
  digits: string,
  decimals: readonly number[],
): { value: number; text: string; unit: DisplayUnit }[] {
  const found: { value: number; text: string; unit: DisplayUnit }[] = [];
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

/**
 * A thermometer's one number: the row its unit names, else every row together (a model that gives a digit a
 * line gives one number). The point is placed where exactly one place fits a range. A number that only fits
 * with no digit after its point may have dropped one: it is given as `unsure`. A unit read beside the number
 * that its range does not agree with leaves it to the person.
 */
function nameTemperature(rows: Row[]): Named {
  const said = rows.filter((row) => row.label === "F" || row.label === "C");
  const whole: readonly (Label | null)[] = ["systolic", "diastolic", "heartRate", "spo2"];
  const picked = said.length === 1 ? said : rows.filter((row) => !whole.includes(row.label));
  const text = picked
    .map((row) => row.text)
    .join("")
    .replace(/^\.+|\.+$/g, "");
  const label = said.length === 1 ? said[0]?.label : undefined;
  const digits = text.replace(/\./g, "");
  const agrees = (cut: { unit: DisplayUnit }) => !label || cut.unit === label;
  const cuts = temperatures(digits, [1, 2]).filter(agrees);
  const written = cuts.filter((cut) => cut.text === text);
  const one = cuts.length === 1 ? cuts[0] : written.length === 1 ? written[0] : undefined;
  if (one) return { values: { temperature: one.value }, several: [], unit: one.unit };
  if (cuts.length > 1) return { values: {}, several: ["temperature"] };
  const [bare, ...more] = temperatures(digits, [0]).filter(agrees);
  if (!bare || more.length) return { values: {}, several: [] };
  return { values: { temperature: bare.value }, several: [], unit: bare.unit, unsure: ["temperature"] };
}

/**
 * What the asks together come to. `answers` holds each ask's text, `null` for an ask that failed (it named
 * nothing). `values` holds a field only when every answer names it and all are equal; `look` lists the fields
 * for the person to look at: every field with no value, and a value an answer itself doubts (a temperature with
 * no decimal), the one case where a field in `look` holds a value. With no answer at all, every field is in
 * `look`. A temperature comes with its `unit`, as the screen shows it.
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
  const unit = values.temperature === undefined ? undefined : unitOf(values.temperature);
  return unit ? { values, look, unit } : { values, look };
}

const KINDS: readonly DisplayKind[] = ["cuff", "oximeter", "thermometer"];

/**
 * Which kind the model's kind answers say: a kind at least two answers name, as long as no answer names another
 * of the kinds; else `null`. An ask that failed is `null` and names nothing.
 */
export function displayKind(answers: readonly (string | null)[]): DisplayKind | null {
  const said = answers.map((answer) => answer?.trim().toLowerCase());
  const named = KINDS.filter((kind) => said.includes(kind));
  const [kind] = named;
  return named.length === 1 && kind && said.filter((one) => one === kind).length >= 2 ? kind : null;
}

/**
 * The vital readings a checked set of values makes: a cuff gives blood pressure (both pressures needed) and,
 * with a pulse, heart rate; an oximeter gives oxygen and, with a pulse, heart rate; a thermometer gives its
 * temperature, stored in Celsius as every temperature is (`unit` says what `values` holds it in; Celsius when
 * unsaid). Nothing when the kind's first reading is not whole. The form's own limits judge them after; none is
 * judged here.
 */
export function displayReadings(kind: DisplayKind, values: Values, unit: DisplayUnit = "C"): VitalReading[] {
  const { systolic, diastolic, heartRate, spo2, temperature } = values;
  if (kind === "thermometer")
    return temperature === undefined
      ? []
      : [{ type: "temperature", value: unit === "F" ? ((temperature - 32) * 5) / 9 : temperature }];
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
