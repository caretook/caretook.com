// Names the numbers the phone's model read off a kept display photo (DisplayModel.swift: `rowRuns`, a row a line
// with what is printed beside it; `listRuns`, the plain list, where a build has no rows). One piece, as the
// coordinator and the trial's supervisor ruled (2026-12-24): a row's printed label names its number first; a row
// that is a memory number, a time, a date or cut off by the photo is no reading; numbers with no label are fitted
// to the kind's shape (its numbers in screen order, each inside a wide human range); exactly one fit is offered,
// several are the person's to pick, never chosen here; what stands is kept and the rest left to the person; and a
// number that differs between the asks is doubted, never guessed. Nothing named here is saved unseen: every
// number is shown beside its photo for a look. Counts only.

import { cutsOf, decimalComma, FORMS, RANGES } from "./displayModel.mjs";

/** Each kind's numbers in screen order, by the names the ranges go by. */
export const SHAPES = {
  cuff: ["sys", "dia", "pulse"],
  oximeter: ["spo2", "pulse"],
  thermometer: ["temp"],
  scale: ["weight"],
  glucose: ["glucose"],
};

const TIME = /\d\s*:\s*\d|\d\s*[-/]\s*\d/;
const LABELS = [
  ["cutoff", /cut\s*off/i],
  ["memory", /(^|[^a-z])m(em(ory)?)?([^a-z]|$)/i],
  ["sys", /sys/i],
  ["dia", /dia/i],
  ["spo2", /sp\s*[o0]\s*2|%|[o0]2/i],
  ["pulse", /pul|bpm|\/\s*min|heart|(^|[^a-z])(hr|pr)([^a-z]|$)/i],
  ["mmol/L", /mmol/i],
  ["mg/dL", /mg/i],
  ["F", /(°|º|deg[a-z]*)\s*f|(^|[^a-z])f([^a-z]|$)/i],
  ["C", /(°|º|deg[a-z]*)\s*c|(^|[^a-z])c([^a-z]|$)/i],
  ["lb", /(^|[^a-z])lbs?([^a-z]|$)/i],
  ["kg", /(^|[^a-z])kg([^a-z]|$)/i],
];
const UNITS = { thermometer: ["F", "C"], scale: ["lb", "kg"], glucose: ["mg/dL", "mmol/L"] };

/**
 * An answer's rows: each `{digits, text, label}`: the row's digits, its number as written (a point kept, a space
 * inside closed), and what the row is by what stands beside it (a name, a unit, `memory`, `time`, `cutoff`), or
 * no label. A line with neither a digit nor "cut off" is left out. A time or a date is told before any label.
 */
export function rowsOf(answer) {
  if (typeof answer !== "string") return [];
  const rows = [];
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

const inside = (value, [low, high]) => Number.isFinite(value) && value >= low && value <= high;
const whole = (part) => (/^[1-9]\d{1,2}$/.test(part) ? Number(part) : NaN);

/** Every way the digits are cut into these names in order, each number two or three digits and in its range. */
function fits(device, names, digits, held = {}) {
  const found = [];
  const walk = (rest, parts) => {
    if (parts.length === names.length) {
      if (rest.length) return;
      const all = { ...held, ...Object.fromEntries(names.map((name, at) => [name, parts[at]])) };
      if (device === "cuff" && all.sys !== undefined && all.dia !== undefined && all.sys <= all.dia) return;
      found.push(parts);
      return;
    }
    for (const size of [2, 3]) {
      const value = whole(rest.slice(0, size));
      if (rest.length >= size && inside(value, RANGES[device][names[parts.length]]))
        walk(rest.slice(size), [...parts, value]);
    }
  };
  walk(digits, []);
  return found;
}

/**
 * What one answer comes to: `values` by name (only what stands), `several` (names with more than one fit: the
 * person picks) and, for a kind with one number, its `unit` when a label or the range says it.
 */
export function nameAnswer(device, answer) {
  const names = SHAPES[device];
  if (!names) return { values: {}, several: [] };
  const kept = rowsOf(answer).filter((row) => !["memory", "time", "cutoff"].includes(row.label));
  if (names.length === 1) return nameOne(device, names[0], kept);
  const rows = kept.filter((row) => row.digits);
  const values = {};
  for (const name of names) {
    const labelled = rows.filter((row) => row.label === name);
    const value = labelled.length === 1 ? whole(labelled[0].digits) : NaN;
    if (inside(value, RANGES[device][name])) values[name] = value;
  }
  const labelled = Object.keys(values);
  // Which numbers no label named: by their order alone, counted apart (a screen with its pulse in the middle
  // would be named wrong and look certain).
  const done = () => ({
    values,
    several: [],
    byOrder: Object.keys(values).filter((name) => !labelled.includes(name)),
  });
  if (device === "cuff" && values.sys <= values.dia) return { values: {}, several: [] };
  // The numbers no label named, in screen order, from the rows no label claimed.
  const open = names.filter((name) => values[name] === undefined);
  const free = rows.filter((row) => !names.includes(row.label) || values[row.label] === undefined);
  if (free.some((row) => row.digits.length > 1)) {
    // Rows as the model gave them are numbers: each stands for the next name while it is in its range; the
    // first that isn't ends it, and the rest is left to the person. A row is never cut again.
    for (const [at, name] of open.entries()) {
      const value = at < free.length ? whole(free[at].digits) : NaN;
      const held = { ...values, [name]: value };
      if (!inside(value, RANGES[device][name]) || (device === "cuff" && held.sys <= held.dia)) break;
      values[name] = value;
    }
    return done();
  }
  // A digit a line: the digits are cut. All the open names when exactly one cut fits; else as many from the top
  // as fit one way alone, but never one number alone from the top (a digit dropped would shift into it unseen).
  const digits = free.map((row) => row.digits).join("");
  for (let count = open.length; count > 0 && digits; count -= 1) {
    if (count < open.length && count < 2) break;
    const wanted = open.slice(0, count);
    const ways = new Map();
    for (let end = count === open.length ? digits.length : 2 * count; end <= digits.length; end += 1)
      for (const parts of fits(device, wanted, digits.slice(0, end), values)) ways.set(parts.join(), parts);
    if (ways.size === 1) {
      const [parts] = ways.values();
      wanted.forEach((name, at) => (values[name] = parts[at]));
      return done();
    }
    if (ways.size > 1) return { values, several: wanted, byOrder: [] };
  }
  return done();
}

function nameOne(device, name, rows) {
  const units = UNITS[device] ?? [];
  const said = rows.filter((row) => units.includes(row.label));
  // The row its unit names, else every row together: a model that gives a digit a line gives one number.
  const picked =
    said.length === 1 ? said : rows.filter((row) => !SHAPES.cuff.includes(row.label) && row.label !== "spo2");
  if (picked.length === 0) return { values: {}, several: [] };
  const text = (picked.length === 1 ? picked[0].text : picked.map((row) => row.text).join("")).replace(
    /^\.+|\.+$/g,
    "",
  );
  if (!/\d/.test(text)) return { values: {}, several: [] };
  const digits = text.replace(/\./g, "");
  const label = said.length === 1 ? said[0].label : undefined;
  const cuts = cutsOf(device, digits)
    .filter((cut) => cut.unit !== "mmol/L" || text.includes("."))
    .filter((cut) => !label || !cut.unit || cut.unit === label);
  const asWritten = cuts.filter((cut) => cut.rows[0] === text);
  const one = cuts.length === 1 ? cuts[0] : asWritten.length === 1 ? asWritten[0] : undefined;
  if (!one) return { values: {}, several: cuts.length > 1 ? [name] : [] };
  const unit = label ?? one.unit;
  return { values: { [name]: one.values[0] }, several: [], ...(unit ? { unit } : {}) };
}

/**
 * What the asks together come to, per name: `{value}` when every ask names the same number, `{doubt: true}` when
 * they differ (or only some name it), `{several: true}` when an ask had more than one fit, else `{empty: true}`.
 * `unit` only when every ask says the same one.
 */
export function namePhoto(device, answers) {
  const names = SHAPES[device] ?? [];
  const read = answers.map((answer) => nameAnswer(device, answer));
  const result = { values: {} };
  for (const name of names) {
    const said = read.map((one) => one.values[name]);
    if (read.length > 0 && said.every((value) => value !== undefined && value === said[0]))
      result.values[name] = {
        value: said[0],
        ...(read.some((one) => one.byOrder?.includes(name)) ? { byOrder: true } : {}),
      };
    else if (said.some((value) => value !== undefined)) result.values[name] = { doubt: true };
    else if (read.some((one) => one.several.includes(name))) result.values[name] = { several: true };
    else result.values[name] = { empty: true };
  }
  const units = read.map((one) => one.unit);
  if (units.length > 0 && units[0] && units.every((unit) => unit === units[0])) result.unit = units[0];
  return result;
}

/** The answers the namer takes of a photo: the labelled rows, else the plain list, as text or null. */
export const answersOf = (model) =>
  (model?.rowRuns ?? model?.listRuns ?? []).map((run) => (typeof run?.text === "string" ? run.text : null));

/** The plain list's answers alone, whatever else a build asked: the same namer, the other ask. */
export const listAnswers = (photo) =>
  (photo.model?.listRuns ?? []).map((run) => (typeof run?.text === "string" ? run.text : null));

/**
 * The counts, per group: per number the display shows, `right` (offered and right), `wrong` (OFFERED AND WRONG:
 * a wrong number, or one where the display shows none), `doubted`, `person` (several fits, or nothing: left to
 * the person), `byOrder` (offered with no label, by the rows' order or a cut alone) and `byOrderWrong`; per photo `whole` (every number offered and right), `partly` (some right, none wrong: less to
 * type already), `anyWrong`, `nothing`; and `unit` where the truth names one and the namer said one.
 */
export function scoreNamed(photos, truth, answers = (photo) => answersOf(photo.model)) {
  const groups = {};
  for (const photo of photos) {
    const known = truth[photo.id];
    const said = answers(photo);
    const device = photo.group.split(" ")[0];
    if (!known || said.length === 0 || !SHAPES[device]) continue;
    const group = (groups[photo.group] ??= {
      photos: 0,
      numbers: { right: 0, wrong: 0, doubted: 0, person: 0, byOrder: 0, byOrderWrong: 0 },
      photo: { whole: 0, partly: 0, anyWrong: 0, nothing: 0 },
      unit: { right: 0, wrong: 0 },
    });
    group.photos += 1;
    const named = namePhoto(device, said);
    let [right, wrong] = [0, 0];
    SHAPES[device].forEach((name, at) => {
      const shown = known.numbers[at] === undefined ? undefined : Number(known.numbers[at]);
      const one = named.values[name];
      if (one.value !== undefined) {
        if (one.byOrder) group.numbers.byOrder += 1;
        if (one.byOrder && one.value !== shown) group.numbers.byOrderWrong += 1;
        if (one.value === shown) right += 1;
        else wrong += 1;
      } else if (shown !== undefined) group.numbers[one.doubt ? "doubted" : "person"] += 1;
    });
    group.numbers.right += right;
    group.numbers.wrong += wrong;
    const all = known.numbers.length;
    group.photo[wrong ? "anyWrong" : right === all && all > 0 ? "whole" : right ? "partly" : "nothing"] += 1;
    if (known.unit && named.unit) group.unit[named.unit === known.unit ? "right" : "wrong"] += 1;
  }
  return groups;
}

/** The namer's lines: the dangerous count in capitals. */
export function reportNamed(groups, reader = "labels first, then the kind's shape") {
  const names = Object.keys(groups).sort();
  if (names.length === 0) return `${reader}: no answers yet`;
  const line = (group) =>
    `numbers offered and right ${group.numbers.right}, OFFERED AND WRONG ${group.numbers.wrong}, doubted ${group.numbers.doubted}, ` +
    `left to the person ${group.numbers.person} (named by order alone, no label: ${group.numbers.byOrder}, of them wrong ` +
    `${group.numbers.byOrderWrong}); photos whole and right ${group.photo.whole}, partly right and none wrong ` +
    `${group.photo.partly}, ANY WRONG ${group.photo.anyWrong}, nothing ${group.photo.nothing}` +
    `${group.unit.right + group.unit.wrong ? `; unit right ${group.unit.right}, wrong ${group.unit.wrong}` : ""}`;
  const add = (pick) => names.reduce((sum, name) => sum + pick(groups[name]), 0);
  const all = { numbers: {}, photo: {}, unit: {} };
  for (const [part, keys] of [
    ["numbers", ["right", "wrong", "doubted", "person", "byOrder", "byOrderWrong"]],
    ["photo", ["whole", "partly", "anyWrong", "nothing"]],
    ["unit", ["right", "wrong"]],
  ])
    for (const key of keys) all[part][key] = add((group) => group[part][key]);
  return [
    `${reader}, ${add((group) => group.photos)} photos: ${line(all)}`,
    ...names.map((name) => `  ${name}: ${line(groups[name])}`),
  ].join("\n");
}

// The names the form ask and the namer share must not drift apart.
for (const device of Object.keys(SHAPES)) if (!FORMS[device]) throw new Error(`no form for ${device}`);
