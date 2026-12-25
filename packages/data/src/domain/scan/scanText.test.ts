import type { ScanBox } from "./scanText";

import { describe, expect, it } from "vitest";
import { cutEnds, cutParts, level, withEdges } from "./scanText";

/** A row as wide as its words, its middle turned by `degrees` about `about`. */
const row = (text: string, x: number, y: number, degrees = 0, about = { x: 0, y: 0 }, page?: number) => {
  const tilt = (degrees * Math.PI) / 180;
  const width = text.length * 10;
  const [dx, dy] = [x + width / 2 - about.x, y + 10 - about.y];
  const middle = {
    x: about.x + dx * Math.cos(tilt) - dy * Math.sin(tilt),
    y: about.y + dx * Math.sin(tilt) + dy * Math.cos(tilt),
  };
  const box: ScanBox = { x: middle.x - width / 2, y: middle.y - 10, width, height: 20 };
  return { text, box, ...(degrees && { tilt }), ...(page !== undefined && { page }) };
};
const ROWS = ["LISINOPRIL 10 MG TABLET", "TAKE 1 TABLET BY MOUTH TWICE DAILY", "FOR 5 DAYS", "REFILLS: 2"];

describe("level", () => {
  it("leaves rows where they are, to a point or two, when the tilt wobbles between reads", () => {
    // A hand turns the phone about what it looks at, far from the page's corner.
    const about = { x: 400, y: 500 };
    const seen = (degrees: number) =>
      level(ROWS.map((text, i) => row(text, 300, 400 + 26 * i, degrees, about)));
    const steady = seen(8);
    for (const degrees of [6, 7, 9, 10])
      seen(degrees).forEach(({ box }, i) => {
        expect(Math.abs(box.x - steady[i]!.box.x)).toBeLessThan(2);
        expect(Math.abs(box.y - steady[i]!.box.y)).toBeLessThan(2);
      });
  });

  it("turns each page of a PDF by its own lean, and keeps the pages one under the other", () => {
    const flat = ROWS.map((text, i) => row(text, 40, 100 + 26 * i, 0, undefined, 0));
    const leaning = ROWS.map((text, i) => row(text, 40, 900 + 26 * i, 12, { x: 300, y: 950 }, 1));
    const turned = level([...leaning, ...flat]);
    expect(turned.map(({ text }) => text)).toEqual([...ROWS, ...ROWS]);
    // The level page isn't turned with the leaning one.
    expect(turned.slice(0, 4).map(({ box }) => box)).toEqual(flat.map(({ box }) => box));
    const tops = turned.slice(4).map(({ box }) => box.y);
    tops.forEach((top, i) => expect(top - tops[0]!).toBeCloseTo(26 * i, 0));
    expect(tops[0]).toBeGreaterThanOrEqual(turned[3]!.box.y + 20);
  });
});

describe("cutEnds", () => {
  const knows = (word: string) =>
    ["take", "once", "qty", "refills", "lisinopril", "mouth", "tablet", "daily"].includes(word.toLowerCase());
  const cuts = (rows: { text: string; box: ScanBox }[]) =>
    cutEnds(rows, knows).map(({ cutLeft, cutRight }) => `${cutLeft ? "<" : ""}${cutRight ? ">" : ""}`);

  it("takes a label all in view as whole: rows start together where they are printed, and end apart", () => {
    const label = [
      "TAKE 1 TABLET BY MOUTH",
      "ONCE DAILY",
      "LISINOPRIL 10 MG TABLET",
      "QTY: 30",
      "SAMPLEWOOD",
    ];
    expect(cuts(label.map((text, i) => row(text, 20, 26 * i)))).toEqual(["", "", "", "", ""]);
  });

  it("takes rows that end together at the far right as cut there, and a shorter one as whole", () => {
    const rows = [
      { ...row("TAKE 1 TAB", 20, 0), box: { x: 20, y: 0, width: 100, height: 20 } },
      { ...row("ONCE DAILY", 20, 26), box: { x: 20, y: 26, width: 96, height: 20 } },
      { ...row("LISINOPRIL", 20, 52), box: { x: 20, y: 52, width: 104, height: 20 } },
      row("QTY: 30", 20, 78),
    ];
    expect(cuts(rows)).toEqual([">", ">", ">", ""]);
  });

  it("takes rows that end together with whole words as a narrow label's, wrapped at one place", () => {
    const at = (text: string, i: number, width: number) => ({
      text,
      box: { x: 20, y: 26 * i, width, height: 20 },
    });
    const wrapped = [
      at("TAKE 1 TABLET BY MOUTH", 0, 200),
      at("ONCE DAILY", 1, 186),
      at("LISINOPRIL 10 MG TABLET", 2, 204),
      at("QTY: 30", 3, 60),
    ];
    expect(cuts(wrapped)).toEqual(["", "", "", ""]);
    // One of them that ends with a piece of a word is cut all the same.
    expect(cuts([...wrapped, at("ONCE DAILY IN THE MOR", 4, 192)])).toEqual(["", "", "", "", ">"]);
    // An edge cuts sharper than a label wraps: three that end within half a letter are cut, whole words or not.
    expect(
      cuts(wrapped.map((row) => (row.box.width > 100 ? at(row.text, row.box.y / 26, 200) : row))),
    ).toEqual([">", ">", ">", ""]);
  });

  it("takes rows that start together with pieces of words as cut at the left", () => {
    const rows = ["AKE 1 TABLET BY MOUTH", "NCE DAILY", "ISINOPRIL 10 MG TABLET", "TY: 30"];
    expect(cuts(rows.map((text, i) => row(text, 20, 26 * i)))).toEqual(["<", "<", "<", "<"]);
    // Two that happen to be words don't make it the place rows are printed from.
    const chance = ["ONCE DAILY", "TAKE 1 TABLET BY MOUTH", "ISINOPRIL 10 MG TABLET", "TY: 30", "ILLS: 2"];
    expect(cuts(chance.map((text, i) => row(text, 20, 26 * i)))).toEqual(["<", "<", "<", "<", "<"]);
    // One that starts further in was not reached.
    expect(cuts([...rows.map((text, i) => row(text, 20, 26 * i)), row("5 MG", 80, 120)]).at(-1)).toBe("");
  });

  it("asks of a row's last word with the row under it, its hyphen kept: a wrapped row ends there", () => {
    const asked: [string, string, string | undefined][] = [];
    const rows = ["TAKE 1 TABLET DAILY", "HYDROCHLOROTHIAZIDE-LISINO-", "PRIL 10 MG TABLET", "QTY: 30"];
    const ends = cutEnds(
      rows.map((text, i) => row(text, 20, 26 * i)),
      (word, at, below) => {
        asked.push([word, at, below]);
        return at === "start" || (word === "LISINO-" && below === "PRIL 10 MG TABLET");
      },
    );
    expect(asked).toContainEqual(["LISINO-", "end", "PRIL 10 MG TABLET"]);
    expect(ends.map(({ cutRight }) => cutRight)).toEqual([undefined, undefined, undefined, undefined]);
  });

  it("marks a photo's cut rows as parts", () => {
    const rows = ["AKE 1 TABLET BY MOUTH", "NCE DAILY", "ISINOPRIL 10 MG TABLET"].map((text, i) =>
      row(text, 20, 26 * i),
    );
    expect(cutParts([...rows, row("5 MG", 80, 120), { text: "NO PLACE" }]).map(({ part }) => !!part)).toEqual(
      [true, true, true, false, false],
    );
  });

  it("filling first, says which ends of a photo's rows were cut, and makes none a part", () => {
    const rows = ["AKE 1 TABLET BY MOUTH", "NCE DAILY", "ISINOPRIL 10 MG TABLET"].map((text, i) =>
      row(text, 20, 26 * i),
    );
    const marked = withEdges([...rows, row("5 MG", 80, 120), { text: "NO PLACE" }]);
    expect(marked.map(({ edge }) => edge)).toEqual(["both", "left", "both", undefined, undefined]);
    expect(marked.some(({ part }) => part)).toBe(false);
  });

  it("takes the row that reaches furthest as whole only when it ends with a word it knows", () => {
    const view = (...texts: string[]) => cuts(texts.map((text, i) => row(text, 20, 26 * i)));
    expect(view("TAKE 1 TABLET BY MOUTH", "QTY: 30")).toEqual(["", ""]);
    expect(view("TAKE 1 TABLET BY MOU", "QTY: 30")).toEqual([">", ""]);
    // A number may be a longer one's start.
    expect(view("TAKE 1", "QTY: 3")).toEqual([">", ">"]);
    expect(view("QTY: 3")).toEqual([">"]);
  });

  it("says nothing of an item that holds several rows", () => {
    const items = [row("TAKE 1 TAB\nONCE DAILY", 20, 0), row("AKE 1 TAB", 20, 60), row("NCE DAILY", 20, 90)];
    expect(cuts(items)[0]).toBe("");
  });
});
