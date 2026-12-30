import type { EntryRow } from "./timeline.sync";

import { entryEventId } from "@caretook/data/schema";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { openDevice } from "../../../test/device";
import { entryEvent, fx, series, TEST_GROUP } from "../../../test/fixtures";
import { fixClock } from "../../../test/found";
import { laTime, NOW } from "../../routes/app/groups/planner/plannerWorld";
import { rescheduleEvent } from "../appointments/appointments.sync";
import { applySeriesEdit } from "../appointments/series.sync";
import {
  entryEventsQuery,
  eventEntriesQuery,
  LINKABLE_NEAR_LIMIT,
  linkableEntriesNearQuery,
  linkableEventsNearQuery,
  linkToEvent,
  unlinkFromEvent,
} from "./entryEvents.sync";
import { readRows, removeEntry, restoreEntry } from "./timeline.sync";

// Which events an entry belongs to, on the device: the links' writes (the
// server's ids, refusals), both lists through a delete and its Undo, the
// pickers' order by closeness in time, and what a reschedule and a series
// edit make of them. What the server makes of the uploads is
// syncEntryEvents.int.test.ts's. The clock: Wed 2026-11-18, 10:00 AM in Los
// Angeles.

const id = (n: number) => `7e1c9a40-2b6d-4f3e-8a15-0c9d4e2fd${String(n).padStart(3, "0")}`;
const ER = fx.event({ id: id(1), title: "ER visit", occurredAt: laTime(-2, 14), endsAt: laTime(-2, 18) });
const FOLLOW_UP = fx.event({ id: id(2), title: "Follow-up", occurredAt: laTime(3, 9) });
const PULSE = fx.vital({ id: id(11), occurredAt: laTime(-2, 15) });
const DIZZY = fx.symptom({ name: "Dizzy spell", id: id(12), occurredAt: laTime(-2, 12) });
const CALL = fx.note({ id: id(13), title: "Nurse called", occurredAt: laTime(-1, 9) });
const LUNCH = fx.nutrition({ id: id(14), occurredAt: laTime(-2, 14) });

const device = (fixtures: NonNullable<Parameters<typeof openDevice>[0]>["fixtures"]) =>
  openDevice({ fixtures });
type Db = Awaited<ReturnType<typeof device>>["db"];

const ids = async (db: Db, query: { sql: string; params: unknown[] }) =>
  (await readRows<EntryRow>(db, query)).map((r) => r.id);
const queued = async (db: Db) =>
  (
    await db.powersync.getAll<{ tx_id: number; data: string }>("SELECT tx_id, data FROM ps_crud ORDER BY id")
  ).map((r) => {
    const op = JSON.parse(r.data) as { op: string; type: string; id: string };
    return { tx: r.tx_id, op: `${op.op} ${op.type}`, id: op.id };
  });

beforeEach(() => fixClock(NOW));
afterEach(() => vi.useRealTimers());

describe("linking", () => {
  test("one vital belongs to two events, under the server's ids; a repeat and a second unlink write nothing", async () => {
    const { db } = await device([ER, FOLLOW_UP, PULSE]);
    expect(await linkToEvent(db, PULSE.id, FOLLOW_UP.id)).toEqual({ ok: true });
    // Two taps at once.
    expect(await Promise.all([linkToEvent(db, PULSE.id, ER.id), linkToEvent(db, PULSE.id, ER.id)])).toEqual([
      { ok: true },
      { ok: true },
    ]);
    expect(await ids(db, entryEventsQuery(PULSE.id))).toEqual([ER.id, FOLLOW_UP.id]);
    expect(await ids(db, eventEntriesQuery(ER.id))).toEqual([PULSE.id]);
    await unlinkFromEvent(db, PULSE.id, ER.id);
    await unlinkFromEvent(db, PULSE.id, ER.id);
    expect(await ids(db, entryEventsQuery(PULSE.id))).toEqual([FOLLOW_UP.id]);
    expect((await queued(db)).map(({ op, id }) => [op, id])).toEqual([
      ["PUT timeline_entry_event", entryEventId(PULSE.id, FOLLOW_UP.id)],
      ["PUT timeline_entry_event", entryEventId(PULSE.id, ER.id)],
      ["DELETE timeline_entry_event", entryEventId(PULSE.id, ER.id)],
    ]);
  });

  test("refuses food and drink, an event as the entry, a note as the event and a deleted end", async () => {
    const gone = fx.event({ id: id(3), deletedAt: laTime(-1, 9) });
    const { db } = await device([ER, FOLLOW_UP, PULSE, CALL, LUNCH, gone]);
    for (const [entry, event] of [
      [LUNCH.id, ER.id],
      [FOLLOW_UP.id, ER.id],
      [PULSE.id, CALL.id],
      [PULSE.id, gone.id],
      [gone.id, ER.id],
    ] as const)
      expect((await linkToEvent(db, entry, event)).ok).toBe(false);
    expect(await queued(db)).toEqual([]);
  });

  test("a viewer neither links nor unlinks", async () => {
    const { db } = await openDevice({
      role: "viewer",
      fixtures: [ER, FOLLOW_UP, PULSE, entryEvent(PULSE.id, ER.id)],
    });
    expect((await linkToEvent(db, PULSE.id, FOLLOW_UP.id)).ok).toBe(false);
    expect((await unlinkFromEvent(db, PULSE.id, ER.id)).ok).toBe(false);
    expect(await ids(db, entryEventsQuery(PULSE.id))).toEqual([ER.id]);
  });
});

test("an event lists its entries oldest first; a deleted end leaves both lists and comes back with Undo", async () => {
  const { db } = await device([
    ER,
    PULSE,
    DIZZY,
    CALL,
    [CALL, PULSE, DIZZY].map((e) => entryEvent(e.id, ER.id)),
  ]);
  expect(await ids(db, eventEntriesQuery(ER.id))).toEqual([DIZZY.id, PULSE.id, CALL.id]);

  const entry = await removeEntry(db, PULSE.id);
  expect(await ids(db, eventEntriesQuery(ER.id))).toEqual([DIZZY.id, CALL.id]);
  if (!entry.ok || !entry.kept) throw new Error("not deleted");
  await restoreEntry(db, entry.kept);
  expect(await ids(db, eventEntriesQuery(ER.id))).toEqual([DIZZY.id, PULSE.id, CALL.id]);

  const event = await removeEntry(db, ER.id);
  expect(await ids(db, entryEventsQuery(CALL.id))).toEqual([]);
  if (!event.ok || !event.kept) throw new Error("not deleted");
  await restoreEntry(db, event.kept);
  expect(await ids(db, entryEventsQuery(CALL.id))).toEqual([ER.id]);
  expect((await queued(db)).some((o) => o.op.endsWith("_event"))).toBe(false);
});

describe("what a picker offers", () => {
  test("an event's: the closest in time first, on either side, 20 at most; not linked ones, food, events or deleted ones", async () => {
    const many = Array.from({ length: LINKABLE_NEAR_LIMIT }, (_, i) =>
      fx.symptom({ name: "Ache", id: id(100 + i), occurredAt: laTime(-20 - i, 9) }),
    );
    const { db } = await device([
      ER,
      FOLLOW_UP,
      PULSE,
      DIZZY,
      CALL,
      LUNCH,
      many,
      fx.vital({ id: id(15), occurredAt: laTime(-2, 14), deletedAt: laTime(-1, 9) }),
      fx.vital({ id: id(16), occurredAt: laTime(-2, 14) }),
      entryEvent(id(16), ER.id),
      // Linked to another event only: still offered.
      entryEvent(CALL.id, FOLLOW_UP.id),
    ]);
    const offered = await ids(
      db,
      linkableEntriesNearQuery(TEST_GROUP.id, ER.id, { at: String(ER.row.occurred_at) }),
    );
    expect(offered).toHaveLength(LINKABLE_NEAR_LIMIT);
    // One hour after, two before, then the rest.
    expect(offered.slice(0, 4)).toEqual([PULSE.id, DIZZY.id, CALL.id, many[0]!.id]);
  });

  test("an entry's: events past and ahead, the closest first; an all-day one counts from its day's middle", async () => {
    const allDay = fx.event({ id: id(4), title: "Fasting day", occurredAt: laTime(-1, 0), allDay: 1 });
    const { db } = await device([ER, FOLLOW_UP, PULSE, allDay, entryEvent(PULSE.id, ER.id)]);
    const near = (at: string) => ids(db, linkableEventsNearQuery(TEST_GROUP.id, CALL.id, { at }));
    // 1 AM that day: 11 h from its middle, 11 h from the ER visit's 2 PM the day before; 2 AM is nearer to it.
    expect(await near(laTime(-1, 2))).toEqual([allDay.id, ER.id, FOLLOW_UP.id]);
    expect(await near(laTime(-1, 0))).toEqual([ER.id, allDay.id, FOLLOW_UP.id]);
    expect(await ids(db, linkableEventsNearQuery(TEST_GROUP.id, PULSE.id, { at: laTime(-2, 15) }))).toEqual([
      allDay.id,
      FOLLOW_UP.id,
    ]);
  });

  test("an entry's, asked for so: events with a contact before the others, the closest first in each", async () => {
    const event = (n: number, day: number) =>
      fx.event({ id: id(n), title: `Event ${n}`, occurredAt: laTime(day, 9) });
    const [near, far, seen] = [event(5, -1), event(6, -9), event(7, -5)];
    const ada = fx.provider({ name: "Ada Sample, MD" });
    const { db } = await device([
      near,
      far,
      seen,
      PULSE,
      ada,
      fx.link(far.id, ada.id),
      fx.link(seen.id, ada.id),
    ]);
    const at = laTime(0, 9);
    const order = (contactsFirst: boolean) =>
      ids(db, linkableEventsNearQuery(TEST_GROUP.id, PULSE.id, { at, contactsFirst }));
    expect(await order(true)).toEqual([seen.id, far.id, near.id]);
    expect(await order(false)).toEqual([near.id, seen.id, far.id]);
  });
});

test("a reschedule that keeps the old event copies its live links, in its own transaction", async () => {
  const gone = fx.vital({ id: id(17), deletedAt: laTime(-1, 9) });
  const { db } = await device([
    FOLLOW_UP,
    PULSE,
    CALL,
    gone,
    [PULSE, CALL, gone].map((e) => entryEvent(e.id, FOLLOW_UP.id)),
  ]);
  const res = await rescheduleEvent(db, FOLLOW_UP.id, {
    occurredAt: new Date(NOW.valueOf() + 6 * 86_400_000).toISOString(),
    endsAt: null,
    allDay: false,
    keepOldAsCancelled: true,
  });
  if (!res.ok) throw new Error(res.error);
  const both = [PULSE.id, CALL.id];
  expect(await ids(db, eventEntriesQuery(res.id))).toEqual(both);
  expect(await ids(db, eventEntriesQuery(FOLLOW_UP.id))).toEqual(both);
  const ops = await queued(db);
  expect(new Set(ops.map((o) => o.tx)).size).toBe(1);
  const links = ops.filter((o) => o.op.endsWith("_event"));
  expect(links.map((o) => o.op)).toEqual(["PUT timeline_entry_event", "PUT timeline_entry_event"]);
  expect(links.map((o) => o.id).sort()).toEqual(both.map((e) => entryEventId(e, res.id)).sort());
  expect(ops.findIndex((o) => o.id === res.id)).toBeLessThan(ops.indexOf(links[0]!));
});

test("a series edit keeps a visit an entry is linked to, detached", async () => {
  const dialysis = series({ startsOn: "2026-11-16", title: "Dialysis" });
  const visit = (n: number, days: number, day: string) =>
    fx.event({
      id: id(n),
      title: "Dialysis",
      occurredAt: laTime(days, 6),
      endsAt: laTime(days, 10),
      seriesId: dialysis.id,
      seriesDay: day,
      text: "",
    });
  const [fri, mon, wed] = [
    visit(21, 2, "2026-11-20"),
    visit(22, 5, "2026-11-23"),
    visit(23, 7, "2026-11-25"),
  ];
  const { db } = await device([dialysis, fri, mon, wed, CALL, entryEvent(CALL.id, mon.id)]);
  const res = await applySeriesEdit(db, {
    visitId: fri.id,
    scope: "later",
    change: { action: "delete" },
    now: NOW,
  });
  if (!res.ok) throw new Error(res.error);
  const rows = await db.powersync.getAll<{ id: string; gone: number; series_detached: number }>(
    "SELECT id, deleted_at IS NOT NULL AS gone, series_detached FROM timeline_entry WHERE series_id = ? ORDER BY series_day",
    [dialysis.id],
  );
  expect(rows.map((r) => [r.id, r.gone])).toEqual([
    [fri.id, 1],
    [mon.id, 0],
    [wed.id, 1],
  ]);
  expect(rows[1]?.series_detached).toBe(1);
});
