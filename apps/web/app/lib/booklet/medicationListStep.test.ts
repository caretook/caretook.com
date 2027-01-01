import { describe, expect, it } from "vitest";
import { LANDSCAPE_LIST, medicationListLayout, UPRIGHT_LIST } from "./medicationListStep";

const row = (n: number) =>
  n % 2
    ? [`Medicine ${n} 10 mg Tablet`, "1 tablet · Morning", "Swelling", "Dr. Lark", "Mar 2, 2021"]
    : [
        `Medicine ${n} 25 mg Tablet`,
        "1 tablet · Morning and Evening · Take with food",
        "Diabetes",
        "Dr. Lark",
        "Mar 2, 2021",
      ];
const load = (count: number, kinds = 1) => ({
  groups: Array.from({ length: kinds }, (_, k) => ({
    rows: Array.from({ length: Math.ceil((count - k) / kinds) }, (_row, n) => row(n)),
  })),
  boxLines: () => 3,
  tables: [2, 3] as const,
});

describe.each([
  ["landscape", LANDSCAPE_LIST],
  ["upright", UPRIGHT_LIST],
])("medicationListLayout, %s", (_way, paper) => {
  it("prints every medicine once, in order, whichever sheet it is on", () => {
    for (const count of [0, 1, 16, 30, 60]) {
      const list = load(count, 3);
      const { sheets, step } = medicationListLayout(list, paper);
      expect([2, 3]).toContain(step);
      const printed = sheets
        .flat()
        .flatMap(({ group, from, to }) =>
          Array.from({ length: to - from }, (_, i) => `${group}.${from + i}`),
        );
      expect(printed).toEqual(list.groups.flatMap(({ rows }, g) => rows.map((_row, i) => `${g}.${i}`)));
      // No sheet is empty, and no kind is named over nothing.
      if (count)
        expect(sheets.every((parts) => parts.length && parts.every((part) => part.to > part.from))).toBe(
          true,
        );
    }
  });
});

it.each([
  ["landscape", LANDSCAPE_LIST],
  ["upright", UPRIGHT_LIST],
])("a kind's last medicine never stands alone over the next sheet, %s", (_way, paper) => {
  for (let count = 2; count < 60; count += 1)
    for (const kinds of [1, 2]) {
      const list = load(count * kinds, kinds);
      const parts = medicationListLayout(list, paper).sheets.flat();
      for (const { group, from, to } of parts)
        if (from && to === list.groups[group]!.rows.length) expect(to - from).toBeGreaterThan(1);
    }
});

describe.each([
  ["landscape", LANDSCAPE_LIST],
  ["upright", UPRIGHT_LIST],
])("under the allergies and conditions, %s", (_way, paper) => {
  it("boxes that fill the first sheet keep it: the list starts on the next", () => {
    const { sheets } = medicationListLayout({ ...load(3), boxLines: () => 45 }, paper);
    expect(sheets).toEqual([[], [{ group: 0, from: 0, to: 3 }]]);
  });

  it("with room for a medicine, the list starts under them", () => {
    expect(medicationListLayout({ ...load(3), boxLines: () => 8 }, paper).sheets[0]).not.toEqual([]);
  });
});

it("counts a row by its own letters: one that prints on a line takes one, and its sheet holds more of them", () => {
  const list = (text: string) => ({
    ...load(0),
    groups: [{ rows: Array.from({ length: 60 }, () => ["Medicine", text]) }],
  });
  const firstSheet = (text: string) => medicationListLayout(list(text), LANDSCAPE_LIST).sheets[0]![0]!.to;
  // As many letters, narrow and wide.
  expect(firstSheet("1 tablet · filled till it is full, little")).toBeGreaterThan(
    firstSheet("1 TABLET · WOMEN AND MEN, WARMED WITH MMM"),
  );
});

it("counts the boxes at the size the list prints at, not a larger one", () => {
  const first = (boxLines: (scale: number) => number) =>
    medicationListLayout({ ...load(60), boxLines }, LANDSCAPE_LIST).sheets[0]!;
  expect(medicationListLayout(load(60), LANDSCAPE_LIST).step).toBe(2);
  expect(first((scale) => (scale > 1.2 ? 9 : 3))).toEqual(first(() => 3));
});

describe("how large the booklet's list prints", () => {
  const sheetsOf = (count: number) => {
    const { step, sheets, tablesApart } = medicationListLayout(load(count), LANDSCAPE_LIST);
    return { step, sheets: sheets.length + (tablesApart ? 1 : 0) };
  };

  it("is 14 points on up to two sheets, and on three when 12 points would need three too", () => {
    expect(sheetsOf(3).step).toBe(3);
    expect(sheetsOf(16)).toEqual({ step: 3, sheets: 2 });
    expect(sheetsOf(30)).toEqual({ step: 3, sheets: 3 });
  });

  it("is 12 points where that saves a sheet", () => {
    expect(sheetsOf(36)).toEqual({ step: 2, sheets: 3 });
  });
});
