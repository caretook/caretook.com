import { afterEach, describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { renderWithDevice } from "../../../test/device";
import { TEST_GROUP, todo } from "../../../test/fixtures";
import { clearTodoUndo } from "~/lib/todos/todoUndo";
import * as todosRoute from "../../routes/app/groups/todos/route";

// The tick's Undo toast closed with its x ends its offer: the next tick
// starts a fresh "Done: <title>" whose Undo reopens only that todo. A tick
// while the toast is still up joins it, as before.

const FIRST = { id: "3b8f2c10-6a4d-4e7b-9c21-5d0e8f1a7001", title: "Water the ferns" };
const SECOND = { id: "3b8f2c10-6a4d-4e7b-9c21-5d0e8f1a7002", title: "Fold the laundry" };

const open = () =>
  renderWithDevice({
    route: { path: "/app/groups/:groupId/todos", module: todosRoute },
    url: `/app/groups/${TEST_GROUP.id}/todos`,
    fixtures: [todo(FIRST), todo(SECOND)],
  });

const tick = (title: string) => userEvent.click(page.getByRole("checkbox", { name: `Mark “${title}” done` }));
/**
 * A ticked todo's row has moved to Done. The toast comes with the write, before the lists' own queries
 * move the rows: a click on another row before that can land on the one that took its place.
 */
const movedToDone = async (title: string) => {
  await expect.element(page.getByRole("checkbox", { name: `Mark “${title}” done` })).not.toBeInTheDocument();
  await expect.element(page.getByRole("checkbox", { name: `Reopen “${title}”` })).toBeInTheDocument();
};
const undoToast = (message: string) => page.getByRole("alertdialog", { name: message });
const TOAST = () => document.querySelector("[data-todo-undo-toast]");

const done = async (device: Awaited<ReturnType<typeof open>>, id: string) =>
  (await device.query<{ done_at: string | null }>("SELECT done_at FROM todo WHERE id = ?", [id]))[0]
    ?.done_at != null;

afterEach(() => clearTodoUndo());

describe("closing a todo's Undo toast", () => {
  test("a tick before the toast is closed joins it; closed with its x, the next tick starts a fresh offer whose Undo reopens only that todo", async () => {
    const device = await open();
    await expect
      .element(page.getByRole("checkbox", { name: `Mark “${FIRST.title}” done` }))
      .toBeInTheDocument();

    await tick(FIRST.title);
    await expect.element(undoToast(`Done: ${FIRST.title}`)).toBeInTheDocument();
    await movedToDone(FIRST.title);
    await tick(SECOND.title);
    const both = undoToast("Done: 2 to-dos");
    await expect.element(both).toBeInTheDocument();
    await expect.poll(() => document.querySelectorAll("[data-todo-undo-toast]").length).toBe(1);
    await userEvent.click(both.getByRole("button", { name: "Undo" }));
    await expect.poll(() => done(device, FIRST.id)).toBe(false);
    await expect.poll(() => done(device, SECOND.id)).toBe(false);

    await tick(FIRST.title);
    const first = undoToast(`Done: ${FIRST.title}`);
    await expect.element(first).toBeInTheDocument();
    await movedToDone(FIRST.title);
    await userEvent.click(first.getByRole("button", { name: "Dismiss" }));
    await expect.poll(TOAST).toBeNull();

    await tick(SECOND.title);
    const second = undoToast(`Done: ${SECOND.title}`);
    await expect.element(second).toBeInTheDocument();
    await expect.element(undoToast("Done: 2 to-dos")).not.toBeInTheDocument();
    await expect.poll(() => done(device, SECOND.id)).toBe(true);

    await userEvent.click(second.getByRole("button", { name: "Undo" }));
    await expect.poll(() => done(device, SECOND.id)).toBe(false);
    await device.settle();
    expect(await done(device, FIRST.id)).toBe(true);
  });
});
