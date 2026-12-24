import { describe, expect, it } from "vitest";
import { columnAt, columnsOf, type Heads } from "./pageColumns";
import { at, typed } from "./pages.fixture";
import { pageRows } from "./pageRows";

const HEADS: Heads<"item" | "count" | "price"> = [
  ["item", /^(?:item|articulo)$/],
  ["count", /^(?:count|qty)$/],
  ["price", /^price$/],
];
const rows = (...lines: Parameters<typeof pageRows>[0]["lines"]) => pageRows({ lines });

describe("columnsOf", () => {
  it("names the columns in whatever order they are printed, and a cell by where it stands", () => {
    const [head, row] = rows(
      at(0, 0, "Price"),
      at(120, 0, "Item"),
      at(300, 0, "Qty"),
      at(0, 1, "4.00"),
      at(120, 1, "Pears"),
      at(300, 1, "3"),
    );
    const columns = columnsOf(head!, HEADS)!;
    expect(columns.map(({ kind }) => kind)).toEqual(["price", "item", "count"]);
    expect(row!.places.map((place) => columnAt(columns, place)?.column.kind)).toEqual([
      "price",
      "item",
      "count",
    ]);
  });

  it("keeps a column nobody knows as a column, so its cells are no neighbour's", () => {
    const [head, row] = rows(...typed("Item\tShelf\tCount", "Pears\tB4\t3"));
    const columns = columnsOf(head!, HEADS)!;
    expect(columns.map(({ kind }) => kind)).toEqual(["item", undefined, "count"]);
    expect(columnAt(columns, row!.places[1]!)?.column.kind).toBeUndefined();
    expect(columnAt(columns, row!.places[2]!)?.column.kind).toBe("count");
  });

  it("finds the header on a later row, and takes no row of words for one", () => {
    const found = rows(...typed("Pears and plums\tfor the week", "Our list", "Item\tCount", "Pears\t3")).map(
      (row) => columnsOf(row, HEADS, (kinds) => kinds.includes("item")),
    );
    expect(found.map(Boolean)).toEqual([false, false, true, false]);
  });

  it("says when a cell stands under two headings", () => {
    const [head, row] = rows(
      at(0, 0, "Item"),
      at(100, 0, "Count"),
      at(0, 1, "Pears, the green ones"),
      at(240, 1, "3"),
    );
    const columns = columnsOf(head!, HEADS)!;
    expect(columnAt(columns, row!.places[0]!)).toMatchObject({ column: { kind: "item" }, across: true });
  });
});
