import { z } from "zod";

// The change entries a device keeps before it deletes a record whose delete
// strips them (`SCRUB_SPECS`' `summaries`), sent back in its Undo's PATCH as
// the op's `_metadata` so the server can put their wording back
// (`restoreChangeSummaries`). One JSON payload: `{ entries: [{ id, details }] }`,
// newest first. The server trusts nothing in it: an entry comes back only
// where its stored row still matches (see the service). Pure and client-safe.

/** The longest payload (characters) an Undo's PATCH may carry, on a table that keeps summaries. */
export const KEPT_SUMMARIES_MAX = 64 * 1024;

/**
 * The device tables whose restore PATCH may carry a kept payload (others keep
 * the 64-character cap): kept summaries, or a Med time's kept schedules.
 */
export const KEPT_SUMMARIES_TABLES: readonly string[] = [
  "recipient_condition",
  "medication",
  "medication_pass",
];

const keptSummaryZSchema = z.strictObject({
  id: z.uuid(),
  details: z.record(z.string(), z.unknown()),
});
export type KeptSummary = z.infer<typeof keptSummaryZSchema>;

export const keptSummariesZSchema = z.strictObject({
  entries: z.array(keptSummaryZSchema),
});

const NUL = "\u0000";
/** A high surrogate not followed by a low one, or a low one not after a high one. */
const LONE_SURROGATE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;

/** Whether every string in `value` (keys too) is one Postgres can store: no NUL, no unpaired surrogate. */
const storable = (value: unknown): boolean => {
  if (typeof value === "string") return !value.includes(NUL) && !LONE_SURROGATE.test(value);
  if (Array.isArray(value)) return value.every(storable);
  if (value && typeof value === "object")
    return Object.entries(value).every(([key, item]) => storable(key) && storable(item));
  return true;
};

/** `metadata` as JSON Postgres can store, within `KEPT_SUMMARIES_MAX`, or undefined. */
const storableJson = (metadata: string | null | undefined): unknown => {
  if (!metadata || metadata.length > KEPT_SUMMARIES_MAX) return undefined;
  let json: unknown;
  try {
    json = JSON.parse(metadata);
  } catch {
    return undefined;
  }
  return storable(json) ? json : undefined;
};

/**
 * The kept entries in an op's metadata, or null when it is missing or
 * malformed: not JSON, not the strict shape, too long, or holding a NUL or an
 * unpaired surrogate anywhere (Postgres refuses both). Malformed is ignored:
 * the record still comes back, without its history's wording.
 */
export const parseKeptSummaries = (metadata: string | null | undefined): KeptSummary[] | null => {
  const json = storableJson(metadata);
  if (json === undefined) return null;
  const parsed = keptSummariesZSchema.safeParse(json);
  return parsed.success ? parsed.data.entries : null;
};

/** `{ [key]: items }` as JSON, with as many of `items` as fit in `KEPT_SUMMARIES_MAX`, in order; null when none do. */
const fitting = <T>(key: string, items: readonly T[]): string | null => {
  const kept = [...items];
  while (kept.length) {
    const text = JSON.stringify({ [key]: kept });
    if (text.length <= KEPT_SUMMARIES_MAX) return text;
    kept.pop();
  }
  return null;
};

/**
 * The metadata for an Undo's PATCH: as many of `entries` (newest first) as
 * fit in `KEPT_SUMMARIES_MAX`, in order; null when there are none.
 */
export const keptSummariesMetadata = (entries: readonly KeptSummary[]): string | null =>
  fitting("entries", entries);

// A Med time's Undo: the schedules its delete rewrote, as they were before,
// kept by the device and sent in the restore PATCH's metadata:
// `{ schedules: [{ medicationId, schedule }] }`. The server trusts nothing in
// it: a schedule comes back only where taking the pass out of it gives the
// medication's current schedule (see `medicationPassService.restoreOwn`).

const keptScheduleZSchema = z.strictObject({
  medicationId: z.uuid(),
  schedule: z.record(z.string(), z.unknown()),
});
export type KeptSchedule = z.infer<typeof keptScheduleZSchema>;

export const keptSchedulesZSchema = z.strictObject({
  schedules: z.array(keptScheduleZSchema),
});

/**
 * The kept schedules in an op's metadata, or null when it is missing or
 * malformed (as `parseKeptSummaries`). Malformed is ignored: the Med time
 * still comes back, and its medications keep the delete's rewrite.
 */
export const parseKeptSchedules = (metadata: string | null | undefined): KeptSchedule[] | null => {
  const json = storableJson(metadata);
  if (json === undefined) return null;
  const parsed = keptSchedulesZSchema.safeParse(json);
  return parsed.success ? parsed.data.schedules : null;
};

/** The metadata for a Med time's Undo: as many of `schedules` as fit in `KEPT_SUMMARIES_MAX`; null when none. */
export const keptSchedulesMetadata = (schedules: readonly KeptSchedule[]): string | null =>
  fitting("schedules", schedules);
