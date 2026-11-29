import { noteDocumentService, timelineEntryService, todoService } from "@caretook/data";
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { createWorld, newYDoc, ok, typeParagraph } from "../../data/test/fixtures";
import { clientFor, outcomes, patchOp, putOp, sqliteTime } from "./testing";

// sync.upload of an Undo of one's own delete: a PATCH clearing `deleted_at`
// with the content the device kept reaches the spec's `restore`
// (`timelineEntryService.restoreOwn`), and the note's document comes back as
// the `note_update` queued after it. A refused restore is applied, unwritten.

const AT = "2026-11-17T12:00:00.000Z";

describe("sync.upload: an Undo of one's own delete", () => {
  it("brings a note back, then its document; another member's Undo changes nothing", async () => {
    const { u, group } = await createWorld();
    const caretaker = clientFor(u.caretaker.ctx.authUser);
    const admin = clientFor(u.admin.ctx.authUser);
    const note = ok(
      await timelineEntryService.create(u.caretaker.ctx, {
        groupId: group.id,
        kind: "note",
        title: "Slept well",
        occurredAt: AT,
        timeZone: "America/Los_Angeles",
      }),
    )!;
    ok(await noteDocumentService.create(u.caretaker.ctx, { id: note.id, groupId: group.id }));
    const kept = typeParagraph(newYDoc(), "Up once at 3am");
    const stored = async () =>
      ok(await timelineEntryService.getById(u.owner.ctx, note.id, { includeDeleted: true }))!;

    expect(
      await outcomes(caretaker, [
        patchOp("timeline_entry", note.id, { deleted_at: sqliteTime(), updated_at: sqliteTime() }),
      ]),
    ).toEqual(["applied"]);
    expect((await stored()).title).toBeNull();

    const undo = patchOp("timeline_entry", note.id, {
      deleted_at: null,
      title: "Slept well",
      updated_at: sqliteTime(),
    });
    const documentBack = () =>
      putOp("note_update", randomUUID(), { group_id: group.id, document_id: note.id, data: kept });

    // Not theirs to undo: applied, so the queue drains, and still deleted.
    expect(await outcomes(admin, [undo])).toEqual(["applied"]);
    expect((await stored()).deletedAt).not.toBeNull();

    // The device's one local transaction: the restore, then the kept document.
    expect(await outcomes(caretaker, [undo, documentBack()])).toEqual(["applied", "applied"]);
    expect(await stored()).toMatchObject({ deletedAt: null, title: "Slept well" });
    expect(ok(await noteDocumentService.currentText(u.viewer.ctx, note.id))).toBe("Up once at 3am");

    // A replayed Undo onto the live row writes nothing.
    expect(await outcomes(caretaker, [{ ...undo, data: { ...undo.data, title: "Something else" } }])).toEqual(
      ["applied"],
    );
    expect((await stored()).title).toBe("Slept well");
  });

  it("brings a todo back through restoreOwn, a viewer's Undo changes nothing", async () => {
    const { u, group } = await createWorld();
    const caretaker = clientFor(u.caretaker.ctx.authUser);
    const viewer = clientFor(u.viewer.ctx.authUser);
    const todo = ok(
      await todoService.create(u.caretaker.ctx, { groupId: group.id, title: "Call the pharmacy" }),
    )!;
    ok(await todoService.remove(u.caretaker.ctx, todo.id));
    const stored = async () => ok(await todoService.getById(u.owner.ctx, todo.id, { includeDeleted: true }))!;
    const undo = patchOp("todo", todo.id, {
      deleted_at: null,
      title: "Call the pharmacy",
      updated_at: sqliteTime(),
    });

    expect(await outcomes(viewer, [undo])).toEqual(["applied"]);
    expect((await stored()).deletedAt).not.toBeNull();
    expect(await outcomes(caretaker, [undo])).toEqual(["applied"]);
    expect(await stored()).toMatchObject({ deletedAt: null, title: "Call the pharmacy" });
  });
});
