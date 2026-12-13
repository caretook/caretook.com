import type { JobName } from "./jobs";
import type { Sender } from "./senders";

import { isError, jobRunModel, logError } from "@caretook/data";
import { createHash, timingSafeEqual } from "node:crypto";
import { sweepOutbox } from "./outbox";

const digest = (value: string) => createHash("sha256").update(value).digest();

/** Does the request carry `Authorization: Bearer <secret>`? Constant time. */
export const hasCronSecret = (request: Request, secret: string) => {
  const header = request.headers.get("authorization") ?? "";
  const match = /^Bearer (.+)$/.exec(header);
  return !!match?.[1] && timingSafeEqual(digest(match[1]), digest(secret));
};

/** Records one run of a job (jobRunModel.record's shape). */
export type RecordJobRun = (
  name: JobName,
  run: { ok: boolean; failedSteps: readonly string[]; now: Date },
) => unknown;

/** The failed step names a job's result carries, if any (`{ failedSteps: [...] }`). */
const failedStepsOf = (result: unknown): string[] => {
  if (typeof result !== "object" || result === null || !("failedSteps" in result)) return [];
  const steps = result.failedSteps;
  return Array.isArray(steps) ? steps.filter((s): s is string => typeof s === "string") : [];
};

/**
 * Run a cron job and record its outcome in `job_run` under `name`, one of the
 * health check's watched jobs (`JOB_MAX_AGE_MS`). The run
 * failed when `work` returns an error value, throws, or returns a result
 * carrying a non-empty `failedSteps` list (step names). Answers what `work`
 * returned and rethrows what it threw, after recording. A failed record is
 * logged once and never changes the answer.
 */
export const runCronJob = async <T>(
  name: JobName,
  work: () => Promise<T> | T,
  { record = jobRunModel.record }: { record?: RecordJobRun } = {},
): Promise<T> => {
  const save = async (ok: boolean, failedSteps: readonly string[]) => {
    try {
      const saved = await record(name, { ok, failedSteps, now: new Date() });
      if (isError(saved)) logError("cron: run record failed", saved);
    } catch (error) {
      logError("cron: run record failed", error);
    }
  };

  let result: T;
  try {
    result = await work();
  } catch (error) {
    await save(false, []);
    throw error;
  }
  const failedSteps = failedStepsOf(result);
  await save(!isError(result) && failedSteps.length === 0, failedSteps);
  return result;
};

const json = (body: unknown, status: number) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });

/**
 * The outbox sweep behind `/api/cron/outbox` (Vercel Cron sends
 * `Authorization: Bearer $CRON_SECRET`). Without a configured secret it
 * refuses every request. The run is recorded in `job_run` as `outbox`.
 */
export const handleOutboxCron = async (
  request: Request,
  {
    secret = process.env.CRON_SECRET,
    sender,
    sweep = sweepOutbox,
    record,
  }: { secret?: string; sender?: Sender; sweep?: typeof sweepOutbox; record?: RecordJobRun } = {},
) => {
  if (!secret?.trim()) return json({ error: "CRON_SECRET is not set" }, 503);
  if (!hasCronSecret(request, secret.trim())) return json({ error: "Unauthorized" }, 401);

  const result = await runCronJob("outbox", () => sweep({ sender }), { record });
  if (isError(result)) {
    logError("mail: outbox sweep failed", result);
    return json({ error: "Sweep failed" }, 500);
  }
  return json(result, 200);
};
