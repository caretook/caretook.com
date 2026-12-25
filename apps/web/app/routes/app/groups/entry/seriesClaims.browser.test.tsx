import type { Device } from "../../../../../test/device";
import type { Fixtures, GroupRole } from "../../../../../test/fixtures";

import {
  ENTRY_MEMBER_CLAIM_METADATA,
  ENTRY_MEMBER_FILL_METADATA,
  ENTRY_MEMBER_UNDO_FILL_METADATA,
} from "@caretook/data/domain";
import { entryMembers as words } from "@caretook/data/i18n";
import { entryMemberId, seriesRoleId } from "@caretook/data/schema";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { clearToasts } from "~/components/ui";
import { putOnEveryVisit, releaseEveryVisit, undoEveryVisit } from "~/lib/appointments/seriesRoles.sync";
import { renderWithDevice } from "../../../../../test/device";
import { entryMember, entryNeed, fx, series, seriesRole, TEST_USER } from "../../../../../test/fixtures";
import { fixClock, found } from "../../../../../test/found";
import { entryUrl, laTime, NOW, PLANNER_ROUTES } from "../planner/plannerWorld";
import { openSection, sectionToggle } from "./entrySectionsWorld";

// Taking a role on every visit of a repeating event from a visit's page:
// the question which visits, the standing claim and each upcoming open visit
// taken (one another member holds stays theirs, and the toast counts it),
// giving back one visit, stopping with Undo (from a visit they hold, one they
// gave back and one someone else holds), and a second member told who has it;
// and a writer putting Judy on every visit, and stopping it. The device is
// offline throughout. Every name is made up.

const { need, claim, fill: putting, roles } = words.text;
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

const open = async (
  fixtures: Fixtures = [],
  needs: Fixtures = NEEDS,
  { seriesNeed = SERIES_NEED, role = "owner" }: { seriesNeed?: Fixtures; role?: GroupRole } = {},
) => {
  const device = await renderWithDevice({
    route: PLANNER_ROUTES,
    url: entryUrl(VISIT.id),
    role,
    fixtures: [MEMBERS, DIALYSIS, VISITS, needs, seriesNeed, fixtures],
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
/** What an every-visit write uploads, in order. */
const ORDER = [
  "need on the series",
  "timeline_entry_need",
  "appointment_series_role",
  "timeline_entry_member",
];
/** The visits this member has Driver on, by series day. */
const myDays = async (device: Pick<Device, "query">, userId: string = TEST_USER.id) =>
  (
    await device.query<{ day: string }>(
      `SELECT e.series_day AS day FROM timeline_entry_member m JOIN timeline_entry e ON e.id = m.entry_id
       WHERE m.role = 'driver' AND m.user_id = ? ORDER BY e.series_day`,
      [userId],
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

test("giving back one visit frees that visit only: the standing claim and the other visits stay; Undo of a stop once Judy has taken every visit since is refused with her name, and puts nothing back", async () => {
  const device = await open([MY_EVERY, mine(VISIT.id), mine(NEXT.id)]);
  const chip = `[data-people-role=driver] [data-chip="${entryMemberId(VISIT.id, "driver", TEST_USER.id.toLowerCase())}"] button`;
  await userEvent.click(await found(() => document.querySelector<HTMLElement>(chip)));
  await expect.poll(() => myDays(device)).toEqual(["2026-11-23"]);
  expect(await standing(device)).toContain(TEST_USER.id.toLowerCase());
  await found(() => document.querySelector("[data-every-visit-mine=driver]"));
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

test("a second member taking every visit is told who has it, and nothing is written; where Judy has every visit, putting another on it is for this visit alone, and says so", async () => {
  const device = await open([seriesRole(DIALYSIS.id, "driver", { userId: JUDY.id })]);
  await takeEvery();
  await expect.element(page.getByText(fill(claim.every.holder, { name: JUDY_NAME }))).toBeVisible();
  expect(await myDays(device)).toEqual([]);
  expect(await standing(device)).not.toContain(TEST_USER.id.toLowerCase());

  const me = fx.user({ id: "0c4d7a12-6e3b-4f58-9a27-1b8e5d3f6c40", name: "Theo Okafor" });
  await device.sync([me, fx.member({ userId: me.id })]);
  await userEvent.click(
    await found(() => document.querySelector<HTMLElement>("[data-open-need=driver] [data-fill-need]")),
  );
  await userEvent.click(page.getByRole("option", { name: /^Theo Okafor/ }));
  const dialog = await found(() => document.querySelector("dialog[open][data-need-scope=fill]"));
  expect(dialog.textContent).toContain(fill(putting.held, { name: JUDY_NAME, role: roles.driver }));
  expect(page.getByRole("button", { name: need.scope.every, exact: true }).query()).toBeNull();
  await userEvent.click(page.getByRole("button", { name: need.scope.only, exact: true }));
  await expect.poll(() => myDays(device, me.id)).toEqual(["2026-11-20"]);
  expect(await standing(device)).not.toContain(me.id);
});

/** Fill the open Driver with Judy, and answer which visits. */
const putJudy = async () => {
  await userEvent.click(
    await found(() => document.querySelector<HTMLElement>("[data-open-need=driver] [data-fill-need]")),
  );
  await userEvent.click(page.getByRole("option", { name: new RegExp(`^${JUDY_NAME}`) }));
  await found(() => document.querySelector("dialog[open][data-need-scope=fill]"));
  await userEvent.click(page.getByRole("button", { name: need.scope.every, exact: true }));
};
const judysDays = (device: Pick<Device, "query">) => myDays(device, JUDY.id);

test("a writer puts Judy on every visit: the standing claim, then each open visit, its visits uploaded as fills; Undo takes it all back", async () => {
  const device = await open([mine(LATER.id)]);
  await putJudy();
  await expect.poll(() => judysDays(device)).toEqual(["2026-11-20", "2026-11-23"]);
  expect(await standing(device)).toContain(JUDY.id);
  const queued = (await device.queued()).filter(
    (w) => w.type === "appointment_series_role" || w.type.startsWith("timeline_entry_"),
  );
  expect(queued.map((w) => `${w.type} ${w.op} ${w.id}`)).toEqual([
    `appointment_series_role PUT ${seriesRoleId(DIALYSIS.id, "driver", JUDY.id)}`,
    `timeline_entry_member PUT ${entryMemberId(VISIT.id, "driver", JUDY.id)}`,
    `timeline_entry_member PUT ${entryMemberId(NEXT.id, "driver", JUDY.id)}`,
  ]);
  // The server drops a fill where someone took the visit meanwhile.
  expect(queued.map((w) => w.metadata)).toEqual([
    undefined,
    ENTRY_MEMBER_FILL_METADATA,
    ENTRY_MEMBER_FILL_METADATA,
  ]);

  const toast = await found(() => document.querySelector<HTMLElement>("[data-every-visit=put]"));
  await userEvent.click(page.elementLocator(toast).getByRole("button", { name: "Undo" }));
  await expect.poll(() => judysDays(device)).toEqual([]);
  expect(await standing(device)).toEqual([null]);
  expect(await myDays(device)).toEqual(["2026-11-27"]);
  // Another writer may have put her on a visit too, offline: the server keeps theirs.
  const undone = (await device.queued()).filter(
    (w) => w.type === "timeline_entry_member" && w.op === "DELETE",
  );
  expect(undone.map((w) => w.metadata)).toEqual([
    ENTRY_MEMBER_UNDO_FILL_METADATA,
    ENTRY_MEMBER_UNDO_FILL_METADATA,
  ]);
});

test.each([
  ["Judy", JUDY.id],
  ["themselves", TEST_USER.id],
])(
  "a writer puts %s on a role no visit needs yet: the needs go with it, before it, and Undo takes them off",
  async (_, id) => {
    const other = id === JUDY.id ? TEST_USER.id : JUDY.id;
    // Someone else drives on the visit they were picked on: they join there.
    const device = await open([entryMember(VISIT.id, "driver", { userId: other }, { claimed: 1 })], [], {
      seriesNeed: [],
    });
    const res = await putOnEveryVisit(device.db, VISIT.id, "driver", { userId: id });
    if (!res.ok) throw new Error(res.error);
    expect(await myDays(device, id)).toEqual(["2026-11-20", "2026-11-23", "2026-11-27"]);
    // Beside the holder the device saw, they were put on purpose: a plain link, which stays.
    const flags = new Map((await device.queued()).map((w) => [w.id, w.metadata]));
    expect(flags.get(entryMemberId(VISIT.id, "driver", id.toLowerCase()))).toBeUndefined();
    expect(flags.get(entryMemberId(NEXT.id, "driver", id.toLowerCase()))).toBe(
      id === JUDY.id ? ENTRY_MEMBER_FILL_METADATA : ENTRY_MEMBER_CLAIM_METADATA,
    );
    const needId = seriesRoleId(DIALYSIS.id, "driver", null);
    const sent = (await device.queued()).map((w) => (w.id === needId ? ORDER[0]! : w.type));
    expect(new Set(sent)).toEqual(new Set(ORDER));
    expect(sent).toEqual([...sent].sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b)));
    expect((await standing(device)).sort()).toEqual([null, id].sort());

    expect(await undoEveryVisit(device.db, res.change)).toEqual({ ok: true });
    expect(await myDays(device, id)).toEqual([]);
    expect(await standing(device)).toEqual([]);
    expect(await device.query("SELECT id FROM timeline_entry_need")).toEqual([]);
    expect(await myDays(device, other)).toEqual(["2026-11-20"]);
  },
);

const judys = (entryId: string) => entryMember(entryId, "driver", { userId: JUDY.id }, { claimed: 1 });
const JUDYS_EVERY = seriesRole(DIALYSIS.id, "driver", { userId: JUDY.id });

test("a writer stops Judy's every visit from the visit's page, and Undo puts her back", async () => {
  const device = await open([JUDYS_EVERY, judys(PAST.id), judys(VISIT.id), judys(NEXT.id)]);
  const line = await found(() => document.querySelector<HTMLElement>("[data-every-visit-holder=driver]"));
  expect(line.textContent).toContain(fill(putting.every.holds, { name: JUDY_NAME }));
  await userEvent.click(page.elementLocator(line).getByRole("button"));
  await expect.poll(() => judysDays(device)).toEqual(["2026-11-16"]);
  expect(await standing(device)).toEqual([null]);

  const stopped = fill(putting.every.stopped, { name: JUDY_NAME, role: roles.driver });
  await userEvent.click(toastOf(stopped).getByRole("button", { name: "Undo" }));
  await expect.poll(() => judysDays(device)).toEqual(["2026-11-16", "2026-11-20", "2026-11-23"]);
  expect(await standing(device)).toContain(JUDY.id);
  // Someone may take a freed visit before the Undo arrives: it stays theirs.
  const back = (await device.queued()).filter((w) => w.type === "timeline_entry_member" && w.op === "PUT");
  expect(back.map((w) => w.metadata)).toEqual([ENTRY_MEMBER_FILL_METADATA, ENTRY_MEMBER_FILL_METADATA]);
});

test("a saved person has every visit: a member taking it is told who has it, and a writer stops it, with Undo", async () => {
  const DEE = fx.provider({ name: "Dee Marsh", type: "neighbor" });
  const device = await open([
    DEE,
    seriesRole(DIALYSIS.id, "driver", { contactId: DEE.id }),
    entryMember(NEXT.id, "driver", { contactId: DEE.id }),
  ]);
  const deesRows = async () =>
    (
      await device.query<{ id: string }>(
        `SELECT entry_id AS id FROM timeline_entry_member WHERE contact_id = ?
         UNION ALL SELECT series_id FROM appointment_series_role WHERE contact_id = ?`,
        [DEE.id, DEE.id],
      )
    ).map((row) => row.id);
  await takeEvery();
  await expect.element(page.getByText(fill(claim.every.holder, { name: "Dee Marsh" }))).toBeVisible();
  expect(await myDays(device)).toEqual([]);

  const line = await found(() => document.querySelector<HTMLElement>("[data-every-visit-holder=driver]"));
  expect(line.textContent).toContain(fill(putting.every.holds, { name: "Dee Marsh" }));
  await userEvent.click(page.elementLocator(line).getByRole("button"));
  await expect.poll(deesRows).toEqual([]);
  const stopped = fill(putting.every.stoppedAll, { name: "Dee Marsh", role: roles.driver });
  await userEvent.click(toastOf(stopped).getByRole("button", { name: "Undo" }));
  await expect.poll(deesRows).toEqual([NEXT.id, DIALYSIS.id]);
});

test("stopping a saved person with no role says they stay where they have a role, and only then", async () => {
  const DEE = fx.provider({ name: "Dee Marsh", type: "neighbor" });
  const driver = entryMember(LATER.id, "driver", { contactId: DEE.id });
  const device = await open(
    [
      DEE,
      seriesRole(DIALYSIS.id, "going", { contactId: DEE.id }),
      [VISIT, NEXT].map((v) => entryMember(v.id, "going", { contactId: DEE.id })),
      driver,
    ],
    VISITS.map((v) => entryNeed(v.id, "going")),
    { seriesNeed: seriesRole(DIALYSIS.id, "going") },
  );
  const roleRows = () =>
    device.query<{ id: string; role: string }>(
      "SELECT entry_id AS id, role FROM timeline_entry_member WHERE contact_id = ?",
      [DEE.id],
    );
  const stop = async () => {
    const line = await found(() => document.querySelector<HTMLElement>("[data-every-visit-holder=going]"));
    await userEvent.click(page.elementLocator(line).getByRole("button"));
  };
  const name = "Dee Marsh";
  await stop();
  const but = toastOf(fill(words.text.noRole.stoppedButRoles, { name }));
  await expect.element(but).toBeVisible();
  expect(await roleRows()).toEqual([{ id: LATER.id, role: "driver" }]);
  await userEvent.click(but.getByRole("button", { name: "Undo" }));
  await expect.poll(async () => (await roleRows()).length).toBe(3);

  await device.unsync([driver]);
  await device.settle();
  await stop();
  await expect.element(toastOf(fill(words.text.noRole.stoppedAll, { name }))).toBeVisible();
});

test("a role on a visit edited alone counts when stopping a saved person with no role", async () => {
  const DEE = fx.provider({ name: "Dee Marsh", type: "neighbor" });
  await open(
    [
      DEE,
      seriesRole(DIALYSIS.id, "going", { contactId: DEE.id }),
      entryMember(VISIT.id, "going", { contactId: DEE.id }),
      entryMember(DETACHED.id, "driver", { contactId: DEE.id }),
    ],
    VISITS.map((v) => entryNeed(v.id, "going")),
    { seriesNeed: seriesRole(DIALYSIS.id, "going") },
  );
  const line = await found(() => document.querySelector<HTMLElement>("[data-every-visit-holder=going]"));
  await userEvent.click(page.elementLocator(line).getByRole("button"));
  await expect.element(toastOf(fill(words.text.noRole.stoppedButRoles, { name: "Dee Marsh" }))).toBeVisible();
});

test("stopping a saved person never says they're off every visit while one edited alone has them", async () => {
  const DEE = fx.provider({ name: "Dee Marsh", type: "neighbor" });
  const alone = entryMember(DETACHED.id, "driver", { contactId: DEE.id });
  const device = await open([
    DEE,
    seriesRole(DIALYSIS.id, "driver", { contactId: DEE.id }),
    entryMember(NEXT.id, "driver", { contactId: DEE.id }),
    alone,
  ]);
  const line = await found(() => document.querySelector<HTMLElement>("[data-every-visit-holder=driver]"));
  await userEvent.click(page.elementLocator(line).getByRole("button"));
  await expect
    .element(toastOf(fill(putting.every.stopped, { name: "Dee Marsh", role: roles.driver })))
    .toBeVisible();
  expect(await device.query("SELECT entry_id FROM timeline_entry_member")).toEqual([
    { entry_id: DETACHED.id },
  ]);
});

const ME = fx.provider({ name: "Robin E.", type: "friend", memberUserId: TEST_USER.id });
const MY_SAVED_EVERY = seriesRole(DIALYSIS.id, "driver", { contactId: ME.id });

test("a viewer sees who has every visit, with no button; and, when their saved person has it, as theirs, with none", async () => {
  const device = await open([JUDYS_EVERY, judys(VISIT.id)], NEEDS, { role: "viewer" });
  const holder = await found(() => document.querySelector("[data-every-visit-holder=driver]"));
  expect(holder.textContent).toContain(fill(putting.every.holds, { name: JUDY_NAME }));
  expect(holder.querySelector("button")).toBeNull();

  await device.unsync([JUDYS_EVERY, judys(VISIT.id)]);
  await device.sync([ME, MY_SAVED_EVERY]);
  const line = await found(() => document.querySelector("[data-every-visit-mine=driver]"));
  expect(line.querySelector("button")).toBeNull();
});

test("stopping takes off a role held through the second of two saved people linked to them", async () => {
  const first = fx.provider({
    name: "R. Ellis",
    type: "friend",
    memberUserId: TEST_USER.id,
    createdAt: "2020-01-01T00:00:00.000000Z",
  });
  const device = await open([
    first,
    ME,
    MY_SAVED_EVERY,
    entryMember(NEXT.id, "driver", { contactId: ME.id }),
  ]);
  const who = { userId: TEST_USER.id, contactId: ME.id };
  expect((await releaseEveryVisit(device.db, VISIT.id, "driver", who, NOW)).ok).toBe(true);
  expect(await device.query("SELECT id FROM timeline_entry_member")).toEqual([]);
  expect(await standing(device)).toEqual([null]);
});

test("taking what the saved person linked to this member has adds only the open visits, and their stop takes off both, with Undo", async () => {
  const device = await open([ME, MY_SAVED_EVERY, entryMember(NEXT.id, "driver", { contactId: ME.id })]);
  expect((await putOnEveryVisit(device.db, VISIT.id, "driver", { userId: TEST_USER.id }, NOW)).ok).toBe(true);
  expect(await myDays(device)).toEqual(["2026-11-20", "2026-11-27"]);
  expect(await standing(device)).toEqual([null, null]);

  const rows = async () =>
    (
      await device.query<{ n: number }>(
        `SELECT (SELECT COUNT(*) FROM timeline_entry_member) + (SELECT COUNT(*) FROM appointment_series_role) AS n`,
      )
    )[0]?.n;
  expect(await rows()).toBe(5);
  await userEvent.click(page.getByRole("button", { name: claim.every.stop }));
  // Only the series' need is left.
  await expect.poll(rows).toBe(1);
  await userEvent.click(
    toastOf(fill(claim.every.stopped, { role: roles.driver })).getByRole("button", { name: "Undo" }),
  );
  await expect.poll(rows).toBe(5);
});
