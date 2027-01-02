import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import {
  addedLines,
  check,
  inRepo,
  leaks,
  lineHash,
  look,
  LOOKED_FILE,
  recordedTokens,
  sifted,
  tokens,
} from "./checkLeak.mjs";
import { COMMITTED_FOLDER } from "./checkRecordings.mjs";
import { printedRecording } from "./testRecordings.mjs";

// Every folder this file makes is inside this one, gone at the end.
const root = mkdtempSync(join(tmpdir(), "leak-"));
afterAll(() => rmSync(root, { recursive: true, force: true }));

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
  before: [{ frames: [{ at: 0, text: { lines: [{ text: "BRINDAMOX" }], barcodes: [] } }], reads: [] }],
  still: { photo: true, text: { lines: [{ text: "Quorvesta" }], barcodes: [] } },
  events: [
    { at: 5, what: "corrected", field: "directions", before: "Plimsorin", after: "Tavquelle" },
    { at: 6, what: "tap", on: "Wexcombe" },
    { at: 7, what: "check", kind: "nutritionLabel", values: { name: "Crundleby Oats" }, asked: ["name"] },
  ],
  photos: [
    { at: 8, file: `${NAME.slice(0, 36)}-1.jpg`, text: { lines: [{ text: "Vextrimil" }], barcodes: [] } },
  ],
};

function folder() {
  const dir = mkdtempSync(join(root, "recordings-"));
  mkdirSync(join(dir, "runs"));
  writeFileSync(join(dir, NAME), JSON.stringify(recording));
  writeFileSync(join(dir, "marks.json"), JSON.stringify({ [NAME]: { directions: "wrong" } }));
  return dir;
}

describe("the words a recording says", () => {
  it("are its rows, other readings, barcodes and values, not its header or states", () => {
    const said = recordedTokens(folder());
    for (const token of [
      "crundleby",
      "vextrimil",
      "zorvellin",
      "quillfeather",
      "apothecary",
      "77120045",
      "3/14/2031",
      "250",
    ])
      expect(said.has(token), token).toBe(true);
    // A run started over, a correction and a tap on an answer say a label's words too.
    for (const token of ["brindamox", "plimsorin", "tavquelle", "wexcombe", "quorvesta"])
      expect(said.has(token), token).toBe(true);
    expect(said.has("abcdef123")).toBe(false);
    expect(said.has("right")).toBe(false);
    expect(said.has("directions")).toBe(false);
  });

  it("are none without a folder", () => {
    expect(recordedTokens(join(root, "no-such-folder-here")).size).toBe(0);
    expect(recordedTokens("").size).toBe(0);
  });

  it("can't be guarded when one can't be read: an error, never nothing found", () => {
    for (const text of ['{"kind":"caretook-scan-recording","frames":[{"at"', "null"]) {
      const dir = mkdtempSync(join(root, "recordings-"));
      writeFileSync(join(dir, NAME), text);
      expect(() => recordedTokens(dir)).toThrow(/can't be read/);
    }
  });

  it("are every word of a file the pull kept because it couldn't be read", () => {
    const dir = folder();
    mkdirSync(join(dir, "unreadable"));
    writeFileSync(join(dir, "unreadable", NAME), '{"frames":[{"text":{"lines":[{"text":"VELMORIC 40');
    expect(recordedTokens(dir).has("velmoric")).toBe(true);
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

  it("passes a dependency's own hash, whole and in its place, and nothing beside it", () => {
    // Made up: a hash and a checksum that happen to hold a number a label says.
    const hash = "ab77120045cd".padEnd(40, "0f");
    const sum = "Zorvellin/77120045+".padEnd(86, "Qx");
    const said = new Set(["77120045", "zorvellin"]);
    const found = (file, text) => leaks([{ file, line: 1, text }], said, () => false).length;
    const pin = `"risa": "github:interrobangc/risa#${hash}",`;
    const tarball = `https://codeload.github.com/interrobangc/risa/tar.gz/${hash}`;
    const lock = `  resolution: {gitHosted: true, integrity: sha512-${sum}==, tarball: ${tarball}}`;
    expect([
      found("package.json", pin),
      found("package.json at 0123abcde", pin),
      found("pnpm-lock.yaml", lock),
      found("pnpm-lock.yaml", `  risa@${tarball}: {}`),
    ]).toEqual([0, 0, 0, 0]);
    for (const [file, text] of [
      // The rest of the line is compared as ever.
      ["package.json", `${pin} "77120045"`],
      ["pnpm-lock.yaml", `${lock} # Zorvellin`],
      // No whole hash, or not where a dependency's stands.
      ["package.json", '"risa": "github:interrobangc/risa#77120045",'],
      ["package.json", `"risa": "github:interrobangc/risa#${hash}77120045",`],
      ["package.json", `"lot": "${hash}"`],
      ["pnpm-lock.yaml", `  resolution: {integrity: sha512-Zorvellin/77120045==}`],
      // And in no other file.
      ["docs/pins.md", pin],
    ])
      expect(found(file, text), `${file}: ${text}`).toBe(1);
  });

  it("passes the whole git id of a commit message's Risa-Landing line, and nothing beside it", () => {
    // Made up: an id that happens to hold a number a label says.
    const id = "ab77120045cd".padEnd(40, "0f");
    const found = (file, text) => leaks([{ file, line: 3, text }], new Set(["77120045"]), () => false).length;
    const landing = `Risa-Landing: prd/made-up ${id}`;
    for (const file of ["the commit message", "a commit message in the range"]) {
      expect(found(file, landing)).toBe(0);
      for (const text of [
        `Risa-Landing: prd/77120045 ${id}`,
        `${landing} 77120045`,
        "Risa-Landing: prd/made-up 77120045",
        `It lands ${id}`,
      ])
        expect(found(file, text), text).toBe(1);
    }
    expect(found("docs/landings.md", landing)).toBe(1);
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

describe("a backlog id in an added line", () => {
  // Made-up numbers a recording holds: "77120" is also an id's digits here.
  const said = tokens("RX 77120 QTY 250 LOT 771204 ZORVELLIN 77120/ZORV B-77120/ZORV");
  const count = (text) => leaks([{ file: "a", line: 1, text }], said, () => false)[0]?.count ?? 0;

  it("passes when it stands alone, whatever its digits", () => {
    for (const text of [
      "fix(scan): a made-up subject (B-77120)",
      "// B-77120: a comment",
      "- **A rule** (B-77120, B-77120/B-77120), as B-77120's note says. See B-77120.",
    ])
      expect(count(text), text).toBe(0);
  });

  it("is compared when it is anything but an id alone", () => {
    for (const text of [
      "77120",
      "b-77120",
      "B 77120",
      "B-77120-01",
      "01-B-77120",
      "B-771204",
      "AB-77120",
      "B-77120mg",
      "B-77120é",
      "lot_B-77120",
      "B-77120_a",
      "B-77120/31",
      "B-77120.5",
    ])
      expect(count(text), text).toBeGreaterThan(0);
  });

  it("covers nothing else on its line", () => {
    expect(count("fix: 250 of them (B-77120)")).toBe(1);
    expect(count("B-77120 is about 77120")).toBe(1);
    expect(count("Zorvellin/B-77120")).toBe(1);
    // A longer thing a recording holds is that thing, id inside or not.
    expect(count("B-77120/zorv")).toBe(1);
  });
});

describe("the guard in a repo", () => {
  const git = (cwd, ...args) =>
    execFileSync("git", ["-c", "user.name=Test", "-c", "user.email=test@example.com", ...args], {
      cwd,
      encoding: "utf8",
    });
  const repo = () => {
    const cwd = mkdtempSync(join(root, "repo-"));
    git(cwd, "init", "-q", "-b", "main");
    writeFileSync(join(cwd, "notes.md"), "The quillfeathers and drivers of Riverside, 177120045. Zorén.\n");
    git(cwd, "add", ".");
    git(cwd, "commit", "-q", "--no-verify", "-m", "chore: start");
    return cwd;
  };
  const stage = (cwd, path, text) => {
    mkdirSync(dirname(join(cwd, path)), { recursive: true });
    writeFileSync(join(cwd, path), text);
    git(cwd, "add", path);
  };

  it("knows a word the repo had as a word of its own, never one inside a longer word", () => {
    const cwd = repo();
    expect(inRepo(cwd, "HEAD", "drivers")).toBe(true);
    expect(inRepo(cwd, "HEAD", "riverside")).toBe(true);
    expect(inRepo(cwd, "HEAD", "rivers")).toBe(false);
    expect(inRepo(cwd, "HEAD", "quillfeather")).toBe(false);
    expect(inRepo(cwd, "HEAD", "77120045")).toBe(false);
    // A backlog id's digits are the id's, not a number the repo had.
    stage(cwd, "ids.md", "A rule (B-77121), and B-77122-01.\n");
    git(cwd, "commit", "-q", "--no-verify", "-m", "docs: a rule");
    expect(inRepo(cwd, "HEAD", "77121")).toBe(false);
    expect(inRepo(cwd, "HEAD", "77122")).toBe(true);
    // An accented letter is a letter: a piece of "Zorén" is no word the repo had.
    expect(inRepo(cwd, "HEAD", "zorén")).toBe(true);
    expect(inRepo(cwd, "HEAD", "zor")).toBe(false);
    // A failure is an error, and never says the word it was asking about.
    expect(() => inRepo(cwd, "no-such-commit", "drivers")).toThrow(
      /^git grep failed \(exit \d+\) while asking what the repo had at no-such-commit$/,
    );
  });

  it("lets by a place someone else looked at, as a note, until its line changes; never the branch's own look", () => {
    const cwd = repo();
    const dir = folder();
    git(cwd, "checkout", "-q", "-b", "prd/made-up");
    stage(cwd, "list.fixture.ts", 'row("Zorvellin", "one a day"),\nrow("Plainwort", "two a day"),\n');
    const place = "list.fixture.ts:1";
    expect(sifted(cwd, ["--staged"], dir).refused.map(({ file, line }) => `${file}:${line}`)).toEqual([
      place,
    ]);
    // Who looked is said, the place is one the guard names, and the branch that wrote it can't pass it.
    expect(() => look(cwd, ["--staged"], place, "", dir)).toThrow("say who looked");
    expect(() => look(cwd, ["--staged"], place, "prd/made-up", dir)).toThrow("not the one to pass it");
    expect(() => look(cwd, ["--staged"], "list.fixture.ts:2", "coordinator", dir)).toThrow("no such place");
    look(cwd, ["--staged"], place, "coordinator", dir, "2031-03-14");
    expect(sifted(cwd, ["--staged"], dir)).toMatchObject({
      refused: [],
      noted: [{ file: "list.fixture.ts", line: 1, by: "coordinator", on: "2031-03-14" }],
    });
    // Written beside the recordings, for their owner only: a hash, who and when, and no word of the line.
    const kept = readFileSync(join(dir, LOOKED_FILE), "utf8");
    expect(statSync(join(dir, LOOKED_FILE)).mode & 0o777).toBe(0o600);
    expect(Object.keys(JSON.parse(kept))).toEqual([
      lineHash("list.fixture.ts", 'row("Zorvellin", "one a day"),'),
    ]);
    expect(kept.toLowerCase()).not.toContain("zorvellin");
    // The same line in another file, and the line changed by a word, are refused anew.
    stage(cwd, "other.fixture.ts", 'row("Zorvellin", "one a day"),\n');
    expect(sifted(cwd, ["--staged"], dir).refused.map(({ file }) => file)).toEqual(["other.fixture.ts"]);
    stage(cwd, "other.fixture.ts", "nothing here\n");
    stage(cwd, "list.fixture.ts", 'row("Zorvellin", "one a day at Quillfeather"),\n');
    expect(sifted(cwd, ["--staged"], dir)).toMatchObject({
      refused: [{ file: "list.fixture.ts", count: 2 }],
      noted: [],
    });
    // A look written by this branch's own name, by whatever hand, counts for nothing here, and counts elsewhere.
    stage(cwd, "list.fixture.ts", 'row("Zorvellin", "one a day"),\n');
    const hash = lineHash("list.fixture.ts", 'row("Zorvellin", "one a day"),');
    writeFileSync(
      join(dir, LOOKED_FILE),
      JSON.stringify({ [hash]: { by: "prd/made-up", on: "2031-03-14" } }),
    );
    expect(sifted(cwd, ["--staged"], dir).refused).toHaveLength(1);
    git(cwd, "checkout", "-q", "-b", "prd/another");
    expect(sifted(cwd, ["--staged"], dir).refused).toHaveLength(0);
  });

  it("reads every commit of a range: a line put in and taken out again is still published with the branch", () => {
    const cwd = repo();
    const dir = folder();
    const commit = (subject) => git(cwd, "commit", "-q", "--no-verify", "-m", subject);
    stage(cwd, "list.test.ts", 'row("Zorvellin");\n');
    commit("test: a row");
    stage(cwd, "list.test.ts", 'row("Plainwort");\n');
    commit("test: another row");
    // The two ends show nothing of it; the first commit's own patch does.
    const found = check(cwd, ["--range", "HEAD~2..HEAD"], dir);
    expect(
      found.map(({ file, line, count }) => [file.replace(/ at [0-9a-f]{9}$/, " at a commit"), line, count]),
    ).toEqual([["list.test.ts at a commit", 1, 1]]);
    expect(check(cwd, ["--range", "HEAD~1..HEAD"], dir)).toEqual([]);
  });

  it("ties a look at a commit message to the line as it is, in a message alone or in a range", () => {
    const cwd = repo();
    const dir = folder();
    const message = join(dir, "message.txt");
    writeFileSync(
      message,
      "fix: the list reads Zorvellin\n\nCo-Authored-By: Someone <someone@example.com>\n",
    );
    expect(sifted(cwd, ["--message", message], dir).refused).toHaveLength(1);
    look(cwd, ["--message", message], "the commit message:1", "coordinator", dir, "2031-03-14");
    expect(sifted(cwd, ["--message", message], dir)).toMatchObject({
      refused: [],
      noted: [{ by: "coordinator" }],
    });
    writeFileSync(join(cwd, "more.md"), "more\n");
    git(cwd, "add", ".");
    git(cwd, "commit", "-q", "--no-verify", "-F", message);
    expect(sifted(cwd, ["--range", "HEAD~1..HEAD"], dir)).toMatchObject({
      refused: [],
      noted: [{ by: "coordinator" }],
    });
  });

  it("leaves a backlog id out in a message, the staged lines and a range with a merge, and only the id", () => {
    const cwd = repo();
    const dir = folder();
    writeFileSync(
      join(dir, NAME),
      JSON.stringify({ ...recording, still: { text: { lines: [{ text: "RX 77120" }], barcodes: [] } } }),
    );
    const message = join(dir, "message.txt");
    const places = (...argv) => check(cwd, argv, dir).map(({ line, count }) => [line, count]);
    writeFileSync(message, "fix: a list (B-77120)\n\nIt closes B-77120.\n");
    expect(places("--message", message)).toEqual([]);
    writeFileSync(message, "fix: a list (B-77120)\n\nB-77120 reads 77120.\n");
    expect(places("--message", message)).toEqual([[3, 1]]);

    const start = git(cwd, "rev-parse", "HEAD").trim();
    const trunk = git(cwd, "rev-parse", "--abbrev-ref", "HEAD").trim();
    const commit = (subject) => git(cwd, "commit", "-q", "--no-verify", "-m", subject);
    git(cwd, "checkout", "-q", "-b", "side");
    stage(cwd, "side.mjs", "// B-77120: why\n");
    expect(places("--staged")).toEqual([]);
    commit("fix: the side (B-77120)");
    git(cwd, "checkout", "-q", trunk);
    stage(cwd, "trunk.md", "A rule (B-77120).\n");
    commit("docs: the trunk (B-77120)");
    // The merge's own hand adds a line too.
    git(cwd, "merge", "-q", "--no-ff", "--no-commit", "side");
    stage(cwd, "side.mjs", "// B-77120: why, and how\n");
    expect(places("--staged")).toEqual([]);
    commit("fix: merge the side (B-77120)");
    expect(places("--range", `${start}..HEAD`)).toEqual([]);

    stage(cwd, "side.mjs", "// B-77120: why, at 77120\n");
    expect(places("--staged")).toEqual([[1, 1]]);
    git(cwd, "commit", "-q", "--no-verify", "--amend", "-m", "fix: merge the side (B-77120)");
    expect(places("--range", `${start}..HEAD`)).toEqual([[1, 1]]);
  });

  describe("finishing a merge that had conflicts", () => {
    const dir = folder();
    const places = (cwd) => check(cwd, ["--staged"], dir).map(({ file, line }) => `${file}:${line}`);
    /** `trunk` merged into the branch checked out, both having changed `list.md`'s one line: stopped on it. */
    const conflicted = () => {
      const cwd = repo();
      const commit = (subject) => git(cwd, "commit", "-q", "--no-verify", "-m", subject);
      stage(cwd, "list.md", "start\n");
      commit("docs: a list");
      git(cwd, "checkout", "-q", "-b", "trunk");
      stage(cwd, "list.md", "the trunk's Zorvellin\n");
      stage(cwd, "trunk.md", "Brindamox\n");
      commit("docs: the trunk");
      git(cwd, "checkout", "-q", "-b", "prd/made-up", "HEAD~1");
      stage(cwd, "list.md", "the branch's own\n");
      commit("docs: the branch");
      expect(() => git(cwd, "merge", "-q", "--no-ff", "trunk")).toThrow();
      return cwd;
    };

    it("passes the merged-in parent's own lines, in a file it brings and in a conflict solved with them", () => {
      const cwd = conflicted();
      stage(cwd, "list.md", "the branch's own\nthe trunk's Zorvellin\n");
      expect(places(cwd)).toEqual([]);
    });

    it("refuses a line in neither parent, though it says only a word the merged-in parent says", () => {
      const cwd = conflicted();
      stage(cwd, "list.md", "the branch's own\nthe trunk's Zorvellin\n");
      stage(cwd, "new.md", "Quillfeather\n");
      stage(cwd, "trunk.md", "Brindamox\nand Zorvellin\n");
      expect(places(cwd)).toEqual(["new.md:1", "trunk.md:2"]);
    });

    it("refuses the merged-in parent's line once it is changed, or copied to another file", () => {
      const cwd = conflicted();
      stage(cwd, "list.md", "the trunk's and the branch's Zorvellin\n");
      stage(cwd, "other.md", "a note\nthe trunk's Zorvellin\n");
      expect(places(cwd)).toEqual(["list.md:1", "other.md:2"]);
    });

    it("refuses a new line after one of the parent's that a diff shows as a file's name", () => {
      const cwd = conflicted();
      // In a diff this line reads "+++ b/elsewhere.md".
      stage(cwd, "list.md", "the branch's own\n");
      git(cwd, "commit", "-q", "--no-verify", "-m", "docs: merge the trunk");
      git(cwd, "checkout", "-q", "trunk");
      stage(cwd, "list.md", "the trunk's again\n");
      stage(cwd, "plus.md", "++ b/elsewhere.md\n");
      git(cwd, "commit", "-q", "--no-verify", "-m", "docs: a line of pluses");
      git(cwd, "checkout", "-q", "prd/made-up");
      stage(cwd, "list.md", "the branch's again\n");
      git(cwd, "commit", "-q", "--no-verify", "-m", "docs: the branch again");
      expect(() => git(cwd, "merge", "-q", "--no-ff", "trunk")).toThrow();
      stage(cwd, "list.md", "both\n");
      stage(cwd, "plus.md", "++ b/elsewhere.md\nZorvellin\n");
      expect(places(cwd)).toEqual(["plus.md:2"]);
    });

    /** As `conflicted`, `long.md` in both and `trunk` with one line more in it, `Brindamox` after "kept 4". */
    const longList = () => {
      const cwd = conflicted();
      git(cwd, "merge", "--abort");
      const kept = Array.from({ length: 30 }, (_, i) => `kept ${i}`);
      const long = (...more) => `${[...kept.slice(0, 5), ...more, ...kept.slice(6)].join("\n")}\n`;
      stage(cwd, "long.md", long("kept 5"));
      git(cwd, "commit", "-q", "--no-verify", "-m", "docs: a long list");
      git(cwd, "checkout", "-q", "trunk");
      stage(cwd, "long.md", long("Brindamox", "kept 5"));
      stage(cwd, "liste-é.md", "Brindamox\n");
      git(cwd, "commit", "-q", "--no-verify", "-m", "docs: the list and one more");
      git(cwd, "checkout", "-q", "prd/made-up");
      expect(() => git(cwd, "merge", "-q", "--no-ff", "trunk")).toThrow();
      stage(cwd, "list.md", "both\n");
      return { cwd, long };
    };

    it("refuses a new line one line below the parent's own, where this machine's git joins their hunks", () => {
      const { cwd, long } = longList();
      git(cwd, "config", "diff.interHunkContext", "1");
      stage(cwd, "long.md", long("Brindamox", "kept 5", "Zorvellin"));
      expect(places(cwd)).toEqual(["long.md:8"]);
      // A context line counts, should a diff hold one.
      const joined = "diff --git a/x b/x\n+++ b/x\n@@ -1,3 +1,4 @@\n+one\n kept\n+two";
      expect(addedLines(joined).map(({ line }) => line)).toEqual([1, 3]);
    });

    it("passes the parent's own lines whatever this machine's git calls a file in a diff", () => {
      const { cwd, long } = longList();
      stage(cwd, "long.md", long("Brindamox", "kept 5"));
      for (const setting of ["diff.noprefix", "diff.mnemonicPrefix"]) {
        git(cwd, "config", setting, "true");
        expect(places(cwd), setting).toEqual([]);
        git(cwd, "config", "--unset", setting);
      }
    });

    it("refuses a text that takes the place of the parent's binary file", () => {
      const cwd = conflicted();
      git(cwd, "merge", "--abort");
      git(cwd, "checkout", "-q", "trunk");
      stage(cwd, "seal.bin", Buffer.from([0, 1, 2, 0, 10, 0, 3]));
      git(cwd, "commit", "-q", "--no-verify", "-m", "docs: a seal");
      git(cwd, "checkout", "-q", "prd/made-up");
      expect(() => git(cwd, "merge", "-q", "--no-ff", "trunk")).toThrow();
      stage(cwd, "list.md", "both\n");
      stage(cwd, "seal.bin", "Quillfeather\n");
      expect(places(cwd)).toEqual(["seal.bin:1"]);
    });

    it("refuses the parent's file moved to another name", () => {
      const cwd = conflicted();
      stage(cwd, "list.md", "both\n");
      git(cwd, "mv", "trunk.md", "other.md");
      expect(places(cwd)).toEqual(["other.md:1"]);
    });

    it("refuses the same lines when no merge is under way", () => {
      const cwd = conflicted();
      git(cwd, "merge", "--abort");
      git(cwd, "merge", "-q", "--squash", "-X", "theirs", "trunk");
      expect(places(cwd)).toEqual(["list.md:1", "trunk.md:1"]);
    });
  });

  it("guards a note or a cut-off file in the committed recordings' folder; only a recording that passed is let by", () => {
    const cwd = repo();
    const made = JSON.stringify(printedRecording());
    stage(cwd, `${COMMITTED_FOLDER}Hyphen-1.json`, made);
    expect(check(cwd, ["--staged"], folder())).toEqual([]);
    stage(cwd, `${COMMITTED_FOLDER}notes.txt`, "Quillfeather Apothecary\n");
    stage(cwd, `${COMMITTED_FOLDER}cut.json`, `${JSON.stringify(recording).slice(0, -1)}\n`);
    expect(check(cwd, ["--staged"], folder()).map(({ file }) => file)).toEqual([
      `${COMMITTED_FOLDER}cut.json`,
      `${COMMITTED_FOLDER}notes.txt`,
    ]);
  });
});
