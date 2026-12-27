import type { CutEnds, ScanLine } from "./scanText";

import { lettersApart } from "./gatherLines";
import { isNumber, isUnit } from "./scanText";

// Directions put together from every look of a live scan, by votes. A turned bottle shows each of their rows in
// pieces ("GIVE 2 PUFFS INTO", "FS INTO EACH NOSTRIL"), some misread; each piece votes for the words it holds, where
// they stand in the row, so what most looks say stands, whichever came first or stood longest. Pure.

/** What a row of a look is to directions. */
export type RowKind = "start" | "more" | "skip" | "stop";
export type RowRules = {
  /** `start`: directions can begin on it. `more`: it can go on them. `skip`: no plain words. `stop`: another field's. */
  kindOf(text: string): RowKind;
  isPlain(word: string): boolean;
  needsMore(text: string): boolean;
  /** Whether a word says how many, how often or when: without it, or with it, they are another dose. */
  isDose(word: string): boolean;
  /** How much, or how often: what a sticker's "TAKE WITH FOOD" lacks. */
  saysDose(text: string): boolean;
};
/**
 * The directions' rows, top to bottom, and whether the looks disagree on a word that makes them another dose. Null
 * where no look shows any. `open`: no look showed anything under the last of them, so more may stand there.
 */
export type VotedRows = { lines: readonly ScanLine[]; split: boolean; open: boolean } | null;

/**
 * `weight`: a word at an end of its piece may be cut or misread there, so it says less than one with words on both
 * sides of it. `mid`: how near the middle of what was in view the word stood, 0 (at its side) to 1. */
type Word = { raw: string; said: string; mid: number; weight: number };
type Piece = {
  text: string;
  words: Word[];
  votes: number;
  kind: RowKind;
  height: number;
};
/** `votes`: the looks that said it. `weight`: what they count for. `inner`: those that said it between other words, `last` as a row's last. */
type Tally = { votes: number; weight: number; inner: number; last: number; mid: number; raw: string };
type Place = Map<string, Tally>;
type Weighed = Pick<Tally, "votes" | "weight">;
/** `extra`: by the place before them, words some looks said where the row has no place for them. */
type Row = { places: Place[]; pieces: Set<Piece>; height: number; extra: Map<Place, Map<string, Weighed>> };

/** What a word at a piece's end counts for: the edge of view cut it for sure, or it only stands there. */
const CUT_WEIGHT = 0.4;
const END_WEIGHT = 0.7;

const fold = (word: string) => word.toLowerCase().replace(/[^\p{L}\p{N}./-]|^[./-]+(?!\d)|[./-]+$/gu, "");
/** A row's words, a mark alone kept with the word before it ("3 -"), and a range in its two numbers. */
const wordsOf = (text: string) =>
  text
    .replace(/(\d)\s*-\s*(?=\d)/g, "$1 - ")
    .split(/\s+/)
    .reduce<string[]>((words, word) => {
      if (fold(word)) words.push(word);
      else if (words.length && word === "-") words[words.length - 1] += " -";
      return words;
    }, []);
/** A word as it is shown: without the marks a glare or a fold reads as. */
const shown = (raw: string) => raw.replace(/^[^\p{L}\p{N}(.]+|[^\p{L}\p{N}).,; -]+$/gu, "");
const median = (values: number[]) => values.sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0;

/** Whether `cut` may be `whole` with its start or end out of view, a letter at the cut misread. */
const cutOf = (cut: string, whole: string, side: "left" | "right") => {
  if (isNumber(whole) || cut.length > whole.length) return false;
  const holds = (part: string) => (side === "left" ? whole.endsWith(part) : whole.startsWith(part));
  if (holds(cut)) return true;
  if (isNumber(cut) || cut.length < 2) return false;
  const kept = side === "left" ? cut.slice(1) : cut.slice(0, -1);
  return kept.length > 1 && holds(kept);
};
/** How like two words are: 3 the same, less for a cut or a misread one, below 0 for another word. */
const like = (piece: readonly Word[], i: number, row: readonly string[], j: number) => {
  const [said, word, n] = [piece[i]!.said, row[j]!, row.length];
  if (said === word) return word.length > 2 || isNumber(word) ? 3 : 2;
  if (isNumber(said) && isNumber(word)) return -2;
  if (i === 0 && cutOf(said, word, "left")) return said.length > 1 ? 1.5 : 0.5;
  if (i === piece.length - 1 && cutOf(said, word, "right")) return said.length > 1 ? 1.5 : 0.5;
  // The row itself may end in a cut word still, which this piece says whole.
  if (j === 0 && cutOf(word, said, "left")) return word.length > 1 ? 1.5 : 0.5;
  if (j === n - 1 && cutOf(word, said, "right")) return word.length > 1 ? 1.5 : 0.5;
  if (isUnit(said) && isUnit(word)) return -2;
  const slips = Math.floor(Math.max(said.length, word.length) / 3);
  return slips && lettersApart(said, word, slips) <= slips
    ? 1.5
    : i === 0 || i === piece.length - 1
      ? -0.5
      : -1;
};

/** The word a place has: the one that weighs most, a plain word before what may be its cut or misreading. */
const winner = (place: Place, rules: RowRules): [string, Tally] => {
  const all = [...place].sort(
    ([, a], [, b]) => b.weight - a.weight || b.mid / b.votes - a.mid / a.votes || b.votes - a.votes,
  );
  const known = ([word]: [string, Tally]) => word !== "" && (isNumber(word) || rules.isPlain(word));
  const first = all[0]!;
  // Never seen but at an end, and the start or end of a longer word that was seen among others: that word's cut.
  const whole = all.find(
    (one) =>
      one !== first &&
      one[1].inner > 0 &&
      !first[1].inner &&
      first[0] !== "" &&
      one[0] !== "" &&
      !isNumber(one[0]) &&
      (known(one)
        ? cutOf(first[0], one[0], "right") || cutOf(first[0], one[0], "left") || first[0].length === 1
        : !known(first) && one[0].length > 3 && first[0].startsWith(one[0])),
  );
  if (whole && !isNumber(first[0])) return whole;
  if (known(first)) return first;
  const plain = all.find(known);
  if (!plain) return first;
  const [word, near] = [first[0], plain[0]];
  const slips = Math.max(1, Math.ceil(Math.max(word.length, near.length) / 2));
  const same =
    word !== "" &&
    !isNumber(near) &&
    (near.startsWith(word) || near.endsWith(word) || lettersApart(word, near, slips) <= slips);
  return same || plain[1].weight * 2 >= first[1].weight ? plain : first;
};

type Fit = { score: number; matched: number; at: (number | null)[] };
/** The best way to lay a piece over a row: each word's place, null for one the row lacks there; ends hang free. */
const layOver = (piece: readonly Word[], row: readonly string[]): Fit => {
  const [n, m] = [piece.length, row.length];
  const score = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  const from = Array.from({ length: n + 1 }, () => new Array<0 | 1 | 2>(m + 1).fill(0));
  for (let i = 1; i <= n; i++)
    for (let j = 1; j <= m; j++) {
      const over = score[i - 1]![j - 1]! + like(piece, i - 1, row, j - 1);
      const extra = score[i - 1]![j]! - 1.5;
      const lack = score[i]![j - 1]! - 1.5;
      const best = Math.max(over, extra, lack);
      score[i]![j] = best;
      from[i]![j] = best === over ? 0 : best === extra ? 1 : 2;
    }
  let [i, j] = [n, m];
  for (let k = 0; k <= m; k++) if (score[n]![k]! > score[i]![j]!) j = k;
  for (let k = 0; k <= n; k++) if (score[k]![m]! > score[i]![j]!) [i, j] = [k, m];
  const best = score[i]![j]!;
  const at: (number | null)[] = new Array<number | null>(n).fill(null);
  let matched = 0;
  // What hangs over the row's end goes on from it.
  for (let k = i; k < n; k++) at[k] = j + (k - i);
  while (i > 0 && j > 0) {
    const step = from[i]![j]!;
    if (step === 0) {
      at[--i] = --j;
      if (piece[i]!.said === row[j]) matched++;
    } else if (step === 1) i--;
    else j--;
  }
  for (let k = i - 1; k >= 0; k--) at[k] = k - i;
  return { score: best, matched, at };
};

/** A look's vote that no word stands at a place. */
const NO_WORD: Word = { said: "", raw: "", mid: 0, weight: 1 };

/** Adds a piece's votes to a row, which grows at its ends by what hangs over. */
const add = (row: Row, piece: Piece, fit: Pick<Fit, "at">, rules: RowRules) => {
  // A row with no plain words of its own only votes on what stands there: what hangs over it is another column's.
  const size = row.places.length;
  const at =
    piece.kind === "skip" && size
      ? fit.at.map((k, i) =>
          k === null || (k >= 0 && k < size) || rules.isPlain(piece.words[i]!.said) ? k : null,
        )
      : fit.at;
  const before = Math.max(0, -Math.min(0, ...at.flatMap((k) => (k === null ? [] : [k]))));
  for (let k = 0; k < before; k++) row.places.unshift(new Map());
  // A view held still says the same again and again: each look more counts for less, or one misread would outvote
  // several pieces that agree.
  const share = Math.sqrt(piece.votes);
  const vote = (place: number, { said, raw, mid, weight }: Word, inner: boolean, last = false) => {
    while (row.places.length <= place) row.places.push(new Map());
    const was = row.places[place]!.get(said);
    row.places[place]!.set(said, {
      votes: (was?.votes ?? 0) + piece.votes,
      weight: (was?.weight ?? 0) + weight * share,
      inner: (was?.inner ?? 0) + (inner ? piece.votes : 0),
      last: (was?.last ?? 0) + (last ? piece.votes : 0),
      mid: (was?.mid ?? 0) + mid * piece.votes,
      raw: was?.raw ?? raw,
    });
  };
  const placeAt = (k: number) => row.places[k + before];
  const taken = new Set<number>();
  at.forEach((k, i) => {
    if (k === null) {
      const { said, weight } = piece.words[i]!;
      const before = at.slice(0, i).reduce((last, one) => one ?? last, null);
      const place = before === null ? undefined : placeAt(before);
      if (!place || i === piece.words.length - 1 || piece.kind === "skip") return;
      const extras = row.extra.get(place) ?? new Map<string, Weighed>();
      const was = extras.get(said);
      row.extra.set(place, extras);
      extras.set(said, {
        votes: (was?.votes ?? 0) + piece.votes,
        weight: (was?.weight ?? 0) + weight * share,
      });
      return;
    }
    taken.add(k + before);
    vote(k + before, piece.words[i]!, i > 0 && i < piece.words.length - 1, i === piece.words.length - 1);
  });
  const [first, last] = [Math.min(...taken), Math.max(...taken)];
  for (let k = first; k < last; k++) if (!taken.has(k)) vote(k, NO_WORD, true);
  row.pieces.add(piece);
};

const saidBy = (row: Row, rules: RowRules) => row.places.map((place) => winner(place, rules)[0]);

/** A row built from the pieces that lie over one another, from the one most looks said. */
const build = (seeds: readonly Piece[], others: readonly Piece[], rules: RowRules): Row => {
  const weigh = (piece: Piece) =>
    piece.votes * piece.words.filter(({ said }) => isNumber(said) || rules.isPlain(said)).length;
  const seed = [...seeds].sort((a, b) => weigh(b) - weigh(a))[0]!;
  const row: Row = { places: [], pieces: new Set(), height: 0, extra: new Map() };
  add(row, seed, { at: seed.words.map((_, i) => i) }, rules);
  const left = new Set([...others].sort((a, b) => weigh(b) - weigh(a)));
  left.delete(seed);
  // One word alone bears nothing out: a form's "TABLET" over the directions would lie on theirs.
  for (const piece of left) if (piece.words.length < 2 && !seeds.includes(piece)) left.delete(piece);
  for (let grew = true; grew;) {
    grew = false;
    const said = saidBy(row, rules);
    for (const piece of left) {
      const fit = layOver(piece.words, said);
      const laid = fit.at.filter((k) => k !== null && k >= 0 && k < said.length).length;
      const enough = seeds.includes(piece) ? 2 : 4;
      if (fit.score < enough || !fit.matched || fit.score < 1.2 * laid) continue;
      add(row, piece, fit, rules);
      left.delete(piece);
      grew = true;
      // What was added may be more of the row, which others lie over.
      if (row.places.length !== said.length) break;
    }
  }
  row.height = median([...row.pieces].flatMap((piece) => new Array<number>(piece.votes).fill(piece.height)));
  return row;
};

/** What another number or plain word must weigh for a word to be in question, and its share of the word's own. */
const RIVAL_WEIGHT = 1.4;
const RIVAL_SHARE = 1 / 3;
/** Whether another reading of a dose is enough to ask: a share of the looks, so that where only a few saw the row, one
 * of them is. One at a flagged cut end alone is not. */
const doubts = (other: Weighed | undefined, won: Weighed) =>
  !!other && other.weight > CUT_WEIGHT && other.votes >= RIVAL_SHARE * won.votes;

const NO_LETTER = /(?![a-záéíóúüñ])\p{L}/iu;

/** The words a row says, by its votes, and whether they are in question. */
const saysOf = (row: Row, rules: RowRules, isFirst: boolean) => {
  const known = (word: string) => isNumber(word) || rules.isPlain(word);
  const isDose = (word: string) => isNumber(word) || rules.isDose(word);
  const won = row.places.map((place) => winner(place, rules));
  let [from, to] = [0, won.length];
  // A word after where more looks saw the row end is another column's, or the edge of view misread ("… NOSTRIL u"). A
  // plain word may be the rest of a row whose end was mostly out of view, so it takes many more to say it is not.
  for (let k = from + 1; k < to; k++) {
    const [word, { votes }] = won[k]!;
    const ended = won[k - 1]![1].last;
    if (known(word) && word.length > 1 ? votes * 4 < ended : word !== "" && !isNumber(word) && votes < ended)
      to = k;
  }
  const poor = ([word, { votes }]: [string, Tally]) =>
    word === "" || (!known(word) && votes < 2 && row.pieces.size > 2);
  while (to > from && poor(won[to - 1]!)) to--;
  while (to > from && poor(won[from]!)) from++;
  // Directions open on their verb: a letter alone before it is a piece of something beside them.
  if (isFirst) while (from + 1 < to && won[from]![0].length === 1 && !isNumber(won[from]![0])) from++;
  const kept = won.slice(from, to).filter(([word]) => word);
  const text = kept.map(([, { raw }]) => raw).join(" ");
  const split = row.places.slice(from, to).some((place, k) => {
    const [word, tallied] = won[from + k]!;
    const { weight, votes, raw } = tallied;
    // Letters no label here prints: a glare read as words.
    if (NO_LETTER.test(raw)) return true;
    // An unlisted word only one look has said may be a misreading.
    // Nor is a number that ends the row, where the edge of view cuts, sure by one.
    if (word !== "" && (!known(word) || (isNumber(word) && k === to - from - 1)) && votes < 2) return true;
    const rivals = (other: number) => other >= RIVAL_WEIGHT && other >= RIVAL_SHARE * weight;
    // Some looks have a word here and others none: "1" and "1 1/2" are two doses.
    if (known(word) && isDose(word) && doubts(place.get(""), tallied)) return true;
    return [...place].some(
      ([other, tally]) =>
        other !== word &&
        other !== "" &&
        known(other) &&
        (word === "" ? isDose(other) : !cutOf(other, word, "left") && !cutOf(other, word, "right")) &&
        (rivals(tally.weight) || ((isDose(word) || isDose(other)) && doubts(tally, tallied))),
    );
  });
  const more = [...row.extra].some(([place, words]) => {
    const beside = winner(place, rules)[1];
    // The looks that say it stand among those that saw the word beside it.
    return [...words].some(
      ([word, tally]) =>
        known(word) && isDose(word) && doubts(tally, { ...beside, votes: beside.votes - tally.votes }),
    );
  });
  return { text, split: split || more };
};

/** A note's row, not the directions': "- Shake well before each use". */
const BULLET = /^\s*[-•*=_]\s*\p{L}/u;

/** The looks' votes so far. */
export type RowVotes = {
  add(rows: readonly (ScanLine & CutEnds)[]): void;
  read(rules: RowRules): VotedRows;
};

export function rowVotes(): RowVotes {
  const pieces = new Map<string, Omit<Piece, "kind">>();
  const looks: { text: string; box: NonNullable<ScanLine["box"]> }[][] = [];
  const kinds = new Map<string, RowKind>();
  let ruled: RowRules | null = null;
  return {
    add(lines) {
      const rows = lines.flatMap(({ text, box, cutLeft, cutRight }) =>
        box && /[\p{L}\p{N}]/u.test(text) ? [{ text, box, cutLeft, cutRight }] : [],
      );
      if (!rows.length) return;
      const print = median(rows.map(({ box }) => box.height)) || 1;
      const left = Math.min(...rows.map(({ box }) => box.x));
      const right = Math.max(...rows.map(({ box }) => box.x + box.width));
      for (const { text, box, cutLeft, cutRight } of rows) {
        const raws = wordsOf(text);
        // A long number is a prescription's or a phone's, run together with what stands beside it.
        if (!raws.length || raws.some((raw) => (raw.match(/\d/g) ?? []).length > 5)) continue;
        const letters = raws.join(" ").length;
        let from = 0;
        const words = raws.map((raw, i): Word => {
          const cut = (i === 0 && cutLeft) || (i === raws.length - 1 && cutRight);
          const weight = cut ? CUT_WEIGHT : i === 0 || i === raws.length - 1 ? END_WEIGHT : 1;
          const x = box.x + (box.width * (from + raw.length / 2)) / letters;
          from += raw.length + 1;
          return {
            raw: shown(raw),
            said: fold(raw),
            weight,
            mid: 1 - Math.abs((2 * (x - left)) / (right - left || 1) - 1),
          };
        });
        const was = pieces.get(text);
        if (was) {
          was.votes++;
          // Whole in one look, it is whole: the edge of view only stood nearer in the others.
          was.words = was.words.map((word, i) => ({
            ...word,
            weight: Math.max(word.weight, words[i]!.weight),
          }));
          was.height += (box.height / print - was.height) / was.votes;
        } else pieces.set(text, { text, words, votes: 1, height: box.height / print });
      }
      looks.push(rows);
    },
    read(rules) {
      if (ruled !== rules) kinds.clear();
      ruled = rules;
      const kindOf = (text: string) => {
        let kind = kinds.get(text);
        if (!kind) kinds.set(text, (kind = rules.kindOf(text)));
        return kind;
      };
      const all = new Map<string, Piece>();
      for (const [text, piece] of pieces)
        if (piece.words.length) all.set(text, { ...piece, kind: kindOf(text) });
      const lay = [...all.values()].filter(({ kind }) => kind !== "stop");
      const runs: { lines: ScanLine[]; split: boolean; open: boolean; votes: number; dose: boolean }[] = [];
      let starts = lay.filter(({ kind, text }) => kind === "start" && !BULLET.test(text));
      const tallest = Math.max(0, ...starts.map(({ height }) => height));
      starts = starts.filter(({ height }) => height >= 0.7 * tallest);
      const used = new Set<Piece>();
      while (starts.length) {
        let y = 0;
        const free = lay.filter((piece) => !used.has(piece) && !BULLET.test(piece.text));
        let row = build(starts, free, rules);
        const print = row.height;
        let { text, split: asked } = saysOf(row, rules, true);
        const first = row;
        const run: (typeof runs)[number] = { lines: [], split: false, open: true, votes: 0, dose: false };
        for (const piece of row.pieces) run.votes += piece.votes;
        for (;;) {
          for (const piece of row.pieces) used.add(piece);
          run.split ||= asked;
          run.lines.push({ text, box: { x: 0, y, width: 100, height: row.height * 10 }, held: 1 });
          y += print * 12;
          // The row under it, by the looks that show both.
          const under = new Map<Piece, number>();
          let shown = false;
          let ends = 0;
          const texts = new Set([...row.pieces].map((piece) => piece.text));
          for (const look of looks) {
            const over = look.find((one) => texts.has(one.text));
            if (!over) continue;
            const h = over.box.height;
            shown ||= look.some(({ box }) => box.y > over.box.y + 0.4 * h);
            const next = look
              .filter(({ box }) => {
                const down = box.y + box.height / 2 - over.box.y - h / 2;
                const across =
                  Math.min(box.x + box.width, over.box.x + over.box.width) - Math.max(box.x, over.box.x);
                return (
                  down > 0.4 * h &&
                  down <= (rules.needsMore(text) ? 3 : 1.9) * h &&
                  (box.height >= 0.75 * h ||
                    (box.height >= 0.55 * h && Math.abs(box.x - over.box.x) <= 1.5 * h)) &&
                  across >= 0.3 * Math.min(box.width, over.box.width)
                );
              })
              .sort((a, b) => a.box.y - b.box.y)[0];
            const piece = next && all.get(next.text);
            // Smaller print than the directions' first row, for all that each row is near the size of the one over it.
            if (!piece || used.has(piece) || piece.height < 0.6 * first.height) continue;
            if (piece.kind === "stop") ends++;
            else under.set(piece, (under.get(piece) ?? 0) + 1);
          }
          // A second step is sure of its place only once two looks show it there; a note's bullet is no step.
          const seeds = [...under].flatMap(([piece, looksAt]) =>
            piece.kind === "skip" ||
            piece.words.every(({ said }) => said.length < 3 && !isNumber(said)) ||
            BULLET.test(piece.text) ||
            (piece.kind === "start" && (looksAt < 2 || piece.height < 0.8 * first.height))
              ? []
              : [piece],
          );
          const goes = seeds.reduce((sum, piece) => sum + under.get(piece)!, 0);
          run.open = !shown;
          if (!seeds.length || goes * 2 < ends) break;
          row = build(
            seeds,
            [...new Set([...under.keys(), ...lay])].filter(
              // One that opens on a verb is the first row, or a step of its own.
              (piece) => !used.has(piece) && (piece.kind !== "start" || seeds.includes(piece)),
            ),
            rules,
          );
          ({ text, split: asked } = saysOf(row, rules, false));
          if (!text) break;
        }
        run.dose = rules.saysDose(run.lines.map((line) => line.text).join(" "));
        runs.push(run);
        starts = starts.filter((piece) => !used.has(piece));
      }
      // A misread first row that lies over no other ("Give 25") starts a run of its own: the one more looks said is it.
      const [best] = runs.sort((a, b) => Number(b.dose) - Number(a.dose) || b.votes - a.votes);
      return best ? { lines: best.lines, split: best.split, open: best.open } : null;
    },
  };
}
