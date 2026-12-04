import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { createWorld, ok, system } from "../../test/fixtures";
import { getDb } from "../db";
import {
  builtInRoleRowId,
  GROUP_ROLE_LIMITS,
  groupRoleId,
  groupRoleSchema,
  hereOnlyRoleId,
  timelineEntrySchema,
} from "../db/schema";
import { isError } from "../errors";
import { careGroupMemberService, groupRoleService, timelineEntryService } from ".";

// Adding a group's own role: who may, one row per name, and the id a device
// gives; reading one within its group; and a role for one entry alone
// (here-only), its delete and Undo. Every name is made up.

const codeOf = (res: unknown) => (isError(res) ? res.code : "ok");

const setup = async () => {
  const w = await createWorld({
    members: ["admin", "caretaker", "viewer", "easy_helper", "easy_viewer"],
    extras: ["outsider", "staff"],
  });
  const leaver = await createWorld({ members: ["caretaker"] });
  const former = leaver.u.caretaker;
  // Once a writer here, then gone.
  const membership = ok(
    await careGroupMemberService.create(system, {
      groupId: w.groupId,
      userId: former.user.id,
      role: "caretaker",
    }),
  )!;
  ok(await careGroupMemberService.remove(system, membership.id));
  return { ...w, u: { ...w.u, former }, other: leaver };
};

let w: Awaited<ReturnType<typeof setup>>;
beforeAll(async () => {
  w = await setup();
});

const rowsOf = (groupId: string) =>
  getDb().select().from(groupRoleSchema).where(eq(groupRoleSchema.groupId, groupId));
const rowsNamed = async (name: string) =>
  (await rowsOf(w.groupId)).filter((r) => r.id === groupRoleId(w.groupId, name));

const ALLOWED = ["owner", "admin", "caretaker"] as const;
const REFUSED = ["easy_helper", "viewer", "easy_viewer", "former", "outsider", "staff"] as const;

describe("add", () => {
  it.each(ALLOWED)("lets the %s add a role, as themselves", async (role) => {
    const { groupId, u } = w;
    expect(ok(await groupRoleService.add(u[role].ctx, { groupId, name: `Cook ${role}` }))).toMatchObject({
      id: groupRoleId(groupId, `Cook ${role}`),
      groupId,
      name: `Cook ${role}`,
      createdBy: u[role].user.id,
    });
  });

  it.each(REFUSED)("refuses the %s, a new name and one already there", async (role) => {
    const { groupId, u } = w;
    ok(await groupRoleService.add(u.owner.ctx, { groupId, name: "Greeter" }));
    for (const name of [`Cook ${role}`, "Greeter"])
      expect(codeOf(await groupRoleService.add(u[role].ctx, { groupId, name })), name).toBe(
        "permissions:unauthorized",
      );
    expect(await rowsNamed(`Cook ${role}`)).toEqual([]);
  });

  it("refuses nobody signed in", async () => {
    const res = await groupRoleService.add({ authUser: null }, { groupId: w.groupId, name: "Nobody" });
    expect(codeOf(res)).toBe("permissions:unauthenticated");
  });

  it("returns the row for the name in another case or spacing, unchanged", async () => {
    const { groupId, u } = w;
    const first = ok(await groupRoleService.add(u.owner.ctx, { groupId, name: "  Dog   walker " }))!;
    expect(first.name).toBe("Dog walker");
    const again = ok(await groupRoleService.add(u.caretaker.ctx, { groupId, name: "DOG walker" }));
    expect(again).toEqual(first);
    expect(await rowsNamed("dog walker")).toHaveLength(1);
  });

  it("lets two people add one name at once, leaving one row", async () => {
    const { groupId, u } = w;
    const results = await Promise.all([
      groupRoleService.add(u.owner.ctx, { groupId, name: "Gardener" }),
      groupRoleService.add(u.caretaker.ctx, { groupId, name: "gardener" }),
    ]);
    expect(results.map(codeOf)).toEqual(["ok", "ok"]);
    expect(await rowsNamed("gardener")).toHaveLength(1);
  });

  it("takes the derived id, and refuses any other", async () => {
    const { groupId, other, u } = w;
    const add = (id: string) => groupRoleService.add(u.owner.ctx, { id, groupId, name: "Reader" });
    for (const id of [randomUUID(), groupRoleId(other.groupId, "Reader"), groupRoleId(groupId, "Read"), "x"])
      expect(codeOf(await add(id)), id).toBe("groupRoleService:invalid");
    expect(await rowsNamed("Reader")).toEqual([]);
    expect(ok(await add(groupRoleId(groupId, "reader")))).toMatchObject({ name: "Reader" });
  });

  it.each([
    ["an empty name", "   "],
    ["a name too long", "x".repeat(GROUP_ROLE_LIMITS.name + 1)],
  ])("refuses %s", async (_, name) => {
    const res = await groupRoleService.add(w.u.owner.ctx, { groupId: w.groupId, name });
    expect(codeOf(res)).toBe("groupRoleService:invalid");
  });

  it("keeps one name in two groups as two rows", async () => {
    const { groupId, other, u } = w;
    const here = ok(await groupRoleService.add(u.owner.ctx, { groupId, name: "Baker" }))!;
    const there = ok(
      await groupRoleService.add(other.u.owner.ctx, { groupId: other.groupId, name: "Baker" }),
    )!;
    expect(there.id).not.toBe(here.id);
  });
});

describe("getInGroup", () => {
  it("reads a role of the group as any of its members, and nobody else", async () => {
    const { groupId, u } = w;
    const { id } = ok(await groupRoleService.add(u.owner.ctx, { groupId, name: "Note taker" }))!;
    for (const role of ["owner", "admin", "caretaker", "easy_helper", "viewer", "easy_viewer"] as const)
      expect(ok(await groupRoleService.getInGroup(id, groupId, u[role].ctx)), role).toMatchObject({ id });
    for (const role of ["former", "outsider", "staff"] as const)
      expect(await groupRoleService.getInGroup(id, groupId, u[role].ctx), role).toBeNull();
  });

  it("is null for another group's role, even to a member of both, and for a missing one", async () => {
    const { groupId, other, u } = w;
    const theirs = ok(
      await groupRoleService.add(other.u.owner.ctx, { groupId: other.groupId, name: "Tutor" }),
    )!;
    ok(
      await careGroupMemberService.create(system, {
        groupId: other.groupId,
        userId: u.admin.user.id,
        role: "caretaker",
      }),
    );
    expect(await groupRoleService.getInGroup(theirs.id, groupId, u.admin.ctx)).toBeNull();
    expect(ok(await groupRoleService.getInGroup(theirs.id, other.groupId, u.admin.ctx))).toEqual(theirs);
    expect(await groupRoleService.getInGroup(randomUUID(), groupId, u.owner.ctx)).toBeNull();
  });
});

describe("a role for one entry alone", () => {
  const at = { occurredAt: "2026-03-02T17:00:00.000Z", timeZone: "America/Los_Angeles" };
  const entryIn = async (world: { groupId: string; u: { caretaker: { ctx: typeof w.u.owner.ctx } } }) =>
    ok(
      await timelineEntryService.create(world.u.caretaker.ctx, {
        groupId: world.groupId,
        kind: "event",
        title: "Clinic visit",
        ...at,
      }),
    )!;
  const hereOnly = (entryId: string, name: string, id?: string) =>
    groupRoleService.add(w.u.caretaker.ctx, { groupId: w.groupId, entryId, name, ...(id ? { id } : {}) });
  const rowsOn = (entryId: string) =>
    getDb().select().from(groupRoleSchema).where(eq(groupRoleSchema.entryId, entryId));
  const rowById = async (id: string) =>
    (await getDb().select().from(groupRoleSchema).where(eq(groupRoleSchema.id, id)))[0];

  it("is stored with its entry under its own id, once, apart from the catalog's", async () => {
    const { groupId } = w;
    const a = await entryIn(w);
    const b = await entryIn(w);
    const id = hereOnlyRoleId(groupId, a.id, "Driver");
    expect([groupRoleId(groupId, "Driver"), builtInRoleRowId(groupId, "driver")]).not.toContain(id);
    const row = ok(await hereOnly(a.id, "Driver"))!;
    expect(row).toMatchObject({ id, groupId, entryId: a.id, name: "Driver" });
    // Again, in another case, and with the device's id: the same row.
    expect(ok(await hereOnly(a.id, " driver ", id))).toEqual(row);
    expect(await rowsOn(a.id)).toHaveLength(1);
    // Another entry's is a row of its own.
    expect(ok(await hereOnly(b.id, "Driver"))).toMatchObject({ id: hereOnlyRoleId(groupId, b.id, "Driver") });
    // A catalog id for a here-only add, or another entry's, is refused.
    for (const wrong of [groupRoleId(groupId, "Driver"), hereOnlyRoleId(groupId, b.id, "Driver")])
      expect(codeOf(await hereOnly(a.id, "Driver", wrong)), wrong).toBe("groupRoleService:invalid");
  });

  it("keeps the catalog's role of a name and a here-only one apart, either first", async () => {
    const { groupId, u } = w;
    const entry = await entryIn(w);
    const common = ok(await groupRoleService.add(u.owner.ctx, { groupId, name: "Baker here" }))!;
    const own = ok(await hereOnly(entry.id, "baker HERE"))!;
    expect(own).toMatchObject({ id: hereOnlyRoleId(groupId, entry.id, "Baker here"), entryId: entry.id });
    expect(own.id).not.toBe(common.id);

    ok(await hereOnly(entry.id, "Cake"));
    const cake = ok(await groupRoleService.add(u.owner.ctx, { groupId, name: "Cake" }))!;
    expect(cake).toMatchObject({ id: groupRoleId(groupId, "Cake"), entryId: null });
    // A device offline from no rename: the here-only name derives no catalog role.
    expect(await groupRoleService.renamedOnto(u.owner.ctx, groupId, groupRoleId(groupId, "Pie"))).toBeNull();
    ok(await hereOnly(entry.id, "Pie"));
    expect(await groupRoleService.renamedOnto(u.owner.ctx, groupId, groupRoleId(groupId, "Pie"))).toBeNull();
  });

  it("is refused on a note, a dose, a deleted entry, a missing one and another group's", async () => {
    const { groupId, other, recipient, u } = w;
    const note = ok(
      await timelineEntryService.create(u.caretaker.ctx, { groupId, kind: "note", title: "Walk", ...at }),
    )!;
    const dose = randomUUID();
    const by = u.caretaker.user.id;
    await getDb()
      .insert(timelineEntrySchema)
      .values({
        id: dose,
        groupId,
        recipientId: recipient.id,
        kind: "dose",
        ...at,
        details: { medicationId: randomUUID(), status: "given" } as never,
        createdBy: by,
        updatedBy: by,
      });
    const gone = await entryIn(w);
    ok(await timelineEntryService.remove(u.caretaker.ctx, gone.id));
    const theirs = await entryIn(other);
    ok(
      await careGroupMemberService.create(system, {
        groupId: other.groupId,
        userId: u.caretaker.user.id,
        role: "caretaker",
      }),
    );
    for (const [entryId, code] of [
      [note.id, "groupRoleService:wrongEntry"],
      [dose, "groupRoleService:wrongEntry"],
      [gone.id, "groupRoleService:entryNotFound"],
      [randomUUID(), "groupRoleService:entryNotFound"],
      [theirs.id, "groupRoleService:wrongEntry"],
    ] as const) {
      expect(codeOf(await hereOnly(entryId, "Usher")), entryId).toBe(code);
      expect(await rowsOn(entryId)).toEqual([]);
    }
  });

  it("is read for its own entry only, and never renamed or hidden", async () => {
    const { groupId, u } = w;
    const [a, b] = [await entryIn(w), await entryIn(w)];
    const { id } = ok(await hereOnly(a.id, "Greeter here"))!;
    expect(ok(await groupRoleService.getInGroup(id, groupId, u.viewer.ctx, { entryId: a.id }))).toMatchObject(
      {
        id,
      },
    );
    expect(await groupRoleService.getInGroup(id, groupId, u.viewer.ctx, { entryId: b.id })).toBeNull();
    expect(await groupRoleService.getInGroup(id, groupId, u.viewer.ctx)).toBeNull();
    expect(codeOf(await groupRoleService.rename(u.owner.ctx, { id, groupId, name: "Host" }))).toBe(
      "groupRoleService:notFound",
    );
    expect(codeOf(await groupRoleService.setHidden(u.owner.ctx, { id, groupId, hidden: true }))).toBe(
      "groupRoleService:notFound",
    );
    expect(await rowById(id)).toMatchObject({ name: "Greeter here", hidden: false });
  });

  it("goes with its entry's hard delete", async () => {
    const entry = await entryIn(w);
    ok(await hereOnly(entry.id, "Usher"));
    await getDb().delete(timelineEntrySchema).where(eq(timelineEntrySchema.id, entry.id));
    expect(await rowsOn(entry.id)).toEqual([]);
  });

  it("is blanked by its entry's delete, and put back by the deleter only, after the restore", async () => {
    const { groupId, u } = w;
    const ctx = u.caretaker.ctx;
    const entry = await entryIn(w);
    const { id } = ok(await hereOnly(entry.id, "Cake"))!;
    const common = ok(await groupRoleService.add(u.owner.ctx, { groupId, name: "Blank common" }))!;
    await getDb().update(groupRoleSchema).set({ name: "" }).where(eq(groupRoleSchema.id, common.id));
    ok(await timelineEntryService.remove(ctx, entry.id));
    expect(await rowById(id)).toMatchObject({ name: "" });

    // The entry still deleted.
    expect(ok(await groupRoleService.restoreName(ctx, id, "Cake"))).toBeNull();
    expect(
      ok(await timelineEntryService.restoreOwn(ctx, entry.id, { title: "Clinic visit" })),
    ).not.toBeNull();
    for (const [what, who, rowId, name] of [
      ["a blank name", ctx, id, "  "],
      ["another member", u.owner.ctx, id, "Cake"],
      ["a common row", ctx, common.id, "Blank common"],
      ["a name that doesn't derive the id", ctx, id, "Pie"],
    ] as const)
      expect(ok(await groupRoleService.restoreName(who, rowId, name)), what).toBeNull();
    expect(await rowById(id)).toMatchObject({ name: "" });
    expect(await rowById(common.id)).toMatchObject({ name: "" });

    expect(ok(await groupRoleService.restoreName(ctx, id, "Cake"))).toEqual({ id });
    expect(await rowById(id)).toMatchObject({ name: "Cake", entryId: entry.id });
  });
});
