import type { Device } from "../../../../../test/device";
import type { Fixtures } from "../../../../../test/fixtures";

import { ENTRY_PLACE_FILL_METADATA } from "@caretook/data/domain";
import { entries } from "@caretook/data/i18n";
import { DrizzleQueryError } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, onTestFinished, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { clearToasts } from "~/components/ui";
import { renderWithDevice } from "../../../../../test/device";
import { fx, series, TEST_USER } from "../../../../../test/fixtures";
import { fixClock, found } from "../../../../../test/found";
import { entryUrl, laTime, NOW, PLANNER_ROUTES } from "../planner/plannerWorld";
import { option, PICKER, SECOND_GROUP, secondGroup, suggestion } from "../providers/providerWorld";
import { addLink, openSection } from "./entrySectionsWorld";

// Putting a provider on an event fills its empty place with their office, from
// the providers sheet and from the one-tap suggestions; never over a place,
// on a note or on a visit still on its series. What each provider gives is
// entryPlace.test.ts's, the write itself fillPlace.sync.browser.test.tsx's.
// Every name and address is made up.

const CLINIC = fx.provider({
  type: "practice",
  name: "Maplewood Family Clinic",
  address: "12 Birch Lane\nSpringfield",
});
const CLINIC_PLACE = "Maplewood Family Clinic, 12 Birch Lane, Springfield";
const LEE = fx.provider({ name: "Dr. Sandra Lee", practiceId: CLINIC.id, address: "9 Oak Ave" });
const THEIRS = fx.provider({
  groupId: SECOND_GROUP.id,
  type: "pharmacy",
  name: "Birchline Pharmacy",
  address: "5 Main St",
});

const DIALYSIS = series({ title: "Dialysis" });
// With a document (`text`), so the page has nothing of its own to save before a link.
const EMPTY = fx.event({ title: "Knee check", occurredAt: laTime(2, 9), text: "" });
const PLACED = fx.event({ title: "Knee check", occurredAt: laTime(2, 9), place: "Room 4B" });
const NOTE = fx.note({ text: "Slept through", occurredAt: laTime(-1, 9) });
const VISIT = fx.event({
  title: "Dialysis",
  occurredAt: laTime(2, 6),
  seriesId: DIALYSIS.id,
  seriesDay: "2026-11-20",
});
const DETACHED = fx.event({
  title: "Dialysis",
  occurredAt: laTime(5, 6),
  seriesId: DIALYSIS.id,
  seriesDay: "2026-11-23",
  seriesDetached: 1,
});

const open = (id: string, ...more: Fixtures[]) =>
  renderWithDevice({
    route: PLANNER_ROUTES,
    url: entryUrl(id),
    fixtures: [CLINIC, LEE, DIALYSIS, EMPTY, PLACED, NOTE, VISIT, DETACHED, more],
  });

const pick = async (typed: string, name: string) => {
  await userEvent.click(await addLink());
  await userEvent.click(page.getByRole("menuitem", { name: entries.text.menu.manageProviders, exact: true }));
  await userEvent.fill(await found(PICKER), typed);
  await userEvent.click(await found(() => option(name)));
};
const links = async (device: Device) =>
  (await device.queued()).filter((op) => op.type === "timeline_entry_provider").length;
/** The queued changes of an entry: each one's fields set, and its flag. */
const entryWrites = async (device: Device) =>
  (await device.queued())
    .filter((op) => op.type === "timeline_entry")
    .map((op) => [op.op, op.data?.place ?? null, op.metadata ?? null]);
const fillOf = (place: string) => [["PATCH", place, ENTRY_PLACE_FILL_METADATA]];
const SCOPE = () => document.querySelector("dialog[open][data-series-scope]");
const PLACE = () => document.querySelector<HTMLInputElement>('main [data-region="place"] input');

beforeEach(() => {
  clearToasts();
  fixClock(NOW);
});
afterEach(() => vi.useRealTimers());

describe("a fill that can't be written leaves the provider linked, and is logged without the place", () => {
  /** Runs `first` just before the fill's write (its transaction; a link has none), and keeps the log. */
  const beforeFill = (device: Device, first: () => Promise<void>) => {
    const { drizzle } = device.db;
    const transaction = drizzle.transaction.bind(drizzle);
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const write = vi.spyOn(drizzle, "transaction").mockImplementationOnce(async (run, config) => {
      await first();
      return transaction(run, config);
    });
    onTestFinished(() => {
      log.mockRestore();
      write.mockRestore();
    });
    return log;
  };

  test("refused: the role was lost after the link", async () => {
    const me = fx.member({ userId: TEST_USER.id, role: "caretaker" });
    const device = await renderWithDevice({
      route: PLANNER_ROUTES,
      url: entryUrl(EMPTY.id),
      role: null,
      fixtures: [me, CLINIC, EMPTY],
    });
    const log = beforeFill(device, () => device.sync({ ...me, row: { ...me.row, role: "viewer" } }));
    await pick("maple", "Maplewood Family Clinic");
    await expect.poll(() => log.mock.calls.length).toBe(1);
    expect(log).toHaveBeenCalledWith(expect.stringContaining(EMPTY.id), expect.any(String));
    expect(JSON.stringify(log.mock.calls)).not.toMatch(/Maplewood|Birch/);
    expect(await links(device)).toBe(1);
    expect(await entryWrites(device)).toEqual([]);
  });

  test("failed: the cause is logged, not the query's values", async () => {
    const device = await open(EMPTY.id);
    const cause = new Error("disk I/O error");
    const log = beforeFill(device, () =>
      Promise.reject(new DrizzleQueryError("UPDATE timeline_entry", [CLINIC_PLACE], cause)),
    );
    await pick("maple", "Maplewood Family Clinic");
    await expect.poll(() => log.mock.calls.length).toBe(1);
    expect(log).toHaveBeenCalledWith(expect.stringContaining(EMPTY.id), cause);
    expect(await links(device)).toBe(1);
    expect(await entryWrites(device)).toEqual([]);
  });
});

test("a practice fills an empty place with its name and address, as one flagged fill", async () => {
  const device = await open(EMPTY.id);
  await pick("maple", "Maplewood Family Clinic");
  await expect.poll(() => entryWrites(device)).toEqual(fillOf(CLINIC_PLACE));
  await expect.poll(() => PLACE()?.value).toBe(CLINIC_PLACE);
});

test("a clinician fills it with their practice's", async () => {
  const device = await open(EMPTY.id);
  await pick("lee", "Dr. Sandra Lee");
  await expect.poll(() => entryWrites(device)).toEqual(fillOf(CLINIC_PLACE));
});

test("one copied from another group fills it", async () => {
  const device = await open(EMPTY.id, secondGroup(), THEIRS);
  await pick("birch", "Birchline Pharmacy");
  await expect.poll(() => entryWrites(device)).toEqual(fillOf("Birchline Pharmacy, 5 Main St"));
});

test("an address longer than a place holds still fills it, cut short", async () => {
  const LONG = fx.provider({ type: "practice", name: "Juniper Clinic", address: "1 Long Road ".repeat(30) });
  const device = await open(EMPTY.id, LONG);
  await pick("juniper", "Juniper Clinic");
  await expect.poll(async () => (await entryWrites(device)).length).toBe(1);
  expect((await entryWrites(device))[0]?.[1]).toMatch(/^Juniper Clinic, 1 Long Road/);
});

test("a one-tap suggestion fills it", async () => {
  const before = fx.event({ title: "Knee check", occurredAt: laTime(-9, 9) });
  const device = await open(EMPTY.id, before, fx.link(before.id, CLINIC.id));
  await openSection("with");
  await userEvent.click(await found(() => suggestion("Maplewood Family Clinic")));
  await expect.poll(() => entryWrites(device)).toEqual(fillOf(CLINIC_PLACE));
});

test("a draft is saved by the pick, then filled", async () => {
  const device = await open("new?kind=event");
  await pick("maple", "Maplewood Family Clinic");
  await expect.poll(() => entryWrites(device)).toEqual([["PUT", null, null], ...fillOf(CLINIC_PLACE)]);
});

test("a visit taken off its series is filled as any event", async () => {
  const device = await open(DETACHED.id);
  await pick("maple", "Maplewood Family Clinic");
  await expect.poll(() => entryWrites(device)).toEqual(fillOf(CLINIC_PLACE));
});

for (const { what, id } of [
  { what: "an event with a place", id: PLACED.id },
  { what: "a note", id: NOTE.id },
  { what: "a visit on its series", id: VISIT.id },
])
  test(`${what}: the practice is linked, and the entry isn't written or asked about`, async () => {
    const device = await open(id);
    await pick("maple", "Maplewood Family Clinic");
    await expect.poll(() => links(device)).toBe(1);
    // The fill would come right after the link: give it the time the others take.
    await device.settle();
    await device.settle();
    expect(await entryWrites(device)).toEqual([]);
    expect(SCOPE()).toBeNull();
  });
