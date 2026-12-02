import type { TimelineEntryCreateInput } from "../db";

import { and, eq } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { createWorld, ok, system } from "../../test/fixtures";
import { getDb } from "../db";
import {
  ENTRY_MEMBER_ROLES,
  entryNeedId,
  groupRoleId,
  timelineEntryMemberSchema,
  timelineEntryNeedSchema,
  timelineEntrySchema,
} from "../db/schema";
import { customRole, rolesFor } from "../domain";
import { isError } from "../errors";
import {
  careGroupMemberService,
  entryMemberService,
  entryNeedService,
  groupRoleService,
  timelineEntryService,
} from ".";

// The roles an event needs (entryNeedService): who may mark them, what's
// refused, and repeats. Every name is made up.

const t = timelineEntryNeedSchema;
const codeOf = (res: unknown) => (isError(res) ? res.code : "ok");
const UNAUTHORIZED = "permissions:unauthorized";
type Role = (typeof ENTRY_MEMBER_ROLES)[number];

const setup = async () => {
  const world = await createWorld({
    members: ["admin", "caretaker", "viewer", "easy_helper", "easy_viewer"],
    extras: ["outsider"],
  });
  const { u, groupId } = world;
  const at = { occurredAt: new Date(Date.now() - 3_600_000).toISOString(), timeZone: "America/Los_Angeles" };
  const add = async (kind: "note" | "event" | "symptom" | "vital" = "event", by = u.caretaker) => {
    const details =
      kind === "symptom"
        ? { name: "Headache" }
        : kind === "vital"
          ? { readings: [{ type: "heartRate", value: 72 }] }
          : undefined;
    const input = { groupId, kind, ...at, ...(details ? { details } : { title: "Clinic visit" }) };
    return ok(await timelineEntryService.create(by.ctx, input as TimelineEntryCreateInput))!;
  };
  const need = (who: { ctx: typeof u.owner.ctx }, entryId: string, role: Role = "driver") =>
    entryNeedService.need(who.ctx, { groupId, entryId, role });
  const rowsOf = (entryId: string) => getDb().select().from(t).where(eq(t.entryId, entryId)).orderBy(t.id);
  return { ...world, add, need, rowsOf };
};

let w: Awaited<ReturnType<typeof setup>>;
beforeAll(async () => {
  w = await setup();
});

describe("the role matrix", () => {
  for (const role of ["owner", "admin", "caretaker"] as const)
    it(`lets a ${role} add a need and remove it`, async () => {
      const entry = await w.add();
      const who = w.u[role];
      const row = ok(await w.need(who, entry.id))!;
      const { groupId } = w;
      const id = entryNeedId(entry.id, "driver");
      expect(row).toMatchObject({
        id,
        groupId,
        entryId: entry.id,
        role: "driver",
        createdBy: who.user.id,
      });
      expect(ok(await entryNeedService.unneed(who.ctx, id)).ids).toEqual([id]);
      expect(await w.rowsOf(entry.id)).toEqual([]);
      // A replay of the removal.
      expect(ok(await entryNeedService.unneed(who.ctx, id)).ids).toEqual([]);
    });

  for (const role of ["viewer", "easy_helper", "easy_viewer"] as const)
    it(`refuses a ${role} both, and lets them read`, async () => {
      const entry = await w.add();
      const row = ok(await w.need(w.u.caretaker, entry.id))!;
      expect(codeOf(await w.need(w.u[role], entry.id, "going"))).toBe(UNAUTHORIZED);
      expect(codeOf(await entryNeedService.unneed(w.u[role].ctx, row.id))).toBe(UNAUTHORIZED);
      expect(ok(await entryNeedService.listForEntry(w.u[role].ctx, entry.id)).data).toEqual([row]);
    });

  for (const role of ["owner", "admin", "caretaker"] as const)
    it(`lets a ${role} read them`, async () => {
      const entry = await w.add();
      const row = ok(await w.need(w.u.caretaker, entry.id))!;
      expect(ok(await entryNeedService.listForEntry(w.u[role].ctx, entry.id)).data).toEqual([row]);
    });

  it("refuses an Easy helper on their own event too", async () => {
    const entry = await w.add("event", w.u.easy_helper);
    expect(codeOf(await w.need(w.u.easy_helper, entry.id))).toBe(UNAUTHORIZED);
  });

  it("refuses someone outside the group everything", async () => {
    const entry = await w.add();
    const row = ok(await w.need(w.u.caretaker, entry.id))!;
    expect(codeOf(await w.need(w.u.outsider, entry.id, "going"))).toBe(UNAUTHORIZED);
    expect(codeOf(await w.need(w.u.outsider, entry.id))).toBe(UNAUTHORIZED);
    expect(codeOf(await entryNeedService.unneed(w.u.outsider.ctx, row.id))).toBe(UNAUTHORIZED);
    expect(ok(await entryNeedService.listForEntry(w.u.outsider.ctx, entry.id)).data).toEqual([]);
    expect(await w.rowsOf(entry.id)).toEqual([row]);
  });
});

describe("a repeat", () => {
  it("keeps one row, whoever marks it and however the id is written", async () => {
    const entryId = (await w.add()).id;
    const first = ok(await w.need(w.u.caretaker, entryId));
    expect(ok(await w.need(w.u.owner, entryId))).toEqual(first);
    const { groupId } = w;
    const id = entryNeedId(entryId, "driver");
    const upper = { id: id.toUpperCase(), groupId, entryId: entryId.toUpperCase(), role: "driver" } as const;
    expect(ok(await entryNeedService.need(w.u.admin.ctx, upper))).toEqual(first);
    expect(await w.rowsOf(entryId)).toEqual([first]);
  });

  it("holds several roles at once, each removed on its own", async () => {
    const entryId = (await w.add()).id;
    const driver = ok(await w.need(w.u.caretaker, entryId, "driver"))!;
    const going = ok(await w.need(w.u.caretaker, entryId, "going"))!;
    ok(await entryNeedService.unneed(w.u.owner.ctx, driver.id));
    expect(await w.rowsOf(entryId)).toEqual([going]);
  });
});

describe("a role renamed while a device was offline", () => {
  it("unmarks the need the device marked under the old id, and only it", async () => {
    const { groupId } = w;
    const role = ok(await groupRoleService.add(w.u.owner.ctx, { groupId, name: "Chauffeur" }))!;
    ok(await groupRoleService.rename(w.u.owner.ctx, { id: role.id, groupId, name: "Ride" }));
    // The device made "Ride" again, under the id that name derives.
    const offline = customRole(groupRoleId(groupId, "Ride"));
    const [entry, other] = [await w.add(), await w.add()];
    const id = entryNeedId(entry.id, offline);
    const stored = ok(
      await entryNeedService.need(w.u.caretaker.ctx, { id, groupId, entryId: entry.id, role: offline }),
    )!;
    expect(stored).toMatchObject({ role: customRole(role.id) });
    const kept = ok(
      await entryNeedService.need(w.u.caretaker.ctx, {
        groupId,
        entryId: other.id,
        role: customRole(role.id),
      }),
    )!;

    expect(codeOf(await entryNeedService.unneed(w.u.viewer.ctx, id))).toBe(UNAUTHORIZED);
    expect(codeOf(await entryNeedService.unneed(w.u.outsider.ctx, id))).toBe("ok");
    expect(await w.rowsOf(entry.id)).toEqual([stored]);
    expect(ok(await entryNeedService.unneed(w.u.caretaker.ctx, id)).ids).toEqual([stored.id]);
    expect(await w.rowsOf(entry.id)).toEqual([]);
    expect(await w.rowsOf(other.id)).toEqual([kept]);
    // A replay of the removal.
    expect(ok(await entryNeedService.unneed(w.u.caretaker.ctx, id)).ids).toEqual([]);
  });
});

describe("what a need refuses", () => {
  it("a role an event doesn't have, and accepts every one it does", async () => {
    const entryId = (await w.add()).id;
    const results = await Promise.all(
      ENTRY_MEMBER_ROLES.map(async (role) => [role, codeOf(await w.need(w.u.owner, entryId, role))]),
    );
    const roles = rolesFor("event");
    expect(results).toEqual(
      ENTRY_MEMBER_ROLES.map((role) => [role, roles.includes(role) ? "ok" : "entryNeedService:wrongRole"]),
    );
  });

  it("any entry but an event, even in a role it has", async () => {
    const kinds = { note: "with", symptom: "with", vital: "measured" } as const;
    for (const [kind, role] of Object.entries(kinds) as [keyof typeof kinds, Role][]) {
      const entry = await w.add(kind);
      expect(codeOf(await w.need(w.u.owner, entry.id, role)), kind).toBe("entryNeedService:wrongRole");
    }
  });

  it("another group's event, and one that's missing or deleted", async () => {
    const other = await setup();
    const theirs = await other.add();
    expect(codeOf(await w.need(w.u.owner, theirs.id))).toBe(UNAUTHORIZED);
    // Someone in both groups can't file it under the wrong one.
    ok(
      await careGroupMemberService.create(system, {
        groupId: other.groupId,
        userId: w.u.owner.user.id,
        role: "caretaker",
      }),
    );
    expect(codeOf(await w.need(w.u.owner, theirs.id))).toBe("entryNeedService:immutable");
    expect(await w.rowsOf(theirs.id)).toEqual([]);
    expect(codeOf(await w.need(w.u.owner, randomUUID()))).toBe("entryNeedService:entryNotFound");
    const gone = await w.add();
    ok(await timelineEntryService.remove(w.u.caretaker.ctx, gone.id));
    expect(codeOf(await w.need(w.u.owner, gone.id))).toBe("entryNeedService:entryNotFound");
  });

  it("an id that isn't the derived one, an unknown role and an unknown field", async () => {
    const base = { groupId: w.groupId, entryId: (await w.add()).id, role: "driver" as const };
    for (const input of [
      { ...base, id: randomUUID() },
      { ...base, role: "pilot" },
      { ...base, name: "Bo" },
    ])
      expect(codeOf(await entryNeedService.need(w.u.owner.ctx, input as typeof base))).toBe(
        "entryNeedService:invalid",
      );
    expect(await w.rowsOf(base.entryId)).toEqual([]);
  });
});

describe("the table", () => {
  it("loses an event's rows with a hard delete", async () => {
    const entry = await w.add();
    ok(await w.need(w.u.caretaker, entry.id));
    await getDb().delete(timelineEntrySchema).where(eq(timelineEntrySchema.id, entry.id));
    expect(await w.rowsOf(entry.id)).toEqual([]);
  });

  it("is published to sync", async () => {
    const { rows } = await getDb().$client.query(
      "SELECT 1 FROM pg_publication_tables WHERE pubname = 'powersync' AND tablename = 'timeline_entry_need'",
    );
    expect(rows).toHaveLength(1);
  });

  it("leaves a person a writer puts on an entry unclaimed", async () => {
    const entry = await w.add();
    const m = timelineEntryMemberSchema;
    const input = { groupId: w.groupId, entryId: entry.id, role: "driver", name: "Aunt May" } as const;
    ok(await entryMemberService.link(w.u.caretaker.ctx, input));
    const rows = await getDb()
      .select({ claimed: m.claimed })
      .from(m)
      .where(and(eq(m.entryId, entry.id), eq(m.role, "driver")));
    expect(rows).toEqual([{ claimed: false }]);
  });
});
