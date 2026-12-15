import type { TodoCreateInput, Tx } from "../db";
import type { FakeGoogleCalendar } from "../google";
import type { ServiceContext } from "./types";

import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createWorld, ok, system } from "../../test/fixtures";
import { racing } from "../../test/racing";
import { SYSTEM_USER } from "../constants";
import { getDb, withTransaction } from "../db";
import { adminAuditLogSchema, notificationOutboxSchema } from "../db/schema";
import { nextTodoId } from "../db/schema/appointments/series";
import { isError } from "../errors";
import { fakeGoogleCalendar, setCalendarBackgroundRunner, setGoogleCalendarClient } from "../google";
import { todoModel } from "../models";
import {
  accountDeletionService,
  careGroupInviteService,
  careGroupMemberService,
  careGroupService,
  groupAdminService,
  todoService,
} from ".";
import * as googleConnectionService from "./googleConnectionService";

// A todo given to a member while they're removed: whichever is second waits
// for the other, and no open todo stays with someone who has left. A removal
// that loses a deadlock runs again, once, and does everything once. The
// recipient is in Los Angeles; fictional groups and todos throughout.

vi.setConfig({ testTimeout: 30_000 });

const WEEKLY_MO = "FREQ=WEEKLY;INTERVAL=1;BYDAY=MO";
// Mon 2026-11-16, 12:00 in Los Angeles.
const MONDAY_NOON = "2026-11-16T20:00:00.000Z";
const NEXT_DAY = "2026-11-23";

const codeOf = (res: unknown) => {
  if (!isError(res)) return "ok";
  for (let cause: unknown = res; cause instanceof Error; cause = cause.cause)
    if ((cause as { code?: unknown }).code === "40P01") return "DEADLOCK";
  return res.code as string;
};

const setup = async () => {
  const w = await createWorld();
  // The caretaker gives the viewer todos; the owner removes them.
  const { caretaker: writer, viewer: leaver, owner } = w.u;
  const base = { groupId: w.group.id, title: "Water the ferns", dueOn: "2026-11-16" };
  const add = async (overrides: Partial<TodoCreateInput> = {}) =>
    ok(await todoService.create(writer.ctx, { ...base, ...overrides }))!;
  const row = async (id: string) => ok(await todoModel.getById(id, { ...system, includeDeleted: true }));
  /** The leaver's live todos, open or done. */
  const theirs = async () =>
    ok(
      await todoModel.list({
        ...system,
        filter: {
          groupId: { type: "eq", value: w.group.id },
          assigneeId: { type: "eq", value: leaver.user.id },
        },
      }),
    ).data;
  const membership = await w.membershipOf(leaver);
  const remove = (ctx: ServiceContext) => careGroupMemberService.remove(ctx, membership.id);
  return { ...w, writer, leaver, owner, base, add, row, theirs, membership, remove };
};
type Setup = Awaited<ReturnType<typeof setup>>;

type Write = (ctx: ServiceContext) => Promise<unknown>;
type Path = {
  /** What the write answers once the removal has committed. */
  refused: string;
  by?: "leaver";
  make: (s: Setup) => Write | Promise<Write>;
};

const NOT_MEMBER = "todoService:assigneeNotMember";

const PATHS: Record<string, Path> = {
  create: {
    refused: NOT_MEMBER,
    make: (s) => (ctx) => todoService.create(ctx, { ...s.base, assigneeId: s.leaver.user.id }),
  },
  "an uploaded create": {
    refused: NOT_MEMBER,
    make: (s) => {
      const id = randomUUID();
      return (ctx) =>
        todoService.upsert(ctx, {
          ...s.base,
          id,
          recipientId: s.recipient.id,
          assigneeId: s.leaver.user.id,
        });
    },
  },
  "an edit's new assignee": {
    refused: NOT_MEMBER,
    make: async (s) => {
      const { id } = await s.add();
      return (ctx) => todoService.update(ctx, id, { assigneeId: s.leaver.user.id });
    },
  },
  "a claim": {
    refused: "todoService:notFound",
    by: "leaver",
    make: async (s) => {
      const { id } = await s.add();
      return (ctx) => todoService.claim(ctx, id);
    },
  },
  "an uploaded skip's next": {
    refused: NOT_MEMBER,
    make: (s) => {
      const repeatId = randomUUID();
      return (ctx) =>
        todoService.upsertOccurrence(ctx, {
          ...s.base,
          id: nextTodoId(repeatId, NEXT_DAY),
          dueOn: NEXT_DAY,
          recipientId: s.recipient.id,
          repeatRule: WEEKLY_MO,
          repeatStartsOn: "2026-11-16",
          repeatId,
          assigneeId: s.leaver.user.id,
        });
    },
  },
  "a later occurrence brought back for them": {
    refused: NOT_MEMBER,
    make: async (s) => {
      const todo = await s.add({ repeatRule: WEEKLY_MO });
      ok(await todoService.complete(s.writer.ctx, todo.id, { doneAt: MONDAY_NOON }));
      const id = nextTodoId(todo.id, NEXT_DAY);
      ok(await todoService.remove(s.writer.ctx, id));
      const content = { title: s.base.title, assigneeId: s.leaver.user.id };
      return (ctx) => todoService.restoreOccurrence(ctx, id, { content });
    },
  },
  "a later occurrence that was theirs brought back": {
    refused: NOT_MEMBER,
    make: async (s) => {
      const todo = await s.add({ repeatRule: WEEKLY_MO, assigneeId: s.leaver.user.id });
      ok(await todoService.complete(s.writer.ctx, todo.id, { doneAt: MONDAY_NOON }));
      ok(await todoService.remove(s.writer.ctx, nextTodoId(todo.id, NEXT_DAY)));
      return (ctx) =>
        todoService.restoreOccurrence(ctx, nextTodoId(todo.id, NEXT_DAY), {
          content: { title: s.base.title },
        });
    },
  },
  "a tick of their repeating todo": {
    refused: "ok",
    make: async (s) => {
      const { id } = await s.add({ repeatRule: WEEKLY_MO, assigneeId: s.leaver.user.id });
      return (ctx) => todoService.complete(ctx, id, { doneAt: MONDAY_NOON });
    },
  },
  "a skip of their repeating todo": {
    refused: "ok",
    make: async (s) => {
      const { id } = await s.add({ repeatRule: WEEKLY_MO, assigneeId: s.leaver.user.id });
      return (ctx) => todoService.skip(ctx, id);
    },
  },
};

describe.each(Object.entries(PATHS))("%s", (_name, path) => {
  const race = async () => {
    const s = await setup();
    return { s, write: await path.make(s), ctx: path.by === "leaver" ? s.leaver.ctx : s.writer.ctx };
  };
  /** A tick leaves the todo itself done, and theirs, as any done todo is. */
  const open = async (s: Setup) => (await s.theirs()).filter((todo) => !todo.doneAt);

  it("is waited for by their removal, which then unassigns it", async () => {
    const { s, write, ctx } = await race();
    const { first, second } = await racing(
      (tx) => write({ ...ctx, tx }),
      () => s.remove(s.owner.ctx),
    );
    expect([codeOf(first), codeOf(second)]).toEqual(["ok", "ok"]);
    expect(await open(s)).toEqual([]);
  });

  it("waits for their removal, and sees it", async () => {
    const { s, write, ctx } = await race();
    const { first, second } = await racing(
      (tx) => s.remove({ ...s.owner.ctx, tx }),
      () => write(ctx),
    );
    expect([codeOf(first), codeOf(second)]).toEqual(["ok", path.refused]);
    expect(await open(s)).toEqual([]);
  });
});

describe("the other locks on both", () => {
  const given = async () => {
    const s = await setup();
    const { id } = await s.add();
    return {
      s,
      id,
      give: (tx: Tx) => todoService.update({ ...s.writer.ctx, tx }, id, { assigneeId: s.leaver.user.id }),
    };
  };

  it.each(["update", "create"] as const)("an account deletion waits for an uncommitted %s", async (how) => {
    const { s, give } = await given();
    const { first, second } = await racing(
      (tx) =>
        how === "update"
          ? give(tx)
          : todoService.create({ ...s.writer.ctx, tx }, { ...s.base, assigneeId: s.leaver.user.id }),
      () => accountDeletionService.remove(s.leaver.ctx, { confirmEmail: s.leaver.user.email }),
    );
    expect([codeOf(first), codeOf(second)]).toEqual(["ok", "ok"]);
    expect(await s.theirs()).toEqual([]);
  });

  it("an account deletion waits for an edit that holds the membership, before its own locks", async () => {
    const { s, id } = await given();
    const blocked = (pid: number) =>
      vi.waitFor(
        async () => {
          const { rows } = await getDb().$client.query<{ pid: number }>(
            "SELECT pid FROM pg_stat_activity WHERE $1::int = ANY(pg_blocking_pids(pid))",
            [pid],
          );
          expect(rows).toHaveLength(1);
          return rows[0]!.pid;
        },
        { timeout: 10_000, interval: 10 },
      );
    // The todo held: the edit has the membership, and its account's foreign key is still to come.
    const gate = await getDb().$client.connect();
    let results: Promise<unknown[]> | undefined;
    try {
      await gate.query("BEGIN");
      const [me] = (await gate.query<{ pid: number }>("SELECT pg_backend_pid() AS pid")).rows;
      await gate.query("SELECT 1 FROM todo WHERE id = $1 FOR UPDATE", [id]);
      const edit = todoService.update(s.writer.ctx, id, { assigneeId: s.leaver.user.id });
      const editPid = await blocked(me!.pid);
      const deletion = accountDeletionService.remove(s.leaver.ctx, { confirmEmail: s.leaver.user.email });
      results = Promise.all([edit, deletion]);
      await blocked(editPid);
    } finally {
      await gate.query("ROLLBACK");
      gate.release();
    }
    expect((await results)?.map(codeOf)).toEqual(["ok", "ok"]);
    expect(await s.theirs()).toEqual([]);
  });

  it("an edit waits for an uncommitted account deletion", async () => {
    const { s, id } = await given();
    const { first, second } = await racing(
      (tx) => accountDeletionService.remove({ ...s.leaver.ctx, tx }, { confirmEmail: s.leaver.user.email }),
      () => todoService.update(s.writer.ctx, id, { assigneeId: s.leaver.user.id }),
    );
    expect([codeOf(first), codeOf(second)]).toEqual(["ok", NOT_MEMBER]);
  });

  it("a group's deletion waits for an uncommitted edit", async () => {
    const { s, id, give } = await given();
    const { first, second } = await racing(give, () =>
      careGroupService.remove(s.owner.ctx, { groupId: s.group.id, confirmName: s.group.name }),
    );
    expect([codeOf(first), codeOf(second)]).toEqual(["ok", "ok"]);
    expect(await s.row(id)).toBeNull();
  });

  it("a role change waits for an uncommitted edit", async () => {
    const { s, give } = await given();
    const { first, second } = await racing(give, () =>
      careGroupMemberService.updateRole(s.owner.ctx, { id: s.membership.id, role: "caretaker" }),
    );
    expect([codeOf(first), codeOf(second)]).toEqual(["ok", "ok"]);
    expect(await s.theirs()).toHaveLength(1);
  });

  it("an edit naming no new assignee waits for no removal", async () => {
    const s = await setup();
    const { id } = await s.add();
    const res = await withTransaction(async (tx) => {
      ok(await s.remove({ ...s.owner.ctx, tx }));
      return todoService.update(s.writer.ctx, id, { title: "Water the mint", assigneeId: null });
    });
    expect(codeOf(res)).toBe("ok");
  });
});

// ---------------------------------------------------------------------------
// A removal that loses a deadlock
// ---------------------------------------------------------------------------

let google: FakeGoogleCalendar;
let pending: Promise<unknown>[] = [];
const settled = async () => {
  while (pending.length) await Promise.all(pending.splice(0));
};

describe("a removal undone by a deadlock", () => {
  beforeEach(() => {
    google = fakeGoogleCalendar();
    setGoogleCalendarClient(google);
    pending = [];
    setCalendarBackgroundRunner((work) => pending.push(work));
  });
  afterEach(() => {
    setCalendarBackgroundRunner(null);
    setGoogleCalendarClient(undefined);
  });

  /** An admin leaver with a Google connection, a todo and a link of theirs, which a removal revokes last. */
  const leaving = async () => {
    const w = await createWorld({ members: ["admin", "caretaker"], extras: ["staff"] });
    const { admin: leaver, caretaker, owner, staff } = w.u;
    const { id: todoId } = ok(
      await todoService.create(caretaker.ctx, {
        groupId: w.group.id,
        title: "Water the ferns",
        assigneeId: leaver.user.id,
      }),
    )!;
    const started = ok(await googleConnectionService.start(leaver.ctx, w.group.id));
    const state = new URL(started.url).searchParams.get("state")!;
    const code = google.grant({ refreshToken: `1//fake-refresh-${randomUUID()}` });
    ok(await googleConnectionService.complete(leaver.ctx, { code, state }));
    await settled();
    const { invite } = ok(
      await careGroupInviteService.createLink(leaver.ctx, {
        groupId: w.group.id,
        role: "viewer",
        expiresInDays: 7,
      }),
    );
    const membership = await w.membershipOf(leaver);
    return { ...w, leaver, owner, staff, todoId, invite, membership };
  };
  type Leaving = Awaited<ReturnType<typeof leaving>>;

  /**
   * Another connection holds `table`'s row `id`, then asks for the membership
   * the removal holds by the time it waits for that row; the removal is the
   * one Postgres ends.
   */
  const deadlocked = async <T>(
    s: Leaving,
    held: { table: "care_group_invite" | "notification_outbox"; id: string },
    removal: () => Promise<T>,
  ) => {
    const other = await getDb().$client.connect();
    try {
      await other.query("BEGIN");
      await other.query("SET LOCAL deadlock_timeout = '60s'");
      const [me] = (await other.query<{ pid: number }>("SELECT pg_backend_pid() AS pid")).rows;
      await other.query(`SELECT 1 FROM ${held.table} WHERE id = $1 FOR UPDATE`, [held.id]);
      const result = removal();
      await vi.waitFor(
        async () => {
          const { rowCount } = await getDb().$client.query(
            "SELECT 1 FROM pg_stat_activity WHERE $1::int = ANY(pg_blocking_pids(pid))",
            [me!.pid],
          );
          expect(rowCount).toBe(1);
        },
        { timeout: 10_000, interval: 10 },
      );
      // Got only once the removal's first transaction is gone.
      await other.query("SELECT 1 FROM care_group_member WHERE id = $1 FOR KEY SHARE", [s.membership.id]);
      await other.query("ROLLBACK");
      return await result;
    } finally {
      await other.query("ROLLBACK").catch(() => undefined);
      other.release();
    }
  };

  /** Everything the removal does is done, and once. */
  const expectLeft = async (s: Leaving) => {
    await expect(s.membershipOf(s.leaver)).rejects.toThrow("no membership");
    expect(await todoModel.getById(s.todoId, system)).toMatchObject({
      assigneeId: null,
      assigneeName: "admin",
    });
    expect(pending, "the after-commit revoke, started once").toHaveLength(1);
    await settled();
    expect(google.revoked()).toHaveLength(1);
  };

  it.each(["is removed", "leaves"] as const)("runs again once and does everything once: %s", async (how) => {
    const s = await leaving();
    const res = await deadlocked(s, { table: "care_group_invite", id: s.invite.id }, () =>
      how === "leaves"
        ? careGroupMemberService.leave(s.leaver.ctx, s.group.id)
        : careGroupMemberService.remove(s.owner.ctx, s.membership.id),
    );
    expect(codeOf(res)).toBe("ok");
    await expectLeft(s);
  });

  it("runs again once, with one audit entry and one email, by staff", async () => {
    const s = await leaving();
    const outbox = (key: string) => ({
      name: "testMessage",
      recipient: s.owner.user.email,
      subject: "A message",
      html: "<p>Hello</p>",
      text: "Hello",
      idempotencyKey: key,
      createdBy: SYSTEM_USER.id,
      updatedBy: SYSTEM_USER.id,
    });
    const [gate] = await getDb()
      .insert(notificationOutboxSchema)
      .values(outbox(`test:${randomUUID()}`))
      .returning();
    const sent = `test:${randomUUID()}`;
    let runs = 0;
    // The last thing the removal does: its audit entry, revoke and mail are written by now.
    const mail = async (_notice: unknown, tx: Tx) => {
      runs++;
      const [row] = await tx
        .insert(notificationOutboxSchema)
        .values(outbox(`${sent}:${randomUUID()}`))
        .returning();
      await tx
        .select({ id: notificationOutboxSchema.id })
        .from(notificationOutboxSchema)
        .where(eq(notificationOutboxSchema.id, gate!.id))
        .for("update");
      return [row!.id];
    };
    const input = { groupId: s.group.id, userId: s.leaver.user.id, reason: "Test" };
    const res = await deadlocked(s, { table: "notification_outbox", id: gate!.id }, () =>
      groupAdminService.removeMember(s.staff.ctx, input, { mail }),
    );
    expect(runs).toBe(2);
    const mails = (await getDb().select().from(notificationOutboxSchema)).filter((row) =>
      row.idempotencyKey?.startsWith(sent),
    );
    expect(mails).toHaveLength(1);
    expect(ok(res)).toMatchObject({ queued: [mails[0]!.id] });
    const audits = await getDb()
      .select()
      .from(adminAuditLogSchema)
      .where(
        and(
          eq(adminAuditLogSchema.action, "group.removeMember"),
          eq(adminAuditLogSchema.targetGroupId, s.group.id),
        ),
      );
    expect(audits).toHaveLength(1);
    await expectLeft(s);
  });

  it("never runs again inside a caller's transaction: that fails whole", async () => {
    const s = await leaving();
    let calls = 0;
    const res = await deadlocked(s, { table: "care_group_invite", id: s.invite.id }, () =>
      withTransaction((tx) => {
        calls++;
        return careGroupMemberService.remove({ ...s.owner.ctx, tx }, s.membership.id);
      }),
    );
    expect(codeOf(res)).toBe("DEADLOCK");
    expect(calls).toBe(1);
    expect(await s.membershipOf(s.leaver)).toMatchObject({ id: s.membership.id });
    expect(pending, "the undone run's revoke").toEqual([]);
  });
});
