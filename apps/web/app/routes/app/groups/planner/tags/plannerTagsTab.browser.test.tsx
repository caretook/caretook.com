import type { DeviceRoute } from "../../../../../../test/device";

import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { recordTag, tag, todo } from "../../../../../../test/fixtures";
import { fixClock } from "../../../../../../test/found";
import { getByCss } from "../../../../../../test/locators";
import { CARDIOLOGY, GROUP, NOW, openPlanner, PLANNER_ROUTES, PLANNER_URL, THERAPY } from "../plannerWorld";

// The Planner's Tags tab: the fourth tab after Todos; every tag of the
// group A to Z, each headed by its chip with a live count of the live
// records carrying it ("No items" for none) and "See all" to search's
// `?tag=` when any do; anyone may read it and it has no controls of its
// own; the easy roles, who have no Planner tabs, land on Upcoming.

const TAGS_URL = `${PLANNER_URL}/tags`;
const SEARCH_PATH = `/app/groups/${GROUP}/search`;
const ROUTES: DeviceRoute[] = [
  ...PLANNER_ROUTES,
  { path: "/app/groups/:groupId/search", module: { default: () => <p data-search-page="">Search</p> } },
];

const URGENT = tag("Urgent", { color: "coral" });
const KNEE = tag("Knee", { color: "jade" });
const BILLS = tag("Bills", { color: null });
const CALL = todo({ title: "Call the pharmacy" });
const THERAPY_URGENT = recordTag(URGENT.id, THERAPY.id);
const CALL_KNEE = recordTag(KNEE.id, CALL.id, "todoId");
const extra = [URGENT, KNEE, BILLS, CALL, THERAPY_URGENT, recordTag(URGENT.id, CARDIOLOGY.id), CALL_KNEE];

const openTags = (options: Parameters<typeof openPlanner>[0] = {}) =>
  openPlanner({ route: ROUTES, url: TAGS_URL, extra, ...options });

const tabLinks = () =>
  [
    ...document.querySelectorAll<HTMLAnchorElement>('main nav[aria-label="Upcoming, past, todos or tags"] a'),
  ].map((a) => [a.textContent?.trim(), a.getAttribute("aria-current")]);
/** Each listed tag: its chip's name, its count, and whether it has "See all". */
const listedTags = () =>
  [...document.querySelectorAll<HTMLElement>("main [data-tag-section]")].map((s) => [
    s.querySelector("h2")?.textContent?.trim(),
    s.querySelector("[data-tag-uses]")?.textContent?.trim(),
    !!s.querySelector("[data-tag-see-all]"),
  ]);

beforeEach(() => fixClock(NOW));
afterEach(() => {
  vi.useRealTimers();
});

describe("the Planner's Tags tab", () => {
  test("the tabs read Upcoming, Past, Todos and Tags, and Tags opens the tab, current", async () => {
    const device = await openPlanner({ route: ROUTES, extra });
    expect(tabLinks().map(([name]) => name)).toEqual(["Upcoming", "Past", "Todos", "Tags"]);
    await userEvent.click(page.getByRole("link", { name: "Tags", exact: true }));
    await expect.poll(() => device.location()).toBe(TAGS_URL);
    await expect.poll(tabLinks).toEqual([
      ["Upcoming", null],
      ["Past", null],
      ["Todos", null],
      ["Tags", "page"],
    ]);
    await expect.element(page.getByRole("heading", { level: 1, name: "Planner" })).toBeVisible();
  });

  test("every tag A to Z, its chip in its color, with live counts that follow another device untagging", async () => {
    const device = await openTags();
    await expect.poll(listedTags).toEqual([
      ["Bills", "No items", false],
      ["Knee", "1 item", true],
      ["Urgent", "2 items", true],
    ]);
    expect(
      document.querySelector(`main [data-tag-chip="${URGENT.id}"]`)?.getAttribute("data-tag-color"),
    ).toBe("coral");
    await expect.element(page.getByRole("region", { name: "Urgent" })).toBeVisible();

    await device.unsync([THERAPY_URGENT]);
    await device.settle();
    await expect.poll(listedTags).toEqual([
      ["Bills", "No items", false],
      ["Knee", "1 item", true],
      ["Urgent", "1 item", true],
    ]);
    await device.unsync([CALL_KNEE]);
    await device.settle();
    await expect.poll(() => listedTags()[1]).toEqual(["Knee", "No items", false]);
  });

  test('"See all" opens search with the tag', async () => {
    const device = await openTags();
    await userEvent.click(getByCss(`main [data-tag-see-all="${URGENT.id}"]`));
    await expect.poll(() => device.location()).toBe(`${SEARCH_PATH}?tag=${URGENT.id}`);
    await expect.element(page.getByText("Search", { exact: true })).toBeVisible();
  });

  test("a viewer sees the same list, with no controls on it", async () => {
    await openTags({ role: "viewer" });
    await expect.poll(() => listedTags().map(([name]) => name)).toEqual(["Bills", "Knee", "Urgent"]);
    expect(document.querySelectorAll("main [data-tags-tab] button")).toHaveLength(0);
  });

  test("with no tags it says how to add one", async () => {
    await openPlanner({ route: ROUTES, url: TAGS_URL });
    await expect.element(getByCss("main [data-tags-empty]")).toBeVisible();
  });

  test("an easy helper opening the URL lands on Upcoming", async () => {
    const device = await openTags({ role: "easy_helper" });
    await expect.poll(() => device.location()).toBe(PLANNER_URL);
    expect(document.querySelector("main [data-tags-tab]")).toBeNull();
  });
});
