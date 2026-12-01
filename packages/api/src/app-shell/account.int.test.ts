import { careGroupMemberService, careGroupService, userService } from "@caretook/data";
import { describe, expect, it } from "vitest";
import { createGroup, createUser, createWorld, ok, system } from "../../../data/test/fixtures";
import { clientFor, codesOf, rejection } from "../testing";

type Person = Awaited<ReturnType<typeof createUser>>;

const apiOf = (who: Person) => clientFor(who.ctx.authUser);
const deletes = (who: Person, confirmEmail = who.user.email) => apiOf(who).account.delete({ confirmEmail });
/** Whether the account is still there, read as the system. */
const exists = async ({ user }: Person) => !!ok(await userService.getById(system, user.id));
const groupExists = async (id: string) => !!ok(await careGroupService.getById(system, id));
const membership = async (groupId: string, { user }: Person) =>
  ok(
    await careGroupMemberService.get(system, {
      filter: { groupId: { type: "eq", value: groupId }, userId: { type: "eq", value: user.id } },
    }),
  );

describe("account.deleteBlockers", () => {
  it("names only the shared groups the caller is the only owner of", async () => {
    const { u, groupId, recipient } = await createWorld({
      members: ["admin", "viewer"],
      extras: ["outsider"],
    });
    const { owner, admin, viewer, outsider } = u;
    await createGroup(owner);
    const coOwned = await createGroup(owner, [{ user: outsider.user, role: "owner" }]);

    expect(await apiOf(owner).account.deleteBlockers()).toEqual([
      { id: groupId, name: recipient.displayName },
    ]);
    for (const who of [admin, viewer, outsider])
      expect(await apiOf(who).account.deleteBlockers()).toEqual([]);
    expect(await membership(coOwned.group.id, outsider)).toMatchObject({ role: "owner" });
  });

  it("is empty for someone in no group", async () => {
    const me = await createUser("blockers-none");
    expect(await apiOf(me).account.deleteBlockers()).toEqual([]);
  });

  it("refuses a signed-out caller", async () => {
    expect((await rejection(clientFor(null).account.deleteBlockers())).code).toBe("UNAUTHORIZED");
  });
});

describe("account.delete", () => {
  it("refuses any email but the caller's own", async () => {
    const me = await createUser("delete-wrong");
    const other = await createUser("delete-wrong-other");
    for (const email of ["", "someone-else@example.com", other.user.email])
      expect(await codesOf(deletes(me, email))).toBe("BAD_REQUEST:accountDeletionService:wrongEmail");
    expect((await rejection(deletes(me, "a".repeat(321)))).code).toBe("BAD_REQUEST");
    expect(await exists(me)).toBe(true);
    expect(await exists(other)).toBe(true);
  });

  it("refuses a signed-out caller", async () => {
    const other = await createUser("delete-signed-out");
    const call = clientFor(null).account.delete({ confirmEmail: other.user.email });
    expect((await rejection(call)).code).toBe("UNAUTHORIZED");
    expect(await exists(other)).toBe(true);
  });

  it("refuses the last owner of a shared group, until there's another owner", async () => {
    const { u, groupId } = await createWorld({ members: ["viewer"], extras: ["outsider"] });
    const solo = await createGroup(u.owner);
    expect(await codesOf(deletes(u.owner))).toBe("CONFLICT:accountDeletionService:lastOwner");
    expect(await exists(u.owner)).toBe(true);
    expect(await membership(groupId, u.owner)).toMatchObject({ role: "owner" });
    expect(await groupExists(solo.group.id)).toBe(true);

    ok(
      await careGroupMemberService.create(system, {
        groupId,
        userId: u.outsider.user.id,
        role: "owner",
      }),
    );
    expect(await apiOf(u.owner).account.deleteBlockers()).toEqual([]);
    expect(await deletes(u.owner)).toEqual({ userId: u.owner.user.id });
    expect(await exists(u.owner)).toBe(false);
    expect(await groupExists(groupId)).toBe(true);
    expect(await groupExists(solo.group.id)).toBe(false);
  });

  it("refuses a staff account", async () => {
    const staff = await createUser("delete-staff", "admin");
    expect(await codesOf(deletes(staff))).toBe("FORBIDDEN:accountDeletionService:staffAccount");
    expect(await exists(staff)).toBe(true);
  });

  it("deletes a member's account, leaving the group and everyone else in it", async () => {
    const { u, groupId } = await createWorld({ members: ["caretaker", "viewer"] });
    expect(await deletes(u.caretaker, ` ${u.caretaker.user.email.toUpperCase()} `)).toEqual({
      userId: u.caretaker.user.id,
    });
    expect(await exists(u.caretaker)).toBe(false);
    expect(await membership(groupId, u.caretaker)).toBeFalsy();
    expect(await groupExists(groupId)).toBe(true);
    for (const who of [u.owner, u.viewer]) {
      expect(await exists(who)).toBe(true);
      expect(await membership(groupId, who)).toBeTruthy();
    }
  });
});
