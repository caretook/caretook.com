import type { EntryEventLinkInput, TimelineEntry, TimelineEntryEvent, Tx } from "../db";
import type { ServiceContext } from "./types";

import { SYSTEM_USER } from "../constants";
import { withTransaction } from "../db";
import { canLinkToEvent, entryEventId, entryEventLinkZSchema } from "../db/schema";
import { isError, newError } from "../errors";
import { timelineEntryEventModel, timelineEntryModel } from "../models";
import { rejectError } from "../permissions";
import { invalid } from "./invalid";

// Links between an entry (a vital, dose, symptom, note or lab results) and
// the events it belongs to, many to many. Write through here: this is where
// both ends are checked (live, in the link's group, and of the right kinds:
// the event end an event, the other one `canLinkToEvent` takes).
//
// A link's id is derived from its ordered pair (`entryEventId`), so linking
// is idempotent everywhere: a replay, or two devices linking the same pair.

export const schemaName = timelineEntryEventModel.schemaName;

/** Which end of a link an entry is. */
type End = "entry" | "event";

const notFound = (end: End) =>
  newError({
    code: end === "event" ? "entryEventService:eventNotFound" : "entryEventService:entryNotFound",
  });

/**
 * The live rows of `ids` the actor can see, each checked for its `end` of a
 * link in `groupId`, or the right refusal: `unauthorized` when one is in a
 * group they can't see, not found when it doesn't exist or is deleted.
 */
const checkedEnds = async (
  ctx: ServiceContext,
  tx: Tx,
  groupId: string,
  ids: readonly string[],
  end: End,
) => {
  const rows = await timelineEntryModel.list({
    ...ctx,
    tx,
    filter: { id: { type: "inArray", value: [...ids] } },
  });
  if (isError(rows)) return rows;
  const byId = new Map<string, TimelineEntry>(rows.data.map((row) => [row.id, row]));
  for (const id of ids) {
    const row = byId.get(id.toLowerCase());
    if (!row) {
      const any = await timelineEntryModel.getById(id, { authUser: SYSTEM_USER, tx });
      if (isError(any)) return any;
      return any ? rejectError(ctx.authUser) : notFound(end);
    }
    if (row.groupId !== groupId.toLowerCase()) return newError({ code: "entryEventService:immutable" });
    if (end === "event" ? row.kind !== "event" : !canLinkToEvent(row.kind))
      return newError({ code: "entryEventService:wrongKind" });
  }
  return rows.data;
};

// ---------------------------------------------------------------------------
// Reads
// ---------------------------------------------------------------------------

/** An event's links, oldest first (link rows: a reader joins live entries). */
export const listForEvent = (ctx: ServiceContext, eventId: string) =>
  timelineEntryEventModel.list({
    ...ctx,
    filter: { eventId: { type: "eq", value: eventId } },
    orderBy: [{ field: "createdAt", direction: "asc" }],
  });

/**
 * Each entry's live events' ids, soonest event first: two reads for a page of
 * entries, never one per entry. Entries with none are left out.
 */
export const eventsOf = async (ctx: ServiceContext, entryIds: readonly string[]) => {
  const byEntry = new Map<string, string[]>();
  if (!entryIds.length) return byEntry;
  const links = await timelineEntryEventModel.list({
    ...ctx,
    filter: { entryId: { type: "inArray", value: [...entryIds] } },
  });
  if (isError(links)) return links;
  if (!links.data.length) return byEntry;
  const events = await timelineEntryModel.list({
    ...ctx,
    filter: { id: { type: "inArray", value: [...new Set(links.data.map((l) => l.eventId))] } },
    orderBy: [
      { field: "occurredAt", direction: "asc" },
      { field: "id", direction: "asc" },
    ],
  });
  if (isError(events)) return events;
  for (const event of events.data)
    for (const link of links.data)
      if (link.eventId === event.id)
        byEntry.set(link.entryId, [...(byEntry.get(link.entryId) ?? []), event.id]);
  return byEntry;
};

// ---------------------------------------------------------------------------
// Writes
// ---------------------------------------------------------------------------

/** Live events of the group the actor can see, as `link` checks them: null when every one is, else the refusal. */
export const checkEvents = async (
  ctx: ServiceContext,
  tx: Tx,
  groupId: string,
  eventIds: readonly string[],
) => {
  if (!eventIds.length) return null;
  const events = await checkedEnds(ctx, tx, groupId, eventIds, "event");
  return isError(events) ? events : null;
};

/**
 * Link every one of `entryIds` to every one of `eventIds` as the actor,
 * inside the caller's transaction, with `link`'s checks on both ends. Pairs
 * already linked keep their link. All or nothing: an error rolls back only
 * with the caller's transaction, so return it there.
 */
export const linkIn = async (
  ctx: ServiceContext,
  tx: Tx,
  input: { groupId: string; entryIds: readonly string[]; eventIds: readonly string[] },
) => {
  const { groupId } = input;
  const entryIds = [...new Set(input.entryIds)];
  const eventIds = [...new Set(input.eventIds)];
  if (!entryIds.length || !eventIds.length) return [] as TimelineEntryEvent[];
  const entries = await checkedEnds(ctx, tx, groupId, entryIds, "entry");
  if (isError(entries)) return entries;
  const events = await checkedEnds(ctx, tx, groupId, eventIds, "event");
  if (isError(events)) return events;

  const pairs = entryIds.flatMap((entryId) =>
    eventIds.map((eventId) => ({ id: entryEventId(entryId, eventId), groupId, entryId, eventId })),
  );
  const existing = await timelineEntryEventModel.list({
    ...ctx,
    tx,
    filter: { id: { type: "inArray", value: pairs.map((p) => p.id) } },
  });
  if (isError(existing)) return existing;
  const links = new Map(existing.data.map((link) => [link.id, link]));
  const missing = pairs.filter((p) => !links.has(p.id));
  if (missing.length) {
    const created = await timelineEntryEventModel.createMany({ ...ctx, tx, data: missing });
    if (isError(created)) return created;
    for (const link of created) links.set(link.id, link);
  }
  return pairs.flatMap((p) => links.get(p.id) ?? []);
};

/**
 * Link an entry to an event. Writers only. Both must be live, in `groupId`
 * and of the right kinds. Linking a pair that's already linked returns the
 * existing link.
 */
export const link = (ctx: ServiceContext, input: EntryEventLinkInput) =>
  withTransaction(async (tx) => {
    const parsed = entryEventLinkZSchema.safeParse(input);
    if (!parsed.success) return invalid("entryEventService:invalid", parsed.error);
    const { groupId, entryId, eventId } = parsed.data;
    const links = await linkIn(ctx, tx, { groupId, entryIds: [entryId], eventIds: [eventId] });
    return isError(links) ? links : links[0]!;
  }, ctx);

/**
 * Remove a link (a hard delete). Writers only. Removing a link that's
 * already gone is fine (a replay); one the actor can see but not remove is
 * refused. The entry and the event stay as they are.
 */
export const unlink = (ctx: ServiceContext, id: string) =>
  withTransaction(async (tx) => {
    const res = await timelineEntryEventModel.remove({
      ...ctx,
      tx,
      filter: { id: { type: "eq", value: id } },
    });
    if (!isError(res)) return res;
    if (res.code !== "baseModel:remove:nothingRemoved") return res;
    const any = await timelineEntryEventModel.getById(id, { authUser: SYSTEM_USER, tx });
    if (isError(any)) return any;
    return any ? rejectError(ctx.authUser) : { ids: [] as string[] };
  }, ctx);

/** `unlink` by the pair. */
export const unlinkPair = (ctx: ServiceContext, entryId: string, eventId: string) =>
  unlink(ctx, entryEventId(entryId, eventId));
