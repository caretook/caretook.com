import { beforeEach, describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { TEST_USER, todo } from "../../../../../test/fixtures";
import { fixClock } from "../../../../../test/found";
import { planner } from "@caretook/data/i18n";
import { textOf } from "~/lib/i18n/text";
import { BLOOD_DRAW, HEARING, laTime, NOW, openPlanner, PAST_URL, PLANNER_URL } from "./plannerWorld";

// The Past tab's todos: done todo trees among the past events, each on the
// day it was completed, newest first, and Upcoming's Show (Events, Todos) in
// its filter sheet. Which trees and which day are lib/todos/plannerTodos.ts's
// unit tests; this is what's on the screen.

/** Done yesterday at 9 AM, after the 8 AM blood draw; due the week before. */
const PICKED_UP = todo({
  title: "Pick up the walker",
  dueOn: "2026-11-10",
  doneAt: laTime(-1, 9),
  doneBy: TEST_USER.id,
});
/** Done two days ago: a day with no event. */
const FAXED = todo({ title: "Fax the form", doneAt: laTime(-2, 12), doneBy: TEST_USER.id });
/** Open and overdue: Upcoming's, never Past's. */
const LATE = todo({ title: "Call the pharmacy", dueOn: "2026-11-12" });
const EXTRA = [PICKED_UP, FAXED, LATE];

/** The first `n` listed items, events by id and todo trees as `todo:<id>`, with their day. */
const items = (n: number) =>
  [...document.querySelectorAll<HTMLElement>("main [data-upcoming-list] [data-day]")]
    .flatMap((day) =>
      [...day.querySelectorAll<HTMLElement>("[data-upcoming-item], [data-planner-tree]")].map((el) => [
        day.dataset.day,
        el.dataset.upcomingItem ??
          `todo:${el.querySelector<HTMLElement>("[data-planner-todo]")?.dataset.plannerTodo}`,
      ]),
    )
    .slice(0, n);
const todoRows = () => document.querySelectorAll("main [data-planner-todo]").length;
const eventRows = () => document.querySelectorAll("main [data-upcoming-item]").length;
const filterButton = () => page.getByRole("button", { name: /^Filter(, \d+ on)?$/ });
const sheet = () => page.getByRole("dialog", { name: "Filter past events and todos" });
const TABS = 'main nav[aria-label="Upcoming, past, todos or tags"]';
const tab = (label: string) =>
  [...document.querySelectorAll<HTMLAnchorElement>(`${TABS} a`)].find(
    (a) => a.textContent?.trim() === label,
  )!;
/** A name that says "events" names the todos too. */
const notEventsOnly = (name: string | null | undefined) =>
  !/events/i.test(name ?? "") || /todos/i.test(name ?? "");

beforeEach(() => fixClock(NOW));

describe("todos on the Past tab", () => {
  test("a done todo shows on the day it was done among the past events, newest first; an open one doesn't", async () => {
    await openPlanner({ url: PAST_URL, extra: EXTRA });
    await expect
      .poll(() => items(4))
      .toEqual([
        ["2026-11-17", `todo:${PICKED_UP.id}`],
        ["2026-11-17", BLOOD_DRAW.id],
        ["2026-11-16", `todo:${FAXED.id}`],
        ["2026-11-15", HEARING.id],
      ]);
    expect(document.querySelector(`[data-planner-todo="${LATE.id}"]`)).toBeNull();
  });

  test("the sheet's Show: Todos hides the events, Events hides the todos", async () => {
    const device = await openPlanner({ url: PAST_URL, extra: EXTRA });
    await expect.poll(todoRows).toBe(2);
    expect(eventRows()).toBeGreaterThan(0);

    const choose = async (option: string) => {
      await userEvent.click(filterButton());
      await expect.element(sheet()).toBeVisible();
      await userEvent.click(sheet().getByRole("button", { name: option, exact: true }));
      await userEvent.keyboard("{Escape}");
      await expect.element(sheet()).not.toBeInTheDocument();
    };
    await choose("Todos");
    await expect.poll(() => device.location()).toBe(`${PAST_URL}?show=todos`);
    await expect.poll(eventRows).toBe(0);
    expect(todoRows()).toBe(2);

    await choose("Events");
    await expect.poll(() => device.location()).toBe(`${PAST_URL}?kind=event`);
    await expect.poll(todoRows).toBe(0);
    expect(eventRows()).toBeGreaterThan(0);
  });

  test("the list's heading and the filter sheet's name don't say events only", async () => {
    await openPlanner({ url: PAST_URL, extra: EXTRA });
    await expect.poll(todoRows).toBe(2);
    const heading = textOf(planner)("list.past");
    const sheetName = textOf(planner)("filters.past");
    expect([notEventsOnly(heading), notEventsOnly(sheetName)]).toEqual([true, true]);
    await expect.element(page.getByRole("region", { name: heading, exact: true })).toBeInTheDocument();
    await userEvent.click(filterButton());
    await expect.element(page.getByRole("dialog", { name: sheetName })).toBeVisible();
  });

  test("Show: Todos on Upcoming stays Todos on Past, and back", async () => {
    const device = await openPlanner({ url: `${PLANNER_URL}?show=todos`, extra: EXTRA });
    await expect.poll(() => tab("Past")?.getAttribute("href")).toBe(`${PAST_URL}?show=todos`);
    await userEvent.click(tab("Past"));
    await expect.poll(() => device.location()).toBe(`${PAST_URL}?show=todos`);
    await expect.poll(todoRows).toBe(2);
    expect(eventRows()).toBe(0);

    await userEvent.click(tab("Upcoming"));
    await expect.poll(() => device.location()).toBe(`${PLANNER_URL}?show=todos`);
    await expect.poll(() => tab("Upcoming").getAttribute("aria-current")).toBe("page");
    await expect.poll(todoRows).toBeGreaterThan(0);
    expect(eventRows()).toBe(0);
  });
});
