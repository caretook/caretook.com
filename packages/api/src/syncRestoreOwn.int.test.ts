import {
  carePeriodService,
  careRecipientService,
  noteDocumentService,
  providerPlaceService,
  providerService,
  recipientAllergyService,
  timelineEntryService,
  todoService,
} from "@caretook/data";
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { createWorld, newYDoc, ok, typeParagraph } from "../../data/test/fixtures";
import { clientFor, outcomes, patchOp, putOp, sqliteTime } from "./testing";

// sync.upload of an Undo of one's own delete: a PATCH clearing `deleted_at`
// with the content the device kept reaches the spec's `restore` (each
// service's `restoreOwn`), and a record's document comes back as the
// `note_update` queued after it. A refused restore is applied, unwritten.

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

  it("brings a provider back, then its document; its practice deleted since comes back as none", async () => {
    const { u, group } = await createWorld();
    const caretaker = clientFor(u.caretaker.ctx.authUser);
    const admin = clientFor(u.admin.ctx.authUser);
    const practice = ok(
      await providerService.create(u.caretaker.ctx, {
        groupId: group.id,
        type: "practice",
        name: "Elm Clinic",
      }),
    )!;
    const addClinician = async (name: string) => {
      const clinician = ok(
        await providerService.create(u.caretaker.ctx, {
          groupId: group.id,
          type: "clinician",
          name,
          specialty: "Cardiology",
          phones: [{ label: "Office", number: "555-0100" }],
        }),
      )!;
      const link = { groupId: group.id, providerId: clinician.id, placeId: practice.id };
      ok(await providerPlaceService.link(u.caretaker.ctx, link));
      return clinician;
    };
    const placesOf = async (id: string) => {
      const all = ok(await providerService.list(u.viewer.ctx, { groupId: group.id })).data;
      return ok(await providerPlaceService.placesOf(u.viewer.ctx, group.id, all))
        .get(id)
        ?.map((p) => p.id);
    };
    const doctor = await addClinician("Dr. Ada Quill");
    const other = await addClinician("Dr. Bo Fenn");
    ok(
      await noteDocumentService.create(u.caretaker.ctx, {
        id: doctor.id,
        groupId: group.id,
        subject: "provider",
      }),
    );
    const kept = typeParagraph(newYDoc(), "Ask about the stress test");
    const stored = async (id: string) =>
      ok(await providerService.getById(u.owner.ctx, id, { includeDeleted: true }))!;
    const undoOf = (id: string, name: string) =>
      patchOp("provider", id, {
        deleted_at: null,
        name,
        specialty: "Cardiology",
        phones: JSON.stringify([{ label: "Office", number: "555-0100" }]),
        updated_at: sqliteTime(),
      });

    expect(
      await outcomes(caretaker, [
        patchOp("provider", doctor.id, { deleted_at: sqliteTime(), updated_at: sqliteTime() }),
      ]),
    ).toEqual(["applied"]);
    expect(await stored(doctor.id)).toMatchObject({
      name: "",
      specialty: null,
      phones: [],
    });

    // Not theirs to undo: applied, and still deleted.
    expect(await outcomes(admin, [undoOf(doctor.id, "Dr. Ada Quill")])).toEqual(["applied"]);
    expect((await stored(doctor.id)).deletedAt).not.toBeNull();

    const documentBack = putOp("note_update", randomUUID(), {
      group_id: group.id,
      document_id: doctor.id,
      data: kept,
    });
    expect(await outcomes(caretaker, [undoOf(doctor.id, "Dr. Ada Quill"), documentBack])).toEqual([
      "applied",
      "applied",
    ]);
    expect(await stored(doctor.id)).toMatchObject({
      deletedAt: null,
      name: "Dr. Ada Quill",
      specialty: "Cardiology",
      phones: [{ label: "Office", number: "555-0100" }],
    });
    expect(await placesOf(doctor.id)).toEqual([practice.id]);
    expect(ok(await noteDocumentService.currentText(u.viewer.ctx, doctor.id))).toBe(
      "Ask about the stress test",
    );

    // The practice deleted meanwhile (its last provider gone first): the Undo still brings the provider back.
    ok(await providerService.remove(u.caretaker.ctx, other.id));
    ok(await providerService.remove(u.caretaker.ctx, doctor.id));
    ok(await providerService.remove(u.caretaker.ctx, practice.id));
    expect(await outcomes(caretaker, [undoOf(other.id, "Dr. Bo Fenn")])).toEqual(["applied"]);
    expect(await stored(other.id)).toMatchObject({ deletedAt: null, name: "Dr. Bo Fenn" });
    expect(await placesOf(other.id)).toBeUndefined();
  });

  it("brings a period back with a place deleted since, then its document", async () => {
    const { u, group } = await createWorld();
    const caretaker = clientFor(u.caretaker.ctx.authUser);
    const admin = clientFor(u.admin.ctx.authUser);
    const hospital = ok(
      await providerService.create(u.caretaker.ctx, {
        groupId: group.id,
        type: "practice",
        name: "Lakeside",
      }),
    )!;
    const period = ok(
      await carePeriodService.create(u.caretaker.ctx, {
        groupId: group.id,
        type: "hospital",
        label: "Ward 4",
        placeProviderId: hospital.id,
        placeDetail: "Room 12",
        startedAt: new Date(Date.now() - 48 * 3_600_000).toISOString(),
      }),
    )!;
    ok(
      await noteDocumentService.create(u.caretaker.ctx, {
        id: period.id,
        groupId: group.id,
        subject: "carePeriod",
      }),
    );
    const kept = typeParagraph(newYDoc(), "Visiting hours 2 to 6");
    const stored = async () =>
      ok(await carePeriodService.getById(u.owner.ctx, period.id, { includeDeleted: true }))!;
    ok(await carePeriodService.remove(u.caretaker.ctx, period.id));
    ok(await providerService.remove(u.caretaker.ctx, hospital.id));
    expect(await stored()).toMatchObject({ label: null, placeProviderId: null, placeDetail: null });

    const undo = patchOp("care_period", period.id, {
      deleted_at: null,
      label: "Ward 4",
      place_provider_id: hospital.id,
      place_detail: "Room 12",
      updated_at: sqliteTime(),
    });
    expect(await outcomes(admin, [undo])).toEqual(["applied"]);
    expect((await stored()).deletedAt).not.toBeNull();

    const documentBack = putOp("note_update", randomUUID(), {
      group_id: group.id,
      document_id: period.id,
      data: kept,
    });
    expect(await outcomes(caretaker, [undo, documentBack])).toEqual(["applied", "applied"]);
    expect(await stored()).toMatchObject({
      deletedAt: null,
      type: "hospital",
      label: "Ward 4",
      placeProviderId: hospital.id,
      placeDetail: "Room 12",
    });
    expect(ok(await noteDocumentService.currentText(u.viewer.ctx, period.id))).toBe("Visiting hours 2 to 6");
  });

  it("brings an allergy back and clears No known allergies set since", async () => {
    const { u, group, recipient } = await createWorld();
    const caretaker = clientFor(u.caretaker.ctx.authUser);
    const viewer = clientFor(u.viewer.ctx.authUser);
    const allergy = ok(
      await recipientAllergyService.create(u.caretaker.ctx, {
        groupId: group.id,
        substance: "Penicillin",
        reaction: "Hives",
        severity: "severe",
      }),
    )!;
    const stored = async () =>
      ok(await recipientAllergyService.getById(u.owner.ctx, allergy.id, { includeDeleted: true }))!;
    const noKnown = async () =>
      ok(await careRecipientService.getById(u.owner.ctx, recipient.id))?.noKnownAllergiesAt ?? null;
    ok(await recipientAllergyService.remove(u.caretaker.ctx, allergy.id));
    expect(await stored()).toMatchObject({ substance: "", reaction: null, severity: "unknown" });
    ok(await recipientAllergyService.setNoKnownAllergies(u.owner.ctx, recipient.id, AT));
    expect(await noKnown()).not.toBeNull();

    const undo = patchOp("recipient_allergy", allergy.id, {
      deleted_at: null,
      substance: "Penicillin",
      reaction: "Hives",
      severity: "severe",
      updated_at: sqliteTime(),
    });
    expect(await outcomes(viewer, [undo])).toEqual(["applied"]);
    expect((await stored()).deletedAt).not.toBeNull();
    expect(await noKnown()).not.toBeNull();

    expect(await outcomes(caretaker, [undo])).toEqual(["applied"]);
    expect(await stored()).toMatchObject({
      deletedAt: null,
      substance: "Penicillin",
      reaction: "Hives",
      severity: "severe",
    });
    expect(await noKnown()).toBeNull();
  });
});
