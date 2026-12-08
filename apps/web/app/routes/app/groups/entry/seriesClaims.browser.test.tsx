import type { Device } from "../../../../../test/device";
import type { Fixtures } from "../../../../../test/fixtures";

import { entryMembers as words } from "@caretook/data/i18n";
import { entryMemberId, seriesRoleId } from "@caretook/data/schema";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { clearToasts } from "~/components/ui";
import { renderWithDevice } from "../../../../../test/device";
import { entryMember, entryNeed, fx, series, seriesRole, TEST_USER } from "../../../../../test/fixtures";
import { fixClock, found } from "../../../../../test/found";
import { entryUrl, laTime, NOW, PLANNER_ROUTES } from "../planner/plannerWorld";
import { openSection, sectionToggle } from "./entrySectionsWorld";

// Taking a role on every visit of a repeating event from a visit's page:
// the question which visits, the standing claim and each upcoming open visit
// taken (one another member holds stays theirs, and the toast counts it),
// giving back one visit, stopping with Undo (from a visit they hold, one they
// gave back and one someone else holds), and a second member told who has it. The device is offline throughout. Every name is made up.

const { need, claim, roles } = words.text;
const JUDY_NAME = "Judy Okafor";
const JUDY = fx.user({ id: "5b2e8c41-9d3a-4f7e-b6c0-2a8d1e4f7c95", name: JUDY_NAME });
const MEMBERS = [JUDY, fx.member({ userId: JUDY.id })];

const DIALYSIS = series({ title: "Dialysis" });
const visit = (days: number, day: string, v: Parameters<typeof fx.event>[0] = {}) =>
  fx.event({
    title: "Dialysis",
    occurredAt: laTime(days, 11),
    endsAt: laTime(days, 14),
    seriesId: DIALYSIS.id,
    seriesDay: day,
    ...v,
  });
const PAST = visit(-2, "2026-11-16");
const VISIT = visit(2, "2026-11-20");
const NEXT = visit(5, "2026-11-23");
const LATER = visit(9, "2026-11-27");
const DETACHED = visit(12, "2026-11-30", { seriesDetached: 1 });
const VISITS = [PAST, VISIT, NEXT, LATER, DETACHED];
const NEEDS = VISITS.map((v) => entryNeed(v.id, "driver"));
const SERIES_NEED = seriesRole(DIALYSIS.id, "driver");
const MY_EVERY = seriesRole(DIALYSIS.id, "driver", { userId: TEST_USER.id });
const mine = (entryId: string) => entryMember(entryId, "driver", { userId: TEST_USER.id }, { claimed: 1 });

const open = async (fixtures: Fixtures = [], needs: Fixtures = NEEDS) => {
  const device = await renderWithDevice({
    route: PLANNER_ROUTES,
    url: entryUrl(VISIT.id),
    fixtures: [MEMBERS, DIALYSIS, VISITS, needs, SERIES_NEED, fixtures],
  });
  for (const region of ["caretakers", "needs"]) if (sectionToggle(region)) await openSection(region);
  return device;
};

const fill = (text: string, values: Record<string, string | number>) =>
  text.replace(/\{\{(\w+)\}\}/g, (_, key: string) => String(values[key] ?? ""));
const SCOPE = () => document.querySelector("dialog[open][data-need-scope=take]");
/** "I'll take it" on Driver, then every visit. */
const takeEvery = async () => {
  await userEvent.click(
    await found(() => document.querySelector<HTMLElement>("[data-open-need=driver] [data-claim]")),
  );
  await found(SCOPE);
  await userEvent.click(page.getByRole("button", { name: need.scope.every, exact: true }));
};
/** The visits this member has Driver on, by series day. */
const myDays = async (device: Pick<Device, "query">) =>
  (
    await device.query<{ day: string }>(
      `SELECT e.series_day AS day FROM timeline_entry_member m JOIN timeline_entry e ON e.id = m.entry_id
       WHERE m.role = 'driver' AND m.user_id = ? ORDER BY e.series_day`,
      [TEST_USER.id],
    )
  ).map((r) => r.day);
const standing = async (device: Pick<Device, "query">) =>
  (
    await device.query<{ user_id: string | null }>(
      "SELECT user_id FROM appointment_series_role WHERE series_id = ? ORDER BY user_id",
      [DIALYSIS.id],
    )
  ).map((r) => r.user_id);
const toastOf = (message: string) => page.getByRole("alertdialog", { name: message });

beforeEach(() => {
  clearToasts();
  fixClock(NOW);
});
afterEach(() => vi.useRealTimers());

test("taking Driver on every visit: each upcoming open visit, the standing claim first; Judy's visit stays hers and is counted", async () => {
  const device = await open([entryMember(LATER.id, "driver", { userId: JUDY.id }, { claimed: 1 })]);
  await takeEvery();
  await expect.poll(() => myDays(device)).toEqual(["2026-11-20", "2026-11-23"]);
  expect(await standing(device)).toEqual(expect.arrayContaining([null, TEST_USER.id.toLowerCase()]));
  await expect
    .element(toastOf(fill(claim.every.takenHeld_other, { count: 2, name: JUDY_NAME, held: 1 })))
    .toBeVisible();
  const order = (await device.queued())
    .filter((w) => w.type === "appointment_series_role" || w.type === "timeline_entry_member")
    .map((w) => `${w.type} ${w.op} ${w.id}`);
  expect(order).toEqual([
    `appointment_series_role PUT ${seriesRoleId(DIALYSIS.id, "driver", TEST_USER.id.toLowerCase())}`,
    `timeline_entry_member PUT ${entryMemberId(VISIT.id, "driver", TEST_USER.id.toLowerCase())}`,
    `timeline_entry_member PUT ${entryMemberId(NEXT.id, "driver", TEST_USER.id.toLowerCase())}`,
  ]);
});

test("giving back one visit frees that visit only: the standing claim and the other visits stay", async () => {
  const device = await open([MY_EVERY, mine(VISIT.id), mine(NEXT.id)]);
  const chip = `[data-people-role=driver] [data-chip="${entryMemberId(VISIT.id, "driver", TEST_USER.id.toLowerCase())}"] button`;
  await userEvent.click(await found(() => document.querySelector<HTMLElement>(chip)));
  await expect.poll(() => myDays(device)).toEqual(["2026-11-23"]);
  expect(await standing(device)).toContain(TEST_USER.id.toLowerCase());
});

test("Stop taking every visit frees the upcoming visits and ends the standing claim; Undo puts them back", async () => {
  const device = await open([MY_EVERY, mine(PAST.id), mine(VISIT.id), mine(NEXT.id)]);
  await userEvent.click(page.getByRole("button", { name: claim.every.stop }));
  await expect.poll(() => myDays(device)).toEqual(["2026-11-16"]);
  expect(await standing(device)).toEqual([null]);

  const stopped = fill(claim.every.stopped, { role: roles.driver });
  await userEvent.click(toastOf(stopped).getByRole("button", { name: "Undo" }));
  await expect.poll(() => myDays(device)).toEqual(["2026-11-16", "2026-11-20", "2026-11-23"]);
  expect(await standing(device)).toContain(TEST_USER.id.toLowerCase());
});

test("Undo of a stop once Judy has taken every visit since is refused with her name, and puts nothing back", async () => {
  const device = await open([MY_EVERY, mine(VISIT.id), mine(NEXT.id)]);
  await userEvent.click(page.getByRole("button", { name: claim.every.stop }));
  await expect.poll(() => standing(device)).toEqual([null]);
  await device.sync([seriesRole(DIALYSIS.id, "driver", { userId: JUDY.id })]);

  const stopped = fill(claim.every.stopped, { role: roles.driver });
  await userEvent.click(toastOf(stopped).getByRole("button", { name: "Undo" }));
  await expect.element(page.getByText(fill(claim.every.holder, { name: JUDY_NAME }))).toBeVisible();
  expect(await myDays(device)).toEqual([]);
  expect(await standing(device)).not.toContain(TEST_USER.id.toLowerCase());
  expect((await device.queued()).filter((w) => w.op === "PUT")).toEqual([]);
});

/** "Stop taking every visit" on its quiet line in `region`, the one there is on the page. */
const stopFrom = async (region: string) => {
  await found(() => document.querySelector(`[data-region=${region}] [data-every-visit-mine=driver]`));
  await userEvent.click(page.getByRole("button", { name: claim.every.stop }));
};

test("a standing Driver who freed this visit stops from it, under Needs someone; Undo puts it back", async () => {
  const device = await open([MY_EVERY, mine(NEXT.id)]);
  await stopFrom("needs");
  await expect.poll(() => myDays(device)).toEqual([]);
  expect(await standing(device)).toEqual([null]);

  const stopped = fill(claim.every.stopped, { role: roles.driver });
  await userEvent.click(toastOf(stopped).getByRole("button", { name: "Undo" }));
  await expect.poll(() => myDays(device)).toEqual(["2026-11-23"]);
  expect(await standing(device)).toContain(TEST_USER.id.toLowerCase());
});

test("a standing Driver whose visit Judy holds stops from it, under Caretakers", async () => {
  const judys = entryMember(VISIT.id, "driver", { userId: JUDY.id }, { claimed: 1 });
  const device = await open([MY_EVERY, mine(NEXT.id), judys]);
  await stopFrom("caretakers");
  await expect.poll(() => myDays(device)).toEqual([]);
  expect(await standing(device)).toEqual([null]);
});

test("a standing Driver who gave this visit back, its need then unmarked, stops from Caretakers; Undo puts it back", async () => {
  const unmarked = VISITS.filter((v) => v !== VISIT).map((v) => entryNeed(v.id, "driver"));
  const device = await open([MY_EVERY, mine(NEXT.id)], unmarked);
  await stopFrom("caretakers");
  await expect.poll(() => myDays(device)).toEqual([]);
  expect(await standing(device)).toEqual([null]);

  const stopped = fill(claim.every.stopped, { role: roles.driver });
  await userEvent.click(toastOf(stopped).getByRole("button", { name: "Undo" }));
  await expect.poll(() => myDays(device)).toEqual(["2026-11-23"]);
  await found(() => document.querySelector("[data-region=caretakers] [data-every-visit-mine=driver]"));
});

test("a second member taking every visit is told who has it, and nothing is written", async () => {
  const device = await open([seriesRole(DIALYSIS.id, "driver", { userId: JUDY.id })]);
  await takeEvery();
  await expect.element(page.getByText(fill(claim.every.holder, { name: JUDY_NAME }))).toBeVisible();
  expect(await myDays(device)).toEqual([]);
  expect(await standing(device)).not.toContain(TEST_USER.id.toLowerCase());
});
