import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  buildReader,
  HELD_OUT,
  judge,
  judgeRoles,
  MADE_UP,
  madeUpRun,
  numbersIn,
  photoIds,
  readTruth,
  report,
  rolesOf,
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

  it("never counts a way's own 'not sure' as a wrong number", () => {
    const truth = { numbers: ["128", "84", "70"] };
    expect(judge({ rows: ["18", "84", "70"], unsure: [true, false, false] }, truth)).toBe("notSure");
    expect(judge({ rows: ["1?8", "84", "70"], unsure: [false, false, false] }, truth)).toBe("notSure");
    expect(judge({ rows: ["128", "84", "70"], unsure: [false, false, false] }, truth)).toBe("allRight");
  });

  it("says which number is which by the device's layout and what a body can show, or that it isn't sure", () => {
    expect(rolesOf("cuff", { rows: ["120", "80", "72"] })).toEqual({
      values: { sys: 120, dia: 80, pulse: 72 },
    });
    expect(rolesOf("cuff", { rows: ["120", "80"] })).toEqual({ notSure: "count" });
    expect(rolesOf("cuff", { rows: ["80", "120", "72"] })).toEqual({ notSure: "implausible" });
    expect(rolesOf("cuff", { rows: ["120", "80", "720"] })).toEqual({ notSure: "implausible" });
    expect(rolesOf("cuff", { rows: ["120", "80", "72"], unsure: [false, true, false] })).toEqual({
      notSure: "unclear",
    });
    expect(rolesOf("cuff", { rows: ["1?0", "80", "72"] })).toEqual({ notSure: "unclear" });
    expect(rolesOf("cuff", { failed: "read" })).toEqual({ notSure: "failed" });
    // Side by side on one row, or one over the other; a pulse over 100 says itself.
    expect(rolesOf("oximeter", { rows: ["97 64"] })).toEqual({ notSure: "unmarked" });
    expect(rolesOf("oximeter", { rows: ["112", "96"] })).toEqual({ values: { spo2: 96, pulse: 112 } });
    expect(rolesOf("oximeter", { rows: ["97"] })).toEqual({ notSure: "count" });
    expect(rolesOf("thermometer", { rows: ["36.8"] })).toEqual({ values: { temperature: 36.8 } });
    expect(rolesOf("thermometer", { rows: ["98.6"] })).toEqual({ values: { temperature: 98.6 } });
    expect(rolesOf("thermometer", { rows: ["368"] })).toEqual({ notSure: "implausible" });
    expect(rolesOf("scale", { rows: ["104.2"] })).toEqual({ values: { weight: 104.2 } });
    expect(rolesOf("scale", { rows: ["104.2", "12"] })).toEqual({ notSure: "count" });
    // Both could be the oxygen: only a printed mark beside one says, wherever it stands on the glass.
    const two = {
      rows: ["72", "97"],
      places: [
        { top: 0.1, left: 0.3, high: 0.3, wide: 0.3 },
        { top: 0.55, left: 0.3, high: 0.3, wide: 0.3 },
      ],
    };
    const mark = (text, top) => ({ text, left: 0.05, top, wide: 0.15, high: 0.06 });
    expect(rolesOf("oximeter", two)).toEqual({ notSure: "unmarked" });
    expect(rolesOf("oximeter", two, [mark("mmHg", 0.2)])).toEqual({ notSure: "unmarked" });
    expect(rolesOf("oximeter", two, [mark("%SpO2", 0.65)])).toEqual({ values: { spo2: 97, pulse: 72 } });
    expect(rolesOf("oximeter", two, [mark("PR bpm", 0.2)])).toEqual({ values: { spo2: 97, pulse: 72 } });
    expect(rolesOf("oximeter", two, [mark("%SpO2", 0.2), mark("PRbpm", 0.65)])).toEqual({
      values: { spo2: 72, pulse: 97 },
    });
    expect(rolesOf("oximeter", two, [mark("%SpO2", 0.2), mark("bpm", 0.25)])).toEqual({
      notSure: "unmarked",
    });
    const side = { rows: ["98 64"], places: [{ top: 0.3, left: 0.1, high: 0.4, wide: 0.8 }] };
    expect(rolesOf("oximeter", side, [{ text: "SpO2", left: 0.6, top: 0.8, wide: 0.2, high: 0.05 }])).toEqual(
      {
        values: { spo2: 64, pulse: 98 },
      },
    );
    // A cuff's printed SYS or DIA beside another number than its own unsettles the order.
    const three = {
      rows: ["120", "80", "72"],
      places: [0.05, 0.37, 0.7].map((top) => ({ top, left: 0.4, high: 0.25, wide: 0.4 })),
    };
    expect(rolesOf("cuff", three, [mark("SYS", 0.15), mark("DIA mmHg", 0.45)])).toEqual({
      values: { sys: 120, dia: 80, pulse: 72 },
    });
    expect(rolesOf("cuff", three, [mark("DIA", 0.15)])).toEqual({ notSure: "marks" });
    expect(judgeRoles("cuff", { rows: ["120", "80", "72"] }, { numbers: ["120", "80", "72"] })).toBe("right");
    expect(judgeRoles("cuff", { rows: ["120", "80", "72"] }, { numbers: ["120", "80", "70"] })).toBe("wrong");
    expect(judgeRoles("cuff", { rows: ["120", "80"] }, { numbers: ["120", "80", "72"] })).toBe("notSure");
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
      notSure: 0,
    });
    expect(counted.groups["thermometer real"].roles).toEqual({ right: 5, wrong: 1, notSure: 0 });
    expect(report(counted)).toContain("  which number is which (segments): right 5, wrong 1, not sure 0");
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

  it("keeps a drawn set aside that no test holds the reader to: its score is found, never fitted", () => {
    const shaped = new Set(MADE_UP.map(({ id }) => id));
    expect(HELD_OUT.length).toBeGreaterThanOrEqual(8);
    for (const made of HELD_OUT) {
      expect(shaped.has(made.id)).toBe(false);
      expect(MADE_UP.some((other) => other.rows.join() === made.rows.join())).toBe(false);
    }
  });

  it("counts apart two numbers nothing printed tells apart, and a clock taken for a reading", () => {
    const places = [0.1, 0.55].map((top) => ({ top, left: 0.3, high: 0.3, wide: 0.3 }));
    const photos = [
      { id: "a", group: "oximeter real", ways: { segments: { rows: ["97", "72"], places } }, words: [] },
      { id: "b", group: "oximeter real", ways: { segments: { rows: ["1042", "97", "112"] } }, words: [] },
    ];
    const counted = score(photos, {
      a: { numbers: ["97", "72"] },
      b: { numbers: ["97", "112"], ignore: ["1042"] },
    });
    expect(counted.groups["oximeter real"].unmarked).toBe(1);
    // The clock's digits stood among the rows it read: it would have been offered as a reading.
    expect(counted.groups["oximeter real"].clock).toBe(1);
    expect(counted.groups["oximeter real"].tallies.segments.allRight).toBe(2);
    const text = report(counted);
    expect(text).toContain("no printed mark to tell two numbers apart: 1");
    expect(text).toContain("a clock or date read as a reading (segments): 1");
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
      "reads every one each way; our own segment reader gets each right, or says it isn't sure where a stroke is hidden",
      { timeout: 480_000 },
      () => {
        const folder = temp();
        const run = madeUpRun(buildReader(), folder);
        expect(run.photos).toHaveLength(MADE_UP.length);
        const outcomes = {};
        for (const [at, photo] of run.photos.entries()) {
          expect(Object.keys(photo.ways).sort()).toEqual([...WAYS].sort());
          for (const way of WAYS) expect("rows" in photo.ways[way] || "failed" in photo.ways[way]).toBe(true);
          const outcome = judge(photo.ways.segments, run.truth[photo.id]);
          outcomes[photo.id] = outcome;
          // Glare over a digit, a stroke gone dim: right or not sure, and never a wrong number left unmarked.
          if (MADE_UP[at].unclear)
            expect([photo.id, ["allRight", "notSure"].includes(outcome)]).toEqual([photo.id, true]);
          else {
            expect([photo.id, outcome]).toEqual([photo.id, "allRight"]);
            const device = photo.group.split(" ")[0];
            const roles = judgeRoles(device, photo.ways.segments, run.truth[photo.id], photo.words);
            // Every digit in a row is no device's reading; and an oximeter's two numbers, both under 100 and
            // with no printed mark beside them, are never told apart by their order.
            const want = device === "digits" || device === "oximeter" ? "notSure" : "right";
            expect([photo.id, roles]).toEqual([photo.id, want]);
          }
        }
        expect(Object.values(outcomes)).not.toContain("wrongNumber");
      },
    );
  },
);
