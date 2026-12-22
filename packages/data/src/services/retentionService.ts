import type { PurgeLimits } from "../db";
import type { AppError } from "../errors";

import { and, eq, isNotNull, isNull, lt, notExists, or, sql } from "drizzle-orm";
import { dbMayFail, deleteInBatches, getDb } from "../db";
import {
  connectorGrantSchema,
  oauthAccessTokenSchema,
  oauthClientSchema,
  oauthConsentSchema,
  oauthRefreshTokenSchema,
  problemReportSchema,
  registeredAppSchema,
  sessionSchema,
  uploadReceiptSchema,
} from "../db/schema";
import { PROBLEM_REPORT_KEEP_DAYS } from "../domain/admin/problemReportRules";
import { DAY_MS } from "../domain/core/time";
import { UPLOAD_RECEIPT_DAYS } from "./uploadReceiptService";

// Retention for Better Auth's own tables (what nobody can use any more),
// closed problem reports and old upload receipts: deleted by the outbox cron's sweep, in batches
// like the sent-mail purge. Not a model service: the tables are system-only,
// so the queries are direct, like the rate limits'.

/** A registered OAuth client nobody connected is deleted this many days after it registered. */
export const UNUSED_CLIENT_DAYS = 30;

export type RetentionPurged = {
  sessions: number;
  accessTokens: number;
  refreshTokens: number;
  clients: number;
  problemReports: number;
  uploadReceipts: number;
};

/**
 * Delete what has expired: sessions and OAuth access tokens past
 * `expires_at`, refresh tokens past `expires_at` and past their
 * rotation-replay window when they have one, and OAuth clients registered
 * over UNUSED_CLIENT_DAYS ago with no access token, refresh token, consent
 * or connector grant (a client with no `created_at`, or one a registered app
 * names, stays). Deleting a
 * client cascades to its connector grants, so one with any grant never
 * qualifies. Problem reports (words and picture) go once staff closed them
 * over PROBLEM_REPORT_KEEP_DAYS ago; an open one stays, however old. Upload
 * receipts go UPLOAD_RECEIPT_DAYS after the change came in. Each
 * kind goes oldest first, at most `maxBatches` batches a run: the rest waits
 * for the next one. Returns how many of each.
 */
export const purge = async ({ now = Date.now(), ...limits }: { now?: number } & PurgeLimits = {}): Promise<
  RetentionPurged | AppError
> => {
  const at = new Date(now);
  const registeredBefore = new Date(now - UNUSED_CLIENT_DAYS * DAY_MS);
  const closedBefore = new Date(now - PROBLEM_REPORT_KEEP_DAYS * DAY_MS).toISOString();
  const receivedBefore = new Date(now - UPLOAD_RECEIPT_DAYS * DAY_MS).toISOString();
  const db = getDb();
  const access = oauthAccessTokenSchema;
  const refresh = oauthRefreshTokenSchema;
  const client = oauthClientSchema;
  const unused = (table: typeof access | typeof refresh | typeof oauthConsentSchema) =>
    notExists(
      db
        .select({ one: sql`1` })
        .from(table)
        .where(sql`${table.clientId} = ${client.clientId}`),
    );

  return dbMayFail(async () => {
    const sessions = await deleteInBatches(
      { table: sessionSchema, where: lt(sessionSchema.expiresAt, at), oldest: sessionSchema.expiresAt },
      limits,
    );
    const accessTokens = await deleteInBatches(
      { table: access, where: lt(access.expiresAt, at), oldest: access.expiresAt },
      limits,
    );
    const refreshTokens = await deleteInBatches(
      {
        table: refresh,
        where: and(
          lt(refresh.expiresAt, at),
          or(isNull(refresh.rotationReplayExpiresAt), lt(refresh.rotationReplayExpiresAt, at)),
        )!,
        oldest: refresh.expiresAt,
      },
      limits,
    );
    // After the tokens, so a client whose last token just went can go in the same run.
    const clients = await deleteInBatches(
      {
        table: client,
        where: and(
          isNotNull(client.createdAt),
          lt(client.createdAt, registeredBefore),
          unused(access),
          unused(refresh),
          unused(oauthConsentSchema),
          notExists(
            db
              .select({ one: sql`1` })
              .from(connectorGrantSchema)
              .where(sql`${connectorGrantSchema.oauthClientId} = ${client.clientId}`),
          ),
          // A registered app's client stays however long nobody signs in to it.
          notExists(
            db
              .select({ one: sql`1` })
              .from(registeredAppSchema)
              .where(sql`${registeredAppSchema.clientId} = ${client.clientId}`),
          ),
        )!,
        oldest: client.createdAt,
      },
      limits,
    );
    const problemReports = await deleteInBatches(
      {
        table: problemReportSchema,
        where: and(eq(problemReportSchema.status, "done"), lt(problemReportSchema.closedAt, closedBefore))!,
        oldest: problemReportSchema.closedAt,
      },
      limits,
    );
    const uploadReceipts = await deleteInBatches(
      {
        table: uploadReceiptSchema,
        where: lt(uploadReceiptSchema.receivedAt, receivedBefore),
        oldest: uploadReceiptSchema.receivedAt,
      },
      limits,
    );
    return { sessions, accessTokens, refreshTokens, clients, problemReports, uploadReceipts };
  }, "retentionService:purge");
};
