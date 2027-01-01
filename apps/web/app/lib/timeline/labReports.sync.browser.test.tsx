import { expect, test } from "vitest";
import { openDevice } from "../../../test/device";
import { newId, TEST_GROUP, TEST_TIME_ZONE } from "../../../test/fixtures";
import { addLabReports } from "./labReports.sync";

// Lab reports written whole as the device stores them: all of them, or none. Every value is made up.

const sodium = { name: "Sodium", value: 139, unit: "mmol/L" };
const stored = (db: Awaited<ReturnType<typeof openDevice>>) =>
  db.query<{ id: string; details: string | null; all_day: number | null }>(
    "SELECT id, details, all_day FROM timeline_entry WHERE kind = 'labResults' AND deleted_at IS NULL ORDER BY occurred_at",
  );
const add = (db: Awaited<ReturnType<typeof openDevice>>["db"], days: readonly string[]) =>
  addLabReports(db, {
    groupId: TEST_GROUP.id,
    timeZone: TEST_TIME_ZONE,
    reports: days.map((day) => ({ id: newId(), day, results: [sodium] })),
  });

test("each report is a Lab results entry, all day, with its values", async () => {
  const device = await openDevice({ role: "caretaker" });
  expect(await add(device.db, ["2026-12-01", "2026-09-02"])).toEqual({ ok: true });
  const rows = await stored(device);
  expect(rows.map((row) => [!!row.all_day, JSON.parse(row.details ?? "null") as unknown])).toEqual([
    [true, { results: [sodium] }],
    [true, { results: [sodium] }],
  ]);
});

test("a member who can't write is refused, and nothing is written", async () => {
  const device = await openDevice({ role: "viewer" });
  expect((await add(device.db, ["2026-12-01", "2026-09-02"])).ok).toBe(false);
  expect(await stored(device)).toEqual([]);
});

test("a report whose write fails after another was written leaves none", async () => {
  const device = await openDevice({ role: "caretaker" });
  // The second report's day is no day: its write throws.
  const saved = await add(device.db, ["2026-12-01", "no day"]);
  expect(saved.ok).toBe(false);
  expect("kept" in saved).toBe(false);
  expect(await stored(device)).toEqual([]);
});
