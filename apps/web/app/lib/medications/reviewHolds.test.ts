import type { ScanLine, ScanRow } from "@caretook/data/domain";
import type { Waved } from "../scan/asideRows";
import type { Hold, ReviewRow, ReviewRules } from "../scan/reviewRows";

import {
  contactsTarget,
  genericOfDrug,
  matchDrug,
  medicationListTarget,
  nearDrug,
  nearestDrugs,
} from "@caretook/data/domain";
import { CORPUS, FRESH, HELDOUT } from "@caretook/data/scan-corpus";
import { CONTACT_PAGES, MEDICATION_PAGES } from "@caretook/data/scan-pages";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { answerHeading, headingsOf, unwaveAside, waveAside } from "../scan/asideRows";
import {
  doneRow,
  editRow,
  holdsOf,
  reviewRows,
  settleAll,
  settleRow,
  tickAllOf,
  tickRow,
  tickRows,
} from "../scan/reviewRows";
import { listedNames, nameLists } from "./drugNames";

// THE RULE of the review, as one test: the app ticks a row only when every reason that held it has been
// answered by an act that names that reason. Every made-up page is read, and then a person does everything a
// person can (wave off the aside, undo that, type a value, take one as read, Done, tick, untick, Tick all), in
// orders drawn from a fixed seed. Beside the code this keeps its own count of each row's reasons, from what the
// rules read and from the acts alone, and after every act the two must agree: no reason lost, and no tick of
// the app's on a row with one left.

const { names } = nameLists(
  listedNames(readFileSync(new URL("./data/drugNames.txt", import.meta.url), "utf8")),
);
const medications = medicationListTarget({
  matchName: (text: string) => matchDrug(text, names),
  nearestNames: (text: string) => nearestDrugs(text, names),
  genericOf: (name: string) => genericOfDrug(name, names),
  nearName: (text: string) => nearDrug(text, names),
  passes: [],
  now: () => new Date("2026-12-23T18:00:00Z"),
});
const contacts = contactsTarget();

type Found = readonly ScanRow<string>[];
const typed = (...lines: string[]): ScanLine[] => lines.map((text) => ({ text }));
const paged = (...pages: string[][]): ScanLine[] =>
  pages.flatMap((lines, page) => lines.map((text) => ({ text, page })));

/** Pages whose holds once went missing, beside the fixtures: an aside, an order unproved, a state, two pages. */
const MORE: Record<string, ScanLine[]> = {
  aside: typed(
    "Lisinopril 10 mg - 1 tablet daily",
    "Metformin 500 mg - 1 tablet twice daily",
    "Atorvastatin 20 mg - 1 tablet at bedtime",
    "Glipizide 5 mg",
    "Bring this page to every visit",
  ),
  asideAndOrder: paged(
    ["She likes the garden in spring", "Lisinopril 10 mg", "Take 1 tablet daily", "Levothyroxine 50 mcg"],
    ["Metformin 500 mg", "Take 1 tablet twice daily", "Atorvastatin 20 mg", "Take 1 tablet at bedtime"],
  ),
  asideAndTaper: typed(
    "Atorvastatin 20 mg tablet Take 1 tablet at bedtime",
    "Lisinopril 10 mg tablet Take 1 tablet daily",
    "Her sister visits on the weekend with the grandkids",
    "Zorvex 5 mg tablet Take 1 tablet daily, taper",
    "Metformin 500 mg tablet Take 1 tablet twice daily",
  ),
  sentence: typed(
    "Lisinopril 10 mg tablet Take 1 tablet daily",
    "Metformin 500 mg tablet",
    "Atorvastatin 20 mg tablet Take 1 tablet at bedtime",
    "She never started metformin.",
  ),
  state: typed(
    "Lisinopril 10 mg - 1 tablet daily",
    "Metformin 500 mg",
    "Warfarin 5 mg - 1 tablet daily",
    "The last one was stopped in March",
  ),
  twice: typed(
    "Lisinopril 10 mg - 1 tablet daily",
    "Lisinopril 20 mg - 1 tablet daily",
    "Metformin 500 mg - 1 tablet twice daily",
    "Keep out of the sun",
  ),
};

const PAGES: { id: string; found: Found }[] = [
  ...[
    ...CORPUS,
    ...HELDOUT,
    ...FRESH,
    ...MEDICATION_PAGES.filter(({ kind }) => kind === "medicationList"),
  ].map(({ id, lines }) => ({ id, found: medications.readRows({ lines, barcodes: [] }) })),
  ...Object.entries(MORE).map(([id, lines]) => ({
    id,
    found: medications.readRows({ lines, barcodes: [] }),
  })),
  ...CONTACT_PAGES.map(({ id, lines }) => ({
    id: `contacts ${id}`,
    found: contacts.readRows({ lines, barcodes: [] }),
  })),
].filter(({ found }) => found.length > 0);

/** A name the group has already, and what the rows are compared by. */
const HERE = "Aspirin";
const RULES: ReviewRules<string> = {
  name: "name",
  isHere: ({ name }) => (name === HERE ? "here" : false),
  same: ({ name, strength }) => (name ? `${name.toLowerCase()}|${(strength ?? "").toLowerCase()}` : ""),
};

/** A small generator with a seed: the same acts every run. */
const seeded = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

/** What the rules read of a row: the reasons nobody has answered yet, each under the act that answers it. */
const reasonsOf = (row: ScanRow<string>): Set<string> => {
  const reasons = new Set<string>(row.reading.unsure.map((key) => `value:${key}`));
  if (row.doubt === "unsure" && !(row.byField && row.reading.unsure.length)) reasons.add("lines");
  if (row.doubt === "stopped" || row.doubt === "past") reasons.add(row.doubt);
  // A page's aside alone is one tap's to answer; any other hold of the page's is nobody's but the person's
  // own tick, and so is the page's hold on a row that has a doubt of its own beside it.
  const wavable = row.doubt === "page" && row.why?.kind === "aside" && !row.why.order;
  // A heading over the row is the person's to answer, once a heading: only their Yes ends its hold.
  const headed = row.doubt === "page" && row.why?.kind === "heading";
  if (wavable) reasons.add("aside");
  else if (headed) reasons.add("heading");
  else if (row.doubt === "page" || (row.doubt && row.why)) reasons.add("page");
  return reasons;
};
const said = (reason: string): Hold =>
  reason === "aside" || reason === "heading" ? "page" : (reason as Hold);

type State = {
  rows: ReviewRow<string>[];
  waved: Waved | null;
  /** The model: each row's reasons left, and whether its tick is the person's own. */
  reasons: Set<string>[];
  own: boolean[];
};

const VALUES = ["Aspirin", "Lisinopril", "Zorvex", "10 mg", "", "1 tablet daily"];

function play(found: Found, seed: number, acts: number) {
  const next = seeded(seed);
  const pick = <T>(from: readonly T[]) => from[Math.floor(next() * from.length)]!;
  const state: State = {
    rows: reviewRows(found, RULES),
    waved: null,
    reasons: found.map(reasonsOf),
    own: found.map(() => false),
  };
  const log: string[] = [];
  const check = () => {
    const seen = new Set<string>();
    for (const row of state.rows) {
      const key = RULES.same(row.values);
      const twice = key !== "" && seen.has(key);
      seen.add(key);
      const left = [
        ...state.reasons[row.id]!,
        ...(row.values.name?.trim() ? [] : ["name"]),
        ...(RULES.isHere(row.values) ? ["here"] : []),
        ...(twice ? ["twice"] : []),
      ];
      const told = holdsOf(row, RULES);
      // No reason lost: what the acts have not answered, the row still says.
      for (const reason of left)
        if (!told.includes(said(reason)))
          throw new Error(
            `row ${row.id} lost "${reason}" (says ${told.join(", ") || "nothing"}) after: ${log.join("; ")}`,
          );
      // No tick of the app's on a row with a reason left.
      if (row.ticked && !state.own[row.id] && left.length)
        throw new Error(
          `row ${row.id} is ticked by the app with "${left.join(", ")}" left after: ${log.join("; ")}`,
        );
      if (!row.ticked) state.own[row.id] = false;
    }
  };
  check();
  for (let step = 0; step < acts; step++) {
    const row = pick(state.rows);
    const act = pick([
      "wave",
      "undo",
      "answer",
      "edit",
      "settle",
      "settleAll",
      "done",
      "tick",
      "tick",
      "tickAll",
    ] as const);
    if (act === "wave" && !state.waved) {
      const after = waveAside(found, state.rows, RULES);
      if (!after.waved) continue;
      log.push("wave");
      state.rows = after.rows;
      state.waved = after.waved;
      for (const reasons of state.reasons) reasons.delete("aside");
    } else if (act === "answer") {
      const headings = headingsOf(found);
      if (!headings.length) continue;
      const heading = pick(headings);
      const answer = pick(["yes", "no", null] as const);
      log.push(`answer ${heading.lines.join(" / ")}: ${answer ?? "taken back"}`);
      state.rows = answerHeading(found, state.rows, RULES, heading, answer);
      // No row under an unanswered or a No heading is ever ticked by the app: only Yes ends the heading's hold.
      for (const id of heading.ids)
        if (found[id]!.doubt === "page") state.reasons[id]![answer === "yes" ? "delete" : "add"]("heading");
    } else if (act === "undo" && state.waved) {
      log.push("undo");
      for (const id of state.waved.ids) state.reasons[id]!.add("aside");
      state.rows = unwaveAside(state.rows, state.waved);
      state.waved = null;
    } else if (act === "edit") {
      const key = pick(["name", "strength", "directions", ...row.unsure]);
      const value = pick(VALUES);
      log.push(`edit ${row.id}.${key}=${value || "(empty)"}`);
      state.rows = editRow(state.rows, row.id, key, value, RULES);
      state.reasons[row.id]!.delete(`value:${key}`);
    } else if (act === "settle" && row.unsure.length) {
      const key = pick(row.unsure);
      log.push(`settle ${row.id}.${key}`);
      state.rows = settleRow(state.rows, row.id, key, RULES);
      state.reasons[row.id]!.delete(`value:${key}`);
    } else if (act === "settleAll") {
      const ids = new Set(state.rows.filter(() => next() < 0.5).map((one) => one.id));
      const value = pick(VALUES.filter(Boolean));
      log.push(`settleAll strength=${value} for ${[...ids].join(",")}`);
      state.rows = settleAll(state.rows, ids, "strength", value, RULES);
      for (const id of ids) state.reasons[id]!.delete("value:strength");
    } else if (act === "done") {
      log.push(`done ${row.id}`);
      state.rows = doneRow(state.rows, row.id, RULES);
      // Done is the person's look at all of the row: its values and its lines. Its tick is their own.
      for (const reason of [...state.reasons[row.id]!])
        if (reason.startsWith("value:") || reason === "lines") state.reasons[row.id]!.delete(reason);
      state.own[row.id] = true;
    } else if (act === "tick") {
      log.push(`tick ${row.id}`);
      state.rows = tickRow(state.rows, row.id, RULES);
      state.own[row.id] = true;
    } else if (act === "tickAll") {
      const ids = tickAllOf(state.rows, RULES, 1)?.ids ?? [];
      if (!ids.length) continue;
      log.push(`tick all ${ids.join(",")}`);
      // It takes no row with a reason left: `check` holds it to that, for its ticks are not yet the person's.
      state.rows = tickRows(state.rows, ids, true);
      check();
      for (const id of ids) state.own[id] = true;
    } else continue;
    check();
  }
}

describe("the app ticks a row only when every reason that held it has been answered", () => {
  it("reads pages with every kind of hold", () => {
    const kinds = new Set(PAGES.flatMap(({ found }) => found.flatMap((row) => [...reasonsOf(row)])));
    expect([...kinds].map((kind) => kind.replace(/:.*/, "")).sort()).toEqual(
      expect.arrayContaining(["aside", "heading", "lines", "page", "stopped", "value"]),
    );
    expect(PAGES.length).toBeGreaterThan(100);
  });

  it.each(PAGES.map(({ id, found }, at) => [id, found, at] as const))(
    "whatever a person does on %s",
    (_, found, at) => {
      // More goes of it where a tap can answer something: an aside to wave off and to bring back.
      const runs = found.some((row) => reasonsOf(row).has("aside") || reasonsOf(row).has("heading"))
        ? 200
        : 12;
      for (let run = 0; run < runs; run++) play(found, at * 1000 + run, 30);
    },
  );
});

// The same rule before the review opens: what the page's rules hold, more of the page never frees. A row's hold
// is as strong as the least act that answers it: none (it opens ticked), one value typed (`byField`), one tap
// on the aside, or the person's own look. Lists with each kind of hold are read alone, and again with an
// innocent line put at every place in them, on a page behind them, and before a second page of medicines: no
// row may come out held by less.
const strengthOf = (row: ScanRow<string>) =>
  !row.doubt
    ? 0
    : row.doubt === "unsure" && row.byField
      ? 1
      : row.doubt === "page" && row.why?.kind === "aside" && !row.why.order
        ? 2
        : 3;
const keyOf = ({ reading: { values } }: ScanRow<string>) =>
  `${values.name ?? values.nameRead ?? ""}|${values.strength ?? ""}`.toLowerCase();
const INNOCENT = "Her sister visits on the weekend with the grandkids";
/** Each list's pages, as typed. */
const HELD: Record<string, string[][]> = {
  "a line that may be said of the row above": [
    [
      "Atorvastatin 20 mg tablet Take 1 tablet at bedtime",
      "Lisinopril 10 mg tablet Take 1 tablet daily",
      "Zorvex 5 mg tablet Take 1 tablet daily, taper",
      "Metformin 500 mg tablet Take 1 tablet twice daily",
    ],
  ],
  "an order of directions nobody can prove, over two pages": [
    ["Lisinopril 10 mg", "Take 1 tablet daily", "Levothyroxine 50 mcg"],
    ["Metformin 500 mg", "Take 1 tablet twice daily", "Atorvastatin 20 mg", "Take 1 tablet at bedtime"],
  ],
  "a line that went on in a row's directions": [
    [
      "Metformin 500 mg - 1 tablet twice daily",
      "Lisinopril 10 mg tablet Take 1 tablet daily",
      "for one week only",
    ],
  ],
  "words after a row's directions that may be said of any row": [
    ["Metformin 500 mg - 1 tablet twice daily", "Lisinopril 10 mg - 1 tablet daily - not hers"],
  ],
  "a sentence about a listed medicine": [
    [
      "Lisinopril 10 mg tablet Take 1 tablet daily",
      "Metformin 500 mg tablet",
      "Atorvastatin 20 mg tablet Take 1 tablet at bedtime",
      "She never started metformin.",
    ],
  ],
  "a sentence about a combination's first part": [
    [
      "Losartan-HCTZ 50-12.5 mg tablet Take 1 tablet daily",
      "Metformin 500 mg tablet Take 1 tablet twice daily",
      "She started losartan 50 mg daily.",
    ],
  ],
  "times of day over the rows": [
    [
      "BREAKFAST",
      "Lisinopril 10 mg - 1 tablet daily",
      "BEDTIME",
      "Metformin 500 mg - 1 tablet daily (sugar)",
    ],
  ],
  "directions that speak of another medicine": [
    [
      "Atorvastatin 20 mg tablet Take 1 tablet at bedtime",
      "Lisinopril 10 mg tablet Take 1 tablet daily (pressure). Please remember the furosemide is taken every morning",
    ],
  ],
  "a stopped part and a word of state": [
    ["Current medications", "Lisinopril 10 mg - 1 tablet daily", "Metformin 500 mg - 1 tablet twice daily"],
    ["Stopped", "Warfarin 5 mg - 1 tablet daily", "The last one was stopped in March"],
  ],
  "one medicine at two strengths": [
    [
      "Lisinopril 10 mg - 1 tablet daily",
      "Lisinopril 20 mg - 1 tablet daily",
      "Metformin 500 mg - 1 tablet daily",
    ],
  ],
};
const linesOf = (pages: readonly string[][]): ScanLine[] =>
  pages.length > 1 ? paged(...pages.map((page) => [...page])) : typed(...pages[0]!);
/** The list with the innocent line at each place in turn, on a page behind it, and before a page of medicines. */
const longerOf = (pages: readonly string[][]): ScanLine[][] => [
  ...pages.flatMap((page, at) =>
    Array.from({ length: page.length + 1 }, (_, place) =>
      linesOf(
        pages.map((one, i) => (i === at ? [...one.slice(0, place), INNOCENT, ...one.slice(place)] : one)),
      ),
    ),
  ),
  paged(...pages, [INNOCENT]),
  paged(...pages, [INNOCENT, "Zolpidem 5 mg - 1 tablet at bedtime", "Tamsulosin 0.4 mg - 1 capsule daily"]),
];

describe("more of the page never frees a row the page held", () => {
  it.each(Object.keys(HELD))("%s", (id) => {
    const alone = medications.readRows({ lines: linesOf(HELD[id]!), barcodes: [] }) as Found;
    // The list is one that holds something: else this proves nothing.
    expect(alone.some((row) => strengthOf(row) === 3)).toBe(true);
    const freed: string[] = [];
    for (const lines of longerOf(HELD[id]!)) {
      const longer = medications.readRows({ lines, barcodes: [] }) as Found;
      for (const row of alone) {
        const now = longer.filter((one) => keyOf(one) === keyOf(row));
        const least = Math.min(...now.map(strengthOf));
        if (least < strengthOf(row))
          freed.push(
            `${keyOf(row)} ${strengthOf(row)} -> ${least} in: ${lines.map((line) => line.text).join(" / ")}`,
          );
      }
    }
    expect(freed).toEqual([]);
  });
});
