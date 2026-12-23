import type { ConnectorImportKind, Tx } from "../db";
import type { ConnectorImportItem, ConnectorImportUndoAnswer, ServiceContext } from ".";

import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import pg from "pg";
import { describe, expect, it, vi } from "vitest";
import { createUser, createWorld, newYDoc, ok, system, typeParagraph } from "../../test/fixtures";
import { getDb } from "../db";
import { CONNECTOR_IMPORT_KINDS, connectorImportSchema, tagId } from "../db/schema";
import { isError } from "../errors";
import { connectorImportKeyModel } from "../models";
import {
  careGroupInviteService,
  careGroupMemberService,
  carePeriodService,
  connectorImportService,
  contactMemberService,
  emergencyListService,
  connectorImportUndoService,
  entryEventService,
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
} from ".";

// What an undo deletes, what it keeps, and who may ask for it. Each import
// here runs through the import service with a small writer per kind, naming
// the records of earlier items as an assistant's do. All data is fictional.

const LA = "America/Los_Angeles";
const at = "2026-03-02T17:00:00.000Z";
const CONTACT = { name: "Nell Neighbor", relationship: null, phone: "+12065550142" };

type TxContext = ServiceContext & { tx: Tx };
type IdOf = (externalId: string, kind: ConnectorImportKind) => string;
type Item = ConnectorImportItem & { write: (c: TxContext, idOf: IdOf) => Promise<string> };

const codeOf = (res: unknown) => (isError(res) ? res.code : undefined);

/** A group, and one item of each kind to import into it, most naming another. */
const setup = async () => {
  const world = await createWorld();
  const { groupId, u } = world;
  const entry = async (c: TxContext, input: object) =>
    ok(
      await timelineEntryService.create(c, { groupId, occurredAt: at, timeZone: LA, ...input } as Parameters<
        typeof timelineEntryService.create
      >[1]),
    )!.id;
  const item = (kind: ConnectorImportKind, externalId: string, write: Item["write"]): Item => ({
    kind,
    externalId,
    write,
  });
  const contact = (externalId: string) =>
    item("outsideContact", externalId, async (c) => {
      const id = randomUUID();
      ok(await emergencyListService.addPerson(c, groupId, { ...CONTACT, id }));
      return id;
    });
  const todo = (externalId: string, title: string, eventId?: string) => ({
    ...item("todo", externalId, async (c, idOf) => {
      const { id } = ok(await todoService.create(c, { groupId, title }))!;
      if (eventId)
        ok(await entryTodoService.link(c, { groupId, entryId: idOf(eventId, "event"), todoId: id }));
      return id;
    }),
    links: eventId ? [{ kind: "event" as const, externalId: eventId }] : [],
  });
  const items = {
    practice: item(
      "provider",
      "practice",
      async (c) =>
        ok(await providerService.create(c, { groupId, type: "practice", name: "Maple Clinic" }))!.id,
    ),
    lab: {
      ...item("provider", "lab", async (c, idOf) => {
        const { id } = ok(await providerService.create(c, { groupId, type: "lab", name: "River Lab" }))!;
        const placeId = idOf("practice", "provider");
        ok(await providerPlaceService.link(c, { groupId, providerId: id, placeId }));
        return id;
      }),
      after: 1,
    },
    clinician: {
      ...item("provider", "clinician", async (c, idOf) => {
        const input = { groupId, type: "clinician", name: "Dr. Example" } as const;
        const { id } = ok(await providerService.create(c, input))!;
        const lab: string | undefined = idOf("lab", "provider");
        const placeIds = [idOf("practice", "provider"), ...(lab ? [lab] : [])];
        ok(await providerPlaceService.setPlaces(c, { groupId, providerId: id, placeIds }));
        return id;
      }),
      after: 2,
    },
    medTime: item(
      "medTime",
      "medTime",
      async (c) => ok(await medicationPassService.create(c, { groupId, name: "Teatime", time: "16:00" }))!.id,
    ),
    condition: item("condition", "condition", async (c, idOf) => {
      const { id } = ok(await recipientConditionService.create(c, { groupId, name: "High blood pressure" }))!;
      const providerIds = [idOf("clinician", "provider")];
      ok(await recipientConditionService.setManagers(c, { conditionId: id, providerIds }));
      return id;
    }),
    medication: item("medication", "medication", async (c, idOf) => {
      const { id } = ok(
        await medicationService.create(c, {
          groupId,
          name: "Lisinopril",
          prescriberId: idOf("clinician", "provider"),
          schedule: { type: "scheduled", slots: [{ passId: idOf("medTime", "medTime") }] },
        }),
      )!;
      const conditionIds = [idOf("condition", "condition")];
      ok(await medicationConditionService.setMedicationConditions(c, { medicationId: id, conditionIds }));
      return id;
    }),
    event: item("event", "event", (c) => entry(c, { kind: "event", title: "Follow-up visit" })),
    allergy: item(
      "allergy",
      "allergy",
      async (c) => ok(await recipientAllergyService.create(c, { groupId, substance: "Penicillin" }))!.id,
    ),
    carePeriod: item("carePeriod", "carePeriod", async (c, idOf) => {
      const placeProviderId = idOf("practice", "provider");
      const input = { groupId, type: "hospital", startedAt: at, placeProviderId } as const;
      return ok(await carePeriodService.create(c, input))!.id;
    }),
    dose: item("dose", "dose", (c, idOf) =>
      entry(c, {
        kind: "dose",
        details: { medicationId: idOf("medication", "medication"), status: "given" },
      }),
    ),
    labResults: item("labResults", "labResults", (c) =>
      entry(c, { kind: "labResults", title: "Yearly blood test" }),
    ),
    note: item("note", "note", async (c) => {
      const id = await entry(c, { kind: "note", title: "Home from the clinic" });
      ok(await noteDocumentService.create(c, { id, groupId }));
      const data = typeParagraph(newYDoc(), "Rest for two days");
      ok(await noteDocumentService.appendUpdate(c, { id: randomUUID(), groupId, documentId: id, data }));
      return id;
    }),
    nutrition: item("nutrition", "nutrition", (c) =>
      entry(c, { kind: "nutrition", title: "Lunch", details: { item: "food", portion: "half" } }),
    ),
    outsideContact: contact("contact"),
    symptom: item("symptom", "symptom", (c) =>
      entry(c, { kind: "symptom", details: { name: "Knee pain", severity: 3 } }),
    ),
    todo: todo("todo", "Refill the pill box", "event"),
    vitals: item("vitals", "vitals", (c) =>
      entry(c, { kind: "vital", details: { readings: [{ type: "heartRate", value: 70 }] } }),
    ),
  };

  /** One call of an import: its import's id, and the records' ids by their external id. */
  const importItems = async (ctx: ServiceContext, list: Item[], importId?: string) => {
    const res = ok(
      await connectorImportService.importEach(ctx, groupId, list, {
        clientName: "Test Assistant",
        importId,
        write: async (c, it, idOf) => ({
          id: await it.write(c, (externalId, kind) => idOf(kind, externalId)!),
        }),
        isLive: (_c, _kind, ids) => Promise.resolve(ids),
      }),
    );
    for (const a of res.answers) expect(a.outcome, a.externalId).toBe("added");
    return {
      importId: res.importId!,
      ids: Object.fromEntries(res.answers.map((a) => [a.externalId, a.id!])),
    };
  };
  const undo = (ctx: ServiceContext, importId: string) =>
    connectorImportUndoService.undo(ctx, groupId, importId);

  /** Every live record in the group, by the list it shows in: its id and, in some, what may be rewritten. */
  const lists = async () => {
    const { ctx } = u.owner;
    const sorted = (rows: { id: string }[]) => rows.map((r) => r.id).sort();
    const medications = ok(await medicationService.list(ctx, { groupId })).data;
    return {
      entries: sorted(ok(await timelineEntryService.list(ctx, { groupId, limit: 200 })).data),
      todos: sorted(ok(await todoService.list(ctx, { groupId })).data),
      medications: medications.map(({ id, schedule, prescriberId }) => ({ id, schedule, prescriberId })),
      medTimes: sorted(ok(await medicationPassService.list(ctx, { groupId })).data),
      conditions: sorted(ok(await recipientConditionService.list(ctx, { groupId })).data),
      allergies: sorted(ok(await recipientAllergyService.list(ctx, { groupId })).data),
      periods: sorted(ok(await carePeriodService.list(ctx, { groupId })).data),
      providers: sorted(ok(await providerService.list(ctx, { groupId })).data),
      contacts: sorted(
        ok(await providerService.list(ctx, { groupId })).data.filter((p) => p.emergencyRank !== null),
      ),
    };
  };
  return { ...world, item, items, todo, contact, importItems, undo, lists };
};

/** Each record's outcome, a kept one's reason in its place, by external id. */
const outcomes = (records: ConnectorImportUndoAnswer[]) =>
  Object.fromEntries(records.map((r) => [r.externalId, r.outcome === "kept" ? r.reason : r.outcome]));

/** Wait until one other connection waits for a lock the connection `pid` holds. */
const oneWaitsFor = (pid: number) =>
  vi.waitFor(
    async () => {
      const { rowCount } = await getDb().$client.query(
        "SELECT 1 FROM pg_stat_activity WHERE $1::int = ANY(pg_blocking_pids(pid))",
        [pid],
      );
      expect(rowCount).toBe(1);
    },
    { timeout: 10_000, interval: 10 },
  );

describe("connectorImportUndoService.undo", () => {
  it("removes an import of every kind and its change entries, leaves what was there, and lets it run again", async () => {
    const { groupId, u, items, importItems, undo, lists } = await setup();
    const { ctx } = u.admin;
    // The group's own records, there before.
    const own = ok(
      await medicationService.create(ctx, { groupId, name: "Vitamin D", schedule: { type: "unknown" } }),
    )!;
    ok(await todoService.create(ctx, { groupId, title: "Water the ferns" }));
    const gus = { ...CONTACT, id: randomUUID(), name: "Gus Grocer" };
    ok(await emergencyListService.addPerson(ctx, groupId, gus));
    const before = await lists();

    const all = Object.values(items);
    expect(new Set(all.map((i) => i.kind))).toEqual(new Set(CONNECTOR_IMPORT_KINDS));
    const { importId, ids } = await importItems(ctx, all);
    const during = await lists();
    expect(during.entries.length).toBeGreaterThan(before.entries.length + 7);

    const res = ok(await undo(ctx, importId));
    expect(res.records.map((r) => [r.externalId, r.recordId]).sort()).toEqual(Object.entries(ids).sort());
    expect(new Set(Object.values(outcomes(res.records)))).toEqual(new Set(["removed"]));
    expect(res).toMatchObject({ allergyRemoved: true, conditionRemoved: true });
    expect(await lists()).toEqual(before);
    expect(before.medications.map((m) => m.id)).toEqual([own.id]);

    const again = await importItems(ctx, all);
    expect(again.importId).not.toBe(importId);
    const after = await lists();
    expect(Object.values(after).map((l) => l.length)).toEqual(Object.values(during).map((l) => l.length));
  });

  it("keeps what was changed or is needed since, with all that names, and their keys", async () => {
    const { groupId, u, items, importItems, undo, lists } = await setup();
    const { ctx } = u.caretaker;
    const { medTime, medication, practice, clinician, condition, note, event, todo, vitals, allergy } = items;
    const list = [practice, clinician, medTime, condition, medication, note, event, todo, vitals, allergy];
    const { importId, ids } = await importItems(ctx, list);

    ok(await timelineEntryService.update(ctx, ids.note!, { title: "Home, resting" }));
    ok(await recipientAllergyService.remove(ctx, ids.allergy!));
    const details = { medicationId: ids.medication!, status: "given" as const };
    const dose = { groupId, kind: "dose" as const, occurredAt: at, timeZone: LA, details };
    ok(await timelineEntryService.create(ctx, dose));
    const step = ok(await todoService.create(ctx, { groupId, title: "Call first", parentId: ids.todo! }))!;
    const before = await lists();

    const res = ok(await undo(ctx, importId));
    expect(outcomes(res.records)).toEqual({
      note: "changed",
      medication: "neededBy",
      medTime: "neededBy",
      condition: "neededBy",
      clinician: "neededBy",
      practice: "neededBy",
      todo: "neededBy",
      event: "neededBy",
      vitals: "removed",
      allergy: "gone",
    });
    expect(res).toMatchObject({ allergyRemoved: false, conditionRemoved: false });
    expect(before.todos).toContain(step.id);
    expect(await lists()).toEqual({ ...before, entries: before.entries.filter((id) => id !== ids.vitals) });

    const left = ok(await undo(ctx, importId)).records.map((r) => r.externalId);
    expect(left).not.toContain("vitals");
    expect(left).not.toContain("allergy");
    expect(left).toHaveLength(8);
  });

  it("keeps a contact who turned out to be a member", async () => {
    const { groupId, u, items, importItems, undo } = await setup();
    const { ctx } = u.admin;
    const { importId, ids } = await importItems(ctx, [items.practice, items.clinician]);
    const contactId = ids.clinician!;
    ok(await contactMemberService.link(ctx, { groupId, contactId, userId: u.viewer.user.id }));
    expect(outcomes(ok(await undo(ctx, importId)).records)).toEqual({
      clinician: "changed",
      practice: "neededBy",
    });
    expect(ok(await providerService.getById(ctx, contactId))).not.toBeNull();
  });

  it("keeps a contact while an invite waits for them, and not once it's withdrawn", async () => {
    const { groupId, u, items, importItems, undo } = await setup();
    const { ctx } = u.admin;
    const { importId, ids } = await importItems(ctx, [items.practice, items.clinician]);
    const { invite } = ok(
      await careGroupInviteService.createLink(ctx, { groupId, role: "viewer", contactId: ids.clinician! }),
    );
    expect(outcomes(ok(await undo(ctx, importId)).records)).toEqual({
      clinician: "neededBy",
      practice: "neededBy",
    });
    ok(await careGroupInviteService.revoke(ctx, invite.id));
    expect(outcomes(ok(await undo(ctx, importId)).records)).toEqual({
      clinician: "removed",
      practice: "removed",
    });
  });

  it("takes the links of what it imported along, and keeps an event or an entry linked to something since", async () => {
    const { groupId, u, item, items, importItems, undo, lists } = await setup();
    const { ctx } = u.caretaker;
    const { event, symptom } = items;
    const linked = (kind: "vitals" | "labResults", of: (typeof items)["vitals"]) => ({
      ...item(kind, kind, async (c, idOf) => {
        const entryId = await of.write(c, idOf);
        ok(await entryEventService.link(c, { groupId, entryId, eventId: idOf("event", "event") }));
        return entryId;
      }),
      links: [{ kind: "event" as const, externalId: "event" }],
    });
    const list = [event, symptom, linked("vitals", items.vitals), linked("labResults", items.labResults)];
    const before = await lists();
    const first = await importItems(ctx, list);
    expect(new Set(Object.values(outcomes(ok(await undo(ctx, first.importId)).records)))).toEqual(
      new Set(["removed"]),
    );
    expect(await lists()).toEqual(before);

    // Linked by hand since: the imported symptom to the group's own event, and its own vital to the imported event.
    const { importId, ids } = await importItems(ctx, list);
    const own = async (input: object) =>
      ok(
        await timelineEntryService.create(ctx, {
          groupId,
          occurredAt: at,
          timeZone: LA,
          ...input,
        } as Parameters<typeof timelineEntryService.create>[1]),
      )!.id;
    const ownEvent = await own({ kind: "event", title: "ER visit" });
    const ownVital = await own({ kind: "vital", details: { readings: [{ type: "heartRate", value: 80 }] } });
    ok(await entryEventService.link(ctx, { groupId, entryId: ids.symptom!, eventId: ownEvent }));
    ok(await entryEventService.link(ctx, { groupId, entryId: ownVital, eventId: ids.event! }));
    expect(outcomes(ok(await undo(ctx, importId)).records)).toEqual({
      event: "changed",
      symptom: "changed",
      vitals: "removed",
      labResults: "removed",
    });
    const links = ok(await entryEventService.eventsOf(ctx, [ids.symptom!, ownVital]));
    expect([links.get(ids.symptom!), links.get(ownVital)]).toEqual([[ownEvent], [ids.event]]);
  });

  it("keeps an imported event while an imported entry linked to it on import was changed since", async () => {
    const { groupId, u, item, items, importItems, undo } = await setup();
    const { ctx } = u.caretaker;
    const vitals = {
      ...item("vitals", "vitals", async (c, idOf) => {
        const entryId = await items.vitals.write(c, idOf);
        ok(await entryEventService.link(c, { groupId, entryId, eventId: idOf("event", "event") }));
        return entryId;
      }),
      links: [{ kind: "event" as const, externalId: "event" }],
    };
    const { importId, ids } = await importItems(ctx, [items.event, vitals]);
    ok(await timelineEntryService.update(ctx, ids.vitals!, { body: "Taken after the walk" }));
    expect(outcomes(ok(await undo(ctx, importId)).records)).toEqual({ event: "neededBy", vitals: "changed" });
    const kept = ok(await entryEventService.eventsOf(ctx, [ids.vitals!]));
    expect(kept.get(ids.vitals!)).toEqual([ids.event]);
  });

  it("keeps a medication and a condition whose own change entry has a member's work on it since", async () => {
    const { groupId, u, items, importItems, undo, lists } = await setup();
    const { ctx } = u.caretaker;
    const { practice, clinician, medTime, condition, medication } = items;
    const { importId, ids } = await importItems(ctx, [practice, clinician, medTime, condition, medication]);
    const entries = ok(await timelineEntryService.list(ctx, { groupId, limit: 200 })).data;
    const entriesOf = (kind: string) => entries.filter((e) => e.kind === kind).map((e) => e.id);
    const started = entriesOf("medicationChange")[0]!;
    // Its "added", and its provider's.
    const ofCondition = entriesOf("conditionChange");
    expect(ofCondition).toHaveLength(2);
    const tag = ok(await tagService.create(ctx, { id: tagId(groupId, "Ask"), groupId, name: "Ask" }))!;
    ok(await recordTagService.link(ctx, { groupId, tagId: tag.id, entryId: started }));
    const before = await lists();

    expect(outcomes(ok(await undo(ctx, importId)).records)).toMatchObject({
      medication: "changed",
      condition: "neededBy",
    });
    expect(await lists()).toEqual(before);
    // Without the tag the medication is free; one on an entry of the condition's keeps that.
    ok(await recordTagService.unlinkPair(ctx, tag.id, started));
    ok(await recordTagService.link(ctx, { groupId, tagId: tag.id, entryId: ofCondition[0]! }));
    expect(outcomes(ok(await undo(ctx, importId)).records)).toMatchObject({
      medication: "removed",
      condition: "changed",
    });
    const after = await lists();
    expect(after.entries).toEqual(ofCondition.sort());
    expect(after.conditions).toEqual([ids.condition]);
  });

  it("is the importer's and the managers' only, for 30 days", async () => {
    const { groupId, u, membershipOf, items, todo, importItems, undo, lists } = await setup();
    const setRole = async (who: { user: { id: string } }, role: "admin" | "caretaker" | "viewer") =>
      ok(await careGroupMemberService.updateRole(system, { id: (await membershipOf(who)).id, role }));
    const { importId } = await importItems(u.caretaker.ctx, [items.event]);
    const before = await lists();

    const other = await createWorld();
    const second = await createUser("second");
    ok(await careGroupMemberService.create(system, { groupId, userId: second.user.id, role: "caretaker" }));
    const refused = async (ctx: ServiceContext, group = groupId) =>
      codeOf(await connectorImportUndoService.undo(ctx, group, importId));
    const notFound = "connectorImportUndoService:notFound";
    expect(await refused(second.ctx)).toBe(notFound);
    expect(await refused(u.viewer.ctx)).toBe(notFound);
    expect(await refused(other.u.owner.ctx)).toBe(notFound);
    // Nor through a group of their own.
    expect(await refused(other.u.owner.ctx, other.groupId)).toBe(notFound);
    await setRole(u.caretaker, "viewer");
    expect(await refused(u.caretaker.ctx)).toBe(notFound);
    await setRole(u.caretaker, "caretaker");

    const began = (days: number) =>
      getDb()
        .update(connectorImportSchema)
        .set({ createdAt: sql`now() - ${days} * interval '1 day'` })
        .where(eq(connectorImportSchema.id, importId));
    await began(31);
    expect(await refused(u.caretaker.ctx)).toBe("connectorImportUndoService:tooOld");
    expect(await refused(second.ctx)).toBe(notFound);
    expect(await lists()).toEqual(before);

    await began(29);
    expect(outcomes(ok(await undo(u.caretaker.ctx, importId)).records)).toEqual({ event: "removed" });
    const later = await importItems(u.caretaker.ctx, [todo("later", "Book a ride")]);
    expect(outcomes(ok(await undo(u.admin.ctx, later.importId)).records)).toEqual({ later: "removed" });
  });

  it("leaves outside contacts to owners and admins", async () => {
    const { u, membershipOf, items, importItems, undo, lists } = await setup();
    const { importId, ids } = await importItems(u.admin.ctx, [items.outsideContact, items.event]);
    const { id } = await membershipOf(u.admin);
    ok(await careGroupMemberService.updateRole(system, { id, role: "caretaker" }));

    const res = ok(await undo(u.admin.ctx, importId));
    expect(outcomes(res.records)).toEqual({ contact: "managersOnly", event: "removed" });
    expect((await lists()).contacts).toEqual([ids.contact]);
    expect(outcomes(ok(await undo(u.owner.ctx, importId)).records)).toEqual({ contact: "removed" });
    expect((await lists()).contacts).toEqual([]);
  });

  it("keeps an emergency contact edited or linked to a member since", async () => {
    const { groupId, u, contact, importItems, undo } = await setup();
    const { ctx } = u.admin;
    const { importId, ids } = await importItems(ctx, [contact("edited"), contact("free")]);
    const later = await importItems(ctx, [contact("linked")], importId);
    ok(await providerService.update(ctx, ids.edited!, { phones: [{ label: "", number: "+12065550199" }] }));
    const link = { groupId, contactId: later.ids.linked!, userId: u.viewer.user.id };
    ok(await contactMemberService.link(ctx, link));
    expect(outcomes(ok(await undo(ctx, importId)).records)).toEqual({
      edited: "changed",
      free: "removed",
      linked: "changed",
    });
  });

  it("keeps an emergency contact someone put elsewhere in the order", async () => {
    const { groupId, u, contact, importItems, undo } = await setup();
    const { ctx } = u.admin;
    const { importId, ids } = await importItems(ctx, [contact("a"), contact("b")]);
    const people = [ids.b!, ids.a!].map((contactId) => ({ kind: "contact" as const, contactId }));
    ok(await emergencyListService.saveList(ctx, groupId, { people }));
    expect(outcomes(ok(await undo(ctx, importId)).records)).toEqual({ a: "changed", b: "changed" });
  });

  it("goes by the role the member has once its wait for the import is over", async () => {
    const { u, membershipOf, items, importItems, undo, lists } = await setup();
    const { importId, ids } = await importItems(u.caretaker.ctx, [items.vitals]);
    const { id } = await membershipOf(u.admin);
    const held = await getDb().$client.connect();
    try {
      await held.query("BEGIN");
      const [me] = (await held.query<{ pid: number }>("SELECT pg_backend_pid() AS pid")).rows;
      await held.query("SELECT 1 FROM connector_import WHERE id = $1 FOR UPDATE", [importId]);
      const undone = undo(u.admin.ctx, importId);
      await oneWaitsFor(me!.pid);
      ok(await careGroupMemberService.updateRole(system, { id, role: "caretaker" }));
      await held.query("ROLLBACK");
      expect(codeOf(await undone)).toBe("connectorImportUndoService:notFound");
      expect((await lists()).entries).toEqual([ids.vitals]);
    } finally {
      await held.query("ROLLBACK").catch(() => undefined);
      held.release();
    }
  });

  it("removes on a second try what is free by then, though the call that linked it left no key", async () => {
    const { groupId, u, items, todo, importItems, undo, lists } = await setup();
    const { ctx } = u.caretaker;
    const { importId, ids } = await importItems(ctx, [items.event]);
    await importItems(ctx, [todo("later", "Bring the insurance card", "event")], importId);
    const tag = ok(await tagService.create(ctx, { id: tagId(groupId, "Ask"), groupId, name: "Ask" }))!;
    ok(await recordTagService.link(ctx, { groupId, tagId: tag.id, entryId: ids.event! }));

    expect(outcomes(ok(await undo(ctx, importId)).records)).toEqual({ event: "changed", later: "removed" });
    ok(await recordTagService.unlinkPair(ctx, tag.id, ids.event!));
    expect(outcomes(ok(await undo(ctx, importId)).records)).toEqual({ event: "removed" });
    expect((await lists()).entries).toEqual([]);
    expect(ok(await undo(ctx, importId)).records).toEqual([]);
  });

  it("forgets every key of a removed record, one that only found it there too", async () => {
    const { groupId, u, todo, importItems, undo } = await setup();
    const { ctx } = u.caretaker;
    const { importId, ids } = await importItems(ctx, [todo("a", "Refill the pill box")]);
    const data = { groupId, kind: "todo" as const, externalId: "b", recordId: ids.a! };
    ok(await connectorImportKeyModel.create({ ...system, data }));

    ok(await undo(ctx, importId));
    const left = await getDb().transaction((tx) => connectorImportKeyModel.findKeys(groupId, ["a", "b"], tx));
    expect(left).toEqual([]);
  });

  it("takes as many queries for many records as for a few", async () => {
    const { groupId, u, item, importItems, undo } = await setup();
    const { ctx } = u.caretaker;
    const queriesToUndo = async (count: number) => {
      const conditions = Array.from({ length: count }, (_, i) =>
        item("condition", `${count}-${i}`, async (c) => {
          const name = `Condition ${count}-${i}`;
          return ok(await recipientConditionService.create(c, { groupId, name }))!.id;
        }),
      );
      const { importId } = await importItems(ctx, conditions);
      const query = vi.spyOn(pg.Client.prototype, "query");
      try {
        const { records } = ok(await undo(ctx, importId));
        expect(records.filter((r) => r.outcome === "removed")).toHaveLength(count);
        return query.mock.calls.length;
      } finally {
        query.mockRestore();
      }
    };
    expect(await queriesToUndo(12)).toBe(await queriesToUndo(2));
  });

  it("runs once more after a deadlock undid it", async () => {
    const { u, todo, importItems, undo } = await setup();
    const { ctx } = u.caretaker;
    const { importId, ids } = await importItems(ctx, [todo("a", "Book a ride"), todo("b", "Buy gauze")]);
    const [low, high] = Object.values(ids).sort() as [string, string];
    // Another connection holds the last todo the undo locks, then asks for the
    // first; waiting the longer, it is the undo that Postgres ends.
    const held = await getDb().$client.connect();
    try {
      await held.query("BEGIN");
      await held.query("SET LOCAL deadlock_timeout = '60s'");
      const [me] = (await held.query<{ pid: number }>("SELECT pg_backend_pid() AS pid")).rows;
      const lock = (id: string) => held.query("SELECT 1 FROM todo WHERE id = $1 FOR UPDATE", [id]);
      await lock(high);
      const undone = undo(ctx, importId);
      await oneWaitsFor(me!.pid);
      await lock(low);
      await held.query("ROLLBACK");
      expect(outcomes(ok(await undone).records)).toEqual({ a: "removed", b: "removed" });
    } finally {
      await held.query("ROLLBACK").catch(() => undefined);
      held.release();
    }
  });
});

describe("connectorImportUndoService.list", () => {
  it("has the imports the member could undo now, newest first, and none for a viewer or another group", async () => {
    const { groupId, u, items, todo, importItems, undo } = await setup();
    const list = async (ctx: ServiceContext) =>
      ok(await connectorImportUndoService.list(ctx, groupId)).map((i) => i.id);
    const mine = await importItems(u.caretaker.ctx, [todo("a", "Book a ride")]);
    await importItems(u.caretaker.ctx, [items.event, todo("b", "Buy gauze")], mine.importId);
    const admins = await importItems(u.admin.ctx, [todo("c", "Call the pharmacy")]);

    expect(ok(await connectorImportUndoService.list(u.caretaker.ctx, groupId))).toMatchObject([
      {
        id: mine.importId,
        clientName: "Test Assistant",
        importedBy: { name: "caretaker" },
        counts: [
          { kind: "event", count: 1 },
          { kind: "todo", count: 2 },
        ],
      },
    ]);
    expect(await list(u.owner.ctx)).toEqual([admins.importId, mine.importId]);
    expect(await list(u.viewer.ctx)).toEqual([]);
    expect(await list((await createWorld()).u.owner.ctx)).toEqual([]);

    ok(await undo(u.admin.ctx, admins.importId));
    expect(await list(u.owner.ctx)).toEqual([mine.importId]);
    await getDb()
      .update(connectorImportSchema)
      .set({ createdAt: sql`now() - interval '31 days'` })
      .where(eq(connectorImportSchema.id, mine.importId));
    expect(await list(u.owner.ctx)).toEqual([]);
  });
});
