import type { PageRow } from "./pageRows";
import type { ScanLine } from "./scanText";

import { describe, expect, it } from "vitest";
import { linesAsRead, pageEntries, pageRows } from "./pageRows";
import { level } from "./scanText";

/** A line printed at a column and a row of a made-up page: 10 wide a letter, rows 24 apart. */
const at = (x: number, y: number, text: string): ScanLine => ({
  text,
  box: { x, y: y * 24, width: text.length * 10, height: 18 },
});

/** The page as a phone held at an angle sees it: turned, its rows fanning out, each line saying its own lean. */
const photographed = (lines: readonly ScanLine[], turn: number, fan: number): ScanLine[] =>
  level(
    lines.map((line) => {
      const { x, y, width, height } = line.box!;
      const [cx, cy] = [x + width / 2, y + height / 2];
      const lean = fan * (cy - 200);
      const down = cy + Math.tan(lean) * (cx - 300);
      const tilt = turn + lean;
      const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
      const [px, py] = [cx * cos - down * sin, down * cos + cx * sin];
      return { text: line.text, tilt, box: { x: px - width / 2, y: py - height / 2, width, height } };
    }),
  );

const shuffled = <Item>(items: readonly Item[]) => items.map((_, i) => items[(i * 7 + 3) % items.length]!);
const texts = (rows: readonly PageRow[]) => rows.map((one) => one.text);
const opens = (text: string) => /^(?:Alpha|Bravo|Charlie|Delta|Echo|Foxtrot)\b/.test(text) && "entry";

const TABLE = [
  at(0, 0, "Name"),
  at(200, 0, "Strength"),
  at(320, 0, "How to take it"),
  at(0, 1, "Alpha"),
  at(200, 1, "10 mg"),
  at(320, 1, "one each morning"),
  at(0, 2, "Bravo"),
  at(200, 2, "500 mg"),
  at(320, 2, "one with breakfast"),
  at(320, 3, "and one with supper"),
  at(0, 4, "Charlie"),
  at(200, 4, "5 mg"),
  at(320, 4, "one at bedtime"),
];
const TABLE_ROWS = [
  "Name Strength How to take it",
  "Alpha 10 mg one each morning",
  "Bravo 500 mg one with breakfast",
  "and one with supper",
  "Charlie 5 mg one at bedtime",
];

describe("pageRows", () => {
  it("puts lines given in any order back as printed", () => {
    expect(texts(pageRows({ lines: shuffled(TABLE) }, opens))).toEqual(TABLE_ROWS);
  });

  it("keeps a table's rows whole on a page photographed at an angle", () => {
    const rows = pageRows({ lines: shuffled(photographed(TABLE, 0.2, 0.0004)) }, opens);
    expect(texts(rows)).toEqual(TABLE_ROWS);
    expect(rows.some((one) => one.unsure)).toBe(false);
  });

  it("levels a leaning page whose lines say no lean, from the lines themselves", () => {
    const leaning = TABLE.map((line) => ({
      ...line,
      box: { ...line.box!, y: line.box!.y + line.box!.x * 0.045 },
    }));
    const rows = pageRows({ lines: shuffled(leaning) }, opens);
    expect(texts(rows)).toEqual(TABLE_ROWS);
    expect(rows.some((one) => one.unsure)).toBe(false);
  });

  it("says so when a line stands level with two entries, and gives it to the nearer", () => {
    const rows = pageRows(
      {
        lines: [
          at(0, 1, "Alpha"),
          at(200, 1, "10 mg"),
          at(0, 2, "Bravo"),
          at(200, 2, "500 mg"),
          // Between the two rows, a little nearer the second.
          at(320, 1.52, "one with breakfast"),
          at(0, 4, "Charlie"),
          at(200, 4, "5 mg"),
        ],
      },
      opens,
    );
    expect(rows.map((one) => [one.text, one.unsure ?? false])).toEqual([
      ["Alpha 10 mg", true],
      ["Bravo 500 mg one with breakfast", true],
      ["Charlie 5 mg", false],
    ]);
  });

  it("reads two lists side by side one after the other, level or not", () => {
    const left = [
      at(0, 0, "Alpha 10 mg"),
      at(0, 1, "one a day"),
      at(0, 2, "Bravo 20 mg"),
      at(0, 3, "two a day"),
    ];
    const level = [
      at(300, 0, "Charlie 5 mg"),
      at(300, 1, "at night"),
      at(300, 2, "Delta 1 mg"),
      at(300, 3, "at noon"),
    ];
    const read = ["Alpha 10 mg", "one a day", "Bravo 20 mg", "two a day"];
    expect(texts(pageRows({ lines: shuffled([...left, ...level]) }, opens))).toEqual([
      ...read,
      "Charlie 5 mg",
      "at night",
      "Delta 1 mg",
      "at noon",
    ]);
    // The right list half a row lower: every line is level with two of the other's.
    const lower = level.map((line) => ({ ...line, box: { ...line.box!, y: line.box!.y + 11 } }));
    const rows = pageRows({ lines: shuffled([...left, ...lower]) }, opens);
    expect(texts(rows).slice(0, 4)).toEqual(read);
    expect(texts(rows).slice(4)).toEqual(["Charlie 5 mg", "at night", "Delta 1 mg", "at noon"]);
    expect(rows.some((one) => one.unsure)).toBe(false);
  });

  it("leaves a heading over both lists where it stands, and a table with one column of entries whole", () => {
    const page = [
      at(100, 0, "Everything taken at home, as of this month"),
      at(0, 1, "Alpha 10 mg"),
      at(300, 1, "Charlie 5 mg"),
      at(0, 2, "Bravo 20 mg"),
      at(300, 2, "Delta 1 mg"),
    ];
    expect(texts(pageRows({ lines: page }, opens))).toEqual([
      "Everything taken at home, as of this month",
      "Alpha 10 mg",
      "Bravo 20 mg",
      "Charlie 5 mg",
      "Delta 1 mg",
    ]);
    // Without entries on both sides there is no telling two lists from a table: rows stay rows.
    expect(texts(pageRows({ lines: page }))).toEqual([
      "Everything taken at home, as of this month",
      "Alpha 10 mg Charlie 5 mg",
      "Bravo 20 mg Delta 1 mg",
    ]);
  });

  it("reads two entries side by side, each with its own lines under it, one after the other", () => {
    const cards = [
      at(0, 0, "Alpha 10 mg"),
      at(300, 0, "Charlie 5 mg"),
      at(0, 1, "one a day"),
      at(300, 1, "at night"),
    ];
    expect(texts(pageRows({ lines: shuffled(cards) }, opens))).toEqual([
      "Alpha 10 mg",
      "one a day",
      "Charlie 5 mg",
      "at night",
    ]);
    // One entry beside a cell that opens nothing under it is a table's row still.
    const row = [at(0, 0, "Alpha 10 mg"), at(300, 0, "Charlie 5 mg"), at(0, 1, "one a day")];
    expect(texts(pageRows({ lines: row }, opens))).toEqual(["Alpha 10 mg Charlie 5 mg", "one a day"]);
  });

  it("reads a cell set in the middle of a taller one as one row, its lines in order", () => {
    const tall = [
      at(320, 0, "one with breakfast"),
      { ...at(0, 0, "Alpha"), box: { x: 0, y: 12, width: 50, height: 18 } },
      { ...at(200, 0, "10 mg"), box: { x: 200, y: 12, width: 50, height: 18 } },
      at(320, 1, "and one with supper"),
    ];
    expect(texts(pageRows({ lines: shuffled(tall) }, opens))).toEqual([
      "Alpha 10 mg one with breakfast and one with supper",
    ]);
  });

  it("keeps typed lines as they are, a tab parting cells", () => {
    const rows = pageRows(
      { lines: [{ text: "Alpha\t10 mg\t\tone a day" }, { text: "  and more  " }] },
      opens,
    );
    expect(rows.map((one) => one.cells.map((cell) => cell.text))).toEqual([
      ["Alpha", "10 mg", "one a day"],
      ["and more"],
    ]);
  });
});

describe("pageEntries", () => {
  const starts = (one: PageRow) => !!opens(one.text);
  const said = (lines: readonly ScanLine[], alone?: (one: PageRow) => boolean) =>
    pageEntries(pageRows({ lines }, opens), starts, alone).map((part) =>
      "entry" in part ? linesAsRead(part.entry).map(({ line }) => line.text) : `(${part.other.text})`,
    );

  it("gives an entry the wrapped lines under it, and none what stands before the first", () => {
    expect(said(TABLE)).toEqual([
      "(Name Strength How to take it)",
      ["Alpha", "10 mg", "one each morning"],
      ["Bravo", "500 mg", "one with breakfast", "and one with supper"],
      ["Charlie", "5 mg", "one at bedtime"],
    ]);
  });

  it("takes a heading after a clear space as no entry's, and a footer far below", () => {
    const page = [
      at(0, 0, "Alpha 10 mg"),
      at(0, 1, "one a day"),
      at(0, 2.8, "Taken only when needed"),
      at(0, 3.8, "Bravo 20 mg"),
      at(0, 4.8, "two a day"),
      at(0, 9, "Printed for the family"),
    ];
    expect(said(page)).toEqual([
      ["Alpha 10 mg", "one a day"],
      "(Taken only when needed)",
      ["Bravo 20 mg", "two a day"],
      "(Printed for the family)",
    ]);
  });

  it("gives a tall cell's first line to the entry set in its middle, not the one above", () => {
    const page = [
      at(0, 0, "Alpha"),
      at(320, 0, "one each morning"),
      // Three lines beside "Bravo", which stands level with the second.
      at(320, 1.6, "one with breakfast,"),
      at(0, 2.6, "Bravo"),
      at(320, 2.6, "one with lunch"),
      at(320, 3.6, "and one with supper"),
    ];
    expect(said(page)).toEqual([
      ["Alpha", "one each morning"],
      ["Bravo", "one with breakfast,", "one with lunch", "and one with supper"],
    ]);
  });

  it("leaves out a row the caller says stands alone", () => {
    const page = [at(0, 0, "Alpha 10 mg"), at(0, 1, "Page 1 of 2"), at(0, 2, "Bravo 20 mg")];
    expect(said(page, (one) => one.text.startsWith("Page"))).toEqual([
      ["Alpha 10 mg"],
      "(Page 1 of 2)",
      ["Bravo 20 mg"],
    ]);
  });
});

describe("each page of a file by its own lean", () => {
  /** A page held at an angle, as the camera gives it: not yet levelled. */
  const held = (lines: readonly ScanLine[], turn: number): ScanLine[] =>
    lines.map((line) => {
      const { x, y, width, height } = line.box!;
      const [cx, cy] = [x + width / 2 - 300, y + height / 2 - 150];
      const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
      return {
        text: line.text,
        tilt: turn,
        box: {
          x: 300 + cx * cos - cy * sin - width / 2,
          y: 150 + cy * cos + cx * sin - height / 2,
          width,
          height,
        },
      };
    });
  /** A pharmacy label's lines, and a page of labels far from their values: a row off is another's value. */
  const LABEL = [
    at(0, 0, "MAPLE EXAMPLE PHARMACY"),
    at(0, 1, "Alpha 10 mg tablets"),
    at(0, 2, "Take one tablet each morning"),
    at(0, 3, "Qty 30"),
    at(540, 3, "Refills 2"),
    at(0, 4, "Rx 0000000"),
    at(540, 4, "Filled 03/04/2026"),
  ];
  const FAR = [
    at(0, 0, "Reported"),
    at(540, 0, "2026-03-06"),
    at(0, 1, "Collected"),
    at(540, 1, "2026-03-04"),
    at(0, 2, "Received"),
    at(540, 2, "2026-03-05"),
    at(0, 3, "Bravo 500 mg one with breakfast"),
  ];
  const LIST = Array.from({ length: 9 }, (_, i) => at(0, i, `Delta ${i + 1} mg one each evening with food`));
  const PAGES = { table: TABLE, label: LABEL, far: FAR, list: LIST };
  const on = (lines: readonly ScanLine[], page: number) => lines.map((line) => ({ ...line, page }));
  const rowsOn = (lines: readonly ScanLine[], page: number) =>
    texts(pageRows({ lines: level(lines) }, opens).filter((row) => (row.cells[0]!.page ?? 0) === page));

  it("reads a page the same beside a page held another way, before it or behind it", () => {
    const wrong: string[] = [];
    for (const [a, A] of Object.entries(PAGES))
      for (const [b, B] of Object.entries(PAGES))
        for (const own of [0, 0.03, -0.03])
          for (const other of [-0.06, -0.035, -0.03, 0, 0.03, 0.035, 0.06]) {
            const alone = rowsOn(on(held(A, own), 0), 0);
            const behind = rowsOn([...on(held(A, own), 0), ...on(held(B, other), 1)], 0);
            const before = rowsOn([...on(held(B, other), 0), ...on(held(A, own), 1)], 1);
            if (JSON.stringify(behind) !== JSON.stringify(alone))
              wrong.push(`${a} ${own} then ${b} ${other}`);
            if (JSON.stringify(before) !== JSON.stringify(alone))
              wrong.push(`${b} ${other} then ${a} ${own}`);
          }
    expect(wrong).toEqual([]);
  });

  it("reads each of them right alone, held level or not", () => {
    for (const own of [0, 0.03, -0.03]) {
      expect(rowsOn(on(held(TABLE, own), 0), 0), `${own}`).toEqual(TABLE_ROWS);
      expect(rowsOn(on(held(FAR, own), 0), 0).slice(0, 3), `${own}`).toEqual([
        "Reported 2026-03-06",
        "Collected 2026-03-04",
        "Received 2026-03-05",
      ]);
      expect(rowsOn(on(held(LABEL, own), 0), 0).slice(3), `${own}`).toEqual([
        "Qty 30 Refills 2",
        "Rx 0000000 Filled 03/04/2026",
      ]);
    }
  });
});
