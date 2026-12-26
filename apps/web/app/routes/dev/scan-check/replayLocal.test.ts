import type { BandResult, Marks, Replayed, SavedRun } from "~/lib/scan/replay";

import { printLabel } from "@caretook/data/scan-print-labels";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parseRecording } from "~/lib/scan/recording";
import {
  frontFirst,
  gatePassed,
  replay,
  replayBand,
  replayReport,
  savedRun,
  withMarks,
} from "~/lib/scan/replay";
import { checkTarget } from "./scanCheck";

// The recordings kept on this Mac, outside the repo, run through the reading as it is here: `pnpm scan:replay`
// (scripts/scan-check/replayLocal.mjs) names their folder. Without it, as in every check and in CI, there is
// nothing to replay. It reports and passes whatever the counts, unless asked to be strict. Tests are named by
// file, and nothing here says a value unless SCAN_REPLAY_SHOW asks.

const dir = process.env.SCAN_RECORDINGS_DIR;
const names = dir ? readdirSync(dir).filter((name) => /^[0-9a-fA-F-]{36}\.json$/.test(name)) : [];
const runFile = (name: string) => join(dir!, "runs", `${name}.json`);
// A judgement made after the scan, a file name to its fields: `marks.json` beside the recordings.
const marksFile = dir ? join(dir, "marks.json") : "";
const marks =
  marksFile && existsSync(marksFile)
    ? (JSON.parse(readFileSync(marksFile, "utf8")) as Record<string, Marks>)
    : {};

describe("the recordings on this Mac", () => {
  if (!dir || !names.length) {
    it.skip("none here to replay: pnpm scan:replay runs them, after pnpm scan:pull", () => {});
    return;
  }
  const results: Replayed[] = [];
  const skipped: string[] = [];
  const bands: { name: string; band: BandResult }[] = [];
  const fronts: { name: string; band: BandResult }[] = [];
  for (const name of names.sort())
    // A long scan replays every frame and read: far past a unit test's few seconds, and no fault.
    it(name, { timeout: 120_000 }, () => {
      const parsed = parseRecording(readFileSync(join(dir, name), "utf8"));
      if ("error" in parsed) throw new Error(`${name} is no recording: ${parsed.error}`);
      const recording = withMarks(parsed.recording, marks[name]);
      // Saved before the reader had said anything: nothing to replay.
      if (!recording.frames.length) return void skipped.push(name);
      const label = (recording.code && printLabel(recording.code)) || undefined;
      const { fields, reading, shownFirst } = replay(recording, checkTarget(recording.day), label);
      results.push({ name, fields, values: reading.values, shownFirst });
      const target = checkTarget(recording.day);
      bands.push({ name, band: replayBand(recording, target, label) });
      const front = frontFirst(recording, target);
      if (front) fronts.push({ name, band: replayBand(front, target, label) });
    });

  it("the report", () => {
    const { SCAN_REPLAY_SHOW, SCAN_REPLAY_STRICT, SCAN_REPLAY_SAVE, SCAN_REPLAY_AGAINST } = process.env;
    const against = SCAN_REPLAY_AGAINST
      ? (JSON.parse(readFileSync(runFile(SCAN_REPLAY_AGAINST), "utf8")) as SavedRun)
      : undefined;
    process.stdout.write(`\n${replayReport(results, { show: SCAN_REPLAY_SHOW === "1", against })}\n\n`);
    // Said, so that a recording missing from the table is never a silent one.
    if (skipped.length)
      process.stdout.write(`skipped, saved before the reader had said anything: ${skipped.join(", ")}\n\n`);
    // Around each scan's word to stop: keys and times, never a value.
    const told = bands.filter(({ band }) => band.greenAt !== null || band.band);
    for (const { name, band } of told)
      process.stdout.write(
        `${name}: all clean at ${band.greenAt ?? "-"} ms, ${band.band ? `${band.band.cue} at ${band.band.at} ms` : "no word to stop"}` +
          `; clean then doubted: ${band.dropped.join(", ") || "none"}; changed after the word to stop: ${band.changedAfter.join(", ") || "none"}\n`,
      );
    for (const [how, all] of [
      ["as recorded", bands],
      ["front first", fronts],
    ] as const) {
      const wrong = (one: BandResult) =>
        Object.keys(one.handed).filter((key) => one.handed[key] === "wrong").length;
      const at = (ms: number | null | undefined) => (ms == null ? "never" : `${(ms / 1000).toFixed(1)} s`);
      process.stdout.write(`\n${how}:\n`);
      for (const { name, band } of all)
        process.stdout.write(
          `${name}: stopped ${at(band.band?.at)}, Done ready ${at(band.readyAt)}; unread there but shown later: ${band.unread.join(", ") || "none"}; wrong values handed over: ${wrong(band)}\n`,
        );
    }
    const dropped = told.filter(({ band }) => band.dropped.length).map(({ name }) => name);
    if (SCAN_REPLAY_SAVE) {
      mkdirSync(join(dir, "runs"), { recursive: true, mode: 0o700 });
      writeFileSync(runFile(SCAN_REPLAY_SAVE), JSON.stringify(savedRun(results)), { mode: 0o600 });
    }
    if (SCAN_REPLAY_STRICT !== "1") return;
    // Scanned on past all green, nothing that stood clean may come in doubt (B-3624).
    expect(dropped, "a value that stood clean came in doubt with a later look").toEqual([]);
    const all = results.flatMap(({ fields }) => Object.values(fields));
    const wrong = all.filter(({ verdict, unsure }) => verdict === "wrong" && !unsure).length;
    const changed = all.filter(({ verdict }) => verdict === "changed").length;
    if (!wrong && changed)
      throw new Error(`not yet passed: ${changed} changed fields need your look (pnpm scan:replay --show)`);
    expect(gatePassed(results), `${wrong} wrong values the scan didn't mark, ${changed} changed`).toBe(true);
  });
});
