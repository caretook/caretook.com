import { describe, expect, it } from "vitest";
import { summariesOff } from "./daySummary.sync";
import { entryWindow, filteredCountQuery, historyWindow, upcomingWindow } from "./timeline.sync";
import { choicesCondition, NO_CHOICES, whenRange } from "./timelineFilterQuery.sync";

const GROUP = "0b6f3c1e-5d1a-4c2e-9a77-3f1d2b8c0001";
const ANA = "0b6f3c1e-5d1a-4c2e-9a77-3f1d2b8c00a1";
const BEN = "0b6f3c1e-5d1a-4c2e-9a77-3f1d2b8c00b2";
const TAG_A = "0b6f3c1e-5d1a-4c2e-9a77-3f1d2b8c0ta1";
const TAG_B = "0b6f3c1e-5d1a-4c2e-9a77-3f1d2b8c0tb2";
const one = (sql: string) => sql.replace(/\s+/g, " ").trim();
const NOW = new Date("2026-11-18T18:01:30.000Z");

const condition = (choices: Partial<typeof NO_CHOICES>) => {
  const c = choicesCondition({ ...NO_CHOICES, ...choices });
  if (!c) throw new Error("no condition");
  expect(c.sql.split("?").length - 1, "one placeholder per parameter").toBe(c.params.length);
  return { sql: one(c.sql), params: c.params };
};

describe("choicesCondition (the timeline's filter choices as one condition)", () => {
  it("is null with nothing chosen, and a narrowing without its kind is nothing", () => {
    expect(choicesCondition(NO_CHOICES)).toBeNull();
    expect(choicesCondition({ ...NO_CHOICES, vitals: ["heartRate"], symptoms: ["s1"] })).toBeNull();
  });

  it("ORs two kinds", () => {
    expect(condition({ kinds: ["note", "dose"] })).toEqual({
      sql: "timeline_entry.kind IN (?, ?)",
      params: ["note", "dose"],
    });
  });

  it("a vital type narrows only Vitals, beside doses", () => {
    expect(condition({ kinds: ["dose", "vital"], vitals: ["heartRate", "weight"] })).toEqual({
      sql:
        "(timeline_entry.kind IN (?) OR (timeline_entry.kind = 'vital' AND EXISTS (SELECT 1 FROM json_each(timeline_entry.details, '$.readings') r " +
        "WHERE json_extract(r.value, '$.type') IN (?, ?))))",
      params: ["dose", "heartRate", "weight"],
    });
  });

  it("a symptom type narrows only Symptoms, by the stored pointer", () => {
    expect(condition({ kinds: ["symptom"], symptoms: ["s1"] })).toEqual({
      sql: "(timeline_entry.kind = 'symptom' AND timeline_entry.symptom_type_id IN (?))",
      params: ["s1"],
    });
  });

  it("Logged by any of two", () => {
    expect(condition({ loggedBy: [ANA, BEN] })).toEqual({
      sql: "timeline_entry.created_by IN (?, ?)",
      params: [ANA, BEN],
    });
  });

  it("Involved by a member: a role on the entry, or a dose or vital they logged with no Gave or Measured row", () => {
    const member =
      "FROM timeline_entry_member m WHERE m.entry_id = timeline_entry.id AND m.group_id = timeline_entry.group_id";
    expect(condition({ involved: [{ userId: ANA }] })).toEqual({
      sql:
        `(EXISTS (SELECT 1 ${member} AND m.user_id IN (?)) OR ` +
        `(timeline_entry.kind IN (?, ?) AND timeline_entry.created_by IN (?) AND NOT EXISTS (SELECT 1 ${member} AND m.role IN (?, ?))))`,
      params: [ANA, "dose", "vital", ANA, "gave", "measured"],
    });
  });

  it("Involved by a typed name folds case and spaces on both sides, and skips a blank one", () => {
    expect(condition({ involved: [{ name: "  Aunt Rosa " }, { name: " " }] })).toEqual({
      sql:
        "(EXISTS (SELECT 1 FROM timeline_entry_member m WHERE m.entry_id = timeline_entry.id AND m.group_id = timeline_entry.group_id " +
        "AND m.user_id IS NULL AND lower(trim(m.name)) IN (lower(?))))",
      params: ["Aunt Rosa"],
    });
  });

  it("two tags, any of, in the entry's group", () => {
    expect(condition({ tags: [TAG_A, TAG_B] })).toEqual({
      sql: "timeline_entry.id IN (SELECT l.entry_id FROM record_tag l WHERE l.tag_id IN (?, ?) AND l.group_id = timeline_entry.group_id)",
      params: [TAG_A, TAG_B],
    });
  });

  it("When on occurred_at, in the device's text form, and sections ANDed in order", () => {
    expect(
      condition({
        kinds: ["note"],
        loggedBy: [ANA],
        tags: [TAG_A],
        when: { from: "2026-11-01T07:00:00.000Z", to: "2026-11-08T08:00:00.000Z" },
      }),
    ).toEqual({
      sql:
        "timeline_entry.kind IN (?) AND timeline_entry.created_by IN (?) AND " +
        "timeline_entry.id IN (SELECT l.entry_id FROM record_tag l WHERE l.tag_id IN (?) AND l.group_id = timeline_entry.group_id) AND " +
        "timeline_entry.occurred_at >= ? AND timeline_entry.occurred_at < ?",
      params: ["note", ANA, TAG_A, "2026-11-01T07:00:00.000000Z", "2026-11-08T08:00:00.000000Z"],
    });
    expect(condition({ when: { from: "2026-11-01T07:00:00.000Z", to: null } }).sql).toBe(
      "timeline_entry.occurred_at >= ?",
    );
  });
});

describe("whenRange (each When choice's range)", () => {
  it("presets roll back from now, with no end", () => {
    expect(whenRange({ preset: "7d" }, NOW)).toEqual({ from: "2026-11-11T18:01:30.000Z", to: null });
    expect(whenRange({ preset: "30d" }, NOW)).toEqual({ from: "2026-10-19T18:01:30.000Z", to: null });
    expect(whenRange({ preset: "3m" }, NOW)).toEqual({ from: "2026-08-18T18:01:30.000Z", to: null });
    // A month too short for the day keeps its last day.
    expect(whenRange({ preset: "3m" }, new Date("2026-05-31T12:00:00.000Z"))?.from).toBe(
      "2026-02-28T12:00:00.000Z",
    );
  });

  it("custom days are whole days on this device's calendar, the last one included", () => {
    expect(whenRange({ from: "2026-11-01", to: "2026-11-07" }, NOW)).toEqual({
      from: new Date(2026, 10, 1).toISOString(),
      to: new Date(2026, 10, 8).toISOString(),
    });
    expect(whenRange({ from: "2026-11-07", to: "2026-11-01" }, NOW)).toEqual(
      whenRange({ from: "2026-11-01", to: "2026-11-07" }, NOW),
    );
    expect(whenRange({ from: null, to: "2026-11-07" }, NOW)).toEqual({
      from: null,
      to: new Date(2026, 10, 8).toISOString(),
    });
    expect(whenRange({ from: "nope", to: null }, NOW)).toBeNull();
  });

  it("a care period is the range handed in, and nothing when it isn't known", () => {
    const range = { from: "2026-10-02T07:00:00.000Z", to: null };
    expect(whenRange({ period: "p1" }, NOW, range)).toBe(range);
    expect(whenRange({ period: "p1" }, NOW)).toBeNull();
    expect(whenRange(null, NOW, range)).toBeNull();
  });
});

describe("narrow in the windows and the count", () => {
  const narrow = choicesCondition({ ...NO_CHOICES, kinds: ["note", "event"], loggedBy: [ANA] })!;
  const match = { sql: "timeline_entry.id IN (SELECT 1 WHERE ?)", params: ["search"] };

  it("entryWindow ANDs narrow after the search", () => {
    const window = entryWindow(GROUP, { kind: null, author: null, match, narrow }, 30);
    expect(one(window.sql)).toContain(`AND (${match.sql}) AND (${narrow.sql}) ORDER BY`);
    expect(window.params).toEqual([GROUP, ...match.params, ...narrow.params, 31]);
  });

  it("the count has the windows' conditions, with a search on too", () => {
    for (const filters of [
      { kind: null, author: null, narrow },
      { kind: null, author: null, match, narrow },
    ]) {
      const where = (sql: string) => one(sql).replace(/^.*?WHERE /, "");
      const count = where(filteredCountQuery(GROUP, filters, NOW).sql);
      const history = historyWindow(GROUP, filters, 30, "2026-11-18T18:02:00.000Z");
      const upcoming = upcomingWindow(GROUP, filters, NOW);
      const shared = where(entryWindow(GROUP, filters, 30).sql).replace(/ ORDER BY.*$/, "");
      const historyEnd = where(history.sql)
        .replace(/ ORDER BY.*$/, "")
        .slice(shared.length + " AND ".length);
      const upcomingTimes = where(upcoming.sql)
        .replace(/ ORDER BY.*$/, "")
        .replace(/^.*? AND \(occurred_at > \?/, "(occurred_at > ?");
      expect(count).toBe(`${shared} AND (${historyEnd} OR (kind IN (?) AND ${upcomingTimes}))`);
      const params = filteredCountQuery(GROUP, filters, NOW).params;
      const sharedParams = entryWindow(GROUP, filters, 30).params.slice(0, -1);
      expect(params).toEqual([
        ...sharedParams,
        // The history's cutoff is the end of now's minute.
        "2026-11-18T18:02:00.000000Z",
        "event",
        ...upcoming.params.slice(-4),
      ]);
      expect(params).toEqual(expect.arrayContaining(narrow.params));
    }
  });

  it("summariesOff counts narrow alone as a filter", () => {
    expect(summariesOff({ kind: null, author: null })).toBe(false);
    expect(summariesOff({ kind: null, author: null, narrow })).toBe(true);
  });
});
