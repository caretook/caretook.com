import type {
  Filled,
  Gathered,
  KnowsWord,
  Numbered,
  Reading,
  ScanField,
  ScanLine,
  ScanTarget,
  ScanText,
  Settled,
  TurnHandover,
  TurnState,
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
  NOT_TURNED,
  rowsApart,
  scanTokens,
  scanWords,
  settle,
  settledReading,
  turnAgain,
  turnReading,
  turnStep,
  withIds,
} from "@caretook/data/domain";
import { mayBeOne, oneRecord } from "./oneRecord";

/** What a scan reads with: `fields` says which of them tell one record from another. */
type LiveTarget<Key extends string> = Pick<ScanTarget<Key>, "read"> &
  Partial<Pick<ScanTarget<Key>, "fields" | "turn">>;

/** How far a target's one turn is (`turnStep`), and what it has beside its reading. */
export type LiveTurn<Key extends string> = Pick<TurnState<Key>, "phase" | "why"> &
  TurnHandover<Key> & {
    /** The vital values that were sure as the person went on scanning, and are still. */
    stands: readonly Key[];
  };

/** One scan so far, in memory only: what the camera saw over time, and the fields it settled on. */
export type LiveReading<Key extends string> = {
  /** Everything in view at `at` (milliseconds). */
  see(text: ScanText, at: number): void;
  /** Reads what was gathered so far and answers the settled fields: every `READ_EVERY_MS`. */
  /**
   * `known`: it is known for a label. Until it is, a target's one turn counts its looks and runs no clock, but for
   * `CLOCK_BY_MS` at most where anything of a label was read.
   */
  read(target: LiveTarget<Key>, at: number, known?: boolean): Reading<Key>;
  /** The reading to end with: what never settled is unsure. */
  final(): Reading<Key>;
  /** All the label's lines so far. */
  text(): ScanText;
  /** Where the target's turn is; null for a target with none, or before the first read. Once it decided nothing seen or read changes anything. */
  turn(): LiveTurn<Key> | null;
  /** "Keep scanning": another turn, with all that was read kept. Nothing for a target with no turn. */
  goOn(): void;
  /** The last views, for another reader to go on with (`earlier`). */
  recent(): readonly ScanText[];
};

/** How often a scan is read: the camera says only what changed, and a steady label changes nothing. */
export const READ_EVERY_MS = 200;
/** The clock of a turn waits this long from the first words, at most, for the thing to be known for a label. */
const CLOCK_BY_MS = 2000;
/** The most views looked at in one reading: with no reading for a while (a device in view) they would pile up. */
const MOST_VIEWS = 6;
/** So many of the last views go on to a reader that takes over: a front shown before its panel names the food. */
const RECENT_VIEWS = 12;
/** Looks that must have shown a kept word ("ER") for it to stand with no "?": a view held for two readings is two. */
const KEPT_AFTER = 2;

/**
 * A new scan. `knowsWord`: the target's, to tell where rows start from where the edge of view cut them.
 * `fillFirst`: what is read fills at once and stays (`FILL_FIRST`); `false` is the careful way, a field ticked
 * only after like readings and left empty when unsure. `earlier`: views another reader had of the same thing, which
 * its turn counts first.
 */
export function liveReading<Key extends string>(
  knowsWord?: KnowsWord,
  fillFirst: boolean = FILL_FIRST,
  earlier: readonly ScanText[] = [],
): LiveReading<Key> {
  let gathered: Gathered = NOTHING_GATHERED;
  let numbered: Numbered = NOTHING_NUMBERED;
  let settled: Settled<Key> = {};
  let filled: Filled<Key> = {};
  /** What came into view since the last read; what is in view still, when nothing did. */
  let views: (readonly ScanLine[])[] = [];
  let seenSince = false;
  /** By a field that `keeps` words: each value with them that a view read whole by itself, and in how many looks. */
  const kept: Partial<Record<Key, Record<string, number>>> = {};
  /** By such a word: the looks it stood in. */
  const inViews: Record<string, number> = {};
  /** The last view read by itself: a label held still says the same rows view after view, and is read once. */
  let alone: { rows: string; reading: Reading<Key> } | null = null;
  const readAlone = (target: LiveTarget<Key>, lines: readonly ScanLine[]): Reading<Key> => {
    const rows = lines.map(({ text: row, edge }) => `${edge ?? ""} ${row}`).join("\n");
    if (rows !== alone?.rows) alone = { rows, reading: target.read({ lines, barcodes: [] }) };
    return alone.reading;
  };
  const record = oneRecord<Key>();
  /** By a field with `views`: how many readings of the view alone said each value. */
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
    const reading = record.ask(withKept(fields, filledReading(filled)));
    const few = fields.flatMap(({ key, views: needs }) => {
      const value = reading.values[key];
      if (!needs || value === undefined) return [];
      const said = byView[key] ?? {};
      const times = said[wordsOf(value)] ?? 0;
      const all = Object.values(said).reduce((sum, n) => sum + n, 0);
      return (needs === "once" ? times >= 1 : times >= 2 && times * 2 >= all) ? [] : [key];
    });
    few.push(...leftBehind(fields, reading));
    few.push(...(asks ?? []).filter((key) => reading.values[key] !== undefined));
    return few.length ? { ...reading, doubt: [...new Set([...(reading.doubt ?? []), ...few])] } : reading;
  };
  /** What one view read together: a value of the first field that `marks` a record (a name), and of the next. */
  const together: [first: string, next: string][] = [];
  const marksOf = (fields: readonly ScanField<Key>[]) =>
    fields.flatMap(({ key, marks }) => (marks ? [key] : [])) as [Key?, Key?];
  const countTogether = (fields: readonly ScanField<Key>[], { values }: Reading<Key>) => {
    const [first, next] = marksOf(fields).map((key) => key && values[key]);
    if (first && next && !together.some(([a, b]) => a === first && b === next)) together.push([first, next]);
    if (first) names.add(first);
  };
  /** The first field's values some view read. */
  const names = new Set<string>();
  /** The strength, where views read it beside another name only: the name changed since, and it may be the last one's. */
  const leftBehind = (fields: readonly ScanField<Key>[], { values }: Reading<Key>): Key[] => {
    const [first, next] = marksOf(fields);
    const [name, strength] = [first && values[first], next && values[next]];
    if (!next || !name || !strength || !names.has(name)) return [];
    const beside = together.filter(([, one]) => one === strength);
    return beside.length && !beside.some(([one]) => mayBeOne(one, name)) ? [next] : [];
  };
  let lookedFor: readonly ScanField<Key>[] = [];
  /** What the last reading of all the rows asks about, whatever stood clean before (`Reading.asks`). */
  let asks: Reading<Key>["asks"];
  /** The rows a field's value was read off the edge of view from. */
  const cutRows: Partial<Record<Key, ReadonlySet<string>>> = {};
  /** Counts the words a field `keeps` in what came into view, and the values with them it reads whole. */
  const countKept = (target: LiveTarget<Key>) => {
    for (const { key, keeps } of target.fields ?? []) {
      if (!keeps) continue;
      const seen = (kept[key] ??= {});
      for (const lines of views) {
        const said = new Set(lines.flatMap(({ text: row }) => keeps.words(row)));
        for (const word of said) inViews[word] = (inViews[word] ?? 0) + 1;
        // A value that has such a word already loses none: nothing is read again for it.
        if (!said.size || keeps.words(filled[key]?.value ?? "").length) continue;
        const { values, doubt } = readAlone(target, lines);
        const value = doubt?.includes(key) ? undefined : values[key];
        if (value !== undefined) seen[value] = (seen[value] ?? 0) + 1;
      }
    }
  };
  /**
   * The filled fields with the words a longer look at a cut row lost: a bottle's "ER" was read whole in six looks,
   * and the row without it, seen longer, won. Laid over what is filled, so no count of the shorter one hides it.
   * Seen once, or beside another such value, it is in doubt.
   */
  const withKept = (fields: readonly ScanField<Key>[], read: Reading<Key>): Reading<Key> => {
    let whole = read;
    for (const { key, keeps } of fields) {
      const stands = read.values[key];
      if (!keeps || stands === undefined) continue;
      const more = Object.entries<number>(kept[key] ?? {})
        .filter(([value]) => keeps.more(stands, value))
        .sort(([, a], [, b]) => b - a);
      const value = more[0]?.[0] ?? stands;
      if (more.length < 2 && !keeps.words(value).some((word) => inViews[word]! < KEPT_AFTER)) {
        if (more.length) whole = { ...whole, values: { ...whole.values, [key]: value } };
        continue;
      }
      whole = {
        ...whole,
        values: { ...whole.values, [key]: value },
        doubt: [...new Set([...(whole.doubt ?? []), key])],
      };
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
  // A target with a turn: each view with other rows than the one before is one look, however long it is held.
  let turned: TurnState<Key> = NOT_TURNED;
  let looks: ScanText[] = [];
  let before = earlier;
  let recent: readonly ScanText[] = earlier;
  let lastLook = "";
  let turnOf: LiveTarget<Key>["turn"];
  /** What the gathered rows say of what the turn doesn't count: the directions, the type, the name as read. */
  let beneath: Reading<Key> = { values: {}, unsure: [] };
  /** The same by a look alone, the longest said: a turn over at once has gathered too little to say it. */
  const aloneSaid: Partial<Record<Key, string>> = {};
  const nextLook = (lines: readonly ScanLine[]) => {
    const rows = lines
      .map((line) => line.text)
      .sort()
      .join("\n");
    if (rows === lastLook) return;
    lastLook = rows;
    if (!lines.length) return;
    const look = { lines, barcodes: [] };
    looks = [...looks, look].slice(-MOST_VIEWS);
    recent = [...recent, look].slice(-RECENT_VIEWS);
  };
  let wordsSince: number | null = null;
  const countLooks = (target: LiveTarget<Key>, at: number, known: boolean) => {
    const spec = target.turn;
    if (!spec) return;
    turnOf = spec;
    const inView = scanWords({ lines: views.at(-1) ?? [] }).length;
    if (inView) wordsSince ??= at;
    // With nothing of a label on it, it is some other thing's page: that never ends a label's scan.
    const waited =
      wordsSince !== null && at - wordsSince >= CLOCK_BY_MS && Object.keys(beneath.values).length > 0;
    const words = known || waited ? inView : 0;
    const blank = !inView;
    const all = [...before, ...looks];
    before = [];
    for (const text of all) {
      const reading = readAlone(target, text.lines);
      for (const [key, value] of Object.entries<string | undefined>(reading.values) as [Key, string][])
        if (value.length > (aloneSaid[key]?.length ?? 0)) aloneSaid[key] = value;
      turned = turnStep(spec, turned, { at, words, blank, look: spec.look(text, reading) });
    }
    if (!all.length) turned = turnStep(spec, turned, { at, words, blank });
    looks = [];
  };
  /** The turn's reading, with what it doesn't count laid in from the rows gathered. */
  const turnSays = (spec: NonNullable<LiveTarget<Key>["turn"]>): Reading<Key> => {
    const { reading } = turnReading(spec, turned);
    const counted: readonly Key[] = [...spec.vital, ...spec.links, ...spec.filled];
    const rest = lookedFor
      .map(({ key }) => key)
      .filter((key) => !counted.includes(key) && (beneath.values[key] ?? aloneSaid[key]) !== undefined);
    const values = { ...reading.values };
    for (const key of rest) values[key] = beneath.values[key] ?? aloneSaid[key];
    const doubt = [
      ...(reading.doubt ?? []),
      ...rest.filter((key) => beneath.values[key] === undefined || beneath.doubt?.includes(key)),
    ];
    return { ...reading, values, ...(doubt.length && { doubt }) };
  };
  const text = (): ScanText => ({
    lines: gatheredLines(gathered, fillFirst),
    barcodes: [],
  });
  return {
    see(seen, at) {
      if (turned.phase === "decided") return;
      const placed = level(seen.lines).flatMap((line) => (line.box ? [{ ...line, box: line.box }] : []));
      // Rows are followed here, not by the reader: Android's follows nothing, and one item of an iPhone's can be
      // the whole label, then its other side.
      // The cut ends are told when filling first too: there they hold nothing back, and only mark a row's `edge`.
      numbered = withIds(numbered, cutEnds(placed, knowsWord).flatMap(rowsApart));
      gathered = gatherLines(gathered, numbered.lines, at);
      if (fillFirst) {
        views = seenSince ? [...views, numbered.lines].slice(-MOST_VIEWS) : [numbered.lines];
        seenSince = true;
        nextLook(numbered.lines);
      }
    },
    read(target, at, known = true) {
      if (target.turn && turned.phase === "decided") return turnSays(target.turn);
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
      const read = target.read(all);
      if (fillFirst) countKept(target);
      views = views.slice(-1);
      seenSince = false;
      if (fillFirst) {
        const fields = target.fields ?? [];
        const marks = fields.filter((field) => field.marks || field.tells).map(({ key }) => key);
        filled = fill(filled, read, marks);
        asks = read.asks;
        clearOfEdge(all.lines, read);
        const inViewNow = views.at(-1) ?? [];
        record.follow(fields, inViewNow, withKept(fields, filledReading(filled)), at, () =>
          readAlone(target, inViewNow),
        );
        if (inViewNow.length && fields.some(({ views: needs }) => needs)) {
          const alone = readAlone(target, inViewNow);
          countViews(fields, alone);
          countTogether(fields, alone);
        }
        lookedFor = fields;
        const reading = asked(fields);
        if (target.turn) {
          beneath = reading;
          countLooks(target, at, known);
          return turnSays(target.turn);
        }
        return read.absent ? { ...reading, absent: read.absent } : reading;
      }
      settled = settle(settled, read, at);
      return settledReading(settled);
    },
    final: () => (turnOf ? turnSays(turnOf) : fillFirst ? asked(lookedFor) : finalReading(settled)),
    text,
    recent: () => recent,
    turn: () => {
      if (!turnOf) return null;
      const {
        reading,
        others,
        from,
        othersFrom,
        ingredients,
        lineReads,
        panel,
        nameless,
        photo,
        facts,
        frontUnread,
        asksFront,
        frontFrom,
        food,
      } = turnReading(turnOf, turned);
      const { phase, why } = turned;
      return {
        phase,
        ...(why && { why }),
        others,
        from,
        othersFrom,
        ...(ingredients && { ingredients }),
        ...(lineReads && { lineReads }),
        ...(panel && { panel }),
        ...(nameless && { nameless }),
        ...(photo && { photo }),
        ...(facts && { facts }),
        ...(frontUnread && { frontUnread }),
        ...(asksFront && { asksFront }),
        ...(frontFrom !== undefined && { frontFrom }),
        ...(food && { food }),
        stands: turnOf.vital.filter((key) => turned.past?.stood[key] && !reading.doubt?.includes(key)),
      };
    },
    goOn: () => {
      if (!turnOf) return;
      turned = turnAgain(turnOf, turned);
      // The view last counted stays that: a bottle nobody moved is no second look at it, and makes nothing sure.
      looks = [];
    },
  };
}
