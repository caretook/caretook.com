import type { AppError, JobRunModel, ReplicationSlot } from "@caretook/data";

import {
  dbMayFail,
  getDb,
  healthReadsModel,
  isError,
  jobRunModel,
  logError,
  notificationOutboxSchema as outbox,
  serverErrorCountModel,
} from "@caretook/data";
import { and, eq, gt, sql } from "drizzle-orm";
import { hasCronSecret } from "./cron";

const MINUTE_MS = 60_000;

/** How recently each background job must have succeeded. */
export const JOB_MAX_AGE_MS = {
  outbox: 10 * MINUTE_MS,
  calendar: 10 * MINUTE_MS,
  files: 26 * 60 * MINUTE_MS,
} as const;
/** Server errors in this window fail the check from `SERVER_ERROR_LIMIT` on. */
export const SERVER_ERROR_WINDOW_MS = 15 * MINUTE_MS;
export const SERVER_ERROR_LIMIT = 10;
/** Any mail failed for good in this window fails the check. */
export const FAILED_MAIL_WINDOW_MS = 30 * MINUTE_MS;
/** The PowerSync slot fails the check from this much unconfirmed WAL on. */
export const SLOT_LAG_LIMIT_BYTES = 256 * 1024 * 1024;

export type JobName = keyof typeof JOB_MAX_AGE_MS;
export type HealthCheckName =
  | `job:${JobName}:stale`
  | `job:${JobName}:failed`
  | "server-errors"
  | "failed-mail"
  | "slot:missing"
  | "slot:inactive"
  | "slot:lag";

/** Outbox rows that became `failed` (no more retries) after `time`. */
export const countFailedMail = async (time: Date) => {
  const rows = await dbMayFail(
    () =>
      getDb()
        .select({ total: sql<number>`count(*)::int` })
        .from(outbox)
        .where(and(eq(outbox.status, "failed"), gt(outbox.updatedAt, time.toISOString()))),
    "notify:failedCount",
  );
  return isError(rows) ? rows : (rows[0]?.total ?? 0);
};

/** What the health check reads; each is injectable for tests. */
export type HealthReads = {
  jobRuns: () => Promise<JobRunModel[] | AppError>;
  serverErrorsSince: (time: Date) => Promise<number | AppError>;
  failedMailSince: (time: Date) => Promise<number | AppError>;
  replicationSlot: () => Promise<ReplicationSlot | AppError>;
};

const defaultReads: HealthReads = {
  jobRuns: () => jobRunModel.list(),
  serverErrorsSince: (time) => serverErrorCountModel.since(time),
  failedMailSince: countFailedMail,
  replicationSlot: () => healthReadsModel.replicationSlot(),
};

const at = (time: string | null | undefined) => (time ? Date.parse(time) : Number.NaN);

/** A job's failing checks: stale without a recent success, failed when its last run failed. */
const jobChecks = (name: JobName, row: JobRunModel | undefined, now: Date): HealthCheckName[] => {
  const ok = at(row?.lastOkAt);
  const failed = at(row?.lastFailedAt);
  const names: HealthCheckName[] = [];
  if (!(now.getTime() - ok <= JOB_MAX_AGE_MS[name])) names.push(`job:${name}:stale`);
  if (!Number.isNaN(failed) && !(ok > failed)) names.push(`job:${name}:failed`);
  return names;
};

/**
 * The names of every failing check at `now`. A read that fails is logged
 * once and fails the checks it feeds: health can't be confirmed without it.
 */
export const failingChecks = async (now: Date, reads: HealthReads = defaultReads) => {
  const guard = async <T>(event: string, read: () => Promise<T | AppError>) => {
    try {
      const value = await read();
      if (!isError(value)) return value;
      logError(event, value);
    } catch (error) {
      logError(event, error);
    }
    return undefined;
  };
  const [runs, errors, failedMail, slot] = await Promise.all([
    guard("health: job runs unreadable", reads.jobRuns),
    guard("health: server errors unreadable", () =>
      reads.serverErrorsSince(new Date(now.getTime() - SERVER_ERROR_WINDOW_MS)),
    ),
    guard("health: failed mail unreadable", () =>
      reads.failedMailSince(new Date(now.getTime() - FAILED_MAIL_WINDOW_MS)),
    ),
    guard("health: replication slot unreadable", reads.replicationSlot),
  ]);

  const failing: HealthCheckName[] = [];
  for (const name of Object.keys(JOB_MAX_AGE_MS) as JobName[]) {
    if (runs === undefined) failing.push(`job:${name}:stale`);
    else
      failing.push(
        ...jobChecks(
          name,
          runs.find((row) => row.name === name),
          now,
        ),
      );
  }
  if (errors === undefined || errors >= SERVER_ERROR_LIMIT) failing.push("server-errors");
  if (failedMail === undefined || failedMail > 0) failing.push("failed-mail");
  if (!slot?.exists) failing.push("slot:missing");
  else {
    if (!slot.active) failing.push("slot:inactive");
    if (slot.lagBytes >= SLOT_LAG_LIMIT_BYTES) failing.push("slot:lag");
  }
  return failing;
};

const json = (body: unknown, status: number) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });

/**
 * The health check behind `/api/cron/health`, called with
 * `Authorization: Bearer $HEALTH_SECRET` (its own secret, never the cron's).
 * Without a configured secret it refuses every request. Answers 200
 * `{ ok: true }`, or 503 `{ ok: false, failing }` with check names only:
 * never a count, a time or a value (its callers' logs are public).
 */
export const handleHealthCheck = async (
  request: Request,
  {
    secret = process.env.HEALTH_SECRET,
    now = new Date(),
    reads,
  }: { secret?: string; now?: Date; reads?: Partial<HealthReads> } = {},
) => {
  if (!secret?.trim()) return json({ error: "HEALTH_SECRET is not set" }, 503);
  if (!hasCronSecret(request, secret.trim())) return json({ error: "Unauthorized" }, 401);

  const failing = await failingChecks(now, { ...defaultReads, ...reads });
  return failing.length === 0 ? json({ ok: true }, 200) : json({ ok: false, failing }, 503);
};
