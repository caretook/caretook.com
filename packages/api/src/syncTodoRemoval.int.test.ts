import { careGroupMemberService, getDb, isError, todoService } from "@caretook/data";
import { nextTodoId } from "@caretook/data/series";
import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createWorld, ok, system } from "../../data/test/fixtures";
import { clientFor, patchOp, putOp, sqliteTime, upload } from "./testing";

// One device write of several todos against the removal of a member they go
// to. The write locks a todo (or another's membership) before theirs, so the
// two can deadlock: whichever Postgres ends runs once more. The removal is
// always done and nothing stays with the leaver. Every name is made up.

vi.setConfig({ testTimeout: 30_000 });
afterEach(() => vi.restoreAllMocks());

const WEEKLY_MO = "FREQ=WEEKLY;INTERVAL=1;BYDAY=MO";
const NEXT_DAY = "2026-11-23";
const WRITE = 7;

const setup = async () => {
  const w = await createWorld();
  const { caretaker: writer, viewer: leaver, owner } = w.u;
  const memberships = { leaver: await w.membershipOf(leaver), owner: await w.membershipOf(owner) };
  const todoRow = (overrides: Record<string, unknown> = {}) => ({
    group_id: w.group.id,
    recipient_id: w.recipient.id,
    title: "Water the ferns",
    assignee_id: null,
    assignee_name: null,
    due_on: "2026-11-16",
    due_time: null,
    done_at: null,
    done_by: null,
    provider_id: null,
    medication_id: null,
    event_id: null,
    deleted_at: null,
    created_at: sqliteTime(),
    updated_at: sqliteTime(),
    created_by: "ignored",
    updated_by: "ignored",
    ...overrides,
  });
  return { ...w, writer, leaver, owner, memberships, todoRow };
};
type Setup = Awaited<ReturnType<typeof setup>>;

/** A skip as the device writes it: the todo's delete, then its next's create. */
const skip = async (s: Setup) => {
  const first = ok(
    await todoService.create(s.writer.ctx, {
      groupId: s.group.id,
      title: "Water the ferns",
      dueOn: "2026-11-16",
      repeatRule: WEEKLY_MO,
      assigneeId: s.leaver.user.id,
    }),
  )!;
  const repeat = { repeat_rule: WEEKLY_MO, repeat_starts_on: "2026-11-16", repeat_id: first.id };
  const next = nextTodoId(first.id, NEXT_DAY);
  return {
    paused: "upsertOccurrence" as const,
    ops: [
      patchOp("todo", first.id, { deleted_at: sqliteTime() }, WRITE),
      putOp("todo", next, s.todoRow({ due_on: NEXT_DAY, assignee_id: s.leaver.user.id, ...repeat }), WRITE),
    ],
  };
};

/** Two new todos, the one for the membership a removal locks last first. */
const twoMembers = (s: Setup) => {
  const { leaver, owner } = s.memberships;
  const [low, high] = leaver.id < owner.id ? [leaver, owner] : [owner, leaver];
  return {
    paused: "upsert" as const,
    ops: [high, low].map((m) => putOp("todo", randomUUID(), s.todoRow({ assignee_id: m.userId }), WRITE)),
  };
};

describe.each([
  ["a skip's delete and next", skip],
  ["two todos for two members", twoMembers],
] as const)("%s", (_name, make) => {
  it.each(["the removal", "the write"] as const)("when Postgres ends %s", async (ended) => {
    const s = await setup();
    const { paused, ops } = await make(s);

    // Before the write's second op: the removal has started, and waits for the first's locks.
    let removal: Promise<unknown> = Promise.resolve();
    const real = todoService[paused] as (...args: unknown[]) => Promise<unknown>;
    let calls = 0;
    const second = { upsert: 2, upsertOccurrence: 1 }[paused];
    vi.spyOn(todoService, paused).mockImplementation((async (...args: unknown[]) => {
      calls++;
      if (calls === second) {
        const { tx } = args[0] as { tx: { execute: (q: string) => Promise<unknown> } };
        if (ended === "the removal") await tx.execute("SET LOCAL deadlock_timeout = '60s'");
        const [me] = ((await tx.execute("SELECT pg_backend_pid() AS pid")) as { rows: { pid: number }[] })
          .rows;
        removal = careGroupMemberService.remove(s.owner.ctx, s.memberships.leaver.id);
        await vi.waitFor(
          async () => {
            // It looks for a deadlock once, a second into its wait: past that, the write does.
            const { rowCount } = await getDb().$client.query(
              `SELECT 1 FROM pg_locks WHERE NOT granted AND $1::int = ANY(pg_blocking_pids(pid))
                 AND clock_timestamp() - waitstart >= $2::interval`,
              [me!.pid, ended === "the write" ? "1500 milliseconds" : "0"],
            );
            expect(rowCount).toBeGreaterThan(0);
          },
          { timeout: 10_000, interval: 10 },
        );
      }
      return real(...args);
    }) as never);

    const results = await upload(clientFor(s.writer.ctx.authUser), ops);
    expect(isError(await removal), "the removal").toBe(false);

    if (ended === "the removal") {
      expect(results.map((r) => r.status)).toEqual(["applied", "applied"]);
      expect(calls, "the write ran once").toBe(second);
    } else {
      // Its second go saw the removal: today's refusal, and nothing of it written.
      expect(results.map((r) => r.status)).toEqual(["rejected", "rejected"]);
      expect(results.map((r) => "code" in r && r.code)).toContain("todoService:assigneeNotMember");
      expect(calls, "the write ran twice").toBeGreaterThan(second);
    }
    await expect(s.membershipOf(s.leaver)).rejects.toThrow("no membership");
    const todos = ok(await todoService.list(system, { groupId: s.group.id })).data;
    expect(todos.filter((t) => t.assigneeId === s.leaver.user.id)).toEqual([]);
    const written = { upsert: 2, upsertOccurrence: 1 }[paused];
    const untouched = { upsert: 0, upsertOccurrence: 1 }[paused];
    expect(todos).toHaveLength(ended === "the removal" ? written : untouched);
  });
});
