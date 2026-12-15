import type { Entry, JotList, Phrase, Pinned } from "./phrases";
import type { Cause, ComboKey, Difference, LineResult, PinResult, ReadEntry, Reader } from "./score";

import { similarSymptoms, symptomKey } from "../../src/db/schema/timeline/symptomCatalog";
import { CAST, SEPARATORS } from "./phrases";
import { answersOf, comboId, isJoining, readAndScore, signatureOf, words } from "./score";

// Phrases said together in one line: drawing the combinations, scoring them,
// cutting a failure to its smallest, and what must hold of any of them
// without an expected answer. Pure: whoever calls it passes the reader.

type Voice = JotList["voice"];
/** Phrases of one voice, in order, and what stands between each two. */
export type Combo = { voice: Voice; phrases: Phrase[]; separators: string[] };
export type Pool = Record<Voice, Phrase[]>;
/** How many combinations of each size a voice gets. */
export type Sizes = Record<2 | 3 | 4, number>;

// ---------------------------------------------------------------------------
// What can be combined
// ---------------------------------------------------------------------------

/** The names a symptom goes by: its right spellings, and the group's own name for each. */
const symptomNames = (entry: Extract<Entry, { kind: "symptom" }>) =>
  [entry.name].flat().flatMap((name) => {
    const { exact, similar } = similarSymptoms(name, CAST.symptoms);
    const own = exact ?? similar[0];
    return [symptomKey(name), ...(own ? [symptomKey(own.name)] : [])];
  });

/** What an entry is about, under each of its names. */
const aboutOf = (entry: Entry) =>
  entry.kind === "dose"
    ? [`dose ${entry.medication}`]
    : entry.kind === "symptom"
      ? symptomNames(entry).map((name) => `symptom ${name}`)
      : [];

/** Whether no two entries are for one medication or one symptom. */
const allDistinct = (entries: readonly Entry[]) => {
  const seen = new Set<string>();
  for (const about of entries.map(aboutOf)) {
    if (about.some((name) => seen.has(name))) return false;
    for (const name of about) seen.add(name);
  }
  return true;
};

/**
 * The phrases combinations are drawn from, by voice: doses and symptoms with
 * a right answer of their own. Not the known misreadings, which are there for
 * one line each, nor a line whose answer is still a question.
 */
export const poolOf = (lists: readonly JotList[]): Pool => {
  const pool: Pool = { typed: [], dictated: [] };
  for (const { kind, voice, phrases } of lists) {
    if (kind === "known") continue;
    pool[voice].push(
      ...phrases.filter(
        (p) =>
          p.sorted?.as !== "question" &&
          p.expected.every((e) => e.kind === "dose" || e.kind === "symptom") &&
          allDistinct(p.expected),
      ),
    );
  }
  return pool;
};

// ---------------------------------------------------------------------------
// Separators that leave one right answer
// ---------------------------------------------------------------------------

/** Separators that end what came before: nothing carries over them. */
const FIRM: ReadonlySet<string> = new Set(["; ", ". ", "\n"]);

const GIVING =
  /\b(gave|give|given|giving|took|take|takes|taken|taking|had|got|administered|put|applied|swallowed)\b/i;
const REASON = /\b(because|cause|cuz|due to|for|from)\b/i;
/** A start that could as well end the phrase before it: a number, a time, a preposition. */
const LOOSE_START =
  /^(\W*\d|(a|an|half|one|two|three|four|five|six|seven|eight|nine|ten|at|around|about|on|in|by|with|without|for|from|before|after|since|until|this|last|early|earlier|late|yesterday|today|tonight|now|just|noon|midnight|no|not)\b)/i;

const dosesOf = ({ expected }: Phrase) => expected.filter((e) => e.kind === "dose");
/** A symptom with no severity can be read as a reason or a detail of what stands beside it. */
const hasUnrated = ({ expected }: Phrase) =>
  expected.some((e) => e.kind === "symptom" && e.severity === undefined);

/** Whether `phrase` is a dose with no verb, like "metformin 2 tablets", which takes its neighbour's. */
const isVerbless = (phrase: Phrase) =>
  dosesOf(phrase).some((d) => d.status === "given") && !GIVING.test(phrase.line);

/** "skipped lisinopril, metformin": the second dose would read as skipped too. */
const borrows = (phrase: Phrase, beside: Phrase) =>
  isVerbless(phrase) &&
  dosesOf(phrase).some((mine) =>
    dosesOf(beside).some(
      (theirs) => theirs.status !== mine.status || JSON.stringify(theirs.time) !== JSON.stringify(mine.time),
    ),
  );

/** "gave tylenol for headache, nausea": the second symptom would read as a reason too. */
const takesIn = (phrase: Phrase, beside: Phrase) => REASON.test(phrase.line) && hasUnrated(beside);

/** Whether the two run together with nothing between them. */
const runsOn = (phrase: Phrase, beside: Phrase) =>
  LOOSE_START.test(phrase.line) ||
  REASON.test(phrase.line) ||
  (isVerbless(phrase) && dosesOf(beside).length > 0) ||
  (dosesOf(phrase).some((d) => d.status !== "given") && hasUnrated(beside));

/** The words a severity or a time is said in. */
const LEAD_WORDS: ReadonlySet<string> = new Set(
  (
    "a an half quarter oh zero one two three four five six seven eight nine ten eleven twelve fifteen twenty " +
    "thirty forty fifty out of over severity level at around about on in by from since after before this last " +
    "early earlier late yesterday today tonight now just noon midnight morning afternoon evening night " +
    "breakfast lunch lunchtime dinner supper bedtime the hour hours minute minutes day days ago o'clock am pm " +
    "a.m p.m monday tuesday wednesday thursday friday saturday sunday"
  ).split(" "),
);

/** "Yesterday, no appetite", "Four out of ten, sore elbow": what it opens with could end the phrase before it. */
const leadsIn = ({ line }: Phrase) => {
  const [lead = "", ...rest] = line.split(/[,;]/);
  return rest.length > 0 && words(lead).every((w) => /^\d/.test(w) || LEAD_WORDS.has(w));
};

/** The separators that leave two neighbours one right answer, whichever comes first. */
export const separatorsFor = (voice: Voice, a: Phrase, b: Phrase): string[] => {
  const either = (test: (phrase: Phrase, beside: Phrase) => boolean) => test(a, b) || test(b, a);
  const all: readonly string[] = SEPARATORS[voice];
  if (either(borrows) || either(takesIn) || either(leadsIn)) return all.filter((s) => FIRM.has(s));
  return either(runsOn) ? all.filter((s) => s !== " ") : [...all];
};

// ---------------------------------------------------------------------------
// The line
// ---------------------------------------------------------------------------

/** A phrase without the punctuation it ends in, which belongs to a whole line; "8 a.m." keeps its period. */
const unended = (line: string) => {
  const bare = line.trim().replace(/[\s.,;:!?…]+$/, "");
  return /\b[ap]\.m$/i.test(bare) ? `${bare}.` : bare;
};

/** The line a combination makes. */
export const lineOf = ({ phrases, separators }: Pick<Combo, "phrases" | "separators">) =>
  phrases.reduce((line, phrase, i) => {
    if (i === 0) return unended(phrase.line);
    const separator = separators[i - 1] ?? " ";
    return line + (line.endsWith(".") ? separator.replace(/^\./, "") : separator) + unended(phrase.line);
  }, "");

export const reversed = ({ voice, phrases, separators }: Combo): Combo => ({
  voice,
  phrases: [...phrases].reverse(),
  separators: [...separators].reverse(),
});

const keyOf = ({ phrases, separators }: Pick<Combo, "phrases" | "separators">): ComboKey => ({
  phrases: phrases.map((p) => p.id),
  separators,
});

// ---------------------------------------------------------------------------
// Drawing
// ---------------------------------------------------------------------------

/** Numbers from 0 up to 1, the same ones for the same seed (mulberry32 on an FNV-1a hash of the seed). */
const numbersFrom = (seed: string) => {
  let state = 2166136261;
  for (const char of seed) state = Math.imul(state ^ char.codePointAt(0)!, 16777619);
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

/** Tries for each combination asked for, before a small pool is taken to have no more. */
const TRIES = 20;

/**
 * Combinations drawn at random, the same ones for the same seed: none twice,
 * nor one that is another reversed. Fewer than asked for when the phrases
 * don't make as many. Each voice and size draws apart, so a change to the
 * typed lists leaves the dictated lines as they were.
 */
export const drawCombos = (pool: Pool, seed: number, sizes: Sizes): Combo[] =>
  (["typed", "dictated"] as const).flatMap((voice) =>
    ([2, 3, 4] as const).flatMap((size): Combo[] => {
      const phrases = pool[voice];
      const next = numbersFrom(`${seed} ${voice} ${size}`);
      const pick = <T>(from: readonly T[]) => from[Math.floor(next() * from.length)]!;
      const drawn: Combo[] = [];
      const seen = new Set<string>();
      if (phrases.length < size) return drawn;
      for (let tries = 0; tries < sizes[size] * TRIES && drawn.length < sizes[size]; tries++) {
        const picked = Array.from({ length: size }, () => pick(phrases));
        if (!allDistinct(picked.flatMap((p) => p.expected))) continue;
        const separators = picked.slice(1).map((p, i) => pick(separatorsFor(voice, picked[i]!, p)));
        const combo = { voice, phrases: picked, separators };
        const key = JSON.stringify(keyOf(combo));
        if (seen.has(key)) continue;
        seen.add(key).add(JSON.stringify(keyOf(reversed(combo))));
        drawn.push(combo);
      }
      return drawn;
    }),
  );

// ---------------------------------------------------------------------------
// Scoring and shrinking
// ---------------------------------------------------------------------------

const runAt = (combo: Combo, pin: Pick<Pinned, "phrases" | "separators">, at: number) =>
  pin.phrases.every((p, i) => combo.phrases[at + i]?.id === p.id) &&
  pin.separators.every((s, i) => combo.separators[at + i] === s);

/** An answer, with the place in the combination of the phrase each entry comes from. */
type Answer = { entries: Entry[]; from: number[] };

/**
 * Which of a pin's phrases each entry of its second reading belongs to: the
 * one about the same medication or symptom, under any of its names, else the
 * first. A phrase's own failure is then still its own inside the pin.
 */
const placesIn = (phrases: readonly Phrase[], accept: readonly Entry[]) => {
  const abouts = phrases.map((p) => new Set(p.expected.flatMap(aboutOf)));
  return accept.map((entry) => {
    const about = aboutOf(entry);
    return Math.max(
      0,
      abouts.findIndex((names) => about.some((name) => names.has(name))),
    );
  });
};

/** Every right answer of a combination: its phrases' entries together, and the second readings of its exceptions. */
const comboAnswers = (combo: Combo, pins: readonly Pinned[]): [Answer, ...Answer[]] => {
  const join = (at: number, entries: Entry[], after: Answer, places = entries.map(() => 0)): Answer => ({
    entries: [...entries, ...after.entries],
    from: [...places.map((place) => at + place), ...after.from],
  });
  const startingAt = (at: number): [Answer, ...Answer[]] => {
    const phrase = combo.phrases[at];
    if (!phrase) return [{ entries: [], from: [] }];
    const [first, ...others] = answersOf(phrase);
    const rest = startingAt(at + 1);
    const pinned = pins.flatMap(({ phrases, separators, sorted }) =>
      sorted.as === "exception" && runAt(combo, { phrases, separators }, at)
        ? startingAt(at + phrases.length).map((after) =>
            join(at, sorted.accept, after, placesIn(phrases, sorted.accept)),
          )
        : [],
    );
    return [
      join(at, first, rest[0]),
      ...rest.slice(1).map((after) => join(at, first, after)),
      ...others.flatMap((mine) => rest.map((after) => join(at, mine, after))),
      ...pinned,
    ];
  };
  return startingAt(0);
};

const scoreParts = (combo: Combo, read: Reader, pins: readonly Pinned[]) => {
  const [first, ...others] = comboAnswers(combo, pins);
  const scored = readAndScore(lineOf(combo), [first.entries, ...others.map((a) => a.entries)], read);
  const answer = others.find((a) => a.entries === scored.expected) ?? first;
  return { scored, from: answer.from };
};

/** Every choice of `size` places out of `of`, each in order. */
const choosePlaces = (size: number, of: number, from = 0): number[][] =>
  size === 0
    ? [[]]
    : Array.from({ length: Math.max(0, of - from) }, (_, i) => from + i).flatMap((at) =>
        choosePlaces(size - 1, of, at + 1).map((rest) => [at, ...rest]),
      );
/** The same, the closest together first: phrases mostly fail by their neighbours, as they stand in the line. */
const placesOf = (size: number, of: number) => {
  const spread = (places: readonly number[]) => (places.at(-1) ?? 0) - (places[0] ?? 0);
  return choosePlaces(size, of).sort((a, b) => spread(a) - spread(b));
};

/** Every choice of one from each. */
const choicesOf = (options: readonly string[][]): string[][] =>
  options.reduce<string[][]>((all, some) => all.flatMap((c) => some.map((one) => [...c, one])), [[]]);

/** A difference by whose it is: the place of its phrase (null for one no phrase asked for) and what its entry is about, under each name. */
type Failing = { difference: Difference; signature: string; place: number | null; about: string[] };

/** How a part of a combination fails; `places` are its phrases' in the combination. */
const failingOf = (part: Combo, places: readonly number[], read: Reader, pins: readonly Pinned[]) => {
  const { scored, from } = scoreParts(part, read, pins);
  const failing = scored.differences.map((difference): Failing => {
    const { index } = difference;
    const entry = index === null ? undefined : scored.expected[index];
    const about = entry ? aboutOf(entry) : [];
    return {
      difference,
      signature: signatureOf(difference),
      place: index === null ? null : places[from[index]!]!,
      about: entry && !about.length ? [entry.kind] : about,
    };
  });
  return { line: scored.line, failing };
};

/**
 * Whether a part's failure is the one seen in the whole: the same entry wrong
 * the same way, or lost as a whole, which leaves none of its fields right.
 */
const accountsFor = (mine: Failing, seen: Failing) =>
  mine.place !== null &&
  mine.place === seen.place &&
  mine.about.some((name) => seen.about.includes(name)) &&
  (mine.signature === seen.signature || mine.difference.field === null);

/**
 * Why a combination fails: the smallest parts of it that fail too, which
 * together account for every one of its differences. A part of one phrase is
 * that phrase's own failure. A larger one is only named for what none of its
 * phrases does alone, so a phrase with a known bug can't hide what a joining
 * does to its neighbour. Phrases keep their order; two that weren't neighbours
 * get a separator that stood between them, if it leaves them one right answer.
 *
 * A phrase sorted as a bug that reads its own entries right alone still has
 * every failure of them in the combination: its fix doesn't reach the line
 * yet. So fixing a phrase alone never turns a line it failed into the
 * joining's, and its mark stays until the combinations read it right too.
 */
export const shrink = (combo: Combo, read: Reader, pins: readonly Pinned[] = []): Cause[] => {
  const { voice } = combo;
  const all = combo.phrases.map((_, at) => at);
  const whole = failingOf(combo, all, read, pins);
  let open = whole.failing;
  const causes: Cause[] = [];
  /** Extra entries and crashes each phrase makes alone, by signature. */
  const alone = all.map(() => new Map<string, number>());

  /** Takes what the part accounts for off the open differences, and names it as a cause when that's anything. */
  const settle = (part: Combo, places: readonly number[]) => {
    const { line, failing } = failingOf(part, places, read, pins);
    const single = places.length === 1 ? alone[places[0]!] : undefined;
    const used = new Set<Failing>();
    const crash = failing.find((f) => f.difference.mismatch === "crash");
    const rightAlone = !failing.some((f) => f.place !== null || f.difference.mismatch === "crash");
    const unreached = single && rightAlone && part.phrases[0]?.sorted?.as === "bug" ? places[0] : undefined;
    /** The combination's own differences the phrase's mark keeps. */
    const kept: Difference[] = [];
    open = open.filter((seen) => {
      if (seen.place === null) return true;
      const mine =
        failing.find((f) => accountsFor(f, seen)) ?? (places.includes(seen.place) ? crash : undefined);
      if (mine) used.add(mine);
      else if (seen.place === unreached) kept.push(seen.difference);
      return !mine && seen.place !== unreached;
    });
    // One nobody asked for has no phrase to go by: a part accounts for as many as it makes beyond its phrases' own.
    for (const signature of new Set(failing.filter((f) => f.place === null).map((f) => f.signature))) {
      const made = failing.filter((f) => f.place === null && f.signature === signature);
      single?.set(signature, made.length);
      const own = single ? 0 : places.reduce((sum, at) => sum + (alone[at]!.get(signature) ?? 0), 0);
      for (const mine of made.slice(own)) {
        const at = open.findIndex((seen) => seen.place === null && seen.signature === signature);
        if (at < 0) break;
        open = open.filter((_, i) => i !== at);
        used.add(mine);
      }
    }
    if (!used.size && !kept.length) return;
    const sorted = single && part.phrases[0]?.sorted;
    const differences = [...failing.filter((f) => used.has(f)).map((f) => f.difference), ...kept];
    // What the mark keeps shows where it is still read wrong: in the whole line.
    const shown = kept.length ? whole.line : line;
    causes.push({ ...keyOf(part), line: shown, differences, ...(sorted && { sorted }) });
  };

  for (let size = 1; size <= all.length; size++)
    for (const places of placesOf(size, all.length)) {
      if (!open.length) return causes;
      // Nothing left is wrong with these phrases, and nothing nobody asked for is left.
      if (size > 1 && !open.some((f) => f.place === null || places.includes(f.place))) continue;
      const phrases = places.map((at) => combo.phrases[at]!);
      const between = places.slice(1).map((at, i) => {
        const stood = combo.separators.slice(places[i], at);
        if (stood.length === 1) return stood;
        const fit = separatorsFor(voice, phrases[i]!, phrases[i + 1]!);
        const kept = [...new Set(stood)].filter((s) => fit.includes(s));
        return kept.length ? kept : fit.slice(0, 1);
      });
      for (const separators of choicesOf(between)) {
        settle({ voice, phrases, separators }, places);
        if (!open.length) return causes;
      }
    }
  return causes;
};

/** Reads a drawn combination and scores it, with its causes when it fails. */
export const scoreCombo = (
  combo: Combo,
  read: Reader,
  run: { pass: "fixed" | "random"; order: "forward" | "reversed" },
  pins: readonly Pinned[] = [],
): LineResult => {
  const { scored } = scoreParts(combo, read, pins);
  const right = !scored.differences.length;
  const key = keyOf(combo);
  return {
    id: comboId(key),
    list: null,
    voice: combo.voice,
    pass: run.pass,
    combo: { ...key, order: run.order },
    ...scored,
    right,
    ...(!right && { causes: shrink(combo, read, pins) }),
  };
};

/**
 * Reads a pinned combination. It marks the signatures its joining fails with
 * as sorted, never its phrases' own; an exception does so only while the
 * joining reads as the second reading. It is fixed once the joining breaks
 * nothing, even while a phrase of it still fails alone.
 */
export const scorePin = (pin: Pinned, read: Reader): PinResult => {
  const { voice, sorted } = pin;
  const key = keyOf(pin);
  const { scored } = scoreParts(pin, read, [pin]);
  // Against its phrases' own answers, then with its second reading too.
  const plain = shrink(pin, read);
  const joining = plain.filter(isJoining);
  const fixed = !joining.length;
  const causes = fixed || sorted.as !== "exception" ? plain : shrink(pin, read, [pin]);
  const settled = sorted.as !== "exception" || !causes.some(isJoining);
  return {
    id: comboId(key),
    list: null,
    voice,
    pass: "pinned",
    combo: { ...key, order: "forward" },
    ...scored,
    right: !scored.differences.length && sorted.as !== "question",
    sorted,
    causes,
    sorts: settled ? [...new Set(joining.flatMap((c) => c.differences.map(signatureOf)))] : [],
    fixed,
  };
};

// ---------------------------------------------------------------------------
// What holds without an expected answer
// ---------------------------------------------------------------------------

export const CHECKS = {
  crash: "crashed",
  words: "dropped words its phrases keep when read alone",
  count: "made more or fewer entries than its phrases read alone",
  kind: "made a kind of entry its phrases don't read as alone",
  order: "read differently with the order swapped",
} as const;
export type Violation = { check: keyof typeof CHECKS; detail: string };

/** Fields that say which and when, not what was typed. */
const NOT_WORDS: ReadonlySet<string> = new Set(["kind", "status", "time", "due", "start", "end", "blocked"]);

/** The words an entry keeps, its numbers among them. */
const keptWords = (entry: ReadEntry) =>
  Object.entries(entry)
    .filter(([field]) => !NOT_WORDS.has(field))
    .flatMap(([, value]) =>
      (typeof value === "object" ? Object.values(value as object) : [value]).flatMap((v) => words(String(v))),
    );

const countOf = (all: readonly string[]) => {
  const counts = new Map<string, number>();
  for (const one of all) counts.set(one, (counts.get(one) ?? 0) + 1);
  return counts;
};

/** The entries whatever their order, and whatever the case and end punctuation of their texts. */
const unordered = (entries: readonly ReadEntry[]) =>
  entries
    .map((entry) =>
      JSON.stringify(
        Object.entries(entry)
          .map(
            ([field, value]) => [field, typeof value === "string" ? words(value).join(" ") : value] as const,
          )
          .sort(([a], [b]) => a.localeCompare(b)),
      ),
    )
    .sort()
    .join("\n");

/**
 * What is wrong with how a combination reads, judged by how Jot reads its
 * phrases alone and the same combination reversed, never by the entries a
 * list expects.
 */
export const checkInvariants = (combo: Combo, read: Reader): Violation[] => {
  const tryRead = (line: string) => {
    try {
      return { entries: read(line) };
    } catch (error) {
      return { crash: error instanceof Error ? error.message : String(error) };
    }
  };
  const together = tryRead(lineOf(combo));
  if (!together.entries) return [{ check: "crash", detail: together.crash }];
  const { entries } = together;
  const found: Violation[] = [];

  const alone = combo.phrases.map((p) => tryRead(lineOf({ phrases: [p], separators: [] })).entries);
  // A phrase that crashes alone is its own failure, and leaves nothing to compare with.
  if (alone.every((a) => a !== undefined)) {
    const apart = alone.flat();
    const kept = countOf(entries.flatMap(keptWords));
    const dropped = [...countOf(apart.flatMap(keptWords))]
      .filter(([word, times]) => (kept.get(word) ?? 0) < times)
      .map(([word]) => word);
    if (dropped.length) found.push({ check: "words", detail: dropped.join(", ") });
    if (entries.length !== apart.length)
      found.push({ check: "count", detail: `${entries.length}, not ${apart.length}` });
    const kinds = new Set(entries.map((e) => e.kind));
    const others = [...kinds].filter((kind) => !apart.some((e) => e.kind === kind));
    if (others.length) found.push({ check: "kind", detail: others.join(", ") });
  }

  const swapped = tryRead(lineOf(reversed(combo)));
  if (!swapped.entries) found.push({ check: "crash", detail: `reversed: ${swapped.crash}` });
  else if (unordered(entries) !== unordered(swapped.entries))
    found.push({ check: "order", detail: lineOf(reversed(combo)) });
  return found;
};
