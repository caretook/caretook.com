import type { AppointmentSeriesCreateInput, TimelineEntryUpsertInput } from "../db";
import type { EntryRole } from "../domain";

import { asc, eq, isNull, sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { createWorld, ok } from "../../test/fixtures";
import { isError } from "../errors";
import {
  appointmentSeriesSchema,
  getDb,
  timelineEntryMemberSchema,
  timelineEntryNeedSchema,
  timelineEntrySchema,
} from "../db";
import { entryMemberId, entryNeedId, seriesRoleId } from "../db/schema";
import { addDays } from "../domain/core/entryTiming";
import { dayInZone } from "../domain/core/zonedDay";
import { seriesVisitId } from "../domain/appointments/repeatRule";
import {
  appointmentSeriesService,
  careGroupMemberService,
  entryMemberService,
  seriesRoleService,
  timelineEntryService,
} from ".";

// New visits come filled from their series' roles (seriesRoleService's
// fill): through the top-up and a device's upload, never onto a visit
// someone already holds, a detached or past one, nor for a taker who left.
// Every name is made up.

const ZONE = "America/Los_Angeles";
const WEEKDAYS = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];
// The database's clock: the fill reads "past" by real time.
let now: Date;
let today: string;

const setup = async () => {
  // The top-up reads every live series in the worker's database, and the
  // files this worker ran before leave theirs, most of them due by the real
  // clock (topped up through fixed dates): the first top-up here would write
  // all their visits too, past the test's timeout, count them in a run's
  // total and any that fail in its `failed`. Those files are done (a worker
  // runs one file at a time), so their series are soft-deleted.
  await getDb()
    .update(appointmentSeriesSchema)
    .set({ deletedAt: sql`now()` })
    .where(isNull(appointmentSeriesSchema.deletedAt));
  const [row] = (await getDb().execute<{ ms: string }>(sql`SELECT extract(epoch FROM now()) * 1000 AS ms`))
    .rows;
  now = new Date(Number(row!.ms));
  today = dayInZone(now, ZONE);
  const world = await createWorld({
    members: ["admin", "caretaker", "viewer", "easy_helper"],
    names: { viewer: "Judy", caretaker: "Rosa", admin: "Marisol", easy_helper: "Tobias" },
  });
  const { u, groupId, recipient } = world;
  type Who = (typeof u)[keyof typeof u];

  /** A weekly event series, its visits topped up through `toppedUpThrough` (none written here). */
  const series = async (toppedUpThrough = addDays(today, 100)) => {
    const input: AppointmentSeriesCreateInput = {
      groupId,
      kind: "event",
      // Weekly on today's weekday.
      rule: `FREQ=WEEKLY;INTERVAL=1;BYDAY=${WEEKDAYS[new Date(`${today}T12:00:00Z`).getUTCDay()]}`,
      startsOn: today,
      startTime: "09:00",
      timeZone: ZONE,
      title: "Dialysis",
      durationMinutes: 240,
      toppedUpThrough,
    };
    return ok(await appointmentSeriesService.create(u.caretaker.ctx, input));
  };
  /** The series needs `role` on every visit, and `taker` (when given) takes it. */
  const roles = async (seriesId: string, taker?: Who, role: EntryRole = "driver") => {
    ok(await seriesRoleService.needEveryVisit(u.caretaker.ctx, { groupId, seriesId, role }));
    if (taker)
      ok(
        await seriesRoleService.putOnEveryVisit(taker.ctx, {
          userId: taker.user.id,
          groupId,
          seriesId,
          role,
          id: seriesRoleId(seriesId, role, taker.user.id),
        }),
      );
  };
  /** A device's visit on `day`, at 17:00 UTC (a morning in the series' zone). */
  const visit = (seriesId: string, day: string, extra: Partial<TimelineEntryUpsertInput> = {}) =>
    ({
      id: seriesVisitId(seriesId, day),
      groupId,
      recipientId: recipient.id,
      kind: "event",
      title: "Dialysis",
      occurredAt: `${day}T17:00:00.000Z`,
      timeZone: ZONE,
      details: null,
      seriesId,
      seriesDay: day,
      ...extra,
    }) as TimelineEntryUpsertInput;
  const upload = async (input: TimelineEntryUpsertInput) =>
    ok(await timelineEntryService.upsert(u.caretaker.ctx, input));

  /** A visit's needs and people, as rows. */
  const rowsOn = async (entryId: string) => ({
    needs: await getDb()
      .select()
      .from(timelineEntryNeedSchema)
      .where(eq(timelineEntryNeedSchema.entryId, entryId))
      .orderBy(asc(timelineEntryNeedSchema.id)),
    people: await getDb()
      .select()
      .from(timelineEntryMemberSchema)
      .where(eq(timelineEntryMemberSchema.entryId, entryId))
      .orderBy(asc(timelineEntryMemberSchema.id)),
  });
  /** What a filled visit holds: the need, and `taker` claiming it. */
  const filledBy = (entryId: string, taker: Who, role: EntryRole = "driver") => ({
    needs: [expect.objectContaining({ id: entryNeedId(entryId, role), groupId, entryId, role })],
    people: [
      expect.objectContaining({
        id: entryMemberId(entryId, role, taker.user.id),
        entryId,
        role,
        userId: taker.user.id,
        claimed: true,
      }),
    ],
  });
  const visitsOf = (seriesId: string) =>
    getDb()
      .select()
      .from(timelineEntrySchema)
      .where(eq(timelineEntrySchema.seriesId, seriesId))
      .orderBy(asc(timelineEntrySchema.seriesDay));
  const refill = (visits: Parameters<typeof seriesRoleService.fillVisits>[2]) =>
    getDb().transaction(async (tx) => ok(await seriesRoleService.fillVisits(u.owner.ctx, tx, visits)));

  return { ...world, series, roles, visit, upload, rowsOn, filledBy, visitsOf, refill };
};

let w: Awaited<ReturnType<typeof setup>>;
beforeAll(async () => {
  w = await setup();
});

describe("new visits come filled", () => {
  it("tops up visits with the series' needs and its taker on each, and filling twice changes nothing", async () => {
    const { id } = await w.series(addDays(today, 7));
    await w.roles(id, w.u.viewer);
    await w.roles(id, undefined, "going");
    ok(await appointmentSeriesService.topUp(now, { limit: 100 }));

    const visits = await w.visitsOf(id);
    expect(visits.length).toBeGreaterThan(10);
    const before = [];
    for (const one of visits) {
      const rows = await w.rowsOn(one.id);
      expect(rows.needs.map((n) => n.role).sort()).toEqual(["driver", "going"]);
      expect(rows.people).toEqual(w.filledBy(one.id, w.u.viewer).people);
      before.push(rows);
    }

    await w.refill(visits);
    const after = [];
    for (const one of visits) after.push(await w.rowsOn(one.id));
    expect(after).toEqual(before);
  });

  it("two top-ups of one series at once both finish, writing each visit once", async () => {
    const { id } = await w.series(addDays(today, 7));
    await w.roles(id, w.u.viewer);
    const runs = await Promise.all([
      appointmentSeriesService.topUp(now, { limit: 100 }),
      appointmentSeriesService.topUp(now, { limit: 100 }),
    ]);
    expect(runs.map((run) => !isError(run) && run.failed)).toEqual([0, 0]);

    const visits = await w.visitsOf(id);
    expect(visits.length).toBeGreaterThan(10);
    expect(new Set(visits.map((one) => one.seriesDay)).size).toBe(visits.length);
    const filled = runs.reduce((sum, run) => sum + (isError(run) ? 0 : run.visits), 0);
    expect(filled).toBe(visits.length);
    for (const one of visits) expect(await w.rowsOn(one.id)).toEqual(w.filledBy(one.id, w.u.viewer));
  });

  it("fills a visit a device uploads; a replay or an update of a visit there already fills nothing", async () => {
    const { id } = await w.series();
    const early = addDays(today, 14);
    await w.upload(w.visit(id, early));
    await w.roles(id, w.u.viewer);

    const day = addDays(today, 21);
    await w.upload(w.visit(id, day));
    const filled = seriesVisitId(id, day);
    expect(await w.rowsOn(filled)).toEqual(w.filledBy(filled, w.u.viewer));

    const there = seriesVisitId(id, early);
    await w.upload(w.visit(id, early));
    ok(await timelineEntryService.update(w.u.caretaker.ctx, there, { title: "Dialysis, chair 4" }));
    expect(await w.rowsOn(there)).toEqual({ needs: [], people: [] });
  });

  it("leaves a role someone already holds on the visit to them", async () => {
    const { id } = await w.series();
    await w.roles(id);
    const day = addDays(today, 28);
    await w.upload(w.visit(id, day));
    const entryId = seriesVisitId(id, day);
    ok(
      await entryMemberService.claim(w.u.admin.ctx, {
        id: entryMemberId(entryId, "driver", w.u.admin.user.id),
        groupId: w.groupId,
        entryId,
        role: "driver",
      }),
    );
    ok(
      await seriesRoleService.putOnEveryVisit(w.u.viewer.ctx, {
        userId: w.u.viewer.user.id,
        groupId: w.groupId,
        seriesId: id,
        role: "driver",
        id: seriesRoleId(id, "driver", w.u.viewer.user.id),
      }),
    );

    await w.refill(await w.visitsOf(id));
    expect(await w.rowsOn(entryId)).toEqual(w.filledBy(entryId, w.u.admin));
  });

  it("never fills a detached visit or a past one", async () => {
    const { id } = await w.series();
    await w.roles(id, w.u.viewer);
    const detached = addDays(today, 35);
    const past = addDays(today, -2);
    await w.upload(w.visit(id, detached, { seriesDetached: true }));
    await w.upload(w.visit(id, past));

    const visits = await w.visitsOf(id);
    expect(visits.map((v) => v.seriesDay)).toEqual([past, detached]);
    await w.refill(visits);
    for (const one of visits) expect(await w.rowsOn(one.id)).toEqual({ needs: [], people: [] });
  });

  it("writes the need but not a taker who has left the group", async () => {
    const { id } = await w.series();
    await w.roles(id, w.u.easy_helper);
    ok(await careGroupMemberService.leave(w.u.easy_helper.ctx, w.groupId));

    const day = addDays(today, 42);
    await w.upload(w.visit(id, day));
    const entryId = seriesVisitId(id, day);
    expect(await w.rowsOn(entryId)).toEqual({ needs: w.filledBy(entryId, w.u.viewer).needs, people: [] });
  });

  it("waits for a need or take deciding on the series before reading its roles", async () => {
    const { id } = await w.series(addDays(today, 7));
    const day = addDays(today, 49);
    const visit = {
      ...w.visit(id, day),
      createdBy: w.u.caretaker.user.id,
      allDay: false,
      seriesDetached: false,
      cancelledAt: null,
      deletedAt: null,
    } as Parameters<typeof seriesRoleService.fillVisits>[2][number];
    // A take holds the series' lock; a fill beside it waits instead of reading
    // roles the take is still deciding (here it gives up at once).
    await getDb().transaction(async (take) => {
      await take.execute(sql`SELECT id FROM appointment_series WHERE id = ${id} FOR NO KEY UPDATE`);
      const filled = await getDb().transaction(async (tx) => {
        await tx.execute(sql`SET LOCAL lock_timeout = '50ms'`);
        return seriesRoleService.fillVisits(w.u.owner.ctx, tx, [visit]);
      });
      expect(isError(filled) && filled.code).toBe("appointmentSeriesRoleModel:shareSeries");
    });
  });
});
