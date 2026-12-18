import type { InferInsertModel, InferSelectModel } from "drizzle-orm";

import { index, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { userSchema } from "../auth/user";
import { careGroupSchema } from "../care-groups/careGroup";

const timestampColumn = (name: string) =>
  timestamp(name, { precision: 3, mode: "string", withTimezone: true });

// What people do in the app, counted: one row per usage event a device sent
// (domain/admin/usageEvents.ts names every event and its fields). Fixed
// choices, buckets and screen names only, never text, names or health data.
// Tied to its sender, and to a group when the sender is in it; both go with
// the account or the group. Written by usageEventService, read by the usage
// report; the system's only, never synced.
export const usageEventSchema = pgTable(
  "usage_event",
  {
    // Made by the device, so a resend is the same event.
    id: uuid("id").primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => userSchema.id, { onDelete: "cascade" }),
    groupId: uuid("group_id").references(() => careGroupSchema.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    fields: jsonb("fields").$type<Record<string, unknown>>().notNull(),
    release: text("release").notNull(),
    occurredAt: timestampColumn("occurred_at").notNull(),
    receivedAt: timestampColumn("received_at").notNull(),
  },
  (t) => [
    index("usage_event_occurred_at_idx").on(t.occurredAt),
    index("usage_event_name_occurred_at_idx").on(t.name, t.occurredAt),
    // An account's or a group's deletion cascades by these.
    index("usage_event_user_id_idx").on(t.userId),
    index("usage_event_group_id_idx").on(t.groupId),
  ],
);

export type UsageEventSchema = typeof usageEventSchema;
export type UsageEventRow = InferSelectModel<UsageEventSchema>;
export type UsageEventInsert = InferInsertModel<UsageEventSchema>;
