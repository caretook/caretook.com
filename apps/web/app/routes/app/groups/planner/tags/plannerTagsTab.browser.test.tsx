import type { DeviceRoute } from "../../../../../../test/device";

import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { at, fx, recordTag, tag, TEST_USER, todo } from "../../../../../../test/fixtures";
import { fixClock, found, waitUntil } from "../../../../../../test/found";
import { getByCss } from "../../../../../../test/locators";
import { sheetFits } from "../../../../../../test/sheet";
import { common } from "@caretook/data/i18n";
import { textOf } from "~/lib/i18n/text";
import {
  AIDE,
  CARDIOLOGY,
  entryUrl,
  GROUP,
  laTime,
  NOW,
  NURSE,
  openPlanner,
  PLANNER_ROUTES,
  PLANNER_URL,
  THERAPY,
} from "../plannerWorld";

// The Planner's Tags tab: the fourth tab after Todos; every tag of the
// group A to Z, each headed by its chip with a live count of the live
// records carrying it ("No items" for none), its first five items in
// search's rows (each opening its record, with the rows' own tag control),
// and "See all n" to search's `?tag=` past those; anyone may read it and it
// has no controls of its own but View options' Layout (Condensed, the
// default, or Full for entry and provider rows, saved as `tagsView`); the
// easy roles, who have no Planner tabs, land on Upcoming.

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

// "Home care" on one of each kind, and on a soft-deleted note.
const HOME = tag("Home care", { color: "jade" });
const WALK = fx.note({ occurredAt: laTime(-2, 9), text: "Walked to the mailbox" });
const GONE = fx.note({ occurredAt: laTime(-3, 9), text: "Removed note", deletedAt: at(NOW) });
const BARS = todo({ title: "Order grab bars" });
const LISINOPRIL = fx.medication({ name: "Lisinopril" });
const RAMP = todo({ title: "Replace the ramp" });
const HOME_ITEMS = [NURSE.id, WALK.id, LISINOPRIL.id, AIDE.id, BARS.id];
const homeCare = [
  HOME,
  WALK,
  GONE,
  BARS,
  LISINOPRIL,
  recordTag(HOME.id, WALK.id),
  recordTag(HOME.id, GONE.id),
  recordTag(HOME.id, NURSE.id),
  recordTag(HOME.id, BARS.id, "todoId"),
  recordTag(HOME.id, AIDE.id, "providerId"),
  recordTag(HOME.id, LISINOPRIL.id, "medicationId"),
];
const homeSection = () => document.querySelector<HTMLElement>(`main [data-tag-section="${HOME.id}"]`);
/** The rows under "Home care": each one's kind and record id. */
const homeRows = () =>
  [...(homeSection()?.querySelectorAll<HTMLElement>("[data-result]") ?? [])].map((r) => [
    r.dataset.result,
    r.dataset.resultId,
  ]);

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

/** Each entry and provider row under "Home care": its id and look. */
const homeLooks = () =>
  [
    ...(homeSection()?.querySelectorAll<HTMLElement>('[data-result="entry"], [data-result="provider"]') ??
      []),
  ].map((r) => [
    r.dataset.resultId,
    r.dataset.result === "entry" ? r.dataset.look : r.hasAttribute("data-condensed") ? "condensed" : "full",
  ]);
const looksOf = (look: string) => [
  [NURSE.id, look],
  [WALK.id, look],
  [AIDE.id, look],
];
const layoutChoices = async () => {
  await userEvent.click(
    await found(() => document.querySelector<HTMLElement>('main button[aria-label="View options"]')),
  );
  return waitUntil(() => {
    const items = [...document.querySelectorAll<HTMLElement>("[role=menu] [role=menuitemradio]")];
    return items.length ? items : null;
  }, "the View options menu");
};

beforeEach(() => fixClock(NOW));
afterEach(() => {
  vi.useRealTimers();
});

describe("the Planner's Tags tab", () => {
  test("the tabs read Upcoming, Past, Todos and Tags, and Tags opens the tab, current; every tag A to Z, its chip in its color, with live counts that follow another device untagging", async () => {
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
    await expect.poll(listedTags).toEqual([
      ["Bills", "No items", false],
      ["Knee", "1 item", false],
      ["Urgent", "2 items", false],
    ]);
    expect(
      document.querySelector(`main [data-tag-chip="${URGENT.id}"]`)?.getAttribute("data-tag-color"),
    ).toBe("coral");
    await expect.element(page.getByRole("region", { name: "Urgent" })).toBeVisible();

    await device.unsync([THERAPY_URGENT]);
    await device.settle();
    await expect.poll(listedTags).toEqual([
      ["Bills", "No items", false],
      ["Knee", "1 item", false],
      ["Urgent", "1 item", false],
    ]);
    await device.unsync([CALL_KNEE]);
    await device.settle();
    await expect.poll(() => listedTags()[1]).toEqual(["Knee", "No items", false]);
  });

  test("a tag's items of every kind show in search's rows, each opening its record; a deleted one is gone; a sixth item shows See all", async () => {
    const device = await openTags({ extra: [...extra, ...homeCare] });
    await expect.poll(homeRows).toEqual([
      ["entry", NURSE.id],
      ["entry", WALK.id],
      ["medication", LISINOPRIL.id],
      ["provider", AIDE.id],
      ["todo", BARS.id],
    ]);
    expect(listedTags()[1]).toEqual(["Home care", "5 items", false]);
    // Search's rows, with their tags as the shared chips.
    const section = homeSection();
    for (const id of HOME_ITEMS) {
      const row = section?.querySelector(`[data-result-id="${id}"]`);
      expect(row?.querySelector(`a[href*="${id}"]`), id).not.toBeNull();
      expect(row?.querySelector(`[data-tag-chips] [data-tag-chip="${HOME.id}"]`), id).not.toBeNull();
    }
    expect(section?.querySelector(`[data-result-id="${GONE.id}"]`)).toBeNull();

    expect(
      section?.querySelector(`[data-result-id="${WALK.id}"] a[href="${entryUrl(WALK.id)}"]`),
    ).not.toBeNull();

    // A sixth item shows "See all 6" with five rows, and opens search with the tag.
    await device.sync([RAMP, recordTag(HOME.id, RAMP.id, "todoId")]);
    await device.settle();
    await expect.poll(() => listedTags()[1]).toEqual(["Home care", "6 items", true]);
    expect(homeRows()).toHaveLength(5);
    expect(homeRows().map(([, id]) => id)).not.toContain(RAMP.id);
    const seeAll = getByCss(`main [data-tag-see-all="${HOME.id}"]`);
    await expect.element(seeAll).toHaveTextContent("See all 6 tagged Home care");
    await userEvent.click(seeAll);
    await expect.poll(() => device.location()).toBe(`${SEARCH_PATH}?tag=${HOME.id}`);
    await expect.element(page.getByText("Search", { exact: true })).toBeVisible();
  });

  test("a writer untags from a row: it leaves the tag, with the count", async () => {
    const device = await openTags({ extra: [...extra, ...homeCare] });
    await expect.poll(homeRows).toHaveLength(5);
    const row = getByCss(`main [data-tag-section="${HOME.id}"] [data-result-id="${BARS.id}"]`);
    await userEvent.click(row.getByRole("button", { name: /^Actions for/ }));
    await userEvent.click(page.getByRole("menuitem", { name: "Manage tags" }));
    await userEvent.click(page.getByRole("checkbox", { name: "Home care" }));
    await device.settle();
    await userEvent.keyboard("{Escape}");
    await expect.poll(() => homeRows().map(([, id]) => id)).not.toContain(BARS.id);
    await expect.poll(() => listedTags()[1]).toEqual(["Home care", "4 items", false]);
  });

  test("a viewer sees the same list, its rows' chips with no remove or Add tag", async () => {
    await openTags({ role: "viewer", extra: [...extra, ...homeCare] });
    await expect
      .poll(() => listedTags().map(([name]) => name))
      .toEqual(["Bills", "Home care", "Knee", "Urgent"]);
    await expect.poll(homeRows).toHaveLength(5);
    const tab = document.querySelector("main [data-tags-tab]");
    expect(tab?.querySelectorAll(`[data-tag-chips] [data-tag-chip="${HOME.id}"]`)).toHaveLength(5);
    expect(tab?.querySelectorAll("[data-quick-tag-add], [data-tag-remove]")).toHaveLength(0);
  });

  test("View options' Layout starts on Condensed; Full gives entry and provider rows their full look, kept on the way back", async () => {
    const saved: unknown[] = [];
    const device = await openTags({
      extra: [...extra, ...homeCare],
      api: {
        "me.updatePreferences": (input) => {
          saved.push(input);
          return {};
        },
      },
    });
    await expect.poll(homeLooks).toEqual(looksOf("condensed"));
    const radios = await layoutChoices();
    expect(radios.map((r) => r.textContent?.trim())).toEqual(["Condensed", "Full"]);
    expect(radios.map((r) => r.getAttribute("aria-checked"))).toEqual(["true", "false"]);
    await userEvent.click(await found(() => radios[1]));
    await expect.poll(homeLooks).toEqual(looksOf("full"));
    await expect.poll(() => saved).toEqual([{ tagsView: "cards" }]);

    // Away to Upcoming and back: still Full.
    await userEvent.click(page.getByRole("link", { name: "Upcoming", exact: true }));
    await expect.poll(() => device.location()).toBe(PLANNER_URL);
    await userEvent.click(page.getByRole("link", { name: "Tags", exact: true }));
    await expect.poll(() => device.location()).toBe(TAGS_URL);
    await expect.poll(homeLooks).toEqual(looksOf("full"));
    const again = await layoutChoices();
    expect(again.map((r) => r.getAttribute("aria-checked"))).toEqual(["false", "true"]);
  });

  test("a saved Full opens as Full", async () => {
    localStorage.setItem(`caretook:settings:${TEST_USER.id}`, JSON.stringify({ tagsView: "cards" }));
    await openTags({ extra: [...extra, ...homeCare] });
    await expect.poll(homeLooks).toEqual(looksOf("full"));
  });

  test("Filter's sheet shows one kind under the tags (?kind=), with the listed rows' count; a second tap shows all again", async () => {
    const device = await openTags({ extra: [...extra, ...homeCare] });
    await expect.poll(homeRows).toHaveLength(5);
    await userEvent.click(page.getByRole("button", { name: "Filter", exact: true }));
    const sheet = page.getByRole("dialog", { name: "Filter tags" });
    await expect.element(sheet).toBeVisible();
    await sheetFits();
    await userEvent.click(sheet.getByRole("button", { name: "Todos", exact: true }));
    await expect.poll(() => device.location()).toBe(`${TAGS_URL}?kind=todo`);
    await expect.poll(homeRows).toEqual([["todo", BARS.id]]);
    // Knee's todo and Home care's: the rows listed.
    await expect
      .element(getByCss("main [data-filter-result]"))
      .toHaveTextContent(textOf(common)("kit.activeFilters.result.items", { count: 2 }));
    await userEvent.click(sheet.getByRole("button", { name: "Todos", exact: true }));
    await expect.poll(() => device.location()).toBe(TAGS_URL);
    await expect.poll(homeRows).toHaveLength(5);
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
