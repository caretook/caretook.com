import type { TimelineEntry } from "../db";
import type {
  PlanSeries,
  PlanVisit,
  SeriesEditChange,
  SeriesScope,
} from "../db/schema/appointments/seriesEdit";
import type { ServiceContext } from "./types";

import { sql } from "drizzle-orm";
import { isWriterRole } from "../constants";
import { dbMayFail, withTransaction } from "../db";
import { isPastVisit, planSeriesEdit } from "../db/schema/appointments/seriesEdit";
import { isError, newError } from "../errors";
import { appointmentSeriesModel, careGroupMemberModel, timelineEntryModel } from "../models";
import { rejectError } from "../permissions";
import * as appointmentSeriesService from "./appointmentSeriesService";
import * as timelineEntryService from "./timelineEntryService";

// A series edit on the server: the device's `planSeriesEdit` (the pure plan
// both sides share) written through the services, as the member, in one
// transaction, so a half-split series can't be left behind. The device keeps
// its own applier (`series.sync.ts`) for offline use; this one carries only
// a cancel, for either scope.
//
// Which visits are "touched" (kept and detached rather than deleted) is the
// device's rule, as one Postgres query: text in its document or a pending
// note update, a live linked todo, a person, or a role it needs.

const notFound = () => newError({ code: "seriesEditService:notFound" });
const notSeriesVisit = () => newError({ code: "seriesEditService:notSeriesVisit" });

export type SeriesEditInput = { visitId: string; scope: SeriesScope; change: SeriesEditChange };

export type SeriesEditResult = {
  /** The series the visit was in. */
  seriesId: string;
  /** Visits now cancelled (the one asked on among them). */
  cancelled: number;
  /** Untouched later visits removed. */
  removed: number;
  /** Whether the series ended before the visit (false: it was deleted, from its first visit; or "only"). */
  seriesEnded: boolean;
  /** Whether the series was deleted ("later" from its first visit). */
  seriesDeleted: boolean;
};

const iso = (at: string | Date) => new Date(at).toISOString();

const toPlanVisit = (entry: TimelineEntry, touched: ReadonlySet<string>): PlanVisit | null =>
  entry.seriesDay
    ? {
        id: entry.id,
        seriesDay: entry.seriesDay,
        occurredAt: iso(entry.occurredAt),
        endsAt: entry.endsAt ? iso(entry.endsAt) : null,
        allDay: !!entry.allDay,
        title: entry.title,
        place: entry.place ?? null,
        cancelledAt: entry.cancelledAt ? iso(entry.cancelledAt) : null,
        detached: !!entry.seriesDetached,
        deleted: !!entry.deletedAt,
        touched: touched.has(entry.id),
      }
    : null;

/**
 * Apply a change to one visit of a series, for "Only this visit" or "This
 * and later visits", as the member. Refused up front: a non-writer, a visit
 * gone or not visible, not an event or not in a series, and any change but a
 * cancel. In one transaction (the series row locked against the daily
 * top-up): the series and every visit (deleted ones too) are read, the plan
 * made, and its writes done through the series and entry services: the old
 * series ended (or deleted, from its first visit), visits cancelled and
 * detached, untouched later ones removed. A plan's refusal (a started
 * visit's "later") writes nothing. Past visits are never written.
 */
export const applySeriesEdit = (
  ctx: ServiceContext,
  { visitId, scope, change }: SeriesEditInput,
  { now = new Date() }: { now?: Date } = {},
) =>
  withTransaction(async (tx): Promise<SeriesEditResult | ReturnType<typeof newError>> => {
    const inTx = { ...ctx, tx };
    if (change.action !== "cancel") return newError({ code: "seriesEditService:unsupported" });

    const visit = await timelineEntryModel.getById(visitId, inTx);
    if (isError(visit)) return visit;
    if (!visit || visit.deletedAt) return notFound();
    if (!ctx.authUser) return rejectError(ctx.authUser);
    const role = await careGroupMemberModel.getRole(visit.groupId, ctx.authUser.id, { tx });
    if (isError(role)) return role;
    if (!isWriterRole(role)) return rejectError(ctx.authUser);
    if (visit.kind !== "event" || !visit.seriesId || !visit.seriesDay) return notSeriesVisit();
    const seriesId = visit.seriesId;

    // Hold the series against the top-up writing visits mid-edit.
    const locked = await dbMayFail(
      () => tx.execute(sql`SELECT 1 FROM appointment_series WHERE id = ${seriesId} FOR NO KEY UPDATE`),
      "db:transaction",
    );
    if (isError(locked)) return locked;
    const series = await appointmentSeriesModel.getById(seriesId, { ...inTx, includeDeleted: true });
    if (isError(series)) return series;
    if (!series || series.groupId !== visit.groupId) return notSeriesVisit();

    const rows = await timelineEntryModel.list({
      ...inTx,
      includeDeleted: true,
      filter: {
        groupId: { type: "eq", value: visit.groupId },
        seriesId: { type: "eq", value: seriesId },
      },
    });
    if (isError(rows)) return rows;
    // Visits with notes, a live linked todo or entry, a person or a need (the device's `visitsSql`).
    const touchedRows = await dbMayFail(
      () =>
        tx.execute<{ id: string }>(sql`SELECT e.id FROM timeline_entry e
          WHERE e.series_id = ${seriesId} AND e.group_id = ${visit.groupId} AND (
            EXISTS (SELECT 1 FROM note_document d WHERE d.id = e.id AND d.text != '')
            OR EXISTS (SELECT 1 FROM note_update u WHERE u.document_id = e.id)
            OR EXISTS (SELECT 1 FROM timeline_entry_todo l JOIN todo t ON t.id = l.todo_id
              WHERE l.entry_id = e.id AND t.deleted_at IS NULL)
            OR EXISTS (SELECT 1 FROM timeline_entry_event l JOIN timeline_entry x ON x.id = l.entry_id
              WHERE l.event_id = e.id AND x.deleted_at IS NULL)
            OR EXISTS (SELECT 1 FROM timeline_entry_member m WHERE m.entry_id = e.id
              AND (m.user_id IS NOT NULL OR m.contact_id IS NOT NULL OR trim(COALESCE(m.name, '')) != ''))
            OR EXISTS (SELECT 1 FROM timeline_entry_need n WHERE n.entry_id = e.id))`),
      "db:transaction",
    );
    if (isError(touchedRows)) return touchedRows;
    const touched = new Set(touchedRows.rows.map((r) => r.id));
    const visits = rows.data.map((row) => toPlanVisit(row, touched)).filter((v): v is PlanVisit => !!v);

    const plan: PlanSeries = {
      id: series.id,
      groupId: series.groupId,
      recipientId: series.recipientId,
      kind: series.kind,
      rule: series.rule,
      startsOn: series.startsOn,
      startTime: series.startTime,
      allDay: !!series.allDay,
      timeZone: series.timeZone,
      title: series.title,
      durationMinutes: series.durationMinutes,
      place: series.place,
      providerIds: series.providerIds,
      toppedUpThrough: series.toppedUpThrough,
    };
    // "This and later" from a visit that has started: refused, as the app doesn't offer it.
    const asked = visits.find((v) => v.id === visitId);
    if (scope === "later" && asked && isPastVisit(asked, plan.timeZone, now))
      return newError({
        code: "seriesEditService:pastVisit",
        meta: { issues: [{ path: "scope", message: "A past visit can't change the visits after it" }] },
      });
    const planned = planSeriesEdit({
      series: plan,
      visits,
      visit: visitId,
      scope,
      change,
      now,
      newSeriesId: crypto.randomUUID(),
    });
    if (!planned.ok)
      return newError({
        code: "seriesEditService:conflict",
        meta: { issues: [{ path: "scope", message: planned.problem }] },
      });
    const { plan: writes } = planned;
    // A cancel never starts a series.
    if (writes.newSeries) return newError({ code: "seriesEditService:unsupported" });

    if (writes.seriesPatch) {
      const res = await appointmentSeriesService.update(inTx, writes.seriesPatch.id, {
        rule: writes.seriesPatch.rule,
      });
      if (isError(res)) return res;
      if (!res) return rejectError(ctx.authUser);
    }
    if (writes.deleteSeries) {
      const res = await appointmentSeriesService.remove(inTx, writes.deleteSeries);
      if (isError(res)) return res;
    }
    let cancelled = 0;
    let removed = 0;
    for (const write of writes.entries) {
      if (write.op === "update") {
        const res = await timelineEntryService.update(inTx, write.id, write.patch, { now });
        if (isError(res)) return res;
        if (!res) return rejectError(ctx.authUser);
        if (write.patch.cancelledAt) cancelled += 1;
      } else if (write.op === "delete") {
        const res = await timelineEntryService.remove(inTx, write.id);
        if (isError(res)) return res;
        removed += 1;
      } else return newError({ code: "seriesEditService:unsupported" });
    }
    return {
      seriesId,
      cancelled,
      removed,
      seriesEnded: !!writes.seriesPatch,
      seriesDeleted: !!writes.deleteSeries,
    };
  }, ctx);
