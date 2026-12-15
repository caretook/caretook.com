const MINUTE_MS = 60_000;

/**
 * Every cron job, by the name `runCronJob` records it under, and how recently
 * it must have succeeded for the health check to pass. A job's name must be a
 * key here, so no job can run unwatched.
 */
export const JOB_MAX_AGE_MS = {
  outbox: 10 * MINUTE_MS,
  calendar: 10 * MINUTE_MS,
  files: 26 * 60 * MINUTE_MS,
} as const;

export type JobName = keyof typeof JOB_MAX_AGE_MS;
