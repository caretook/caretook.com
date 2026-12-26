import type { ScanLine, ScanRow } from "@caretook/data/domain";

import {
  genericOfDrug,
  level,
  matchDrug,
  medicationListTarget,
  nearDrug,
  nearestDrugs,
} from "@caretook/data/domain";
import { CORPUS, FRESH, HELDOUT } from "@caretook/data/scan-corpus";
import { MEDICATION_PAGES } from "@caretook/data/scan-pages";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { listedNames, nameLists } from "./drugNames";

// THE LAW of the list's reading: more of the page never holds a row by less. Every made-up page is read, and
// then read again with one innocent thing added: a line that says nothing of any medicine (a remark, a page's
// foot), at every place (in a
// block of its own, inside a medicine's block, at the page's top and foot), a page of it before and behind, and
// each medicine printed once more at the foot. Each row's reasons are counted from what the rules hand back, and
// no row may come back with a reason gone. A reason is born with its line, and only an answer that names it
// takes it away: an aside never takes a row's own reason over, it only adds its own.
//
// A line put inside a medicine's own block parts the block, and the two halves are read as they then stand (a
// stop date cut off from its medicine is no longer that medicine's): there the law is the least act that ticks
// the row, which may never get lighter (none, a value typed, a tap on the aside, the person's own look).
//
// Every place of every page is some thousands of readings: `LIST_LAW=all` runs them (before a landing, and
// after any change to what holds a row); without it a fixed sample runs, another one for each `LIST_LAW_SEED`.

const { names } = nameLists(
  listedNames(readFileSync(new URL("./data/drugNames.txt", import.meta.url), "utf8")),
);
const target = medicationListTarget({
  matchName: (text: string) => matchDrug(text, names),
  nearestNames: (text: string) => nearestDrugs(text, names),
  genericOf: (name: string) => genericOfDrug(name, names),
  nearName: (text: string) => nearDrug(text, names),
  passes: [],
  now: () => new Date("2026-12-23T18:00:00Z"),
});
type Row = ScanRow<string>;
const read = (lines: readonly ScanLine[]) =>
  target.readRows({ lines: level([...lines]), barcodes: [] }) as readonly Row[];

/** What says nothing of any medicine: a remark, and a page's foot (which ends the block it stands under). */
const INNOCENTS = ["Her sister visits on the weekend with the grandkids", "Page 1 of 2"];

/**
 * The reasons that hold a row, each under the least act that answers it: a value typed, the row's lines looked
 * at, an aside waved off (one tap), or nothing but the person's own tick (`page`, `stopped`).
 */
const reasonsOf = (row: Row): string[] => {
  const reasons = row.reading.unsure.map((key) => `value:${key}`);
  if (row.doubt === "unsure" && !(row.byField && row.reading.unsure.length)) reasons.push("lines");
  if (row.doubt === "stopped" || row.doubt === "past") reasons.push(row.doubt);
  if (row.why) reasons.push(row.why.kind === "aside" && !row.why.order ? "aside" : "page");
  return reasons;
};
/**
 * Whether a row holds every reason another did. A stronger one of its kind stands for a weaker: no tap frees a
 * page's hold, and no look at one row does, so it stands for an aside's and for a row's lines (until "Tick all"
 * takes rows a page holds: then a row's own lines must stay its own); lines in doubt are the whole row's, so
 * they stand for one value's.
 */
const holdsAll = (now: Row, before: Row, parted = false) => {
  const mine = reasonsOf(now);
  return reasonsOf(before).every(
    (reason) =>
      mine.includes(reason) ||
      (reason === "lines" && parted) ||
      ((reason === "aside" || reason === "lines") && mine.includes("page")) ||
      (reason.startsWith("value:") && (mine.includes("lines") || mine.includes("stopped"))) ||
      (reason === "lines" && mine.includes("stopped")),
  );
};
/** The least act that ticks a row: none, a value typed, a tap on the aside, the person's own look. */
const weightOf = (row: Row) =>
  Math.max(
    0,
    ...reasonsOf(row).map((reason) => (reason.startsWith("value:") ? 1 : reason === "aside" ? 2 : 3)),
  );
const weighsAsMuch = (now: Row, before: Row) => weightOf(now) >= weightOf(before);
const keyOf = ({ reading: { values } }: Row) =>
  `${values.name ?? values.nameRead ?? ""}|${values.strength ?? ""}`.toLowerCase();

/** What was added to a page, and the page with it. */
type More = { what: string; lines: ScanLine[]; inside?: true };

/** The page with one innocent thing added, in every way. */
const moreOf = (lines: readonly ScanLine[], rows: readonly Row[]): More[] =>
  INNOCENTS.flatMap((line, at) =>
    // Each medicine printed again is one thing added, whatever the line.
    moreWith(line, lines, rows).filter(({ what }) => at === 0 || !what.endsWith("printed again at the foot")),
  );

function moreWith(INNOCENT: string, lines: readonly ScanLine[], rows: readonly Row[]): More[] {
  const boxed = lines.some((line) => line.box);
  const last = Math.max(0, ...lines.map((line) => line.page ?? 0));
  const out: More[] = [];
  /** The line each row opens with: its medicine's own, after the time of day it stands under. */
  const opens = rows.map(({ source }) => {
    const mine = source.split("\n").map((line) => line.trim());
    return mine.find((line) => rows.filter((row) => row.source.split("\n").includes(line)).length === 1);
  });
  if (boxed) {
    // A printed page: the line at the left edge, over the page, between every two printed rows and under it.
    const tops = [...new Set(lines.map((line) => `${line.page ?? 0}:${line.box?.y ?? 0}`))];
    for (const top of tops) {
      const [page, y] = top.split(":").map(Number) as [number, number];
      // In the gap between two printed rows, touching neither.
      for (const [where, at] of [
        ["over", y - 5],
        ["under", y + 19],
      ] as const)
        out.push({
          what: `"${INNOCENT}" ${where} the row at ${top}`,
          // Over a printed row that opens no medicine, it parts the block that row goes on with.
          ...(!lines.some(
            (line) =>
              (line.page ?? 0) === page &&
              (line.box?.y ?? 0) === (where === "over" ? y : y + 24) &&
              opens.includes(line.text.trim()),
          ) && { inside: true as const }),
          lines: [
            ...lines,
            {
              text: INNOCENT,
              box: { x: 0, y: at, width: INNOCENT.length * 10, height: 4 },
              ...(page ? { page } : {}),
            },
          ],
        });
    }
  } else {
    /** Whether the line at a place goes on with the lines over it: one put before it parts a block. */
    const goesOn = (place: number) =>
      place > 0 && place < lines.length && !opens.includes(lines[place]!.text.trim());
    for (let place = 0; place <= lines.length; place++) {
      const page = (lines[place] ?? lines[place - 1])?.page;
      out.push({
        what: `"${INNOCENT}" at place ${place}`,
        ...(goesOn(place) && { inside: true as const }),
        lines: [
          ...lines.slice(0, place),
          { text: INNOCENT, ...(page !== undefined && { page }) },
          ...lines.slice(place),
        ],
      });
    }
    // Each medicine's own line printed once more, at the page's foot.
    for (const text of opens)
      if (text)
        out.push({
          what: `"${text}" printed again at the foot`,
          lines: [...lines, { text, ...(last > 0 && { page: last }) }],
        });
  }
  const paged = (by: number) => lines.map((line) => ({ ...line, page: (line.page ?? 0) + by }));
  const alone = (page: number): ScanLine =>
    boxed
      ? { text: INNOCENT, box: { x: 0, y: 24, width: INNOCENT.length * 10, height: 18 }, page }
      : { text: INNOCENT, page };
  out.push({ what: `a page of "${INNOCENT}" behind it`, lines: [...paged(0), alone(last + 1)] });
  out.push({ what: `a page of "${INNOCENT}" before it`, lines: [alone(0), ...paged(1)] });
  return out;
}

/** The rows the added thing left held by less, each said in a line. */
function freed(before: readonly Row[], now: readonly Row[], inside = false): string[] {
  const left = [...now];
  const out: string[] = [];
  // The rows with the most against them first: each takes a row of its name that holds as much.
  for (const row of [...before].sort((a, b) => reasonsOf(b).length - reasonsOf(a).length)) {
    const same = left.filter((one) => keyOf(one) === keyOf(row));
    // A row that is there no more (read as another, or not at all) is no row ticked.
    if (!same.length) continue;
    // A line that stood in this row's block may be a row of its own now, itself in doubt: the row's lines are
    // then no longer in doubt for it.
    const born = now.filter((one) => !before.some((old) => keyOf(old) === keyOf(one)));
    const parted = born.length > 0 && born.every((one) => reasonsOf(one).length > 0);
    const match = same.find((one) => (inside && weighsAsMuch(one, row)) || holdsAll(one, row, parted));
    if (match) left.splice(left.indexOf(match), 1);
    else
      out.push(
        `${keyOf(row)}: [${reasonsOf(row).join(", ")}] -> ${same.map((one) => `[${reasonsOf(one).join(", ")}]`).join(" or ")}`,
      );
  }
  return out;
}

const seeded = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const typed = (...lines: string[]): ScanLine[] => lines.map((text) => ({ text }));
const M = "Metformin 500 mg - 1 tablet twice daily";
const L = "Lisinopril 10 mg tablet Take 1 tablet daily";
const A = "Atorvastatin 20 mg - 1 tablet at bedtime";
/** Lists on which an added line once freed a row: each kind of hold beside the others. */
const ONCE: Record<string, ScanLine[]> = {
  "an aside": typed(M, A, "Glipizide 5 mg", "Bring this page to every visit"),
  "a line that went on in the directions": typed(M, L, "for one week only"),
  "a line that went on in the directions, in everyday words": typed(M, L, "for the dog"),
  "directions that run on for a while": typed(M, L, "for 2 weeks then call the office", A),
  "words after the directions": typed(M, "Lisinopril 10 mg - 1 tablet daily - not hers"),
  "another medicine's line no row took": typed(M, "Amlodipino", A),
  "a form's word nothing took": typed("Furosemide 40 mg blister - 1 tablet daily", A),
  "a word between a name and its strength": typed("Warfarin swapped 5 mg - 1 tablet daily", M),
  "a short line over a medicine": typed(M, "Weekend box", A),
  "a medicine with no directions among others": typed(
    A,
    "Glipizide 5 mg - 1 tablet daily",
    "Lisinopril 10 mg",
  ),
  "a sentence about a medicine": typed(L, "Metformin 500 mg tablet", A, "She never started metformin."),
  "a word of state": typed(M, "Warfarin 5 mg - 1 tablet daily", "The last one was stopped in March"),
  // Directions cut off on one page, by a line that reads as a part's heading, a foot or a medicine.
  "directions cut off before a line that opens as a part does": typed(
    M,
    "Prednisone 10 mg tablet",
    "Take 1 tablet by mouth daily until test",
    "results are back",
    A,
  ),
  "directions cut off before a day's line": typed(
    M,
    "Prednisone 10 mg tablet",
    "Take 1 tablet by mouth daily until you have",
    "surgery on 12/27",
    A,
  ),
  "directions cut off before a part's name": typed(
    M,
    "Omeprazole 20 mg capsule",
    "Take 1 capsule daily for stomach",
    "problems",
    A,
  ),
  "directions cut off before a part's name and more": typed(
    M,
    "Cetirizine 10 mg tablet",
    "Take 1 tablet by mouth daily as needed for seasonal",
    "allergies: max 1 per day",
    A,
  ),
  "directions cut off before a number to call": typed(
    M,
    "Warfarin 5 mg tablet",
    "Take 1 tablet by mouth daily - if bleeding occurs,",
    "call 555-555-0142",
    A,
  ),
  "directions cut off before a medicine's name": typed(
    M,
    "Omeprazole 20 mg capsule",
    "Take 1 capsule by mouth daily while taking",
    "naproxen twice daily",
    A,
  ),
  "directions cut off on a condition, before a medicine's whole line": typed(
    M,
    "Omeprazole 20 mg capsule",
    "Take 1 capsule by mouth daily if taking",
    "Naproxen 500 mg twice daily",
    A,
  ),
  "directions cut off on a limit": typed(M, "Glipizide 5 mg - 1 tablet daily for at least", A),
  "one medicine at two strengths": typed(
    "Lisinopril 10 mg - 1 tablet daily",
    "Lisinopril 20 mg - 1 tablet daily",
    M,
  ),
};
const PAGES = [
  ...[
    ...CORPUS,
    ...HELDOUT,
    ...FRESH,
    ...MEDICATION_PAGES.filter(({ kind }) => kind === "medicationList"),
  ].map(({ id, lines }) => ({ id, lines, once: false })),
  ...Object.entries(ONCE).map(([id, lines]) => ({ id, lines, once: true })),
];
const ALL = process.env.LIST_LAW === "all";
const SEED = Number(process.env.LIST_LAW_SEED ?? 1);
/** How many of a page's places the sample reads. */
const SAMPLE = 1;

describe("more of the page never holds a row by less", () => {
  it("reads pages enough, with every kind of reason on them", () => {
    expect(PAGES.length).toBeGreaterThan(150);
    const kinds = new Set(PAGES.flatMap(({ lines }) => read(lines).flatMap(reasonsOf)));
    expect([...kinds].map((kind) => kind.replace(/:.*/, "")).sort()).toEqual(
      expect.arrayContaining(["aside", "lines", "page", "stopped", "value"]),
    );
  }, 120_000);

  it.each(PAGES.map(({ id, lines, once }, at) => [id, lines, at, once] as const))(
    "whatever innocent thing is added to %s",
    (_, lines, at, once) => {
      const before = read(lines);
      if (!before.length) return;
      const every = moreOf(lines, before);
      const next = seeded(SEED * 100_003 + at);
      // The short lists that once lost a hold are read at every place every time.
      const some =
        ALL || once ? every : Array.from({ length: SAMPLE }, () => every[Math.floor(next() * every.length)]!);
      const lost = some.flatMap(({ what, lines: more, inside }) =>
        freed(before, read(more), inside).map((line) => `${what}: ${line}`),
      );
      expect(lost).toEqual([]);
    },
    ALL ? 600_000 : 60_000,
  );
});
