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
 * or `failed`. `truth.ignore` names what stands on the display and doesn't count: a clock, a date, a memory mark.
 */
export function judge(read, truth) {
  if (!read || "failed" in read) return "failed";
  // What is ignored goes number by number: a clock's colon parts two.
  const numbers = without(numbersIn(read.rows), numbersIn(truth.ignore ?? []));
  if (numbers.length === 0) return "nothing";
  if (without(numbers, truth.numbers).length > 0) return "wrongNumber";
  return without(truth.numbers, numbers).length > 0 ? "someMissing" : "allRight";
}

const noTally = () => ({ allRight: 0, someMissing: 0, wrongNumber: 0, nothing: 0, failed: 0 });

/**
 * The counts of a run. `photos`: each `{id, group, ways}` as the reader gave it; `truth`: the numbers by id.
 * A photo with no truth is counted and scored nowhere.
 */
export function score(photos, truth) {
  const groups = {};
  let unjudged = 0;
  for (const photo of photos) {
    const group = (groups[photo.group] ??= { photos: 0, judged: 0, tallies: {} });
    group.photos += 1;
    const known = truth[photo.id];
    if (!known) {
      unjudged += 1;
      continue;
    }
    group.judged += 1;
    for (const way of WAYS) (group.tallies[way] ??= noTally())[judge(photo.ways?.[way], known)] += 1;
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
          `nothing ${tally.nothing}, failed ${tally.failed}${passes(tally, group.judged, name.endsWith(" real")) ? " · passes" : ""}`,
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

/** Displays nobody owns: made-up numbers, drawn as segment digits, dark on light and light on dark, some leaning. */
export const MADE_UP = [
  { id: "cuff-dark", group: "cuff made-up", dark: true, lean: 0, rows: ["120", "80", "72"] },
  { id: "cuff-leaning", group: "cuff made-up", dark: true, lean: 0.16, rows: ["97", "68", "101"] },
  { id: "thermometer-light", group: "thermometer made-up", dark: false, lean: 0.12, rows: ["98.6"] },
  { id: "thermometer-dark", group: "thermometer made-up", dark: true, lean: 0.05, rows: ["36.8"] },
  { id: "oximeter-light", group: "oximeter made-up", dark: false, lean: 0.16, rows: ["97", "64"] },
  { id: "scale-light", group: "scale made-up", dark: false, lean: 0, rows: ["104.2"] },
  { id: "scale-dark", group: "scale made-up", dark: true, lean: 0.1, rows: ["136.4"] },
  { id: "every-digit", group: "scale made-up", dark: true, lean: 0.08, rows: ["0123456789"] },
];

/** Draws the made-up displays into `folder` and reads them: the photos and their truth, as a run takes them. */
export function madeUpRun(tool, folder) {
  for (const made of MADE_UP)
    execFileSync(tool, [
      "draw",
      join(folder, `${made.id}.png`),
      made.dark ? "dark" : "light",
      String(made.lean),
      ...made.rows,
    ]);
  const read = readPhotos(
    tool,
    MADE_UP.map((made) => join(folder, `${made.id}.png`)),
  );
  return {
    photos: MADE_UP.map((made, at) => ({ id: made.id, group: made.group, ways: read[at].ways })),
    truth: Object.fromEntries(MADE_UP.map((made) => [made.id, { numbers: made.rows }])),
  };
}

/** Each photo's rows, way by way, and its numbers when said: for the person at this terminal, never a log. */
const shown = (photos, truth) =>
  photos
    .flatMap((photo) => [
      `${photo.id}  ${photo.group}  ${truth[photo.id] ? `shows ${truth[photo.id].numbers.join(" ")}` : "no numbers said yet"}`,
      ...WAYS.map((way) => {
        const read = photo.ways?.[way];
        const text = !read || "failed" in read ? "failed" : read.rows.join(" | ") || "nothing";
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
    } else if (flag("--made-up")) {
      const folder = mkdtempSync(join(tmpdir(), "made-up-displays-"));
      try {
        const run = madeUpRun(buildReader(), folder);
        if (flag("--show")) console.log(shown(run.photos, run.truth));
        console.log(report(score(run.photos, run.truth)));
      } finally {
        rmSync(folder, { recursive: true, force: true });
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
      const photos = kept.map((id, at) => ({ id, group: groupOf(dir, id), ways: read[at]?.ways }));
      const truth = readTruth(dir);
      if (flag("--show")) console.log(shown(photos, truth));
      console.log(report(score(photos, truth)));
    }
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}
