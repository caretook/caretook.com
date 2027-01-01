// The sync matrix's app writers (B-371): each uploadable
// table's matrix row is written by the app's own local writer, the code a
// user's device runs, not by a hand-written INSERT, so a writer that drops or
// mangles a column fails roundtrip's column comparison (sync-matrix.mjs).
//
// `SYNC_WRITERS` maps each uploadable table to its writer, in upload order
// (each one's parents first). A writer is called in device A's page through
// the dev and check-build module hook (`window.caretookModules()`,
// lib/sync/index.ts), which a production build drops. A table with no writer
// of its own (a link written with its parent) names the table whose writer
// produces it (`by`), and its row's id (`id`). `care_recipient` is the
// recipient's one uploadable column, written in its own step first.
//
// `run(m, db, ctx)` is evaluated in the page from its source, so it uses only
// its arguments: `m` the module hook's modules, `db` window.caretookSync, and
// `ctx` the run's context (`writerContext`), with `ids` holding each table's
// row written so far. It returns the writer's result plus the row's `id`.
// sync-matrix.test.mjs fails an uploadable table with no entry.
import {
  conditionManagerId,
  entryProviderId,
  entryTodoId,
  matrixSheetCode,
  medicationConditionId,
  recordTagId,
  seriesRoleId,
} from "./sync-matrix.mjs";

/** A table written by its own writer: `writer` names it for the report. */
const own = (writer, run, id) => ({ writer, run, ...(id && { id }) });
/** A table written by another table's writer (`by`), with its row's id. */
const producedBy = (by, writer, id) => ({ by, writer, id });

export const SYNC_WRITERS = {
  // The recipient's "No known allergies", toggled (`ctx.recorded`: as the run
  // found it); before the allergy, whose writer clears it.
  care_recipient: own("allergies.setNoKnownAllergies", async (m, db, ctx) => ({
    ...(await m.allergies.setNoKnownAllergies(db, ctx.groupId, !ctx.recorded)),
    id: ctx.recipientId,
  })),
  // A note and its live document, as a draft's first change saves them.
  timeline_entry: own("liveEntry.materializeLiveEntry", async (m, db, ctx) => {
    const id = crypto.randomUUID();
    const r = await m.liveEntry.materializeLiveEntry(db, {
      id,
      groupId: ctx.groupId,
      kind: "note",
      title: `${ctx.tag} matrix note`,
      occurredAt: new Date().toISOString(),
      timeZone: "America/Los_Angeles",
    });
    return { ...r, id };
  }),
  provider: own("providers.createProvider", (m, db, ctx) =>
    m.providers.createProvider(db, ctx.groupId, {
      type: "other",
      name: `${ctx.tag} matrix provider`,
      phones: [{ label: "Office", number: "555-0100" }],
    }),
  ),
  // A place typed by name in the provider's form: saved with the link.
  provider_place: own("providers.updateProvider (newPlaces)", async (m, db, ctx) => {
    const r = await m.providers.updateProvider(db, ctx.ids.provider, {
      newPlaces: [`${ctx.tag} matrix place`],
    });
    if (!r.ok) return r;
    const [row] = await db.powersync.getAll("SELECT id FROM provider_place WHERE provider_id = ?", [
      ctx.ids.provider,
    ]);
    return row ? { ok: true, id: row.id } : { ok: false, error: "no provider_place written" };
  }),
  timeline_entry_provider: own(
    "providers.linkProvider",
    (m, db, ctx) => m.providers.linkProvider(db, ctx.ids.timeline_entry, ctx.ids.provider),
    (ids) => entryProviderId(ids.timeline_entry, ids.provider),
  ),
  // The provider's live document (its id is the provider's).
  note_document: own(
    "providers.createProviderDocument",
    (m, db, ctx) => m.providers.createProviderDocument(db, ctx.ids.provider),
    (ids) => ids.provider,
  ),
  // One burst of typing in the provider's notes, flushed as the editor's binding does.
  note_update: own("notes.bindNoteDoc", async (m, db, ctx) => {
    const doc = m.notes.createNoteDoc({ snapshot: null, updates: [] });
    const bound = m.notes.bindNoteDoc(doc, {
      db,
      documentId: ctx.ids.provider,
      groupId: ctx.groupId,
      canWrite: true,
    });
    doc.getText("matrix").insert(0, `${ctx.tag} matrix notes`);
    await bound.flush();
    bound.unbind();
    doc.destroy();
    const [row] = await db.powersync.getAll("SELECT id FROM note_update WHERE document_id = ?", [
      ctx.ids.provider,
    ]);
    return row ? { ok: true, id: row.id } : { ok: false, error: "no note_update written" };
  }),
  // With its "started" entry on the timeline.
  medication: own("medications.createMedication", (m, db, ctx) =>
    m.medications.createMedication(db, ctx.groupId, {
      name: `${ctx.tag} matrix medication`,
      dose: "1 tablet",
      schedule: { type: "asNeeded" },
      status: "current",
      type: "supplement",
    }),
  ),
  medication_pass: own("medicationPasses.createPass", (m, db, ctx) =>
    m.medicationPasses.createPass(db, ctx.groupId, { name: `${ctx.tag} pass`, time: "13:37" }),
  ),
  recipient_allergy: own("allergies.addAllergy", (m, db, ctx) =>
    m.allergies.addAllergy(db, ctx.groupId, {
      substance: `${ctx.tag} matrix allergy`,
      reaction: "Hives",
      severity: "mild",
    }),
  ),
  // Long ago, so the current period on the track doesn't change.
  care_period: own("carePeriods.createCarePeriod", (m, db, ctx) =>
    m.carePeriods.createCarePeriod(db, ctx.groupId, {
      type: "other",
      label: `${ctx.tag} matrix period`,
      startedAt: "2000-01-01T16:00:00.000Z",
      dateOnly: false,
    }),
  ),
  // Unassigned and undated, so it sits at the end of the open list.
  todo: own("todos.createTodo", (m, db, ctx) =>
    m.todos.createTodo(db, ctx.groupId, { title: `${ctx.tag} matrix todo`, providerId: ctx.ids.provider }),
  ),
  // A resolved one, so the profile's active list doesn't change; the matrix
  // provider manages it (condition_manager, below), and it writes its "added" entry.
  recipient_condition: own("conditions.addCondition", (m, db, ctx) =>
    m.conditions.addCondition(
      db,
      ctx.groupId,
      { name: `${ctx.tag} matrix condition`, status: "resolved", sinceYear: 2001, note: "Fictional" },
      { managerIds: [ctx.ids.provider] },
    ),
  ),
  medication_condition: own(
    "medicationConditions.setMedicationConditions",
    (m, db, ctx) =>
      m.medicationConditions.setMedicationConditions(db, ctx.ids.medication, [ctx.ids.recipient_condition]),
    (ids) => medicationConditionId(ids.medication, ids.recipient_condition),
  ),
  condition_manager: producedBy("recipient_condition", "conditions.addCondition (managerIds)", (ids) =>
    conditionManagerId(ids.recipient_condition, ids.provider),
  ),
  // One all-day event long ago (COUNT=1): one visit, nothing in Upcoming.
  // Its title is the run's series cleanup's (`<tag> series…`).
  appointment_series: own("series.createSeries", async (m, db, ctx) => {
    const r = await m.series.createSeries(db, {
      groupId: ctx.groupId,
      kind: "event",
      rule: "FREQ=DAILY;INTERVAL=1;COUNT=1",
      startsOn: "2000-01-01",
      startTime: null,
      allDay: true,
      timeZone: "America/Los_Angeles",
      title: `${ctx.tag} series matrix`,
      durationMinutes: null,
      place: null,
      providerIds: [],
    });
    return r.ok ? { ...r, id: r.seriesId } : r;
  }),
  // A new catalog name, added with the symptom that first uses it (one local
  // write); long ago, so today's summaries don't change. Its name is
  // sync-matrix.mjs's `matrixSymptomName`, for `cleanupSql`.
  symptom_type: own("timeline.createEntry (a new symptom name)", async (m, db, ctx) => {
    const name = `${ctx.tag} matrix symptom`;
    const r = await m.timeline.createEntry(db, ctx.groupId, {
      kind: "symptom",
      occurredAt: "2000-01-01T16:00:00.000Z",
      timeZone: "America/Los_Angeles",
      details: { name, severity: 1 },
    });
    if (!r.ok) return r;
    const [row] = await db.powersync.getAll("SELECT id FROM symptom_type WHERE group_id = ? AND name = ?", [
      ctx.groupId,
      name,
    ]);
    return row ? { ok: true, id: row.id } : { ok: false, error: "no symptom_type written" };
  }),
  // The matrix note links the matrix todo (both written above).
  timeline_entry_todo: own(
    "entryTodos.linkTodo",
    (m, db, ctx) => m.entryTodos.linkTodo(db, ctx.ids.timeline_entry, ctx.ids.todo),
    (ids) => entryTodoId(ids.timeline_entry, ids.todo),
  ),
  // A new tag (its id from the group, the name and the next free counter).
  // Its name is sync-matrix.mjs's `matrixTagName`, spelled out: this runs in the page.
  tag: own("tags.createTag", (m, db, ctx) => m.tags.createTag(db, ctx.groupId, `${ctx.tag} matrix tag`)),
  // The matrix tag on the matrix note (both written above).
  record_tag: own(
    "tags.tagRecord",
    (m, db, ctx) => m.tags.tagRecord(db, ctx.ids.tag, "entry", ctx.ids.timeline_entry),
    (ids) => recordTagId(ids.tag, ids.timeline_entry),
  ),
  // Device A's user was with the person at the matrix note.
  timeline_entry_member: own("entryMembers.linkMember", (m, db, ctx) =>
    m.entryMembers.linkMember(db, ctx.ids.timeline_entry, "with", { userId: ctx.userId }),
  ),
  // An event long ago (a need is an event's), then its Driver marked as needed.
  timeline_entry_need: own("entryNeeds.addNeed, after liveEntry.materializeLiveEntry", async (m, db, ctx) => {
    const r = await m.liveEntry.materializeLiveEntry(db, {
      id: ctx.eventId,
      groupId: ctx.groupId,
      kind: "event",
      title: `${ctx.tag} matrix event`,
      occurredAt: "2000-01-01T16:00:00.000Z",
      timeZone: "America/Los_Angeles",
    });
    if (!r.ok) return r;
    return m.entryNeeds.addNeed(db, ctx.eventId, "driver");
  }),
  // A new role of the group's own.
  // Its name is sync-matrix.mjs's `matrixRoleName`, spelled out: this runs in the page.
  group_role: own("groupRoles.addGroupRole", (m, db, ctx) =>
    m.groupRoles.addGroupRole(db, { groupId: ctx.groupId, name: `${ctx.tag} matrix role` }),
  ),
  // The matrix series needs a driver on every visit, marked from its one live
  // visit (long past: only the series' row is written). Its id is the role's
  // derived one, so a replay that adds no role still names it.
  appointment_series_role: own(
    "seriesRoles.needEveryVisit",
    async (m, db, ctx) => {
      const [visit] = await db.powersync.getAll(
        "SELECT id FROM timeline_entry WHERE series_id = ? AND deleted_at IS NULL",
        [ctx.ids.appointment_series],
      );
      if (!visit) return { ok: false, error: "the matrix series has no live visit" };
      return m.seriesRoles.needEveryVisit(db, visit.id, "driver");
    },
    (ids) => seriesRoleId(ids.appointment_series, "driver", null),
  ),
  // The matrix note belongs to the matrix event (`timeline_entry_need`'s writer
  // wrote the event). Its id is the need's entry: the context's `eventId`.
  timeline_entry_event: own("entryEvents.linkToEvent", async (m, db, ctx) => {
    const r = await m.entryEvents.linkToEvent(db, ctx.ids.timeline_entry, ctx.eventId);
    if (!r.ok) return r;
    const [row] = await db.powersync.getAll(
      "SELECT id FROM timeline_entry_event WHERE entry_id = ? AND event_id = ?",
      [ctx.ids.timeline_entry, ctx.eventId],
    );
    return row ? { ok: true, id: row.id } : { ok: false, error: "no timeline_entry_event written" };
  }),
  // A paper long ago (only a paper names medications), then the matrix
  // medication linked to it. The paper's id is the context's `paperId`.
  timeline_entry_medication: own(
    "entryMedications.linkToMedication, after liveEntry.materializeLiveEntry",
    async (m, db, ctx) => {
      const r = await m.liveEntry.materializeLiveEntry(db, {
        id: ctx.paperId,
        groupId: ctx.groupId,
        kind: "paperwork",
        title: `${ctx.tag} matrix paper`,
        occurredAt: "2000-01-01T16:00:00.000Z",
        timeZone: "America/Los_Angeles",
      });
      if (!r.ok) return r;
      const linked = await m.entryMedications.linkToMedication(db, ctx.paperId, ctx.ids.medication);
      if (!linked.ok) return linked;
      const [row] = await db.powersync.getAll(
        "SELECT id FROM timeline_entry_medication WHERE entry_id = ? AND medication_id = ?",
        [ctx.paperId, ctx.ids.medication],
      );
      return row ? { ok: true, id: row.id } : { ok: false, error: "no timeline_entry_medication written" };
    },
  ),
  // A to-do sheet's print, with no to-dos on it.
  printed_sheet: own("printedSheets.savePrintedSheets", async (m, db, ctx) => {
    const r = await m.printedSheets.savePrintedSheets(db, ctx.groupId, [
      {
        kind: "todos",
        code: ctx.sheetCode,
        layoutVersion: 1,
        shown: { locale: "en", people: [], sheets: [{ rows: [], newTodosTop: 300 }] },
      },
    ]);
    if (!r.ok) return r;
    const [row] = await db.powersync.getAll("SELECT id FROM printed_sheet WHERE code = ?", [ctx.sheetCode]);
    return row ? { ok: true, id: row.id } : { ok: false, error: "no printed_sheet written" };
  }),
};

/** What every writer's `ctx` starts from (`ids`: `matrixContext`'s, for the ids made up front). */
export const writerContext = ({ tag, groupId, recipientId, userId, recorded, ids }) => ({
  tag,
  groupId,
  recipientId,
  userId,
  recorded,
  eventId: ids.event,
  paperId: ids.paper,
  sheetCode: matrixSheetCode(tag),
  ids: {},
});

/**
 * A page expression calling `table`'s writer on device A: resolves to its
 * result, `{ ok, id, … }` or a refusal.
 */
export const writerCall = (table, ctx) => {
  const w = SYNC_WRITERS[table];
  if (!w?.run) throw new Error(`${table}: no writer of its own`);
  return `(async () => {
    const m = await window.caretookModules();
    const run = ${w.run.toString()};
    return run(m, window.caretookSync, ${JSON.stringify(ctx)});
  })()`;
};

/** A row's id once its writer has run: the writer's own answer, or `id(ids)` where it gives one. */
export const writtenId = (table, ids, result) => {
  const w = SYNC_WRITERS[table];
  return w.id ? w.id(ids) : result?.id;
};

/** The writers' ids under sync-matrix.mjs's names (`matrixContext`'s `ids`), for `cleanupSql` and later steps. */
export const matrixIds = (ids) => ({
  entry: ids.timeline_entry,
  provider: ids.provider,
  link: ids.timeline_entry_provider,
  providerPlace: ids.provider_place,
  medication: ids.medication,
  pass: ids.medication_pass,
  allergy: ids.recipient_allergy,
  period: ids.care_period,
  update: ids.note_update,
  todo: ids.todo,
  condition: ids.recipient_condition,
  medicationCondition: ids.medication_condition,
  conditionManager: ids.condition_manager,
  series: ids.appointment_series,
  symptomType: ids.symptom_type,
  entryTodo: ids.timeline_entry_todo,
  tag: ids.tag,
  recordTag: ids.record_tag,
  entryMember: ids.timeline_entry_member,
  entryNeed: ids.timeline_entry_need,
  groupRole: ids.group_role,
  seriesRole: ids.appointment_series_role,
  entryEvent: ids.timeline_entry_event,
  entryMedication: ids.timeline_entry_medication,
  printedSheet: ids.printed_sheet,
});

/** What `cleanupSql` doesn't remove: the note's own live document (materializeLiveEntry writes it). */
export const writerCleanupSql = (ids) =>
  ids.timeline_entry
    ? [
        `DELETE FROM note_update WHERE document_id = '${ids.timeline_entry}'`,
        `DELETE FROM note_document WHERE id = '${ids.timeline_entry}'`,
      ].join(";\n")
    : "SELECT 1";
