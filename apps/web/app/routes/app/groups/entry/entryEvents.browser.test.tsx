import type { DeviceRoute } from "../../../../../test/device";
import type { GroupRole } from "../../../../../test/fixtures";

import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { renderWithDevice } from "../../../../../test/device";
import { entryEvent, fx, TEST_GROUP } from "../../../../../test/fixtures";
import { fixClock, found, waitUntil } from "../../../../../test/found";
import { getByCss } from "../../../../../test/locators";
import * as editSheet from "../timeline/edit/route";
import * as timeline from "../timeline/route";
import { laTime, NOW } from "../planner/plannerWorld";
import { plain } from "../medications/medicationWorld";
import * as entryRoute from "./route";
import { formatTime } from "~/lib/core/format";
import { applyLanguage } from "~/lib/i18n/language";

// An entry's Events: on a note's page and under a vital's, symptom's or
// dose's edit sheet, the events it belongs to (linked from either side), a
// writer's Link an event and Remove with Undo, picker text that is no unsaved
// change of the sheet's, and an Easy helper's view with no controls. The
// event's own side is eventLinkedEntries.browser.test.tsx's. The clock: Wed
// 2026-11-18, 10:00 AM in Los Angeles. Every name is made up.

const T = "/app/groups/:groupId/timeline";
const ROUTES: DeviceRoute[] = [
  { path: T, module: timeline, children: [{ path: `${T}/:entryId/edit`, module: editSheet }] },
  { path: "/app/groups/:groupId/entries/:entryId", module: entryRoute },
];
const url = (path: string) => `/app/groups/${TEST_GROUP.id}/${path}`;
const id = (n: number) => `8d3f1a20-6b4c-4e8f-a1d7-2c5b9e0f7a${String(n).padStart(2, "0")}`;

const ER = fx.event({ id: id(1), title: "ER visit", occurredAt: laTime(-2, 14), endsAt: laTime(-2, 18) });
const FOLLOW_UP = fx.event({ id: id(2), title: "Cardiology follow-up", occurredAt: laTime(3, 9) });
const LISINOPRIL = fx.medication({ id: id(3), name: "Lisinopril" });
const NURSE = fx.note({ id: id(10), title: "What the triage nurse said", occurredAt: laTime(-2, 17) });
const DOSE = fx.dose({ id: id(11), medicationId: LISINOPRIL.id, occurredAt: laTime(-2, 16) });
const PULSE = fx.vital({ id: id(12), occurredAt: laTime(-2, 15) });
const LUNCH = fx.nutrition({ id: id(13), occurredAt: laTime(-2, 14) });

const world = () => [
  ER,
  FOLLOW_UP,
  LISINOPRIL,
  NURSE,
  DOSE,
  PULSE,
  LUNCH,
  entryEvent(NURSE.id, ER.id),
  entryEvent(DOSE.id, ER.id),
  entryEvent(PULSE.id, ER.id),
];

const open = (path: string, role: GroupRole = "owner") =>
  renderWithDevice({ route: ROUTES, url: url(path), role, fixtures: world() });
const sheet = (entryId: string, role?: GroupRole) => open(`timeline/${entryId}/edit`, role);

const SECTION = () => document.querySelector<HTMLElement>("[data-entry-events]");
const rows = () =>
  [...(SECTION()?.querySelectorAll<HTMLElement>("[data-entry-event]") ?? [])].map(
    (el) => el.dataset.entryEvent,
  );
/** Opens the closed section, and waits for its rows. */
const openEvents = async (count: number) => {
  await userEvent.click(getByCss('[data-region="events"] [data-section-toggle]'));
  await waitUntil(() => rows().length === count, "the events");
};
const eventsOf = async (device: Awaited<ReturnType<typeof open>>, entryId: string) =>
  (
    await device.query<{ event_id: string }>(
      "SELECT event_id FROM timeline_entry_event WHERE entry_id = ? ORDER BY event_id",
      [entryId],
    )
  ).map((r) => r.event_id);

beforeEach(() => fixClock(NOW));
afterEach(() => vi.useRealTimers());

describe("an entry's Events", () => {
  test("a note's page shows the event it was linked to from the event's side, opening its page", async () => {
    await open(`entries/${NURSE.id}`);
    await openEvents(1);
    expect(rows()).toEqual([ER.id]);
    expect(
      SECTION()?.querySelector(`[data-entry-event="${ER.id}"] [data-entry-open]`)?.getAttribute("href"),
    ).toBe(url(`entries/${ER.id}`));
  });

  test("a dose's edit sheet shows it too", async () => {
    await sheet(DOSE.id);
    await openEvents(1);
    expect(rows()).toEqual([ER.id]);
  });

  test("one vital takes a second event from its sheet; Remove and Undo work there", async () => {
    const device = await sheet(PULSE.id);
    await openEvents(1);
    await userEvent.click(getByCss("[data-entry-events-link]"));
    await userEvent.click(getByCss(`[role="option"][data-key="${FOLLOW_UP.id}"]`));
    await expect.poll(() => eventsOf(device, PULSE.id)).toEqual([ER.id, FOLLOW_UP.id].sort());
    await expect.poll(rows).toEqual([ER.id, FOLLOW_UP.id]);

    await userEvent.click(getByCss(`[data-entry-event="${ER.id}"] [data-entry-event-remove]`));
    await expect.poll(rows).toEqual([FOLLOW_UP.id]);
    await userEvent.click(page.getByRole("button", { name: "Undo" }));
    await expect.poll(rows).toEqual([ER.id, FOLLOW_UP.id]);
  });

  test("the picker's events name their contact, the first of several, or their day alone; a removed one isn't named (B-4799)", async () => {
    const [LARK, REED, GONE] = [
      fx.provider({ id: id(20), name: "Mira Lark, MD, Cardiology and Heart Rhythm Clinic" }),
      fx.provider({ id: id(21), name: "Tomas Reed, PT" }),
      fx.provider({ id: id(22), name: "", deletedAt: laTime(-1, 9) }),
    ];
    const events = [1, 2, 3, 4].map((n) =>
      fx.event({ id: id(30 + n), title: `Event ${n}`, occurredAt: laTime(n + 3, 8) }),
    );
    const [one, two, none, removed] = events.map((e) => e.id) as [string, string, string, string];
    await renderWithDevice({
      route: ROUTES,
      url: url(`timeline/${PULSE.id}/edit`),
      role: "owner",
      fixtures: [
        ...world(),
        LARK,
        REED,
        GONE,
        ...events,
        fx.link(one, LARK.id),
        fx.link(two, LARK.id, { createdAt: laTime(-3, 8) }),
        fx.link(two, REED.id, { createdAt: laTime(-3, 9) }),
        fx.link(removed, GONE.id),
        // Beside a live one, a removed one isn't counted either.
        fx.link(one, GONE.id, { createdAt: laTime(-3, 7) }),
      ],
    });
    await openEvents(1);
    await userEvent.click(getByCss("[data-entry-events-link]"));
    const line = (event: string) =>
      plain(document.querySelector(`[role="option"][data-key="${event}"]`)?.children[1]);
    // Each is at one time of day, read in the device's zone.
    const time = formatTime(laTime(4, 8));
    await expect
      .poll(() => line(one))
      .toMatch(new RegExp(`^Mira Lark, MD, Cardiology and Heart Rhythm Clinic · .*, ${time}$`));
    expect(line(two)).toMatch(new RegExp(`^Mira Lark, .* and 1 more · .*, ${time}$`));
    for (const bare of [none, removed]) {
      expect(line(bare)).toMatch(new RegExp(`${time}$`));
      expect(line(bare)).not.toMatch(/·|Event/);
    }

    // In Spanish on a small phone, a long name wraps: neither it nor the day is cut.
    await page.viewport(320, 700);
    await applyLanguage("es");
    await expect.poll(() => line(two)).toMatch(/^Mira Lark, .* y 1 más · /);
    const shown = document.querySelector(`[role="option"][data-key="${two}"]`)!.children[1]!;
    expect(shown.scrollWidth).toBeLessThanOrEqual(shown.clientWidth);
  });

  test("text typed in the sheet's picker is no unsaved change: Close asks nothing", async () => {
    await sheet(PULSE.id);
    await openEvents(1);
    await userEvent.click(getByCss("[data-entry-events-link]"));
    await userEvent.keyboard("cardiology");
    await expect
      .element(page.getByRole("combobox", { name: "Find an event to link" }))
      .toHaveValue("cardiology");
    // Pressed with no focus move (as a screen reader can): a tap would leave the field first, closing the picker.
    (
      await found(() =>
        document.querySelector<HTMLElement>('[data-sheet="panel"] button[aria-label="Close"]'),
      )
    ).click();
    // Asking would keep the sheet open, under "Discard changes?".
    await expect.poll(() => document.querySelector('[data-sheet="panel"]')).toBeNull();
  });

  test("an Easy helper on their own vital sees its events with no controls", async () => {
    await sheet(PULSE.id, "easy_helper");
    await openEvents(1);
    expect(document.querySelector("[data-entry-events-link], [data-entry-event-remove]")).toBeNull();
  });

  test("food and drink has no section", async () => {
    await sheet(LUNCH.id);
    await waitUntil(() => document.querySelector("[data-entry-edit-tags]") !== null, "the sheet's tags");
    expect(SECTION()).toBeNull();
  });
});
