import type { Device } from "../../../../../test/device";
import type { GroupRole } from "../../../../../test/fixtures";

import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { applyLanguage } from "~/lib/i18n/language";
import { fixClock, found } from "../../../../../test/found";
import { fx, TEST_USER } from "../../../../../test/fixtures";
import { renderWithDevice } from "../../../../../test/device";
import { entryUrl, NOW, PLANNER_ROUTES } from "../planner/plannerWorld";

// A repeat picked on an event draft, when the one writing it can't set one up
// any more: the page says the event won't repeat, and it saves as the single
// event their role may add, with what they typed. The role back before the
// save, the repeat is back too, shown on its button. The clock is the Planner tests'.

const TITLE = () => document.querySelector<HTMLTextAreaElement>('main [data-region="title"] textarea');
const PLACE = () => document.querySelector<HTMLTextAreaElement>('main [data-region="place"] textarea');
const EDITOR = () => document.querySelector<HTMLElement>(".ProseMirror");
const REPEAT = () => document.querySelector<HTMLButtonElement>("main [data-repeat-button]");
const REPEAT_TEXT = () => document.querySelector<HTMLElement>("main header [data-repeat-text]");
const PRESET = () => document.querySelector<HTMLSelectElement>('[data-repeat-field] select[name="repeat"]');
const LOST = () => document.querySelector<HTMLElement>("main [data-repeat-lost]");
const ERROR = () => document.querySelector<HTMLElement>('main p[role="alert"]:not(:empty)');
/** `Intl` puts a narrow no-break space before AM and PM; read it as a plain one. */
const label = () =>
  REPEAT()
    ?.getAttribute("aria-label")
    ?.replace(/[\u00a0\u202f]/g, " ") ?? null;
const ON_ENTRY = /\/entries\/[0-9a-f-]{36}$/;
const WEEKLY = "Repeat: Every Wed at 10:00 AM";

const ME = fx.member({ userId: TEST_USER.id, role: "caretaker" });
const me = (role: GroupRole) => ({ ...ME, row: { ...ME.row, role } });
const become = async (device: Device, role: GroupRole) => {
  await device.sync(me(role));
  await device.settle();
};

const pickWeekly = async () => {
  await userEvent.click(await found(REPEAT));
  await userEvent.selectOptions(await found(PRESET), "weekly");
  const done = () =>
    [...document.querySelectorAll<HTMLButtonElement>("[role=dialog] button")].find(
      (b) => b.textContent?.trim() === "Done",
    );
  await userEvent.click(await found(done));
  await expect.poll(label).toBe(WEEKLY);
};

/** A caretaker's new event with a weekly repeat picked and nothing saved. */
const openDraft = async () => {
  const device = await renderWithDevice({
    route: PLANNER_ROUTES,
    url: entryUrl("new?kind=event"),
    role: null,
    fixtures: [me("caretaker")],
  });
  await pickWeekly();
  return device;
};

const typeIn = async (field: () => HTMLElement | null, text: string) => {
  await userEvent.click(await found(field));
  await userEvent.keyboard(text);
};
const events = (device: Device) =>
  device.query<{ title: string; place: string | null; series_id: string | null }>(
    "SELECT title, place, series_id FROM timeline_entry WHERE kind = 'event'",
  );
const seriesCount = async (device: Device) =>
  (await device.query("SELECT id FROM appointment_series")).length;
const savedAsOne = async (device: Device, event: { title: string; place?: string | null }) => {
  await expect.poll(() => device.location()).toMatch(ON_ENTRY);
  await device.settle();
  expect(await events(device)).toEqual([{ place: null, ...event, series_id: null }]);
  expect(await seriesCount(device)).toBe(0);
  expect(REPEAT_TEXT()).toBeNull();
  expect(ERROR()).toBeNull();
};

beforeEach(() => fixClock(NOW));
afterEach(() => vi.useRealTimers());

describe("made an Easy helper with a repeat picked", () => {
  test("the page says it won't repeat, and the title being typed saves a single event", async () => {
    const device = await openDraft();
    await typeIn(TITLE, "Hair");
    await become(device, "easy_helper");
    await found(LOST);
    expect(REPEAT()).toBeNull();
    expect(TITLE()?.value).toBe("Hair");
    expect(document.activeElement === TITLE()).toBe(true);
    expect(await device.queued()).toEqual([]);

    await userEvent.keyboard("cut{Enter}");
    await savedAsOne(device, { title: "Haircut" });

    // It still says so, until it's put away.
    await userEvent.click(await found(() => LOST()?.querySelector("button")));
    await expect.poll(LOST).toBeNull();
  });

  test("focus on the Repeat button goes to the notice; put away before the save, it stays away", async () => {
    const device = await openDraft();
    (await found(REPEAT)).focus();
    await become(device, "easy_helper");
    const ok = await found(() => LOST()?.querySelector("button"));
    await expect.poll(() => document.activeElement === ok).toBe(true);
    await userEvent.click(ok);
    await expect.poll(LOST).toBeNull();
    await typeIn(TITLE, "Haircut{Enter}");
    await savedAsOne(device, { title: "Haircut" });
    expect(LOST()).toBeNull();
  });

  test("text typed after saves a single event, its text kept", async () => {
    const device = await openDraft();
    await become(device, "easy_helper");
    await typeIn(EDITOR, "Bring a blanket");
    await savedAsOne(device, { title: "Event" });
    expect(EDITOR()?.textContent).toContain("Bring a blanket");
    await expect.poll(async () => (await device.queued()).map((op) => op.type)).toContain("note_update");
  });

  test("a place typed after saves a single event", async () => {
    const device = await openDraft();
    await become(device, "easy_helper");
    await typeIn(PLACE, "Room 2{Enter}");
    await savedAsOne(device, { title: "Event", place: "Room 2" });
  });

  test("the role back after the save: one event, whose Repeat says it doesn't", async () => {
    const device = await openDraft();
    await become(device, "easy_helper");
    await typeIn(TITLE, "Haircut{Enter}");
    await savedAsOne(device, { title: "Haircut" });
    await become(device, "caretaker");
    await expect.poll(label).toBe("Repeat: Doesn't repeat");
    expect(LOST()).toBeNull();
    expect(await seriesCount(device)).toBe(0);
  });

  test("the role back before the save: the repeat is as they picked it, and saves as a series", async () => {
    const device = await openDraft();
    await become(device, "easy_helper");
    await found(LOST);
    await become(device, "caretaker");
    await expect.poll(LOST).toBeNull();
    expect(label()).toBe(WEEKLY);
    await typeIn(TITLE, "Haircut{Enter}");
    await expect.poll(() => seriesCount(device)).toBe(1);
    expect((await events(device)).length).toBeGreaterThan(1);
    expect((await events(device)).every((e) => e.series_id)).toBe(true);
    expect(LOST()).toBeNull();
  });

  test("the notice reads in Spanish", async () => {
    const device = await openDraft();
    await applyLanguage("es");
    await become(device, "easy_helper");
    const lost = await found(LOST);
    expect(lost.textContent).toContain("no se repetirá");
    expect(lost.querySelector("button")?.textContent).toBe("Aceptar");
  });
});

test("the repeat sheet open as the role changes: it closes, and the role back doesn't open it", async () => {
  const device = await renderWithDevice({
    route: PLANNER_ROUTES,
    url: entryUrl("new?kind=event"),
    role: null,
    fixtures: [me("caretaker")],
  });
  await userEvent.click(await found(REPEAT));
  await found(PRESET);
  await become(device, "easy_helper");
  await expect.poll(PRESET).toBeNull();
  // Nothing was picked: nothing to say.
  expect(LOST()).toBeNull();
  await become(device, "caretaker");
  await found(REPEAT);
  expect(PRESET()).toBeNull();
  expect(label()).toBe("Repeat: Doesn't repeat");
});

test("made a viewer, they have nothing to save: nothing is said of a repeat", async () => {
  const device = await openDraft();
  await become(device, "viewer");
  expect(LOST()).toBeNull();
  expect(await device.queued()).toEqual([]);
});

test("a caretaker's draft saves as a series, and nothing is said", async () => {
  const device = await openDraft();
  expect(LOST()).toBeNull();
  await typeIn(TITLE, "Haircut{Enter}");
  await expect.poll(() => seriesCount(device)).toBe(1);
  expect(LOST()).toBeNull();
});
