import type { Device } from "../../../../../test/device";
import type { EntryMemberRow } from "~/lib/timeline/entryMembers.sync";

import { ENTRY_MEMBER_COPY_METADATA } from "@caretook/data/domain";
import { entryMemberId } from "@caretook/data/schema";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { entryMember, fx, newId, series } from "../../../../../test/fixtures";
import { fixClock, found } from "../../../../../test/found";
import { getByCss } from "../../../../../test/locators";
import { rescheduleEvent } from "~/lib/appointments/appointments.sync";
import { applySeriesEdit } from "~/lib/appointments/series.sync";
import { entryMembersQuery, linkMember } from "~/lib/timeline/entryMembers.sync";
import { readRows } from "~/lib/timeline/timeline.sync";
import {
  CARDIOLOGY,
  dialogButton,
  entryUrl,
  itemEl,
  laTime,
  menuItem,
  menuItems,
  NOW,
  openPlanner,
  rowActions,
  SAM,
} from "./plannerWorld";

// An event's people when it moves, on the test device: a reschedule that
// keeps the old event copies them to the new one in its transaction, each
// upload flagged; a "this and later" edit keeps a visit someone is on. What
// the server makes of the copies is syncEntryMembers.int.test.ts's. The
// clock: Wed 2026-11-18, 10:00 AM in Los Angeles. Every name is made up.

const ACTIONS = '[data-reschedule-sheet] button[type="submit"]';
const FORMER = newId();

const peopleOn = async (device: Device, id: string) =>
  (await readRows<EntryMemberRow>(device.db, entryMembersQuery(id)))
    .map(({ role, user_id, name }) => [role, user_id, name])
    .sort((a, b) => String(a[0]).localeCompare(String(b[0])));
type Op = { op: string; type: string; id: string; metadata?: string };
const queued = async (device: Device) =>
  (await device.query<{ tx_id: number; data: string }>("SELECT tx_id, data FROM ps_crud ORDER BY id")).map(
    (r) => ({ ...(JSON.parse(r.data) as Op), tx: r.tx_id }),
  );
const iso = (days: number, hour: number) => new Date(Date.UTC(2026, 10, 18 + days, hour + 8)).toISOString();

beforeEach(() => fixClock(NOW));
afterEach(() => vi.useRealTimers());

describe("rescheduling", () => {
  const JUDY = entryMember(CARDIOLOGY.id, "driver", { name: "Judy Lark" });
  const PEOPLE = [entryMember(CARDIOLOGY.id, "going", { userId: SAM.id }), JUDY];
  const CARRIED = [
    ["driver", null, "Judy Lark"],
    ["going", SAM.id, null],
  ];

  test("from the Planner, the new event has the member and the typed name; the old one keeps its own", async () => {
    const device = await openPlanner({ extra: PEOPLE });
    await userEvent.click(rowActions(CARDIOLOGY.id));
    await expect.poll(() => menuItems().length).toBeGreaterThan(0);
    await userEvent.click(menuItem("Reschedule"));
    (
      await found(() => document.querySelector<HTMLElement>('[data-reschedule-sheet] [data-type="day"]'))
    ).focus();
    await userEvent.keyboard("{ArrowUp}");
    await userEvent.click(getByCss(ACTIONS));
    await expect.poll(() => document.querySelector("[data-reschedule-sheet]")).toBeNull();
    const [old] = await device.query<{ rescheduled_to: string }>(
      "SELECT rescheduled_to FROM timeline_entry WHERE id = ?",
      [CARDIOLOGY.id],
    );
    const id = old!.rescheduled_to;
    await expect.poll(() => device.location()).toBe(entryUrl(id));
    expect(await peopleOn(device, id)).toEqual(CARRIED);
    expect(await peopleOn(device, CARDIOLOGY.id)).toEqual(CARRIED);

    const ops = await queued(device);
    const copies = ops.filter((o) => o.type === "timeline_entry_member");
    expect(copies.map((o) => [o.op, o.metadata])).toEqual(Array(2).fill(["PUT", ENTRY_MEMBER_COPY_METADATA]));
    // A member's id is derived; a typed name's is new.
    expect(copies.map((o) => o.id)).toContain(entryMemberId(id, "going", SAM.id));
    expect(copies.map((o) => o.id)).not.toContain(JUDY.id);
    // In the move's one transaction, the new event first.
    const event = ops.findIndex((o) => o.op === "PUT" && o.type === "timeline_entry");
    expect(event).toBeLessThan(ops.findIndex((o) => o.type === "timeline_entry_member"));
    expect(new Set([...copies, ...ops.slice(event, event + 1)].map((o) => o.tx)).size).toBe(1);
  });

  test("a blanked name and a role that doesn't fit aren't copied; someone who left is", async () => {
    const device = await openPlanner({
      extra: [
        entryMember(CARDIOLOGY.id, "with", { name: "" }),
        entryMember(CARDIOLOGY.id, "phoneSupport", { name: " " }),
        entryMember(CARDIOLOGY.id, "gave", { name: "Judy Lark" }),
        entryMember(CARDIOLOGY.id, "going", { userId: FORMER }),
      ],
    });
    const schedule = { occurredAt: iso(9, 9), endsAt: null, allDay: false, keepOldAsCancelled: true };
    const res = await rescheduleEvent(device.db, CARDIOLOGY.id, schedule);
    if (!res.ok) throw new Error(res.error);
    expect(
      await device.query("SELECT role, user_id, name FROM timeline_entry_member WHERE entry_id = ?", [
        res.id,
      ]),
    ).toEqual([{ role: "going", user_id: FORMER, name: null }]);
  });

  test("just moving it keeps its rows and writes none; a fresh link carries no flag", async () => {
    const device = await openPlanner({ extra: PEOPLE });
    const schedule = { occurredAt: iso(9, 9), endsAt: null, allDay: false, keepOldAsCancelled: false };
    expect(await rescheduleEvent(device.db, CARDIOLOGY.id, schedule)).toEqual({
      ok: true,
      id: CARDIOLOGY.id,
    });
    expect(await peopleOn(device, CARDIOLOGY.id)).toEqual(CARRIED);
    expect((await queued(device)).map((o) => o.type)).not.toContain("timeline_entry_member");

    expect((await linkMember(device.db, CARDIOLOGY.id, "with", { userId: SAM.id })).ok).toBe(true);
    const fresh = (await queued(device)).filter((o) => o.type === "timeline_entry_member");
    expect(fresh.map((o) => o.metadata ?? null)).toEqual([null]);
  });
});

describe("this and later on a series", () => {
  const DIALYSIS = series({ startsOn: "2026-11-16", title: "Dialysis" });
  const visit = (days: number, day: string) =>
    fx.event({
      title: "Dialysis",
      occurredAt: laTime(days, 6),
      endsAt: laTime(days, 10),
      seriesId: DIALYSIS.id,
      seriesDay: day,
      text: "",
    });
  const FRI_20 = visit(2, "2026-11-20");
  const MON_23 = visit(5, "2026-11-23");
  const WED_25 = visit(7, "2026-11-25");
  const FRI_27 = visit(9, "2026-11-27");
  const VISITS = [DIALYSIS, FRI_20, MON_23, WED_25, FRI_27];
  const state = async (device: Device) =>
    (
      await device.query<{ id: string; gone: number; detached: number }>(
        `SELECT id, deleted_at IS NOT NULL AS gone, series_detached AS detached FROM timeline_entry
         WHERE id IN (?, ?, ?, ?) ORDER BY occurred_at`,
        [FRI_20.id, MON_23.id, WED_25.id, FRI_27.id],
      )
    ).map((r) => (r.gone ? "gone" : r.detached ? "kept" : "in the series"));

  test("deleting from the Planner keeps a visit with a member and one with a typed name, detached", async () => {
    const device = await openPlanner({
      extra: [
        ...VISITS,
        entryMember(MON_23.id, "going", { userId: SAM.id }),
        entryMember(WED_25.id, "driver", { name: "Judy Lark" }),
        entryMember(FRI_27.id, "with", { name: "" }),
      ],
    });
    await userEvent.click(rowActions(FRI_20.id));
    await expect.poll(() => menuItems().length).toBeGreaterThan(0);
    await userEvent.click(menuItem("Delete"));
    await userEvent.click(dialogButton("This and later visits"));
    // A blanked name is nobody: that visit goes.
    await expect.poll(() => state(device)).toEqual(["gone", "kept", "kept", "gone"]);
    await expect.poll(() => itemEl(FRI_20.id)).toBeNull();
    expect(itemEl(MON_23.id)).not.toBeNull();
    expect(await peopleOn(device, MON_23.id)).toEqual([["going", SAM.id, null]]);
    expect(await peopleOn(device, WED_25.id)).toEqual([["driver", null, "Judy Lark"]]);
  });

  test("a new rule keeps the visit someone is on; the other day it drops goes", async () => {
    const device = await openPlanner({
      extra: [...VISITS, entryMember(MON_23.id, "going", { userId: SAM.id })],
    });
    const res = await applySeriesEdit(device.db, {
      visitId: FRI_20.id,
      scope: "later",
      change: { action: "edit", rule: "FREQ=WEEKLY;INTERVAL=1;BYDAY=FR" },
      now: NOW,
    });
    if (!res.ok) throw new Error(res.error);
    expect(await state(device)).toEqual(["in the series", "kept", "gone", "in the series"]);
    expect(await peopleOn(device, MON_23.id)).toEqual([["going", SAM.id, null]]);
  });
});
