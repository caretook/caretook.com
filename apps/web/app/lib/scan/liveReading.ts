import type {
  Gathered,
  Numbered,
  Reading,
  ScanBarcode,
  ScanTarget,
  ScanText,
  SeenLine,
  Settled,
} from "@caretook/data/domain";

import {
  gatheredLines,
  gatherLines,
  NOTHING_GATHERED,
  NOTHING_NUMBERED,
  settle,
  settledReading,
  withIds,
} from "@caretook/data/domain";

/** One scan so far, in memory only: what the camera saw over time, and the fields it settled on. */
export type LiveReading<Key extends string> = {
  /** Everything in view at `at` (milliseconds). */
  see(text: ScanText, at: number): void;
  /** Reads what was gathered so far and answers the settled fields: a few times a second is enough. */
  read(at: number): Reading<Key>;
  /** All the label's lines and barcodes so far. */
  text(): ScanText;
};

/** A new scan for a target. */
export function liveReading<Key extends string>(target: Pick<ScanTarget<Key>, "read">): LiveReading<Key> {
  let gathered: Gathered = NOTHING_GATHERED;
  let numbered: Numbered = NOTHING_NUMBERED;
  let settled: Settled<Key> = {};
  const barcodes = new Map<string, ScanBarcode>();
  const text = (): ScanText => ({ lines: gatheredLines(gathered), barcodes: [...barcodes.values()] });
  return {
    see(seen, at) {
      const placed = seen.lines.flatMap((line) => (line.box ? [{ ...line, box: line.box }] : []));
      let lines = placed.filter((line): line is SeenLine => line.id !== undefined);
      // Android's reader follows nothing from one moment to the next.
      if (lines.length < placed.length) {
        numbered = withIds(numbered, placed);
        lines = [...numbered.lines];
      }
      gathered = gatherLines(gathered, lines, at);
      for (const code of seen.barcodes) barcodes.set(`${code.kind} ${code.value}`, code);
    },
    read(at) {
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
    text,
  };
}
