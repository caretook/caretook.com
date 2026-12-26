import type {
  Filled,
  Gathered,
  KnowsWord,
  Numbered,
  Reading,
  ScanBarcode,
  ScanField,
  ScanLine,
  ScanTarget,
  ScanText,
  Settled,
} from "@caretook/data/domain";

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
  scanTokens,
  settle,
  settledReading,
  withIds,
} from "@caretook/data/domain";
import { oneRecord } from "./oneRecord";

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
/** Views that must have read a kept word ("ER") for it to stand with no "?". */
const KEPT_AFTER = 2;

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
  /** What came into view since the last read; what is in view still, when nothing did. */
  let views: (readonly ScanLine[])[] = [];
  let seenSince = false;
  /** By a field that `keeps` words: each value with them that a view read whole by itself, and in how many views. */
  const kept: Partial<Record<Key, Record<string, number>>> = {};
  /** By such a word: the views it stood in. */
  const inViews: Record<string, number> = {};
  /** The last view read by itself: a label held still says the same rows view after view, and is read once. */
  let alone: { rows: string; reading: Reading<Key> } | null = null;
  const readAlone = (target: LiveTarget<Key>, lines: readonly ScanLine[]): Reading<Key> => {
    const rows = lines.map(({ text: row, edge }) => `${edge ?? ""} ${row}`).join("\n");
    if (rows !== alone?.rows) alone = { rows, reading: target.read({ lines, barcodes: [] }) };
    return alone.reading;
  };
  const record = oneRecord<Key>();
  /** By a field with `views`: how many views read each value by themselves. */
  const byView: Partial<Record<Key, Record<string, number>>> = {};
  const wordsOf = (value: string) => scanTokens(value).join(" ");
  const countViews = (fields: readonly ScanField<Key>[], { values }: Reading<Key>) => {
    for (const { key, views: needs } of fields) {
      if (!needs || values[key] === undefined) continue;
      const said = (byView[key] ??= {});
      const value = wordsOf(values[key]);
      said[value] = (said[value] ?? 0) + 1;
    }
  };
  /** The filled fields, with a "?" on what too few views read (`ScanField.views`) and on what may be another record's. */
  const asked = (fields: readonly ScanField<Key>[]): Reading<Key> => {
    const reading = record.ask(filledReading(filled));
    const few = fields.flatMap(({ key, views: needs }) => {
      const value = reading.values[key];
      if (!needs || value === undefined) return [];
      const said = byView[key] ?? {};
      const times = said[wordsOf(value)] ?? 0;
      const all = Object.values(said).reduce((sum, n) => sum + n, 0);
      return (needs === "once" ? times >= 1 : times >= 2 && times * 2 >= all) ? [] : [key];
    });
    return few.length ? { ...reading, doubt: [...new Set([...(reading.doubt ?? []), ...few])] } : reading;
  };
  let lookedFor: readonly ScanField<Key>[] = [];
  /** The rows a field's value was read off the edge of view from. */
  const cutRows: Partial<Record<Key, ReadonlySet<string>>> = {};
  /**
   * The reading with the words a longer look at a cut row lost: a bottle's "ER" was read whole in six views, and
   * the row without it, seen longer, won. Read in one view alone, or beside another such value, it is in doubt.
   */
  const withKept = (target: LiveTarget<Key>, read: Reading<Key>): Reading<Key> => {
    let whole = read;
    for (const { key, keeps } of target.fields ?? []) {
      if (!keeps) continue;
      const seen = (kept[key] ??= {});
      const stands = read.values[key];
      for (const lines of views)
        for (const word of new Set(lines.flatMap(({ text: row }) => keeps.words(row))))
          inViews[word] = (inViews[word] ?? 0) + 1;
      // A value with such a word already loses none, and is asked about where one view alone said it. A barcode's
      // stands in no view, and is sure.
      const has = stands === undefined ? [] : keeps.words(stands);
      if (has.length) {
        if (has.some((word) => inViews[word]! < KEPT_AFTER))
          whole = { ...whole, doubt: [...new Set([...(whole.doubt ?? []), key])] };
        continue;
      }
      for (const lines of views) {
        if (!lines.some(({ text: row }) => keeps.words(row).length)) continue;
        const { values, doubt } = readAlone(target, lines);
        const value = doubt?.includes(key) ? undefined : values[key];
        if (value !== undefined) seen[value] = (seen[value] ?? 0) + 1;
      }
      const more = Object.entries(seen)
        .filter(([value]) => stands !== undefined && keeps.more(stands, value))
        .sort(([, a], [, b]) => b - a);
      if (!more.length) continue;
      const [value, times] = more[0]!;
      const asked = more.length > 1 || times < KEPT_AFTER;
      const doubt = [...new Set([...(whole.doubt ?? []), ...(asked ? [key] : [])])];
      whole = { ...whole, values: { ...whole.values, [key]: value }, ...(doubt.length && { doubt }) };
    }
    return whole;
  };
  /**
   * Ends the doubt on a value read off the edge of view once the same row stands clear of it, though the rest of
   * the value (its unit, on the row under it) has left the view and no reading says it again.
   */
  const clearOfEdge = (lines: readonly ScanLine[], read: Reading<Key>) => {
    for (const key of Object.keys(filled) as Key[]) {
      const field = filled[key]!;
      if (read.edge?.includes(key)) {
        const number = /\d[\d.,]*/.exec(field.value)?.[0];
        const rows = lines.filter(
          ({ edge, text: row }) => edge && number && row.split(/\s+/).includes(number),
        );
        cutRows[key] = new Set([...(cutRows[key] ?? []), ...rows.map(({ text: row }) => row)]);
      } else if (field.edge && lines.some(({ edge, text: row }) => !edge && cutRows[key]?.has(row))) {
        const { edge: _, ...whole } = field;
        filled = { ...filled, [key]: whole };
      }
    }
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
      gathered = gatherLines(gathered, numbered.lines, at);
      if (fillFirst) {
        views = seenSince ? [...views, numbered.lines] : [numbered.lines];
        seenSince = true;
      }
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
      const all = text();
      const read = fillFirst ? withKept(target, target.read(all)) : target.read(all);
      views = views.slice(-1);
      seenSince = false;
      if (fillFirst) {
        const fields = target.fields ?? [];
        const marks = fields.filter((field) => field.marks || field.tells).map(({ key }) => key);
        filled = fill(filled, read, marks);
        clearOfEdge(all.lines, read);
        const inViewNow = views.at(-1) ?? [];
        record.follow(fields, inViewNow, filledReading(filled), at, () => readAlone(target, inViewNow));
        if (inViewNow.length && fields.some(({ views: needs }) => needs))
          countViews(fields, readAlone(target, inViewNow));
        lookedFor = fields;
        const reading = asked(fields);
        return read.absent ? { ...reading, absent: read.absent } : reading;
      }
      settled = settle(settled, read, at);
      return settledReading(settled);
    },
    final: () => (fillFirst ? asked(lookedFor) : finalReading(settled)),
    text,
  };
}
