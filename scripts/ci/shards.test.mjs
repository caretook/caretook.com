// The shards balanced by past durations (shards.mjs).
import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import config from "../../vitest.config.ts";
import {
  DURATIONS_FILE,
  PROJECT_ROOTS,
  balanceShards,
  census,
  censusRows,
  durationsTable,
  fileInTree,
  logPace,
  medianRows,
  pace,
  paceWindow,
  parseFileLines,
  parseShardLog,
  pruneFiler,
  queueWait,
  ratchetCeiling,
  readDurations,
  refresh,
  refreshArgs,
  refreshChange,
  shardJobs,
  shardKey,
  shardSpecs,
  tierShortfall,
  UNIT_PROJECTS,
  tierTotal,
} from "./shards.mjs";
import { MIN_RUNS, startupSeconds, suitePace, t95 } from "./suite-pace.mjs";

/** The unit and components tiers' shard jobs, as CI plans them. */
const { unit: UNIT_JOBS, components: COMPONENT_JOBS } =
  /** @type {{ jobs: { unit: string[], components: string[] } }} */ (
    JSON.parse(readFileSync(new URL("./tiers.json", import.meta.url), "utf8"))
  ).jobs;

/** The committed table's items: one per file, keyed by project and file. */
const tableItems = (/** @type {(project: string) => boolean} */ which) =>
  Object.entries(readDurations(DURATIONS_FILE))
    .filter(([project]) => which(project))
    .flatMap(([project, files]) =>
      Object.entries(files).map(([file, seconds]) => ({ key: shardKey(project, file), seconds })),
    );
const isComponents = (/** @type {string} */ project) => project.startsWith("web:components");

const total = (/** @type {string[]} */ keys, /** @type {Record<string, number>} */ s) =>
  keys.reduce((sum, k) => sum + s[k], 0);

// Fictional files and seconds, shaped like the component shards: a few long ones.
const SECONDS = Object.fromEntries(
  [
    57.4, 41.3, 31.5, 31.4, 30.6, 29.3, 28.9, 25.6, 20.9, 19.5, 18.4, 12, 9.4, 7.7, 5.1, 3.3, 2.2, 1.6, 0.9,
    0.4, 0.2,
  ].map((s, i) => [`f${String(i).padStart(2, "0")}`, s]),
);
const ITEMS = Object.entries(SECONDS).map(([key, seconds]) => ({ key, seconds }));

describe("balanceShards", () => {
  it("three shards from a durations table differ by at most the largest file", () => {
    const shards = balanceShards(ITEMS, 3);
    const totals = shards.map((keys) => total(keys, SECONDS));
    expect(Math.max(...totals) - Math.min(...totals)).toBeLessThanOrEqual(
      Math.max(...Object.values(SECONDS)),
    );
    expect(shards.flat().sort()).toEqual(Object.keys(SECONDS).sort());
  });

  it.each([4, 5, 6, 7, 8])("%i shards from a durations table differ by at most the largest file", (count) => {
    const shards = balanceShards(ITEMS, count);
    expect(shards).toHaveLength(count);
    const totals = shards.map((keys) => total(keys, SECONDS));
    expect(Math.max(...totals) - Math.min(...totals)).toBeLessThanOrEqual(
      Math.max(...Object.values(SECONDS)),
    );
    expect(shards.flat().sort()).toEqual(Object.keys(SECONDS).sort());
  });

  it("a file with no duration goes by count", () => {
    const untimed = ["n1", "n2", "n3", "n4"].map((key) => ({ key }));
    // Each new file goes to the shard with the fewest files, the least time breaking a tie.
    const shards = balanceShards(
      [{ key: "a", seconds: 10 }, { key: "b", seconds: 10 }, { key: "c", seconds: 1 }, ...untimed],
      3,
    );
    expect(shards).toEqual([
      ["a", "n2"],
      ["b", "n3"],
      ["c", "n1", "n4"],
    ]);
    // With no table at all, the files split evenly by count.
    const none = balanceShards(
      Array.from({ length: 7 }, (_, i) => ({ key: `x${i}` })),
      3,
    );
    expect(none.map((s) => s.length)).toEqual([3, 2, 2]);
  });

  it("an even count holds for each group, so one shard doesn't get all of the slow-to-import files", () => {
    // By totals alone: the zeros go to one shard until it is full, in key order.
    const items = [
      { key: "a-long", seconds: 9, group: "a" },
      ...Array.from({ length: 7 }, (_, i) => ({ key: `a${i}`, seconds: 0, group: "a" })),
      ...Array.from({ length: 8 }, (_, i) => ({ key: `w${i}`, seconds: 0, group: "w" })),
      { key: "w-new", group: "w" },
    ];
    const web = (/** @type {string[]} */ keys) => keys.filter((key) => key.startsWith("w")).length;
    const shards = balanceShards(items, 2, { evenCount: true });
    expect(shards.map(web).sort()).toEqual([4, 5]);
    expect(shards.map((keys) => keys.length - web(keys))).toEqual([4, 4]);
    expect(shards.flat().sort()).toEqual(items.map((i) => i.key).sort());
    expect(balanceShards([...items].reverse(), 2, { evenCount: true })).toEqual(shards);
    const ungrouped = items.map(({ key, seconds }) => ({ key, seconds }));
    expect(balanceShards(ungrouped, 2, { evenCount: true }).map(web).sort()).not.toEqual([4, 5]);
  });

  it("a first shard busy with steps of its own gets that much less, and no file is lost", () => {
    const shards = balanceShards(ITEMS, 3, { evenCount: true, firstBusy: 30 });
    const [first, ...others] = shards.map((keys) => total(keys, SECONDS));
    for (const other of others)
      expect(Math.abs(first + 30 - other)).toBeLessThanOrEqual(Math.max(...Object.values(SECONDS)));
    expect(shards.flat().sort()).toEqual(Object.keys(SECONDS).sort());
    expect(shards).not.toEqual(balanceShards(ITEMS, 3, { evenCount: true }));
  });

  it("the same input gives the same shards, in any order", () => {
    const once = balanceShards(ITEMS, 3);
    expect(balanceShards([...ITEMS].reverse(), 3)).toEqual(once);
    expect(balanceShards([...ITEMS.slice(7), ...ITEMS.slice(0, 7)], 3)).toEqual(once);
    for (const count of [4, 5]) {
      const dealt = balanceShards(ITEMS, count);
      expect(balanceShards([...ITEMS].reverse(), count)).toEqual(dealt);
      expect(balanceShards([...ITEMS.slice(7), ...ITEMS.slice(0, 7)], count)).toEqual(dealt);
    }
    // Equal seconds still split the same way every time.
    const ties = ["d", "b", "c", "a"].map((key) => ({ key, seconds: 5 }));
    expect(balanceShards(ties, 2)).toEqual([
      ["a", "c"],
      ["b", "d"],
    ]);
    expect(() => balanceShards(ITEMS, 0)).toThrow(/at least 1/);
  });

  it("evenCount holds each shard to its share of the files, then balances the seconds", () => {
    // Two slow files and many near-zero ones, shaped like the unit shards.
    const items = [
      { key: "slow1", seconds: 10 },
      { key: "slow2", seconds: 7 },
      { key: "slow3", seconds: 6 },
      ...Array.from({ length: 20 }, (_, i) => ({ key: `z${String(i).padStart(2, "0")}`, seconds: 0 })),
      { key: "new", seconds: undefined },
    ];
    // By seconds alone, the zero-second files pile onto one shard.
    expect(balanceShards(items, 2).map((s) => s.length)).not.toEqual([12, 12]);
    const even = balanceShards(items, 2, { evenCount: true });
    expect(even.map((s) => s.length)).toEqual([12, 12]);
    expect(even[0]).toContain("slow1");
    expect(even[1]).toEqual(expect.arrayContaining(["slow2", "slow3"]));
    expect(even.flat().sort()).toEqual(items.map((i) => i.key).sort());
    // Uneven slow files and a count that doesn't divide: still at most one apart.
    expect(balanceShards(items.slice(0, 7), 3, { evenCount: true }).map((s) => s.length)).toEqual([2, 2, 3]);
  });
});

const spec = (/** @type {string} */ project, /** @type {string} */ file, browser = true) => ({
  moduleId: `/repo/apps/web/${file}`,
  project: { name: project, config: { root: "/repo/apps/web", browser: { enabled: browser } } },
});

describe("shardSpecs (the sequencer's shard step)", () => {
  const specs = [
    spec("web:components", "app/a.browser.test.tsx"),
    spec("web:components", "app/b.browser.test.tsx"),
    spec("web:components", "app/new.browser.test.tsx"),
    // A browser project's instance is part of its name; the table's is without it.
    spec("web:components:ny (chromium)", "app/a.browser.test.tsx"),
  ];
  const table = {
    "web:components": { "app/a.browser.test.tsx": 30, "app/b.browser.test.tsx": 20 },
    "web:components:ny": { "app/a.browser.test.tsx": 25 },
  };

  it("keys a file by its project, so one file's two zones are two items", () => {
    const shards = [1, 2].map((index) => shardSpecs(specs, { index, count: 2 }, table));
    expect(
      shards.map((s) => s.map((x) => `${x.project.name} ${x.moduleId.slice("/repo/apps/web/".length)}`)),
    ).toEqual([
      ["web:components app/a.browser.test.tsx", "web:components app/new.browser.test.tsx"],
      ["web:components:ny (chromium) app/a.browser.test.tsx", "web:components app/b.browser.test.tsx"],
    ]);
  });

  it("every spec runs in exactly one shard", () => {
    for (const count of [1, 2, 3, 4, 5]) {
      const all = Array.from({ length: count }, (_, i) =>
        shardSpecs(specs, { index: i + 1, count }, table),
      ).flat();
      expect(all).toHaveLength(specs.length);
      expect(new Set(all)).toEqual(new Set(specs));
    }
  });

  it("a run of Node projects only keeps the shards' file counts even", () => {
    const node = [
      spec("web:unit", "app/slow.test.ts", false),
      spec("web:unit", "app/z1.test.ts", false),
      spec("web:unit", "app/z2.test.ts", false),
      spec("web:unit", "app/z3.test.ts", false),
    ];
    const unitTable = {
      "web:unit": { "app/slow.test.ts": 9, "app/z1.test.ts": 0, "app/z2.test.ts": 0, "app/z3.test.ts": 0 },
    };
    const shards = [1, 2].map((index) =>
      shardSpecs(node, { index, count: 2 }, unitTable).map((x) => x.moduleId.slice("/repo/apps/web/".length)),
    );
    expect(shards).toEqual([
      ["app/slow.test.ts", "app/z3.test.ts"],
      ["app/z1.test.ts", "app/z2.test.ts"],
    ]);
  });

  it("the committed table covers the unit and component projects", () => {
    const committed = readDurations(DURATIONS_FILE);
    expect(Object.keys(committed)).toEqual(
      expect.arrayContaining([
        "web:components",
        "data:unit",
        "web:unit",
        "server:unit",
        "project:unit",
        "project:tooling",
      ]),
    );
    for (const files of Object.values(committed))
      for (const [file, s] of Object.entries(files))
        expect([file, Number.isFinite(s) && s >= 0]).toEqual([file, true]);
    expect(readDurations(new URL("./no-such-durations.json", import.meta.url))).toEqual({});
  });

  it("CI's nine component shards split the committed table within its largest file", () => {
    expect(COMPONENT_JOBS).toEqual([
      "components-1",
      "components-2",
      "components-3",
      "components-4",
      "components-5",
      "components-6",
      "components-7",
      "components-8",
      "components-9",
    ]);
    const items = tableItems(isComponents);
    const seconds = Object.fromEntries(items.map((i) => [i.key, i.seconds]));
    const totals = balanceShards(items, COMPONENT_JOBS.length).map((keys) => total(keys, seconds));
    expect(Math.max(...totals) - Math.min(...totals)).toBeLessThanOrEqual(
      Math.max(...Object.values(seconds)),
    );
  });

  it("CI's two unit shards split the committed table by time, each with half the files", () => {
    expect(UNIT_JOBS).toEqual(["unit-1", "unit-2"]);
    const items = tableItems((project) => UNIT_PROJECTS.includes(project));
    const seconds = Object.fromEntries(items.map((i) => [i.key, i.seconds]));
    const shards = balanceShards(items, UNIT_JOBS.length, { evenCount: true });
    const totals = shards.map((keys) => total(keys, seconds));
    expect(Math.max(...totals) - Math.min(...totals)).toBeLessThanOrEqual(
      Math.max(...Object.values(seconds)),
    );
    const counts = shards.map((keys) => keys.length);
    expect(Math.max(...counts) - Math.min(...counts)).toBeLessThanOrEqual(1);
  });
});

// A shard job's log, as GitHub serves it: timestamps, colours, step groups.
const LOG = [
  "2027-06-09T12:00:00.0000000Z ##[group]Run node scripts/ci/test-job.mjs --time-gate --project web:components --project web:components:ny --shard=1/3 --reporter=default",
  "2027-06-09T12:00:01.0000000Z  \x1b[32m✓\x1b[39m  \x1b[30m\x1b[46m web:components:ny \x1b[49m\x1b[39m \x1b[2m(chromium)\x1b[22m  app/t/x.browser.test.tsx \x1b[2m(24 tests)\x1b[22m\x1b[33m 31486\x1b[2mms\x1b[22m\x1b[39m",
  "2027-06-09T12:00:01.1000000Z    ✓ a test inside it 1898ms",
  "2027-06-09T12:00:02.0000000Z  ❯  web:components (chromium)  app/t/y.browser.test.tsx (3 tests | 1 failed) 2400ms",
  "2027-06-09T12:00:03.0000000Z  ✓  web:components (chromium)  app/t/z.browser.test.tsx (1 test) 391ms",
  // The rerun prints a failed file again: its first line counts.
  "2027-06-09T12:00:04.0000000Z  ✓  web:components (chromium)  app/t/y.browser.test.tsx (3 tests) 9000ms",
  "2027-06-09T12:00:05.0000000Z ##[group]Run node scripts/ci/test-job.mjs --quarantine --project web:components --reporter=default",
  "2027-06-09T12:00:06.0000000Z  ✓  web:components (chromium)  app/t/q.browser.test.tsx (8 tests | 7 skipped) 500ms",
].join("\n");

describe("refreshing the table", () => {
  it("reads each file's first line in the sharded test step only", () => {
    expect(parseShardLog(LOG)).toEqual([
      { project: "web:components:ny", file: "app/t/x.browser.test.tsx", seconds: 31.486 },
      { project: "web:components", file: "app/t/y.browser.test.tsx", seconds: 2.4 },
      { project: "web:components", file: "app/t/z.browser.test.tsx", seconds: 0.391 },
    ]);
  });

  it("writes a sorted table to a tenth of a second", () => {
    expect(JSON.stringify(durationsTable(parseShardLog(LOG)))).toBe(
      JSON.stringify({
        "web:components": { "app/t/y.browser.test.tsx": 2.4, "app/t/z.browser.test.tsx": 0.4 },
        "web:components:ny": { "app/t/x.browser.test.tsx": 31.5 },
      }),
    );
  });

  it("reads a unit job's file lines, whose projects have no browser instance", () => {
    const unitLog = [
      "2027-06-09T12:00:00.0000000Z ##[group]Run node scripts/ci/test-job.mjs --time-gate --project data:unit --project project:tooling --shard=2/2 --reporter=default",
      "2027-06-09T12:00:01.0000000Z  \x1b[32m✓\x1b[39m \x1b[30m\x1b[42m project:tooling \x1b[49m\x1b[39m project/doc-budget.test.mjs \x1b[2m(\x1b[22m\x1b[2m14 tests\x1b[22m\x1b[2m)\x1b[22m\x1b[33m 322\x1b[2mms\x1b[22m\x1b[39m",
      "2027-06-09T12:00:02.0000000Z  ✓  data:unit  src/google/pullPlan.test.ts (77 tests) 386ms",
    ].join("\n");
    expect(parseShardLog(unitLog)).toEqual([
      { project: "project:tooling", file: "project/doc-budget.test.mjs", seconds: 0.322 },
      { project: "data:unit", file: "src/google/pullPlan.test.ts", seconds: 0.386 },
    ]);
  });

  it("refreshes from a run's unit-N and components-N jobs, through gh", () => {
    const jobs = JSON.stringify({
      jobs: [
        { name: "static", databaseId: 1 },
        { name: "components-1", databaseId: 2 },
        { name: "zone-components-1", databaseId: 3 },
        { name: "unit-2", databaseId: 4 },
        { name: "unit2", databaseId: 5 },
      ],
    });
    expect(shardJobs(jobs)).toEqual([
      { name: "components-1", id: "2" },
      { name: "unit-2", id: "4" },
    ]);
    const unitJobs = UNIT_JOBS.map((name, i) => ({ name, databaseId: 20 + i }));
    expect(shardJobs(JSON.stringify({ jobs: unitJobs })).map((j) => j.name)).toEqual(UNIT_JOBS);
    const named = COMPONENT_JOBS.map((name, i) => ({ name, databaseId: 10 + i }));
    expect(shardJobs(JSON.stringify({ jobs: named })).map((j) => j.name)).toEqual(COMPONENT_JOBS);
    /** @type {string[][]} */ const calls = [];
    /** @type {string[]} */ const written = [];
    refresh("123", {
      gh: (args) => (calls.push(args), args[0] === "run" ? jobs : LOG),
      write: (text) => written.push(text),
      log: () => {},
    });
    expect(calls).toEqual([
      ["run", "view", "123", "--json", "jobs"],
      ["api", "--allow-escape-sequences", "repos/{owner}/{repo}/actions/jobs/2/logs"],
      ["api", "--allow-escape-sequences", "repos/{owner}/{repo}/actions/jobs/4/logs"],
    ]);
    expect(JSON.parse(written[0])["web:components:ny"]).toEqual({ "app/t/x.browser.test.tsx": 31.5 });
    expect(() => refresh("abc", { gh: () => "", write: () => {}, log: () => {} })).toThrow(/a run id/);
    expect(() =>
      refresh("1", { gh: () => JSON.stringify({ jobs: [] }), write: () => {}, log: () => {} }),
    ).toThrow(/no unit-N or integration-N or components-N jobs/);
  });

  it("takes each file's median over several runs, so one runner's pace doesn't set it", () => {
    const row = (/** @type {string} */ file, /** @type {number} */ seconds) => ({
      project: "web:components",
      file,
      seconds,
    });
    // a ran on a slow runner once (30) and b on a fast one (4); c is only in two runs.
    const rows = medianRows([
      [row("a", 10), row("b", 8), row("c", 2)],
      [row("a", 30), row("b", 4)],
      [row("a", 11), row("b", 9), row("c", 6)],
    ]);
    expect(rows).toEqual([row("a", 11), row("b", 8), row("c", 4)]);
    expect(medianRows([])).toEqual([]);
  });

  it("refreshes from several runs' jobs into one table of medians", () => {
    /** @type {Record<string, string>} */
    const logs = {
      2: "##[group]Run node scripts/ci/test-job.mjs --shard=1/1\n ✓  web:components (chromium)  app/m.browser.test.tsx (1 test) 10000ms",
      3: "##[group]Run node scripts/ci/test-job.mjs --shard=1/1\n ✓  web:components (chromium)  app/m.browser.test.tsx (1 test) 20000ms",
      4: "##[group]Run node scripts/ci/test-job.mjs --shard=1/1\n ✓  web:components (chromium)  app/m.browser.test.tsx (1 test) 12000ms",
    };
    const jobsOf = (/** @type {string} */ run) =>
      JSON.stringify({ jobs: [{ name: "components-1", databaseId: Number(run) + 1 }] });
    /** @type {string[]} */ const written = [];
    refresh(["1", "2", "3"], {
      gh: (args) => (args[0] === "run" ? jobsOf(args[2]) : logs[/jobs\/(\d+)\//.exec(args[2])?.[1] ?? ""]),
      write: (text) => written.push(text),
      log: () => {},
    });
    expect(JSON.parse(written[0])).toEqual({ "web:components": { "app/m.browser.test.tsx": 12 } });
    expect(() => refresh([], { gh: () => "", write: () => {}, log: () => {} })).toThrow(/at least one/);
    expect(() => refresh(["1", "x"], { gh: () => "", write: () => {}, log: () => {} })).toThrow(/a run id/);
  });

  // One shard's files against the table before; `long` is most of the shard's seconds,
  // so its growth would raise a summed pace.
  const BEFORE = { long: 60, a: 4, b: 6, c: 8, d: 10 };
  it.each([
    [
      "a uniformly slow shard leaves its files' entries as they were",
      { long: 72, a: 4.8, b: 7.2, c: 9.6, d: 12 },
      BEFORE,
    ],
    [
      "a uniformly fast shard leaves them as they were too",
      { long: 48, a: 3.2, b: 4.8, c: 6.4, d: 8 },
      BEFORE,
    ],
    [
      "a long file that doubled on a normal shard books its doubling",
      { ...BEFORE, long: 120 },
      { ...BEFORE, long: 120 },
    ],
    [
      "a new file on a slow shard is booked at its seconds over the pace",
      { long: 72, a: 4.8, b: 7.2, c: 9.6, d: 12, fresh: 24 },
      { ...BEFORE, fresh: 20 },
    ],
  ])("%s", (_, ran, booked) => {
    const named = (/** @type {Record<string, number>} */ files) =>
      Object.fromEntries(Object.entries(files).map(([f, s]) => [`app/${f}.browser.test.tsx`, s]));
    const log = [
      "##[group]Run node scripts/ci/test-job.mjs --shard=1/1",
      ...Object.entries(named(ran)).map(
        ([f, s]) => ` ✓  web:components (chromium)  ${f} (1 test) ${Math.round(s * 1000)}ms`,
      ),
    ].join("\n");
    /** @type {string[]} */ const written = [];
    refresh("1", {
      gh: (args) =>
        args[0] === "run" ? JSON.stringify({ jobs: [{ name: "components-1", databaseId: 2 }] }) : log,
      write: (text) => written.push(text),
      log: () => {},
      ceiling: {
        previous: () => ({ "web:components": named(BEFORE) }),
        read: () => ({}),
        write: () => {},
        filePrune: () => false,
        warn: () => {},
      },
    });
    expect(JSON.parse(written[0])).toEqual({ "web:components": named(booked) });
  });

  it("leaves out a file gone from the tree, but keeps its neighbours and a file of an unknown project", () => {
    const log = [
      "##[group]Run node scripts/ci/test-job.mjs --shard=1/1",
      " ✓  project:unit  ci/shards.test.mjs (1 test) 2000ms",
      " ✓  project:unit  ci/no-such-file.test.mjs (1 test) 3000ms",
      " ✓  web:components (chromium)  app/noSuchFile.browser.test.tsx (1 test) 5000ms",
      " ✓  some:project  src/noSuchFile.test.ts (1 test) 4000ms",
    ].join("\n");
    /** @type {string[]} */ const written = [];
    /** @type {string[]} */ const lines = [];
    refresh("1", {
      gh: (args) => (args[0] === "run" ? JSON.stringify({ jobs: [{ name: "unit-1", databaseId: 2 }] }) : log),
      write: (text) => written.push(text),
      log: (line) => lines.push(line),
      inTree: fileInTree,
    });
    expect(JSON.parse(written[0])).toEqual({
      "project:unit": { "ci/shards.test.mjs": 2 },
      "some:project": { "src/noSuchFile.test.ts": 4 },
    });
    const skipped = lines.find((l) => l.startsWith("skipped 2 "));
    expect(skipped).toContain("project:unit ci/no-such-file.test.mjs");
    expect(skipped).toContain("web:components app/noSuchFile.browser.test.tsx");
  });

  it("knows each project's root as the Vitest config sets it", () => {
    /** @type {{ test: { name: string, root?: string } }[]} */
    const projects = /** @type {any} */ (config).test.projects;
    expect(PROJECT_ROOTS).toEqual(
      Object.fromEntries(projects.map(({ test }) => [test.name, (test.root ?? ".").replace(/^\.\//, "")])),
    );
  });

  describe("of named tiers alone (--tiers)", () => {
    const SLOW = "project/check-body.test.mjs";
    const previous = {
      integration: { "packages/x/old.int.test.ts": 5 },
      "project:tooling": { [SLOW]: 60, "project/quick.test.mjs": 1 },
      "web:components": { "app/a.browser.test.tsx": 40 },
      "web:unit": { "app/a.test.ts": 9 },
    };
    /** A refresh of runs whose unit shards log `lines` and integration shards one file. */
    const book = (/** @type {string[]} */ args, /** @type {string[]} */ lines, conclusion = "success") => {
      const jobs = [...UNIT_JOBS, "integration-1", ...COMPONENT_JOBS].map((name, i) => ({
        name,
        databaseId: i + 1,
        conclusion,
      }));
      const log = (/** @type {string[]} */ ...files) =>
        ["##[group]Run node scripts/ci/test-job.mjs --shard=1/3", ...files].join("\n");
      const text = (/** @type {string} */ name) =>
        name.startsWith("unit")
          ? log(...lines)
          : log(" ✓  integration  packages/x/new.int.test.ts (1 test) 7000ms");
      /** @type {string[]} */ const read = [];
      /** @type {any} */ let table = null;
      /** @type {any} */ let ceilings = { "web:components": 900, unit: 400 };
      const { runIds, tiers } = refreshArgs(args);
      refresh(
        runIds,
        {
          gh: (a) => {
            if (a[0] === "run") return JSON.stringify({ jobs });
            const { name } = jobs[Number(/jobs\/(\d+)\//.exec(a[2] ?? "")?.[1]) - 1];
            read.push(name);
            return text(name);
          },
          write: (t) => (table = JSON.parse(t)),
          log: () => {},
          ceiling: {
            previous: () => previous,
            read: () => ceilings,
            write: (t) => (ceilings = JSON.parse(t)),
            filePrune: () => false,
            warn: () => {},
          },
        },
        { tiers },
      );
      return { read, table, ceilings };
    };
    const UNIT_LINES = [" ✓  web:unit  app/b.test.ts (1 test) 20000ms"];

    it("reads their shards only and keeps the other tiers' entries and ceiling", () => {
      const { read, table, ceilings } = book(["--tiers", "unit,integration", "1"], UNIT_LINES);
      expect([...new Set(read)].sort()).toEqual(["integration-1", ...UNIT_JOBS]);
      expect(table["web:components"]).toEqual(previous["web:components"]);
      expect(table.integration).toEqual({ "packages/x/new.int.test.ts": 7 });
      expect(table["web:unit"]).toEqual({ "app/b.test.ts": 20 });
      // 20 s, and the 60 s of the tooling test the runs left out: 80 s and 3%, up to ten.
      expect(ceilings).toEqual({ "web:components": 900, unit: 90 });
    });

    it("keeps a slow tooling test's entry only while no run measured it", () => {
      expect(book(["1"], UNIT_LINES).table["project:tooling"]).toEqual({ [SLOW]: 60 });
      const ran = book(["1"], [...UNIT_LINES, ` ✓  project:tooling  ${SLOW} (1 test) 50000ms`]);
      expect(ran.table["project:tooling"]).toEqual({ [SLOW]: 50 });
    });

    it("leaves the unit projects' tables whole when only another tier is read", () => {
      const { table } = book(["--tiers", "integration", "1"], UNIT_LINES);
      expect(table["project:tooling"]).toEqual(previous["project:tooling"]);
      expect(table["web:unit"]).toEqual(previous["web:unit"]);
    });

    it("leaves the unit ceiling alone on a run whose unit shards didn't all pass", () => {
      expect(book(["--tiers", "unit", "1"], UNIT_LINES, "failure").ceilings.unit).toBe(400);
    });
  });

  it("books a change that halved every file only with --no-pace", () => {
    const before = { "app/a.test.ts": 4, "app/b.test.ts": 6, "app/c.test.ts": 8 };
    const log = [
      "##[group]Run node scripts/ci/test-job.mjs --shard=1/1",
      ...Object.entries(before).map(([f, s]) => ` ✓  web:unit  ${f} (1 test) ${s * 500}ms`),
    ].join("\n");
    const booked = (/** @type {string[]} */ args) => {
      /** @type {string[]} */ const written = [];
      const { runIds, noPace } = refreshArgs(args);
      refresh(
        runIds,
        {
          gh: (a) => (a[0] === "run" ? JSON.stringify({ jobs: [{ name: "unit-1", databaseId: 2 }] }) : log),
          write: (text) => written.push(text),
          log: () => {},
          ceiling: {
            previous: () => ({ "web:unit": before }),
            read: () => ({}),
            write: () => {},
            filePrune: () => false,
            warn: () => {},
          },
        },
        { noPace },
      );
      return JSON.parse(written[0])["web:unit"];
    };
    expect(booked(["--no-pace", "1"])).toEqual({
      "app/a.test.ts": 2,
      "app/b.test.ts": 3,
      "app/c.test.ts": 4,
    });
    // Without it, the change reads as a fast runner's, up to the pace's cap (1/1.35): 2 × 1.35, not 2.
    expect(booked(["1"])).toEqual({ "app/a.test.ts": 2.7, "app/b.test.ts": 4.1, "app/c.test.ts": 5.4 });
  });

  it("books a prune with --changed-since: the pruned files keep their speed-up, the others the runner's pace", () => {
    // A runner 1.2× slow; three files were pruned to half their time (0.6× here).
    const before = {
      "app/a.test.ts": 4,
      "app/b.test.ts": 6,
      "app/c.test.ts": 8,
      "app/d.test.ts": 4,
      "app/e.test.ts": 6,
      "app/f.test.ts": 8,
    };
    const pruned = new Set(["app/d.test.ts", "app/e.test.ts", "app/f.test.ts"]);
    const log = [
      "##[group]Run node scripts/ci/test-job.mjs --shard=1/1",
      ...Object.entries(before).map(
        ([f, s]) => ` ✓  web:unit  ${f} (1 test) ${Math.round(s * (pruned.has(f) ? 600 : 1200))}ms`,
      ),
    ].join("\n");
    const booked = (/** @type {((project: string, file: string) => boolean) | undefined} */ paceSkip) => {
      /** @type {string[]} */ const written = [];
      refresh(
        "1",
        {
          gh: (a) => (a[0] === "run" ? JSON.stringify({ jobs: [{ name: "unit-1", databaseId: 2 }] }) : log),
          write: (text) => written.push(text),
          log: () => {},
          ceiling: {
            previous: () => ({ "web:unit": before }),
            read: () => ({}),
            write: () => {},
            filePrune: () => false,
            warn: () => {},
          },
        },
        { paceSkip },
      );
      return JSON.parse(written[0])["web:unit"];
    };
    expect(booked((_, file) => pruned.has(file))).toEqual({
      "app/a.test.ts": 4,
      "app/b.test.ts": 6,
      "app/c.test.ts": 8,
      "app/d.test.ts": 2,
      "app/e.test.ts": 3,
      "app/f.test.ts": 4,
    });
    // Without it, the median pace (0.9) takes part of the prune for the runner's and raises the others.
    expect(booked(undefined)["app/a.test.ts"]).toBeGreaterThan(4);
    expect(refreshArgs(["--changed-since", "abc1234", "1", "2"])).toMatchObject({
      runIds: ["1", "2"],
      changedSince: "abc1234",
    });
    expect(() => refreshArgs(["--changed-since", "abc1234", "--no-pace", "1"])).toThrow(/run ids alone/);
    expect(() => refreshArgs(["--changed-since", "HEAD", "1"])).toThrow(/takes a commit/);
  });

  it("refuses an unknown flag", () => {
    expect(() => refreshArgs(["--nopace", "1"])).toThrow(/unknown flag --nopace/);
  });
});

// A shard log with a table-driven file: the reporter counts its cases at run time.
const EACH_LOG = [
  "2027-06-09T12:00:00.0000000Z ##[group]Run node scripts/ci/test-job.mjs --time-gate --project web:components --project web:components:ny --shard=2/3 --reporter=default",
  "2027-06-09T12:00:01.0000000Z  ✓  web:components (chromium)  app/t/each.browser.test.tsx (12 tests | 2 skipped) 6000ms",
  "2027-06-09T12:00:01.1000000Z    ✓ quiet hours start at %s (1)",
  "2027-06-09T12:00:02.0000000Z  ✓  web:components:ny (chromium)  app/t/x.browser.test.tsx (24 tests) 31486ms",
  "2027-06-09T12:00:03.0000000Z ##[group]Run node scripts/ci/test-job.mjs --quarantine --project web:components --reporter=default",
  "2027-06-09T12:00:04.0000000Z  ✓  web:components (chromium)  app/t/q.browser.test.tsx (8 tests | 7 skipped) 500ms",
].join("\n");

describe("the census", () => {
  it("counts each project's files, run-time tests and file-seconds, a file in two logs once", () => {
    expect(censusRows([LOG, EACH_LOG])).toEqual([
      // y (3 tests, its first line) and z (1) from LOG, each (12) from EACH_LOG; not the quarantined q.
      { project: "web:components", files: 3, tests: 16, skipped: 2, seconds: 8.8 },
      // x is in both logs: once.
      { project: "web:components:ny", files: 1, tests: 24, skipped: 0, seconds: 31.5 },
    ]);
    expect(censusRows([])).toEqual([]);
  });

  it("reads queue wait and peak concurrency from a run's jobs, leaving out skipped ones", () => {
    const at = (/** @type {number} */ s) => new Date(Date.UTC(2027, 5, 9, 12, 0, s)).toISOString();
    const job = (
      /** @type {string} */ name,
      /** @type {number} */ created,
      /** @type {number} */ started,
      /** @type {number} */ completed,
      conclusion = "success",
    ) => ({
      name,
      created_at: at(created),
      started_at: at(started),
      completed_at: at(completed),
      conclusion,
    });
    const q = queueWait([
      job("plan", 0, 1, 10),
      job("unit-1", 10, 12, 40),
      job("components-1", 10, 20, 50),
      job("components-2", 10, 13, 30),
      // Four at once from 20 s to 21 s.
      job("static", 10, 10, 21),
      job("browser", 10, 10, 9, "skipped"),
      { name: "never", created_at: at(10), started_at: null, completed_at: null, conclusion: null },
    ]);
    expect(q).toEqual({
      jobs: 5,
      medianWaitSeconds: 2,
      maxWaitSeconds: 10,
      peakConcurrentJobs: 4,
      waits: [
        { name: "components-1", seconds: 10 },
        { name: "components-2", seconds: 3 },
        { name: "unit-1", seconds: 2 },
        { name: "plan", seconds: 1 },
        { name: "static", seconds: 0 },
      ],
    });
    // A job ending as another starts doesn't overlap it.
    expect(queueWait([job("a", 0, 0, 10), job("b", 0, 10, 20)]).peakConcurrentJobs).toBe(1);
    expect(queueWait([])).toMatchObject({
      jobs: 0,
      medianWaitSeconds: 0,
      maxWaitSeconds: 0,
      peakConcurrentJobs: 0,
    });
  });

  it("censuses runs through gh: their shard logs, then their jobs", () => {
    /** @type {string[][]} */ const calls = [];
    const runJobs = [
      {
        name: "components-1",
        created_at: "2027-06-09T12:00:05Z",
        started_at: "2027-06-09T12:00:07Z",
        completed_at: "2027-06-09T12:05:00Z",
        conclusion: "success",
      },
      {
        name: "plan",
        created_at: "2027-06-09T12:00:00Z",
        started_at: "2027-06-09T12:00:01Z",
        completed_at: "2027-06-09T12:00:05Z",
        conclusion: "success",
      },
    ];
    const out = census("7", {
      gh: (args) => (
        calls.push(args),
        args[0] === "run"
          ? JSON.stringify({ jobs: [{ name: "components-1", databaseId: 2 }] })
          : args[1] === "--paginate"
            ? runJobs.map((j) => JSON.stringify(j)).join("\n")
            : EACH_LOG
      ),
      log: () => {},
    });
    expect(calls).toEqual([
      ["run", "view", "7", "--json", "jobs"],
      ["api", "--allow-escape-sequences", "repos/{owner}/{repo}/actions/jobs/2/logs"],
      ["api", "--paginate", "repos/{owner}/{repo}/actions/runs/7/jobs?per_page=100", "--jq", ".jobs[]"],
    ]);
    expect(out).toEqual([
      {
        run: "7",
        created: "2027-06-09T12:00:00Z",
        projects: censusRows([EACH_LOG]),
        queue: expect.objectContaining({ jobs: 2, maxWaitSeconds: 2, peakConcurrentJobs: 1 }),
      },
    ]);
    expect(() => census([], { gh: () => "", log: () => {} })).toThrow(/census: at least one/);
    expect(() => census("x", { gh: () => "", log: () => {} })).toThrow(/census: a run id/);
  });
});

describe("the ceiling's ratchet", () => {
  it("lowers the ceiling to the total plus 3%, rounded up to 10 s, and never raises it", () => {
    // 3000 × 1.03 = 3090; 3001 × 1.03 = 3091.03, up to 3100.
    expect(ratchetCeiling({ total: 3000, previousTotal: 3100, ceiling: 3670 })).toEqual({
      ceiling: 3090,
      lowered: true,
      prune: false,
    });
    expect(ratchetCeiling({ total: 3001, previousTotal: 3100, ceiling: 3670 }).ceiling).toBe(3100);
    expect(ratchetCeiling({ total: 3560, previousTotal: 3600, ceiling: 3670 })).toMatchObject({
      ceiling: 3670,
      lowered: false,
    });
    expect(ratchetCeiling({ total: 4000, previousTotal: 4100, ceiling: 3670 })).toMatchObject({
      ceiling: 3670,
      lowered: false,
    });
  });

  it.each([
    // [total, previousTotal, prune]: a rise to within 1% of 3670 (3633.3) or over it.
    [3640, 3600, true],
    [3700, 3600, true],
    [3640, 3640, false],
    [3640, 3650, false],
    [3630, 3500, false],
    [3640, null, false],
  ])("a total of %d after %s asks for a prune item: %s", (total, previousTotal, prune) => {
    expect(ratchetCeiling({ total, previousTotal, ceiling: 3670 }).prune).toBe(prune);
  });

  it("sums the web:components tier and the kit's component tests, which run in its shards", () => {
    expect(
      tierTotal({
        "web:components": { a: 10.25, b: 2.1 },
        "web:components:ny": { a: 31.5 },
        "ui:components": { b: 4 },
        "data:unit": { c: 1 },
      }),
    ).toBe(16.4);
    expect(tierTotal({})).toBe(0);
  });

  it("files a triaged prune item into fixes-tooling only while no test-budget item or open prune item stands", () => {
    /** @type {Record<string, { status: string, title?: string }[]>} */
    const open = {
      "test-budget": [{ status: "landed" }],
      "fixes-tooling": [{ status: "triaged", title: "Some other tooling fix" }],
    };
    /** @type {string[][]} */ const adds = [];
    const file = pruneFiler((args) => {
      if (args[1] === "list") return JSON.stringify(open[args[3]] ?? []);
      adds.push(args);
      return "";
    });
    expect(file({ total: 3700, ceiling: 3670 })).toBe(true);
    expect(adds).toHaveLength(1);
    expect(adds[0].slice(0, 3)).toEqual(["backlog", "add", "change"]);
    expect(adds[0][adds[0].indexOf("--prd") + 1]).toBe("fixes-tooling");
    expect(adds[0][adds[0].indexOf("--status") + 1]).toBe("triaged");
    // The filed item's own title is what makes it count as an open prune item next time.
    open["fixes-tooling"].push({ status: "triaged", title: adds[0][3] });
    expect(file({ total: 3700, ceiling: 3670 })).toBe(false);
    open["fixes-tooling"] = [{ status: "landed", title: adds[0][3] }];
    open["test-budget"] = [{ status: "in-progress" }];
    expect(file({ total: 3700, ceiling: 3670 })).toBe(false);
    expect(adds).toHaveLength(1);
  });

  /** A run's jobs: each `[name, conclusion]` gets the id of its place in the list. */
  const runOf = (/** @type {[string, string][]} */ jobs) => ({
    json: JSON.stringify({
      jobs: jobs.map(([name, conclusion], i) => ({ name, conclusion, databaseId: i })),
    }),
    // components-1 runs the one component file, the unit shards a unit file, the rest nothing.
    log: (/** @type {number} */ id, /** @type {number} */ ms) =>
      jobs[id][0] === "components-1"
        ? `##[group]Run node scripts/ci/test-job.mjs --shard=1/9\n ✓  web:components (chromium)  app/m.browser.test.tsx (1 test) ${ms}ms`
        : jobs[id][0].startsWith("unit-")
          ? `##[group]Run node scripts/ci/test-job.mjs --shard=1/2\n ✓  data:unit  src/u.test.ts (1 test) 5ms`
          : "",
  });
  const ok = (/** @type {string[]} */ names) =>
    names.map((n) => /** @type {[string, string]} */ ([n, "success"]));
  const COMPLETE = runOf([...ok(UNIT_JOBS), ...ok(COMPONENT_JOBS)]);
  const refreshWith = (
    /** @type {ReturnType<typeof runOf>} */ run,
    /** @type {number} */ ms,
    /** @type {number} */ before,
    /** @type {number} */ ceiling,
    refuse = false,
  ) => {
    /** @type {string[]} */ const warnings = [];
    /** @type {string[]} */ const ceilings = [];
    /** @type {{ total: number, ceiling: number }[]} */ const pruned = [];
    /** @type {string[]} */ const lines = [];
    refresh("1", {
      gh: (args) => (args[0] === "run" ? run.json : run.log(Number(/jobs\/(\d+)\//.exec(args[2])?.[1]), ms)),
      write: () => {},
      log: (line) => lines.push(line),
      ceiling: {
        previous: () => ({ "web:components": { "app/m.browser.test.tsx": before } }),
        read: () => ({ "web:components": ceiling }),
        write: (text) => ceilings.push(text),
        filePrune: (at) => {
          pruned.push(at);
          if (refuse) throw new Error("backlog: the topic is done or retired");
          return true;
        },
        warn: (line) => warnings.push(line),
      },
    });
    return { ceilings: ceilings.map((t) => JSON.parse(t)), pruned, lines, warnings };
  };

  it("a refresh of a whole run lowers the ceilings file and files the prune item it asks for", () => {
    expect(refreshWith(COMPLETE, 100_000, 120, 200)).toMatchObject({
      ceilings: [{ "web:components": 110 }],
      pruned: [],
    });
    expect(refreshWith(COMPLETE, 199_000, 150, 200)).toMatchObject({
      ceilings: [],
      pruned: [{ total: 199, ceiling: 200 }],
    });
    expect(refreshWith(COMPLETE, 199_000, 199, 200)).toMatchObject({ ceilings: [], pruned: [] });
  });

  it("a refused prune filing is reported, not thrown, once the table and ceiling step are done", () => {
    const out = refreshWith(COMPLETE, 199_000, 150, 200, true);
    expect(out.pruned).toEqual([{ total: 199, ceiling: 200 }]);
    expect(out.lines.some((l) => l.includes("ceiling stays 200"))).toBe(true);
    expect(out.warnings).toEqual([expect.stringContaining("done or retired")]);
  });

  it.each([
    ["a unit-only run", runOf(ok(UNIT_JOBS)), "components-1 missing"],
    [
      "a narrowed run",
      runOf([
        ["unit-1", "success"],
        ["components-1", "success"],
        ...COMPONENT_JOBS.slice(1).map((n) => /** @type {[string, string]} */ ([n, "skipped"])),
      ]),
      "components-2 skipped",
    ],
    [
      "a run with an unfinished shard",
      runOf([...ok(COMPONENT_JOBS.slice(0, -1)), [COMPONENT_JOBS.at(-1) ?? "", ""]]),
      `${COMPONENT_JOBS.at(-1)} unfinished`,
    ],
  ])("a refresh of %s leaves the ceiling alone, and says why", (_, run, why) => {
    // Its low total would otherwise lower the ceiling (to 110) and could ask for a prune item.
    const out = refreshWith(run, 100_000, 50, 200);
    expect(out.ceilings).toEqual([]);
    expect(out.pruned).toEqual([]);
    expect(out.lines.find((l) => l.includes("ceiling is left alone"))).toContain(why);
  });

  it("names what a run lacks of the component tier", () => {
    expect(tierShortfall(COMPLETE.json)).toEqual([]);
    expect(tierShortfall(JSON.stringify({ jobs: [] }))).toEqual(COMPONENT_JOBS.map((n) => `${n} missing`));
    expect(
      tierShortfall(
        JSON.stringify({
          jobs: [
            ...ok(COMPONENT_JOBS)
              .slice(1)
              .map(([name]) => ({ name, conclusion: "success" })),
            { name: "components-1", conclusion: "failure" },
          ],
        }),
      ),
    ).toEqual(["components-1 failure"]);
  });
});

describe("the runner pace", () => {
  // LOG's sharded step: x (ny) 31.486 s, y 2.4 s, z 0.391 s.
  const lines = parseFileLines(LOG);

  it("is a shard's tabled files' measured over table seconds, each at its own project's, capped as the gate caps it", () => {
    // x and y tabled (x in the ny table only), z new to the table: 33.886 s over 28 s.
    const durations = {
      "web:components": { "app/t/y.browser.test.tsx": 2 },
      "web:components:ny": { "app/t/x.browser.test.tsx": 26 },
    };
    expect(logPace("components-1", lines, durations)).toEqual({
      job: "components-1",
      files: 2,
      measured: 33.9,
      tabled: 28,
      ratio: 1.21,
      pace: 1.21,
    });
    // A slow runner reads raw past the cap; a fast one reads 1 capped, its raw under.
    const slow = logPace("components-1", lines, { "web:components:ny": { "app/t/x.browser.test.tsx": 15 } });
    expect([slow.ratio, slow.pace]).toEqual([2.099, 1.35]);
    const fast = logPace("components-1", lines, { "web:components:ny": { "app/t/x.browser.test.tsx": 63 } });
    expect([fast.ratio, fast.pace]).toEqual([0.5, 1]);
    expect(logPace("components-1", lines, {})).toMatchObject({ files: 0, ratio: null, pace: 1 });
  });

  it("sums a window per shard and over all shards: slowest and its run, median, runs used", () => {
    const job = (/** @type {string} */ name, /** @type {number | null} */ ratio) => ({
      job: name,
      files: 1,
      measured: 1,
      tabled: 1,
      ratio,
      pace: 1,
    });
    const run = (/** @type {string} */ id, /** @type {ReturnType<typeof job>[]} */ jobs) => ({
      run: id,
      created: null,
      commit: null,
      jobs,
    });
    expect(
      paceWindow([
        run("1", [job("components-10", 1.1), job("components-2", 1.4)]),
        run("2", [job("components-10", 1.3), job("components-2", null)]),
        run("3", [job("components-10", 1.2), job("components-2", 1.0)]),
      ]),
    ).toEqual([
      { job: "components-2", slowest: 1.4, slowestRun: "1", median: 1.2, runs: ["1", "3"] },
      { job: "components-10", slowest: 1.3, slowestRun: "2", median: 1.2, runs: ["1", "2", "3"] },
      { job: "all", slowest: 1.4, slowestRun: "1", median: 1.2, runs: ["1", "2", "3"] },
    ]);
  });

  it("reads runs through gh against the table at each run's commit, and lists a window's runs", () => {
    const view = (/** @type {string} */ sha) =>
      JSON.stringify({
        headSha: sha,
        createdAt: "2027-06-09T12:00:00Z",
        jobs: [
          { name: "components-1", databaseId: 7, conclusion: "failure" },
          { name: "components-2", databaseId: 8, conclusion: "skipped" },
          { name: "static", databaseId: 9, conclusion: "success" },
        ],
      });
    /** @type {string[][]} */ const calls = [];
    /** @type {string[]} */ const logged = [];
    const io = {
      gh: (/** @type {string[]} */ args) => {
        calls.push(args);
        if (args[1] === "list") return JSON.stringify([{ databaseId: 41 }, { databaseId: 42 }]);
        if (args[1] === "view") return view(args[2] === "41" ? "aaa" : "bbb");
        return LOG;
      },
      log: (/** @type {string} */ line) => logged.push(line),
      tableAt: (/** @type {string} */ sha) =>
        sha === "aaa" ? { "web:components:ny": { "app/t/x.browser.test.tsx": 31.486 } } : null,
      table: () => ({ "web:components:ny": { "app/t/x.browser.test.tsx": 15.743 } }),
      now: () => new Date("2027-06-10T08:00:00Z"),
    };
    const { runs, text } = pace(["--days", "7", "--branch", "dev"], io);
    expect(calls[0]).toEqual([
      "run",
      "list",
      "--workflow",
      "ci.yml",
      "--status",
      "completed",
      "--created",
      ">=2027-06-03",
      "--limit",
      "1000",
      "--json",
      "databaseId",
      "--branch",
      "dev",
    ]);
    // Only the shard job that ran logs: the skipped one and static aren't read.
    expect(calls.filter((c) => c[0] === "api").map((c) => c[2])).toEqual([
      "repos/{owner}/{repo}/actions/jobs/7/logs",
      "repos/{owner}/{repo}/actions/jobs/7/logs",
    ]);
    // Run 41 at its own commit's table; 42's commit isn't known, so the working copy's.
    expect(runs.map((r) => r.jobs.map((j) => [j.job, j.ratio]))).toEqual([
      [["components-1", 1]],
      [["components-1", 2]],
    ]);
    expect(logged).toEqual(["42: no durations table at bbb; using the working copy's"]);
    expect(text).toMatch(/all shards +slowest 2 \(over 1\.35\) \(run 42\)/);
    expect(() => pace(["41", "--days", "7"], io)).toThrow(/not both/);
    expect(() => pace(["abc"], io)).toThrow(/a run id/);
  });
});

// A suite-wide change's pace, measured over runs (suite-pace.mjs), and the refresh that books it (B-2640).
// Runners' speeds, by run and shard: the slow ones take 1.5 times the fast ones' time.
const SPEEDS = [0.9, 1.3, 1, 0.95, 1.35, 1.1, 1.2];
const speed = (/** @type {number} */ run, /** @type {number} */ shard) =>
  SPEEDS[(run * 3 + shard) % SPEEDS.length];
/** What the startup doesn't tell of a run's pace: up to 1% either way. */
const noise = (/** @type {number} */ run) => [1, 1.01, 0.99, 1.005, 0.995][run % 5];

/** Runs whose files take `gain` of their time, on runners `slow` times as slow. */
const samples = (/** @type {number} */ count, gain = 1, slow = 1) =>
  Array.from({ length: count }, (_, run) => ({
    run: String(run),
    shards: Array.from({ length: 9 }, (_, shard) => ({
      pace: speed(run, shard) * slow * gain * noise(run),
      startup: 3 * speed(run, shard) * slow,
    })),
  }));

describe("suitePace", () => {
  it("finds a gain, and backs no more than its 95% bound rounded up", () => {
    const found = suitePace(samples(10), samples(10, 0.9));
    expect(found.ratio).toBeCloseTo(0.9, 5);
    expect(found.upper).toBeGreaterThan(found.ratio);
    expect(found.bound).toBe(0.91);
  });

  it("takes faster runners for runners, not for a gain", () => {
    const found = suitePace(samples(10), samples(10, 1, 0.8));
    expect(found.ratio).toBeCloseTo(1, 2);
    expect(found.bound).toBeGreaterThanOrEqual(1);
  });

  it("shows a slower suite as slower, on faster runners too", () => {
    expect(suitePace(samples(10), samples(10, 1.1, 0.8)).bound).toBeGreaterThan(1.1);
  });

  it.each([
    ["no faster", 1],
    ["10% slower", 1.1],
  ])("doesn't take a slower startup for a gain: a suite %s, its startup 1 s longer", (_, gain) => {
    const after = samples(10, gain).map((r) => ({
      ...r,
      shards: r.shards.map((s) => ({ ...s, startup: s.startup + 1 })),
    }));
    expect(suitePace(samples(10), after).bound).toBeGreaterThanOrEqual(gain);
  });

  it("adds the slope's own doubt when the two sides' startups differ", () => {
    const rough = samples(10).map((r, i) => ({
      ...r,
      shards: r.shards.map((s) => ({ ...s, pace: s.pace * s.startup ** (i % 2 ? 0.2 : -0.2) })),
    }));
    const near = suitePace(rough, samples(10, 0.8)).error;
    expect(suitePace(rough, samples(10, 0.8, 0.5)).error).toBeGreaterThan(near);
  });

  it("backs less of the same gain with fewer runs", () => {
    const few = suitePace(samples(MIN_RUNS), samples(MIN_RUNS, 0.9)).upper;
    expect(few).toBeGreaterThan(suitePace(samples(20), samples(20, 0.9)).upper);
  });

  it("refuses too few runs on either side", () => {
    expect(() => suitePace(samples(MIN_RUNS - 1), samples(10))).toThrow(
      /runs before the change; there are 4/,
    );
    expect(() => suitePace(samples(10), [])).toThrow(/runs after the change; there are 0/);
  });

  it.each([
    [4, 2.132],
    [9, 1.833],
    [30, 1.697],
  ])("knows Student's t at %i degrees of freedom", (df, t) => {
    expect(Math.abs(t95(df) - t)).toBeLessThan(0.005);
  });
});

const at = (/** @type {number} */ seconds) =>
  new Date(Date.UTC(2027, 5, 9, 12) + seconds * 1000).toISOString();
const RED = String.fromCharCode(27);

/** A shard's log: Vitest starts after `startup` seconds, then each file's line. */
const shardLog = (/** @type {number} */ startup, /** @type {[string, string, number][]} */ files) =>
  [
    `${at(-5)} ##[group]Run node scripts/ci/env.mjs`,
    `${at(0)} ##[group]Run node scripts/ci/test-job.mjs --project web:components --shard=1/9`,
    `${at(startup)} ${RED}[1m${RED}[46m RUN ${RED}[49m${RED}[22m ${RED}[36mv5.1.0 ${RED}[39m`,
    ...files.map(([project, f, s]) => `${at(90)}  ✓  ${project}  ${f} (1 test) ${Math.round(s * 1000)}ms`),
    `${at(100)} ##[group]Run node scripts/ci/test-job.mjs --quarantine --project web:components`,
    `${at(160)}  RUN  v5.1.0`,
  ].join("\n");

describe("startupSeconds", () => {
  it("is the sharded test step's start to Vitest's first RUN line", () => {
    expect(startupSeconds(shardLog(3.2, []))).toBeCloseTo(3.2);
    expect(startupSeconds(`${at(0)} ##[group]Run node scripts/ci/test-job.mjs --shard=1/9`)).toBeNull();
    expect(startupSeconds(`${at(0)}  RUN  v5.1.0`)).toBeNull();
  });
});

describe("the refresh of a suite-wide change", () => {
  const CHANGE = "c0ffee1";
  const file = (/** @type {number} */ shard, /** @type {string} */ f) => `app/s${shard}${f}.browser.test.tsx`;
  const SHARDS = COMPONENT_JOBS.map((/** @type {string} */ _, /** @type {number} */ i) => i);
  const TABLE = {
    "data:unit": { "src/a.test.ts": 2, "src/b.test.ts": 4, "src/c.test.ts": 6 },
    "web:components": Object.fromEntries(
      SHARDS.flatMap((/** @type {number} */ s) => [
        [file(s, "a"), 10],
        [file(s, "b"), 20],
        [file(s, "c"), 30],
        [file(s, "d"), 40],
      ]),
    ),
  };
  const OLDER = { ...TABLE, "data:unit": {} };
  const JOBS = ["unit-1", ...COMPONENT_JOBS];

  /**
   * CI as gh and git show it: ten runs without the change, ten with it (their files at
   * `gain` of their time, `grown` the first file's own growth).
   */
  const world = ({ gain = 0.9, grown = 1, table = TABLE, ceiling = 2000, older = 0, onHead = true } = {}) => {
    const runs = Array.from({ length: 20 }, (_, i) => ({ id: 100 + i, sha: `sha${i}`, with: i >= 10 }));
    /** @type {string[]} */ const written = [];
    /** @type {string[]} */ const ceilings = [];
    /** @type {string[]} */ const lines = [];
    const io = {
      gh: (/** @type {string[]} */ args) => {
        if (args[1] === "list")
          return JSON.stringify([
            ...runs.map((r) => ({ databaseId: r.id, headSha: r.sha })),
            { databaseId: 1, headSha: "gone" },
            { databaseId: 2, headSha: "unit-only" },
          ]);
        if (args[1] === "view")
          return JSON.stringify({
            jobs: (args[2] === "2" ? ["unit-1"] : JOBS).map((name, j) => ({
              name,
              databaseId: Number(args[2]) * 100 + j,
              conclusion: "success",
            })),
          });
        const id = Number(/jobs\/(\d+)\//.exec(args[2])?.[1]);
        const [run, job] = [Math.floor(id / 100) - 100, id % 100];
        const pace = speed(run, job) * noise(run % 10);
        if (job === 0)
          return shardLog(
            3,
            Object.entries(TABLE["data:unit"]).map(([f, s]) => ["data:unit", f, s * pace]),
          );
        const own = (/** @type {string} */ f) =>
          runs[run].with ? gain * (f === "a" && job === 1 ? grown : 1) : 1;
        return shardLog(
          3 * speed(run, job),
          ["a", "b", "c", "d"].map((f, i) => [
            "web:components (chromium)",
            file(job - 1, f),
            (i + 1) * 10 * pace * own(f),
          ]),
        );
      },
      log: (/** @type {string} */ line) => lines.push(line),
      write: (/** @type {string} */ text) => written.push(text),
      tableAt: (/** @type {string} */ sha) =>
        sha === "gone" ? null : Number(sha.slice(3)) < older ? OLDER : TABLE,
      tableSince: () => "2027-06-09T12:00:00Z",
      hasChange: (/** @type {string} */ sha, /** @type {string} */ change) =>
        change === CHANGE && (sha === "HEAD" ? onHead : runs.some((r) => r.sha === sha && r.with)),
      ceiling: {
        previous: () => table,
        read: () => ({ "web:components": ceiling }),
        write: (/** @type {string} */ text) => ceilings.push(text),
        filePrune: () => false,
        warn: () => {},
      },
    };
    return {
      lines,
      ceilings,
      written,
      book: (/** @type {number} */ pace) => {
        refreshChange({ pace, commit: CHANGE }, io);
        return /** @type {typeof TABLE} */ (JSON.parse(written[0]));
      },
    };
  };

  it("books the component files at the stated pace and leaves the unit files alone", () => {
    const at91 = world();
    const booked = at91.book(0.91);
    expect(booked["web:components"][file(0, "b")]).toBe(18.2);
    expect(booked["web:components"][file(8, "d")]).toBe(36.4);
    expect(booked["data:unit"]).toEqual(TABLE["data:unit"]);
    // 900 s × 0.91 = 819 s, plus 3%, rounded up.
    expect(at91.ceilings.map((t) => JSON.parse(t))).toEqual([{ "web:components": 850 }]);
  });

  it("caps only the runner's pace, so a big gain isn't booked twice over", () => {
    const booked = world({ gain: 0.6 }).book(0.61);
    expect(booked["web:components"][file(0, "d")]).toBe(24.4);
  });

  it("books a file that got slower than the rest slower", () => {
    const booked = world({ grown: 2 }).book(0.91);
    expect(booked["web:components"][file(0, "a")]).toBeGreaterThan(18);
    expect(booked["web:components"][file(0, "b")]).toBe(18.2);
  });

  it("prints the runs on each side, their spread and what they back", () => {
    const { lines, book } = world();
    book(0.95);
    const text = lines.join("\n");
    expect(text).toMatch(/10 runs without c0ffee1, pace [\d.]+ to [\d.]+ .*\n {2}100 [\d.]+, 101 /);
    expect(text).toMatch(/10 runs with c0ffee1, pace [\d.]+ to [\d.]+ .*\n {2}110 [\d.]+, 111 /);
    expect(text).toContain("standard error");
    expect(text).toContain(
      "of 22 green runs since the table changed, left out 0 on another table and 1 without",
    );
    expect(text).toContain("so the runs back 0.91");
    expect(text).toContain("1: left out, git hasn't its commit");
  });

  it.each([
    ["a pace under what the runs back", {}, 0.9, /back a pace of 0.91, not 0.9/],
    ["any pace when nothing got faster", { gain: 1 }, 0.99, /no gain past their noise/],
    ["any pace when the suite got slower", { gain: 1.1 }, 0.99, /no gain past their noise/],
    ["a change HEAD doesn't have", { onHead: false }, 0.95, /HEAD doesn't have the change/],
    ["a table the runs without the change don't have", { older: 10 }, 0.95, /before the change; there are 0/],
    ["a table changed since every run (a second booking)", { table: OLDER }, 0.95, /there are 0/],
  ])("refuses %s, and writes nothing", (_, options, pace, why) => {
    const refused = world(options);
    expect(() => refused.book(pace)).toThrow(why);
    expect(refused.written).toEqual([]);
    expect(refused.ceilings).toEqual([]);
  });

  it("never raises the ceiling", () => {
    const low = world({ ceiling: 800 });
    low.book(0.95);
    expect(low.ceilings).toEqual([]);
  });

  it("takes --pace and --change together, and nothing else with them", () => {
    expect(refreshArgs(["--pace", "0.95", "--change", CHANGE])).toEqual({
      runIds: [],
      noPace: false,
      change: { pace: 0.95, commit: CHANGE },
      changedSince: null,
      tiers: null,
    });
    for (const [args, why] of /** @type {[string[], RegExp][]} */ ([
      [["--pace", "0.95"], /go together/],
      [["--change", CHANGE], /go together/],
      [["--pace", "0.95", "--change", CHANGE, "123"], /no run ids/],
      [["--pace", "0.95", "--change", CHANGE, "--no-pace"], /no --no-pace/],
      [["--pace", "0.95", "--change", CHANGE, "--tiers", "unit"], /--tiers with it/],
      [["--tiers", "units", "1"], /takes unit, integration, components/],
      [["--pace", "1.2", "--change", CHANGE], /between 0 and 1/],
      [["--pace", "0", "--change", CHANGE], /between 0 and 1/],
      [["--pace", "0.0", "--change", CHANGE], /between 0 and 1/],
      [["--pace", "0.95", "--change", "--output=x"], /takes a commit/],
    ]))
      expect(() => refreshArgs(args)).toThrow(why);
  });
});
