import { describe, expect, it } from "vitest";
import { timelineEntryContentZSchema } from "../schema";
import { USERS } from "./users";
import { MORE_USERS } from "./moreGroups";
import { seedRows, BASICS_ENTRIES, BASICS_SERIES, BASICS_TODOS, BASICS_USERS } from "./basicsGroup";

// Seeds write straight to the tables, skipping the services' validation, so
// check them against the same rules the API enforces.
const NOW = Date.UTC(2026, 10, 17, 20, 0);
const DAY = 24 * 60 * 60 * 1000;

describe("Just the basics seed", () => {
  it("writes valid timeline entries, doses and change entries", () => {
    const rows = seedRows(NOW);
    const all = [
      ...rows.entries.map((e) => e.row),
      ...rows.doses.map((d) => d.row),
      ...rows.medications.flatMap((m) => (m.changeEntry ? [m.changeEntry] : [])),
    ];
    for (const { id: _id, groupId: _g, recipientId: _r, ...content } of all) {
      const parsed = timelineEntryContentZSchema.safeParse(content);
      expect(parsed.success ? [] : parsed.error.issues).toEqual([]);
    }
  });

  it("has a long, quiet history with gaps of days", () => {
    const days = new Set(
      seedRows(NOW).entries.map((e) => Math.floor((NOW - Date.parse(e.row.occurredAt)) / DAY)),
    );
    expect(Math.max(...days)).toBeGreaterThan(150);
    // Fewer than half the days have an entry.
    expect(days.size).toBeLessThan(90);
    expect(BASICS_ENTRIES.length).toBeLessThan(200);
  });

  it("has one repeating series and mostly undated todos", () => {
    expect(BASICS_SERIES).toHaveLength(1);
    const dated = BASICS_TODOS.filter((t) => t.dueIn !== undefined);
    expect(dated.length).toBeLessThanOrEqual(2);
    expect(BASICS_TODOS.length - dated.length).toBeGreaterThan(dated.length);
  });

  it("logs no dose in the future", () => {
    for (const { row } of seedRows(NOW).doses) expect(Date.parse(row.occurredAt)).toBeLessThanOrEqual(NOW);
  });

  it("logs each Med time's doses as one round, one with two medications, and some as needed", () => {
    const rounds = new Map<string, string[]>();
    let asNeeded = 0;
    for (const { row, author } of seedRows(NOW).doses) {
      const { passId, passLogId } = row.details;
      expect(!!passLogId).toBe(!!passId);
      if (passLogId) rounds.set(passLogId, [...(rounds.get(passLogId) ?? []), `${row.occurredAt} ${author}`]);
      else asNeeded++;
    }
    expect(asNeeded).toBeGreaterThan(1);
    expect([...rounds.values()].some((doses) => doses.length === 2)).toBe(true);
    for (const doses of rounds.values()) expect(new Set(doses).size).toBe(1);
  });

  it("uses its own users only", () => {
    const others = new Set([...USERS, ...MORE_USERS].map((u) => u.email));
    for (const u of BASICS_USERS) expect(others.has(u.email)).toBe(false);
  });

  it("gives every row its own id", () => {
    const r = seedRows(NOW);
    const ids = [
      ...r.entries.map((e) => e.row.id),
      ...r.doses.map((d) => d.row.id),
      ...r.medications.flatMap((m) => [m.row.id, m.changeEntry?.id ?? ""]),
      ...r.providers.map((p) => p.id),
      ...r.passes.map((p) => p.id),
      ...r.appointments.map((a) => a.id),
      ...r.series.flatMap((s) => [s.row.id, ...s.visits.map((v) => v.id)]),
      ...r.todos.map((t) => t.id),
    ];
    expect(new Set(ids).size).toBe(ids.length);
  });
});
