import type { CustomRole, EntryRole } from "@caretook/data/domain";
import type { EntryMemberRole } from "@caretook/data/schema";
import type { EntryMemberRow } from "./entryMembers.sync";
import type { EntryNeedRow } from "./entryNeeds.sync";
import type { BuiltInRoleRow, GroupRoleRow } from "./groupRoles.sync";

import { customRole } from "@caretook/data/domain";
import {
  builtInRoleRowId,
  entryMemberId,
  entryNeedId,
  groupRoleId,
  hereOnlyRoleId,
} from "@caretook/data/schema";
import { describe, expect, test } from "vitest";
import { page } from "vitest/browser";
import { openDevice, renderWithDevice } from "../../../test/device";
import {
  entryMember,
  entryNeed,
  fx,
  groupRole,
  hoursAgo,
  newId,
  TEST_GROUP,
  TEST_USER,
} from "../../../test/fixtures";
import { rescheduleEvent } from "../appointments/appointments.sync";
import { claimRole } from "./entryClaims.sync";
import { roleText } from "./entryMembersText";
import { entryMembersQuery, linkMember, restoreMember, unlinkMember } from "./entryMembers.sync";
import { addNeed, needsQuery } from "./entryNeeds.sync";
import {
  fitsEntry,
  groupRoleFor,
  groupRolesQuery,
  hiddenBuiltInsQuery,
  hiddenRolesOf,
  renameGroupRole,
  setRoleHidden,
  useGroupRoles,
  useHiddenRoles,
} from "./groupRoles.sync";
import { readRows } from "./timeline.sync";

// A group's own role, written on the device: a person in one, a claim of one
// and a need for one take it on an event only, as the server does, and a
// reschedule copies them. Every name is made up.

const interpreter = groupRole("Interpreter");
const INTERPRETER = customRole(interpreter.id);
const elsewhere = groupRole("Night sitter", { groupId: newId() });

const event = fx.event({ occurredAt: hoursAgo(2) });
const note = fx.note({ occurredAt: hoursAgo(1) });
const dose = fx.dose({ medicationId: newId(), status: "given" });

/** A need in any stored role (the fixture's id derived from it). */
const entryNeedFor = (entryId: string, role: string) =>
  entryNeed(entryId, "going", { id: entryNeedId(entryId, role as CustomRole), role });

type DeviceOptions = Parameters<typeof renderWithDevice>[0];

const open = async (
  fixtures: DeviceOptions["fixtures"] = [],
  options: Pick<DeviceOptions, "element" | "role"> = {},
) => {
  const { element, role } = options;
  const world = { role, fixtures: [interpreter, elsewhere, event, note, dose, fixtures] };
  const device = element ? await renderWithDevice({ element, ...world }) : await openDevice(world);
  const { db, queued } = device;
  const people = (id: string) => readRows<EntryMemberRow>(db, entryMembersQuery(id));
  const needs = (id: string) => readRows<EntryNeedRow>(db, needsQuery(id));
  const writes = async (type: string) => (await queued()).filter((w) => w.type === type);
  return { db, people, needs, writes, queued };
};

/** A reschedule's new time. */
const twoDaysOn = new Date(Date.now() + 48 * 3_600_000).toISOString();

const aboutRole: unknown = expect.stringMatching(/role/);
const refused: unknown = expect.objectContaining({ ok: false, error: aboutRole });

describe("a person in a group's own role", () => {
  test("on an event: a member gets the derived id, a typed name a row", async () => {
    const entryId = event.id;
    const { db, people, writes } = await open();
    const id = entryMemberId(entryId, INTERPRETER, TEST_USER.id);
    expect(await linkMember(db, entryId, INTERPRETER, { userId: TEST_USER.id })).toEqual({
      ok: true,
      id,
      created: true,
    });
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

  test("is refused on a note and a dose, for an unknown role and for another group's", async () => {
    const { db, writes } = await open();
    const judy = { name: "Judy Lark" };
    for (const entry of [note, dose])
      expect(await linkMember(db, entry.id, INTERPRETER, judy), entry.id).toEqual(refused);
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
    occurredAt: twoDaysOn,
    endsAt: null,
    allDay: false,
    keepOldAsCancelled: true,
  });
  if (!res.ok) throw new Error(res.error);
  expect(await people(res.id)).toMatchObject([{ role: INTERPRETER, name: "Ines Varga" }]);
  expect(await needs(res.id)).toEqual([{ id: entryNeedId(res.id, INTERPRETER), role: INTERPRETER }]);
});

test("rescheduling gives the new event its own rows for the old one's here-only roles, held and needed", async () => {
  const hereOnly = (name: string, entryId: string) =>
    groupRole(name, { id: hereOnlyRoleId(TEST_GROUP.id, entryId, name), entryId });
  const ride = hereOnly("Ride Home", event.id);
  const reader = hereOnly("Sign Reader", event.id);
  const RIDE = customRole(ride.id);
  const READER = customRole(reader.id);
  const { db, people, needs, queued } = await open([
    ride,
    reader,
    entryMember(event.id, "with", { name: "Ines Varga" }, { role: RIDE }),
    entryNeedFor(event.id, READER),
  ]);
  const res = await rescheduleEvent(db, event.id, {
    occurredAt: twoDaysOn,
    endsAt: null,
    allDay: false,
    keepOldAsCancelled: true,
  });
  if (!res.ok) throw new Error(res.error);

  const newRide = hereOnlyRoleId(TEST_GROUP.id, res.id, "Ride Home");
  const newReader = hereOnlyRoleId(TEST_GROUP.id, res.id, "Sign Reader");
  const rows = await readRows<GroupRoleRow>(db, groupRolesQuery(TEST_GROUP.id));
  expect(rows.filter((r) => r.entry_id === res.id).map((r) => [r.id, r.name])).toEqual([
    [newRide, "Ride Home"],
    [newReader, "Sign Reader"],
  ]);
  expect(await people(res.id)).toMatchObject([{ role: customRole(newRide), name: "Ines Varga" }]);
  const newNeed = customRole(newReader);
  expect(await needs(res.id)).toEqual([{ id: entryNeedId(res.id, newNeed), role: newNeed }]);

  // The old event keeps its own roles, people and needs.
  expect(rows.filter((r) => r.entry_id === event.id).map((r) => r.id)).toEqual([ride.id, reader.id]);
  expect(await people(event.id)).toMatchObject([{ role: RIDE, name: "Ines Varga" }]);
  expect(await needs(event.id)).toEqual([{ id: entryNeedId(event.id, READER), role: READER }]);

  // Each new role uploads after the new event and before what holds it.
  const ids = (await queued()).map((w) => w.id);
  expect(ids.indexOf(res.id)).toBeLessThan(ids.indexOf(newRide));
  expect(ids.indexOf(newRide)).toBeLessThan(ids.indexOf((await people(res.id))[0]?.id ?? ""));
  expect(ids.indexOf(newReader)).toBeLessThan(ids.indexOf(entryNeedId(res.id, newNeed)));
});

describe("renaming and hiding a role", () => {
  const groupId = TEST_GROUP.id;
  const owner = { id: groupId, role: "owner" };
  const label = (role: EntryMemberRole) => roleText(role, undefined);
  const driverRow = builtInRoleRowId(groupId, "driver");
  const nightSitter = groupRole("Night sitter");
  const roles = (db: Awaited<ReturnType<typeof open>>["db"]) =>
    readRows<GroupRoleRow>(db, groupRolesQuery(groupId));
  const builtIns = (db: Awaited<ReturnType<typeof open>>["db"]) =>
    readRows<BuiltInRoleRow>(db, hiddenBuiltInsQuery(groupId));

  test("an owner renames a role under its id, and hides one of the group's and a built-in", async () => {
    const { db, writes } = await open([nightSitter]);
    expect(await renameGroupRole(db, owner, interpreter.id, "  Sign   interpreter ", label)).toEqual({
      ok: true,
    });
    expect(await setRoleHidden(db, owner, customRole(nightSitter.id), true)).toEqual({ ok: true });
    expect(await setRoleHidden(db, owner, "driver", true)).toEqual({ ok: true });
    expect(await roles(db)).toEqual([
      { id: nightSitter.id, name: "Night sitter", hidden: 1, entry_id: null },
      { id: interpreter.id, name: "Sign interpreter", hidden: 0, entry_id: null },
    ]);
    expect(await builtIns(db)).toEqual([{ id: driverRow, builtin: "driver", hidden: 1 }]);
    expect(await writes("group_role")).toMatchObject([
      { op: "PATCH", id: interpreter.id, data: { name: "Sign interpreter" } },
      { op: "PATCH", id: nightSitter.id, data: { hidden: 1 } },
      {
        op: "PUT",
        id: driverRow,
        data: { group_id: groupId, builtin: "driver", hidden: 1, name: "Driver", created_by: TEST_USER.id },
      },
    ]);
  });

  test("an admin may too", async () => {
    const { db } = await open([], { role: "admin" });
    const admin = { id: groupId, role: "admin" };
    expect(await renameGroupRole(db, admin, interpreter.id, "Sign interpreter", label)).toEqual({ ok: true });
    expect(await setRoleHidden(db, admin, "going", true)).toEqual({ ok: true });
  });

  test.each(["caretaker", "viewer"] as const)("a %s's call writes nothing", async (role) => {
    const { db, writes } = await open([], { role });
    const group = { id: groupId, role };
    expect(await renameGroupRole(db, group, interpreter.id, "Sign interpreter", label)).toMatchObject({
      ok: false,
    });
    for (const one of [INTERPRETER, "driver"] as const)
      expect(await setRoleHidden(db, group, one, true), one).toMatchObject({ ok: false });
    expect(await roles(db)).toEqual([{ id: interpreter.id, name: "Interpreter", hidden: 0, entry_id: null }]);
    expect(await builtIns(db)).toEqual([]);
    expect(await writes("group_role")).toEqual([]);
  });

  test("hiding Going twice, or twice at once, leaves one row; showing it again keeps it", async () => {
    const { db, writes } = await open();
    expect(await setRoleHidden(db, owner, "going", true)).toEqual({ ok: true });
    expect(await setRoleHidden(db, owner, "going", true)).toEqual({ ok: true });
    await Promise.all([setRoleHidden(db, owner, "driver", true), setRoleHidden(db, owner, "driver", true)]);
    const going = builtInRoleRowId(groupId, "going");
    expect(await builtIns(db)).toEqual([
      { id: driverRow, builtin: "driver", hidden: 1 },
      { id: going, builtin: "going", hidden: 1 },
    ]);
    expect((await writes("group_role")).map((w) => [w.op, w.id])).toEqual([
      ["PUT", going],
      ["PUT", driverRow],
    ]);
    expect(await setRoleHidden(db, owner, "going", false)).toEqual({ ok: true });
    expect(await builtIns(db)).toContainEqual({ id: going, builtin: "going", hidden: 0 });
  });

  test("showing a built-in that was never hidden writes nothing; one that can't be hidden is refused", async () => {
    const { db, writes } = await open();
    expect(await setRoleHidden(db, owner, "phoneSupport", false)).toEqual({ ok: true });
    expect(await setRoleHidden(db, owner, "gave", true)).toMatchObject({ ok: false });
    expect(await setRoleHidden(db, owner, customRole(newId()), true)).toMatchObject({ ok: false });
    expect(await writes("group_role")).toEqual([]);
  });

  test("a clashing rename is refused with a reason, and writes nothing", async () => {
    const { db, writes } = await open([nightSitter]);
    for (const name of ["NIGHT  sitter", "driver", label("phoneSupport"), label("with"), "", "x".repeat(41)])
      expect(await renameGroupRole(db, owner, interpreter.id, name, label), name).toEqual({
        ok: false,
        error: expect.any(String) as unknown,
        issues: [{ path: "name", message: expect.any(String) as unknown }],
      });
    expect(await renameGroupRole(db, owner, driverRow, "Chauffeur", label)).toMatchObject({ ok: false });
    expect(await writes("group_role")).toEqual([]);
    // Its own name in another case is no clash.
    expect(await renameGroupRole(db, owner, interpreter.id, "INTERPRETER", label)).toEqual({ ok: true });
  });

  test("typing a hidden role's name or a renamed role's first name picks that role", async () => {
    const { db } = await open([nightSitter]);
    await setRoleHidden(db, owner, customRole(nightSitter.id), true);
    await renameGroupRole(db, owner, interpreter.id, "Sign interpreter", label);
    const rows = await roles(db);
    const typed = (name: string) => groupRoleFor("event", name, rows, label, groupId);
    expect(typed("night sitter")).toMatchObject({ type: "group", row: { id: nightSitter.id, hidden: 1 } });
    expect(typed(" interpreter ")).toMatchObject({ type: "group", row: { id: interpreter.id } });
    expect(typed("sign interpreter")).toMatchObject({ type: "group", row: { id: interpreter.id } });
    expect(typed("Cook")).toEqual({ type: "new", name: "Cook" });
    expect(groupRoleId(groupId, "Interpreter")).toBe(interpreter.id);
  });

  test("a hidden then shown Driver is no role: none listed, none hidden, and it fits no entry", async () => {
    const Roles = () => {
      const hidden = useHiddenRoles(groupId);
      return (
        <>
          <ul aria-label="Roles">
            {useGroupRoles(groupId).map(({ id, name }) => (
              <li key={id}>{name}</li>
            ))}
          </ul>
          <p>Hidden: {[...hidden].join(", ") || "none"}</p>
        </>
      );
    };
    const { db, people } = await open([], { element: <Roles /> });
    await setRoleHidden(db, owner, "driver", true);
    await expect.element(page.getByText("Hidden: driver")).toBeVisible();
    await setRoleHidden(db, owner, "driver", false);
    await expect.element(page.getByText("Hidden: none")).toBeVisible();
    expect(
      page
        .getByRole("listitem")
        .elements()
        .map((li) => li.textContent),
    ).toEqual(["Interpreter"]);
    const asRole = customRole(driverRow);
    expect(await fitsEntry(db.drizzle, { id: event.id, kind: "event", groupId }, asRole)).toBe(false);
    expect(await linkMember(db, event.id, asRole, { name: "Judy Lark" })).toEqual(refused);
    expect(await people(event.id)).toEqual([]);
  });

  test("hiddenRolesOf: the hidden ones, a built-in by its word", () => {
    const own = (id: string, hidden: number) => ({ id, hidden });
    const builtIn = (builtin: string, hidden: number): BuiltInRoleRow => ({ id: newId(), builtin, hidden });
    const hidden = hiddenRolesOf(
      [own(interpreter.id, 1), own(nightSitter.id, 0)],
      [builtIn("driver", 1), builtIn("going", 0), builtIn("someday", 1)],
    );
    expect([...hidden].sort()).toEqual(([INTERPRETER, "driver"] as EntryRole[]).sort());
    expect(hiddenRolesOf([], [])).toEqual(new Set());
  });
});
