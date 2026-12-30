import type { DeviceRoute } from "../../../../../test/device";
import type { Fixture, GroupRole } from "../../../../../test/fixtures";

import { labSavedAs } from "@caretook/data/schema";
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

// The role that can do least; the page has no roles of its own.
test("an easy_viewer opens a test from a report, and a report from its values", async () => {
  const device = await open(appUrls.entry(TEST_GROUP.id, OLDEST.id), "easy_viewer");
  await userEvent.click(page.getByRole("link", { name: "Sodium", exact: true }));
  await expect.poll(ids).toEqual([NEWEST.id, MIDDLE.id, OLDEST.id]);
  expect(device.location()).toBe(SODIUM);
  await userEvent.click(page.getByRole("link", { name: /312 mg\/dL/ }));
  await expect.poll(device.location).toBe(appUrls.entry(TEST_GROUP.id, MIDDLE.id));
});

const points = (within: ParentNode = document) =>
  [...within.querySelectorAll<SVGElement>("[data-graph-point]")].map((dot) => dot.dataset.graphPoint);

test("a test's numbers are drawn as a line over their shared range, and move when one is corrected", async () => {
  const sodium = (day: string, value: number) =>
    report(day, results({ name: "Sodium", value, unit: "mmol/L", low: 135, high: 145 }));
  const last = sodium("2027-04-01T17:00:00Z", 131);
  const { db } = await renderWithDevice({
    route: ROUTES,
    url: SODIUM,
    fixtures: [
      last,
      sodium("2027-01-01T17:00:00Z", 138),
      sodium("2027-02-01T17:00:00Z", 140),
      report("2027-03-01T17:00:00Z", results({ name: "Sodium", text: "Normal" })),
    ],
  });
  await expect.poll(() => points()).toEqual(["138", "140", "131"]);
  const image = page.getByRole("img", { name: /Sodium.*mmol\/L.*3/ });
  await expect.element(image).toBeVisible();
  const dots = [...document.querySelectorAll("[data-graph-point]")].map((dot) => dot.getBoundingClientRect());
  const gaps = dots.slice(1).map((dot, i) => dot.left - (dots[i]?.left ?? NaN));
  // January has 31 days; February and March have 59.
  expect((gaps[1] ?? NaN) / (gaps[0] ?? NaN)).toBeCloseTo(59 / 31, 1);
  // 131 is under the range, 138 and 140 in it.
  const band = document.querySelector("[data-graph-range]")?.getBoundingClientRect();
  const inside = dots.map(({ top, bottom }) => (top + bottom) / 2 < (band?.bottom ?? NaN));
  expect(inside).toEqual([true, true, false]);
  expect(document.querySelector("[data-graph-words]")).not.toBeNull();
  expect(rows()).toHaveLength(4);

  const corrected = { results: [{ name: "Sodium", value: 137, unit: "mmol/L" }] };
  expect((await updateEntry(db, last.id, { details: corrected })).ok).toBe(true);
  await expect.poll(() => points()).toEqual(["138", "140", "137"]);
  expect(document.querySelector("[data-graph-range]")).toBeNull();
});

test.each(["Sodium", "Sodium, Serum", "Na"])(
  "%s opens the test's values under all its names",
  async (name) => {
    const [unit, range] = ["mmol/L", { low: 135, high: 145 }];
    const oldest = report("2027-01-01T17:00:00Z", results({ name: "Na", value: 138, unit }));
    const middle = report(
      "2027-02-01T17:00:00Z",
      results(
        { name: "Sodium, Serum", value: 140, unit, ...range },
        { name: "Sodium, Urine", value: 60, unit },
      ),
    );
    const newest = report(
      "2027-03-01T17:00:00Z",
      results({ name: "Sodium", value: 141, unit, ...range }, { name: "Zorbium", value: 7, unit }),
    );
    await renderWithDevice({
      route: ROUTES,
      url: appUrls.labHistory(TEST_GROUP.id, name),
      fixtures: [middle, newest, oldest],
    });
    await expect.poll(ids).toEqual([newest.id, middle.id, oldest.id]);
    await expect.element(page.getByRole("heading", { name: "Sodium", level: 1 })).toBeVisible();
    expect(points()).toEqual(["138", "140", "141"]);
    expect(document.querySelectorAll("[data-lab-graph]")).toHaveLength(1);
    // Only a name that isn't the title's is said, with a range or without, and after it.
    expect(parts("saved-as")).toEqual([
      null,
      labSavedAs({ name: "Sodium, Serum" }),
      labSavedAs({ name: "Na" }),
    ]);
    const before = rows()[1]?.querySelector("[data-saved-as]")?.previousElementSibling;
    expect(before?.hasAttribute("data-range")).toBe(true);
    expect(parts("range").map(Boolean)).toEqual([true, true, false]);
  },
);

test("a report with the test under two names gives a row for each", async () => {
  const both = report(
    "2027-03-01T17:00:00Z",
    results({ name: "Sodium", value: 141 }, { name: "Sodium, Serum", value: 139 }),
  );
  await renderWithDevice({ route: ROUTES, url: SODIUM, fixtures: [both] });
  await expect.poll(ids).toEqual([both.id, both.id]);
  expect(parts("value")).toEqual(["141", "139"]);
  expect(document.querySelector("[data-lab-graph]")).toBeNull();
});

test("each unit has its own graph, and one number alone has none", async () => {
  const glucose = (day: string, value: number, unit: string) =>
    report(day, results({ name: "Glucose", value, unit }, { name: "Sodium", value: 131, unit }));
  await renderWithDevice({
    route: ROUTES,
    url: appUrls.labHistory(TEST_GROUP.id, "Glucose"),
    fixtures: [
      glucose("2027-01-01T17:00:00Z", 95, "mg/dL"),
      glucose("2027-02-01T17:00:00Z", 99, "mg/dL"),
      glucose("2027-03-01T17:00:00Z", 5.3, "mmol/L"),
      glucose("2027-04-01T17:00:00Z", 5.1, "mmol/L"),
      glucose("2027-05-01T17:00:00Z", 1, "g/L"),
    ],
  });
  const graphs = () =>
    [...document.querySelectorAll<HTMLElement>("[data-lab-graph]")].map((graph) => [
      graph.dataset.labGraph,
      graph.querySelector("h2")?.textContent,
      points(graph),
    ]);
  await expect.poll(graphs).toEqual([
    ["mmol/L", "mmol/L", ["5.3", "5.1"]],
    ["mg/dL", "mg/dL", ["95", "99"]],
  ]);
  expect(document.querySelector("[data-graph-words]")).toBeNull();
});
