import type { AppointmentSeriesCreateInput, Tx } from "../db";
import type { EntryRole } from "../domain";

import { eq, sql } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { createWorld, ok } from "../../test/fixtures";
import { appointmentSeriesRoleSchema, appointmentSeriesSchema, getDb } from "../db";
import { seriesRoleId } from "../db/schema";
import { isError } from "../errors";
import { appointmentSeriesService, careGroupMemberService, seriesRoleService } from ".";

// A repeating event's roles on every visit (seriesRoleService): marking a
// need, taking it, releasing it, a split's copy, and two takes at once. Every
// name is made up.

const t = appointmentSeriesRoleSchema;
const codeOf = (res: unknown) => (isError(res) ? res.code : "ok");
const UNAUTHORIZED = "permissions:unauthorized";
const TAKEN = "seriesRoleService:taken";
const WRITERS = ["owner", "admin", "caretaker"] as const;
const NON_WRITERS = ["viewer", "easy_helper", "easy_viewer"] as const;

type Who = { user: { id: string }; ctx: Parameters<typeof seriesRoleService.takeEveryVisit>[0] };

/** What a refused take says: its code, and who has the role. */
const refusal = (res: unknown) => ({
  code: codeOf(res),
  issues: isError(res) ? (res.meta as { issues?: unknown } | undefined)?.issues : undefined,
});
const takenBy = (message: string) => ({ code: TAKEN, issues: [{ path: "holder", message }] });

const setup = async () => {
  const world = await createWorld({
    members: ["admin", "caretaker", "viewer", "easy_helper", "easy_viewer"],
    extras: ["outsider"],
    names: { viewer: "Judy", caretaker: "Rosa" },
  });
  const { u, groupId } = world;
  /** A weekly series whose visits the device holds (none written here). */
  const series = async () => {
    const input: AppointmentSeriesCreateInput = {
      groupId,
      kind: "event",
      rule: "FREQ=WEEKLY;INTERVAL=1;BYDAY=TU",
      startsOn: "2026-11-17",
      startTime: "09:00",
      timeZone: "America/Los_Angeles",
      title: "Dialysis",
      durationMinutes: 240,
      toppedUpThrough: "2027-02-16",
    };
    return ok(await appointmentSeriesService.create(u.caretaker.ctx, input));
  };
  const need = (who: Who, seriesId: string, role: EntryRole = "driver") =>
    seriesRoleService.needEveryVisit(who.ctx, { groupId, seriesId, role });
  /** A series that needs a driver on every visit. */
  const open = async () => {
    const made = await series();
    ok(await need(u.caretaker, made.id));
    return made;
  };
  const take = (who: Who, seriesId: string, { role = "driver", tx }: { role?: EntryRole; tx?: Tx } = {}) =>
    seriesRoleService.takeEveryVisit(
      { ...who.ctx, tx },
      { groupId, seriesId, role, id: seriesRoleId(seriesId, role, who.user.id) },
    );
  const copy = (who: Who, seriesId: string, fromSeriesId: string, holder: Who) =>
    seriesRoleService.copyHolder(who.ctx, {
      groupId,
      seriesId,
      role: "driver",
      userId: holder.user.id,
      fromSeriesId,
    });
  const rowsOf = (seriesId: string) =>
    getDb().select().from(t).where(eq(t.seriesId, seriesId)).orderBy(t.userId);
  return { ...world, series, need, open, take, copy, rowsOf };
};

let w: Awaited<ReturnType<typeof setup>>;
beforeAll(async () => {
  w = await setup();
});

/**
 * Run `first` in a transaction left open, start `second` until it waits for
 * that one, then commit, and give `second`'s answer.
 */
const during = async <T>(first: (tx: Tx) => Promise<unknown>, second: () => Promise<T>) => {
  let waiting: Promise<T> | undefined;
  await getDb().transaction(async (tx) => {
    const [me] = (await tx.execute<{ pid: number }>(sql`SELECT pg_backend_pid() AS pid`)).rows;
    ok(await first(tx));
    waiting = second();
    await vi.waitFor(
      async () => {
        const blocked = await getDb().execute(
          sql`SELECT 1 FROM pg_stat_activity WHERE ${me!.pid}::int = ANY(pg_blocking_pids(pid))`,
        );
        expect(blocked.rows).toHaveLength(1);
      },
      { timeout: 10_000, interval: 10 },
    );
  });
  return waiting!;
};

describe("needed on every visit", () => {
  for (const role of WRITERS)
    it(`lets a ${role} mark a role needed and unmark it, each twice`, async () => {
      const { id: seriesId } = await w.series();
      const who = w.u[role];
      const row = ok(await w.need(who, seriesId))!;
      expect(row).toMatchObject({
        id: seriesRoleId(seriesId, "driver", null),
        groupId: w.groupId,
        seriesId,
        role: "driver",
        userId: null,
        fromSeriesId: null,
        createdBy: who.user.id,
      });
      expect(ok(await w.need(who, seriesId))).toEqual(row);
      expect(await w.rowsOf(seriesId)).toEqual([row]);
      expect(ok(await seriesRoleService.unneedEveryVisit(who.ctx, row.id)).ids).toEqual([row.id]);
      expect(ok(await seriesRoleService.unneedEveryVisit(who.ctx, row.id)).ids).toEqual([]);
      expect(await w.rowsOf(seriesId)).toEqual([]);
    });

  it("refuses anyone else marking or unmarking, and someone outside the group", async () => {
    const { id: seriesId } = await w.open();
    const rows = await w.rowsOf(seriesId);
    for (const role of NON_WRITERS) {
      expect(codeOf(await w.need(w.u[role], seriesId, "going"))).toBe(UNAUTHORIZED);
      expect(codeOf(await seriesRoleService.unneedEveryVisit(w.u[role].ctx, rows[0]!.id))).toBe(UNAUTHORIZED);
    }
    expect(codeOf(await w.need(w.u.outsider, seriesId, "going"))).toBe(UNAUTHORIZED);
    expect(await w.rowsOf(seriesId)).toEqual(rows);
  });

  it("refuses a role that doesn't fit an event, and a deleted or missing series", async () => {
    const made = await w.series();
    for (const role of ["gave", "measured", `custom-${randomUUID()}`] as EntryRole[])
      expect(codeOf(await w.need(w.u.owner, made.id, role))).toBe("seriesRoleService:wrongRole");
    ok(await appointmentSeriesService.remove(w.u.owner.ctx, made.id));
    for (const id of [made.id, randomUUID()])
      expect(codeOf(await w.need(w.u.owner, id))).toBe("seriesRoleService:notFound");
    expect(await w.rowsOf(made.id)).toEqual([]);
  });
});

describe("taking every visit", () => {
  it("lets any member take a needed role, once; tells the next who has it", async () => {
    for (const role of [...NON_WRITERS, ...WRITERS]) {
      const { id: seriesId } = await w.open();
      const who = w.u[role];
      const row = ok(await w.take(who, seriesId));
      expect(row).toMatchObject({
        id: seriesRoleId(seriesId, "driver", who.user.id),
        role: "driver",
        userId: who.user.id,
        createdBy: who.user.id,
      });
      expect(ok(await w.take(who, seriesId))).toEqual(row);
      const next = role === "viewer" ? w.u.caretaker : w.u.viewer;
      const name = role === "viewer" ? "Judy" : role === "caretaker" ? "Rosa" : role;
      expect(refusal(await w.take(next, seriesId))).toEqual(takenBy(name));
      expect(await w.rowsOf(seriesId)).toHaveLength(2);
    }
  });

  it("refuses a role not needed, and someone outside the group", async () => {
    const { id: seriesId } = await w.open();
    expect(codeOf(await w.take(w.u.viewer, seriesId, { role: "going" }))).toBe("seriesRoleService:notNeeded");
    expect(codeOf(await w.take(w.u.outsider, seriesId))).toBe(UNAUTHORIZED);
    expect(await w.rowsOf(seriesId)).toHaveLength(1);
  });

  it("lets one of two takes at once hold the role, and tells the other who has it", async () => {
    const { id: seriesId } = await w.open();
    const res = await during(
      (tx) => w.take(w.u.viewer, seriesId, { tx }),
      () => w.take(w.u.easy_helper, seriesId),
    );
    expect(refusal(res)).toEqual(takenBy("Judy"));
    expect((await w.rowsOf(seriesId)).filter((row) => row.userId).map((row) => row.userId)).toEqual([
      w.u.viewer.user.id,
    ]);
  });

  it("frees the role of a member who left, for the next to take", async () => {
    const other = await setup();
    const { id: seriesId } = await other.open();
    ok(await other.take(other.u.viewer, seriesId));
    ok(await careGroupMemberService.leave(other.u.viewer.ctx, other.groupId));
    const row = ok(await other.take(other.u.easy_helper, seriesId));
    expect((await other.rowsOf(seriesId)).filter((one) => one.userId)).toEqual([row]);
  });
});

describe("releasing every visit", () => {
  it("lets a member release their own, a writer anyone's, and nobody else another's", async () => {
    const { id: seriesId } = await w.open();
    const own = ok(await w.take(w.u.viewer, seriesId));
    for (const role of ["easy_helper", "easy_viewer"] as const)
      expect(codeOf(await seriesRoleService.releaseEveryVisit(w.u[role].ctx, own.id))).toBe(UNAUTHORIZED);
    expect(ok(await seriesRoleService.releaseEveryVisit(w.u.viewer.ctx, own.id)).ids).toEqual([own.id]);
    expect(ok(await seriesRoleService.releaseEveryVisit(w.u.viewer.ctx, own.id)).ids).toEqual([]);

    const theirs = ok(await w.take(w.u.easy_helper, seriesId));
    expect(ok(await seriesRoleService.releaseEveryVisit(w.u.caretaker.ctx, theirs.id)).ids).toEqual([
      theirs.id,
    ]);
    // A need isn't a standing claim.
    const needId = seriesRoleId(seriesId, "driver", null);
    expect(codeOf(await seriesRoleService.releaseEveryVisit(w.u.owner.ctx, needId))).toBe(
      "seriesRoleService:invalid",
    );
    expect((await w.rowsOf(seriesId)).map((row) => row.id)).toEqual([needId]);
  });

  it("takes the standing claim off with the need", async () => {
    const { id: seriesId } = await w.open();
    const held = ok(await w.take(w.u.viewer, seriesId));
    const needId = seriesRoleId(seriesId, "driver", null);
    const { ids } = ok(await seriesRoleService.unneedEveryVisit(w.u.admin.ctx, needId));
    expect(ids.sort()).toEqual([needId, held.id].sort());
    expect(await w.rowsOf(seriesId)).toEqual([]);
  });

  it("removes a series' rows with it, and keeps a copy made from it", async () => {
    const [from, to] = [await w.open(), await w.open()];
    ok(await w.take(w.u.viewer, from.id));
    const copied = ok(await w.copy(w.u.owner, to.id, from.id, w.u.viewer))!;
    await getDb().delete(appointmentSeriesSchema).where(eq(appointmentSeriesSchema.id, from.id));
    expect(await w.rowsOf(from.id)).toEqual([]);
    expect((await w.rowsOf(to.id)).find((row) => row.id === copied.id)).toMatchObject({ fromSeriesId: null });
  });
});

describe("a split's copy of a standing claim", () => {
  it("lets a writer copy Judy's from a series that has her, deleted or not; she may release it", async () => {
    const [from, to, later] = [await w.open(), await w.open(), await w.open()];
    ok(await w.take(w.u.viewer, from.id));
    const row = ok(await w.copy(w.u.caretaker, to.id, from.id, w.u.viewer))!;
    expect(row).toMatchObject({
      id: seriesRoleId(to.id, "driver", w.u.viewer.user.id),
      userId: w.u.viewer.user.id,
      fromSeriesId: from.id,
      createdBy: w.u.caretaker.user.id,
    });
    expect(ok(await w.copy(w.u.caretaker, to.id, from.id, w.u.viewer))).toEqual(row);
    expect(refusal(await w.take(w.u.easy_helper, to.id))).toEqual(takenBy("Judy"));
    expect(ok(await seriesRoleService.releaseEveryVisit(w.u.viewer.ctx, row.id)).ids).toEqual([row.id]);

    // A split at the first visit deletes the old series before its copies arrive.
    ok(await appointmentSeriesService.remove(w.u.owner.ctx, from.id));
    expect(ok(await w.copy(w.u.owner, later.id, from.id, w.u.viewer))).toMatchObject({
      fromSeriesId: from.id,
    });
  });

  it("refuses a copy the series it names doesn't hold, and one from a non-writer", async () => {
    const [from, to] = [await w.open(), await w.open()];
    ok(await w.take(w.u.viewer, from.id));
    for (const [source, holder] of [
      [to.id, w.u.viewer],
      [from.id, w.u.easy_helper],
      [randomUUID(), w.u.viewer],
    ] as const)
      expect(codeOf(await w.copy(w.u.owner, to.id, source, holder))).toBe("seriesRoleService:notCopied");
    const elsewhere = await setup();
    const theirs = await elsewhere.open();
    ok(await elsewhere.take(elsewhere.u.viewer, theirs.id));
    expect(codeOf(await w.copy(w.u.owner, to.id, theirs.id, elsewhere.u.viewer))).toBe(
      "seriesRoleService:notCopied",
    );
    expect(codeOf(await w.copy(w.u.easy_helper, to.id, from.id, w.u.viewer))).toBe(UNAUTHORIZED);
    expect((await w.rowsOf(to.id)).map((row) => row.userId)).toEqual([null]);
  });
});
