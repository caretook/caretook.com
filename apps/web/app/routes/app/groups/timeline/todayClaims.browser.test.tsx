import type { DeviceRoute } from "../../../../../test/device";
import type { Fixture } from "../../../../../test/fixtures";

import { entryMembers as memberWords, timeline as timelineWords } from "@caretook/data/i18n";
import { useLocation } from "react-router";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { textOf } from "~/lib/i18n/text";
import { fixClock, found } from "../../../../../test/found";
import { renderWithDevice } from "../../../../../test/device";
import { customRole } from "@caretook/data/domain";
import { entryMember, entryNeed, fx, groupRole, TEST_GROUP, TEST_USER } from "../../../../../test/fixtures";
import { clockMoment, CLOCK } from "../medications/medicationWorld";
import * as timeline from "./route";
import { TIMELINE_URL } from "./timelineWorld";

// The Today card's role lines on a fixed clock (10:00 on Wed Jun 9 2027, Los
// Angeles): "Your next" names the soonest event ahead the reader holds a
// role on and opens it; a line per role counts the events in the next week
// that still need someone in it and opens the Planner's unassigned filter.

const G = TEST_GROUP.id;
const HOUR = 60;
const DAY = 24 * HOUR;
const driver = textOf(memberWords)("roles.driver");

/** Stands in for the event page and the Planner: says where it is. */
function Probe() {
  const { pathname, search } = useLocation();
  return (
    <main>
      <h1 data-probe={`${pathname}${search}`}>Probe</h1>
    </main>
  );
}

const ROUTES: DeviceRoute[] = [
  { path: "/app/groups/:groupId/timeline", module: timeline },
  { path: "/app/groups/:groupId/entries/:entryId", module: { default: Probe } },
  { path: "/app/groups/:groupId/planner", module: { default: Probe } },
];

const MARK = fx.person({ name: "Mark Delgado" });
const me = { userId: TEST_USER.id };
const mark = { userId: MARK.id };

const open = (fixtures: Fixture[]) =>
  renderWithDevice({ route: ROUTES, url: TIMELINE_URL, role: "caretaker", fixtures: [MARK, ...fixtures] });

const CARD = () => document.querySelector<HTMLElement>("main [data-today-card]");
const rows = (name: string) => [
  ...(CARD()?.querySelectorAll<HTMLElement>(`[data-today-row="${name}"]`) ?? []),
];
const openCard = async () => {
  await userEvent.click(
    await found(
      () => CARD()?.querySelector<HTMLElement>('[data-today-toggle][aria-expanded="false"]') ?? null,
    ),
  );
};
const probe = () => document.querySelector<HTMLElement>("[data-probe]")?.dataset.probe ?? null;

beforeEach(() => {
  fixClock(CLOCK);
});
afterEach(() => {
  vi.useRealTimers();
});

describe("the Today card's role lines", () => {
  test("Your next: the soonest event ahead I hold a role on, with that role; it opens the event", async () => {
    // Mark drives tomorrow's, mine was cancelled, and Saturday's is over.
    const MARKS = fx.event({ title: "Physio", occurredAt: clockMoment(DAY) });
    const CANCELLED = fx.event({
      title: "Bloodwork",
      occurredAt: clockMoment(2 * DAY),
      cancelledAt: clockMoment(-HOUR),
    });
    const PAST = fx.event({ title: "Checkup", occurredAt: clockMoment(-4 * DAY) });
    const DIALYSIS = fx.event({ title: "Dialysis", occurredAt: clockMoment(6 * DAY) });
    const LATER = fx.event({ title: "Cardiology", occurredAt: clockMoment(8 * DAY) });
    await open([
      MARKS,
      CANCELLED,
      PAST,
      DIALYSIS,
      LATER,
      entryMember(MARKS.id, "driver", mark),
      entryMember(CANCELLED.id, "driver", me),
      entryMember(PAST.id, "driver", me),
      entryMember(DIALYSIS.id, "driver", me),
      entryMember(LATER.id, "with", me),
    ]);
    await openCard();
    const link = await found(() =>
      rows("your-next")[0]?.querySelector<HTMLAnchorElement>("a[data-your-next]"),
    );
    expect(rows("your-next")).toHaveLength(1);
    expect([link.dataset.yourNext, link.dataset.role]).toEqual([DIALYSIS.id, "driver"]);
    expect(link.textContent).toContain(driver);
    expect(link.textContent).toContain("Dialysis");

    await userEvent.click(link);
    await expect.poll(probe).toBe(`/app/groups/${G}/entries/${DIALYSIS.id}`);
  });

  test("a line per role open on events in the next 7 days: filled and later ones aren't counted; it opens the Planner's unassigned", async () => {
    const SOON = fx.event({ title: "Dialysis", occurredAt: clockMoment(DAY) });
    const FILLED = fx.event({ title: "Physio", occurredAt: clockMoment(2 * DAY) });
    const THURSDAY = fx.event({ title: "Dialysis", occurredAt: clockMoment(3 * DAY) });
    const FAR = fx.event({ title: "Dialysis", occurredAt: clockMoment(10 * DAY) });
    await open([
      SOON,
      FILLED,
      THURSDAY,
      FAR,
      ...[SOON, FILLED, THURSDAY, FAR].map((event) => entryNeed(event.id, "driver")),
      entryMember(FILLED.id, "driver", mark),
    ]);
    await openCard();
    const link = await found(() => rows("need")[0]?.querySelector<HTMLAnchorElement>("a[data-need-role]"));
    expect(rows("need")).toHaveLength(1);
    expect([link.dataset.needRole, link.dataset.needCount]).toEqual(["driver", "2"]);
    expect(link.textContent).toBe(textOf(timelineWords)("today.need", { count: 2, role: driver }));
    // Nobody holds a role: no "Your next".
    expect(rows("your-next")).toHaveLength(0);

    await userEvent.click(link);
    await expect.poll(probe).toBe(`/app/groups/${G}/planner?who=unassigned`);
  });

  test("a group's own role reads as written, its count singular or plural", async () => {
    const INTERPRETER = groupRole("Interpreter");
    const role = customRole(INTERPRETER.id);
    const MONDAY = fx.event({ title: "Cardiology", occurredAt: clockMoment(DAY) });
    const TUESDAY = fx.event({ title: "Neurology", occurredAt: clockMoment(2 * DAY) });
    const WEDNESDAY = fx.event({ title: "Physio", occurredAt: clockMoment(3 * DAY) });
    await open([
      INTERPRETER,
      MONDAY,
      TUESDAY,
      WEDNESDAY,
      entryNeed(MONDAY.id, role),
      entryNeed(TUESDAY.id, role),
      entryNeed(WEDNESDAY.id, "driver"),
    ]);
    await openCard();
    const line = (name: string) =>
      rows("need")
        .map((row) => row.querySelector<HTMLAnchorElement>(`a[data-need-role="${name}"]`))
        .find(Boolean);
    const interpreter = await found(() => line(role));
    const one = await found(() => line("driver"));
    const need = textOf(timelineWords);
    expect(interpreter.textContent).toBe(need("today.need", { count: 2, role: "Interpreter" }));
    expect(interpreter.textContent).not.toMatch(/\ba\b|interpreter/);
    expect(one.textContent).toBe(need("today.need", { count: 1, role: driver }));
    expect(one.textContent).not.toBe(need("today.need", { count: 2, role: driver }));
  });

  test("with neither, no role line shows", async () => {
    const PLAIN = fx.event({ title: "Physio", occurredAt: clockMoment(DAY) });
    await open([PLAIN]);
    await found(() => CARD()?.querySelector('[data-today-row="appointment"]'));
    await expect.poll(() => CARD()?.querySelector("[data-today-skeleton='roles']") ?? null).toBeNull();
    expect([rows("your-next").length, rows("need").length]).toEqual([0, 0]);
  });
});
