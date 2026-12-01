import type { Device } from "../../../test/device";

import { describe, expect, test } from "vitest";
import { renderWithDevice } from "../../../test/device";
import { entryMember, fx, hoursAgo, newId, TEST_USER } from "../../../test/fixtures";
import { removeDoses } from "../medications/medications.sync";
import { restorePassLog } from "../medications/passLogs.sync";
import { typedNames } from "./entryMemberNames.sync";
import { entryMembersQuery } from "./entryMembers.sync";
import { readRows, removeEntry, restoreEntry } from "./timeline.sync";

// The typed names on an entry, over its delete and Undo on the device, and
// the ops they queue: the delete blanks each name in its own transaction, the
// Undo PATCHes the entry and then each name, whether or not the delete was
// uploaded first. What the server does with them is
// syncEntryMembersUndo.int.test.ts's. Every name is made up.

const open = async (options: Pick<Parameters<typeof renderWithDevice>[0], "fixtures" | "role">) =>
  renderWithDevice({ element: <p>Device</p>, ...options });

/** The queued writes to the entries and their people, a local transaction at a time. */
const queuedWrites = async ({ db }: Pick<Device, "db">) => {
  const crud = (await db.powersync.getCrudBatch(200))?.crud ?? [];
  const writes = new Map<number | undefined, unknown[]>();
  for (const op of crud) {
    const ops = writes.get(op.transactionId) ?? [];
    ops.push(
      op.table === "timeline_entry_member"
        ? { op: op.op, id: op.id, data: op.opData }
        : { op: op.op, id: op.id, deleted: op.opData?.deleted_at != null },
    );
    writes.set(op.transactionId, ops);
  }
  return [...writes.values()];
};
const names = async ({ db }: Pick<Device, "db">, entryId: string) =>
  (await readRows<{ name: string | null }>(db, entryMembersQuery(entryId))).map((r) => r.name);
const patched = (id: string, name: string) => ({ op: "PATCH", id, data: { name } });
const entryPatch = (id: string, deleted: boolean) => ({ op: "PATCH", id, deleted });

describe("an entry's delete and Undo", () => {
  for (const role of ["caretaker", "easy_helper"] as const)
    test(`Undo before the delete uploads: blanked, then restored, each in its own write (${role})`, async () => {
      const note = fx.note({ occurredAt: hoursAgo(2), createdBy: TEST_USER.id });
      const judy = entryMember(note.id, "with", { name: "Judy Lark" });
      const mark = entryMember(note.id, "phoneSupport", { name: "Mark Lark" });
      const member = entryMember(note.id, "with", { userId: TEST_USER.id });
      const device = await open({ role, fixtures: [note, judy, mark, member] });

      const removed = await removeEntry(device.db, note.id);
      if (!removed.ok || !removed.kept) throw new Error("not removed");
      expect(await typedNames(device.db, [note.id])).toEqual([]);
      expect(await restoreEntry(device.db, removed.kept)).toEqual({ ok: true });

      const [deletion, undo, ...rest] = await queuedWrites(device);
      expect(rest).toEqual([]);
      expect(deletion).toHaveLength(3);
      expect(deletion?.[0]).toEqual(entryPatch(note.id, true));
      expect(deletion).toEqual(expect.arrayContaining([patched(judy.id, ""), patched(mark.id, "")]));
      expect(undo).toHaveLength(3);
      expect(undo?.[0]).toEqual(entryPatch(note.id, false));
      expect(undo).toEqual(
        expect.arrayContaining([patched(judy.id, "Judy Lark"), patched(mark.id, "Mark Lark")]),
      );
      expect((await names(device, note.id)).filter(Boolean).sort()).toEqual(["Judy Lark", "Mark Lark"]);
    });

  test("Undo leaves a name that isn't blank, and one taken off since, alone", async () => {
    const note = fx.note({ occurredAt: hoursAgo(2) });
    const judy = entryMember(note.id, "with", { name: "Judy Lark" });
    const mark = entryMember(note.id, "with", { name: "Mark Lark" });
    const device = await open({ fixtures: [note, judy, mark] });
    const removed = await removeEntry(device.db, note.id);
    if (!removed.ok || !removed.kept) throw new Error("not removed");
    await device.unsync([mark]);
    await device.sync([{ ...judy, row: { ...judy.row, name: "Judy L." } }]);
    expect(await restoreEntry(device.db, removed.kept)).toEqual({ ok: true });
    expect(await names(device, note.id)).toEqual(["Judy L."]);
  });

  test("an entry with no typed names queues only its own writes", async () => {
    const note = fx.note({ occurredAt: hoursAgo(2) });
    const device = await open({ fixtures: [note, entryMember(note.id, "with", { userId: TEST_USER.id })] });
    const removed = await removeEntry(device.db, note.id);
    if (!removed.ok || !removed.kept) throw new Error("not removed");
    await restoreEntry(device.db, removed.kept);
    expect(await queuedWrites(device)).toEqual([[entryPatch(note.id, true)], [entryPatch(note.id, false)]]);
  });
});

describe("a round's delete and Undo", () => {
  test("blank every dose's names, then put each back after its own dose", async () => {
    const med = fx.medication({ name: "Lisinopril" });
    const passLogId = newId();
    const details = { medicationId: med.id, status: "given" as const, amount: "1 tablet", passLogId };
    const doses = [1, 2].map((h) =>
      fx.dose({ medicationId: med.id, occurredAt: hoursAgo(h), details: JSON.stringify(details) }),
    );
    const people = doses.map((d, i) => entryMember(d.id, "gave", { name: ["Judy Lark", "Mark Lark"][i]! }));
    const device = await open({ fixtures: [med, doses, people] });
    const ids = doses.map((d) => d.id);
    const kept = await typedNames(device.db, ids);
    expect(kept.map((k) => k.name).sort()).toEqual(["Judy Lark", "Mark Lark"]);

    expect(await removeDoses(device.db, ids)).toEqual({ ok: true });
    expect(
      await restorePassLog(
        device.db,
        ids.map((id) => ({
          id,
          details: details as never,
          names: kept.filter((k) => k.entryId === id),
        })),
      ),
    ).toEqual({ ok: true });

    const [deletion, undo, ...rest] = await queuedWrites(device);
    expect(rest).toEqual([]);
    expect(deletion).toHaveLength(4);
    expect(deletion).toEqual(
      expect.arrayContaining([
        ...ids.map((id) => entryPatch(id, true)),
        ...people.map((p) => patched(p.id, "")),
      ]),
    );
    expect(undo).toEqual([
      entryPatch(ids[0]!, false),
      patched(people[0]!.id, "Judy Lark"),
      entryPatch(ids[1]!, false),
      patched(people[1]!.id, "Mark Lark"),
    ]);
    for (const [i, id] of ids.entries())
      expect(await names(device, id)).toEqual([["Judy Lark", "Mark Lark"][i]]);
  });
});
