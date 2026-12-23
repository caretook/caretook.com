import type { HelpedBeforeRow } from "./assignees.sync";
import type { TodoRow } from "../todos/todos.sync";

import { PROVIDER_UNDO_ADD_METADATA } from "@caretook/data/domain";
import { describe, expect, test } from "vitest";
import { openDevice } from "../../../test/device";
import { entryMember, fx, hoursAgo, series, seriesRole, todo, TEST_GROUP } from "../../../test/fixtures";
import { linkMember } from "../timeline/entryMembers.sync";
import { undoEntryPerson } from "../timeline/entryPerson.sync";
import { readRows } from "../timeline/timeline.sync";
import { undoTodoPerson } from "../todos/todoPeople.sync";
import { todoQuery, updateTodo } from "../todos/todos.sync";
import { addAndAssign, helpedBeforeQuery } from "./assignees.sync";
import { providerQuery, updateProvider } from "./providers.sync";

// Saving a typed name as a person with a todo, and taking both back.

const TODO = "3c0e7a12-4b9d-4d3e-9f26-1a8b3c5d7e01";
const OTHER = "3c0e7a12-4b9d-4d3e-9f26-1a8b3c5d7e02";
const SAM = fx.person({ id: "3c0e7a12-4b9d-4d3e-9f26-1a8b3c5d7e03", name: "Sam Okafor" });
const VISIT = fx.event({ title: "Heart check" });
const WEEKLY = series({ title: "Heart check" });
const person = (n: number, name: string, v: Parameters<typeof fx.provider>[0] = {}) =>
  fx.provider({ id: `3c0e7a12-4b9d-4d3e-9f26-1a8b3c5d8e0${n}`, type: "person", name, ...v });

const setup = async () => {
  const device = await openDevice({ fixtures: [SAM, todo({ id: TODO }), todo({ id: OTHER })] });
  const { db } = device;
  const saved = await addAndAssign(db, TEST_GROUP.id, "Dee Alvarez", (newPerson) =>
    updateTodo(db, TODO, { newPerson }),
  );
  if (!saved.ok) throw new Error(saved.error);
  const { person: dee } = saved;
  const state = async () => {
    const [who] = await readRows<{ deleted_at: string | null }>(db, providerQuery(dee.id));
    const [row] = await readRows<TodoRow>(db, todoQuery(TODO));
    return { gone: !!who?.deleted_at, contact: row?.contact_id ?? null, member: row?.assignee_id ?? null };
  };
  return { device, db, dee, state };
};

test("one tap saves the person and assigns them, the person first in one write", async () => {
  const { device, dee, state } = await setup();
  expect(await state()).toEqual({ gone: false, contact: dee.id, member: null });
  const ops = await device.queued();
  expect(ops.map(({ op, type }) => [op, type])).toEqual([
    ["PUT", "provider"],
    ["PATCH", "todo"],
  ]);
});

test("a refused assignment saves no one", async () => {
  const { db } = await setup();
  const people = () => readRows(db, { sql: "SELECT id FROM provider", params: [] });
  const before = await people();
  const refused = await addAndAssign(db, TEST_GROUP.id, "Bea Lund", (newPerson) =>
    updateTodo(db, crypto.randomUUID(), { newPerson }),
  );
  expect(refused.ok).toBe(false);
  expect(await people()).toEqual(before);
});

describe("Undo", () => {
  test("takes back both", async () => {
    const { device, db, dee, state } = await setup();
    expect(await undoTodoPerson(db, TODO, dee)).toEqual({ ok: true });
    expect(await state()).toEqual({ gone: true, contact: null, member: null });
    // Flagged, for the server to judge by what this device hasn't synced.
    expect((await device.queued()).at(-1)).toMatchObject({
      type: "provider",
      metadata: PROVIDER_UNDO_ADD_METADATA,
    });
  });

  test("keeps a person edited since", async () => {
    const { db, dee, state } = await setup();
    await updateProvider(db, dee.id, { phones: [{ label: "Mobile", number: "(555) 010-6000" }] });
    await undoTodoPerson(db, TODO, dee);
    expect(await state()).toEqual({ gone: false, contact: null, member: null });
  });

  test("keeps a person given something else since", async () => {
    const { db, dee, state } = await setup();
    await updateTodo(db, OTHER, { contactId: dee.id });
    await undoTodoPerson(db, TODO, dee);
    expect(await state()).toEqual({ gone: false, contact: null, member: null });
  });

  test("keeps a person given a place since", async () => {
    const { db, dee, state } = await setup();
    expect((await updateProvider(db, dee.id, { newPlaces: ["Harbor Clinic"] })).ok).toBe(true);
    await undoTodoPerson(db, TODO, dee);
    expect(await state()).toEqual({ gone: false, contact: null, member: null });
  });

  test("leaves who the todo was given to since", async () => {
    const { db, dee, state } = await setup();
    await updateTodo(db, TODO, { assigneeId: SAM.id });
    await undoTodoPerson(db, TODO, dee);
    expect(await state()).toEqual({ gone: true, contact: null, member: SAM.id });
  });

  test("clears nothing when another person has it by the time it writes", async () => {
    const { db, dee, state } = await setup();
    expect(await updateTodo(db, TODO, { contactId: null, whileContactId: SAM.id })).toMatchObject({
      ok: true,
    });
    expect(await state()).toEqual({ gone: false, contact: dee.id, member: null });
  });
});

describe("Undo of a new person's role on an entry", () => {
  const drive = async () => {
    const device = await openDevice({ fixtures: [SAM, VISIT] });
    const { db } = device;
    const saved = await addAndAssign(db, TEST_GROUP.id, "Dee Alvarez", (newPerson) =>
      linkMember(db, VISIT.id, "driver", { newPerson }),
    );
    if (!saved.ok) throw new Error(saved.error);
    const people = async () =>
      (await device.query<{ id: string }>("SELECT id FROM provider WHERE deleted_at IS NULL")).map(
        (row) => row.id,
      );
    const removals = async () =>
      (await device.queued()).filter(({ op, type }) => op === "DELETE" && type === "timeline_entry_member");
    return { db, saved, people, removals };
  };

  test("takes back both", async () => {
    const { db, saved, people } = await drive();
    expect(await undoEntryPerson(db, saved.person, { ids: [saved.id] })).toEqual({ ok: true });
    expect(await people()).toEqual([]);
  });

  test("another writer filled it with them too: the Undo still goes up, and the person stays", async () => {
    const { db, saved, people, removals } = await drive();
    await db.powersync.execute("UPDATE timeline_entry_member SET updated_by = ? WHERE id = ?", [
      SAM.id,
      saved.id,
    ]);
    expect(await undoEntryPerson(db, saved.person, { ids: [saved.id] })).toEqual({ ok: true });
    expect(await removals()).toHaveLength(1);
    expect(await people()).toEqual([saved.person.id]);
  });
});

test("who helped: the last given something first, then the rest by name; no place, past or deleted one", async () => {
  const [early, late, never, past, gone, weekly] = [
    person(1, "Bob Kowalski"),
    person(2, "Carla Nguyen", { type: "aide" }),
    person(3, "Ada Finch", { type: "friend" }),
    person(4, "Hal Stone", { status: "past" }),
    person(5, "Ivy Moss", { deletedAt: hoursAgo(1) }),
    person(7, "Lou Marsh"),
  ];
  const { db } = await openDevice({
    fixtures: [
      [early, late, never, past, gone, weekly, person(6, "Corner Pharmacy", { type: "pharmacy" })],
      // Edited since, which is no help given.
      todo({ contactId: early.id, createdAt: hoursAgo(48), updatedAt: hoursAgo(1) }),
      VISIT,
      entryMember(VISIT.id, "driver", { contactId: late.id }, { createdAt: hoursAgo(2) }),
      [WEEKLY, seriesRole(WEEKLY.id, "driver", { contactId: weekly.id, createdAt: hoursAgo(1) })],
    ],
  });
  const rows = await readRows<HelpedBeforeRow>(db, helpedBeforeQuery(TEST_GROUP.id));
  expect(rows.map((r) => [r.name, !!r.helped_at])).toEqual([
    ["Lou Marsh", true],
    ["Carla Nguyen", true],
    ["Bob Kowalski", true],
    ["Ada Finch", false],
  ]);
});
