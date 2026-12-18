import { describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { found } from "../../../../../test/found";
import { at, fx } from "../../../../../test/fixtures";
import { openTimeline, TIMELINE_URL as T } from "./timelineWorld";

// The symptom and nutrition sheets' field order, as the keyboard walks it (required fields first), and
// the severity status in the scale's empty last cell.

const WHEN = at(new Date(Date.UTC(2027, 5, 9, 18, 0)));
const ACHE = fx.symptom({ name: "Fictional ache", severity: 7, occurredAt: WHEN });
const LUNCH = fx.nutrition({ occurredAt: WHEN });
const JUICE = fx.nutrition({ occurredAt: WHEN, food: { item: "drink", volume: 200 } });

const open = (url: string, width?: number) =>
  openTimeline({ url: `${T}/${url}`, role: "caretaker", fixtures: [ACHE, LUNCH, JUICE], width });

/** Which field a focused element belongs to. */
const fieldOf = (el: Element) => {
  // The date field's segments, zone and calendar button are all one field.
  if (el.closest(".fieldset")?.querySelector("[role=spinbutton]")) return "when";
  if (el.getAttribute("aria-label") === "Clear rating") return "severity";
  return el.getAttribute("name") ?? el.outerHTML.slice(0, 80);
};

/** The fields from `first` to Notes, in the order Tab reaches them. */
const tabOrder = async (first: string) => {
  const start = await found(() => document.querySelector<HTMLElement>(`[data-sheet=panel] ${first}`));
  start.focus();
  const seen = [fieldOf(start)];
  for (let i = 0; i < 30 && seen.at(-1) !== "body"; i++) {
    await userEvent.tab();
    const field = fieldOf(document.activeElement!);
    if (field !== seen.at(-1)) seen.push(field);
  }
  return seen;
};

const SYMPTOM = ["symptomName", "when", "severity", "body"];
const FOOD = ["item", "portion", "when", "title", "energy", "body"];
const DRINK = ["item", "volume", "when", "title", "body"];

describe("tab order", () => {
  test.each([
    ["new/symptom", "[name=symptomName]", SYMPTOM],
    [`${ACHE.id}/edit`, "[name=symptomName]", SYMPTOM],
    ["new/nutrition", "[name=item]:checked", FOOD],
    [`${LUNCH.id}/edit`, "[name=item]:checked", FOOD],
    [`${JUICE.id}/edit`, "[name=item]:checked", DRINK],
  ])("%s", async (url, first, order) => {
    await open(url);
    expect(await tabOrder(first)).toEqual(order);
  });

  test("a new drink", async () => {
    await open("new/nutrition");
    await userEvent.click(page.getByRole("radio", { name: "Drink" }));
    expect(await tabOrder("[name=item]:checked")).toEqual(DRINK);
  });
});

const box = (el: Element) => el.getBoundingClientRect();
const ten = () => page.getByRole("radio", { name: "10", exact: true }).element().closest("label")!;

/** The status sits right of 10, on its row, and nothing scrolls sideways. */
const expectInLastCell = (status: Element) => {
  const cell = box(status);
  const last = box(ten());
  expect(cell.left).toBeGreaterThanOrEqual(last.right);
  expect((cell.top + cell.bottom) / 2).toBeGreaterThan(last.top);
  expect((cell.top + cell.bottom) / 2).toBeLessThan(last.bottom);
  const panel = document.querySelector<HTMLElement>("[data-sheet=panel]")!;
  expect(panel.scrollWidth).toBeLessThanOrEqual(panel.clientWidth);
  expect(cell.right).toBeLessThanOrEqual(box(panel).right);
};

test.each([420, 320])("at %ipx Not rated, then Clear, share the last row with 10", async (width) => {
  await open("new/symptom", width);
  await expect.element(page.getByText("Not rated")).toBeVisible();
  expectInLastCell(page.getByText("Not rated").element());

  await userEvent.click(page.getByRole("radio", { name: "10", exact: true }));
  const clear = page.getByRole("button", { name: "Clear rating" });
  await expect.element(clear).toBeVisible();
  expectInLastCell(clear.element());
});
