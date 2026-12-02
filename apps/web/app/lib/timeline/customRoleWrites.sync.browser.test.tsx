import type { CustomRole } from "@caretook/data/domain";
import type { EntryMemberRow } from "./entryMembers.sync";
import type { EntryNeedRow } from "./entryNeeds.sync";

import { customRole } from "@caretook/data/domain";
import { entryMemberId, entryNeedId } from "@caretook/data/schema";
import { describe, expect, test } from "vitest";
import { renderWithDevice } from "../../../test/device";
import { entryMember, entryNeed, fx, groupRole, hoursAgo, newId, TEST_USER } from "../../../test/fixtures";
import { rescheduleEvent } from "../appointments/appointments.sync";
import { claimRole } from "./entryClaims.sync";
import { entryMembersQuery, linkMember, restoreMember, unlinkMember } from "./entryMembers.sync";
import { addNeed, needsQuery } from "./entryNeeds.sync";
import { readRows } from "./timeline.sync";

// A group's own role, written on the device: a person in one, a claim of one
// and a need for one take it on a note or an event (a need on an event only),
// as the server does, and a reschedule copies them. Every name is made up.

const interpreter = groupRole("Interpreter");
const INTERPRETER = customRole(interpreter.id);
const elsewhere = groupRole("Night sitter", { groupId: newId() });

const event = fx.event({ occurredAt: hoursAgo(2) });
const note = fx.note({ occurredAt: hoursAgo(1) });
const dose = fx.dose({ medicationId: newId(), status: "given" });

/** A need in any stored role (the fixture's id derived from it). */
const entryNeedFor = (entryId: string, role: string) =>
  entryNeed(entryId, "going", { id: entryNeedId(entryId, role as CustomRole), role });

const open = async (fixtures: Parameters<typeof renderWithDevice>[0]["fixtures"] = []) => {
  const { db, queued } = await renderWithDevice({
    element: <p>Device</p>,
    fixtures: [interpreter, elsewhere, event, note, dose, fixtures],
  });
  const people = (id: string) => readRows<EntryMemberRow>(db, entryMembersQuery(id));
  const needs = (id: string) => readRows<EntryNeedRow>(db, needsQuery(id));
  const writes = async (type: string) => (await queued()).filter((w) => w.type === type);
  return { db, people, needs, writes };
};

const aboutRole: unknown = expect.stringMatching(/role/);
const refused: unknown = expect.objectContaining({ ok: false, error: aboutRole });

describe("a person in a group's own role", () => {
  test.each([
    ["event", event.id],
    ["note", note.id],
  ])("on an %s: a member gets the derived id, a typed name a row", async (_kind, entryId) => {
    const { db, people, writes } = await open();
    const id = entryMemberId(entryId, INTERPRETER, TEST_USER.id);
    expect(await linkMember(db, entryId, INTERPRETER, { userId: TEST_USER.id })).toEqual({ ok: true, id });
    expect(await linkMember(db, entryId, INTERPRETER, { name: "Ines Varga" })).toMatchObject({ ok: true });
    expect(await people(entryId)).toMatchObject([
      { id, role: INTERPRETER, user_id: TEST_USER.id, name: null },
      { role: INTERPRETER, user_id: null, name: "Ines Varga" },
    ]);
    expect((await writes("timeline_entry_member")).map((w) => [w.op, w.data?.role])).toEqual([
      ["PUT", INTERPRETER],
      ["PUT", INTERPRETER],
    ]);
  });

  test("is refused on a dose, for an unknown role and for another group's", async () => {
    const { db, writes } = await open();
    const judy = { name: "Judy Lark" };
    expect(await linkMember(db, dose.id, INTERPRETER, judy)).toEqual(refused);
    for (const role of [customRole(newId()), customRole(elsewhere.id)])
      expect(await linkMember(db, event.id, role, judy), role).toEqual(refused);
    expect(await writes("timeline_entry_member")).toEqual([]);
  });

  test("Undo of a removal puts the rows back under their ids", async () => {
    const named = entryMember(event.id, "with", { name: "Ines Varga" }, { role: INTERPRETER });
    const mine = entryMember(
      event.id,
      "with",
      { userId: TEST_USER.id },
      { id: entryMemberId(event.id, INTERPRETER, TEST_USER.id), role: INTERPRETER },
    );
    const { db, people } = await open([named, mine]);
    const before = await people(event.id);
    expect(before).toHaveLength(2);
    expect(await unlinkMember(db, [named.id, mine.id])).toEqual({ ok: true });
    expect(await people(event.id)).toEqual([]);
    expect(await restoreMember(db, event.id, before)).toEqual({ ok: true });
    expect((await people(event.id)).map((p) => [p.id, p.role]).sort()).toEqual(
      before.map((p) => [p.id, p.role]).sort(),
    );
  });

  test("Undo is refused for a role that isn't the group's", async () => {
    const { db, people } = await open();
    const row: EntryMemberRow = {
      id: newId(),
      entry_id: event.id,
      role: customRole(elsewhere.id),
      user_id: null,
      name: "Ines Varga",
      claimed: 0,
    };
    expect(await restoreMember(db, event.id, [row])).toEqual(refused);
    expect(await people(event.id)).toEqual([]);
  });
});

describe("a need for a group's own role", () => {
  test("on an event: the derived id, once; a member claims it with the derived id", async () => {
    const { db, needs, people, writes } = await open();
    const id = entryNeedId(event.id, INTERPRETER);
    expect(await addNeed(db, event.id, INTERPRETER)).toEqual({ ok: true, id });
    expect(await addNeed(db, event.id, INTERPRETER)).toEqual({ ok: true, id });
    expect(await needs(event.id)).toEqual([{ id, role: INTERPRETER }]);
    expect(await writes("timeline_entry_need")).toMatchObject([{ op: "PUT", id }]);

    const claim = entryMemberId(event.id, INTERPRETER, TEST_USER.id);
    expect(await claimRole(db, event.id, INTERPRETER)).toEqual({ ok: true, id: claim });
    expect(await people(event.id)).toMatchObject([
      { id: claim, role: INTERPRETER, user_id: TEST_USER.id, claimed: 1 },
    ]);
  });

  test("is refused on a note, for an unknown role and for another group's", async () => {
    const { db, writes } = await open();
    expect(await addNeed(db, note.id, INTERPRETER)).toEqual(refused);
    for (const role of [customRole(newId()), customRole(elsewhere.id)])
      expect(await addNeed(db, event.id, role), role).toEqual(refused);
    expect(await writes("timeline_entry_need")).toEqual([]);
  });

  test("a need proves its role: a claim of one whose row isn't on the device yet is taken", async () => {
    const unsynced = customRole(newId());
    const { db, people } = await open([entryNeedFor(event.id, unsynced)]);
    const claim = entryMemberId(event.id, unsynced, TEST_USER.id);
    expect(await claimRole(db, event.id, unsynced)).toEqual({ ok: true, id: claim });
    expect(await people(event.id)).toMatchObject([{ id: claim, role: unsynced, claimed: 1 }]);
  });
});

test("rescheduling copies a person and a need in the group's own role, and leaves out another group's", async () => {
  const stray = customRole(elsewhere.id);
  const { db, people, needs } = await open([
    entryMember(event.id, "with", { name: "Ines Varga" }, { role: INTERPRETER }),
    entryMember(event.id, "with", { name: "Lee Park" }, { role: stray }),
    entryNeedFor(event.id, INTERPRETER),
    entryNeedFor(event.id, stray),
  ]);
  const res = await rescheduleEvent(db, event.id, {
    occurredAt: new Date(Date.now() + 48 * 3_600_000).toISOString(),
    endsAt: null,
    allDay: false,
    keepOldAsCancelled: true,
  });
  if (!res.ok) throw new Error(res.error);
  expect(await people(res.id)).toMatchObject([{ role: INTERPRETER, name: "Ines Varga" }]);
  expect(await needs(res.id)).toEqual([{ id: entryNeedId(res.id, INTERPRETER), role: INTERPRETER }]);
});
