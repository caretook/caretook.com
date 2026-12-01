import { getDb, groupRoleId } from "@caretook/data";
import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { createWorld } from "../../data/test/fixtures";
import { clientFor, deleteOp, outcomes, patchOp, putOp, sqliteTime } from "./testing";

// sync.upload for a group's own roles (group_role): a writer adds one, once,
// and no one changes or removes one. Who may is groupRoleService's
// (services/groupRole.int.test.ts). Every name is made up.

const TABLE = "group_role";
const READ_ONLY = "sync:readOnlyTable";

const setup = async () => createWorld({ members: ["caretaker", "viewer"] });
let w: Awaited<ReturnType<typeof setup>>;
beforeAll(async () => {
  w = await setup();
});

const api = (who: "owner" | "caretaker" | "viewer") => clientFor(w.u[who].ctx.authUser);
const put = (name: string, id = groupRoleId(w.groupId, name)) =>
  putOp(TABLE, id, { group_id: w.groupId, name, created_at: sqliteTime(), updated_at: sqliteTime() });
const named = async (name: string) =>
  (
    await getDb().$client.query<{ id: string; name: string; created_by: string }>(
      "SELECT id, name, created_by FROM group_role WHERE id = $1",
      [groupRoleId(w.groupId, name)],
    )
  ).rows;

describe("sync.upload: group_role", () => {
  it("a PUT adds the role as the uploader; a replay, and another member's spelling, leave it", async () => {
    expect(await outcomes(api("caretaker"), [put("Night sitter"), put("Night sitter")])).toEqual([
      "applied",
      "applied",
    ]);
    expect(await outcomes(api("owner"), [put("  NIGHT   Sitter ")])).toEqual(["applied"]);
    expect(await named("Night sitter")).toEqual([
      { id: groupRoleId(w.groupId, "Night sitter"), name: "Night sitter", created_by: w.u.caretaker.user.id },
    ]);
  });

  it("refuses a viewer, an id that isn't the name's, and a name that's blank or not text", async () => {
    expect(await outcomes(api("viewer"), [put("Greeter")])).toEqual(["permissions:unauthorized"]);
    expect(
      await outcomes(api("caretaker"), [
        put("Greeter", randomUUID()),
        put("  "),
        putOp(TABLE, groupRoleId(w.groupId, "Greeter"), { group_id: w.groupId }),
      ]),
    ).toEqual(["groupRoleService:invalid", "groupRoleService:invalid", "groupRoleService:invalid"]);
    expect(await named("Greeter")).toEqual([]);
  });

  it("refuses a PATCH and a DELETE, the owner's too", async () => {
    const id = groupRoleId(w.groupId, "Cook");
    expect(await outcomes(api("owner"), [put("Cook")])).toEqual(["applied"]);
    const ops = [patchOp(TABLE, id, { name: "Chef" }), deleteOp(TABLE, id)];
    expect(await outcomes(api("owner"), ops)).toEqual([READ_ONLY, READ_ONLY]);
    expect(await named("Cook")).toMatchObject([{ id, name: "Cook" }]);
  });
});
