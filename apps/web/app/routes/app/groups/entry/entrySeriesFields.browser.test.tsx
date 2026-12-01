import type { Device } from "../../../../../test/device";
import type { GroupRole } from "../../../../../test/fixtures";

import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { fixClock, found } from "../../../../../test/found";
import { fx, series, TEST_USER } from "../../../../../test/fixtures";
import { renderWithDevice } from "../../../../../test/device";
import { entryUrl, laTime, NOW, PLANNER_ROUTES } from "../planner/plannerWorld";

// Who may change a series visit's title, time and place on its page: writers
// (asked the scope); an Easy helper's own visit shows them as text, as the
// server refuses to take it off its series, with its notes still editable.
// Their single event, detached visit and draft keep the fields. The rule
// itself is entryRules.test.ts's; the clock is the Planner tests'.

const TITLE = () => document.querySelector<HTMLInputElement>('main [data-region="title"] input');
const TITLE_REGION = () => document.querySelector<HTMLElement>('main [data-region="title"]');
const TIME = () => document.querySelector<HTMLElement>('main [data-region="time"]');
const TIME_CHIP = () => TIME()?.querySelector<HTMLButtonElement>("button") ?? null;
const DAY = () => document.querySelector<HTMLElement>('[role=dialog] [data-type="day"]');
const PLACE_REGION = () => document.querySelector<HTMLElement>('main [data-region="place"]');
const PLACE = () => PLACE_REGION()?.querySelector<HTMLInputElement>("input") ?? null;
const EDITOR = () => document.querySelector<HTMLElement>(".ProseMirror");
const SCOPE = () => document.querySelector("dialog[open][data-series-scope]");
const LOST = () => document.querySelector<HTMLElement>("main [data-fields-lost]");
const fields = () => [!!TITLE(), !!TIME_CHIP(), !!PLACE()];
const ALL = [true, true, true];
const NONE = [false, false, false];

const DIALYSIS = series({ title: "Dialysis" });
const onSeries = (day: string) => ({ seriesId: DIALYSIS.id, seriesDay: day });
const event = (days: number, v: Parameters<typeof fx.event>[0] = {}) =>
  fx.event({
    title: "Dialysis",
    occurredAt: laTime(days, 6),
    endsAt: laTime(days, 10),
    place: "Room 2",
    createdBy: TEST_USER.id,
    text: "Bring a blanket",
    ...v,
  });
const VISIT = event(2, onSeries("2026-11-20"));
const PAST = event(-2, onSeries("2026-11-16"));
const DETACHED = event(5, { ...onSeries("2026-11-23"), seriesDetached: 1 });
const SINGLE = event(7);

const ME = fx.member({ userId: TEST_USER.id, role: "easy_helper" });
const me = (role: GroupRole) => ({ ...ME, row: { ...ME.row, role } });
const open = (id: string, role: GroupRole = "easy_helper") =>
  renderWithDevice({
    route: PLANNER_ROUTES,
    url: entryUrl(id),
    role: null,
    fixtures: [me(role), DIALYSIS, VISIT, PAST, DETACHED, SINGLE],
  });
const stored = async (device: Device, id: string) =>
  (
    await device.query<{ title: string; place: string | null; series_detached: number | null }>(
      "SELECT title, place, series_detached FROM timeline_entry WHERE id = ?",
      [id],
    )
  )[0];
/** Another device's change, arriving: this event is a series visit now. */
const repeats = (fixture: typeof SINGLE) => ({
  ...fixture,
  with: [],
  row: { ...fixture.row, series_id: DIALYSIS.id, series_day: "2026-11-25" },
});
const typeIn = async (field: () => HTMLInputElement | null, text: string) => {
  await userEvent.click(await found(field));
  await userEvent.keyboard(text);
};

beforeEach(() => fixClock(NOW));
afterEach(() => vi.useRealTimers());

describe("an Easy helper", () => {
  for (const [name, visit] of [
    ["upcoming", VISIT],
    ["past", PAST],
  ] as const)
    test(`on their ${name} series visit, sees title, time and place as text, and still writes its notes`, async () => {
      const device = await open(visit.id);
      expect(fields()).toEqual(NONE);
      expect(TITLE_REGION()?.textContent).toBe("Dialysis");
      expect(TIME()?.querySelector("time")?.dateTime).toBeTruthy();
      expect(PLACE_REGION()?.textContent).toContain("Room 2");
      expect(LOST()).toBeNull();
      expect(EDITOR()?.getAttribute("contenteditable")).toBe("true");
      await userEvent.click(await found(EDITOR));
      await userEvent.keyboard("More");
      await expect.poll(async () => (await device.queued()).map((op) => op.type)).toContain("note_update");
      expect(SCOPE()).toBeNull();
    });

  for (const [name, entry] of [
    ["single event", SINGLE],
    ["detached visit", DETACHED],
  ] as const)
    test(`changes their ${name}'s title and place, with no scope question`, async () => {
      const device = await open(entry.id);
      expect(fields()).toEqual(ALL);
      await typeIn(TITLE, " again{Enter}");
      await expect.poll(async () => (await stored(device, entry.id))?.title).toBe("Dialysis again");
      await typeIn(PLACE, "0{Enter}");
      await expect.poll(async () => (await stored(device, entry.id))?.place).toBe("Room 20");
      expect(SCOPE()).toBeNull();
    });

  test("keeps the fields on a draft, and on the event it's saved as", async () => {
    const device = await open("new?kind=event");
    expect(fields()).toEqual(ALL);
    await typeIn(TITLE, "Haircut{Enter}");
    await expect.poll(() => device.location()).toMatch(/\/entries\/[0-9a-f-]{36}$/);
    await device.settle();
    expect(fields()).toEqual(ALL);
    expect(LOST()).toBeNull();
  });
});

test("a writer's series visit keeps the fields, and asks the scope", async () => {
  await open(VISIT.id, "caretaker");
  expect(fields()).toEqual(ALL);
  await typeIn(TITLE, " again{Enter}");
  await found(SCOPE);
});

describe("changed while the page is open", () => {
  test("their event joins a series mid-title: text now, nothing written, and the page says so", async () => {
    const device = await open(SINGLE.id);
    await typeIn(TITLE, " again");
    await device.sync(repeats(SINGLE));
    await device.settle();
    expect(fields()).toEqual(NONE);
    expect(TITLE_REGION()?.textContent).toBe("Dialysis");
    // Focus went with the field: it's on the notice's action, which puts the notice away.
    const ok = await found(() => LOST()?.querySelector<HTMLButtonElement>("button"));
    await expect.poll(() => document.activeElement === ok).toBe(true);
    expect(await device.queued()).toEqual([]);
    await userEvent.click(ok);
    await expect.poll(LOST).toBeNull();
  });

  test("mid-place and with the time open, neither is written either", async () => {
    const device = await open(SINGLE.id);
    await typeIn(PLACE, "0");
    await device.sync(repeats(SINGLE));
    await device.settle();
    expect(fields()).toEqual(NONE);
    expect(PLACE_REGION()?.textContent).toContain("Room 2");
    await found(LOST);

    // Detached by a writer: the fields are theirs again, and the notice goes.
    const detached = repeats(SINGLE);
    await device.sync({ ...detached, row: { ...detached.row, series_detached: 1 } });
    await device.settle();
    expect(fields()).toEqual(ALL);
    expect(LOST()).toBeNull();
    expect(PLACE()?.value).toBe("Room 2");

    await userEvent.click(await found(TIME_CHIP));
    (await found(DAY)).focus();
    await userEvent.keyboard("{ArrowUp}");
    await device.sync(repeats(SINGLE));
    await device.settle();
    await expect.poll(DAY).toBeNull();
    expect(fields()).toEqual(NONE);
    await found(LOST);
    expect(await device.queued()).toEqual([]);
  });

  test("typing in the notes as the event joins a series keeps the cursor there", async () => {
    const device = await open(SINGLE.id);
    await userEvent.click(await found(EDITOR));
    await device.sync(repeats(SINGLE));
    await device.settle();
    await found(LOST);
    expect(fields()).toEqual(NONE);
    expect(document.activeElement === EDITOR()).toBe(true);
  });

  test("a caretaker asked the scope becomes an Easy helper: the question and the change go, and the page says so", async () => {
    const device = await open(VISIT.id, "caretaker");
    await typeIn(TITLE, " again{Enter}");
    await found(SCOPE);
    await device.sync(me("easy_helper"));
    await device.settle();
    await expect.poll(SCOPE).toBeNull();
    expect(fields()).toEqual(NONE);
    await found(LOST);
    expect(await device.queued()).toEqual([]);

    // And back: the fields return with what's stored, and nothing is asked.
    await device.sync(me("caretaker"));
    await device.settle();
    expect(fields()).toEqual(ALL);
    expect(TITLE()?.value).toBe("Dialysis");
    expect(SCOPE()).toBeNull();
    expect(LOST()).toBeNull();
  });

  test("deleted elsewhere, a page says only that", async () => {
    const device = await open(VISIT.id, "caretaker");
    await device.unsync([VISIT]);
    await device.settle();
    expect(LOST()).toBeNull();
  });
});
