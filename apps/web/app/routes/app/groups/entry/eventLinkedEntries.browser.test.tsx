import type { DeviceRoute } from "../../../../../test/device";
import type { GroupRole } from "../../../../../test/fixtures";

import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { renderWithDevice } from "../../../../../test/device";
import { getByCss } from "../../../../../test/locators";
import { entryEvent, fx, TEST_GROUP } from "../../../../../test/fixtures";
import { fixClock, waitUntil } from "../../../../../test/found";
import { appUrls } from "~/lib/app-shell/appUrls";
import { laTime, NOW } from "../planner/plannerWorld";
import * as entryRoute from "./route";

// An event's Linked entries on its page: the rows oldest first, each opening
// where the timeline opens it; writers' picker (closest in time first, only
// what can be linked, a search for an older one, several picks in a row) and
// Remove with Undo; a viewer's rows with no controls, and no section when
// nothing is linked. The pickers' queries are entryEvents.sync's. The clock:
// Wed 2026-11-18, 10:00 AM in Los Angeles. Every name is made up.

const G = "/app/groups/:groupId";
const ROUTES: DeviceRoute[] = [{ path: `${G}/entries/:entryId`, module: entryRoute }];
const url = (path: string) => `/app/groups/${TEST_GROUP.id}/${path}`;
const id = (n: number) => `5c2e8f10-4a7b-4d9e-b3c6-1f0a2e4d6b${String(n).padStart(2, "0")}`;

const ER = fx.event({ id: id(1), title: "ER visit", occurredAt: laTime(-2, 14), endsAt: laTime(-2, 18) });
const QUIET = fx.event({ id: id(2), title: "Eye exam", occurredAt: laTime(5, 9) });
const LISINOPRIL = fx.medication({ id: id(3), name: "Lisinopril" });

// Linked to the ER visit, out of time order.
const LABS = fx.labResults({ id: id(10), title: "Basic metabolic panel", occurredAt: laTime(-2, 18) });
const DIZZY = fx.symptom({ id: id(11), name: "Dizzy spell", occurredAt: laTime(-2, 13) });
const PRESSURE = fx.vital({
  id: id(12),
  occurredAt: laTime(-2, 15),
  readings: [{ type: "bloodPressure", systolic: 151, diastolic: 94 }],
  body: "Taken lying down",
});
const DOSE = fx.dose({ id: id(13), medicationId: LISINOPRIL.id, occurredAt: laTime(-2, 16) });
const NURSE = fx.note({ id: id(14), title: "What the triage nurse said", occurredAt: laTime(-2, 17) });
const LINKED = [DIZZY, PRESSURE, DOSE, NURSE, LABS];

// Not linked: the closest, food and drink and another event at the visit's
// own time (never offered), 20 pulses a day apart, and an older note.
const PULSE = fx.vital({ id: id(20), occurredAt: laTime(-2, 12) });
const LUNCH = fx.nutrition({ id: id(21), occurredAt: laTime(-2, 14) });
const CALL = fx.event({ id: id(22), title: "Call the insurer", occurredAt: laTime(-2, 14) });
const DAILY = Array.from({ length: 20 }, (_, i) =>
  fx.vital({ id: id(30 + i), occurredAt: laTime(-3 - i, 9) }),
);
const INTAKE = fx.note({ id: id(60), title: "Hospice intake questions", occurredAt: laTime(-60, 9) });

const world = () => [
  ER,
  QUIET,
  LISINOPRIL,
  ...LINKED,
  ...LINKED.map((entry) => entryEvent(entry.id, ER.id)),
  PULSE,
  LUNCH,
  CALL,
  ...DAILY,
  INTAKE,
];

const open = (eventId: string, role: GroupRole = "owner") =>
  renderWithDevice({ route: ROUTES, url: url(`entries/${eventId}`), role, fixtures: world(), search: true });

const SECTION = () => document.querySelector<HTMLElement>("[data-event-entries]");
const rows = () =>
  [...(SECTION()?.querySelectorAll<HTMLElement>("[data-event-entry]") ?? [])].map(
    (el) => el.dataset.eventEntry,
  );
const opens = (entryId: string) =>
  SECTION()?.querySelector(`[data-event-entry="${entryId}"] [data-entry-open]`)?.getAttribute("href");
/** The choices' entry ids, in order (React Aria puts each option's key on it). */
const offered = () =>
  [...document.querySelectorAll<HTMLElement>('[role="option"]')].map((o) => o.dataset.key);
const choose = (entryId: string) => userEvent.click(getByCss(`[role="option"][data-key="${entryId}"]`));
const linkedTo = async (device: Awaited<ReturnType<typeof open>>) =>
  (
    await device.query<{ entry_id: string }>(
      "SELECT entry_id FROM timeline_entry_event WHERE event_id = ? ORDER BY entry_id",
      [ER.id],
    )
  ).map((r) => r.entry_id);

beforeEach(() => fixClock(NOW));
afterEach(() => vi.useRealTimers());

describe("an event's Linked entries", () => {
  test("lists a symptom, vital, dose, note and lab results oldest first, each opening where the timeline opens it", async () => {
    await open(ER.id);
    await waitUntil(() => rows().length === LINKED.length, "the linked entries");
    expect(rows()).toEqual([DIZZY.id, PRESSURE.id, DOSE.id, NURSE.id, LABS.id]);
    // A vital, symptom or dose opens its edit sheet over the timeline; a note or lab results its page.
    expect(opens(PRESSURE.id)).toBe(appUrls.editSheet(TEST_GROUP.id, PRESSURE.id, { search: "" }));
    expect(opens(DOSE.id)).toBe(appUrls.editSheet(TEST_GROUP.id, DOSE.id, { search: "" }));
    expect(opens(NURSE.id)).toBe(appUrls.entry(TEST_GROUP.id, NURSE.id));
    expect(opens(LABS.id)).toBe(appUrls.entry(TEST_GROUP.id, LABS.id));
    // A vital keeps its stored note, as on the timeline.
    expect(SECTION()?.querySelector(`[data-event-entry="${PRESSURE.id}"]`)?.textContent).toContain(
      "Taken lying down",
    );
    // The dose names its medication.
    expect(SECTION()?.querySelector(`[data-event-entry="${DOSE.id}"]`)?.textContent).toContain("Lisinopril");
  });

  test("the picker offers the closest first and only what can be linked, finds an older one, and takes picks in a row", async () => {
    const device = await open(ER.id);
    await waitUntil(() => rows().length === LINKED.length, "the linked entries");
    await userEvent.click(page.getByRole("button", { name: "Link an entry" }));
    await waitUntil(() => offered().length > 0, "the choices");
    // The closest, the pulse two hours before, then the pulses a day apart, nearest first: 20 in all.
    // Never food and drink, an event, or what's linked already; the older note is past the first 20.
    expect(offered()).toEqual([PULSE.id, ...DAILY.slice(0, 19).map((v) => v.id)]);

    // These differ in kind, so each says its own.
    expect(document.querySelector('[role="option"]')?.children[1]?.textContent).toMatch(/^Vitals · /);

    // Two picks in a row, the list open throughout.
    await choose(PULSE.id);
    await expect.poll(() => linkedTo(device)).toContain(PULSE.id);
    await expect.poll(() => offered()[0]).toBe(DAILY[0]!.id);
    await choose(DAILY[0]!.id);
    await expect.poll(() => linkedTo(device)).toContain(DAILY[0]!.id);

    // Typing finds the older note.
    await userEvent.keyboard("hospice");
    await expect.poll(offered).toEqual([INTAKE.id]);
    await choose(INTAKE.id);
    await expect.poll(() => linkedTo(device)).toContain(INTAKE.id);
    // Lunch was never offered, so never linked.
    expect(await linkedTo(device)).not.toContain(LUNCH.id);
    await waitUntil(() => rows().length === LINKED.length + 3, "the new rows");
    expect(rows()[0]).toBe(INTAKE.id);
  });

  test("on a first sync, the picker says what a dose was without calling its medication Medication, then names it", async () => {
    const loose = fx.dose({ id: id(23), medicationId: LISINOPRIL.id, occurredAt: laTime(-2, 13) });
    const device = await renderWithDevice({
      route: ROUTES,
      url: url(`entries/${ER.id}`),
      role: "owner",
      firstSyncDone: false,
      fixtures: [ER, loose],
    });
    await userEvent.click(page.getByRole("button", { name: "Link an entry" }));
    const label = () =>
      document.querySelector(`[role="option"][data-key="${loose.id}"]`)?.firstElementChild?.textContent;
    await expect.poll(label).toMatch(/^Given/);
    await device.sync(LISINOPRIL);
    await expect.poll(label).toMatch(/^Lisinopril.*: Given/);
  });

  test("Remove takes the row off and leaves the entry; Undo brings it back", async () => {
    const device = await open(ER.id);
    await waitUntil(() => rows().length === LINKED.length, "the linked entries");
    await userEvent.click(getByCss(`[data-event-entry="${PRESSURE.id}"] [data-event-entry-remove]`));
    await expect.poll(rows).not.toContain(PRESSURE.id);
    const [entry] = await device.query<{ deleted_at: string | null }>(
      "SELECT deleted_at FROM timeline_entry WHERE id = ?",
      [PRESSURE.id],
    );
    expect(entry?.deleted_at).toBeNull();
    await userEvent.click(page.getByRole("button", { name: "Undo" }));
    await expect.poll(rows).toEqual([DIZZY.id, PRESSURE.id, DOSE.id, NURSE.id, LABS.id]);
  });

  test("a viewer sees the rows with no Link or Remove, and no section where nothing is linked", async () => {
    await open(ER.id, "viewer");
    await waitUntil(() => rows().length === LINKED.length, "the linked entries");
    expect(SECTION()?.querySelector("[data-event-entries-link], [data-event-entry-remove]")).toBeNull();
  });

  test("a viewer gets no section on an event with nothing linked", async () => {
    await open(QUIET.id, "viewer");
    await expect.element(page.getByRole("heading", { name: "Eye exam" }).first()).toBeInTheDocument();
    expect(SECTION()).toBeNull();
  });
});
