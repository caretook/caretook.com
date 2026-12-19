import type { DeviceRoute } from "../../../../../test/device";
import type { Fixture, GroupRole } from "../../../../../test/fixtures";

import { expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { appUrls } from "~/lib/app-shell/appUrls";
import { updateEntry } from "~/lib/timeline/timeline.sync";
import { renderWithDevice } from "../../../../../test/device";
import { at, fx, pgJson, TEST_GROUP } from "../../../../../test/fixtures";
import { waitUntil } from "../../../../../test/found";
import * as entryRoute from "../entry/route";
import * as timeline from "../timeline/route";
import * as labHistory from "./route";

// One lab test's values by date, from made-up reports on the test device.

const GROUP = "/app/groups/:groupId";
const ROUTES: DeviceRoute[] = [
  { path: `${GROUP}/lab-results`, module: labHistory },
  { path: `${GROUP}/entries/:entryId`, module: entryRoute },
  { path: `${GROUP}/timeline`, module: timeline },
];

const results = (...list: object[]) => ({ results: list });
const report = (day: string, details: object, rest: Parameters<typeof fx.labResults>[0] = {}) =>
  fx.labResults({ title: "Panel", occurredAt: at(day), details: pgJson(details), ...rest });

const OLDEST = report(
  "2027-02-01T17:00:00Z",
  results({ name: "Sodium", value: 131, unit: "mmol/L", low: 135, high: 145 }),
);
const MIDDLE = report(
  "2027-03-01T17:00:00Z",
  results(
    { name: "Potassium", value: 4.1, unit: "mmol/L" },
    { name: " sodium", value: 312, unit: "mg/dL", low: 310, high: 333 },
  ),
);
// All day on Apr 2 in Auckland, when it was still Apr 1 on the Los Angeles device.
const NEWEST = report("2027-04-01T11:00:00Z", results({ name: "SODIUM", text: "Normal" }), {
  allDay: 1,
  timeZone: "Pacific/Auckland",
});
const OTHER_GROUP = "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f9b01";
const REPORTS: Fixture[] = [
  MIDDLE,
  NEWEST,
  OLDEST,
  report("2027-04-03T17:00:00Z", results({ name: "Sodium", value: 1 }), { deletedAt: at() }),
  report("2027-04-04T17:00:00Z", results({ name: "Sodium", value: 2 }), { groupId: OTHER_GROUP }),
  // A value and words at once: not a result.
  report("2027-04-05T17:00:00Z", results({ name: "Sodium", value: 3, text: "three" })),
];

const SODIUM = appUrls.labHistory(TEST_GROUP.id, "Sodium");
const open = (url: string, role: GroupRole = "caretaker") =>
  renderWithDevice({ route: ROUTES, url, role, frame: true, fixtures: REPORTS });

const rows = () => [...document.querySelectorAll<HTMLElement>("[data-lab-value]")];
const ids = () => rows().map((row) => row.dataset.labValue);
const parts = (hook: string) => rows().map((row) => row.querySelector(`[data-${hook}]`)?.textContent ?? null);

test("a test's values from every report, newest first, each as its report gave it", async () => {
  await open(SODIUM);
  await expect.poll(ids).toEqual([NEWEST.id, MIDDLE.id, OLDEST.id]);
  await expect.element(page.getByRole("heading", { name: "SODIUM", level: 1 })).toBeVisible();
  expect(parts("value")).toEqual(["Normal", "312 mg/dL", "131 mmol/L"]);
  expect(parts("flag")).toEqual([null, null, "Low"]);
  expect(parts("range")).toEqual([null, "Normal range 310 to 333", "Normal range 135 to 145"]);
  expect(parts("day")).toEqual(["Apr 2", "Mar 1", "Feb 1"]);
  expect(parts("time").map(Boolean)).toEqual([false, true, true]);
});

test("a corrected name moves its value between tests with no reload", async () => {
  const { db } = await open(SODIUM);
  await expect.poll(ids).toEqual([NEWEST.id, MIDDLE.id, OLDEST.id]);
  const correct = async (id: string, ...list: { name: string; value: number }[]) =>
    expect((await updateEntry(db, id, { details: { results: list } })).ok).toBe(true);
  await correct(OLDEST.id, { name: "Chloride", value: 131 });
  await expect.poll(ids).toEqual([NEWEST.id, MIDDLE.id]);
  await correct(OLDEST.id, { name: "sodium ", value: 131 });
  await expect.poll(ids).toEqual([NEWEST.id, MIDDLE.id, OLDEST.id]);
});

test("a test nobody has values for says so", async () => {
  await open(appUrls.labHistory(TEST_GROUP.id, "Ferritin"));
  await waitUntil(() => !!document.querySelector("[data-lab-history-none]"), "the empty line");
  expect(rows()).toEqual([]);
});

test.each(["caretaker", "easy_viewer"] as const)(
  "a %s opens a test from a report, and a report from its values",
  async (role) => {
    const device = await open(appUrls.entry(TEST_GROUP.id, OLDEST.id), role);
    await userEvent.click(page.getByRole("link", { name: "Sodium", exact: true }));
    await expect.poll(ids).toEqual([NEWEST.id, MIDDLE.id, OLDEST.id]);
    expect(device.location()).toBe(SODIUM);
    await userEvent.click(page.getByRole("link", { name: /312 mg\/dL/ }));
    await expect.poll(device.location).toBe(appUrls.entry(TEST_GROUP.id, MIDDLE.id));
  },
);
