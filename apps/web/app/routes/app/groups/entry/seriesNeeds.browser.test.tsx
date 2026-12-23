import type { Device } from "../../../../../test/device";
import type { Fixtures } from "../../../../../test/fixtures";

import { customRole } from "@caretook/data/domain";
import { entryMembers as words } from "@caretook/data/i18n";
import { seriesContactRoleId, seriesRoleId } from "@caretook/data/schema";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { clearToasts } from "~/components/ui";
import { applySeriesEdit } from "~/lib/appointments/series.sync";
import { openDevice, renderWithDevice } from "../../../../../test/device";
import { entryMember, entryNeed, fx, groupRole, series, seriesRole } from "../../../../../test/fixtures";
import { fixClock, found, waitUntil } from "../../../../../test/found";
import { entryUrl, laTime, NOW, PLANNER_ROUTES } from "../planner/plannerWorld";
import { openPeople } from "./entrySectionsWorld";

// A role needed on every visit of a repeating event, from the entry page's
// Roles needed: the question which visits, what the device writes for every
// visit (the series' row and each upcoming visit's need), unmarking with Undo,
// and a split keeping the roles on the new series
// ahead of its visits in the upload queue. The device is offline throughout.
// Every name is made up.

const { sheet, need, roles } = words.text;
const ROSA_NAME = "Rosa Delgado";
const ROSA = fx.user({ id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f1a61", name: ROSA_NAME });
const MEMBERS = [ROSA, fx.member({ userId: ROSA.id })];

const DIALYSIS = series({ title: "Dialysis" });
const visit = (days: number, day: string, v: Parameters<typeof fx.event>[0] = {}) =>
  fx.event({
    title: "Dialysis",
    occurredAt: laTime(days, 6),
    endsAt: laTime(days, 10),
    seriesId: DIALYSIS.id,
    seriesDay: day,
    ...v,
  });
const PAST = visit(-2, "2026-11-16");
// Started this morning: past for the fill as for a series edit.
const STARTED = visit(0, "2026-11-18");
const VISIT = visit(2, "2026-11-20");
const NEXT = visit(5, "2026-11-23");
const DETACHED = visit(7, "2026-11-25", { seriesDetached: 1 });
const VISITS = [PAST, STARTED, VISIT, NEXT, DETACHED];
const SINGLE = fx.event({ title: "Heart check", occurredAt: laTime(3, 9) });

const SERIES_NEED = seriesRole(DIALYSIS.id, "driver");
const ROSA_EVERY = seriesRole(DIALYSIS.id, "driver", { userId: ROSA.id });
const ROSA_ON_NEXT = entryMember(NEXT.id, "driver", { userId: ROSA.id }, { claimed: 1 });

const open = (id: string, fixtures: Fixtures = []) =>
  renderWithDevice({
    route: PLANNER_ROUTES,
    url: entryUrl(id),
    fixtures: [MEMBERS, DIALYSIS, VISITS, SINGLE, fixtures],
  });

const BOX = (role: string) => () =>
  document.querySelector<HTMLInputElement>(`[data-need-role="${role}"] input[type=checkbox]`);
const SCOPE = () => document.querySelector("dialog[open][data-need-scope]");
/** Opens the People sheet on Roles needed and ticks or unticks `role`. */
const toggle = async (role: string) => {
  await openPeople();
  await userEvent.click(page.getByRole("tab", { name: sheet.needs.title }));
  await userEvent.click(await found(BOX(role)));
};
const choose = async (label: string) => {
  await found(SCOPE);
  await userEvent.click(page.getByRole("button", { name: label, exact: true }));
};
/** The visits that need a driver, by series day. */
const needingDriver = async (device: Pick<Device, "query">) =>
  (
    await device.query<{ day: string }>(
      `SELECT e.series_day AS day FROM timeline_entry_need n JOIN timeline_entry e ON e.id = n.entry_id
       WHERE n.role = 'driver' AND e.series_id = ? ORDER BY e.series_day`,
      [DIALYSIS.id],
    )
  ).map((r) => r.day);
const seriesRoles = async (device: Pick<Device, "query">, seriesId = DIALYSIS.id) =>
  device.query<{ id: string; user_id: string | null; from_series_id: string | null }>(
    "SELECT id, user_id, from_series_id FROM appointment_series_role WHERE series_id = ? ORDER BY user_id",
    [seriesId],
  );

beforeEach(() => {
  clearToasts();
  fixClock(NOW);
});
afterEach(() => vi.useRealTimers());

describe("every visit", () => {
  test("marking Driver: the series' need and each upcoming visit's, never a past or detached one, series first", async () => {
    const device = await open(VISIT.id);
    await toggle("driver");
    await choose(need.scope.every);
    await waitUntil(() => !!BOX("driver")()?.checked, "Driver, ticked");
    expect(await needingDriver(device)).toEqual(["2026-11-20", "2026-11-23"]);
    expect(await seriesRoles(device)).toEqual([
      { id: seriesRoleId(DIALYSIS.id, "driver", null), user_id: null, from_series_id: null },
    ]);
    const order = (await device.queued())
      .filter((w) => w.type.endsWith("_role") || w.type.endsWith("_need"))
      .map((w) => `${w.type} ${w.op}`);
    expect(order).toEqual([
      "appointment_series_role PUT",
      "timeline_entry_need PUT",
      "timeline_entry_need PUT",
    ]);
  });

  test("unmarking clears the series' need, its taker and the upcoming needs, keeps the people; the toast names the taker; Undo puts the needs back", async () => {
    const device = await open(VISIT.id, [
      SERIES_NEED,
      ROSA_EVERY,
      entryNeed(VISIT.id, "driver"),
      entryNeed(NEXT.id, "driver"),
      entryNeed(PAST.id, "driver"),
      ROSA_ON_NEXT,
    ]);
    await toggle("driver");
    await choose(need.scope.every);
    await waitUntil(() => BOX("driver")()?.checked === false, "Driver, unticked");
    expect(await needingDriver(device)).toEqual(["2026-11-16"]);
    expect(await seriesRoles(device)).toEqual([]);
    expect(
      await device.query("SELECT user_id FROM timeline_entry_member WHERE entry_id = ?", [NEXT.id]),
    ).toEqual([{ user_id: ROSA.id }]);

    // Undo doesn't take Rosa's standing claim back, so the toast says it ended.
    const message = need.everyUnmarkedHolder.replace("{{role}}", roles.driver).replace("{{name}}", ROSA_NAME);
    await userEvent.click(
      page.getByRole("alertdialog", { name: message }).getByRole("button", { name: "Undo" }),
    );
    await waitUntil(() => !!BOX("driver")()?.checked, "Driver, ticked again");
    expect(await needingDriver(device)).toEqual(["2026-11-16", "2026-11-20", "2026-11-23"]);
    // Rosa's standing claim is hers to take again: the server takes no writer's word for it.
    expect((await seriesRoles(device)).map((r) => r.user_id)).toEqual([null]);
  });

  test("only this visit marks it alone; a group's own role on a visit is marked at once, nothing asked, for this visit alone", async () => {
    const SITTER = groupRole("Night sitter");
    const role = customRole(SITTER.id);
    const device = await open(VISIT.id, [SITTER]);
    await toggle("driver");
    await choose(need.scope.only);
    await waitUntil(() => !!BOX("driver")()?.checked, "Driver, ticked");
    expect(await needingDriver(device)).toEqual(["2026-11-20"]);
    expect(await seriesRoles(device)).toEqual([]);

    await userEvent.click(await found(BOX(role)));
    await waitUntil(() => !!BOX(role)()?.checked, "the group's role, ticked");
    expect(SCOPE()).toBeNull();
    expect(await seriesRoles(device)).toEqual([]);
  });
});

test("a new rule keeps a later visit whose only person is a saved one, on its own, and removes an untouched one", async () => {
  const DEE = fx.provider({ name: "Dee Marsh", type: "neighbor" });
  const UNTOUCHED = visit(12, "2026-11-30");
  const device = await openDevice({
    fixtures: [
      MEMBERS,
      DIALYSIS,
      [PAST, STARTED, VISIT, NEXT, UNTOUCHED],
      DEE,
      entryMember(NEXT.id, "driver", { contactId: DEE.id }),
    ],
  });
  // No Mondays from here on: both later visits are on one.
  const res = await applySeriesEdit(device.db, {
    visitId: VISIT.id,
    scope: "later",
    change: { action: "edit", rule: "FREQ=WEEKLY;INTERVAL=1;BYDAY=WE,FR" },
    now: NOW,
  });
  expect(res.ok).toBe(true);
  const left = await device.query(
    "SELECT id, series_detached FROM timeline_entry WHERE id IN (?, ?) AND deleted_at IS NULL",
    [NEXT.id, UNTOUCHED.id],
  );
  expect(left).toEqual([{ id: NEXT.id, series_detached: 1 }]);
});

test.each([
  ["a saved person", null],
  ["no deleted one", "2026-11-01 00:00:00.000Z"],
])("a split carries %s with every visit to the new series", async (_, deletedAt) => {
  const DEE = fx.provider({ name: "Dee Marsh", type: "neighbor", deletedAt });
  const device = await openDevice({
    fixtures: [
      MEMBERS,
      DIALYSIS,
      VISITS,
      SERIES_NEED,
      DEE,
      seriesRole(DIALYSIS.id, "driver", { contactId: DEE.id }),
    ],
  });
  const res = await applySeriesEdit(device.db, {
    visitId: VISIT.id,
    scope: "later",
    change: { action: "edit", rule: "FREQ=WEEKLY;INTERVAL=1;BYDAY=MO,WE,FR,SA" },
    now: NOW,
  });
  if (!res.ok || !res.seriesId) throw new Error(res.ok ? "no new series" : res.error);
  const next = res.seriesId;
  const copied = await device.query(
    "SELECT id, contact_id, from_series_id FROM appointment_series_role WHERE series_id = ? AND contact_id IS NOT NULL",
    [next],
  );
  expect(copied).toEqual(
    deletedAt
      ? []
      : [
          {
            id: seriesContactRoleId(next, "driver", DEE.id),
            contact_id: DEE.id,
            from_series_id: DIALYSIS.id,
          },
        ],
  );
  expect(await seriesRoles(device, next)).toHaveLength(deletedAt ? 1 : 2);
});

test("a split keeps the need and another's standing claim on the new series, queued before its visits, and copies no standing claim of someone no longer in the group", async () => {
  const GONE = fx.user({ id: "3f8b2d17-6c4e-4a90-b1d5-9e2a7c0f4b83", name: "Milo Fairbanks" });
  const device = await openDevice({
    fixtures: [
      MEMBERS,
      GONE,
      DIALYSIS,
      VISITS,
      SERIES_NEED,
      ROSA_EVERY,
      seriesRole(DIALYSIS.id, "driver", { userId: GONE.id }),
    ],
  });
  const res = await applySeriesEdit(device.db, {
    visitId: VISIT.id,
    scope: "later",
    change: { action: "edit", rule: "FREQ=WEEKLY;INTERVAL=1;BYDAY=MO,WE,FR,SA" },
    now: NOW,
  });
  if (!res.ok || !res.seriesId) throw new Error(res.ok ? "no new series" : res.error);
  const next = res.seriesId;
  expect(await seriesRoles(device, next)).toEqual([
    { id: seriesRoleId(next, "driver", null), user_id: null, from_series_id: null },
    { id: seriesRoleId(next, "driver", ROSA.id), user_id: ROSA.id, from_series_id: DIALYSIS.id },
  ]);
  const queued = (await device.queued()).map((w) => `${w.type} ${w.op} ${w.id}`);
  const at = (line: string) => queued.indexOf(line);
  const firstNewVisit = queued.findIndex((line) => line.startsWith("timeline_entry PUT"));
  expect(at(`appointment_series PUT ${next}`)).toBe(0);
  expect(at(`appointment_series_role PUT ${seriesRoleId(next, "driver", null)}`)).toBe(1);
  expect(at(`appointment_series_role PUT ${seriesRoleId(next, "driver", ROSA.id)}`)).toBe(2);
  expect(firstNewVisit).toBeGreaterThan(2);
});
