import { describe, expect, it } from "vitest";
import { PAPER_LISTS, paperListsOf } from "./paperLists.fixture";
import { homeRows, scoreHome } from "./paperScore";
import { h, p, paper, PAPER_DRUGS, PAPERS, t, title } from "./papers.fixture";
import { PAPERS_REACH, REACH_DRUGS } from "./papersReach.fixture";
import { PAPERS_THIRD, THIRD_DRUGS } from "./papersThird.fixture";
import { FRESH_DRUGS, PAPERS_FRESH } from "./papersFresh.fixture";
import { HELDOUT_DRUGS, PAPERS_HELDOUT } from "./papersHeldout.fixture";

// The first set a helper wrote without seeing the rules read 82 of its 208 points unseen; the rules were then
// widened by kind of miss, so it is a fitted set now and is held to like the others. So with the second, which
// read 138 of its 228 points unseen.
const HELDOUT_LISTS = paperListsOf(HELDOUT_DRUGS);
const FRESH_LISTS = paperListsOf(FRESH_DRUGS);
// The third read 168 of its 264 points unseen, and is fitted now too: no set here says how a new paper fares.
// That is measured by blind sets kept outside this repo, written by helpers and scored by a session that writes no
// rules, never fitted to: the last whole ones, 11 and 12 (22 papers, 2026-12-27), had 0 rows wrong and sure, 47 of
// 140 home rows ready and right, and every one of 32 doses given read right, each waiting for a look. Set 13 found
// tables of doses given, with the amount, day and hour in columns of their own, that are read as nothing (B-3474).
const THIRD_LISTS = paperListsOf(THIRD_DRUGS);
/** Our own papers for layouts a fourth set, spent unseen, read nothing of: tables in any order, ticks, sentences. */
const REACH_LISTS = paperListsOf([...PAPER_DRUGS, ...REACH_DRUGS]);
const scores = [
  ...PAPERS.map((paper) => scoreHome(paper, homeRows(paper, PAPER_LISTS), PAPER_LISTS)),
  ...PAPERS_HELDOUT.map((paper) => scoreHome(paper, homeRows(paper, HELDOUT_LISTS), HELDOUT_LISTS)),
  ...PAPERS_FRESH.map((paper) => scoreHome(paper, homeRows(paper, FRESH_LISTS), FRESH_LISTS)),
  ...PAPERS_THIRD.map((paper) => scoreHome(paper, homeRows(paper, THIRD_LISTS), THIRD_LISTS)),
  ...PAPERS_REACH.map((paper) => scoreHome(paper, homeRows(paper, REACH_LISTS), REACH_LISTS)),
];

/**
 * The points each paper has now, short of all of them. A change to the rules may raise a number here (then
 * raise it here too, or take the paper out when it has them all), and may lower none: a paper not named has
 * every point. `PAPERS_TABLE=1` prints what is wrong.
 */
const SHORT: Record<string, number> = {
  // A brand in brackets after a name the list reader takes with it; a Spanish name no list spells; a reason
  // column read into the directions.
  FreshGridGoingHome: 28,
  FreshResumenVisita: 20,
  FreshTransferOrders: 31,
  // The third set read 168 of its 264 points unseen.
  ThirdHospitalPacket: 38,
  ThirdEmergencyHives: 20,
  ThirdClinicAfterVisit: 22,
  ThirdCardiologyVisit: 34,
  ThirdInformeAlta: 27,
};

describe("a paper's medicines for home", () => {
  if (process.env.PAPERS_TABLE === "1")
    process.stderr.write(
      `\n${scores.map((one) => [`${one.id} ${one.right}/${one.of}`, ...one.misses.map((miss) => `    ${miss}`)].join("\n")).join("\n")}\n`,
    );

  it.each(scores.map((score) => [score.id, score] as const))("reads %s no worse than before", (id, score) => {
    expect(score.right).toBeGreaterThanOrEqual(SHORT[id] ?? score.of);
  });

  it("names in its list of short papers only papers that are short", () => {
    const short = Object.fromEntries(
      scores.filter((score) => score.right < score.of).map((score) => [score.id, score.right]),
    );
    expect(SHORT).toEqual(short);
  });

  it("reads no medicine a paper stops or holds as one to take, with no doubt", () => {
    expect(scores.flatMap((score) => score.stoppedSure.map((name) => `${score.id}: ${name}`))).toEqual([]);
  });

  it("leaves a row in doubt whose lines hold a word of stopping its status doesn't say", () => {
    const [paper] = PAPERS;
    const lines = paper!.lines.map((line) =>
      line.text === "1 tablet at bedtime" ? { ...line, text: "1 tablet at bedtime, hold if dizzy" } : line,
    );
    const row = homeRows({ ...paper!, lines }, PAPER_LISTS).find(
      ({ reading }) => reading.values.name === "Atorvastatin",
    );
    expect(row).toMatchObject({ doubt: "unsure", reading: { values: { said: "continue" } } });
  });

  it("keeps a medicine the paper stops beside another form of it that it starts, in either order", () => {
    const read = (...blocks: Parameters<typeof paper>[0][number]) =>
      homeRows(
        { ...PAPERS[0]!, lines: paper([[title("Discharge Instructions"), ...blocks]]) },
        PAPER_LISTS,
      ).map(({ doubt, reading: { values } }) => [
        values.nameRead ?? values.name,
        values.strength,
        values.said,
        !doubt,
      ]);
    const stop = [h("STOP taking these medicines"), p("metoprolol tartrate 25 mg tablet")];
    const start = [
      h("START taking these medicines"),
      p("metoprolol succinate ER 50 mg tablet, take 1 tablet once daily"),
    ];
    for (const blocks of [
      [...stop, ...start],
      [...start, ...stop],
    ]) {
      const rows = read(...blocks);
      expect(rows.map(([, strength, said, sure]) => [strength, said, sure]).sort()).toEqual([
        ["25 mg", "stop", false],
        ["50 mg", "new", false],
      ]);
    }
    const releases = read(
      h("STOP taking these medicines"),
      p("diltiazem SR 120 mg capsule"),
      h("START taking these medicines"),
      p("diltiazem XL 180 mg capsule, take 1 capsule once daily"),
    );
    expect(releases.map(([, strength, said, sure]) => [strength, said, sure]).sort()).toEqual([
      ["120 mg", "stop", false],
      ["180 mg", "new", false],
    ]);
    const dose = read(
      h("STOP taking these medicines"),
      p("lisinopril 10 mg tablet"),
      h("START taking these medicines"),
      p("lisinopril 20 mg tablet, take 1 tablet once daily"),
    );
    expect(dose).toEqual([["Lisinopril", "20 mg", "change", false]]);
  });

  it("never turns words that say not to into directions", () => {
    const rows = homeRows(
      {
        ...PAPERS[0]!,
        lines: [
          { text: "Discharge Instructions" },
          { text: "Medications" },
          { text: "Lisinopril 10 mg tablet Do not take until your follow-up visit" },
        ],
      },
      PAPER_LISTS,
    );
    const said = rows.map(({ doubt, reading: { values } }) => [values.name, values.directions, !!doubt]);
    expect(said).toEqual([["Lisinopril", undefined, true]]);
  });

  it("offers no row for an unticked choice on a paper that ticks others", () => {
    const paper = PAPERS_REACH.find(({ id }) => id === "ReachBoxLines")!;
    const names = homeRows(paper, REACH_LISTS).map(({ reading }) => reading.values.name);
    expect(names).not.toContain("Apixaban");
    expect(names).not.toContain("Lisinopril");
  });

  it("is sure of no choice on a paper that ticks none", () => {
    const paper = PAPERS_REACH.find(({ id }) => id === "ReachBoxLines")!;
    const lines = paper.lines.map((line) => ({ ...line, text: line.text.replace("[x]", "[ ]") }));
    const rows = homeRows({ ...paper, lines }, REACH_LISTS);
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.filter(({ doubt }) => !doubt)).toEqual([]);
  });

  it.each([
    [["Medication", "Continue", "Stop"], 1, "continue"],
    [["Medication", "Continue", "Stop"], 2, "stop"],
    [["Medication", "Stop", "Continue"], 1, "stop"],
    [["Medication", "Stop", "Continue"], 2, "continue"],
    [["Medicamento", "Continuar", "Suspender"], 1, "continue"],
    [["Medicamento", "Continuar", "Suspender"], 2, "stop"],
    [["Medicamento", "Suspender", "Continuar"], 2, "continue"],
  ])("reads the choice marked in a table of the name alone: %j, %i", (heads, marked, said) => {
    const cells = ["Lisinopril 10 mg tablet", "", ""].map((text, i) => (i === marked ? "X" : text));
    const lines = paper([[title("Discharge Instructions"), h("Your medicines"), t(heads, cells)]]);
    const rows = homeRows({ ...PAPERS[0]!, lines }, PAPER_LISTS);
    expect(rows.map(({ reading: { values } }) => [values.name, values.said])).toEqual([["Lisinopril", said]]);
  });

  it("shows both printed lines where the changes and the list disagree on a strength", () => {
    const paper = PAPERS.find(({ id }) => id === "EmergencyVisit")!;
    const lines = paper.lines.map((line) =>
      line.text.startsWith("Amlodipine: lower")
        ? { ...line, text: "Amlodipine: lower your dose from 10 mg to 2.5 mg." }
        : line,
    );
    const row = homeRows({ ...paper, lines }, PAPER_LISTS).find(
      ({ reading }) => reading.values.name === "Amlodipine",
    )!;
    expect(row.doubt).toBe("unsure");
    expect(row.source).toContain("2.5 mg");
    expect(row.source).toContain("amlodipine");
  });
});
