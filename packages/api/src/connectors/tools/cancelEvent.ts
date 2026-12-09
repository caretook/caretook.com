import type { TimelineEntry } from "@caretook/data";

import {
  appointmentSeriesService,
  isError,
  newError,
  seriesEditService,
  timelineEntryService,
  whenText,
} from "@caretook/data";
import { TIMELINE_LIMITS } from "@caretook/data/schema";
import { z } from "zod";
import { entryPath, linkTo } from "../links";
import { defineTool, WRITE_ANNOTATIONS } from "../registry";
import { asMember, loadGroup } from "./shared";

// cancel_event: a member's assistant cancels an event as the member, the way
// the app's Cancel does (an optional reason; the entry stays, struck through,
// and the app's Undo takes it back). A one-off is one update. A series visit
// goes through the series-edit service, as the app's own series edit: "only"
// this visit (cancelled and detached; later series edits leave it), or
// "later" (the series ends before it; this and later visits with notes,
// todos or people are cancelled and kept, untouched ones removed; past
// visits never change). Nothing is written for another group's entry or
// series, a deleted one, a note or a cancelled one.

const invalid = (message: string, path: "eventId" | "scope" = "eventId") =>
  newError({ code: "connectorTool:invalid", meta: { issues: [{ path, message }] } });

const visitsText = (n: number) => (n === 1 ? "1 visit" : `${n} visits`);

const titleOf = (entry: Pick<TimelineEntry, "title">) => {
  const name = entry.title?.trim() || "Event";
  return name.length > 80 ? `${name.slice(0, 79)}…` : name;
};

export const cancelEvent = defineTool({
  name: "cancel_event",
  title: "Cancel an event",
  description:
    "Cancel an event (a one-off, or a visit of a repeating series; past ones too), with an optional reason. The event stays on the timeline, marked cancelled with the reason and who cancelled it; the app's Undo cancel takes it back, and there is no tool for that. For a series visit, `scope` says how much: `only` (default) cancels this visit alone, the rest of the series unchanged; `later` cancels this and every later visit: the series stops repeating from this visit, later visits with notes, todos or people stay as cancelled and the others are removed (not for a visit that has started). Ask the member before calling, and for a series which scope they mean.",
  scope: "readWrite",
  input: z.object({
    eventId: z.uuid().describe("The event's id, from upcoming, list_timeline or search."),
    scope: z
      .enum(["only", "later"])
      .optional()
      .describe("For a visit of a repeating series: only this visit (default), or this and later visits."),
    reason: z
      .string()
      .trim()
      .max(TIMELINE_LIMITS.cancelReason)
      .optional()
      .describe("Why it was cancelled (optional, shown on the event)."),
  }),
  annotations: WRITE_ANNOTATIONS,
  handler: async ({ eventId, scope = "only", reason }, ctx) => {
    const loaded = await loadGroup(ctx);
    if (isError(loaded)) return loaded;
    const entry = await timelineEntryService.getById(asMember(ctx), eventId, { includeDeleted: true });
    if (isError(entry)) return entry;
    if (!entry || entry.groupId !== ctx.groupId)
      return newError({ code: "assistantActionService:entryNotFound" });
    if (entry.deletedAt) return newError({ code: "assistantActionService:entryDeleted" });
    if (entry.kind !== "event") return newError({ code: "assistantActionService:notEditable" });
    if (!entry.seriesId && scope === "later")
      return invalid("That event doesn't repeat, so there are no later visits; leave scope out.", "scope");
    if (entry.cancelledAt && scope === "only")
      return invalid("That event is already cancelled, so nothing was changed.");
    const cancelReason = reason?.slice(0, TIMELINE_LIMITS.cancelReason) || null;

    let counts: { cancelled: number; removed: number; seriesDeleted: boolean } | null = null;
    if (entry.seriesId) {
      const series = await appointmentSeriesService.getById(asMember(ctx), entry.seriesId, {
        includeDeleted: true,
      });
      if (isError(series)) return series;
      if (!series || series.groupId !== ctx.groupId)
        return newError({ code: "assistantActionService:entryNotFound" });
      const applied = await seriesEditService.applySeriesEdit(
        asMember(ctx),
        { visitId: eventId, scope, change: { action: "cancel", reason: cancelReason } },
        { now: ctx.now },
      );
      if (isError(applied)) return applied;
      counts = applied;
    } else {
      const updated = await timelineEntryService.update(
        asMember(ctx),
        eventId,
        { cancelledAt: ctx.now.toISOString(), cancelReason },
        { now: ctx.now },
      );
      if (isError(updated)) return updated;
      if (!updated) return newError({ code: "assistantActionService:entryNotFound" });
    }
    const updated = await timelineEntryService.getById(asMember(ctx), eventId);
    if (isError(updated)) return updated;
    if (!updated) return newError({ code: "assistantActionService:entryNotFound" });

    const title = titleOf(updated);
    const when = whenText(new Date(updated.occurredAt).toISOString(), {
      now: ctx.now,
      locale: "en-US",
      timeZone: loaded.timeZone,
      allDay: !!updated.allDay,
    });
    const url = linkTo(ctx.origin, entryPath(ctx.groupId, updated));
    const why = updated.cancelReason ? ` (${updated.cancelReason})` : "";
    const later = scope === "later" ? counts : null;
    return {
      text: [
        `Cancelled: ${title} · ${when}${why}`,
        later
          ? `${later.seriesDeleted ? "The whole series is cancelled (this was its first visit)" : "The series stops repeating from this visit"}: ${visitsText(later.cancelled)} cancelled and kept, ${visitsText(later.removed)} with nothing on them removed. Earlier visits are unchanged.`
          : "It stays on the timeline as cancelled; the app's Undo cancel takes it back.",
        url,
      ].join("\n"),
      structured: {
        eventId: updated.id,
        title,
        when,
        cancelled: true,
        reason: updated.cancelReason ?? null,
        scope: entry.seriesId ? scope : null,
        detachedFromSeries: !!entry.seriesId,
        ...(later && {
          visitsCancelled: later.cancelled,
          visitsRemoved: later.removed,
          seriesDeleted: later.seriesDeleted,
        }),
        url,
      },
    };
  },
});
