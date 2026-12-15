import { expect, test } from "vitest";
import { page } from "vitest/browser";
import { openPlanner } from "./planner/plannerWorld";

// Easy mode stays neutral: the Planner for an easy role has no section chip and no tabs.

const chip = () => document.querySelector<HTMLElement>("main header [data-icon-chip]");

test("the Planner for an easy role has no chip and no tabs", async () => {
  await openPlanner({ role: "easy_helper" });
  await expect.element(page.getByRole("heading", { level: 1, name: "Planner" })).toBeVisible();
  expect(chip()).toBeNull();
  expect(document.querySelector('nav[aria-label="Upcoming, past, todos or tags"]')).toBeNull();
});
