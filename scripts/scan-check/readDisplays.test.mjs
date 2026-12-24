import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  buildReader,
  judge,
  madeUpRun,
  numbersIn,
  photoIds,
  readTruth,
  report,
  score,
  setTruth,
  TRUTH_FILE,
  WAYS,
} from "./readDisplays.mjs";
import { DISPLAY_PHOTOS_FOLDER } from "./recordingsDir.mjs";

// Every number here is made up, and a made-up byte stands for a photo.
const ID = "0f8fad5b-d9cb-469f-a165-70867728950e";
const OTHER = "0f8fad5b-d9cb-469f-a165-70867728950f";
const made = [];
const temp = () => {
  const dir = mkdtempSync(join(tmpdir(), "read-displays-"));
  made.push(dir);
  return dir;
};
afterEach(() => {
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
});
const withPhotos = (...ids) => {
  const dir = temp();
  mkdirSync(join(dir, DISPLAY_PHOTOS_FOLDER));
  for (const id of ids) {
    writeFileSync(join(dir, DISPLAY_PHOTOS_FOLDER, `${id}.jpg`), "x");
    writeFileSync(join(dir, DISPLAY_PHOTOS_FOLDER, `${id}.original.jpg`), "x");
  }
  return dir;
};

describe("reading the kept display photos again", () => {
  it("takes the numbers out of a way's rows, a point kept", () => {
    expect(numbersIn(["SYS 120", "80 mmHg", "98.6°F", "no number"])).toEqual(["120", "80", "98.6"]);
  });

  it("judges a way in the words of the phone's taps", () => {
    const truth = { numbers: ["120", "80", "72"] };
    expect(judge({ rows: ["120", "80 72"] }, truth)).toBe("allRight");
    expect(judge({ rows: ["120", "72"] }, truth)).toBe("someMissing");
    expect(judge({ rows: ["120", "80", "72", "8"] }, truth)).toBe("wrongNumber");
    expect(judge({ rows: ["128", "80", "72"] }, truth)).toBe("wrongNumber");
    expect(judge({ rows: ["mmHg"] }, truth)).toBe("nothing");
    expect(judge({ failed: "read" }, truth)).toBe("failed");
    expect(judge(undefined, truth)).toBe("failed");
    // A point misplaced is a wrong number; a number written another way is the same number.
    expect(judge({ rows: ["986"] }, { numbers: ["98.6"] })).toBe("wrongNumber");
    expect(judge({ rows: ["036.80"] }, { numbers: ["36.8"] })).toBe("allRight");
    // The same number twice on a display is two readings.
    expect(judge({ rows: ["72"] }, { numbers: ["72", "72"] })).toBe("someMissing");
  });

  it("leaves out what the person said doesn't count", () => {
    const truth = { numbers: ["97", "64"], ignore: ["10:42"] };
    expect(judge({ rows: ["10:42", "97", "64"] }, truth)).toBe("allRight");
    expect(judge({ rows: ["10 42", "97", "64"] }, truth)).toBe("allRight");
    expect(judge({ rows: ["10:42"] }, truth)).toBe("nothing");
  });

  it("counts by device and way, marks the bar on a real device only, and scores no photo without its numbers", () => {
    const right = Object.fromEntries(WAYS.map((way) => [way, { rows: ["36.8"] }]));
    const photos = [
      ...Array.from({ length: 6 }, (_, at) => ({ id: `real-${at}`, group: "thermometer real", ways: right })),
      ...Array.from({ length: 6 }, (_, at) => ({
        id: `pic-${at}`,
        group: "thermometer picture",
        ways: right,
      })),
      { id: "unsaid", group: "cuff real", ways: right },
    ];
    const truth = Object.fromEntries(photos.slice(0, 12).map((photo) => [photo.id, { numbers: ["36.8"] }]));
    truth["real-5"] = { numbers: ["36.8", "97"] };
    const counted = score(photos, truth);
    expect(counted.unjudged).toBe(1);
    expect(counted.groups["thermometer real"].tallies.segments).toEqual({
      allRight: 5,
      someMissing: 1,
      wrongNumber: 0,
      nothing: 0,
      failed: 0,
    });
    const text = report(counted);
    expect(text).toContain("thermometer real: 6 photos, 6 with its numbers");
    expect(text).toContain(
      "  segments: all right 5, some missing 1, a wrong number 0, nothing 0, failed 0 · passes",
    );
    expect(text).toContain("thermometer picture: 6 photos, 6 with its numbers");
    expect(text.match(/· passes/g)).toHaveLength(WAYS.length);
    expect(text).toContain("cuff real: 1 photo, 0 with its numbers");
    expect(text).toContain("1 without its numbers");
    // Counts and fixed words only: nothing a way read.
    expect(text).not.toContain("36.8");
    expect(report(score([], {}))).toContain("no photo here yet");
  });

  it("keeps the numbers beside the photos, for their owner only, by an id or its start", () => {
    const dir = withPhotos(ID);
    expect(photoIds(dir)).toEqual([ID]);
    expect(setTruth(dir, "0f8f", ["120", "80"], ["10:42"])).toBe(ID);
    expect(readTruth(dir)).toEqual({ [ID]: { numbers: ["120", "80"], ignore: ["10:42"] } });
    const file = join(dir, DISPLAY_PHOTOS_FOLDER, TRUTH_FILE);
    expect(statSync(file).mode & 0o777).toBe(0o600);
    setTruth(dir, ID, ["98.6"]);
    expect(JSON.parse(readFileSync(file, "utf8"))).toEqual({ [ID]: { numbers: ["98.6"] } });
    expect(() => setTruth(dir, "ffff", ["1"])).toThrow("no photo of that name");
    expect(() => setTruth(dir, ID, ["12O"])).toThrow("digits");
    expect(() => setTruth(withPhotos(ID, OTHER), "0f8f", ["1"])).toThrow("several");
  });

  it("says no numbers were said when nobody has", () => {
    expect(readTruth(withPhotos(ID))).toEqual({});
  });
});

// The reader is the Mac's own (Vision, Core Image): CI's Linux has neither.
describe.skipIf(process.platform !== "darwin")(
  "the Mac's reader, on drawn displays of made-up numbers",
  () => {
    it(
      "reads every one each way, and our own segment reader gets each one right",
      { timeout: 240_000 },
      () => {
        const folder = temp();
        const run = madeUpRun(buildReader(), folder);
        expect(run.photos).toHaveLength(8);
        for (const photo of run.photos) {
          expect(Object.keys(photo.ways).sort()).toEqual([...WAYS].sort());
          for (const way of WAYS) expect("rows" in photo.ways[way] || "failed" in photo.ways[way]).toBe(true);
          expect([photo.id, judge(photo.ways.segments, run.truth[photo.id])]).toEqual([photo.id, "allRight"]);
        }
      },
    );
  },
);
