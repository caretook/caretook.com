import { describe, expect, test } from "vitest";
import { renderWithDevice } from "../../../test/device";
import { fixClock } from "../../../test/found";
import { fx, TEST_GROUP, TEST_TIME_ZONE } from "../../../test/fixtures";
import { dayInZone, zonedInstant } from "@caretook/data/domain";
import { runActions } from "~/lib/assistant/quickEntry.sync";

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
  return { metformin, tylenol, log };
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
});
