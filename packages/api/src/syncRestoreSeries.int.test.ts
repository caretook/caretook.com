import { appointmentSeriesService, providerService, timelineEntryService } from "@caretook/data";
import { seriesVisitId } from "@caretook/data/domain";
import { seriesRoleId } from "@caretook/data/schema";
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { createWorld, ok } from "../../data/test/fixtures";
import { clientFor, outcomes, patchOp, putOp, sqliteTime } from "./testing";

// sync.upload of an Undo of one's own series delete: the PATCH clearing
// `deleted_at` brings the series back with the template the device kept
// (title, place, providers), dropping a provider deleted since. Only the
// member who deleted it; any other restore is applied, unwritten. Then a
// "This and later" cancel, and a split, each with its Undo, as the device
// writes them (applySeriesEdit, restoreSeriesLater): one write each.

type Ctx = Parameters<typeof appointmentSeriesService.create>[0];

/** A weekly physio series by `ctx` (the caretaker), linked to two providers. */
const physioSeries = async (ctx: Ctx, group: { id: string }) => {
  const clinic = ok(
    await providerService.create(ctx, { groupId: group.id, type: "clinician", name: "Dr. Wren Halley" }),
  )!;
  const gym = ok(
    await providerService.create(ctx, { groupId: group.id, type: "clinician", name: "Pell Street Physio" }),
  )!;
  const series = ok(
    await appointmentSeriesService.create(ctx, {
      groupId: group.id,
      kind: "event",
      rule: "FREQ=WEEKLY;INTERVAL=1;BYDAY=TU",
      startsOn: "2026-11-17",
      startTime: "09:00",
      timeZone: "America/Los_Angeles",
      title: "Physio",
      durationMinutes: 60,
      place: "12 Pell Street",
      providerIds: [clinic.id, gym.id],
      toppedUpThrough: "2027-02-16",
    }),
  );
  return { series, clinic, gym };
};

const deleteOp = (id: string) =>
  patchOp("appointment_series", id, { deleted_at: sqliteTime(), updated_at: sqliteTime() });

const undoOp = (id: string, providerIds: string[], title = "Physio") =>
  patchOp("appointment_series", id, {
    deleted_at: null,
    title,
    place: "12 Pell Street",
    provider_ids: JSON.stringify(providerIds),
    updated_at: sqliteTime(),
  });

describe("sync.upload: an Undo of one's own series delete", () => {
  it("brings the series back with its template; another member's and a viewer's Undo change nothing", async () => {
    const w = await createWorld();
    const { u } = w;
    const { series, clinic, gym } = await physioSeries(u.caretaker.ctx, w.group);
    const caretaker = clientFor(u.caretaker.ctx.authUser);
    const admin = clientFor(u.admin.ctx.authUser);
    const viewer = clientFor(u.viewer.ctx.authUser);
    const stored = async () =>
      ok(await appointmentSeriesService.getById(u.owner.ctx, series.id, { includeDeleted: true }))!;

    expect(await outcomes(caretaker, [deleteOp(series.id)])).toEqual(["applied"]);
    expect(await stored()).toMatchObject({ title: null, place: null, providerIds: [] });

    const undo = undoOp(series.id, [clinic.id, gym.id]);
    expect(await outcomes(admin, [undo])).toEqual(["applied"]);
    expect(await outcomes(viewer, [undo])).toEqual(["applied"]);
    expect(await stored()).toMatchObject({ title: null, place: null, providerIds: [] });
    expect((await stored()).deletedAt).not.toBeNull();

    expect(await outcomes(caretaker, [undo])).toEqual(["applied"]);
    expect(await stored()).toMatchObject({
      deletedAt: null,
      title: "Physio",
      place: "12 Pell Street",
      providerIds: [clinic.id, gym.id],
      rule: "FREQ=WEEKLY;INTERVAL=1;BYDAY=TU",
      startsOn: "2026-11-17",
      createdBy: u.caretaker.user.id,
      updatedBy: u.caretaker.user.id,
    });
  });

  it("drops a provider deleted since, and still brings the series back", async () => {
    const w = await createWorld();
    const { u } = w;
    const { series, clinic, gym } = await physioSeries(u.caretaker.ctx, w.group);
    const caretaker = clientFor(u.caretaker.ctx.authUser);

    expect(await outcomes(caretaker, [deleteOp(series.id)])).toEqual(["applied"]);
    ok(await providerService.remove(u.caretaker.ctx, clinic.id));

    expect(await outcomes(caretaker, [undoOp(series.id, [clinic.id, gym.id])])).toEqual(["applied"]);
    expect(ok(await appointmentSeriesService.getById(u.owner.ctx, series.id))).toMatchObject({
      title: "Physio",
      providerIds: [gym.id],
    });
  });

  it("changes nothing on a live series", async () => {
    const w = await createWorld();
    const { u } = w;
    const { series, clinic } = await physioSeries(u.caretaker.ctx, w.group);
    const caretaker = clientFor(u.caretaker.ctx.authUser);
    const before = ok(await appointmentSeriesService.getById(u.owner.ctx, series.id))!;

    expect(await outcomes(caretaker, [undoOp(series.id, [clinic.id], "Something else")])).toEqual([
      "applied",
    ]);
    expect(ok(await appointmentSeriesService.getById(u.owner.ctx, series.id))).toEqual(before);
  });
});

const LA = "America/Los_Angeles";
const HOUR = 3_600_000;
const RULE = "FREQ=DAILY;INTERVAL=1";
/** The `n`th of a January far ahead, and 14:00 UTC on it (6:00 in Los Angeles). */
const dayAt = (n: number) => `2099-01-0${n}`;
const at = (n: number, hour = 14) => `${dayAt(n)}T${hour}:00:00.000000Z`;

/** A daily series with a driver needed, on the 2nd to the 5th, uploaded by the caretaker's device. */
const dailySeries = async () => {
  const w = await createWorld();
  const { u, groupId } = w;
  const api = clientFor(u.caretaker.ctx.authUser);
  const audit = () => ({ created_at: sqliteTime(), updated_at: sqliteTime() });
  const seriesOp = (id: string, from: number, over: Record<string, unknown>, write: number) =>
    putOp(
      "appointment_series",
      id,
      {
        group_id: groupId,
        recipient_id: w.recipient.id,
        kind: "event",
        rule: RULE,
        starts_on: dayAt(from),
        start_time: "06:00",
        all_day: 0,
        time_zone: LA,
        title: "Dialysis",
        duration_minutes: 60,
        place: "Pell Street Clinic",
        provider_ids: "[]",
        topped_up_through: dayAt(5),
        deleted_at: null,
        ...audit(),
        ...over,
      },
      write,
    );
  const visitOp = (seriesId: string, n: number, write: number, hour = 14) =>
    putOp(
      "timeline_entry",
      seriesVisitId(seriesId, dayAt(n)),
      {
        group_id: groupId,
        recipient_id: w.recipient.id,
        kind: "event",
        occurred_at: at(n, hour),
        time_zone: LA,
        title: "Dialysis",
        body: null,
        details: null,
        ends_at: at(n, hour + 1),
        all_day: 0,
        place: "Pell Street Clinic",
        series_id: seriesId,
        series_day: dayAt(n),
        series_detached: 0,
        deleted_at: null,
        ...audit(),
      },
      write,
    );
  const roleOp = (seriesId: string, from: string | null, write: number) =>
    putOp(
      "appointment_series_role",
      seriesRoleId(seriesId, "driver", null),
      {
        group_id: groupId,
        series_id: seriesId,
        role: "driver",
        user_id: null,
        from_series_id: from,
        ...audit(),
      },
      write,
    );
  const series = randomUUID();
  const DAYS = [2, 3, 4, 5];
  const send = async (ops: Parameters<typeof outcomes>[1]) => {
    const got = await outcomes(api, ops);
    return got.every((o) => o === "applied") ? "applied" : got;
  };
  expect(
    await send([
      seriesOp(series, 2, {}, 1),
      roleOp(series, null, 1),
      ...DAYS.map((n) => visitOp(series, n, 1)),
    ]),
  ).toBe("applied");

  const seriesRow = async (id: string) =>
    ok(await appointmentSeriesService.getById(u.owner.ctx, id, { includeDeleted: true }))!;
  const visitRow = async (id: string) =>
    ok(await timelineEntryService.getById(u.owner.ctx, id, { includeDeleted: true }))!;
  /** The old series and its visits, without when and by whom they were saved. */
  const state = async () => {
    const content = ({ updatedAt: _at, updatedBy: _by, ...row }: Record<string, unknown>) => row;
    return {
      series: content(await seriesRow(series)),
      visits: await Promise.all(
        DAYS.map(async (n) => content(await visitRow(seriesVisitId(series, dayAt(n))))),
      ),
    };
  };
  return { series, seriesOp, visitOp, roleOp, send, seriesRow, visitRow, state, api };
};

const visitPatch = (id: string, data: Record<string, unknown>, write: number) =>
  patchOp("timeline_entry", id, { ...data, updated_at: sqliteTime() }, write);
const seriesPatch = (id: string, data: Record<string, unknown>, write: number) =>
  patchOp("appointment_series", id, { ...data, updated_at: sqliteTime() }, write);
const GONE = { title: null, place: null };
const WORDS = { title: "Dialysis", place: "Pell Street Clinic" };
const SCRUBBED = { ...GONE, provider_ids: "[]" };
const TEMPLATE = { ...WORDS, provider_ids: "[]" };

describe("sync.upload: an Undo of a This and later change", () => {
  it("a cancel's brings back the rule, the cancelled visit and the dropped ones", async () => {
    const w = await dailySeries();
    const before = await w.state();
    const id = (n: number) => seriesVisitId(w.series, dayAt(n));
    expect(
      await w.send([
        seriesPatch(w.series, { rule: `${RULE};UNTIL=${dayAt(2).replaceAll("-", "")}` }, 2),
        visitPatch(
          id(3),
          { cancelled_at: sqliteTime(), cancel_reason: "Clinic closed", series_detached: 1 },
          2,
        ),
        ...[4, 5].map((n) => visitPatch(id(n), { ...GONE, deleted_at: sqliteTime() }, 2)),
      ]),
    ).toBe("applied");
    expect((await w.visitRow(id(4))).deletedAt).not.toBeNull();

    expect(
      await w.send([
        seriesPatch(w.series, { rule: RULE }, 3),
        visitPatch(
          id(3),
          { cancelled_at: null, cancelled_by: null, cancel_reason: null, series_detached: 0 },
          3,
        ),
        ...[4, 5].map((n) => visitPatch(id(n), { ...WORDS, deleted_at: null }, 3)),
      ]),
    ).toBe("applied");
    expect(await w.state()).toEqual(before);
  });

  /** A split from day `from`: later that day, every other day; a day dropped and one added. Its Undo beside it. */
  const split = (w: Awaited<ReturnType<typeof dailySeries>>, from: number) => {
    const next = randomUUID();
    const id = (n: number) => seriesVisitId(w.series, dayAt(n));
    const days = [2, 3, 4, 5].filter((n) => n >= from);
    const moved = days.filter((n) => (n - from) % 2 === 0);
    const dropped = days.filter((n) => (n - from) % 2 !== 0);
    const added = from + 4;
    const addedId = seriesVisitId(next, dayAt(added));
    const first = from === 2;
    const change = [
      w.seriesOp(next, from, { rule: "FREQ=DAILY;INTERVAL=2", start_time: "10:00" }, 2),
      w.roleOp(next, null, 2),
      seriesPatch(
        w.series,
        first
          ? { ...SCRUBBED, deleted_at: sqliteTime() }
          : { rule: `${RULE};UNTIL=${dayAt(from - 1).replaceAll("-", "")}` },
        2,
      ),
      ...moved.map((n) =>
        visitPatch(id(n), { series_id: next, occurred_at: at(n, 18), ends_at: at(n, 19) }, 2),
      ),
      ...dropped.map((n) => visitPatch(id(n), { ...GONE, deleted_at: sqliteTime() }, 2)),
      w.visitOp(next, added, 2, 18),
    ];
    const undo = [
      seriesPatch(w.series, first ? { ...TEMPLATE, deleted_at: null } : { rule: RULE }, 3),
      visitPatch(addedId, { ...GONE, deleted_at: sqliteTime() }, 3),
      ...moved.map((n) =>
        visitPatch(id(n), { series_id: w.series, occurred_at: at(n), ends_at: at(n, 15) }, 3),
      ),
      ...dropped.map((n) => visitPatch(id(n), { ...WORDS, deleted_at: null }, 3)),
      seriesPatch(next, { ...SCRUBBED, deleted_at: sqliteTime() }, 3),
    ];
    return { next, addedId, change, undo, moved: moved.map(id) };
  };

  it.each([
    ["a middle visit", 3],
    ["the first visit", 2],
  ])(
    "a split's from %s puts every visit back on the old series and deletes the new one",
    async (_from, day) => {
      const w = await dailySeries();
      const before = await w.state();
      const { next, addedId, change, undo, moved } = split(w, day);
      expect(await w.send(change)).toBe("applied");
      for (const id of moved) expect((await w.visitRow(id)).seriesId).toBe(next);

      expect(await w.send(undo)).toBe("applied");
      expect(await w.state()).toEqual(before);
      expect((await w.seriesRow(next)).deletedAt).not.toBeNull();
      expect((await w.visitRow(addedId)).deletedAt).not.toBeNull();
    },
  );

  it("a split's is refused whole once a moved visit has started", async () => {
    const w = await dailySeries();
    const { next, addedId, change, undo, moved } = split(w, 3);
    expect(await w.send(change)).toBe("applied");
    // It starts before the Undo arrives.
    const started = { occurred_at: sqliteTime(-HOUR), ends_at: sqliteTime(HOUR) };
    expect(await w.send([visitPatch(moved[0]!, started, 4)])).toBe("applied");
    const before = await w.state();

    const got = await outcomes(w.api, undo);
    expect(got.filter((o) => o !== "sync:writeRefused")).toEqual(["timelineEntryService:pastVisit"]);
    expect(await w.state()).toEqual(before);
    expect((await w.seriesRow(next)).deletedAt).toBeNull();
    expect((await w.visitRow(addedId)).deletedAt).toBeNull();
  });
});
