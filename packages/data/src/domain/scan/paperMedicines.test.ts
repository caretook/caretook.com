import { describe, expect, it } from "vitest";
import { PAPER_LISTS, paperListsOf } from "./paperLists.fixture";
import { homeRows, scoreHome } from "./paperScore";
import { PAPERS } from "./papers.fixture";
import { PAPERS_THIRD, THIRD_DRUGS } from "./papersThird.fixture";
import { FRESH_DRUGS, PAPERS_FRESH } from "./papersFresh.fixture";
import { HELDOUT_DRUGS, PAPERS_HELDOUT } from "./papersHeldout.fixture";

// The first set a helper wrote without seeing the rules read 82 of its 208 points unseen; the rules were then
// widened by kind of miss, so it is a fitted set now and is held to like the others. So with the second, which
// read 138 of its 228 points unseen.
const HELDOUT_LISTS = paperListsOf(HELDOUT_DRUGS);
const FRESH_LISTS = paperListsOf(FRESH_DRUGS);
// The third was read after both widenings and is held as it read then: its numbers say how papers nobody
// fitted the rules to fare.
const THIRD_LISTS = paperListsOf(THIRD_DRUGS);
const scores = [
  ...PAPERS.map((paper) => scoreHome(paper, homeRows(paper, PAPER_LISTS), PAPER_LISTS)),
  ...PAPERS_HELDOUT.map((paper) => scoreHome(paper, homeRows(paper, HELDOUT_LISTS), HELDOUT_LISTS)),
  ...PAPERS_FRESH.map((paper) => scoreHome(paper, homeRows(paper, FRESH_LISTS), FRESH_LISTS)),
  ...PAPERS_THIRD.map((paper) => scoreHome(paper, homeRows(paper, THIRD_LISTS), THIRD_LISTS)),
];

/**
 * The points each paper has now, short of all of them. A change to the rules may raise a number here (then
 * raise it here too, or take the paper out when it has them all), and may lower none: a paper not named has
 * every point. `PAPERS_TABLE=1` prints what is wrong.
 */
const SHORT: Record<string, number> = {
  // A brand in brackets after a name the list reader takes with it; Spanish names no list spells; a reason
  // column read into the directions.
  FreshGridGoingHome: 28,
  FreshResumenVisita: 16,
  FreshTransferOrders: 31,
  // The third set, as it read unseen (168 of its 264 points, and one stopped medicine read as sure, under a
  // heading of stopping nobody knew: any heading over medicines that says to stop them is one now).
  ThirdHospitalPacket: 8,
  ThirdEmergencyHives: 0,
  ThirdClinicAfterVisit: 22,
  ThirdRehabDischarge: 41,
  ThirdSurgeryCenter: 18,
  ThirdCardiologyVisit: 34,
  ThirdInformeAlta: 26,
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
