import type { MedicationSchedule } from "@caretook/data/schema";
import type { DeviceOptions } from "../../../test/device";

import { afterEach, expect, onTestFinished, test, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { appUrls } from "~/lib/app-shell/appUrls";
import { clearRecentActions, recentActions, recordAction } from "~/lib/app-shell/recentActions";
import { MEDICATION_SHEET_STATE } from "~/lib/medications/medicationSheets";
import { renderWithDevice } from "../../../test/device";
import { fx, medicationPass, TEST_GROUP } from "../../../test/fixtures";
import { getByCss } from "../../../test/locators";
import { useSchedulePasses } from "~/lib/medications/medicationPasses.sync";
import { medicationQuery, toMedication, type MedicationRow } from "~/lib/medications/medications.sync";
import { useLiveQuery } from "~/lib/sync";
import { ScheduleStrip } from "./ScheduleStrip";

// The strip alone: what each tap saves. Which choice makes which schedule is pillTimes.test.ts's; where the
// strip shows, and for whom, is each screen's own test's.

const MORNING = medicationPass({ name: "Morning", time: "08:00" });
const EVENING = medicationPass({ name: "Evening", time: "20:00", sortOrder: 1 });
const medicine = (schedule: MedicationSchedule) => fx.medication({ name: "Examplol", schedule });

const NONE: MedicationRow[] = [];
/** The strip over the live row, whoever looks: only the hosts ask who may write. */
function Live({ id }: { id: string }) {
  const query = medicationQuery(id);
  const [row] = useLiveQuery<MedicationRow>(query.sql, query.params, NONE);
  const passes = useSchedulePasses(TEST_GROUP.id);
  const medication = row && toMedication(row);
  return (
    <main>
      {medication && <p data-ready="">{medication.name}</p>}
      {medication && <ScheduleStrip medication={medication} passes={passes} />}
    </main>
  );
}

const open = async (one: ReturnType<typeof medicine>, options: Partial<DeviceOptions> = {}) => {
  const device = await renderWithDevice({
    element: <Live id={one.id} />,
    fixtures: [MORNING, EVENING, one],
    ...options,
  });
  await expect.element(getByCss("[data-ready]")).toBeVisible();
  const schedule = async () => {
    const [row] = await device.query<{ schedule: string }>("SELECT schedule FROM medication WHERE id = ?", [
      one.id,
    ]);
    return JSON.parse(row!.schedule) as MedicationSchedule;
  };
  return { device, schedule };
};
const strip = () => document.querySelector("[data-schedule-strip]");
const tap = (pill: string) => userEvent.click(getByCss(`[data-schedule-strip] [data-pill="${pill}"]`));
const pressed = () =>
  [...document.querySelectorAll<HTMLElement>('[data-schedule-strip] [aria-pressed="true"]')].map(
    (one) => one.dataset.pill,
  );

afterEach(clearRecentActions);

test("each tap saves the schedule it shows: once a day, twice, as needed in their place, and back to unknown", async () => {
  const one = medicine({ type: "unknown" });
  const { schedule } = await open(one);
  expect(pressed()).toEqual([]);
  await tap("morning");
  await expect.poll(schedule).toEqual({ type: "scheduled", slots: [{ passId: MORNING.id }] });
  expect(pressed()).toEqual(["morning"]);
  await tap("evening");
  // Stored in no order of the day's.
  const slots = expect.arrayContaining([{ passId: MORNING.id }, { passId: EVENING.id }]) as unknown;
  await expect.poll(schedule).toEqual({ type: "scheduled", slots });
  await tap("asNeeded");
  await expect.poll(schedule).toEqual({ type: "asNeeded" });
  expect(pressed()).toEqual(["asNeeded"]);
  await tap("morning");
  await tap("morning");
  await expect.poll(schedule).toEqual({ type: "unknown" });
  await expect.poll(pressed).toEqual([]);

  const more = document.querySelector<HTMLAnchorElement>("[data-schedule-more]");
  expect(more?.getAttribute("href")).toBe(appUrls.editMedication(TEST_GROUP.id, one.id, "list"));
});

test("a med time the group lacks is made once, however fast the taps, and the other screens' edits show", async () => {
  const one = medicine({ type: "unknown" });
  const { device, schedule } = await open(one, { fixtures: [one] });
  // One press after another, before the first save is through.
  for (const pill of ["morning", "bedtime", "noon"]) {
    document.querySelector<HTMLElement>(`[data-pill="${pill}"]`)?.click();
    await Promise.resolve();
  }
  const names = async () => {
    const said = await schedule();
    const passes = await device.query<{ id: string; name: string }>("SELECT id, name FROM medication_pass");
    expect(new Set(passes.map((p) => p.name)).size).toBe(passes.length);
    return said.type === "scheduled"
      ? said.slots.map((slot) => passes.find((p) => "passId" in slot && p.id === slot.passId)?.name).sort()
      : [];
  };
  await expect.poll(names).toEqual(["Bedtime", "Morning", "Noon"]);
  await device.settle();
  expect(pressed()).toEqual(["morning", "noon", "bedtime"]);

  await device.sync({ ...one, row: { ...one.row, schedule: JSON.stringify({ type: "asNeeded" }) } });
  await expect.poll(pressed).toEqual(["asNeeded"]);
});

test("a refused save says why, and the buttons go back to what is stored", async () => {
  // A reader's strip is never drawn by a screen: here it stands for any refusal.
  const { schedule } = await open(medicine({ type: "asNeeded" }), { role: "viewer" });
  await tap("morning");
  await expect.element(getByCss("[data-schedule-strip] [role=alert]")).toBeVisible();
  await expect.poll(pressed).toEqual(["asNeeded"]);
  expect(await schedule()).toEqual({ type: "asNeeded" });
});

/** What the strip logs of a fault it stood up to. */
const logged = () => {
  const said = vi.spyOn(console, "error").mockImplementation(() => undefined);
  onTestFinished(() => said.mockRestore());
  return said;
};
const alert = () => document.querySelector("[data-schedule-strip] [role=alert]")?.textContent;

test("a save that throws says so, the buttons go back, and the next tap still saves", async () => {
  const said = logged();
  const { device, schedule } = await open(medicine({ type: "asNeeded" }));
  vi.spyOn(device.db.drizzle, "transaction").mockRejectedValueOnce(new Error("disk I/O error"));
  await tap("morning");
  await expect.poll(alert).toBeTruthy();
  expect(said).toHaveBeenCalledOnce();
  await expect.poll(pressed).toEqual(["asNeeded"]);
  expect(await schedule()).toEqual({ type: "asNeeded" });
  await tap("morning");
  await expect.poll(schedule).toEqual({ type: "scheduled", slots: [{ passId: MORNING.id }] });
  await expect.poll(pressed).toEqual(["morning"]);
  expect(alert()).toBeFalsy();
});

test("a saved schedule that can't be read back is no failed save: nothing is said, and it shows", async () => {
  const said = logged();
  const one = medicine({ type: "asNeeded" });
  const { device, schedule } = await open(one);
  const { sql } = medicationQuery(one.id);
  const read = device.db.powersync.getAll.bind(device.db.powersync);
  const write = device.db.drizzle.transaction.bind(device.db.drizzle);
  // From the write on, the row's own read fails; what the save reads before it doesn't.
  let written = false;
  vi.spyOn(device.db.drizzle, "transaction").mockImplementation(async (...args: Parameters<typeof write>) => {
    await write(...args);
    written = true;
  });
  vi.spyOn(device.db.powersync, "getAll").mockImplementation((...args: Parameters<typeof read>) =>
    written && args[0] === sql ? Promise.reject(new Error("disk I/O error")) : read(...args),
  );
  await tap("morning");
  await expect.poll(() => said.mock.calls.length).toBe(1);
  vi.restoreAllMocks();
  await expect.poll(pressed).toEqual(["morning"]);
  expect(alert()).toBeFalsy();
  expect(await schedule()).toEqual({ type: "scheduled", slots: [{ passId: MORNING.id }] });
});

test("a save ends the Add's Undo for its medication, and no other's", async () => {
  const one = medicine({ type: "unknown" });
  const { schedule } = await open(one);
  const undo = () => Promise.resolve({ ok: true } as const);
  const add = { groupId: TEST_GROUP.id, undo };
  recordAction({ ...add, label: "Another added", data: { medicationId: "another" } });
  recordAction({ ...add, label: "Examplol added", data: { medicationId: one.id } });
  await tap("morning");
  await expect.poll(schedule).toMatchObject({ type: "scheduled" });
  await expect.poll(() => recentActions(TEST_GROUP.id).map((a) => a.label)).toEqual(["Another added"]);
});

test("More options opens the edit sheet at its schedule", async () => {
  const { device } = await open(medicine({ type: "unknown" }));
  await userEvent.click(getByCss("[data-schedule-more]"));
  await expect.poll(() => device.locationState()).toEqual({ ...MEDICATION_SHEET_STATE, part: "schedule" });
});

test.each([
  ["opens it only once the save is through", false],
  ["stays, saying why, where the save fails", true],
])("More options tapped with a tap's save on its way %s", async (_, fails) => {
  if (fails) logged();
  const { device, schedule } = await open(medicine({ type: "unknown" }));
  const write = device.db.drizzle.transaction.bind(device.db.drizzle);
  let go = () => {};
  const held = new Promise<void>((done) => (go = done));
  const spy = vi.spyOn(device.db.drizzle, "transaction");
  spy.mockImplementation(async (...args: Parameters<typeof write>) => {
    await held;
    if (fails) throw new Error("disk I/O error");
    return write(...args);
  });
  onTestFinished(() => spy.mockRestore());
  const before = device.location();
  await tap("morning");
  await expect.poll(() => spy.mock.calls.length).toBe(1);
  await userEvent.click(getByCss("[data-schedule-more]"));
  await userEvent.click(getByCss("[data-schedule-more]"));
  expect(device.location()).toBe(before);
  go();
  if (fails) {
    await expect.poll(alert).toBeTruthy();
    expect(device.location()).toBe(before);
    return;
  }
  await expect.poll(() => device.locationState()).toEqual({ ...MEDICATION_SHEET_STATE, part: "schedule" });
  expect(await schedule()).toEqual({ type: "scheduled", slots: [{ passId: MORNING.id }] });
});

test("nothing shows for every few hours", async () => {
  await open(
    medicine({ type: "interval", everyMinutes: 360, from: "due", startsAt: "2026-01-01T08:00:00.000Z" }),
  );
  expect(strip()).toBeNull();
});
