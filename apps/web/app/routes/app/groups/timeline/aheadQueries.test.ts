import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { upcomingQuery } from "../../../../lib/timeline/timeline.sync";
import { whenRange } from "../../../../lib/timeline/timelineFilterQuery.sync";
import { aheadQueries } from "./aheadQueries";

const GROUP = "0b6f3c1e-5d1a-4c2e-9a77-3f1d2b8c0001";
const AUTHOR = "0b6f3c1e-5d1a-4c2e-9a77-3f1d2b8c00a1";
const CUTOFF = "2026-11-18T18:01:00.000Z";
const AT = new Date(CUTOFF);
const NONE = { kind: null, author: null };

describe("aheadQueries", () => {
  it("starts what's ahead at the history's cutoff", () => {
    const { next } = aheadQueries(GROUP, NONE, CUTOFF);
    expect(next).toEqual(upcomingQuery(GROUP, NONE, AT));
    expect(next.params).toContain("2026-11-18T18:01:00.000000Z");
  });

  it("ignores the kind and author filters", () => {
    const filters = { kind: "event", author: AUTHOR } as const;
    expect(aheadQueries(GROUP, filters, CUTOFF).next).toEqual(upcomingQuery(GROUP, NONE, AT));
  });
});

describe("aheadQueries with a search", () => {
  const match = { sql: "timeline_entry.id IN (SELECT 1)", params: ["fall*", GROUP] };

  it("keeps the search", () => {
    const filters = { kind: "event", author: AUTHOR, match } as const;
    const { next } = aheadQueries(GROUP, filters, CUTOFF);
    expect(next).toEqual(upcomingQuery(GROUP, { kind: null, author: null, match }, AT));
    expect(next.sql).toContain("(timeline_entry.id IN (SELECT 1))");
    expect(next.params.slice(0, 4)).toEqual([GROUP, "event", "fall*", GROUP]);
  });

  it("no search is no condition", () => {
    expect(aheadQueries(GROUP, { ...NONE, match: null }, CUTOFF)).toEqual(aheadQueries(GROUP, NONE, CUTOFF));
  });
});

describe("aheadQueries with a care period", () => {
  it("keeps to the period's range, the search's too", () => {
    const match = { sql: "timeline_entry.id IN (SELECT 1)", params: ["fall*", GROUP] };
    const period = { from: "2026-11-08T18:00:00.000Z", to: "2026-11-20T18:00:00.000Z" };
    const { next } = aheadQueries(GROUP, { ...NONE, match }, CUTOFF, period);
    expect(next.sql).toContain("timeline_entry.occurred_at >= ? AND timeline_entry.occurred_at < ?");
    expect(next.params).toEqual(expect.arrayContaining(["2026-11-20T18:00:00.000000Z", "fall*"]));
    expect(aheadQueries(GROUP, NONE, CUTOFF, null)).toEqual(aheadQueries(GROUP, NONE, CUTOFF));
  });
});

// Run on SQLite over a fictional upcoming event: whether the Today card has a
// next item is a row rule, the same for every When choice's range.
describe("aheadQueries under a When choice", () => {
  const db = new DatabaseSync(":memory:");
  db.exec(`CREATE TABLE timeline_entry (id TEXT, group_id TEXT, kind TEXT, created_by TEXT, deleted_at TEXT,
             occurred_at TEXT, ends_at TEXT, all_day INTEGER, details TEXT, symptom_type_id TEXT)`);
  db.prepare("INSERT INTO timeline_entry VALUES (?, ?, 'event', ?, NULL, ?, NULL, 0, NULL, NULL)").run(
    "checkup",
    GROUP,
    AUTHOR,
    "2026-11-25T17:00:00.000000Z",
  );
  const nextIds = (when: ReturnType<typeof whenRange>) => {
    const { next } = aheadQueries(GROUP, NONE, CUTOFF, when);
    return db
      .prepare(next.sql)
      .all(...(next.params as string[]))
      .map((row) => row.id);
  };

  it("custom days ending before now leave no next item; ending ahead, it shows", () => {
    expect(nextIds(null)).toEqual(["checkup"]);
    expect(nextIds(whenRange({ from: "2026-11-01", to: "2026-11-10" }, AT))).toEqual([]);
    expect(nextIds(whenRange({ from: null, to: "2026-11-10" }, AT))).toEqual([]);
    expect(nextIds(whenRange({ from: "2026-11-01", to: "2026-11-30" }, AT))).toEqual(["checkup"]);
    expect(nextIds(whenRange({ preset: "7d" }, AT))).toEqual([]);
  });
});
