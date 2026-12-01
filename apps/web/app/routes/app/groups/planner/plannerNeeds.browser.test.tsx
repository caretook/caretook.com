import type { Device } from "../../../../../test/device";

import { ENTRY_MEMBER_COPY_METADATA } from "@caretook/data/domain";
import { entryMemberId, entryNeedId } from "@caretook/data/schema";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { entryMember, entryNeed, fx, newId, series } from "../../../../../test/fixtures";
import { fixClock } from "../../../../../test/found";
import { getByCss } from "../../../../../test/locators";
import { rescheduleEvent } from "~/lib/appointments/appointments.sync";
import { applySeriesEdit } from "~/lib/appointments/series.sync";
import {
  CARDIOLOGY,
  dialogButton,
  itemEl,
  laTime,
  menuItem,
  menuItems,
  NOW,
  openPlanner,
  rowActions,
  SAM,
} from "./plannerWorld";

// The roles an event needs, and who claimed one, when it moves, on the test
// device: a reschedule that keeps the old event copies both to the new one, a
// plain move writes neither, and a "this and later" edit keeps a visit that
// needs someone. Who may release a claim is entryClaim.int.test.ts's. The
// clock: Wed 2026-11-18, 10:00 AM in Los Angeles. Every name is made up.

const ACTIONS = '[data-reschedule-sheet] button[type="submit"]';

type Op = { op: string; type: string; id: string; metadata?: string; data?: Record<string, unknown> };
const queued = async (device: Device) =>
  (await device.query<{ tx_id: number; data: string }>("SELECT tx_id, data FROM ps_crud ORDER BY id")).map(
    (r) => ({ ...(JSON.parse(r.data) as Op), tx: r.tx_id }),
  );
const needsOf = async (device: Device, id: string) =>
  (
    await device.query<{ role: string }>(
      "SELECT role FROM timeline_entry_need WHERE entry_id = ? ORDER BY role",
      [id],
    )
  ).map((r) => r.role);
const claimsOf = (device: Device, id: string) =>
  device.query(
    "SELECT role, user_id, name, claimed FROM timeline_entry_member WHERE entry_id = ? ORDER BY role",
    [id],
  );
const iso = (days: number, hour: number) => new Date(Date.UTC(2026, 10, 18 + days, hour + 8)).toISOString();

beforeEach(() => fixClock(NOW));
afterEach(() => vi.useRealTimers());

describe("rescheduling", () => {
  // Sam claimed driving and was given Going; Judy is a typed name; nobody has phone support.
  const ROWS = [
    entryNeed(CARDIOLOGY.id, "driver"),
    entryNeed(CARDIOLOGY.id, "phoneSupport"),
    entryMember(CARDIOLOGY.id, "driver", { userId: SAM.id }, { claimed: 1 }),
    entryMember(CARDIOLOGY.id, "going", { userId: SAM.id }),
    entryMember(CARDIOLOGY.id, "with", { name: "Judy Lark" }),
  ];
  const NEEDS = ["driver", "phoneSupport"];
  const PEOPLE = [
    { role: "driver", user_id: SAM.id, name: null, claimed: 1 },
    { role: "going", user_id: SAM.id, name: null, claimed: 0 },
    { role: "with", user_id: null, name: "Judy Lark", claimed: 0 },
  ];
  const reschedule = async (device: Device, keepOldAsCancelled: boolean) => {
    const res = await rescheduleEvent(device.db, CARDIOLOGY.id, {
      occurredAt: iso(9, 9),
      endsAt: null,
      allDay: false,
      keepOldAsCancelled,
    });
    if (!res.ok) throw new Error(res.error);
    return res.id;
  };

  test("from the Planner, keeping the old one, the new event has the needs and the claim; the old one keeps its own", async () => {
    const device = await openPlanner({ extra: ROWS });
    await userEvent.click(rowActions(CARDIOLOGY.id));
    await expect.poll(() => menuItems().length).toBeGreaterThan(0);
    await userEvent.click(menuItem("Reschedule"));
    const day = getByCss('[data-reschedule-sheet] [data-type="day"]').first();
    await expect.element(day).toBeInTheDocument();
    (day.element() as HTMLElement).focus();
    await userEvent.keyboard("{ArrowUp}");
    await userEvent.click(getByCss(ACTIONS));
    await expect.poll(() => document.querySelector("[data-reschedule-sheet]")).toBeNull();
    const [old] = await device.query<{ rescheduled_to: string }>(
      "SELECT rescheduled_to FROM timeline_entry WHERE id = ?",
      [CARDIOLOGY.id],
    );
    const id = old!.rescheduled_to;
    for (const event of [id, CARDIOLOGY.id]) {
      expect(await needsOf(device, event)).toEqual(NEEDS);
      expect(await claimsOf(device, event)).toEqual(PEOPLE);
    }
  });

  test("the uploaded claim is claimed and flagged a copy, the others aren't claimed; all in the move's transaction", async () => {
    const device = await openPlanner({ extra: ROWS });
    const id = await reschedule(device, true);
    const ops = await queued(device);

    const needs = ops.filter((o) => o.type === "timeline_entry_need");
    expect(needs.map((o) => [o.op, o.id])).toEqual(
      expect.arrayContaining([
        ["PUT", entryNeedId(id, "driver")],
        ["PUT", entryNeedId(id, "phoneSupport")],
      ]),
    );
    expect(needs).toHaveLength(2);

    const people = ops.filter((o) => o.type === "timeline_entry_member");
    expect(people.map((o) => [o.op, o.metadata])).toEqual(Array(3).fill(["PUT", ENTRY_MEMBER_COPY_METADATA]));
    expect(people.filter((o) => o.data?.claimed === 1).map((o) => o.id)).toEqual([
      entryMemberId(id, "driver", SAM.id),
    ]);

    const event = ops.findIndex((o) => o.op === "PUT" && o.type === "timeline_entry" && o.id === id);
    expect(event).toBeGreaterThanOrEqual(0);
    expect(event).toBeLessThan(ops.findIndex((o) => o.type === "timeline_entry_need"));
    expect([...needs, ...people].map((o) => o.tx)).toEqual(Array(5).fill(ops[event]?.tx));
  });

  test("a claim flag on a typed name, and a need whose role doesn't fit, aren't copied", async () => {
    const device = await openPlanner({
      extra: [
        entryNeed(CARDIOLOGY.id, "gave"),
        entryMember(CARDIOLOGY.id, "with", { name: "Judy Lark" }, { claimed: 1 }),
      ],
    });
    const id = await reschedule(device, true);
    expect(await needsOf(device, id)).toEqual([]);
    expect(await claimsOf(device, id)).toEqual([
      { role: "with", user_id: null, name: "Judy Lark", claimed: 0 },
    ]);
  });

  test("a claimer who left keeps the claim on the copy", async () => {
    const former = newId();
    const device = await openPlanner({
      extra: [entryMember(CARDIOLOGY.id, "driver", { userId: former }, { claimed: 1 })],
    });
    const id = await reschedule(device, true);
    expect(await claimsOf(device, id)).toEqual([{ role: "driver", user_id: former, name: null, claimed: 1 }]);
  });

  test("just moving it keeps both and writes neither", async () => {
    const device = await openPlanner({ extra: ROWS });
    expect(await reschedule(device, false)).toBe(CARDIOLOGY.id);
    expect(await needsOf(device, CARDIOLOGY.id)).toEqual(NEEDS);
    expect(await claimsOf(device, CARDIOLOGY.id)).toEqual(PEOPLE);
    const types = (await queued(device)).map((o) => o.type);
    expect(types).not.toContain("timeline_entry_need");
    expect(types).not.toContain("timeline_entry_member");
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
  const EXTRA = [
    DIALYSIS,
    FRI_20,
    MON_23,
    WED_25,
    FRI_27,
    entryNeed(MON_23.id, "driver"),
    // One with people, to compare.
    entryMember(WED_25.id, "driver", { userId: SAM.id }),
  ];
  const state = async (device: Device) =>
    (
      await device.query<{ gone: number; detached: number }>(
        `SELECT deleted_at IS NOT NULL AS gone, series_detached AS detached FROM timeline_entry
         WHERE id IN (?, ?, ?, ?) ORDER BY occurred_at`,
        [FRI_20.id, MON_23.id, WED_25.id, FRI_27.id],
      )
    ).map((r) => (r.gone ? "gone" : r.detached ? "kept" : "in the series"));

  test("deleting from the Planner keeps the visit that needs someone, as one with people", async () => {
    const device = await openPlanner({ extra: EXTRA });
    await userEvent.click(rowActions(FRI_20.id));
    await expect.poll(() => menuItems().length).toBeGreaterThan(0);
    await userEvent.click(menuItem("Delete"));
    await userEvent.click(dialogButton("This and later visits"));
    await expect.poll(() => state(device)).toEqual(["gone", "kept", "kept", "gone"]);
    await expect.poll(() => itemEl(FRI_20.id)).toBeNull();
    expect(itemEl(MON_23.id)).not.toBeNull();
    expect(await needsOf(device, MON_23.id)).toEqual(["driver"]);
  });

  test("a new rule without its day keeps it, as one with people; another such day goes", async () => {
    const device = await openPlanner({ extra: EXTRA.slice(0, 6) });
    const res = await applySeriesEdit(device.db, {
      visitId: FRI_20.id,
      scope: "later",
      change: { action: "edit", rule: "FREQ=WEEKLY;INTERVAL=1;BYDAY=FR" },
      now: NOW,
    });
    if (!res.ok) throw new Error(res.error);
    expect(await state(device)).toEqual(["in the series", "kept", "gone", "in the series"]);
    expect(await needsOf(device, MON_23.id)).toEqual(["driver"]);
  });

  test("a split that keeps its day moves it onto the new series with the rest, need and all", async () => {
    const device = await openPlanner({ extra: EXTRA });
    const res = await applySeriesEdit(device.db, {
      visitId: FRI_20.id,
      scope: "later",
      change: { action: "edit", startTime: "07:00" },
      now: NOW,
    });
    if (!res.ok) throw new Error(res.error);
    const moved = await device.query<{ id: string; series_id: string; occurred_at: string }>(
      "SELECT id, series_id, occurred_at FROM timeline_entry WHERE id IN (?, ?) AND deleted_at IS NULL ORDER BY occurred_at",
      [MON_23.id, WED_25.id],
    );
    expect(moved.map((r) => [r.id, r.series_id])).toEqual([
      [MON_23.id, res.seriesId],
      [WED_25.id, res.seriesId],
    ]);
    expect(moved[0]?.occurred_at).toMatch(/^2026-11-23[T ]15:00/);
    expect(await needsOf(device, MON_23.id)).toEqual(["driver"]);
  });
});
