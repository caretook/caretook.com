import type { MedicationPassContentInput, PassLike, PassTiming } from "@caretook/data/schema";
import type { Refusal } from "../core/api";
import type { DeviceRow, medicationPasses } from "../sync/schema";
import type { LocalQuery } from "../timeline/timeline.sync";

import {
  canAddPass,
  medicationPassContentZSchema,
  nextSortOrder,
  PASS_NAME_TAKEN_ISSUE,
  passNameTaken,
  sortPasses,
  TOO_MANY_PASSES_MESSAGE,
} from "@caretook/data/schema";
import { invalid, refuse } from "../core/api";
import { fromLocalTimestamp } from "../timeline/timeline.sync";
import { toPassTiming } from "./passTiming";

// A medication pass's rows on this device: read as passes, and a new one
// checked and built. Apart from medicationPasses.sync.ts, which exports these
// on, so a medication's save (medications.sync.ts) can add passes too without
// the two modules importing each other.

export type PassRow = DeviceRow<typeof medicationPasses>;

export type LocalPass = PassLike & {
  timing: PassTiming;
  groupId: string;
  recipientId: string;
  /** ISO 8601, or null. A deleted pass still gives schedules naming it their time. */
  deletedAt: string | null;
};

/**
 * A local row as a pass, or null for a half-synced one. A deleted pass's
 * name is empty (a delete scrubs it) but it stays: schedules
 * and missed doses still read its time. Screens name it with `passLabel`.
 */
export const toPass = (row: PassRow): LocalPass | null => {
  if (!row.group_id || !row.time || (!row.name && !row.deleted_at)) return null;
  return {
    id: row.id,
    groupId: row.group_id,
    recipientId: row.recipient_id ?? "",
    name: row.name ?? "",
    time: row.time,
    timing: toPassTiming(row.timing),
    sortOrder: row.sort_order ?? 0,
    deletedAt: row.deleted_at ? fromLocalTimestamp(row.deleted_at) : null,
  };
};

/** Rows as passes in the day's order (`sortPasses`). */
export const toPasses = (rows: PassRow[]) =>
  sortPasses(rows.map(toPass).filter((p): p is LocalPass => p !== null));

/** A group's passes, live ones unless `includeDeleted` (schedules naming a deleted pass need its time). */
export const passesQuery = (groupId: string, { includeDeleted = false } = {}): LocalQuery => ({
  sql: `SELECT * FROM medication_pass
        WHERE group_id = ? ${includeDeleted ? "" : "AND deleted_at IS NULL"}
        ORDER BY time, name COLLATE NOCASE, id`,
  params: [groupId],
});

// ---------------------------------------------------------------------------
// A new pass
// ---------------------------------------------------------------------------

/** A name another live pass has, on its field. */
export const nameTaken = refuse(PASS_NAME_TAKEN_ISSUE.message, [{ ...PASS_NAME_TAKEN_ISSUE }]);

/** A timing as its column holds it: JSON text, or null at a clock time. */
export const timingText = (timing: PassTiming | undefined) => (timing ? JSON.stringify(timing) : null);

/**
 * What a new pass is made of: a name, and a time, an interval (whose `time` is
 * its first dose's) or as needed (with its typed time).
 */
export type NewPassInput = Pick<MedicationPassContentInput, "name" | "timing"> &
  Partial<Pick<MedicationPassContentInput, "time">>;

/** Who adds a pass, when, and its id and recipient: what its row needs besides the content. */
export type NewPassContext = {
  id: string;
  /** Its `created_at` and `updated_at` (as `nowTimestamp` gives it). */
  now: string;
  groupId: string;
  recipientId: string;
  userId: string;
};

/**
 * A new pass's row, after the group's `passes`; or why it can't be added: not
 * valid, its name taken (each on its field) or the group full (on none). Pure.
 */
export const newPassRow = (passes: readonly PassLike[], input: NewPassInput, ctx: NewPassContext) => {
  const parsed = medicationPassContentZSchema.safeParse({ ...input, sortOrder: nextSortOrder(passes) });
  if (!parsed.success) return invalid("The med time is invalid", parsed.error);
  if (passNameTaken(passes, parsed.data.name)) return nameTaken;
  if (!canAddPass(passes)) return refuse(TOO_MANY_PASSES_MESSAGE);
  return {
    id: ctx.id,
    groupId: ctx.groupId,
    recipientId: ctx.recipientId,
    ...parsed.data,
    timing: timingText(parsed.data.timing),
    deletedAt: null,
    createdAt: ctx.now,
    updatedAt: ctx.now,
    createdBy: ctx.userId,
    updatedBy: ctx.userId,
  };
};

/** A row `newPassRow` built. */
export type NewPassRow = Exclude<ReturnType<typeof newPassRow>, Refusal>;
