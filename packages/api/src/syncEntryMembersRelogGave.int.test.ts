import type { EntryMemberRole } from "@caretook/data/schema";
import type { Api } from "./testing";

import {
  entryMemberService,
  getDb,
  medicationService,
  providerService,
  timelineEntryService,
} from "@caretook/data";
import { peopleOf } from "@caretook/data/domain";
import { entryContactId, entryMemberId } from "@caretook/data/schema";
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { createWorld, ok } from "../../data/test/fixtures";
import { clientFor, deleteOp, outcomes, patchOp, putOp, sqliteTime } from "./testing";

// sync.upload for who gave a dose that was deleted and then logged again for
// the same slot (so with the same id), by anyone but the member who deleted
// it: the member recorded as having given the deleted one is dropped, so it
// reads as given by whoever logged it again, unless they name someone. Members
// in its other roles stay. The viewer stands for the one who gave the first
// dose (Mark, a made-up name); the caretaker logs and names.

const TABLE = "timeline_entry_member";

const setup = async () => {
  const world = await createWorld({ members: ["caretaker", "admin", "viewer", "easy_helper"] });
  const { u, group, recipient } = world;
  const medication = ok(
    await medicationService.create(u.owner.ctx, {
      groupId: group.id,
      name: "Lisinopril",
      schedule: { type: "asNeeded" },
    } as never),
  )!;
  const id = randomUUID();
  const mark = u.viewer.user.id;
  const details = { medicationId: medication.id, status: "given" as const, amount: "1 tablet" };
  const put = (minutesAgo: number, { write, ...data }: Record<string, unknown> & { write?: number } = {}) =>
    putOp(
      "timeline_entry",
      id,
      {
        group_id: group.id,
        recipient_id: recipient.id,
        kind: "dose",
        occurred_at: sqliteTime(-minutesAgo * 60_000),
        time_zone: "America/Los_Angeles",
        details: JSON.stringify(details),
        deleted_at: null,
        ...data,
      },
      write,
    );
  const applies = async (api: Api, ops: Parameters<typeof outcomes>[1]) =>
    expect(await outcomes(api, ops)).toEqual(ops.map(() => "applied"));
  const linkId = (userId: string, role: EntryMemberRole = "gave") => entryMemberId(id, role, userId);
  /** A device's link of a member: its row has the derived id. */
  const name = (userId: string, role: EntryMemberRole = "gave", write?: number) =>
    putOp(
      TABLE,
      linkId(userId, role),
      { group_id: group.id, entry_id: id, role, user_id: userId, name: null },
      write,
    );
  const rows = async () =>
    ok(await entryMemberService.listForEntry(u.owner.ctx, id))
      .data.map(({ role, userId, name }) => ({ role, userId, name }))
      .sort((a, b) => a.role.localeCompare(b.role));
  /** Who the dose reads as given by. */
  const gave = async () => {
    const entry = ok(await timelineEntryService.getById(u.owner.ctx, id))!;
    const links = ok(await entryMemberService.listForEntry(u.owner.ctx, id)).data.map((row) => ({
      ...row,
      contact: null,
    }));
    return peopleOf(entry, links)
      .find(({ role }) => role === "gave")!
      .people.map((person) => (person.type === "member" ? person.userId : person.type));
  };
  /** The entry, and its people, as stored (the xmin changes with any write). */
  const stored = async () => {
    const db = getDb().$client;
    const entry = await db.query("SELECT xmin::text, * FROM timeline_entry WHERE id = $1", [id]);
    const members = await db.query(
      "SELECT xmin::text, * FROM timeline_entry_member WHERE entry_id = $1 ORDER BY id",
      [id],
    );
    return { entry: entry.rows, members: members.rows };
  };
  const deletes = (write?: number) =>
    patchOp("timeline_entry", id, { deleted_at: sqliteTime(), updated_at: sqliteTime() }, write);
  const undoes = () =>
    patchOp("timeline_entry", id, {
      deleted_at: null,
      details: JSON.stringify(details),
      updated_at: sqliteTime(),
    });
  const caretaker = clientFor(u.caretaker.ctx.authUser);
  const owner = clientFor(u.owner.ctx.authUser);
  const firstLog = put(30);
  const namesMark = name(mark);
  // The caretaker's dose, given by Mark.
  await applies(caretaker, [firstLog, namesMark]);
  expect(await gave()).toEqual([mark]);
  return {
    ...world,
    id,
    mark,
    put,
    applies,
    linkId,
    name,
    rows,
    gave,
    stored,
    deletes,
    undoes,
    firstLog,
    namesMark,
    caretaker,
    owner,
    admin: clientFor(u.admin.ctx.authUser),
    viewer: clientFor(u.viewer.ctx.authUser),
    easyHelper: clientFor(u.easy_helper.ctx.authUser),
    adminId: u.admin.user.id,
    caretakerId: u.caretaker.user.id,
  };
};

const member = (role: EntryMemberRole, userId: string) => ({ role, userId, name: null });

describe("sync.upload: who gave a deleted dose that is logged again", () => {
  it("drops the member who gave it: another member's upload reads as given by them", async () => {
    const w = await setup();
    await w.applies(w.caretaker, [w.deletes()]);
    expect(await w.rows()).toEqual([member("gave", w.mark)]);

    await w.applies(w.admin, [w.put(5)]);
    expect(await w.rows()).toEqual([]);
    expect(await w.gave()).toEqual([w.adminId]);
  });

  it("drops a saved person's Gave as it does a member's, and keeps them assisting", async () => {
    const w = await setup();
    const { id: contactId } = ok(
      await providerService.create(w.u.caretaker.ctx, {
        groupId: w.group.id,
        name: "Dee Marsh",
        type: "neighbor",
      }),
    )!;
    const put = (role: EntryMemberRole) =>
      putOp(TABLE, entryContactId(w.id, role, contactId), {
        group_id: w.group.id,
        entry_id: w.id,
        role,
        contact_id: contactId,
      });
    await w.applies(w.caretaker, [
      deleteOp(TABLE, w.linkId(w.mark)),
      put("gave"),
      put("assisted"),
      w.deletes(),
    ]);
    await w.applies(w.admin, [w.put(5)]);
    expect((await w.rows()).map(({ role }) => role)).toEqual(["assisted"]);
    expect(await w.gave()).toEqual([w.adminId]);
  });

  it("so does the first logger's, at a new time, after another member's delete", async () => {
    const w = await setup();
    await w.applies(w.admin, [w.deletes()]);
    await w.applies(w.caretaker, [w.put(5)]);
    expect(await w.rows()).toEqual([]);
    expect(await w.gave()).toEqual([w.caretakerId]);
  });

  it("and an Easy helper's, who may log a dose but not change its people", async () => {
    const w = await setup();
    await w.applies(w.caretaker, [w.deletes()]);
    await w.applies(w.easyHelper, [w.put(5)]);
    expect(await w.gave()).toEqual([w.u.easy_helper.user.id]);
  });

  it("drops one who has left the group since", async () => {
    const w = await setup();
    await getDb().$client.query("DELETE FROM care_group_member WHERE group_id = $1 AND user_id = $2", [
      w.group.id,
      w.mark,
    ]);
    await w.applies(w.caretaker, [w.deletes()]);
    await w.applies(w.admin, [w.put(5)]);
    expect(await w.rows()).toEqual([]);
  });

  it("keeps members assisting or present; typed names in those roles still go", async () => {
    const w = await setup();
    const kept = [member("assisted", w.mark), member("with", w.adminId)];
    await w.applies(w.caretaker, [
      ...kept.map(({ role, userId }) => w.name(userId, role)),
      putOp(TABLE, randomUUID(), {
        group_id: w.group.id,
        entry_id: w.id,
        role: "with",
        user_id: null,
        name: "Judy Lark",
      }),
    ]);
    await w.applies(w.caretaker, [w.deletes()]);
    expect(await w.rows()).toHaveLength(4);
    await w.applies(w.admin, [w.put(5)]);
    expect(await w.rows()).toEqual(kept);
    expect(await w.gave()).toEqual([w.adminId]);
  });

  it("leaves another dose's, deleted or live", async () => {
    const w = await setup();
    const others = [randomUUID(), randomUUID()];
    for (const other of others) {
      await w.applies(w.caretaker, [
        { ...w.put(40), id: other },
        putOp(TABLE, entryMemberId(other, "gave", w.mark), {
          group_id: w.group.id,
          entry_id: other,
          role: "gave",
          user_id: w.mark,
          name: null,
        }),
      ]);
    }
    await w.applies(w.caretaker, [{ ...w.deletes(), id: others[0]! }, w.deletes()]);
    await w.applies(w.admin, [w.put(5)]);
    for (const other of others)
      expect(ok(await entryMemberService.listForEntry(w.u.owner.ctx, other)).data).toMatchObject([
        { role: "gave", userId: w.mark },
      ]);
  });
});

describe("sync.upload: naming someone on the dose logged again", () => {
  it.each([
    ["in the upload's own write", [20, 20]],
    ["in a later write of the same batch", [20, 21]],
  ])("Mark, named %s, gave it", async (_, [logged, named]) => {
    const w = await setup();
    await w.applies(w.caretaker, [w.deletes()]);
    await w.applies(w.admin, [w.put(5, { write: logged }), w.name(w.mark, "gave", named)]);
    expect(await w.gave()).toEqual([w.mark]);
    const { members } = await w.stored();
    expect(members).toMatchObject([{ id: w.linkId(w.mark), user_id: w.mark, created_by: w.adminId }]);
  });

  it("Mark, named once it has synced, gave it, and a replay of both uploads changes nothing", async () => {
    const w = await setup();
    const upload = w.put(5);
    await w.applies(w.caretaker, [w.deletes()]);
    await w.applies(w.admin, [upload]);
    await w.applies(w.admin, [w.name(w.mark)]);
    expect(await w.gave()).toEqual([w.mark]);
    const before = await w.stored();
    await w.applies(w.admin, [upload, w.name(w.mark)]);
    expect(await w.stored()).toEqual(before);
  });

  it("someone else, named instead, is the only one who gave it", async () => {
    const w = await setup();
    await w.applies(w.caretaker, [w.deletes()]);
    await w.applies(w.admin, [w.put(5, { write: 20 }), w.name(w.u.owner.user.id, "gave", 20)]);
    expect(await w.gave()).toEqual([w.u.owner.user.id]);
  });
});

describe("sync.upload: an upload that logs no deleted dose again keeps who gave it", () => {
  it("the deleter's own, its replay, the first log's replay, and one refused", async () => {
    const w = await setup();
    await w.applies(w.admin, [w.deletes()]);
    const deleted = await w.stored();
    expect(deleted.members).toHaveLength(1);
    // A viewer's is a replay to the server; one from the future is refused.
    await outcomes(w.viewer, [w.put(5)]);
    expect(await outcomes(w.owner, [w.put(-24 * 60)])).not.toContain("applied");
    // The deleter's, twice, and the first logger's, sent again.
    const own = w.put(5);
    await w.applies(w.admin, [own]);
    await w.applies(w.admin, [own]);
    await w.applies(w.caretaker, [w.firstLog]);
    expect(await w.stored()).toEqual(deleted);
  });

  it("one whose write is refused for another op", async () => {
    const w = await setup();
    await w.applies(w.caretaker, [w.deletes()]);
    const deleted = await w.stored();
    const results = await outcomes(w.admin, [
      w.put(5, { write: 20 }),
      w.name(randomUUID(), "gave", 20), // not a member
    ]);
    expect(results).not.toContain("applied");
    expect(await w.stored()).toEqual(deleted);
  });

  it("another member's duplicate onto the live dose, and its retry once it is deleted", async () => {
    const w = await setup();
    const duplicate = w.put(5);
    const live = await w.stored();
    await w.applies(w.admin, [duplicate]);
    expect(await w.stored()).toEqual(live);
    await w.applies(w.caretaker, [w.deletes()]);
    const deleted = await w.stored();
    await w.applies(w.admin, [duplicate]);
    expect(await w.stored()).toEqual(deleted);
  });

  it("an Undo that comes first; one that comes after changes nothing", async () => {
    const w = await setup();
    await w.applies(w.caretaker, [w.deletes(), w.undoes()]);
    expect(await w.gave()).toEqual([w.mark]);

    await w.applies(w.caretaker, [w.deletes()]);
    await w.applies(w.admin, [w.put(5)]);
    const before = await w.stored();
    await w.applies(w.caretaker, [w.undoes()]);
    expect(await w.stored()).toEqual(before);
    expect(await w.gave()).toEqual([w.adminId]);
  });

  it("a replay of the upload, after the dose it made was given to Mark, live or deleted again", async () => {
    const w = await setup();
    const upload = w.put(5);
    await w.applies(w.caretaker, [w.deletes()]);
    await w.applies(w.admin, [upload, w.name(w.mark)]);
    const live = await w.stored();
    await w.applies(w.admin, [upload]);
    expect(await w.stored()).toEqual(live);
    await w.applies(w.caretaker, [w.deletes()]);
    const deleted = await w.stored();
    await w.applies(w.admin, [upload]);
    expect(await w.stored()).toEqual(deleted);
  });
});

describe("sync.upload: a late op for the row that was dropped", () => {
  it("its DELETE changes nothing, but takes off Mark named again: one row, one id", async () => {
    const w = await setup();
    await w.applies(w.caretaker, [w.deletes()]);
    await w.applies(w.admin, [w.put(5)]);
    const before = await w.stored();
    await w.applies(w.owner, [deleteOp(TABLE, w.linkId(w.mark))]);
    expect(await w.stored()).toEqual(before);

    await w.applies(w.admin, [w.name(w.mark)]);
    await w.applies(w.owner, [deleteOp(TABLE, w.linkId(w.mark))]);
    expect(await w.gave()).toEqual([w.adminId]);
  });

  it("the replay of the PUT that named Mark is refused while the dose is deleted", async () => {
    const w = await setup();
    await w.applies(w.caretaker, [w.deletes()]);
    const deleted = await w.stored();
    expect(await outcomes(w.caretaker, [w.namesMark])).toEqual(["entryMemberService:entryNotFound"]);
    expect(await w.stored()).toEqual(deleted);
  });
});
