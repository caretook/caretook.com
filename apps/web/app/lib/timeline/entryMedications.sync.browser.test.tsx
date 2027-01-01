import { entryMedicationId } from "@caretook/data/schema";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { openDevice } from "../../../test/device";
import { entryMedication, fx } from "../../../test/fixtures";
import { fixClock } from "../../../test/found";
import { laTime, NOW } from "../../routes/app/groups/planner/plannerWorld";
import {
  linkToMedication,
  medicationPapersQuery,
  paperMedicationsQuery,
  unlinkFromMedication,
} from "./entryMedications.sync";
import { readRows } from "./timeline.sync";

// Which medications a paper names, on the device: the links' writes (the
// server's ids, refusals) and both lists, which leave out a deleted end. What
// the server makes of the uploads is entryMedication.int.test.ts's and the
// access sweep's. The clock: Wed 2026-11-18, 10:00 AM in Los Angeles.

const id = (n: number) => `4b7d2e90-6c1a-4e8f-9b35-1d0a7c3fe${String(n).padStart(3, "0")}`;
const DISCHARGE = fx.paperwork({ id: id(1), title: "Discharge papers", occurredAt: laTime(-2, 14) });
const ORDERS = fx.paperwork({ id: id(2), title: "Doctor's orders", occurredAt: laTime(-1, 9) });
const CALL = fx.note({ id: id(3), title: "Nurse called", occurredAt: laTime(-1, 9) });
const WATER_PILL = fx.medication({ id: id(11), name: "Furosemide" });
const STATIN = fx.medication({ id: id(12), name: "Atorvastatin" });

type Db = Awaited<ReturnType<typeof openDevice>>["db"];

const ids = async (db: Db, query: { sql: string; params: unknown[] }) =>
  (await readRows<{ id: string }>(db, query)).map((r) => r.id);
const queued = async (db: Db) =>
  (await db.powersync.getAll<{ data: string }>("SELECT data FROM ps_crud ORDER BY id")).map((r) => {
    const op = JSON.parse(r.data) as { op: string; type: string; id: string };
    return [`${op.op} ${op.type}`, op.id];
  });

beforeEach(() => fixClock(NOW));
afterEach(() => vi.useRealTimers());

describe("linking", () => {
  test("one paper names two medications, under the server's ids; a repeat and a second unlink write nothing", async () => {
    const { db } = await openDevice({ fixtures: [DISCHARGE, ORDERS, WATER_PILL, STATIN] });
    expect(await linkToMedication(db, DISCHARGE.id, WATER_PILL.id)).toEqual({ ok: true });
    // Two taps at once.
    expect(
      await Promise.all([
        linkToMedication(db, DISCHARGE.id, STATIN.id),
        linkToMedication(db, DISCHARGE.id, STATIN.id),
      ]),
    ).toEqual([{ ok: true }, { ok: true }]);
    expect(await linkToMedication(db, ORDERS.id, STATIN.id)).toEqual({ ok: true });
    expect(await ids(db, paperMedicationsQuery(DISCHARGE.id))).toEqual([STATIN.id, WATER_PILL.id]);
    expect(await ids(db, medicationPapersQuery(STATIN.id))).toEqual([ORDERS.id, DISCHARGE.id]);

    await unlinkFromMedication(db, DISCHARGE.id, STATIN.id);
    await unlinkFromMedication(db, DISCHARGE.id, STATIN.id);
    expect(await ids(db, paperMedicationsQuery(DISCHARGE.id))).toEqual([WATER_PILL.id]);
    expect(await queued(db)).toEqual([
      ["PUT timeline_entry_medication", entryMedicationId(DISCHARGE.id, WATER_PILL.id)],
      ["PUT timeline_entry_medication", entryMedicationId(DISCHARGE.id, STATIN.id)],
      ["PUT timeline_entry_medication", entryMedicationId(ORDERS.id, STATIN.id)],
      ["DELETE timeline_entry_medication", entryMedicationId(DISCHARGE.id, STATIN.id)],
    ]);
  });

  test("refuses a note as the paper and a deleted end", async () => {
    const gonePaper = fx.paperwork({ id: id(4), deletedAt: laTime(-1, 9) });
    const goneMedication = fx.medication({ id: id(13), name: "Warfarin", deletedAt: laTime(-1, 9) });
    const { db } = await openDevice({ fixtures: [DISCHARGE, CALL, WATER_PILL, gonePaper, goneMedication] });
    for (const [entry, medication] of [
      [CALL.id, WATER_PILL.id],
      [gonePaper.id, WATER_PILL.id],
      [DISCHARGE.id, goneMedication.id],
    ] as const)
      expect((await linkToMedication(db, entry, medication)).ok).toBe(false);
    expect(await queued(db)).toEqual([]);
  });

  test("a viewer neither links nor unlinks", async () => {
    const { db } = await openDevice({
      role: "viewer",
      fixtures: [DISCHARGE, WATER_PILL, STATIN, entryMedication(DISCHARGE.id, WATER_PILL.id)],
    });
    expect((await linkToMedication(db, DISCHARGE.id, STATIN.id)).ok).toBe(false);
    expect((await unlinkFromMedication(db, DISCHARGE.id, WATER_PILL.id)).ok).toBe(false);
    expect(await ids(db, paperMedicationsQuery(DISCHARGE.id))).toEqual([WATER_PILL.id]);
  });
});

test("a deleted paper and a deleted medication are in neither list", async () => {
  const gonePaper = fx.paperwork({ id: id(4), deletedAt: laTime(-1, 9) });
  const goneMedication = fx.medication({ id: id(13), name: "Warfarin", deletedAt: laTime(-1, 9) });
  const { db } = await openDevice({
    fixtures: [
      DISCHARGE,
      gonePaper,
      WATER_PILL,
      goneMedication,
      entryMedication(DISCHARGE.id, WATER_PILL.id),
      entryMedication(DISCHARGE.id, goneMedication.id),
      entryMedication(gonePaper.id, WATER_PILL.id),
    ],
  });
  expect(await ids(db, paperMedicationsQuery(DISCHARGE.id))).toEqual([WATER_PILL.id]);
  expect(await ids(db, medicationPapersQuery(WATER_PILL.id))).toEqual([DISCHARGE.id]);
});
