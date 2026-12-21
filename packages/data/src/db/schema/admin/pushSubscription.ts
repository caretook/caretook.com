import type { InferInsertModel, InferSelectModel } from "drizzle-orm";

import { sql } from "drizzle-orm";
import { boolean, check, index, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { APNS_ENVIRONMENTS, PUSH_DEVICE_KINDS } from "../../../constants/push";
import { sessionSchema } from "../auth/auth";
import { userSchema } from "../auth/user";
import { audits, enumCheck, id, timestamps } from "../core/columns";

// A member's device is told of nothing staff are: its told-at times start at its making.
const toldAt = (name: string) =>
  timestamp(name, { precision: 3, mode: "string", withTimezone: true }).notNull().defaultNow();

// The devices push notifications go to, one row each: a browser (web push),
// an Android phone (FCM) or an iPhone (APNs). Staff turn a device on for
// problem reports and invite requests (`staff`); a member for event reminders
// (`reminders`); one browser can be both. A device belongs to its account and
// goes with it; one only a member's reminders use also goes when the sign-in that turned
// them on ends (`session_id`), so a phone signed out of stops getting pushes.
// Whoever holds its address and keys, or its token (and our keys), can notify
// it, so the table is the system's only: reached through
// pushSubscriptionService, kept out of personal database access, never
// synced, never logged.
export const pushSubscriptionSchema = pgTable(
  "push_subscription",
  {
    id: id(),
    userId: uuid("user_id")
      .notNull()
      .references(() => userSchema.id, { onDelete: "cascade" }),
    kind: text("kind", { enum: PUSH_DEVICE_KINDS }).notNull().default("web"),
    // A browser's address at its push service, as the browser gives it (web only).
    endpoint: text("endpoint").unique("push_subscription_endpoint_unique"),
    // A browser's two keys, which a message to it is sealed with (web only).
    p256dh: text("p256dh"),
    auth: text("auth"),
    // A phone's token at FCM or APNs (fcm, apns).
    token: text("token").unique("push_subscription_token_unique"),
    // Which APNs host the iPhone's token is for, as the app reported it (apns only).
    apnsEnvironment: text("apns_environment", { enum: APNS_ENVIRONMENTS }),
    // What it is told of: staff notifications, a member's event reminders.
    staff: boolean("staff").notNull().default(false),
    reminders: boolean("reminders").notNull().default(false),
    // The sign-in that turned reminders on; its end removes the device. Null for a staff device, reminders on it or not.
    sessionId: uuid("session_id").references(() => sessionSchema.id, { onDelete: "cascade" }),
    // For each kind of notification, the time up to which the device has been told.
    problemReportsToldAt: toldAt("problem_reports_told_at"),
    inviteRequestsToldAt: toldAt("invite_requests_told_at"),
    ...timestamps,
    ...audits,
  },
  (t) => [
    // An account's deletion cascades by it; the reminder sends read a member's devices by it.
    index("push_subscription_user_id_idx").on(t.userId),
    index("push_subscription_session_id_idx").on(t.sessionId),
    enumCheck("push_subscription_kind_check", t.kind, PUSH_DEVICE_KINDS),
    enumCheck("push_subscription_apns_environment_check", t.apnsEnvironment, APNS_ENVIRONMENTS),
    // A browser has its address and keys; a phone its token, and an iPhone its host.
    check(
      "push_subscription_address_check",
      sql`CASE ${t.kind}
        WHEN 'web' THEN ${t.endpoint} IS NOT NULL AND ${t.p256dh} IS NOT NULL AND ${t.auth} IS NOT NULL AND ${t.token} IS NULL
        WHEN 'fcm' THEN ${t.token} IS NOT NULL AND ${t.endpoint} IS NULL AND ${t.apnsEnvironment} IS NULL
        ELSE ${t.token} IS NOT NULL AND ${t.endpoint} IS NULL AND ${t.apnsEnvironment} IS NOT NULL
      END`,
    ),
  ],
);

export type PushSubscriptionSchema = typeof pushSubscriptionSchema;
export type PushSubscriptionRow = InferSelectModel<PushSubscriptionSchema>;
export type PushSubscriptionInsert = InferInsertModel<PushSubscriptionSchema>;
