import type { ScanTarget } from "@caretook/data/domain";
import type { RecordedPhoto, RecordedRun, ScanRecording } from "./recording";
import type { TargetAt } from "./replay";
import type { PhotoUse } from "./scanSaw";

import { liveReading } from "./liveReading";
import { forOne } from "./readStill";
import { codeIn } from "./recording";
import { atTime, isKnown, momentsOf, said } from "./replay";

// A recording with photos, or of a food, run again to its check: the live views, then its photos as the scan joins
// them, and each fact the check would open with held against what the person left there. Pure, as replay.ts is.

/**
 * `found`: it reads what the person left standing. `missed`: the package says it, and nothing was read. `wrong`:
 * something else was read, or something the package doesn't say. `look`: they said only that it was read wrong, and
 * it reads otherwise now: nobody has said yet whether that is right.
 */
export type FactVerdict = "found" | "missed" | "wrong" | "look";
/** `asked`: the check would ask about it. */
export type Fact = { verdict: FactVerdict; asked: boolean };
export type FactsReplayed = { facts: Record<string, Fact>; values: Record<string, string | undefined> };

/** What a check opens with. */
type Checked = { values: Partial<Record<string, string>>; unsure: readonly string[] };
type Target = ScanTarget<string, unknown>;

/** A check's values as the recording has them: as it opened, each correction laid in. */
function checkOf({ events = [] }: ScanRecording) {
  const from = events.map(({ what }) => what).lastIndexOf("check");
  const opened = events[from]?.values as Record<string, string> | undefined;
  if (!opened) return null;
  const left = { ...opened };
  const corrected = new Set<string>();
  const after = events.slice(from + 1);
  for (const { what, field, after: value } of after)
    if (what === "corrected") {
      left[String(field)] = String(value);
      corrected.add(String(field));
    }
  return { left, corrected };
}

/** Whether a printed label's code says what is right. A photo that ended the scan left it in the views before. */
function isPrinted(recording: ScanRecording) {
  const { runs, last } = liveRuns(recording);
  return !!recording.code || !!runs[last]?.frames.some(({ text }) => codeIn(text));
}

/** Whether a recording can be played to its check: one opened then, whose values say what is right. */
export const hasFacts = (recording: ScanRecording) =>
  !isPrinted(recording) &&
  (recording.of === "nutritionLabel" || !!recording.photos?.length) &&
  checkOf(recording) !== null;

/**
 * Plays a recording to its check. `rowOf`: what the check makes of a draft. `stateKey`: the key the person's marks
 * have for a fact of the check, where it is another; null for one they could not mark. `skips`: facts no package says.
 * `photoTarget`: what its photos are read with, by the events' clock; left out, what the live views ended with.
 */
export function replayFacts(
  recording: ScanRecording,
  target: TargetAt<Target>,
  {
    rowOf,
    stateKey = (key) => key,
    skips = [],
    photoTarget,
  }: {
    rowOf: (draft: unknown) => Checked;
    stateKey?: (key: string) => string | null;
    skips?: readonly string[];
    photoTarget?: TargetAt<Target>;
  },
): FactsReplayed {
  const draft = draftOf(recording, atTime(target), photoTarget && atTime(photoTarget));
  const now: Checked = draft === null ? { values: {}, unsure: [] } : rowOf(draft);
  const { left, corrected } = checkOf(recording)!;
  const facts: Record<string, Fact> = {};
  for (const key of new Set([...Object.keys(left), ...Object.keys(now.values)])) {
    if (skips.includes(key)) continue;
    const is = left[key] ?? "";
    const reads = now.values[key] ?? "";
    const marked = recording.states?.[stateKey(key) ?? ""];
    const verdict = corrected.has(key)
      ? against(is, reads)
      : marked === "wrong"
        ? reads === is
          ? "wrong"
          : reads
            ? "look"
            : "missed"
        : marked === "missing"
          ? reads
            ? "look"
            : "missed"
          : against(is, reads);
    if (verdict) facts[key] = { verdict, asked: now.unsure.includes(key) };
  }
  // One they said the package has, which neither reading shows.
  for (const [key, state] of Object.entries(recording.states ?? {}))
    if (state === "missing" && !Object.keys(facts).some((one) => stateKey(one) === key))
      facts[key] = { verdict: "missed", asked: now.unsure.includes(key) };
  return { facts, values: now.values };
}

/** A fact against what stands for it; null where the package says nothing of it and nothing was read. */
const against = (is: string, reads: string): FactVerdict | null =>
  !is && !reads ? null : !reads ? "missed" : said(is) === said(reads) ? "found" : "wrong";

/** A recording's runs, the oldest first, and which of them is the last the camera saw (-1, none). */
export function liveRuns(recording: ScanRecording) {
  const runs: RecordedRun[] = [...(recording.before ?? []), recording];
  // A photo that ends a scan is a run of its own, with the live views laid aside before it.
  return { runs, last: runs.map(({ frames }) => frames.length > 0).lastIndexOf(true) };
}

/**
 * What the scan made of its nth photo, and when it was read for that. A recording from before it said so: one picked
 * from the phone's library stood alone, any other was joined.
 */
function useOf({ events = [] }: ScanRecording, { at, live, taken }: RecordedPhoto, n: number) {
  const use = events.filter((one) => one.what === "use" && one.n === n).at(-1);
  return { as: (use?.as as PhotoUse) ?? (live || taken ? "joined" : "alone"), readAt: use?.at ?? at };
}

/** The draft the scan would hand its check; null where nothing was read at all. */
function draftOf(
  recording: ScanRecording,
  targetAt: (at: number) => Target,
  photoTargetAt?: (at: number) => Target,
): unknown {
  const { runs, last } = liveRuns(recording);
  const run = runs[last];
  const target = targetAt(Number.MAX_SAFE_INTEGER);
  // Those from before this scan started from nothing are another's. It is let go of again at Done: no start.
  const began = run?.framesFrom ?? Infinity;
  const since =
    (recording.events ?? [])
      .filter(({ at, what, last: goesOn }) => what === "fresh" && !goesOn && at <= began)
      .at(-1)?.at ?? 0;
  const used = (recording.photos ?? []).flatMap((photo, i) => {
    const { at, text } = photo;
    const { as, readAt } = useOf(recording, photo, i + 1);
    if (at < since || !text?.lines.length || as === "refused") return [];
    const own = photoTargetAt?.(readAt) ?? target;
    const seen = forOne({ target: own } as Parameters<typeof forOne>[0], { text, photo: true });
    const draft = own.toDraft(own.read(seen), seen);
    return [{ at, as, draft, panel: !!(draft as { panel?: unknown }).panel }];
  });
  // One that stood alone is in the place of all there was before it, the live views too.
  const alone = used.map(({ as }) => as).lastIndexOf("alone");
  const photos = used.slice(Math.max(alone, 0));
  const dropsLive = alone >= 0 && used[alone]!.at >= (run?.framesFrom ?? 0);
  // As the scan keeps them: one photo of each side, the last of it, and the panel's joined last.
  const [front, panel] = [
    photos.filter((one) => !one.panel).at(-1),
    photos.filter((one) => one.panel).at(-1),
  ];
  const join = (had: unknown, one?: { draft: unknown }) =>
    !one ? had : had === null ? one.draft : (target.join?.(had, one.draft) ?? one.draft);
  return join(
    join(run && !dropsLive ? liveDraft(runs, last, recording, targetAt, !!front) : null, front),
    panel,
  );
}

function liveDraft(
  runs: readonly RecordedRun[],
  index: number,
  { mode }: Pick<ScanRecording, "mode">,
  targetAt: (at: number) => Target,
  hasFront: boolean,
): unknown {
  const run = runs[index]!;
  const first = targetAt(0);
  const prior = liveReading<string>(first.knowsWord);
  if (run.goesOn) for (const { at, text } of runs[index - 1]?.frames ?? []) prior.see(text, at);
  const live = liveReading<string>(first.knowsWord, undefined, prior.recent());
  let read = false;
  for (const { at, frame, on } of momentsOf(run)) {
    if (frame) live.see(frame.text, at);
    else if (on) live.goOn();
    else {
      live.read(targetAt(at), at, isKnown({ ...run, mode }, at));
      read = true;
    }
  }
  if (!read) return null;
  const target = targetAt(Number.MAX_SAFE_INTEGER);
  const turned = live.turn() ?? undefined;
  const final = live.final();
  // The front was photographed, and the camera never read it: what it has for a name is a word beside the panel.
  const stray = hasFront && turned?.frontUnread ? target.turn?.vital[0] : undefined;
  const values = Object.fromEntries(Object.entries(final.values).filter(([key]) => key !== stray));
  return target.toDraft({ ...final, values }, live.text(), turned);
}

/** One recording's facts, by its file name. */
export type FactsResult = FactsReplayed & { name: string; kind: string; photos: number };
/** A run's verdicts as they are kept to compare with a later one: never a value. */
export type SavedFacts = Record<string, Record<string, Fact>>;
export const savedFacts = (results: readonly FactsResult[]): SavedFacts =>
  Object.fromEntries(results.map(({ name, facts }) => [name, facts]));

const counted = (facts: readonly Fact[]) => {
  const count = (verdict: FactVerdict) => facts.filter((one) => one.verdict === verdict).length;
  const asked = facts.filter(({ verdict, asked }) => verdict === "wrong" && asked).length;
  return `found ${count("found")} of ${facts.length}, missed ${count("missed")}, WRONG ${count("wrong")} (${asked} of them asked about), to look at ${count("look")}`;
};

/** The counts of each recording and in all, and each fact not found by its name. Values only when `show`. */
export function factsReport(
  results: readonly FactsResult[],
  { show = false, against: earlier }: { show?: boolean; against?: SavedFacts } = {},
): string {
  const lines = results.flatMap(({ name, kind, photos, facts, values }) => [
    `${name}: ${kind}, ${photos} photo${photos === 1 ? "" : "s"}: ${counted(Object.values(facts))}`,
    ...Object.entries(facts).flatMap(([key, { verdict, asked }]) =>
      verdict === "found" && !show
        ? []
        : [
            `  ${key}: ${verdict}${asked ? ", asked" : ""}${show ? ` = ${JSON.stringify(values[key] ?? null)}` : ""}`,
          ],
    ),
  ]);
  lines.push(`in all (${results.length}): ${counted(results.flatMap(({ facts }) => Object.values(facts)))}`);
  const shared = results.filter(({ name }) => earlier?.[name]);
  if (shared.length) {
    lines.push(
      `the same ${shared.length} in the earlier run: ${counted(shared.flatMap(({ name }) => Object.values(earlier![name]!)))}`,
    );
    for (const { name, facts } of shared)
      for (const key of new Set([...Object.keys(facts), ...Object.keys(earlier![name]!)])) {
        const [was, is] = [earlier![name]![key]?.verdict ?? "-", facts[key]?.verdict ?? "-"];
        if (was !== is) lines.push(`${name}: ${key} ${was} -> ${is}`);
      }
  }
  return lines.join("\n");
}
