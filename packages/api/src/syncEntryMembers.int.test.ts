import { careGroupMemberService, entryMemberId, getDb, timelineEntryService } from "@caretook/data";
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { createWorld, ok } from "../../data/test/fixtures";
import { clientFor, deleteOp, outcomes, patchOp, putOp, sqliteTime } from "./testing";

// sync.upload for the people on an entry: a device's timeline_entry_member
// PUT links a member or a typed name and DELETE unlinks; a replay is one row,
// even once its member left; a PATCH (but of `name`, which an Undo's rules
// decide: syncEntryMembersUndo.int.test.ts), none or two people, and a reader's
// writes are refused. Each test makes its own users and group.

const TABLE = "timeline_entry_member";

const setup = async () => {
  const world = await createWorld({ members: ["caretaker", "viewer", "easy_helper"], extras: ["outsider"] });
  const { u, group } = world;
  const entry = ok(
    await timelineEntryService.create(u.caretaker.ctx, {
      groupId: group.id,
      kind: "event",
      title: "Clinic visit",
      occurredAt: new Date(Date.now() - 3_600_000).toISOString(),
      timeZone: "America/Los_Angeles",
    }),
  )!;
  const put = (role: string, person: { user_id?: string; name?: string }, id?: string) => {
    const now = sqliteTime();
    const derived = person.user_id ? entryMemberId(entry.id, role as "going", person.user_id) : randomUUID();
    return putOp(TABLE, id ?? derived, {
      group_id: group.id,
      entry_id: entry.id,
      role,
      user_id: null,
      name: null,
      ...person,
      created_at: now,
      updated_at: now,
    });
  };
  const rows = async () =>
    (
      await getDb().$client.query<{ id: string; role: string; user_id: string | null; name: string | null }>(
        `SELECT id, role, user_id, name FROM timeline_entry_member WHERE entry_id = $1 ORDER BY role`,
        [entry.id],
      )
    ).rows;
  return {
    ...world,
    put,
    rows,
    caretaker: clientFor(u.caretaker.ctx.authUser),
    viewer: clientFor(u.viewer.ctx.authUser),
    easyHelper: clientFor(u.easy_helper.ctx.authUser),
    outsider: clientFor(u.outsider.ctx.authUser),
  };
};

describe("sync.upload: timeline_entry_member", () => {
  it("PUT links a member and a name, a repeat is one row, and DELETE unlinks", async () => {
    const { u, put, rows, caretaker } = await setup();
    const going = put("going", { user_id: u.viewer.user.id });
    const driver = put("driver", { name: "Judy Lark" });
    expect(await outcomes(caretaker, [going, driver, going, driver])).toEqual(Array(4).fill("applied"));
    expect(await rows()).toEqual([
      { id: driver.id, role: "driver", user_id: null, name: "Judy Lark" },
      { id: going.id, role: "going", user_id: u.viewer.user.id, name: null },
    ]);
    const removals = [going, driver, going].map(({ id }) => deleteOp(TABLE, id));
    expect(await outcomes(caretaker, removals)).toEqual(Array(3).fill("applied"));
    expect(await rows()).toEqual([]);
  });

  it("refuses a PATCH of any column but the name", async () => {
    const { put, rows, caretaker } = await setup();
    const driver = put("driver", { name: "Judy Lark" });
    expect(await outcomes(caretaker, [driver])).toEqual(["applied"]);
    for (const data of [
      {},
      { updated_at: sqliteTime() },
      { role: "with" },
      { name: "Mark Lark", role: "with" },
      { name: "Mark Lark", user_id: randomUUID() },
      { name: "Mark Lark", entry_id: randomUUID() },
      { name: "Mark Lark", group_id: randomUUID() },
      { name: "Mark Lark", created_by: randomUUID() },
    ])
      expect(await outcomes(caretaker, [patchOp(TABLE, driver.id, data)]), JSON.stringify(data)).toEqual([
        "sync:readOnlyTable",
      ]);
    expect(await rows()).toMatchObject([{ role: "driver", name: "Judy Lark" }]);
  });

  it("refuses a new PUT, and a DELETE, from a viewer, an easy helper and an outsider", async () => {
    const { u, put, rows, caretaker, viewer, easyHelper, outsider } = await setup();
    const there = put("with", { name: "Judy Lark" });
    expect(await outcomes(caretaker, [there])).toEqual(["applied"]);
    for (const api of [viewer, easyHelper, outsider])
      expect(
        await outcomes(api, [
          put("going", { user_id: u.owner.user.id }),
          put("driver", { name: "Mark Lark" }),
          deleteOp(TABLE, there.id),
        ]),
      ).toEqual(Array(3).fill("permissions:unauthorized"));
    expect(await rows()).toMatchObject([{ id: there.id }]);
  });

  it("applies the replay of a member who left; a new row naming them is refused", async () => {
    const { u, put, rows, caretaker, membershipOf } = await setup();
    const going = put("going", { user_id: u.viewer.user.id });
    expect(await outcomes(caretaker, [going])).toEqual(["applied"]);
    ok(await careGroupMemberService.remove(u.owner.ctx, (await membershipOf(u.viewer)).id));
    expect(await outcomes(caretaker, [going, put("driver", { user_id: u.viewer.user.id })])).toEqual([
      "applied",
      "entryMemberService:notMember",
    ]);
    expect(await rows()).toMatchObject([{ id: going.id, user_id: u.viewer.user.id }]);
  });

  it("refuses none or two people, an underived id, an unknown role and one that doesn't fit", async () => {
    const { u, put, rows, caretaker } = await setup();
    const user_id = u.owner.user.id;
    expect(
      await outcomes(caretaker, [
        put("going", {}),
        put("going", { user_id, name: "Judy Lark" }),
        put("going", { user_id }, randomUUID()),
        put("chef", { name: "Judy Lark" }),
        put("gave", { name: "Judy Lark" }),
      ]),
    ).toEqual([...Array<string>(4).fill("entryMemberService:invalid"), "entryMemberService:wrongRole"]);
    expect(await rows()).toEqual([]);
  });
});
