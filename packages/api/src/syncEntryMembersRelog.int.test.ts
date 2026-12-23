import type { EntryMemberRole } from "@caretook/data/schema";
import type { Api } from "./testing";

import { entryMemberService, getDb, medicationService, timelineEntryService } from "@caretook/data";
import { entryMemberRestoreMetadata, peopleOf } from "@caretook/data/domain";
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { createWorld, ok } from "../../data/test/fixtures";
import { clientFor, outcomes, patchOp, putOp, sqliteTime } from "./testing";

// sync.upload for the people on a dose one member deleted and another then
// logged for the same slot (so with the same id): it is the uploader's dose,
// and the names its delete blanked are gone. Members on it stay. Names are
// made up.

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
  const details = { medicationId: medication.id, status: "given" as const, amount: "1 tablet" };
  const put = (minutesAgo: number, write?: number) =>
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
      },
      write,
    );
  const applies = async (api: Api, ops: Parameters<typeof outcomes>[1]) =>
    expect(await outcomes(api, ops)).toEqual(ops.map(() => "applied"));
  const link = async (role: EntryMemberRole, person: { name: string } | { userId: string }) =>
    ok(await entryMemberService.link(u.caretaker.ctx, { groupId: group.id, entryId: id, role, ...person }))!
      .id;
  const rows = async () => ok(await entryMemberService.listForEntry(u.owner.ctx, id)).data;
  const people = async () =>
    peopleOf(
      ok(await timelineEntryService.getById(u.owner.ctx, id))!,
      (await rows()).map((row) => ({ ...row, contact: null })),
    ).map(({ role, people }) => ({ role, people: people.map(({ linkIds: _, ...person }) => person) }));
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
  const now = sqliteTime;
  /** The caretaker's delete, as a device queues it: the entry, then each name blanked. */
  const deletes = (names: string[]) => [
    patchOp("timeline_entry", id, { deleted_at: now(), updated_at: now() }, 10),
    ...names.map((row) => patchOp(TABLE, row, { name: "" }, 10)),
  ];
  const undoes = (names: { id: string; name: string }[]) => [
    patchOp(
      "timeline_entry",
      id,
      { deleted_at: null, details: JSON.stringify(details), updated_at: now() },
      11,
    ),
    ...names.map((row) => patchOp(TABLE, row.id, { name: row.name }, 11)),
  ];
  const caretaker = clientFor(u.caretaker.ctx.authUser);
  await applies(caretaker, [put(30)]);
  return {
    ...world,
    id,
    put,
    applies,
    link,
    rows,
    people,
    stored,
    deletes,
    undoes,
    caretaker,
    admin: clientFor(u.admin.ctx.authUser),
    viewer: clientFor(u.viewer.ctx.authUser),
    easyHelper: clientFor(u.easy_helper.ctx.authUser),
  };
};

const gaveBy = (userId: string) => [{ role: "gave", people: [{ type: "member", userId }] }];

describe("sync.upload: a deleted dose another member logs again", () => {
  it("drops the names its delete blanked, and Gave reads the uploader", async () => {
    const w = await setup();
    const names = [await w.link("gave", { name: "Judy Lark" }), await w.link("with", { name: "Mark Lark" })];
    await w.applies(w.caretaker, w.deletes(names));
    expect((await w.rows()).map(({ name }) => name)).toEqual(["", ""]);

    await w.applies(w.admin, [w.put(5)]);
    expect(await w.rows()).toEqual([]);
    expect(await w.people()).toEqual(gaveBy(w.u.admin.user.id));
  });

  it("drops them for an Easy helper, who may log a dose but not change its people", async () => {
    const w = await setup();
    const names = [await w.link("gave", { name: "Judy Lark" })];
    await w.applies(w.caretaker, w.deletes(names));
    await w.applies(w.easyHelper, [w.put(5)]);
    expect(await w.rows()).toEqual([]);
    expect(await w.people()).toEqual(gaveBy(w.u.easy_helper.user.id));
  });

  it("keeps a member's row, a name on another dose, and the names the uploader then adds", async () => {
    const w = await setup();
    const other = ok(
      await timelineEntryService.create(w.u.caretaker.ctx, {
        groupId: w.group.id,
        kind: "note",
        title: "Garden walk",
        occurredAt: new Date(Date.now() - 3_600_000).toISOString(),
        timeZone: "America/Los_Angeles",
      }),
    )!;
    const otherName = ok(
      await entryMemberService.link(w.u.caretaker.ctx, {
        groupId: w.group.id,
        entryId: other.id,
        role: "with",
        name: "Mark Lark",
      }),
    )!;
    ok(await timelineEntryService.remove(w.u.caretaker.ctx, other.id));

    const gave = await w.link("gave", { name: "Judy Lark" });
    const member = await w.link("assisted", { userId: w.u.viewer.user.id });
    await w.applies(w.caretaker, w.deletes([gave]));
    // The upload and its own typed name, one write.
    const added = randomUUID();
    await w.applies(w.admin, [
      w.put(5, 20),
      putOp(
        TABLE,
        added,
        { group_id: w.group.id, entry_id: w.id, role: "with", user_id: null, name: "Ann Reed" },
        20,
      ),
    ]);
    expect((await w.rows()).map(({ id, userId, name }) => ({ id, userId, name }))).toEqual([
      { id: member, userId: w.u.viewer.user.id, name: null },
      { id: added, userId: null, name: "Ann Reed" },
    ]);
    expect(ok(await entryMemberService.listForEntry(w.u.owner.ctx, other.id)).data).toMatchObject([
      { id: otherName.id, name: "" },
    ]);
  });

  it("an Undo that comes first still puts its name back, and a later upload leaves it", async () => {
    const w = await setup();
    const kept = { id: await w.link("gave", { name: "Judy Lark" }), name: "Judy Lark" };
    await w.applies(w.caretaker, [...w.deletes([kept.id]), ...w.undoes([kept])]);
    expect(await w.rows()).toMatchObject([kept]);

    await w.applies(w.admin, [w.put(5)]);
    expect(await w.rows()).toMatchObject([kept]);
  });

  it("an Undo that comes after it changes nothing", async () => {
    const w = await setup();
    const kept = { id: await w.link("gave", { name: "Judy Lark" }), name: "Judy Lark" };
    await w.applies(w.caretaker, w.deletes([kept.id]));
    await w.applies(w.admin, [w.put(5)]);
    const before = await w.stored();
    expect(before.members).toEqual([]);
    await w.applies(w.caretaker, w.undoes([kept]));
    expect(await w.stored()).toEqual(before);
    expect(await w.people()).toEqual(gaveBy(w.u.admin.user.id));
  });

  it("a replay of the upload changes nothing, live or deleted again", async () => {
    const w = await setup();
    const upload = w.put(5);
    await w.applies(w.caretaker, w.deletes([await w.link("gave", { name: "Judy Lark" })]));
    await w.applies(w.admin, [upload]);
    const name = await w.link("gave", { name: "Mark Lark" });
    const live = await w.stored();
    await w.applies(w.admin, [upload]);
    expect(await w.stored()).toEqual(live);

    // Deleted by the caretaker: the name is blank, and a replay isn't a new log.
    await w.applies(w.caretaker, w.deletes([name]));
    const deleted = await w.stored();
    expect(deleted.members).toMatchObject([{ id: name, name: "" }]);
    await w.applies(w.admin, [upload]);
    expect(await w.stored()).toEqual(deleted);
  });

  it("an upload that restores nothing drops no names: the deleter's, and a viewer's", async () => {
    const w = await setup();
    await w.applies(w.caretaker, w.deletes([await w.link("gave", { name: "Judy Lark" })]));
    const deleted = await w.stored();
    await outcomes(w.viewer, [w.put(5)]);
    await outcomes(w.caretaker, [w.put(5)]);
    expect(await w.stored()).toEqual(deleted);
  });
});

describe("sync.upload: an Undo putting back who Gave", () => {
  it("writes nothing once someone else was given it, and brings back every row of its own otherwise", async () => {
    const w = await setup();
    const back = (name: string, ids: string[]) => {
      const data = { group_id: w.group.id, entry_id: w.id, role: "gave", user_id: null, name };
      return ids.map((id) => ({ ...putOp(TABLE, id, data), metadata: entryMemberRestoreMetadata(ids[0]!) }));
    };
    const names = async () => (await w.rows()).map((row) => row.name);
    const taken = await w.link("gave", { name: "Mark Lark" });
    await w.applies(w.admin, back("Judy Lark", [randomUUID()]));
    expect(await names()).toEqual(["Mark Lark"]);
    // It's still a write to refuse a viewer.
    expect(await outcomes(w.viewer, back("Judy Lark", [randomUUID()]))).toEqual(["permissions:unauthorized"]);

    ok(await entryMemberService.unlink(w.u.caretaker.ctx, taken));
    // A name typed on two devices is two rows of one person.
    const both = back("Judy Lark", [randomUUID(), randomUUID()]);
    await w.applies(w.admin, [...both, ...both]);
    expect(await names()).toEqual(["Judy Lark", "Judy Lark"]);
  });
});
