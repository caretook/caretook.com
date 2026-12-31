import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { summaryScope } from "./daySummary.sync";
import { historyCutoff } from "../appointments/upcoming";
import { entryWindow, filteredCountQuery, historyQuery } from "./timeline.sync";
import { choicesCondition, NO_CHOICES, whenRange } from "./timelineFilterQuery.sync";

const GROUP = "0b6f3c1e-5d1a-4c2e-9a77-3f1d2b8c0001";
const ANA = "0b6f3c1e-5d1a-4c2e-9a77-3f1d2b8c00a1";
const BEN = "0b6f3c1e-5d1a-4c2e-9a77-3f1d2b8c00b2";
const DEE = "0b6f3c1e-5d1a-4c2e-9a77-3f1d2b8c00d4";
const TAG_A = "0b6f3c1e-5d1a-4c2e-9a77-3f1d2b8c0ta1";
const TAG_B = "0b6f3c1e-5d1a-4c2e-9a77-3f1d2b8c0tb2";
const one = (sql: string) => sql.replace(/\s+/g, " ").trim();
const NOW = new Date("2026-11-18T18:01:30.000Z");
const LATER = new Date("2026-11-18T18:10:00.000Z");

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
  it("presets are the last N, ending just past the history's cutoff", () => {
    const to = "2026-11-18T18:02:00.001Z";
    expect(whenRange({ preset: "7d" }, NOW)).toEqual({ from: "2026-11-11T18:01:30.000Z", to });
    expect(whenRange({ preset: "30d" }, NOW)).toEqual({ from: "2026-10-19T18:01:30.000Z", to });
    expect(whenRange({ preset: "3m" }, NOW)?.to).toBe(to);
  });

  it("3 months goes back on this device's calendar, the clock time kept", () => {
    // Late on the 30th here is the 1st in UTC: the start is still the 30th here.
    expect(whenRange({ preset: "3m" }, new Date(2026, 10, 30, 21))?.from).toBe(
      new Date(2026, 7, 30, 21).toISOString(),
    );
    // A month too short for the day keeps its last day.
    expect(whenRange({ preset: "3m" }, new Date(2026, 4, 31, 5))?.from).toBe(
      new Date(2026, 1, 28, 5).toISOString(),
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

  it("summaryScope: everything unfiltered, nothing under narrow alone, food and drink for Nutrition alone", () => {
    expect(summaryScope({ kind: null, author: null }, false)).toBe("all");
    expect(summaryScope({ kind: null, author: null, narrow }, false)).toBe("none");
    expect(summaryScope({ kind: null, author: null, narrow }, true)).toBe("nutrition");
  });
});

// The conditions run on SQLite, over fictional rows: who an entry involves and
// what the count counts are row rules a SQL shape can't show.
describe("on a device database", () => {
  const db = new DatabaseSync(":memory:");
  db.exec(`CREATE TABLE timeline_entry (id TEXT, group_id TEXT, kind TEXT, created_by TEXT, deleted_at TEXT,
             occurred_at TEXT, ends_at TEXT, all_day INTEGER, details TEXT, symptom_type_id TEXT);
           CREATE TABLE timeline_entry_member (id TEXT, group_id TEXT, entry_id TEXT, role TEXT, user_id TEXT, name TEXT, contact_id TEXT);
           CREATE TABLE provider (id TEXT, group_id TEXT, member_user_id TEXT, deleted_at TEXT);
           CREATE TABLE care_group_member (group_id TEXT, user_id TEXT);
           CREATE TABLE record_tag (entry_id TEXT, tag_id TEXT, group_id TEXT);`);
  const entry = (
    id: string,
    kind: string,
    by: string,
    at: string,
    { details = null, endsAt = null }: { details?: unknown; endsAt?: string | null } = {},
  ) =>
    db
      .prepare("INSERT INTO timeline_entry VALUES (?, ?, ?, ?, NULL, ?, ?, 0, ?, NULL)")
      .run(id, GROUP, kind, by, at, endsAt, details ? JSON.stringify(details) : null);
  const role = (
    entryId: string,
    name: string,
    person: { userId: string } | { contactId: string } | { name: string },
  ) =>
    db
      .prepare("INSERT INTO timeline_entry_member VALUES (?, ?, ?, ?, ?, ?, ?)")
      .run(
        `${entryId}-${name}`,
        GROUP,
        entryId,
        name,
        "userId" in person ? person.userId : null,
        "name" in person ? person.name : null,
        "contactId" in person ? person.contactId : null,
      );
  const dose = (status: string) => ({ medicationId: "m1", status });

  entry("given-nobody", "dose", ANA, "2026-11-10T09:00:00.000000Z", { details: dose("given") });
  entry("skipped-nobody", "dose", ANA, "2026-11-10T10:00:00.000000Z", { details: dose("skipped") });
  entry("refused-gave-ben", "dose", ANA, "2026-11-10T11:00:00.000000Z", { details: dose("refused") });
  role("refused-gave-ben", "gave", { userId: BEN });
  entry("given-gave-ben", "dose", ANA, "2026-11-10T12:00:00.000000Z", { details: dose("given") });
  role("given-gave-ben", "gave", { userId: BEN });
  entry("vital-with-ben", "vital", ANA, "2026-11-10T13:00:00.000000Z", { details: { readings: [] } });
  role("vital-with-ben", "with", { userId: BEN });
  // A nutrition entry is its logger's with nobody on it, and theirs alone once someone is.
  entry("nutrition-nobody", "nutrition", ANA, "2026-11-10T14:00:00.000000Z");
  entry("nutrition-with-ben", "nutrition", ANA, "2026-11-10T15:00:00.000000Z");
  role("nutrition-with-ben", "assisted", { userId: BEN });
  entry("event-rosa", "event", BEN, "2026-11-11T14:00:00.000000Z");
  role("event-rosa", "going", { name: "  AUNT rosa" });
  role("event-rosa", "driver", { contactId: DEE });
  entry("note-ben", "note", BEN, "2026-11-12T08:00:00.000000Z");
  // Stray rows in a role that doesn't fit: a Measured on a dose, a Gave on a vital.
  entry("given-measured-ben", "dose", ANA, "2026-11-12T09:00:00.000000Z", { details: dose("given") });
  role("given-measured-ben", "measured", { userId: BEN });
  entry("vital-gave-ben", "vital", ANA, "2026-11-12T10:00:00.000000Z", { details: { readings: [] } });
  role("vital-gave-ben", "gave", { userId: BEN });
  entry("event-olafur", "event", BEN, "2026-11-12T11:00:00.000000Z");
  role("event-olafur", "going", { name: "Ólafur" });
  entry("event-bea", "event", BEN, "2026-11-12T12:00:00.000000Z");
  role("event-bea", "going", { name: "Bea\t\n" });
  // At NOW: an event under way since the morning, and one next week.
  entry("event-ongoing", "event", BEN, "2026-11-18T17:00:00.000000Z", {
    endsAt: "2026-11-18T19:00:00.000000Z",
  });
  entry("event-next-week", "event", BEN, "2026-11-25T17:00:00.000000Z");
  // A note dated ahead waits for its time; an event past the horizon isn't upcoming yet.
  entry("note-ahead", "note", BEN, "2026-11-19T08:00:00.000000Z");
  entry("event-far", "event", BEN, "2027-06-01T17:00:00.000000Z");
  // Logged after NOW, while the page stays open.
  entry("note-later", "note", BEN, "2026-11-18T18:06:30.000000Z");

  const listed = (choices: Partial<typeof NO_CHOICES>) => {
    const window = entryWindow(
      GROUP,
      { kind: null, author: null, narrow: choicesCondition({ ...NO_CHOICES, ...choices }) },
      100,
    );
    const rows = db.prepare(`SELECT id ${window.sql}`).all(...(window.params as string[])) as {
      id: string;
    }[];
    return rows.map((r) => r.id).sort();
  };
  const counted = (narrow: typeof NO_CHOICES | null, now = NOW) => {
    const query = filteredCountQuery(
      GROUP,
      { kind: null, author: null, narrow: narrow && choicesCondition(narrow) },
      now,
    );
    return (db.prepare(query.sql).get(...(query.params as string[])) as { count: number }).count;
  };

  it("Involved by a member: a role that fits, a vital or given dose they logged with nobody in Gave or Measured, or nutrition with nobody on it", () => {
    // A stray Measured on a dose or Gave on a vital leaves it the logger's.
    // The skipped dose shows no Gave, so its logger isn't on it; a refused dose's old Gave row shows no one.
    expect(listed({ involved: [{ personId: ANA }] })).toEqual([
      "given-measured-ben",
      "given-nobody",
      "nutrition-nobody",
      "vital-gave-ben",
      "vital-with-ben",
    ]);
    expect(listed({ involved: [{ personId: BEN }] })).toEqual([
      "given-gave-ben",
      "nutrition-with-ben",
      "vital-with-ben",
    ]);
  });

  it("Involved by a saved person: the entries they're in a role on", () => {
    expect(listed({ involved: [{ personId: DEE }] })).toEqual(["event-rosa"]);
  });

  it("Involved by a member: what the saved person linked to them is in too", () => {
    db.prepare("INSERT INTO provider VALUES (?, ?, ?, NULL)").run(DEE, GROUP, BEN);
    expect(listed({ involved: [{ personId: BEN }] })).not.toContain("event-rosa");
    db.prepare("INSERT INTO care_group_member VALUES (?, ?)").run(GROUP, BEN);
    expect(listed({ involved: [{ personId: BEN }] })).toContain("event-rosa");
    db.exec("DELETE FROM provider");
  });

  it("Involved by a typed name folds case and spaces, and a blank one is no choice", () => {
    expect(listed({ involved: [{ name: "Aunt Rosa " }] })).toEqual(["event-rosa"]);
    expect(choicesCondition({ ...NO_CHOICES, involved: [{ name: " " }] })).toBeNull();
  });

  it("Involved by a typed name folds non-ASCII letters as the display does", () => {
    expect(listed({ involved: [{ name: "ólafur" }] })).toEqual(["event-olafur"]);
    expect(listed({ involved: [{ name: "ÓLAFUR" }] })).toEqual(["event-olafur"]);
  });

  it("Involved by a typed name trims a stored tab or line end as the display does", () => {
    expect(listed({ involved: [{ name: "bea" }] })).toEqual(["event-bea"]);
  });

  it("the count is the history the list shows, not what's ahead (the Today card's)", () => {
    // Everything up to the cutoff, the ongoing event included; not next week's event, the note ahead,
    // the event past the horizon, nor the note logged after NOW.
    expect(counted(null)).toBe(14);
    expect(counted({ ...NO_CHOICES, kinds: ["event"] })).toBe(4);
    expect(counted({ ...NO_CHOICES, involved: [{ personId: BEN }] })).toBe(3);
  });

  it("a preset counts the last 7 days up to the count's moment, not what is upcoming", () => {
    // The 12th's note and two events, and the ongoing one; not next week's event, nor one before the 7 days.
    const kinds = ["event", "note"] as const;
    expect(counted({ ...NO_CHOICES, kinds, when: whenRange({ preset: "7d" }, NOW) })).toBe(4);
    // Counted later, it ends at that moment: the note logged since counts too.
    const when = whenRange({ preset: "7d" }, NOW, null, LATER);
    expect(counted({ ...NO_CHOICES, kinds, when }, LATER)).toBe(5);
  });

  it("the list's preset has no end, so a note logged after the page's moment still lists", () => {
    const narrow = choicesCondition({ ...NO_CHOICES, when: whenRange({ preset: "7d" }, NOW, null, null) });
    const query = historyQuery(GROUP, { kind: null, author: null, narrow }, 100, historyCutoff(LATER));
    const ids = (db.prepare(query.sql).all(...(query.params as string[])) as { id: string }[]).map(
      (r) => r.id,
    );
    expect(ids).toContain("note-later");
  });
});
