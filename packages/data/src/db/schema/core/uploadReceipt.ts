import type { InferSelectModel } from "drizzle-orm";

import { index, pgTable, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";
import { userSchema } from "../auth/user";
import { id } from "./columns";

// One row per change a device uploaded and the server applied, so the same
// change sent again (its answer was lost) is skipped. The system's only (see
// PERMISSIONS): `uploadReceiptService` writes it, nothing syncs it, and the
// retention purge deletes old rows. It names no group, record or person cared
// for: `key` is the device's own number for the change, `fingerprint` a
// one-way hash of its content.
export const uploadReceiptSchema = pgTable(
  "upload_receipt",
  {
    id: id(),
    userId: uuid("user_id")
      .notNull()
      .references(() => userSchema.id, { onDelete: "cascade" }),
    key: text("key").notNull(),
    fingerprint: text("fingerprint").notNull(),
    receivedAt: timestamp("received_at", { precision: 3, mode: "string", withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (t) => [
    unique("upload_receipt_user_id_key_unique").on(t.userId, t.key),
    index("upload_receipt_received_at_idx").on(t.receivedAt),
  ],
);

export type UploadReceipt = InferSelectModel<typeof uploadReceiptSchema>;
