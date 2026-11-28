import {
  entryTodoId,
  entryTodoService,
  getDb,
  SYSTEM_USER,
  timelineEntryService,
  todoModel,
  todoService,
} from "@caretook/data";
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { createWorld, ok } from "../../data/test/fixtures";
import { clientFor } from "./testing";

// sync.upload for a reschedule that keeps the old event cancelled (planner-3
// slice 2): the device moves the old event's todo links to the new event,
// a DELETE of each old link and a PUT of its `entryTodoId(newId, todoId)`.
// The server ends with one link per todo, on the new event, and leaves an
// old client's `todo.event_id` as it was. The device side is
// eventTodos.browser.test.tsx's. An old client's todo PUT or PATCH may still
// carry `event_id`: it is accepted and ignored.

const SAVED_AT = "2026-11-17T21:45:25.229000Z";
const DAY = 86_400_000;

const event = (groupId: string, title: string, days: number) => ({
  groupId,
  kind: "event" as const,
  title,
  occurredAt: new Date(Date.now() + days * DAY).toISOString(),
  timeZone: "America/Los_Angeles",
});

describe("sync.upload: a reschedule's moved todo links", () => {
  it("the old links' DELETE and the new ones' PUT leave one link on the new event, and leave `event_id` as it was", async () => {
    const { u, group } = await createWorld({ members: ["caretaker"] });
    const ctx = u.caretaker.ctx;
    const old = ok(await timelineEntryService.create(ctx, event(group.id, "Cardiology follow-up", 2)))!;
    const moved = ok(await timelineEntryService.create(ctx, event(group.id, "Cardiology follow-up", 5)))!;
    // An old client's todo (its `event_id`, written as the system, and its link row), and one
    // linked by a row alone, done.
    const legacy = ok(await todoService.create(ctx, { groupId: group.id, title: "Bring the BP log" }))!;
    const [stored] =
      ok(
        await todoModel.update({
          authUser: SYSTEM_USER,
          filter: { id: { type: "eq", value: legacy.id } },
          data: { eventId: old.id },
        }),
      ) ?? [];
    expect(stored?.eventId).toBe(old.id);
    ok(await entryTodoService.link(ctx, { groupId: group.id, entryId: old.id, todoId: legacy.id }));
    const linked = ok(await todoService.create(ctx, { groupId: group.id, title: "Book the ride" }))!;
    ok(await todoService.complete(ctx, linked.id));
    const caretaker = clientFor(ctx.authUser);
    const link = (op: "PUT" | "DELETE", entryId: string, todoId: string) => ({
      op,
      table: "timeline_entry_todo",
      id: entryTodoId(entryId, todoId),
      data:
        op === "DELETE"
          ? null
          : {
              group_id: group.id,
              entry_id: entryId,
              todo_id: todoId,
              created_at: SAVED_AT,
              updated_at: SAVED_AT,
            },
    });
    const put = await caretaker.sync.upload({ ops: [link("PUT", old.id, linked.id)] });
    expect(put.results.map((r) => r.status)).toEqual(["applied"]);

    const res = await caretaker.sync.upload({
      ops: [
        link("DELETE", old.id, legacy.id),
        link("PUT", moved.id, legacy.id),
        link("DELETE", old.id, linked.id),
        link("PUT", moved.id, linked.id),
      ],
    });
    expect(res.results.map((r) => r.status)).toEqual(["applied", "applied", "applied", "applied"]);

    const { rows } = await getDb().$client.query<{ entry_id: string; todo_id: string }>(
      "SELECT entry_id, todo_id FROM timeline_entry_todo WHERE todo_id = ANY($1) ORDER BY todo_id",
      [[legacy.id, linked.id]],
    );
    expect(rows).toEqual(
      [
        { entry_id: moved.id, todo_id: legacy.id },
        { entry_id: moved.id, todo_id: linked.id },
      ].sort((a, b) => a.todo_id.localeCompare(b.todo_id)),
    );
    const todos = await getDb().$client.query<{ id: string; event_id: string | null }>(
      "SELECT id, event_id FROM todo WHERE id = ANY($1)",
      [[legacy.id, linked.id]],
    );
    expect(Object.fromEntries(todos.rows.map((t) => [t.id, t.event_id]))).toEqual({
      [legacy.id]: old.id,
      [linked.id]: null,
    });
  });

  it("accepts an old client's `event_id` on a todo PUT and PATCH, and ignores it: the column stays and no link row is made", async () => {
    const { u, group } = await createWorld({ members: ["caretaker"] });
    const ctx = u.caretaker.ctx;
    const old = ok(await timelineEntryService.create(ctx, event(group.id, "Dental cleaning", 3)))!;
    const other = ok(await timelineEntryService.create(ctx, event(group.id, "Eye exam", 6)))!;
    const legacy = ok(
      await todoService.create(ctx, { groupId: group.id, title: "Bring the insurance card" }),
    )!;
    ok(
      await todoModel.update({
        authUser: SYSTEM_USER,
        filter: { id: { type: "eq", value: legacy.id } },
        data: { eventId: old.id },
      }),
    );
    const id = randomUUID();
    const caretaker = clientFor(ctx.authUser);

    const res = await caretaker.sync.upload({
      ops: [
        {
          op: "PUT",
          table: "todo",
          id,
          data: {
            group_id: group.id,
            title: "Fill out the intake form",
            event_id: other.id,
            created_at: SAVED_AT,
            updated_at: SAVED_AT,
          },
        },
        {
          op: "PATCH",
          table: "todo",
          id: legacy.id,
          data: { title: "Bring both cards", event_id: other.id },
        },
        { op: "PATCH", table: "todo", id: legacy.id, data: { event_id: null } },
      ],
    });
    expect(res.results.map((r) => r.status)).toEqual(["applied", "applied", "applied"]);

    const todos = await getDb().$client.query<{ id: string; title: string; event_id: string | null }>(
      "SELECT id, title, event_id FROM todo WHERE id = ANY($1)",
      [[legacy.id, id]],
    );
    expect(Object.fromEntries(todos.rows.map((t) => [t.id, [t.title, t.event_id]]))).toEqual({
      [legacy.id]: ["Bring both cards", old.id],
      [id]: ["Fill out the intake form", null],
    });
    const links = await getDb().$client.query("SELECT 1 FROM timeline_entry_todo WHERE todo_id = ANY($1)", [
      [legacy.id, id],
    ]);
    expect(links.rows).toEqual([]);
  });
});
