#!/usr/bin/env node
// Reads every display photo kept on this Mac again, each way the phone reads one and each way only the Mac has
// yet (displayReader/main.swift), and scores each way against the numbers a person read off the photo. So a new
// way of reading is tried on the photos already taken, with no new sitting. The photos and the numbers stay in
// the private folder (docs/domain/scan-recordings.md); this prints counts, and what was read only when asked.
//
//   pnpm scan:read-displays                      every kept photo, counts by device and way
//   pnpm scan:read-displays --show               also each photo's rows, each way (to this terminal alone)
//   pnpm scan:read-displays --original           the whole photos, not the ones cut on the phone
//   pnpm scan:read-displays --truth <id> 120 80 72 [--ignore 10:42]
//   pnpm scan:read-displays --model   (only what the phone's own model said, scored)
//   pnpm scan:read-displays --cuts    (made-up readings: how often the cutting catches a slipped digit)
//                                                what the photo shows (and what on it doesn't count)
//
// A way of our own that read segment digits by their shape was tried and did not reach the bar on real photos
// (commit 64875dedc has it, with its drawn displays); a later way is added to the reader and to WAYS, and is
// scored here on the photos already kept.

import {
  cutCheck,
  readModel,
  reportCutCheck,
  reportList,
  reportModel,
  scoreList,
  scoreModel,
} from "./displayModel.mjs";
import { listAnswers, reportNamed, scoreNamed } from "./displayNamer.mjs";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { passes } from "./pullDisplayTry.mjs";
import { DISPLAY_PHOTOS_FOLDER, photoNames, recordingsDir } from "./recordingsDir.mjs";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
/** The reader's sources: the Mac's own ways, and the label check's four, the same file the phone's build has. */
const SOURCES = ["scripts/scan-check/displayReader/main.swift", "apps/web/ios/App/App/DisplayArms.swift"];

/** Every way, the phone's four first, in the order they are printed. */
export const WAYS = ["still", "raw", "thickDark", "thickLight", "contrast", "twoTone"];

/** The numbers a person read off the photos, by photo id: beside the photos, never in the repo. */
export const TRUTH_FILE = "truth.json";
const isNumber = (text) => /^\d+(\.\d+)?$/.test(text);
/** A unit printed right after a number, as a text reader gives the two in one. */
const UNIT = /(°?[CF]|%|lbs?|kg|mmHg|bpm)$/i;
/** Whether a way itself says a row of its reading is unclear: its own mark, or a shape it couldn't name. */
const unclear = (read) => read.unsure?.some(Boolean) || read.rows.some((row) => row.includes("?"));

/** Every number in a way's rows, as text. A point is kept; anything else parts two numbers. */
export const numbersIn = (rows) => rows.flatMap((row) => row.match(/\d+(?:\.\d+)?/g) ?? []);

const without = (from, taken) => {
  const left = [...from];
  for (const value of taken) {
    const at = left.findIndex((other) => Number(other) === Number(value));
    if (at >= 0) left.splice(at, 1);
  }
  return left;
};

/**
 * One way's outcome on one photo, in the words of the phone's taps: `allRight` (every number of the display and
 * no other), `someMissing` (none wrong, one absent), `wrongNumber` (a number the display doesn't show), `nothing`
 * or `failed`; and `notSure` when the way itself says a row of it is unclear, which is never counted as a wrong
 * number: it asks the person. `truth.ignore` names what stands on the display and doesn't count: a clock, a date,
 * a memory mark.
 */
export function judge(read, truth) {
  if (!read || "failed" in read) return "failed";
  if (unclear(read)) return "notSure";
  // What is ignored goes number by number: a clock's colon parts two.
  const numbers = without(numbersIn(read.rows), numbersIn(truth.ignore ?? []));
  if (numbers.length === 0) return "nothing";
  if (without(numbers, truth.numbers).length > 0) return "wrongNumber";
  return without(truth.numbers, numbers).length > 0 ? "someMissing" : "allRight";
}

const noTally = () => ({ allRight: 0, someMissing: 0, wrongNumber: 0, nothing: 0, failed: 0, notSure: 0 });

const within = (value, least, most) => value >= least && value <= most;

/** The printed marks that name a number, as a text reader gives them. */
const MARKS = {
  sys: /\bsys/i,
  dia: /\bdia/i,
  spo2: /sp\s*[o0]\s*2|%/i,
  pulse: /\bpr\b|bpm|\bpul|♥/i,
};

/**
 * Which of the numbers a printed mark names; none when no word is that mark. A mark stands beside its number or
 * over or under it: the number whose height, or whose width, the mark's middle falls within, the nearest of
 * those; else the nearest of all.
 */
function nearest(mark, words, boxes) {
  const word = words.find(({ text }) => MARKS[mark].test(text));
  if (!word) return undefined;
  const x = word.left + word.wide / 2;
  const y = word.top + word.high / 2;
  const far = boxes.map((box) =>
    Math.hypot(Math.max(box.left - x, 0, x - box.right), Math.max(box.top - y, 0, y - box.foot)),
  );
  const level = boxes.map((box) => (y >= box.top && y <= box.foot) || (x >= box.left && x <= box.right));
  const among = level.some(Boolean) ? far.map((distance, at) => (level[at] ? distance : Infinity)) : far;
  return among.indexOf(Math.min(...among));
}

/**
 * Which number is which, best for a way that says where its rows stand (`places`): by the device's own layout, by
 * what a body can show, and by the words printed beside the numbers (`words`, each with its place). Answers
 * `{values}`, or `{notSure: why}`: an unclear row, a count that isn't the device's, numbers no person has, or
 * nothing to tell two numbers apart. A cuff: three whole numbers, the upper pressure over the lower over the
 * pulse; a printed SYS or DIA beside another number than its own unsettles it. An oximeter: two; a pulse over 100
 * says itself, and otherwise only a printed mark does (a pulse shown as oxygen would frighten someone): with no
 * mark it isn't sure. A thermometer and a scale: one.
 */
export function rolesOf(device, read, words = []) {
  if (!read || "failed" in read) return { notSure: "failed" };
  // The printed words couldn't be read at all: no mark seen is not no mark there.
  if (!Array.isArray(words)) return { notSure: "failed" };
  if (unclear(read)) return { notSure: "unclear" };
  // Top to bottom, and left to right along a row; each number's box, where the row's place is known. A text
  // reader gives the printed words too: a word with no digit is a mark, not a reading, and a number may carry
  // its unit. Digits mixed with anything else are a reading it couldn't make out.
  const texts = [];
  const centres = [];
  for (const [at, row] of read.rows.entries()) {
    const inRow = row.split(" ").filter(Boolean);
    const place = read.places?.[at];
    for (const [nth, said] of inRow.entries()) {
      if (!/\d/.test(said)) continue;
      const text = said.replace(UNIT, "");
      if (!isNumber(text)) return { notSure: "unclear" };
      texts.push(text);
      if (place)
        centres.push({
          left: place.left + (place.wide * nth) / inRow.length,
          right: place.left + (place.wide * (nth + 1)) / inRow.length,
          top: place.top,
          foot: place.top + place.high,
        });
    }
  }
  const numbers = texts.map(Number);
  const whole = texts.every((text) => !text.includes("."));
  const placed = centres.length === numbers.length;
  if (device === "cuff") {
    if (numbers.length !== 3 || !whole) return { notSure: "count" };
    const [sys, dia, pulse] = numbers;
    if (!(sys > dia && within(sys, 60, 260) && within(dia, 30, 160) && within(pulse, 30, 220)))
      return { notSure: "implausible" };
    if (placed && [nearest("sys", words, centres) ?? 0, nearest("dia", words, centres) ?? 1].join() !== "0,1")
      return { notSure: "marks" };
    return { values: { sys, dia, pulse } };
  }
  if (device === "oximeter") {
    if (numbers.length !== 2 || !whole) return { notSure: "count" };
    let first = 0;
    if (numbers[0] > 100 && numbers[1] <= 100) first = 1;
    else if (numbers[0] <= 100 && numbers[1] <= 100) {
      // Either could be the oxygen: only a printed mark says.
      const oxygen = placed ? nearest("spo2", words, centres) : undefined;
      const beat = placed ? nearest("pulse", words, centres) : undefined;
      if ((oxygen === undefined && beat === undefined) || oxygen === beat) return { notSure: "unmarked" };
      first = oxygen ?? 1 - beat;
    }
    const spo2 = numbers[first];
    const pulse = numbers[1 - first];
    return within(spo2, 50, 100) && within(pulse, 25, 250)
      ? { values: { spo2, pulse } }
      : { notSure: "implausible" };
  }
  if (device === "thermometer") {
    if (numbers.length !== 1) return { notSure: "count" };
    const [temperature] = numbers;
    return within(temperature, 32, 43) || within(temperature, 89, 110)
      ? { values: { temperature } }
      : { notSure: "implausible" };
  }
  if (device === "scale") {
    if (numbers.length !== 1) return { notSure: "count" };
    return within(numbers[0], 2, 400) ? { values: { weight: numbers[0] } } : { notSure: "implausible" };
  }
  return { notSure: "device" };
}

/** Whether the rule named each number as the person did, who says them in the device's order (`rolesOf`). */
export function judgeRoles(device, read, truth, words) {
  const named = rolesOf(device, read, words);
  if ("notSure" in named) return "notSure";
  const values = Object.values(named.values);
  return values.length === truth.numbers.length &&
    values.every((value, at) => value === Number(truth.numbers[at]))
    ? "right"
    : "wrong";
}

/**
 * The counts of a run. `photos`: each `{id, group, ways}` as the reader gave it; `truth`: the numbers by id.
 * A photo with no truth is counted and scored nowhere.
 */
export function score(photos, truth) {
  const groups = {};
  let unjudged = 0;
  for (const photo of photos) {
    const group = (groups[photo.group] ??= {
      photos: 0,
      judged: 0,
      tallies: {},
      watch: {},
    });
    group.photos += 1;
    const known = truth[photo.id];
    if (!known) {
      unjudged += 1;
      continue;
    }
    group.judged += 1;
    const device = photo.group.split(" ")[0];
    const aside = numbersIn(known.ignore ?? []).map(Number);
    for (const way of WAYS) {
      const read = photo.ways?.[way];
      (group.tallies[way] ??= noTally())[judge(read, known)] += 1;
      const watch = (group.watch[way] ??= {
        roles: { right: 0, wrong: 0, notSure: 0 },
        unmarked: 0,
        clock: 0,
      });
      watch.roles[judgeRoles(device, read, known, photo.words)] += 1;
      // The two to watch: two numbers nothing printed tells apart, and a clock or date taken for a reading.
      if (rolesOf(device, read, photo.words).notSure === "unmarked") watch.unmarked += 1;
      if (read?.rows && numbersIn(read.rows).some((number) => aside.includes(Number(number))))
        watch.clock += 1;
    }
  }
  return { groups, unjudged };
}

/** The lines to read: each kind of device, each way's counts among its judged photos, and the bar. */
export function report({ groups, unjudged }) {
  const lines = [];
  for (const [name, group] of Object.entries(groups).sort(([a], [b]) => a.localeCompare(b))) {
    lines.push(
      `${name}: ${group.photos} ${group.photos === 1 ? "photo" : "photos"}, ${group.judged} with its numbers`,
    );
    for (const [way, tally] of Object.entries(group.tallies))
      lines.push(
        `  ${way}: all right ${tally.allRight}, some missing ${tally.someMissing}, a wrong number ${tally.wrongNumber}, ` +
          `nothing ${tally.nothing}, failed ${tally.failed}${tally.notSure ? `, not sure ${tally.notSure}` : ""}` +
          `${passes(tally, group.judged, name.endsWith(" real")) ? " · passes" : ""}`,
      );
    for (const [way, watch] of Object.entries(group.watch))
      lines.push(
        `  ${way}, which number is which: right ${watch.roles.right}, wrong ${watch.roles.wrong}, not sure ${watch.roles.notSure}` +
          ` (no printed mark to tell two numbers apart: ${watch.unmarked}); a clock or date read as a reading: ${watch.clock}`,
      );
  }
  if (lines.length === 0) lines.push("no photo here yet: pnpm scan:display-try fetches them");
  if (unjudged > 0)
    lines.push(
      `${unjudged} without its numbers: pnpm scan:read-displays --show, then --truth <id> <numbers> for each`,
    );
  return lines.join("\n");
}

/** The numbers said so far, by photo id; none when nobody has said any. */
export function readTruth(dir) {
  const file = join(dir, DISPLAY_PHOTOS_FOLDER, TRUTH_FILE);
  return existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};
}

/** Says what one photo shows. The id may be its first characters, when they name one photo only. */
export function setTruth(dir, start, numbers, ignore = []) {
  const ids = photoIds(dir).filter((id) => id.startsWith(start));
  if (ids.length !== 1) throw new Error(ids.length ? "that names several photos" : "no photo of that name");
  if (!numbers.every(isNumber))
    throw new Error("the numbers are digits, with a point where the display has one");
  const folder = join(dir, DISPLAY_PHOTOS_FOLDER);
  const truth = { ...readTruth(dir), [ids[0]]: { numbers, ...(ignore.length ? { ignore } : {}) } };
  const part = join(folder, `.${TRUTH_FILE}.part`);
  writeFileSync(part, `${JSON.stringify(truth, null, 2)}\n`, { mode: 0o600 });
  chmodSync(part, 0o600);
  renameSync(part, join(folder, TRUTH_FILE));
  return ids[0];
}

/** The kept photos, by id: each has the photo as it was cut on the phone. */
export const photoIds = (dir) =>
  photoNames(dir)
    .filter((name) => name.endsWith(".jpg") && !name.endsWith(".original.jpg"))
    .map((name) => name.slice(0, 36));

/** A photo's device and whether it was the device itself or a picture of one, from its note. */
function groupOf(dir, id) {
  try {
    const note = JSON.parse(readFileSync(join(dir, DISPLAY_PHOTOS_FOLDER, `${id}.json`), "utf8"));
    return `${note.device} ${note.real ? "real" : "picture"}`;
  } catch {
    return "unknown";
  }
}

/** Builds the reader when its sources changed, into the app's build folder (git-ignored), and says where it is. */
export function buildReader(into = join(ROOT, "apps/web/build/display-reader")) {
  if (process.platform !== "darwin") throw new Error("the reader is the Mac's own: it runs on a Mac only");
  const sources = SOURCES.map((path) => join(ROOT, path));
  const hash = createHash("sha256");
  for (const source of sources) hash.update(readFileSync(source));
  const tool = join(into, `display-reader-${hash.digest("hex").slice(0, 12)}`);
  if (existsSync(tool)) return tool;
  mkdirSync(into, { recursive: true });
  // The label check's file is compiled only under its own flag.
  execFileSync("xcrun", ["swiftc", "-O", "-D", "LABEL_CHECK", "-o", `${tool}.part`, ...sources], {
    stdio: ["ignore", "ignore", "inherit"],
  });
  renameSync(`${tool}.part`, tool);
  return tool;
}

/** Each file read every way: `{file, ways}` a file, or `{file, failed}`. */
export function readPhotos(tool, files) {
  if (files.length === 0) return [];
  const out = execFileSync(tool, ["read", ...files], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  return out
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line));
}

/** Each photo's rows, way by way, and its numbers when said: for the person at this terminal, never a log. */
const shown = (photos, truth) =>
  photos
    .flatMap((photo) => [
      `${photo.id}  ${photo.group}  ${truth[photo.id] ? `shows ${truth[photo.id].numbers.join(" ")}` : "no numbers said yet"}`,
      ...WAYS.map((way) => {
        const read = photo.ways?.[way];
        const text =
          !read || "failed" in read
            ? "failed"
            : read.rows.map((row, at) => `${row}${read.unsure?.[at] ? " (not sure)" : ""}`).join(" | ") ||
              "nothing";
        return `  ${way}: ${text}${truth[photo.id] ? `  (${judge(read, truth[photo.id])})` : ""}`;
      }),
    ])
    .join("\n");

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const flag = (name) => args.includes(name);
  try {
    if (flag("--truth")) {
      const said = args.slice(args.indexOf("--truth") + 1);
      const cut = said.indexOf("--ignore");
      const [id, ...numbers] = cut < 0 ? said : said.slice(0, cut);
      if (!id || numbers.length === 0)
        throw new Error("usage: --truth <id> <numbers> [--ignore <what doesn't count>]");
      setTruth(recordingsDir(), id, numbers, cut < 0 ? [] : said.slice(cut + 1));
      console.log("said");
    } else if (flag("--cuts")) {
      // No photo is read: how often the cutting of a plain digit list catches a slip, on made-up readings.
      console.log(reportCutCheck(cutCheck()));
    } else if (flag("--model")) {
      // Only what the phone's own model said, scored: the Mac's own reader isn't run.
      const dir = recordingsDir();
      const truth = readTruth(dir);
      const photos = photoIds(dir).map((id) => ({ id, group: groupOf(dir, id), model: readModel(dir, id) }));
      console.log(reportModel(scoreModel(photos, truth)));
      console.log(reportList(scoreList(photos, truth)));
      console.log(reportNamed(scoreNamed(photos, truth), "named from the labelled rows"));
      console.log(reportNamed(scoreNamed(photos, truth, listAnswers), "named from the plain list"));
    } else {
      const dir = recordingsDir();
      const ids = photoIds(dir);
      const ending = flag("--original") ? ".original.jpg" : ".jpg";
      const files = ids.map((id) => join(dir, DISPLAY_PHOTOS_FOLDER, `${id}${ending}`));
      const kept = ids.filter((_, at) => existsSync(files[at]));
      const read = readPhotos(
        buildReader(),
        files.filter((file) => existsSync(file)),
      );
      const byFile = new Map(read.map((one) => [one.file, one]));
      const photos = kept.map((id) => ({
        id,
        group: groupOf(dir, id),
        // By the file the reader names, never by its place in the list: a dropped line must not shift the rest.
        ways: byFile.get(`${id}${ending}`)?.ways,
        words: byFile.get(`${id}${ending}`)?.words,
      }));
      const truth = readTruth(dir);
      if (flag("--show")) console.log(shown(photos, truth));
      console.log(report(score(photos, truth)));
      console.log(
        reportModel(
          scoreModel(
            photos.map((photo) => ({ ...photo, model: readModel(dir, photo.id) })),
            truth,
          ),
        ),
      );
      console.log(
        reportList(
          scoreList(
            photos.map((photo) => ({ ...photo, model: readModel(dir, photo.id) })),
            truth,
          ),
        ),
      );
    }
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}
