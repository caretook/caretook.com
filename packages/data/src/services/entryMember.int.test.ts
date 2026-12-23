import type { EntryMemberLinkInput, TimelineEntryCreateInput, Tx } from "../db";

import { eq } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { createWorld, ok, system } from "../../test/fixtures";
import { racing } from "../../test/racing";
import { SYSTEM_USER } from "../constants";
import { getDb } from "../db";
import {
  careGroupMemberSchema,
  entryMemberId,
  groupRoleId,
  timelineEntryMemberSchema,
  timelineEntrySchema,
} from "../db/schema";
import { customRole, ENTRY_CHILD_SCRUBS, peopleOf } from "../domain";
import { isError } from "../errors";
import { timelineEntryMemberModel } from "../models";
import {
  accountDeletionService,
  careGroupMemberService,
  entryMemberService,
  entryNeedService,
  groupRoleService,
  timelineEntryService,
} from ".";

// The people on an entry (entryMemberService): roles, refusals, replays, what
// leaving and deleting an account leave, and what a soft delete blanks. Every
// name is made up.

const t = timelineEntryMemberSchema;
const codeOf = (res: unknown) => (isError(res) ? res.code : "ok");
/** A row as the reads take it, where no saved person is in it. */
const noContact = <T extends object>(row: T) => ({ ...row, contact: null });
const UNAUTHORIZED = "permissions:unauthorized";

const setup = async () => {
  const world = await createWorld({
    members: ["admin", "caretaker", "viewer", "easy_helper", "easy_viewer"],
    extras: ["outsider"],
  });
  const { u, groupId, recipient } = world;
  const at = { occurredAt: new Date(Date.now() - 3_600_000).toISOString(), timeZone: "America/Los_Angeles" };
  const add = async (kind: "note" | "event" | "symptom" | "vital", by = u.caretaker) => {
    const details =
      kind === "symptom"
        ? { name: "Headache" }
        : kind === "vital"
          ? { readings: [{ type: "heartRate", value: 72 }] }
          : undefined;
    const input = { groupId, kind, ...at, ...(details ? { details } : { title: "Clinic visit" }) };
    return ok(await timelineEntryService.create(by.ctx, input as TimelineEntryCreateInput))!;
  };
  /** A dose, straight to its table: no medication is needed for who gave it. */
  const addDose = async (status: string) => {
    const by = u.caretaker.user.id;
    const id = randomUUID();
    await getDb()
      .insert(timelineEntrySchema)
      .values({
        id,
        groupId,
        recipientId: recipient.id,
        kind: "dose",
        ...at,
        details: { medicationId: randomUUID(), status } as never,
        createdBy: by,
        updatedBy: by,
      });
    return ok(await timelineEntryService.getById(system, id))!;
  };
  const link = (who: { ctx: typeof u.owner.ctx }, input: Omit<EntryMemberLinkInput, "groupId">) =>
    entryMemberService.link(who.ctx, { groupId, ...input });
  const rowsOf = (entryId: string) => getDb().select().from(t).where(eq(t.entryId, entryId)).orderBy(t.id);
  const memberIds = async () => {
    const m = careGroupMemberSchema;
    const rows = await getDb().select({ userId: m.userId }).from(m).where(eq(m.groupId, groupId));
    return new Set(rows.map((row) => row.userId));
  };
  return { ...world, add, addDose, link, rowsOf, memberIds };
};

describe("the role matrix", () => {
  let w: Awaited<ReturnType<typeof setup>>;
  beforeAll(async () => {
    w = await setup();
  });

  for (const role of ["owner", "admin", "caretaker"] as const)
    it(`lets a ${role} add a member and a name, and remove them`, async () => {
      const entry = await w.add("event");
      const member = ok(
        await w.link(w.u[role], { entryId: entry.id, role: "driver", userId: w.u.viewer.user.id }),
      )!;
      const typed = ok(await w.link(w.u[role], { entryId: entry.id, role: "with", name: " Aunt May " }))!;
      expect(member).toMatchObject({
        id: entryMemberId(entry.id, "driver", w.u.viewer.user.id),
        userId: w.u.viewer.user.id,
        name: null,
        createdBy: w.u[role].user.id,
      });
      expect(typed).toMatchObject({ userId: null, name: "Aunt May" });
      for (const { id } of [member, typed])
        expect(ok(await entryMemberService.unlink(w.u[role].ctx, id)).ids).toEqual([id]);
      expect(await w.rowsOf(entry.id)).toEqual([]);
      // A replay of the removal.
      expect(ok(await entryMemberService.unlink(w.u[role].ctx, member.id)).ids).toEqual([]);
    });

  for (const role of ["viewer", "easy_helper", "easy_viewer"] as const)
    it(`refuses a ${role} both, and lets them read`, async () => {
      const entry = await w.add("event");
      const row = ok(await w.link(w.u.caretaker, { entryId: entry.id, role: "with", name: "Aunt May" }))!;
      const userId = w.u.caretaker.user.id;
      expect(codeOf(await w.link(w.u[role], { entryId: entry.id, role: "going", userId }))).toBe(
        UNAUTHORIZED,
      );
      expect(codeOf(await w.link(w.u[role], { entryId: entry.id, role: "with", name: "Bo" }))).toBe(
        UNAUTHORIZED,
      );
      expect(codeOf(await entryMemberService.unlink(w.u[role].ctx, row.id))).toBe(UNAUTHORIZED);
      expect(ok(await entryMemberService.listForEntry(w.u[role].ctx, entry.id)).data).toEqual([row]);
    });

  it("refuses an Easy helper on their own entry too", async () => {
    const entry = await w.add("vital", w.u.easy_helper);
    const userId = w.u.caretaker.user.id;
    expect(codeOf(await w.link(w.u.easy_helper, { entryId: entry.id, role: "measured", userId }))).toBe(
      UNAUTHORIZED,
    );
  });

  it("refuses someone outside the group everything", async () => {
    const entry = await w.add("note");
    const row = ok(await w.link(w.u.caretaker, { entryId: entry.id, role: "with", name: "Aunt May" }))!;
    expect(codeOf(await w.link(w.u.outsider, { entryId: entry.id, role: "with", name: "Bo" }))).toBe(
      UNAUTHORIZED,
    );
    expect(codeOf(await entryMemberService.unlink(w.u.outsider.ctx, row.id))).toBe(UNAUTHORIZED);
    expect(ok(await entryMemberService.listForEntry(w.u.outsider.ctx, entry.id)).data).toEqual([]);
  });
});

describe("what a link refuses", () => {
  let w: Awaited<ReturnType<typeof setup>>;
  let other: Awaited<ReturnType<typeof setup>>;
  beforeAll(async () => {
    w = await setup();
    other = await setup();
  });

  it("another group's entry, and one that's missing or deleted", async () => {
    const theirs = await other.add("event");
    expect(codeOf(await w.link(w.u.owner, { entryId: theirs.id, role: "with", name: "Bo" }))).toBe(
      UNAUTHORIZED,
    );
    // Someone in both groups can't file it under the wrong one.
    ok(
      await careGroupMemberService.create(system, {
        groupId: other.groupId,
        userId: w.u.owner.user.id,
        role: "caretaker",
      }),
    );
    expect(codeOf(await w.link(w.u.owner, { entryId: theirs.id, role: "with", name: "Bo" }))).toBe(
      "entryMemberService:immutable",
    );
    expect(codeOf(await w.link(w.u.owner, { entryId: randomUUID(), role: "with", name: "Bo" }))).toBe(
      "entryMemberService:entryNotFound",
    );
    const gone = await w.add("event");
    ok(await timelineEntryService.remove(w.u.caretaker.ctx, gone.id));
    expect(codeOf(await w.link(w.u.owner, { entryId: gone.id, role: "with", name: "Bo" }))).toBe(
      "entryMemberService:entryNotFound",
    );
  });

  it("a role that doesn't fit the entry", async () => {
    const kinds = { note: "phoneSupport", event: "gave", symptom: "phoneSupport", vital: "gave" } as const;
    for (const [kind, role] of Object.entries(kinds) as [
      keyof typeof kinds,
      (typeof kinds)[keyof typeof kinds],
    ][]) {
      const entry = await w.add(kind);
      expect(codeOf(await w.link(w.u.owner, { entryId: entry.id, role, name: "Bo" })), kind).toBe(
        "entryMemberService:wrongRole",
      );
    }
    const refused = await w.addDose("refused");
    expect(codeOf(await w.link(w.u.owner, { entryId: refused.id, role: "gave", name: "Bo" }))).toBe(
      "entryMemberService:wrongRole",
    );
    const given = await w.addDose("given");
    expect(codeOf(await w.link(w.u.owner, { entryId: given.id, role: "gave", name: "Bo" }))).toBe("ok");
  });

  it("someone who isn't a member", async () => {
    const entry = await w.add("event");
    const userId = w.u.outsider.user.id;
    expect(codeOf(await w.link(w.u.owner, { entryId: entry.id, role: "going", userId }))).toBe(
      "entryMemberService:notMember",
    );
  });

  it("both a member and a name, neither, a blank or long name, and a member's id that isn't derived", async () => {
    const entryId = (await w.add("event")).id;
    const userId = w.u.caretaker.user.id;
    for (const person of [
      {},
      { userId: null, name: null },
      { userId, name: "Bo" },
      { name: "  " },
      { name: "x".repeat(121) },
      { userId, id: randomUUID() },
    ])
      expect(codeOf(await w.link(w.u.owner, { entryId, role: "going", ...person }))).toBe(
        "entryMemberService:invalid",
      );
    expect(codeOf(await w.link(w.u.owner, { entryId, role: "going", userId, name: null }))).toBe("ok");
  });

  it("a typed name's id that another row has, seen or not", async () => {
    const mine = await w.add("event");
    const row = ok(await w.link(w.u.owner, { entryId: mine.id, role: "with", name: "Aunt May" }))!;
    const input = { id: row.id, role: "with", name: "Bo" } as const;
    const theirs = await other.add("event");
    expect(codeOf(await other.link(other.u.caretaker, { ...input, entryId: theirs.id }))).toBe(UNAUTHORIZED);
    const another = await w.add("event");
    expect(codeOf(await w.link(w.u.owner, { ...input, entryId: another.id }))).toBe(
      "entryMemberService:immutable",
    );
    expect(await w.rowsOf(mine.id)).toMatchObject([{ name: "Aunt May" }]);
  });
});

describe("replays and repeats", () => {
  it("keep one row for a member, and give a typed name's replay its row", async () => {
    const w = await setup();
    const entryId = (await w.add("event")).id;
    const member = { entryId, role: "going", userId: w.u.viewer.user.id } as const;
    const first = ok(await w.link(w.u.caretaker, member));
    // Another writer's repeat is the same row, naming them as having filled it too.
    const again = ok(await w.link(w.u.owner, { ...member, userId: member.userId.toUpperCase() }));
    expect(again && { ...again, updatedAt: first?.updatedAt }).toEqual(
      first && { ...first, updatedBy: w.u.owner.user.id },
    );
    expect(ok(await w.link(w.u.caretaker, member))).toMatchObject({
      id: first?.id,
      createdBy: first?.createdBy,
    });
    const typed = { id: randomUUID(), entryId, role: "with", name: "Aunt May" } as const;
    const name = ok(await w.link(w.u.caretaker, typed));
    expect(ok(await w.link(w.u.caretaker, typed))).toEqual(name);
    expect(await w.rowsOf(entryId)).toHaveLength(2);
  });

  it("let a typed name repeat in a role, as rows of their own that read once", async () => {
    const w = await setup();
    const entry = await w.add("event");
    for (let i = 0; i < 2; i++)
      ok(await w.link(w.u.caretaker, { entryId: entry.id, role: "with", name: "Aunt May" }));
    const rows = await w.rowsOf(entry.id);
    expect(rows).toHaveLength(2);
    expect(peopleOf(entry, rows.map(noContact))).toEqual([
      { role: "going", people: [{ type: "name", name: "Aunt May", linkIds: rows.map((r) => r.id) }] },
    ]);
  });
});

describe("Undo of a note's older role", () => {
  it("takes it back as With, as the device restores it, and refuses the old role", async () => {
    const w = await setup();
    const note = await w.add("note");
    const userId = w.u.viewer.user.id;
    const by = w.u.caretaker.user.id;
    const legacy = { groupId: w.groupId, entryId: note.id, role: "phoneSupport" as const };
    const member = { ...legacy, id: entryMemberId(note.id, "phoneSupport", userId), userId };
    const typed = { ...legacy, id: randomUUID(), name: "Mark Lark" };
    await getDb()
      .insert(t)
      .values([member, typed].map((row) => ({ ...row, createdBy: by, updatedBy: by })));
    for (const { id } of [member, typed])
      expect(ok(await entryMemberService.unlink(w.u.caretaker.ctx, id)).ids).toEqual([id]);

    for (const person of [{ userId }, { id: typed.id, name: typed.name }])
      expect(codeOf(await w.link(w.u.caretaker, { entryId: note.id, role: "phoneSupport", ...person }))).toBe(
        "entryMemberService:wrongRole",
      );
    const back = [
      { id: entryMemberId(note.id, "with", userId), userId },
      { id: typed.id, name: typed.name },
    ];
    for (const person of back)
      expect(ok(await w.link(w.u.caretaker, { entryId: note.id, role: "with", ...person }))).toMatchObject({
        id: person.id,
        role: "with",
      });
    expect(await w.rowsOf(note.id)).toHaveLength(2);
  });
});

describe("a role renamed while a device was offline", () => {
  it("removes the person the device added under the old id, and only them", async () => {
    const w = await setup();
    const { groupId } = w;
    const role = ok(await groupRoleService.add(w.u.owner.ctx, { groupId, name: "Chauffeur" }))!;
    ok(await groupRoleService.rename(w.u.owner.ctx, { id: role.id, groupId, name: "Ride" }));
    // The device made "Ride" again, under the id that name derives.
    const offline = customRole(groupRoleId(groupId, "Ride"));
    const [entry, other] = [await w.add("event"), await w.add("event")];
    const userId = w.u.viewer.user.id;
    const id = entryMemberId(entry.id, offline, userId);
    const stored = ok(await w.link(w.u.caretaker, { id, entryId: entry.id, role: offline, userId }))!;
    expect(stored).toMatchObject({ role: customRole(role.id), userId });
    const kept = ok(await w.link(w.u.caretaker, { entryId: other.id, role: customRole(role.id), userId }))!;

    expect(codeOf(await entryMemberService.unlink(w.u.viewer.ctx, id))).toBe(UNAUTHORIZED);
    expect(codeOf(await entryMemberService.unlink(w.u.outsider.ctx, id))).toBe("ok");
    expect(await w.rowsOf(entry.id)).toEqual([stored]);
    expect(ok(await entryMemberService.unlink(w.u.caretaker.ctx, id)).ids).toEqual([stored.id]);
    expect(await w.rowsOf(entry.id)).toEqual([]);
    expect(await w.rowsOf(other.id)).toEqual([kept]);
    // A replay of the removal.
    expect(ok(await entryMemberService.unlink(w.u.caretaker.ctx, id)).ids).toEqual([]);
  });
});

describe("an Undo of a fill others made too", () => {
  /** An event whose driver the owner, the admin and the caretaker each filled, in that order. */
  const filledByThree = async () => {
    const w = await setup();
    const entry = await w.add("event");
    const fill = { entryId: entry.id, role: "driver" as const, userId: w.u.viewer.user.id };
    const id = entryMemberId(entry.id, "driver", fill.userId);
    for (const who of [w.u.owner, w.u.admin, w.u.caretaker]) ok(await w.link(who, fill));
    const undo = async (who: { ctx: typeof w.u.owner.ctx }) =>
      ok(await entryMemberService.undoFill(who.ctx, id));
    return { w, entry, fill, id, undo };
  };

  it("leaves the member on while a third filler's fill stands", async () => {
    const { w, entry, id, undo } = await filledByThree();
    await undo(w.u.owner);
    expect(await w.rowsOf(entry.id)).toMatchObject([
      { id, createdBy: SYSTEM_USER.id, updatedBy: SYSTEM_USER.id },
    ]);
    await undo(w.u.caretaker);
    expect(await w.rowsOf(entry.id)).toMatchObject([{ id }]);
    // Taking them out, not an Undo, takes out every fill.
    ok(await entryMemberService.unlink(w.u.admin.ctx, id));
    expect(await w.rowsOf(entry.id)).toEqual([]);
  });

  it("leaves the first filler's when the second's upload is replayed and the other two undo", async () => {
    const { w, entry, fill, id, undo } = await filledByThree();
    ok(await w.link(w.u.admin, fill));
    await undo(w.u.admin);
    await undo(w.u.caretaker);
    expect(await w.rowsOf(entry.id)).toMatchObject([
      { id, createdBy: w.u.owner.user.id, updatedBy: SYSTEM_USER.id },
    ]);
  });

  it("checks the others' fills when the role was renamed while the Undo's device was offline", async () => {
    const w = await setup();
    const { groupId } = w;
    const role = ok(await groupRoleService.add(w.u.owner.ctx, { groupId, name: "Chauffeur" }))!;
    ok(await groupRoleService.rename(w.u.owner.ctx, { id: role.id, groupId, name: "Ride" }));
    const offline = customRole(groupRoleId(groupId, "Ride"));
    const entry = await w.add("event");
    const userId = w.u.viewer.user.id;
    const stored = ok(await w.link(w.u.owner, { entryId: entry.id, role: customRole(role.id), userId }))!;
    // The caretaker's device filled them too, offline, under the id the new name derives.
    const id = entryMemberId(entry.id, offline, userId);
    ok(await w.link(w.u.caretaker, { id, entryId: entry.id, role: offline, userId }));
    ok(await entryMemberService.undoFill(w.u.caretaker.ctx, id));
    const owners = w.u.owner.user.id;
    expect(await w.rowsOf(entry.id)).toMatchObject([{ id: stored.id, createdBy: owners, updatedBy: owners }]);
  });
});

describe("someone who left", () => {
  it("keeps their rows, reads as a former member, and a replay still answers with the row", async () => {
    const w = await setup();
    const dose = await w.addDose("given");
    const userId = w.u.admin.user.id;
    const input = { entryId: dose.id, role: "gave", userId } as const;
    const row = ok(await w.link(w.u.caretaker, input))!;
    const gave = async () => peopleOf(dose, (await w.rowsOf(dose.id)).map(noContact), await w.memberIds());
    const reads = (type: string) => [{ role: "gave", people: [{ type, userId, linkIds: [row.id] }] }];
    expect(await gave()).toEqual(reads("member"));

    ok(await careGroupMemberService.leave(w.u.admin.ctx, w.groupId));
    expect(await w.rowsOf(dose.id)).toEqual([row]);
    expect(await gave()).toEqual(reads("former"));
    expect(ok(await w.link(w.u.caretaker, input))).toEqual(row);
    expect(codeOf(await w.link(w.u.caretaker, { ...input, role: "assisted" }))).toBe(
      "entryMemberService:notMember",
    );

    ok(await careGroupMemberService.create(system, { groupId: w.groupId, userId, role: "viewer" }));
    expect(await gave()).toEqual(reads("member"));
  });

  it("keeps their rows when they delete their account", async () => {
    const w = await setup();
    const dose = await w.addDose("given");
    const userId = w.u.admin.user.id;
    const row = ok(await w.link(w.u.caretaker, { entryId: dose.id, role: "gave", userId }))!;
    ok(await accountDeletionService.remove(w.u.admin.ctx, { confirmEmail: w.u.admin.user.email }));
    expect(await w.rowsOf(dose.id)).toEqual([row]);
    expect(peopleOf(dose, [noContact(row)], await w.memberIds())).toEqual([
      { role: "gave", people: [{ type: "former", userId, linkIds: [row.id] }] },
    ]);
  });
});

// A person is written only held (`HeldMember`): their removal under way
// first makes a link of them (held before the event lock), or their claim
// (held after it), wait for it and be refused.
describe("a member being removed", () => {
  const removing = async () => {
    const w = await setup();
    const entry = await w.add("event");
    const membership = await w.membershipOf(w.u.viewer);
    const remove = (tx: Tx) => careGroupMemberService.remove({ ...w.u.owner.ctx, tx }, membership.id);
    return { w, entry, remove };
  };

  it("makes a link of them wait, then refuses it and writes nothing", async () => {
    const { w, entry, remove } = await removing();
    const userId = w.u.viewer.user.id;
    const { first, second } = await racing(remove, () =>
      w.link(w.u.caretaker, { entryId: entry.id, role: "going", userId }),
    );
    expect([codeOf(first), codeOf(second)]).toEqual(["ok", "entryMemberService:notMember"]);
    expect(await w.rowsOf(entry.id)).toEqual([]);
  });

  it("makes their claim wait, then refuses it and writes nothing", async () => {
    const { w, entry, remove } = await removing();
    ok(
      await entryNeedService.need(w.u.caretaker.ctx, {
        groupId: w.groupId,
        entryId: entry.id,
        role: "driver",
      }),
    );
    const id = entryMemberId(entry.id, "driver", w.u.viewer.user.id);
    const { first, second } = await racing(remove, () =>
      entryMemberService.claim(w.u.viewer.ctx, { groupId: w.groupId, entryId: entry.id, role: "driver", id }),
    );
    expect([codeOf(first), codeOf(second)]).toEqual(["ok", UNAUTHORIZED]);
    expect(await w.rowsOf(entry.id)).toEqual([]);
  });

  it("takes no plain string as the member to write", () => {
    const userId: string = randomUUID();
    const write = (tx: Tx) =>
      timelineEntryMemberModel.create({
        ...system,
        tx,
        // @ts-expect-error: a member is written only as a HeldMember
        data: { groupId: randomUUID(), entryId: randomUUID(), role: "with", userId },
      });
    expect(write).toBeTypeOf("function");
  });
});

describe("deleting the entry", () => {
  it("blanks its typed names, keeps every row, and touches no other entry's", async () => {
    const w = await setup();
    const [entry, other] = [await w.add("event"), await w.add("event")];
    const userId = w.u.viewer.user.id;
    const member = ok(await w.link(w.u.caretaker, { entryId: entry.id, role: "going", userId }))!;
    const typed = ok(await w.link(w.u.caretaker, { entryId: entry.id, role: "with", name: "Aunt May" }))!;
    ok(await w.link(w.u.caretaker, { entryId: other.id, role: "with", name: "Aunt May" }));
    ok(await timelineEntryService.remove(w.u.caretaker.ctx, entry.id));
    const left = await w.rowsOf(entry.id);
    expect(left).toHaveLength(2);
    expect(left).toEqual(expect.arrayContaining([member, { ...typed, name: "" }]));
    expect(await w.rowsOf(other.id)).toMatchObject([{ name: "Aunt May" }]);
  });

  it("blanks a name being added as the delete starts", async () => {
    const w = await setup();
    const entry = await w.add("event");
    const [linked] = await Promise.all([
      w.link(w.u.caretaker, { entryId: entry.id, role: "with", name: "Aunt May" }),
      timelineEntryService.remove(w.u.owner.ctx, entry.id),
    ]);
    expect(["ok", "entryMemberService:entryNotFound"]).toContain(codeOf(linked));
    for (const row of await w.rowsOf(entry.id)) expect(row.name).toBe("");
  });

  it("removes the rows with a hard delete", async () => {
    const w = await setup();
    const entry = await w.add("note");
    ok(await w.link(w.u.caretaker, { entryId: entry.id, role: "with", name: "Aunt May" }));
    await getDb().delete(timelineEntrySchema).where(eq(timelineEntrySchema.id, entry.id));
    expect(await w.rowsOf(entry.id)).toEqual([]);
  });
});

describe("the table and its trigger", () => {
  const query = async (text: string, params: unknown[] = []) =>
    (await getDb().$client.query<Record<string, unknown>>(text, params)).rows;

  it("holds exactly one of a member and a name, and a known role", async () => {
    const w = await setup();
    const entry = await w.add("event");
    const insert = async (values: object) => {
      const by = w.u.owner.user.id;
      const base = { id: randomUUID(), groupId: w.groupId, entryId: entry.id, role: "with" as const };
      try {
        await getDb()
          .insert(t)
          .values({ ...base, createdBy: by, updatedBy: by, ...values });
        return "ok";
      } catch {
        return "refused";
      }
    };
    expect(await insert({})).toBe("refused");
    expect(await insert({ userId: randomUUID(), name: "Bo" })).toBe("refused");
    expect(await insert({ name: "Bo", role: "pilot" })).toBe("refused");
    expect(await insert({ name: "" })).toBe("ok");
    const twice = { userId: randomUUID() };
    expect(await insert(twice)).toBe("ok");
    expect(await insert(twice)).toBe("refused");
  });

  it("blanks what ENTRY_CHILD_SCRUBS lists, and is published to sync", async () => {
    const [fn] = await query("SELECT pg_get_functiondef('scrub_entry_children'::regproc) AS def");
    const updates = [
      ...String(fn?.def).matchAll(/UPDATE (\w+) SET (\w+) = '' WHERE (\w+) = NEW\.id AND (\w+) <> ''/g),
    ].map(([, table, column, entryColumn, guard]) => ({ table, column, entryColumn, guard }));
    expect(updates).toEqual(
      Object.entries(ENTRY_CHILD_SCRUBS).flatMap(([table, { entryColumn, columns }]) =>
        Object.keys(columns).map((column) => ({ table, column, entryColumn, guard: column })),
      ),
    );
    const [trigger] = await query(
      "SELECT tgenabled, pg_get_triggerdef(oid) AS def FROM pg_trigger WHERE tgname = 'timeline_entry_scrub_children'",
    );
    expect(trigger?.tgenabled).toBe("O");
    expect(String(trigger?.def)).toContain("AFTER UPDATE OF deleted_at ON public.timeline_entry");
    const published = await query(
      "SELECT 1 FROM pg_publication_tables WHERE pubname = 'powersync' AND tablename = 'timeline_entry_member'",
    );
    expect(published).toHaveLength(1);
  });
});
