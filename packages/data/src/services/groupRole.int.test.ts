import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { createWorld, ok, system } from "../../test/fixtures";
import { getDb } from "../db";
import { GROUP_ROLE_LIMITS, groupRoleId, groupRoleSchema } from "../db/schema";
import { isError } from "../errors";
import { careGroupMemberService, groupRoleService } from ".";

// Adding a group's own role: who may, one row per name, and the id a device
// gives; and reading one within its group. Every name is made up.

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
