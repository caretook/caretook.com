import type { TimelineEntryKind } from "../../db/schema/timeline/timelineEntry";

import { isLoggerRole, isOwnRowLogger, isWriterRole } from "../../constants/roles";

// Who may log and change timeline entries. Pure and
// client-safe: the device's local writes and the screens ask these, and
// timelineEntryService applies the same rules (the permission map's
// `groupOwn` enforces "their own entries" in SQL).

/** What an Easy helper logs by hand: notes, events, lab results, paperwork, symptoms, vitals, doses (Given all too) and nutrition. */
export const LOGGED_KINDS = [
  "note",
  "event",
  "labResults",
  "paperwork",
  "symptom",
  "vital",
  "dose",
  "nutrition",
] as const satisfies readonly TimelineEntryKind[];

/**
 * The upload flag on an event's place filled from a provider's office: the
 * server writes it only while the stored place is still empty, so the first
 * fill wins and a typed place is never replaced (`timelineEntryService.fillPlace`).
 */
export const ENTRY_PLACE_FILL_METADATA = "timelineEntry:placeFill";

/** Appointment fields only writers set: a series (and being off it), a reschedule and a cancellation. */
export const ENTRY_SETUP_FIELDS = [
  "seriesId",
  "seriesDay",
  "seriesDetached",
  "rescheduledTo",
  "cancelledAt",
  "cancelReason",
] as const;

type SetupField = (typeof ENTRY_SETUP_FIELDS)[number];
type SetupFields = Partial<Record<SetupField, unknown>>;

/**
 * Whether a write leaves this setup field as it is. Detached is yes or no
 * (no on a new entry), so the same answer sent again passes; the others
 * must be empty, and empty already.
 */
const leavesSetup = (field: SetupField, fields: SetupFields, existing?: SetupFields) => {
  if (fields[field] === undefined) return true;
  if (field === "seriesDetached") return !!fields[field] === !!existing?.[field];
  return fields[field] == null && (!existing || existing[field] == null);
};

/**
 * Whether `role` may write an entry of `kind` with these fields: writers
 * any; an Easy helper only the logged kinds, with no appointment setup.
 * On an update, pass the entry as it is (`existing`): an Easy helper may
 * not change a setup field from its value either, so clearing a writer's
 * cancellation or reschedule is refused too, and so is taking a visit off
 * its series. A field left out is unchanged.
 */
export const canLogEntry = (
  role: string | null | undefined,
  kind: string,
  fields: SetupFields = {},
  existing?: SetupFields,
) => {
  if (isWriterRole(role)) return true;
  if (!isLoggerRole(role)) return false;
  return (
    (LOGGED_KINDS as readonly string[]).includes(kind) &&
    ENTRY_SETUP_FIELDS.every((field) => leavesSetup(field, fields, existing))
  );
};

/**
 * Whether someone may edit or delete this entry: writers any; an Easy
 * helper only one they created. Nobody else.
 */
export const canChangeEntry = ({
  role,
  userId,
  entry,
}: {
  role: string | null | undefined;
  userId: string | null | undefined;
  entry: { createdBy: string | null };
}) => {
  if (isWriterRole(role)) return true;
  return isOwnRowLogger(role) && !!userId && entry.createdBy === userId;
};

/**
 * Whether someone may change an entry's text and files (write, add, rename,
 * remove): whoever may change it (`mayChange`, from `canChangeEntry` or a new
 * draft's logging right), while it is neither deleted nor, for an event,
 * rescheduled (its notes and files carried on in the new one; these stay as
 * they were).
 */
export const canChangeEntryText = ({
  mayChange,
  deleted,
  entry,
}: {
  mayChange: boolean;
  deleted: boolean;
  entry: { rescheduledTo?: string | null };
}) => mayChange && !deleted && !entry.rescheduledTo;
