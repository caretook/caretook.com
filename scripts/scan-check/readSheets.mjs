#!/usr/bin/env node
// Reads every kept photo of a filled Timeline sheet again with this checkout's reader (routes/dev/scan-check/sheet/
// sheetReader.ts), and counts what it got right, so that a change to the reader is judged on photos already taken.
// The photos and their notes hold real health details: they stay in the private folder (docs/domain/
// scan-recordings.md), and this prints counts, and values only when asked.
//
//   pnpm scan:sheets                     every kept photo: counts by kind, side, pen and surface
//   pnpm scan:sheets --show              also each box read wrong, by its id (to this terminal alone)
//   pnpm scan:sheets --flip long         the sheets were turned over their long edge (short unless said)
//   pnpm scan:sheets --photo <file>      reads one picture and prints its reading
//   pnpm scan:sheets --forget [<id>]     deletes every sheet scan here, or one

import { execFileSync } from "node:child_process";
import { readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { boxIdNow, sheetFor } from "../../apps/web/app/lib/booklet/sheetMap.ts";
import { parseNote, truthOf } from "../../apps/web/app/routes/dev/scan-check/sheet/sheetNote.ts";
import { readSheet } from "../../apps/web/app/routes/dev/scan-check/sheet/sheetReader.ts";
import { buildSwift } from "./buildSwift.mjs";
import { clearStale, recordingsDir, sheetNames, SHEETS_FOLDER, withTempDir } from "./recordingsDir.mjs";

/** The Mac's command, and the label check's own file, the same one the phone's build has. */
const SOURCES = ["scripts/scan-check/sheetEye/main.swift", "apps/web/ios/App/App/SheetEye.swift"];
/** How far a sheet may lie off its own back, in print and in the hand: ink this near a box is behind it. */
const SLACK_MM = 1.5;

/** One photo read as the phone reads it, `temp` a folder for its grey picture. */
export async function readPhoto(tool, photo, temp) {
  const file = join(temp, "grey");
  const { failed, width, height, codes } = JSON.parse(
    execFileSync(tool, ["look", photo, file], { encoding: "utf8" }),
  );
  if (failed) throw new Error("a photo couldn't be opened");
  const grey = { width, height, data: new Uint8Array(readFileSync(file)) };
  rmSync(file);
  const side = codes.map(({ text }) => sheetFor(text)).find(Boolean) ?? null;
  const read = await readSheet(grey, codes, side, (pictures) => {
    const input = pictures.map(
      ({ width: w, height: h, data }) =>
        `${JSON.stringify({ width: w, height: h, data: Buffer.from(data).toString("base64") })}\n`,
    );
    const out = execFileSync(tool, ["digits"], {
      input: input.join(""),
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
    });
    const words = out.split("\n").filter(Boolean);
    return Promise.resolve(words.map((line) => JSON.parse(line)));
  });
  return "failed" in read ? read : { ...read, side: side.side };
}

/** A kept note's boxes by the names today's map gives them. */
const boxesOf = (note) => note.boxes.map((box) => ({ ...box, id: boxIdNow(box.id, note.map) }));

const noCount = () => ({ right: 0, wrong: 0, asked: 0 });
/** One reading of a box against its right value: asked about, whatever was proposed, or sure and right or wrong. */
const verdict = ({ read, sure }, value) => (!sure ? "asked" : read === value ? "right" : "wrong");

/**
 * The counts of a run. `scans`: each `{note, read}`, the kept note and today's reading of its photo. Every box whose
 * right value is known is counted for the reader of today and for the phone's of then. `tapped`: the person said the
 * value; `seen`: they saved without changing it, which proves less.
 */
export function score(scans) {
  const photos = { found: 0, notFound: 0, foundThen: 0, notReadThen: 0 };
  const groups = {};
  const wrong = [];
  let unknown = 0;
  let unmapped = 0;
  for (const { note, read } of scans) {
    photos["failed" in read ? "notFound" : "found"] += 1;
    if (note.failed === undefined) photos.foundThen += 1;
    // The reading failed there, which says nothing of whether the sheet was found: most often it was.
    else if (note.failed === "reader" || note.failed === "fault") photos.notReadThen += 1;
    const side = sheetFor(note.codes.find(({ text }) => sheetFor(text))?.text ?? "");
    const kinds = new Map(side?.boxes.map(({ id, kind }) => [id, kind]));
    const now = new Map(("failed" in read ? [] : read.boxes).map((box) => [box.id, box]));
    for (const box of boxesOf(note)) {
      const truth = truthOf(box);
      const kind = kinds.get(box.id);
      if (!truth || !kind) {
        if (truth) unmapped += 1;
        else unknown += 1;
        continue;
      }
      // A page that isn't found any more has nothing of its boxes: each is one to ask about.
      const today = now.get(box.id) ?? { read: null, sure: false };
      const how = truth.how === "seen" ? "seen" : "tapped";
      const said = verdict(today, truth.value);
      for (const group of [
        "all",
        `side ${note.side}`,
        `pen ${note.pen ?? "not said"}`,
        `surface ${note.surface ?? "not said"}`,
      ]) {
        const counts = ((groups[group] ??= {})[`${kind} ${how}`] ??= { now: noCount(), then: noCount() });
        counts.now[said] += 1;
        counts.then[verdict(box, truth.value)] += 1;
      }
      if (said === "wrong")
        wrong.push({ scan: note.id, id: box.id, read: today.read, value: truth.value, how });
    }
  }
  return { photos, groups, unknown, unmapped, wrong };
}

/** Where a place of one side is on the other, for a sheet turned over its short edge or its long one. */
export function behind({ x, y, width, height }, { width: wide, height: high }, flip) {
  return flip === "long"
    ? { x, y: high - y - height, width, height }
    : { x: wide - x - width, y, width, height };
}

const touches = (a, b, slack) =>
  a.x < b.x + b.width + slack &&
  b.x < a.x + a.width + slack &&
  a.y < b.y + b.height + slack &&
  b.y < a.y + a.height + slack;

/**
 * What ink on the other side does: of the boxes nothing was put in that have a filled square or a written digit
 * behind them, how many read empty, are asked about, or read as something. `scans` as for `score`.
 */
export function showThrough(scans, flip) {
  const counts = { pairs: 0, empty: 0, asked: 0, filled: 0 };
  const papers = new Map();
  for (const scan of scans) {
    if ("failed" in scan.read || scan.note.failed !== undefined) continue;
    papers.set(scan.note.pair, { ...papers.get(scan.note.pair), [scan.read.side]: scan });
  }
  for (const { front, back } of papers.values()) {
    if (!front || !back) continue;
    counts.pairs += 1;
    for (const [one, other] of [
      [front, back],
      [back, front],
    ]) {
      const [side, far] = [one, other].map(({ note }) =>
        sheetFor(note.codes.find(({ text }) => sheetFor(text)).text),
      );
      const inked = new Set(
        boxesOf(other.note)
          .filter((box) => !["empty", undefined].includes(truthOf(box)?.value))
          .map(({ id }) => id),
      );
      const ink = far.boxes.filter(({ id }) => inked.has(id)).map(({ rect }) => behind(rect, far, flip));
      const truths = new Map(boxesOf(one.note).map((box) => [box.id, truthOf(box)?.value]));
      for (const [i, box] of side.boxes.entries()) {
        if (truths.get(box.id) !== "empty") continue;
        if (!ink.some((place) => touches(box.rect, place, SLACK_MM * side.unitsPerMm))) continue;
        const { read, sure } = one.read.boxes[i];
        counts[!sure ? "asked" : read === "empty" ? "empty" : "filled"] += 1;
      }
    }
  }
  return counts;
}

const line = ({ right, wrong, asked }) => `right ${right}, WRONG ${wrong}, asked ${asked}`;
const HOW = { tapped: "the person said the value", seen: "only seen, not changed" };

/** The lines to read: counts and fixed words alone. `leftOut`: the photos that couldn't be read here. */
export function report({ photos, groups, unknown, unmapped }, through, leftOut = 0) {
  const failedThen = photos.notReadThen ? `, ${photos.notReadThen} where the reading itself failed` : "";
  const lines = [
    `photos: a sheet found in ${photos.found}, none in ${photos.notFound} (on the phone then: ${photos.foundThen} found${failedThen})`,
  ];
  if (leftOut)
    lines.push(`${leftOut} ${leftOut === 1 ? "photo" : "photos"} couldn't be read here: in no count`);
  for (const [group, kinds] of Object.entries(groups)) {
    lines.push(`${group}:`);
    for (const [name, { now, then }] of Object.entries(kinds).sort(([a], [b]) => b.localeCompare(a))) {
      const [kind, how] = name.split(" ");
      lines.push(`  ${kind}s, ${HOW[how]}: ${line(now)}; on the phone then: ${line(then)}`);
    }
  }
  if (unknown) lines.push(`${unknown} boxes were left unanswered: their right values aren't known`);
  if (unmapped) lines.push(`${unmapped} boxes aren't in today's map of the sheet: left out`);
  lines.push(
    through.pairs
      ? `both sides of ${through.pairs} ${through.pairs === 1 ? "paper" : "papers"}: empty boxes with ink behind them read empty ${through.empty}, asked ${through.asked}, filled ${through.filled}`
      : "no paper here has both its sides, so ink showing through isn't counted",
  );
  return lines.join("\n");
}

/** Deletes one sheet scan here, or all of them. Answers how many went. */
export function forgetSheets(dir, id) {
  const names = sheetNames(dir).filter((name) => id === undefined || name.slice(0, 36) === id);
  if (id !== undefined && !names.length) throw new Error("no such sheet scan here");
  for (const name of names) rmSync(join(dir, SHEETS_FOLDER, name));
  if (id === undefined) clearStale(dir);
  return new Set(names.map((name) => name.slice(0, 36))).size;
}

/** The kept notes, by id, and how many files are no note. */
function readNotes(dir) {
  const notes = [];
  let unread = 0;
  for (const name of sheetNames(dir).filter((one) => one.endsWith(".json"))) {
    const parsed = parseNote(readFileSync(join(dir, SHEETS_FOLDER, name), "utf8"));
    if ("error" in parsed) unread += 1;
    else notes.push(parsed.note);
  }
  return { notes, unread };
}

/**
 * Every note with today's reading of its photo by `read`, and how many are `leftOut` since it failed on them, each
 * said with why. Throws when it failed on all: that is a fault of the reader or the Mac's tool, not of the photos.
 */
export async function readAll(notes, read, say = console.error) {
  const scans = [];
  for (const [i, note] of notes.entries()) {
    // Half a minute a photo where the Mac is busy: said as it goes.
    say(`reading ${i + 1} of ${notes.length}`);
    try {
      scans.push({ note, read: await read(note) });
    } catch (error) {
      say(`${note.id}: left out, it couldn't be read here: ${error.message}`);
    }
  }
  if (notes.length && !scans.length) throw new Error("no photo could be read here, so there is no count");
  return { scans, leftOut: notes.length - scans.length };
}

/** One picture's reading: what is in its boxes, and what would be asked. */
export function reading(read) {
  if ("failed" in read) return `no sheet found: ${read.failed}`;
  const inked = read.boxes.filter(({ read: said, sure }) => said !== "empty" || !sure);
  return [
    `the ${read.side}, ${read.marks.length} corner marks, way up by ${read.wayUp.toFixed(2)}`,
    ...inked.map(
      ({ id, read: said, sure }) => `  ${id}: ${said ?? "written, not read"}${sure ? "" : " (asked)"}`,
    ),
    `${read.boxes.length - inked.length} boxes empty, ${inked.length} not, ${inked.filter(({ sure }) => !sure).length} of them asked about`,
  ].join("\n");
}

const USAGE = "usage: scan:sheets [--show] [--flip short|long] | --photo <file> | --forget [<id>]";

async function main(argv) {
  const dir = recordingsDir();
  if (argv[0] === "--forget" && argv.length <= 2) {
    const gone = forgetSheets(dir, argv[1]);
    return console.log(`Deleted ${gone} ${gone === 1 ? "sheet scan" : "sheet scans"} from ${dir}.`);
  }
  if (argv[0] === "--photo") {
    if (argv.length !== 2) throw new Error(USAGE);
    const tool = buildSwift("sheet-eye", SOURCES);
    return console.log(reading(await withTempDir(dir, (temp) => readPhoto(tool, argv[1], temp))));
  }
  const at = argv.indexOf("--flip");
  const flip = at < 0 ? "short" : argv[at + 1];
  const known = argv.every((one, i) => one === "--show" || one === "--flip" || (at >= 0 && i === at + 1));
  if (!known || !["short", "long"].includes(flip)) throw new Error(USAGE);
  const { notes, unread } = readNotes(dir);
  if (unread) console.log(`${unread} ${unread === 1 ? "note" : "notes"} here couldn't be read: left out`);
  if (!notes.length) return console.log("no sheet scan here yet: pnpm scan:pull fetches them");
  const tool = buildSwift("sheet-eye", SOURCES);
  const { scans, leftOut } = await withTempDir(dir, (temp) =>
    readAll(notes, ({ id }) => readPhoto(tool, join(dir, SHEETS_FOLDER, `${id}.jpg`), temp)),
  );
  const counted = score(scans);
  if (argv.includes("--show"))
    for (const { scan, id, read, value, how } of counted.wrong)
      console.log(`${scan} ${id}: read ${read}, it is ${value} (${HOW[how]})`);
  console.log(report(counted, showThrough(scans, flip), leftOut));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    await main(process.argv.slice(2));
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}
