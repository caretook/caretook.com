import type { DeviceRoute } from "../../../../../test/device";
import type { Fixture, GroupRole } from "../../../../../test/fixtures";

import { describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import * as searchRoute from "./route";
import * as todoRoute from "../todo/route";
import { renderWithDevice } from "../../../../../test/device";
import { found } from "../../../../../test/found";
import { at, fx, hoursAgo, todo, TEST_GROUP, TEST_TIME_ZONE, TEST_USER } from "../../../../../test/fixtures";
import { addDays, localDate } from "@caretook/data/domain";
import { resultCountText } from "~/lib/search/searchResults";

// Todos on the search page: a todo is found by its title
// and by its notes, sits after medications and before entries, is marked
// when done (the Todos row's done line), opens its page, and drops out once
// deleted. A found step shows in its whole tree, once, each row ticking
// there. What a document holds is `todoSearchDocument`'s unit test.

const ROUTES: DeviceRoute[] = [
  { path: "/app/groups/:groupId/search", module: searchRoute },
  { path: "/app/groups/:groupId/todos/:todoId", module: todoRoute },
];
const searchUrl = (q: string, all?: string) =>
  `/app/groups/${TEST_GROUP.id}/search?q=${encodeURIComponent(q)}${all ? `&all=${all}` : ""}`;

const today = localDate(new Date(), TEST_TIME_ZONE);

const FORM = todo({
  id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f7d01",
  title: "Insurance form",
  dueOn: addDays(today, 1),
});
const FORM_NOTES = fx.document({
  ownerId: FORM.id,
  subject: "todo",
  text: "Ask the front desk at Valley Heart Clinic for the claim number.",
});
const FAX = todo({
  id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f7d02",
  title: "Fax the referral",
  doneAt: at(new Date(Date.now() - 3_600_000)),
});
const GONE = todo({
  id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f7d03",
  title: "Insurance card copy",
  deletedAt: hoursAgo(2),
});
const world = () => [
  FORM,
  FORM_NOTES,
  FAX,
  GONE,
  fx.medication({ name: "Metformin", reason: "Insurance covers the generic" }),
  fx.note({ text: "Called about the insurance" }),
];

const open = (url: string, fixtures: Fixture[] = world(), role: GroupRole = "owner") =>
  renderWithDevice({ route: ROUTES, url, fixtures, role, search: true });

// A tree: the top, a step with two of its own, and a done step.
const MOVE = todo({ id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f7f01", title: "Get ready for the move" });
const KITCHEN = todo({
  id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f7f02",
  title: "Pack the kitchen",
  parentId: MOVE.id,
});
const TAPE = todo({
  id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f7f03",
  title: "Buy packing tape",
  parentId: KITCHEN.id,
  assigneeId: TEST_USER.id,
});
const LABELS = todo({
  id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f7f04",
  title: "Print labels",
  parentId: KITCHEN.id,
});
const MOVERS = todo({
  id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f7f05",
  title: "Book the movers",
  parentId: MOVE.id,
  doneAt: hoursAgo(1),
});
const LABELS_NOTES = fx.document({
  ownerId: LABELS.id,
  subject: "todo",
  text: "Use the good packing paper from the garage.",
});
const tree = () => [MOVE, KITCHEN, TAPE, LABELS, MOVERS, LABELS_NOTES];

const shownRows = () =>
  [...document.querySelectorAll<HTMLElement>('[data-section="todo"] [data-todo]')].map((r) => r.dataset.todo);
const rowOf = (id: string) => document.querySelector<HTMLElement>(`[data-todo="${id}"]`);
const tickOf = (id: string) => rowOf(id)?.querySelector<HTMLInputElement>("[data-todo-tick]");

const sectionOrder = () =>
  [...document.querySelectorAll<HTMLElement>("[data-section]")].map((s) => s.dataset.section);
const todoResults = () =>
  [...document.querySelectorAll<HTMLElement>('[data-result="todo"]')].map((r) => r.dataset.resultId);
const result = (id: string) => document.querySelector<HTMLElement>(`[data-result-id="${id}"]`);

/** The results are for `text`. */
const showing = (text: string) =>
  expect
    .poll(() => {
      const status = document.querySelector<HTMLElement>("[data-search-status]");
      return status?.dataset.for === text && !status.textContent.startsWith("Preparing");
    })
    .toBe(true);
/** Type `text` into the page's field and wait for its results. */
const searchFor = async (text: string) => {
  const field = await found(() => document.querySelector<HTMLInputElement>("[data-search-field]"));
  await userEvent.fill(field, text);
  await showing(text);
};

describe("search: todos", () => {
  test("a todo matches by title, after medications and before entries, and by its notes with a line from them; a done todo is marked; a result opens the todo's page", async () => {
    const device = await open(searchUrl("insurance"));
    await showing("insurance");
    await expect.poll(sectionOrder).toEqual(["medication", "todo", "entry"]);
    // Each section's rows sit in a filled box, as every other list's do (B-3032).
    for (const list of document.querySelectorAll("[data-section] > ul"))
      expect(getComputedStyle(list).backgroundColor).not.toBe("rgba(0, 0, 0, 0)");
    // The deleted "Insurance card copy" has no document.
    expect(todoResults()).toEqual([FORM.id]);
    await expect.element(page.getByRole("heading", { name: /Todos/ })).toBeVisible();
    await expect.element(page.getByRole("link", { name: "Insurance form" })).toBeVisible();
    expect(result(FORM.id)?.textContent).toContain("Due tomorrow");
    expect(result(FORM.id)?.hasAttribute("data-done")).toBe(false);
    expect(document.querySelector("[data-search-status]")?.textContent).toBe(
      "1 medication, 1 todo and 1 entry",
    );

    await searchFor("claim number");
    expect(todoResults()).toEqual([FORM.id]);
    const snippet = result(FORM.id)?.querySelector("[data-snippet]");
    expect(snippet?.textContent).toContain("claim number");
    expect(snippet?.querySelectorAll("mark")).toHaveLength(2);

    await searchFor("referral");
    expect(todoResults()).toEqual([FAX.id]);
    const row = result(FAX.id)!;
    expect(row.hasAttribute("data-done")).toBe(true);
    // The Todos page's done line (`TodoRow`).
    expect(row.querySelector("[data-todo-due]")?.textContent).toMatch(/^Done by /);
    expect(row.textContent).not.toContain("Due");

    await searchFor("insurance");
    await userEvent.click(page.getByRole("link", { name: "Insurance form" }));
    await expect.poll(device.location).toBe(`/app/groups/${TEST_GROUP.id}/todos/${FORM.id}`);
    await expect.element(page.getByRole("heading", { name: "Insurance form" })).toBeVisible();
  });

  test("a todo that arrives, is renamed or is deleted is followed (the index's triggers)", async () => {
    const device = await open(searchUrl("pharmacy"));
    await expect
      .poll(() => document.querySelector("[data-search-status]")?.textContent)
      .toBe(resultCountText([], "pharmacy"));
    const id = "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f7d04";
    await device.sync(todo({ id, title: "Call the pharmacy" }));
    await expect.poll(todoResults).toEqual([id]);
    await device.sync(todo({ id, title: "Phone the pharmacy" }));
    await expect.element(page.getByRole("link", { name: "Phone the pharmacy" })).toBeVisible();
    await device.sync(todo({ id, title: "Phone the pharmacy", deletedAt: hoursAgo(0) }));
    await expect.poll(todoResults).toEqual([]);
  });

  test("found steps show in their whole tree, once, only the matches marked; each row ticks and unticks there", async () => {
    await open(searchUrl("packing"), tree());
    await showing("packing");
    await expect
      .poll(() => shownRows().sort())
      .toEqual([MOVE, KITCHEN, TAPE, LABELS, MOVERS].map((t) => t.id));
    expect(rowOf(KITCHEN.id)?.closest(`li:has(> [data-todo="${MOVE.id}"])`)).not.toBeNull();
    expect(document.querySelector("[data-search-status]")?.textContent).toBe("1 todo");
    // The stem matches "Pack the kitchen" too; Labels only by its notes.
    expect(todoResults().sort()).toEqual([KITCHEN.id, TAPE.id, LABELS.id]);
    expect(rowOf(TAPE.id)?.querySelector("[data-todo-title] mark")?.textContent).toBe("packing");
    expect(rowOf(LABELS.id)?.querySelector("[data-snippet] mark")?.textContent).toBe("packing");
    expect(rowOf(MOVE.id)?.querySelector("mark, [data-snippet]")).toBeNull();
    expect(tickOf(MOVERS.id)?.checked).toBe(true);

    await userEvent.click(await found(() => tickOf(TAPE.id)));
    await expect.poll(() => tickOf(TAPE.id)?.checked).toBe(true);
    await expect
      .poll(() => rowOf(KITCHEN.id)?.querySelector("[data-todo-progress]")?.textContent)
      .toBe("1 of 2 done");
    await userEvent.click(await found(() => tickOf(TAPE.id)));
    await expect.poll(() => tickOf(TAPE.id)?.checked).toBe(false);
    // A row that didn't match ticks too: the done step reopens.
    await userEvent.click(await found(() => tickOf(MOVERS.id)));
    await expect.poll(() => tickOf(MOVERS.id)?.checked).toBe(false);
    expect(shownRows()).toHaveLength(5);
  });

  test("a viewer ticks only their own", async () => {
    await open(searchUrl("tape"), tree(), "viewer");
    await found(() => tickOf(TAPE.id));
    expect(tickOf(LABELS.id)).toBeNull();
    expect(tickOf(MOVE.id)).toBeNull();
  });

  test("the limit counts trees, not their matching steps", async () => {
    const steps = Array.from({ length: 6 }, (_, i) =>
      todo({
        id: `7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f7c0${i}`,
        title: `Tape box ${i + 1}`,
        parentId: MOVE.id,
      }),
    );
    const other = todo({ id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f7c09", title: "Return the spare tape" });
    await open(searchUrl("tape"), [MOVE, ...steps, other]);
    await expect.poll(() => shownRows().length).toBe(8);
    expect(document.querySelector("[data-search-status]")?.textContent).toBe("2 todos");
    expect(document.querySelector("[data-show-all]")).toBeNull();
  });

  test("?all=todo shows the todos in full", async () => {
    const many = Array.from({ length: 7 }, (_, i) =>
      todo({ id: `7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f7e0${i}`, title: `Refill form ${i + 1}` }),
    );
    await open(searchUrl("refill"), many);
    await expect.poll(() => todoResults().length).toBe(5);
    await expect.element(page.getByRole("link", { name: /Show all 7/ })).toBeVisible();
    await userEvent.click(page.getByRole("link", { name: /Show all 7/ }));
    await expect.poll(() => todoResults().length).toBe(7);
    await expect.element(page.getByRole("link", { name: /Show fewer/ })).toBeVisible();
  });
});
