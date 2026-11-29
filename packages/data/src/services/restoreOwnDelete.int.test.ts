import type { TimelineEntryCreateInput } from "../db";

import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { createWorld, newYDoc, ok, typeParagraph } from "../../test/fixtures";
import { getDb } from "../db";
import { timelineEntrySchema } from "../db/schema";
import { isError } from "../errors";
import { timelineEntryModel } from "../models";
import {
  medicationService,
  noteDocumentService,
  recordTagService,
  tagService,
  timelineEntryService,
} from ".";

// Undo of one's own delete on the server (`timelineEntryService.restoreOwn`,
// over the soft-delete model's `restoreOwnDelete`): the same row comes back
// with the content the device kept, only for the member who deleted it and
// only within their delete permission. Each test builds its own world.

const AT = "2026-11-17T12:00:00.000Z";
const ZONE = "America/Los_Angeles";
const codeOf = (res: unknown) => (isError(res) ? res.code : "ok");

const setup = async () => {
  const world = await createWorld({
    members: ["admin", "caretaker", "viewer", "easy_helper"],
    names: { easy_helper: "easy-helper" },
  });
  const { u, group } = world;
  const add = async (who: keyof typeof u, input: Partial<TimelineEntryCreateInput>) =>
    ok(
      await timelineEntryService.create(u[who].ctx, {
        groupId: group.id,
        occurredAt: AT,
        timeZone: ZONE,
        ...input,
      } as TimelineEntryCreateInput),
    )!;
  const stored = async (id: string) =>
    ok(await timelineEntryModel.getById(id, { authUser: u.owner.ctx.authUser, includeDeleted: true }))!;
  /** Record a delete as `who`'s, as the system: a delete their role no longer allows, or never did. */
  const deletedBy = (id: string, who: keyof typeof u) =>
    getDb()
      .update(timelineEntrySchema)
      .set({ updatedBy: u[who].user.id })
      .where(eq(timelineEntrySchema.id, id));
  return { ...world, add, stored, deletedBy };
};

describe("timelineEntryService.restoreOwn", () => {
  it("brings a caretaker's deleted note back with its title, tags and, appended after, its document's text", async () => {
    const { u, group, add, stored } = await setup();
    const note = await add("caretaker", { kind: "note", title: "Slept well" });
    ok(await noteDocumentService.create(u.caretaker.ctx, { id: note.id, groupId: group.id }));
    // The device's live document: what it encodes as one update before the delete.
    const ydoc = newYDoc();
    const typed = typeParagraph(ydoc, "Up once at 3am, back to sleep quickly");
    const append = () =>
      noteDocumentService.appendUpdate(u.caretaker.ctx, {
        id: randomUUID(),
        groupId: group.id,
        documentId: note.id,
        data: typed,
      });
    ok(await append());
    const tag = ok(await tagService.create(u.caretaker.ctx, { groupId: group.id, name: "Sleep" }))!;
    ok(await recordTagService.link(u.caretaker.ctx, { groupId: group.id, tagId: tag.id, entryId: note.id }));
    const before = await stored(note.id);

    ok(await timelineEntryService.remove(u.caretaker.ctx, note.id));
    expect((await stored(note.id)).title).toBeNull();
    // The document is emptied with the delete, and refuses updates while the entry is deleted.
    expect(codeOf(await append())).toBe("noteDocumentService:notFound");

    const back = ok(await timelineEntryService.restoreOwn(u.caretaker.ctx, note.id, { title: "Slept well" }));
    expect(back).toMatchObject({
      id: note.id,
      deletedAt: null,
      title: "Slept well",
      createdBy: u.caretaker.user.id,
      createdAt: before.createdAt,
      occurredAt: before.occurredAt,
    });
    // Restore first, then the kept document as an ordinary update.
    ok(await append());
    expect(ok(await noteDocumentService.currentText(u.viewer.ctx, note.id))).toBe(
      "Up once at 3am, back to sleep quickly",
    );
    const tags = ok(await recordTagService.listForRecord(u.owner.ctx, "entry", note.id)).data;
    expect(tags.map((t) => t.tagId)).toEqual([tag.id]);
  });

  it("brings an event back with its place and cancel reason, the kept columns as stored", async () => {
    const { u, add, stored } = await setup();
    const event = await add("caretaker", {
      kind: "event",
      title: "Dr. Lee visit",
      place: "Main St Clinic",
      endsAt: "2026-11-17T13:00:00.000Z",
    });
    ok(await timelineEntryService.remove(u.caretaker.ctx, event.id));
    expect((await stored(event.id)).place).toBeNull();

    ok(
      await timelineEntryService.restoreOwn(u.caretaker.ctx, event.id, {
        title: "Dr. Lee visit",
        place: "Main St Clinic",
        occurredAt: "2026-11-20T12:00:00.000Z",
      }),
    );
    const back = await stored(event.id);
    expect(back).toMatchObject({ deletedAt: null, title: "Dr. Lee visit", place: "Main St Clinic" });
    expect(new Date(back.occurredAt).toISOString()).toBe(AT);
  });

  it("still brings back a member's own dose, with the medication checked", async () => {
    const { u, group, add, stored } = await setup();
    const medication = ok(
      await medicationService.create(u.owner.ctx, {
        groupId: group.id,
        name: "Metformin",
        strength: "500 mg",
        schedule: { type: "scheduled", slots: [{ time: "08:00" }] },
      }),
    )!;
    const details = {
      medicationId: medication.id,
      status: "given",
      scheduledFor: "08:00",
      note: "With food",
    };
    const dose = await add("caretaker", { kind: "dose", details } as Partial<TimelineEntryCreateInput>);
    ok(await timelineEntryService.remove(u.caretaker.ctx, dose.id));
    expect((await stored(dose.id)).details).not.toHaveProperty("note");

    ok(await timelineEntryService.restoreOwn(u.caretaker.ctx, dose.id, { details } as never));
    expect(await stored(dose.id)).toMatchObject({ deletedAt: null, details, createdBy: u.caretaker.user.id });
  });

  it("changes nothing for another member's delete, a live entry or a viewer", async () => {
    const { u, add, stored, deletedBy } = await setup();
    const note = await add("caretaker", { kind: "note", title: "Ate lunch" });
    ok(await timelineEntryService.remove(u.caretaker.ctx, note.id));
    for (const who of ["owner", "admin", "viewer"] as const)
      expect(await timelineEntryService.restoreOwn(u[who].ctx, note.id, { title: "Ate lunch" })).toBeNull();
    expect((await stored(note.id)).deletedAt).not.toBeNull();

    const live = await add("caretaker", { kind: "note", title: "Walked" });
    expect(await timelineEntryService.restoreOwn(u.caretaker.ctx, live.id, { title: "Changed" })).toBeNull();
    expect((await stored(live.id)).title).toBe("Walked");

    // A viewer's own delete (a writer then, a viewer now) is outside their delete permission.
    const viewers = await add("caretaker", { kind: "note", title: "Napped" });
    ok(await timelineEntryService.remove(u.caretaker.ctx, viewers.id));
    await deletedBy(viewers.id, "viewer");
    expect(await timelineEntryService.restoreOwn(u.viewer.ctx, viewers.id, { title: "Napped" })).toBeNull();
    expect((await stored(viewers.id)).deletedAt).not.toBeNull();
  });

  it("lets an Easy helper bring back their own entry, not someone else's", async () => {
    const { u, add, stored, deletedBy } = await setup();
    const own = await add("easy_helper", { kind: "symptom", details: { name: "Headache" } });
    ok(await timelineEntryService.remove(u.easy_helper.ctx, own.id));
    ok(
      await timelineEntryService.restoreOwn(u.easy_helper.ctx, own.id, {
        details: { name: "Headache" },
      }),
    );
    expect(await stored(own.id)).toMatchObject({ deletedAt: null, details: { name: "Headache" } });

    // A caretaker's entry, its delete recorded as the helper's: outside their delete permission.
    const theirs = await add("caretaker", { kind: "symptom", details: { name: "Dizzy" } });
    ok(await timelineEntryService.remove(u.caretaker.ctx, theirs.id));
    await deletedBy(theirs.id, "easy_helper");
    expect(
      await timelineEntryService.restoreOwn(u.easy_helper.ctx, theirs.id, {
        details: { name: "Dizzy" },
      }),
    ).toBeNull();
    expect((await stored(theirs.id)).deletedAt).not.toBeNull();
  });
});
