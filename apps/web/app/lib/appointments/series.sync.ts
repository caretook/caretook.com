import type { SeriesKind, TimelineEntryContent } from "@caretook/data/schema";
import type { PlanSeries, PlanVisit, SeriesEditChange, SeriesScope } from "@caretook/data/series";
import type { TimelineEntry } from "../core/rpc";
import type { ActionResult } from "../core/api";
import type { Filled } from "../sync/deviceRow";
import type { SyncDb } from "../sync/index";
import type { DeviceRow } from "../sync/schema";
import type { EntryRemoval, EntryRow, KeptEntry, LocalQuery } from "../timeline/timeline.sync";
import type { UndoOutcome } from "../app-shell/recentActions";
import type { CopiedRole } from "./seriesRoles.sync";

import {
  appointmentSeriesCreateZSchema,
  entryProviderId,
  timelineEntryContentZSchema,
} from "@caretook/data/schema";
import { frame } from "@caretook/data/i18n";
import { and, eq, isNull } from "drizzle-orm";
import { sameValue } from "../app-shell/editUndo";
import { refuse } from "../core/api";
import { rescheduleEvent } from "./appointments.sync";
import { appointmentSeries, noteDocuments, timelineEntries, timelineEntryProviders } from "../sync/schema";
import { linkTimes } from "../providers/entryProviders";
import { textOf } from "../i18n/text";
import {
  contentColumns,
  forbidden,
  groupFor,
  invalid,
  missing,
  nowTimestamp,
  prepareRemoval,
  readRows,
  removeEntry,
  scrubEntry,
  toTimelineEntry,
  updateEntry,
  writeBackEntry,
  WRITER_ROLES,
} from "../timeline/timeline.sync";
import {
  addDays,
  dayInZone,
  isPastVisit,
  scrubbedColumns,
  SERIES_AHEAD_DAYS,
  seriesVisitId,
} from "@caretook/data/domain";

// Repeating appointments on the device.
// `createSeries` writes a series and its visits in one local transaction;
// `seriesQuery` reads one for the entry page. Expanding a rule needs rrule
// (`@caretook/data/series`), loaded here only when a series is written, so
// pages that only read a series never load it. The device never tops up: the
// server does.

/** What a new series is made from: its rule and its template. */
export type NewSeries = {
  groupId: string;
  kind: SeriesKind;
  rule: string;
  /** The first local day ("YYYY-MM-DD") in `timeZone`. */
  startsOn: string;
  /** "HH:MM" in `timeZone`; null when all day. */
  startTime: string | null;
  allDay: boolean;
  /** The recipient's zone. */
  timeZone: string;
  title: string | null;
  durationMinutes: number | null;
  place: string | null;
  providerIds: string[];
};

export type CreateSeriesResult =
  { ok: true; seriesId: string; firstVisitId: string; visits: number } | Extract<ActionResult, { ok: false }>;

/**
 * Write a series and every visit through today + 90 days (or its first
 * visit, if that's later) in **one local transaction**, so the upload queue
 * has the series before its visits and each visit before its document and
 * links. Each visit is an ordinary note or event from the template, with
 * its id from `seriesVisitId`, its provider links and an empty document.
 *
 * `firstVisit` is the draft or new entry the series was set up from: it
 * becomes the first visit and keeps its id (and notes), moved to the first
 * day the rule gives. Writers only; validated with the server's rules.
 */
export const createSeries = async (
  db: SyncDb,
  input: NewSeries,
  { firstVisit, now = new Date() }: { firstVisit?: string; now?: Date } = {},
): Promise<CreateSeriesResult> => {
  const group = await groupFor(db, input.groupId);
  if (!group?.role || !WRITER_ROLES.includes(group.role)) return forbidden as CreateSeriesResult;
  if (!group.recipient) return refuse("This care group has no care recipient yet");

  // The entry it was set up from, if it's already stored: it must be live, in
  // the group, of the series' kind and not in a series yet. Its providers join the template's.
  const [adopted] = firstVisit
    ? await readRows<EntryRow>(db, { sql: "SELECT * FROM timeline_entry WHERE id = ?", params: [firstVisit] })
    : [];
  const stored = adopted ? toTimelineEntry(adopted) : null;
  if (adopted && (!stored || stored.groupId !== input.groupId || stored.deletedAt))
    return missing as CreateSeriesResult;
  if (stored && (stored.kind !== input.kind || stored.seriesId)) return refuse("This entry can't repeat");
  const links = firstVisit
    ? await readRows<Filled<DeviceRow<typeof timelineEntryProviders, "id" | "provider_id">, "provider_id">>(
        db,
        {
          sql: `SELECT l.id, l.provider_id FROM timeline_entry_provider l
              JOIN provider p ON p.id = l.provider_id AND p.deleted_at IS NULL
              WHERE l.entry_id = ? ORDER BY l.created_at, l.id`,
          params: [firstVisit],
        },
      )
    : [];
  const providerIds = [...new Set([...input.providerIds, ...links.map((l) => l.provider_id)])];

  const seriesId = crypto.randomUUID();
  const today = dayInZone(now, input.timeZone);
  const parsed = appointmentSeriesCreateZSchema.safeParse({
    ...input,
    providerIds,
    id: seriesId,
    recipientId: group.recipient.id,
    toppedUpThrough: addDays(today, SERIES_AHEAD_DAYS),
  });
  if (!parsed.success)
    return { ...invalid(parsed.error), error: "The repeat is invalid" } as CreateSeriesResult;
  const series = parsed.data;

  const { nextVisits, seriesVisits } = await import("@caretook/data/series");
  const [first] = nextVisits(series, series.startsOn, 1);
  if (!first)
    return refuse("This repeat has no visits", [{ path: "rule", message: "This repeat has no visits" }]);
  const through = first.day > series.toppedUpThrough! ? first.day : series.toppedUpThrough!;
  const visits = seriesVisits(series, series.startsOn, through);

  const event = series.kind === "event";
  const rows: { id: string; content: TimelineEntryContent }[] = [];
  for (const [index, visit] of visits.entries()) {
    const id = index === 0 && firstVisit ? firstVisit : seriesVisitId(seriesId, visit.day);
    const content = timelineEntryContentZSchema.safeParse({
      kind: series.kind,
      title: series.title,
      occurredAt: visit.start,
      timeZone: series.timeZone,
      details: null,
      allDay: series.allDay,
      ...(event && { endsAt: visit.end, place: series.place }),
      seriesId,
      seriesDay: visit.day,
    });
    if (!content.success) return invalid(content.error) as CreateSeriesResult;
    rows.push({ id, content: content.data });
  }

  const hasDocument = firstVisit
    ? (
        await readRows<DeviceRow<typeof noteDocuments, "id">>(db, {
          sql: "SELECT id FROM note_document WHERE id = ?",
          params: [firstVisit],
        })
      ).length > 0
    : false;
  const linked = new Set(links.map((l) => l.id));

  const at = nowTimestamp();
  const audit = { createdAt: at, updatedAt: at, createdBy: db.userId, updatedBy: db.userId };
  const linkedAt = linkTimes(at, series.providerIds.length);
  await db.drizzle.transaction(async (tx) => {
    await tx.insert(appointmentSeries).values({
      id: seriesId,
      groupId: series.groupId,
      recipientId: group.recipient!.id,
      kind: series.kind,
      rule: series.rule,
      startsOn: series.startsOn,
      startTime: series.startTime,
      allDay: series.allDay ? 1 : 0,
      timeZone: series.timeZone,
      title: series.title,
      durationMinutes: series.durationMinutes,
      place: series.place,
      providerIds: JSON.stringify(series.providerIds),
      toppedUpThrough: series.toppedUpThrough,
      deletedAt: null,
      ...audit,
    });
    for (const { id, content } of rows) {
      const { kind: _kind, ...columns } = content;
      if (stored && id === stored.id) {
        await tx
          .update(timelineEntries)
          .set({ ...contentColumns(columns), title: stored.title, updatedAt: at, updatedBy: db.userId })
          .where(eq(timelineEntries.id, id));
      } else {
        await tx.insert(timelineEntries).values({
          id,
          groupId: series.groupId,
          recipientId: group.recipient!.id,
          kind: series.kind,
          ...contentColumns(columns),
          cancelledBy: null,
          deletedAt: null,
          ...audit,
        });
      }
      if (!(id === firstVisit && hasDocument)) {
        await tx.insert(noteDocuments).values({
          id,
          groupId: series.groupId,
          subject: "entry",
          entryId: id,
          providerId: null,
          snapshot: null,
          text: "",
          ...audit,
        });
      }
      for (const [i, providerId] of series.providerIds.entries()) {
        const linkId = entryProviderId(id, providerId);
        if (linked.has(linkId)) continue;
        await tx.insert(timelineEntryProviders).values({
          id: linkId,
          groupId: series.groupId,
          entryId: id,
          providerId,
          ...audit,
          createdAt: linkedAt[i],
          updatedAt: linkedAt[i],
        });
      }
    }
  });
  return { ok: true, seriesId, firstVisitId: rows[0]!.id, visits: rows.length };
};

// ---------------------------------------------------------------------------
// Editing a series
// ---------------------------------------------------------------------------

export type FullSeriesRow = DeviceRow<typeof appointmentSeries>;

export const toPlanSeries = (row: FullSeriesRow): PlanSeries | null => {
  if (!row.group_id || !row.recipient_id || !row.rule || !row.starts_on || !row.time_zone) return null;
  let providerIds: string[] = [];
  try {
    const parsed: unknown = JSON.parse(row.provider_ids ?? "[]");
    if (Array.isArray(parsed)) providerIds = parsed.filter((p): p is string => typeof p === "string");
  } catch {
    providerIds = [];
  }
  return {
    id: row.id,
    groupId: row.group_id,
    recipientId: row.recipient_id,
    kind: "event",
    rule: row.rule,
    startsOn: row.starts_on,
    startTime: row.start_time,
    allDay: row.all_day === 1,
    timeZone: row.time_zone,
    title: row.title,
    durationMinutes: row.duration_minutes,
    place: row.place,
    providerIds,
    toppedUpThrough: row.topped_up_through,
  };
};

type VisitRow = EntryRow & { touched: number };

/** A series' visits (deleted ones too), each with whether it has notes, linked todos or entries, people or a role it needs. */
const visitsSql = `SELECT e.*,
    (EXISTS (SELECT 1 FROM note_document d WHERE d.id = e.id AND d.text IS NOT NULL AND d.text != '')
      OR EXISTS (SELECT 1 FROM note_update u WHERE u.document_id = e.id)
      OR EXISTS (SELECT 1 FROM timeline_entry_todo l JOIN todo t ON t.id = l.todo_id
        WHERE l.entry_id = e.id AND t.deleted_at IS NULL)
      OR EXISTS (SELECT 1 FROM timeline_entry_event l JOIN timeline_entry x ON x.id = l.entry_id
        WHERE l.event_id = e.id AND x.deleted_at IS NULL)
      OR EXISTS (SELECT 1 FROM timeline_entry_member m WHERE m.entry_id = e.id
        AND (m.user_id IS NOT NULL OR m.contact_id IS NOT NULL OR trim(COALESCE(m.name, '')) != ''))
      OR EXISTS (SELECT 1 FROM timeline_entry_need n WHERE n.entry_id = e.id)) AS touched
  FROM timeline_entry e WHERE e.series_id = ? ORDER BY e.series_day`;

const toPlanVisit = (row: VisitRow): PlanVisit | null => {
  const entry = toTimelineEntry(row);
  if (!entry?.seriesDay) return null;
  return {
    id: entry.id,
    seriesDay: entry.seriesDay,
    occurredAt: entry.occurredAt,
    endsAt: entry.endsAt ?? null,
    allDay: !!entry.allDay,
    title: entry.title,
    place: entry.place ?? null,
    cancelledAt: entry.cancelledAt ?? null,
    detached: entry.seriesDetached,
    deleted: !!entry.deletedAt,
    touched: row.touched === 1,
  };
};

type VisitContent = Omit<TimelineEntryContent, "kind">;

/**
 * What a "This and later" change did, kept on this device (in memory) for
 * its Undo (`restoreSeriesLater`): each visit it deleted, each it changed
 * before and after, the old series' rule or, when the change deleted it
 * (from its first visit), its template, and what the change made.
 */
export type KeptSeriesLater = {
  action: "delete" | "cancel" | "edit";
  seriesId: string;
  groupId: string;
  /** The visit the change was asked on, as saved, for the toast. */
  title: string;
  visits: KeptEntry[];
  changed: { id: string; before: VisitColumns; after: ComparedContent }[];
  series:
    | { deleted: false; rule: string; ruleAfter: string }
    | { deleted: true; title: string | null; place: string | null; providerIds: string[] };
  /** The series an edit started, the visits it added and the roles copied to it. */
  made: {
    series: PlanSeries;
    created: { id: string; content: ComparedContent }[];
    roles: CopiedRole[];
  } | null;
};

/** A visit's content as its columns, with who cancelled it. */
type VisitColumns = ReturnType<typeof contentColumns> & { cancelledBy: string | null };

/** A visit's content for `sameValue`: its details as an object, since the server stores their keys in its own order. */
const compared = (content: VisitContent) => ({
  ...contentColumns(content),
  details: content.details ?? null,
});
type ComparedContent = ReturnType<typeof compared>;

export type SeriesEditResult =
  | { ok: true; seriesId: string | null; visitId: string; kept?: KeptSeriesLater }
  | Extract<ActionResult, { ok: false }>;

/** The columns a series' delete clears (`SCRUB_SPECS.appointment_series`), as the server's trigger leaves them. */
const SCRUBBED_SERIES = Object.fromEntries(
  Object.entries(scrubbedColumns("appointment_series")).map(([column, value]) => [
    column.replace(/_(\w)/g, (_, c: string) => c.toUpperCase()),
    Array.isArray(value) ? JSON.stringify(value) : value,
  ]),
) as Partial<typeof appointmentSeries.$inferInsert>;

const failed = (error: string): SeriesEditResult => ({ ok: false, error, issues: [] });

/** An entry with a patch, checked with the content rules: the columns to write. */
const patched = (entry: TimelineEntry, patch: Record<string, unknown>) =>
  timelineEntryContentZSchema.safeParse({
    kind: entry.kind,
    title: entry.title,
    body: entry.body,
    occurredAt: entry.occurredAt,
    timeZone: entry.timeZone,
    details: entry.details,
    allDay: entry.allDay,
    endsAt: entry.endsAt,
    place: entry.place,
    cancelledAt: entry.cancelledAt,
    cancelReason: entry.cancelReason,
    rescheduledTo: entry.rescheduledTo,
    seriesId: entry.seriesId,
    seriesDay: entry.seriesDay,
    seriesDetached: entry.seriesDetached,
    ...patch,
  });

/**
 * Change a series visit, for "Only this visit" or "This and later visits"
 * (`planSeriesEdit`). Only this visit is the ordinary single write (the
 * visit detached): an update, the cancel and reschedule writes, or a soft
 * delete. This and later runs the whole plan in **one local transaction**:
 * the new series with a copy of the old one's every-visit roles
 * (`copySeriesRoles`), the old one ended (or deleted), then the visits moved,
 * detached, deleted and added (each new one with its provider links and an
 * empty document), and returns what its Undo needs (`kept`). Past visits are never written. Writers only.
 */
export const applySeriesEdit = async (
  db: SyncDb,
  {
    visitId,
    scope,
    change,
    now = new Date(),
  }: { visitId: string; scope: SeriesScope; change: SeriesEditChange; now?: Date },
): Promise<SeriesEditResult> => {
  const [visitRow] = await readRows<EntryRow>(db, {
    sql: "SELECT * FROM timeline_entry WHERE id = ? AND deleted_at IS NULL",
    params: [visitId],
  });
  const visit = visitRow ? toTimelineEntry(visitRow) : null;
  if (!visit) return missing as SeriesEditResult;
  const group = await groupFor(db, visit.groupId);
  if (!group?.role || !WRITER_ROLES.includes(group.role)) return forbidden as SeriesEditResult;
  if (!visit.seriesId) return failed("This isn't a repeating visit");

  const [seriesRow] = await readRows<FullSeriesRow>(db, {
    sql: "SELECT * FROM appointment_series WHERE id = ?",
    params: [visit.seriesId],
  });
  const series = seriesRow ? toPlanSeries(seriesRow) : null;
  if (!series) return failed("This visit's series hasn't synced yet");
  const rows = await readRows<VisitRow>(db, { sql: visitsSql, params: [visit.seriesId] });
  const visits = rows.map(toPlanVisit).filter((v): v is PlanVisit => !!v);

  const { planSeriesEdit } = await import("@caretook/data/series");
  const newSeriesId = crypto.randomUUID();
  const planned = planSeriesEdit({ series, visits, visit: visitId, scope, change, now, newSeriesId });
  if (!planned.ok) return failed(planned.problem);
  const { plan } = planned;

  // Only this visit: one ordinary write.
  if (scope === "only") {
    const [write] = plan.entries;
    if (!write) return { ok: true, seriesId: null, visitId };
    if (write.op === "delete") {
      const res = await removeEntry(db, write.id);
      return res.ok ? { ok: true, seriesId: null, visitId } : res;
    }
    if (write.op === "reschedule") {
      const res = await rescheduleEvent(db, write.id, {
        occurredAt: write.occurredAt,
        endsAt: write.endsAt,
        allDay: write.allDay,
        keepOldAsCancelled: write.keepOld,
      });
      return res.ok ? { ok: true, seriesId: null, visitId: res.id } : res;
    }
    if (write.op === "update") {
      const res = await updateEntry(db, write.id, write.patch, { detach: true });
      return res.ok ? { ok: true, seriesId: null, visitId } : res;
    }
    return failed("This change can't be made to one visit");
  }

  // This and later: check every write first, then one transaction.
  const entries = new Map(rows.map((r) => [r.id, toTimelineEntry(r)]));
  const next = plan.newSeries;
  const deletes = plan.entries.filter((w) => w.op === "delete").map((w) => w.id);
  const updates: { id: string; columns: VisitColumns }[] = [];
  const changedVisits: KeptSeriesLater["changed"] = [];
  const creates: { id: string; content: TimelineEntryContent }[] = [];
  for (const write of plan.entries) {
    if (write.op === "update") {
      const entry = entries.get(write.id);
      if (!entry) return missing as SeriesEditResult;
      const merged = patched(entry, write.patch);
      if (!merged.success) return invalid(merged.error) as SeriesEditResult;
      const { kind: _kind, ...content } = merged.data;
      const cancelledBy = content.cancelledAt ? (entry.cancelledAt ? entry.cancelledBy : db.userId) : null;
      updates.push({ id: write.id, columns: { ...contentColumns(content), cancelledBy } });
      // A visit's delete clears the links to it, and its return puts them back (`writeBackEntry`).
      const linked = (to: string | null | undefined) => (to && !deletes.includes(to) ? to : null);
      changedVisits.push({
        id: write.id,
        before: {
          ...contentColumns(entry),
          rescheduledTo: linked(entry.rescheduledTo),
          cancelledBy: entry.cancelledBy,
        },
        after: { ...compared(content), rescheduledTo: linked(content.rescheduledTo) },
      });
    } else if (write.op === "create" && next) {
      const content = timelineEntryContentZSchema.safeParse({
        kind: next.kind,
        title: next.title,
        occurredAt: write.occurredAt,
        timeZone: next.timeZone,
        details: null,
        allDay: next.allDay,
        ...(next.kind === "event" && { endsAt: write.endsAt, place: next.place }),
        seriesId: next.id,
        seriesDay: write.day,
      });
      if (!content.success) return invalid(content.error) as SeriesEditResult;
      creates.push({ id: write.id, content: content.data });
    }
  }
  // Each visit is scrubbed here as a single delete does, keeping what it clears for Undo.
  const removals: EntryRemoval[] = [];
  for (const id of deletes) {
    const prepared = await prepareRemoval(db, id);
    if (!prepared.ok) return prepared;
    if (prepared.removal) removals.push(prepared.removal);
  }
  const renamed = change.action === "edit" && change.title !== undefined ? change.title : visit.title;
  const kept: KeptSeriesLater = {
    action: change.action === "reschedule" ? "edit" : change.action,
    seriesId: series.id,
    groupId: series.groupId,
    title: renamed ?? series.title ?? "",
    visits: removals.map((r) => r.kept),
    changed: changedVisits,
    series: plan.seriesPatch
      ? { deleted: false, rule: series.rule, ruleAfter: plan.seriesPatch.rule }
      : { deleted: true, title: series.title, place: series.place, providerIds: series.providerIds },
    made: next && {
      series: next,
      created: creates.map(({ id, content }) => ({ id, content: compared(content) })),
      roles: [],
    },
  };

  // Loaded only for a split: the series' roles go with the new series.
  const copyRoles = next ? (await import("./seriesRoles.sync")).copySeriesRoles : null;
  const at = nowTimestamp();
  const audit = { createdAt: at, updatedAt: at, createdBy: db.userId, updatedBy: db.userId };
  const changed = { updatedAt: at, updatedBy: db.userId };
  await db.drizzle.transaction(async (tx) => {
    if (next) {
      await tx.insert(appointmentSeries).values({
        id: next.id,
        groupId: next.groupId,
        recipientId: next.recipientId,
        kind: next.kind,
        rule: next.rule,
        startsOn: next.startsOn,
        startTime: next.startTime,
        allDay: next.allDay ? 1 : 0,
        timeZone: next.timeZone,
        title: next.title,
        durationMinutes: next.durationMinutes,
        place: next.place,
        providerIds: JSON.stringify(next.providerIds),
        toppedUpThrough: next.toppedUpThrough,
        deletedAt: null,
        ...audit,
      });
      // Before any visit's write, so the server has them when it fills the new visits.
      const roles = await copyRoles?.(tx, series.id, next.id, audit);
      if (kept.made && roles) kept.made.roles = roles;
    }
    if (plan.seriesPatch) {
      await tx
        .update(appointmentSeries)
        .set({ rule: plan.seriesPatch.rule, ...changed })
        .where(eq(appointmentSeries.id, plan.seriesPatch.id));
    }
    if (plan.deleteSeries) {
      await tx
        .update(appointmentSeries)
        .set({ ...SCRUBBED_SERIES, deletedAt: at, ...changed })
        .where(eq(appointmentSeries.id, plan.deleteSeries));
    }
    for (const { id, columns } of updates) {
      await tx
        .update(timelineEntries)
        .set({ ...columns, ...changed })
        .where(eq(timelineEntries.id, id));
    }
    for (const removal of removals) await scrubEntry(tx, db.userId, removal, at);
    for (const { id, content } of creates) {
      const { kind: _kind, ...columns } = content;
      await tx.insert(timelineEntries).values({
        id,
        groupId: next!.groupId,
        recipientId: next!.recipientId,
        kind: next!.kind,
        ...contentColumns(columns),
        cancelledBy: null,
        deletedAt: null,
        ...audit,
      });
      await tx.insert(noteDocuments).values({
        id,
        groupId: next!.groupId,
        subject: "entry",
        entryId: id,
        providerId: null,
        snapshot: null,
        text: "",
        ...audit,
      });
      const linkedAt = linkTimes(at, next!.providerIds.length);
      for (const [i, providerId] of next!.providerIds.entries()) {
        await tx.insert(timelineEntryProviders).values({
          id: entryProviderId(id, providerId),
          groupId: next!.groupId,
          entryId: id,
          providerId,
          ...audit,
          createdAt: linkedAt[i],
          updatedAt: linkedAt[i],
        });
      }
    }
  });
  return { ok: true, seriesId: next?.id ?? null, visitId, kept };
};

/** These entries' rows, by id (deleted ones too). */
const entryRowsById = async (db: SyncDb, ids: readonly string[]) => {
  const rows = await readRows<EntryRow>(db, {
    sql: "SELECT * FROM timeline_entry WHERE id IN (SELECT value FROM json_each(?)) ORDER BY id",
    params: [JSON.stringify(ids)],
  });
  return new Map(rows.map((r) => [r.id, r]));
};

/**
 * Whether any of these new visits holds something a person added: a note's
 * text, photo or update, a linked live to-do or entry, a tag, a live file, a
 * provider beyond the series' own, or a person or need that isn't one of the
 * series' roles (which the server puts on them; a role row naming no one is a
 * need, so a typed name never matches it).
 */
const anyAddedTo = async (db: SyncDb, { series, created, roles }: NonNullable<KeptSeriesLater["made"]>) => {
  const rows = await readRows<DeviceRow<typeof timelineEntries, "id">>(db, {
    sql: `WITH visit AS (SELECT value AS id FROM json_each(?1)),
        own_role AS (SELECT json_extract(value, '$.role') AS role, json_extract(value, '$.userId') AS user_id,
          json_extract(value, '$.contactId') AS contact_id FROM json_each(?2))
      SELECT v.id FROM visit v WHERE
        EXISTS (SELECT 1 FROM note_document d WHERE d.id = v.id
          AND (COALESCE(d.text, '') != '' OR d.snapshot IS NOT NULL))
        OR EXISTS (SELECT 1 FROM note_update u WHERE u.document_id = v.id)
        OR EXISTS (SELECT 1 FROM timeline_entry_todo l JOIN todo t ON t.id = l.todo_id
          WHERE l.entry_id = v.id AND t.deleted_at IS NULL)
        OR EXISTS (SELECT 1 FROM timeline_entry_event l JOIN timeline_entry x
          ON x.id = CASE WHEN l.event_id = v.id THEN l.entry_id ELSE l.event_id END
          WHERE v.id IN (l.event_id, l.entry_id) AND x.deleted_at IS NULL)
        OR EXISTS (SELECT 1 FROM record_tag l WHERE l.entry_id = v.id)
        OR EXISTS (SELECT 1 FROM recipient_document f WHERE f.entry_id = v.id AND f.deleted_at IS NULL)
        OR EXISTS (SELECT 1 FROM timeline_entry_provider l WHERE l.entry_id = v.id
          AND l.provider_id NOT IN (SELECT value FROM json_each(?3)))
        OR EXISTS (SELECT 1 FROM timeline_entry_member m WHERE m.entry_id = v.id
          AND NOT EXISTS (SELECT 1 FROM own_role r
            WHERE r.role = m.role AND COALESCE(r.user_id, r.contact_id) IS NOT NULL
              AND r.user_id IS m.user_id AND r.contact_id IS m.contact_id))
        OR EXISTS (SELECT 1 FROM timeline_entry_need n WHERE n.entry_id = v.id
          AND n.role NOT IN (SELECT role FROM own_role))
      LIMIT 1`,
    params: [
      JSON.stringify(created.map((c) => c.id)),
      JSON.stringify(roles),
      JSON.stringify(series.providerIds),
    ],
  });
  return rows.length > 0;
};

/** Whether the series an edit started is as the edit left it: its content, roles and visits, nothing added to the new ones. */
const madeUnchanged = async (db: SyncDb, kept: KeptSeriesLater) => {
  const { made } = kept;
  if (!made) return true;
  const { series, created, roles } = made;
  const [row] = await readRows<FullSeriesRow>(db, fullSeriesQuery(series.id));
  const now = row && !row.deleted_at ? toPlanSeries(row) : null;
  // The server moves `topped_up_through` on by itself.
  if (!now || !sameValue({ ...now, toppedUpThrough: null }, { ...series, toppedUpThrough: null }))
    return false;
  const idsOf = async (sql: string) =>
    (await readRows<DeviceRow<typeof timelineEntries, "id">>(db, { sql, params: [series.id] }))
      .map((r) => r.id)
      .sort();
  const roleIds = await idsOf("SELECT id FROM appointment_series_role WHERE series_id = ? ORDER BY id");
  if (!sameValue(roleIds, roles.map((r) => r.id).sort())) return false;
  const visitIds = await idsOf(
    "SELECT id FROM timeline_entry WHERE series_id = ? AND deleted_at IS NULL ORDER BY id",
  );
  const moved = kept.changed.filter((c) => c.after.seriesId === series.id);
  if (!sameValue(visitIds, [...moved, ...created].map((v) => v.id).sort())) return false;
  return !(await anyAddedTo(db, made));
};

/**
 * Whether everything a "This and later" change or cancel wrote still reads as
 * it left it, by content (never by when it was saved: a sync alone changes
 * that), with no visit started, at the time it has now or the one it goes
 * back to, and the old series' days still free for the visits that return.
 */
const laterUnchanged = async (db: SyncDb, kept: KeptSeriesLater, seriesRow: FullSeriesRow, now: Date) => {
  const ownDelete = (row: { deleted_at: string | null; updated_by: string | null }) =>
    !!row.deleted_at && row.updated_by === db.userId;
  if (
    kept.series.deleted
      ? !ownDelete(seriesRow)
      : seriesRow.deleted_at || seriesRow.rule !== kept.series.ruleAfter
  )
    return false;

  const written = [
    ...kept.changed.map(({ id, after }) => ({ id, content: after })),
    ...(kept.made?.created ?? []),
  ];
  const rows = await entryRowsById(
    db,
    [...written, ...kept.visits].map((v) => v.id),
  );
  const started = (at: Pick<TimelineEntry, "occurredAt" | "timeZone" | "allDay">) =>
    isPastVisit({ occurredAt: at.occurredAt, allDay: !!at.allDay }, at.timeZone, now);
  for (const { id, content } of written) {
    const row = rows.get(id);
    const entry = row ? toTimelineEntry(row) : null;
    if (!entry || entry.deletedAt || started(entry) || !sameValue(compared(entry), content)) return false;
  }
  if (kept.changed.some(({ before }) => started({ ...before, allDay: before.allDay === 1 }))) return false;
  const days = kept.changed.flatMap(({ before, after }) =>
    before.seriesId !== after.seriesId && before.seriesDay ? [before.seriesDay] : [],
  );
  for (const { id } of kept.visits) {
    const row = rows.get(id);
    const entry = row ? toTimelineEntry(row) : null;
    if (!row || !entry || !ownDelete(row) || started(entry)) return false;
    if (entry.seriesDay) days.push(entry.seriesDay);
  }
  const taken = await readRows<DeviceRow<typeof timelineEntries, "id">>(db, {
    sql: `SELECT id FROM timeline_entry WHERE series_id = ? AND deleted_at IS NULL
      AND series_day IN (SELECT value FROM json_each(?)) LIMIT 1`,
    params: [kept.seriesId, JSON.stringify(days)],
  });
  return !taken.length && (await madeUnchanged(db, kept));
};

/**
 * Undo a "This and later" change on this device (`applySeriesEdit`'s
 * `kept`), in one local transaction. Writers only.
 *
 * A delete's brings back what it can: the series, live again with its
 * template (the server's `restoreOwn`, for the member who deleted it, while
 * it's still deleted) or its rule as it was (last write wins); then each
 * visit as a single delete's Undo does (only your own delete, still deleted,
 * on a series day no live visit has taken); then the visits it detached
 * attached again, if still live and detached.
 *
 * An edit's and a cancel's is all or nothing: one visit started or changed
 * since, or the new series changed, and it writes nothing, a `final` refusal
 * (`laterUnchanged`). The order is what the server takes, which allows one
 * live visit on a series day: the old series, the visits the change added
 * deleted, the changed ones as they were, the deleted ones back, and last
 * the new series deleted.
 */
export const restoreSeriesLater = async (db: SyncDb, kept: KeptSeriesLater): Promise<UndoOutcome> => {
  const group = await groupFor(db, kept.groupId);
  if (!group?.role || !WRITER_ROLES.includes(group.role)) return forbidden;
  const [seriesRow] = await readRows<FullSeriesRow>(db, fullSeriesQuery(kept.seriesId));
  if (!seriesRow) return missing;
  const deleting = kept.action === "delete";
  if (!deleting && !(await laterUnchanged(db, kept, seriesRow, new Date())))
    return { ok: false, error: textOf(frame)("undoLaterChanged"), final: true };

  const visits = deleting ? await returningVisits(db, kept) : kept.visits;
  const removals: EntryRemoval[] = [];
  for (const { id } of kept.made?.created ?? []) {
    const prepared = await prepareRemoval(db, id);
    if (!prepared.ok) return prepared;
    if (prepared.removal) removals.push(prepared.removal);
  }

  const now = nowTimestamp();
  const changed = { updatedAt: now, updatedBy: db.userId };
  await db.drizzle.transaction(async (tx) => {
    if (kept.series.deleted) {
      if (seriesRow.deleted_at && seriesRow.updated_by === db.userId)
        await tx
          .update(appointmentSeries)
          .set({
            title: kept.series.title,
            place: kept.series.place,
            providerIds: JSON.stringify(kept.series.providerIds),
            deletedAt: null,
            ...changed,
          })
          .where(eq(appointmentSeries.id, kept.seriesId));
    } else if (!seriesRow.deleted_at) {
      await tx
        .update(appointmentSeries)
        .set({ rule: kept.series.rule, ...changed })
        .where(eq(appointmentSeries.id, kept.seriesId));
    }
    for (const removal of removals) await scrubEntry(tx, db.userId, removal, now);
    if (!deleting)
      for (const { id, before } of kept.changed)
        await tx
          .update(timelineEntries)
          .set({ ...before, ...changed })
          .where(eq(timelineEntries.id, id));
    for (const visit of visits) await writeBackEntry(tx, db.userId, visit, now);
    if (deleting)
      for (const { id } of kept.changed)
        await tx
          .update(timelineEntries)
          .set({ seriesDetached: 0, ...changed })
          .where(
            and(
              eq(timelineEntries.id, id),
              eq(timelineEntries.seriesDetached, 1),
              isNull(timelineEntries.deletedAt),
            ),
          );
    if (kept.made)
      await tx
        .update(appointmentSeries)
        .set({ ...SCRUBBED_SERIES, deletedAt: now, ...changed })
        .where(eq(appointmentSeries.id, kept.made.series.id));
  });
  return { ok: true };
};

/** The visits a delete's Undo brings back: your own delete, still deleted, on a series day no live visit has taken. */
const returningVisits = async (db: SyncDb, kept: KeptSeriesLater) => {
  const byId = await entryRowsById(
    db,
    kept.visits.map((v) => v.id),
  );
  const takenDays = new Set(
    (
      await readRows<Filled<DeviceRow<typeof timelineEntries, "series_day">, "series_day">>(db, {
        sql: "SELECT series_day FROM timeline_entry WHERE series_id = ? AND deleted_at IS NULL AND series_day IS NOT NULL ORDER BY series_day, id",
        params: [kept.seriesId],
      })
    ).map((r) => r.series_day),
  );
  return kept.visits.filter((v) => {
    const row = byId.get(v.id);
    if (!row?.deleted_at || row.updated_by !== db.userId) return false;
    if (row.series_day && takenDays.has(row.series_day)) return false;
    if (row.series_day) takenDays.add(row.series_day);
    return true;
  });
};

// ---------------------------------------------------------------------------
// Reads
// ---------------------------------------------------------------------------

export type SeriesRow = DeviceRow<
  typeof appointmentSeries,
  "id" | "group_id" | "kind" | "rule" | "starts_on" | "start_time" | "all_day" | "time_zone" | "deleted_at"
>;

/** One series (deleted ones too: a visit still shows what it repeated). */
export const seriesQuery = (seriesId: string | null): LocalQuery => ({
  sql: "SELECT id, group_id, kind, rule, starts_on, start_time, all_day, time_zone, deleted_at FROM appointment_series WHERE id = ?",
  params: [seriesId ?? ""],
});

/** A series row as `repeatText` takes it, or null for a half-synced row. */
export const toRepeatInput = (row: SeriesRow | undefined) =>
  row?.rule && row.starts_on
    ? {
        rule: row.rule,
        startsOn: row.starts_on,
        startTime: row.start_time,
        allDay: row.all_day === 1,
        kind: row.kind === "note" ? ("note" as const) : ("event" as const),
      }
    : null;

/** One series with its whole template (the series edit sheet). */
export const fullSeriesQuery = (seriesId: string | null): LocalQuery => ({
  sql: "SELECT * FROM appointment_series WHERE id = ?",
  params: [seriesId ?? ""],
});
