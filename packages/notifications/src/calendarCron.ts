import {
  appointmentSeriesService,
  calendarPullService,
  calendarSyncService,
  googleCleanupService,
  isError,
  logError,
} from "@caretook/data";
import { hasCronSecret, type RecordJobRun, runCronJob } from "./cron";
import { sweepDosePush } from "./dosePush";
import { sweepReminders } from "./reminders";
import { sweepStaffPush } from "./staffPush";

// The calendar cron (`/api/cron/calendar`, every minute): a named, ordered
// list of bounded steps. Each step's failure, thrown or returned, is caught
// and logged and never stops the next. Later slices append their steps to
// CALENDAR_STEPS in the plan's order: reminders, dose pings, Google push, pull and cleanup,
// staff notifications, then the series top-up last, so the list reads [reminders, dosePush, googlePush,
// googlePull, googleCleanup, staffPush, seriesTopUp]: insert before the top-up.

export type CronStepContext = { now: Date };

export type CronStep = {
  name: string;
  /** Does one bounded piece of work and returns its summary (any JSON). An error value counts as a failure. */
  run: (ctx: CronStepContext) => unknown;
};

export type CronStepResult = { name: string; ok: boolean; result?: unknown; error?: string };

/** Run the steps in order. Never throws: a failing step is logged and the next one runs. */
export const runCronSteps = async (
  steps: readonly CronStep[],
  ctx: CronStepContext = { now: new Date() },
): Promise<CronStepResult[]> => {
  const results: CronStepResult[] = [];
  for (const step of steps) {
    try {
      const result = await step.run(ctx);
      if (isError(result)) {
        logError(`calendar cron: ${step.name} failed`, result);
        results.push({ name: step.name, ok: false, error: String(result.code) });
      } else {
        results.push({ name: step.name, ok: true, result });
      }
    } catch (error) {
      logError(`calendar cron: ${step.name} failed`, error);
      results.push({ name: step.name, ok: false, error: error instanceof Error ? error.name : "Error" });
    }
  }
  return results;
};

/** The steps, in order: reminders, dose pings, Google push, pull and cleanup, staff notifications, then the top-up. */
export const CALENDAR_STEPS: readonly CronStep[] = [
  { name: "reminders", run: ({ now }) => sweepReminders(now) },
  { name: "dosePush", run: ({ now }) => sweepDosePush({ now }) },
  { name: "googlePush", run: ({ now }) => calendarSyncService.sweep({ now }) },
  { name: "googlePull", run: ({ now }) => calendarPullService.pullDue({ now }) },
  { name: "googleCleanup", run: ({ now }) => googleCleanupService.sweep({ now }) },
  { name: "staffPush", run: ({ now }) => sweepStaffPush({ now }) },
  { name: "seriesTopUp", run: ({ now }) => appointmentSeriesService.topUp(now) },
];

const json = (body: unknown, status: number) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });

/**
 * The handler behind `/api/cron/calendar`: 503 without a configured
 * secret, 401 without the bearer, else `{ steps }`, every step's result:
 * 200 when all succeeded, 500 when any failed (the failure is in its entry
 * and the log). The run is recorded in `job_run` as `calendar`, with the
 * failed steps' names.
 */
export const handleCalendarCron = async (
  request: Request,
  {
    secret = process.env.CRON_SECRET,
    steps = CALENDAR_STEPS,
    now = new Date(),
    record,
  }: { secret?: string; steps?: readonly CronStep[]; now?: Date; record?: RecordJobRun } = {},
) => {
  if (!secret?.trim()) return json({ error: "CRON_SECRET is not set" }, 503);
  if (!hasCronSecret(request, secret.trim())) return json({ error: "Unauthorized" }, 401);
  const run = await runCronJob(
    "calendar",
    async () => {
      const results = await runCronSteps(steps, { now });
      return { steps: results, failedSteps: results.filter((s) => !s.ok).map((s) => s.name) };
    },
    { record },
  );
  return json({ steps: run.steps }, run.failedSteps.length > 0 ? 500 : 200);
};
