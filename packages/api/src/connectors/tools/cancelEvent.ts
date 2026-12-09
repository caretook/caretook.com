import type { TimelineEntry } from "@caretook/data";

import { isError, newError, timelineEntryService, whenText } from "@caretook/data";
import { TIMELINE_LIMITS } from "@caretook/data/schema";
import { z } from "zod";
import { entryPath, linkTo } from "../links";
import { defineTool, WRITE_ANNOTATIONS } from "../registry";
import { asMember, loadGroup } from "./shared";

// cancel_event: a member's assistant cancels an event as the member, the way
// the app's Cancel does (an optional reason; the entry stays, struck through,
// and the app's Undo takes it back). A one-off is one update. One visit of a
// series is cancelled on its own, so it is detached from the series (the
// plan's "only this visit" write); later series edits leave it. Nothing is
// written for another group's entry, a deleted one, a note or a cancelled one.

const invalid = (message: string) =>
  newError({ code: "connectorTool:invalid", meta: { issues: [{ path: "eventId", message }] } });

const titleOf = (entry: Pick<TimelineEntry, "title">) => {
  const name = entry.title?.trim() || "Event";
  return name.length > 80 ? `${name.slice(0, 79)}…` : name;
};

export const cancelEvent = defineTool({
  name: "cancel_event",
  title: "Cancel an event",
  description:
    "Cancel an event (a one-off, or one visit of a repeating series; past ones too), with an optional reason. The event stays on the timeline, marked cancelled with the reason and who cancelled it; the app's Undo cancel takes it back, and there is no tool for that. One visit of a series is cancelled on its own, the rest of the series unchanged. Ask the member before calling.",
  scope: "readWrite",
  input: z.object({
    eventId: z.uuid().describe("The event's id, from upcoming, list_timeline or search."),
    reason: z
      .string()
      .trim()
      .max(TIMELINE_LIMITS.cancelReason)
      .optional()
      .describe("Why it was cancelled (optional, shown on the event)."),
  }),
  annotations: WRITE_ANNOTATIONS,
  handler: async ({ eventId, reason }, ctx) => {
    const loaded = await loadGroup(ctx);
    if (isError(loaded)) return loaded;
    const entry = await timelineEntryService.getById(asMember(ctx), eventId, { includeDeleted: true });
    if (isError(entry)) return entry;
    if (!entry || entry.groupId !== ctx.groupId)
      return newError({ code: "assistantActionService:entryNotFound" });
    if (entry.deletedAt) return newError({ code: "assistantActionService:entryDeleted" });
    if (entry.kind !== "event") return newError({ code: "assistantActionService:notEditable" });
    if (entry.cancelledAt) return invalid("That event is already cancelled, so nothing was changed.");

    const updated = await timelineEntryService.update(
      asMember(ctx),
      eventId,
      {
        cancelledAt: ctx.now.toISOString(),
        cancelReason: reason?.slice(0, TIMELINE_LIMITS.cancelReason) || null,
        ...(entry.seriesId ? { seriesDetached: true } : {}),
      },
      { now: ctx.now },
    );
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
    return {
      text: [
        `Cancelled: ${title} · ${when}${why}`,
        "It stays on the timeline as cancelled; the app's Undo cancel takes it back.",
        url,
      ].join("\n"),
      structured: {
        eventId: updated.id,
        title,
        when,
        cancelled: true,
        reason: updated.cancelReason ?? null,
        detachedFromSeries: !!entry.seriesId,
        url,
      },
    };
  },
});
