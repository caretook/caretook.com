import type { DeviceRoute } from "../../../../../test/device";
import type { GroupRole } from "../../../../../test/fixtures";

import { entryTodoId } from "@caretook/data/schema";
import { describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { renderWithDevice } from "../../../../../test/device";
import { shortHold } from "../../../../../test/holdTimers";
import { LEAVE_MS, TICK_HOLD_MS } from "~/lib/core/useHold";
import { found, TEST_NOW, waitUntil } from "../../../../../test/found";
import {
  at,
  entryTodo,
  fx,
  hoursAgo,
  todo,
  TEST_GROUP,
  TEST_TIME_ZONE,
  TEST_USER,
} from "../../../../../test/fixtures";
import * as entryRoute from "./route";
import * as todoRoute from "../todo/route";
import { addDays, localDate } from "@caretook/data/domain";

// The entry page's Todos on a stored note and event:
// open todos in list order as the shared tree (steps under their todo) with
// ticks and Undo, done ones with who and when; writers' quick add
// (todo-links-6: a linked todo) and each row's Add step (a linked step), Link a todo (the picker) and Remove; a viewer ticks only their own and gets no actions;
// no section on a vital, symptom or dose; one todo on two entries. The
// device is offline throughout, so every write here is the offline one
// (queued for upload). The picker's options are entryTodoPicker.test.ts's.

const G = "/app/groups/:groupId";
const ROUTES: DeviceRoute[] = [
  { path: `${G}/entries/:entryId`, module: entryRoute },
  { path: `${G}/todos/:todoId`, module: todoRoute },
];
const url = (path: string) => `/app/groups/${TEST_GROUP.id}/${path}`;

const today = localDate(new Date(TEST_NOW), TEST_TIME_ZONE);
const DAY = 86_400_000;
const id = (n: number) => `7e1c9a40-2b6d-4f3e-8a15-0c9d4e2fb${String(n).padStart(3, "0")}`;

const SAM_ID = id(1);
const SAM = fx.person({ id: SAM_ID, name: "Sam Okafor", role: "caretaker" });
const VISIT = fx.event({
  id: id(10),
  title: "Cardiology follow-up",
  occurredAt: at(new Date(TEST_NOW + 2 * DAY)),
});
const NOTE = fx.note({ id: id(11), title: "Call with the pharmacy", text: "They're out until Thursday." });
const EMPTY_NOTE = fx.note({ id: id(12), title: "Slept well", text: "Fine night." });

const t = (n: number, v: Parameters<typeof todo>[0]) => todo({ id: id(100 + n), ...v });
const LATER = t(1, { title: "Ask about the stress test", dueOn: addDays(today, 3), assigneeId: SAM_ID });
const MINE = t(2, { title: "Call the pharmacy back", dueOn: addDays(today, -1), assigneeId: TEST_USER.id });
// Done an hour ago: a tick in the test, even in its first milliseconds, is newer (the clock restarts each test).
const DONE = t(3, { title: "Fax the referral", doneAt: hoursAgo(1), doneBy: SAM_ID });
const GONE = t(4, { title: "Deleted one", deletedAt: at() });
const LOOSE = t(5, { title: "Book the ride", dueOn: addDays(today, 1) });
const OTHER = t(6, { title: "Renew the parking permit" });

const world = () => [
  SAM,
  VISIT,
  NOTE,
  EMPTY_NOTE,
  LATER,
  MINE,
  DONE,
  GONE,
  LOOSE,
  OTHER,
  // The visit: two open, a done one, a deleted one (its link row stays).
  entryTodo(VISIT.id, LATER.id),
  entryTodo(VISIT.id, MINE.id),
  entryTodo(VISIT.id, DONE.id),
  entryTodo(VISIT.id, GONE.id),
  // The note: one of the visit's todos too.
  entryTodo(NOTE.id, MINE.id),
];

const open = (path: string, role: GroupRole = "owner", fixtures = world()) =>
  renderWithDevice({ route: ROUTES, url: url(path), role, fixtures });

const SECTION = () => document.querySelector<HTMLElement>("[data-entry-todos]");
const region = () => page.getByRole("region", { name: "Todos" });
const titlesIn = (label: string) =>
  [...(SECTION()?.querySelectorAll(`ul[aria-label="${label}"] [data-todo-title]`) ?? [])].map((el) =>
    el.textContent?.trim(),
  );
const openTitles = () => titlesIn("Open todos");
const doneTitles = () => titlesIn("Done todos");
const ticks = () =>
  [...(SECTION()?.querySelectorAll<HTMLInputElement>("[data-todo-tick]") ?? [])].map((el) =>
    el.getAttribute("aria-label"),
  );
const option = (text: string) =>
  [...document.querySelectorAll<HTMLElement>('[role="option"]')].find(
    (o) => o.firstElementChild?.textContent === text,
  );
const linkedTo = async (device: Awaited<ReturnType<typeof open>>, entryId: string) =>
  (
    await device.query<{ todo_id: string }>(
      "SELECT todo_id FROM timeline_entry_todo WHERE entry_id = ? ORDER BY todo_id",
      [entryId],
    )
  ).map((r) => r.todo_id);

describe("an entry's Todos", () => {
  test("an event lists open todos (overdue first) then done ones with who did them; tick and Undo", async () => {
    shortHold(TICK_HOLD_MS);
    const device = await open(`entries/${VISIT.id}`);
    await expect.element(region()).toBeInTheDocument();
    await waitUntil(() => openTitles().length === 2, "the open todos");
    expect(openTitles()).toEqual(["Call the pharmacy back", "Ask about the stress test"]);
    expect(doneTitles()).toEqual(["Fax the referral"]);
    expect(SECTION()?.querySelector('[data-todo-state="done"] [data-todo-due]')?.textContent).toMatch(
      /^Done by Sam Okafor · /,
    );
    // A done todo nobody had says nothing of who (no "Unassigned"; B-2471).
    expect(SECTION()?.querySelector(`[data-todo="${DONE.id}"]`)?.textContent).not.toContain("Unassigned");
    expect(SECTION()?.querySelector(`[data-todo="${DONE.id}"] [data-todo-claim]`)).toBeNull();
    await expect
      .element(region().getByRole("link", { name: "Ask about the stress test" }))
      .toHaveAttribute("href", url(`todos/${LATER.id}`));

    await userEvent.click(page.getByRole("checkbox", { name: "Mark “Ask about the stress test” done" }));
    await expect.poll(openTitles).toEqual(["Call the pharmacy back"]);
    // Done stays on the entry, newest first, by me.
    await expect.poll(doneTitles).toEqual(["Ask about the stress test", "Fax the referral"]);
    // It grows into Done, having folded out of the open list, rather than popping back (B-2471).
    const doneRow = (todoId: string) =>
      SECTION()?.querySelector(`[data-entry-todos-done] [data-todo="${todoId}"]`)?.closest("li");
    expect(doneRow(LATER.id)?.hasAttribute("data-ticked-in")).toBe(true);
    expect(doneRow(DONE.id)?.hasAttribute("data-ticked-in")).toBe(false);
    await expect.poll(() => doneRow(LATER.id)?.hasAttribute("data-ticked-in")).toBe(false);
    expect(SECTION()?.querySelector(`[data-todo="${LATER.id}"] [data-todo-due]`)?.textContent).toMatch(
      /^Done by you · /,
    );
    await userEvent.click(
      page
        .getByRole("alertdialog", { name: "Done: Ask about the stress test" })
        .getByRole("button", { name: "Undo" }),
    );
    await expect.poll(openTitles).toEqual(["Call the pharmacy back", "Ask about the stress test"]);
    const [row] = await device.query<{ done_at: string | null }>("SELECT done_at FROM todo WHERE id = ?", [
      LATER.id,
    ]);
    expect(row?.done_at).toBeNull();
  });

  test("a note lists its todo too: one todo shows on two entries; unticking a done one reopens it", async () => {
    const device = await open(`entries/${NOTE.id}`, "owner", [...world(), entryTodo(NOTE.id, DONE.id)]);
    await waitUntil(() => openTitles().length === 1, "the note's todo");
    expect(openTitles()).toEqual(["Call the pharmacy back"]);
    expect(doneTitles()).toEqual(["Fax the referral"]);
    await userEvent.click(page.getByRole("checkbox", { name: "Reopen “Fax the referral”" }));
    await expect.poll(openTitles).toEqual(["Call the pharmacy back", "Fax the referral"]);
    await expect.poll(doneTitles).toEqual([]);
    const [row] = await device.query<{ done_at: string | null }>("SELECT done_at FROM todo WHERE id = ?", [
      DONE.id,
    ]);
    expect(row?.done_at).toBeNull();
  });

  test("the quick add on an event adds a linked todo (queued, todo first); Enter keeps the field for the next; a todo opened here goes Back to this event, named so (B-2471)", async () => {
    const device = await open(`entries/${VISIT.id}`);
    await waitUntil(() => openTitles().length === 2, "the open todos");
    const field = region().getByRole("textbox", { name: "New todo" });
    await userEvent.click(field);
    await userEvent.keyboard("Bring the insurance card{Enter}");
    await expect.poll(openTitles).toContain("Bring the insurance card");
    await expect.element(field).toHaveValue("");
    await expect.element(field).toHaveFocus();
    const [made] = await device.query<{ id: string }>("SELECT id FROM todo WHERE title = ?", [
      "Bring the insurance card",
    ]);
    expect(await linkedTo(device, VISIT.id)).toContain(made!.id);
    // Offline: the todo and its link wait for upload, the todo first.
    expect((await device.queued()).map((w) => `${w.op} ${w.type} ${w.id}`)).toEqual([
      `PUT todo ${made!.id}`,
      `PUT timeline_entry_todo ${entryTodoId(VISIT.id, made!.id)}`,
    ]);

    await userEvent.keyboard("Ask for a parking pass{Enter}");
    await expect.poll(openTitles).toContain("Ask for a parking pass");
    expect(device.location()).toBe(url(`entries/${VISIT.id}`));

    // A todo opened here goes Back to this event, named so (B-2471).
    await userEvent.click(region().getByRole("link", { name: "Ask about the stress test" }));
    const back = page.getByRole("link", { name: "Event" });
    await expect.element(back).toHaveAttribute("href", url(`entries/${VISIT.id}`));
    await userEvent.click(back);
    await expect.element(region()).toBeInTheDocument();
  });

  test("a row's Add step on a note adds a step linked to the note", async () => {
    const device = await open(`entries/${NOTE.id}`);
    await waitUntil(() => openTitles().length === 1, "the note's todo");
    await userEvent.click(
      region().getByRole("button", { name: "Actions for Call the pharmacy back", exact: true }),
    );
    await userEvent.click(page.getByRole("menuitem", { name: "Add step" }));
    await userEvent.type(
      region().getByRole("textbox", { name: "New step" }),
      "Ask which store has it{Enter}",
    );
    await expect.poll(openTitles).toContain("Ask which store has it");
    const [sub] = await device.query<{ id: string; parent_id: string }>(
      "SELECT id, parent_id FROM todo WHERE title = ?",
      ["Ask which store has it"],
    );
    expect(sub?.parent_id).toBe(MINE.id);
    expect(await linkedTo(device, NOTE.id)).toEqual([sub!.id, MINE.id].sort());
    // A done row has no quick add.
    expect(document.querySelector(`[data-todo="${DONE.id}"] [data-todo-quick-add]`)).toBeNull();
  });

  test("a note's linked todo shows its steps under it, as the Todos page does; Remove only on what's linked (B-2339)", async () => {
    const STEP = t(7, { title: "Ask which store has it", parentId: MINE.id, dueOn: addDays(today, -1) });
    const DONE_STEP = t(8, {
      title: "Find the prescription number",
      parentId: MINE.id,
      doneAt: hoursAgo(2),
      doneBy: SAM_ID,
    });
    await open(`entries/${NOTE.id}`, "owner", [...world(), STEP, DONE_STEP]);
    await waitUntil(() => openTitles().length === 3, "the note's tree");
    const parentItem = () => SECTION()?.querySelector(`[data-todo="${MINE.id}"]`)?.closest("li");
    const under = [...(parentItem()?.querySelectorAll(":scope > ul [data-todo-title]") ?? [])].map((el) =>
      el.textContent?.trim(),
    );
    expect(under).toEqual(["Ask which store has it", "Find the prescription number"]);
    // One top row: the steps aren't rows of their own, and the done step stays in its open tree.
    expect(SECTION()?.querySelectorAll('ul[aria-label="Open todos"] > li')).toHaveLength(1);
    expect(doneTitles()).toEqual([]);
    expect(SECTION()?.querySelector(`[data-todo="${DONE_STEP.id}"]`)?.getAttribute("data-todo-state")).toBe(
      "done",
    );
    // Remove takes a link away: the steps listed under their linked todo have none.
    expect(SECTION()?.querySelectorAll(`[data-todo="${MINE.id}"] [data-entry-todo-remove]`)).toHaveLength(1);
    expect(SECTION()?.querySelector(`[data-todo="${STEP.id}"] [data-entry-todo-remove]`)).toBeNull();
  });

  test("Move down on the first of a linked todo's two steps puts it second", async () => {
    const FIRST = t(9, { title: "Ask which store has it", parentId: MINE.id });
    const SECOND = t(10, { title: "Find the prescription number", parentId: MINE.id });
    await open(`entries/${NOTE.id}`, "owner", [...world(), FIRST, SECOND]);
    await waitUntil(() => openTitles().length === 3, "the note's tree");
    expect(openTitles()).toEqual([
      "Call the pharmacy back",
      "Ask which store has it",
      "Find the prescription number",
    ]);
    await userEvent.click(
      region().getByRole("button", { name: "Actions for Ask which store has it", exact: true }),
    );
    await userEvent.click(page.getByRole("menuitem", { name: "Move down" }));
    await expect
      .poll(openTitles)
      .toEqual(["Call the pharmacy back", "Find the prescription number", "Ask which store has it"]);
    // Both steps slide to their new places, the parent stays still (B-2471).
    const sliding = (todoId: string) =>
      SECTION()?.querySelector(`[data-todo="${todoId}"]`)?.closest("li")?.getAnimations().length ?? 0;
    expect(sliding(FIRST.id)).toBeGreaterThan(0);
    expect(sliding(SECOND.id)).toBeGreaterThan(0);
    expect(sliding(MINE.id)).toBe(0);
  });

  test("Link a todo: the picker offers open todos not linked here; picking links it (queued), focus back; Remove takes the link away, not the todo (queued as a DELETE), and the other entry keeps it", async () => {
    const device = await open(`entries/${NOTE.id}`);
    await waitUntil(() => openTitles().length === 1, "the note's todo");
    const linkButton = await found(() =>
      SECTION()?.querySelector<HTMLButtonElement>("[data-entry-todos-link]"),
    );
    await userEvent.click(linkButton);
    const picker = page.getByRole("combobox", { name: "Find a todo to link" });
    await expect.element(picker).toHaveFocus();
    await device.settle();
    // Linked (MINE), done (DONE) and deleted (GONE) ones aren't offered.
    const names = () =>
      [...document.querySelectorAll<HTMLElement>('[role="option"]')].map(
        (o) => o.firstElementChild?.textContent,
      );
    await waitUntil(() => names().length === 3, "the options");
    expect(names()).toEqual(["Book the ride", "Ask about the stress test", "Renew the parking permit"]);
    await userEvent.keyboard("ride");
    await userEvent.click(await found(() => option("Book the ride")));
    await expect.poll(openTitles).toEqual(["Call the pharmacy back", "Book the ride"]);
    expect(await linkedTo(device, NOTE.id)).toEqual([MINE.id, LOOSE.id].sort());
    expect((await device.queued()).map((w) => `${w.op} ${w.type} ${w.id}`)).toEqual([
      `PUT timeline_entry_todo ${entryTodoId(NOTE.id, LOOSE.id)}`,
    ]);
    await expect.poll(() => document.activeElement === linkButton).toBe(true);

    // Remove takes the link away, not the todo (queued as a DELETE); the other entry keeps it.
    await userEvent.click(
      page.getByRole("button", { name: "Remove “Call the pharmacy back” from this note" }),
    );
    await expect.poll(openTitles).toEqual(["Book the ride"]);
    expect(await linkedTo(device, NOTE.id)).toEqual([LOOSE.id]);
    expect(await linkedTo(device, VISIT.id)).toContain(MINE.id);
    const [kept] = await device.query<{ deleted_at: string | null }>(
      "SELECT deleted_at FROM todo WHERE id = ?",
      [MINE.id],
    );
    expect(kept).toEqual({ deleted_at: null });
    expect((await device.queued()).map((w) => `${w.op} ${w.type} ${w.id}`)).toEqual([
      `PUT timeline_entry_todo ${entryTodoId(NOTE.id, LOOSE.id)}`,
      `DELETE timeline_entry_todo ${entryTodoId(NOTE.id, MINE.id)}`,
    ]);
    // A writer keeps the section, with its actions, to add or link again.
    await expect.element(region().getByRole("button", { name: "Link a todo" })).toBeInTheDocument();
    await expect.element(region().getByRole("textbox", { name: "New todo" })).toBeInTheDocument();
  });

  test("a viewer ticks only their own todo and gets no quick add, Link or Remove", async () => {
    shortHold(TICK_HOLD_MS, LEAVE_MS);
    const device = await open(`entries/${VISIT.id}`, "viewer");
    await waitUntil(() => openTitles().length === 2, "the open todos");
    expect(ticks()).toEqual(["Mark “Call the pharmacy back” done"]);
    expect(
      SECTION()?.querySelector("[data-todo-quick-add], [data-entry-todos-link], [data-entry-todo-remove]"),
    ).toBeNull();
    await userEvent.click(page.getByRole("checkbox", { name: "Mark “Call the pharmacy back” done" }));
    await expect.poll(doneTitles).toEqual(["Call the pharmacy back", "Fax the referral"]);
    const patch = (await device.queued()).find((w) => w.op === "PATCH");
    expect(Object.keys(patch?.data ?? {}).sort()).toEqual(["done_at", "done_by"]);
  });

  test("a viewer sees no section on a note with nothing linked", async () => {
    await open(`entries/${EMPTY_NOTE.id}`, "viewer");
    await expect.poll(() => document.querySelector(".ProseMirror")?.textContent).toContain("Fine night.");
    expect(SECTION()).toBeNull();
  });

  test("a vital has no entry page and no Todos, even with a link row", async () => {
    const device = await open(`entries/${id(20)}`, "owner", [
      ...world(),
      fx.vital({ id: id(20) }),
      entryTodo(id(20), OTHER.id),
    ]);
    await expect.element(device.screen.getByRole("heading", { name: "Not found" })).toBeVisible();
    expect(SECTION()).toBeNull();
  });
});
