import type { Numbered, SeenLine } from "./gatherLines";

import { describe, expect, it } from "vitest";
import { gatheredLines, gatherLines, NOTHING_GATHERED, NOTHING_NUMBERED, withIds } from "./gatherLines";

const line = (id: string, text: string, y: number, x = 0): SeenLine => ({
  id,
  text,
  box: { x, y, width: 200, height: 20 },
});

/** The lines after each moment's were shown for its milliseconds. */
const watch = (...moments: [lines: SeenLine[], ms: number][]) => {
  let at = 0;
  let state = NOTHING_GATHERED;
  for (const [lines, ms] of moments) {
    state = gatherLines(state, lines, at);
    at += ms;
  }
  return gatheredLines(gatherLines(state, [], at)).map(({ text }) => text);
};

describe("gatherLines", () => {
  it("keeps the steady reading over a flicker, whichever came last", () => {
    expect(
      watch([[line("a", "QTY: 30", 0)], 900], [[line("a", "QTY: 80", 0)], 300], [[line("b", "Q7Y", 90)], 50]),
    ).toEqual(["QTY: 30"]);
  });

  it("counts a line back under a new id once, a piece of it too", () => {
    expect(
      watch(
        [[line("a", "LISINOPRIL 10 MG TABLET", 0), line("b", "REFILLS: 2", 40)], 500],
        [[], 500],
        [[line("c", "LISINOPRIL 10 MG TABLET", 12), line("d", "REFILLS", 52)], 500],
      ),
    ).toEqual(["LISINOPRIL 10 MG TABLET", "REFILLS: 2"]);
  });

  it("joins the pieces of a row as the bottle turns, under one id or several", () => {
    const pieces = ["TAKE 1 TABLET BY", "TABLET BY MOUTH ONCE", "MOUTH ONCE DAILY"];
    const whole = ["TAKE 1 TABLET BY MOUTH ONCE DAILY"];
    expect(watch(...pieces.map((p, i): [SeenLine[], number] => [[line(`${i}`, p, i)], 400]))).toEqual(whole);
    expect(watch(...pieces.map((p, i): [SeenLine[], number] => [[line("a", p, i)], 400]))).toEqual(whole);
  });

  it("keeps two rows with like text apart", () => {
    const rows = [line("a", "TAKE 1 TABLET AT NOON", 0), line("b", "TAKE 1 TABLET AT NIGHT", 25)];
    expect(watch([rows, 500])).toEqual(rows.map((r) => r.text));
    // Never in view together, on rows of their own.
    const refills = line("c", "REFILLS: 2", 50);
    expect(watch([[rows[0]!, refills], 500], [[rows[1]!, refills], 500])).toEqual([
      ...rows.map((r) => r.text),
      "REFILLS: 2",
    ]);
  });

  it("orders lines by the label though the hand drifts, and splits an item of several rows", () => {
    const two = {
      ...line("c", "THIRD LINE\nFOURTH LINE", 360),
      box: { x: 0, y: 360, width: 200, height: 44 },
    };
    expect(
      watch(
        [[line("a", "FIRST LINE", 0), line("b", "SECOND LINE", 30)], 400],
        [[line("b", "SECOND LINE", 330), two], 400],
      ),
    ).toEqual(["FIRST LINE", "SECOND LINE", "THIRD LINE", "FOURTH LINE"]);
  });
});

describe("withIds", () => {
  const plain = (text: string, y: number) => ({ text, box: { x: 0, y, width: 200, height: 20 } });
  const idsAfter = (...moments: ReturnType<typeof plain>[][]) => {
    let state: Numbered = NOTHING_NUMBERED;
    const ids = moments.map((lines) => (state = withIds(state, lines)).lines.map((l) => l.id));
    return ids;
  };

  it("keeps a line's id as it moves a little or is read a letter off", () => {
    expect(
      idsAfter(
        [plain("REFILLS: 2", 0), plain("QTY: 30 TABLETS", 25)],
        [plain("QTY: 3O TABLETS", 29), plain("REFILLS: 2", 4)],
      ),
    ).toEqual([
      ["1", "2"],
      ["2", "1"],
    ]);
  });

  it("gives another line, or one far off, a new id, never one used before", () => {
    expect(idsAfter([plain("REFILLS: 2", 0)], [plain("GABAPENTIN", 0)], [plain("GABAPENTIN", 200)])).toEqual([
      ["1"],
      ["2"],
      ["3"],
    ]);
  });
});
