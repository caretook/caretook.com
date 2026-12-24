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
//                                                what the photo shows (and what on it doesn't count)
//   pnpm scan:read-displays --made-up            drawn displays of made-up numbers, to try a way with no photo
//   pnpm scan:read-displays --held-out           the drawn displays kept aside, which no rule was shaped on

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { passes } from "./pullDisplayTry.mjs";
import { DISPLAY_PHOTOS_FOLDER, photoNames, recordingsDir } from "./recordingsDir.mjs";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
/** The reader's sources: the Mac's own ways, and the label check's four, the same file the phone's build has. */
const SOURCES = ["scripts/scan-check/displayReader/main.swift", "apps/web/ios/App/App/DisplayArms.swift"];

/** Every way, the phone's four first, in the order they are printed. */
export const WAYS = ["still", "raw", "thickDark", "thickLight", "contrast", "twoTone", "segments"];

/** The numbers a person read off the photos, by photo id: beside the photos, never in the repo. */
export const TRUTH_FILE = "truth.json";
const isNumber = (text) => /^\d+(\.\d+)?$/.test(text);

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
  if (read.unsure?.some(Boolean) || read.rows.some((row) => row.includes("?"))) return "notSure";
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
 * Which number is which, for the way that says where its rows stand (`segments`): by the device's own layout, by
 * what a body can show, and by the words printed beside the numbers (`words`, each with its place). Answers
 * `{values}`, or `{notSure: why}`: an unclear row, a count that isn't the device's, numbers no person has, or
 * nothing to tell two numbers apart. A cuff: three whole numbers, the upper pressure over the lower over the
 * pulse; a printed SYS or DIA beside another number than its own unsettles it. An oximeter: two; a pulse over 100
 * says itself, and otherwise only a printed mark does (a pulse shown as oxygen would frighten someone): with no
 * mark it isn't sure. A thermometer and a scale: one.
 */
export function rolesOf(device, read, words = []) {
  if (!read || "failed" in read) return { notSure: "failed" };
  if (read.unsure?.some(Boolean) || read.rows.some((row) => row.includes("?"))) return { notSure: "unclear" };
  // Top to bottom, and left to right along a row; each number's box, where the row's place is known.
  const texts = [];
  const centres = [];
  for (const [at, row] of read.rows.entries()) {
    const inRow = row.split(" ").filter(Boolean);
    const place = read.places?.[at];
    for (const [nth, text] of inRow.entries()) {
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
  if (!texts.every((text) => /^\d+(\.\d+)?$/.test(text))) return { notSure: "unclear" };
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
      roles: { right: 0, wrong: 0, notSure: 0 },
      unmarked: 0,
      clock: 0,
    });
    group.photos += 1;
    const known = truth[photo.id];
    if (!known) {
      unjudged += 1;
      continue;
    }
    group.judged += 1;
    for (const way of WAYS) (group.tallies[way] ??= noTally())[judge(photo.ways?.[way], known)] += 1;
    const device = photo.group.split(" ")[0];
    const segments = photo.ways?.segments;
    group.roles[judgeRoles(device, segments, known, photo.words)] += 1;
    // The two to watch: two numbers nothing printed tells apart, and a clock or date taken for a reading.
    if (rolesOf(device, segments, photo.words).notSure === "unmarked") group.unmarked += 1;
    const aside = numbersIn(known.ignore ?? []).map(Number);
    if (segments?.rows && numbersIn(segments.rows).some((number) => aside.includes(Number(number))))
      group.clock += 1;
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
    if (group.judged)
      lines.push(
        `  which number is which (segments): right ${group.roles.right}, wrong ${group.roles.wrong}, not sure ${group.roles.notSure}` +
          ` (of them, no printed mark to tell two numbers apart: ${group.unmarked})`,
        `  a clock or date read as a reading (segments): ${group.clock}`,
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

/**
 * Displays nobody owns: made-up numbers drawn as segment digits. The plain ones first, dark on light and light on
 * dark, some leaning; then what a real photo adds (displayReader/main.swift draws each from this account of it).
 */
export const MADE_UP = [
  { id: "cuff-dark", group: "cuff made-up", rows: ["120", "80", "72"] },
  { id: "cuff-leaning", group: "cuff made-up", lean: 0.16, rows: ["97", "68", "101"] },
  { id: "thermometer-light", group: "thermometer made-up", dark: false, lean: 0.12, rows: ["98.6"] },
  { id: "thermometer-dark", group: "thermometer made-up", lean: 0.05, rows: ["36.8"] },
  { id: "oximeter-light", group: "oximeter made-up", dark: false, lean: 0.16, rows: ["97", "64"] },
  { id: "scale-light", group: "scale made-up", dark: false, rows: ["104.2"] },
  { id: "scale-dark", group: "scale made-up", lean: 0.1, rows: ["136.4"] },
  { id: "every-digit", group: "digits made-up", lean: 0.08, rows: ["0123456789"] },
  // A whole cuff: its body and rim, the words printed beside each number, the pulse smaller, a clock.
  {
    id: "cuff-whole",
    group: "cuff made-up",
    lean: 0.08,
    rows: ["134", "86", "71"],
    sizes: [1, 1, 0.7],
    words: ["SYS", "DIA", "PUL"],
    bezel: true,
    clock: "10:42",
    ignore: ["10:42"],
  },
  { id: "cuff-tilted", group: "cuff made-up", lean: 0.08, rows: ["118", "79", "66"], bezel: true, tilt: 6 },
  {
    id: "cuff-tilted-back",
    group: "cuff made-up",
    rows: ["142", "91", "58"],
    words: ["SYS", "DIA", "PUL"],
    tilt: -4,
  },
  {
    id: "cuff-uneven",
    group: "cuff made-up",
    lean: 0.08,
    rows: ["125", "83", "77"],
    bezel: true,
    uneven: 0.6,
  },
  { id: "cuff-ghosts", group: "cuff made-up", rows: ["109", "70", "64"], faint: 0.25, ghost: 0.12 },
  { id: "thermometer-faint", group: "thermometer made-up", rows: ["37.4"], faint: 0.6, bezel: true },
  { id: "oximeter-whole", group: "oximeter made-up", dark: false, rows: ["98", "72"], bezel: true, tilt: 3 },
  { id: "scale-uneven", group: "scale made-up", dark: false, rows: ["81.5"], uneven: 0.5, bezel: true },
  // Where a wrong digit lies in wait: the reader must say it isn't sure, or read it right.
  {
    id: "cuff-glare",
    group: "cuff made-up",
    rows: ["128", "84", "70"],
    glare: [0.42, 0.2, 0.09],
    unclear: true,
  },
  {
    id: "scale-glare",
    group: "scale made-up",
    lean: 0.08,
    rows: ["68.9"],
    glare: [0.55, 0.5, 0.1],
    unclear: true,
  },
  { id: "thermometer-dim", group: "thermometer made-up", rows: ["38.2"], dim: [1, 6, 0.75], unclear: true },
];

/**
 * Made-up displays kept aside: the reader's rules were never tried or changed against these, so their score is
 * the one to quote. Whoever changes a rule because of one moves it to `MADE_UP` and draws another here.
 */
export const HELD_OUT = [
  { id: "aside-cuff-1", group: "cuff made-up", lean: 0.12, rows: ["147", "93", "88"], bezel: true, tilt: -5 },
  {
    id: "aside-cuff-2",
    group: "cuff made-up",
    dark: false,
    rows: ["106", "64", "59"],
    sizes: [1, 1, 0.6],
    words: ["SYS", "DIA", "PUL"],
    clock: "07:15",
    ignore: ["07:15"],
  },
  { id: "aside-cuff-3", group: "cuff made-up", rows: ["113", "75", "90"], uneven: 0.45, ghost: 0.1, tilt: 2 },
  {
    id: "aside-thermometer-1",
    group: "thermometer made-up",
    lean: 0.14,
    rows: ["99.4"],
    faint: 0.45,
    uneven: 0.3,
  },
  {
    id: "aside-thermometer-2",
    group: "thermometer made-up",
    dark: false,
    rows: ["35.9"],
    bezel: true,
    tilt: 7,
  },
  {
    id: "aside-oximeter-1",
    group: "oximeter made-up",
    dark: false,
    lean: 0.1,
    rows: ["94", "103"],
    bezel: true,
  },
  { id: "aside-scale-1", group: "scale made-up", rows: ["72.6"], bezel: true, faint: 0.35, tilt: -3 },
  {
    id: "aside-scale-2",
    group: "scale made-up",
    lean: 0.06,
    rows: ["157.0"],
    glare: [0.3, 0.45, 0.07],
    unclear: true,
  },
];

/** Draws made-up displays into `folder` and reads them: the photos and their truth, as a run takes them. */
export function madeUpRun(tool, folder, set = MADE_UP) {
  for (const { id, group: _group, ignore: _ignore, unclear: _unclear, ...account } of set)
    execFileSync(tool, ["draw", join(folder, `${id}.png`), JSON.stringify(account)]);
  const read = readPhotos(
    tool,
    set.map((made) => join(folder, `${made.id}.png`)),
  );
  return {
    photos: set.map((made, at) => ({
      id: made.id,
      group: made.group,
      ways: read[at].ways,
      words: read[at].words,
    })),
    truth: Object.fromEntries(
      set.map((made) => [made.id, { numbers: made.rows, ...(made.ignore ? { ignore: made.ignore } : {}) }]),
    ),
  };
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
    } else if (flag("--made-up") || flag("--held-out")) {
      const keep = args[args.indexOf("--keep") + 1];
      const folder = flag("--keep") ? keep : mkdtempSync(join(tmpdir(), "made-up-displays-"));
      try {
        const run = madeUpRun(buildReader(), folder, flag("--held-out") ? HELD_OUT : MADE_UP);
        if (flag("--show")) console.log(shown(run.photos, run.truth));
        console.log(report(score(run.photos, run.truth)));
      } finally {
        if (!flag("--keep")) rmSync(folder, { recursive: true, force: true });
      }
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
      const photos = kept.map((id, at) => ({
        id,
        group: groupOf(dir, id),
        ways: read[at]?.ways,
        words: read[at]?.words,
      }));
      const truth = readTruth(dir);
      if (flag("--show")) console.log(shown(photos, truth));
      console.log(report(score(photos, truth)));
    }
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}
