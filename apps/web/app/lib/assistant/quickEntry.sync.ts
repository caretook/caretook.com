import type { AssistantAction, DoseDetails, BatchDose, TimelineEntryContent } from "@caretook/data/schema";
import type { ActionResult, FieldIssue } from "../core/api";
import type { SyncDb } from "../sync/index";
import type { DeviceRow } from "../sync/schema";
import type { MedicationRow } from "../medications/medications.sync";
import type { ProviderRow } from "../providers/providers.sync";

import { isLoggerRole, isWriterRole } from "@caretook/data/permissions";
import { eq } from "drizzle-orm";
import {
  actionDocument,
  asNeededGivenThen,
  assistantActionZSchema,
  entryProviderId,
  hasNoSlot,
  isIntervalTiming,
  isSymptomDetails,
  nothingAtThatTime,
  nothingLeftToday,
  nutritionDetailsOf,
  timelineEntryContentZSchema,
} from "@caretook/data/schema";
import { refuse } from "../core/api";
import { loadDueDoses, passHasCurrentMedications, toDueDosesInput } from "../medications/dueDoses.sync";
import {
  claimDoseIds,
  doseRows,
  medicationQuery,
  type RecipientRow,
  recipientQuery,
  toMedication,
} from "../medications/medications.sync";
import { providerQuery, toProvider } from "../providers/providers.sync";
import { linkTimes } from "../providers/entryProviders";
import {
  noteDocuments,
  noteUpdates,
  todos,
  timelineEntries,
  timelineEntryProviders,
  timelineEntryTodos,
} from "../sync/schema";
import { entryTodoRow } from "../todos/entryTodos.sync";
import { plannedTodo } from "../todos/todos.sync";
import { addSymptomTypeIn } from "../timeline/symptomTypes.sync";
import {
  contentColumns,
  forbidden,
  futureRefusal,
  groupFor,
  invalid,
  nowTimestamp,
  readRows,
  symptomTypeColumn,
  withSymptomName,
} from "../timeline/timeline.sync";
import type { NoteMention } from "@caretook/data/domain";
import { encodeNoteDoc, noteDocFromText } from "@caretook/data/domain";
import { givenInBatch } from "@caretook/data/schema";
import { doseSlotWritten, repeatsDose } from "./doseSlotWritten";

// Carrying out assistant actions (quick entry's cards) on this device: every
// action in ONE local transaction, so a line is saved whole or not at all,
// and the upload queue has each entry before its document and links. Each
// row is checked as the forms' own writes check it (`createEntry`,
// `logDose`, `materializeLiveEntry`, `linkProvider`): the shared content
// schemas, the writer role, no future time on a past-only kind, a live
// medication or provider in the group. A scheduled dose names the slot it's
// written against (`doseSlotWritten`: the nearest, given or not; an interval's
// instance, after the batch's earlier doses), as the server's quick entry names
// it, and takes the slot's id as the server gives it: random when a row has it,
// unless that row is the same answer for the same slot saying nothing different
// (`repeatsDose`), which the line then answers with, writing nothing. A pass (`givePass`) is the medication
// strip's Given all by name: the doses `givenInBatch` plans for the open slots
// of the round its moment is for, as one round. A todo (`addTodo`) is checked as
// `createTodo` checks it (`plannedTodo`) and written in the same transaction;
// it isn't an entry. Its `eventId` is written as a link row
// (`timeline_entry_todo`). A symptom adds its name's catalog row when the group
// has none, and a deleted name saves as its replacement (`addSymptomTypeIn`). A refused action refuses the batch, naming
// the action it was.

export type RunActionsResult =
  | {
      ok: true;
      /** Every entry (and todo) written, in order (a pass writes one per medication; a repeated dose none): what Undo removes. */
      ids: string[];
      /** Each action's entries (an `addTodo`'s todo; a repeated dose's: the one already there), in the actions' order. */
      byAction: string[][];
    }
  | { ok: false; error: string; issues: FieldIssue[]; index: number | null };

type EntryInsert = typeof timelineEntries.$inferInsert;

type Rows =
  | EntryRows
  /** A repeated dose: the one already on its slot's id, written again by nobody. */
  | { logged: string }
  /** A todo (not an entry), and the entry it's linked to. */
  | { todo: typeof todos.$inferInsert; link?: typeof timelineEntryTodos.$inferInsert };

type EntryRows = {
  entry: EntryInsert;
  /** More entries the action writes with it (a pass's other doses). */
  more?: EntryInsert[];
  /** A note's, event's or lab results' live document: its text, with the providers it mentions (`actionDocument`). */
  document?: { text: string | null; mentions: NoteMention[] };
  providerIds?: string[];
  /** A symptom's content: its name is resolved over the catalog in the write (`addSymptomTypeIn`). */
  symptom?: TimelineEntryContent;
};

const deviceTimeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

const refuseAt = (error: string, index: number | null, issues?: FieldIssue[]): RunActionsResult => ({
  ...refuse(error, issues),
  index,
});

/**
 * The content an action writes, before the role and group checks (a pass's doses are planned apart). Lab results are
 * dated in the recipient's zone (`theirZone`), as the server dates them: an all-day one starts their day.
 */
const contentOf = (
  action: Exclude<AssistantAction, { type: "givePass" | "addTodo" }>,
  timeZone: string,
  theirZone: string,
) => {
  switch (action.type) {
    case "logVital":
      return {
        kind: "vital",
        occurredAt: action.occurredAt,
        timeZone,
        body: action.note ?? null,
        details: { readings: action.readings },
      };
    case "logSymptom":
      return {
        kind: "symptom",
        occurredAt: action.occurredAt,
        timeZone,
        body: action.note ?? null,
        details: { name: action.name, severity: action.severity ?? null },
      };
    case "logNutrition":
      return {
        kind: "nutrition",
        title: action.title ?? null,
        occurredAt: action.occurredAt,
        timeZone,
        body: action.note ?? null,
        details: nutritionDetailsOf(action),
      };
    case "logDose":
      return {
        kind: "dose",
        occurredAt: action.occurredAt,
        timeZone,
        details: {
          medicationId: action.medicationId,
          status: action.status,
          ...(action.amount && { amount: action.amount }),
          ...(action.note && { note: action.note }),
        },
      };
    case "addNote":
      return {
        kind: "note",
        title: action.title ?? null,
        occurredAt: action.occurredAt,
        timeZone,
        details: null,
      };
    case "addEvent":
      return {
        kind: "event",
        title: action.title,
        occurredAt: action.occurredAt,
        timeZone: action.timeZone,
        details: null,
        ...(action.allDay && { allDay: true }),
        ...(action.endsAt && { endsAt: action.endsAt }),
        ...(action.place && { place: action.place }),
      };
    case "addLabResults":
      return {
        kind: "labResults",
        title: action.title ?? null,
        occurredAt: action.occurredAt,
        timeZone: theirZone,
        details: action.results ? { results: action.results } : null,
        ...(action.allDay && { allDay: true }),
      };
  }
};

/**
 * Carry out `actions` in the group, in order, in one local transaction.
 * Returns the new entries' ids (in order; a pass writes one per medication
 * still open in it) for Undo, or the
 * first refusal with the index of the action refused (null when the whole
 * batch is: a viewer, a group with no recipient). Nothing is written unless
 * every action passes. Entries are dated in the device's zone, as the forms
 * date them; an event carries its own, and lab results take the recipient's. `typedTimes`: the indexes of med times
 * dated by a typed time, refused with nothing to give as their cards warn.
 */
export const runActions = async (
  db: SyncDb,
  groupId: string,
  actions: readonly unknown[],
  {
    timeZone = deviceTimeZone(),
    typedTimes = new Set(),
  }: { timeZone?: string; typedTimes?: ReadonlySet<number> } = {},
): Promise<RunActionsResult> => {
  const group = await groupFor(db, groupId);
  // Loggers: writers, and an Easy helper (who logs, but adds no todos and
  // links no providers: those are setup).
  if (!group || !isLoggerRole(group.role)) return refuseAt("You don't have permission to do that.", null);
  const writer = isWriterRole(group.role);
  if (!group.recipient) return refuseAt("This care group has no care recipient yet", null);
  if (!actions.length) return { ok: true, ids: [], byAction: [] };

  const [recipient] = await readRows<RecipientRow>(db, recipientQuery(groupId));
  const theirZone = recipient?.time_zone || timeZone;
  const now = nowTimestamp();
  const audit = { createdAt: now, updatedAt: now, createdBy: db.userId, updatedBy: db.userId };
  const planned: Rows[] = [];
  // The doses the batch has planned, logged or a pass's: a later pass is planned with them.
  const plannedDoses: BatchDose[] = [];
  for (const [index, input] of actions.entries()) {
    const parsed = assistantActionZSchema.safeParse(input);
    if (!parsed.success) {
      const { issues } = invalid(parsed.error) as { issues: FieldIssue[] };
      return refuseAt("This card can't be saved as it is.", index, issues);
    }
    const action = parsed.data;
    if (action.type === "givePass") {
      const doses = await passDoses(db, groupId, action, timeZone, plannedDoses, typedTimes.has(index));
      if (!doses.ok) return refuseAt(doses.error, index, doses.issues);
      const [first, ...more] = doses.rows;
      planned.push({ entry: first!, more });
      continue;
    }
    if (action.type === "addTodo") {
      if (!writer) return refuseAt("You don't have permission to do that.", index);
      const { type: _type, ...input } = action;
      // Checked as the form checks it (a live event in the group); the event is a link row.
      const todo = await plannedTodo(db, groupId, input);
      if (!todo.ok) return refuseAt(todo.error, index, todo.issues);
      const link = input.eventId ? entryTodoRow(db, groupId, input.eventId, todo.row.id) : null;
      planned.push({ todo: todo.row, ...(link && { link }) });
      continue;
    }
    const content = timelineEntryContentZSchema.safeParse(contentOf(action, timeZone, theirZone));
    if (!content.success) {
      const { issues } = invalid(content.error) as { issues: FieldIssue[] };
      return refuseAt("This card can't be saved as it is.", index, issues);
    }
    const future = futureRefusal(content.data.kind, content.data.occurredAt);
    if (future && !future.ok) return refuseAt(future.error, index, future.issues);
    let data: TimelineEntryContent = content.data;
    // A named scheduled dose's slot id, when no row has it; else a random one.
    let slotId: string | null = null;

    if (action.type === "logDose") {
      const [row] = await readRows<MedicationRow>(db, medicationQuery(action.medicationId));
      const medication = row ? toMedication(row) : null;
      if (!medication || medication.deletedAt || medication.groupId !== groupId)
        return refuseAt("That medication is gone. It may have been deleted.", index);
      // A scheduled dose names the slot it's written against, as the server's quick entry names it.
      const slot = hasNoSlot(medication.schedule) ? null : await slotNamed(db, groupId, action, plannedDoses);
      if (slot && data.kind === "dose") data = { ...data, details: { ...data.details, ...slot.named } };
      const details = data.details as DoseDetails;
      const taken = slot?.id ? await slotTaken(db, slot.id) : null;
      if (taken?.live && repeatsDose(details, taken.details)) {
        planned.push({ logged: taken.id });
        continue;
      }
      if (slot?.id && !taken) slotId = slot.id;
      plannedDoses.push({ occurredAt: data.occurredAt, details });
    }
    const documented =
      action.type === "addNote" || action.type === "addEvent" || action.type === "addLabResults"
        ? action
        : null;
    const providerIds = [...new Set(documented?.providerIds)];
    const mentions: NoteMention[] = [];
    for (const providerId of providerIds) {
      const [row] = await readRows<ProviderRow>(db, providerQuery(providerId));
      const provider = row ? toProvider(row) : null;
      if (!provider || provider.deletedAt || provider.groupId !== groupId)
        return refuseAt("That contact is gone. It may have been deleted.", index);
      mentions.push({ id: provider.id, label: provider.name });
    }

    const id = slotId ?? crypto.randomUUID();
    planned.push({
      entry: {
        id,
        groupId,
        recipientId: group.recipient.id,
        kind: data.kind,
        ...contentColumns(data),
        ...symptomTypeColumn(groupId, data),
        cancelledBy: null,
        deletedAt: null,
        ...audit,
      },
      // A note's, event's or lab results' text is its live document, written with it (empty with none).
      ...(documented && { document: actionDocument(documented, mentions) }),
      // An Easy helper's note keeps its mentions in the text, unlinked.
      providerIds: writer ? providerIds : [],
      ...(data.kind === "symptom" && isSymptomDetails(data.details) && { symptom: data }),
    });
  }

  await db.drizzle.transaction(async (tx) => {
    for (const rows of planned) {
      if ("logged" in rows) continue;
      if ("todo" in rows) {
        await tx.insert(todos).values(rows.todo);
        if (rows.link) await tx.insert(timelineEntryTodos).values(rows.link);
        continue;
      }
      const { more, document, providerIds, symptom } = rows;
      let { entry } = rows;
      if (entry.kind === "dose") await claimDoseIds(tx, [entry, ...(more ?? [])]);
      // A symptom's name joins the catalog in the same write, when it's new;
      // a deleted name saves as its replacement (as `createEntry`).
      if (symptom && isSymptomDetails(symptom.details)) {
        const row = await addSymptomTypeIn(tx, {
          groupId,
          name: symptom.details.name,
          userId: db.userId,
          now,
        });
        const resolved = withSymptomName(symptom, row);
        entry = {
          ...entry,
          details: contentColumns(resolved).details,
          ...symptomTypeColumn(groupId, resolved, row),
        };
      }
      await tx.insert(timelineEntries).values(entry);
      for (const row of more ?? []) await tx.insert(timelineEntries).values(row);
      if (document) {
        await tx.insert(noteDocuments).values({
          id: entry.id,
          groupId,
          subject: "entry",
          entryId: entry.id,
          providerId: null,
          snapshot: null,
          text: "",
          ...audit,
        });
        if (document.text?.trim()) {
          // Devices can't write a snapshot: the text goes in as the document's first update.
          const doc = noteDocFromText(document.text, document.mentions);
          await tx.insert(noteUpdates).values({
            id: crypto.randomUUID(),
            groupId,
            documentId: entry.id,
            data: encodeNoteDoc(doc),
            createdAt: now,
            createdBy: db.userId,
          });
          doc.destroy();
        }
      }
      const linkedAt = linkTimes(now, providerIds?.length ?? 0);
      for (const [i, providerId] of (providerIds ?? []).entries())
        await tx.insert(timelineEntryProviders).values({
          id: entryProviderId(entry.id, providerId),
          groupId,
          entryId: entry.id,
          providerId,
          ...audit,
          createdAt: linkedAt[i],
          updatedAt: linkedAt[i],
        });
    }
  });
  const byAction = planned.map((p) =>
    "logged" in p ? [p.logged] : "todo" in p ? [p.todo.id] : [p.entry.id, ...(p.more ?? []).map((r) => r.id)],
  );
  const written = planned.flatMap((p, i) => ("logged" in p ? [] : byAction[i]!));
  return { ok: true, ids: written, byAction };
};

/**
 * The slot a scheduled dose logged at its moment is written against, on what
 * was due then (as `loadDueDoses` reads it) with the doses the batch planned
 * before it (`doseSlotWritten`): its med time and time, with the slot's id
 * (null for none), or null for no slot (off schedule).
 */
const slotNamed = async (
  db: SyncDb,
  groupId: string,
  action: { medicationId: string; occurredAt: string; status: DoseDetails["status"] },
  batch: readonly BatchDose[],
) => {
  const at = new Date(action.occurredAt);
  const input = toDueDosesInput(await loadDueDoses(db, groupId, at), at);
  return doseSlotWritten(input, action, batch);
};

/** The row on a dose's slot id, live or deleted, with what its dose says; null for none. */
const slotTaken = async (db: SyncDb, id: string) => {
  const [row] = await readRows<DeviceRow<typeof timelineEntries, "id" | "deleted_at" | "details">>(db, {
    sql: "SELECT id, deleted_at, details FROM timeline_entry WHERE id = ?",
    params: [id],
  });
  if (!row) return null;
  const details = (row.details ? JSON.parse(row.details) : {}) as Partial<
    Pick<DoseDetails, "status" | "amount" | "note" | "passId" | "scheduledFor">
  >;
  return { id: row.id, live: !row.deleted_at, details };
};

/**
 * A pass given by name at `occurredAt` (`givenInBatch`): one dose per open slot
 * of the round that moment is for, given then, in one round (joining one
 * already started). Refused when the pass is gone or has no medications, or
 * there's nothing to give: the round is done (or this batch has given it already), there's none today or tomorrow,
 * or on an interval none is near or a dose wouldn't answer it. Nothing to give
 * says "at that time" on an interval or at a `typed` time, as the card does. An
 * as-needed one gives each of its current medications at that moment, whatever
 * the time, refused only when that minute's round is given already.
 */
const passDoses = async (
  db: SyncDb,
  groupId: string,
  action: Extract<AssistantAction, { type: "givePass" }>,
  timeZone: string,
  plannedDoses: BatchDose[],
  typed: boolean,
): Promise<{ ok: true; rows: EntryInsert[] } | { ok: false; error: string; issues: FieldIssue[] }> => {
  const at = new Date(action.occurredAt);
  const future = futureRefusal("dose", action.occurredAt);
  if (future && !future.ok) return future;
  // What's due then (as `loadDueDoses` reads today's).
  const rows = await loadDueDoses(db, groupId, at);
  const passRow = rows.passes.find((p) => p.id === action.passId);
  if (!passRow || passRow.deleted_at || passRow.group_id !== groupId)
    return { ok: false, error: "That med time is gone. It may have been deleted.", issues: [] };
  const input = toDueDosesInput(rows, at);
  const { round, writes: given } = givenInBatch(input, input.passes, action.passId, plannedDoses);
  const pass = input.passes.find((p) => p.id === action.passId);
  const name = passRow.name ?? "This med time";
  const hasMedications = () => passHasCurrentMedications(input.medications, action.passId);
  // Writes first: one from due can have doses to give with no round today or tomorrow.
  if (!given.length && !round && !hasMedications())
    return { ok: false, error: `${name} has no medications.`, issues: [] };
  if (!given.length) {
    const error =
      pass?.timing?.type === "asNeeded"
        ? asNeededGivenThen(name)
        : isIntervalTiming(pass?.timing) || typed
          ? nothingAtThatTime(name)
          : nothingLeftToday(name);
    return { ok: false, error, issues: [] };
  }
  return doseRows(
    db,
    groupId,
    given.map((w) => ({ ...w, timeZone })),
  );
};

/**
 * Soft delete exactly these entries (and todos: quick entry's line can add
 * one), in one local transaction (quick entry's Undo: the line it just
 * saved). Ones already gone are left alone; any in a group you can't write
 * refuses the lot.
 */
export const removeEntries = async (db: SyncDb, ids: readonly string[]): Promise<ActionResult> => {
  const live: { id: string; groupId: string; todo: boolean; mine: boolean }[] = [];
  for (const id of new Set(ids)) {
    // Any kind (doses and medication changes too), so not through `toTimelineEntry`.
    const [row] = await readRows<
      (
        | DeviceRow<typeof timelineEntries, "id" | "group_id" | "created_by">
        | DeviceRow<typeof todos, "id" | "group_id" | "created_by">
      ) & { todo: number }
    >(db, {
      sql: `SELECT id, group_id, 0 AS todo, created_by FROM timeline_entry WHERE id = ? AND deleted_at IS NULL
            UNION ALL SELECT id, group_id, 1 AS todo, created_by FROM todo WHERE id = ? AND deleted_at IS NULL`,
      params: [id, id],
    });
    if (row?.group_id)
      live.push({
        id: row.id,
        groupId: row.group_id,
        todo: !!row.todo,
        mine: !row.todo && row.created_by === db.userId,
      });
  }
  for (const groupId of new Set(live.map((e) => e.groupId))) {
    const group = await groupFor(db, groupId);
    // Quick entry's Undo removes what this device just saved: an Easy helper's own entries.
    if (!isLoggerRole(group?.role)) return forbidden;
    const theirs = isWriterRole(group?.role) || live.every((e) => e.groupId !== groupId || e.mine);
    if (!theirs) return forbidden;
  }
  if (!live.length) return { ok: true };
  const now = nowTimestamp();
  await db.drizzle.transaction(async (tx) => {
    for (const entry of live)
      if (entry.todo)
        await tx
          .update(todos)
          .set({ deletedAt: now, updatedAt: now, updatedBy: db.userId })
          .where(eq(todos.id, entry.id));
      else
        await tx
          .update(timelineEntries)
          .set({ deletedAt: now, updatedAt: now, updatedBy: db.userId })
          .where(eq(timelineEntries.id, entry.id));
  });
  return { ok: true };
};
