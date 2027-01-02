import type { ScanText } from "@caretook/data/domain";

import { PRINT_CODE_PREFIX } from "@caretook/data/scan-print-labels";
import { describe, expect, it } from "vitest";
import { parseRecording, photoFile, recorder } from "./recording";

const FIELDS = ["name", "strength", "quantity", "refillsLeft"];
const row = (text: string, more: object = {}) => ({
  text,
  box: { x: 10, y: 20, width: 200, height: 20 },
  ...more,
});
const seen = (lines: ScanText["lines"], barcodes: ScanText["barcodes"] = []): ScanText => ({
  lines,
  barcodes,
});
const START = 51_234.5;

describe("a recorder", () => {
  it("keeps frames and reads in order, timed from the first frame", () => {
    const one = recorder({ day: "2026-12-23", fields: FIELDS });
    // Before anything was seen there is no scan to read.
    expect(one.readAt(START - 100)).toBeNull();
    expect(one.see(seen([row("LISINOPRIL 10 MG TABLET")]), START)).toBe(0);
    expect(one.readAt(START + 200)).toBe(200);
    expect(one.see(seen([row("QTY: 30")]), START + 250)).toBe(250);
    expect(one.readAt(START + 400)).toBe(400);
    const recording = one.finish({ values: {}, unsure: [] }, []);
    expect(recording.frames.map(({ at, text }) => [at, text.lines[0]?.text])).toEqual([
      [0, "LISINOPRIL 10 MG TABLET"],
      [250, "QTY: 30"],
    ]);
    expect(recording.reads).toEqual([200, 400]);
  });

  it("keeps what the reader sent of a row that nothing here knows, through a save", () => {
    const one = recorder({
      day: "2026-12-23",
      fields: FIELDS,
      header: { appCommit: "abc1234", lens: "wide" },
    });
    one.see(
      seen([row("QTY: 30", { tilt: 0.02, id: "r7", confidence: 0.5, others: ["QTY: 80", "OTY: 30"] })]),
      START,
    );
    const parsed = parseRecording(JSON.stringify(one.finish({ values: {}, unsure: [] }, [])));
    if ("error" in parsed) throw new Error(parsed.error);
    expect(parsed.recording.frames[0]?.text.lines[0]).toEqual({
      text: "QTY: 30",
      box: { x: 10, y: 20, width: 200, height: 20 },
      tilt: 0.02,
      id: "r7",
      confidence: 0.5,
      others: ["QTY: 80", "OTY: 30"],
    });
    expect(parsed.recording.header).toEqual({ appCommit: "abc1234", lens: "wide" });
  });

  it("takes its code from a printed code of ours and from nothing else", () => {
    const code = `${PRINT_CODE_PREFIX}09`;
    const plain = recorder({ day: "2026-12-23", fields: FIELDS });
    plain.see(
      seen(
        [row(code)],
        [
          { kind: "ean13", value: "0300450449100" },
          { kind: "qr", value: code },
        ],
      ),
      START,
    );
    plain.see(seen([], [{ kind: "code128", value: "00123456789" }]), START + 100);
    expect(plain.code()).toBeUndefined();
    expect(plain.finish({ values: {}, unsure: [] }, [])).not.toHaveProperty("code");

    const printed = recorder({ day: "2026-12-23", fields: FIELDS });
    printed.see(seen([], [{ kind: "code128", value: code }]), START);
    expect(printed.finish({ values: {}, unsure: [] }, []).code).toBe(code);
  });

  it("gives each field a state from its value and the person's mark", () => {
    const one = recorder({ day: "2026-12-23", fields: FIELDS });
    one.see(seen([row("LISINOPRIL 10 MG TABLET")]), START);
    const reading = { values: { name: "Lisinopril", strength: "10 mg" }, unsure: ["quantity"] };
    const recording = one.finish(reading, ["strength", "refillsLeft"]);
    expect(recording.states).toEqual({
      name: "right",
      strength: "wrong",
      quantity: "empty",
      refillsLeft: "missing",
    });
    expect(recording.reading).toEqual(reading);
  });
});

describe("a recorder told how the scan runs", () => {
  const scan = () => {
    const one = recorder({ day: "2026-12-23", fields: FIELDS, mode: "app", opened: START });
    one.note(START + 40.4, "camera", { state: "running" });
    one.see(seen([row("QTY: 30")]), START + 900);
    one.readAt(START + 1000, false);
    one.readAt(START + 1200, true);
    one.goOn(START + 1200);
    return one;
  };

  it("keeps its mode, what happened, when it was known for a label, and where it went on", () => {
    const { mode, events, framesFrom, knownFrom, goneOn } = scan().finish({ values: {}, unsure: [] }, []);
    expect({ mode, events, framesFrom, knownFrom, goneOn }).toEqual({
      mode: "app",
      events: [{ at: 40, what: "camera", state: "running" }],
      framesFrom: 900,
      knownFrom: 300,
      goneOn: [300],
    });
  });

  it("keeps the names each read was made with: what it began with, then each change at its first read", () => {
    const one = recorder({ day: "2026-12-23", fields: FIELDS, mode: "app", opened: START });
    const [short, some, all] = [
      { medicines: 10, supplements: 5 },
      { medicines: 90, supplements: 5 },
      { medicines: 90, supplements: 50 },
    ];
    one.names(short);
    one.see(seen([row("QTY: 30")]), START);
    one.readAt(START + 200);
    one.names(some);
    one.readAt(START + 400);
    one.readAt(START + 600);
    // Started over: the next run begins with what there was then.
    one.fresh();
    one.names(all);
    one.see(seen([row("QTY: 30")]), START + 1000);
    one.readAt(START + 1200);
    const recording = one.finish({ values: {}, unsure: [] }, []);
    expect(recording.before?.[0]?.names).toEqual([
      { at: 0, ...short },
      { at: 400, ...some },
    ]);
    expect(recording.names).toEqual([
      { at: 0, ...some },
      { at: 200, ...all },
    ]);
  });

  it("lays a scan started over aside once something new is seen, and keeps it where nothing is", () => {
    const one = scan();
    one.fresh();
    expect(one.readAt(START + 1300)).toBeNull();
    expect(one.finish({ values: {}, unsure: [] }, [])).not.toHaveProperty("before");
    expect(one.see(seen([row("LISINOPRIL")]), START + 2000)).toBe(0);
    const recording = one.finish({ values: {}, unsure: [] }, []);
    expect(recording.frames.map(({ text }) => text.lines[0]?.text)).toEqual(["LISINOPRIL"]);
    expect(recording.framesFrom).toBe(2000);
    expect(recording.before).toMatchObject([{ framesFrom: 900, reads: [100, 300] }]);
    expect(parseRecording(JSON.stringify(recording))).toHaveProperty("recording");
  });
});

describe("parseRecording", () => {
  const good = () => {
    const one = recorder({ day: "2026-12-23", fields: FIELDS });
    one.see(seen([row("QTY: 30")], [{ kind: "code128", value: `${PRINT_CODE_PREFIX}01` }]), START);
    one.readAt(START + 200);
    return one.finish({ values: { quantity: "30" }, unsure: [] }, []);
  };

  it("takes a recording, with or without what the person said", () => {
    expect(parseRecording(JSON.stringify(good()))).toHaveProperty("recording");
    const { reading: _reading, states: _states, ...bare } = good();
    expect(parseRecording(JSON.stringify(bare))).toHaveProperty("recording");
  });

  const PHOTO = {
    at: 5,
    live: true,
    taken: true,
    lit: null,
    file: photoFile("0f8fad5b-d9cb-469f-a165-70867728950e", 1, "image/jpeg"),
    bytes: 2,
    sha256: "ab",
    text: null,
  };

  it("takes a food's with its photos, read or not", () => {
    const read = { ...PHOTO, text: seen([row("Protein 3.5g")]) };
    const food = { ...good(), of: "nutritionLabel", photos: [PHOTO, read] };
    expect(parseRecording(JSON.stringify(food))).toHaveProperty("recording.photos.length", 2);
  });

  it("refuses a wrong shape, and says none of its text", () => {
    const wrong: unknown[] = [
      { ...good(), kind: "something-else" },
      { ...good(), version: 99 },
      { ...good(), day: "yesterday" },
      { ...good(), reads: ["soon"] },
      { ...good(), frames: [{ at: 0, text: { lines: [{ words: "QTY: 30" }], barcodes: [] } }] },
      { ...good(), frames: [{ at: 0, text: { lines: [], barcodes: [{ value: 12 }] } }] },
      { ...good(), states: { quantity: "perhaps" } },
      { ...good(), mode: "perhaps" },
      { ...good(), events: [{ what: "QTY" }] },
      { ...good(), before: [{ frames: [{ at: 0, text: "QTY" }], reads: [] }] },
      { ...good(), goneOn: ["soon"] },
      { ...good(), of: "QTY" },
      { ...good(), photos: [{ ...PHOTO, file: "../QTY.jpg" }] },
      { ...good(), photos: [{ ...PHOTO, sha256: undefined }] },
      { ...good(), photos: [{ ...PHOTO, text: { lines: [{ words: "QTY: 30" }], barcodes: [] } }] },
      { ...good(), names: [{ at: 0, medicines: 10 }] },
      { ...good(), still: { text: { lines: [], barcodes: [] } } },
      { ...good(), reading: { values: {}, unsure: [], doubt: null } },
      { ...good(), reading: { values: { quantity: 30 }, unsure: [] } },
      [good()],
    ];
    for (const one of wrong) {
      const parsed = parseRecording(JSON.stringify(one));
      expect(parsed).toHaveProperty("error");
      expect(JSON.stringify(parsed)).not.toMatch(/QTY|perhaps|yesterday|soon/);
    }
    expect(parseRecording("{not json")).toEqual({ error: "not JSON" });
  });
});
