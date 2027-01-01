// The sync matrix (roundtrip.mjs): one row per synced table on the device
// (apps/web/app/lib/sync/schema.ts), so that "a row reaches a second device"
// is proven once, here, and never by an area check.
//
// - `device` tables are the upload switch's (packages/api/src/sync.ts
//   HANDLERS): device A writes a row to its local SQLite, it uploads through
//   `sync.upload` and the services, and device B must hold it.
// - `server` tables are written only by the services (or the seeds): a
//   seeded row must be on both devices.
//
// A new synced table adds a row here; scripts/project/sync-matrix.test.mjs
// fails until it does. `care_recipient` is uploadable for one column only
// (`no_known_allergies_at`), so roundtrip patches it in its own step
// (`RECIPIENT_PATCH`) rather than inserting a row.
//
// Every row the matrix writes carries the run's tag, and `cleanupSql` removes
// them (soft deletes where the table has them), so it passes run after run.
import { createHash, randomUUID } from "node:crypto";
import { PLAIN_CODE_ALPHABET } from "../../packages/data/src/domain/core/plainCode.ts";

/** PowerSync's timestamp text, as the device writes it (`toLocalTimestamp`). */
export const localTimestamp = (date = new Date()) => date.toISOString().replace(/Z$/, "000Z");

/** The version 5 UUID of `name` in `namespace` (packages/data's `uuidV5`). */
export const uuidV5 = (name, namespace) => {
  const ns = Buffer.from(namespace.replace(/-/g, ""), "hex");
  const hash = createHash("sha1").update(ns).update(name, "utf8").digest().subarray(0, 16);
  hash[6] = (hash[6] & 0x0f) | 0x50;
  hash[8] = (hash[8] & 0x3f) | 0x80;
  const h = hash.toString("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
};

/** packages/data's ENTRY_PROVIDER_NAMESPACE: a link's id comes from its entry and provider. */
export const ENTRY_PROVIDER_NAMESPACE = "7c0e4f2a-9a51-4d5e-8b3f-2f6d1c9e4a10";
export const entryProviderId = (entryId, providerId) =>
  uuidV5(`${entryId.toLowerCase()}:${providerId.toLowerCase()}`, ENTRY_PROVIDER_NAMESPACE);

/** packages/data's PROVIDER_PLACE_NAMESPACE: a link's id comes from its provider and place, in that order. */
export const PROVIDER_PLACE_NAMESPACE = "5b0c7f52-6e0b-4f0e-9d43-0b8a6f6f2c1d";
export const providerPlaceId = (providerId, placeId) =>
  uuidV5(`${providerId.toLowerCase()}:${placeId.toLowerCase()}`, PROVIDER_PLACE_NAMESPACE);

/** packages/data's MEDICATION_CONDITION_NAMESPACE: a link's id comes from its medication and condition. */
export const MEDICATION_CONDITION_NAMESPACE = "3d6b8f1e-2c47-4a9d-b5e0-8f7a1c2d9e43";
export const medicationConditionId = (medicationId, conditionId) =>
  uuidV5(`${medicationId.toLowerCase()}:${conditionId.toLowerCase()}`, MEDICATION_CONDITION_NAMESPACE);

/** packages/data's CONDITION_MANAGER_NAMESPACE: a link's id comes from its condition and provider. */
export const CONDITION_MANAGER_NAMESPACE = "8a2e4c71-5b9d-4f06-a3c8-1e7d9b4f2a65";
export const conditionManagerId = (conditionId, providerId) =>
  uuidV5(`${conditionId.toLowerCase()}:${providerId.toLowerCase()}`, CONDITION_MANAGER_NAMESPACE);

/** packages/data's ENTRY_TODO_NAMESPACE: a link's id comes from its entry and todo. */
export const ENTRY_TODO_NAMESPACE = "2fa00756-8b6f-4ca0-b198-c34baab5a7ce";
export const entryTodoId = (entryId, todoId) =>
  uuidV5(`${entryId.toLowerCase()}:${todoId.toLowerCase()}`, ENTRY_TODO_NAMESPACE);

/** packages/data's ENTRY_EVENT_NAMESPACE: a link's id comes from its entry and event, in that order. */
export const ENTRY_EVENT_NAMESPACE = "9d5ea6b4-1117-4ad5-9bbd-d0c9d1cd6f2c";
export const entryEventId = (entryId, eventId) =>
  uuidV5(`${entryId.toLowerCase()}:${eventId.toLowerCase()}`, ENTRY_EVENT_NAMESPACE);

/** packages/data's ENTRY_MEDICATION_NAMESPACE: a link's id comes from its entry and medication, in that order. */
export const ENTRY_MEDICATION_NAMESPACE = "5589c047-d3e0-4172-ba52-2f9e0cd2405f";
export const entryMedicationId = (entryId, medicationId) =>
  uuidV5(`${entryId.toLowerCase()}:${medicationId.toLowerCase()}`, ENTRY_MEDICATION_NAMESPACE);

/** packages/data's SYMPTOM_TYPE_NAMESPACE: a catalog row's id comes from its group and folded name. */
export const SYMPTOM_TYPE_NAMESPACE = "b4e7c2d9-6a13-4f58-9c0e-2d8a5f1b7e36";
/** packages/data's `symptomKey`: case and spaces folded. */
export const symptomKey = (name) => name.trim().replace(/\s+/g, " ").toLocaleLowerCase("en-US");
export const symptomTypeId = (groupId, name) =>
  uuidV5(`${groupId.toLowerCase()}:${symptomKey(name)}`, SYMPTOM_TYPE_NAMESPACE);
/** The matrix's new catalog name (a symptom's), unique to the run by its tag. */
export const matrixSymptomName = (tag) => `${tag} matrix symptom`;

/** packages/data's TAG_NAMESPACE and RECORD_TAG_NAMESPACE: a tag's id comes from its group, key and counter; a link's from its tag and record. */
export const TAG_NAMESPACE = "19faa300-620b-4ca1-b150-6e6d3826303c";
export const RECORD_TAG_NAMESPACE = "37bf062e-a4b6-42b1-a4ce-d687ffdcfc7a";
/** packages/data's `tagKey`: case and spaces folded. */
export const tagKey = (name) => name.trim().replace(/\s+/g, " ").toLocaleLowerCase("en-US");
export const tagId = (groupId, name, counter = 0) =>
  uuidV5(`${groupId.toLowerCase()}:${counter}:${tagKey(name)}`, TAG_NAMESPACE);
export const recordTagId = (tagIdValue, recordId) =>
  uuidV5(`${tagIdValue.toLowerCase()}:${recordId.toLowerCase()}`, RECORD_TAG_NAMESPACE);
/** packages/data's ENTRY_MEMBER_NAMESPACE: a member's row id comes from its entry, role and user. */
export const ENTRY_MEMBER_NAMESPACE = "438c7e68-25bc-41ac-b19c-38e8f617a750";
export const entryMemberId = (entryId, role, userId) =>
  uuidV5(`${entryId.toLowerCase()}:${role}:${userId.toLowerCase()}`, ENTRY_MEMBER_NAMESPACE);
/** packages/data's ENTRY_NEED_NAMESPACE: a need's id comes from its entry and role. */
export const ENTRY_NEED_NAMESPACE = "f85e14fc-33b6-463d-be25-ab4efd142797";
export const entryNeedId = (entryId, role) =>
  uuidV5(`${entryId.toLowerCase()}:${role}`, ENTRY_NEED_NAMESPACE);
/** packages/data's GROUP_ROLE_NAMESPACE: a group's own role's id comes from its group and folded name. */
export const GROUP_ROLE_NAMESPACE = "5c4a9ddd-00c0-4a4e-ac01-f88342547086";
/** packages/data's `roleKey`: case and spaces folded. */
export const roleKey = (name) => name.trim().replace(/\s+/g, " ").toLocaleLowerCase("en-US");
export const groupRoleId = (groupId, name) =>
  uuidV5(`${groupId.toLowerCase()}:${roleKey(name)}`, GROUP_ROLE_NAMESPACE);
/** packages/data's SERIES_ROLE_NAMESPACE: a series role's id comes from its series, role and member (null: the need). */
export const SERIES_ROLE_NAMESPACE = "42d6d81c-d220-429b-9301-a0e4522822ef";
export const seriesRoleId = (seriesId, role, userId) =>
  uuidV5(
    userId === null
      ? `${seriesId.toLowerCase()}:${role}`
      : `${seriesId.toLowerCase()}:${role}:${userId.toLowerCase()}`,
    SERIES_ROLE_NAMESPACE,
  );
/** The matrix's new role, unique to the run by its tag. */
export const matrixRoleName = (tag) => `${tag} matrix role`;
/** The matrix's new tag, unique to the run by its tag. */
export const matrixTagName = (tag) => `${tag} matrix tag`;

/** The matrix's printed sheet's code, from the run's tag: 8 of the characters a code may have. */
export const matrixSheetCode = (tag) =>
  [...createHash("sha1").update(tag).digest().subarray(0, 8)]
    .map((byte) => PLAIN_CODE_ALPHABET[byte % PLAIN_CODE_ALPHABET.length])
    .join("");

/** An empty Yjs update (base64): the smallest valid `note_update`. */
const EMPTY_YJS_UPDATE = "AAA=";

/**
 * Everything a run's rows need: the group, its recipient, the writer (device
 * A's user), the tag and the ids, made up front so each row can name the
 * ones before it.
 */
export const matrixContext = ({ tag, groupId, recipientId, userId }) => {
  const entry = randomUUID();
  const provider = randomUUID();
  const place = randomUUID();
  const medication = randomUUID();
  const condition = randomUUID();
  const todo = randomUUID();
  const event = randomUUID();
  const paper = randomUUID();
  const series = randomUUID();
  return {
    tag,
    groupId,
    recipientId,
    userId,
    now: localTimestamp(),
    ids: {
      entry,
      provider,
      link: entryProviderId(entry, provider),
      place,
      providerPlace: providerPlaceId(provider, place),
      medication,
      pass: randomUUID(),
      allergy: randomUUID(),
      period: randomUUID(),
      update: randomUUID(),
      todo,
      condition,
      medicationCondition: medicationConditionId(medication, condition),
      conditionManager: conditionManagerId(condition, provider),
      series,
      symptomType: symptomTypeId(groupId, matrixSymptomName(tag)),
      entryTodo: entryTodoId(entry, todo),
      tag: tagId(groupId, matrixTagName(tag)),
      recordTag: recordTagId(tagId(groupId, matrixTagName(tag)), entry),
      entryMember: entryMemberId(entry, "with", userId),
      event,
      entryNeed: entryNeedId(event, "driver"),
      groupRole: groupRoleId(groupId, matrixRoleName(tag)),
      seriesRole: seriesRoleId(series, "driver", null),
      entryEvent: entryEventId(entry, event),
      paper,
      entryMedication: entryMedicationId(paper, medication),
      printedSheet: randomUUID(),
    },
  };
};

/** A local INSERT of `row` into `table` (the device's column names). */
const insert = (table, row) => {
  const columns = Object.keys(row);
  return {
    sql: `INSERT INTO ${table} (${columns.join(", ")}) VALUES (${columns.map(() => "?").join(", ")})`,
    params: Object.values(row),
  };
};

const audit = (ctx) => ({
  created_at: ctx.now,
  updated_at: ctx.now,
  created_by: ctx.userId,
  updated_by: ctx.userId,
});

/** A device-written table: `id` is the row device B must hold, `write` A's local statements. */
const device = (table, id, write) => ({ table, by: "device", id, write });
/** A server-written table: `id` is a psql query for a seeded row in the group. */
const server = (table, idSql) => ({ table, by: "server", idSql });

/** Rows in upload order: each one's parents come before it. */
export const SYNC_MATRIX = [
  // A note (links and documents need a note or an event).
  device(
    "timeline_entry",
    (ctx) => ctx.ids.entry,
    (ctx) =>
      insert("timeline_entry", {
        id: ctx.ids.entry,
        group_id: ctx.groupId,
        recipient_id: ctx.recipientId,
        kind: "note",
        occurred_at: ctx.now,
        time_zone: "America/Los_Angeles",
        title: `${ctx.tag} matrix note`,
        body: null,
        details: null,
        deleted_at: null,
        all_day: 0,
        ...audit(ctx),
      }),
  ),
  device(
    "provider",
    (ctx) => ctx.ids.provider,
    (ctx) =>
      insert("provider", {
        id: ctx.ids.provider,
        group_id: ctx.groupId,
        type: "other",
        name: `${ctx.tag} matrix provider`,
        phones: "[]",
        status: "current",
        is_primary: 0,
        deleted_at: null,
        ...audit(ctx),
      }),
  ),
  // The provider works at the matrix place (its writer makes the place with the link).
  device(
    "provider_place",
    (ctx) => ctx.ids.providerPlace,
    (ctx) =>
      insert("provider_place", {
        id: ctx.ids.providerPlace,
        group_id: ctx.groupId,
        provider_id: ctx.ids.provider,
        place_id: ctx.ids.place,
        ...audit(ctx),
      }),
  ),
  device(
    "timeline_entry_provider",
    (ctx) => ctx.ids.link,
    (ctx) =>
      insert("timeline_entry_provider", {
        id: ctx.ids.link,
        group_id: ctx.groupId,
        entry_id: ctx.ids.entry,
        provider_id: ctx.ids.provider,
        ...audit(ctx),
      }),
  ),
  // The provider's live document (its id is the provider's), then one update to it.
  device(
    "note_document",
    (ctx) => ctx.ids.provider,
    (ctx) =>
      insert("note_document", {
        id: ctx.ids.provider,
        group_id: ctx.groupId,
        subject: "provider",
        provider_id: ctx.ids.provider,
        snapshot: null,
        text: "",
        ...audit(ctx),
      }),
  ),
  device(
    "note_update",
    (ctx) => ctx.ids.update,
    (ctx) =>
      insert("note_update", {
        id: ctx.ids.update,
        group_id: ctx.groupId,
        document_id: ctx.ids.provider,
        data: EMPTY_YJS_UPDATE,
        created_at: ctx.now,
        created_by: ctx.userId,
      }),
  ),
  device(
    "medication",
    (ctx) => ctx.ids.medication,
    (ctx) =>
      insert("medication", {
        id: ctx.ids.medication,
        group_id: ctx.groupId,
        recipient_id: ctx.recipientId,
        name: `${ctx.tag} matrix medication`,
        schedule: JSON.stringify({ type: "asNeeded" }),
        status: "current",
        deleted_at: null,
        // The type column uploads and syncs with the rest.
        type: "supplement",
        ...audit(ctx),
      }),
  ),
  device(
    "medication_pass",
    (ctx) => ctx.ids.pass,
    (ctx) =>
      insert("medication_pass", {
        id: ctx.ids.pass,
        group_id: ctx.groupId,
        recipient_id: ctx.recipientId,
        name: `${ctx.tag} pass`,
        time: "13:37",
        sort_order: 999,
        deleted_at: null,
        ...audit(ctx),
      }),
  ),
  device(
    "recipient_allergy",
    (ctx) => ctx.ids.allergy,
    (ctx) =>
      insert("recipient_allergy", {
        id: ctx.ids.allergy,
        group_id: ctx.groupId,
        recipient_id: ctx.recipientId,
        substance: `${ctx.tag} matrix allergy`,
        severity: "unknown",
        deleted_at: null,
        ...audit(ctx),
      }),
  ),
  // Long ago, so the current period on the track doesn't change.
  device(
    "care_period",
    (ctx) => ctx.ids.period,
    (ctx) =>
      insert("care_period", {
        id: ctx.ids.period,
        group_id: ctx.groupId,
        recipient_id: ctx.recipientId,
        type: "other",
        label: `${ctx.tag} matrix period`,
        started_at: "2000-01-01T08:00:00.000000Z",
        date_only: 0,
        deleted_at: null,
        ...audit(ctx),
      }),
  ),
  // Unassigned and undated, so it sits at the end of the open list.
  device(
    "todo",
    (ctx) => ctx.ids.todo,
    (ctx) =>
      insert("todo", {
        id: ctx.ids.todo,
        group_id: ctx.groupId,
        recipient_id: ctx.recipientId,
        title: `${ctx.tag} matrix todo`,
        assignee_id: null,
        assignee_name: null,
        due_on: null,
        due_time: null,
        done_at: null,
        done_by: null,
        deleted_at: null,
        ...audit(ctx),
      }),
  ),
  // A resolved one, so the profile's active list doesn't change.
  device(
    "recipient_condition",
    (ctx) => ctx.ids.condition,
    (ctx) =>
      insert("recipient_condition", {
        id: ctx.ids.condition,
        group_id: ctx.groupId,
        recipient_id: ctx.recipientId,
        name: `${ctx.tag} matrix condition`,
        status: "resolved",
        since_year: 2001,
        since_month: null,
        note: null,
        diagnosed_by_id: null,
        deleted_at: null,
        ...audit(ctx),
      }),
  ),
  // The matrix medication is for the matrix condition (both written above).
  device(
    "medication_condition",
    (ctx) => ctx.ids.medicationCondition,
    (ctx) =>
      insert("medication_condition", {
        id: ctx.ids.medicationCondition,
        group_id: ctx.groupId,
        medication_id: ctx.ids.medication,
        condition_id: ctx.ids.condition,
        ...audit(ctx),
      }),
  ),
  // The matrix provider manages the matrix condition (both written above).
  device(
    "condition_manager",
    (ctx) => ctx.ids.conditionManager,
    (ctx) =>
      insert("condition_manager", {
        id: ctx.ids.conditionManager,
        group_id: ctx.groupId,
        condition_id: ctx.ids.condition,
        provider_id: ctx.ids.provider,
        ...audit(ctx),
      }),
  ),
  // An appointment series long ago (series are events only), with
  // `topped_up_through` set, so the server writes no visits of its own and
  // nothing shows in Upcoming.
  device(
    "appointment_series",
    (ctx) => ctx.ids.series,
    (ctx) =>
      insert("appointment_series", {
        id: ctx.ids.series,
        group_id: ctx.groupId,
        recipient_id: ctx.recipientId,
        kind: "event",
        rule: "FREQ=DAILY;INTERVAL=1;COUNT=1",
        starts_on: "2000-01-01",
        start_time: null,
        all_day: 1,
        time_zone: "America/Los_Angeles",
        title: `${ctx.tag} matrix series`,
        duration_minutes: null,
        place: null,
        provider_ids: "[]",
        topped_up_through: "2000-01-01",
        deleted_at: null,
        ...audit(ctx),
      }),
  ),
  // Patched, not inserted: see RECIPIENT_PATCH.
  { table: "care_recipient", by: "patch" },
  server("care_group", (ctx) => `SELECT '${ctx.groupId}'`),
  server(
    "care_group_member",
    (ctx) => `SELECT id FROM care_group_member WHERE group_id = '${ctx.groupId}' ORDER BY id LIMIT 1`,
  ),
  server(
    "user",
    (ctx) =>
      `SELECT user_id FROM care_group_member WHERE group_id = '${ctx.groupId}' ORDER BY user_id LIMIT 1`,
  ),
  server(
    "member_contact_share",
    (ctx) => `SELECT id FROM member_contact_share WHERE group_id = '${ctx.groupId}' ORDER BY id LIMIT 1`,
  ),
  server(
    "care_recipient_home",
    (ctx) => `SELECT id FROM care_recipient_home WHERE group_id = '${ctx.groupId}' ORDER BY id LIMIT 1`,
  ),
  server(
    "care_recipient_home_address",
    (ctx) =>
      `SELECT id FROM care_recipient_home_address WHERE group_id = '${ctx.groupId}' ORDER BY id LIMIT 1`,
  ),
  // Writers' devices only: both matrix devices are writers.
  server(
    "care_recipient_details",
    (ctx) => `SELECT id FROM care_recipient_details WHERE group_id = '${ctx.groupId}' ORDER BY id LIMIT 1`,
  ),
  // A stored document (written as the documents service confirms one; no
  // bytes): a directive, so every member's stream carries it. Writers also
  // get ID and insurance cards, through their own stream.
  server(
    "recipient_document",
    (ctx) =>
      `WITH added AS (INSERT INTO recipient_document (group_id, recipient_id, kind, name, mime, file_bytes, file_key, wrapped_key, state, created_by, updated_by) VALUES ('${ctx.groupId}', '${ctx.recipientId}', 'directive', '${ctx.tag} matrix document', 'application/pdf', 1024, '${ctx.tag}-file', 'AAAA', 'ready', '${ctx.userId}', '${ctx.userId}') RETURNING id) SELECT id FROM added`,
  ),
  // The text read from that document (as the documents service stores one), under its id.
  server(
    "recipient_document_text",
    (ctx) =>
      `WITH added AS (INSERT INTO recipient_document_text (id, group_id, kind, audience, text, pages, pages_read, created_by, updated_by) SELECT id, group_id, kind, audience, '${ctx.tag} matrix text', 3, 2, '${ctx.userId}', '${ctx.userId}' FROM recipient_document WHERE group_id = '${ctx.groupId}' AND name = '${ctx.tag} matrix document' RETURNING id) SELECT id FROM added`,
  ),
  // What the group's printed Timeline sheet shows (one row a group; an earlier run may have left it).
  server(
    "sheet_choice",
    (ctx) =>
      `WITH added AS (INSERT INTO sheet_choice (group_id, choice, created_by, updated_by) VALUES ('${ctx.groupId}', '{"pain":true,"symptoms":[],"vitals":["sleep"]}', '${ctx.userId}', '${ctx.userId}') ON CONFLICT (group_id) DO UPDATE SET choice = EXCLUDED.choice RETURNING id) SELECT id FROM added`,
  ),
  // A new name in the group's symptom catalog (its id derived from the group and the name).
  device(
    "symptom_type",
    (ctx) => ctx.ids.symptomType,
    (ctx) =>
      insert("symptom_type", {
        id: ctx.ids.symptomType,
        group_id: ctx.groupId,
        name: matrixSymptomName(ctx.tag),
        name_key: symptomKey(matrixSymptomName(ctx.tag)),
        ...audit(ctx),
      }),
  ),
  // The matrix note links the matrix todo (both written above).
  device(
    "timeline_entry_todo",
    (ctx) => ctx.ids.entryTodo,
    (ctx) =>
      insert("timeline_entry_todo", {
        id: ctx.ids.entryTodo,
        group_id: ctx.groupId,
        entry_id: ctx.ids.entry,
        todo_id: ctx.ids.todo,
        ...audit(ctx),
      }),
  ),
  // A new tag in the group's list (its id derived from the group and the name).
  device(
    "tag",
    (ctx) => ctx.ids.tag,
    (ctx) =>
      insert("tag", {
        id: ctx.ids.tag,
        group_id: ctx.groupId,
        name: matrixTagName(ctx.tag),
        name_key: tagKey(matrixTagName(ctx.tag)),
        ...audit(ctx),
      }),
  ),
  // The matrix tag on the matrix note (both written above).
  device(
    "record_tag",
    (ctx) => ctx.ids.recordTag,
    (ctx) =>
      insert("record_tag", {
        id: ctx.ids.recordTag,
        group_id: ctx.groupId,
        tag_id: ctx.ids.tag,
        entry_id: ctx.ids.entry,
        todo_id: null,
        provider_id: null,
        medication_id: null,
        ...audit(ctx),
      }),
  ),
  // Device A's user was with the person at the matrix note.
  device(
    "timeline_entry_member",
    (ctx) => ctx.ids.entryMember,
    (ctx) =>
      insert("timeline_entry_member", {
        id: ctx.ids.entryMember,
        group_id: ctx.groupId,
        entry_id: ctx.ids.entry,
        role: "with",
        user_id: ctx.userId,
        name: null,
        claimed: 0,
        ...audit(ctx),
      }),
  ),
  // The matrix event needs a driver (its writer writes the event first).
  device(
    "timeline_entry_need",
    (ctx) => ctx.ids.entryNeed,
    (ctx) =>
      insert("timeline_entry_need", {
        id: ctx.ids.entryNeed,
        group_id: ctx.groupId,
        entry_id: ctx.ids.event,
        role: "driver",
        ...audit(ctx),
      }),
  ),
  // A new role of the group's own (its id derived from the group and the name).
  device(
    "group_role",
    (ctx) => ctx.ids.groupRole,
    (ctx) =>
      insert("group_role", {
        id: ctx.ids.groupRole,
        group_id: ctx.groupId,
        name: matrixRoleName(ctx.tag),
        ...audit(ctx),
      }),
  ),
  // The matrix series needs a driver on every visit.
  device(
    "appointment_series_role",
    (ctx) => ctx.ids.seriesRole,
    (ctx) =>
      insert("appointment_series_role", {
        id: ctx.ids.seriesRole,
        group_id: ctx.groupId,
        series_id: ctx.ids.series,
        role: "driver",
        user_id: null,
        from_series_id: null,
        ...audit(ctx),
      }),
  ),
  // The matrix note belongs to the matrix event (both written above).
  device(
    "timeline_entry_event",
    (ctx) => ctx.ids.entryEvent,
    (ctx) =>
      insert("timeline_entry_event", {
        id: ctx.ids.entryEvent,
        group_id: ctx.groupId,
        entry_id: ctx.ids.entry,
        event_id: ctx.ids.event,
        ...audit(ctx),
      }),
  ),
  // The matrix paper names the matrix medication (its writer writes the paper first).
  device(
    "timeline_entry_medication",
    (ctx) => ctx.ids.entryMedication,
    (ctx) =>
      insert("timeline_entry_medication", {
        id: ctx.ids.entryMedication,
        group_id: ctx.groupId,
        entry_id: ctx.ids.paper,
        medication_id: ctx.ids.medication,
        ...audit(ctx),
      }),
  ),
  // What a printed sheet showed.
  device(
    "printed_sheet",
    (ctx) => ctx.ids.printedSheet,
    (ctx) =>
      insert("printed_sheet", {
        id: ctx.ids.printedSheet,
        group_id: ctx.groupId,
        kind: "todos",
        code: matrixSheetCode(ctx.tag),
        layout_version: 1,
        shown: JSON.stringify({ locale: "en", people: [], sheets: [{ rows: [], newTodosTop: 300 }] }),
        ...audit(ctx),
      }),
  ),
];

/**
 * care_recipient's one uploadable column: device A records "No known
 * allergies" (or clears it, if it's recorded), and device B must see the
 * change. Before the allergy row, which clears it on the server.
 */
export const RECIPIENT_PATCH = {
  table: "care_recipient",
  write: (ctx, recorded) => ({
    sql: "UPDATE care_recipient SET no_known_allergies_at = ? WHERE id = ?",
    params: [recorded ? null : ctx.now, ctx.recipientId],
  }),
  /** Device B's view: whether it's recorded now. */
  read: (ctx) => ({
    sql: "SELECT no_known_allergies_at IS NOT NULL AS recorded FROM care_recipient WHERE id = ?",
    params: [ctx.recipientId],
  }),
};

/** Removes the run's rows from Postgres, and puts the recipient's "No known allergies" back. */
export const cleanupSql = (ctx, recordedAt) =>
  [
    `DELETE FROM timeline_entry_provider WHERE id = '${ctx.ids.link}'`,
    `DELETE FROM provider_place WHERE id = '${ctx.ids.providerPlace}'`,
    `UPDATE provider SET deleted_at = now() WHERE deleted_at IS NULL AND group_id = '${ctx.groupId}' AND name = '${ctx.tag} matrix place'`,
    `DELETE FROM timeline_entry_todo WHERE id = '${ctx.ids.entryTodo}'`,
    `DELETE FROM timeline_entry_event WHERE id = '${ctx.ids.entryEvent}'`,
    `DELETE FROM timeline_entry_medication WHERE id = '${ctx.ids.entryMedication}'`,
    `DELETE FROM printed_sheet WHERE id = '${ctx.ids.printedSheet}'`,
    `DELETE FROM record_tag WHERE id = '${ctx.ids.recordTag}'`,
    `DELETE FROM tag WHERE id = '${ctx.ids.tag}'`,
    `DELETE FROM timeline_entry_member WHERE id = '${ctx.ids.entryMember}'`,
    `DELETE FROM timeline_entry_need WHERE id = '${ctx.ids.entryNeed}'`,
    `DELETE FROM group_role WHERE id = '${ctx.ids.groupRole}'`,
    `DELETE FROM appointment_series_role WHERE id = '${ctx.ids.seriesRole}'`,
    `DELETE FROM note_update WHERE document_id IN ('${ctx.ids.event}', '${ctx.ids.paper}')`,
    `DELETE FROM note_document WHERE id IN ('${ctx.ids.event}', '${ctx.ids.paper}')`,
    `DELETE FROM medication_condition WHERE id = '${ctx.ids.medicationCondition}'`,
    `DELETE FROM condition_manager WHERE id = '${ctx.ids.conditionManager}'`,
    `DELETE FROM note_update WHERE document_id = '${ctx.ids.provider}'`,
    `DELETE FROM note_document WHERE id = '${ctx.ids.provider}'`,
    // The note, the event, the paper, and the medication's "started" entry the service wrote with it.
    `UPDATE timeline_entry SET deleted_at = now() WHERE deleted_at IS NULL AND (id IN ('${ctx.ids.entry}', '${ctx.ids.event}', '${ctx.ids.paper}') OR details->>'medicationId' = '${ctx.ids.medication}' OR details->>'conditionId' = '${ctx.ids.condition}')`,
    ...[
      "provider",
      "medication",
      "medication_pass",
      "recipient_allergy",
      "care_period",
      "todo",
      "appointment_series",
    ].map(
      (t) =>
        `UPDATE ${t} SET deleted_at = now() WHERE deleted_at IS NULL AND id IN ('${ctx.ids.provider}', '${ctx.ids.medication}', '${ctx.ids.pass}', '${ctx.ids.allergy}', '${ctx.ids.period}', '${ctx.ids.todo}', '${ctx.ids.series}')`,
    ),
    `UPDATE recipient_condition SET deleted_at = now() WHERE deleted_at IS NULL AND id = '${ctx.ids.condition}'`,
    // The catalog row (never soft-deleted), after the symptom that added it lets go of it.
    `UPDATE timeline_entry SET deleted_at = coalesce(deleted_at, now()), symptom_type_id = NULL WHERE symptom_type_id = '${ctx.ids.symptomType}'`,
    `DELETE FROM symptom_type WHERE id = '${ctx.ids.symptomType}'`,
    `DELETE FROM recipient_document WHERE group_id = '${ctx.groupId}' AND name = '${ctx.tag} matrix document'`,
    `UPDATE care_recipient SET no_known_allergies_at = ${recordedAt ? `'${recordedAt}'` : "NULL"} WHERE id = '${ctx.recipientId}' AND no_known_allergies_at IS DISTINCT FROM ${recordedAt ? `'${recordedAt}'::timestamptz` : "NULL"}`,
  ].join(";\n");

// ---------------------------------------------------------------------------
// The column comparison (B-371): a row reaching the other
// device isn't enough; every column its stream sends must arrive as written.

/**
 * Words that can follow a FROM table without being its alias: packages/data's
 * `CLAUSE_WORDS` (syncConfig.ts) without FROM, copied because plain Node can't
 * load that file; sync-matrix.test.mjs holds the two equal.
 */
export const NOT_AN_ALIAS = new Set(["WHERE", "INNER", "LEFT", "RIGHT", "FULL", "CROSS", "JOIN", "ON"]);

/**
 * The columns each table's stream sends, keyed by the table's name on the
 * device: every `SELECT <columns> FROM <table> [[AS] <alias>]` in
 * powersync/sync-config.yaml (comments dropped, a `"table".` prefix
 * stripped), under the alias when there is one (`FROM public_profile AS
 * "user"` gives `user`), unioned per name. `sync-matrix.test.mjs` holds it to
 * packages/data's reader (`deviceColumns`).
 */
export const streamColumns = (configText) => {
  const text = configText
    .split("\n")
    .filter((line) => !line.trimStart().startsWith("#"))
    .join("\n");
  const out = new Map();
  const tableAndAlias = /\bSELECT\s+([\s\S]+?)\s+FROM\s+"?([a-z_]+)"?(?:\s+(AS\s+)?("?)([a-z_]+)\4)?/gi;
  for (const m of text.matchAll(tableAndAlias)) {
    const [, , from, as, quote, alias] = m;
    const isAlias = alias && (as || quote || !NOT_AN_ALIAS.has(alias.toUpperCase()));
    const table = isAlias ? alias : from;
    const set = out.get(table) ?? new Set();
    for (const raw of m[1].split(",")) set.add(raw.trim().replace(/^"?[a-z_]+"?\./, ""));
    out.set(table, set);
  }
  return new Map([...out].map(([t, s]) => [t, [...s]]));
};

/**
 * Columns the server sets by design, so device B's value isn't what device A
 * wrote: `table → column → why`, and `"*"` for every device-written table.
 * Only for rows written on a device (a server-written row is compared device
 * to device). Each must name a column its table's stream sends
 * (`exceptionProblems`).
 */
export const SERVER_SET_COLUMNS = {
  "*": {
    created_at: "the services stamp their own save time (syncRegistry's serverSet)",
    updated_at: "the services stamp their own save time (syncRegistry's serverSet)",
  },
  timeline_entry: { series_detached: "Postgres's default (false) for a row that isn't a series visit" },
  note_update: {
    updated_by: "the services stamp it with the writer; the device's update has no such column",
  },
  note_document: { editors: "the server keeps who edited (serverSet); a new document's is {}" },
  todo: { claimed: "Postgres's default (false) for a todo nobody claimed; only the server sets it" },
  group_role: { hidden: "Postgres's default (false) for a role nobody hid; an added role never sends it" },
};

/**
 * Every exception that names a table or column its stream doesn't send;
 * `"*"`'s columns are checked against each of `deviceTables`.
 */
export const exceptionProblems = (exceptions, columns, deviceTables = []) =>
  Object.entries(exceptions).flatMap(([key, cols]) =>
    (key === "*" ? deviceTables : [key]).flatMap((table) => {
      const sent = columns.get(table);
      if (!sent) return [`${table}: no stream sends this table`];
      return Object.keys(cols)
        .filter((c) => !sent.includes(c))
        .map((c) => `${table}.${c}: its stream doesn't send this column`);
    }),
  );

/** The row one of the matrix's INSERTs writes: `column → value`. */
export const writtenRow = ({ sql, params }) => {
  const columns =
    /\(([^)]*)\)\s+VALUES/
      .exec(sql)?.[1]
      .split(",")
      .map((c) => c.trim()) ?? [];
  return Object.fromEntries(columns.map((c, i) => [c, params[i]]));
};

/** JSON text compares by value (Postgres reformats it); everything else exactly. */
const sameValue = (a, b) => {
  if (a === b) return true;
  if (typeof a !== "string" || typeof b !== "string" || !/^[[{]/.test(a) || !/^[[{]/.test(b)) return false;
  try {
    const sorted = (v) =>
      v && typeof v === "object" && !Array.isArray(v)
        ? Object.fromEntries(
            Object.keys(v)
              .sort()
              .map((k) => [k, sorted(v[k])]),
          )
        : Array.isArray(v)
          ? v.map(sorted)
          : v;
    return JSON.stringify(sorted(JSON.parse(a))) === JSON.stringify(sorted(JSON.parse(b)));
  } catch {
    return false;
  }
};

/**
 * The columns where `actual` differs from `expected`, over `columns`, minus
 * the named `skip` ones: `["column: expected → actual"]`. A column `expected`
 * doesn't name is expected empty (null), as the writer's own row holds it.
 */
export const columnMismatches = (expected, actual, columns, skip = {}) =>
  columns
    .filter((c) => !(c in skip))
    .filter((c) => !sameValue(expected[c] ?? null, actual?.[c] ?? null))
    .map((c) => `${c}: ${JSON.stringify(expected[c] ?? null)} → ${JSON.stringify(actual?.[c] ?? null)}`);
