import type { Numbered, SeenLine } from "./gatherLines";

import { describe, expect, it } from "vitest";
import {
  forgetScanText,
  gatheredLines,
  gatherLines,
  NOTHING_GATHERED,
  NOTHING_NUMBERED,
  rowsApart,
  scanMemo,
  withIds,
} from "./gatherLines";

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
  return gatheredLines(gatherLines(state, [], at), false).map(({ text }) => text);
};

describe("gatherLines", () => {
  it("filling first, makes one row of two readings each cut at one end, its number kept", () => {
    const filled = (...moments: [lines: SeenLine[], ms: number][]) => {
      let at = 0;
      let state = NOTHING_GATHERED;
      for (const [lines, ms] of moments) {
        state = gatherLines(state, lines, at);
        at += ms;
      }
      return gatheredLines(gatherLines(state, [], at), true).map(({ text }) => text);
    };
    const under = line("q", "QTY: 30", 60);
    for (const id of ["a", "b"])
      expect(
        filled(
          [[line("a", "TAKE 2 CAPSULES BY MOUTH EVER", 0), under], 900],
          [[line(id, "XS 2 CAPSULES BY MOUTH EVERY 8", 2), under], 800],
        ),
      ).toEqual(["TAKE 2 CAPSULES BY MOUTH EVERY 8", "QTY: 30"]);
    // Two doses are two rows still.
    expect(
      filled(
        [[line("a", "TAKE ONE TABLET BY MOUTH DAILY", 0), under], 900],
        [[line("b", "TAKE TWO TABLETS BY MOUTH DAILY", 2), under], 800],
      ),
    ).toHaveLength(3);
  });

  it("keeps the steady reading over a flicker, whichever came last", () => {
    expect(
      watch([[line("a", "QTY: 30", 0)], 900], [[line("a", "QTY: 80", 0)], 100], [[line("b", "Q7Y", 90)], 50]),
    ).toEqual(["QTY: 30"]);
  });

  it("keeps two lasting readings that differ in a number, its mark or its unit, under one id or two", () => {
    for (const [one, other] of [
      ["WARFARIN 2.5 MG", "WARFARIN 25 MG"],
      ["TAKE 1/2 TABLET DAILY", "TAKE 12 TABLET DAILY"],
      ["TAKE 1/2 TABLET DAILY", "TAKE 1 2 TABLET DAILY"],
      ["LEVOTHYROXINE 75 MCG", "LEVOTHYROXINE 75 MG"],
      ["TAKE 1 TABLET DAILY", "TAKE 2 TABLETS DAILY"],
      ["TAKE ONE TABLET BY MOUTH ONCE DAILY", "TAKE ONE TABLET BY MOUTH TWICE DAILY"],
      ["WARFARIN 2.5 MG", "25 MG TABLET"],
      ["TAKE 1 1/2 TABLETS DAILY", "TAKE 1/2 TABLETS DAILY"],
      ["TAKE 1 1/2 TABLETS DAILY", "TAKE 1 TABLETS DAILY"],
      ["TAKE 1 TABLET EVERY 12 HOURS", "TAKE 1 TABLET EVERY HOURS"],
    ] as const)
      for (const id of ["a", "b"]) {
        const read = watch([[line("a", one, 0)], 900], [[line(id, other, 0)], 300]);
        expect(read).toHaveLength(2);
        expect(read).toEqual(expect.arrayContaining([one, other]));
      }
    // A letter misread is no other value.
    expect(
      watch([[line("a", "LISINOPRIL TABLET", 0)], 900], [[line("a", "LISINOPRII TABLET", 0)], 300]),
    ).toEqual(["LISINOPRIL TABLET"]);
    expect(
      watch([[line("a", "TAKE 1 TABLET BY MOUTH", 0)], 900], [[line("a", "TAKE 1 TABLFT BY MOUTH", 0)], 300]),
    ).toEqual(["TAKE 1 TABLET BY MOUTH"]);
  });

  it("takes a letter read as a digit inside a word, or a unit read as no unit, for a misreading", () => {
    for (const [right, misread] of [
      ["MAPLE EXAMPLE PHARMACY", "MAPLE EX4MPLE PHARMACY"],
      ["TAKE 1 TABLET BY MOUTH", "TAKE 1 TA8LET BY MOUTH"],
      ["LISINOPRIL 10 MG TABLET", "LISINOPRIL 10 MO TABLET"],
      ["TAKE 1 TABLET BY MOUTH AT BEDTIME", "TAKE 1 TABLET BX MOUTH AT BEDTIME"],
    ] as const)
      for (const id of ["a", "b"])
        expect(watch([[line("a", right, 0)], 900], [[line(id, misread, 0)], 300])).toEqual([right]);
    // A number of its own, a digit beside a word's letters, or another unit, is still another value.
    for (const [one, other] of [
      ["LISINOPRIL 10 MG TABLET", "LISINOPRIL 10 ML TABLET"],
      ["LISINOPRIL 10 MG TABLET", "LISINOPRIL 70 MG TABLET"],
      ["TAKE 1 TABLET BY MOUTH", "TAKE 1 TABLET 8Y MOUTH"],
      ["VITAMIN B12 TABLET DAILY", "VITAMIN B1 TABLET DAILY"],
      ["TAKE 1 TABLET AT 8 AM DAILY", "TAKE 1 TABLET AT 8 PM DAILY"],
    ] as const)
      expect(watch([[line("a", one, 0)], 900], [[line("a", other, 0)], 300])).toHaveLength(2);
  });

  it("takes the same words with one letter of a plain word other, seen for a moment of a long look, for a misreading", () => {
    const seen = (steady: string, other: string, ms: number) =>
      watch([[line("a", steady, 0)], 1000], [[line("a", other, 0)], ms], [[line("a", steady, 0)], 1000]);
    expect(seen("QTY: 30", "QTX: 30", 250)).toEqual(["QTY: 30"]);
    expect(seen("DR. R. PLACEHOLDER", "DR. R. PLACEH0LDER", 250)).toEqual(["DR. R. PLACEHOLDER"]);
    // Seen for long enough, it is a second reading.
    expect(seen("QTY: 30", "QTX: 30", 400)).toHaveLength(2);
  });

  it("never takes a digit, a unit or a word of directions for a misreading, however short or long either lasted", () => {
    // A camera misreads what stands near the bottle's side for as long as it stands there.
    for (const [wrong, right] of [
      ["LISINOPRIL 20 MG TABLET", "LISINOPRIL 10 MG TABLET"],
      ["WARFARIN 7.5 MG", "WARFARIN 2.5 MG"],
      ["INSULIN 5 ML", "INSULIN 5 MG"],
      ["TAKE AT 8 PM", "TAKE AT 8 AM"],
      ["TAKE 7 TABLETS DAILY", "TAKE 1 TABLETS DAILY"],
      ["QTY: 80", "QTY: 30"],
      ["REFILLS: 8", "REFILLS: 3"],
      ["Rx# 6104427", "Rx# 6104421"],
      ["DATE FILLED: 72/04/2026", "DATE FILLED: 12/04/2026"],
      ["TAKE 1 TABLET AT EIGHT", "TAKE 1 TABLET AT NIGHT"],
    ] as const) {
      const read = watch([[line("a", wrong, 0)], 3000], [[line("a", right, 0)], 400]);
      expect(read).toEqual(expect.arrayContaining([wrong, right]));
      expect(watch([[line("a", right, 0)], 3000], [[line("a", wrong, 0)], 400])).toHaveLength(2);
    }
  });

  it("drops a piece whose end the edge of view cut, its last letters read as others", () => {
    const whole = "LISINOPRIL 10 MG TABLET";
    for (const piece of ["TINOPRIL 10 MG TAB3", "UNOPRIL 10 MG TAB", "LISINOPRIL 10 3", "7OPRIL 10 MG TT"])
      expect(watch([[line("a", whole, 0)], 900], [[line("b", piece, 0)], 400])).toEqual([whole]);
    const filled = "DATE FILLED: 12/04/2026";
    for (const piece of ["DATE FILLED: 12/0O", "L04/2026", "TLED: 12/04/2026"])
      expect(watch([[line("a", filled, 0)], 900], [[line("a", piece, 0)], 400])).toEqual([filled]);
  });

  it("never drops a piece that says another number or unit", () => {
    for (const [whole, piece] of [
      ["LISINOPRIL 10 MG TABLET", "LISINOPRIL 16"],
      ["LEVOTHYROXINE 75 MCG TABLET", "LEVOTHYROXINE 75 MG"],
      ["TAKE 1 TABLET BY MOUTH", "2 TABLET BY"],
    ] as const)
      expect(watch([[line("a", whole, 0)], 900], [[line("b", piece, 0)], 400])).toHaveLength(2);
  });

  it("joins two pieces that overlap but for the words the edge cut", () => {
    expect(
      watch([[line("a", "ONCE DAILY IN Y", 0)], 400], [[line("b", "7ILY IN THE MORNING", 0)], 400]),
    ).toEqual(["ONCE DAILY IN THE MORNING"]);
  });

  it("marks the parts of a row that never joined, not two lines side by side", () => {
    const parts = (...moments: SeenLine[][]) => {
      let state = NOTHING_GATHERED;
      moments.forEach((lines, i) => (state = gatherLines(state, lines, i * 500)));
      return gatheredLines(gatherLines(state, [], moments.length * 500), false).map(({ part }) => part);
    };
    const refills = line("c", "REFILLS: 2", 90);
    expect(parts([line("a", "AMLODIPINE", 0), refills], [line("b", "5 MG TABLET", 0), refills])).toEqual([
      true,
      true,
      undefined,
    ]);
    expect(parts([line("a", "QTY: 30", 0), line("b", "REFILLS: 2", 0, 250)])).toEqual([undefined, undefined]);
  });

  it("keeps a bracket at the seam", () => {
    expect(watch([[line("a", "ASPIRIN (81 MG)", 0)], 400], [[line("a", "81 MG DAILY", 0)], 400])).toEqual([
      "ASPIRIN (81 MG) DAILY",
    ]);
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

  it("orders lines by the label though the hand drifts, a row that came late in its place", () => {
    expect(
      watch(
        [[line("a", "FIRST LINE", 0), line("b", "SECOND LINE", 30)], 400],
        [[line("d", "FOURTH LINE", 390), line("b", "SECOND LINE", 330), line("c", "THIRD LINE", 360)], 400],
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

  it("takes the end of a row seen apart, before the row was seen whole, as part of it", () => {
    const start = line("a", "TAKE 1 TABLET BY MOUTH", 100);
    const end = line("b", "ONCE DAILY", 100, 210);
    const whole = "TAKE 1 TABLET BY MOUTH ONCE DAILY";
    expect(watch([[start, end], 400], [[{ ...start, text: whole }], 3000])).toEqual([whole]);
    // Both in view for a moment: two printed rows can't stand in one place.
    const both = [{ ...start, text: whole, box: { ...start.box, width: 410 } }, end];
    expect(watch([[start, end], 400], [both, 100], [[both[0]!], 3000])).toEqual([whole]);
  });

  it("keeps the mark at the seam: 2.5 never becomes 25", () => {
    const turned = (...texts: string[]) =>
      watch(...texts.map((t): [SeenLine[], number] => [[line("a", t, 0)], 300]));
    expect(turned("WARFARIN 2", "WARFARIN 2.5 MG")).toEqual(["WARFARIN 2.5 MG"]);
    expect(turned("WARFARIN 2", "FARIN 2.5 MG TABLET")).toEqual(["WARFARIN 2.5 MG TABLET"]);
    expect(turned("WARFARIN 2.", "FARIN 2.5 MG TABLET")).toEqual(["WARFARIN 2.5 MG TABLET"]);
    expect(turned("DATE FILLED: 12/04", "LED: 12/04/2026")).toEqual(["DATE FILLED: 12/04/2026"]);
    expect(turned("NORCO 5-325", "325 MG")[0]).not.toContain("5325");
  });

  it("never takes a number at a seam for another one, misread: only for one the edge cut", () => {
    for (const [one, other] of [
      ["QTY: 30 TABLETS REFILLS: 2", "ABLETS REFILLS: 12"],
      ["TAKE 1 TABLET EVERY 4", "ET EVERY 12 HOURS"],
      ["LISINOPRIL 20 MG TABLET", "5 MG TABLET"],
      ["REFILLS: 12", "REFILLS: 2"],
    ] as const)
      for (const [first, second] of [
        [900, 300],
        [300, 900],
      ] as const) {
        const read = watch([[line("a", one, 0)], first], [[line("a", other, 0)], second]);
        expect(read).toHaveLength(2);
        expect(read).toEqual(expect.arrayContaining([one, other]));
      }
    // A 1 at the right end is a cut 12.
    expect(
      watch([[line("a", "TAKE 1 TABLET EVERY 1", 0)], 300], [[line("a", "ET EVERY 12 HOURS", 0)], 300]),
    ).toEqual(["TAKE 1 TABLET EVERY 12 HOURS"]);
  });

  it("puts a side with no words in common below, and lines up one that comes back by its words", () => {
    const front = [line("a", "TAKE 1 TABLET BY MOUTH", 0), line("b", "ONCE DAILY", 30)];
    const back = [line("c", "MAY CAUSE DIZZINESS", 14), line("d", "QTY: 30", 44)];
    const said = ["TAKE 1 TABLET BY MOUTH", "ONCE DAILY", "MAY CAUSE DIZZINESS", "QTY: 30"];
    expect(watch([front, 500], [[], 300], [back, 500])).toEqual(said);
    const again = [
      line("e", "TAKE 1 TABLET BY MOUTH", 200),
      line("f", "WITH FOOD", 215),
      line("g", "ONCE DAILY", 230),
    ];
    expect(watch([front, 500], [[], 300], [again, 500])).toEqual([said[0], "WITH FOOD", said[1]]);
  });

  it("keeps two printed lines of which one holds the other's words, seen at once", () => {
    const both = [line("a", "LISINOPRIL-HCTZ 20 MG", 0), line("b", "LISINOPRIL", 60)];
    expect(watch([both, 3000])).toHaveLength(2);
  });
});

describe("a row the edge of view cut", () => {
  const after = (...moments: [lines: SeenLine[], ms: number][]) => {
    let at = 0;
    let state = NOTHING_GATHERED;
    for (const [lines, ms] of moments) {
      state = gatherLines(state, lines, at);
      at += ms;
    }
    return gatheredLines(gatherLines(state, [], at), false).map(({ text, part }) =>
      part ? `${text} (part)` : text,
    );
  };
  const cut = (seen: SeenLine, ...sides: ("cutLeft" | "cutRight")[]): SeenLine => ({
    ...seen,
    ...Object.fromEntries(sides.map((side) => [side, true])),
  });

  it("is a part until it is seen with ends of its own", () => {
    const piece = cut(line("a", "TAKE 1 TAB", 0), "cutRight");
    expect(after([[piece], 900])).toEqual(["TAKE 1 TAB (part)"]);
    expect(after([[piece], 900], [[line("a", "TAKE 1 TABLET BY MOUTH", 0)], 900])).toEqual([
      "TAKE 1 TABLET BY MOUTH",
    ]);
    // Its start was printed there, its end still isn't known.
    expect(after([[cut(line("a", "QTY: 3", 0), "cutRight")], 900])).toEqual(["QTY: 3 (part)"]);
    expect(after([[cut(line("a", "5 MG TABLET", 0), "cutLeft")], 900])).toEqual(["5 MG TABLET (part)"]);
  });

  it("is dropped beside its row seen whole, when the row says all but the word at its cut end", () => {
    const whole = line("a", "DATE FILLED: 12/04/2026", 0);
    // A row above, in view all the time, shows the picture didn't move.
    const above = line("c", "QTY: 30", -40);
    const then = (row: SeenLine, piece: string) =>
      after([[above, row], 900], [[above, cut(line("b", piece, 0), "cutLeft")], 400]).slice(1);
    for (const piece of ["L: 12/04/2026", "0 FILLED: 12/04/2026", "88"])
      expect(then(whole, piece)).toEqual([whole.text]);
    // What it says for sure is another date.
    expect(then(whole, "L: 12/04/2028")).toHaveLength(2);
    // A row not seen whole can't vouch for it.
    expect(then(cut(whole, "cutRight"), "L: 12/04/2026")).toHaveLength(2);
  });
});

describe("filling first, a row the edge of view cut", () => {
  const after = (...moments: [lines: SeenLine[], ms: number][]) => {
    let at = 0;
    let state = NOTHING_GATHERED;
    for (const [lines, ms] of moments) {
      state = gatherLines(state, lines, at);
      at += ms;
    }
    return gatheredLines(gatherLines(state, [], at), true).map(({ text, edge, part }) =>
      edge || part ? `${text} (${part ? "part" : edge})` : text,
    );
  };
  const cut = (seen: SeenLine, ...sides: ("cutLeft" | "cutRight")[]): SeenLine => ({
    ...seen,
    ...Object.fromEntries(sides.map((side) => [side, true])),
  });

  it("says which end every view of it cut, and is never a part", () => {
    expect(after([[cut(line("a", "RX 7741203", 0), "cutRight")], 900])).toEqual(["RX 7741203 (right)"]);
    expect(after([[cut(line("a", "5 MG TABLET", 0), "cutLeft", "cutRight")], 900])).toEqual([
      "5 MG TABLET (both)",
    ]);
  });

  it("says none of an end one view showed whole", () => {
    const row = line("a", "RX 7741203", 0);
    expect(after([[cut(row, "cutRight")], 900], [[row], 400])).toEqual(["RX 7741203"]);
  });

  it("keeps a cut piece beside its row seen whole: what was read is never dropped", () => {
    const above = line("c", "QTY: 30", -40);
    const whole = line("a", "DATE FILLED: 12/04/2026", 0);
    const piece = cut(line("b", "L: 12/04/2026", 0), "cutLeft");
    expect(after([[above, whole], 900], [[above, piece], 400])).toHaveLength(3);
  });
});

// labels1, 2026-12-24: a bottle swept past without a hold showed each row whole for one frame, then cut a letter
// at a time; the cut that lasted longest stood for the row ("ISINOPRIL"), with no doubt on it.
describe("filling first, a row turning out of view", () => {
  /** A row as the reader gives it, followed from frame to frame as the scan does (`withIds`). */
  const sweep = (frames: [texts: string[], ms: number][]) => {
    let at = 0;
    let state = NOTHING_GATHERED;
    let numbered = NOTHING_NUMBERED;
    for (const [texts, ms] of frames) {
      numbered = withIds(
        numbered,
        texts.map((text, row) => ({ text, box: { x: 0, y: row * 30, width: text.length * 10, height: 20 } })),
      );
      state = gatherLines(state, numbered.lines, at);
      at += ms;
    }
    return gatheredLines(gatherLines(state, [], at), true).map(({ text }) => text);
  };
  /** `row` losing a letter at its left every 300 ms, after one frame whole. */
  const turningAway = (row: string, cuts: number): [string[], number][] => [
    [[row, "QTY: 30"], 100],
    ...Array.from({ length: cuts }, (_, i): [string[], number] => [
      [row.slice(i + 1).trim(), "QTY: 30"],
      300,
    ]),
  ];

  it("stands as it was seen whole, though each cut of it lasted longer", () => {
    expect(sweep(turningAway("LISINOPRIL 20 MG TABLET", 6))).toEqual(["LISINOPRIL 20 MG TABLET", "QTY: 30"]);
    // A cut that starts with a stroke ("I") is no misreading of the one after it.
    expect(sweep(turningAway("INSULIN LISPRO 100 UNITS/ML", 4))[0]).toBe("INSULIN LISPRO 100 UNITS/ML");
  });

  it("wider than the view, is joined from its first letters on, seen for one frame", () => {
    const row = "TAKE 1 CAPSULE BY MOUTH EVERY 12 HOURS";
    const view = 30;
    const frames = Array.from({ length: row.length - view + 1 }, (_, i): [string[], number] => [
      [row.slice(i, i + view).trim()],
      i ? 300 : 100,
    ]);
    expect(sweep(frames)).toEqual([row]);
  });

  it("is still nothing when it flickered and no cut of it followed", () => {
    expect(
      sweep([
        [["QTY: 30"], 900],
        [["QTY: 30", "LISINOPRIL 20 MG TABLET"], 100],
        [["QTY: 30"], 900],
      ]),
    ).toEqual(["QTY: 30"]);
  });
});

describe("a row coming back into view", () => {
  it("doesn't take the id of the row under it", () => {
    const at = (text: string, y: number, x = 0) => ({
      text,
      box: { x, y, width: text.length * 10, height: 20 },
    });
    const one = withIds(NOTHING_NUMBERED, [at("TABLET DAILY", 26)]);
    const two = withIds(one, [at("Y", 0), at("1 TABLET DAILY", 26)]);
    expect(two.lines.map((l) => l.id)).toEqual(["2", "1"]);
  });
});

describe("rowsApart", () => {
  it("gives each row of an item an even part of its place", () => {
    const box = { x: 5, y: 100, width: 300, height: 60 };
    expect(rowsApart({ id: "a", text: "RX# 4420917\n\nQTY: 30", box })).toEqual([
      { text: "RX# 4420917", box: { ...box, y: 100, height: 20 } },
      { text: "QTY: 30", box: { ...box, y: 140, height: 20 } },
    ]);
  });
});

describe("scanned text kept while a scan runs", () => {
  it("is gone from every place that kept an answer by it once the scan ends", () => {
    const one = scanMemo<number>();
    const other = scanMemo<string>();
    one.set("LISINOPRIL 10 MG", 1);
    other.set("TAKE 1 TABLET DAILY", "kept");
    forgetScanText();
    expect([one.size, other.size]).toEqual([0, 0]);
    // The places themselves stay, for the next scan.
    one.set("ASPIRIN 81 MG", 2);
    expect(one.get("ASPIRIN 81 MG")).toBe(2);
  });
});
