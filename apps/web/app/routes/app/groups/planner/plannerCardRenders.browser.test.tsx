import type * as Card from "~/components/entry/UpcomingEntryCard";

import { addDays, localDate } from "@caretook/data/domain";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { apiCalls } from "../../../../../test/api";
import { TEST_GROUP, TEST_TIME_ZONE, todo } from "../../../../../test/fixtures";
import { fixClock, found } from "../../../../../test/found";
import { shortHold } from "../../../../../test/holdTimers";
import { LEAVE_MS, TICK_HOLD_MS } from "~/lib/core/useHold";
import { CARDIOLOGY, menuItem, NOW, openPlanner, rowActions } from "./plannerWorld";

// The Planner's cards render again only for their own entry: ticking a todo
// and a sheet opening and closing over the list (Remind me) render none of
// them. In the real /app frame. Renders are counted at the card.

const renders = vi.hoisted(() => ({ ids: [] as string[] }));
vi.mock("~/components/entry/UpcomingEntryCard", async () => {
  const original = await vi.importActual<typeof Card>("~/components/entry/UpcomingEntryCard");
  const Original = original.UpcomingEntryCard;
  function CountedCard(props: Parameters<typeof Original>[0]) {
    renders.ids.push(props.entry.id);
    return <Original {...props} />;
  }
  return { ...original, UpcomingEntryCard: CountedCard };
});

const calls = apiCalls();
const api = calls.record({
  "calendars.settings.get": () => ({
    groupId: TEST_GROUP.id,
    role: "caretaker",
    remindersOn: true,
    reminderLeads: ["eveningBefore", 60],
    doseDueOn: false,
    doseUnmarkedOn: false,
    detailsConsent: false,
    detailsConsentAt: null,
    detailsConsentVersion: null,
    detailsConsentStale: false,
    groupAllowsDetails: true,
    shareLevel: "generic",
    feed: { active: false, rotatedAt: null },
  }),
  "calendars.overrides.get": () => ({ mode: "default" }),
});

const ERRAND = todo({ title: "Call the pharmacy", dueOn: addDays(localDate(NOW, TEST_TIME_ZONE), 0) });

beforeEach(() => fixClock(NOW));
afterEach(() => vi.useRealTimers());

describe("Planner cards", () => {
  test("ticking a todo, and a sheet opening and closing, render no card again", async () => {
    shortHold(TICK_HOLD_MS, LEAVE_MS);
    const device = await openPlanner({ extra: [ERRAND], api, frame: true });
    await found(() => document.querySelector(`[data-upcoming-item="${CARDIOLOGY.id}"]`));
    await found(() => document.querySelector(`[data-planner-todo="${ERRAND.id}"]`));
    await device.settle();

    renders.ids.length = 0;
    await userEvent.click(page.getByRole("checkbox", { name: "Mark “Call the pharmacy” done" }));
    await expect.poll(() => document.querySelector(`[data-planner-todo="${ERRAND.id}"]`)).toBeNull();
    await device.settle();
    expect(renders.ids).toEqual([]);

    await userEvent.click(rowActions(CARDIOLOGY.id));
    await userEvent.click(menuItem("Remind me"));
    await found(() => document.querySelector("[data-remind-sheet]"));
    await device.settle();
    await userEvent.keyboard("{Escape}");
    await expect.poll(() => document.querySelector("[data-remind-sheet]")).toBeNull();
    await device.settle();
    expect(renders.ids).toEqual([]);
  });
});
