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
};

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

const KINDS = ["cuff", "oximeter", "thermometer", "scale", "glucose meter", "other", "can't tell"];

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
    group.kind[!named ? "unasked" : !named.kind ? "notSure" : named.kind === device ? "right" : "wrong"] += 1;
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
