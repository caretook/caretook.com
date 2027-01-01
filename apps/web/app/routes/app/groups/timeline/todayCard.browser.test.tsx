import type { DeviceRoute } from "../../../../../test/device";
import type { Fixture, GroupRole } from "../../../../../test/fixtures";

import { clockText } from "@caretook/data/domain";
import { ENGLISH } from "@caretook/data/i18n";
import { VITAL_TYPES } from "@caretook/data/schema";
import { useLocation } from "react-router";
import { afterEach, beforeEach, describe, expect, onTestFinished, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { fixClock, found } from "../../../../../test/found";
import { holdTimers } from "../../../../../test/holdTimers";
import { renderWithDevice } from "../../../../../test/device";
import { at, fx, medicationPass, todo, TEST_GROUP, TEST_USER } from "../../../../../test/fixtures";
import { materializeLiveEntry } from "~/lib/live-notes/liveEntry.sync";
import { HOLD_MS } from "~/lib/core/useHold";
import { applyLanguage } from "~/lib/i18n/language";
import { localeFor } from "~/lib/i18n/locale";
import { clearUndo } from "~/lib/medications/passUndo";
import { clockAt, clockMoment, CLOCK, DOSES_SQL } from "../medications/medicationWorld";
import * as newDose from "./new-dose/route";
import * as timeline from "./route";
import { TIMELINE_URL } from "./timelineWorld";
import { deviceTime } from "../../../../../test/zone";
import { expectGhostHover } from "../../../../../test/ghostHover";

// The Today card (B-169) on a fixed clock: 10:00 on
// Wed Jun 9 2027 in Los Angeles, the recipient's zone (passes read in hers,
// events in the viewer's). Its rows (vitals, the next appointment,
// the medications due and the todos) each show only with something to say,
// tinted and iconned by `todayStatus` (whose edges are todayStatus.test.ts's),
// each ending in "See all ›" to its full view (vitals: every reading in a
// grid instead, as many columns as fit). Given all stays on the medications row for writers (its Undo is
// medications/today.browser.test.tsx's and passUndo.test.ts's). The card starts
// collapsed to one line on every load (overdue and due-soon counts first,
// whose sums are todayStatus.test.ts's); a tap opens it for the page view (collapsed
// again when mounted again: timelineReturn.browser.test.tsx). What the strips' old tests checked moved here;
// remembering across a remount (dimmed, then fresh) is
// timelineReturn.browser.test.tsx's.

const G = TEST_GROUP.id;

/** Stands in for every other page: says where it is. */
function Probe() {
  const { pathname, search } = useLocation();
  return (
    <main>
      <h1>
        Probe {pathname}
        {search}
      </h1>
    </main>
  );
}

const ROUTES: DeviceRoute[] = [
  {
    path: "/app/groups/:groupId/timeline",
    module: timeline,
    children: [{ path: "/app/groups/:groupId/timeline/new/dose", module: newDose }],
  },
  { path: "/app/groups/:groupId/entries/:entryId", module: { default: Probe } },
  { path: "/app/groups/:groupId/planner", module: { default: Probe } },
  { path: "/app/groups/:groupId/medications/schedule", module: { default: Probe } },
  { path: "/app/groups/:groupId/todos", module: { default: Probe } },
];

const TODAY = "2027-06-09";
const LATE = medicationPass({ name: "Late", time: clockAt(-65), sortOrder: 0 });
const NOW = medicationPass({ name: "Now", time: clockAt(-3), sortOrder: 1 });
const LATER = medicationPass({ name: "Later", time: clockAt(30), sortOrder: 2 });
const med = (name: string, passId: string) =>
  fx.medication({ name, strength: "5 mg", schedule: { type: "scheduled", slots: [{ passId }] } });
const SA = med("Sa", LATE.id);
const SB = med("Sb", NOW.id);
const SC = med("Sc", NOW.id);
const SD = med("Sd", LATER.id);
const PASSES: Fixture[] = [LATE, NOW, LATER, SA, SB, SC, SD];

/** Two days old: amber. */
const OLD_BP = fx.vital({
  occurredAt: clockMoment(-49 * 60),
  readings: [{ type: "bloodPressure", systolic: 130, diastolic: 85 }],
} as never);
/** In an hour: blue. */
const CARDIOLOGY = fx.event({ title: "Cardiology", occurredAt: clockMoment(60) });
const WALKER = todo({ title: "Pick up the walker", dueOn: TODAY });
const DAY_NOTE = fx.note({ text: "A day", occurredAt: clockMoment(-30) });
const EVERYTHING: Fixture[] = [DAY_NOTE, OLD_BP, CARDIOLOGY, WALKER, ...PASSES];

const open = (fixtures: Fixture[], role: GroupRole = "caretaker") =>
  renderWithDevice({ route: ROUTES, url: TIMELINE_URL, role, fixtures });

const CARD = () => document.querySelector<HTMLElement>("main [data-today-card]");
const row = (name: string) => CARD()?.querySelector<HTMLElement>(`[data-today-row="${name}"]`) ?? null;
const shownRows = () =>
  [...(CARD()?.querySelectorAll<HTMLElement>("[data-today-row]") ?? [])].map((r) => r.dataset.todayRow);
const toggle = () => CARD()!.querySelector<HTMLButtonElement>("[data-today-toggle]")!;
/** Opens the card, which every load starts collapsed. */
const openCard = async () => {
  await userEvent.click(
    await found(
      () => CARD()?.querySelector<HTMLElement>('[data-today-toggle][aria-expanded="false"]') ?? null,
    ),
  );
  await expect.poll(() => toggle().getAttribute("aria-expanded")).toBe("true");
};
const seeAll = (name: string) => row(name)!.querySelector<HTMLAnchorElement>("a[data-see-all]")!;
const givenAll = () => row("medications")?.querySelector<HTMLButtonElement>("[data-given-all]") ?? null;
const medState = () => {
  const el = row("medications")?.querySelector<HTMLElement>("[data-med-state]");
  return [el?.dataset.medState ?? null, el?.dataset.medPass ?? null];
};

beforeEach(() => {
  fixClock(CLOCK);
});
afterEach(() => {
  clearUndo();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

// A stored time as the device reads it.
const clock = (time: string) => clockText(time, { ...ENGLISH, locale: localeFor("en") });

describe("the Today card's rows", () => {
  test("only rows with something to say; none at all hides the card; a row arrives with its data; each row's status, words and link: an icon and words for screen readers (a calm row has neither); See all to its full view on every row but vitals", async () => {
    const device = await open([DAY_NOTE, todo({ title: "Fax the form", dueOn: "2027-06-12" })]);
    await expect.element(page.getByText("A day")).toBeInTheDocument();
    // Once the medications and todos have answered (skeletons until then), nothing is left.
    await expect.poll(CARD).toBeNull();

    await device.sync([OLD_BP]);
    await device.settle();
    await expect.poll(shownRows).toEqual(["vitals"]);

    await device.sync([WALKER, ...PASSES]);
    await device.settle();
    await expect.poll(shownRows).toEqual(["vitals", "medications", "todos"]);
    // It sits above the list, at every width (the old vitals strip hid below `sm`).
    const list = await found(() => document.querySelector("main ol"));
    expect((CARD()?.compareDocumentPosition(list) ?? 0) & 4).toBeTruthy();
    await openCard();
    expect(row("vitals")?.checkVisibility()).toBe(true);

    await device.sync([CARDIOLOGY, fx.event({ title: "Dentist", occurredAt: clockMoment(26 * 60) })]);
    await device.settle();
    await expect.poll(shownRows).toEqual(["vitals", "appointment", "medications", "todos"]);
    const look = (name: string) => {
      const r = row(name)!;
      return {
        status: r.dataset.status,
        icon: r.querySelector("svg[data-status-icon]")?.getAttribute("data-status-icon") ?? null,
        said: r.querySelector("[data-status-text]")?.textContent ?? null,
      };
    };
    expect(look("medications")).toEqual({ status: "error", icon: "error", said: "Urgent: " });
    expect(look("vitals")).toEqual({
      status: "warning",
      icon: "warning",
      said: "Needs attention: ",
    });
    expect(look("appointment")).toEqual({
      status: "info",
      icon: "info",
      said: "Coming up soon: ",
    });
    expect(look("todos")).toEqual({ status: "neutral", icon: null, said: null });
    // Every row's icon is hidden from screen readers: the words carry it.
    await expect.poll(() => CARD()?.querySelectorAll("li svg:not([aria-hidden])")).toHaveLength(0);

    // The words: the latest readings with their time, the next appointment (+N more), the med time, the todo.
    expect(row("vitals")?.textContent).toMatch(/^Needs attention: Latest vitals: BP 130\/85 mmHg 2d ago/);
    // On screen the age drops its "ago" (B-2914).
    expect(row("vitals")?.querySelector("time [aria-hidden]")?.textContent).toBe("2d");
    const next = row("appointment")!.querySelector<HTMLAnchorElement>("a[data-next]")!;
    // In the viewer's zone: 11:00 AM in Los Angeles, 2:00 PM in New York.
    expect(next.textContent).toBe(
      `Next: Cardiology · Today ${deviceTime(CLOCK.getTime() + 60 * 60_000)} · +1 more`,
    );
    expect(next.getAttribute("href")).toBe(`/app/groups/${G}/entries/${CARDIOLOGY.id}`);
    expect(row("medications")?.textContent).toContain(`Overdue: Late · ${clock("08:55")} · 1 med · +1 more`);
    expect(row("todos")?.textContent).toMatch(/^Today: Pick up the walker/);

    const links = ["appointment", "medications", "todos"].map((name) => ({
      name: seeAll(name).getAttribute("aria-label"),
      text: seeAll(name).textContent,
      href: seeAll(name).getAttribute("href"),
    }));
    expect(links).toEqual([
      { name: "See all in Planner", text: "See all", href: `/app/groups/${G}/planner` },
      { name: "See all medications", text: "See all", href: `/app/groups/${G}/medications/schedule` },
      { name: "See all todos", text: "See all", href: `/app/groups/${G}/todos?who=everyone` },
    ]);
    // Vitals shows every reading in the row instead (below).
    expect(row("vitals")?.querySelector("a[data-see-all]")).toBeNull();
  });
});

describe("the vitals row", () => {
  /** Four types' readings, stored in another order than the add menu's. */
  const MANY = fx.vital({
    occurredAt: clockMoment(-30),
    readings: [
      { type: "spo2", value: 97 },
      { type: "bloodGlucose", value: 120 },
      { type: "heartRate", value: 70 },
      { type: "bloodPressure", systolic: 130, diastolic: 85 },
    ],
  } as never);
  /** A newer reading of a type late in the order. */
  const NEWEST = fx.vital({
    occurredAt: clockMoment(-10),
    readings: [{ type: "spo2", value: 96 }],
  } as never);
  const cells = () => [...row("vitals")!.querySelectorAll<HTMLElement>("[data-vital]")];

  test("on a phone, two to a row in two aligned columns, in the types' order; the collapsed line names the newest", async () => {
    await renderWithDevice({
      route: ROUTES,
      url: TIMELINE_URL,
      fixtures: [DAY_NOTE, MANY, NEWEST, ...PASSES],
      width: 360,
    });
    await expect
      .poll(() => CARD()?.querySelector('[data-summary-part="rest"]')?.textContent)
      .toContain("96%");
    await openCard();
    await expect.poll(() => row("vitals")?.checkVisibility()).toBe(true);
    const shown = cells();
    const types = shown.map((cell) => cell.dataset.vital);
    expect(types).toHaveLength(4);
    expect(types).toEqual(VITAL_TYPES.filter((type) => types.includes(type)));

    const box = row("vitals")!.getBoundingClientRect();
    const rects = shown.map((cell) => cell.getBoundingClientRect());
    const [a, b, c, d] = rects as [DOMRect, DOMRect, DOMRect, DOMRect];
    expect([b.top, d.top]).toEqual([a.top, c.top]);
    expect([c.left, d.left]).toEqual([a.left, b.left]);
    expect(b.left).toBeGreaterThan(a.right - 1);
    expect(c.top).toBeGreaterThan(a.bottom - 1);
    for (const [i, r] of rects.entries()) {
      expect(r.right).toBeLessThanOrEqual(box.right + 1);
      expect(r.bottom).toBeLessThanOrEqual(box.bottom + 1);
      const cell = shown[i]!;
      expect(cell.scrollWidth).toBeLessThanOrEqual(cell.clientWidth);
    }
    // The row's icon is level with the first line, not the grid's middle.
    const icon = row("vitals")!.querySelector("svg")!.getBoundingClientRect();
    const value = shown[0]!.firstElementChild!.getClientRects()[0]!;
    expect(Math.abs((icon.top + icon.bottom) / 2 - (value.top + value.bottom) / 2)).toBeLessThanOrEqual(2);
    expect(row("vitals")?.querySelector("button, a[data-see-all]")).toBeNull();

    // Too narrow for two unbroken values side by side: none runs into another or out of the row.
    await page.viewport(320, 900);
    await expect.poll(() => cells().filter((cell) => cell.scrollWidth > cell.clientWidth)).toEqual([]);
  });

  /** A long reading of every type. */
  const EVERY_TYPE = [
    { type: "bloodPressure", systolic: 188, diastolic: 108 },
    { type: "heartRate", value: 108 },
    { type: "temperature", value: 38.9 },
    { type: "spo2", value: 98 },
    { type: "respiratoryRate", value: 28 },
    { type: "weight", value: 108.8 },
    { type: "bloodGlucose", value: 288 },
    { type: "bowelMovement", bristol: 4 },
    { type: "urineOutput", value: 1800 },
    { type: "sleep", value: 10.5 },
  ];
  const showVitals = async (count: number, width: number) => {
    const readings = EVERY_TYPE.slice(0, count);
    const vitals = fx.vital({ occurredAt: clockMoment(-48), readings } as never);
    const device = await renderWithDevice({
      route: ROUTES,
      url: TIMELINE_URL,
      fixtures: [DAY_NOTE, vitals],
      width,
    });
    await openCard();
    await expect.poll(() => cells().length).toBe(count);
    return device;
  };
  const firstRow = () => {
    const rects = cells().map((cell) => cell.getBoundingClientRect());
    return rects.filter((r) => r.top === rects[0]!.top);
  };
  const columns = () => firstRow().length;
  /** Each reading's value and age as drawn. */
  const drawn = () => cells().map((cell) => [...cell.children].flatMap((el) => [...el.getClientRects()]));
  const expectApart = () => {
    const box = row("vitals")!.getBoundingClientRect();
    const all = drawn();
    for (const [i, rects] of all.entries()) {
      for (const r of rects) {
        expect(r.left).toBeGreaterThanOrEqual(box.left);
        expect(r.right).toBeLessThanOrEqual(box.right);
        const others = all.slice(i + 1).flat();
        const hit = others.filter(
          (o) => r.left < o.right && o.left < r.right && r.top < o.bottom - 1 && o.top < r.bottom - 1,
        );
        expect(hit).toEqual([]);
      }
    }
    expect(cells().filter((cell) => cell.scrollWidth > cell.clientWidth)).toEqual([]);
  };
  /** Every age beside its value, not under it. */
  const expectOneLine = () => {
    for (const rects of drawn()) {
      expect(Math.max(...rects.map((r) => r.top))).toBeLessThan(Math.min(...rects.map((r) => r.bottom)));
    }
  };

  test("as many columns as the card's own width fits, readings apart; a few stay at the left (in English and Spanish)", async () => {
    onTestFinished(async () => {
      await applyLanguage("en");
    });
    const { screen } = await showVitals(10, 375);
    /** The ten readings from a phone to a wide window; the wide first reading. */
    const fits = async () => {
      await page.viewport(375, 900);
      await expect.poll(columns).toBe(2);
      expectApart();

      await page.viewport(320, 900);
      await expect.poll(columns).toBe(1);
      expectApart();

      await page.viewport(768, 900);
      await expect.poll(columns).toBe(3);
      expectApart();
      expectOneLine();

      await page.viewport(1400, 900);
      await expect.poll(columns).toBe(5);
      expectApart();
      expectOneLine();
      const wide = firstRow()[0]!;

      // A phone's card in the same wide window, as beside a side panel.
      CARD()!.style.width = "343px";
      await expect.poll(columns).toBe(2);
      expectApart();
      CARD()!.style.width = "";
      return wide;
    };
    await fits();
    await applyLanguage("es");
    const wide = await fits();
    await screen.unmount();

    await showVitals(2, 1400);
    /** The two readings, at the left, each as wide as one of ten. */
    const staysLeft = () => {
      const few = firstRow();
      expect(few).toHaveLength(2);
      expect(few.map((r) => r.left)[0]).toBe(wide.left);
      for (const r of few) expect(Math.abs(r.width - wide.width)).toBeLessThan(1);
    };
    staysLeft();
    await applyLanguage("en");
    staysLeft();
  });
});

describe("the medications row", () => {
  test("Given all for a writer logs the overdue pass; the due pass follows, never logged by the same double click", async () => {
    const holds = holdTimers(HOLD_MS);
    const device = await open([DAY_NOTE, ...PASSES]);
    await expect.poll(medState).toEqual(["overdue", `pass:${LATE.id}`]);
    await openCard();
    expect(givenAll()?.disabled).toBe(false);

    const logged = async () => (await device.query(DOSES_SQL)).length;
    await userEvent.click(await found(givenAll));
    await expect.poll(logged).toBe(1);
    // The row's queries have answered: the rest of a slow double click lands now.
    await device.settle();
    givenAll()?.click();
    await device.settle();
    expect(await device.query(DOSES_SQL)).toMatchObject([
      { medicationId: SA.id, scheduledFor: clockAt(-65) },
    ]);
    expect(medState()).toEqual(["overdue", `pass:${LATE.id}`]);

    holds.run();
    await expect.poll(medState).toEqual(["due", `pass:${NOW.id}`]);
    expect(row("medications")?.dataset.status).toBe("warning");
    // A press of its own gives that pass.
    await userEvent.click(await found(givenAll));
    await expect.poll(logged).toBe(3);
  });

  test("the due pass's name opens the Dose sheet on it; once logged, the next pass shows, calm, with no Given all", async () => {
    const given = fx.dose({ medicationId: SA.id, scheduledFor: clockAt(-65), occurredAt: clockMoment(-60) });
    const device = await open([DAY_NOTE, ...PASSES, given]);
    await expect.poll(medState).toEqual(["due", `pass:${NOW.id}`]);
    expect(row("medications")?.textContent).toContain(`Due: Now · ${clock("09:57")} · 2 meds`);

    await openCard();
    await userEvent.click(
      await found(() => row("medications")?.querySelector<HTMLElement>("[data-med-open]")),
    );
    await expect.poll(() => device.location()).toContain(`/timeline/new/dose?`);
    expect(new URLSearchParams(device.location().split("?")[1]).get("pass")).toBe(NOW.id);
    await userEvent.keyboard("{Escape}");
    await expect.poll(() => document.querySelector("[role=dialog]")).toBeNull();

    await userEvent.click(await found(givenAll));
    await expect.poll(medState).toEqual(["next", `pass:${LATER.id}`]);
    expect(row("medications")?.textContent).toContain(`Next: Later · ${clock("10:30")} · 1 med`);
    expect(row("medications")?.dataset.status).toBe("neutral");
    expect(givenAll()).toBeNull();
  });

  test("on a narrow phone the pass's name still shows beside Given all, a long one cut at its end", async () => {
    await page.viewport(320, 900);
    const LONG = medicationPass({
      name: "Breakfast with the big glass of water",
      time: clockAt(-65),
      sortOrder: 0,
    });
    await open([DAY_NOTE, LONG, med("Sa", LONG.id)]);
    await openCard();
    const line = (
      await found(() => row("medications")?.querySelector("[data-today-line]"))
    ).getBoundingClientRect();
    const name = (
      await found(() => row("medications")?.querySelector("[data-med-open]"))
    ).getBoundingClientRect();
    expect(name.right).toBeLessThanOrEqual(line.right + 1);
    // Well past its icon: its words show.
    expect(name.width).toBeGreaterThan(100);
    // Beside the words or under them, Given all and See all stay on one line, See all at the card's right edge.
    for (const width of [320, 340, 350, 360, 375, 390]) {
      await page.viewport(width, 900);
      const meds = row("medications")!;
      const given = meds.querySelector("[data-given-all]")!.getBoundingClientRect();
      const see = meds.querySelector("[data-see-all]")!.getBoundingClientRect();
      const apart = Math.abs(given.top + given.height / 2 - (see.top + see.height / 2));
      expect(apart, `one line at ${width}`).toBeLessThanOrEqual(2);
      expect(see.left, `beside it at ${width}`).toBeGreaterThanOrEqual(given.right);
      expect(
        Math.abs(see.right - meds.getBoundingClientRect().right),
        `edge at ${width}`,
      ).toBeLessThanOrEqual(1);
    }
  });

  test("a viewer sees the row as text with See all: no Dose sheet link, no Given all", async () => {
    await open([DAY_NOTE, ...PASSES], "viewer");
    await expect.poll(medState).toEqual(["overdue", `pass:${LATE.id}`]);
    expect(
      [...(row("medications")?.querySelectorAll("a, button") ?? [])].map((el) => el.textContent),
    ).toEqual(["See all"]);
  });
});

describe("the todos row", () => {
  test("overdue: red, my late todo first, +N more counting today's; done on another device, it goes; a step due today is named itself (no tree on one line); its link is the Todos page's", async () => {
    const SAM = fx.person({ name: "Sam Okafor", role: "caretaker" });
    type TodoValues = Parameters<typeof todo>[0] & { id: string };
    const id = () => crypto.randomUUID();
    const walker: TodoValues = { id: id(), title: "Pick up the walker", dueOn: TODAY };
    const mine: TodoValues = {
      id: id(),
      title: "Refill the pill box",
      dueOn: "2027-06-08",
      assigneeId: TEST_USER.id,
    };
    const sams: TodoValues = {
      id: id(),
      title: "Call the pharmacy",
      dueOn: "2027-06-07",
      assigneeId: SAM.id,
    };
    const device = await open([SAM, DAY_NOTE, todo(walker), todo(sams), todo(mine)]);
    const words = () => row("todos")?.querySelector("[data-todo]")?.textContent ?? null;
    await expect.poll(() => row("todos")?.dataset.status).toBe("error");
    expect(words()).toBe("Overdue: Refill the pill box · +2 more");
    expect(seeAll("todos").getAttribute("href")).toBe(`/app/groups/${G}/todos?who=mine`);

    const done = (t: TodoValues) => todo({ ...t, doneAt: at(), doneBy: SAM.id });
    await device.sync([done(mine), done(walker)]);
    await device.settle();
    await expect.poll(words).toBe("Overdue: Call the pharmacy");
    expect(seeAll("todos").getAttribute("href")).toBe(`/app/groups/${G}/todos?who=everyone`);

    await device.sync(done(sams));
    await device.settle();
    await expect.poll(() => row("todos")).toBeNull();

    // B-941: the parent is due later, its step today.
    const trip = todo({ title: "Plan the clinic trip", dueOn: "2027-06-12" });
    const step = todo({ title: "Book the ride", dueOn: TODAY, parentId: trip.id });
    await device.sync([trip, step]);
    await device.settle();
    const named = () => row("todos")?.querySelector<HTMLElement>("[data-todo]") ?? null;
    await expect.poll(() => named()?.textContent).toBe("Today: Book the ride");
    expect(named()?.dataset.todo).toBe(step.id);
    expect(seeAll("todos").getAttribute("href")).toBe(`/app/groups/${G}/todos?who=everyone`);
  });
});

describe("the appointment row", () => {
  test("an event saved for later today is next at once; when its time passes it moves into the history", async () => {
    const device = await open([DAY_NOTE, CARDIOLOGY]);
    await expect
      .poll(() => row("appointment")?.querySelector<HTMLElement>("[data-next]")?.dataset.next)
      .toBe(CARDIOLOGY.id);
    const id = crypto.randomUUID();
    const saved = await materializeLiveEntry(device.db, {
      id,
      groupId: G,
      kind: "event",
      title: "Ride to the lab",
      // 10:01:20: after the history's end (the end of this minute), so still to come.
      occurredAt: new Date(CLOCK.getTime() + 80_000).toISOString(),
      timeZone: "America/Los_Angeles",
    });
    expect(saved.ok).toBe(true);
    await device.settle();
    await expect
      .poll(() => row("appointment")?.querySelector<HTMLElement>("[data-next]")?.dataset.next)
      .toBe(id);
    const history = () => document.querySelector('main section[aria-labelledby="timeline-heading"]')!;
    expect(history().querySelector(`a[href$="/entries/${id}"]`)).toBeNull();

    await vi.advanceTimersByTimeAsync(2 * 60_000);
    await device.settle();
    await expect.poll(() => !!history().querySelector(`a[href$="/entries/${id}"]`)).toBe(true);
    expect(row("appointment")?.querySelector<HTMLElement>("[data-next]")?.dataset.next).toBe(CARDIOLOGY.id);
  });
});

describe("collapsing the card", () => {
  const expanded = () => toggle().getAttribute("aria-expanded");
  const region = () => document.getElementById(toggle().getAttribute("aria-controls") ?? "")!;
  const summary = () => CARD()?.querySelector<HTMLElement>("[data-today-summary]") ?? null;
  const part = (name: string) =>
    summary()?.querySelector<HTMLElement>(`[data-summary-part="${name}"]`) ?? null;

  test("collapsed on load, an overdue dose too; red overdue and orange due-soon counts lead the line; closed, no row takes focus; on a narrow phone the counts stay whole and the rest is cut off; the line counts only today's events, not the ones on later days", async () => {
    // 1 dose overdue; due soon: 2 doses due now, 1 in 30 min, Cardiology in an hour. The walker (no time) is due at 19:00.
    const device = await open(EVERYTHING);
    await expect.poll(shownRows).toHaveLength(4);
    await expect
      .poll(() => summary()?.textContent)
      .toBe("1 overdue · 4 due soon · BP 130/85 mmHg · 1 todo today");
    expect(expanded()).toBe("false");
    expect(region().hasAttribute("data-open")).toBe(false);
    // aria-controls names the collapsing region, which holds the rows.
    expect(region().contains(row("vitals"))).toBe(true);
    expect(row("vitals")?.checkVisibility({ visibilityProperty: true })).toBe(false);
    // Hovered, the header takes the kit's ghost fill (B-1574).
    await expectGhostHover(toggle());

    // Closed: inert, and Tab from the toggle goes past every row.
    expect(region().inert).toBe(true);
    toggle().focus();
    await userEvent.tab();
    expect(region().contains(document.activeElement)).toBe(false);

    await userEvent.click(toggle());
    await expect.poll(() => row("vitals")?.checkVisibility()).toBe(true);
    await expect.poll(() => region().hasAttribute("data-settled")).toBe(true);
    expect(region().inert).toBe(false);
    expect(summary()).toBeNull();
    toggle().focus();
    await userEvent.tab();
    expect(region().contains(document.activeElement)).toBe(true);

    await userEvent.click(toggle());
    await expect.poll(expanded).toBe("false");
    expect(region().inert).toBe(true);
    await expect.poll(() => row("vitals")?.checkVisibility({ visibilityProperty: true })).toBe(false);

    await page.viewport(320, 900);
    await expect.poll(() => part("soon")?.textContent).toBe(" · 4 due soon");
    const box = toggle().getBoundingClientRect();
    for (const name of ["overdue", "soon"]) {
      const el = part(name)!;
      expect(el.scrollWidth).toBeLessThanOrEqual(el.clientWidth);
      expect(el.getBoundingClientRect().right).toBeLessThanOrEqual(box.right + 1);
    }
    const rest = part("rest")!;
    expect(rest.scrollWidth).toBeGreaterThan(rest.clientWidth);

    // Cardiology (in an hour) is due soon; one more later today; two on later days.
    await device.sync([
      fx.event({ title: "Physio", occurredAt: clockMoment(3 * 60) }),
      fx.event({ title: "Dentist", occurredAt: clockMoment(26 * 60) }),
      fx.event({ title: "Podiatry", occurredAt: clockMoment(8 * 24 * 60) }),
    ]);
    await device.settle();
    await expect.poll(() => summary()?.textContent).toContain("BP 130/85 mmHg · 1 event · 1 todo today");
  });
});
