import { describe, expect, it } from "vitest";
import { parseRecording } from "../../apps/web/app/lib/scan/recording.ts";
import { PRINT_LABELS, printCode } from "../../packages/data/src/domain/scan/printLabels.fixture.ts";
import { RECORDING_KIND } from "./checkRecordings.mjs";
import { committedForm, madeUp } from "./madeUp.mjs";

const LABEL = PRINT_LABELS.find(({ id }) => id === "Hyphen");
const CODE = { kind: "code128", value: printCode(LABEL) };
const row = (text, more = {}) => ({ text, id: "r1", box: { x: 10, y: 20, width: 200, height: 20 }, ...more });

/** A recording of the print label as a phone gives one: `frames` of rows, the code in view in the first. */
const printed = (frames = [LABEL.lines.map(({ text }) => row(text))], more = {}) => ({
  kind: RECORDING_KIND,
  version: 1,
  day: "2026-12-23",
  frames: frames.map((lines, i) => ({ at: i * 100, text: { lines, barcodes: i ? [] : [CODE] } })),
  reads: [200, 400],
  code: CODE.value,
  ...more,
});
const refusal = (recording) => {
  const answer = madeUp(recording);
  expect(answer.ok).toBe(false);
  // Counts, never a word of the recording.
  expect(answer.why).not.toMatch(/[A-Z]{4,}/);
  return answer.why;
};

describe("a recording of a printed label", () => {
  it("passes whole, and with letters misread, rows cut by the bottle's side and two rows read as one", () => {
    expect(madeUp(printed())).toEqual({ ok: true });
    const rough = [
      row(
        "ATORVASTAT1N CAL-"
          .replace("1", "I")
          .replace("VAS", "VA5")
          .replace("5", "S")
          .replace("TORV", "T0RV")
          .replace("0", "O"),
      ),
      row("ATORVASIATIN CAL-"),
      row("VASTATIN CAL-"),
      row("CIUM 20 MG TAB"),
      row("TAKE 1 TABLET DAILY ATORVASTATIN CAL-"),
      row("QTY: 90\nREFILLS: 3"),
      row("MG"),
      row("90"),
      row("DATE FILLED: 12/08/2026", {
        confidence: 0.5,
        others: [{ text: "DATE FILLED: 12/08/2026.", confidence: 0.3 }],
      }),
    ];
    expect(madeUp(printed([rough]))).toEqual({ ok: true });
    expect(parseRecording(JSON.stringify(printed([rough])))).toHaveProperty("recording");
  });

  it("fails without a code of ours", () => {
    const { code: _code, ...none } = printed();
    expect(refusal(none)).toMatch(/no printed code/);
    expect(refusal(printed(undefined, { code: "CTK-99" }))).toMatch(/no printed code/);
    expect(refusal(printed(undefined, { code: "0300450449100" }))).toMatch(/no printed code/);
  });

  it("fails with a row that is no part of the label, long or short, and counts them", () => {
    const rows = LABEL.lines.map(({ text }) => row(text));
    expect(refusal(printed([[...rows, row("SAMPLEWOOD, AVERY")]]))).toMatch(/^1 of \d+ rows/);
    // A piece of a word is no whole word, and too short to be mostly the label's.
    expect(refusal(printed([[...rows, row("TAB")]]))).toMatch(/^1 of/);
    expect(refusal(printed([[...rows, row("ZZ")]]))).toMatch(/^1 of/);
    // Another reading the phone weighed is held to the label too.
    const other = row("QTY: 90", { others: [{ text: "MAPLE EXAMPLE PHARMACY", confidence: 0.2 }] });
    expect(refusal(printed([[...rows, other]]))).toMatch(/^1 of/);
  });

  it("fails with a number the label doesn't have, though the row's letters are its own", () => {
    for (const text of ["RX# 7730193", "DATE FILLED: 11/02/2026", "QTY: 60", "REFILLS: 4"])
      expect(refusal(printed([[row(text)]])), text).toMatch(/^1 of 1 rows/);
    for (const text of ["RX# 7730192", "RX# 77301", "QTY: 90", "DATE FILLED: 12/08/20"])
      expect(madeUp(printed([[row(text)]])), text).toEqual({ ok: true });
  });

  it("fails with a second barcode of any kind in any frame", () => {
    const rows = LABEL.lines.map(({ text }) => row(text));
    for (const stranger of [
      { kind: "ean13", value: "0300450449100" },
      { kind: "code128", value: "CTK-01" },
      { kind: "qr", value: CODE.value },
    ]) {
      const recording = printed([rows, rows]);
      recording.frames[1].text.barcodes = [CODE, stranger];
      expect(refusal(recording)).toMatch(/1 sightings of another barcode/);
    }
  });

  it("fails with what the phone read or the person said left in, or any property nothing here knows", () => {
    expect(refusal(printed(undefined, { reading: { values: {}, unsure: [] } }))).toMatch(/reading or/);
    expect(refusal(printed(undefined, { states: { name: "right" } }))).toMatch(/reading or/);
    expect(refusal(printed(undefined, { note: "SAMPLEWOOD" }))).toMatch(/property/);
    expect(refusal(printed([[row("QTY: 90", { owner: "SAMPLEWOOD" })]]))).toMatch(/property/);
    expect(refusal(printed([[row("QTY: 90", { id: "SAMPLEWOOD, AVERY" })]]))).toMatch(/property/);
    expect(refusal(printed(undefined, { header: { userAgent: "Mozilla/5.0 (iPhone)" } }))).toMatch(
      /property/,
    );
  });
});

describe("a frame's own properties", () => {
  it("are only its time and its text, and a text's only its rows and barcodes", () => {
    const base = printed();
    expect(madeUp(base)).toEqual({ ok: true });
    const [first, ...rest] = base.frames;
    expect(madeUp({ ...base, frames: [{ ...first, more: "SAMPLEWOOD" }, ...rest] }).ok).toBe(false);
    const noted = { ...first, text: { ...first.text, note: "SAMPLEWOOD" } };
    expect(madeUp({ ...base, frames: [noted, ...rest] }).ok).toBe(false);
  });
});

describe("the committed form", () => {
  it("drops what the phone read, the marks, the browser's name and what isn't a row's own, and then passes", () => {
    const rows = [
      row("QTY: 90", {
        tilt: 0.01,
        confidence: 1,
        extra: "anything",
        others: [
          { text: "QTY: 9O", confidence: 0.4 },
          { text: "SOMETHING ELSE", confidence: 0.1 },
        ],
      }),
    ];
    const whole = printed([rows], {
      reading: { values: { quantity: "90" }, unsure: [] },
      states: { quantity: "right" },
      header: {
        appCommit: "abc1234+",
        userAgent: "Mozilla/5.0 (iPhone)",
        reader: { system: "27.2.1", phone: "iPhone17,1", frame: { width: 390, height: 300 }, more: "x" },
      },
    });
    expect(madeUp(whole).ok).toBe(false);
    const form = committedForm(whole);
    expect(madeUp(form)).toEqual({ ok: true });
    expect(form).not.toHaveProperty("reading");
    expect(form).not.toHaveProperty("states");
    expect(form.header).toEqual({
      appCommit: "abc1234+",
      reader: { system: "27.2.1", phone: "iPhone17,1", frame: { width: 390, height: 300 } },
    });
    expect(form.frames[0].text.lines[0]).toEqual({
      text: "QTY: 90",
      id: "r1",
      box: { x: 10, y: 20, width: 200, height: 20 },
      tilt: 0.01,
      confidence: 1,
      others: [{ text: "QTY: 9O", confidence: 0.4 }],
    });
  });

  it("makes nothing pass that isn't of the label", () => {
    expect(madeUp(committedForm(printed([[row("SAMPLEWOOD, AVERY")]]))).ok).toBe(false);
    const { code: _code, ...uncoded } = printed();
    expect(madeUp(committedForm(uncoded)).ok).toBe(false);
  });
});
