import type { TodoCreateInput } from "../db";

import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { createWorld, ok } from "../../test/fixtures";
import { isError } from "../errors";
import {
  careGroupMemberService,
  entryTodoService,
  medicationService,
  noteDocumentService,
  providerService,
  todoService,
  timelineEntryService,
} from ".";

// Every test builds its own group and users, so tests never depend on each other.

const WRITERS = ["owner", "admin", "caretaker"] as const;

const codeOf = (res: unknown) => (isError(res) ? res.code : "ok");
const issuesOf = (res: unknown) =>
  isError(res)
    ? ((res.meta as { issues?: { path: string }[] } | undefined)?.issues ?? []).map((i) => i.path)
    : [];

const setup = async () => {
  const { u, group, recipient } = await createWorld({ extras: ["outsider", "staff"] });
  const input = (overrides: Partial<TodoCreateInput> = {}): TodoCreateInput => ({
    groupId: group.id,
    title: "Call the pharmacy",
    ...overrides,
  });
  const addTodo = async (overrides: Partial<TodoCreateInput> = {}) => {
    const todo = ok(await todoService.create(u.caretaker.ctx, input(overrides)));
    if (!todo) throw new Error("todo not readable");
    return todo;
  };
  return { u, group, recipient, input, addTodo };
};

describe("todoService: roles", () => {
  it("lets writers create, update, complete, reopen and delete; outsiders and staff see nothing", async () => {
    const { u, group, recipient, input, addTodo } = await setup();

    for (const role of WRITERS) {
      const created = ok(await todoService.create(u[role].ctx, input({ title: `By ${role}` })));
      expect(created).toMatchObject({
        groupId: group.id,
        recipientId: recipient.id,
        title: `By ${role}`,
        assigneeId: null,
        doneAt: null,
        createdBy: u[role].user.id,
      });
      const updated = ok(await todoService.update(u[role].ctx, created!.id, { dueOn: "2026-12-01" }));
      expect(updated).toMatchObject({ dueOn: "2026-12-01", updatedBy: u[role].user.id });
      const done = ok(await todoService.complete(u[role].ctx, created!.id));
      expect(done).toMatchObject({ doneBy: u[role].user.id });
      expect(done!.doneAt).not.toBeNull();
      expect(ok(await todoService.reopen(u[role].ctx, created!.id))).toMatchObject({
        doneAt: null,
        doneBy: null,
      });
      ok(await todoService.remove(u[role].ctx, created!.id));
      expect(await todoService.getById(u.owner.ctx, created!.id)).toBeNull();
    }

    const todo = await addTodo();
    expect(codeOf(await todoService.create(u.viewer.ctx, input()))).toBe("permissions:unauthorized");
    expect(codeOf(await todoService.remove(u.viewer.ctx, todo.id))).toBe("permissions:unauthorized");
    for (const role of ["outsider", "staff"] as const) {
      expect(codeOf(await todoService.create(u[role].ctx, input()))).toBe("permissions:unauthorized");
      expect(await todoService.getById(u[role].ctx, todo.id)).toBeNull();
      expect(ok(await todoService.list(u[role].ctx, { groupId: group.id })).data).toEqual([]);
      expect(codeOf(await todoService.update(u[role].ctx, todo.id, { title: "Nope" }))).toBe(
        "todoService:notFound",
      );
      expect(codeOf(await todoService.complete(u[role].ctx, todo.id))).toBe("todoService:notFound");
      expect(codeOf(await todoService.remove(u[role].ctx, todo.id))).toBe("todoService:notFound");
    }
  });

  it("lets every member read the group's todos", async () => {
    const { u, group, addTodo } = await setup();
    const todo = await addTodo();
    for (const role of [...WRITERS, "viewer"] as const) {
      const page = ok(await todoService.list(u[role].ctx, { groupId: group.id }));
      expect(page.data.map((t) => t.id)).toEqual([todo.id]);
      expect(ok(await todoService.getById(u[role].ctx, todo.id))).toMatchObject({ id: todo.id });
    }
  });
});

describe("todoService: viewers complete only their own todos", () => {
  it("lets a viewer complete and reopen a todo assigned to them", async () => {
    const { u, addTodo } = await setup();
    const todo = await addTodo({ assigneeId: u.viewer.user.id });
    const done = ok(await todoService.complete(u.viewer.ctx, todo.id));
    expect(done).toMatchObject({ doneBy: u.viewer.user.id });
    // Completing again keeps who finished it first.
    expect(ok(await todoService.complete(u.owner.ctx, todo.id))).toMatchObject({ doneBy: u.viewer.user.id });
    expect(ok(await todoService.reopen(u.viewer.ctx, todo.id))).toMatchObject({ doneAt: null, doneBy: null });
  });

  it("refuses a viewer on someone else's todo, an unassigned one, a typed name's, and any edit", async () => {
    const { u, addTodo } = await setup();
    const others = await addTodo({ assigneeId: u.caretaker.user.id });
    const unassigned = await addTodo();
    const typed = await addTodo({ assigneeName: "Aunt May" });
    const own = await addTodo({ assigneeId: u.viewer.user.id });

    for (const todo of [others, unassigned, typed]) {
      expect(codeOf(await todoService.complete(u.viewer.ctx, todo.id))).toBe("todoService:completionOnly");
      expect(codeOf(await todoService.reopen(u.viewer.ctx, todo.id))).toBe("todoService:completionOnly");
    }
    expect(codeOf(await todoService.update(u.viewer.ctx, own.id, { title: "Mine now" }))).toBe(
      "todoService:completionOnly",
    );
    expect(codeOf(await todoService.update(u.viewer.ctx, own.id, { assigneeId: null }))).toBe(
      "todoService:completionOnly",
    );
    expect(ok(await todoService.getById(u.owner.ctx, own.id))).toMatchObject({
      title: "Call the pharmacy",
      assigneeId: u.viewer.user.id,
    });
    // A writer completes a typed name's todo.
    expect(ok(await todoService.complete(u.caretaker.ctx, typed.id))).toMatchObject({
      doneBy: u.caretaker.user.id,
    });
  });
});

describe("todoService: content", () => {
  it("takes a member or a typed name, never both, and the member must be in the group", async () => {
    const { u, input, addTodo } = await setup();
    const both = await todoService.create(
      u.caretaker.ctx,
      input({ assigneeId: u.viewer.user.id, assigneeName: "Aunt May" }),
    );
    expect(codeOf(both)).toBe("todoService:invalid");
    expect(issuesOf(both)).toEqual(["assigneeName"]);

    const outsider = await todoService.create(u.caretaker.ctx, input({ assigneeId: u.outsider.user.id }));
    expect(codeOf(outsider)).toBe("todoService:assigneeNotMember");
    expect(issuesOf(outsider)).toEqual(["assigneeId"]);

    const typed = await addTodo({ assigneeName: "  Aunt May  " });
    expect(typed).toMatchObject({ assigneeName: "Aunt May", assigneeId: null });
    // Switching to a member clears the typed name only when the patch says so.
    expect(
      codeOf(await todoService.update(u.caretaker.ctx, typed.id, { assigneeId: u.viewer.user.id })),
    ).toBe("todoService:invalid");
    expect(
      ok(
        await todoService.update(u.caretaker.ctx, typed.id, {
          assigneeId: u.viewer.user.id,
          assigneeName: null,
        }),
      ),
    ).toMatchObject({ assigneeId: u.viewer.user.id, assigneeName: null });
    expect(
      codeOf(await todoService.update(u.caretaker.ctx, typed.id, { assigneeId: u.outsider.user.id })),
    ).toBe("todoService:assigneeNotMember");
  });

  it("needs a title, and a day for a time", async () => {
    const { u, input, addTodo } = await setup();
    expect(issuesOf(await todoService.create(u.caretaker.ctx, input({ title: "   " })))).toEqual(["title"]);
    expect(issuesOf(await todoService.create(u.caretaker.ctx, input({ dueTime: "17:00" })))).toEqual([
      "dueTime",
    ]);
    expect(
      issuesOf(await todoService.create(u.caretaker.ctx, input({ dueOn: "2026-12-01", dueTime: "5pm" }))),
    ).toEqual(["dueTime"]);
    const todo = await addTodo({ dueOn: "2026-12-01", dueTime: "17:00" });
    expect(todo).toMatchObject({ dueOn: "2026-12-01", dueTime: "17:00" });
    // Clearing the day keeps the time: refused against the merged todo.
    expect(issuesOf(await todoService.update(u.caretaker.ctx, todo.id, { dueOn: null }))).toEqual([
      "dueTime",
    ]);
  });

  it("is idempotent on create with a device's id", async () => {
    const { u, input } = await setup();
    const id = randomUUID();
    const first = ok(await todoService.create(u.caretaker.ctx, input({ id })));
    const again = ok(await todoService.create(u.caretaker.ctx, input({ id, title: "Different" })));
    expect(again).toMatchObject({ id: first!.id, title: "Call the pharmacy" });
  });

  it("soft-deletes: hidden from reads, kept for sync, not editable", async () => {
    const { u, group, addTodo } = await setup();
    const todo = await addTodo();
    ok(await todoService.remove(u.caretaker.ctx, todo.id));
    expect(await todoService.getById(u.owner.ctx, todo.id)).toBeNull();
    expect(
      ok(await todoService.getById(u.owner.ctx, todo.id, { includeDeleted: true }))!.deletedAt,
    ).not.toBeNull();
    expect(ok(await todoService.list(u.owner.ctx, { groupId: group.id })).data).toEqual([]);
    expect(codeOf(await todoService.update(u.caretaker.ctx, todo.id, { title: "Back" }))).toBe(
      "todoService:notFound",
    );
    expect(codeOf(await todoService.remove(u.caretaker.ctx, todo.id))).toBe("todoService:notFound");
  });

  it("checks links: live and in the group", async () => {
    const { u, group, input, addTodo } = await setup();
    const provider = ok(
      await providerService.create(u.caretaker.ctx, {
        groupId: group.id,
        type: "pharmacy",
        name: "Corner Pharmacy",
      }),
    )!;
    const linked = await addTodo({ providerId: provider.id });
    expect(linked).toMatchObject({ providerId: provider.id });

    expect(
      issuesOf(await todoService.create(u.caretaker.ctx, input({ medicationId: randomUUID() }))),
    ).toEqual(["medicationId"]);

    // A provider deleted later stays linked; a new link to it is refused.
    ok(await providerService.remove(u.caretaker.ctx, provider.id));
    expect(ok(await todoService.update(u.caretaker.ctx, linked.id, { title: "Call them" }))).toMatchObject({
      providerId: provider.id,
    });
    expect(issuesOf(await todoService.create(u.caretaker.ctx, input({ providerId: provider.id })))).toEqual([
      "providerId",
    ]);

    // Another group's medication.
    const other = await setup();
    const med = ok(
      await medicationService.create(other.u.caretaker.ctx, {
        groupId: other.group.id,
        name: "Metformin",
        schedule: { type: "asNeeded" },
      }),
    )!;
    expect(issuesOf(await todoService.update(u.caretaker.ctx, linked.id, { medicationId: med.id }))).toEqual([
      "medicationId",
    ]);
  });
});

describe("todoService: links over time (todos slice 3)", () => {
  const eventIn = async (ctx: Parameters<typeof timelineEntryService.create>[0], groupId: string) =>
    ok(
      await timelineEntryService.create(ctx, {
        groupId,
        kind: "event",
        title: "Cardiology follow-up",
        occurredAt: new Date(Date.now() + 2 * 86_400_000).toISOString(),
        timeZone: "America/Los_Angeles",
      }),
    )!;

  it("keeps a deleted provider's and medication's link readable", async () => {
    const { u, group, addTodo } = await setup();
    const provider = ok(
      await providerService.create(u.caretaker.ctx, {
        groupId: group.id,
        type: "clinician",
        name: "Dr. Lark",
      }),
    )!;
    const medication = ok(
      await medicationService.create(u.caretaker.ctx, {
        groupId: group.id,
        name: "Latanoprost",
        schedule: { type: "asNeeded" },
      }),
    )!;
    const linked = await addTodo({ providerId: provider.id, medicationId: medication.id });
    ok(await providerService.remove(u.caretaker.ctx, provider.id));
    ok(await medicationService.remove(u.caretaker.ctx, medication.id));

    // Every member still reads the links; an edit that leaves them alone is fine.
    expect(ok(await todoService.getById(u.viewer.ctx, linked.id))).toMatchObject({
      providerId: provider.id,
      medicationId: medication.id,
    });
    expect(
      ok(await todoService.update(u.caretaker.ctx, linked.id, { title: "Refill at the new pharmacy" })),
    ).toMatchObject({ providerId: provider.id, medicationId: medication.id });
    // Clearing a removed link is fine too.
    expect(ok(await todoService.update(u.caretaker.ctx, linked.id, { providerId: null }))).toMatchObject({
      providerId: null,
      medicationId: medication.id,
    });
  });

  it("leaves a deleted event's linked todos as they were, open and done alike", async () => {
    const { u, group, addTodo } = await setup();
    const event = await eventIn(u.caretaker.ctx, group.id);
    const open = await addTodo({ title: "Bring the insurance card" });
    const done = await addTodo({ title: "Print the BP log" });
    for (const todo of [open, done])
      ok(
        await entryTodoService.link(u.caretaker.ctx, {
          groupId: group.id,
          entryId: event.id,
          todoId: todo.id,
        }),
      );
    ok(await todoService.complete(u.caretaker.ctx, done.id));

    // A viewer can't delete the event, so nothing changes.
    expect(codeOf(await timelineEntryService.remove(u.viewer.ctx, event.id))).not.toBe("ok");

    ok(await timelineEntryService.remove(u.caretaker.ctx, event.id));
    expect(ok(await todoService.getById(u.owner.ctx, open.id))).toMatchObject({
      title: "Bring the insurance card",
      doneAt: null,
    });
    const after = ok(await todoService.getById(u.owner.ctx, done.id));
    expect(after).toMatchObject({ doneBy: u.caretaker.user.id });
  });
});

describe("todoService: an old client's eventId", () => {
  const entryIn = async (
    ctx: Parameters<typeof timelineEntryService.create>[0],
    groupId: string,
    kind: "event" | "note",
  ) =>
    ok(
      await timelineEntryService.create(ctx, {
        groupId,
        kind,
        title: kind === "event" ? "Dermatology check" : "Pharmacy call",
        // A note can't be in the future.
        occurredAt: new Date(Date.now() + (kind === "event" ? 86_400_000 : -3_600_000)).toISOString(),
        timeZone: "America/Los_Angeles",
      }),
    )!;
  const linksOf = async (ctx: Parameters<typeof entryTodoService.listForTodo>[0], todoId: string) =>
    ok(await entryTodoService.listForTodo(ctx, todoId)).data.map((l) => l.entryId);

  it("is ignored on create: no link row", async () => {
    const { u, group, addTodo } = await setup();
    const event = await entryIn(u.caretaker.ctx, group.id, "event");
    const note = await entryIn(u.caretaker.ctx, group.id, "note");
    // An event, a note and an id that names nothing are all accepted and ignored.
    for (const eventId of [event.id, note.id, randomUUID()]) {
      const todo = await addTodo({ eventId });
      expect(await linksOf(u.owner.ctx, todo.id)).toEqual([]);
    }
  });

  it("is ignored on update: no link row", async () => {
    const { u, group, addTodo } = await setup();
    const [first, second] = [
      await entryIn(u.caretaker.ctx, group.id, "event"),
      await entryIn(u.caretaker.ctx, group.id, "event"),
    ];
    const fresh = await addTodo();
    expect(
      ok(await todoService.update(u.caretaker.ctx, fresh.id, { title: "Book it", eventId: first.id })),
    ).toMatchObject({ title: "Book it" });
    expect(await linksOf(u.owner.ctx, fresh.id)).toEqual([]);

    const legacy = await addTodo();
    for (const eventId of [second.id, null]) {
      ok(await todoService.update(u.caretaker.ctx, legacy.id, { eventId }));
    }
    expect(await linksOf(u.owner.ctx, legacy.id)).toEqual([]);

    // A viewer's tick from an old build carrying an eventId is still only a tick.
    const own = await addTodo({ assigneeId: u.viewer.user.id });
    ok(await todoService.update(u.viewer.ctx, own.id, { eventId: second.id }));
    expect(await linksOf(u.owner.ctx, own.id)).toEqual([]);
  });
});

describe("todoService: a member who goes", () => {
  it("turns their open todos into a typed name and leaves done todos alone", async () => {
    const { u, group, addTodo } = await setup();
    const open = await addTodo({ assigneeId: u.caretaker.user.id });
    const done = await addTodo({ assigneeId: u.caretaker.user.id });
    ok(await todoService.complete(u.caretaker.ctx, done.id));
    const viewers = await addTodo({ assigneeId: u.viewer.user.id });

    // Leaving.
    ok(await careGroupMemberService.leave(u.caretaker.ctx, group.id));
    expect(ok(await todoService.getById(u.owner.ctx, open.id))).toMatchObject({
      assigneeId: null,
      assigneeName: "caretaker",
    });
    expect(ok(await todoService.getById(u.owner.ctx, done.id))).toMatchObject({
      assigneeId: u.caretaker.user.id,
      assigneeName: null,
      doneBy: u.caretaker.user.id,
    });

    // Removed by the owner.
    const membership = ok(
      await careGroupMemberService.get(u.owner.ctx, {
        filter: { groupId: { type: "eq", value: group.id }, userId: { type: "eq", value: u.viewer.user.id } },
      }),
    )!;
    ok(await careGroupMemberService.remove(u.owner.ctx, membership.id));
    expect(ok(await todoService.getById(u.owner.ctx, viewers.id))).toMatchObject({
      assigneeId: null,
      assigneeName: "viewer",
    });
  });
});

describe("todoService: live notes", () => {
  it("makes a todo's document for a live todo in the group, and refuses deleted and other groups' todos", async () => {
    const { u, group, addTodo } = await setup();
    const todo = await addTodo();
    const doc = (id: string, groupId = group.id) => ({ id, groupId, subject: "todo" as const });

    const created = ok(await noteDocumentService.create(u.caretaker.ctx, doc(todo.id)));
    expect(created).toMatchObject({ id: todo.id, groupId: group.id, subject: "todo", todoId: todo.id });
    expect(created).toMatchObject({
      entryId: null,
      providerId: null,
      medicationId: null,
      carePeriodId: null,
    });
    // Idempotent, and readable through the service.
    expect(ok(await noteDocumentService.create(u.owner.ctx, doc(todo.id)))?.id).toBe(todo.id);
    expect(ok(await noteDocumentService.getById(u.viewer.ctx, todo.id))?.id).toBe(todo.id);

    // Viewers read the notes but can't make them, even on their own todo.
    const viewers = await addTodo({ assigneeId: u.viewer.user.id });
    expect(codeOf(await noteDocumentService.create(u.viewer.ctx, doc(viewers.id)))).toBe(
      "permissions:unauthorized",
    );

    // A deleted todo: none, and its document is hidden.
    const gone = await addTodo();
    ok(await todoService.remove(u.caretaker.ctx, gone.id));
    expect(codeOf(await noteDocumentService.create(u.caretaker.ctx, doc(gone.id)))).toBe(
      "noteDocumentService:todoNotFound",
    );
    ok(await todoService.remove(u.caretaker.ctx, todo.id));
    expect(codeOf(await noteDocumentService.getById(u.caretaker.ctx, todo.id))).toBe(
      "noteDocumentService:notFound",
    );

    // Another group's todo: unseen from here, and refused under either group.
    const other = await setup();
    const theirs = await other.addTodo();
    expect(codeOf(await noteDocumentService.create(u.caretaker.ctx, doc(theirs.id)))).toBe(
      "noteDocumentService:todoNotFound",
    );
    expect(codeOf(await noteDocumentService.create(other.u.caretaker.ctx, doc(theirs.id)))).toBe(
      "noteDocumentService:immutable",
    );
  });
});
