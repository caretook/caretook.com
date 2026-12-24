import type { ReadEntry } from "./jot/score";

import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseQuickEntry } from "../src/db/schema/assistant/quickEntry";
import { CAST_CONTEXT } from "./jot/phrases";
import { entriesOf, scoreLine } from "./jot/score";

// Reads the audio trial's results file and prints, per way of listening, the
// names right and the lines Jot reads as it reads the typed line.
// Run: pnpm --filter @caretook/data exec tsx scripts/audioTrial.ts <absolute path>

type Round = "quiet" | "noise" | "spanish";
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
};
type Script = Record<"english" | "spanish", { lines: { line: number; text: string }[] }>;

const ROUNDS: readonly Round[] = ["quiet", "noise", "spanish"];
const WAYS = ["keyboard", "plain", "hints", "model", "newer", "mended"];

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
const typedLine = ({ round, line }: Pick<Row, "round" | "line">) =>
  script[round === "spanish" ? "spanish" : "english"].lines.find((l) => l.line === line)?.text ?? "";

const unlike = script.english.lines.filter((l) => !readsAlike(l.text, l.text));
if (unlike.length) {
  console.error(`Lines that don't match themselves: ${unlike.map((l) => l.line).join(", ")}`);
  process.exit(1);
}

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
          failed: some.filter((row) => row.heard === undefined).length,
          ...(round !== "spanish" && {
            jot: `${some.filter((row) => readsAlike(row.heard ?? "", typedLine(row))).length}/${some.length}`,
          }),
          "middle ms": times[Math.floor(times.length / 2)] ?? "",
        };
      });
  });
  if (!table.length) continue;
  console.log(`\n${round}`);
  console.table(table);
}

console.log("\nMisses and harms, said against heard");
for (const row of rows) {
  const { count } = row;
  const missed = (["medicines", "providers", "controls"] as const).some(
    (kind) => count[`${kind}Heard`].length < count[`${kind}Said`].length,
  );
  if (!missed && !count.falseMedicines.length && !count.swaps.length) continue;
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
