import type {
  Gathered,
  KnowsWord,
  Numbered,
  Reading,
  ScanBarcode,
  ScanTarget,
  ScanText,
  Settled,
} from "@caretook/data/domain";

import {
  cutEnds,
  finalReading,
  gatheredLines,
  gatherLines,
  level,
  NOTHING_GATHERED,
  NOTHING_NUMBERED,
  rowsApart,
  settle,
  settledReading,
  withIds,
} from "@caretook/data/domain";

/** One scan so far, in memory only: what the camera saw over time, and the fields it settled on. */
export type LiveReading<Key extends string> = {
  /** Everything in view at `at` (milliseconds). */
  see(text: ScanText, at: number): void;
  /** Reads what was gathered so far and answers the settled fields: every `READ_EVERY_MS`. */
  read(target: Pick<ScanTarget<Key>, "read">, at: number): Reading<Key>;
  /** The reading to end with: what never settled is unsure. */
  final(): Reading<Key>;
  /** All the label's lines and barcodes so far. */
  text(): ScanText;
};

/** How often a scan is read: the camera says only what changed, and a steady label changes nothing. */
export const READ_EVERY_MS = 200;

/** A new scan. `knowsWord`: the target's, to tell where rows start from where the edge of view cut them. */
export function liveReading<Key extends string>(knowsWord?: KnowsWord): LiveReading<Key> {
  let gathered: Gathered = NOTHING_GATHERED;
  let numbered: Numbered = NOTHING_NUMBERED;
  let settled: Settled<Key> = {};
  const barcodes = new Map<string, ScanBarcode>();
  const text = (): ScanText => ({ lines: gatheredLines(gathered), barcodes: [...barcodes.values()] });
  return {
    see(seen, at) {
      const placed = level(seen.lines).flatMap((line) => (line.box ? [{ ...line, box: line.box }] : []));
      // Rows are followed here, not by the reader: Android's follows nothing, and one item of an iPhone's can be
      // the whole label, then its other side.
      numbered = withIds(numbered, cutEnds(placed, knowsWord).flatMap(rowsApart));
      gathered = gatherLines(gathered, numbered.lines, at);
      for (const code of seen.barcodes) barcodes.set(`${code.kind} ${code.value}`, code);
    },
    read(target, at) {
      // What is in view now counts up to this moment.
      const inView = Object.entries(gathered.now);
      if (inView.length) {
        const held = { ...gathered.tracks };
        for (const [id, said] of inView) {
          const track = held[id]!;
          const shown = (track.held[said] ?? 0) + Math.max(0, at - gathered.at);
          held[id] = { ...track, held: { ...track.held, [said]: shown } };
        }
        gathered = { ...gathered, tracks: held, at };
      }
      settled = settle(settled, target.read(text()), at);
      return settledReading(settled);
    },
    final: () => finalReading(settled),
    text,
  };
}
