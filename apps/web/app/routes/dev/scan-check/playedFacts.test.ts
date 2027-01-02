import type { ScanLine, ScannedNutrition, ScanText } from "@caretook/data/domain";
import type { RecordedEvent, RecordedPhoto, ScanRecording } from "~/lib/scan/recording";

import { SCAN_LABELS } from "@caretook/data/scan-labels";
import { FRONT, PLAIN, POWDER } from "@caretook/data/scan-nutrition";
import { expect, it } from "vitest";
import { listedNames, listedSubstances, nameLists } from "~/lib/medications/drugNames";
import { labelRow } from "~/lib/medications/labelCheck";
import { photoFile, recorder } from "~/lib/scan/recording";
import { factsReport, hasFacts } from "~/lib/scan/replayFacts";
import { foodRow } from "~/lib/timeline/nutritionCheck";
import { foodTarget, labelTargets, namesOf, playedFacts } from "./playedFacts";
import { checkTarget } from "./scanCheck";

// Made-up packages recorded, then played to their check: each fact against what the person left there.

const DAY = "2026-12-23";
const READY = { contacts: [] };
const target = checkTarget(DAY, READY);
const label = { live: target };
/** A view as the camera gives it, a row under another. */
const view = (lines: readonly ScanLine[]): ScanText => ({
  lines: lines.map(({ text }, i) => ({
    id: text,
    text,
    box: { x: 20, y: 20 + i * 16, width: 6 * text.length, height: 12 },
  })),
  barcodes: [],
});
const photo = (lines: readonly ScanLine[] | null, at = 900): RecordedPhoto => ({
  at,
  live: true,
  taken: true,
  lit: null,
  text: lines && { lines: [...lines], barcodes: [] },
  file: photoFile("0f8fad5b-d9cb-469f-a165-70867728950e", 1, "image/jpeg"),
  bytes: 1,
  sha256: "ab",
});
/** One scan of some views, each looked at a few times, then its check. */
const scan = (
  views: readonly (readonly ScanLine[])[],
  more: Partial<ScanRecording>,
  events: RecordedEvent[] = [],
): ScanRecording => {
  const keeper = recorder({ day: DAY, fields: [], mode: "app", header: { language: "en" } });
  keeper.names({ medicines: 1, supplements: 1 });
  let clock = 0;
  for (const lines of views)
    for (let look = 0; look < 4; look++) {
      keeper.see(view(look % 2 ? lines.slice(0, -1) : lines), (clock += 100));
      keeper.readAt((clock += 100));
    }
  return { ...keeper.finish({ values: {}, unsure: [] }, []), states: {}, events, ...more };
};
const check = (values: object, at = 1000): RecordedEvent => ({ at, what: "check", values });
const food = (lines: readonly ScanLine[]) => {
  const target = foodTarget({});
  const text = { lines, barcodes: [], seen: true as const };
  return foodRow(target.toDraft(target.read(text), text) as ScannedNutrition, new Date(`${DAY}T12:00:00`))
    .reading.values;
};
const verdicts = (recording: ScanRecording) =>
  Object.fromEntries(
    Object.entries(playedFacts(recording, label).facts).map(([key, { verdict }]) => [key, verdict]),
  );

const UNREAD = PLAIN.filter(({ text }) => !/^(Potassium|Iron)/.test(text));
const OF_FOOD = { of: "nutritionLabel" as const };

it("a food's facts are those its photo gives too: each found, missed or wrong by what was left in the check", () => {
  const opened = check({ ...food(PLAIN), had: "1" });
  const recording = scan([UNREAD], { ...OF_FOOD, photos: [photo(PLAIN)] }, [
    opened,
    { at: 1100, what: "corrected", field: "sodium", before: "1160 mg", after: "1150 mg" },
    { at: 1200, what: "corrected", field: "serving", before: "", after: "2/3 cup (55g)" },
  ]);
  const played = verdicts(recording);
  expect(played).toMatchObject({ calories: "found", potassium: "found", iron: "found", sodium: "wrong" });
  // How much they had is no fact of the package.
  expect(played).not.toHaveProperty("had");
  // Without the photo its two rows are missed.
  expect(verdicts({ ...recording, photos: [photo(null)] })).toMatchObject({
    calories: "found",
    potassium: "missed",
    iron: "missed",
  });
});

it("what the person only marked stands as said: the same wrong value, another to look at, one still missing", () => {
  const recording = scan(
    [PLAIN],
    { ...OF_FOOD, states: { protein: "wrong", calcium: "wrong", biotin: "missing" } },
    [check({ ...food(PLAIN), calcium: "999 mg" })],
  );
  expect(verdicts(recording)).toMatchObject({ protein: "wrong", calcium: "look", biotin: "missed" });
});

it("a photo that ended the scan is joined to the views laid aside before it; one from before a start over is not", () => {
  const live = scan([UNREAD], {});
  const ended: ScanRecording = {
    ...live,
    ...OF_FOOD,
    frames: [],
    reads: [],
    before: [{ frames: live.frames, reads: live.reads, knownFrom: 0 }],
    still: { photo: true, text: { lines: [...PLAIN], barcodes: [] } },
    photos: [photo(PLAIN)],
    events: [check(food(PLAIN))],
  };
  expect(verdicts(ended)).toMatchObject({ calories: "found", potassium: "found" });
  // The scan is let go of at Done too, after its views: that drops nothing.
  const fresh = [{ at: 950, what: "fresh" }, check(food(PLAIN))];
  const begun = (framesFrom: number) => ({
    ...ended,
    events: fresh,
    before: [{ ...ended.before![0]!, framesFrom }],
  });
  expect(verdicts(begun(10))).toMatchObject({ potassium: "found" });
  const over = begun(960);
  expect(verdicts(over)).toMatchObject({ potassium: "missed" });
});

it("a front shown before the panel names the food, where the recording says its last views went on", () => {
  const before = scan([FRONT], {});
  const panel = scan([PLAIN], {});
  const name = foodRow(
    foodTarget({}).toDraft(
      { values: {}, unsure: [] },
      { lines: FRONT, barcodes: [], seen: true },
    ) as ScannedNutrition,
    new Date(`${DAY}T12:00:00`),
  ).reading.values.name;
  const recording = {
    ...panel,
    ...OF_FOOD,
    before: [{ frames: before.frames, reads: before.reads }],
    events: [check({ ...food(PLAIN), name: name ?? "" })],
  };
  const rows = (goesOn?: true) =>
    JSON.stringify(playedFacts({ ...recording, ...(goesOn && { goesOn }) }, label).values);
  expect(rows(true)).not.toBe(rows());
});

it("a supplement's photo is read by the medicines' reader, its amounts facts as any other", () => {
  const text = { lines: POWDER, barcodes: [], seen: true as const };
  const { values } = labelRow(target.toDraft(target.read(text), text), []).reading;
  const amounts = Object.keys(values).filter((key) => key.startsWith("amount-"));
  expect(amounts.length).toBeGreaterThan(1);
  const recording = scan([POWDER.slice(0, 5)], { of: "medicationLabel", photos: [photo(POWDER)] }, [
    check(values),
  ]);
  expect(hasFacts(recording)).toBe(true);
  const played = verdicts(recording);
  for (const key of amounts) expect(played[key]).toBe("found");
});

it("a scan its photo ended was read with the names of its live views, or with the last told where it had none", () => {
  const keeper = recorder({ day: DAY, fields: [], mode: "app" });
  const names = { medicines: 7, supplements: 3 };
  keeper.names(names);
  keeper.note(0, "names", names);
  const end = () => keeper.finish({ values: {}, unsure: [] }, []);
  keeper.still({ lines: [...POWDER], barcodes: [] }, true);
  expect(namesOf(end())).toEqual([{ at: 0, ...names }]);
  keeper.fresh();
  keeper.see(view(POWDER), 100);
  keeper.readAt(200);
  keeper.names({ medicines: 90, supplements: 3 });
  keeper.readAt(300);
  keeper.still({ lines: [...POWDER], barcodes: [] }, true);
  expect(end()).not.toHaveProperty("names");
  expect(namesOf(end())).toEqual([
    { at: 0, ...names },
    { at: 200, medicines: 90, supplements: 3 },
  ]);
});

it("a photo the scan refused, or read in place of its views, is replayed as that", () => {
  const before = scan([FRONT], {});
  const live: ScanRecording = {
    ...scan([UNREAD], { ...OF_FOOD, photos: [photo(PLAIN)] }),
    goesOn: true,
    before: [{ frames: before.frames, reads: before.reads }],
  };
  const { name = "" } = playedFacts({ ...live, events: [check({})] }, label).values;
  expect(name).not.toBe("");
  const played = (use: object | null, how: Partial<RecordedPhoto> = {}) => {
    const events = [
      ...(use ? [{ at: 950, what: "use", n: 1, ...use }] : []),
      check({ ...food(PLAIN), name }),
    ];
    const { name: named, potassium } = verdicts({ ...live, photos: [{ ...photo(PLAIN), ...how }], events });
    return [named, potassium];
  };
  // The front was seen by the camera alone, and potassium read off the photo alone.
  expect(played({ as: "joined" })).toEqual(["found", "found"]);
  expect(played({ as: "refused" })).toEqual(["found", "missed"]);
  expect(played({ as: "alone" })).toEqual(["missed", "found"]);
  // What another photo was used as is not this one's.
  expect(played({ as: "refused", n: 2 })).toEqual(["found", "found"]);
  // One from before it was told: picked from the phone's library, it was never joined.
  expect(played(null, { live: false, taken: false })).toEqual(["missed", "found"]);
});

it("a photo that ended the scan is read with the names there were by then, not those of the last live read", () => {
  const MADE_UP = "Zyqorexin";
  const rows = SCAN_LABELS[0]!.lines.map((line) => ({
    ...line,
    text: line.text.replace(/lisinopril/i, MADE_UP.toUpperCase()),
  }));
  const [short, long] = [nameLists([]), nameLists(listedNames(`${MADE_UP}\n`), listedSubstances(""))];
  const listsOf = ({ medicines }: { medicines: number }) => (medicines > 1 ? long : short);
  const names = (at: number, medicines: number) => ({ at, what: "names", medicines, supplements: 1 });
  const live = scan([rows.slice(-2)], {});
  const facts = (longFrom: number) => {
    const ended: ScanRecording = {
      ...live,
      of: "medicationLabel",
      frames: [],
      reads: [],
      before: [{ frames: live.frames, reads: live.reads, names: live.names }],
      still: { photo: true, text: { lines: rows, barcodes: [] } },
      photos: [photo(rows, 900)],
      events: [names(0, 1), names(longFrom, 90), check({ name: MADE_UP })],
    };
    return playedFacts(ended, labelTargets(ended, listsOf)).facts.name;
  };
  expect(facts(850)).toEqual({ verdict: "found", asked: false });
  // It came too late for this photo.
  expect(facts(950)).not.toEqual({ verdict: "found", asked: false });
});

it("leaves every other recording to the older replay, and reports counts with no value unless asked", () => {
  expect(hasFacts(scan([PLAIN], { of: "medicationLabel" }, [check({ name: "x" })]))).toBe(false);
  expect(hasFacts(scan([PLAIN], OF_FOOD))).toBe(false);
  // A printed label's code says what is right.
  const printed = { of: "medicationLabel" as const, photos: [photo(POWDER)], code: "CT-PRINT" };
  expect(hasFacts(scan([POWDER], printed, [check({ name: "x" })]))).toBe(false);
  // Its photo ended the scan: the code is in the views laid aside before it alone.
  const keeper = recorder({ day: DAY, fields: [], mode: "app" });
  keeper.see({ ...view(POWDER), barcodes: [{ kind: "code128", value: "CTK-01" }] }, 100);
  keeper.still({ lines: [...POWDER], barcodes: [] }, true);
  const stilled = { ...keeper.finish({ values: {}, unsure: [] }, []), photos: [photo(POWDER)] };
  expect(stilled).not.toHaveProperty("code");
  expect(hasFacts({ ...stilled, events: [check({ name: "x" })] })).toBe(false);
  const recording = scan([PLAIN], OF_FOOD, [check({ ...food(PLAIN), calories: "95" })]);
  const result = { name: "one.json", ...playedFacts(recording, label) };
  const said = factsReport([result], {
    against: { "one.json": { calories: { verdict: "found", asked: false } } },
  });
  expect(said).toMatch(/calories: wrong/);
  expect(said).toMatch(/calories found -> wrong/);
  expect(said).not.toMatch(/230|95/);
  expect(factsReport([result], { show: true })).toContain('"230"');
});
