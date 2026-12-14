import type { SQL } from "drizzle-orm";
import type { PgTable } from "drizzle-orm/pg-core";
import type { WorldUser } from "../../test/fixtures";

import { randomUUID } from "node:crypto";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { createGroup, createUser, createWorld, ok, system } from "../../test/fixtures";
import { getDb, withTransaction } from "../db";
import {
  adminAuditLogSchema,
  careGroupInviteSchema,
  careGroupMemberSchema,
  careGroupSchema,
  timelineEntrySchema,
  todoSchema,
  userSchema,
} from "../db/schema";
import { isError } from "../errors";
import { careGroupInviteService, staffDeletionService, timelineEntryService, todoService } from ".";
import { DEADLOCK_RUNS } from "./retryOnDeadlock";

// Staff deletion. Every name and word is made up.

// Some tests hold transactions at a step, and a deadlock takes Postgres a second to see.
vi.setConfig({ testTimeout: 60_000 });

const codeOf = (res: unknown) => (isError(res) ? (res.code as string) : "ok");
const reason = "They wrote in and asked";
const AT = "2026-03-02T12:00:00.000Z";

let admin: WorldUser;
let support: WorldUser;
beforeAll(async () => {
  admin = await createUser("sd-admin", "admin");
  support = await createUser("sd-support", "support");
});

const deleteAccount = (who: WorldUser, records = false, by = admin, confirmEmail = who.user.email) =>
  staffDeletionService.deleteAccount(by.ctx, { userId: who.user.id, reason, confirmEmail, records });
const deleteRecords = (who: WorldUser, by = admin) =>
  staffDeletionService.deleteRecords(by.ctx, { userId: who.user.id, reason });

const note = async (who: WorldUser, groupId: string, id: string = randomUUID()) =>
  ok(
    await timelineEntryService.create(who.ctx, {
      id,
      groupId,
      kind: "note",
      occurredAt: AT,
      timeZone: "America/Los_Angeles",
      title: "Slept well",
    }),
  )!;
const todoBy = async (who: WorldUser, groupId: string, parentId?: string) =>
  ok(await todoService.create(who.ctx, { groupId, title: "Water the ferns", parentId }))!;

const audits = async (who: WorldUser) =>
  (
    await getDb()
      .select()
      .from(adminAuditLogSchema)
      .where(eq(adminAuditLogSchema.targetUserId, who.user.id))
      .orderBy(asc(adminAuditLogSchema.createdAt), asc(adminAuditLogSchema.action))
  ).map((row) => ({ action: row.action, actorId: row.actorId, reason: row.reason, changes: row.changes }));
const byAdmin = (action: string, changes: object = {}) => ({
  action,
  actorId: admin.user.id,
  reason,
  changes,
});
const recordsAudit = (entries: number, todos: number, emptied: string[]) =>
  byAdmin("user.recordsDeleted", { entries: [entries, 0], todos: [todos, 0], emptied: [null, emptied] });

const exists = async (who: WorldUser) =>
  (await getDb().$count(userSchema, eq(userSchema.id, who.user.id))) === 1;
const liveEntries = async (who: WorldUser) =>
  (
    await getDb()
      .select({ id: timelineEntrySchema.id, deletedAt: timelineEntrySchema.deletedAt })
      .from(timelineEntrySchema)
      .where(and(eq(timelineEntrySchema.createdBy, who.user.id), eq(timelineEntrySchema.kind, "note")))
  ).filter((row) => !row.deletedAt).length;
const todoRow = async (id: string) =>
  (await getDb().select().from(todoSchema).where(eq(todoSchema.id, id)))[0]!;

const leave = (who: WorldUser, groupId: string) =>
  getDb()
    .delete(careGroupMemberSchema)
    .where(and(eq(careGroupMemberSchema.groupId, groupId), eq(careGroupMemberSchema.userId, who.user.id)));

/** A caretaker with a note, a todo and a todo over the owner's subtask. */
const setup = async () => {
  const w = await createWorld({ members: ["caretaker"] });
  const me = w.u.caretaker;
  await note(me, w.groupId);
  const plain = await todoBy(me, w.groupId);
  const top = await todoBy(me, w.groupId);
  const sub = await todoBy(w.u.owner, w.groupId, top.id);
  return { me, owner: w.u.owner, groupId: w.groupId, plain, top, sub };
};

describe("who may", () => {
  it("refuses every role but admin, and nobody", async () => {
    const { me, owner } = await setup();
    const nobody = { ...me, ctx: { authUser: null } } as unknown as WorldUser;
    for (const by of [support, owner, me, nobody]) {
      const answers = [
        await deleteAccount(me, true, by),
        await deleteRecords(me, by),
        await staffDeletionService.deletedAt(by.ctx, { userId: me.user.id }),
      ];
      expect(answers.map(codeOf)).toEqual(Array(3).fill("staff:notAllowed"));
    }
    expect(await liveEntries(me)).toBe(1);
    expect(await audits(me)).toEqual([]);
  });

  it("refuses yourself, a staff account, a wrong email and a missing reason", async () => {
    const { me } = await setup();
    const answers = [
      await deleteAccount(admin, true),
      await deleteAccount(support, true),
      await deleteAccount(await createUser("sd-admin-2", "admin"), true),
      await deleteAccount(me, true, admin, "someone-else@example.com"),
      await staffDeletionService.deleteAccount(admin.ctx, {
        userId: me.user.id,
        reason: " ",
        confirmEmail: me.user.email,
        records: true,
      }),
    ];
    expect(answers.map(codeOf)).toEqual([
      "accountAdmin:self",
      "staffDeletionService:staffAccount",
      "staffDeletionService:staffAccount",
      "staffDeletionService:wrongEmail",
      "accountAdmin:invalid",
    ]);
    expect(await exists(me)).toBe(true);
    expect(await liveEntries(me)).toBe(1);
    expect(await audits(me)).toEqual([]);
  });

  it("refuses a last owner, the groups named, and changes nothing", async () => {
    const { owner, groupId, sub } = await setup();
    await note(owner, groupId);
    const res = await deleteAccount(owner, true);
    expect(codeOf(res)).toBe("accountDeletionService:lastOwner");
    expect(isError(res) && res.meta).toEqual({ groups: [{ id: groupId, name: "Edith Example" }] });
    expect(await exists(owner)).toBe(true);
    expect(await liveEntries(owner)).toBe(1);
    expect((await todoRow(sub.id)).deletedAt).toBeNull();
    expect(await audits(owner)).toEqual([]);
  });

  it("answers notFound for an account that's gone", async () => {
    const { me } = await setup();
    ok(await deleteAccount(me));
    expect(codeOf(await deleteAccount(me))).toBe("accountDeletionService:notFound");
  });
});

describe("deleting an account", () => {
  it("without the records leaves them, audited with the reason", async () => {
    const { me, plain } = await setup();
    const confirmEmail = ` ${me.user.email.toUpperCase()} `;
    expect(await deleteAccount(me, false, admin, confirmEmail)).toEqual({
      userId: me.user.id,
      records: null,
    });
    expect(await exists(me)).toBe(false);
    expect(await liveEntries(me)).toBe(1);
    expect((await todoRow(plain.id)).deletedAt).toBeNull();
    expect(await audits(me)).toEqual([byAdmin("user.deleted")]);
  });

  it("with the records takes both, each audited", async () => {
    const { me, plain, top, sub } = await setup();
    expect(await deleteAccount(me, true)).toEqual({
      userId: me.user.id,
      records: { entries: 1, todos: 1, emptied: [top.id] },
    });
    expect(await exists(me)).toBe(false);
    expect(await liveEntries(me)).toBe(0);
    expect((await todoRow(plain.id)).deletedAt).not.toBeNull();
    expect(await todoRow(top.id)).toMatchObject({ deletedAt: null, title: "Deleted todo" });
    expect(await todoRow(sub.id)).toMatchObject({ deletedAt: null, title: "Water the ferns" });
    const written = await audits(me);
    expect(written).toHaveLength(2);
    expect(written).toEqual(expect.arrayContaining([byAdmin("user.deleted"), recordsAudit(1, 1, [top.id])]));
  });

  it("names no actor when the system does it", async () => {
    const { me } = await setup();
    const { id: userId, email: confirmEmail } = me.user;
    ok(await staffDeletionService.deleteAccount(system, { userId, reason, confirmEmail, records: false }));
    expect((await audits(me)).map((row) => row.actorId)).toEqual([null]);
  });

  it("a failure in the account step brings the records back", async () => {
    const { me, plain, top } = await setup();
    const name = `sd_fail_${randomUUID().replaceAll("-", "")}`;
    await getDb().execute(
      sql.raw(`CREATE FUNCTION ${name}() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN RAISE EXCEPTION 'made to fail'; END $$;
        CREATE TRIGGER ${name} BEFORE DELETE ON "user" FOR EACH ROW
        WHEN (OLD.id = '${me.user.id}') EXECUTE FUNCTION ${name}()`),
    );
    try {
      expect(codeOf(await deleteAccount(me, true))).toBe("baseModel:remove");
    } finally {
      await getDb().execute(sql.raw(`DROP FUNCTION ${name}() CASCADE`));
    }
    expect(await exists(me)).toBe(true);
    expect(await liveEntries(me)).toBe(1);
    expect((await todoRow(plain.id)).deletedAt).toBeNull();
    expect((await todoRow(top.id)).title).toBe("Water the ferns");
    expect(await audits(me)).toEqual([]);
  });
});

describe("the records of a deleted account", () => {
  it("are refused with no user.deleted entry, and nothing changes", async () => {
    const { me } = await setup();
    expect(codeOf(await deleteRecords(me))).toBe("staffDeletionService:notDeleted");
    const userId = randomUUID();
    expect(codeOf(await staffDeletionService.deleteRecords(admin.ctx, { userId, reason }))).toBe(
      "staffDeletionService:notDeleted",
    );
    expect(await liveEntries(me)).toBe(1);
    expect(await audits(me)).toEqual([]);
  });

  it("go, audited, and a later run leaves an emptied todo to the group", async () => {
    const { me, owner, top } = await setup();
    ok(await deleteAccount(me));
    expect(await deleteRecords(me)).toEqual({ entries: 1, todos: 1, emptied: [top.id] });
    ok(await todoService.update(owner.ctx, top.id, { title: "Ours now" }));
    expect(await deleteRecords(me)).toEqual({ entries: 0, todos: 0, emptied: [] });
    expect((await todoRow(top.id)).title).toBe("Ours now");
    expect(await audits(me)).toEqual([
      byAdmin("user.deleted"),
      recordsAudit(1, 1, [top.id]),
      recordsAudit(0, 0, []),
    ]);
  });

  it("go whatever the case of the id", async () => {
    const { me, top } = await setup();
    ok(await deleteAccount(me));
    const userId = me.user.id.toUpperCase();
    expect(await staffDeletionService.deleteRecords(admin.ctx, { userId, reason })).toEqual({
      entries: 1,
      todos: 1,
      emptied: [top.id],
    });
  });
});

it("deletedAt is the date, or null", async () => {
  const { me } = await setup();
  const at = (userId: string) => staffDeletionService.deletedAt(admin.ctx, { userId });
  expect(await at(me.user.id)).toBeNull();
  expect(await at(randomUUID())).toBeNull();
  ok(await deleteAccount(me));
  const [row] = await getDb()
    .select({ createdAt: adminAuditLogSchema.createdAt })
    .from(adminAuditLogSchema)
    .where(eq(adminAuditLogSchema.targetUserId, me.user.id));
  expect(await at(me.user.id)).toBe(row!.createdAt);
});

// ---------------------------------------------------------------------------
// Two connections
// ---------------------------------------------------------------------------

/** A connection of the test's own, in a transaction that never looks for a deadlock itself: the other side does. */
const opened: (() => Promise<void>)[] = [];
const open = async () => {
  const client = await getDb().$client.connect();
  let done = false;
  const end = async () => {
    if (done) return;
    done = true;
    await client.query("ROLLBACK");
    client.release();
  };
  opened.push(end);
  await client.query("BEGIN");
  await client.query("SET LOCAL deadlock_timeout = '60s'");
  const pid = (await client.query<{ pid: number }>("SELECT pg_backend_pid() AS pid")).rows[0]!.pid;
  return {
    pid,
    end,
    lock: (table: string, id: string) =>
      client.query(`SELECT 1 FROM ${table} WHERE id = $1 FOR UPDATE`, [id]),
  };
};
const ENTRY = "timeline_entry";
const GROUP = "care_group";

/** Run `fn`, then end every connection it opened, also when it fails. */
const onConnections = async (fn: () => Promise<void>) => {
  try {
    await fn();
  } finally {
    for (const end of opened.splice(0)) await end();
  }
};

const blockedBy = (pid: number, count = 1) =>
  vi.waitFor(
    async () => {
      const { rows } = await getDb().execute<{ pid: number }>(
        sql`SELECT pid FROM pg_stat_activity WHERE ${pid}::int = ANY(pg_blocking_pids(pid))`,
      );
      expect(rows).toHaveLength(count);
      return rows[0]!.pid;
    },
    { timeout: 10_000, interval: 10 },
  );

/** The rows of `table` another connection can lock now, as an insert's foreign key would. */
const free = async (table: PgTable, where: SQL) =>
  getDb().transaction(
    async (tx) =>
      (
        await tx
          .select({ one: sql`1` })
          .from(table)
          .where(where)
          .for("key share", { skipLocked: true })
      ).length,
  );

describe("the locks are held before the first record goes", () => {
  const records = async () => {
    const me = await createUser("sd-locked");
    const groups = [];
    for (const label of ["in", "left"]) {
      const owner = await createUser(`sd-${label}`);
      const { group } = await createGroup(owner, [{ user: me.user, role: "caretaker" }]);
      groups.push({ id: group.id, owner });
      await note(me, group.id);
    }
    await leave(me, groups[1]!.id);
    const entries = await getDb()
      .select({ id: timelineEntrySchema.id })
      .from(timelineEntrySchema)
      .where(and(eq(timelineEntrySchema.createdBy, me.user.id), eq(timelineEntrySchema.kind, "note")))
      .orderBy(asc(timelineEntrySchema.id));
    return { me, groups, first: entries[0]!.id };
  };

  it.each(["deleteAccount", "deleteRecords"] as const)("by %s", async (how) => {
    const { me, groups, first } = await records();
    if (how === "deleteRecords") ok(await deleteAccount(me));
    await onConnections(async () => {
      // The deletion stops at the first record it would delete.
      const gate = await open();
      await gate.lock(ENTRY, first);
      const deletion = how === "deleteAccount" ? deleteAccount(me, true) : deleteRecords(me);
      const pid = await blockedBy(gate.pid);

      if (how === "deleteAccount") {
        expect(await free(userSchema, eq(userSchema.id, me.user.id)), "the account").toBe(0);
        expect(await free(careGroupMemberSchema, eq(careGroupMemberSchema.userId, me.user.id))).toBe(0);
      }
      const ids = groups.map(({ id }) => id);
      expect(await free(careGroupSchema, inArray(careGroupSchema.id, ids)), "the groups").toBe(0);

      let inserted = 0;
      const inserts = groups.map(async ({ id, owner }) => {
        await note(owner, id);
        inserted++;
      });
      await blockedBy(pid, 2);
      expect(inserted).toBe(0);
      expect(await liveEntries(me)).toBe(2);

      await gate.end();
      expect(codeOf(await deletion)).toBe("ok");
      await Promise.all(inserts);
      expect(inserted).toBe(2);
    });
    expect(await liveEntries(me)).toBe(0);
  });
});

describe("a deadlock", () => {
  const notes = async (count: number) => {
    const w = await createWorld({ members: ["caretaker"] });
    const me = w.u.caretaker;
    const ids = Array.from({ length: count }, () => randomUUID()).sort();
    for (const id of ids) await note(me, w.groupId, id);
    return { me, groupId: w.groupId, ids: ids as [string, string, ...string[]] };
  };

  /**
   * With `first` gated so the deletion waits there holding its group, close
   * the cycle: another connection holds `second` and waits for the group.
   * The deletion, let go, waits for `second` and is the one Postgres ends.
   */
  const closeCycle = async (groupId: string, first: string, second: string) => {
    const gate = await open();
    await gate.lock(ENTRY, first);
    const other = await open();
    await other.lock(ENTRY, second);
    const spring = async () => {
      const pid = await blockedBy(gate.pid);
      const held = other.lock(GROUP, groupId);
      await blockedBy(pid);
      await gate.end();
      // Got only once the deletion's transaction is gone.
      await held;
    };
    return { other, spring };
  };

  it.each(["deleteAccount", "deleteRecords"] as const)("is tried once more: %s", async (how) => {
    const { me, groupId, ids } = await notes(2);
    if (how === "deleteRecords") ok(await deleteAccount(me));
    await onConnections(async () => {
      const cycle = await closeCycle(groupId, ids[0], ids[1]);
      const deletion = how === "deleteAccount" ? deleteAccount(me, true) : deleteRecords(me);
      await cycle.spring();
      expect(await liveEntries(me)).toBe(2);
      await cycle.other.end();
      expect(codeOf(await deletion)).toBe("ok");
    });
    expect(await liveEntries(me)).toBe(0);
    const written = await audits(me);
    expect(written).toHaveLength(2);
    expect(written).toEqual(expect.arrayContaining([byAdmin("user.deleted"), recordsAudit(2, 0, [])]));
  });

  it.each(["deleteAccount", "deleteRecords"] as const)("each time says to run it again: %s", async (how) => {
    const { me, groupId, ids } = await notes(DEADLOCK_RUNS + 1);
    if (how === "deleteRecords") ok(await deleteAccount(me));
    const before = await audits(me);
    await onConnections(async () => {
      let cycle = await closeCycle(groupId, ids[0], ids[1]);
      const deletion = how === "deleteAccount" ? deleteAccount(me, true) : deleteRecords(me);
      await cycle.spring();
      for (let run = 2; run <= DEADLOCK_RUNS; run++) {
        // The next try waits for the group, so the next cycle is laid before it goes on.
        const next = await closeCycle(groupId, ids[0], ids[run]!);
        await cycle.other.end();
        await next.spring();
        cycle = next;
      }
      await cycle.other.end();
      expect(codeOf(await deletion)).toBe("staffDeletionService:tryAgain");
    });
    expect(await exists(me)).toBe(how === "deleteAccount");
    expect(await liveEntries(me)).toBe(DEADLOCK_RUNS + 1);
    expect(await audits(me)).toEqual(before);
  });

  it("over a group an invite named after the locks is tried once more", async () => {
    const { me, groupId, ids } = await notes(1);
    const host = await createUser("sd-host");
    const { group } = await createGroup(host);
    await onConnections(async () => {
      const gate = await open();
      await gate.lock(ENTRY, ids[0]);
      const deletion = deleteAccount(me, true);
      const pid = await blockedBy(gate.pid);
      ok(
        await careGroupInviteService.createEmail(host.ctx, {
          groupId: group.id,
          email: me.user.email,
          role: "viewer",
          attested: true,
        }),
      );
      // Holds the new group and waits for theirs: the deletion's late lock closes the cycle.
      const other = await open();
      await other.lock(GROUP, group.id);
      const held = other.lock(GROUP, groupId);
      await blockedBy(pid);
      await gate.end();
      await held;
      expect(await liveEntries(me)).toBe(1);
      await other.end();
      expect(codeOf(await deletion)).toBe("ok");
    });
    expect(await exists(me)).toBe(false);
    expect(await liveEntries(me)).toBe(0);
    expect(await getDb().$count(careGroupInviteSchema, eq(careGroupInviteSchema.groupId, group.id))).toBe(0);
    expect((await audits(me)).map((row) => row.action).sort()).toEqual([
      "user.deleted",
      "user.recordsDeleted",
    ]);
  });

  it("inside a caller's transaction undoes only its own part, then is tried once more", async () => {
    const { me, groupId, ids } = await notes(2);
    await onConnections(async () => {
      const cycle = await closeCycle(groupId, ids[0], ids[1]);
      const { id: userId, email: confirmEmail } = me.user;
      const deletion = withTransaction((tx) =>
        staffDeletionService.deleteAccount(
          { ...admin.ctx, tx },
          { userId, reason, confirmEmail, records: true },
        ),
      );
      await cycle.spring();
      await cycle.other.end();
      expect(codeOf(await deletion)).toBe("ok");
    });
    expect(await exists(me)).toBe(false);
    expect(await liveEntries(me)).toBe(0);
  });
});
