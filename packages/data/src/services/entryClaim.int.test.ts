import type { EntryMemberLinkInput, TimelineEntryCreateInput, Tx } from "../db";

import { eq, sql } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { createWorld, ok, system } from "../../test/fixtures";
import { getDb } from "../db";
import { entryMemberId, entryNeedId, timelineEntryMemberSchema } from "../db/schema";
import { openRoles } from "../domain";
import { isError } from "../errors";
import { careGroupMemberService, entryMemberService, entryNeedService, timelineEntryService } from ".";

// Taking an open role on an event and releasing it (entryMemberService.claim,
// unlink): who may, what's refused, and two at once. Every name is made up.

const t = timelineEntryMemberSchema;
const codeOf = (res: unknown) => (isError(res) ? res.code : "ok");
const UNAUTHORIZED = "permissions:unauthorized";
const TAKEN = "entryMemberService:taken";
const NOT_NEEDED = "entryMemberService:notNeeded";
const ROLES = ["owner", "admin", "caretaker", "viewer", "easy_helper", "easy_viewer"] as const;

type Role = EntryMemberLinkInput["role"];
type Who = { user: { id: string }; ctx: Parameters<typeof entryMemberService.claim>[0] };

/** What a refused claim says: its code, and who has the role. */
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
  const at = { occurredAt: new Date(Date.now() - 3_600_000).toISOString(), timeZone: "America/Los_Angeles" };
  const add = async () => {
    const input = { groupId, kind: "event", ...at, title: "Clinic visit" };
    return ok(await timelineEntryService.create(u.caretaker.ctx, input as TimelineEntryCreateInput))!;
  };
  const need = async (entryId: string, role: Role = "driver") =>
    ok(await entryNeedService.need(u.caretaker.ctx, { groupId, entryId, role }))!;
  /** An event that needs a driver. */
  const open = async () => {
    const entry = await add();
    await need(entry.id);
    return entry;
  };
  const claim = (who: Who, entryId: string, { role = "driver", tx }: { role?: Role; tx?: Tx } = {}) =>
    entryMemberService.claim(
      { ...who.ctx, tx },
      { groupId, entryId, role, id: entryMemberId(entryId, role, who.user.id) },
    );
  const link = (who: Who, input: Omit<EntryMemberLinkInput, "groupId">, tx?: Tx) =>
    entryMemberService.link({ ...who.ctx, tx }, { groupId, ...input });
  const rowsOf = (entryId: string) => getDb().select().from(t).where(eq(t.entryId, entryId)).orderBy(t.id);
  const openOn = async (entry: Awaited<ReturnType<typeof add>>) => {
    const needs = ok(await entryNeedService.listForEntry(u.owner.ctx, entry.id)).data;
    const members = ok(
      await careGroupMemberService.list(system, { filter: { groupId: { type: "eq", value: groupId } } }),
    ).data;
    return openRoles(
      entry,
      needs,
      (await rowsOf(entry.id)).map((row) => ({ ...row, contact: null })),
      new Set(members.map(({ userId }) => userId)),
    );
  };
  return { ...world, add, need, open, claim, link, rowsOf, openOn };
};

let w: Awaited<ReturnType<typeof setup>>;
beforeAll(async () => {
  w = await setup();
});

/**
 * Run `first` in a transaction left open, start `second` until it waits for
 * that one, do `then`, commit, and give `second`'s answer.
 */
const during = async <T>(
  first: (tx: Tx) => Promise<unknown>,
  second: () => Promise<T>,
  then: (tx: Tx) => Promise<unknown> = () => Promise.resolve(),
) => {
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
    ok(await then(tx));
  });
  return waiting!;
};

describe("who may claim", () => {
  for (const role of ROLES)
    it(`lets a ${role} take an open role, and release it`, async () => {
      const entry = await w.open();
      const who = w.u[role];
      const row = ok(await w.claim(who, entry.id));
      expect(row).toMatchObject({
        id: entryMemberId(entry.id, "driver", who.user.id),
        groupId: w.groupId,
        entryId: entry.id,
        role: "driver",
        userId: who.user.id,
        name: null,
        claimed: true,
        createdBy: who.user.id,
        updatedBy: who.user.id,
      });
      expect(await w.rowsOf(entry.id)).toEqual([row]);
      expect(await w.openOn(entry)).toEqual([]);

      expect(ok(await entryMemberService.unlink(who.ctx, row.id)).ids).toEqual([row.id]);
      expect(await w.rowsOf(entry.id)).toEqual([]);
      expect(await w.openOn(entry)).toEqual(["driver"]);
      // A replay of the release.
      expect(ok(await entryMemberService.unlink(who.ctx, row.id)).ids).toEqual([]);
      expect(codeOf(await w.claim(who, entry.id))).toBe("ok");
    });

  it("refuses someone outside the group, and a claim signed in as nobody", async () => {
    const entry = await w.open();
    expect(codeOf(await w.claim(w.u.outsider, entry.id))).toBe(UNAUTHORIZED);
    const signedOut = { user: w.u.viewer.user, ctx: { authUser: null } };
    expect(codeOf(await w.claim(signedOut, entry.id))).not.toBe("ok");
    expect(await w.rowsOf(entry.id)).toEqual([]);
  });

  it("refuses a former member: a claim, a repeat and a release", async () => {
    const other = await setup();
    const [held, entry] = [await other.open(), await other.open()];
    const row = ok(await other.claim(other.u.viewer, held.id));
    ok(await careGroupMemberService.leave(other.u.viewer.ctx, other.groupId));
    for (const { id } of [entry, held])
      expect(codeOf(await other.claim(other.u.viewer, id))).toBe(UNAUTHORIZED);
    expect(codeOf(await entryMemberService.unlink(other.u.viewer.ctx, row.id))).toBe(UNAUTHORIZED);
    expect(await other.rowsOf(held.id)).toEqual([row]);
    // Their row fills nothing: someone else may take it.
    expect(codeOf(await other.claim(other.u.easy_helper, held.id))).toBe("ok");
  });

  it("refuses someone removed while their claim waits", async () => {
    const other = await setup();
    const entry = await other.open();
    const membership = await other.membershipOf(other.u.viewer);
    const res = await during(
      (tx) => other.link(other.u.caretaker, { entryId: entry.id, role: "with", name: "Aunt May" }, tx),
      () => other.claim(other.u.viewer, entry.id),
      (tx) => careGroupMemberService.remove({ ...other.u.owner.ctx, tx }, membership.id),
    );
    expect(codeOf(res)).toBe(UNAUTHORIZED);
    expect((await other.rowsOf(entry.id)).map((row) => row.userId)).not.toContain(other.u.viewer.user.id);
  });
});

describe("what a claim refuses", () => {
  it("a role that isn't needed", async () => {
    const entry = await w.open();
    for (const role of ["going", "gave"] as const)
      expect(codeOf(await w.claim(w.u.viewer, entry.id, { role }))).toBe(NOT_NEEDED);
    expect(await w.rowsOf(entry.id)).toEqual([]);
  });

  it("a deleted or missing event, another group's, and one filed under the wrong group", async () => {
    const entry = await w.open();
    ok(await timelineEntryService.remove(w.u.caretaker.ctx, entry.id));
    for (const id of [entry.id, randomUUID()])
      expect(codeOf(await w.claim(w.u.viewer, id))).toBe("entryMemberService:entryNotFound");
    const other = await setup();
    const theirs = await other.open();
    const { viewer } = w.u;
    expect(codeOf(await w.claim(viewer, theirs.id))).toBe(UNAUTHORIZED);
    ok(
      await careGroupMemberService.create(system, {
        groupId: other.groupId,
        userId: viewer.user.id,
        role: "viewer",
      }),
    );
    expect(codeOf(await w.claim(viewer, theirs.id))).toBe("entryMemberService:immutable");
  });

  it("an id that isn't the actor's own, and an unknown role", async () => {
    const { id: entryId } = await w.open();
    const base = { groupId: w.groupId, entryId, role: "driver" as const };
    const own = entryMemberId(entryId, "driver", w.u.viewer.user.id);
    for (const input of [
      { ...base, id: randomUUID() },
      { ...base, id: entryMemberId(entryId, "driver", w.u.caretaker.user.id) },
      { ...base, id: own, role: "pilot" as "driver" },
    ])
      expect(codeOf(await entryMemberService.claim(w.u.viewer.ctx, input))).toBe(
        "entryMemberService:invalid",
      );
    const upper = {
      ...base,
      groupId: w.groupId.toUpperCase(),
      entryId: entryId.toUpperCase(),
      id: own.toUpperCase(),
    };
    expect(ok(await entryMemberService.claim(w.u.viewer.ctx, upper))).toMatchObject({ id: own, entryId });
  });

  it("a role a member or a typed name holds, saying who", async () => {
    const [byMember, byName] = [await w.open(), await w.open()];
    ok(await w.claim(w.u.viewer, byMember.id));
    ok(await w.link(w.u.owner, { entryId: byName.id, role: "driver", name: "Aunt May" }));
    for (const who of [w.u.easy_viewer, w.u.owner]) {
      expect(refusal(await w.claim(who, byMember.id))).toEqual(takenBy("Judy"));
      expect(refusal(await w.claim(who, byName.id))).toEqual(takenBy("Aunt May"));
    }
  });

  it("names the current member beside a former one", async () => {
    const other = await setup();
    const entry = await other.open();
    ok(await other.claim(other.u.viewer, entry.id));
    ok(await careGroupMemberService.leave(other.u.viewer.ctx, other.groupId));
    ok(await other.claim(other.u.caretaker, entry.id));
    expect(refusal(await other.claim(other.u.easy_helper, entry.id))).toEqual(takenBy("Rosa"));
  });

  it("a With that's needed, once someone is Going, saying who; until then it's claimed as With", async () => {
    const [free, byMember, byName] = [await w.add(), await w.add(), await w.add()];
    for (const { id } of [free, byMember, byName]) await w.need(id, "with");
    const row = ok(await w.claim(w.u.viewer, free.id, { role: "with" }));
    expect(row).toMatchObject({ role: "with", claimed: true });
    expect(await w.rowsOf(free.id)).toEqual([row]);
    expect(await w.openOn(free)).toEqual([]);

    const userId = w.u.caretaker.user.id;
    ok(await w.link(w.u.owner, { entryId: byMember.id, role: "going", userId }));
    ok(await w.link(w.u.owner, { entryId: byName.id, role: "going", name: "Aunt May" }));
    const tried = (id: string) => w.claim(w.u.viewer, id, { role: "with" });
    expect(refusal(await tried(byMember.id))).toEqual(takenBy("Rosa"));
    expect(refusal(await tried(byName.id))).toEqual(takenBy("Aunt May"));
    for (const { id } of [byMember, byName])
      expect(await w.rowsOf(id)).toMatchObject([{ role: "going", claimed: false }]);
  });

  it("nobody who holds the role already", async () => {
    const entry = await w.open();
    const row = ok(await w.claim(w.u.viewer, entry.id));
    expect(ok(await w.claim(w.u.viewer, entry.id))).toEqual(row);
    // With the need gone, too.
    ok(await entryNeedService.unneed(w.u.owner.ctx, entryNeedId(entry.id, "driver")));
    expect(ok(await w.claim(w.u.viewer, entry.id))).toEqual(row);

    // A writer's row stays a writer's.
    const given = await w.open();
    const userId = w.u.viewer.user.id;
    const theirs = ok(await w.link(w.u.owner, { entryId: given.id, role: "driver", userId }));
    expect(ok(await w.claim(w.u.viewer, given.id))).toEqual(theirs);
    expect(theirs).toMatchObject({ claimed: false });
    expect(await w.rowsOf(given.id)).toEqual([theirs]);
  });
});

describe("two at once", () => {
  it("let one claim hold the role and tell the other who has it", async () => {
    const entry = await w.open();
    const res = await during(
      (tx) => w.claim(w.u.viewer, entry.id, { tx }),
      () => w.claim(w.u.easy_helper, entry.id),
    );
    expect(refusal(res)).toEqual(takenBy("Judy"));
    expect(await w.rowsOf(entry.id)).toMatchObject([{ userId: w.u.viewer.user.id, claimed: true }]);
  });

  it("make a claim wait for a writer's link, and tell its claimant who has it", async () => {
    const entry = await w.open();
    const userId = w.u.caretaker.user.id;
    const res = await during(
      (tx) => w.link(w.u.owner, { entryId: entry.id, role: "driver", userId }, tx),
      () => w.claim(w.u.viewer, entry.id),
    );
    expect(refusal(res)).toEqual(takenBy("Rosa"));
    expect(await w.rowsOf(entry.id)).toMatchObject([{ userId, claimed: false }]);
  });

  it("make a writer's link wait for a claim, and stand beside it", async () => {
    const entry = await w.open();
    const res = await during(
      (tx) => w.claim(w.u.viewer, entry.id, { tx }),
      () => w.link(w.u.owner, { entryId: entry.id, role: "driver", name: "Aunt May" }),
    );
    expect(codeOf(res)).toBe("ok");
    expect(await w.rowsOf(entry.id)).toHaveLength(2);
  });

  it("read the need again once a claim has waited", async () => {
    const entry = await w.open();
    const res = await during(
      (tx) => w.claim(w.u.caretaker, entry.id, { tx }),
      () => w.claim(w.u.viewer, entry.id),
      async (tx) => {
        // Nobody holds the role by the commit, so only the need is left to refuse it.
        const id = entryMemberId(entry.id, "driver", w.u.caretaker.user.id);
        ok(await entryMemberService.unlink({ ...w.u.caretaker.ctx, tx }, id));
        return entryNeedService.unneed({ ...w.u.owner.ctx, tx }, entryNeedId(entry.id, "driver"));
      },
    );
    expect(codeOf(res)).toBe(NOT_NEEDED);
    expect(await w.rowsOf(entry.id)).toEqual([]);
  });

  it("leave a claim standing when the need goes after it", async () => {
    const entry = await w.open();
    const needId = entryNeedId(entry.id, "driver");
    // Unneeded, but not committed, as the claim reads the need and commits.
    await getDb().transaction(async (tx) => {
      ok(await entryNeedService.unneed({ ...w.u.owner.ctx, tx }, needId));
      ok(await w.claim(w.u.viewer, entry.id));
    });
    expect(ok(await entryNeedService.listForEntry(w.u.owner.ctx, entry.id)).data).toEqual([]);
    expect(await w.rowsOf(entry.id)).toMatchObject([{ userId: w.u.viewer.user.id, claimed: true }]);
  });

  it("refuse a claim on an event deleted while it waits", async () => {
    const entry = await w.open();
    const res = await during(
      (tx) => timelineEntryService.remove({ ...w.u.owner.ctx, tx }, entry.id),
      () => w.claim(w.u.viewer, entry.id),
    );
    expect(codeOf(res)).toBe("entryMemberService:entryNotFound");
    expect(await w.rowsOf(entry.id)).toEqual([]);
  });
});

describe("what a claim doesn't give", () => {
  for (const role of ["viewer", "easy_helper", "easy_viewer"] as const)
    it(`a ${role}: removing what a writer gave them or anyone else's, or adding another`, async () => {
      const entry = await w.open();
      const who = w.u[role];
      ok(await w.claim(who, entry.id));
      const given = ok(await w.link(w.u.owner, { entryId: entry.id, role: "going", userId: who.user.id }))!;
      const typed = ok(await w.link(w.u.owner, { entryId: entry.id, role: "with", name: "Aunt May" }))!;
      await w.need(entry.id, "phoneSupport");
      const theirs = ok(await w.claim(w.u.caretaker, entry.id, { role: "phoneSupport" }));
      const rows = await w.rowsOf(entry.id);
      for (const { id } of [given, typed, theirs])
        expect(codeOf(await entryMemberService.unlink(who.ctx, id))).toBe(UNAUTHORIZED);
      const userId = w.u.caretaker.user.id;
      for (const person of [{ userId }, { userId: who.user.id, claimed: true }, { name: "Uncle Ben" }])
        expect(codeOf(await w.link(who, { entryId: entry.id, role: "with", ...person }))).toBe(UNAUTHORIZED);
      expect(await w.rowsOf(entry.id)).toEqual(rows);
    });
});

describe("what stays a writer's", () => {
  it("linking anyone beside a claim, and removing it", async () => {
    for (const role of ["owner", "admin", "caretaker"] as const) {
      const entry = await w.open();
      const row = ok(await w.claim(w.u.easy_viewer, entry.id));
      const userId = w.u.viewer.user.id;
      const beside = ok(await w.link(w.u[role], { entryId: entry.id, role: "driver", userId }))!;
      expect(beside).toMatchObject({ claimed: false });
      expect(ok(await entryMemberService.unlink(w.u[role].ctx, row.id)).ids).toEqual([row.id]);
      expect(await w.rowsOf(entry.id)).toEqual([beside]);
    }
  });

  it("copying a claim, which its claimant may still release", async () => {
    const entry = await w.open();
    const { user, ctx } = w.u.viewer;
    const input = { entryId: entry.id, role: "driver", userId: user.id, claimed: true } as const;
    const row = ok(await w.link(w.u.caretaker, input))!;
    expect(row).toMatchObject({ userId: user.id, claimed: true, createdBy: w.u.caretaker.user.id });
    expect(ok(await entryMemberService.unlink(ctx, row.id)).ids).toEqual([row.id]);
    expect(await w.openOn(entry)).toEqual(["driver"]);
  });

  it("never a typed name's claim", async () => {
    const { id: entryId } = await w.open();
    const input = { entryId, role: "driver", name: "Aunt May", claimed: true } as const;
    expect(codeOf(await w.link(w.u.owner, input))).toBe("entryMemberService:invalid");
  });
});
