import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { emptyTodosText } from "~/lib/todos/todoList";
import { renderWithDevice } from "../../../../../test/device";
import { todo } from "../../../../../test/fixtures";
import { fixClock } from "../../../../../test/found";
import { medicationPages, planner, providers, todoPages } from "@caretook/data/i18n";
import { textOf } from "~/lib/i18n/text";
import { LIST, MEDICATION_ROUTES } from "../medications/medicationWorld";
import { PROVIDER_ROUTES, PROVIDERS_URL } from "../providers/providerWorld";
import { listed, NOW, openPlanner, PLANNER_URL, THERAPY, TODOS_URL } from "./plannerWorld";
import { emptyUpcomingText } from "./upcomingFilters";

// Every list page's search and filter bar (B-680): the same bar on
// medications, providers, the Planner's tabs and Todos; on the Planner it acts
// on the open tab only, and typed text doesn't carry to another tab.

const BAR = "main [data-search-filter-bar]";
const box = () => document.querySelector<HTMLInputElement>(`${BAR} input[type="search"]`);
const filterButton = () => page.getByRole("button", { name: /^Filter(, \d+ on)?$/ });
const TABS = 'main nav[aria-label="Upcoming, todos or tags"]';
const tab = (label: string) =>
  [...document.querySelectorAll<HTMLAnchorElement>(`${TABS} a`)].find(
    (a) => a.textContent?.trim() === label,
  )!;
const type = async (text: string) => {
  await userEvent.clear(page.getByRole("searchbox"));
  await userEvent.type(page.getByRole("searchbox"), text);
};

/**
 * How the bar is built: one search form filling a row, then the Filter
 * button. A page's own `trailing` control after Filter (Providers' View
 * options) isn't the bar's, so it's left out.
 */
const barShape = () => {
  const bars = document.querySelectorAll(BAR);
  const bar = bars[0]!;
  const row = bar.firstElementChild!;
  const kids = [...row.children];
  const filter = kids.findIndex((c) => c.hasAttribute("data-filter-button"));
  return {
    bars: bars.length,
    row: kids.slice(0, filter + 1).map((c) => c.tagName + (c.getAttribute("role") ?? "")),
    rowClass: row.className,
    formClass: row.firstElementChild?.className,
    filterAfterForm: filter === 1,
  };
};

beforeEach(() => fixClock(NOW));
afterEach(() => {
  vi.useRealTimers();
});

describe("one search and filter bar", () => {
  test("the same bar renders on medications, providers, the Planner's Upcoming and Todos, each box naming what it searches; Upcoming filters its events and todos; switching tabs clears the text; a filtered empty list says so", async () => {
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
    /** The open Planner tab's bar, below the tabs. */
    const capture = async () => {
      await expect.element(filterButton()).toBeVisible();
      const tabs = document.querySelector(TABS)!.getBoundingClientRect();
      const barTop = document.querySelector(BAR)?.getBoundingClientRect().top ?? -1;
      expect(barTop).toBeGreaterThanOrEqual(tabs.bottom);
      shapes.push(barShape());
      placeholders.push(box()?.placeholder);
    };
    const device = await openPlanner({
      extra: [todo({ title: "Fax the therapy form", dueOn: "2026-11-19" })],
    });
    await capture();
    await type("therapy");
    await expect.poll(() => listed().map((r) => r.id)).toEqual([THERAPY.id]);
    await expect.poll(() => document.querySelectorAll("main [data-planner-todo]").length).toBe(1);

    await type("zzz");
    await expect.element(page.getByText(emptyUpcomingText("all", null, "zzz"))).toBeVisible();

    await userEvent.click(tab("Todos"));
    await expect.poll(() => device.location()).toBe(TODOS_URL);
    await expect.poll(() => box()?.value).toBe("");
    await expect.element(page.getByText("Fax the therapy form")).toBeVisible();
    await expect.poll(() => box()?.placeholder).toBe(textOf(todoPages)("filters.placeholder"));
    await capture();

    await type("nothing like it");
    await expect.element(page.getByText(emptyTodosText("everyone", "nothing like it"))).toBeVisible();
    await userEvent.click(tab("Upcoming"));
    await expect.poll(() => device.location()).toBe(PLANNER_URL);
    await expect.poll(() => box()?.value).toBe("");

    expect(shapes).toHaveLength(4);
    for (const shape of shapes) expect(shape).toEqual(shapes[0]);
    expect(shapes[0]).toMatchObject({
      bars: 1,
      row: ["FORMsearch", "BUTTON"],
    });
    expect(shapes[0]?.filterAfterForm).toBe(true);
    expect(placeholders).toEqual([
      textOf(medicationPages)("list.placeholder"),
      textOf(providers)("directory.placeholder"),
      textOf(planner)("filters.placeholder.upcoming"),
      textOf(todoPages)("filters.placeholder"),
    ]);
  });
});
