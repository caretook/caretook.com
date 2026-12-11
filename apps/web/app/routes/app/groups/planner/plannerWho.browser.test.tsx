import type { GroupRole } from "../../../../../test/fixtures";

import { common, entryMembers as words } from "@caretook/data/i18n";
import { todoWho } from "@caretook/data/labels/filters";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { entryMember, entryNeed, recordTag, tag, TEST_USER, todo } from "../../../../../test/fixtures";
import { fixClock, found } from "../../../../../test/found";
import { sheetFits } from "../../../../../test/sheet";
import {
  CARDIOLOGY,
  DENTIST,
  EYES_NEW,
  EYES_OLD,
  HOSPICE,
  itemEl,
  NOW,
  NURSE,
  openPlanner,
  PAST_URL,
  PLANNER_URL,
  RIDE,
  SAM,
  THERAPY,
  titlesListed,
  TODOS_URL,
} from "./plannerWorld";
import { emptyUpcomingText } from "./upcomingFilters";

// Upcoming's "Assigned to" filter (`?who=`) on the test device: which events
// and todos each choice lists, with the other filters, its chip and Clear,
// the tabs it goes to and back from, the easy roles, and a claim that takes
// a row out of the list. The rules are upcomingFilters' and todoList's unit
// tests. The device is offline throughout. Every name is made up.

const fill = (text: string, values: Record<string, string>) =>
  text.replace(/\{\{(\w+)\}\}/g, (_, key: string) => values[key] ?? "");

const URGENT = tag("Urgent");
const JUDY = "Judy Lark";
const FREE = todo({ title: "Call the pharmacy", dueOn: "2026-11-19" });
const MINE = todo({ title: "Pick up the walker", dueOn: "2026-11-19", assigneeId: TEST_USER.id });
const SAMS = todo({ title: "Fax the form", dueOn: "2026-11-19", assigneeId: SAM.id });
const TYPED = todo({ title: "Water the plants", dueOn: "2026-11-19", assigneeName: JUDY });
const MOVE = todo({ title: "Get ready for the move", dueOn: "2026-11-20", assigneeId: SAM.id });
const PACK = todo({ title: "Pack the kitchen", dueOn: "2026-11-20", parentId: MOVE.id });
const BOXES = todo({
  title: "Order boxes",
  dueOn: "2026-11-20",
  parentId: MOVE.id,
  assigneeId: TEST_USER.id,
});
const TODOS = [FREE, MINE, SAMS, TYPED, MOVE, PACK, BOXES];

const on = (entryId: string, userId: string) => entryMember(entryId, "driver", { userId }, { claimed: 1 });
/** Two events with an open role (one of mine, one of Sam's), one Sam fills, one I do, and cancelled ones. */
const EXTRA = [
  entryNeed(CARDIOLOGY.id, "driver"),
  entryNeed(HOSPICE.id, "driver"),
  entryNeed(RIDE.id, "driver"),
  on(RIDE.id, SAM.id),
  entryNeed(THERAPY.id, "driver"),
  on(THERAPY.id, TEST_USER.id),
  entryNeed(DENTIST.id, "driver"),
  entryMember(DENTIST.id, "going", { userId: TEST_USER.id }),
  entryNeed(EYES_OLD.id, "driver"),
  // On an event that needs nobody, in a role I was given.
  entryMember(EYES_NEW.id, "phoneSupport", { userId: TEST_USER.id }),
  ...TODOS,
  URGENT,
  recordTag(URGENT.id, CARDIOLOGY.id),
  recordTag(URGENT.id, THERAPY.id),
  recordTag(URGENT.id, FREE.id, "todoId"),
];

type Todo = { id: string };
const todosListed = () =>
  [...document.querySelectorAll<HTMLElement>("main [data-upcoming-list] [data-todo]")]
    .map((el) => el.dataset.todo)
    .sort();
const lookOf = (t: Todo) =>
  document.querySelector<HTMLElement>(`main [data-todo="${t.id}"]`)?.dataset.todoLook;
const shows = async (events: { id: string }[], todos: Todo[]) => {
  await expect.poll(titlesListed).toEqual(events.map((e) => e.id));
  await expect.poll(todosListed).toEqual(todos.map((t) => t.id).sort());
};
const ALL_EVENTS = [NURSE, THERAPY, CARDIOLOGY, HOSPICE, RIDE, DENTIST, EYES_OLD, EYES_NEW];
const MY_EVENTS = [THERAPY, DENTIST, EYES_NEW];
const OPEN_EVENTS = [CARDIOLOGY, HOSPICE];

const filterButton = () => page.getByRole("button", { name: /^Filter(, \d+ on)?$/ });
/** Opens Upcoming's filter sheet, taps each option in turn and closes it. */
const choose = async (...options: string[]) => {
  await expect.element(filterButton()).toBeVisible();
  await userEvent.click(filterButton());
  const sheet = page.getByRole("dialog", { name: "Filter the Planner" });
  await expect.element(sheet).toBeVisible();
  await sheetFits();
  for (const option of options)
    await userEvent.click(sheet.getByRole("button", { name: option, exact: true }));
  await userEvent.keyboard("{Escape}");
  await expect.element(sheet).not.toBeInTheDocument();
};
/** The chips of the filters on, by their labels. */
const chips = () =>
  [...document.querySelectorAll("main [data-active-filter]")].map((c) => c.textContent?.trim());
const tab = (label: string) =>
  found(() =>
    [
      ...document.querySelectorAll<HTMLAnchorElement>(
        'main nav[aria-label="Upcoming, past, todos or tags"] a',
      ),
    ].find((a) => a.textContent?.trim() === label),
  );
const goTo = async (label: string) => {
  await userEvent.click(await tab(label));
  await expect.poll(async () => (await tab(label)).getAttribute("aria-current")).toBe("page");
};

const open = (query: string, role: GroupRole = "owner") =>
  openPlanner({ url: `${PLANNER_URL}${query}`, role, extra: EXTRA });

beforeEach(() => fixClock(NOW));
afterEach(() => vi.useRealTimers());

describe("what each choice lists", () => {
  test("Needs someone: an open role and an unassigned todo; not a filled, cancelled or typed-name one; ancestors dimmed", async () => {
    await open("?who=unassigned");
    await shows(OPEN_EVENTS, [FREE, MOVE, PACK]);
    expect(lookOf(MOVE)).toBe("context");
    expect(lookOf(PACK)).not.toBe("context");
  });

  test("Assigned to me: any role I hold, a cancelled event's too, and my todos, ancestors dimmed", async () => {
    await open("?who=mine");
    await shows(MY_EVENTS, [MINE, MOVE, BOXES]);
    expect(lookOf(MOVE)).toBe("context");
    expect(lookOf(BOXES)).not.toBe("context");
  });

  test("an unknown one is everyone", async () => {
    await open("?who=nobody");
    await shows(ALL_EVENTS, TODOS);
    expect(chips()).toEqual([]);
  });

  test("an empty list says whose", async () => {
    await open("?who=unassigned&q=zzz");
    await expect
      .element(page.getByText(emptyUpcomingText("all", null, "zzz", null, "unassigned")))
      .toBeVisible();
  });
});

describe("with the other filters", () => {
  const cases: [string, { id: string }[], Todo[]][] = [
    ["who=unassigned&kind=event", OPEN_EVENTS, []],
    ["who=unassigned&tag=URGENT", [CARDIOLOGY], [FREE]],
    ["who=unassigned&author=SAM", [HOSPICE], []],
    ["who=unassigned&q=pack", [], [MOVE, PACK]],
    ["who=unassigned&subtasks=own", OPEN_EVENTS, [FREE, PACK]],
    ["who=mine&tag=URGENT", [THERAPY], []],
  ];
  test.each(cases)("%s", async (query, events, todos) => {
    await open(`?${query.replace("URGENT", URGENT.id).replace("SAM", SAM.id)}`);
    await shows(events, todos);
  });
});

describe("the sheet, the chip and the tabs", () => {
  test("a choice goes in the URL with its chip, counted; the chip drops it alone, Clear all every one", async () => {
    const device = await open("?kind=event");
    await choose(todoWho.unassigned);
    await expect.poll(() => chips()).toEqual(["Events", todoWho.unassigned]);
    await shows(OPEN_EVENTS, []);
    await expect.element(filterButton()).toHaveAccessibleName("Filter, 2 on");
    await userEvent.click(page.getByRole("button", { name: `${todoWho.unassigned}: clear this filter` }));
    await expect.poll(() => device.location()).toBe(`${PLANNER_URL}?kind=event`);
    await shows(ALL_EVENTS, []);

    await choose(todoWho.mine);
    await shows(MY_EVENTS, []);
    await userEvent.click(page.getByRole("button", { name: common.text.kit.filterSheet.clearAll }));
    await expect.poll(() => device.location()).toBe(PLANNER_URL);
    await shows(ALL_EVENTS, TODOS);
    expect(chips()).toEqual([]);
  });

  test("it stays on to Past, which ignores it, and back; and to Todos and back", async () => {
    const device = await open("?who=mine");
    await shows(MY_EVENTS, [MINE, MOVE, BOXES]);
    await goTo("Past");
    await expect.poll(() => device.location()).toBe(`${PAST_URL}?who=mine`);
    await expect.poll(() => titlesListed().length).toBeGreaterThan(3);
    // Past's filter sheet has no Assigned to: no chip.
    expect(document.querySelector('main ul[aria-label="Filters on"]')).toBeNull();
    await goTo("Upcoming");
    await expect.poll(() => device.location()).toBe(`${PLANNER_URL}?who=mine`);
    await shows(MY_EVENTS, [MINE, MOVE, BOXES]);

    await goTo("Todos");
    await expect.poll(() => device.location()).toBe(`${TODOS_URL}?who=mine`);
    // Todos shows it as its filter sheet's chip.
    await expect
      .poll(() =>
        [...document.querySelectorAll("main [data-active-filter]")].map((c) => c.textContent?.trim()),
      )
      .toEqual([todoWho.mine]);
    await goTo("Upcoming");
    await expect.poll(() => device.location()).toBe(`${PLANNER_URL}?who=mine`);
    await shows(MY_EVENTS, [MINE, MOVE, BOXES]);
  });

  test.each<GroupRole>(["easy_viewer", "easy_helper"])(
    "%s: no filter, and a typed one is ignored",
    async (role) => {
      await open("?who=unassigned", role);
      await shows(ALL_EVENTS, TODOS);
      expect(filterButton().query()).toBeNull();
      expect(chips()).toEqual([]);
    },
  );
});

describe("under Needs someone", () => {
  test.each<GroupRole>(["viewer", "caretaker"])(
    "%s: taking the last open role drops the row, and Undo puts it back",
    async (role) => {
      const device = await open("?who=unassigned", role);
      const CLAIM = () => itemEl(CARDIOLOGY.id)?.querySelector<HTMLElement>("[data-claim]");
      await userEvent.click(await found(CLAIM));
      await expect.poll(titlesListed).toEqual([HOSPICE.id]);
      const toast = page.getByRole("alertdialog", {
        name: fill(words.text.claim.claimed, { role: words.text.roles.driver }),
      });
      await userEvent.click(toast.getByRole("button", { name: "Undo" }));
      await expect.poll(titlesListed).toEqual([CARDIOLOGY.id, HOSPICE.id]);
      await found(CLAIM);
      expect(
        await device.query("SELECT id FROM timeline_entry_member WHERE entry_id = ?", [CARDIOLOGY.id]),
      ).toEqual([]);
    },
  );
});
