import {
  careGroupMemberService,
  entryMemberId,
  entryNeedService,
  entryPersonId,
  getDb,
  providerService,
  timelineEntryService,
} from "@caretook/data";
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  ENTRY_MEMBER_COPY_METADATA,
  ENTRY_MEMBER_FILL_METADATA,
  ENTRY_MEMBER_UNDO_FILL_METADATA,
} from "@caretook/data/domain";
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
  const put = (
    role: string,
    person: { user_id?: string; contact_id?: string; name?: string },
    id?: string,
  ) => {
    const now = sqliteTime();
    const { user_id: userId = null, contact_id: contactId = null } = person;
    const derived = entryPersonId(entry.id, role as "going", { userId, contactId }) ?? randomUUID();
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
    entry,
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

  it("a saved person is linked by id, one row however often; deleted, they can't be put in a new role", async () => {
    const { u, group, put, rows, caretaker } = await setup();
    const create = async (name: string, type: "neighbor" | "practice") =>
      ok(await providerService.create(u.caretaker.ctx, { groupId: group.id, name, type }))!.id;
    const dee = await create("Dee Marsh", "neighbor");
    const clinic = await create("Marsh Street Clinic", "practice");
    const elsewhere = await createWorld();
    const theirs = ok(
      await providerService.create(elsewhere.u.owner.ctx, {
        groupId: elsewhere.group.id,
        name: "Lou Marsh",
        type: "neighbor",
      }),
    )!.id;
    const driver = put("driver", { contact_id: dee });
    expect(await outcomes(caretaker, [driver, driver])).toEqual(["applied", "applied"]);
    expect(await rows()).toEqual([{ id: driver.id, role: "driver", user_id: null, name: null }]);
    // A place, another group's, someone unknown, two people at once, and an id that isn't derived.
    expect(
      await outcomes(caretaker, [
        put("going", { contact_id: clinic }),
        put("going", { contact_id: theirs }),
        put("going", { contact_id: randomUUID() }),
        put("going", { contact_id: dee, name: "Dee Marsh" }),
        put("going", { contact_id: dee }, randomUUID()),
      ]),
    ).toEqual([
      ...Array<string>(3).fill("entryMemberService:notMember"),
      "entryMemberService:invalid",
      "entryMemberService:invalid",
    ]);
    ok(await providerService.remove(u.caretaker.ctx, dee));
    expect(await outcomes(caretaker, [put("going", { contact_id: dee })])).toEqual([
      "entryMemberService:notMember",
    ]);
    // The row they had stays, and is taken out like any other.
    expect(await rows()).toHaveLength(1);
    expect(await outcomes(caretaker, [deleteOp(TABLE, driver.id)])).toEqual(["applied"]);
    expect(await rows()).toEqual([]);
  });

  it("a fill of a role a saved person has writes nothing, and nor does a saved person's of a taken one", async () => {
    const { u, group, entry, put, rows, caretaker } = await setup();
    const saved = async (name: string) =>
      ok(await providerService.create(u.caretaker.ctx, { groupId: group.id, name, type: "neighbor" }))!.id;
    const [dee, lou] = [await saved("Dee Marsh"), await saved("Lou Marsh")];
    ok(
      await entryNeedService.need(u.caretaker.ctx, { groupId: group.id, entryId: entry.id, role: "driver" }),
    );
    const fill = (person: { user_id?: string; contact_id?: string }) => ({
      ...put("driver", person),
      metadata: ENTRY_MEMBER_FILL_METADATA,
    });
    const fills = [fill({ contact_id: dee }), fill({ contact_id: lou }), fill({ user_id: u.viewer.user.id })];
    expect(await outcomes(caretaker, fills)).toEqual(Array(3).fill("applied"));
    expect(await rows()).toMatchObject([{ id: fills[0]!.id }]);
    // Deleted since, they hold it no longer.
    ok(await providerService.remove(u.caretaker.ctx, dee));
    expect(await outcomes(caretaker, [fill({ contact_id: lou })])).toEqual(["applied"]);
    expect(await rows()).toHaveLength(2);
  });

  it.each(["member", "saved person"])(
    "an Undo of a %s's fill two writers both uploaded leaves the other's; a plain DELETE still takes it out",
    async (who) => {
      const { u, group, put, caretaker } = await setup();
      const owner = clientFor(u.owner.ctx.authUser);
      const dee = ok(
        await providerService.create(u.caretaker.ctx, {
          groupId: group.id,
          name: "Dee Marsh",
          type: "neighbor",
        }),
      )!;
      const driver = put("driver", who === "member" ? { user_id: u.viewer.user.id } : { contact_id: dee.id });
      const undo = { ...deleteOp(TABLE, driver.id), metadata: ENTRY_MEMBER_UNDO_FILL_METADATA };
      const fillers = async () =>
        (
          await getDb().$client.query<{ created_by: string; updated_by: string }>(
            `SELECT created_by, updated_by FROM timeline_entry_member WHERE id = $1`,
            [driver.id],
          )
        ).rows;
      const owners = { created_by: u.owner.user.id, updated_by: u.owner.user.id };
      const caretakers = { created_by: u.caretaker.user.id, updated_by: u.caretaker.user.id };

      // The owner's fill uploads first, the caretaker's second; the owner's Undo leaves it the caretaker's.
      expect(await outcomes(owner, [driver])).toEqual(["applied"]);
      expect(await outcomes(caretaker, [driver])).toEqual(["applied"]);
      expect(await outcomes(owner, [undo, undo])).toEqual(["applied", "applied"]);
      expect(await fillers()).toEqual([caretakers]);
      // Their own Undo then takes it out.
      expect(await outcomes(caretaker, [undo])).toEqual(["applied"]);
      expect(await fillers()).toEqual([]);

      // The caretaker's Undo of a fill the owner uploaded first leaves the owner's alone.
      expect(await outcomes(owner, [driver])).toEqual(["applied"]);
      expect(await outcomes(caretaker, [driver, undo])).toEqual(["applied", "applied"]);
      expect(await fillers()).toEqual([owners]);
      expect(await outcomes(owner, [undo])).toEqual(["applied"]);
      expect(await fillers()).toEqual([]);

      // Taking them out, not an Undo, takes out both fills.
      expect(await outcomes(owner, [driver])).toEqual(["applied"]);
      expect(await outcomes(caretaker, [driver])).toEqual(["applied"]);
      expect(await outcomes(owner, [deleteOp(TABLE, driver.id)])).toEqual(["applied"]);
      expect(await fillers()).toEqual([]);
    },
  );
});

describe("sync.upload: the people a reschedule copies", () => {
  /** A reschedule's write: the new event, its flagged copies, then the old one cancelled. */
  const reschedule = async () => {
    const world = await setup();
    const { u, group, entry } = world;
    const newId = randomUUID();
    const now = sqliteTime();
    const ops = (people: { role: string; user_id?: string; name?: string }[], flagged = true) => [
      putOp(
        "timeline_entry",
        newId,
        {
          group_id: group.id,
          recipient_id: entry.recipientId,
          kind: "event",
          title: "Clinic visit",
          occurred_at: sqliteTime(3 * 86_400_000),
          time_zone: "America/Los_Angeles",
          created_at: now,
          updated_at: now,
        },
        7,
      ),
      ...people.map((p) => copy(p, flagged)),
      patchOp("timeline_entry", entry.id, { cancelled_at: now, rescheduled_to: newId, updated_at: now }, 7),
    ];
    const copy = (
      { role, user_id, name }: { role: string; user_id?: string; name?: string },
      flagged = true,
    ) => ({
      ...putOp(
        TABLE,
        user_id ? entryMemberId(newId, role as "going", user_id) : randomUUID(),
        {
          group_id: group.id,
          entry_id: newId,
          role,
          user_id: user_id ?? null,
          name: name ?? null,
          created_at: now,
          updated_at: now,
        },
        7,
      ),
      ...(flagged ? { metadata: ENTRY_MEMBER_COPY_METADATA } : {}),
    });
    const moved = async () =>
      (
        await getDb().$client.query<{ rescheduled_to: string | null }>(
          "SELECT rescheduled_to FROM timeline_entry WHERE id = $1",
          [entry.id],
        )
      ).rows[0]?.rescheduled_to === newId;
    const copies = async () =>
      (
        await getDb().$client.query<{ role: string; user_id: string | null; name: string | null }>(
          "SELECT role, user_id, name FROM timeline_entry_member WHERE entry_id = $1 ORDER BY role",
          [newId],
        )
      ).rows;
    const leave = async () =>
      ok(await careGroupMemberService.remove(u.owner.ctx, (await world.membershipOf(u.viewer)).id));
    return { ...world, newId, ops, copy, moved, copies, leave };
  };

  it("an offline reschedule naming someone who left since still moves, with everyone else", async () => {
    const { u, put, rows, ops, moved, copies, leave, caretaker } = await reschedule();
    const going = put("going", { user_id: u.viewer.user.id });
    expect(await outcomes(caretaker, [going])).toEqual(["applied"]);
    await leave();
    const people = [
      { role: "going", user_id: u.viewer.user.id },
      { role: "driver", name: "Judy Lark" },
      { role: "with", user_id: u.owner.user.id },
    ];
    expect(await outcomes(caretaker, ops(people))).toEqual(Array(5).fill("applied"));
    expect(await moved()).toBe(true);
    expect(await copies()).toEqual([
      { role: "driver", user_id: null, name: "Judy Lark" },
      { role: "with", user_id: u.owner.user.id, name: null },
    ]);
    // The old event still names them.
    expect(await rows()).toMatchObject([{ id: going.id }]);
  });

  it("unflagged, the same write is refused whole", async () => {
    const { u, ops, moved, copies, leave, caretaker } = await reschedule();
    await leave();
    const write = ops([{ role: "going", user_id: u.viewer.user.id }], false);
    expect(await outcomes(caretaker, write)).toEqual([
      "sync:writeRefused",
      "entryMemberService:notMember",
      "sync:writeRefused",
    ]);
    expect(await moved()).toBe(false);
    expect(await copies()).toEqual([]);
  });

  it("the flag skips no other check: role, group, id, entry and who writes", async () => {
    const { u, group, entry, ops, copy, copies, leave, caretaker, easyHelper, outsider, viewer } =
      await reschedule();
    const other = await createWorld({ members: ["caretaker"] });
    const user_id = u.viewer.user.id;
    expect(await outcomes(caretaker, ops([]))).toEqual(["applied", "applied"]);
    expect(await outcomes(viewer, [copy({ role: "going", user_id: u.owner.user.id })])).toEqual([
      "permissions:unauthorized",
    ]);
    await leave();
    const left = copy({ role: "going", user_id });
    const bad = [
      copy({ role: "gave", user_id }),
      { ...left, data: { ...left.data, group_id: other.group.id } },
      { ...left, id: randomUUID() },
      { ...copy({ role: "going", user_id }), id: entryMemberId(randomUUID(), "going", user_id) },
    ];
    const one = (api: typeof caretaker, op: (typeof bad)[number]) =>
      outcomes(api, [op]).then(([code]) => code);
    const codes = [];
    for (const op of bad) codes.push(await one(caretaker, op));
    expect(codes).toEqual([
      "entryMemberService:wrongRole",
      "entryMemberService:immutable",
      "entryMemberService:invalid",
      "entryMemberService:invalid",
    ]);
    // Who writes: an easy helper, an outsider, the one who left and another group's writer.
    for (const api of [easyHelper, outsider, viewer, clientFor(other.u.caretaker.ctx.authUser)])
      expect(await one(api, left)).toBe("permissions:unauthorized");
    ok(await timelineEntryService.remove(u.caretaker.ctx, entry.id));
    const gone = {
      ...left,
      id: entryMemberId(entry.id, "going", user_id),
      data: { ...left.data, group_id: group.id, entry_id: entry.id },
    };
    expect(await one(caretaker, gone)).toBe("entryMemberService:entryNotFound");
    expect(await copies()).toEqual([]);
  });
});
