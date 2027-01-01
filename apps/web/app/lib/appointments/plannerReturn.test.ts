import type { PlannerReturn } from "./plannerReturn";

import { describe, expect, it } from "vitest";
import { backIsHistoryStep, plannerReturnFrom, plannerReturnState, plannerReturnTo } from "./plannerReturn";

const GROUP = "g1";
const UPCOMING = `/app/groups/${GROUP}/planner`;
const TIMELINE = `/app/groups/${GROUP}/timeline`;
const NOW = new Date("2026-11-18T18:00:00.000Z");
const LA = "America/Los_Angeles";
const HOUR = 3_600_000;
const iso = (ms: number) => new Date(NOW.getTime() + ms).toISOString();
const event = (from: number, to: number | null = null, allDay = false) => ({
  id: "e1",
  occurredAt: iso(from),
  endsAt: to === null ? null : iso(to),
  allDay,
  timeZone: LA,
});
const added: PlannerReturn = { from: `${UPCOMING}?author=u1`, added: true, idx: 3 };
const opened: PlannerReturn = { from: `${UPCOMING}?kind=event`, added: false, idx: 3 };
const back = (ret: PlannerReturn, entry: ReturnType<typeof event>, stored = true, gone = false) =>
  plannerReturnTo(ret, { groupId: GROUP, entry, stored, gone, viewerZone: LA, now: NOW });

describe("plannerReturnFrom", () => {
  it("reads what plannerReturnState wrote, merged with other state", () => {
    const state = plannerReturnState(opened, { seriesScope: "only" });
    expect(state.seriesScope).toBe("only");
    expect(plannerReturnFrom(state)).toEqual(opened);
  });

  it("is null for any other state, and for a path that isn't this app's", () => {
    for (const state of [null, undefined, "x", {}, { seriesScope: "only" }, { plannerReturn: "x" }])
      expect(plannerReturnFrom(state)).toBeNull();
    for (const from of ["https://example.test/x", "//example.test/x", "planner", 3])
      expect(plannerReturnFrom({ plannerReturn: { from, added: false, idx: 1 } })).toBeNull();
  });

  it("takes a missing index as unknown and anything but true as not added", () => {
    expect(plannerReturnFrom({ plannerReturn: { from: UPCOMING, added: "yes" } })).toEqual({
      from: UPCOMING,
      added: false,
      idx: null,
    });
  });
});

describe("plannerReturnTo", () => {
  const planner = (to: string) => ({ to, where: "planner", jump: false });
  const timeline = { to: TIMELINE, where: "timeline", jump: false };
  const timelineAt = (day: string) => ({ to: `${TIMELINE}?day=${day}`, where: "timeline", jump: true });
  it("sends a saved new event to Upcoming, or to the Timeline once its time is past", () => {
    expect(back(added, event(2 * HOUR))).toEqual(planner(UPCOMING));
    expect(back(added, event(-2 * HOUR))).toEqual(timeline);
    // In progress, and today's all-day, count as Upcoming.
    expect(back(added, event(-HOUR, HOUR))).toEqual(planner(UPCOMING));
    expect(back(added, event(-HOUR, null, true))).toEqual(planner(UPCOMING));
    expect(back(added, event(-30 * HOUR, null, true))).toEqual(timelineAt("2026-11-17"));
  });

  it("opens the Timeline at a past day's event, by the viewer's day, but not once it's deleted", () => {
    // 11 hours back is 23:00 the evening before in Los Angeles, already the 18th in UTC.
    expect(back(added, event(-11 * HOUR))).toEqual(timelineAt("2026-11-17"));
    expect(back(added, event(-21 * 24 * HOUR))).toEqual(timelineAt("2026-10-28"));
    expect(back(added, event(-21 * 24 * HOUR), true, true)).toEqual(timeline);
  });

  it("sends an unsaved draft back to the tab it came from, filters kept", () => {
    expect(back(added, event(2 * HOUR), false)).toEqual(planner(added.from));
    expect(back(added, event(-2 * HOUR), false)).toEqual(planner(added.from));
  });

  it("sends an existing event back to its exact opener, whatever its time", () => {
    expect(back(opened, event(-48 * HOUR))).toEqual(planner(opened.from));
    expect(back(opened, event(48 * HOUR))).toEqual(planner(opened.from));
  });
});

describe("backIsHistoryStep", () => {
  it("is a step back only to the opener, from the entry right after it", () => {
    expect(backIsHistoryStep(opened, opened.from, 4)).toBe(true);
    expect(backIsHistoryStep(opened, opened.from, 5)).toBe(false);
    expect(backIsHistoryStep(opened, UPCOMING, 4)).toBe(false);
    expect(backIsHistoryStep({ ...opened, idx: null }, opened.from, 4)).toBe(false);
    expect(backIsHistoryStep(opened, opened.from, undefined)).toBe(false);
  });
});
