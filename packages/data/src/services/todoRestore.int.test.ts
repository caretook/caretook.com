import type { TodoCreateInput } from "../db";

import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { createWorld, newYDoc, ok, typeParagraph } from "../../test/fixtures";
import { isError } from "../errors";
import { noteDocumentService, providerService, todoService } from ".";

// Undo of one's own todo delete on the server (`todoService.restoreOwn`,
// over the soft-delete model's `restoreOwnDelete`): each row of the deleted
// tree comes back with the content the device kept, parents first, its
// notes after it; only for the member who deleted it, within their delete
// permission; and its parent follows it (the rollup). Each test builds its
// own world.

const codeOf = (res: unknown) => (isError(res) ? res.code : "ok");

const setup = async () => {
  const world = await createWorld();
  const { u, group } = world;
  const add = async (overrides: Partial<TodoCreateInput> = {}) =>
    ok(await todoService.create(u.caretaker.ctx, { groupId: group.id, title: "Get ready", ...overrides }))!;
  const stored = async (id: string) =>
    ok(await todoService.getById(u.owner.ctx, id, { includeDeleted: true }))!;
  /** A todo's notes as the device keeps them before a delete: one Yjs update. */
  const notes = async (todoId: string, text: string) => {
    ok(await noteDocumentService.create(u.caretaker.ctx, { id: todoId, groupId: group.id, subject: "todo" }));
    const data = typeParagraph(newYDoc(), text);
    const append = () =>
      noteDocumentService.appendUpdate(u.caretaker.ctx, {
        id: randomUUID(),
        groupId: group.id,
        documentId: todoId,
        data,
      });
    ok(await append());
    return append;
  };
  const text = async (todoId: string) => ok(await noteDocumentService.currentText(u.viewer.ctx, todoId));
  return { ...world, add, stored, notes, text };
};

describe("todoService.restoreOwn", () => {
  it("brings a writer's deleted todo and its two subtasks back row by row, with titles and notes", async () => {
    const { u, group, add, stored, notes, text } = await setup();
    const provider = ok(
      await providerService.create(u.owner.ctx, { groupId: group.id, type: "clinician", name: "Dr. Rivera" }),
    )!;
    const top = await add({ title: "Hospital stay", assigneeName: "Aunt May", providerId: provider.id });
    const bag = await add({ title: "Pack a bag", parentId: top.id });
    const forms = await add({ title: "Sign the forms", parentId: top.id });
    const topNotes = await notes(top.id, "Ward 4, visiting from 2pm");
    const bagNotes = await notes(bag.id, "Charger and slippers");
    const before = await stored(top.id);

    const removed = ok(await todoService.remove(u.caretaker.ctx, top.id));
    expect(new Set(removed.ids)).toEqual(new Set([top.id, bag.id, forms.id]));
    expect(await stored(top.id)).toMatchObject({ title: "", assigneeName: null, providerId: null });
    // The notes are emptied with the delete, and refuse updates while the todo is deleted.
    expect(codeOf(await topNotes())).toBe("noteDocumentService:notFound");

    // Parents first, each an upload of its own, then the documents.
    const back = ok(
      await todoService.restoreOwn(u.caretaker.ctx, top.id, {
        title: "Hospital stay",
        assigneeName: "Aunt May",
        providerId: provider.id,
      }),
    );
    expect(back).toMatchObject({
      id: top.id,
      deletedAt: null,
      title: "Hospital stay",
      assigneeName: "Aunt May",
      providerId: provider.id,
      createdBy: u.caretaker.user.id,
      createdAt: before.createdAt,
    });
    ok(await todoService.restoreOwn(u.caretaker.ctx, bag.id, { title: "Pack a bag" }));
    ok(await todoService.restoreOwn(u.caretaker.ctx, forms.id, { title: "Sign the forms" }));
    ok(await topNotes());
    ok(await bagNotes());

    expect(await stored(bag.id)).toMatchObject({ deletedAt: null, title: "Pack a bag", parentId: top.id });
    expect(await stored(forms.id)).toMatchObject({ deletedAt: null, title: "Sign the forms" });
    expect(await text(top.id)).toBe("Ward 4, visiting from 2pm");
    expect(await text(bag.id)).toBe("Charger and slippers");
  });

  it("changes nothing for another member's delete, a viewer, a live todo or a subtask whose parent stays deleted", async () => {
    const { u, add, stored } = await setup();
    const todo = await add({ title: "Call the pharmacy" });
    ok(await todoService.remove(u.caretaker.ctx, todo.id));
    for (const who of ["owner", "admin", "viewer"] as const)
      expect(await todoService.restoreOwn(u[who].ctx, todo.id, { title: "Call the pharmacy" })).toBeNull();
    expect(await stored(todo.id)).toMatchObject({ title: "" });
    expect((await stored(todo.id)).deletedAt).not.toBeNull();

    const live = await add({ title: "Walk the dog" });
    expect(await todoService.restoreOwn(u.caretaker.ctx, live.id, { title: "Changed" })).toBeNull();
    expect((await stored(live.id)).title).toBe("Walk the dog");

    // The admin deleted the parent; the caretaker's own subtask delete stays with it.
    const top = await add({ title: "Move rooms" });
    const sub = await add({ title: "Label the boxes", parentId: top.id });
    ok(await todoService.remove(u.caretaker.ctx, sub.id));
    ok(await todoService.remove(u.admin.ctx, top.id));
    expect(await todoService.restoreOwn(u.caretaker.ctx, sub.id, { title: "Label the boxes" })).toBeNull();
    expect((await stored(sub.id)).deletedAt).not.toBeNull();
  });

  it("reopens a done parent when an open subtask comes back under it", async () => {
    const { u, add, stored } = await setup();
    const top = await add({ title: "Prepare for the visit" });
    const done = await add({ title: "Book the taxi", parentId: top.id });
    const open = await add({ title: "Print the letter", parentId: top.id });
    ok(await todoService.complete(u.caretaker.ctx, done.id));
    // The last open subtask goes, and the parent is ticked by hand.
    ok(await todoService.remove(u.caretaker.ctx, open.id));
    expect((await stored(top.id)).doneAt).toBeNull();
    ok(await todoService.complete(u.caretaker.ctx, top.id));
    expect((await stored(top.id)).doneAt).not.toBeNull();

    ok(await todoService.restoreOwn(u.caretaker.ctx, open.id, { title: "Print the letter" }));
    expect(await stored(open.id)).toMatchObject({ deletedAt: null, doneAt: null, title: "Print the letter" });
    expect(await stored(top.id)).toMatchObject({ doneAt: null, doneBy: null });
  });
});
