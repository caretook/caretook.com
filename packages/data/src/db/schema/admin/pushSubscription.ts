import type { InferInsertModel, InferSelectModel } from "drizzle-orm";

import { index, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { userSchema } from "../auth/user";
import { audits, id, timestamps } from "../core/columns";

const toldAt = (name: string) =>
  timestamp(name, { precision: 3, mode: "string", withTimezone: true }).notNull();

// The devices staff turned notifications on for, one row each. A device
// belongs to its staff account, not to a sign-in, and goes with the account.
// Whoever holds its address and keys (and our private key) can notify it, so
// the table is the system's only: reached through pushSubscriptionService,
// kept out of personal database access, never synced, never logged.
export const pushSubscriptionSchema = pgTable(
  "push_subscription",
  {
    id: id(),
    userId: uuid("user_id")
      .notNull()
      .references(() => userSchema.id, { onDelete: "cascade" }),
    // The device's address at its browser's push service, as the browser gives it.
    endpoint: text("endpoint").notNull().unique("push_subscription_endpoint_unique"),
    // The device's two keys, which a message to it is sealed with.
    p256dh: text("p256dh").notNull(),
    auth: text("auth").notNull(),
    // For each kind of notification, the time up to which the device has been told.
    problemReportsToldAt: toldAt("problem_reports_told_at"),
    inviteRequestsToldAt: toldAt("invite_requests_told_at"),
    ...timestamps,
    ...audits,
  },
  // An account's deletion cascades by it.
  (t) => [index("push_subscription_user_id_idx").on(t.userId)],
);

export type PushSubscriptionSchema = typeof pushSubscriptionSchema;
export type PushSubscriptionRow = InferSelectModel<PushSubscriptionSchema>;
export type PushSubscriptionInsert = InferInsertModel<PushSubscriptionSchema>;
