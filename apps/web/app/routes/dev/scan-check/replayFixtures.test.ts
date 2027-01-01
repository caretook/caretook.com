import type { ReplayVerdict } from "~/lib/scan/replay";

import { SCAN_LABELS } from "@caretook/data/scan-labels";
import { printCode, printLabel } from "@caretook/data/scan-print-labels";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { liveReading, READ_EVERY_MS } from "~/lib/scan/liveReading";
import { parseRecording, recorder, type ScanRecording } from "~/lib/scan/recording";
import { replay, worseFields } from "~/lib/scan/replay";
import { checkTarget } from "./scanCheck";

// The committed recordings: scans of our printed made-up labels, taped over a bottle, as an iPhone's reader gave
// them (apps/web/test/scan-recordings/; scripts/scan-check/madeUp.mjs lets nothing else in). Each is replayed
// through the reading as it is and held to the verdicts kept in baseline.json: a field may get better, never
// worse. `pnpm scan:accept` writes the baseline anew, for new recordings and for a reading that got better.

const FOLDER = fileURLToPath(new URL("../../../../test/scan-recordings/", import.meta.url));
const BASELINE = `${FOLDER}baseline.json`;
type Baseline = Record<string, Record<string, ReplayVerdict>>;

/** A printed label's recording replayed against its label. */
const replayed = (recording: ScanRecording) => {
  const label = printLabel(recording.code ?? "");
  if (!label) throw new Error("its code names no print label");
  return replay(recording, checkTarget(recording.day), label).fields;
};

describe("the committed recordings", () => {
  const names = readdirSync(FOLDER).filter((name) => name.endsWith(".json") && name !== "baseline.json");
  const baseline = JSON.parse(readFileSync(BASELINE, "utf8")) as Baseline;
  const now: Baseline = {};
  for (const name of names.sort())
    it(`${name} reads no worse than its baseline`, () => {
      const parsed = parseRecording(readFileSync(`${FOLDER}${name}`, "utf8"));
      if ("error" in parsed) throw new Error(`${name} is no recording: ${parsed.error}`);
      const fields = replayed(parsed.recording);
      now[name] = Object.fromEntries(Object.entries(fields).map(([key, { verdict }]) => [key, verdict]));
      if (process.env.SCAN_REPLAY_ACCEPT !== "1") expect(worseFields(baseline[name], fields)).toEqual([]);
    });

  it("have a baseline for each, and none for a recording that is gone", () => {
    if (process.env.SCAN_REPLAY_ACCEPT === "1") writeFileSync(BASELINE, `${JSON.stringify(now, null, 2)}\n`);
    else expect(Object.keys(baseline).sort()).toEqual(names.sort());
  });
});

describe("a recording against its baseline", () => {
  const LABEL = SCAN_LABELS[0]!;
  // The label held still, all of it in view, as the phone would record it.
  const keeper = recorder({ day: "2026-12-23", fields: [] });
  const live = liveReading(checkTarget("2026-12-23").knowsWord);
  const lines = LABEL.lines.map(({ text }, i) => ({
    id: `r${i}`,
    text,
    box: { x: 10, y: 20 * i, width: 10 * text.length, height: 20 },
  }));
  live.see(
    { lines, barcodes: [{ kind: "code128", value: printCode(LABEL) }] },
    keeper.see({ lines, barcodes: [{ kind: "code128", value: printCode(LABEL) }] }, 0),
  );
  for (let i = 1; i <= 8; i++) keeper.readAt(i * READ_EVERY_MS);
  const { reading: _reading, states: _states, ...recording } = keeper.finish({ values: {}, unsure: [] }, []);
  const fields = replayed(recording);
  const verdicts = Object.fromEntries(Object.entries(fields).map(([key, { verdict }]) => [key, verdict]));

  it("reads the label's own fields right", () => {
    expect(verdicts).toMatchObject({
      name: "right",
      strength: "right",
      quantity: "right",
      rxNumber: "right",
    });
  });

  it("passes when a field got better, and fails when one got worse or has no baseline", () => {
    expect(worseFields(verdicts, fields)).toEqual([]);
    expect(worseFields({ ...verdicts, name: "wrong", strength: "empty" }, fields)).toEqual([]);
    const worse = {
      ...fields,
      name: { ...fields.name!, verdict: "empty" as const },
      quantity: { ...fields.quantity!, verdict: "wrong" as const },
    };
    expect(worseFields(verdicts, worse)).toEqual(["name: right -> empty", "quantity: right -> wrong"]);
    expect(
      worseFields({ ...verdicts, form: "empty" }, { ...fields, form: { ...fields.form!, verdict: "wrong" } }),
    ).toEqual(["form: empty -> wrong"]);
    expect(worseFields(undefined, fields)).toHaveLength(Object.keys(fields).length);
  });
});
