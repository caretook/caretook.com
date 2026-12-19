import { describe, expect, test } from "vitest";
import { renderWithDevice } from "../../../test/device";
import { fixClock } from "../../../test/found";
import { fx, pgJson, TEST_GROUP, TEST_TIME_ZONE } from "../../../test/fixtures";
import { addDays, dayInZone, zonedInstant } from "@caretook/data/domain";
import { removeEntries, runActions } from "~/lib/assistant/quickEntry.sync";
import { plannedSlotId } from "~/lib/medications/medications.sync";
import { fromLocalTimestamp } from "~/lib/timeline/timeline.sync";

// A dose quick entry logs on the device names the slot it's written against,
// by the server's rule (the nearest slot within the window, given or not):
// with 08:00 given and 10:00 open, 08:30 names 08:00 and 09:50 names 10:00,
// as the server's quick entry and a connector's log_dose name them. As-needed
// and off-schedule doses stay unnamed. Offline; all data is fictional.

const DAY = dayInZone(new Date(), TEST_TIME_ZONE);
const at = (time: string) => zonedInstant(DAY, time, TEST_TIME_ZONE).toISOString();

const open = async () => {
  fixClock(new Date(at("11:00")));
  const metformin = fx.medication({
    name: "Metformin",
    schedule: { type: "scheduled", slots: [{ time: "08:00" }, { time: "10:00" }] },
  });
  const tylenol = fx.medication({ name: "Tylenol", schedule: { type: "asNeeded", maxPerDay: 4 } });
  const eight = fx.dose({ medicationId: metformin.id, scheduledFor: "08:00", occurredAt: at("08:00") });
  const device = await renderWithDevice({
    element: <p>Quick entry</p>,
    fixtures: [metformin, tylenol, eight],
  });
  /** The slot the dose `log` wrote names: its med time and its time. */
  const log = async (medicationId: string, time: string) => {
    const result = await runActions(device.db, TEST_GROUP.id, [
      { type: "logDose", medicationId, status: "given", occurredAt: at(time) },
    ]);
    if (!result.ok) throw new Error(result.error);
    const [row] = await device.query<{ details: string }>("SELECT details FROM timeline_entry WHERE id = ?", [
      result.ids[0],
    ]);
    const details = JSON.parse(row!.details) as { passId?: string | null; scheduledFor?: string | null };
    return [details.passId ?? null, details.scheduledFor ?? null];
  };
  /** Run one dose line as Save runs it: the runner's result. */
  const run = async (medicationId: string, time: string, extra: { note?: string } = {}) => {
    const result = await runActions(device.db, TEST_GROUP.id, [
      { type: "logDose", medicationId, status: "given", occurredAt: at(time), ...extra },
    ]);
    if (!result.ok) throw new Error(result.error);
    return result;
  };
  /** The live dose rows of `medicationId` at `time`. */
  const rowsAt = async (medicationId: string, time: string) =>
    (
      await device.query<{ id: string; occurred_at: string; details: string }>(
        "SELECT id, occurred_at, details FROM timeline_entry WHERE kind = 'dose' AND deleted_at IS NULL",
      )
    )
      .filter((r) => (JSON.parse(r.details) as { medicationId: string }).medicationId === medicationId)
      .filter((r) => fromLocalTimestamp(r.occurred_at) === at(time))
      .map((r) => r.id);
  return { metformin, tylenol, log, run, rowsAt, device };
};

describe("a quick entry dose on the device", () => {
  test("names the nearest slot, given or not, as the server does", async () => {
    const w = await open();
    expect(await w.log(w.metformin.id, "08:30")).toEqual([null, "08:00"]);
    expect(await w.log(w.metformin.id, "09:50")).toEqual([null, "10:00"]);
  });

  test("names none as needed or off schedule", async () => {
    const w = await open();
    expect(await w.log(w.tylenol.id, "08:30")).toEqual([null, null]);
    expect(await w.log(w.metformin.id, "05:30")).toEqual([null, null]);
  });

  test("names none once the schedule is unknown, even for a day it still had a slot", async () => {
    fixClock(new Date(at("11:00")));
    const schedule = { type: "scheduled" as const, slots: [{ time: "08:00" }] };
    const medication = fx.medication({ name: "Metformin", schedule: { type: "unknown" } });
    const changed = fx.medicationChange({
      medicationId: medication.id,
      occurredAt: at("09:00"),
      details: pgJson({
        medicationId: medication.id,
        change: "changed",
        fields: ["schedule"],
        before: { schedule },
        after: { schedule: { type: "unknown" } },
      }),
    });
    const device = await renderWithDevice({ element: <p>Quick entry</p>, fixtures: [medication, changed] });
    const occurredAt = zonedInstant(addDays(DAY, -1), "08:00", TEST_TIME_ZONE).toISOString();

    const result = await runActions(device.db, TEST_GROUP.id, [
      { type: "logDose", medicationId: medication.id, status: "given", occurredAt },
    ]);

    if (!result.ok) throw new Error(result.error);
    const [row] = await device.query<{ details: string }>("SELECT details FROM timeline_entry WHERE id = ?", [
      result.ids[0],
    ]);
    const details = JSON.parse(row!.details) as { passId?: string | null; scheduledFor?: string | null };
    expect([details.passId ?? null, details.scheduledFor ?? null]).toEqual([null, null]);
    const slotId = plannedSlotId(
      {
        occurredAt,
        details: { medicationId: medication.id, status: "given", passId: null, scheduledFor: "08:00" },
      },
      { timeZone: TEST_TIME_ZONE, passes: [], schedule },
    );
    expect(result.ids).not.toEqual([slotId]);
  });
});

// A named scheduled dose takes its slot's id, the one the Dose sheet gives it
// (`plannedSlotId`), so a retry or a second device writes one row, not two; the
// same line again is the dose already there and writes nothing. As-needed and
// off-schedule doses keep a random id, so each is a row of its own.
describe("a quick entry dose's id", () => {
  const METFORMIN_SCHEDULE = {
    type: "scheduled" as const,
    slots: [{ time: "08:00" }, { time: "10:00" }],
  };
  const sheetId = (medicationId: string, time: string, scheduledFor: string) =>
    plannedSlotId(
      { occurredAt: at(time), details: { medicationId, status: "given", passId: null, scheduledFor } },
      { timeZone: TEST_TIME_ZONE, passes: [], schedule: METFORMIN_SCHEDULE },
    );

  test("is its slot's, as the Dose sheet gives it, and the same line again writes no second row", async () => {
    const w = await open();
    const first = await w.run(w.metformin.id, "09:50");
    expect(first.ids).toEqual([sheetId(w.metformin.id, "09:50", "10:00")]);

    const again = await w.run(w.metformin.id, "09:50");
    expect(again.ids).toEqual([]);
    expect(again.byAction).toEqual([first.ids]);
    expect(await w.rowsAt(w.metformin.id, "09:50")).toEqual(first.ids);
  });

  test("a different note, or a line after Undo, is a new row of its own", async () => {
    const w = await open();
    const first = await w.run(w.metformin.id, "09:50");
    const noted = await w.run(w.metformin.id, "09:50", { note: "with food" });
    expect(noted.ids).toHaveLength(1);
    expect(noted.ids[0]).not.toBe(first.ids[0]);

    expect((await removeEntries(w.device.db, [...first.ids, ...noted.ids])).ok).toBe(true);
    const after = await w.run(w.metformin.id, "09:50");
    expect(after.ids).toHaveLength(1);
    expect(after.ids).not.toEqual(first.ids);
    expect(await w.rowsAt(w.metformin.id, "09:50")).toEqual(after.ids);
  });

  test("as needed or off schedule, each line is a row of its own", async () => {
    const w = await open();
    for (const [medicationId, time] of [
      [w.tylenol.id, "08:30"],
      [w.metformin.id, "05:30"],
    ] as const) {
      const one = await w.run(medicationId, time);
      const two = await w.run(medicationId, time);
      expect(two.ids[0]).not.toBe(one.ids[0]);
      expect((await w.rowsAt(medicationId, time)).sort()).toEqual([...one.ids, ...two.ids].sort());
    }
  });
});
