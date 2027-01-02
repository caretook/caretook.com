import type { RecordedNames, ScanRecording } from "~/lib/scan/recording";
import type { BandResult, Marks, Replayed, SavedRun, TurnResult } from "~/lib/scan/replay";
import type { FactsResult, SavedFacts } from "~/lib/scan/replayFacts";

import { scanLanguagesFor } from "@caretook/data/domain";
import { parseLanguage } from "@caretook/data/language";
import { printLabel } from "@caretook/data/scan-print-labels";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { listedNames, listedSubstances, nameLists } from "~/lib/medications/drugNames";
import { parseRecording } from "~/lib/scan/recording";
import {
  frontFirst,
  gatePassed,
  replay,
  replayBand,
  replayReport,
  replayTurn,
  savedRun,
  withMarks,
} from "~/lib/scan/replay";
import { factsReport, hasFacts, savedFacts } from "~/lib/scan/replayFacts";
import { foodTarget, namesOf, playedFacts } from "./playedFacts";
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

const file = (name: string) =>
  readFileSync(new URL(`../../../lib/medications/data/${name}.txt`, import.meta.url), "utf8");
/** The app's short lists, which stand in until each long one is here. */
const shortLists = nameLists([]);
const kept = new Map<string, typeof shortLists>();
/** The app's lists as a scan had them, by how many names each held: the two come apart, or not at all. */
const listsOf = ({ medicines, supplements }: RecordedNames) => {
  const long = [
    medicines > shortLists.names.all.length,
    supplements > shortLists.supplements.names.length,
  ] as const;
  const key = long.join();
  if (!kept.has(key)) {
    const names = long[0] ? file("drugNames") : "";
    const more = long[1] ? file("supplementNames") : "";
    kept.set(key, nameLists(listedNames(names), listedSubstances(names), listedNames(more)));
  }
  return kept.get(key)!;
};
/** A recording's own kind, each counted apart: a free record has no end, so its counts are no scan's as the app has it. */
const KINDS = {
  app: "as the app",
  free: "free record",
  old: "from before the modes",
  food: "a food, its live views alone",
};
type Kind = keyof typeof KINDS;

describe("the recordings on this Mac", () => {
  if (!dir || !names.length) {
    it.skip("none here to replay: pnpm scan:replay runs them, after pnpm scan:pull", () => {});
    return;
  }
  const results: (Replayed & { kind: Kind })[] = [];
  const turns: { name: string; turn: TurnResult; said: string }[] = [];
  /** What the scan was read with at each time, as far as the recording says: an older one says nothing. */
  const targetOf = (recording: ScanRecording) => {
    const { day, mode, header } = recording;
    if (!mode) return checkTarget(day);
    const language = parseLanguage(header?.language);
    const had = namesOf(recording).map(({ at, ...counts }) => ({
      from: at,
      target: checkTarget(
        day,
        { contacts: [] },
        listsOf(counts),
        language ? scanLanguagesFor(language) : undefined,
      ),
    }));
    return (at: number) => (had.filter(({ from }) => from <= at).at(-1) ?? had[0]!).target;
  };
  const facts: FactsResult[] = [];
  const stills: string[] = [];
  const unnamed: string[] = [];
  const skipped: string[] = [];
  const bands: { name: string; band: BandResult }[] = [];
  const fronts: { name: string; band: BandResult }[] = [];
  for (const name of names.sort())
    // A long scan replays every frame and read: far past a unit test's few seconds, and no fault.
    it(name, { timeout: 120_000 }, () => {
      const parsed = parseRecording(readFileSync(join(dir, name), "utf8"));
      if ("error" in parsed) throw new Error(`${name} is no recording: ${parsed.error}`);
      const recording = withMarks(parsed.recording, marks[name]);
      const isFood = recording.of === "nutritionLabel";
      // A food is read with no list of names.
      if (hasFacts(recording) && (isFood || namesOf(recording).length))
        return void facts.push({ name, ...playedFacts(recording, targetOf(recording)) });
      if (hasFacts(recording)) return void unnamed.push(name);
      if (recording.still) return void stills.push(name);
      // Saved before the reader had said anything: nothing to replay.
      if (!recording.frames.length) return void skipped.push(name);
      if (recording.mode && !recording.names) return void unnamed.push(name);
      if (isFood) {
        // With no check opened, as a free record has none, the live reading is held against the marks.
        const { fields, reading, shownFirst } = replay(recording, foodTarget(recording));
        return void results.push({ name, kind: "food", fields, values: reading.values, shownFirst });
      }
      const label = (recording.code && printLabel(recording.code)) || undefined;
      const kind = recording.mode ?? "old";
      const { fields, reading, shownFirst } = replay(recording, targetOf(recording), label);
      results.push({ name, kind, fields, values: reading.values, shownFirst });
      if (recording.mode === "app") {
        const { events = [], framesFrom = 0 } = recording;
        const seconds = (at: number) => `${((at - framesFrom) / 1000).toFixed(1)} s`;
        // What came before this run's first frame is of one started over: its stops are none of this one's.
        const own = events.filter(({ at }) => at >= framesFrom);
        const told = own.flatMap(({ what, at, ...more }) =>
          what === "over"
            ? [`stopped at ${seconds(at)} (${String(more.why)})`]
            : what === "done"
              ? [`Done at ${seconds(at)} (${String(more.cue)})`]
              : what === "corrected"
                ? [`corrected ${String(more.field)}`]
                : what === "left"
                  ? [String(more.how)]
                  : [],
        );
        turns.push({ name, turn: replayTurn(recording, targetOf(recording), label), said: told.join(", ") });
      }
      // The word to stop below is the older one's, for a scan with no turn.
      if (recording.mode) return;
      const target = checkTarget(recording.day);
      bands.push({ name, band: replayBand(recording, target, label) });
      const front = frontFirst(recording, target);
      if (front) fronts.push({ name, band: replayBand(front, target, label) });
    });

  it("the report", () => {
    const { SCAN_REPLAY_SHOW, SCAN_REPLAY_STRICT, SCAN_REPLAY_SAVE, SCAN_REPLAY_AGAINST } = process.env;
    const against = SCAN_REPLAY_AGAINST
      ? (JSON.parse(readFileSync(runFile(SCAN_REPLAY_AGAINST), "utf8")) as SavedRun & { facts?: SavedFacts })
      : undefined;
    for (const kind of Object.keys(KINDS) as Kind[]) {
      const own = results.filter((one) => one.kind === kind);
      if (own.length)
        process.stdout.write(
          `\n${KINDS[kind]}:\n${replayReport(own, { show: SCAN_REPLAY_SHOW === "1", against })}\n\n`,
        );
    }
    if (facts.length)
      process.stdout.write(
        `\nplayed to the check, photos and all, each fact against what was left there:\n${factsReport(facts, { show: SCAN_REPLAY_SHOW === "1", against: against?.facts })}\n\n`,
      );
    // What a scan as the app has it did, and when its one turn ends at this commit: field names, never a value.
    for (const { name, turn, said } of turns)
      process.stdout.write(
        `${name}: ${said || "nothing told"}; here the turn ends ${turn.decided ? `at ${(turn.decided.at / 1000).toFixed(1)} s (${turn.decided.why})` : "never"}\n`,
      );
    // Said, so that a recording missing from the table is never a silent one.
    if (skipped.length)
      process.stdout.write(`skipped, saved before the reader had said anything: ${skipped.join(", ")}\n\n`);
    if (unnamed.length)
      process.stdout.write(
        `not replayed, saved before a recording said which names it was read with: ${unnamed.join(", ")}\n\n`,
      );
    if (stills.length)
      process.stdout.write(
        `not replayed, read from a photo, a file or pasted words: ${stills.join(", ")}\n\n`,
      );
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
      writeFileSync(
        runFile(SCAN_REPLAY_SAVE),
        JSON.stringify({ ...savedRun(results), facts: savedFacts(facts) }),
        { mode: 0o600 },
      );
    }
    if (SCAN_REPLAY_STRICT !== "1") return;
    // Scanned on past all green, nothing that stood clean may come in doubt (B-3624).
    const wrongFacts = facts.flatMap(({ name, facts: all }) =>
      Object.entries(all).flatMap(([key, one]) =>
        one.verdict === "wrong" && !one.asked ? [`${name}: ${key}`] : [],
      ),
    );
    expect(wrongFacts, "a wrong fact the check didn't ask about").toEqual([]);
    expect(dropped, "a value that stood clean came in doubt with a later look").toEqual([]);
    // Each kind by itself, and all of them said, whichever fails.
    const failed = (Object.keys(KINDS) as Kind[]).flatMap((kind) => {
      const own = results.filter((one) => one.kind === kind);
      if (gatePassed(own)) return [];
      const all = own.flatMap(({ fields }) => Object.values(fields));
      const wrong = all.filter(({ verdict, unsure }) => verdict === "wrong" && !unsure).length;
      const changed = all.filter(({ verdict }) => verdict === "changed").length;
      return [
        wrong
          ? `${KINDS[kind]}: ${wrong} wrong values the scan didn't mark, ${changed} changed`
          : `${KINDS[kind]}: not yet passed, ${changed} changed fields need your look (pnpm scan:replay --show)`,
      ];
    });
    expect(failed).toEqual([]);
  });
});
