// Scores what the phone's own model said of the kept display photos (apps/web/ios/App/App/DisplayModel.swift):
// each photo was asked several times, each answer one line in a fixed form. A reading counts as SURE only when
// every answer parses, every answer agrees, nothing is `none`, and the numbers are plausible for the device;
// anything else is "not sure", which costs the person a look, never a wrong number. Counts only.

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { DISPLAY_PHOTOS_FOLDER } from "./recordingsDir.mjs";

export const MODEL_KIND = "caretook-display-model";

const within = (value, low, high) => value >= low && value <= high;

/** Each device's readings, in the order the person says them (readDisplays.mjs), and what is plausible. */
export const FORMS = {
  cuff: {
    names: ["SYS", "DIA", "PULSE"],
    plausible: ([sys, dia, pulse]) =>
      within(sys, 60, 260) && within(dia, 30, 160) && within(pulse, 25, 250) && sys > dia,
  },
  oximeter: {
    names: ["SPO2", "PULSE"],
    plausible: ([spo2, pulse]) => within(spo2, 50, 100) && within(pulse, 25, 250),
  },
  thermometer: {
    names: ["TEMP"],
    unit: /^(C|F|none)$/,
    plausible: ([temperature]) => within(temperature, 32, 43) || within(temperature, 89, 110),
  },
  scale: { names: ["WEIGHT"], unit: /^(lb|kg|none)$/, plausible: ([weight]) => within(weight, 2, 400) },
  glucose: {
    names: ["GLUCOSE"],
    unit: /^(mg\/dL|mmol\/L|none)$/,
    plausible: ([glucose]) => within(glucose, 20, 600) || within(glucose, 1.1, 33.3),
  },
};

/** What the kind ask calls each device, where it isn't the device's own word. */
const KIND_NAMES = { glucose: "glucose meter" };

const NUMBER = /^\d{1,3}(\.\d{1,2})?$/;

/**
 * One answer's readings, in the device's order: a number, or null for `none`. Null when the answer isn't the one
 * line asked for: a strict read, as a loose one would take a sentence's stray number for a reading.
 */
export function parseAnswer(device, text) {
  const form = FORMS[device];
  if (!form || typeof text !== "string") return null;
  const parts = text.trim().split(/\s+/);
  const wanted = [...form.names, ...(form.unit ? ["UNIT"] : [])];
  if (parts.length !== wanted.length) return null;
  const values = [];
  for (const [at, name] of wanted.entries()) {
    const [key, value, ...more] = parts[at].split("=");
    if (key !== name || value === undefined || more.length) return null;
    if (name === "UNIT") {
      if (!form.unit.test(value)) return null;
    } else if (value === "none") values.push(null);
    else if (NUMBER.test(value)) values.push(Number(value));
    else return null;
  }
  return values;
}

/** What the runs of one photo come to: `{values}` when sure, else `{notSure: why}`. */
export function sureOf(device, runs) {
  const form = FORMS[device];
  if (!form) return { notSure: "device" };
  if (!Array.isArray(runs) || runs.length < 2) return { notSure: "runs" };
  if (runs.some((run) => typeof run?.text !== "string")) return { notSure: "failed" };
  const read = runs.map((run) => parseAnswer(device, run.text));
  if (read.some((values) => values === null)) return { notSure: "form" };
  if (read.some((values) => values.join() !== read[0].join())) return { notSure: "disagree" };
  if (read[0].includes(null)) return { notSure: "notShown" };
  return form.plausible(read[0]) ? { values: read[0] } : { notSure: "implausible" };
}

const KINDS = [
  "cuff",
  "oximeter",
  "thermometer",
  "scale",
  "glucose meter",
  "bedside monitor",
  "other",
  "can't tell",
];

/** The kind of device the runs name with no hint: sure only when every answer is one of the list and all agree. */
export function kindOf(runs) {
  if (!Array.isArray(runs) || runs.length < 2) return { notSure: "runs" };
  const said = runs.map((run) =>
    typeof run?.text === "string"
      ? run.text.trim().toLowerCase().replace(/\.$/, "").replace("\u2019", "'")
      : null,
  );
  if (said.some((one) => !KINDS.includes(one))) return { notSure: "form" };
  if (said.some((one) => one !== said[0])) return { notSure: "disagree" };
  return said[0] === "can't tell" ? { notSure: "cantTell" } : { kind: said[0] };
}

const same = (values, truth) =>
  values.length === truth.numbers.length && values.every((value, at) => value === Number(truth.numbers[at]));

/**
 * The counts. `photos`: each `{id, group, model}` (`model` as the phone wrote it, or undefined); `truth` by id.
 * Per group: `sure` right and wrong and `notSure` by why; and each single answer alone, to see what agreeing buys.
 */
export function scoreModel(photos, truth) {
  const groups = {};
  for (const photo of photos) {
    const known = truth[photo.id];
    if (!known || !photo.model) continue;
    const device = photo.group.split(" ")[0];
    const group = (groups[photo.group] ??= {
      photos: 0,
      right: 0,
      wrong: 0,
      notSure: {},
      single: { right: 0, wrong: 0, none: 0 },
      kind: { right: 0, wrong: 0, notSure: 0, unasked: 0 },
    });
    const named = photo.model.kindRuns ? kindOf(photo.model.kindRuns) : undefined;
    group.kind[
      !named
        ? "unasked"
        : !named.kind
          ? "notSure"
          : named.kind === (KIND_NAMES[device] ?? device)
            ? "right"
            : "wrong"
    ] += 1;
    group.photos += 1;
    const sure = sureOf(device, photo.model.runs);
    if (sure.values) group[same(sure.values, known) ? "right" : "wrong"] += 1;
    else group.notSure[sure.notSure] = (group.notSure[sure.notSure] ?? 0) + 1;
    for (const run of photo.model.runs ?? []) {
      const values = parseAnswer(device, run?.text);
      if (!values || values.includes(null)) group.single.none += 1;
      else group.single[same(values, known) ? "right" : "wrong"] += 1;
    }
  }
  return groups;
}

/** The lines to read: wrong and sure first. */
export function reportModel(groups) {
  const names = Object.keys(groups).sort();
  if (names.length === 0) return "the phone's own model: no answers fetched yet";
  const total = (key) => names.reduce((sum, name) => sum + groups[name][key], 0);
  const unsure = (group) => Object.values(group.notSure).reduce((sum, count) => sum + count, 0);
  const lines = [
    `the phone's own model, ${total("photos")} photos: WRONG AND SURE ${total("wrong")}, right and sure ${total("right")}, ` +
      `not sure ${names.reduce((sum, name) => sum + unsure(groups[name]), 0)}`,
  ];
  for (const name of names) {
    const group = groups[name];
    const why = Object.entries(group.notSure)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([reason, count]) => `${reason} ${count}`)
      .join(", ");
    lines.push(
      `  ${name}: wrong and sure ${group.wrong}, right and sure ${group.right}, not sure ${unsure(group)}` +
        `${why ? ` (${why})` : ""}; each answer alone: right ${group.single.right}, wrong ${group.single.wrong}, ` +
        `none or not the form ${group.single.none}`,
    );
    if (group.kind.unasked < group.photos)
      lines.push(
        `    which kind of device, with no hint: right ${group.kind.right}, wrong and sure ${group.kind.wrong}, ` +
          `not sure ${group.kind.notSure}`,
      );
  }
  return lines.join("\n");
}

/** What the phone wrote for a kept photo, or undefined when there is none to read. */
export function readModel(dir, id) {
  const file = join(dir, DISPLAY_PHOTOS_FOLDER, `${id}.model.json`);
  if (!existsSync(file)) return undefined;
  try {
    const said = JSON.parse(readFileSync(file, "utf8"));
    return said?.kind === MODEL_KIND && Array.isArray(said.runs) ? said : undefined;
  } catch {
    return undefined;
  }
}

// ---- The plain list (ask B): the phone's model lists what stands on the screen, naming nothing; the rules
// here say which number is which, so they change without a new build. The digits are taken in order and cut
// every way into the numbers the kind of device shows; only the plausible cuts are kept. Exactly one cut is a
// reading; several or none, and the person settles it. A plausible misread can't be told by a cut: counted apart.

/** What is plausible, per kind (the coordinator's ranges, 2026-12-24). A scale takes nearly any weight. */
export const RANGES = {
  cuff: { sys: [70, 250], dia: [40, 150], pulse: [30, 220] },
  oximeter: { spo2: [70, 100], pulse: [30, 220] },
  thermometer: { F: [95, 108], C: [35, 42] },
  scale: { weight: [2, 700] },
  glucose: { "mg/dL": [20, 600], "mmol/L": [1.1, 33.3] },
};

/** How many digits may stand after the point, per one-number kind and unit: `[fewest, most]`. */
const DECIMALS = {
  thermometer: { F: [0, 2], C: [0, 2] },
  scale: { weight: [0, 2] },
  glucose: { "mg/dL": [0, 0], "mmol/L": [1, 1] },
};

/**
 * A line's decimal comma as a point ("5,6 mmol/L"): only where the line has one comma, straight between two
 * digits, with one digit after it. A comma between numbers or digits ("96, 55"; "1, 2, 7") stays a separator.
 */
export const decimalComma = (line) =>
  (line.match(/,/g) ?? []).length === 1 ? line.replace(/(\d),(\d)(?!\d)/, "$1.$2") : line;

const CLOCK = /\d\s*:\s*\d|\d\s*[-/]\s*\d/;

/**
 * A plain-list answer as it came: its digits in order, and its `rows` (each line's or comma part's digits,
 * with a point where the answer wrote one) and `points` (each written point, as the digits before it). A line
 * that is a clock or a date is left out. Null with no digit.
 */
export function listOf(text) {
  if (typeof text !== "string") return null;
  const parts = text
    .split(/\n+/)
    .map(decimalComma)
    .join("\n")
    .split(/[\n,;]+/)
    .filter((part) => !CLOCK.test(part))
    .map((part) => part.replace(/[^0-9.]/g, ""));
  const rows = parts.map((part) => part.replace(/^\.+|\.+$/g, "")).filter((part) => /\d/.test(part));
  const digits = rows.join("").replace(/\./g, "");
  // Where the answer wrote a point, as how many digits stand before it: a model that gives a digit a line
  // gives the point a line of its own, and no row holds it then.
  const points = [];
  let before = 0;
  for (const mark of parts.join(""))
    if (mark !== ".") before += 1;
    else if (before > 0 && before < digits.length && !points.includes(before)) points.push(before);
  return digits ? { digits, rows, points } : null;
}

const whole = (part) => (/^[1-9]\d{1,2}$/.test(part) ? Number(part) : null);
const inside = (value, [low, high]) => value !== null && value >= low && value <= high;

/** One number from all the digits, the point wherever a range allows it: each `{values, rows, unit}`. */
function pointed(device, digits) {
  const found = [];
  for (const [unit, range] of Object.entries(RANGES[device])) {
    const [fewest, most] = DECIMALS[device][unit];
    for (let after = fewest; after <= most && after < digits.length; after += 1) {
      const head = digits.slice(0, digits.length - after);
      if (head.length > 1 && head.startsWith("0")) continue;
      const text = after ? `${head}.${digits.slice(-after)}` : head;
      if (inside(Number(text), range)) found.push({ values: [Number(text)], rows: [text], unit });
    }
  }
  return found;
}

/** Every plausible cut of the digits into the kind's numbers: each `{values, rows, unit?}`. */
export function cutsOf(device, digits) {
  const found = [];
  if (device === "cuff" || device === "oximeter") {
    const names = device === "cuff" ? ["sys", "dia", "pulse"] : ["spo2", "pulse"];
    const ranges = RANGES[device];
    const walk = (rest, parts) => {
      if (parts.length === names.length) {
        if (rest.length) return;
        const values = parts.map(whole);
        if (!values.every((value, at) => inside(value, ranges[names[at]]))) return;
        if (device === "cuff" && values[0] <= values[1]) return;
        found.push({ values, rows: parts });
        return;
      }
      for (const size of [2, 3])
        if (rest.length >= size) walk(rest.slice(size), [...parts, rest.slice(0, size)]);
    };
    walk(digits, []);
  } else if (device === "scale")
    found.push(...pointed(device, digits).map(({ values, rows }) => ({ values, rows })));
  else if (DECIMALS[device]) found.push(...pointed(device, digits));
  return found;
}

/**
 * What one plain-list answer comes to for a known kind: `{read: values, unit?, by}` with exactly one plausible
 * cut (`by: "cut"`), or with several of which exactly one is the answer's own rows and points (`by: "rows"`: rows
 * break a tie, they never override); else `{several: n}` or `{none: true}`.
 */
export function readList(device, text) {
  const list = listOf(text);
  if (!list) return { none: true };
  // A meter in mmol/L always shows its point: a point the answer never wrote is not put in for it (a digit
  // dropped from a mg/dL reading would otherwise pass as a small mmol/L one).
  const cuts = cutsOf(device, list.digits).filter((cut) => cut.unit !== "mmol/L" || list.points.length > 0);
  if (cuts.length === 0) return { none: true };
  const pick = (cut, by) => ({ read: cut.values, ...(cut.unit ? { unit: cut.unit } : {}), by });
  if (cuts.length === 1) return pick(cuts[0], "cut");
  const asCame = cuts.filter((cut) => cut.rows.join(" ") === list.rows.join(" "));
  if (asCame.length === 1) return pick(asCame[0], "rows");
  // One number, and the answer wrote one point: the cut with its point there, whatever lines it came on.
  const pointed = cuts.filter(
    (cut) => cut.rows.length === 1 && list.points.length === 1 && cut.rows[0].indexOf(".") === list.points[0],
  );
  return pointed.length === 1 ? pick(pointed[0], "rows") : { several: cuts.length };
}

const digitsOfTruth = (known) => known.numbers.join("").replace(/\D/g, "");

/**
 * The plain list's counts, per group and answer by answer: `digits` (the bare list right and whole, or not),
 * then what the cutting made of it: one cut and right, ONE CUT AND WRONG, several, none; `unit` where the truth
 * names one and a cut gave one; and `photos`: every answer of a photo one cut, agreeing and right, or wrong.
 * `runsOf` says where a photo's answers are: the phone's model's by default, or any other reader's, each
 * `{text}` (its digits as it gave them, a number a line or not), so one scorer serves whatever reads.
 */
export function scoreList(photos, truth, runsOf = (photo) => photo.model?.listRuns) {
  const groups = {};
  for (const photo of photos) {
    const known = truth[photo.id];
    const runs = runsOf(photo);
    if (!known || !Array.isArray(runs) || runs.length === 0) continue;
    const device = photo.group.split(" ")[0];
    const group = (groups[photo.group] ??= {
      photos: 0,
      answers: 0,
      failed: 0,
      digits: { right: 0, wrong: 0 },
      cut: { right: 0, wrong: 0, several: 0, none: 0, byRows: 0 },
      unit: { right: 0, wrong: 0 },
      sure: { right: 0, wrong: 0, notSure: 0 },
    });
    group.photos += 1;
    const reads = [];
    for (const run of runs) {
      if (typeof run?.text !== "string") {
        group.failed += 1;
        reads.push(null);
        continue;
      }
      group.answers += 1;
      group.digits[listOf(run.text)?.digits === digitsOfTruth(known) ? "right" : "wrong"] += 1;
      const said = readList(device, run.text);
      reads.push(said.read ? said.read.join() : null);
      if (!said.read) group.cut[said.several ? "several" : "none"] += 1;
      else {
        group.cut[same(said.read, known) ? "right" : "wrong"] += 1;
        if (said.by === "rows") group.cut.byRows += 1;
        if (known.unit && said.unit) group.unit[said.unit === known.unit ? "right" : "wrong"] += 1;
      }
    }
    if (reads.some((read) => read === null || read !== reads[0])) group.sure.notSure += 1;
    else group.sure[reads[0] === known.numbers.map(Number).join() ? "right" : "wrong"] += 1;
  }
  return groups;
}

/** The plain list's lines: the bare list first, then the dangerous count. */
export function reportList(groups, reader = "the plain list") {
  const names = Object.keys(groups).sort();
  if (names.length === 0) return `${reader}: no answers yet`;
  const sum = (pick) => names.reduce((total, name) => total + pick(groups[name]), 0);
  const line = (group) =>
    `the bare list right and whole ${group.digits.right} of ${group.answers}; cut: one and right ${group.cut.right}, ` +
    `ONE CUT AND WRONG ${group.cut.wrong}, several ${group.cut.several}, none ${group.cut.none}` +
    `${group.cut.byRows ? ` (${group.cut.byRows} settled by the rows as they came)` : ""}` +
    `${group.failed ? `; ${group.failed} without an answer` : ""}` +
    `${group.unit.right + group.unit.wrong ? `; unit by the range: right ${group.unit.right}, wrong ${group.unit.wrong}` : ""}` +
    `; by photo, all answers agreeing: right ${group.sure.right}, WRONG ${group.sure.wrong}, not sure ${group.sure.notSure}`;
  const all = {
    answers: sum((group) => group.answers),
    failed: sum((group) => group.failed),
    digits: { right: sum((group) => group.digits.right) },
    cut: Object.fromEntries(
      ["right", "wrong", "several", "none", "byRows"].map((key) => [key, sum((group) => group.cut[key])]),
    ),
    unit: { right: sum((group) => group.unit.right), wrong: sum((group) => group.unit.wrong) },
    sure: Object.fromEntries(
      ["right", "wrong", "notSure"].map((key) => [key, sum((group) => group.sure[key])]),
    ),
  };
  return [
    `${reader}, our rules naming the numbers, ${sum((group) => group.photos)} photos: ${line(all)}`,
    ...names.map((name) => `  ${name}: ${line(groups[name])}`),
  ].join("\n");
}

/** Every way one digit is dropped, doubled or swapped with its neighbour, the unchanged string left out. */
export function slips(digits) {
  const made = new Set();
  for (let at = 0; at < digits.length; at += 1) {
    made.add(digits.slice(0, at) + digits.slice(at + 1));
    made.add(digits.slice(0, at + 1) + digits.slice(at));
    if (at + 1 < digits.length)
      made.add(digits.slice(0, at) + digits[at + 1] + digits[at] + digits.slice(at + 2));
  }
  made.delete(digits);
  return [...made];
}

/** Made-up readings per kind, spread over what a body gives. */
export const MADE_UP_READINGS = {
  cuff: [90, 104, 118, 127, 139, 152, 168, 181]
    .flatMap((sys, at) =>
      [52, 61, 75, 88, 96].map((dia, more) => [sys, dia, 48 + (((at * 5 + more) * 7) % 70)]),
    )
    .filter(([sys, dia]) => sys > dia + 15),
  oximeter: [88, 91, 94, 96, 97, 98, 99, 100].flatMap((spo2, at) =>
    [47, 58, 66, 73, 85, 97, 104, 121].map((pulse, more) => [spo2, pulse + ((at + more) % 3)]),
  ),
  thermometer: [
    "96.8",
    "97.4",
    "98.1",
    "98.6",
    "99.5",
    "100.2",
    "101.7",
    "103.1",
    "36.4",
    "36.9",
    "37.5",
    "38.2",
    "39.6",
  ].map((value) => [value]),
  scale: ["48.5", "61.2", "74.9", "83.0", "97.6", "112.4", "135.8", "164.2", "201.6", "243.0"].map(
    (value) => [value],
  ),
  glucose: [
    "54",
    "72",
    "88",
    "95",
    "104",
    "118",
    "128",
    "147",
    "183",
    "226",
    "301",
    "4.2",
    "5.6",
    "7.8",
    "11.3",
    "16.9",
  ].map((value) => [value]),
};

/**
 * How often the cutting catches a slip, per kind, on the made-up readings: of every reading with one digit
 * dropped, doubled or swapped, `caught` (no cut, or several: the person is asked), `missed` (one cut, and wrong)
 * and, of the readings as they are, `clean` (one cut and right) of `readings`. A kind with one number keeps its
 * point where the display has it (so many digits from the right), as a slipped answer would; a kind with several
 * numbers is cut from its digits alone.
 */
export function cutCheck() {
  const kinds = {};
  for (const [device, readings] of Object.entries(MADE_UP_READINGS)) {
    const kind = (kinds[device] = { readings: readings.length, clean: 0, slips: 0, caught: 0, missed: 0 });
    for (const reading of readings) {
      const digits = reading.join("").replace(/\D/g, "");
      const right = reading.map(Number).join();
      const after = reading.length === 1 ? (String(reading[0]).split(".")[1]?.length ?? 0) : 0;
      const one = (string) => {
        const text =
          after && string.length > after ? `${string.slice(0, -after)}.${string.slice(-after)}` : string;
        return readList(device, text).read?.join() ?? null;
      };
      if (one(digits) === right) kind.clean += 1;
      for (const slip of slips(digits)) {
        kind.slips += 1;
        const read = one(slip);
        kind[read === null || read === right ? "caught" : "missed"] += 1;
      }
    }
  }
  return kinds;
}

export const reportCutCheck = (kinds) =>
  Object.entries(kinds)
    .map(
      ([device, kind]) =>
        `  ${device}: ${kind.clean} of ${kind.readings} made-up readings give one cut and right; of ${kind.slips} slips ` +
        `(a digit dropped, doubled or swapped) caught ${kind.caught}, MISSED ${kind.missed}`,
    )
    .join("\n");
