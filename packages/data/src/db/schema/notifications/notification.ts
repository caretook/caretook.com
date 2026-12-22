import type { InferInsertModel, InferSelectModel } from "drizzle-orm";

import { sql } from "drizzle-orm";
import { check, index, integer, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { userSchema } from "../auth/user";
import { audits, enumCheck, id, timestamps } from "../core/columns";

// Tables for @caretook/notifications (packages/notifications). Both are the
// system's only (see PERMISSIONS): the package reads and writes them directly,
// never through a model, and nothing about them syncs to devices.

const timestampColumn = (name: string) =>
  timestamp(name, { precision: 3, mode: "string", withTimezone: true });

// pending → sending → sent | skipped (not on MAIL_ALLOWLIST outside
// production, a suppressed address, or past its expiry), or back to pending with a later
// next_attempt_at after a failed send, and failed after the last attempt. A
// sent row becomes bounced (a hard bounce) or complained (marked as spam)
// when Resend's webhook reports it.
export const OUTBOX_STATUSES = [
  "pending",
  "sending",
  "sent",
  "skipped",
  "failed",
  "bounced",
  "complained",
] as const;
export type OutboxStatus = (typeof OUTBOX_STATUSES)[number];

/** How a message goes: an email, or a push to each of a member's reminder devices. */
export const OUTBOX_CHANNELS = ["email", "push"] as const;
export type OutboxChannel = (typeof OUTBOX_CHANNELS)[number];

/** Where a push opens and what it replaces on the device (`push` rows only). */
export type OutboxPush = { path: string; tag: string };

// One email or push to send. Written by notify() in the caller's transaction, so the
// change and its email commit (or roll back) together, already rendered: a
// later template change never alters a queued message. The idempotency key is
// unique here and is also passed to Resend, so one message is sent once.
export const notificationOutboxSchema = pgTable(
  "notification_outbox",
  {
    id: id(),
    // The notification's name in NOTIFICATIONS, e.g. "testMessage"; a push's kind ("appointmentReminder", "doseDue").
    name: text("name").notNull(),
    channel: text("channel", { enum: OUTBOX_CHANNELS }).notNull().default("email"),
    // An email's address; a push's member id (as `recipient_user_id`).
    recipient: text("recipient").notNull(),
    // A push's member, whose reminder devices it goes to; their account's deletion takes it.
    recipientUserId: uuid("recipient_user_id").references(() => userSchema.id, { onDelete: "cascade" }),
    // A push: `subject` is its title, `text` its body, `html` empty, and this where it opens.
    push: jsonb("push").$type<OutboxPush>(),
    // A push: the devices (push_subscription ids) that have taken it, so a retry goes only to the others.
    pushedDeviceIds: uuid("pushed_device_ids")
      .array()
      .notNull()
      .default(sql`'{}'::uuid[]`),
    subject: text("subject").notNull(),
    html: text("html").notNull(),
    text: text("text").notNull(),
    idempotencyKey: text("idempotency_key").notNull().unique(),
    // The key Resend gets when it isn't the idempotency key: a body rewritten
    // after a send was tried goes under its own, since Resend refuses a new
    // body under a key it has seen. Null: the idempotency key.
    sendKey: text("send_key"),
    // A digest of the body as rendered (kept when the body is emptied), so a
    // rewrite can tell whether it changed it. Null on rows from before it.
    bodyDigest: text("body_digest"),
    status: text("status", { enum: OUTBOX_STATUSES }).notNull().default("pending"),
    attempts: integer("attempts").notNull().default(0),
    nextAttemptAt: timestampColumn("next_attempt_at").defaultNow().notNull(),
    // When a sweep took the row; a row left in `sending` long after this
    // (a crashed sweep) is taken again.
    claimedAt: timestampColumn("claimed_at"),
    sentAt: timestampColumn("sent_at"),
    lastError: text("last_error"),
    // The sender's message id (Resend's), when it gives one.
    providerMessageId: text("provider_message_id"),
    // After this the message is no use (a reminder whose event has started):
    // it is skipped as `expired`, never sent. Null: it never expires.
    expiresAt: timestampColumn("expires_at"),
    ...timestamps,
    ...audits,
  },
  (t) => [
    index("notification_outbox_due_idx").on(t.status, t.nextAttemptAt),
    index("notification_outbox_sent_at_idx").on(t.sentAt),
    // Resend's webhook finds a message's row by its id.
    index("notification_outbox_provider_message_id_idx").on(t.providerMessageId),
    enumCheck("notification_outbox_status_check", t.status, OUTBOX_STATUSES),
    enumCheck("notification_outbox_channel_check", t.channel, OUTBOX_CHANNELS),
    check(
      "notification_outbox_push_check",
      sql`(${t.channel} = 'push') = (${t.recipientUserId} IS NOT NULL AND ${t.push} IS NOT NULL)`,
    ),
    index("notification_outbox_recipient_user_id_idx").on(t.recipientUserId),
    check("notification_outbox_attempts_check", sql`${t.attempts} >= 0`),
  ],
);

export type NotificationOutboxSchema = typeof notificationOutboxSchema;
export type NotificationOutboxSelect = InferSelectModel<NotificationOutboxSchema>;
export type NotificationOutboxInsert = InferInsertModel<NotificationOutboxSchema>;
export type NotificationOutbox = NotificationOutboxSelect;

// The dev mailbox: what the `log` sender "sent", for /dev/mail and the
// browser checks. Used only outside production; `datastore:reset` empties it
// (it drops the schema).
export const devMailSchema = pgTable(
  "dev_mail",
  {
    id: id(),
    name: text("name").notNull(),
    sender: text("sender").notNull(),
    recipient: text("recipient").notNull(),
    subject: text("subject").notNull(),
    html: text("html").notNull(),
    text: text("text").notNull(),
    idempotencyKey: text("idempotency_key").notNull().unique(),
    ...timestamps,
    ...audits,
  },
  (t) => [index("dev_mail_recipient_idx").on(t.recipient), index("dev_mail_created_at_idx").on(t.createdAt)],
);

export type DevMailSchema = typeof devMailSchema;
export type DevMailSelect = InferSelectModel<DevMailSchema>;
export type DevMail = DevMailSelect;
