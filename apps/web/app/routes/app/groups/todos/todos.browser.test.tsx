import type { DeviceRoute } from "../../../../../test/device";
import type { GroupRole } from "../../../../../test/fixtures";

import { afterEach, describe, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import * as editSheet from "./edit/route";
import * as newSheet from "./new/route";
import * as todosRoute from "./route";
import * as todoPage from "../todo/route";
import { blankPart, dayPart, typeDay } from "../../../../../test/dayField";
import { renderWithDevice } from "../../../../../test/device";
import { holdTags, storedTags } from "../../../../../test/heldTags";
import { holdTimers, shortHold } from "../../../../../test/holdTimers";
import { LEAVE_MS, TICK_HOLD_MS } from "~/lib/core/useHold";
import { pageHeader } from "../../../../../test/pageHeader";
import { found, TEST_NOW } from "../../../../../test/found";
import {
  fx,
  hoursAgo,
  recordTag,
  tag,
  todo,
  TEST_GROUP,
  TEST_TIME_ZONE,
  TEST_USER,
} from "../../../../../test/fixtures";
import { clearTodoUndo } from "~/lib/todos/todoUndo";
import { emptyTodosText } from "~/lib/todos/todoList";
import { formatOrList } from "~/lib/core/format";
import { pickTime } from "../../../../../test/timeSelect";
import { requiredLabels } from "../../../../../test/required";
import { addDays, localDate } from "@caretook/data/domain";
import { todoWho } from "@caretook/data/labels/filters";
import { common } from "@caretook/data/i18n";
import { textOf } from "~/lib/i18n/text";
import { sheetFits } from "../../../../../test/sheet";

// The Planner's Todos tab (under the Planner header): the list's filter sheet, sections, ticks with
// Undo, Done with Reopen, what viewers see, and the add and edit sheets with
// their guards. The service's own rules are integration tests.

const BASE = "/app/groups/:groupId/todos";
const ROUTES: DeviceRoute[] = [
  {
    path: BASE,
    module: todosRoute,
    children: [
      { path: `${BASE}/new`, module: newSheet },
      { path: `${BASE}/:todoId/edit`, module: editSheet },
    ],
  },
  { path: `${BASE}/:todoId`, module: todoPage },
];
const LIST = `/app/groups/${TEST_GROUP.id}/todos`;

const today = localDate(new Date(TEST_NOW), TEST_TIME_ZONE);
const day = (n: number) => addDays(today, n);

const SAM_ID = "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f7a02";
const SAM = fx.person({ id: SAM_ID, name: "Sam Okafor", role: "caretaker" });

const world = () => [
  SAM,
  todo({
    id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f7b01",
    title: "Call the pharmacy",
    dueOn: day(-2),
    assigneeId: TEST_USER.id,
  }),
  todo({
    id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f7b02",
    title: "Pick up the walker",
    dueOn: today,
    assigneeId: TEST_USER.id,
  }),
  todo({
    id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f7b03",
    title: "Fax the form",
    dueOn: day(3),
    assigneeId: SAM_ID,
  }),
  todo({
    id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f7b04",
    title: "Drive to physio",
    dueOn: day(1),
    assigneeName: "Aunt May",
  }),
  todo({ id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f7b05", title: "Sort the batteries" }),
  todo({
    id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f7b06",
    title: "Book the eye exam",
    assigneeId: SAM_ID,
    createdAt: hoursAgo(1),
    doneAt: hoursAgo(1 / 60),
    doneBy: SAM_ID,
  }),
];

const open = (role: GroupRole = "owner", url = LIST, fixtures = world()) =>
  renderWithDevice({ route: ROUTES, url, role, fixtures });

/** The header's Add menu, then Todo: the add sheet. */
const addTodo = async () => {
  await userEvent.click(page.getByRole("button", { name: "Add", exact: true }));
  await userEvent.click(page.getByRole("menuitem", { name: "Todo" }));
};

const titles = (section: string) =>
  [...document.querySelectorAll(`[data-todo-section="${section}"] [data-todo-title]`)].map((el) =>
    el.textContent?.trim(),
  );
const ticks = () => [...document.querySelectorAll<HTMLInputElement>("main [data-todo-tick]")];
/** The Filter button, by its exact name: the sheet ("Filter todos") and the chips ("Filters on") are named alike. */
const filterButton = () => page.getByRole("button", { name: /^Filter(, \d+ on)?$/ });
const sheet = () => page.getByRole("dialog", { name: "Filter todos" });
const choice = (label: string) => sheet().getByRole("button", { name: label, exact: true });
const openFilters = async () => {
  await expect.element(filterButton()).toBeVisible();
  await userEvent.click(filterButton());
  await expect.element(sheet()).toBeVisible();
  await sheetFits();
};
/** A section's choices in the open sheet, in order; null when the section isn't there. */
const offered = (title: string) => {
  const list = sheet().getByRole("list", { name: title, exact: true }).query();
  return list && [...list.querySelectorAll("button")].map((b) => b.textContent?.trim());
};
/** The labels of the chips on under the bar. */
const chips = () =>
  [...document.querySelectorAll("main [data-active-filter]")].map((c) => c.textContent?.trim());
const chip = (label: string) => page.getByRole("button", { name: `${label}: clear this filter` });
const resultLine = (count: number) =>
  page.getByText(textOf(common)("kit.activeFilters.result.todos", { count }));
const openTitles = () =>
  [...document.querySelectorAll("[data-todo-section]:not([data-todo-section=done]) [data-todo-title]")].map(
    (el) => el.textContent?.trim(),
  );

/** The tick's Undo toast, by its message ("Done: Call the pharmacy"). */
const undoToast = (message: string) => page.getByRole("alertdialog", { name: message });
const undoIn = (message: string) => undoToast(message).getByRole("button", { name: "Undo" });
const TOAST = () => document.querySelector("[data-todo-undo-toast]");

afterEach(() => {
  vi.restoreAllMocks();
  clearTodoUndo();
});

describe("the todo list", () => {
  test("opens on Everyone even with open todos of my own, in sections, with no count and no chip", async () => {
    const device = await open();
    await expect.element(page.getByRole("heading", { name: "Planner", level: 1 })).toBeInTheDocument();
    expect(pageHeader()).toEqual({ h1: "Planner", namesRecipient: false, viewerNote: false });
    await expect
      .element(
        page
          .getByRole("navigation", { name: "Upcoming, past, todos or tags" })
          .getByRole("link", { name: "Todos" }),
      )
      .toHaveAttribute("aria-current", "page");
    await expect.poll(() => titles("undated")).toEqual(["Sort the batteries"]);
    await expect.poll(() => titles("overdue")).toEqual(["Call the pharmacy"]);
    await expect.poll(() => titles("today")).toEqual(["Pick up the walker"]);
    await expect.poll(() => titles(day(1))).toEqual(["Drive to physio"]);
    await expect.poll(() => titles(day(3))).toEqual(["Fax the form"]);
    await expect.element(page.getByText("Overdue · 2 days")).toBeInTheDocument();
    // A typed name is the neutral avatar's initials, named for them.
    const typed = document.querySelector('[data-todo-section] [data-todo-assignee="name"]');
    expect(typed?.getAttribute("aria-label")).toBe("Aunt May");
    expect(typed?.textContent).toBe("AM");
    // A member's is their own avatar, named for them, and no name badge.
    const sams = document.querySelector('[data-todo="7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f7b03"]');
    const avatar = sams?.querySelector('[data-todo-assignee="member"]');
    expect(avatar?.getAttribute("aria-label")).toBe("Sam Okafor");
    expect(avatar?.querySelector("[data-avatar-neutral]")).toBeNull();
    expect(sams?.textContent).not.toContain("Sam Okafor");

    await expect.element(filterButton()).toHaveAccessibleName("Filter");
    expect(document.querySelector("main [data-active-filter]")).toBeNull();
    expect(device.location()).toBe(LIST);

    // Assigned to, then Subtasks: nothing chosen is everyone, in their trees.
    await openFilters();
    for (const [title, labels] of [
      ["Assigned to", [todoWho.mine, todoWho.unassigned]],
      ["Steps", ["On their own"]],
    ] as const) {
      const list = sheet().getByRole("list", { name: title });
      await expect.element(list).toBeVisible();
      expect([...list.element().querySelectorAll("button")].map((b) => b.textContent?.trim())).toEqual(
        labels,
      );
    }
    expect(document.querySelectorAll('[role="dialog"] [aria-pressed="true"]')).toHaveLength(0);
    await userEvent.keyboard("{Escape}");
    await expect.element(sheet()).not.toBeInTheDocument();
    await expect.element(filterButton()).toHaveFocus();
  });

  test("each section's rows sit in one box on the card's fill, ticks 12px in; a section of only ticked rows folds away", async () => {
    shortHold(TICK_HOLD_MS, LEAVE_MS);
    await open();
    await expect.poll(() => titles("today")).toEqual(["Pick up the walker"]);
    await expect.poll(() => titles("done")).toEqual(["Book the eye exam"]);
    const probe = document.body.appendChild(document.createElement("div"));
    probe.style.backgroundColor = "var(--color-base-100)";
    const card = getComputedStyle(probe).backgroundColor;
    probe.remove();
    const sections = [...document.querySelectorAll<HTMLElement>("[data-todo-section]")];
    expect(sections).toHaveLength(6);
    for (const section of sections) {
      const boxes = section.querySelectorAll<HTMLElement>("[data-todo-tree]");
      expect(boxes).toHaveLength(1);
      const box = boxes[0]!;
      const style = getComputedStyle(box);
      expect(style.backgroundColor).toBe(card);
      expect(style.borderTopWidth).toBe("1px");
      expect(style.borderLeftWidth).toBe("1px");
      const tick = box.querySelector("[data-todo-tick]")!.getBoundingClientRect();
      const edge = box.getBoundingClientRect();
      expect(tick.left - edge.left - box.clientLeft).toBeCloseTo(12, 0);
    }

    await userEvent.click(page.getByRole("checkbox", { name: "Mark “Pick up the walker” done" }));
    await expect.poll(() => document.querySelector('[data-todo-section="today"]')).toBeNull();
  });

  test("Assigned to picks one and clears on a second tap, showing its chip and the count of todos shown; Needs someone isn't a typed name's", async () => {
    const device = await open();
    await expect.poll(() => titles(day(1))).toEqual(["Drive to physio"]);

    await openFilters();
    await userEvent.click(choice(todoWho.mine));
    await expect.poll(openTitles).toEqual(["Call the pharmacy", "Pick up the walker"]);
    expect(device.location()).toBe(`${LIST}?who=mine`);
    await expect.element(filterButton()).toHaveAccessibleName("Filter, 1 on");
    await expect.poll(() => chips()).toEqual([todoWho.mine]);
    await expect.element(resultLine(2)).toBeVisible();

    // A second pick replaces the first; a second tap on it turns it off.
    await userEvent.click(choice(todoWho.unassigned));
    await expect.poll(openTitles).toEqual(["Sort the batteries"]);
    expect(device.location()).toBe(`${LIST}?who=unassigned`);
    await expect.poll(() => titles("done")).toEqual([]);
    await userEvent.click(choice(todoWho.unassigned));
    await expect.poll(() => titles(day(3))).toEqual(["Fax the form"]);
    expect(device.location()).toBe(LIST);
    await expect.poll(() => chips()).toEqual([]);

    // A chip's x goes back to everyone.
    await userEvent.click(choice(todoWho.mine));
    await userEvent.keyboard("{Escape}");
    await userEvent.click(chip(todoWho.mine));
    await expect.poll(() => titles(day(1))).toEqual(["Drive to physio"]);
    expect(device.location()).toBe(LIST);
    await expect.element(filterButton()).toHaveAccessibleName("Filter");
  });

  test("two tags show the todos with either, both in the link", async () => {
    const urgent = tag("Urgent");
    const knee = tag("Knee");
    const tagged = [
      urgent,
      knee,
      recordTag(urgent.id, "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f7b01", "todoId"),
      recordTag(knee.id, "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f7b03", "todoId"),
    ];
    const device = await open("owner", LIST, [...world(), ...tagged]);
    await expect.poll(() => titles("undated")).toEqual(["Sort the batteries"]);

    await openFilters();
    await userEvent.click(choice("Urgent"));
    await expect.poll(openTitles).toEqual(["Call the pharmacy"]);
    await userEvent.click(choice("Knee"));
    await expect.poll(openTitles).toEqual(["Call the pharmacy", "Fax the form"]);
    expect(device.location()).toBe(`${LIST}?tag=${urgent.id}&tag=${knee.id}`);
    await expect.element(filterButton()).toHaveAccessibleName("Filter, 1 on");
    await expect.element(resultLine(2)).toBeVisible();
    await userEvent.keyboard("{Escape}");
  });

  test("two tags chosen with nothing matching: the empty text says or", async () => {
    const urgent = tag("Urgent");
    const knee = tag("Knee");
    await open("owner", `${LIST}?tag=${urgent.id}&tag=${knee.id}`, [...world(), urgent, knee]);
    await expect
      .element(page.getByText(emptyTodosText("everyone", "", formatOrList(["Urgent", "Knee"]))))
      .toBeVisible();
  });

  test("an old ?who=mine&tag= link lists as before, and an unknown tag drops", async () => {
    const urgent = tag("Urgent");
    const tagged = [
      urgent,
      recordTag(urgent.id, "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f7b01", "todoId"),
      recordTag(urgent.id, "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f7b03", "todoId"),
    ];
    await open("owner", `${LIST}?who=mine&tag=${urgent.id}&tag=not-a-tag`, [...world(), ...tagged]);
    await expect.poll(openTitles).toEqual(["Call the pharmacy"]);
    await expect.element(filterButton()).toHaveAccessibleName("Filter, 2 on");
    await expect.poll(() => chips()).toEqual([todoWho.mine, "Urgent"]);
  });

  describe("the tags the sheet offers", () => {
    const PHARMACY_ID = "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f7b01";
    const EYE_EXAM_ID = "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f7b06";
    const REFILL_ID = "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f7b07";
    const knee = tag("Knee");
    const urgent = tag("Urgent");
    /** A subtask of mine: Sam's, tagged Knee; its parent is tagged Urgent. */
    const withSubtask = (v: Parameters<typeof todo>[0] = {}) => [
      ...world(),
      todo({
        id: REFILL_ID,
        title: "Ask for a refill",
        parentId: PHARMACY_ID,
        assigneeId: SAM_ID,
        ...v,
      }),
      knee,
      urgent,
      recordTag(urgent.id, PHARMACY_ID, "todoId"),
      recordTag(knee.id, REFILL_ID, "todoId"),
    ];

    test("one on no todo isn't there, one only on a done todo is, and with one on the others in use stay", async () => {
      await open("owner", LIST, [
        ...world(),
        knee,
        urgent,
        tag("Spare"),
        recordTag(urgent.id, PHARMACY_ID, "todoId"),
        recordTag(knee.id, EYE_EXAM_ID, "todoId"),
      ]);
      await openFilters();
      await expect.poll(() => offered("Tag")).toEqual(["Knee", "Urgent"]);
      await userEvent.click(choice("Urgent"));
      await expect.poll(openTitles).toEqual(["Call the pharmacy"]);
      expect(offered("Tag")).toEqual(["Knee", "Urgent"]);
    });

    test("with Mine on, one only on someone else's subtask under a todo of mine isn't there", async () => {
      await open("owner", LIST, withSubtask());
      await openFilters();
      await expect.poll(() => offered("Tag")).toEqual(["Knee", "Urgent"]);
      await userEvent.click(choice(todoWho.mine));
      await expect.poll(openTitles).toEqual(["Call the pharmacy", "Ask for a refill", "Pick up the walker"]);
      await expect.poll(() => offered("Tag")).toEqual(["Urgent"]);
    });

    test("one only on a done subtask of an open parent isn't there in the trees, and is with Subtasks On their own", async () => {
      await open("owner", LIST, withSubtask({ doneAt: hoursAgo(1), doneBy: SAM_ID }));
      await openFilters();
      await expect.poll(() => offered("Tag")).toEqual(["Urgent"]);
      await userEvent.click(choice("On their own"));
      await expect.poll(() => offered("Tag")).toEqual(["Knee", "Urgent"]);
    });

    test("a search that matches nothing leaves Tag out, and Assigned to and Subtasks whole", async () => {
      await open("owner", `${LIST}?q=zzzz`, withSubtask());
      await expect.poll(openTitles).toEqual([]);
      await openFilters();
      await expect.poll(() => offered("Tag")).toBeNull();
      expect(offered("Assigned to")).toEqual([todoWho.mine, todoWho.unassigned]);
      expect(offered("Steps")).toEqual(["On their own"]);
    });
  });

  test("Subtasks On their own lists each subtask on its own row with Part of, and a second tap puts it back in its tree", async () => {
    const SUBTASK = "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f7b07";
    const subtask = todo({
      id: SUBTASK,
      title: "Find the fax number",
      parentId: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f7b03",
    });
    const device = await open("owner", LIST, [...world(), subtask]);
    await expect.poll(() => titles(day(3))).toEqual(["Fax the form", "Find the fax number"]);

    await openFilters();
    await userEvent.click(choice("On their own"));
    await expect.poll(() => device.location()).toBe(`${LIST}?subtasks=own`);
    await expect.poll(() => titles(day(3))).toEqual(["Fax the form"]);
    expect(titles("undated").sort()).toEqual(["Find the fax number", "Sort the batteries"]);
    expect(document.querySelector(`[data-todo="${SUBTASK}"] [data-todo-part-of]`)?.textContent).toBe(
      "Part of Fax the form",
    );
    await expect.poll(() => chips()).toEqual(["On their own"]);
    await expect.element(resultLine(7)).toBeVisible();

    await userEvent.click(choice("On their own"));
    await expect.poll(() => device.location()).toBe(LIST);
    await expect.poll(() => titles(day(3))).toEqual(["Fax the form", "Find the fax number"]);
  });

  test("the choice survives a reload (?who=) and the add sheet opening and closing", async () => {
    const device = await open("owner", `${LIST}?who=mine`);
    await expect.poll(openTitles).toEqual(["Call the pharmacy", "Pick up the walker"]);
    await expect.element(filterButton()).toHaveAccessibleName("Filter, 1 on");
    await expect.poll(() => chips()).toEqual([todoWho.mine]);
    await openFilters();
    await expect.element(choice(todoWho.mine)).toHaveAttribute("aria-pressed", "true");
    await userEvent.keyboard("{Escape}");
    await expect.element(sheet()).not.toBeInTheDocument();

    await addTodo();
    const dialog = page.getByRole("dialog", { name: "Add a todo" });
    await expect.element(dialog).toBeInTheDocument();
    expect(device.location()).toBe(`${LIST}/new?who=mine`);
    await userEvent.click(dialog.getByRole("button", { name: "Cancel" }));
    await expect.element(dialog).not.toBeInTheDocument();
    await expect.poll(() => device.location()).toBe(`${LIST}?who=mine`);
    await expect.poll(() => openTitles()).toEqual(["Call the pharmacy", "Pick up the walker"]);
    await expect.element(filterButton()).toHaveAccessibleName("Filter, 1 on");
    await expect.poll(() => chips()).toEqual([todoWho.mine]);
  });

  test("a tick completes the todo and shows a toast with its name and Undo, the upload is done-only; both work from the keyboard", async () => {
    shortHold(TICK_HOLD_MS, LEAVE_MS);
    const device = await open();
    await expect
      .element(page.getByRole("checkbox", { name: "Mark “Pick up the walker” done" }))
      .toBeInTheDocument();
    await userEvent.click(page.getByRole("checkbox", { name: "Mark “Pick up the walker” done" }));

    await expect.element(undoToast("Done: Pick up the walker")).toBeInTheDocument();
    expect(TOAST()?.closest("main")).toBeNull();
    await expect.poll(() => titles("today")).toEqual([]);
    await expect.poll(() => titles("done")).toContain("Pick up the walker");
    await expect.element(page.getByText("Done by you · today")).toBeInTheDocument();
    const patch = (await device.queued()).find((w) => w.op === "PATCH");
    expect(Object.keys(patch?.data ?? {}).sort()).toEqual(["done_at", "done_by"]);
    // No Undo line in the page itself.
    expect(document.querySelector("main")?.textContent).not.toContain("Done: Pick up the walker");

    await userEvent.click(undoIn("Done: Pick up the walker"));
    await expect.poll(() => titles("today")).toEqual(["Pick up the walker"]);
    await expect.poll(TOAST).toBeNull();

    // The tick and its toast's Undo take focus and work from the keyboard.
    const tick = page.getByRole("checkbox", { name: "Mark “Pick up the walker” done" });
    (tick.element() as HTMLElement).focus();
    await expect.element(tick).toHaveFocus();
    await userEvent.keyboard(" ");
    await expect.poll(() => titles("today")).toEqual([]);
    const undo = undoIn("Done: Pick up the walker");
    await expect.element(undo).toBeVisible();
    (undo.element() as HTMLElement).focus();
    await expect.element(undo).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    await expect.poll(() => titles("today")).toEqual(["Pick up the walker"]);
    await expect.poll(TOAST).toBeNull();
  });

  test("three quick ticks share one toast, “Done: 3 to-dos”, whose Undo reopens all three", async () => {
    shortHold(TICK_HOLD_MS, LEAVE_MS);
    const device = await open();
    const names = ["Call the pharmacy", "Pick up the walker", "Sort the batteries"];
    await expect.element(page.getByRole("checkbox", { name: `Mark “${names[0]}” done` })).toBeInTheDocument();
    await userEvent.click(page.getByRole("checkbox", { name: `Mark “${names[0]}” done` }));
    await expect.element(undoToast(`Done: ${names[0]}`)).toBeInTheDocument();
    await userEvent.click(page.getByRole("checkbox", { name: `Mark “${names[1]}” done` }));
    await expect.element(undoToast("Done: 2 to-dos")).toBeInTheDocument();
    await userEvent.click(page.getByRole("checkbox", { name: `Mark “${names[2]}” done` }));
    await expect.element(undoToast("Done: 3 to-dos")).toBeInTheDocument();
    // It replaced the earlier toasts rather than stacking behind them.
    await expect.poll(() => document.querySelectorAll("[data-todo-undo-toast]").length).toBe(1);
    await expect.poll(() => titles("done")).toEqual(expect.arrayContaining(names));

    await userEvent.click(undoIn("Done: 3 to-dos"));
    await expect.poll(() => openTitles()).toEqual(expect.arrayContaining(names));
    await expect.poll(TOAST).toBeNull();
    // The Undo used, the queue holds none of the earlier toasts either.
    expect(document.querySelector("[data-toast]")).toBeNull();
    await expect
      .poll(() =>
        device.query<{ done: number }>(
          `SELECT done_at IS NOT NULL AS done FROM todo WHERE title IN (${names.map(() => "?").join(", ")})`,
          names,
        ),
      )
      .toEqual([{ done: 0 }, { done: 0 }, { done: 0 }]);
  });

  test("ticks at the same points down the list land on their own rows while the lists catch up, and the rows then move together", async () => {
    const holds = holdTimers(TICK_HOLD_MS);
    const device = await open();
    const names = ["Call the pharmacy", "Pick up the walker", "Drive to physio"];
    const points = names.map((name) => {
      const box = page.getByRole("checkbox", { name: `Mark “${name}” done` }).element();
      const { x, y, width, height } = box.getBoundingClientRect();
      return [x + width / 2, y + height / 2] as const;
    });
    const before = openTitles();
    const doneTodos = async () =>
      (
        await device.query<{ title: string }>(
          "SELECT title FROM todo WHERE done_at IS NOT NULL ORDER BY title",
        )
      ).map((row) => row.title);

    for (const [i, [x, y]] of points.entries()) {
      await userEvent.click(await found(() => document.elementFromPoint(x, y)));
      // The write and both lists' queries have answered: without the hold the rows have moved by now.
      await expect.poll(async () => (await doneTodos()).length).toBe(i + 2);
      await device.settle();
    }
    expect(await doneTodos()).toEqual(["Book the eye exam", ...names].sort());
    expect(openTitles()).toEqual(before);
    for (const name of names)
      await expect.element(page.getByRole("checkbox", { name: `Reopen “${name}”` })).toBeChecked();

    // Each tick ended the one before's wait: only the last one's is left.
    expect(holds.size()).toBe(1);
    holds.run();
    await expect.poll(() => titles("done")).toHaveLength(4);
    expect(openTitles()).toEqual(["Fax the form", "Sort the batteries"]);
  });

  test("a reopened todo leaves the toast's count, with the parent it reopens; the last one out closes it", async () => {
    const refill = todo({
      title: "Ask for a refill",
      parentId: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f7b01",
    });
    await open("owner", LIST, [...world(), refill]);
    await userEvent.click(page.getByRole("checkbox", { name: "Mark “Pick up the walker” done" }));
    await expect.element(undoToast("Done: Pick up the walker")).toBeInTheDocument();
    await userEvent.click(page.getByRole("checkbox", { name: "Mark “Call the pharmacy” done" }));
    await expect.element(undoToast("Done: 3 to-dos")).toBeInTheDocument();

    await userEvent.click(page.getByRole("checkbox", { name: "Reopen “Ask for a refill”" }));
    await expect.element(undoToast("Done: Pick up the walker")).toBeInTheDocument();
    await userEvent.click(page.getByRole("checkbox", { name: "Reopen “Pick up the walker”" }));
    await expect.poll(TOAST).toBeNull();
  });

  test("Done lists finished todos newest first; unticking one reopens it", async () => {
    await open("owner", `${LIST}?who=everyone`);
    await expect.poll(() => titles("done")).toEqual(["Book the eye exam"]);
    await expect.element(page.getByText("Done by Sam Okafor · today")).toBeInTheDocument();
    await userEvent.click(page.getByRole("checkbox", { name: "Reopen “Book the eye exam”" }));
    await expect.poll(() => titles("undated")).toEqual(["Book the eye exam", "Sort the batteries"]);
    // The Done list is its own query, so it can still be catching up.
    await expect.poll(() => titles("done")).toEqual([]);
  });

  test("the filter's Status Done lists only the done todos, first on the page, and a second tap brings the open ones back", async () => {
    const device = await open();
    await expect.poll(() => titles("done")).toEqual(["Book the eye exam"]);

    await openFilters();
    await userEvent.click(choice("Done"));
    await expect.poll(() => device.location()).toBe(`${LIST}?status=done`);
    await expect.poll(openTitles).toEqual([]);
    expect(titles("done")).toEqual(["Book the eye exam"]);
    await expect.poll(() => chips()).toEqual(["Done"]);
    await expect.element(resultLine(1)).toBeVisible();

    await userEvent.click(choice("Done"));
    await expect.poll(() => device.location()).toBe(LIST);
    await expect.poll(() => openTitles().length).toBe(5);
  });

  test("a viewer sees ticks only on their own todos and no Add, under the same header; a row opens the todo's page and its way back keeps the chip", async () => {
    const mine = todo({
      title: "Pick up groceries",
      dueOn: today,
      assigneeId: TEST_USER.id,
      createdAt: hoursAgo(1),
    });
    const device = await open("viewer", `${LIST}?who=everyone`, [...world(), mine]);
    await expect.poll(() => titles("today")).toEqual(["Pick up the walker", "Pick up groceries"]);
    expect(ticks().map((t) => t.getAttribute("aria-label"))).toEqual([
      "Mark “Call the pharmacy” done",
      "Mark “Pick up the walker” done",
      "Mark “Pick up groceries” done",
    ]);
    expect(page.getByRole("button", { name: "Add", exact: true }).query()).toBeNull();
    expect(pageHeader()).toEqual({ h1: "Planner", namesRecipient: false, viewerNote: false });

    // A row opens the todo's page, for viewers too; its way back keeps the chip.
    await userEvent.click(page.getByRole("link", { name: "Fax the form" }));
    await expect.element(page.getByRole("heading", { name: "Fax the form", level: 1 })).toBeInTheDocument();
    expect(device.location()).toBe(`${LIST}/7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f7b03`);
    await userEvent.click(page.getByRole("link", { name: "Todos" }));
    await expect.poll(() => device.location()).toBe(`${LIST}?who=everyone`);
  });
});

describe("the todo sheets", () => {
  test("adds a todo for a member, due on a day without a time; only the title is required, and a blank one is refused; adds a todo for someone outside the group, due on a day at a time", async () => {
    const device = await open("owner", `${LIST}?who=everyone`);
    await addTodo();
    const dialog = page.getByRole("dialog", { name: "Add a todo" });
    await expect
      .element(dialog.getByRole("textbox", { name: "Todo" }))
      .toHaveAttribute("aria-required", "true");
    expect(requiredLabels(dialog.element())).toEqual(["Todo"]);
    expect(dayPart("dueOn", "month")?.hasAttribute("aria-required")).toBe(false);
    await userEvent.click(dialog.getByRole("button", { name: "Add todo" }));
    await expect
      .element(dialog.getByRole("textbox", { name: "Todo" }))
      .toHaveAttribute("aria-invalid", "true");

    await userEvent.fill(dialog.getByRole("textbox", { name: "Todo" }), "Renew the bus pass");
    await userEvent.click(dialog.getByRole("combobox", { name: "Assign to" }));
    await userEvent.click(page.getByRole("option", { name: "Sam Okafor" }));
    await typeDay("dueOn", day(4));
    await userEvent.click(dialog.getByRole("button", { name: "Add todo" }));

    await expect.poll(() => titles(day(4))).toEqual(["Renew the bus pass"]);
    const [row] = await device.query<{ assignee_id: string; due_time: string | null }>(
      "SELECT assignee_id, due_time FROM todo WHERE title = 'Renew the bus pass'",
    );
    expect(row).toEqual({ assignee_id: SAM_ID, due_time: null });

    // And one for someone outside the group, due on a day at a time.
    await addTodo();
    const second = page.getByRole("dialog", { name: "Add a todo" });
    await expect.element(second).toBeInTheDocument();
    await userEvent.fill(second.getByRole("textbox", { name: "Todo" }), "Water the plants");
    await userEvent.click(second.getByRole("combobox", { name: "Assign to" }));
    await userEvent.keyboard("Aunt May");
    await userEvent.click(page.getByRole("option", { name: 'Assign to "Aunt May" (not in the group)' }));
    await expect.element(second.getByText("Aunt May (not in the group)")).toBeInTheDocument();
    await typeDay("dueOn", day(2));
    await pickTime(
      () => document.querySelector<HTMLInputElement>('[role=dialog] input[name="dueTime"]'),
      "17:30",
    );
    await userEvent.click(second.getByRole("button", { name: "Add todo" }));

    await expect.poll(() => titles(day(2))).toEqual(["Water the plants"]);
    const [outside] = await device.query<{
      assignee_name: string;
      assignee_id: string | null;
      due_time: string;
    }>("SELECT assignee_name, assignee_id, due_time FROM todo WHERE title = 'Water the plants'");
    expect(outside).toEqual({ assignee_name: "Aunt May", assignee_id: null, due_time: "17:30" });
  });

  test("a half-typed due date is asked about, not saved as none: the date says so, takes focus, and keeps the typed part and the repeat; finishing it saves", async () => {
    const REPEAT = "FREQ=DAILY;INTERVAL=1";
    const id = "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f7d03";
    const device = await open("owner", `${LIST}/${id}/edit?who=everyone`, [
      todo({
        id,
        title: "Water the plants",
        dueOn: "2027-06-20",
        repeatRule: REPEAT,
        repeatStartsOn: "2027-06-20",
        repeatId: id,
      }),
    ]);
    const saved = async () =>
      (
        await device.query<{ due_on: string | null; repeat_rule: string | null }>(
          "SELECT due_on, repeat_rule FROM todo WHERE id = ?",
          [id],
        )
      )[0];
    const unfinished = page.getByText(textOf(common)("kit.dayUnfinished"));
    const save = page.getByRole("button", { name: "Save" });
    /** The due date's month deleted, then Save: refused. */
    const refused = async () => {
      await blankPart("dueOn", "month");
      await userEvent.click(save);
      await expect.element(unfinished).toBeVisible();
      await expect.poll(() => document.activeElement).toBe(dayPart("dueOn", "month"));
      expect(dayPart("dueOn", "year")?.dataset.placeholder).toBeUndefined();
      await device.settle();
      expect(await device.queued()).toEqual([]);
    };

    await refused();
    await userEvent.keyboard("07");
    await expect.element(unfinished).not.toBeInTheDocument();
    await userEvent.click(save);
    await expect.poll(() => device.location()).toBe(`${LIST}?who=everyone`);
    await expect.poll(saved).toEqual({ due_on: "2027-07-20", repeat_rule: REPEAT });
  });

  test("a due date emptied key by key saves as none, and turns the repeat off", async () => {
    const id = "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f7d04";
    const device = await open("owner", `${LIST}/${id}/edit?who=everyone`, [
      todo({
        id,
        title: "Water the plants",
        dueOn: "2027-06-20",
        repeatRule: "FREQ=DAILY;INTERVAL=1",
        repeatStartsOn: "2027-06-20",
        repeatId: id,
      }),
    ]);
    for (const part of ["month", "day", "year"] as const) await blankPart("dueOn", part);
    await userEvent.click(page.getByRole("button", { name: "Save" }));
    await expect.poll(() => device.location()).toBe(`${LIST}?who=everyone`);
    await expect
      .poll(() => device.query("SELECT due_on, repeat_rule FROM todo WHERE id = ?", [id]))
      .toEqual([{ due_on: null, repeat_rule: null }]);
  });

  test("a todo added on the list filtered to Done comes back to a list that shows it, keeping the other filters", async () => {
    const device = await open("owner", `${LIST}?who=everyone&status=done`);
    await expect.poll(() => titles("done")).toEqual(["Book the eye exam"]);
    await addTodo();
    const dialog = page.getByRole("dialog", { name: "Add a todo" });
    await userEvent.fill(dialog.getByRole("textbox", { name: "Todo" }), "Water the plants");
    await userEvent.click(dialog.getByRole("button", { name: "Add todo" }));

    await expect.poll(() => device.location()).toBe(`${LIST}?who=everyone`);
    await expect.poll(() => titles("undated")).toContain("Water the plants");
  });

  test("guards: a viewer's add sheet and a missing todo's edit sheet go to the list", async () => {
    const viewer = await open("viewer", `${LIST}/new?who=mine`);
    await expect.poll(() => viewer.location()).toBe(`${LIST}?who=mine`);
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  });

  test("guards: a missing todo's edit sheet goes to the list", async () => {
    const device = await open("owner", `${LIST}/7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f7bff/edit`);
    await expect.poll(() => device.location()).toBe(LIST);
  });
});

test("a new todo's tags are saved with it", async () => {
  const device = await open("owner", `${LIST}/new`, [...world(), tag("Errand")]);
  await userEvent.fill(
    await found(() => document.querySelector<HTMLInputElement>('[data-todo-form] [name="title"]')),
    "Return the crutches",
  );
  await holdTags({ picked: ["Errand"], added: ["This week"] });
  await userEvent.click(await found(() => document.querySelector('[data-todo-form] button[type="submit"]')));
  await expect.poll(() => document.querySelector("[data-todo-form]")).toBeNull();
  const [made] = await device.query<{ id: string }>(
    "SELECT id FROM todo WHERE title = 'Return the crutches'",
  );
  await expect
    .poll(() => storedTags(device, "todo_id"))
    .toEqual([`${made!.id}: Errand`, `${made!.id}: This week`]);
});
