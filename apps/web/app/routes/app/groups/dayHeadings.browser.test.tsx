import { afterEach, describe, expect, test, vi } from "vitest";
import { TITLE_DAY } from "~/components/ui";
import { rgba } from "../../../../test/contrast";
import { renderWithDevice } from "../../../../test/device";
import { fx, todo } from "../../../../test/fixtures";
import { fixClock, found } from "../../../../test/found";
import { MEDICATION_ROUTES, SCHEDULE } from "./medications/medicationWorld";
import { laTime, NOW, PLANNER_ROUTES, PLANNER_URL, TODOS_URL } from "./planner/plannerWorld";

// A day heading is one size on every screen that has one, and a time under
// it is the smaller, greyer level.

const TODAY_TODO = todo({ title: "Pick up the walker", dueOn: "2026-11-18" });
const PILL = fx.medication({
  name: "Donepezil",
  strength: "5 mg",
  dose: "1 tablet",
  schedule: { type: "scheduled", slots: [{ time: "20:00" }] },
});

const style = (el: Element) => getComputedStyle(el);
const size = (el: Element) => [style(el).fontSize, style(el).fontWeight];

/** What `TITLE_DAY` computes to. */
const dayTitle = () => {
  const probe = document.createElement("span");
  probe.className = TITLE_DAY;
  document.body.append(probe);
  const read = size(probe);
  probe.remove();
  return read;
};

const heading = (selector: string) => found(() => document.querySelector<HTMLElement>(selector));

afterEach(() => {
  vi.useRealTimers();
});

describe("day headings", () => {
  test.each([
    [
      "Planner",
      PLANNER_ROUTES,
      PLANNER_URL,
      [fx.event({ title: "Physio", occurredAt: laTime(0, 15) })],
      "[data-day] > h3",
    ],
    ["Todos", PLANNER_ROUTES, TODOS_URL, [TODAY_TODO], '[data-todo-section="today"] > h2'],
    ["Medications", MEDICATION_ROUTES, SCHEDULE, [PILL], "#today-heading"],
  ])("Today on %s is the day title's size and weight", async (_name, route, url, fixtures, selector) => {
    fixClock(NOW);
    await renderWithDevice({ route, url, fixtures });
    const today = await heading(selector);
    expect(today.textContent).toBe("Today");
    expect(size(today)).toEqual(dayTitle());
  });

  test("a time under Medications' Today is smaller and greyer than it", async () => {
    fixClock(NOW);
    await renderWithDevice({ route: MEDICATION_ROUTES, url: SCHEDULE, fixtures: [PILL] });
    const today = await heading("#today-heading");
    const time = await heading("[data-slot-time] > h3");
    expect(parseFloat(style(time).fontSize)).toBeLessThan(parseFloat(style(today).fontSize));
    // Muted ink is the page's ink, let through less.
    const [, , , timeAlpha] = rgba(style(time).color);
    const [, , , todayAlpha] = rgba(style(today).color);
    expect(timeAlpha).toBeLessThan(todayAlpha!);
  });
});
