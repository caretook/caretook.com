import type { Api } from "./testing";

import { entryMemberService, getDb, medicationService, timelineEntryService } from "@caretook/data";
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { createWorld, ok } from "../../data/test/fixtures";
import { clientFor, deleteOp, outcomes, patchOp, sqliteTime } from "./testing";

// sync.upload for the typed names on an entry, over its delete and Undo, as a
// device queues them: the delete blanks them (and the device's own blanking
// PATCH writes nothing), the Undo PATCHes the entry, then each name. A name
// comes back only for the member whose restore is the entry's last change;
// any other PATCH of it is applied and writes nothing. Names are made up.

const TABLE = "timeline_entry_member";
const AT = "2026-11-17T12:00:00.000Z";

const setup = async () => {
  const world = await createWorld({
    members: ["caretaker", "admin", "viewer", "easy_helper"],
    extras: ["outsider"],
  });
  const { u, group } = world;
  const note = async (by: { ctx: typeof u.owner.ctx }) =>
    ok(
      await timelineEntryService.create(by.ctx, {
        groupId: group.id,
        kind: "note",
        title: "Garden walk",
        occurredAt: AT,
        timeZone: "America/Los_Angeles",
      }),
    )!.id;
  const add = async (entryId: string, name: string, role: "with" | "phoneSupport" | "gave" = "with") =>
    ok(await entryMemberService.link(u.caretaker.ctx, { groupId: group.id, entryId, role, name }))!.id;
  const nameOf = async (id: string) =>
    (
      await getDb().$client.query<{ name: string; updated_by: string }>(
        "SELECT name, updated_by FROM timeline_entry_member WHERE id = $1",
        [id],
      )
    ).rows[0];
  return {
    ...world,
    note,
    add,
    nameOf,
    caretaker: clientFor(u.caretaker.ctx.authUser),
    admin: clientFor(u.admin.ctx.authUser),
    viewer: clientFor(u.viewer.ctx.authUser),
    easyHelper: clientFor(u.easy_helper.ctx.authUser),
    outsider: clientFor(u.outsider.ctx.authUser),
  };
};

type Kept = { id: string; name: string };

const namePatch = ({ id, name }: Kept, write?: number) => patchOp(TABLE, id, { name }, write);

/** A delete's ops: the entry, then each name blanked. */
const deleteOps = (entryId: string, names: Kept[], write = 1) => [
  patchOp(
    "timeline_entry",
    entryId,
    { deleted_at: sqliteTime(), title: null, updated_at: sqliteTime() },
    write,
  ),
  ...names.map(({ id }) => namePatch({ id, name: "" }, write)),
];

/** Its Undo's ops: the entry, then each name. */
const undoOps = (entryId: string, names: Kept[], write = 2) => [
  patchOp(
    "timeline_entry",
    entryId,
    { deleted_at: null, title: "Garden walk", updated_at: sqliteTime() },
    write,
  ),
  ...names.map((kept) => namePatch(kept, write)),
];

const applies = async (api: Api, ops: Parameters<typeof outcomes>[1]) =>
  expect(await outcomes(api, ops)).toEqual(ops.map(() => "applied"));

describe("sync.upload: the typed names over a delete and its Undo", () => {
  it("a writer's Undo puts every name back, uploaded apart from the delete or in one batch", async () => {
    const { u, note, add, nameOf, caretaker } = await setup();
    const id = await note(u.owner);
    const names = [
      { id: await add(id, "Judy Lark"), name: "Judy Lark" },
      { id: await add(id, "Mark Lark", "phoneSupport"), name: "Mark Lark" },
    ];
    await applies(caretaker, deleteOps(id, names));
    for (const kept of names) expect(await nameOf(kept.id)).toMatchObject({ name: "" });
    await applies(caretaker, undoOps(id, names));
    for (const kept of names)
      expect(await nameOf(kept.id)).toEqual({ name: kept.name, updated_by: u.caretaker.user.id });

    // Undone before the delete was uploaded: both writes in one batch.
    await applies(caretaker, [...deleteOps(id, names, 3), ...undoOps(id, names, 4)]);
    for (const kept of names) expect(await nameOf(kept.id)).toMatchObject({ name: kept.name });
  });

  it("an Easy helper's Undo of their own entry does too", async () => {
    const { u, note, add, nameOf, easyHelper } = await setup();
    const id = await note(u.easy_helper);
    const names = [{ id: await add(id, "Judy Lark"), name: "Judy Lark" }];
    await applies(easyHelper, deleteOps(id, names));
    expect(await nameOf(names[0]!.id)).toMatchObject({ name: "" });
    await applies(easyHelper, undoOps(id, names));
    expect(await nameOf(names[0]!.id)).toMatchObject({ name: "Judy Lark" });
  });

  it("a round's Undo puts back the names on every dose", async () => {
    const { u, group, add, nameOf, caretaker } = await setup();
    const medication = ok(
      await medicationService.create(u.caretaker.ctx, {
        groupId: group.id,
        name: "Lisinopril",
        schedule: { type: "asNeeded" },
      } as never),
    )!;
    const details = {
      medicationId: medication.id,
      status: "given" as const,
      amount: "1 tablet",
      passLogId: randomUUID(),
    };
    const doses: (Kept & { entryId: string })[] = [];
    for (const name of ["Judy Lark", "Mark Lark"]) {
      const dose = ok(
        await timelineEntryService.create(u.caretaker.ctx, {
          groupId: group.id,
          kind: "dose",
          occurredAt: AT,
          timeZone: "America/Los_Angeles",
          details,
        } as never),
      )!;
      doses.push({ entryId: dose.id, id: await add(dose.id, name, "gave"), name });
    }
    const patchDose = (entryId: string, data: Record<string, unknown>, write: number) =>
      patchOp("timeline_entry", entryId, { ...data, updated_at: sqliteTime() }, write);
    // The delete: every dose, then every name. The Undo: each dose, then its names.
    await applies(caretaker, [
      ...doses.map((d) => patchDose(d.entryId, { deleted_at: sqliteTime() }, 1)),
      ...doses.map(({ id }) => namePatch({ id, name: "" }, 1)),
    ]);
    for (const d of doses) expect(await nameOf(d.id)).toMatchObject({ name: "" });
    await applies(
      caretaker,
      doses.flatMap((d) => [
        patchDose(d.entryId, { deleted_at: null, details: JSON.stringify(details) }, 2),
        namePatch(d, 2),
      ]),
    );
    for (const d of doses) expect(await nameOf(d.id)).toMatchObject({ name: d.name });
  });

  it("a member who didn't restore the entry changes nothing, nor does anyone while it's deleted", async () => {
    const { u, note, add, nameOf, ...w } = await setup();
    const id = await note(u.easy_helper);
    const kept = { id: await add(id, "Judy Lark"), name: "Judy Lark" };
    await applies(w.caretaker, deleteOps(id, [kept]));
    // Deleted: not its deleter's, nor another member's, whose whole Undo changes nothing.
    await applies(w.caretaker, [namePatch(kept)]);
    for (const api of [w.admin, w.easyHelper, w.viewer]) await applies(api, undoOps(id, [kept]));
    expect(await nameOf(kept.id)).toMatchObject({ name: "" });

    await applies(w.caretaker, undoOps(id, []));
    for (const api of [w.admin, w.easyHelper, w.viewer, w.outsider]) await applies(api, [namePatch(kept)]);
    expect(await nameOf(kept.id)).toMatchObject({ name: "" });

    // Changed by someone else since: no longer the caretaker's restore.
    await applies(w.admin, [patchOp("timeline_entry", id, { title: "Long walk", updated_at: sqliteTime() })]);
    await applies(w.caretaker, [namePatch(kept)]);
    expect(await nameOf(kept.id)).toMatchObject({ name: "" });
  });

  it("no longer their entry to change: a member made a viewer since restores nothing", async () => {
    const { u, group, note, add, nameOf, caretaker } = await setup();
    const id = await note(u.owner);
    const kept = { id: await add(id, "Judy Lark"), name: "Judy Lark" };
    await applies(caretaker, [...deleteOps(id, [kept]), ...undoOps(id, [])]);
    await getDb().$client.query(
      "UPDATE care_group_member SET role = 'viewer' WHERE group_id = $1 AND user_id = $2",
      [group.id, u.caretaker.user.id],
    );
    await applies(caretaker, [namePatch(kept)]);
    expect(await nameOf(kept.id)).toMatchObject({ name: "" });
  });

  it("writes nothing for a blanking, a rename, a replay, a blank or long name and a row that's gone", async () => {
    const { u, note, add, nameOf, caretaker } = await setup();
    const id = await note(u.caretaker);
    const kept = { id: await add(id, "Judy Lark"), name: "Judy Lark" };
    const name = async () => (await nameOf(kept.id))?.name;
    // Live, and the caretaker's own last change: still no edit by PATCH.
    for (const to of ["", "  ", "Mark Lark"]) await applies(caretaker, [namePatch({ ...kept, name: to })]);
    expect(await name()).toBe("Judy Lark");

    await applies(caretaker, [...deleteOps(id, [kept]), ...undoOps(id, [])]);
    for (const to of ["", "  ", "J".repeat(121)])
      await applies(caretaker, [namePatch({ ...kept, name: to })]);
    await applies(caretaker, [patchOp(TABLE, kept.id, { name: null })]);
    expect(await name()).toBe("");
    await applies(caretaker, [namePatch(kept), namePatch({ ...kept, name: "Mark Lark" })]);
    expect(await name()).toBe("Judy Lark");

    await applies(caretaker, [deleteOp(TABLE, kept.id), namePatch(kept)]);
    expect(await nameOf(kept.id)).toBeUndefined();
  });

  it("leaves a member's row as it is", async () => {
    const { u, group, note, nameOf, caretaker } = await setup();
    const id = await note(u.caretaker);
    const userId = u.viewer.user.id;
    const row = ok(
      await entryMemberService.link(u.caretaker.ctx, {
        groupId: group.id,
        entryId: id,
        role: "with",
        userId,
      }),
    )!;
    await applies(caretaker, [...deleteOps(id, []), ...undoOps(id, [{ id: row.id, name: "Judy Lark" }])]);
    expect(await nameOf(row.id)).toMatchObject({ name: null });
  });
});
