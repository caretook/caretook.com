import type { InferInsertModel, InferSelectModel } from "drizzle-orm";
import type { ProblemReportDetails } from "../../../domain/admin/problemReportRules";

import { sql } from "drizzle-orm";
import { boolean, check, index, integer, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { PROBLEM_MESSAGE_MAX, PROBLEM_REPORT_STATUSES } from "../../../domain/admin/problemReportRules";
import { userSchema } from "../auth/user";
import { audits, enumCheck, id, timestamps } from "../core/columns";

// Problems people report from inside the app. The words and the picture can
// show health information, so the table is the system's only (see
// PERMISSIONS): reached through its services, kept out of personal database
// access, never synced. A report goes with its sender's account. No address,
// name or IP is stored: staff see the sender from the account, the address
// masked unless the sender said they may be emailed (`mayEmail`). The one
// exception is `keptEmail`, below.
export const problemReportSchema = pgTable(
  "problem_report",
  {
    // Made by the device, so a repeat is the same report.
    id: id(),
    userId: uuid("user_id")
      .notNull()
      .references(() => userSchema.id, { onDelete: "cascade" }),
    // The try the row holds: one no higher never replaces it.
    attempt: integer("attempt").notNull().default(1),
    message: text("message").notNull(),
    details: jsonb("details").$type<ProblemReportDetails>().notNull(),
    // The JPEG's base64, sealed for this report's id (problemReportService); null without one.
    pictureSealed: text("picture_sealed"),
    // The sender ticked "You can send me an email to discuss this problem".
    mayEmail: boolean("may_email").notNull().default(false),
    // The sender's address, kept when a demo reset removes their account
    // (resetStaging.ts): only for a report with `mayEmail`, null otherwise.
    keptEmail: text("kept_email"),
    status: text("status", { enum: PROBLEM_REPORT_STATUSES }).notNull().default("new"),
    // Set exactly while the status is done (the check holds it).
    closedAt: timestamp("closed_at", { precision: 3, mode: "string", withTimezone: true }),
    ...timestamps,
    ...audits,
  },
  (t) => [
    index("problem_report_status_created_at_idx").on(t.status, t.createdAt),
    // An account's deletion cascades by it.
    index("problem_report_user_id_idx").on(t.userId),
    enumCheck("problem_report_status_check", t.status, PROBLEM_REPORT_STATUSES),
    check(
      "problem_report_message_check",
      sql`char_length(${t.message}) BETWEEN 1 AND ${sql.raw(String(PROBLEM_MESSAGE_MAX))}`,
    ),
    check("problem_report_kept_email_check", sql`${t.keptEmail} IS NULL OR ${t.mayEmail}`),
    check("problem_report_closed_check", sql`(${t.status} = 'done') = (${t.closedAt} IS NOT NULL)`),
  ],
);

export type ProblemReportSchema = typeof problemReportSchema;
export type ProblemReport = InferSelectModel<ProblemReportSchema>;
export type ProblemReportInsert = InferInsertModel<ProblemReportSchema>;
