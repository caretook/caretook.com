import type {
  Filled,
  Gathered,
  KnowsWord,
  Numbered,
  Reading,
  ScanBarcode,
  ScanLine,
  ScanTarget,
  ScanText,
  Settled,
} from "@caretook/data/domain";

import type { Records } from "./twoRecords";

import {
  cutEnds,
  fill,
  FILL_FIRST,
  filledReading,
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
import { seeRecords, twoRecords } from "./twoRecords";

/** What a scan reads with: `fields` says which of them tell one record from another. */
type LiveTarget<Key extends string> = Pick<ScanTarget<Key>, "read"> &
  Partial<Pick<ScanTarget<Key>, "fields">>;

/** One scan so far, in memory only: what the camera saw over time, and the fields it settled on. */
export type LiveReading<Key extends string> = {
  /** Everything in view at `at` (milliseconds). */
  see(text: ScanText, at: number): void;
  /** Reads what was gathered so far and answers the settled fields: every `READ_EVERY_MS`. */
  read(target: LiveTarget<Key>, at: number): Reading<Key>;
  /** The reading to end with: what never settled is unsure. */
  final(): Reading<Key>;
  /** All the label's lines and barcodes so far. */
  text(): ScanText;
};

/** How often a scan is read: the camera says only what changed, and a steady label changes nothing. */
export const READ_EVERY_MS = 200;

/**
 * A new scan. `knowsWord`: the target's, to tell where rows start from where the edge of view cut them.
 * `fillFirst`: what is read fills at once and stays (`FILL_FIRST`); `false` is the careful way, a field ticked
 * only after like readings and left empty when unsure.
 */
export function liveReading<Key extends string>(
  knowsWord?: KnowsWord,
  fillFirst: boolean = FILL_FIRST,
): LiveReading<Key> {
  let gathered: Gathered = NOTHING_GATHERED;
  let numbered: Numbered = NOTHING_NUMBERED;
  let settled: Settled<Key> = {};
  let filled: Filled<Key> = {};
  // What is in view now, apart from all gathered: whether it is another record than the one being read.
  let view: readonly ScanLine[] = [];
  let alone: Reading<Key> | null = null;
  let records: Records<Key> = {};
  /** The filled fields, those that tell a record in doubt when they are two records' (`twoRecords`). */
  const filledNow = (): Reading<Key> => {
    const reading = filledReading(filled);
    const two = twoRecords(records, reading);
    return two.length ? { ...reading, doubt: [...new Set([...(reading.doubt ?? []), ...two])] } : reading;
  };
  const barcodes = new Map<string, ScanBarcode>();
  const text = (): ScanText => ({
    lines: gatheredLines(gathered, fillFirst),
    barcodes: [...barcodes.values()],
  });
  return {
    see(seen, at) {
      const placed = level(seen.lines).flatMap((line) => (line.box ? [{ ...line, box: line.box }] : []));
      // Rows are followed here, not by the reader: Android's follows nothing, and one item of an iPhone's can be
      // the whole label, then its other side.
      // The cut ends are told when filling first too: there they hold nothing back, and only mark a row's `edge`.
      numbered = withIds(numbered, cutEnds(placed, knowsWord).flatMap(rowsApart));
      view = numbered.lines;
      alone = null;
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
      const read = target.read(text());
      if (fillFirst) {
        const fields = target.fields ?? [];
        const marks = fields.filter((field) => field.marks || field.tells).map(({ key }) => key);
        filled = fill(filled, read, marks);
        if (view.length)
          records = seeRecords(records, fields, (alone ??= target.read({ lines: view, barcodes: [] })));
        const reading = filledNow();
        return read.absent ? { ...reading, absent: read.absent } : reading;
      }
      settled = settle(settled, read, at);
      return settledReading(settled);
    },
    final: () => (fillFirst ? filledNow() : finalReading(settled)),
    text,
  };
}
