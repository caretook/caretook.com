import type { Fixtures, GroupRole } from "../../../../../test/fixtures";

import { afterEach, describe, expect, test } from "vitest";
import { commands, page as browserPage } from "vitest/browser";
import * as booklet from "./route";
import { page as todosPage } from "./pages/todos";
import { renderWithDevice } from "../../../../../test/device";
import { at, fx, TEST_GROUP, TEST_TIME_ZONE, TEST_USER, todo } from "../../../../../test/fixtures";
import { getByCss } from "../../../../../test/locators";
import { activeWords } from "~/lib/i18n/useWords";
import { addDays, clockText, localDate } from "@caretook/data/domain";
import { formatDate } from "@caretook/data/schema";

// The booklet's todo sheet: the open todos in the Todos tab's order (a
// subtask indented under its parent), each with a tick box, title, due,
// assignee and initials box, then eight blank rows to write in, under the
// page's marks line. Every role gets it.

const URL = `/app/groups/${TEST_GROUP.id}/booklet?pages=todos`;
const ROUTE = { path: "/app/groups/:groupId/booklet", module: booklet };

const today = localDate(new Date(), TEST_TIME_ZONE);
const id = (n: number) => `7c1d2e30-5a6b-4c7d-8e9f-0a1b2c3d${String(n).padStart(4, "0")}`;
const SAM = id(90);

const WORLD = [
  fx.person({ id: SAM, name: "Sam Okafor" }),
  todo({ id: id(1), title: "Book the eye exam", dueOn: addDays(today, 3), assigneeId: SAM }),
  todo({ id: id(2), title: "Refill the pill organizer", dueOn: addDays(today, -2) }),
  todo({ id: id(3), title: "Call the pharmacy", dueOn: today, dueTime: "23:59", assigneeName: "Aunt Rosa" }),
  todo({ id: id(4), title: "Plan the birthday" }),
  todo({ id: id(5), title: "Order the cake", parentId: id(4) }),
  todo({ id: id(6), title: "Pick up the walker", doneAt: at(new Date()), doneBy: TEST_USER.id }),
  todo({ id: id(7), title: "Return the library books", deletedAt: at(new Date()) }),
];

const open = (role: GroupRole = "owner", world: Fixtures = WORLD) =>
  renderWithDevice({
    route: ROUTE,
    url: URL,
    role,
    bareDevice: true,
    fixtures: [fx.group(), fx.recipient(), fx.member({ userId: TEST_USER.id, role }), world],
  });

const sheet = () => document.querySelector("main [data-booklet-page=todos]");
const rows = () =>
  [...(sheet()?.querySelectorAll<HTMLElement>("[data-booklet-todo]") ?? [])].map((row) => ({
    title: row.querySelector("[data-todo-field=title]")?.textContent?.trim(),
    due: row.querySelector("[data-todo-field=due]")?.textContent?.trim(),
    assignee: row.querySelector("[data-todo-field=assignee]")?.textContent?.trim(),
    depth: Number(row.dataset.todoDepth),
    boxes:
      row.querySelectorAll("[data-todo-box]").length + row.querySelectorAll("[data-todo-initials]").length,
  }));
const writeIns = () => [...(sheet()?.querySelectorAll("[data-booklet-write-in]") ?? [])];

const CHAIN = [20, 21, 22, 23];
const LONG = "Ask about the walker, the ramp for the porch and the rails by the stairs ".repeat(4).trim();

/** A tree four rows deep (one past the cap, as a row can arrive), the third title long enough to wrap. */
const DEEP = CHAIN.map((n, depth) =>
  todo({
    id: id(n),
    title: depth === 2 ? LONG : `Step ${depth}`,
    dueOn: addDays(today, -2),
    assigneeName: "Aunt Rosa",
    ...(depth ? { parentId: id(n - 1) } : {}),
  }),
);

/** Where a row's tick box starts, and the left edge of each line of its title. */
const lefts = (row: Element) => {
  const text = document.createTreeWalker(row, NodeFilter.SHOW_TEXT).nextNode();
  const range = document.createRange();
  if (text) range.selectNodeContents(text);
  return {
    box: row.querySelector("[data-todo-box]")?.getBoundingClientRect().left ?? NaN,
    lines: text ? [...range.getClientRects()].map((line) => line.left) : [],
  };
};

afterEach(() => commands.media(null));

describe("the booklet's todo sheet", () => {
  test.each([
    { media: "screen", width: 420 },
    { media: "print", width: 816 }, // Letter paper
  ] as const)(
    "every depth is one equal step further in, its box under its parent's text ($media, $width px)",
    async ({ media, width }) => {
      await open("owner", DEEP);
      await browserPage.viewport(width, 900);
      await commands.media(media);
      await expect.poll(() => rows().map((row) => row.depth)).toEqual([0, 1, 2, 3]);

      const all = [...(sheet()?.querySelectorAll("[data-booklet-todo]") ?? [])].map(lefts);
      const boxes = all.map((row) => row.box);
      const titles = all.map((row) => row.lines[0] ?? NaN);
      // A subtask's box starts where its parent's title does, and its title as far along.
      for (const depth of [1, 2, 3]) {
        expect(boxes[depth]).toBeCloseTo(titles[depth - 1] ?? NaN, 0);
        expect((boxes[depth] ?? NaN) - (boxes[depth - 1] ?? NaN)).toBeCloseTo(40, 0);
        expect((titles[depth] ?? NaN) - (titles[depth - 1] ?? NaN)).toBeCloseTo(40, 0);
      }
      // A wrapped title's lines share one edge.
      expect(all[2]?.lines.length).toBeGreaterThan(1);
      for (const left of all[2]?.lines ?? []) expect(left).toBeCloseTo(titles[2] ?? NaN, 0);
      // The write-in rows' boxes line up with the top level's.
      expect(writeIns().length).toBe(8);
      for (const row of writeIns()) expect(lefts(row).box).toBeCloseTo(boxes[0] ?? NaN, 0);
      // Nothing pushes the page itself wider than the screen or the paper.
      expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
    },
  );

  test("open todos only, overdue and today first, then by due, undated last, each with its boxes; a subtask under its parent; eight blank write-in rows follow, each with a tick box, under the marks line", async () => {
    await open();
    await expect.element(getByCss("main [data-booklet-page=todos]")).toBeInTheDocument();
    await expect.poll(rows).toEqual([
      {
        title: "Refill the pill organizer",
        due: `Overdue · ${formatDate(addDays(today, -2))}`,
        assignee: "",
        depth: 0,
        boxes: 2,
      },
      {
        title: "Call the pharmacy",
        due: `${formatDate(today)} ${clockText("23:59", activeWords())}`,
        assignee: "Aunt Rosa",
        depth: 0,
        boxes: 2,
      },
      {
        title: "Book the eye exam",
        due: formatDate(addDays(today, 3)),
        assignee: "Sam Okafor",
        depth: 0,
        boxes: 2,
      },
      { title: "Plan the birthday", due: "", assignee: "", depth: 0, boxes: 2 },
      { title: "Order the cake", due: "", assignee: "", depth: 1, boxes: 2 },
    ]);
    const left = (n: number) =>
      sheet()?.querySelector(`[data-booklet-todo="${id(n)}"] [data-todo-field=title]`) as HTMLElement;
    const indent = (n: number) => parseFloat(getComputedStyle(left(n)).paddingLeft);
    expect(indent(5)).toBeGreaterThan(indent(4));

    // Eight blank write-in rows follow, each with a tick box, and the header shows the marks line.
    expect(writeIns()).toHaveLength(8);
    for (const row of writeIns()) {
      expect(row.querySelector("[data-todo-box]")).not.toBeNull();
      expect(row.textContent?.trim()).toBe("");
    }
    // The write-ins come after the last todo.
    const all = [...(sheet()?.querySelectorAll("tbody tr") ?? [])];
    expect(all.slice(-8)).toEqual(writeIns());
    expect(sheet()?.querySelector("[data-booklet-field=title]")?.textContent?.trim()).toBe(todosPage.title);
    expect(sheet()?.querySelector("[data-booklet-marks]")?.textContent?.trim()).toBe(todosPage.marks);
  });

  test("a viewer gets the page; with no open todos it shows the write-in rows alone", async () => {
    await open("viewer", [
      todo({ title: "Pick up the walker", doneAt: at(new Date()), doneBy: TEST_USER.id }),
    ]);
    await expect.poll(() => writeIns().length).toBe(8);
    expect(rows()).toEqual([]);
    expect(document.querySelector<HTMLInputElement>("main [data-booklet-pick=todos]")?.checked).toBe(true);
  });
});
