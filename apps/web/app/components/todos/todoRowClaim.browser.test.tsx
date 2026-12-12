import type { ReactNode } from "react";
import type { Device, DeviceRoute } from "../../../test/device";
import type { GroupRole } from "../../../test/fixtures";
import type { TodoRowLook } from "./TodoRow";

import { entryMembers as words } from "@caretook/data/i18n";
import { describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { toTodos } from "~/lib/todos/todos.sync";
import { TodoRow } from "./TodoRow";
import { renderWithDevice } from "../../../test/device";
import { at, entryTodo, fx, todo, TEST_GROUP, TEST_TIME_ZONE, TEST_USER } from "../../../test/fixtures";
import { found, waitUntil } from "../../../test/found";
import * as entryRoute from "../../routes/app/groups/entry/route";
import * as medicationRoute from "../../routes/app/groups/medication/route";
import * as plannerRoute from "../../routes/app/groups/planner/route";
import * as providerRoute from "../../routes/app/groups/provider/route";
import * as todosRoute from "../../routes/app/groups/todos/route";
import { addDays, localDate } from "@caretook/data/domain";

// Taking a todo, and giving it back, on its rows: the Todos tab, the Planner's
// cards, an event's Todos and a provider's and a medication's. The rules and
// the writes are todoClaim's (the todo page) and todoClaims.sync's. The device
// is offline throughout. Every name is made up.

const id = (n: number) => `7e1c9a40-2b6d-4f3e-8a15-0c9d4e2fc${String(n).padStart(3, "0")}`;
const G = "/app/groups/:groupId";
const today = localDate(new Date(), TEST_TIME_ZONE);

const JUDY = fx.person({ id: id(1), name: "Judy Marsh", role: "caretaker" });
const LARK = fx.provider({ id: id(2), name: "Dr. Mira Lark" });
const PILLS = fx.medication({ id: id(3), name: "Metformin" });
const VISIT = fx.event({
  id: id(4),
  title: "Cardiology follow-up",
  occurredAt: at(new Date(Date.now() + 2 * 86_400_000)),
});
const TITLE = "Pick up the groceries";
const FREE = todo({ id: id(10), title: TITLE, dueOn: today, providerId: LARK.id, medicationId: PILLS.id });
/** Nobody's either, due before and after it. */
const BEFORE = todo({ id: id(11), title: "Sort the batteries", dueOn: addDays(today, -1) });
const AFTER = todo({ id: id(12), title: "Fax the form", dueOn: addDays(today, 1) });

const ROUTES: DeviceRoute[] = [
  { path: `${G}/todos`, module: todosRoute },
  { path: `${G}/planner`, module: plannerRoute },
  { path: `${G}/providers/:providerId`, module: providerRoute },
  { path: `${G}/medications/:medicationId`, module: medicationRoute },
  { path: `${G}/entries/:entryId`, module: entryRoute },
  {
    path: `${G}/todos/:todoId`,
    module: {
      default: () => (
        <main>
          <h1>Todo page</h1>
        </main>
      ),
    },
  },
];
const url = (path: string) => `/app/groups/${TEST_GROUP.id}/${path}`;
const open = (path: string, role: GroupRole, todos = [FREE]) =>
  renderWithDevice({
    route: ROUTES,
    url: url(path),
    role,
    fixtures: [JUDY, LARK, PILLS, VISIT, todos, entryTodo(VISIT.id, FREE.id)],
  });

const { claim } = words.text;
const ROW = (of: string = FREE.id) => document.querySelector<HTMLElement>(`[data-todo="${of}"]`);
const CLAIM = (of?: string) => ROW(of)?.querySelector<HTMLElement>("[data-claim]") ?? null;
const X = () => ROW()?.querySelector<HTMLElement>("[data-chip] button") ?? null;
const LINK = (of: string) => ROW(of)?.querySelector("a[data-todo-title], a[data-planner-todo-open]") ?? null;
const toastOf = (text: string) =>
  page.getByRole("alertdialog", { name: text.replace("{{role}}", TITLE), exact: true });
const undoIn = (text: string) => toastOf(text).getByRole("button", { name: "Undo" });
const focused = (el: () => Element | null) =>
  expect.poll(() => el() !== null && document.activeElement === el()).toBe(true);
const holder = async (device: Device) =>
  (
    await device.query<{ assignee_id: string | null; claimed: number }>(
      "SELECT assignee_id, claimed FROM todo WHERE id = ?",
      [FREE.id],
    )
  )[0];
const MINE = { assignee_id: TEST_USER.id, claimed: 1 };
const NOBODYS = { assignee_id: null, claimed: 0 };

// Of these the Easy roles reach only the Planner and an event's page (easyModeLock.test.ts).
const PLACES: [place: string, path: string, roles: GroupRole[]][] = [
  ["the Todos tab", "todos", ["viewer"]],
  ["a Planner card", "planner", ["caretaker", "easy_viewer", "easy_helper"]],
  ["an event's Todos", `entries/${VISIT.id}`, ["easy_viewer", "easy_helper"]],
  ["a provider's page", `providers/${LARK.id}`, ["caretaker"]],
  ["a medication's page", `medications/${PILLS.id}`, ["viewer"]],
];

describe.each(PLACES)("on %s", (_, path, roles) => {
  test.each(roles)("%s takes it, gives it back, and Undoes each", async (role) => {
    const device = await open(path, role);
    await userEvent.click(await found(CLAIM));
    const x = await found(X);
    expect(await holder(device)).toEqual(MINE);
    await focused(X);
    // It may be ticked now, and the row didn't open.
    await found(() => ROW()?.querySelector("[data-todo-tick]"));
    expect(device.location().split("?")[0]).toBe(url(path));

    await userEvent.click(x);
    await found(CLAIM);
    expect(await holder(device)).toEqual(NOBODYS);
    await focused(CLAIM);
    await userEvent.click(undoIn(claim.released));
    await found(X);
    expect(await holder(device)).toEqual(MINE);
    await userEvent.click(undoIn(claim.claimed));
    await found(CLAIM);
    expect(await holder(device)).toEqual(NOBODYS);
    expect(device.location().split("?")[0]).toBe(url(path));
  });
});

describe("a row Unassigned drops", () => {
  const unassigned = (todos = [BEFORE, FREE, AFTER], role: GroupRole = "viewer") =>
    open("todos?who=unassigned", role, todos);
  const gone = () => waitUntil(() => !ROW(), "the row gone");

  /** Takes the middle one, which leaves the list, then Undoes it; focus follows to `next` both ways. */
  const takeAndUndo = async (todos: (typeof FREE)[], next: typeof FREE) => {
    const device = await unassigned(todos);
    await userEvent.click(await found(CLAIM));
    await gone();
    expect(await holder(device)).toEqual(MINE);
    await focused(() => LINK(next.id));
    await userEvent.click(undoIn(claim.claimed));
    await found(CLAIM);
    expect(await holder(device)).toEqual(NOBODYS);
    await focused(() => LINK(next.id));
    return device;
  };

  test("focus goes to the next row, and Undo brings it back; focus moved elsewhere then stays there", async () => {
    const device = await takeAndUndo([BEFORE, FREE, AFTER], AFTER);
    const control = await found(CLAIM);
    const elsewhere = await found(() => LINK(BEFORE.id) as HTMLElement | null);
    control.click();
    elsewhere.focus();
    await gone();
    await device.settle();
    expect(document.activeElement === elsewhere).toBe(true);
  });

  test("focus goes to the one before when it was the last, and Undo brings it back", async () => {
    await takeAndUndo([BEFORE, FREE], BEFORE);
  });

  test("the only row: focus goes to the page", async () => {
    await unassigned([FREE]);
    (await found(CLAIM)).focus();
    await userEvent.keyboard("{Enter}");
    await gone();
    await focused(() => document.querySelector("main"));
  });

  test("a refused Undo says so in a toast, the control being gone", async () => {
    const device = await unassigned();
    await userEvent.click(await found(CLAIM));
    await gone();
    // A writer gave it to them meanwhile: not theirs to give back.
    await device.sync({ ...FREE, row: { ...FREE.row, assignee_id: TEST_USER.id, claimed: 0 } });
    const before = document.querySelectorAll("[data-toast]").length;
    await userEvent.click(undoIn(claim.claimed));
    await expect
      .element(
        page.getByRole("alertdialog", { name: "You can only take yourself off a todo you took yourself" }),
      )
      .toBeVisible();
    expect(before).toBe(1);
    expect((await holder(device))?.assignee_id).toBe(TEST_USER.id);
  });
});

/** A row on its own, Judy's or nobody's. */
const show = (
  look: TodoRowLook,
  {
    assigneeId = null,
    claimed = 0,
    ticks = true,
    name = "Judy Marsh",
  }: {
    assigneeId?: string | null;
    claimed?: number;
    ticks?: boolean;
    name?: string;
  } = {},
) => {
  const [local] = toTodos([{ ...FREE.row, assignee_id: assigneeId, claimed } as never]);
  const row: ReactNode = local && (
    <TodoRow
      todo={local}
      look={look}
      nameOf={() => name}
      now={Date.now()}
      timeZone={TEST_TIME_ZONE}
      onTick={ticks ? () => undefined : undefined}
      busy={false}
    />
  );
  return renderWithDevice({ element: <ul>{row}</ul>, url: url("todos"), role: "caretaker", width: 360 });
};

describe("a row", () => {
  test.each<[TodoRowLook, boolean]>([
    ["list", true],
    ["card", true],
    ["list", false],
    ["context", true],
    ["easy", true],
  ])("in the %s look, ticks %s: the control only in a ticking list or card", async (look, ticks) => {
    await show(look, { ticks });
    await found(() => ROW());
    const shown = ticks && (look === "list" || look === "card");
    expect(!!CLAIM()).toBe(shown);
    expect(!!ROW()?.querySelector("[data-todo-assignee]")).toBe(!shown && look !== "easy");
  });

  test.each([
    ["another's name", { assigneeId: id(1) }, "[data-todo-assignee]"],
    ["their own chip", { assigneeId: TEST_USER.id, claimed: 1 }, "[data-chip]"],
  ])("a long name wraps in the card's side column: %s", async (_, who, selector) => {
    await show("card", { ...who, name: "Bartholomew Featherstonehaugh-Cholmondeley the Younger" });
    const chip = await found(() => ROW()?.querySelector(selector));
    const side = await found(() => ROW()?.querySelector("[data-todo-side]"));
    const box = chip.getBoundingClientRect();
    const column = side.getBoundingClientRect();
    expect(column.width).toBeLessThanOrEqual(128.5);
    expect(box.left).toBeGreaterThanOrEqual(column.left - 0.5);
    expect(box.right).toBeLessThanOrEqual(column.right + 0.5);
    expect(box.height).toBeGreaterThan(40);
    expect(chip.scrollWidth).toBeLessThanOrEqual(chip.clientWidth + 1);
  });

  // That the button itself doesn't open it: the Planner card's test above.
  test("the card opens from beside the button", async () => {
    const device = await show("card");
    const control = (await found(CLAIM)).getBoundingClientRect();
    const side = (await found(() => ROW()?.querySelector("[data-todo-side]"))).getBoundingClientRect();
    const row = await found(() => ROW());
    const { left, top } = row.getBoundingClientRect();
    // In the button's own column, in the space over it.
    expect(control.top - side.top).toBeGreaterThan(4);
    await userEvent.click(row, {
      position: { x: control.left + control.width / 2 - left, y: (side.top + control.top) / 2 - top },
    });
    await expect.poll(device.location).toBe(url(`todos/${FREE.id}`));
  });
});
