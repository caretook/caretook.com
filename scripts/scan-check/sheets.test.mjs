// The filled sheets' scores, on made-up readings: what counts as right, and ink on the other side of the paper.
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { sheetFor } from "../../apps/web/app/lib/booklet/sheetMap.ts";
import { behind, forgetSheets, readAll, report, score, showThrough } from "./readSheets.mjs";
import { keepSheet, SHEETS_FOLDER } from "./recordingsDir.mjs";

const CODES = { front: "EXAMPLE", back: "EXAMPLEB" };
/**
 * A side's kept note and its reading of today: every box empty and seen, but for `boxes` (what the note says) and
 * `today` (what is read now).
 */
const scan = (name, boxes = {}, today = {}, more = {}) => {
  const side = sheetFor(CODES[name]);
  const plain = ({ id }) => ({ id, read: "empty", sure: true });
  return {
    note: {
      id: "scan",
      pair: "pair",
      side: name,
      pen: "gel",
      surface: null,
      codes: [{ text: CODES[name] }],
      boxes: side.boxes.map((box) => ({ ...plain(box), said: "seen", value: "empty", ...boxes[box.id] })),
      ...more,
    },
    read: { side: name, boxes: side.boxes.map((box) => ({ ...plain(box), ...today[box.id] })) },
  };
};
const none = { right: 0, wrong: 0, asked: 0 };

it("counts today's reading and the phone's apart, and the values a person gave apart from those only seen", () => {
  const one = scan(
    "front",
    {
      // Asked then, sure and right now.
      "front.1.pain.7": { sure: false, read: "filled", said: "answered", value: "filled" },
      // Wrong then, wrong now.
      "front.1.date.2": { read: "7", said: "changed", value: "1" },
      // Never answered: nobody knows.
      "front.2.void": { sure: false, read: "filled", said: undefined, value: undefined },
    },
    { "front.1.pain.7": { read: "filled" }, "front.1.date.2": { read: "7" } },
  );
  const counted = score([one]);
  expect(counted.groups.all["square tapped"]).toEqual({
    now: { ...none, right: 1 },
    then: { ...none, asked: 1 },
  });
  expect(counted.groups["pen gel"]["digit tapped"]).toEqual({
    now: { ...none, wrong: 1 },
    then: { ...none, wrong: 1 },
  });
  expect(counted.unknown).toBe(1);
  expect(counted.wrong).toEqual([
    { scan: "scan", id: "front.1.date.2", read: "7", value: "1", how: "tapped" },
  ]);
  // The lines hold counts alone: no box and no value.
  expect(report(counted, showThrough([one], "short"))).not.toMatch(/front\.1|is 1\b/);
});

it("a note kept when the symptom squares had symptoms' names is still scored on them", () => {
  const named = { "front.1.symptom.2": "front.1.symptom.nausea" };
  const one = scan(
    "front",
    { "front.1.symptom.2": { read: "filled", said: "changed", value: "filled" } },
    { "front.1.symptom.2": { read: "filled" } },
    { map: 1 },
  );
  one.note.boxes = one.note.boxes.map((box) => ({ ...box, id: named[box.id] ?? box.id }));
  const counted = score([one]);
  expect(counted.groups.all["square tapped"].now).toEqual({ ...none, right: 1 });
  expect(counted.unmapped).toBe(0);
});

it("a page no longer found has every box to ask about, not none to count", () => {
  const { note } = scan("front");
  const counted = score([{ note, read: { failed: "noFit" } }]);
  expect(counted.photos).toEqual({ found: 0, notFound: 1, foundThen: 1, notReadThen: 0 });
  expect(counted.groups.all["square seen"].now).toMatchObject({ right: 0, wrong: 0 });
  expect(counted.groups.all["square seen"].now.asked).toBe(
    sheetFor(CODES.front).boxes.filter(({ kind }) => kind === "square").length,
  );
});

it("a reading that failed on the phone is neither a sheet found there nor one not found", () => {
  const { note, read } = scan("front");
  const failed = (why) => ({ note: { ...note, failed: why, boxes: [] }, read });
  expect(score([failed("reader"), failed("fault"), failed("noFit")]).photos).toEqual({
    found: 3,
    notFound: 0,
    foundThen: 0,
    notReadThen: 2,
  });
});

it("a photo that can't be read is left out with why, and a run that reads none fails", async () => {
  const said = [];
  const reads = ({ id }) =>
    id === "bad" ? Promise.reject(new Error("the tool broke")) : { failed: "noFit" };
  const { scans, leftOut } = await readAll([{ id: "good" }, { id: "bad" }], reads, (one) => said.push(one));
  expect(scans.map(({ note }) => note.id)).toEqual(["good"]);
  expect(leftOut).toBe(1);
  expect(said.join()).toContain("the tool broke");
  await expect(readAll([{ id: "bad" }], reads, () => undefined)).rejects.toThrow();
});

it("finds the empty boxes with ink behind them, by the way the paper is turned over", () => {
  const [front, back] = [CODES.front, CODES.back].map(sheetFor);
  // The square of the front that lies on a square of the back.
  const over = (flip) => {
    for (const { id, rect, kind } of back.boxes.filter((box) => box.kind === "square")) {
      const { x, y, width, height } = behind(rect, back, flip);
      const under = front.boxes.find(
        (box) =>
          box.kind === kind &&
          Math.abs(box.rect.x + box.rect.width / 2 - x - width / 2) < box.rect.width / 2 &&
          Math.abs(box.rect.y + box.rect.height / 2 - y - height / 2) < box.rect.height / 2,
      );
      if (under) return { inked: id, under: under.id };
    }
    throw new Error("no square lies on another");
  };
  const { inked, under } = over("short");
  const filled = { [inked]: { read: "filled", value: "filled" } };
  const count = (today, flip = "short") =>
    showThrough([scan("front", {}, today), scan("back", filled, { [inked]: { read: "filled" } })], flip);
  const clean = count({});
  expect(clean).toMatchObject({ pairs: 1, asked: 0, filled: 0 });
  expect(clean.empty).toBeGreaterThan(0);
  expect(count({ [under]: { read: "filled" } })).toMatchObject({ filled: 1, empty: clean.empty - 1 });
  expect(count({ [under]: { sure: false, read: "filled" } })).toMatchObject({ asked: 1 });
  // One side alone is no paper.
  expect(showThrough([scan("front")], "short").pairs).toBe(0);
});

it("a place's mirror is across the page for a short-edge turn, and down it for a long-edge one", () => {
  const page = { width: 100, height: 60 };
  const place = { x: 10, y: 5, width: 20, height: 8 };
  expect(behind(place, page, "short")).toEqual({ ...place, x: 70 });
  expect(behind(place, page, "long")).toEqual({ ...place, y: 47 });
});

it("--forget deletes one scan, photo and note, or all, and nothing else there", () => {
  const dir = mkdtempSync(join(tmpdir(), "sheets-"));
  try {
    const from = join(dir, "from");
    writeFileSync(from, "x");
    const [a, b] = ["0f8fad5b-d9cb-469f-a165-70867728950e", "7c9e6679-7425-40de-944b-e07fc1f90ae7"];
    for (const id of [a, b]) for (const end of ["jpg", "json"]) keepSheet(dir, `${id}.${end}`, from);
    writeFileSync(join(dir, SHEETS_FOLDER, "notes.txt"), "x");
    expect(forgetSheets(dir, a)).toBe(1);
    expect(() => forgetSheets(dir, a)).toThrow(/no such/);
    expect(forgetSheets(dir)).toBe(1);
    expect(readdirSync(join(dir, SHEETS_FOLDER))).toEqual(["notes.txt"]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
