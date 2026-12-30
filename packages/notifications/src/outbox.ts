import type { AppError, OutboxStatus, PurgeLimits, Tx } from "@caretook/data";
import type { PushDelivery } from "./push/outboxPush";
import type { Language } from "@caretook/data/language";
import type { NotificationDefinition } from "./define";
import type { NotificationName } from "./registry";
import type { NotificationData } from "./render";
import type { Sender } from "./senders";
import type { PushServices } from "./push/send";

import {
  EXPIRED_ERROR,
  PURGE_BATCH_SIZE,
  PURGE_MAX_BATCHES,
  SUPPRESSED_ERROR,
  DEFAULT_LANGUAGE,
  SYSTEM_USER,
  dbMayFail,
  deleteInBatches,
  emailKey,
  emailSuppressionService,
  getDb,
  isError,
  logError,
  newError,
  notificationOutboxSchema as outbox,
  rateLimitService,
  resolveLanguagePreference,
  retentionService,
  txOrDb,
  userSchema,
} from "@caretook/data";
import { createHash } from "node:crypto";
import { and, eq, inArray, isNull, lt, lte, or, sql } from "drizzle-orm";
import { z } from "zod";
import { getMailConfig } from "./config";
import { linkBuilder } from "./links";
import { NOTIFICATIONS } from "./registry";
import { renderNotification } from "./render";
import { getSender } from "./senders";
import { deliverPushRow } from "./push/outboxPush";
import { pushServices } from "./push/send";

/** A message is marked failed after this many attempts. */
export const MAX_ATTEMPTS = 8;
/** One sweep claims at most this many rows. */
export const BATCH_LIMIT = 100;
/** Sent (and skipped) rows are deleted after this many days. */
export const PURGE_AFTER_DAYS = 30;
/** A row left `sending` this long (a crashed sweep) is claimed again. */
export const STALE_CLAIM_MINUTES = 10;

/**
 * Sign-in mail, account mail and account notices, sent even to a suppressed
 * address so nobody is locked out of their account, or misses a change to its
 * security. Every other notification to a
 * suppressed address is skipped with `last_error` = `suppressed`.
 */
export const SUPPRESSION_EXEMPT: readonly NotificationName[] = [
  "signInEmail",
  "resetPassword",
  "verifyEmail",
  "approveEmailChange",
  "confirmNewEmail",
  "twoFactorChanged",
  "passkeyChanged",
  "passkeyOnlySignIn",
  "demoFirstLink",
  "demoBackLink",
  // With no staff yet, nobody could clear the suppression.
  "firstAccountCode",
];

const BACKOFF_BASE_MS = 60_000;
const BACKOFF_MAX_MS = 6 * 60 * 60_000;

/** Wait before the next try after `attempts` failed ones: 1, 2, 4 … minutes, at most 6 h. */
export const retryDelayMs = (attempts: number) =>
  Math.min(BACKOFF_BASE_MS * 2 ** Math.max(0, attempts - 1), BACKOFF_MAX_MS);

// ---------------------------------------------------------------------------
// Running delivery after the response
// ---------------------------------------------------------------------------

export type BackgroundRunner = (work: Promise<unknown>) => void;

/** The default (dev and Node servers): nothing keeps the work alive, and nothing needs to. */
const fireAndForget: BackgroundRunner = () => {};

let runner: BackgroundRunner = fireAndForget;

/** Hands `work` to the runner already caught: a failure is logged, never unhandled. */
const runInBackground = (work: Promise<unknown>) => {
  runner(work.catch((error: unknown) => logError("mail: background delivery failed", error)));
};

/**
 * How work after a response is kept alive. The default is fire-and-forget
 * (dev and Node servers). On Vercel, entry.server.tsx registers `waitUntil`
 * so the function isn't frozen mid-send. Either way the cron sweep picks up
 * anything missed. The runner gets a promise that never rejects.
 */
export const setBackgroundRunner = (next: BackgroundRunner | null) => {
  runner = next ?? fireAndForget;
};

/**
 * Run `work` after the response, through the registered runner (`waitUntil`
 * on Vercel). For callers that must not await a send, such as Better Auth's
 * email callbacks: awaiting would make "no such account" answer faster.
 */
export const inBackground = (work: () => Promise<unknown>) => {
  runInBackground(Promise.resolve().then(work));
};

/**
 * Deliver these outbox rows now, in the background. Call it after the
 * transaction that queued them commits (notify() does, when it ran outside
 * a transaction).
 */
export const deliverSoon = (ids: string | readonly string[], opts: { sender?: Sender } = {}) => {
  const list = typeof ids === "string" ? [ids] : [...ids];
  if (list.length) runInBackground(deliverDue({ ids: list, sender: opts.sender }));
};

// ---------------------------------------------------------------------------
// notify
// ---------------------------------------------------------------------------

export type NotifyOptions<N extends NotificationName> = {
  to: string;
  /** Who caused it (the audit columns); the system when left out. */
  actor?: { id: string };
  data: NotificationData<N>;
  /**
   * Unique per message, e.g. `invite:<id>:<token hash>`. A second notify()
   * with the same key queues nothing, and Resend gets it too.
   */
  idempotencyKey: string;
  /**
   * ISO. From this moment the message is no use: it is skipped as `expired`,
   * never sent, and no retry is scheduled past it. Left out: it never expires.
   */
  expiresAt?: string;
  /**
   * The language to write it in. Left out: the saved language of the account
   * with this inbox, else English (an address with no account, mail to staff).
   */
  language?: Language;
  /**
   * With no `language`, the language for an address whose account has none
   * saved (or that has no account), instead of English: an invite's.
   */
  fallbackLanguage?: Language;
  /** The caller's transaction: the row commits or rolls back with it. */
  tx?: Tx;
  /**
   * Outside a transaction, delivery starts right away in the background
   * (default true). Inside one, the caller calls deliverSoon(id) after commit.
   */
  deliver?: boolean;
};

export type Queued = { id: string; created: boolean };

const recipientZ = z.email();

/** The saved language of the account with `address`'s inbox, else `fallback` (English). */
export const recipientLanguage = async (
  address: string,
  tx?: Tx,
  fallback: Language = DEFAULT_LANGUAGE,
): Promise<Language | AppError> =>
  dbMayFail(async () => {
    const [row] = await txOrDb(tx)
      .select({ preferences: userSchema.preferences })
      .from(userSchema)
      .where(eq(userSchema.emailKey, emailKey(address)))
      .limit(1);
    return resolveLanguagePreference(row?.preferences) ?? fallback;
  }, "notify:enqueue");

/**
 * Queue a notification: validate its data, render it, and write an outbox
 * row (in `tx` when given). Returns the row's id, or an AppError for bad data
 * or a failed write. Never sends inside the caller's request.
 */
export const notify = async <N extends NotificationName>(
  name: N,
  {
    to,
    actor,
    data,
    idempotencyKey,
    expiresAt,
    language,
    fallbackLanguage,
    tx,
    deliver = true,
  }: NotifyOptions<N>,
): Promise<Queued | AppError> => {
  const recipient = to.trim();
  if (!recipientZ.safeParse(recipient).success) {
    return newError({
      code: "notify:invalidData",
      meta: { name, issues: [{ path: "to", message: "Not an email address" }] },
    });
  }
  if (!idempotencyKey.trim()) {
    return newError({
      code: "notify:invalidData",
      meta: { name, issues: [{ path: "idempotencyKey", message: "Required" }] },
    });
  }

  const config = getMailConfig();
  const written = language ?? (await recipientLanguage(recipient, tx, fallbackLanguage));
  if (isError(written)) return written;
  const rendered = await renderNotification(name, data, {
    recipient,
    appUrl: config.appUrl,
    language: written,
  });
  if (isError(rendered)) return rendered;

  const db = txOrDb(tx);
  const by = actor?.id ?? SYSTEM_USER.id;
  const queued = await dbMayFail(async (): Promise<Queued> => {
    const [row] = await db
      .insert(outbox)
      .values({
        name,
        recipient,
        ...rendered,
        bodyDigest: digestOf(rendered),
        idempotencyKey,
        expiresAt,
        createdBy: by,
        updatedBy: by,
      })
      .onConflictDoNothing({ target: outbox.idempotencyKey })
      .returning({ id: outbox.id });
    if (row) return { id: row.id, created: true };
    const [existing] = await db
      .select({ id: outbox.id })
      .from(outbox)
      .where(eq(outbox.idempotencyKey, idempotencyKey));
    if (!existing) throw new Error("Outbox row vanished after a key conflict");
    return { id: existing.id, created: false };
  }, "notify:enqueue");
  if (isError(queued)) return queued;

  if (!tx && deliver && queued.created) deliverSoon(queued.id);
  return queued;
};

/** A short digest of a rendered body, to tell whether a rewrite changed it. */
const digestOf = (body: { subject: string; html: string; text: string }) =>
  createHash("sha256")
    .update(JSON.stringify([body.subject, body.html, body.text]))
    .digest("hex")
    .slice(0, 16);

/**
 * Write a skipped row again from fresh data and put it back in the queue, due
 * now, under its old key: only while it is still `skipped` for `because` (a
 * later stop ends that). Once a send was tried, Resend may have taken the old
 * body under the key it was given, and refuses another body under it: a
 * changed body goes under a send key of its own, and the same body keeps the
 * key it was tried with, so Resend still drops it as a repeat. Returns
 * whether it was queued again, or an AppError for bad data or a failed write.
 */
export const requeueSkipped = async <N extends NotificationName>(
  name: N,
  {
    id,
    because,
    data,
    language,
    tx,
  }: { id: string; because: string; data: NotificationData<N>; language: Language; tx?: Tx },
): Promise<boolean | AppError> => {
  const config = getMailConfig();
  const [row] = await txOrDb(tx)
    .select({
      recipient: outbox.recipient,
      key: outbox.idempotencyKey,
      attempts: outbox.attempts,
      bodyDigest: outbox.bodyDigest,
    })
    .from(outbox)
    .where(eq(outbox.id, id));
  if (!row) return false;
  const rendered = await renderNotification(name, data, {
    recipient: row.recipient,
    appUrl: config.appUrl,
    language,
  });
  if (isError(rendered)) return rendered;
  const digest = digestOf(rendered);
  // The stored body may be emptied by now: the digest says what it was.
  const changed = row.attempts > 0 && row.bodyDigest !== digest;
  return dbMayFail(async () => {
    const updated = await txOrDb(tx)
      .update(outbox)
      .set({
        ...rendered,
        bodyDigest: digest,
        ...(changed ? { sendKey: `${row.key}:${digest}` } : {}),
        status: "pending",
        lastError: null,
        sentAt: null,
        nextAttemptAt: sql`now()`,
        updatedBy: SYSTEM_USER.id,
      })
      .where(and(eq(outbox.id, id), eq(outbox.status, "skipped"), eq(outbox.lastError, because)))
      .returning({ id: outbox.id });
    return updated.length > 0;
  }, "notify:enqueue");
};

// ---------------------------------------------------------------------------
// Delivery
// ---------------------------------------------------------------------------

export type DeliverySummary = {
  claimed: number;
  sent: number;
  /** Every skipped row, the expired ones included. */
  skipped: number;
  /** Of the skipped rows, those past their expiry. */
  expired: number;
  retried: number;
  failed: number;
};

/** What a sensitive message's body becomes once it's delivered or failed. */
export const REDACTED_BODY = "[Removed after delivery: this message carried a sign-in link or code.]";

/** A sensitive notification's HTML and text, blanked; nothing for the others. */
const redactedBody = (name: string) =>
  (NOTIFICATIONS as Record<string, { sensitive?: boolean }>)[name]?.sensitive
    ? { html: REDACTED_BODY, text: REDACTED_BODY }
    : {};

type Definition = Pick<NotificationDefinition<string, z.ZodType>, "headers">;

/** A row's extra headers, from its notification's `headers` (none when it has none, or it fails). */
const headersOf = (row: typeof outbox.$inferSelect, appUrl: string) => {
  const definition = (NOTIFICATIONS as Record<string, Definition | undefined>)[row.name];
  if (!definition?.headers) return undefined;
  try {
    return (
      definition.headers({ idempotencyKey: row.idempotencyKey }, { link: linkBuilder(appUrl) }) ?? undefined
    );
  } catch (error) {
    logError("mail: couldn't work out a message's headers", error, {
      notification: row.name,
      recordId: row.id,
    });
    return undefined;
  }
};

/** What the sender gets for an outbox row. */
const messageOf = (row: typeof outbox.$inferSelect, config: { from: string; appUrl: string }) => {
  const headers = headersOf(row, config.appUrl);
  return {
    name: row.name,
    to: row.recipient,
    from: config.from,
    subject: row.subject,
    html: row.html,
    text: row.text,
    idempotencyKey: row.sendKey ?? row.idempotencyKey,
    ...(headers ? { headers } : {}),
  };
};

const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error)).slice(0, 2000);

/** Is the row's expiry at or before `at` (ms)? A row with none never expires. */
const expiredBy = (row: typeof outbox.$inferSelect, at: number) =>
  row.expiresAt !== null && new Date(row.expiresAt).getTime() <= at;

/**
 * A claimed row as it is now, or null once it is gone or no longer `sending`.
 * `dead`: its text was emptied or its expiry has passed (a revoked reminder
 * expires at once), by the database's clock, which a server's may run behind.
 */
const readAgain = (id: string) =>
  dbMayFail(async () => {
    const [found] = await getDb()
      .select({
        row: outbox,
        dead: sql<boolean>`(${outbox.text} = '' OR coalesce(${outbox.expiresAt} <= now(), false))`,
      })
      .from(outbox)
      .where(and(eq(outbox.id, id), eq(outbox.status, "sending")));
    return found ?? null;
  }, "notify:deliver");

/**
 * Claim due rows (pending and due, or stuck in `sending`) with
 * `FOR UPDATE SKIP LOCKED`, so concurrent sweeps never take the same row,
 * and mark them `sending` in the same statement.
 */
const claim = (limit: number, ids?: readonly string[]) => {
  const db = getDb();
  const due = or(
    and(eq(outbox.status, "pending"), lte(outbox.nextAttemptAt, sql`now()`)),
    and(
      eq(outbox.status, "sending"),
      lt(outbox.claimedAt, sql`now() - make_interval(mins => ${STALE_CLAIM_MINUTES})`),
    ),
  );
  const candidates = db
    .select({ id: outbox.id })
    .from(outbox)
    .where(ids ? and(due, inArray(outbox.id, [...ids])) : due)
    .orderBy(outbox.nextAttemptAt)
    .limit(limit)
    .for("update", { skipLocked: true });

  return (
    db
      .update(outbox)
      .set({
        status: "sending",
        attempts: sql`${outbox.attempts} + 1`,
        claimedAt: sql`now()`,
        updatedBy: SYSTEM_USER.id,
      })
      // An array, not IN: a plan that reruns an IN subquery locks past the limit.
      .where(sql`${outbox.id} = ANY(ARRAY(${candidates}))`)
      .returning()
  );
};

/**
 * Send what's due: up to `limit` rows (or just `ids`), each once. A failure
 * goes back to pending with exponential backoff, and is marked failed after
 * MAX_ATTEMPTS. A row to a suppressed address is skipped (`suppressed`)
 * unless its notification is in SUPPRESSION_EXEMPT. Each row is read again
 * right before its send: one gone or no longer `sending` is left alone, and one
 * emptied or past its expiry is skipped (`expired`) without calling the
 * sender. So is a failed one whose next try would fall at or after its expiry.
 * A push some device took already (`PushDelivery`) is `sent` in each of those
 * cases, the last try's too: the member was reminded.
 */
export const deliverDue = async ({
  limit = BATCH_LIMIT,
  ids,
  sender,
  push,
}: {
  limit?: number;
  ids?: readonly string[];
  sender?: Sender;
  /** The push services (tests); from env by default. */
  push?: PushServices;
} = {}): Promise<DeliverySummary | AppError> => {
  const claimed = await dbMayFail(() => claim(Math.min(limit, BATCH_LIMIT), ids), "notify:deliver");
  if (isError(claimed)) return claimed;

  const summary: DeliverySummary = {
    claimed: claimed.length,
    sent: 0,
    skipped: 0,
    expired: 0,
    retried: 0,
    failed: 0,
  };
  if (!claimed.length) return summary;

  const config = getMailConfig();
  const via = sender ?? getSender(config);
  const db = getDb();
  const mine = (id: string) => and(eq(outbox.id, id), eq(outbox.status, "sending"));

  // Suppressed addresses (a hard bounce or a complaint), checked once for the batch.
  const exempt = (name: string) => SUPPRESSION_EXEMPT.some((n) => n === name);
  const suppressed = await emailSuppressionService.suppressedAmong(
    claimed.filter((row) => row.channel === "email" && !exempt(row.name)).map((row) => row.recipient),
  );
  let services = push;
  if (isError(suppressed)) logError("mail: couldn't read the suppressions", suppressed);

  // An UPDATE returns rows in no set order: send the first due first.
  claimed.sort((a, b) => Date.parse(a.nextAttemptAt) - Date.parse(b.nextAttemptAt));
  for (const row of claimed) {
    let result: Awaited<ReturnType<Sender["send"]>> | PushDelivery;
    try {
      const current = await readAgain(row.id);
      if (current === null) continue;
      if (isError(current)) {
        // Unknown whether it may still go: try again later rather than risk it.
        logError("mail: couldn't read a message again", current, { recordId: row.id });
        result = {
          status: "error",
          error: "Couldn't read the message again",
          reached: row.pushedDeviceIds.length > 0,
        };
      } else if (current.dead && current.row.pushedDeviceIds.length > 0) {
        // The member was reminded on some device; the others' time is up.
        result = { status: "sent" };
      } else if (current.dead) {
        result = { status: "skipped", reason: EXPIRED_ERROR };
      } else if (row.channel === "push") {
        // A push goes to the member's devices, not an inbox: no suppression.
        services ??= pushServices();
        result = await deliverPushRow(current.row, services);
      } else if (exempt(row.name)) {
        result = await via.send(messageOf(current.row, config));
      } else if (isError(suppressed)) {
        // Unknown whether it's suppressed: try again later rather than risk it.
        result = { status: "error", error: "Couldn't read the email suppressions" };
      } else if (suppressed.has(row.recipient.trim().toLowerCase())) {
        result = { status: "skipped", reason: SUPPRESSED_ERROR };
      } else {
        result = await via.send(messageOf(current.row, config));
      }
    } catch (error) {
      result = { status: "error", error: errorText(error) };
    }
    // A retry that could only arrive too late is not scheduled.
    const tooLate = expiredBy(row, Date.now() + retryDelayMs(row.attempts));
    if (
      result.status === "error" &&
      "reached" in result &&
      result.reached &&
      (row.attempts >= MAX_ATTEMPTS || tooLate)
    ) {
      // Some device has it: the member was reminded, so this is no failure to alarm about.
      logError("push: gave up on some of a member's devices", result.error, {
        notification: row.name,
        recordId: row.id,
        attempts: row.attempts,
      });
      result = { status: "sent" };
    } else if (result.status === "error" && row.attempts < MAX_ATTEMPTS && tooLate) {
      result = { status: "skipped", reason: EXPIRED_ERROR };
    }

    const done = await dbMayFail(async () => {
      if (result.status === "sent") {
        summary.sent++;
        await db
          .update(outbox)
          .set({
            status: "sent",
            sentAt: sql`now()`,
            ...redactedBody(row.name),
            providerMessageId: result.providerMessageId ?? null,
            lastError: null,
          })
          .where(mine(row.id));
      } else if (result.status === "skipped") {
        summary.skipped++;
        if (result.reason === EXPIRED_ERROR) summary.expired++;
        await db
          .update(outbox)
          .set({ status: "skipped", sentAt: sql`now()`, lastError: result.reason, ...redactedBody(row.name) })
          .where(mine(row.id));
      } else if (row.attempts >= MAX_ATTEMPTS) {
        summary.failed++;
        // The sender's error text can name the address: it stays in `last_error`, not the log.
        logError("mail: delivery failed for good", "sender error", {
          notification: row.name,
          recordId: row.id,
          attempts: row.attempts,
        });
        await db
          .update(outbox)
          .set({ status: "failed", lastError: errorText(result.error), ...redactedBody(row.name) })
          .where(mine(row.id));
      } else {
        summary.retried++;
        await db
          .update(outbox)
          .set({
            status: "pending",
            lastError: errorText(result.error),
            nextAttemptAt: sql`now() + make_interval(secs => ${retryDelayMs(row.attempts) / 1000})`,
          })
          .where(mine(row.id));
      }
    }, "notify:deliver");
    // The row stays `sending` and is reclaimed after STALE_CLAIM_MINUTES;
    // the idempotency key keeps that from becoming a second email.
    if (isError(done)) logError("mail: couldn't record a delivery", done, { recordId: row.id });
  }
  return summary;
};

/** The statuses `purgeSent` takes: never a row that is waiting, being sent or failed (`purgeFailed` takes those). */
const PURGEABLE: OutboxStatus[] = ["sent", "skipped", "bounced", "complained"];

/**
 * Delete sent, skipped, bounced and complained rows older than
 * `olderThanDays`, in batches: what's over a run's cap waits for the next
 * one. A row's age is its `sent_at`, or its last change when it has none.
 * Each kind goes oldest first, the ones with no `sent_at` before the others,
 * within one cap: two statements, so each can use the `sent_at` index.
 * Returns how many.
 */
export const purgeSent = async ({
  olderThanDays = PURGE_AFTER_DAYS,
  batchSize = PURGE_BATCH_SIZE,
  maxBatches = PURGE_MAX_BATCHES,
}: { olderThanDays?: number } & PurgeLimits = {}) =>
  dbMayFail(async () => {
    const purgeable = inArray(outbox.status, PURGEABLE);
    const cutoff = sql`now() - make_interval(days => ${olderThanDays})`;
    const undated = await deleteInBatches(
      {
        table: outbox,
        where: sql`${purgeable} AND ${isNull(outbox.sentAt)} AND ${lt(outbox.updatedAt, cutoff)}`,
        oldest: outbox.updatedAt,
      },
      { batchSize, maxBatches },
    );
    const dated = await deleteInBatches(
      {
        table: outbox,
        where: sql`${purgeable} AND ${lt(outbox.sentAt, cutoff)}`,
        oldest: outbox.sentAt,
      },
      { batchSize, maxBatches: maxBatches - Math.ceil(undated / batchSize) },
    );
    return undated + dated;
  }, "notify:deliver");

/**
 * Delete failed rows whose last change (`updated_at`) is over `olderThanDays`
 * old, in batches, oldest first, under the same caps as `purgeSent`. Returns how many.
 */
export const purgeFailed = async ({
  olderThanDays = PURGE_AFTER_DAYS,
  batchSize = PURGE_BATCH_SIZE,
  maxBatches = PURGE_MAX_BATCHES,
}: { olderThanDays?: number } & PurgeLimits = {}) =>
  dbMayFail(
    () =>
      deleteInBatches(
        {
          table: outbox,
          where: sql`${eq(outbox.status, "failed")} AND ${lt(outbox.updatedAt, sql`now() - make_interval(days => ${olderThanDays})`)}`,
          oldest: outbox.updatedAt,
        },
        { batchSize, maxBatches },
      ),
    "notify:deliver",
  );

/**
 * One cron run: deliver what's due, then purge old sent and failed rows, old
 * rate-limit rows (ours and Better Auth's), and expired sessions, OAuth
 * tokens, unused OAuth clients, problem reports closed long ago and old
 * upload receipts (retentionService).
 */
export const sweepOutbox = async (opts: { sender?: Sender; limit?: number } = {}) => {
  const delivered = await deliverDue(opts);
  if (isError(delivered)) return delivered;
  const sent = await purgeSent();
  if (isError(sent)) return sent;
  const failed = await purgeFailed();
  if (isError(failed)) return failed;
  const purged = sent + failed;
  const rateLimits = await rateLimitService.purge();
  if (isError(rateLimits)) return rateLimits;
  const retention = await retentionService.purge();
  if (isError(retention)) return retention;
  return {
    ...delivered,
    purged,
    rateLimitsPurged: rateLimits.hits + rateLimits.authCounters,
    retentionPurged:
      retention.sessions +
      retention.accessTokens +
      retention.refreshTokens +
      retention.clients +
      retention.problemReports +
      retention.uploadReceipts,
  };
};
