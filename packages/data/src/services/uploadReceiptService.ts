import type { Tx } from "../db";
import type { AppError } from "../errors";

import { createHash } from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
import { dbMayFail } from "../db";
import { uploadReceiptSchema } from "../db/schema";

// Which uploaded changes the server already applied: the one place that
// knows. Not a model service: the table is the system's only and holds no
// care details, so the queries are direct, like the rate limits'.
// `retentionService.purge` deletes the old rows.

/** A receipt is kept this many days; a change sent again after that runs again. */
export const UPLOAD_RECEIPT_DAYS = 30;

/** One uploaded change: the device's `key` for it, and its whole content as text. */
export type UploadedChange = { key: string; content: string };

const receipts = uploadReceiptSchema;

const fingerprintOf = (content: string) => createHash("sha256").update(content).digest("base64url");

/**
 * Take a receipt for each of `userId`'s changes, and return the keys of the
 * ones applied before: same key, same content. A key seen before with other
 * content is a new change: it isn't returned, and its receipt takes the new
 * fingerprint. `tx` is the transaction that applies the changes, so a write
 * that rolls back leaves no receipt. When another transaction is taking the
 * same key, this waits for it to end, then sees what it left.
 */
export const take = async (
  userId: string,
  changes: readonly UploadedChange[],
  tx: Tx,
): Promise<ReadonlySet<string> | AppError> => {
  const repeats = new Set<string>();
  if (!changes.length) return repeats;
  const rows = changes.map(({ key, content }) => ({ userId, key, fingerprint: fingerprintOf(content) }));
  return dbMayFail(async () => {
    const inserted = await tx
      .insert(receipts)
      .values(rows)
      .onConflictDoNothing({ target: [receipts.userId, receipts.key] })
      .returning({ key: receipts.key });
    const fresh = new Set(inserted.map((row) => row.key));
    const known = rows.filter((row) => !fresh.has(row.key));
    if (!known.length) return repeats;

    const stored = await tx
      .select({ key: receipts.key, fingerprint: receipts.fingerprint })
      .from(receipts)
      .where(
        and(
          eq(receipts.userId, userId),
          inArray(
            receipts.key,
            known.map((row) => row.key),
          ),
        ),
      );
    const before = new Map(stored.map((row) => [row.key, row.fingerprint]));
    for (const { key, fingerprint } of known) {
      if (before.get(key) === fingerprint) repeats.add(key);
      else
        await tx
          .update(receipts)
          .set({ fingerprint, receivedAt: new Date().toISOString() })
          .where(and(eq(receipts.userId, userId), eq(receipts.key, key)));
    }
    return repeats;
  }, "uploadReceiptService:store");
};
