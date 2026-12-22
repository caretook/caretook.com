import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { renderWithDevice } from "../../../../../test/device";
import { fixClock, found } from "../../../../../test/found";
import { fx, medicationPass } from "../../../../../test/fixtures";
import { pageHeader } from "../../../../../test/pageHeader";
import {
  clockAt,
  FORM,
  LIST,
  listNames,
  MEDICATION_ROUTES,
  menuItem,
  PASSES,
  SCHEDULE,
  SHEET,
  world,
  CLOCK,
} from "./medicationWorld";

// The Medications page's three tabs (B-226, B-424): one header (the title,
// Print, and for writers the `+` menu: Medication, Pass) over Schedule
// (Today), the list (the allergies, search, Filter and the list) and Passes
// (the group's rounds), each tab its own URL, the add sheet opening over
// Schedule or the list and closing back to it, the list's search kept.
// On the fixed clock (10:00), so a medication a few minutes back is due. What
// each tab does is today.browser.test.tsx's, medicationList.browser.test.tsx's
// and passes.browser.test.tsx's; `TabNav` itself is the primitives' tests'.

/** Due a few minutes back, so Schedule offers Given to a writer. */
const DUE = fx.medication({
  name: "Donepezil",
  strength: "5 mg",
  dose: "1 tablet",
  schedule: { type: "scheduled", slots: [{ time: clockAt(-5) }] },
});

const open = (url: string, role: "caretaker" | "viewer" = "caretaker", extra: unknown[] = []) =>
  renderWithDevice({ route: MEDICATION_ROUTES, url, role, fixtures: [world(), DUE, ...(extra as [])] });

const TABS = 'main nav[aria-label="Medications tabs"]';
const tabLink = (label: string) =>
  [...document.querySelectorAll<HTMLAnchorElement>(`${TABS} a`)].find(
    (a) => a.textContent?.trim() === label,
  ) ?? null;
const currentTab = () =>
  [...document.querySelectorAll<HTMLElement>(`${TABS} a`)]
    .filter((a) => a.getAttribute("aria-current") === "page")
    .map((a) => a.textContent?.trim());

/** What the page shows, by part. */
const parts = () => ({
  today: !!document.querySelector<HTMLElement>("main [data-today]"),
  allergies: !!document.querySelector<HTMLElement>("main [data-allergies]"),
  search: !!document.querySelector<HTMLElement>('main input[type="search"]'),
  filter: !!document.querySelector<HTMLElement>("main [data-filter-button]"),
  list: !!document.querySelector<HTMLElement>('main ul[aria-label="Current medications"]'),
  passes: !!document.querySelector<HTMLElement>("main [data-passes]"),
});
/** The shared header: whether it has its title, the `+` and Print. */
const header = () => ({
  h1: !!pageHeader().h1,
  add: !!document.querySelector<HTMLElement>("main header [data-add-medication]"),
  print: [...document.querySelectorAll<HTMLElement>("main header button")].some(
    (b) => b.getAttribute("aria-label") === "Print",
  ),
});
/** The header's `+`: the Add menu's trigger. */
const addButton = () => page.getByRole("button", { name: "Add", exact: true });
/** Open the `+` menu; its items' names. */
const addMenu = async () => {
  await userEvent.click(addButton());
  await expect.poll(() => !!menuItem("Medication")).toBe(true);
  return [...document.querySelectorAll<HTMLElement>("[role=menuitem]")].map((m) => m.textContent?.trim());
};
const choose = async (item: string) => {
  await addMenu();
  await userEvent.click(await found(() => menuItem(item)));
};
const PASS_FORM = () => document.querySelector<HTMLElement>("[role=dialog] [data-pass-form]");
const doseButtons = () =>
  [...document.querySelectorAll<HTMLElement>("main [data-give], main [data-given-all]")].length;

beforeEach(() => {
  fixClock(CLOCK);
});
afterEach(() => {
  vi.useRealTimers();
});

describe("the tabs", () => {
  test("three tabs, each its own path; a tap switches tabs, the URL, the marked tab and the parts following, under one header and one h1", async () => {
    const device = await open(SCHEDULE);
    // The tabs render after the first rows: wait on them, never read them at once.
    await expect
      .poll(() =>
        [...document.querySelectorAll<HTMLElement>(`${TABS} a`)].map((a) => [
          a.textContent?.trim(),
          a.getAttribute("href"),
        ]),
      )
      .toEqual([
        ["Schedule", SCHEDULE],
        ["Medications", LIST],
        ["Med times", PASSES],
      ]);
    await expect.poll(() => doseButtons()).toBeGreaterThan(0);
    expect(currentTab()).toEqual(["Schedule"]);
    expect(parts()).toEqual({
      today: true,
      allergies: false,
      search: false,
      filter: false,
      list: false,
      passes: false,
    });
    expect(header()).toEqual({ h1: true, add: true, print: true });
    const title = pageHeader().h1;

    await userEvent.click(await found(() => tabLink("Medications")));
    await expect.poll(device.location).toBe(LIST);
    await expect.poll(currentTab).toEqual(["Medications"]);
    await expect.poll(() => listNames("Current medications")).toContain("Donepezil 5 mg");
    expect(parts()).toEqual({
      today: false,
      allergies: true,
      search: true,
      filter: true,
      list: true,
      passes: false,
    });
    expect(header()).toEqual({ h1: true, add: true, print: true });

    await userEvent.click(await found(() => tabLink("Med times")));
    await expect.poll(device.location).toBe(PASSES);
    await expect.poll(currentTab).toEqual(["Med times"]);
    await expect.poll(() => parts().passes).toBe(true);
    expect(parts()).toMatchObject({ today: false, list: false, search: false });
    expect(header()).toEqual({ h1: true, add: true, print: true });
    expect(document.querySelectorAll("h1")).toHaveLength(1);
    expect(pageHeader().h1).toBe(title);

    await userEvent.click(await found(() => tabLink("Schedule")));
    await expect.poll(device.location).toBe(SCHEDULE);
    await expect.poll(currentTab).toEqual(["Schedule"]);
    await expect.poll(() => parts().today).toBe(true);
    expect(parts().passes).toBe(false);
  });

  test("the bare address opens Schedule, its tab current", async () => {
    const device = await open(SCHEDULE.replace(/\/schedule$/, ""));
    await expect.poll(device.location).toBe(SCHEDULE);
    await expect.poll(currentTab).toEqual(["Schedule"]);
    await expect.poll(() => parts().today).toBe(true);
  });

  test("a viewer reads the three tabs with neither the + nor the dose buttons, Print only", async () => {
    const device = await open(SCHEDULE, "viewer");
    await expect
      .poll(() => document.querySelector<HTMLElement>(`main [data-slot^="${DUE.id}@"]`))
      .toBeTruthy();
    expect(doseButtons()).toBe(0);
    expect(header()).toEqual({ h1: true, add: false, print: true });
    await device.screen.unmount();

    const list = await open(LIST, "viewer");
    await expect.poll(() => listNames("Current medications")).toContain("Donepezil 5 mg");
    expect(header().add).toBe(false);
    await list.screen.unmount();

    await open(PASSES, "viewer");
    await expect.poll(() => parts().passes).toBe(true);
    expect(header()).toEqual({ h1: true, add: false, print: true });
  });
});

describe("the header's +", () => {
  test("its menu lists Medication then Med time", async () => {
    await open(SCHEDULE);
    expect(await addMenu()).toEqual(["Medication", "Med time"]);
  });

  test("from Passes, Medication opens the add sheet over the list", async () => {
    const device = await open(PASSES);
    await expect.poll(() => parts().passes).toBe(true);
    await choose("Medication");
    await expect.poll(() => !!FORM()).toBe(true);
    expect(device.location()).toBe(`${LIST}/new`);
    expect(currentTab()).toEqual(["Medications"]);
  });

  test("from the list, Med time opens the add-pass sheet on the Passes tab", async () => {
    const device = await open(LIST);
    await choose("Med time");
    await expect.poll(() => !!PASS_FORM()).toBe(true);
    expect(device.location()).toBe(`${PASSES}/new`);
    expect(currentTab()).toEqual(["Med times"]);
    expect(parts().passes).toBe(true);
  });

  test("with 8 passes the menu has no Med time", async () => {
    // The world has Morning and Evening: six more fill the group.
    const more = ["Noon", "Afternoon", "Supper", "Bedtime", "Night", "Late"].map((name, i) =>
      medicationPass({ name, time: `${String(9 + i).padStart(2, "0")}:30`, sortOrder: 2 + i }),
    );
    const device = await open(SCHEDULE, "caretaker", more);
    // The count is a live query: settled, it has answered.
    await device.settle();
    expect(await addMenu()).toEqual(["Medication"]);
  });
});

describe("the add sheet over a tab", () => {
  test("over Schedule: + Medication opens it there, with Schedule still underneath and marked; Cancel goes back to Schedule", async () => {
    const device = await open(SCHEDULE);
    await choose("Medication");
    await expect.poll(() => !!FORM()).toBe(true);
    expect(device.location()).toBe(`${SCHEDULE}/new`);
    expect(parts().today).toBe(true);
    expect(currentTab()).toEqual(["Schedule"]);
    const cancel = [...FORM()!.querySelectorAll("button")].find((b) => b.textContent?.trim() === "Cancel")!;
    await userEvent.click(cancel);
    await expect.poll(() => !SHEET() && device.location()).toBe(SCHEDULE);
    expect(parts().today).toBe(true);
  });

  test("over the list: + Medication carries the search, the filtered list stays underneath, and Cancel comes back to it with the search kept", async () => {
    const device = await open(`${LIST}?q=done`);
    await expect.poll(() => listNames("Current medications")).toEqual(["Donepezil 5 mg"]);
    await choose("Medication");
    await expect.poll(() => !!FORM()).toBe(true);
    expect(device.location()).toBe(`${LIST}/new?q=done`);
    expect(listNames("Current medications")).toEqual(["Donepezil 5 mg"]);
    expect(currentTab()).toEqual(["Medications"]);
    const cancel = [...FORM()!.querySelectorAll("button")].find((b) => b.textContent?.trim() === "Cancel")!;
    await userEvent.click(cancel);
    await expect.poll(() => !SHEET() && device.location()).toBe(`${LIST}?q=done`);
    expect(document.querySelector<HTMLInputElement>('main input[type="search"]')?.value).toBe("done");
    expect(listNames("Current medications")).toEqual(["Donepezil 5 mg"]);
  });
});
