import { entryTodoId, entryTodoService, getDb, timelineEntryService, todoService } from "@caretook/data";
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { createWorld, ok } from "../../data/test/fixtures";
import { clientFor } from "./testing";

// sync.upload for a reschedule that keeps the old event cancelled:
// the device moves the old event's todo links to the new event,
// a DELETE of each old link and a PUT of its `entryTodoId(newId, todoId)`.
// The server ends with one link per todo, on the new event. The device side
// is eventTodos.browser.test.tsx's. An old client's todo PUT or PATCH may
// still carry `event_id`: it is accepted and ignored.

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
  it("the old links' DELETE and the new ones' PUT leave one link on the new event", async () => {
    const { u, group } = await createWorld({ members: ["caretaker"] });
    const ctx = u.caretaker.ctx;
    const old = ok(await timelineEntryService.create(ctx, event(group.id, "Cardiology follow-up", 2)))!;
    const moved = ok(await timelineEntryService.create(ctx, event(group.id, "Cardiology follow-up", 5)))!;
    // An open todo linked through the service, and a done one linked by an uploaded row.
    const open = ok(await todoService.create(ctx, { groupId: group.id, title: "Bring the BP log" }))!;
    ok(await entryTodoService.link(ctx, { groupId: group.id, entryId: old.id, todoId: open.id }));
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
        link("DELETE", old.id, open.id),
        link("PUT", moved.id, open.id),
        link("DELETE", old.id, linked.id),
        link("PUT", moved.id, linked.id),
      ],
    });
    expect(res.results.map((r) => r.status)).toEqual(["applied", "applied", "applied", "applied"]);

    const { rows } = await getDb().$client.query<{ entry_id: string; todo_id: string }>(
      "SELECT entry_id, todo_id FROM timeline_entry_todo WHERE todo_id = ANY($1) ORDER BY todo_id",
      [[open.id, linked.id]],
    );
    expect(rows).toEqual(
      [
        { entry_id: moved.id, todo_id: open.id },
        { entry_id: moved.id, todo_id: linked.id },
      ].sort((a, b) => a.todo_id.localeCompare(b.todo_id)),
    );
  });

  it("accepts an old client's `event_id` on a todo PUT and PATCH, and ignores it: no link row is made", async () => {
    const { u, group } = await createWorld({ members: ["caretaker"] });
    const ctx = u.caretaker.ctx;
    const other = ok(await timelineEntryService.create(ctx, event(group.id, "Eye exam", 6)))!;
    const legacy = ok(
      await todoService.create(ctx, { groupId: group.id, title: "Bring the insurance card" }),
    )!;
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

    const todos = await getDb().$client.query<{ id: string; title: string }>(
      "SELECT id, title FROM todo WHERE id = ANY($1)",
      [[legacy.id, id]],
    );
    expect(Object.fromEntries(todos.rows.map((t) => [t.id, t.title]))).toEqual({
      [legacy.id]: "Bring both cards",
      [id]: "Fill out the intake form",
    });
    const links = await getDb().$client.query("SELECT 1 FROM timeline_entry_todo WHERE todo_id = ANY($1)", [
      [legacy.id, id],
    ]);
    expect(links.rows).toEqual([]);
  });
});
