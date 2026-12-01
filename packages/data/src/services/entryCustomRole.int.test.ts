import type { TimelineEntryCreateInput } from "../db";
import type { EntryRole } from "../domain";

import { eq } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { createWorld, ok, system } from "../../test/fixtures";
import { getDb } from "../db";
import {
  entryMemberId,
  entryNeedId,
  timelineEntryMemberSchema,
  timelineEntryNeedSchema,
  timelineEntrySchema,
} from "../db/schema";
import { customRole } from "../domain";
import { isError } from "../errors";
import {
  careGroupMemberService,
  entryMemberService,
  entryNeedService,
  groupRoleService,
  timelineEntryService,
} from ".";

// A group's own role on its notes and events: naming someone in one, needing
// one, taking it and giving it back, and what's refused. Every name is made up.

const m = timelineEntryMemberSchema;
const n = timelineEntryNeedSchema;
const codeOf = (res: unknown) => (isError(res) ? res.code : "ok");
const UNAUTHORIZED = "permissions:unauthorized";
const LINK_WRONG = "entryMemberService:wrongRole";
const NEED_WRONG = "entryNeedService:wrongRole";
const WRITERS = ["owner", "admin", "caretaker"] as const;
const OTHERS = ["viewer", "easy_helper", "easy_viewer"] as const;

const setup = async () => {
  const world = await createWorld({
    members: ["admin", "caretaker", "viewer", "easy_helper", "easy_viewer"],
    names: { viewer: "Judy" },
  });
  const other = await createWorld({ members: ["caretaker"] });
  const { u, groupId, recipient } = world;
  const at = { occurredAt: new Date(Date.now() - 3_600_000).toISOString(), timeZone: "America/Los_Angeles" };
  const add = async (kind: "note" | "event" | "symptom" | "vital" = "event") => {
    const details =
      kind === "symptom"
        ? { name: "Headache" }
        : kind === "vital"
          ? { readings: [{ type: "heartRate", value: 72 }] }
          : undefined;
    const input = { groupId, kind, ...at, ...(details ? { details } : { title: "Clinic visit" }) };
    return ok(await timelineEntryService.create(u.caretaker.ctx, input as TimelineEntryCreateInput))!;
  };
  /** A dose, straight to its table: no medication is needed for who was there. */
  const addDose = async () => {
    const by = u.caretaker.user.id;
    const id = randomUUID();
    await getDb()
      .insert(timelineEntrySchema)
      .values({
        id,
        groupId,
        recipientId: recipient.id,
        kind: "dose",
        ...at,
        details: { medicationId: randomUUID(), status: "given" } as never,
        createdBy: by,
        updatedBy: by,
      });
    return { id };
  };
  const roleNamed = async (name: string) =>
    customRole(ok(await groupRoleService.add(u.owner.ctx, { groupId, name }))!.id);
  type Who = typeof u.owner;
  const link = (who: Who, entryId: string, role: EntryRole, person: { userId: string } | { name: string }) =>
    entryMemberService.link(who.ctx, { groupId, entryId, role, ...person });
  const need = (who: Who, entryId: string, role: EntryRole) =>
    entryNeedService.need(who.ctx, { groupId, entryId, role });
  const claim = (who: Who, entryId: string, role: EntryRole) =>
    entryMemberService.claim(who.ctx, {
      groupId,
      entryId,
      role,
      id: entryMemberId(entryId, role, who.user.id),
    });
  const people = (entryId: string) => getDb().select().from(m).where(eq(m.entryId, entryId)).orderBy(m.id);
  const needs = (entryId: string) => getDb().select().from(n).where(eq(n.entryId, entryId)).orderBy(n.id);
  const cook = await roleNamed("Cook");
  const walker = await roleNamed("Dog walker");
  const theirs = ok(
    await groupRoleService.add(other.u.owner.ctx, { groupId: other.groupId, name: "Gardener" }),
  )!;
  // In both groups, so they can read the other's role.
  ok(
    await careGroupMemberService.create(system, {
      groupId: other.groupId,
      userId: u.admin.user.id,
      role: "caretaker",
    }),
  );
  const gardener = customRole(theirs.id);
  return { ...world, add, addDose, link, need, claim, people, needs, cook, walker, gardener };
};

let w: Awaited<ReturnType<typeof setup>>;
beforeAll(async () => {
  w = await setup();
});

/** Roles that aren't the group's: another group's, and one that doesn't exist. */
const foreign = () => [w.gardener, customRole(randomUUID())];

describe("naming someone", () => {
  it.each(WRITERS)("lets the %s, a member or a typed name, on a note and an event", async (role) => {
    const { u, cook, walker } = w;
    for (const kind of ["note", "event"] as const) {
      const { id } = await w.add(kind);
      const userId = u.viewer.user.id;
      const row = ok(await w.link(u[role], id, cook, { userId }))!;
      expect(row).toMatchObject({ id: entryMemberId(id, cook, userId), role: cook, userId, claimed: false });
      expect(ok(await w.link(u[role], id, cook, { userId }))).toEqual(row);
      const typed = ok(await w.link(u[role], id, walker, { name: "Aunt May" }))!;
      expect(typed).toMatchObject({ role: walker, name: "Aunt May" });
      for (const one of [row, typed])
        expect(ok(await entryMemberService.unlink(u[role].ctx, one.id)).ids).toEqual([one.id]);
      expect(await w.people(id)).toEqual([]);
    }
  });

  it.each(OTHERS)("refuses the %s", async (role) => {
    const { id } = await w.add();
    expect(codeOf(await w.link(w.u[role], id, w.cook, { name: "Aunt May" }))).toBe(UNAUTHORIZED);
    const row = ok(await w.link(w.u.owner, id, w.cook, { name: "Aunt May" }))!;
    expect(codeOf(await entryMemberService.unlink(w.u[role].ctx, row.id))).toBe(UNAUTHORIZED);
    expect(await w.people(id)).toEqual([row]);
  });

  it("refuses another group's role, even to someone in both, and an unknown one", async () => {
    const { owner, admin } = w.u;
    for (const kind of ["note", "event"] as const) {
      const { id } = await w.add(kind);
      for (const role of foreign())
        for (const who of [owner, admin])
          expect(codeOf(await w.link(who, id, role, { name: "Aunt May" })), kind).toBe(LINK_WRONG);
      expect(await w.people(id)).toEqual([]);
    }
  });

  it("refuses a dose, a vital and a symptom", async () => {
    for (const { id } of [await w.addDose(), await w.add("vital"), await w.add("symptom")]) {
      expect(codeOf(await w.link(w.u.owner, id, w.cook, { userId: w.u.viewer.user.id }))).toBe(LINK_WRONG);
      expect(await w.people(id)).toEqual([]);
    }
  });

  it("comes back with its entry: a delete blanks the name, the deleter's Undo restores it", async () => {
    const { ctx } = w.u.caretaker;
    const { id } = await w.add();
    const row = ok(await w.link(w.u.caretaker, id, w.cook, { name: "Aunt May" }))!;
    ok(await timelineEntryService.remove(ctx, id));
    expect(await w.people(id)).toMatchObject([{ id: row.id, role: w.cook, name: "" }]);
    expect(ok(await timelineEntryService.restoreOwn(ctx, id, { title: "Clinic visit" }))).not.toBeNull();
    ok(await entryMemberService.restoreName(ctx, row.id, "Aunt May"));
    expect(await w.people(id)).toMatchObject([{ id: row.id, role: w.cook, name: "Aunt May" }]);
  });
});

describe("needing one", () => {
  it.each(WRITERS)("lets the %s mark and unmark one on an event", async (role) => {
    const { id } = await w.add();
    const row = ok(await w.need(w.u[role], id, w.cook))!;
    expect(row).toMatchObject({ id: entryNeedId(id, w.cook), role: w.cook });
    expect(ok(await w.need(w.u[role], id, w.cook))).toEqual(row);
    expect(ok(await entryNeedService.unneed(w.u[role].ctx, row.id)).ids).toEqual([row.id]);
    expect(await w.needs(id)).toEqual([]);
  });

  it.each(OTHERS)("refuses the %s", async (role) => {
    const { id } = await w.add();
    expect(codeOf(await w.need(w.u[role], id, w.cook))).toBe(UNAUTHORIZED);
    expect(await w.needs(id)).toEqual([]);
  });

  it("refuses another group's role, even to someone in both, and an unknown one", async () => {
    const { id } = await w.add();
    for (const role of foreign())
      for (const who of [w.u.owner, w.u.admin]) expect(codeOf(await w.need(who, id, role))).toBe(NEED_WRONG);
    expect(await w.needs(id)).toEqual([]);
  });

  it("refuses a note and a dose, where a claim isn't needed", async () => {
    for (const { id } of [await w.add("note"), await w.addDose()]) {
      expect(codeOf(await w.need(w.u.owner, id, w.cook))).toBe(NEED_WRONG);
      expect(codeOf(await w.claim(w.u.viewer, id, w.cook))).toBe("entryMemberService:notNeeded");
      expect(await w.needs(id)).toEqual([]);
      expect(await w.people(id)).toEqual([]);
    }
  });
});

describe("taking one", () => {
  it.each(["viewer", "easy_helper", "easy_viewer", "caretaker"] as const)(
    "lets the %s take one that's open, and give it back",
    async (role) => {
      const { id } = await w.add();
      ok(await w.need(w.u.owner, id, w.cook));
      const row = ok(await w.claim(w.u[role], id, w.cook));
      expect(row).toMatchObject({ role: w.cook, userId: w.u[role].user.id, claimed: true });
      expect(ok(await w.claim(w.u[role], id, w.cook))).toEqual(row);
      expect(ok(await entryMemberService.unlink(w.u[role].ctx, row.id)).ids).toEqual([row.id]);
      expect(codeOf(await w.claim(w.u.easy_viewer, id, w.cook))).toBe("ok");
    },
  );

  it("refuses a second claim, saying who has it, and leaves another role open", async () => {
    const { id } = await w.add();
    for (const role of [w.cook, w.walker]) ok(await w.need(w.u.owner, id, role));
    const row = ok(await w.claim(w.u.viewer, id, w.cook));
    for (const who of [w.u.easy_helper, w.u.owner]) {
      const res = await w.claim(who, id, w.cook);
      expect(codeOf(res)).toBe("entryMemberService:taken");
      expect(isError(res) ? res.meta : null).toMatchObject({ issues: [{ path: "holder", message: "Judy" }] });
    }
    expect(await w.people(id)).toEqual([row]);
    expect(codeOf(await w.claim(w.u.easy_helper, id, w.walker))).toBe("ok");
  });

  it("refuses one that isn't needed", async () => {
    const { id } = await w.add();
    ok(await w.need(w.u.owner, id, w.walker));
    expect(codeOf(await w.claim(w.u.viewer, id, w.cook))).toBe("entryMemberService:notNeeded");
  });
});
