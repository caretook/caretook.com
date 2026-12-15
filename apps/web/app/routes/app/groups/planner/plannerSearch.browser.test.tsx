import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { emptyTodosText } from "~/lib/todos/todoList";
import { renderWithDevice } from "../../../../../test/device";
import { fx, recordTag, tag, TEST_USER, todo } from "../../../../../test/fixtures";
import { fixClock } from "../../../../../test/found";
import { getByCss } from "../../../../../test/locators";
import { sheetFits } from "../../../../../test/sheet";
import { common, medicationPages, planner, providers, todoPages } from "@caretook/data/i18n";
import { textOf } from "~/lib/i18n/text";
import { LIST, MEDICATION_ROUTES } from "../medications/medicationWorld";
import { PROVIDER_ROUTES, PROVIDERS_URL } from "../providers/providerWorld";
import {
  laTime,
  listed,
  NOW,
  NURSE,
  openPlanner,
  PAST_URL,
  PLANNER_URL,
  PODIATRY,
  SAM,
  THERAPY,
  TODOS_URL,
} from "./plannerWorld";
import { emptyPastText, emptyUpcomingText } from "./upcomingFilters";

// Every list page's search and filter bar (B-680): the same bar on
// medications, providers, the Planner's tabs and Todos; on the Planner it acts
// on the open tab only, and typed text doesn't carry to another tab. Past's
// text is matched over every past event, not only the loaded page; its
// sheet's By is any of several people.

const BAR = "main [data-search-filter-bar]";
const box = () => document.querySelector<HTMLInputElement>(`${BAR} input[type="search"]`);
const filterButton = () => page.getByRole("button", { name: /^Filter(, \d+ on)?$/ });
const TABS = 'main nav[aria-label="Upcoming, past, todos or tags"]';
const tab = (label: string) =>
  [...document.querySelectorAll<HTMLAnchorElement>(`${TABS} a`)].find(
    (a) => a.textContent?.trim() === label,
  )!;
const type = async (text: string) => {
  await userEvent.clear(page.getByRole("searchbox"));
  await userEvent.type(page.getByRole("searchbox"), text);
};
/** Past's filter sheet. */
const pastSheet = () => page.getByRole("dialog", { name: "Filter past events" });
const openPastSheet = async () => {
  await userEvent.click(filterButton());
  await expect.element(pastSheet()).toBeVisible();
  await sheetFits();
};
/** Which of the people here the open sheet's By offers. */
const offeredBy = () =>
  [TEST_USER.name, "Alex Rivera", "Sam Okafor", "Jo Park"].filter((name) =>
    pastSheet().getByRole("button", { name, exact: true }).query(),
  );
/** Opens Past's sheet, taps each person in By in turn and closes it. */
const chooseBy = async (...names: string[]) => {
  await openPastSheet();
  for (const name of names) await userEvent.click(pastSheet().getByRole("button", { name, exact: true }));
  await userEvent.keyboard("{Escape}");
  await expect.element(pastSheet()).not.toBeInTheDocument();
};
const listedIds = () => listed().map((r) => r.id);
const authorsIn = (location: string) => new URL(location, "https://x.test").searchParams.getAll("author");
const ALEX = fx.person({ name: "Alex Rivera", role: "caretaker" });
const ALEX_VISIT = fx.event({ title: "Alex's visit", occurredAt: laTime(-2, 9), createdBy: ALEX.id });
/** Someone whose only event is ahead. */
const JO = fx.person({ name: "Jo Park", role: "caretaker" });
const JO_AHEAD = fx.event({ title: "Jo's visit", occurredAt: laTime(2, 9), createdBy: JO.id });

/** How the bar is built: one search form filling a row with the Filter button at its end. */
const barShape = () => {
  const bars = document.querySelectorAll(BAR);
  const bar = bars[0]!;
  const row = bar.firstElementChild!;
  return {
    bars: bars.length,
    row: [...row.children].map((c) => c.tagName + (c.getAttribute("role") ?? "")),
    rowClass: row.className,
    formClass: row.firstElementChild?.className,
    filterLast: row.lastElementChild?.hasAttribute("data-filter-button"),
  };
};

beforeEach(() => fixClock(NOW));
afterEach(() => {
  vi.useRealTimers();
});

describe("one search and filter bar", () => {
  test("the same bar renders on medications, providers, the Planner's three tabs and Todos, each box naming what it searches", async () => {
    const shapes = [];
    const placeholders: (string | undefined)[] = [];
    for (const [route, url] of [
      [MEDICATION_ROUTES, LIST],
      [PROVIDER_ROUTES, PROVIDERS_URL],
    ] as const) {
      const device = await renderWithDevice({ route, url, fixtures: [] });
      await expect.element(filterButton()).toBeVisible();
      shapes.push(barShape());
      placeholders.push(box()?.placeholder);
      await device.screen.unmount();
    }
    for (const url of [PLANNER_URL, PAST_URL, TODOS_URL]) {
      const device = await openPlanner({ url });
      await expect.element(filterButton()).toBeVisible();
      // Below the tabs.
      const tabs = document.querySelector(TABS)!.getBoundingClientRect();
      const barTop = document.querySelector(BAR)?.getBoundingClientRect().top ?? -1;
      expect(barTop).toBeGreaterThanOrEqual(tabs.bottom);
      shapes.push(barShape());
      placeholders.push(box()?.placeholder);
      await device.screen.unmount();
    }
    expect(shapes).toHaveLength(5);
    for (const shape of shapes) expect(shape).toEqual(shapes[0]);
    expect(shapes[0]).toMatchObject({
      bars: 1,
      row: ["FORMsearch", "BUTTON"],
    });
    expect(shapes[0]?.filterLast).toBe(true);
    expect(placeholders).toEqual([
      textOf(medicationPages)("list.placeholder"),
      textOf(providers)("directory.placeholder"),
      textOf(planner)("filters.placeholder.upcoming"),
      textOf(planner)("filters.placeholder.past"),
      textOf(todoPages)("filters.placeholder"),
    ]);
  });
});

describe("the Planner's text", () => {
  test("Past's text finds an event older than the loaded page, case and accents ignored, and its author filter works", async () => {
    const device = await openPlanner({ url: PAST_URL });
    expect(listed().some((r) => r.text.includes("Older visit 29"))).toBe(false);
    await type("OLDER VÍSIT 29");
    await expect.poll(() => listed().map((r) => r.text.includes("Older visit 29"))).toEqual([true]);
    // The list can answer the typed text before the URL takes it in.
    await expect
      .poll(() => new URL(device.location(), "https://x.test").searchParams.get("q"))
      .toBe("OLDER VÍSIT 29");

    // By Sam, then the text again: nothing of Sam's matches; the empty state names both.
    await userEvent.clear(page.getByRole("searchbox"));
    await chooseBy("Sam Okafor");
    await expect.poll(() => device.location()).toContain(`author=${SAM.id}`);
    await type("OLDER VÍSIT 29");
    await expect.element(page.getByText(emptyPastText("Sam Okafor", "OLDER VÍSIT 29"))).toBeVisible();
    await expect.element(filterButton()).toHaveAccessibleName("Filter, 1 on");

    await userEvent.clear(page.getByRole("searchbox"));
    await expect.poll(() => listed().map((r) => r.id)).toEqual([PODIATRY.id]);
    await userEvent.click(page.getByRole("button", { name: "By: Sam Okafor: clear this filter" }));
    await expect.poll(() => device.location()).toBe(PAST_URL);
    await expect.poll(() => listed().length).toBeGreaterThan(3);
  });

  test("Upcoming filters its events and todos; switching tabs clears the text; a filtered empty list says so", async () => {
    const device = await openPlanner({
      extra: [todo({ title: "Fax the therapy form", dueOn: "2026-11-19" })],
    });
    await type("therapy");
    await expect.poll(() => listed().map((r) => r.id)).toEqual([THERAPY.id]);
    await expect.poll(() => document.querySelectorAll("main [data-planner-todo]").length).toBe(1);

    await type("zzz");
    await expect.element(page.getByText(emptyUpcomingText("all", null, "zzz"))).toBeVisible();

    await userEvent.click(tab("Past"));
    await expect.poll(() => device.location()).toBe(PAST_URL);
    await expect.poll(() => box()?.value).toBe("");
    await expect.poll(() => listed().length).toBeGreaterThan(3);

    await type("hearing");
    await userEvent.click(tab("Todos"));
    await expect.poll(() => device.location()).toBe(TODOS_URL);
    await expect.poll(() => box()?.value).toBe("");
    await expect.element(page.getByText("Fax the therapy form")).toBeVisible();

    await type("nothing like it");
    await expect.element(page.getByText(emptyTodosText("everyone", "nothing like it"))).toBeVisible();
    await userEvent.click(tab("Upcoming"));
    await expect.poll(() => device.location()).toBe(PLANNER_URL);
    await expect.poll(() => box()?.value).toBe("");
  });
});

describe("the Past tab's By", () => {
  test("two people list events by either; a search keeps both; By offers only people with a matching past event, or on; an old one-value link lists as before", async () => {
    const device = await openPlanner({ url: PAST_URL, extra: [ALEX, ALEX_VISIT, JO, JO_AHEAD] });
    await expect.poll(() => listedIds().includes(ALEX_VISIT.id)).toBe(true);
    const everyone = [TEST_USER.name, "Alex Rivera", "Sam Okafor"];
    await openPastSheet();
    await expect.poll(offeredBy).toEqual(everyone);
    await userEvent.click(pastSheet().getByRole("button", { name: "Sam Okafor", exact: true }));
    await expect.poll(listedIds).toEqual([PODIATRY.id]);
    expect(offeredBy()).toEqual(everyone);
    await userEvent.click(pastSheet().getByRole("button", { name: "Alex Rivera", exact: true }));
    await userEvent.keyboard("{Escape}");
    await expect.element(pastSheet()).not.toBeInTheDocument();
    await expect.poll(() => authorsIn(device.location())).toEqual([SAM.id, ALEX.id]);
    await expect.poll(listedIds).toEqual([ALEX_VISIT.id, PODIATRY.id]);
    await expect.element(filterButton()).toHaveAccessibleName("Filter, 1 on");
    await expect
      .element(page.getByRole("button", { name: "By: Sam Okafor and Alex Rivera: clear this filter" }))
      .toBeVisible();

    // The search keeps both people.
    await type("visit");
    await expect.poll(() => new URL(device.location(), "https://x.test").searchParams.get("q")).toBe("visit");
    expect(authorsIn(device.location())).toEqual([SAM.id, ALEX.id]);
    await expect.poll(listedIds).toEqual([ALEX_VISIT.id, PODIATRY.id]);
    await type("podiatry");
    await expect.poll(listedIds).toEqual([PODIATRY.id]);
    // The text leaves out who has no match; Alex is on, so he stays.
    await openPastSheet();
    await expect.poll(offeredBy).toEqual(["Alex Rivera", "Sam Okafor"]);
    await device.screen.unmount();

    // An old link with one author lists as before, and the tabs carry it.
    const old = await openPlanner({ url: `${PAST_URL}?author=${SAM.id}`, extra: [ALEX, ALEX_VISIT] });
    await expect.poll(listedIds).toEqual([PODIATRY.id]);
    await expect.element(filterButton()).toHaveAccessibleName("Filter, 1 on");
    expect(tab("Upcoming").getAttribute("href")).toBe(`${PLANNER_URL}?author=${SAM.id}`);
    await old.screen.unmount();
  });

  test("with two tags chosen, a row's avatar link keeps both", async () => {
    const urgent = tag("Urgent");
    const move = tag("Care home move");
    await openPlanner({
      url: `${PAST_URL}?tag=${urgent.id}&tag=${move.id}`,
      extra: [urgent, move, recordTag(urgent.id, PODIATRY.id), recordTag(move.id, PODIATRY.id)],
    });
    await expect.poll(listedIds).toEqual([PODIATRY.id]);
    const href = () =>
      document.querySelector<HTMLAnchorElement>(`main [data-author="${SAM.id}"]`)?.getAttribute("href") ?? "";
    await expect.poll(href).not.toBe("");
    const params = new URL(href(), "https://x.test").searchParams;
    expect(params.getAll("tag")).toEqual([urgent.id, move.id]);
    expect(params.getAll("author")).toEqual([SAM.id]);
  });

  test("the result line counts every matching past event, beyond the loaded page, and not one in progress", async () => {
    await openPlanner({ url: `${PAST_URL}?author=${TEST_USER.id}` });
    // Every past event but Sam's Podiatry: more than the first page holds. The home nurse visit is
    // in progress (Upcoming's), so neither listed nor counted.
    await expect
      .element(getByCss("main [data-filter-result]"))
      .toHaveTextContent(textOf(common)("kit.activeFilters.result.events", { count: 32 }));
    expect(listedIds().length).toBeLessThan(32);
    await expect
      .poll(() => {
        document.querySelector("[data-older-entries]")?.scrollIntoView({ block: "end" });
        return listedIds().length;
      })
      .toBe(32);
    expect(listedIds()).not.toContain(NURSE.id);
    expect(listedIds()).not.toContain(PODIATRY.id);
  });
});
