import type { Device } from "../../../../../test/device";
import type { GroupRole } from "../../../../../test/fixtures";

import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { fixClock, found, waitUntil } from "../../../../../test/found";
import { fx, TEST_USER } from "../../../../../test/fixtures";
import { renderWithDevice } from "../../../../../test/device";
import { entryUrl, NOW, PLANNER_ROUTES, TRAN } from "../planner/plannerWorld";
import { openSection } from "./entrySectionsWorld";

// A picker open on a draft (the People sheet's search, the time chip's) as a role
// change takes it off the page: the role back, its button or chip is there, closed,
// with what was picked. The repeat sheet's is entryRepeatLost.browser.test.tsx. The
// clock is the Planner tests'.

const LEE = fx.provider({ name: "Dr. Sandra Lee" });
const NEW_EVENT = entryUrl("new?kind=event");

const WITH = () => document.querySelector<HTMLElement>('main [data-region="with"]');
const ADD = () => WITH()?.querySelector<HTMLButtonElement>("[data-people-button]") ?? null;
const SHEET = () => document.querySelector<HTMLElement>('[data-sheet="panel"]');
const PICKER = () => SHEET()?.querySelector<HTMLInputElement>("[data-people-search] input") ?? null;
const chips = () => [...(WITH()?.querySelectorAll("li[data-chip]") ?? [])].map((li) => li.textContent.trim());
const LOST = () => document.querySelector<HTMLElement>("main [data-providers-lost]");
const TIME_CHIP = () =>
  document.querySelector<HTMLButtonElement>('main button[aria-label="Change when it happened"]');
const SCHEDULE = () => document.querySelector<HTMLElement>('[role="dialog"][aria-label="When it happened"]');
const focused = (el: () => Element | null) => !!el() && document.activeElement === el();

const ME = fx.member({ userId: TEST_USER.id, role: "caretaker" });
const me = (role: GroupRole) => ({ ...ME, row: { ...ME.row, role } });
const become = async (device: Device, role: GroupRole) => {
  await device.sync(me(role));
  await device.settle();
};
const open = (url: string) =>
  renderWithDevice({ route: PLANNER_ROUTES, url, role: null, fixtures: [me("caretaker"), TRAN, LEE] });
const openPicker = async () => {
  await openSection("with");
  await userEvent.click(await found(ADD));
  await userEvent.click(await found(PICKER));
  await waitUntil(() => focused(PICKER), "the search, focused");
};

beforeEach(() => fixClock(NOW));
afterEach(() => vi.useRealTimers());

describe("the People sheet, open as the role changes", () => {
  for (const role of ["easy_helper", "viewer"] as const)
    test(`made ${role} and back: the sheet is closed, its provider kept, focus not taken`, async () => {
      const device = await open(`${NEW_EVENT}&provider=${TRAN.id}`);
      await waitUntil(() => chips().length === 1, "the draft's provider");
      await openPicker();
      await userEvent.keyboard("sand");

      await become(device, role);
      await expect.poll(SHEET).toBeNull();
      if (role === "easy_helper") {
        // It hides what had focus: that goes to the notice.
        const ok = await found(() => LOST()?.querySelector("button"));
        await expect.poll(() => document.activeElement === ok).toBe(true);
      }

      await become(device, "caretaker");
      await openSection("with");
      await found(ADD);
      expect(SHEET()).toBeNull();
      expect(focused(ADD)).toBe(false);
      await expect.poll(chips).toEqual([TRAN.row.name]);

      // Opened again it starts empty, and works.
      await openPicker();
      expect(PICKER()?.value).toBe("");
      expect(await device.queued()).toEqual([]);
    });

  for (const kind of ["event", "note"] as const)
    test(`nothing linked on a new ${kind}: the sheet is closed too, and can link`, async () => {
      const device = await open(entryUrl(`new?kind=${kind}`));
      await openPicker();
      await become(device, "viewer");
      await expect.poll(ADD).toBeNull();
      expect(SHEET()).toBeNull();
      await become(device, "caretaker");
      await openSection("with");
      await found(ADD);
      expect(SHEET()).toBeNull();

      await openPicker();
      await userEvent.keyboard("sandra");
      await userEvent.click(
        await found(() =>
          [...document.querySelectorAll<HTMLElement>('[role="option"]')].find(
            (o) => o.firstElementChild?.textContent === LEE.row.name,
          ),
        ),
      );
      await expect.poll(chips).toEqual([LEE.row.name]);
    });

  test("another writer's role: the sheet stays open, with what was typed", async () => {
    const device = await open(NEW_EVENT);
    await openPicker();
    await userEvent.keyboard("sand");
    await become(device, "admin");
    expect(PICKER()?.value).toBe("sand");
    expect(focused(PICKER)).toBe(true);
  });
});

describe("the time chip that opened on arrival", () => {
  test("open as they're made a viewer: the role back, it's closed, and opens when tapped", async () => {
    const device = await open(`${NEW_EVENT}&when=pick`);
    await found(SCHEDULE);
    await become(device, "viewer");
    await expect.poll(SCHEDULE).toBeNull();
    await become(device, "caretaker");
    await found(TIME_CHIP);
    expect(SCHEDULE()).toBeNull();
    await userEvent.click(await found(TIME_CHIP));
    await found(SCHEDULE);
    expect(await device.queued()).toEqual([]);
  });

  test("made an Easy helper, who may still pick the time: it stays open", async () => {
    const device = await open(`${NEW_EVENT}&when=pick`);
    await found(SCHEDULE);
    await become(device, "easy_helper");
    expect(SCHEDULE()).not.toBeNull();
  });
});
