// The shards balanced by past durations (shards.mjs, shard-sequencer.mjs).
import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { shardSpecs } from "./shard-sequencer.mjs";
import {
  DURATIONS_FILE,
  balanceShards,
  durationsTable,
  medianRows,
  parseShardLog,
  readDurations,
  refresh,
  shardJobs,
  shardKey,
} from "./shards.mjs";

/** The unit and components tiers' shard jobs, as CI plans them. */
const { unit: UNIT_JOBS, components: COMPONENTS_TIER } =
  /** @type {{ jobs: { unit: string[], components: string[] } }} */ (
    JSON.parse(readFileSync(new URL("./tiers.json", import.meta.url), "utf8"))
  ).jobs;
/** The components tier's shards: the build job is the tier's too, and no shard. */
const COMPONENT_JOBS = COMPONENTS_TIER.filter((job) => job !== "build");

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

  it("CI's eight component shards split the committed table within its largest file", () => {
    expect(COMPONENT_JOBS).toEqual([
      "components-1",
      "components-2",
      "components-3",
      "components-4",
      "components-5",
      "components-6",
      "components-7",
      "components-8",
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
    const items = tableItems((project) => !isComponents(project));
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
    ).toThrow(/no unit-N or components-N jobs/);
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
});
