import type { EntryRole } from "@caretook/data/domain";
import type { ActionResult } from "../core/api";
import type { Schedule } from "./entrySchedule";
import type { Filled } from "../sync/deviceRow";
import type { SyncDb } from "../sync/index";
import type { DeviceRow } from "../sync/schema";
import type { EntryMemberRow } from "../timeline/entryMembers.sync";
import type { EntryRow } from "../timeline/timeline.sync";

import {
  entryNeedId,
  entryProviderId,
  entryTodoId,
  hereOnlyRoleId,
  timelineEntryContentZSchema,
} from "@caretook/data/schema";
import { eq, sql } from "drizzle-orm";
import { refuse } from "../core/api";
import { cancelPatch, UNCANCEL_PATCH } from "./eventCancel";
import {
  groupRoles,
  noteDocuments,
  noteUpdates,
  timelineEntries,
  timelineEntryNeeds,
  timelineEntryProviders,
  timelineEntryEvents,
  timelineEntryTodos,
  recordTags,
} from "../sync/schema";
import { recordTagRow } from "../tags/tags.sync";
import { linkTimes } from "../providers/entryProviders";
import { entryEventRow } from "../timeline/entryEvents.sync";
import { entryMemberRow, entryMembersQuery } from "../timeline/entryMembers.sync";
import { fitsEntry } from "../timeline/groupRoles.sync";
import {
  contentColumns,
  forbidden,
  groupFor,
  invalid,
  missing,
  nowTimestamp,
  readRows,
  toTimelineEntry,
  updateEntry,
  WRITER_ROLES,
} from "../timeline/timeline.sync";
import {
  buildNoteDoc,
  customRole,
  customRoleId,
  ENTRY_MEMBER_COPY_METADATA,
  encodeNoteDoc,
  toEntryRole,
} from "@caretook/data/domain";

// Local writes for appointments (events), beside timeline.ts: cancel, undo
// cancel and reschedule. Cancel and undo are ordinary updates of the cancel
// fields, so they're checked like any edit (writers only, events only: the
// content rules refuse cancel fields on other kinds), land at once and
// upload as a PATCH. Past events can be cancelled too. The server records
// who cancelled.

/** Cancel an event now, with an optional reason. A series visit is cancelled on its own (detached). */
export const cancelEvent = (db: SyncDb, id: string, reason?: string | null): Promise<ActionResult> =>
  updateEntry(db, id, cancelPatch(reason), { detach: true });

/** Undo a cancel: the event is back, without its reason or "rescheduled to". */
export const uncancelEvent = (db: SyncDb, id: string): Promise<ActionResult> =>
  updateEntry(db, id, { ...UNCANCEL_PATCH });

export type RescheduleInput = Schedule & {
  /** Keep the old event, cancelled and linking to a new one; otherwise just move it. */
  keepOldAsCancelled: boolean;
};

/** The event that holds the notes now: the same one when it just moved, else the new one. */
export type RescheduleResult = { ok: true; id: string } | Extract<ActionResult, { ok: false }>;

/**
 * Reschedule an event. Without `keepOldAsCancelled` it's an ordinary time
 * update: the event keeps its id, notes and links.
 *
 * With it, **one local transaction** (so a half-made reschedule never
 * syncs, and the upload queue has each row before what points at it): a new
 * event at the new time with the old one's title and place; copies of its
 * links to providers that aren't deleted (their ids from `entryProviderId`);
 * its live document, plus one note update carrying the old document's whole
 * Yjs state (devices can't write a snapshot), so the notes carry on there;
 * its live todos' links moved over, open and done (the old
 * event's link rows deleted, `entryTodoId(newId, todoId)` ones made);
 * copies of its live linked entries' links (`entryEventRow`; the old event
 * keeps its own);
 * copies of its tags (`recordTagRow`, derived ids; the old event keeps its own);
 * copies of the roles it needs (`entryNeedId`) and of its people
 * (`entryMemberRow`; not a blanked name; a claim stays one), flagged so one
 * who left, or was deleted, since doesn't refuse the move (`ENTRY_MEMBER_COPY_METADATA`);
 * a role held or needed there that's the old event's alone (here-only) gets
 * a row of its own on the new event under the same name (`hereOnlyRoleId`),
 * written after the new event (the server takes one only on a live entry),
 * and the copies hold that new role;
 * then the old event cancelled (now, unless it already was, keeping its
 * reason) with `rescheduled_to` the new one. The old document is left as it
 * was. Writers only, events only, and not one already rescheduled.
 *
 * A series visit rescheduled this way is "Only this visit": it's detached,
 * and a new event made for it is a one-off (its series day stays the old
 * one's).
 */
export const rescheduleEvent = async (
  db: SyncDb,
  id: string,
  { keepOldAsCancelled, ...schedule }: RescheduleInput,
): Promise<RescheduleResult> => {
  const [row] = await readRows<EntryRow>(db, {
    sql: "SELECT * FROM timeline_entry WHERE id = ? AND deleted_at IS NULL",
    params: [id],
  });
  const old = row ? toTimelineEntry(row) : null;
  if (!old) return missing as RescheduleResult;
  if (old.kind !== "event") return refuse("Only events can be rescheduled");
  const group = await groupFor(db, old.groupId);
  if (!group?.role || !WRITER_ROLES.includes(group.role)) return forbidden as RescheduleResult;

  const timing = {
    occurredAt: schedule.occurredAt,
    allDay: schedule.allDay,
    endsAt: schedule.allDay ? null : schedule.endsAt,
  };
  if (!keepOldAsCancelled) {
    const res = await updateEntry(db, id, timing, { detach: true });
    return res.ok ? { ok: true, id } : res;
  }
  if (old.rescheduledTo) return refuse("This event was already rescheduled");

  const newId = crypto.randomUUID();
  const fresh = timelineEntryContentZSchema.safeParse({
    kind: "event",
    title: old.title,
    occurredAt: timing.occurredAt,
    timeZone: old.timeZone,
    details: null,
    ...(timing.allDay && { allDay: true }),
    ...(timing.endsAt && { endsAt: timing.endsAt }),
    ...(old.place && { place: old.place }),
  });
  if (!fresh.success) return invalid(fresh.error) as RescheduleResult;
  const cancelled = timelineEntryContentZSchema.safeParse({
    kind: old.kind,
    title: old.title,
    body: old.body,
    occurredAt: old.occurredAt,
    timeZone: old.timeZone,
    details: old.details,
    allDay: old.allDay,
    endsAt: old.endsAt,
    place: old.place,
    cancelledAt: old.cancelledAt ?? new Date().toISOString(),
    cancelReason: old.cancelReason,
    rescheduledTo: newId,
    seriesId: old.seriesId,
    seriesDay: old.seriesDay,
    // A series visit moved on its own: the cancelled one stays, detached, and the new one is a one-off.
    seriesDetached: old.seriesDetached || !!old.seriesId,
  });
  if (!cancelled.success) return invalid(cancelled.error) as RescheduleResult;

  // The old notes: its snapshot and every update not yet folded into it.
  const [document] = await readRows<DeviceRow<typeof noteDocuments, "snapshot">>(db, {
    sql: "SELECT snapshot FROM note_document WHERE id = ?",
    params: [id],
  });
  const updates = await readRows<DeviceRow<typeof noteUpdates, "data">>(db, {
    sql: "SELECT data FROM note_update WHERE document_id = ? ORDER BY created_at, id",
    params: [id],
  });
  const parts = updates.map((u) => u.data).filter((d): d is string => !!d);
  let notes: string | null = null;
  if (document?.snapshot || parts.length) {
    const doc = buildNoteDoc(document?.snapshot, parts);
    notes = encodeNoteDoc(doc);
    doc.destroy();
  }
  const links = await readRows<
    Filled<DeviceRow<typeof timelineEntryProviders, "provider_id">, "provider_id">
  >(db, {
    sql: `SELECT l.provider_id FROM timeline_entry_provider l
          JOIN provider p ON p.id = l.provider_id AND p.deleted_at IS NULL
          WHERE l.entry_id = ? ORDER BY l.created_at, l.id`,
    params: [id],
  });
  const todoLinks = await readRows<Filled<DeviceRow<typeof timelineEntryTodos, "id" | "todo_id">, "todo_id">>(
    db,
    {
      sql: `SELECT l.id, l.todo_id FROM timeline_entry_todo l
          JOIN todo t ON t.id = l.todo_id AND t.deleted_at IS NULL
          WHERE l.entry_id = ? ORDER BY l.created_at, l.id`,
      params: [id],
    },
  );
  const entryLinks = await readRows<Filled<DeviceRow<typeof timelineEntryEvents, "entry_id">, "entry_id">>(
    db,
    {
      sql: `SELECT l.entry_id FROM timeline_entry_event l
          JOIN timeline_entry x ON x.id = l.entry_id AND x.deleted_at IS NULL
          WHERE l.event_id = ? ORDER BY l.created_at, l.id`,
      params: [id],
    },
  );
  const tagLinks = await readRows<Filled<DeviceRow<typeof recordTags, "tag_id">, "tag_id">>(db, {
    sql: "SELECT tag_id FROM record_tag WHERE entry_id = ? ORDER BY created_at, id",
    params: [id],
  });
  // The old event's own (here-only) roles: each becomes the new event's own
  // role of that name, by its old id.
  const hereOnly = new Map<string, { id: string; name: string }>();
  for (const one of await readRows<Filled<DeviceRow<typeof groupRoles, "id" | "name">, "name">>(db, {
    sql: `SELECT id, name FROM group_role
          WHERE group_id = ? AND lower(entry_id) = lower(?) AND builtin IS NULL AND name <> ''
          ORDER BY id`,
    params: [old.groupId, id],
  }))
    hereOnly.set(one.id.toLowerCase(), { id: hereOnlyRoleId(old.groupId, newId, one.name), name: one.name });
  const hereOnlyUsed = new Map<string, string>();
  // A role that doesn't fit (`fitsEntry`: one this device doesn't know, or a
  // group's own whose row isn't here yet) would refuse the move, so its needs
  // and people aren't copied. One that fits is the role the copy holds.
  const fitting = new Map<string, Promise<boolean>>();
  const fitOf = async (stored: string | null): Promise<EntryRole | null> => {
    const role = toEntryRole(stored ?? "");
    if (!role) return null;
    if (!fitting.has(role)) fitting.set(role, fitsEntry(db.drizzle, old, role));
    if (!(await fitting.get(role))) return null;
    const own = hereOnly.get(customRoleId(role)?.toLowerCase() ?? "");
    if (!own) return role;
    hereOnlyUsed.set(own.id, own.name);
    return customRole(own.id);
  };
  const needs: EntryRole[] = [];
  for (const need of await readRows<DeviceRow<typeof timelineEntryNeeds, "role">>(db, {
    sql: "SELECT role FROM timeline_entry_need WHERE entry_id = ? ORDER BY created_at, id",
    params: [id],
  })) {
    const role = await fitOf(need.role);
    if (role) needs.push(role);
  }
  // Reads no blank names.
  const people: ReturnType<typeof entryMemberRow>[] = [];
  for (const link of await readRows<EntryMemberRow>(db, entryMembersQuery(id))) {
    const role = await fitOf(link.role);
    if (!role) continue;
    people.push(
      entryMemberRow(db, {
        groupId: old.groupId,
        entryId: newId,
        role,
        userId: link.user_id,
        contactId: link.contact_id ?? null,
        name: link.name,
        // The server refuses it on a typed name.
        claimed: !!link.user_id && link.claimed === 1,
      }),
    );
  }

  const now = nowTimestamp();
  const audit = { createdAt: now, updatedAt: now, createdBy: db.userId, updatedBy: db.userId };
  await db.drizzle.transaction(async (tx) => {
    await tx.insert(timelineEntries).values({
      id: newId,
      groupId: old.groupId,
      recipientId: old.recipientId,
      kind: "event",
      ...contentColumns(fresh.data),
      cancelledBy: null,
      deletedAt: null,
      ...audit,
    });
    await tx.insert(noteDocuments).values({
      id: newId,
      groupId: old.groupId,
      subject: "entry",
      entryId: newId,
      providerId: null,
      snapshot: null,
      text: "",
      ...audit,
    });
    for (const [roleId, name] of hereOnlyUsed) {
      await tx.insert(groupRoles).values({
        id: roleId,
        groupId: old.groupId,
        name,
        entryId: newId,
        ...audit,
      });
    }
    if (notes) {
      await tx.insert(noteUpdates).values({
        id: crypto.randomUUID(),
        groupId: old.groupId,
        documentId: newId,
        data: notes,
        createdAt: now,
        createdBy: db.userId,
      });
    }
    const linkedAt = linkTimes(now, links.length);
    for (const [i, { provider_id: providerId }] of links.entries()) {
      await tx.insert(timelineEntryProviders).values({
        id: entryProviderId(newId, providerId),
        groupId: old.groupId,
        entryId: newId,
        providerId,
        ...audit,
        createdAt: linkedAt[i],
        updatedAt: linkedAt[i],
      });
    }
    for (const { id: linkId, todo_id: todoId } of todoLinks) {
      await tx.delete(timelineEntryTodos).where(eq(timelineEntryTodos.id, linkId));
      await tx.insert(timelineEntryTodos).values({
        id: entryTodoId(newId, todoId),
        groupId: old.groupId,
        entryId: newId,
        todoId,
        ...audit,
      });
    }
    for (const { entry_id: entryId } of entryLinks) {
      await tx.insert(timelineEntryEvents).values(entryEventRow(db, old.groupId, entryId, newId));
    }
    for (const { tag_id: tagId } of tagLinks) {
      await tx.insert(recordTags).values(recordTagRow(db, old.groupId, tagId, "entry", newId));
    }
    for (const role of needs) {
      await tx.insert(timelineEntryNeeds).values({
        id: entryNeedId(newId, role),
        groupId: old.groupId,
        entryId: newId,
        role,
        ...audit,
      });
    }
    for (const p of people) {
      // `_metadata` is PowerSync's, outside the Drizzle table (as a todo's flags).
      await tx.run(
        sql`INSERT INTO timeline_entry_member
              (id, group_id, entry_id, role, user_id, contact_id, name, claimed, created_at, updated_at,
               created_by, updated_by, _metadata)
            VALUES (${p.id}, ${p.groupId}, ${p.entryId}, ${p.role}, ${p.userId}, ${p.contactId}, ${p.name}, ${p.claimed},
              ${p.createdAt}, ${p.updatedAt}, ${p.createdBy}, ${p.updatedBy}, ${ENTRY_MEMBER_COPY_METADATA})`,
      );
    }
    await tx
      .update(timelineEntries)
      .set({
        ...contentColumns(cancelled.data),
        cancelledBy: old.cancelledAt ? old.cancelledBy : db.userId,
        updatedAt: now,
        updatedBy: db.userId,
      })
      .where(eq(timelineEntries.id, id));
  });
  return { ok: true, id: newId };
};
