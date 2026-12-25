import type { ReadEntry } from "./jot/score";

import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseQuickEntry } from "../src/db/schema/assistant/quickEntry";
import { CAST_CONTEXT } from "./jot/phrases";
import { entriesOf, scoreLine } from "./jot/score";

// Reads the audio trial's results file and prints, per way of listening, the
// names right, any other medicine heard, last words, the lines Jot reads as it
// reads the typed line, and how many wrong lines a few rules would call unsure.
// Run: pnpm --filter @caretook/data exec tsx scripts/audioTrial.ts <absolute path>

type Round = "quiet" | "noise" | "spanish" | "tail" | "tailNoise";
type Row = {
  reader: number;
  round: Round;
  line: number;
  way: string;
  heard?: string;
  failure?: string;
  milliseconds?: number;
  count: {
    medicinesSaid: string[];
    medicinesHeard: string[];
    providersSaid: string[];
    providersHeard: string[];
    controlsSaid: string[];
    controlsHeard: string[];
    falseMedicines: string[];
    swaps: { said: string; heard: string }[];
  };
  /** The heard text in stretches, with the phone's confidence in each. */
  sureness?: { text: string; confidence: number }[];
  stopToFinal?: number;
  changed?: boolean;
  changedEarlier?: boolean;
};
type Lines = {
  taughtMedicines: string[];
  taughtOthers: string[];
  controls: string[];
  lookAlikes: string[];
  lines: { line: number; text: string; medicines: string[] }[];
};
type Script = Record<"english" | "spanish", Lines>;

const ROUNDS: readonly Round[] = ["quiet", "noise", "spanish", "tail", "tailNoise"];
const WAYS = [
  "keyboard",
  "plain",
  "hints",
  "model",
  "newer",
  "mended",
  "cut",
  "whole",
  "cutSilence",
  "wholeSilence",
  "live",
];

/** A line without its final period, which a transcriber adds; "a.m." and "p.m." stay whole. */
const withoutPeriod = (text: string) => {
  const line = text.trim();
  return /\b[ap]\.m\.$/i.test(line) ? line : line.replace(/\.$/, "");
};

const read = (text: string) => entriesOf(parseQuickEntry(withoutPeriod(text), CAST_CONTEXT));

const newItems = (entries: readonly ReadEntry[]) =>
  entries.flatMap((e) => (e.kind === "newItem" ? [`${e.item} ${e.name}`.toLocaleLowerCase("en-US")] : []));
const known = (entries: readonly ReadEntry[]) =>
  entries.flatMap((e) => {
    if (e.kind === "newItem") return [];
    const { blocked: _, ...entry } = e;
    return [entry];
  });
const refusals = (entries: readonly ReadEntry[]) =>
  entries.flatMap((e) => (e.blocked ? [e.blocked.why] : []));
const sameTexts = (a: readonly string[], b: readonly string[]) =>
  JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());

/** Whether Jot reads what was heard as it reads the typed line, a refusal for the same reason included. */
const readsAlike = (heard: string, typed: string) => {
  try {
    const [got, want] = [read(heard), read(typed)];
    return (
      sameTexts(newItems(got), newItems(want)) &&
      sameTexts(refusals(got), refusals(want)) &&
      !scoreLine(known(got), known(want)).length
    );
  } catch {
    return false;
  }
};

const file = process.argv[2];
if (!file || !path.isAbsolute(file)) {
  console.error("Give the results file's absolute path.");
  process.exit(1);
}
const { rows } = JSON.parse(readFileSync(file, "utf8")) as { rows: Row[] };
const scriptFile = new URL("../../../trials/audio/AudioTrial/script.json", import.meta.url);
const script = JSON.parse(readFileSync(fileURLToPath(scriptFile), "utf8")) as Script;
const linesOf = ({ round }: Pick<Row, "round">) => script[round === "spanish" ? "spanish" : "english"];
const typedLine = (row: Pick<Row, "round" | "line">) =>
  linesOf(row).lines.find((l) => l.line === row.line)?.text ?? "";

// ---------------------------------------------------------------------------
// Words and names, as the app's NameCount.swift counts them
// ---------------------------------------------------------------------------

/** A text's words, without case, accents or punctuation; "Dr." is written out. */
const plainWords = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
    .map((word) => (word === "dr" ? "doctor" : word === "dra" ? "doctora" : word));

/** How often a name is in a text's words. */
const timesIn = (name: string, words: readonly string[]) => {
  const wanted = plainWords(name);
  let [found, at] = [0, 0];
  while (at + wanted.length <= words.length) {
    const here = wanted.every((word, i) => words[at + i] === word);
    found += here ? 1 : 0;
    at += here ? wanted.length : 1;
  }
  return found;
};

/** Every medicine heard that the line didn't say: a taught name, a control or a look-alike. */
const otherMedicines = (row: Row) => {
  const { taughtMedicines, controls, lookAlikes } = linesOf(row);
  const [said, heard] = [plainWords(typedLine(row)), plainWords(row.heard ?? "")];
  return [...new Set([...taughtMedicines, ...controls, ...lookAlikes])].filter(
    (name) => timesIn(name, heard) > timesIn(name, said),
  );
};

const NUMBERS: Partial<Record<string, string>> = {
  one: "1",
  two: "2",
  four: "4",
  five: "5",
  eight: "8",
  nine: "9",
  ten: "10",
  fifteen: "15",
  forty: "40",
};
const lastWord = (text: string) => {
  const word = plainWords(text.trim().split(/\s+/).at(-1) ?? "").join("");
  return NUMBERS[word] ?? word;
};
/** Whether the line's last word is the last word heard. */
const lastWordRight = (row: Row) =>
  lastWord(row.heard ?? "") !== "" && lastWord(row.heard ?? "") === lastWord(typedLine(row));

const namesMissed = ({ count }: Row) =>
  (["medicines", "providers", "controls"] as const).some(
    (kind) => count[`${kind}Heard`].length < count[`${kind}Said`].length,
  );
/** A line is wrong when a name is missing, another medicine is heard, or its last word is lost. */
const isWrong = (row: Row) => namesMissed(row) || otherMedicines(row).length > 0 || !lastWordRight(row);

// ---------------------------------------------------------------------------
// Unsure by rule: what a microphone button could doubt without asking the phone
// ---------------------------------------------------------------------------

/** Letters a hearing mixes up: a change within a group costs half. As the app's Mend.swift. */
const ALIKE = ["aeiouy", "cszx", "ckqg", "bp", "dt", "fv", "mn", "gj"];
const cost = (a: string, b: string) =>
  a === b ? 0 : ALIKE.some((group) => group.includes(a) && group.includes(b)) ? 0.5 : 1;
const distance = (a: string, b: string) => {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 0; i < a.length; i++) {
    const next = [i + 1];
    for (let j = 0; j < b.length; j++) {
      next.push(
        Math.min((row[j] ?? 0) + cost(a.charAt(i), b.charAt(j)), (row[j + 1] ?? 0) + 1, (next[j] ?? 0) + 1),
      );
    }
    row = next;
  }
  return row[b.length] ?? 0;
};

/** How far off a stretch of one to three words may be from a medicine and still be taken for it, by its length. */
const NEAR = 0.34;
/** A group medicine that a word, or up to three in a row, is close to without being it. */
const nearMedicine = (heard: string, medicines: readonly string[]) => {
  const words = plainWords(heard);
  const names = medicines.map((name) => plainWords(name).join(""));
  for (let start = 0; start < words.length; start++) {
    for (let length = 1; length <= 3 && start + length <= words.length; length++) {
      const stretch = words.slice(start, start + length);
      if (stretch.some((word) => names.includes(word))) continue;
      const letters = stretch.join("");
      if (letters.length < 5) continue;
      const near = names.find((name) => distance(letters, name) / name.length <= NEAR);
      if (near) return `${stretch.join(" ")} ~ ${near}`;
    }
  }
  return undefined;
};

const DOSE_SHAPE =
  /\b(gave|give|took|skipped|skip|refused|administered|tablets?|drops? of)\b|\b\d+\s*(mg|ml|milligrams?|milliliters?)\b/i;
const CANT_END = new Set(["at", "of", "the", "and", "to", "a", "an", "with", "for", "in", "on"]);

const ALWAYS_CAPITAL = new Set(
  "i mom dad dr doctor am pm monday tuesday wednesday thursday friday saturday sunday january february march april may june july august september october november december".split(
    " ",
  ),
);
/** Words dictation capitalized mid-line that are no group medicine, provider, weekday, month or AM/PM: its guesses at names. */
const strangeCapitals = (heard: string, known: readonly string[]) => {
  const allowed = new Set([...known.flatMap(plainWords), ...ALWAYS_CAPITAL]);
  return heard
    .trim()
    .split(/\s+/)
    .filter((token, at, tokens) => {
      const word = plainWords(token).join("");
      // A line's first word, and one after a sentence's end, is capitalized anyway.
      const starts = at === 0 || /[.?!]$/.test(tokens[at - 1] ?? "");
      return !starts && /^\p{Lu}\p{Ll}/u.test(token) && !allowed.has(word);
    });
};

const RULES = ["i", "ii", "iii", "iv"] as const;
type Doubt = { rule: (typeof RULES)[number]; why: string };

/** Why a heard line would be shown as unsure, by rule; empty when no rule doubts it. English only. */
const unsure = (row: Row): Doubt[] => {
  const heard = row.heard ?? "";
  const { taughtMedicines, taughtOthers, controls, lookAlikes } = linesOf(row);
  const words = plainWords(heard);
  const why: Doubt[] = [];
  let doses: boolean;
  try {
    // A dose of a group medicine, or a whole round given ("evening meds"), is read without doubt.
    doses = read(heard).some(
      (entry) => (entry.kind === "dose" || entry.kind === "medTime") && !entry.blocked,
    );
  } catch {
    doses = false;
  }
  const medicine = taughtMedicines.some((name) => timesIn(name, words) > 0);
  if ((DOSE_SHAPE.test(heard) && !medicine && !doses) || !words.length)
    why.push({ rule: "i", why: words.length ? "a dose with no medicine of the group" : "nothing heard" });
  const other = [...controls, ...lookAlikes].find((name) => timesIn(name, words) > 0);
  const near = nearMedicine(heard, taughtMedicines);
  if (other) why.push({ rule: "ii", why: `another medicine (${other})` });
  else if (near) why.push({ rule: "ii", why: `close to a medicine (${near})` });
  if (CANT_END.has(words.at(-1) ?? ""))
    why.push({ rule: "iii", why: "ends on a word that can't end a line" });
  const capitals = strangeCapitals(heard, [...taughtMedicines, ...taughtOthers]);
  if (capitals.length) why.push({ rule: "iv", why: `a capital on no known name (${capitals.join(", ")})` });
  return why;
};

const unlike = script.english.lines.filter((l) => !readsAlike(l.text, l.text));
if (unlike.length) {
  console.error(`Lines that don't match themselves: ${unlike.map((l) => l.line).join(", ")}`);
  process.exit(1);
}

const middle = (some: readonly number[]) => {
  const sorted = [...some].sort((a, b) => a - b);
  const value = sorted[Math.floor(sorted.length / 2)];
  return value === undefined ? "" : Number.isInteger(value) ? value : value.toFixed(2);
};
const total = (some: readonly Row[], key: keyof Row["count"]) =>
  some.reduce((sum, row) => sum + row.count[key].length, 0);
const share = (some: readonly Row[], heard: keyof Row["count"], said: keyof Row["count"]) =>
  `${total(some, heard)}/${total(some, said)}`;

for (const round of ROUNDS) {
  const table = WAYS.flatMap((way) => {
    const all = rows.filter((row) => row.round === round && row.way === way);
    const readers = [...new Set(all.map((row) => row.reader))].sort();
    return [
      ...readers.map((r) => [String(r), all.filter((row) => row.reader === r)] as const),
      ["all", all] as const,
    ]
      .filter(([reader, some]) => some.length && (reader !== "all" || readers.length > 1))
      .map(([reader, some]) => {
        const times = some.flatMap((row) => row.milliseconds ?? []).sort((a, b) => a - b);
        return {
          way,
          reader,
          lines: some.length,
          medicines: share(some, "medicinesHeard", "medicinesSaid"),
          providers: share(some, "providersHeard", "providersSaid"),
          controls: share(some, "controlsHeard", "controlsSaid"),
          false: total(some, "falseMedicines"),
          swaps: total(some, "swaps"),
          "other medicine, lines": some.filter((row) => otherMedicines(row).length).length,
          "last word": `${some.filter(lastWordRight).length}/${some.length}`,
          failed: some.filter((row) => row.heard === undefined).length,
          ...(round !== "spanish" && {
            jot: `${some.filter((row) => readsAlike(row.heard ?? "", typedLine(row))).length}/${some.length}`,
          }),
          "middle ms": times[Math.floor(times.length / 2)] ?? "",
          ...(way === "live" && {
            "stop to text, middle ms": middle(some.flatMap((row) => row.stopToFinal ?? [])),
            "a word changed": `${some.filter((row) => row.changed).length}/${some.length}`,
            "an earlier word changed": `${some.filter((row) => row.changedEarlier).length}/${some.length}`,
          }),
        };
      });
  });
  if (!table.length) continue;
  console.log(`\n${round}`);
  console.table(table);
}

console.log("\nThe mark, quiet room, per taught way and reader who read all 24 lines");
for (const way of ["hints", "model"]) {
  for (const reader of [...new Set(rows.map((row) => row.reader))].sort()) {
    const some = rows.filter((row) => row.round === "quiet" && row.way === way && row.reader === reader);
    if (some.length !== script.english.lines.length) continue;
    const [heard, said] = [total(some, "medicinesHeard"), total(some, "medicinesSaid")];
    const falseOnes = total(some, "falseMedicines");
    const others = some.filter((row) => otherMedicines(row).length).length;
    const carded = heard * 10 >= said * 9 && falseOnes * 24 <= some.length;
    console.log(
      `${way}, reader ${reader}: ${heard}/${said} names, ${falseOnes} ordinary words made a medicine: ` +
        `${carded ? "met" : "missed"} as carded; ${others} of ${some.length} lines with another medicine: ` +
        `${carded && others * 24 <= some.length ? "met" : "missed"} by the stricter reading`,
    );
  }
}

console.log("\nAnother medicine heard: a taught name, a control or a look-alike the line didn't say");
for (const row of rows) {
  const others = otherMedicines(row);
  if (others.length)
    console.log(
      `${row.round} ${row.way}, reader ${row.reader}, line ${row.line}: ${others.join(", ")}: ` +
        `"${typedLine(row)}" -> "${row.heard ?? ""}"`,
    );
}

console.log("\nHeard words the line didn't say, per way (numbers and units written alike)");
const UNITS: Partial<Record<string, string>> = { milligrams: "mg", milliliters: "ml", milligram: "mg" };
const alike = (text: string) =>
  plainWords(text.replace(/\b([ap])\.m\./gi, "$1m")).map((word) => NUMBERS[word] ?? UNITS[word] ?? word);
for (const round of ROUNDS) {
  for (const way of WAYS) {
    const strange = new Map<string, number>();
    for (const row of rows.filter((r) => r.round === round && r.way === way)) {
      const said = new Set(alike(typedLine(row)));
      for (const word of alike(row.heard ?? ""))
        if (!said.has(word)) strange.set(word, (strange.get(word) ?? 0) + 1);
    }
    if (strange.size)
      console.log(
        `${round} ${way}: ${[...strange].map(([word, n]) => (n > 1 ? `${word} x${n}` : word)).join(", ")}`,
      );
  }
}

console.log(
  "\nUnsure by rule (English): a line is wrong when a name is missing, another medicine is heard or its last word is lost",
);
console.log(
  "Rules: (i) a dose's shape and no medicine of the group; (ii) a look-alike, or words close to a group medicine; " +
    "(iii) ends on a word that can't end a line; (iv) a capital mid-line on no known name. " +
    "A right alarm is a line heard right that says a medicine not the group's (the controls): Jot should ask there.",
);
const share2 = (some: readonly Row[], of: readonly Row[]) => `${some.length}/${of.length}`;
const doubted = rows.filter((row) => row.round !== "spanish" && row.heard !== undefined);
const saysControl = (row: Row) => row.count.controlsSaid.length > 0;
console.table(
  ROUNDS.flatMap((round) =>
    WAYS.flatMap((way) => {
      const some = doubted.filter((row) => row.round === round && row.way === way);
      if (!some.length) return [];
      const wrong = some.filter(isWrong);
      const right = some.filter((row) => !isWrong(row) && !saysControl(row));
      const newMedicine = some.filter((row) => !isWrong(row) && saysControl(row));
      const flagged = (few: readonly Row[], rule?: Doubt["rule"]) =>
        few.filter((row) => unsure(row).some((doubt) => !rule || doubt.rule === rule));
      return [
        {
          round,
          way,
          "wrong lines caught": share2(flagged(wrong), wrong),
          "false alarms": share2(flagged(right), right),
          "right alarms": share2(flagged(newMedicine), newMedicine),
          ...Object.fromEntries(
            RULES.map((rule) => [
              `(${rule}) caught, false`,
              `${flagged(wrong, rule).length}, ${flagged(right, rule).length}`,
            ]),
          ),
        },
      ];
    }),
  ),
);
for (const row of doubted) {
  const why = unsure(row);
  if (!why.length && !isWrong(row)) continue;
  const kind = isWrong(row) ? "wrong" : saysControl(row) ? "right, a medicine not the group's" : "right";
  console.log(
    `${kind}, ${why.length ? `flagged (${why.map((doubt) => `${doubt.rule}: ${doubt.why}`).join("; ")})` : "NOT flagged"}: ` +
      `${row.round} ${row.way}, reader ${row.reader}, line ${row.line}: "${row.heard ?? ""}"`,
  );
}

const withSureness = rows.filter((row) => row.sureness?.length);
if (withSureness.length) {
  console.log(
    "\nConfidence, 0 to 1, per round and way: stretches with a right name against stretches in lines that lost a name",
  );
  for (const round of ROUNDS) {
    for (const way of WAYS) {
      const rightNames: number[] = [];
      const wrongWords: number[] = [];
      const rest: number[] = [];
      for (const row of withSureness.filter((r) => r.round === round && r.way === way)) {
        const said = new Set(alike(typedLine(row)));
        const names = linesOf(row).lines.find((l) => l.line === row.line)?.medicines ?? [];
        for (const { text, confidence } of row.sureness ?? []) {
          const words = alike(text);
          if (!words.length) continue;
          if (names.some((name) => timesIn(name, plainWords(text)) > 0)) rightNames.push(confidence);
          else if (namesMissed(row) && words.some((word) => !said.has(word))) wrongWords.push(confidence);
          else rest.push(confidence);
        }
      }
      if (!rightNames.length && !wrongWords.length && !rest.length) continue;
      const line = (some: number[]) =>
        some.length
          ? `${some.length} (lowest ${Math.min(...some).toFixed(2)}, middle ${middle(some)}, highest ${Math.max(...some).toFixed(2)})`
          : "none";
      console.log(
        `${round} ${way}: right names ${line(rightNames)}; unsaid words where a name was lost ${line(wrongWords)}; the rest ${line(rest)}`,
      );
    }
  }
  console.log("Stretches per line, to show how fine the phone's confidence is:");
  for (const row of withSureness.slice(0, 6))
    console.log(
      `${row.round} ${row.way}, line ${row.line}: ${(row.sureness ?? []).map((s) => `"${s.text.trim()}" ${s.confidence.toFixed(2)}`).join(" | ")}`,
    );
}

console.log("\nMisses and harms, said against heard");
for (const row of rows) {
  const { count } = row;
  if (!namesMissed(row) && !count.falseMedicines.length && !count.swaps.length) continue;
  const harms = [
    ...count.falseMedicines.map((name) => `false: ${name}`),
    ...count.swaps.map((swap) => `${swap.said} heard as ${swap.heard}`),
  ];
  console.log(
    `${row.round} ${row.way}, reader ${row.reader}, line ${row.line}: "${typedLine(row)}" -> ` +
      `${row.heard === undefined ? `failed (${row.failure ?? "unknown"})` : `"${row.heard}"`}` +
      (harms.length ? ` [${harms.join("; ")}]` : ""),
  );
}

console.log("\nLines Jot reads differently from the typed line, though every name was right");
for (const row of rows) {
  const right = row.count.medicinesHeard.length === row.count.medicinesSaid.length;
  if (row.round === "spanish" || !right || row.heard === undefined) continue;
  if (!readsAlike(row.heard, typedLine(row)))
    console.log(
      `${row.round} ${row.way}, reader ${row.reader}, line ${row.line}: "${typedLine(row)}" -> "${row.heard}"`,
    );
}

console.log("\nWhat mending changed, the newer transcriber's text against the mended one");
for (const row of rows) {
  if (row.way !== "mended" || row.heard === undefined) continue;
  const newer = rows.find(
    (other) =>
      other.way === "newer" &&
      other.reader === row.reader &&
      other.round === row.round &&
      other.line === row.line,
  );
  if (newer?.heard === undefined || newer.heard === row.heard) continue;
  console.log(
    `${row.round}, reader ${row.reader}, line ${row.line}: "${newer.heard}" -> "${row.heard}" (said: "${typedLine(row)}")`,
  );
}
