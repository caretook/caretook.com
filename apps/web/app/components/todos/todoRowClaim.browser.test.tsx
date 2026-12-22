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
import * as plannerRoute from "../../routes/app/groups/planner/route";
import * as providerRoute from "../../routes/app/groups/provider/route";
import * as todosRoute from "../../routes/app/groups/todos/route";
import { addDays, localDate } from "@caretook/data/domain";

// Taking a todo, and giving it back, on its rows: the Todos tab, the Planner's
// rows, an event's Todos and a provider's. The rules and
// the writes are todoClaim's (the todo page) and todoClaims.sync's. The device
// is offline throughout. Every name is made up.

const id = (n: number) => `7e1c9a40-2b6d-4f3e-8a15-0c9d4e2fc${String(n).padStart(3, "0")}`;
const G = "/app/groups/:groupId";
const today = localDate(new Date(), TEST_TIME_ZONE);

const JUDY = fx.person({ id: id(1), name: "Judy Marsh", role: "caretaker" });
const LARK = fx.provider({ id: id(2), name: "Dr. Mira Lark" });
const VISIT = fx.event({
  id: id(4),
  title: "Cardiology follow-up",
  occurredAt: at(new Date(Date.now() + 2 * 86_400_000)),
});
const TITLE = "Pick up the groceries";
const FREE = todo({ id: id(10), title: TITLE, dueOn: today, providerId: LARK.id });
/** Nobody's either, due before and after it. */
const BEFORE = todo({ id: id(11), title: "Sort the batteries", dueOn: addDays(today, -1) });
const AFTER = todo({ id: id(12), title: "Fax the form", dueOn: addDays(today, 1) });

const ROUTES: DeviceRoute[] = [
  { path: `${G}/todos`, module: todosRoute },
  { path: `${G}/planner`, module: plannerRoute },
  { path: `${G}/providers/:providerId`, module: providerRoute },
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
    fixtures: [JUDY, LARK, VISIT, todos, entryTodo(VISIT.id, FREE.id)],
  });

const { claim } = words.text;
const ROW = (of: string = FREE.id) => document.querySelector<HTMLElement>(`[data-todo="${of}"]`);
const CLAIM = (of?: string) => ROW(of)?.querySelector<HTMLElement>("[data-claim]") ?? null;
const X = () => ROW()?.querySelector<HTMLElement>("[data-chip] button") ?? null;
const LINK = (of: string) => ROW(of)?.querySelector("a[data-todo-title]") ?? null;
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
  ["a Planner row", "planner", ["easy_viewer"]],
  ["an event's Todos", `entries/${VISIT.id}`, ["easy_helper"]],
  // A medication's page has the same list (`LinkedTodos`).
  ["a provider's page", `providers/${LARK.id}`, ["caretaker"]],
];

describe.each(PLACES)("on %s", (_, path, roles) => {
  test.each(roles)("%s takes it, gives it back, and Undoes each", async (role) => {
    const device = await open(path, role);
    const button = await found(CLAIM);
    // The easy roles' is big enough to tap; a list row's stays small for anyone else.
    const { height } = button.getBoundingClientRect();
    if (role.startsWith("easy_")) expect(height).toBeGreaterThanOrEqual(44);
    else expect(height).toBeLessThan(32);
    await userEvent.click(button);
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

// Undo straight after Fill it leaving it nobody's: todoFill's test.
test("Fill it's Undo on an event's Todos leaves it with whoever another device gave it to meanwhile", async () => {
  const SAM = fx.person({ id: id(5), name: "Sam Okafor", role: "caretaker" });
  const who = async (device: Device) => (await holder(device))?.assignee_id;
  const device = await renderWithDevice({
    route: ROUTES,
    url: url(`entries/${VISIT.id}`),
    role: "caretaker",
    fixtures: [JUDY, SAM, LARK, VISIT, [FREE], entryTodo(VISIT.id, FREE.id)],
  });
  await userEvent.click(await found(() => ROW()?.querySelector<HTMLElement>("[data-fill-need]") ?? null));
  await userEvent.click(page.getByRole("option", { name: "Judy Marsh", exact: true }));
  await expect.poll(() => who(device)).toBe(JUDY.id);
  await device.sync({ ...FREE, row: { ...FREE.row, assignee_id: SAM.id } });
  await expect.poll(() => who(device)).toBe(SAM.id);
  await userEvent.click(undoIn(words.text.sheet.needs.filled.replace("{{name}}", "Judy Marsh")));
  await device.settle();
  expect(await who(device)).toBe(SAM.id);
});

type RowOptions = {
  assigneeId?: string | null;
  assigneeName?: string | null;
  claimed?: number;
  ticks?: boolean;
  name?: string;
  tags?: { id: string; name: string }[];
  fill?: boolean;
};

/** A row, Judy's or nobody's, as `of` (the fixture's own id unless given). */
const rowFor = (
  look: TodoRowLook,
  {
    assigneeId = null,
    assigneeName = null,
    claimed = 0,
    ticks = true,
    name = "Judy Marsh",
    tags,
    fill,
  }: RowOptions = {},
  of: string = FREE.id,
) => {
  const [local] = toTodos([
    { ...FREE.row, id: of, assignee_id: assigneeId, assignee_name: assigneeName, claimed } as never,
  ]);
  const row: ReactNode = local && (
    <TodoRow
      key={of}
      todo={local}
      look={look}
      nameOf={() => name}
      now={Date.now()}
      timeZone={TEST_TIME_ZONE}
      onTick={ticks ? () => undefined : undefined}
      busy={false}
      tagsOf={tags && (() => tags)}
      fill={fill}
    />
  );
  return row;
};

const renderRows = (rows: ReactNode) =>
  renderWithDevice({
    element: <ul>{rows}</ul>,
    url: url("todos"),
    role: "caretaker",
    width: 360,
    fixtures: [JUDY],
  });

/** A row on its own, Judy's or nobody's. */
const show = (look: TodoRowLook, options: RowOptions = {}) => renderRows(rowFor(look, options));

/** Several rows in one list, the nth with the id `id(30 + n)`. */
const showAll = (rows: (RowOptions & { look: TodoRowLook })[]) =>
  renderRows(rows.map(({ look, ...options }, n) => rowFor(look, options, id(30 + n))));

describe("a row", () => {
  test("in the list look, ticking or not, the context look and the easy look: the control only in a ticking list", async () => {
    const looks: [TodoRowLook, boolean][] = [
      ["list", true],
      ["list", false],
      ["context", true],
      ["easy", true],
    ];
    await showAll(looks.map(([look, ticks]) => ({ look, ticks })));
    for (const [n, [look, ticks]] of looks.entries()) {
      const of = id(30 + n);
      await found(() => ROW(of));
      const shown = ticks && look === "list";
      expect(!!CLAIM(of), `${look}, ticks ${ticks}`).toBe(shown);
      expect(!!ROW(of)?.querySelector("[data-todo-assignee]"), `${look}, ticks ${ticks}`).toBe(
        !shown && look !== "easy",
      );
    }
  });

  test("a member and a typed name show as an avatar named for them, not a name badge", async () => {
    const whos = [
      ["a member", { assigneeId: id(1) }, "member", "JM"],
      ["a typed name", { assigneeName: "Aunt May" }, "name", "AM"],
    ] as const;
    await showAll(whos.map(([, who]) => ({ look: "list", ...who, name: "Judy Marsh" })));
    for (const [n, [what, , type, initials]] of whos.entries()) {
      const avatar = await found(() => ROW(id(30 + n))?.querySelector<HTMLElement>("[data-todo-assignee]"));
      const name = type === "member" ? "Judy Marsh" : "Aunt May";
      expect(avatar.dataset.todoAssignee, what).toBe(type);
      expect(avatar.getAttribute("role")).toBe("img");
      expect(avatar.getAttribute("aria-label")).toBe(name);
      expect(avatar.title).toBe(name);
      expect(avatar.textContent).toBe(initials);
      // A typed name is nobody in the group: the neutral disc.
      expect(!!avatar.querySelector("[data-avatar-neutral]")).toBe(type === "name");
    }
  });

  const JUDYS = { assigneeId: id(1) };
  const CLAIMS: [string, Parameters<typeof show>[1], string][] = [
    ["open, its I'll take it", {}, "[data-claim]"],
    ["taken by me, my chip", { assigneeId: TEST_USER.id, claimed: 1 }, "[data-chip]"],
  ];
  const boxIn = (css: string) => {
    const el = ROW()?.querySelector(css);
    if (!el) throw new Error(`the row lacks ${css}`);
    return el.getBoundingClientRect();
  };
  /** Judy's row's height and title width, her avatar under the ⋯: what a claim's row is measured against. */
  const sizes = new Map<string, { height: number; title: number }>();
  const sizeKey = (tags?: { id: string; name: string }[]) => JSON.stringify(tags ?? null);
  const sizeOf = (row: HTMLElement) => ({
    height: row.getBoundingClientRect().height,
    title: boxIn("[data-todo-title]").width,
  });
  /** The same, from a row on its own once per set of tags (the rows are the same on every measure). */
  const avatarRow = async (tags?: { id: string; name: string }[]) => {
    const known = sizes.get(sizeKey(tags));
    if (known) return known;
    const { screen } = await show("list", { ...JUDYS, tags });
    const row = await found(() => ROW());
    await found(() => row.querySelector("[data-todo-assignee]"));
    const size = sizeOf(row);
    sizes.set(sizeKey(tags), size);
    await screen.unmount();
    return size;
  };

  test("Judy's, her avatar sits at the row's bottom right, under the ⋯", async () => {
    const errands = [{ id: id(20), name: "Errands" }];
    await show("list", { ...JUDYS, tags: errands });
    const row = await found(() => ROW());
    await found(() => row.querySelector("[data-todo-assignee]"));
    sizes.set(sizeKey(errands), sizeOf(row));
    const e = boxIn("[data-todo-assignee]");
    const m = boxIn("[data-todo-menu]");
    const text = ["[data-todo-title]", "[data-todo-due]", "[data-tag-chip]"].map(boxIn);
    // Under the ⋯ (clear of it), centred on it, beside the text (right of it),
    // and the row's lowest part.
    expect(e.top).toBeGreaterThanOrEqual(m.bottom - 0.5);
    expect(e.left + e.width / 2).toBeCloseTo(m.left + m.width / 2, 0);
    for (const r of text) expect(r.right).toBeLessThanOrEqual(e.left + 0.5);
    for (const r of [...text, m]) expect(r.bottom).toBeLessThanOrEqual(e.bottom + 0.5);
    // The ⋯ in the row's padding (`-me-2`): its dots as far from the right edge as the tick from the left.
    expect(m.right).toBeCloseTo(row.getBoundingClientRect().right + 8, 0);
  });

  describe.each(CLAIMS)("%s sits at the row's bottom right, under the ⋯", (_, who, css) => {
    test.each<[string, { id: string; name: string }[] | undefined, string, number]>([
      ["a short due line", undefined, "[data-todo-due]", 8],
      // My chip (32px) is 12px taller than a tag's line.
      ["a short tag under it", [{ id: id(20), name: "Errands" }], "[data-tag-chip]", 12],
    ])("level with %s, the row hardly taller than an avatar's", async (_, tags, lastLine, taller) => {
      const avatar = await avatarRow(tags);
      await show("list", { ...who, tags });
      const row = await found(() => ROW());
      await found(() => row.querySelector(css));
      const e = boxIn(css);
      const m = boxIn("[data-todo-menu]");
      const line = boxIn(lastLine);
      expect(Math.abs(e.bottom - line.bottom)).toBeLessThanOrEqual(1);
      expect(e.left).toBeGreaterThanOrEqual(line.right);
      expect(e.top).toBeGreaterThanOrEqual(m.bottom - 0.5);
      expect(e.right).toBeCloseTo(m.right - 4, 0);
      expect(m.right).toBeCloseTo(row.getBoundingClientRect().right + 8, 0);
      expect(row.getBoundingClientRect().height - avatar.height).toBeLessThanOrEqual(taller + 0.5);
      expect(boxIn("[data-todo-title]").width).toBeCloseTo(avatar.title, 0);
    });

    test("on its own line below tags too long to share theirs", async () => {
      const tags = [
        { id: id(20), name: "Errands for the week" },
        { id: id(21), name: "Pharmacy and groceries" },
      ];
      const avatar = await avatarRow(tags);
      await show("list", { ...who, tags });
      const row = await found(() => ROW());
      await found(() => row.querySelector(css));
      const e = boxIn(css);
      for (const chip of row.querySelectorAll("[data-tag-chip]"))
        expect(chip.getBoundingClientRect().bottom).toBeLessThanOrEqual(e.top + 0.5);
      expect(e.right).toBeCloseTo(boxIn("[data-todo-menu]").right - 4, 0);
      expect(boxIn("[data-todo-title]").width).toBeCloseTo(avatar.title, 0);
    });
  });

  test("with Fill it beside it, both share the due line", async () => {
    await show("list", { fill: true });
    await found(() => ROW()?.querySelector("[data-fill-need]"));
    const fill = boxIn("[data-fill-need]");
    const due = boxIn("[data-todo-due]");
    expect(Math.abs(fill.bottom - due.bottom)).toBeLessThanOrEqual(1);
    expect(boxIn("[data-claim]").left).toBeGreaterThanOrEqual(due.right);
    expect(fill.right).toBeCloseTo(boxIn("[data-todo-menu]").right - 4, 0);
  });
});
