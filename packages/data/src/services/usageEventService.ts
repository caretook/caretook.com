import type { UsageEvent } from "../domain/admin/usageEvents";
import type { AppError } from "../errors";
import type { ServiceContext } from "./types";

import { eq } from "drizzle-orm";
import { dbMayFail, txOrDb } from "../db";
import { careGroupMemberSchema, usageEventSchema } from "../db/schema";
import { DAY_MS } from "../domain/core/time";
import { isError } from "../errors";
import { isSystemUser, rejectError } from "../permissions";

// Usage events, recorded for the signed-in person. Not a model service: the
// table is the system's only, so the queries are direct. The events come
// parsed (usageBatchZSchema, at the API), so this only decides what is kept:
// the sender is always the caller, never anything an event says.

/** An event older than this many days when it arrives is dropped. */
export const USAGE_MAX_AGE_DAYS = 30;

/**
 * Stores the signed-in person's `events`: an event timed after `now` is
 * stored at `now`, one over USAGE_MAX_AGE_DAYS old is dropped, and a group
 * the person isn't in now is stored as none. One insert for the batch; an
 * id already stored is skipped, so a resend stores nothing twice. Returns
 * how many rows it stored.
 */
export const record = async (
  ctx: ServiceContext,
  { events, now = Date.now() }: { events: UsageEvent[]; now?: number },
): Promise<{ stored: number } | AppError> => {
  const person = ctx.authUser && !isSystemUser(ctx.authUser) ? ctx.authUser : rejectError(ctx.authUser);
  if (isError(person)) return person;
  const oldest = now - USAGE_MAX_AGE_DAYS * DAY_MS;
  const kept = events.filter((event) => Date.parse(event.at) >= oldest);
  if (!kept.length) return { stored: 0 };

  const db = txOrDb(ctx.tx);
  const memberships = await dbMayFail(
    () =>
      db
        .select({ groupId: careGroupMemberSchema.groupId })
        .from(careGroupMemberSchema)
        .where(eq(careGroupMemberSchema.userId, person.id)),
    "usageEventService:query",
  );
  if (isError(memberships)) return memberships;
  const groups = new Set(memberships.map((m) => m.groupId.toLowerCase()));
  const receivedAt = new Date(now).toISOString();
  const rows = kept.map((event) => {
    const groupId = event.groupId?.toLowerCase();
    return {
      id: event.id,
      userId: person.id,
      groupId: groupId !== undefined && groups.has(groupId) ? groupId : null,
      name: event.name,
      fields: event.fields,
      release: event.release,
      occurredAt: new Date(Math.min(Date.parse(event.at), now)).toISOString(),
      receivedAt,
    };
  });

  const inserted = await dbMayFail(
    () =>
      db
        .insert(usageEventSchema)
        .values(rows)
        .onConflictDoNothing({ target: usageEventSchema.id })
        .returning({ id: usageEventSchema.id }),
    "usageEventService:query",
  );
  if (isError(inserted)) return inserted;
  return { stored: inserted.length };
};
