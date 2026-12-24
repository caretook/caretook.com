import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { addedLines, leaks, recordedTokens, tokens } from "./checkLeak.mjs";

// Made up, as every label here: a recording as a phone would leave it in the private folder.
const NAME = "0b0e1f0a-1111-4222-8333-444455556666.json";
const recording = {
  kind: "caretook-scan-recording",
  header: { appCommit: "abcdef123" },
  frames: [
    {
      at: 0,
      text: {
        lines: [{ text: "ZORVELLIN 250 MG", others: [{ text: "Quillfeather Apothecary" }] }],
        barcodes: [{ kind: "code128", value: "77120045" }],
      },
    },
  ],
  reading: { values: { lastFilledOn: "3/14/2031" } },
  states: { name: "right" },
};

function folder() {
  const dir = mkdtempSync(join(tmpdir(), "leak-"));
  mkdirSync(join(dir, "runs"));
  writeFileSync(join(dir, NAME), JSON.stringify(recording));
  writeFileSync(join(dir, "marks.json"), JSON.stringify({ [NAME]: { directions: "wrong" } }));
  return dir;
}

describe("the words a recording says", () => {
  it("are its rows, other readings, barcodes and values, not its header or states", () => {
    const said = recordedTokens(folder());
    for (const token of ["zorvellin", "quillfeather", "apothecary", "77120045", "3/14/2031", "250"])
      expect(said.has(token), token).toBe(true);
    expect(said.has("abcdef123")).toBe(false);
    expect(said.has("right")).toBe(false);
    expect(said.has("directions")).toBe(false);
  });

  it("are none without a folder", () => {
    expect(recordedTokens(join(tmpdir(), "no-such-folder-here")).size).toBe(0);
    expect(recordedTokens("").size).toBe(0);
  });

  it("leave out a word of three letters and a number of two digits", () => {
    expect([...tokens("Take 1 tab by 12 at 7/19/31 or 12/0, 100 mg")].sort()).toEqual([
      "100",
      "7/19/31",
      "take",
    ]);
  });
});

describe("an added line", () => {
  const diff = [
    "diff --git a/x.test.ts b/x.test.ts",
    "--- a/x.test.ts",
    "+++ b/x.test.ts",
    "@@ -3,0 +4,2 @@",
    '+  rows("Zorvellin 250 mg", "take one");',
    '+  rows("Quillfeather Apothecary 77120045");',
  ].join("\n");
  const said = recordedTokens(folder());

  it("is found with its file and line", () => {
    expect(addedLines(diff).map(({ file, line }) => [file, line])).toEqual([
      ["x.test.ts", 4],
      ["x.test.ts", 5],
    ]);
  });

  it("fails by what only a recording says, counted and never named", () => {
    expect(leaks(addedLines(diff), said, () => false)).toEqual([
      { file: "x.test.ts", line: 4, count: 2 },
      { file: "x.test.ts", line: 5, count: 3 },
    ]);
  });

  it("passes what the repo had before, what a word list has and a label's own words", () => {
    const known = (token) => ["zorvellin", "250", "77120045", "quillfeather"].includes(token);
    expect(leaks(addedLines(diff), said, known, new Set(["apothecary"]))).toEqual([]);
    // A word list holds "tape", not "taped"; and "12/0" is no number worth guarding.
    const taped = [{ file: "a", line: 1, text: "taped 12/0" }];
    expect(leaks(taped, new Set(["taped", "12/0"]), () => false, new Set(["tape"]))).toEqual([]);
    // Four letters count only as a name or a label writes them.
    const short = (text) =>
      leaks([{ file: "a", line: 1, text }], new Set(["pery", "wren"]), () => false).length;
    expect([short("const perY = 1; pery"), short("Wren"), short("WREN"), short("wren")]).toEqual([
      0, 1, 1, 0,
    ]);
    // A garbled word with a digit in it is one whole thing.
    expect(leaks([{ file: "a", line: 1, text: "QU1LL" }], new Set(["qu1ll"]), () => false)).toHaveLength(1);
    // The same for a hyphen, an apostrophe, a dot or an accent inside a word: whole, and never in pieces too
    // short to count.
    for (const [said, added] of [
      ["Vel-Qu", "vel-qu"],
      ["O'Vex", "o'vex"],
      ["zq.vx", "ZQ.VX"],
      ["Zoé-Li", "Zoe-Li"],
      ["ZORÉN", "zoren"],
      ["Z0RN", "z0rn"],
    ])
      expect(
        leaks([{ file: "a", line: 1, text: `x ${added} y` }], tokens(said), () => false),
        said,
      ).toHaveLength(1);
    const label = [{ file: "a", line: 1, text: "REFILLS 2 CAPSULE pharmacy" }];
    expect(leaks(label, new Set(["refills", "capsule", "pharmacy"]), () => false)).toEqual([]);
  });
});
