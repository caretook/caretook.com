import type { Device } from "../../../../../test/device";
import type { Fixtures } from "../../../../../test/fixtures";

import { ENTRY_PLACE_FILL_METADATA } from "@caretook/data/domain";
import { entries } from "@caretook/data/i18n";
import { afterEach, beforeEach, describe, expect, onTestFinished, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { clearToasts } from "~/components/ui";
import { renderWithDevice } from "../../../../../test/device";
import { fx, providerPlace, series, tag, TEST_USER } from "../../../../../test/fixtures";
import { getByCss, offered } from "../../../../../test/locators";
import { fixClock, found } from "../../../../../test/found";
import { entryUrl, laTime, NOW, PLANNER_ROUTES } from "../planner/plannerWorld";
import { option, PICKER, SECOND_GROUP, secondGroup, suggestion } from "../providers/providerWorld";
import { addLink, openSection, sectionToggle } from "./entrySectionsWorld";

// Putting a provider on an event fills its empty place with their office, from
// the providers sheet and from the one-tap suggestions; never on a note or on a visit still on its series. What each provider gives is
// entryPlace.test.ts's, the write itself fillPlace.sync.browser.test.tsx's.
// Every name and address is made up.

const CLINIC = fx.provider({
  type: "practice",
  name: "Maplewood Family Clinic",
  address: "12 Birch Lane\nSpringfield",
});
const CLINIC_PLACE = "Maplewood Family Clinic, 12 Birch Lane, Springfield";
const LEE = fx.provider({ name: "Dr. Sandra Lee", placeIds: [CLINIC.id], address: "9 Oak Ave" });
const THEIRS = fx.provider({
  groupId: SECOND_GROUP.id,
  type: "pharmacy",
  name: "Birchline Pharmacy",
  address: "5 Main St",
});

const DIALYSIS = series({ title: "Dialysis" });
// With a document (`text`), so the page has nothing of its own to save before a link.
const EMPTY = fx.event({ title: "Knee check", occurredAt: laTime(2, 9), text: "" });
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
    fixtures: [CLINIC, LEE, DIALYSIS, EMPTY, NOTE, VISIT, DETACHED, more],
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
// Filled by selector, not as an element: `userEvent` names an element by its placeholder, and a draft's
// fields change theirs when its save, which a place typed first may start, lands.
const TITLE_FIELD = 'main [data-region="title"] textarea';
const PLACE_FIELD = 'main [data-region="place"] textarea';
const PLACE = () => document.querySelector<HTMLTextAreaElement>(PLACE_FIELD);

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

  test("failed: the error is logged as it is", async () => {
    const device = await open(EMPTY.id);
    const error = new Error("disk I/O error");
    const log = beforeFill(device, () => Promise.reject(error));
    await pick("maple", "Maplewood Family Clinic");
    await expect.poll(() => log.mock.calls.length).toBe(1);
    expect(log).toHaveBeenCalledWith(expect.stringContaining(EMPTY.id), error);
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

describe("a new event opened with a provider", () => {
  const draft = () =>
    renderWithDevice({
      route: PLANNER_ROUTES,
      url: `${entryUrl("new?kind=event")}&provider=${CLINIC.id}`,
      fixtures: [CLINIC],
    });
  const title = async () => {
    await userEvent.fill(getByCss(TITLE_FIELD), "Knee check");
    await userEvent.keyboard("{Tab}");
  };
  const typePlace = async (place: string) => {
    await openSection("place");
    await userEvent.fill(getByCss(PLACE_FIELD), place);
    await userEvent.keyboard("{Tab}");
  };
  const repeatWeekly = async () => {
    await userEvent.click(
      await found(() => document.querySelector<HTMLElement>("main [data-repeat-button]")),
    );
    const select = await found(() =>
      document.querySelector<HTMLSelectElement>('[data-repeat-field] select[name="repeat"]'),
    );
    await userEvent.selectOptions(select, "weekly");
    await userEvent.click(page.getByRole("button", { name: "Done", exact: true }));
    await expect.poll(() => document.querySelector("[data-repeat-field]")).toBeNull();
  };
  const placeIn = (device: Device, table: string) =>
    device.query<{ place: string | null }>(`SELECT DISTINCT place FROM ${table}`, []);

  test("is saved at their office", async () => {
    const device = await draft();
    await title();
    await expect.poll(() => placeIn(device, "timeline_entry")).toEqual([{ place: CLINIC_PLACE }]);
  });

  test("keeps the place it was given", async () => {
    const device = await draft();
    await typePlace("Annex B");
    await title();
    await expect.poll(() => links(device)).toBe(1);
    await device.settle();
    expect(await placeIn(device, "timeline_entry")).toEqual([{ place: "Annex B" }]);
  });

  test("and repeated has its series and every visit at their office", async () => {
    const device = await draft();
    await repeatWeekly();
    await title();
    await expect.poll(() => placeIn(device, "appointment_series")).toEqual([{ place: CLINIC_PLACE }]);
    expect(await placeIn(device, "timeline_entry")).toEqual([{ place: CLINIC_PLACE }]);
  });

  test("and repeated with a place keeps that place", async () => {
    const device = await draft();
    await typePlace("Annex B");
    await repeatWeekly();
    await title();
    await expect.poll(() => placeIn(device, "appointment_series")).toEqual([{ place: "Annex B" }]);
  });
});

test("a new event opened with a provider and tagged before its first save gets the tag and their office", async () => {
  const device = await renderWithDevice({
    route: PLANNER_ROUTES,
    url: `${entryUrl("new?kind=event")}&provider=${CLINIC.id}`,
    fixtures: [CLINIC, tag("Knee")],
  });
  await userEvent.click(page.getByCss('[data-region="tags"]').getByRole("button", { name: "Add tag" }));
  await userEvent.click(page.getByRole("checkbox", { name: "Knee" }));
  await userEvent.click(page.getByRole("button", { name: "Done", exact: true }));
  await userEvent.fill(getByCss(TITLE_FIELD), "Knee check");
  await userEvent.keyboard("{Tab}");
  const stored = () =>
    device.query<{ place: string | null; tag: string | null }>(
      `SELECT e.place, t.name AS tag FROM timeline_entry e
       LEFT JOIN record_tag l ON l.entry_id = e.id LEFT JOIN tag t ON t.id = l.tag_id`,
      [],
    );
  await expect.poll(stored).toEqual([{ place: CLINIC_PLACE, tag: "Knee" }]);
});

test("a doctor at two offices fills nothing, and the place offers both", async () => {
  const HOSPITAL = fx.provider({ type: "practice", name: "Larch Hospital", address: "40 Larch Way" });
  const device = await open(EMPTY.id, HOSPITAL, providerPlace(LEE.id, HOSPITAL.id));
  await pick("lee", "Dr. Sandra Lee");
  await expect.poll(() => links(device)).toBe(1);
  await userEvent.keyboard("{Escape}");
  await device.settle();
  expect(await entryWrites(device)).toEqual([]);
  await openSection("place");
  const box = await found(PLACE);
  expect(box.value).toBe("");
  await userEvent.click(box);
  await expect
    .poll(() =>
      offered()
        .slice(0, 2)
        .map((o) => o.split(/\d/)[0]?.trim()),
    )
    .toEqual(["Larch Hospital", "Maplewood Family Clinic"]);
});

test("one copied from another group fills it", async () => {
  const device = await open(EMPTY.id, secondGroup(), THEIRS);
  await pick("birch", "Birchline Pharmacy");
  await expect.poll(() => entryWrites(device)).toEqual(fillOf("Birchline Pharmacy, 5 Main St"));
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

describe("the other way: a place chosen suggests who works there", () => {
  const SEEING_OPEN = () => sectionToggle("with")?.getAttribute("aria-expanded") === "true";
  const choose = async (name: string) => {
    await openSection("place");
    await userEvent.click(getByCss(PLACE_FIELD));
    await userEvent.click(await found(() => option(name)));
  };

  test("it opens Seeing with them, and a tap links one and leaves the place", async () => {
    const device = await open(EMPTY.id);
    await choose("Maplewood Family Clinic");
    await expect.poll(SEEING_OPEN).toBe(true);
    await userEvent.click(await found(() => suggestion("Dr. Sandra Lee")));
    await expect.poll(() => links(device)).toBe(1);
    await device.settle();
    expect(await entryWrites(device)).toEqual([["PATCH", CLINIC_PLACE, null]]);
  });

  test("on a new event too, whose save the choice makes", async () => {
    await renderWithDevice({
      route: PLANNER_ROUTES,
      url: entryUrl("new?kind=event"),
      fixtures: [CLINIC, LEE],
    });
    await choose("Maplewood Family Clinic");
    await expect.poll(SEEING_OPEN).toBe(true);
    expect(suggestion("Dr. Sandra Lee")).not.toBeNull();
  });

  test("a place it had when opened leaves Seeing closed, with them inside", async () => {
    const held = fx.event({ title: "Knee check", occurredAt: laTime(3, 9), text: "", place: CLINIC_PLACE });
    const device = await open(held.id, held);
    await found(() => sectionToggle("with"));
    await device.settle();
    expect(SEEING_OPEN()).toBe(false);
    await openSection("with");
    await found(() => suggestion("Dr. Sandra Lee"));
  });
});
