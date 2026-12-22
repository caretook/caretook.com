import type { DeviceRoute } from "../../../../../test/device";
import type { Fixture, GroupRole } from "../../../../../test/fixtures";

import { afterEach, describe, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { holdTimers } from "../../../../../test/holdTimers";
import { renderWithDevice } from "../../../../../test/device";
import {
  at,
  fx,
  medicationPass,
  todo,
  TEST_GROUP,
  TEST_TIME_ZONE,
  TEST_USER,
} from "../../../../../test/fixtures";
import { appUrls } from "~/lib/app-shell/appUrls";
import { HOLD_MS } from "~/lib/core/useHold";
import { clearUndo } from "~/lib/medications/passUndo";
import { forgetRecentLines, recordLine } from "~/lib/assistant/recentLines";
import * as timeline from "./route";
import { chooseEasyMode } from "./timelineWorld";
import { rgba, textContrast } from "@caretook/ui/test";
import { found, TEST_NOW, waitUntil } from "../../../../../test/found";
import { addDays, localDate, dayInZone, timeInZone } from "@caretook/data/domain";

// Easy mode's Upcoming block, on the test device (offline):
// the pass due now as one big Given all (its Undo is medications/today's), and
// the next appointment, for loggers (writers and an Easy helper); the same as
// text for viewers and an Easy viewer. Times are relative to now in
// the recipient's zone, so the pass is due whatever the clock. The next
// appointment opens the next five upcoming items (B-191).

/** Stands in for a page the list links to: says where it is. */
const probe = (name: string) => ({ default: () => <h1>{name} page</h1> });
const ROUTES: DeviceRoute[] = [
  { path: "/app/groups/:groupId/timeline", module: timeline },
  { path: "/app/groups/:groupId/entries/:entryId", module: probe("Entry") },
  { path: "/app/groups/:groupId/todos/:todoId", module: probe("Todo") },
  { path: "/app/groups/:groupId/planner", module: probe("Planner") },
];
const URL = `/app/groups/${TEST_GROUP.id}/timeline`;

/** The recipient's clock `h` hours ago (no earlier than midnight): a pass then is overdue. */
const hoursBack = (h: number) => {
  const [hour = 0] = timeInZone(new Date(TEST_NOW), TEST_TIME_ZONE).split(":").map(Number);
  return `${String(Math.max(0, hour - h)).padStart(2, "0")}:00`;
};
/** Ten minutes ago by the recipient's clock (just after midnight, midnight itself). */
const dueTime = () => {
  const now = new Date();
  const earlier = new Date(now.getTime() - 10 * 60_000);
  return dayInZone(earlier, TEST_TIME_ZONE) === dayInZone(now, TEST_TIME_ZONE)
    ? timeInZone(earlier, TEST_TIME_ZONE)
    : "00:00";
};
const EVENING = medicationPass({ name: "Evening", time: dueTime() });
const inEvening = (name: string) =>
  fx.medication({ name, schedule: { type: "scheduled", slots: [{ passId: EVENING.id }] } });
const MEDS = [EVENING, inEvening("Lisinopril"), inEvening("Metformin")];
const hoursAhead = (h: number) => at(new Date(Date.now() + h * 3_600_000));
const VISIT = fx.event({ title: "Visit with Dr. Lark", occurredAt: hoursAhead(26) });

const open = (role: GroupRole, fixtures: Fixture[] = [...MEDS, VISIT], theme?: "light" | "dark") => {
  chooseEasyMode();
  return renderWithDevice({
    route: ROUTES,
    url: URL,
    role: null,
    theme,
    fixtures: [fx.member({ userId: TEST_USER.id, role }), ...fixtures],
  });
};

const now = () => document.querySelector<HTMLElement>("[data-easy-now]");
const give = () => [...(now()?.querySelectorAll<HTMLButtonElement>("[data-easy-give]") ?? [])];
/** The next appointment's lines: its name, then its time. */
const nextLines = () =>
  [...(now()?.querySelectorAll("button[data-easy-next] > span > span") ?? [])].map((el) => el.textContent);
const TIME = /^\S.*\d:\d\d [AP]M$/;
const doses = async (device: Awaited<ReturnType<typeof open>>) =>
  device.query<{ id: string }>("SELECT id FROM timeline_entry WHERE kind = 'dose' AND deleted_at IS NULL");

afterEach(() => {
  vi.restoreAllMocks();
  clearUndo();
  forgetRecentLines();
});

describe("the quick-entry box", () => {
  test("its Suggestions button opens the same popover, with no Due now row", async () => {
    recordLine(TEST_USER.id, TEST_GROUP.id, "pain 4 left knee");
    await open("caretaker");
    await waitUntil(() => give().length === 1, "the due pass");
    const button = page.getByRole("button", { name: "Suggestions", exact: true });
    await expect.element(button).toBeVisible();
    expect(document.querySelector("[data-quick-entry]")?.contains(button.element())).toBe(true);
    await userEvent.click(button);
    const dialog = page.getByRole("dialog", { name: "Suggestions" });
    await expect.element(dialog.getByRole("list", { name: "Your recent lines" })).toBeVisible();
    expect(dialog.element().querySelector('[data-quick-row="due"]')).toBeNull();
    await userEvent.click(dialog.getByRole("button", { name: "pain 4 left knee" }));
    await expect
      .element(page.getByRole("textbox", { name: "What happened?" }))
      .toHaveValue("pain 4 left knee");
    await expect.element(dialog).not.toBeInTheDocument();
  });
});

describe("the Upcoming block", () => {
  test.each([
    ["caretaker", "light"],
    ["easy_helper", "dark"],
  ] as const)(
    "a %s: the due pass as one big Given all, and the next appointment, never a stored future note (%s theme)",
    async (role, theme) => {
      const NOTE = fx.note({ title: "Call the pharmacy", occurredAt: hoursAhead(2), text: "Refill." });
      const device = await open(role, [...MEDS, VISIT, NOTE], theme);
      await waitUntil(() => give().length === 1, "the due pass");
      const block = page.getByRole("region", { name: "Upcoming" });
      await expect.element(block).toBeVisible();
      await expect.element(block.getByRole("heading", { name: "Upcoming" })).toBeVisible();
      // The heading's icon reads at 3:1 on what it sits on.
      expect(textContrast(await found(() => now()?.querySelector("h2 svg")))).toBeGreaterThanOrEqual(3);
      expect(give()[0]?.textContent).toBe("Give evening meds (2)");
      await expect.poll(nextLines).toEqual(["Visit with Dr. Lark", expect.stringMatching(TIME)]);
      expect(now()?.textContent).not.toContain("Call the pharmacy");
      // It comes before the quick-entry box.
      const box = document.querySelector("[data-quick-entry]")!;
      expect((now()?.compareDocumentPosition(box) ?? 0) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      // The box offers no due pass of its own: Given all is here (passChips={false}).
      expect(box.querySelector('button[aria-label^="Suggestions"]')).toBeNull();

      await userEvent.click(await found(() => give()[0]));
      await expect.poll(async () => (await doses(device)).length).toBe(2);
      await waitUntil(() => give().length === 0, "the pass to be done");
    },
  );

  test("quick taps on two passes log both; the rest of a double click never logs the one that takes their place", async () => {
    const holds = holdTimers(HOLD_MS);
    const due = ["First", "Second", "Third"].flatMap((name, sortOrder) => {
      const pass = medicationPass({ name, time: dueTime(), sortOrder });
      const slots = [{ passId: pass.id }];
      return [pass, fx.medication({ name: `${name} tablet`, schedule: { type: "scheduled", slots } })];
    });
    const device = await open("easy_helper", due);
    await waitUntil(() => give().length === 3, "the due passes");
    const keys = give().map((button) => button.dataset.easyGive);

    // The second tap comes while the first one's write is out.
    give()[0]?.click();
    give()[1]?.click();
    await expect.poll(async () => (await doses(device)).length).toBe(2);
    // The list's queries have answered: the rest of a slow double click lands now.
    await device.settle();
    give()[0]?.click();
    give()[1]?.click();
    await device.settle();
    expect(await doses(device)).toHaveLength(2);
    expect(give().map((button) => button.dataset.easyGive)).toEqual(keys);

    holds.run();
    await expect.poll(() => give().map((button) => button.dataset.easyGive)).toEqual([keys[2]]);
    // A press of its own gives that pass.
    await userEvent.click(await found(() => give()[0]));
    await expect.poll(async () => (await doses(device)).length).toBe(3);
  });

  test("a Give button whose name wraps keeps its tick on the first line; one that fits keeps the big button's height; the overdue one is the red one", async () => {
    const LONG = medicationPass({
      name: "Evening, after dinner and before the bedtime story",
      time: hoursBack(3),
    });
    const pill = fx.medication({
      name: "Atenolol",
      schedule: { type: "scheduled", slots: [{ passId: LONG.id }] },
    });
    chooseEasyMode();
    await renderWithDevice({
      route: ROUTES,
      url: URL,
      role: null,
      width: 390,
      fixtures: [fx.member({ userId: TEST_USER.id, role: "easy_helper" }), ...MEDS, LONG, pill],
    });
    await waitUntil(() => give().length === 2, "both passes");
    const long = await found(() => give().find((b) => b.dataset.easyGive?.includes(LONG.id)));
    const short = await found(() => give().find((b) => b.dataset.easyGive?.includes(EVENING.id)));
    // Drawn from the passes an earlier test left remembered, they start off and grey, then fade in.
    await waitUntil(
      () => [long, short].every((b) => !b.matches(":disabled") && !b.getAnimations().length),
      "both on, their fade over",
    );
    const linesOf = (button: HTMLElement) => {
      const range = document.createRange();
      range.selectNodeContents(button.lastChild!);
      return [...range.getClientRects()];
    };
    const [first, second] = linesOf(long);
    const wraps = !!first && !!second && second.top >= first.bottom - 1;
    expect(wraps).toBe(true);
    for (const button of [long, short]) {
      const tick = button.querySelector("svg")!.getBoundingClientRect();
      const line = linesOf(button)[0]!;
      expect(Math.abs(tick.top + tick.height / 2 - (line.top + line.height / 2))).toBeLessThanOrEqual(2);
    }
    const red = (el: Element) => {
      const [r, g, b] = rgba(getComputedStyle(el).backgroundColor);
      return r > 1.5 * Math.max(g, b);
    };
    expect([red(long), red(short)]).toEqual([true, false]);
    expect(linesOf(short)).toHaveLength(1);
    expect(short.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
  });

  test.each(["viewer", "easy_viewer"] as const)(
    "a %s: the due pass and the next appointment as text, no Given all",
    async (role) => {
      await open(role);
      await waitUntil(() => !!now()?.querySelector("[data-easy-due]"), "the due pass");
      await expect
        .poll(() => now()?.querySelector("[data-easy-due]")?.textContent)
        .toMatch(/^(Due now|Overdue): Evening · 2 medications$/);
      await expect.poll(nextLines).toEqual(["Visit with Dr. Lark", expect.stringMatching(TIME)]);
      // No Given all: the one button is the next appointment's, which opens the list (B-191).
      expect(
        [...(now()?.querySelectorAll("button") ?? [])].map((b) => b.getAttribute("aria-expanded")),
      ).toEqual(["false"]);
    },
  );

  test("nothing due and nothing ahead: no Upcoming heading", async () => {
    const device = await open("caretaker", []);
    await waitUntil(() => !!document.querySelector("[data-easy-timeline]"), "the easy view");
    await device.settle();
    expect(now()?.querySelector("h2") ?? null).toBeNull();
    expect(give()).toHaveLength(0);
  });
});

describe("the next appointment opens the next five upcoming items", () => {
  // Seven upcoming items. Upcoming's order: the all-day todo due today
  // first (before today's timed items, or in today's section before
  // tomorrow's), then the rest by time; the last two are past the five.
  const FAX = todo({ title: "Fax the form", dueOn: localDate(new Date(), TEST_TIME_ZONE) });
  const CALL = fx.event({ title: "Call about the walker", occurredAt: hoursAhead(3) });
  const THERAPY = fx.event({ title: "Physical therapy", occurredAt: hoursAhead(50) });
  const EYE = fx.event({ title: "Eye exam", occurredAt: hoursAhead(74) });
  const DENTAL = fx.event({ title: "Dental cleaning", occurredAt: hoursAhead(98) });
  const HEARING = fx.event({ title: "Hearing check", occurredAt: hoursAhead(122) });
  // Given out of order.
  const SEVEN = [HEARING, EYE, VISIT, FAX, DENTAL, THERAPY, CALL];

  const toggle = () => page.getByRole("button", { name: /^Call about the walker/ });
  const list = () => document.querySelector<HTMLElement>("[data-easy-upcoming]");
  const items = () => [...(list()?.querySelectorAll<HTMLLIElement>("[data-easy-upcoming-item]") ?? [])];
  const titleOf = (li: Element) =>
    li.querySelector("[data-easy-upcoming-title], [data-todo-title]")?.textContent;
  const titles = () => items().map(titleOf);
  const itemLink = (title: string) =>
    items()
      .find((li) => titleOf(li) === title)!
      .querySelector("a")!;

  test("a tap opens the next five in Upcoming's order without navigating; See all with the count; a second tap closes it", async () => {
    const device = await open("caretaker", SEVEN);
    await expect.element(toggle()).toBeVisible();
    // The next appointment: the soonest timed entry.
    const [name, when, ...rest] = [...toggle().element().querySelectorAll("span > span")];
    expect(name?.textContent).toBe("Call about the walker");
    expect(when?.textContent).toMatch(TIME);
    expect(rest).toEqual([]);
    const top = when?.getBoundingClientRect().top;
    expect(top).toBeGreaterThanOrEqual(name?.getBoundingClientRect().bottom ?? Infinity);
    await expect.element(toggle()).toHaveAttribute("aria-expanded", "false");
    expect(list()?.hasAttribute("data-open")).toBe(false);
    // Nothing mounts (and no query runs) before the first open.
    expect(items()).toHaveLength(0);

    await userEvent.click(toggle());
    expect(device.location()).toBe(URL);
    await expect.element(toggle()).toHaveAttribute("aria-expanded", "true");
    expect(toggle().element().getAttribute("aria-controls")).toBe(list()!.id);
    await waitUntil(() => items().length > 0, "the list");
    expect(list()?.hasAttribute("data-open")).toBe(true);
    expect(list()?.inert).toBe(false);
    expect(titles()).toEqual([
      "Fax the form",
      "Call about the walker",
      "Visit with Dr. Lark",
      "Physical therapy",
      "Eye exam",
    ]);
    // Each says when.
    expect(items()[0]?.textContent).toContain("Due today");
    expect(items()[2]?.textContent).toMatch(/^Visit with Dr\. Lark.+\d:\d\d [AP]M$/);

    // A second tap closes it: the list stays mounted, out of the tab order.
    await userEvent.click(toggle());
    await expect.element(toggle()).toHaveAttribute("aria-expanded", "false");
    expect(list()?.hasAttribute("data-open")).toBe(false);
    expect(list()?.inert).toBe(true);
    expect(items()).toHaveLength(5);

    // Open again: See all goes to the Planner.
    await userEvent.click(toggle());
    await expect.poll(() => list()?.inert).toBe(false);
    await userEvent.click(page.getByRole("link", { name: "See all 7 upcoming", exact: true }));
    await expect.element(page.getByRole("heading", { name: "Planner page" })).toBeVisible();
    expect(device.location()).toBe(appUrls.planner(TEST_GROUP.id));
  });

  test("a tap on an item opens its page: an entry's, or a todo's", async () => {
    const device = await open("caretaker", SEVEN);
    await userEvent.click(toggle());
    await waitUntil(() => items().length === 5, "the list");
    expect(itemLink("Fax the form").getAttribute("href")).toBe(appUrls.todo(TEST_GROUP.id, FAX.id));
    await userEvent.click(itemLink("Visit with Dr. Lark"));
    await expect.element(page.getByRole("heading", { name: "Entry page" })).toBeVisible();
    expect(device.location()).toBe(appUrls.entry(TEST_GROUP.id, VISIT.id));
  });

  test("a parent's tree on its day, and its step's branch under the dimmed parent on the step's; no ticks (todo-subtasks-3)", async () => {
    const today = localDate(new Date(), TEST_TIME_ZONE);
    const TRIP = todo({ title: "Plan the trip", dueOn: addDays(today, 3) });
    const VAN = todo({ title: "Book the van", dueOn: today, parentId: TRIP.id });
    const BAG = todo({ title: "Pack the bag", parentId: TRIP.id });
    await open("caretaker", [VISIT, TRIP, VAN, BAG]);
    await userEvent.click(page.getByRole("button", { name: /^Visit with Dr\. Lark/ }));
    const item = (day: string) => list()?.querySelector(`[data-easy-upcoming-item="tree:${TRIP.id}:${day}"]`);
    await waitUntil(() => !!item(today) && !!item(addDays(today, 3)), "the trip's two days");
    // Today: the step's branch, its parent a dimmed context row.
    const branch = item(today)!;
    expect(branch.querySelector(`[data-todo="${TRIP.id}"]`)?.getAttribute("data-todo-look")).toBe("context");
    expect(branch.querySelector(`[data-todo="${VAN.id}"]`)?.getAttribute("data-todo-look")).toBe("easy");
    expect(branch.querySelector(`[data-todo="${BAG.id}"]`)).toBeNull();
    // Its day: the whole tree in the easy look, the steps under the parent.
    const whole = item(addDays(today, 3))!;
    expect(
      [...whole.querySelectorAll<HTMLElement>("[data-todo]")].map((row) => [
        row.querySelector("[data-todo-title]")?.textContent,
        row.dataset.todoLook,
      ]),
    ).toEqual(
      expect.arrayContaining([
        ["Plan the trip", "easy"],
        ["Book the van", "easy"],
        ["Pack the bag", "easy"],
      ]),
    );
    expect(whole.querySelector(`[data-todo="${TRIP.id}"]`)?.closest("li")?.textContent).toContain(
      "Pack the bag",
    );
    // Three of them, all listed: no count.
    await expect.element(page.getByRole("link", { name: "See all", exact: true })).toBeVisible();
    // The list only shows: no ticks.
    expect(list()?.querySelectorAll("input[type=checkbox]")).toHaveLength(0);
  });
});
