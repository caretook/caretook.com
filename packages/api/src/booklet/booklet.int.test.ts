import { describe, expect, it } from "vitest";
import { createWorld, ok } from "../../../data/test/fixtures";
import { careGroupMemberService, careGroupService, sheetChoiceModel } from "@caretook/data";
import { clientFor, codeOf } from "../testing";

// What the group's printed Timeline sheet shows, over the API. All data is fictional.

const CHOICE = {
  pain: false,
  symptoms: ["4b7d2e90-6c1a-4e8f-9b35-1d0a7c3fe001"],
  vitals: ["bloodGlucose" as const, "weight" as const],
};
const OTHER = { pain: true, symptoms: [], vitals: [] };

const setup = async () => {
  const world = await createWorld({
    members: ["admin", "caretaker", "viewer", "easy_helper"],
    extras: ["outsider"],
  });
  const groupId = world.group.id;
  type Who = keyof typeof world.u;
  const api = (who: Who) =>
    clientFor({
      ...world.u[who].ctx.authUser,
      groupRoles: who === "outsider" ? {} : { [groupId]: who as "owner" },
    }).booklet;
  const save = (who: Who, choice: typeof CHOICE | typeof OTHER | null) =>
    api(who).saveSheetChoice({ groupId, choice });
  const read = (who: Who) => api(who).sheetChoice({ groupId });
  const rows = async (who: Who = "viewer") =>
    ok(
      await sheetChoiceModel.list({
        ...world.u[who].ctx,
        filter: { groupId: { type: "eq", value: groupId } },
      }),
    ).data;
  return { ...world, groupId, save, read, rows };
};

describe("booklet.saveSheetChoice", () => {
  it.each(["owner", "admin"] as const)(
    "lets an %s save one, change it and go back to the standard, for everyone to read",
    async (who) => {
      const { groupId, save, rows } = await setup();
      expect(await save(who, CHOICE)).toEqual({ groupId, choice: CHOICE });
      expect((await rows()).map(({ choice }) => choice)).toEqual([CHOICE]);
      await save(who, OTHER);
      expect((await rows("easy_helper")).map(({ choice }) => choice)).toEqual([OTHER]);
      expect(await rows("outsider")).toEqual([]);
      expect(await save(who, null)).toEqual({ groupId, choice: null });
      expect(await rows()).toEqual([]);
      // Nothing to go back from is no error.
      expect(await save(who, null)).toEqual({ groupId, choice: null });
    },
  );

  it("refuses the other members and an outsider, and changes nothing", async () => {
    const { save, rows } = await setup();
    await save("owner", CHOICE);
    for (const who of ["caretaker", "viewer", "easy_helper"] as const)
      expect(await codeOf(save(who, null))).toBe("FORBIDDEN");
    expect(await codeOf(save("outsider", null))).toBe("NOT_FOUND");
    expect((await rows()).map(({ choice }) => choice)).toEqual([CHOICE]);
  });

  it("is read back by those who may save it, and by nobody else", async () => {
    const { groupId, save, read } = await setup();
    expect(await read("owner")).toEqual({ groupId, choice: null });
    await save("admin", CHOICE);
    expect(await read("owner")).toEqual({ groupId, choice: CHOICE });
    for (const who of ["caretaker", "viewer", "easy_helper"] as const)
      expect(await codeOf(read(who))).toBe("FORBIDDEN");
    expect(await codeOf(read("outsider"))).toBe("NOT_FOUND");
  });

  it("keeps one row when two managers first save at once", async () => {
    const { save, rows } = await setup();
    await Promise.all([save("owner", CHOICE), save("admin", OTHER)]);
    expect(await rows()).toHaveLength(1);
  });

  it("stays when whoever chose leaves, and goes with the group", async () => {
    const { u, group, save, rows } = await setup();
    await save("admin", CHOICE);
    const member = ok(
      await careGroupMemberService.get(u.admin.ctx, {
        filter: { groupId: { type: "eq", value: group.id }, userId: { type: "eq", value: u.admin.user.id } },
      }),
    );
    ok(await careGroupMemberService.remove(u.admin.ctx, member!.id));
    expect(await rows()).toHaveLength(1);
    ok(await careGroupService.remove(u.owner.ctx, { groupId: group.id, confirmName: group.name }));
    expect(await rows("owner")).toEqual([]);
  });
});
