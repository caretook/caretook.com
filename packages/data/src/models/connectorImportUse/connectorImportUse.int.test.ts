import type { ConnectorImportUse } from "..";
import type { Tx } from "../../db";

import { randomUUID } from "node:crypto";
import { eq, is, sql } from "drizzle-orm";
import { getTableConfig, PgTable } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";
import { connectorImportUseModel, timelineEntryModel } from "..";
import { createWorld, newYDoc, ok, system, typeParagraph } from "../../../test/fixtures";
import { getDb, withTransaction } from "../../db";
import { RECORD_USES } from "../../domain";
import * as schema from "../../db/schema";
import { medicationSchema, recipientDocumentSchema, tagId } from "../../db/schema";
import {
  emergencyListService,
  entryProviderService,
  entryTodoService,
  medicationConditionService,
  medicationPassService,
  medicationService,
  noteDocumentService,
  providerPlaceService,
  providerService,
  recipientAllergyService,
  recipientConditionService,
  recordTagService,
  tagService,
  timelineEntryService,
  todoService,
} from "../../services";
import { FOREIGN_KEY_USES, IMPORTED_TABLES } from "./connectorImportUseModel";

// What an undo may delete of an import. All data is fictional.

/** The kinds with a table of their own: every one but outside contacts. */
type Kind = Parameters<typeof connectorImportUseModel.useOf>[1];

const LA = "America/Los_Angeles";
const at = "2026-03-02T17:00:00.000Z";

/** Records of every kind but contacts, linked to each other, written in one transaction as an import's call is. */
const importAll = async () => {
  const { groupId, u, recipient } = await createWorld({ members: ["caretaker"] });
  const { ctx } = u.caretaker;
  const made = await withTransaction(async (tx) => {
    const c = { ...ctx, tx };
    const entry = async (kind: "note" | "event", title: string) =>
      ok(await timelineEntryService.create(c, { groupId, kind, title, occurredAt: at, timeZone: LA }))!.id;
    const write = async (documentId: string, text: string) => {
      ok(await noteDocumentService.create(c, { id: documentId, groupId }));
      const data = typeParagraph(newYDoc(), text);
      ok(await noteDocumentService.appendUpdate(c, { id: randomUUID(), groupId, documentId, data }));
    };
    const practice = ok(
      await providerService.create(c, { groupId, type: "practice", name: "Maple Clinic" }),
    )!.id;
    const clinician = ok(
      await providerService.create(c, {
        groupId,
        type: "clinician",
        name: "Dr. Example",
      }),
    )!.id;
    ok(await providerPlaceService.link(c, { groupId, providerId: clinician, placeId: practice }));
    const medTime = ok(
      await medicationPassService.create(c, { groupId, name: "Teatime", time: "16:00" }),
    )!.id;
    const condition = ok(
      await recipientConditionService.create(c, { groupId, name: "High blood pressure" }),
    )!.id;
    ok(await recipientConditionService.setManagers(c, { conditionId: condition, providerIds: [clinician] }));
    const medication = ok(
      await medicationService.create(c, {
        groupId,
        name: "Lisinopril",
        prescriberId: clinician,
        schedule: { type: "scheduled", slots: [{ passId: medTime }] },
      }),
    )!.id;
    ok(
      await medicationConditionService.setMedicationConditions(c, {
        medicationId: medication,
        conditionIds: [condition],
      }),
    );
    const allergy = ok(await recipientAllergyService.create(c, { groupId, substance: "Penicillin" }))!.id;
    const note = await entry("note", "Home from the clinic");
    await write(note, "Rest for two days");
    ok(await entryProviderService.link(c, { groupId, entryId: note, providerId: clinician }));
    const event = await entry("event", "Follow-up visit");
    const { id: todo, createdAt } = ok(
      await todoService.create(c, { groupId, title: "Refill the pill box", medicationId: medication }),
    )!;
    ok(await entryTodoService.link(c, { groupId, entryId: event, todoId: todo }));
    return {
      ids: { practice, clinician, medTime, condition, medication, allergy, note, event, todo },
      importedAt: createdAt,
    };
  });
  const { ids, importedAt } = ok(made);

  const uses = async (kind: Kind, recordIds: string[], tx?: Tx) =>
    Object.fromEntries(
      ok(
        await withTransaction(
          (inner) => connectorImportUseModel.useOf(groupId, kind, recordIds, [importedAt], inner),
          { tx },
        ),
      ),
    );
  /** One record's use. */
  const useOf = async (kind: Kind, id: string): Promise<ConnectorImportUse> => (await uses(kind, [id]))[id]!;
  return { groupId, ctx, u, recipient, ids, uses, useOf };
};

const tagOn = async (w: Awaited<ReturnType<typeof importAll>>, target: { entryId: string }) => {
  const { groupId, ctx } = w;
  const tag = ok(await tagService.create(ctx, { id: tagId(groupId, "Ask"), groupId, name: "Ask" }))!;
  ok(await recordTagService.link(ctx, { groupId, tagId: tag.id, ...target }));
};

describe("the use of imported records", () => {
  it("classes every foreign key to their tables, by its own column", () => {
    const tables = Object.values(schema).filter((value) => is(value, PgTable));
    const found = Object.fromEntries(
      Object.entries(IMPORTED_TABLES).map(([name, target]) => [
        name,
        Object.fromEntries(
          tables.flatMap((table) =>
            getTableConfig(table).foreignKeys.flatMap((fk) => {
              const ref = fk.reference();
              // The group comes first in a composite key; the record's own id is last.
              return ref.foreignTable === target
                ? [[fk.getName(), [getTableConfig(table).name, ref.columns.at(-1)!.name]]]
                : [];
            }),
          ),
        ),
      ]),
    );
    for (const [name, uses] of Object.entries(FOREIGN_KEY_USES)) {
      expect(Object.keys(uses).sort(), name).toEqual(Object.keys(found[name]!).sort());
      for (const [key, use] of Object.entries(uses))
        if ("column" in use)
          expect([getTableConfig(use.column.table).name, use.column.name], key).toEqual(found[name]![key]);
    }
  });

  it("is what a device judges its Undo of a save by, too", () => {
    const tables = {
      timeline_entry: "entry",
      todo: "todo",
      recipient_condition: "condition",
      care_period: "carePeriod",
    } as const;
    for (const [table, name] of Object.entries(tables))
      expect([...RECORD_USES[table as keyof typeof tables]].sort(), table).toEqual(
        Object.values(FOREIGN_KEY_USES[name])
          .flatMap((use) =>
            "column" in use ? [`${getTableConfig(use.column.table).name}.${use.column.name}`] : [],
          )
          .sort(),
      );
  });

  it("is free as they were written, compacted or not, once what names them is gone", async () => {
    const { ctx, ids, uses, useOf } = await importAll();
    expect(await useOf("note", ids.note)).toBe("free");
    ok(await noteDocumentService.compact(ids.note));

    // As an undo goes: what names a record is deleted before it.
    const steps: [Kind, string[], (id: string) => Promise<unknown>][] = [
      ["note", [ids.note], (id) => timelineEntryService.remove(ctx, id)],
      ["allergy", [ids.allergy], (id) => recipientAllergyService.remove(ctx, id)],
      ["todo", [ids.todo], (id) => todoService.remove(ctx, id)],
      ["event", [ids.event], (id) => timelineEntryService.remove(ctx, id)],
      ["medication", [ids.medication], (id) => medicationService.remove(ctx, id)],
      ["condition", [ids.condition], (id) => recipientConditionService.remove(ctx, id)],
      ["medTime", [ids.medTime], (id) => medicationPassService.remove(ctx, id)],
      ["provider", [ids.clinician], (id) => providerService.remove(ctx, id)],
      ["provider", [ids.practice], (id) => providerService.remove(ctx, id)],
    ];
    const named = [ids.event, ids.medication, ids.condition, ids.medTime, ids.clinician, ids.practice];
    for (const [kind, [id]] of steps)
      if (named.includes(id!)) expect(await useOf(kind, id!), kind).toBe("neededBy");
    for (const [kind, recordIds, remove] of steps) {
      expect(await uses(kind, recordIds), kind).toEqual({ [recordIds[0]!]: "free" });
      ok(await remove(recordIds[0]!));
      expect(await useOf(kind, recordIds[0]!), kind).toBe("gone");
    }

    // Another group's record is no part of this one.
    const other = await importAll();
    expect(await useOf("todo", other.ids.todo)).toBe("gone");
  });

  it("is changed by an edit, words, a tag or a file since", async () => {
    const w = await importAll();
    const { groupId, ctx, u, ids, useOf } = w;

    ok(await todoService.update(ctx, ids.todo, { title: "Refill both pill boxes" }));
    expect(await useOf("todo", ids.todo)).toBe("changed");

    await tagOn(w, { entryId: ids.event });
    expect(await useOf("event", ids.event)).toBe("changed");

    const data = typeParagraph(newYDoc(), "Slept well");
    ok(
      await noteDocumentService.appendUpdate(ctx, { id: randomUUID(), groupId, documentId: ids.note, data }),
    );
    expect(await useOf("note", ids.note)).toBe("changed");
    // Still once the words are folded in: the editor's time tells.
    ok(await noteDocumentService.compact(ids.note));
    expect(await useOf("note", ids.note)).toBe("changed");

    const second = await importAll();
    const by = u.caretaker.user.id;
    const file = { name: "Visit summary", mime: "application/pdf", fileBytes: 100 } as const;
    await getDb()
      .insert(recipientDocumentSchema)
      .values({
        ...file,
        groupId: second.groupId,
        recipientId: second.recipient.id,
        kind: "entry",
        entryId: second.ids.note,
        fileKey: randomUUID(),
        wrappedKey: "wrapped-file-key",
        state: "ready",
        createdBy: by,
        updatedBy: by,
      });
    expect(await second.useOf("note", second.ids.note)).toBe("changed");
  });

  it("is needed by a dose, a clinician, a schedule, a step or a moved visit since", async () => {
    const { groupId, ctx, recipient, ids, useOf, uses } = await importAll();
    // The import's own todo, which names the medication and event too, is out of the way.
    ok(await todoService.remove(ctx, ids.todo));

    const details = { medicationId: ids.medication, status: "given" as const };
    expect(await useOf("medication", ids.medication)).toBe("free");
    ok(
      await timelineEntryService.create(ctx, {
        groupId,
        kind: "dose",
        occurredAt: at,
        timeZone: LA,
        details,
      }),
    );
    expect(await useOf("medication", ids.medication)).toBe("neededBy");

    const { practice, clinician } = ids;
    expect(await uses("provider", [practice, clinician])).toEqual({
      [practice]: "neededBy",
      [clinician]: "neededBy",
    });
    expect(await useOf("medTime", ids.medTime)).toBe("neededBy");

    expect(await useOf("event", ids.event)).toBe("free");
    ok(
      await timelineEntryModel.create({
        ...system,
        data: {
          groupId,
          recipientId: recipient.id,
          kind: "event",
          title: "Moved visit",
          occurredAt: at,
          timeZone: LA,
          cancelledAt: at,
          rescheduledTo: ids.event,
        },
      }),
    );
    expect(await useOf("event", ids.event)).toBe("neededBy");

    const second = await importAll();
    const step = { groupId: second.groupId, title: "Call the pharmacy", parentId: second.ids.todo };
    ok(await todoService.create(second.ctx, step));
    expect(await second.useOf("todo", second.ids.todo)).toBe("neededBy");
  });

  it("of a med time reads a schedule stored in the older shape", async () => {
    const { groupId, ctx, ids, useOf } = await importAll();
    const older = ok(
      await medicationService.create(ctx, { groupId, name: "Vitamin D", schedule: { type: "unknown" } }),
    )!.id;
    // As older builds stored it: no service writes this shape now.
    const stored = JSON.stringify({ type: "scheduled", times: ["08:00"] });
    await getDb()
      .update(medicationSchema)
      .set({ schedule: sql`${stored}::jsonb` })
      .where(eq(medicationSchema.id, older));

    expect(await useOf("medTime", ids.medTime)).toBe("neededBy");
    ok(await medicationService.remove(ctx, ids.medication));
    expect(await useOf("medTime", ids.medTime)).toBe("free");
  });

  it("keeps every med time while a live medication's stored schedule can't be read", async () => {
    const { groupId, ctx, ids, useOf } = await importAll();
    ok(await medicationService.remove(ctx, ids.medication));
    expect(await useOf("medTime", ids.medTime)).toBe("free");
    const unread = ok(
      await medicationService.create(ctx, { groupId, name: "Vitamin D", schedule: { type: "unknown" } }),
    )!.id;
    await getDb()
      .update(medicationSchema)
      .set({ schedule: sql`'{"type":"lunar"}'::jsonb` })
      .where(eq(medicationSchema.id, unread));
    expect(await useOf("medTime", ids.medTime)).toBe("neededBy");
    ok(await medicationService.remove(ctx, unread));
    expect(await useOf("medTime", ids.medTime)).toBe("free");
  });

  it("of an outside contact is that of the person saved, whose place on the list is part of them", async () => {
    const { groupId, u } = await createWorld({ members: [] });
    const { ctx } = u.owner;
    const id = randomUUID();
    const nell = { id, name: "Nell Neighbor", relationship: null, phone: "+12065550142" };
    ok(await emergencyListService.addPerson(ctx, groupId, nell));
    const { createdAt } = ok(await providerService.getById(ctx, id))!;
    const missing = randomUUID();
    const uses = async () =>
      Object.fromEntries(
        ok(
          await withTransaction((tx) =>
            connectorImportUseModel.useOf(groupId, "outsideContact", [id, missing], [createdAt], tx),
          ),
        ),
      );
    expect(await uses()).toEqual({ [id]: "free", [missing]: "gone" });
    ok(await emergencyListService.saveList(ctx, groupId, { people: [] }));
    expect(await uses()).toEqual({ [id]: "changed", [missing]: "gone" });
  });
});
