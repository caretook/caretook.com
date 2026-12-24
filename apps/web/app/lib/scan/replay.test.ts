import type { ScanText } from "@caretook/data/domain";
import type { FieldResult, Replayed } from "./replay";
import type { FieldState, ScanRecording } from "./recording";

import { drugNames, matchDrug, medicationTarget, nearestDrugs } from "@caretook/data/domain";
import { SCAN_LABELS } from "@caretook/data/scan-labels";
import { describe, expect, it } from "vitest";
import { liveReading, READ_EVERY_MS } from "./liveReading";
import { recorder } from "./recording";
import { countFields, gatePassed, replay, replayReport, savedRun, withMarks } from "./replay";
import { scoreField } from "./scoreScan";

const NAMES = drugNames(["Lisinopril"]);
const target = medicationTarget({
  matchName: (text) => matchDrug(text, NAMES),
  nearestNames: (text) => nearestDrugs(text, NAMES),
  lookUpBarcode: () => null,
  passes: [],
  now: () => new Date("2026-12-23T18:00:00Z"),
});
const FIELDS = target.fields.filter((field) => !field.quiet).map((field) => field.key);
const LABEL = SCAN_LABELS[0]!;

/** The label's rows from `from` on, each in its place, as wide as its words. */
const rows = (from: number, to: number): ScanText => ({
  lines: LABEL.lines.slice(from, to).map(({ text }, i) => ({
    id: `r${from + i}`,
    text,
    box: { x: 10, y: 20 * (from + i), width: 10 * text.length, height: 20 },
  })),
  barcodes: [],
});

/** The phone's own run: the front of the label, then its back, read as the screen reads it, and recorded. */
const scanned = () => {
  const keeper = recorder({ day: "2026-12-23", fields: FIELDS });
  const live = liveReading<string>(target.knowsWord);
  let clock = 5000;
  const firstSaid: Record<string, number> = {};
  for (const view of [rows(0, 7), rows(7, LABEL.lines.length)]) {
    live.see(view, keeper.see(view, clock));
    for (let i = 0; i < 8; i++) {
      const at = keeper.readAt((clock += READ_EVERY_MS))!;
      for (const key of Object.keys(live.read(target, at).values)) firstSaid[key] ??= at;
    }
  }
  return { recording: keeper.finish(live.final(), []), phone: live.final(), firstSaid };
};
/** The recording with other things said of some fields: the person's state, and what the phone had read. */
const withStates = (said: Record<string, [FieldState, string?]>): ScanRecording => {
  const { recording } = scanned();
  const values = { ...recording.reading!.values };
  const states = { ...recording.states };
  for (const [key, [state, value]] of Object.entries(said)) {
    states[key] = state;
    if (value === undefined) delete values[key];
    else values[key] = value;
  }
  return { ...recording, states, reading: { ...recording.reading!, values } };
};
const verdicts = (recording: ScanRecording) =>
  Object.fromEntries(
    Object.entries(replay(recording, target).fields).map(([key, { verdict }]) => [key, verdict]),
  );

describe("a replay", () => {
  it("is the phone's run again: the same reading, every value the person left as right still right", () => {
    const { recording, phone } = scanned();
    const again = replay(JSON.parse(JSON.stringify(recording)) as ScanRecording, target);
    expect(again.reading).toEqual(phone);
    expect(phone.values).toMatchObject({ name: "Lisinopril", strength: "10 mg", quantity: "30" });
    for (const key of FIELDS)
      expect(again.fields[key]?.verdict, key).toBe(
        phone.values[key as keyof typeof phone.values] ? "right" : "empty",
      );
  });

  it("says of each field what its state and the new reading make it", () => {
    expect(
      verdicts(
        withStates({
          name: ["right", "Lisinopril"],
          strength: ["right", "20 mg"],
          prescriberName: ["right", "DR. A. PLACEHOLDER"],
          quantity: ["wrong", "30"],
          refillsLeft: ["wrong", "7"],
          form: ["missing"],
          rxNumber: ["empty"],
        }),
      ),
    ).toMatchObject({
      name: "right",
      strength: "wrong",
      prescriberName: "empty",
      quantity: "wrong",
      refillsLeft: "changed",
      form: "filled",
      rxNumber: "filled",
    });
    // A wrong value that was off by a mark alone is no longer that value once the mark is gone.
    expect(verdicts(withStates({ quantity: ["wrong", "30."] })).quantity).toBe("changed");
    const { phone } = scanned();
    const never = FIELDS.filter((key) => !phone.values[key as keyof typeof phone.values]);
    expect(never.length).toBeGreaterThan(0);
    const [unread] = never as [string];
    expect(verdicts(withStates({ [unread]: ["missing"] }))[unread]).toBe("missed");
    expect(verdicts(withStates({ [unread]: ["empty"] }))[unread]).toBe("empty");
    expect(verdicts(withStates({ [unread]: ["wrong", "SOMETHING ELSE"] }))[unread]).toBe("empty");
  });

  it("scores a printed label's recording against the label, whatever the recording says of itself", () => {
    const { reading: _reading, states: _states, ...bare } = scanned().recording;
    const { reading, fields } = replay(bare, target, LABEL);
    expect(Object.keys(fields)).toEqual(FIELDS);
    for (const key of FIELDS)
      expect(fields[key]?.verdict, key).toBe(scoreField(LABEL.fields[key], reading.values[key]));
    expect(fields.name?.verdict).toBe("right");
    // Without the label a bare recording has no states to go by.
    expect(replay(bare, target).fields).toEqual({});
  });

  it("times each field by the first read that gave the value it ended with", () => {
    const { recording, firstSaid } = scanned();
    const { fields, reading } = replay(recording, target);
    expect(fields.name?.filledAt).toBe(firstSaid.name);
    // The back of the label came into view later.
    expect(fields.quantity?.filledAt).toBeGreaterThan(fields.name!.filledAt!);
    for (const key of FIELDS) if (!reading.values[key]) expect(fields[key]?.filledAt, key).toBeNull();
    // A value came no later than the one the field ended with.
    for (const key of FIELDS)
      if (reading.values[key]) expect(fields[key]!.firstAt, key).toBeLessThanOrEqual(fields[key]!.filledAt!);
  });

  it("counts a later judgement: a value marked wrong, an empty field marked missing", () => {
    const { recording } = scanned();
    const read = Object.keys(recording.states!).find((key) => recording.states![key] === "right")!;
    const judged = withMarks(recording, { [read]: "wrong", nowhere: "missing" });
    expect(judged.states![read]).toBe("wrong");
    expect(replay(judged, target).fields[read]?.verdict).toBe("wrong");
    // A mark that doesn't fit what was read changes nothing: "missing" isn't said of a value.
    expect(withMarks(recording, { [read]: "missing" }).states).toEqual(recording.states);
    expect(withMarks(recording, undefined)).toBe(recording);
  });
});

const field = (verdict: FieldResult["verdict"], unsure = false): FieldResult => ({
  verdict,
  unsure,
  // A verdict of a value came with one; an empty field's has no time.
  filledAt: verdict === "empty" || verdict === "missed" ? null : 1000,
  firstAt: null,
});
const result = (name: string, fields: Record<string, FieldResult>, values = {}): Replayed => ({
  name,
  fields,
  values,
});

describe("the gate", () => {
  it("fails on a wrong value the reading didn't mark, and on a changed one", () => {
    expect(gatePassed([result("a.json", { name: field("right"), strength: field("wrong") })])).toBe(false);
    expect(
      gatePassed([result("a.json", { name: field("right") }), result("b.json", { name: field("changed") })]),
    ).toBe(false);
  });

  it("passes with wrong values the reading marked, and with empty, missed and filled fields", () => {
    const fields = {
      name: field("right"),
      strength: field("wrong", true),
      form: field("empty"),
      quantity: field("missed"),
      rxNumber: field("filled"),
      // A printed label with no prescriber, rightly left empty: right, and not filled.
      prescriberName: { ...field("right"), filledAt: null },
    };
    expect(gatePassed([result("a.json", fields)])).toBe(true);
    expect(countFields(Object.values(fields))).toMatchObject({
      fields: 6,
      filled: 3,
      wrongMarked: 1,
      wrongUnmarked: 0,
    });
  });
});

describe("the report", () => {
  const results = [
    result(
      "a.json",
      { name: { ...field("right"), filledAt: 400 }, strength: field("wrong") },
      { name: "Lisinopril", strength: "20 mg" },
    ),
    result("b.json", { name: field("empty"), strength: field("changed") }, { strength: "10 mg" }),
  ];

  it("names recordings by file and fields by key, and shows a value only when asked", () => {
    const quiet = replayReport(results);
    for (const word of ["a.json", "b.json", "name", "strength", "WRONG", "CHANGED"])
      expect(quiet).toContain(word);
    expect(quiet).not.toMatch(/Lisinopril|20 mg|10 mg/);
    expect(replayReport(results, { show: true })).toContain('a.json: strength = "20 mg"');
  });

  it("keeps a run without any value, and shows what differs from it", () => {
    const kept = savedRun(results);
    expect(JSON.stringify(kept)).not.toMatch(/Lisinopril|mg/);
    expect(kept.recordings["a.json"]?.name).toEqual({
      verdict: "right",
      unsure: false,
      filledAt: 400,
      firstAt: null,
    });
    const later = [
      result("a.json", { name: field("right"), strength: field("right") }),
      result("b.json", { name: field("empty"), strength: field("changed") }),
      result("c.json", { name: field("wrong") }),
    ];
    const report = replayReport(later, { against: JSON.parse(JSON.stringify(kept)) as typeof kept });
    expect(report).toContain("a.json: strength WRONG -> right");
    expect(report).not.toMatch(/b\.json: \w+ .* -> /);
    expect(report).toContain("2 recordings in both");
  });
});
