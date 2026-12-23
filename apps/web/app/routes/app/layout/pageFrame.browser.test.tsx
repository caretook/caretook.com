import type { DeviceRoute } from "../../../../test/device";
import type { GroupRole } from "../../../../test/fixtures";

import { expect, test } from "vitest";
import { page } from "vitest/browser";
import { renderWithDevice } from "../../../../test/device";
import { fx, TEST_GROUP, todo } from "../../../../test/fixtures";
import { found } from "../../../../test/found";
import * as labResults from "../groups/lab-results/route";
import { MEDICATION_ROUTES } from "../groups/medications/medicationWorld";
import { PERIOD_ROUTES } from "../groups/periods/periodWorld";
import { PLANNER_ROUTES } from "../groups/planner/plannerWorld";
import { PROFILE_ROUTES } from "../groups/profile/profileWorld";
import { PROVIDER_ROUTES } from "../groups/providers/providerWorld";
import * as search from "../groups/search/route";
import { TIMELINE_ROUTES } from "../groups/timeline/timelineWorld";

// B-3252, B-3310: every main page's column, and that of each single item's
// page, is one frame, so nothing moves sideways from tab to tab or from a list
// to an item: 1024px of content from `lg`, the default column below it.

const GROUP = "/app/groups/:groupId";
// One Medications tab stands for the three: one layout holds their column.
const PAGES: [path: string, routes: DeviceRoute[], role?: GroupRole][] = [
  ["timeline", TIMELINE_ROUTES],
  ["timeline", TIMELINE_ROUTES, "easy_helper"],
  ["planner", PLANNER_ROUTES],
  ["todos", PLANNER_ROUTES],
  ["planner/past", PLANNER_ROUTES],
  ["planner/tags", PLANNER_ROUTES],
  ["medications/schedule", MEDICATION_ROUTES],
  ["providers", PROVIDER_ROUTES],
  ["search", [{ path: `${GROUP}/search`, module: search }]],
  ["profile", PROFILE_ROUTES],
  ["periods", PERIOD_ROUTES],
  ["lab-results?test=Sodium", [{ path: `${GROUP}/lab-results`, module: labResults }]],
];

const LINE = "She walked to the end of the lane and back, and slept well after. ".repeat(6);
const MEDICATION = fx.medication({ name: "Lisinopril", reason: LINE });
const CONTACT = fx.provider({ name: "Maplewood Family Clinic", type: "practice", hours: LINE.slice(0, 200) });
const EVENT = fx.event({ title: "Knee check", text: LINE });
const TODO = todo({ title: "Call the clinic" });
const PERIOD = fx.period({});
const ITEMS: typeof PAGES = [
  [`medications/${MEDICATION.id}`, MEDICATION_ROUTES],
  [`contacts/${CONTACT.id}`, PROVIDER_ROUTES],
  [`entries/${EVENT.id}`, PLANNER_ROUTES],
  [`todos/${TODO.id}`, PLANNER_ROUTES],
  [`periods/${PERIOD.id}`, PERIOD_ROUTES],
];

/** The page's content box: the column's (a banded page's is its first band's) less its padding. */
const content = (main: HTMLElement) => {
  const column = main.querySelector<HTMLElement>(":scope > [data-band] > div") ?? main;
  const { paddingLeft, paddingRight } = getComputedStyle(column);
  const box = column.getBoundingClientRect();
  return {
    left: box.left + parseFloat(paddingLeft),
    width: box.width - parseFloat(paddingLeft) - parseFloat(paddingRight),
  };
};

test.each([...PAGES, ...ITEMS])("%s takes the frame (%#)", async (path, route, role = "owner") => {
  await renderWithDevice({
    route,
    url: `/app/groups/${TEST_GROUP.id}/${path}`,
    role,
    width: 1280,
    fixtures: [fx.note({ text: "Slept well" }), MEDICATION, CONTACT, EVENT, TODO, PERIOD],
  });
  const main = await found(() => document.querySelector<HTMLElement>("main:has(h1)"));
  for (const [width, most] of [
    [1280, 1024],
    [1023, 640],
    [420, 640],
  ] as const) {
    await page.viewport(width, 900);
    const room = document.documentElement.clientWidth;
    const wide = Math.min(most, room - 32);
    await expect
      .poll(() => content(main), { message: `at ${width}` })
      .toEqual({ left: (room - wide) / 2, width: wide });
  }
});

test("on a wide item page, a long fact and the notes' lines stop at a readable width", async () => {
  const width = (css: string) =>
    found(() => document.querySelector<HTMLElement>(css)).then((el) => el.getBoundingClientRect().width);
  const open = (path: string, route: DeviceRoute[]) =>
    renderWithDevice({
      route,
      url: `/app/groups/${TEST_GROUP.id}/${path}`,
      width: 1280,
      fixtures: [MEDICATION, CONTACT, EVENT],
    });
  const device = await open(`medications/${MEDICATION.id}`, MEDICATION_ROUTES);
  expect(await width('main [data-detail="reason"]')).toBeGreaterThan(1000);
  expect(await width('main [data-detail="reason"] dd > span')).toBeLessThan(850);
  await device.screen.unmount();
  const contact = await open(`contacts/${CONTACT.id}`, PROVIDER_ROUTES);
  expect(await width('main [data-detail="hours"]')).toBeGreaterThan(1000);
  expect(await width('main [data-detail="hours"] dd > span')).toBeLessThan(850);
  await contact.screen.unmount();
  await open(`entries/${EVENT.id}`, PLANNER_ROUTES);
  expect(await width("main .ProseMirror")).toBeGreaterThan(1000);
  expect(await width("main .ProseMirror > p")).toBeLessThan(850);
});
