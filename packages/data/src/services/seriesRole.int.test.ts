import type { AppointmentSeriesCreateInput, Tx } from "../db";
import type { EntryRole } from "../domain";

import { eq, sql } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createWorld, ok } from "../../test/fixtures";
import { appointmentSeriesRoleSchema, appointmentSeriesSchema, getDb } from "../db";
import { seriesRoleId } from "../db/schema";
import { isError } from "../errors";
import { appointmentSeriesService, careGroupMemberService, seriesRoleService } from ".";

// A repeating event's roles on every visit (seriesRoleService): marking a
// need, taking it, putting a member on it, releasing it, a split's copy, and two takes at once. Every
// name is made up.

const t = appointmentSeriesRoleSchema;
const codeOf = (res: unknown) => (isError(res) ? res.code : "ok");
const UNAUTHORIZED = "permissions:unauthorized";
const TAKEN = "seriesRoleService:taken";
const NOT_COPIED = "seriesRoleService:notCopied";
const TOO_LATE = "seriesRoleService:copyTooLate";
const WRITERS = ["owner", "admin", "caretaker"] as const;
const NON_WRITERS = ["viewer", "easy_helper", "easy_viewer"] as const;

type Who = { user: { id: string }; ctx: Parameters<typeof seriesRoleService.putOnEveryVisit>[0] };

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
  const series = async ({ startsOn = "2026-11-17", tx }: { startsOn?: string; tx?: Tx } = {}) => {
    const input: AppointmentSeriesCreateInput = {
      groupId,
      kind: "event",
      rule: "FREQ=WEEKLY;INTERVAL=1;BYDAY=TU",
      startsOn,
      startTime: "09:00",
      timeZone: "America/Los_Angeles",
      title: "Dialysis",
      durationMinutes: 240,
      toppedUpThrough: "2027-02-16",
    };
    return ok(await appointmentSeriesService.create({ ...u.caretaker.ctx, tx }, input));
  };
  const need = (who: Who, seriesId: string, role: EntryRole = "driver", tx?: Tx) =>
    seriesRoleService.needEveryVisit({ ...who.ctx, tx }, { groupId, seriesId, role });
  /** A series that needs a driver on every visit. */
  const open = async () => {
    const made = await series();
    ok(await need(u.caretaker, made.id));
    return made;
  };
  /** `who` puts `member` on a role on every visit. */
  const put = (
    who: Who,
    seriesId: string,
    member: Pick<Who, "user">,
    { role = "driver", tx }: { role?: EntryRole; tx?: Tx } = {},
  ) =>
    seriesRoleService.putOnEveryVisit(
      { ...who.ctx, tx },
      {
        groupId,
        seriesId,
        role,
        userId: member.user.id,
        id: seriesRoleId(seriesId, role, member.user.id),
      },
    );
  const take = (who: Who, seriesId: string, { role = "driver", tx }: { role?: EntryRole; tx?: Tx } = {}) =>
    put(who, seriesId, who, { role, tx });
  const copy = (who: Who, seriesId: string, fromSeriesId: string, holder: Who, tx?: Tx) =>
    seriesRoleService.copyHolder(
      { ...who.ctx, tx },
      { groupId, seriesId, role: "driver", userId: holder.user.id, fromSeriesId },
    );
  /**
   * A split as a device uploads it, one write: the new series (from
   * `startsOn`), its need of a driver, then `copies` onto it.
   */
  const split = (copies: (tx: Tx, to: string) => Promise<unknown>, startsOn = "2026-12-01") =>
    getDb().transaction(async (tx) => {
      const to = await series({ startsOn, tx });
      ok(await need(u.caretaker, to.id, "driver", tx));
      return { to, copied: await copies(tx, to.id) };
    });
  const rowsOf = (seriesId: string) =>
    getDb().select().from(t).where(eq(t.seriesId, seriesId)).orderBy(t.userId);
  return { ...world, series, need, open, put, take, copy, split, rowsOf };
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
      const row = ok(await w.take(who, seriesId))!;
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

  describe("two at once", () => {
    // The race holds three connections at once (its transaction, the take it
    // holds up, the poll for that); every test before it needs one. Opened
    // here, not in the test's time: a fresh connect under a loaded check
    // waits seconds behind a starved worker (client.int.test.ts).
    beforeEach(async () => {
      const clients = await Promise.all([0, 1, 2].map(() => getDb().$client.connect()));
      clients.forEach((client) => client.release());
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

describe("putting a member on every visit", () => {
  it("lets each writer, once; the member stops it, or a writer does", async () => {
    for (const role of WRITERS) {
      const { id: seriesId } = await w.open();
      const who = w.u[role];
      const row = ok(await w.put(who, seriesId, w.u.viewer))!;
      expect(row).toMatchObject({
        id: seriesRoleId(seriesId, "driver", w.u.viewer.user.id),
        userId: w.u.viewer.user.id,
        fromSeriesId: null,
        createdBy: who.user.id,
      });
      expect(ok(await w.put(who, seriesId, w.u.viewer))).toEqual(row);
      expect(refusal(await w.put(who, seriesId, w.u.easy_helper))).toEqual(takenBy("Judy"));
      const stops = role === "owner" ? w.u.viewer : w.u.admin;
      expect(ok(await seriesRoleService.releaseEveryVisit(stops.ctx, row.id)).ids).toEqual([row.id]);
      expect((await w.rowsOf(seriesId)).map((one) => one.userId)).toEqual([null]);
    }
  });

  it("refuses anyone else, someone not in the group, and a role not needed", async () => {
    const { id: seriesId } = await w.open();
    for (const role of NON_WRITERS)
      expect(codeOf(await w.put(w.u[role], seriesId, w.u.caretaker))).toBe(UNAUTHORIZED);
    expect(codeOf(await w.put(w.u.outsider, seriesId, w.u.caretaker))).toBe(UNAUTHORIZED);
    expect(codeOf(await w.put(w.u.owner, seriesId, w.u.outsider))).toBe("seriesRoleService:notMember");
    expect(codeOf(await w.put(w.u.owner, seriesId, w.u.viewer, { role: "going" }))).toBe(
      "seriesRoleService:notNeeded",
    );
    expect(await w.rowsOf(seriesId)).toHaveLength(1);
  });
});

describe("releasing every visit", () => {
  it("lets a member release their own, a writer anyone's, and nobody else another's", async () => {
    const { id: seriesId } = await w.open();
    const own = ok(await w.take(w.u.viewer, seriesId))!;
    for (const role of ["easy_helper", "easy_viewer"] as const)
      expect(codeOf(await seriesRoleService.releaseEveryVisit(w.u[role].ctx, own.id))).toBe(UNAUTHORIZED);
    expect(ok(await seriesRoleService.releaseEveryVisit(w.u.viewer.ctx, own.id)).ids).toEqual([own.id]);
    expect(ok(await seriesRoleService.releaseEveryVisit(w.u.viewer.ctx, own.id)).ids).toEqual([]);

    const theirs = ok(await w.take(w.u.easy_helper, seriesId))!;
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
    const held = ok(await w.take(w.u.viewer, seriesId))!;
    const needId = seriesRoleId(seriesId, "driver", null);
    const { ids } = ok(await seriesRoleService.unneedEveryVisit(w.u.admin.ctx, needId));
    expect(ids.sort()).toEqual([needId, held.id].sort());
    expect(await w.rowsOf(seriesId)).toEqual([]);
  });

  it("removes a series' rows with it, and keeps a copy made from it", async () => {
    const from = await w.open();
    ok(await w.take(w.u.viewer, from.id));
    const { to, copied: res } = await w.split((tx, to) => w.copy(w.u.owner, to, from.id, w.u.viewer, tx));
    const copied = ok(res as Awaited<ReturnType<typeof w.copy>>)!;
    await getDb().delete(appointmentSeriesSchema).where(eq(appointmentSeriesSchema.id, from.id));
    expect(await w.rowsOf(from.id)).toEqual([]);
    expect((await w.rowsOf(to.id)).find((row) => row.id === copied.id)).toMatchObject({ fromSeriesId: null });
  });
});

describe("a split's copy of a standing claim", () => {
  type Copied = Awaited<ReturnType<typeof w.copy>>;

  it("lets a writer copy Judy's along a split, once; she may release it", async () => {
    const from = await w.open();
    ok(await w.take(w.u.viewer, from.id));
    const { to, copied } = await w.split((tx, to) => w.copy(w.u.caretaker, to, from.id, w.u.viewer, tx));
    const row = ok(copied as Copied)!;
    expect(row).toMatchObject({
      id: seriesRoleId(to.id, "driver", w.u.viewer.user.id),
      userId: w.u.viewer.user.id,
      fromSeriesId: from.id,
      createdBy: w.u.caretaker.user.id,
    });
    // A replay, in a later write, finds it there.
    expect(ok(await w.copy(w.u.caretaker, to.id, from.id, w.u.viewer))).toEqual(row);
    expect(refusal(await w.take(w.u.easy_helper, to.id))).toEqual(takenBy("Judy"));
    expect(ok(await seriesRoleService.releaseEveryVisit(w.u.viewer.ctx, row.id)).ids).toEqual([row.id]);
  });

  it("lets a split at the first visit, which deletes the old series in the same write, copy from it", async () => {
    const from = await w.open();
    ok(await w.take(w.u.viewer, from.id));
    const { copied } = await w.split(async (tx, to) => {
      ok(await appointmentSeriesService.remove({ ...w.u.owner.ctx, tx }, from.id));
      return w.copy(w.u.owner, to, from.id, w.u.viewer, tx);
    }, "2026-11-17");
    expect(ok(copied as Copied)).toMatchObject({ fromSeriesId: from.id });
  });

  it("lets the writer who just made the series in the same upload copy in a later write, as a split over the write limit goes", async () => {
    const from = await w.open();
    ok(await w.take(w.u.viewer, from.id));
    /** A copy in its own transaction, the series `madeInUpload` or not. */
    const later = (who: Who, seriesId: string, madeInUpload = true) =>
      seriesRoleService.copyHolder(who.ctx, {
        groupId: w.groupId,
        seriesId,
        role: "driver",
        userId: w.u.viewer.user.id,
        fromSeriesId: from.id,
        madeInUpload,
      });
    // Op by op: the series, its need and the copy each commit alone.
    const to = await w.series({ startsOn: "2026-12-01" });
    ok(await w.need(w.u.caretaker, to.id));
    expect(codeOf(await later(w.u.caretaker, to.id, false))).toBe(NOT_COPIED);
    expect(ok(await later(w.u.caretaker, to.id))).toMatchObject({
      userId: w.u.viewer.user.id,
      fromSeriesId: from.id,
    });
    // Another writer can't; the same one long after is told it's too late.
    const other = await w.series({ startsOn: "2026-12-01" });
    ok(await w.need(w.u.caretaker, other.id));
    expect(codeOf(await later(w.u.owner, other.id))).toBe(NOT_COPIED);
    await getDb()
      .update(appointmentSeriesSchema)
      .set({ createdAt: sql`now() - interval '1 day'` })
      .where(eq(appointmentSeriesSchema.id, other.id));
    expect(codeOf(await later(w.u.caretaker, other.id))).toBe(TOO_LATE);
    expect(codeOf(await later(w.u.caretaker, other.id, false))).toBe(NOT_COPIED);
    expect((await w.rowsOf(other.id)).map((row) => row.userId)).toEqual([null]);

    // Late and refused for another reason too, it's that reason: a source that
    // doesn't hold the role, or one in another group.
    const elsewhere = await setup();
    const theirs = await elsewhere.open();
    ok(await elsewhere.take(elsewhere.u.viewer, theirs.id));
    const copyLate = (fromSeriesId: string, userId: string) =>
      seriesRoleService.copyHolder(w.u.caretaker.ctx, {
        groupId: w.groupId,
        seriesId: other.id,
        role: "driver",
        userId,
        fromSeriesId,
        madeInUpload: true,
      });
    expect(codeOf(await copyLate(from.id, w.u.easy_helper.user.id))).toBe(NOT_COPIED);
    expect(codeOf(await copyLate(theirs.id, elsewhere.u.viewer.user.id))).toBe(NOT_COPIED);
  });

  it("tells a late copy the refusal it would get on time; a departed member's is skipped, logged; its made room rolls back", async () => {
    const other = await setup();
    const from = await other.open();
    ok(await other.take(other.u.viewer, from.id));
    ok(await other.need(other.u.caretaker, from.id, "going"));
    ok(await other.take(other.u.easy_viewer, from.id, { role: "going" }));
    // Made by the copier in this upload, but a day ago: past the window.
    const made = async (needs: EntryRole[]) => {
      const to = await other.series({ startsOn: "2026-12-01" });
      for (const role of needs) ok(await other.need(other.u.caretaker, to.id, role));
      await getDb()
        .update(appointmentSeriesSchema)
        .set({ createdAt: sql`now() - interval '1 day'` })
        .where(eq(appointmentSeriesSchema.id, to.id));
      return to.id;
    };
    const copyLate = (seriesId: string, holder: Who, role: EntryRole = "driver") =>
      seriesRoleService.copyHolder(other.u.caretaker.ctx, {
        groupId: other.groupId,
        seriesId,
        role,
        userId: holder.user.id,
        fromSeriesId: from.id,
        madeInUpload: true,
      });

    const unneeded = await made([]);
    expect(codeOf(await copyLate(unneeded, other.u.viewer))).toBe("seriesRoleService:notNeeded");
    const held = await made(["driver"]);
    ok(await other.take(other.u.easy_helper, held));
    expect(refusal(await copyLate(held, other.u.viewer))).toEqual(takenBy("easy_helper"));
    const open = await made(["driver", "going"]);
    expect(codeOf(await copyLate(open, other.u.viewer))).toBe(TOO_LATE);
    const vacated = await made(["driver"]);
    ok(await other.take(other.u.easy_viewer, vacated));

    ok(await careGroupMemberService.leave(other.u.easy_viewer.ctx, other.groupId));
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const skipped = await copyLate(open, other.u.easy_viewer, "going");
    const lines = warn.mock.calls.map(([line]) => String(line));
    warn.mockRestore();
    const dropped = seriesRoleId(open, "going", other.u.easy_viewer.user.id);
    expect(lines.filter((line) => line.includes(`id=${dropped}`))).toHaveLength(1);
    expect(skipped).toBeNull();
    expect((await other.rowsOf(held)).map((row) => row.userId)).toEqual([other.u.easy_helper.user.id, null]);
    expect((await other.rowsOf(open)).map((row) => row.userId)).toEqual([null, null]);

    // Refused late, the departed holder it made room by removing is still there.
    expect(codeOf(await copyLate(vacated, other.u.viewer))).toBe(TOO_LATE);
    expect((await other.rowsOf(vacated)).map((row) => row.userId)).toEqual([
      other.u.easy_viewer.user.id,
      null,
    ]);
  });

  it("refuses a copy onto a series not split from the source, or from one deleted before", async () => {
    const from = await w.open();
    ok(await w.take(w.u.viewer, from.id));
    // A series made in another write, and one starting before the source.
    const unrelated = await w.open();
    expect(codeOf(await w.copy(w.u.owner, unrelated.id, from.id, w.u.viewer))).toBe(NOT_COPIED);
    const before = await w.split((tx, to) => w.copy(w.u.owner, to, from.id, w.u.viewer, tx), "2026-11-10");
    expect(codeOf(before.copied)).toBe(NOT_COPIED);
    // A source deleted long ago, still holding her.
    const gone = await w.open();
    ok(await w.take(w.u.viewer, gone.id));
    ok(await appointmentSeriesService.remove(w.u.owner.ctx, gone.id));
    const late = await w.split((tx, to) => w.copy(w.u.owner, to, gone.id, w.u.viewer, tx));
    expect(codeOf(late.copied)).toBe(NOT_COPIED);
    for (const id of [unrelated.id, before.to.id, late.to.id])
      expect((await w.rowsOf(id)).map((row) => row.userId)).toEqual([null]);
  });

  it("refuses a copy the series it names doesn't hold, and one from a non-writer", async () => {
    const from = await w.open();
    ok(await w.take(w.u.viewer, from.id));
    const elsewhere = await setup();
    const theirs = await elsewhere.open();
    ok(await elsewhere.take(elsewhere.u.viewer, theirs.id));
    const { to, copied } = await w.split(async (tx, to) => {
      const codes = [];
      for (const [source, holder] of [
        [to, w.u.viewer],
        [from.id, w.u.easy_helper],
        [randomUUID(), w.u.viewer],
        [theirs.id, elsewhere.u.viewer],
      ] as const)
        codes.push(codeOf(await w.copy(w.u.owner, to, source, holder, tx)));
      codes.push(codeOf(await w.copy(w.u.easy_helper, to, from.id, w.u.viewer, tx)));
      return codes;
    });
    expect(copied).toEqual([...Array<string>(4).fill(NOT_COPIED), UNAUTHORIZED]);
    expect((await w.rowsOf(to.id)).map((row) => row.userId)).toEqual([null]);
  });

  it("skips the copy of a member who has left, logged, so the split goes through", async () => {
    const other = await setup();
    const from = await other.open();
    ok(await other.take(other.u.viewer, from.id));
    ok(await careGroupMemberService.leave(other.u.viewer.ctx, other.groupId));
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { to, copied } = await other.split((tx, to) =>
      other.copy(other.u.caretaker, to, from.id, other.u.viewer, tx),
    );
    const lines = warn.mock.calls.map(([line]) => String(line));
    warn.mockRestore();
    const dropped = seriesRoleId(to.id, "driver", other.u.viewer.user.id);
    expect(lines.filter((line) => line.includes(`id=${dropped}`))).toHaveLength(1);
    expect(copied).toBeNull();
    expect((await other.rowsOf(to.id)).map((row) => row.userId)).toEqual([null]);
    ok(await other.take(other.u.easy_helper, to.id));
  });
});
