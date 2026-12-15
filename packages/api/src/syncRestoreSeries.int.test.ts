import { appointmentSeriesService, providerService } from "@caretook/data";
import { describe, expect, it } from "vitest";
import { createWorld, ok } from "../../data/test/fixtures";
import { clientFor, outcomes, patchOp, sqliteTime } from "./testing";

// sync.upload of an Undo of one's own series delete: the PATCH clearing
// `deleted_at` brings the series back with the template the device kept
// (title, place, providers), dropping a provider deleted since. Only the
// member who deleted it; any other restore is applied, unwritten.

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
