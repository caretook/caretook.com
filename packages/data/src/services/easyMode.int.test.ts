import { describe, expect, it } from "vitest";
import { createGroup, createUser, ok } from "../../test/fixtures";
import { isError } from "../errors";
import { careGroupService } from ".";

// Easy mode's server rules: the group's tiles follow the group's update rule.

const codeOf = (res: unknown) => (isError(res) ? res.code : "ok");

const setup = async () => {
  const u = {
    owner: await createUser("owner"),
    owner2: await createUser("owner2"),
    admin: await createUser("admin"),
    caretaker: await createUser("caretaker"),
    viewer: await createUser("viewer"),
    outsider: await createUser("outsider"),
  };
  const { group } = await createGroup(u.owner, [
    { user: u.owner2.user, role: "owner" },
    { user: u.admin.user, role: "admin" },
    { user: u.caretaker.user, role: "caretaker" },
    { user: u.viewer.user, role: "viewer" },
  ]);
  return { u, groupId: group.id };
};

describe("careGroup easyTiles", () => {
  const filter = (groupId: string) => ({ filter: { id: { type: "eq" as const, value: groupId } } });

  it("is null (learned) until owners or admins choose, and caretakers can't", async () => {
    const { u, groupId } = await setup();
    expect(ok(await careGroupService.getById(u.viewer.ctx, groupId))?.easyTiles).toBeNull();

    const tiles = {
      mode: "custom" as const,
      tiles: [
        { kind: "vital" as const, vitalType: "bloodGlucose" as const },
        { kind: "symptom" as const },
        { kind: "dose" as const },
        { kind: "note" as const },
      ],
    };
    ok(await careGroupService.update(u.admin.ctx, { ...filter(groupId), data: { easyTiles: tiles } }));
    expect(ok(await careGroupService.getById(u.viewer.ctx, groupId))?.easyTiles).toEqual(tiles);

    expect(
      codeOf(
        await careGroupService.update(u.caretaker.ctx, {
          ...filter(groupId),
          data: { easyTiles: { mode: "fixed" } },
        }),
      ),
    ).toBe("baseModel:update:nothingUpdated");
  });
});
