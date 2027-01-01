import type { InferInsertModel, InferSelectModel } from "drizzle-orm";
import type { ProtectedField } from "../core/columns";
import type {
  AsNeededTiming,
  MedicationSchedule,
  PassMovedDetails,
  PassTiming,
  ScheduleSlot,
} from "./medication";

import { sql } from "drizzle-orm";
import {
  foreignKey,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { z } from "zod";
import { medicationText } from "../../../i18n/en/medicationText";
import { passText } from "../../../i18n/en/passText";
import { ENGLISH, type Words } from "../../../i18n/words";
import { careGroupSchema } from "../care-groups/careGroup";
import { careRecipientSchema } from "../profiles/careRecipient";
import { audits, id, timestamps } from "../core/columns";
import { intervalText } from "./intervalText";
import {
  isIntervalTiming,
  isPassSlot,
  MEDICATION_LIMITS,
  medicationScheduleZSchema,
  passTimingZSchema,
  sameSchedule,
  scheduleTimeZSchema,
  slotAmount,
  toChangeTime,
} from "./medication";
import { uuidV5 } from "../../../domain/core/uuidV5";
import { USUAL_TIMES } from "../../../domain/medications/usualTimes";

// Defined with the change entry that records a timing (medication.ts).
export { passTimingZSchema, type PassTiming } from "./medication";

// A care group's medication passes: the rounds medications are given in
// ("Morning · 08:00", "Evening · 20:00"). A medication's schedule names the
// passes it's taken in (`{ passId }` slots, see medication.ts), so moving a
// pass's time moves every medication in it.
//
// Shaped for PowerSync like medication: `group_id` on the row, ids made on
// the device, soft deletes. Times are "HH:MM" in the recipient's time zone.

const timestampColumn = (name: string) =>
  timestamp(name, { precision: 3, mode: "string", withTimezone: true });

export const medicationPassSchema = pgTable(
  "medication_pass",
  {
    id: id(),
    groupId: uuid("group_id")
      .notNull()
      .references(() => careGroupSchema.id, { onDelete: "cascade" }),
    // Redundant while a group has one recipient; ready for several.
    recipientId: uuid("recipient_id").notNull(),
    name: text("name").notNull(),
    // "HH:MM", in the recipient's time zone.
    time: text("time").notNull(),
    // Null: at its clock `time`. Else every few hours or as needed; `time` is its last clock time.
    timing: jsonb("timing").$type<PassTiming>(),
    // Where it sits in the day's list; ties fall back to the time.
    sortOrder: integer("sort_order").notNull().default(0),
    deletedAt: timestampColumn("deleted_at"),
    ...timestamps,
    ...audits,
  },
  (t) => [
    unique("medication_pass_group_id_id_unique").on(t.groupId, t.id),
    // The recipient must belong to the pass's group (NO ACTION, like medication).
    foreignKey({
      name: "medication_pass_recipient_fk",
      columns: [t.groupId, t.recipientId],
      foreignColumns: [careRecipientSchema.groupId, careRecipientSchema.id],
    }),
    // Live names are unique per group, whatever their case (the service says
    // so first; this is the backstop for two saves at once).
    uniqueIndex("medication_pass_group_name_live_unique")
      .on(t.groupId, sql`lower(${t.name})`)
      .where(sql`${t.deletedAt} IS NULL`),
  ],
);

export type MedicationPassSchema = typeof medicationPassSchema;
export type MedicationPassSelect = InferSelectModel<MedicationPassSchema>;
export type MedicationPassInsert = Omit<InferInsertModel<MedicationPassSchema>, ProtectedField>;
export type MedicationPassUpdate = Partial<MedicationPassInsert>;
export type MedicationPass = MedicationPassSelect;

// ---------------------------------------------------------------------------
// Zod schemas (client-safe): the same rules on the device and the server.
// ---------------------------------------------------------------------------

export const MEDICATION_PASS_LIMITS = {
  name: 40,
  /** Live passes per group. */
  live: 8,
  sortOrder: 1000,
} as const;

/** Every new care group starts with these (`medicationPassService.addDefaults`). */
export const DEFAULT_PASSES = [
  { name: "Morning", time: USUAL_TIMES.morning },
  { name: "Evening", time: USUAL_TIMES.evening },
] as const;

const passFields = {
  name: z.string().trim().min(1, { error: "Enter a name" }).max(MEDICATION_PASS_LIMITS.name),
  time: scheduleTimeZSchema,
  sortOrder: z.int().min(0).max(MEDICATION_PASS_LIMITS.sortOrder).default(0),
};

/** A pass's content: used on create, and on update against the merged row. */
export const medicationPassContentZSchema = z.object({
  ...passFields,
  // Left out: unchanged on a save.
  timing: passTimingZSchema.optional(),
});
export type MedicationPassContent = z.output<typeof medicationPassContentZSchema>;
export type MedicationPassContentInput = z.input<typeof medicationPassContentZSchema>;

/** Create input. `id` may come from an offline device; `recipientId` defaults to the group's recipient. */
export const medicationPassCreateZSchema = z.object({
  id: z.uuid().optional(),
  groupId: z.uuid(),
  recipientId: z.uuid().optional(),
  ...passFields,
  timing: passTimingZSchema.optional(),
});
export type MedicationPassCreateInput = z.input<typeof medicationPassCreateZSchema>;

/** Upsert input (PowerSync's upload queue): a create whose `id` is required. */
export const medicationPassUpsertZSchema = medicationPassCreateZSchema.extend({ id: z.uuid() });
export type MedicationPassUpsertInput = z.input<typeof medicationPassUpsertZSchema>;

/** Update input: rename, retime (its time or timing) or reorder. The group and recipient never change. */
export const medicationPassUpdateZSchema = z.strictObject({
  name: passFields.name.optional(),
  time: scheduleTimeZSchema.optional(),
  timing: passTimingZSchema.optional(),
  sortOrder: z.int().min(0).max(MEDICATION_PASS_LIMITS.sortOrder).optional(),
});
export type MedicationPassUpdateInput = z.input<typeof medicationPassUpdateZSchema>;

// ---------------------------------------------------------------------------
// Pass rules (pure; the service and the device share them).
// ---------------------------------------------------------------------------

/** What the rules need of a pass. */
export type PassLike = {
  id: string;
  name: string;
  /** Its clock time; with an interval `timing`, its last one. */
  time: string;
  /** Null or left out: at its clock `time`. */
  timing?: PassTiming;
  sortOrder: number;
  deletedAt?: string | null;
};

const isLive = (pass: PassLike) => !pass.deletedAt;

/** What a deleted pass reads as: its delete cleared its name. */
export const REMOVED_PASS = passText.text.removed;

/** A pass's name as screens show it: a deleted one's, cleared, reads `REMOVED_PASS`. */
export const passLabel = (pass: Pick<PassLike, "name">, words: Words = ENGLISH) =>
  pass.name.trim() || words.of(passText)("removed");

/**
 * Passes in the day's order: by time, then name. The `sort_order` column is
 * still written but no longer orders anything (B-701).
 */
export const sortPasses = <P extends PassLike>(passes: readonly P[]): P[] =>
  [...passes].sort(
    (a, b) =>
      a.time.localeCompare(b.time) ||
      a.name.localeCompare(b.name, undefined, { sensitivity: "base" }) ||
      a.id.localeCompare(b.id),
  );

/** A name as uniqueness compares it: trimmed, case ignored. */
export const passNameKey = (name: string) => name.trim().toLocaleLowerCase("en");

/** Whether a live pass other than `exceptId` already has this name. */
export const passNameTaken = (passes: readonly PassLike[], name: string, exceptId?: string) =>
  passes.some((p) => isLive(p) && p.id !== exceptId && passNameKey(p.name) === passNameKey(name));

/** Whether another live pass fits in the group. */
export const canAddPass = (passes: readonly PassLike[]) =>
  passes.filter(isLive).length < MEDICATION_PASS_LIMITS.live;

/** The field issue for a taken name, the same on the device and the server. */
export const PASS_NAME_TAKEN_ISSUE = {
  path: "name",
  message: "Another med time already has that name",
} as const;
/** Why another pass can't be added. */
export const TOO_MANY_PASSES_MESSAGE = `A care group can have at most ${MEDICATION_PASS_LIMITS.live} med times`;

/** The sort order a new pass takes: after every pass so far. */
export const nextSortOrder = (passes: readonly PassLike[]) =>
  Math.min(
    MEDICATION_PASS_LIMITS.sortOrder,
    passes.filter(isLive).reduce((max, p) => Math.max(max, p.sortOrder + 1), 0),
  );

/**
 * As needed with its limits, as it reads: "As needed, up to 4 in 24 hours, at least
 * 4 hours apart", "As needed, at least 1 hour apart", "As needed, up to 4
 * in 24 hours", "As needed". An as-needed schedule reads the same (`scheduleText`).
 */
const asNeededText = ({ maxPerDay: max, minMinutes }: AsNeededTiming, words: Words) => {
  const t = words.of(medicationText);
  if (minMinutes) {
    const count = minMinutes / 60;
    return max ? t("schedule.asNeededMaxGap", { max, count }) : t("schedule.asNeededGap", { count });
  }
  return max ? t("schedule.asNeededMax", { max }) : t("schedule.asNeeded");
};

/**
 * A timing as it reads ("every 4 hours, from when given", "As needed, up to 4
 * a day, at least 4 hours apart"), or null at a clock time.
 */
export const passTimingText = (timing: PassTiming, words: Words = ENGLISH) => {
  if (!timing) return null;
  return timing.type === "asNeeded" ? asNeededText(timing, words) : intervalText(timing, words);
};

/** Whether a schedule has a slot in this pass. */
export const scheduleHasPass = (schedule: MedicationSchedule, passId: string) =>
  schedule.type === "scheduled" && schedule.slots.some((slot) => isPassSlot(slot) && slot.passId === passId);

type ScheduledSchedule = Extract<MedicationSchedule, { type: "scheduled" }>;

/** What a timed pass can make a schedule read as: its interval, or as needed. */
type TimedPassSchedule = Extract<MedicationSchedule, { type: "interval" | "asNeeded" }>;

/** A pass's timing as the schedule it gives a medication: its interval, or as needed with its limits. */
const timingSchedule = (timing: NonNullable<PassTiming>): TimedPassSchedule => {
  if (isIntervalTiming(timing)) {
    const { everyMinutes, from, startsAt } = timing;
    return { type: "interval", everyMinutes, from, startsAt };
  }
  const { maxPerDay, minMinutes } = timing;
  return {
    type: "asNeeded",
    ...(maxPerDay !== undefined ? { maxPerDay } : {}),
    ...(minMinutes !== undefined ? { minMinutes } : {}),
  };
};

/** A scheduled medication's slot in a timed pass, as the schedule it reads as (`passId` and the slot's amount set). */
const asPassSchedule = (
  schedule: ScheduledSchedule,
  passId: string,
  timing: NonNullable<PassTiming>,
): TimedPassSchedule => {
  const slot = schedule.slots.find((s) => isPassSlot(s) && s.passId === passId);
  const rule = timingSchedule(timing);
  return slot?.amount ? { ...rule, amount: slot.amount, passId } : { ...rule, passId };
};

/**
 * A schedule as its passes make it read: one with a slot in a timed pass
 * (every few hours or as needed) is that pass's interval or as needed
 * (`passId` set, the slot's amount), whatever its other slots; with several,
 * the first in stored order. Anything else is unchanged (the same object). A
 * deleted pass keeps its last timing. Every reader that branches on the
 * schedule's kind reads through this.
 */
export const scheduleWithPasses = (
  schedule: MedicationSchedule,
  passes: readonly Pick<PassLike, "id" | "timing">[],
): MedicationSchedule => {
  if (schedule.type !== "scheduled") return schedule;
  const timings = new Map(passes.map((p) => [p.id, p.timing]));
  for (const slot of schedule.slots) {
    const timing = isPassSlot(slot) ? timings.get(slot.passId) : null;
    if (isPassSlot(slot) && timing) return asPassSchedule(schedule, slot.passId, timing);
  }
  return schedule;
};

/**
 * Slots with a clock pass's slot made a time of its own at the pass's time,
 * the amount kept. A slot already at that time joins it as one dose, as the
 * two read at one time before ("1 tablet + 2 tablets"), a slot with no amount
 * having the usual `dose`; joined past what an amount holds, that slot stays
 * as it is. Never parses, so slots still being edited (a time
 * twice) are safe here, unlike in `withoutPass`.
 */
export const withOwnTime = (
  slots: readonly ScheduleSlot[],
  pass: Pick<PassLike, "id" | "time">,
  dose: string | null,
): ScheduleSlot[] => {
  const own = slots.find((slot) => !isPassSlot(slot) && slot.time === pass.time);
  const passSlot = slots.find((slot) => isPassSlot(slot) && slot.passId === pass.id);
  // Neither has one of its own: still the usual dose, whatever it becomes.
  const isUsual = !own?.amount && !passSlot?.amount;
  const each = [passSlot, own].flatMap((slot) => (slot && slotAmount({ dose }, slot)) || []);
  // One already part of the other (two Med times deleted at one time) isn't added again.
  const partsOf = (amount: string) => amount.toLowerCase().split(" + ");
  const countIn = (parts: string[], part: string) => parts.filter((p) => p === part).length;
  const isPartOf = (a: string, b: string) =>
    partsOf(a).every((part, _, parts) => countIn(parts, part) <= countIn(partsOf(b), part));
  const [first, second] = each;
  const joined =
    !first || !second
      ? each
      : isPartOf(second, first)
        ? [first]
        : isPartOf(first, second)
          ? [second]
          : [first, second];
  const whole = joined.join(" + ");
  const fits = joined.length < 2 || whole.length <= MEDICATION_LIMITS.doseAmount;
  const amount = isUsual ? null : fits ? whole : own?.amount;
  return [
    ...slots.filter((slot) => slot !== own && slot !== passSlot),
    amount ? { time: pass.time, amount } : { time: pass.time },
  ];
};

/**
 * A schedule with one pass taken out: its slot becomes a time of its own
 * (`withOwnTime`, with the medication's usual `dose`), and the result is parsed, so it throws on slots the schema
 * refuses.
 * A timed pass's slot becomes the medication's own interval schedule instead,
 * with the pass's rule, or its own as-needed one with the pass's limits (no
 * amount: an as-needed schedule stores none). It's what the schedule read as,
 * whatever its other slots. Unchanged (the same object) when the schedule
 * isn't in the pass.
 */
export const withoutPass = (
  schedule: MedicationSchedule,
  pass: Pick<PassLike, "id" | "time" | "timing">,
  dose: string | null,
): MedicationSchedule => {
  if (!scheduleHasPass(schedule, pass.id) || schedule.type !== "scheduled") return schedule;
  if (pass.timing) {
    if (!isIntervalTiming(pass.timing)) return medicationScheduleZSchema.parse(timingSchedule(pass.timing));
    const { passId: _passId, ...own } = asPassSchedule(schedule, pass.id, pass.timing);
    return medicationScheduleZSchema.parse(own);
  }
  return medicationScheduleZSchema.parse({
    type: "scheduled",
    slots: withOwnTime(schedule.slots, pass, dose),
  });
};

/**
 * The upload's flag on a pass delete's schedule rewrite (the device's
 * `_metadata` on each medication `removePass` rewrites, B-1006): the server's
 * own delete rewrites every schedule naming the pass, so it drops a flagged
 * PATCH's `schedule` (the device's copy may be stale) and applies the rest.
 * A medication's own schedule edit is unflagged.
 */
export const PASS_REWRITE_METADATA = "medication:passRewrite";

/**
 * The upload's flag on an Undo of adding a med time with a medication (the
 * device's `_metadata` on its delete): one changed, or in another
 * medication's schedule, since it was added stays. The device can't know: it
 * may not have synced that yet.
 */
export const PASS_UNDO_ADD_METADATA = "medicationPass:undoAdd";

/** One slot of a schedule at its time of day. */
export type TimedSlot = {
  /** "HH:MM" in the recipient's zone: the pass's time, or the slot's own. */
  time: string;
  /** The pass, for a slot in one. */
  passId: string | null;
  amount: string | null;
};

/**
 * When a schedule's slots fall: each slot with its time (a pass slot at its
 * pass's time; a deleted pass keeps its last time), sorted by time. A slot
 * whose pass isn't known, or is timed (every few hours or as needed: it has
 * no clock time), is left
 * out. Empty for as needed.
 */
export const slotTimes = (
  schedule: MedicationSchedule,
  passes: readonly Pick<PassLike, "id" | "time" | "timing">[],
): TimedSlot[] => {
  if (schedule.type !== "scheduled") return [];
  const timeOf = new Map(passes.flatMap((p) => (p.timing ? [] : [[p.id, p.time] as const])));
  return schedule.slots
    .flatMap((slot): TimedSlot[] => {
      const amount = slot.amount ?? null;
      if (!isPassSlot(slot)) return [{ time: slot.time, passId: null, amount }];
      const time = timeOf.get(slot.passId);
      return time ? [{ time, passId: slot.passId, amount }] : [];
    })
    .sort((a, b) => a.time.localeCompare(b.time) || (a.passId ?? "").localeCompare(b.passId ?? ""));
};

/** The medications a pass has: current, live ones with a slot in it (what the Passes screen lists). */
export const medicationsInPass = <
  M extends { schedule: MedicationSchedule; status: string; deletedAt?: string | null },
>(
  medications: readonly M[],
  passId: string,
) => medications.filter((m) => !m.deletedAt && m.status === "current" && scheduleHasPass(m.schedule, passId));

/** The namespace for pass-moved entry ids (a fixed, random UUID; never change it). */
export const PASS_MOVED_NAMESPACE = "8d0f3e52-6a1b-4c9d-b7e4-2f5a91c3d68e";

/**
 * A pass-moved entry's id: the version 5 UUID of the pass and the time of
 * the change (the pass's `updated_at` as the writer set it), so the device's
 * entry and the one the service writes on upload are one row.
 */
export const passMovedId = (passId: string, changedAt: string | Date) => {
  const time = toChangeTime(changedAt);
  if (!time) throw new Error(`Not a time: ${String(changedAt)}`);
  return uuidV5(`${passId.toLowerCase()}:${time}`, PASS_MOVED_NAMESPACE);
};

/** Whether two timings are the same: both a clock time, the same interval rule, or as needed with the same limits. */
const sameTiming = (a: PassTiming, b: PassTiming) => (a && b ? sameSchedule(a, b) : !a && !b);

/**
 * What a save did to a pass, as a `medicationChange` entry's details, or null
 * when neither its time nor its timing changed (a rename or reorder records
 * nothing). A timing change carries both timings (null for a clock time); an
 * `after` with no `timing` keeps the one before. `medicationIds` are the live
 * medications in the pass.
 */
export const passMoved = (
  before: Pick<PassLike, "time" | "timing">,
  after: Pick<PassLike, "id" | "name" | "time" | "timing">,
  medicationIds: readonly string[],
): PassMovedDetails | null => {
  const beforeTiming = before.timing ?? null;
  const afterTiming = after.timing === undefined ? beforeTiming : after.timing;
  const retimed = !sameTiming(beforeTiming, afterTiming);
  if (before.time === after.time && !retimed) return null;
  return {
    change: "passMoved",
    passId: after.id,
    passName: after.name,
    beforeTime: before.time,
    afterTime: after.time,
    ...(retimed ? { beforeTiming, afterTiming } : {}),
    medicationIds: [...medicationIds].sort(),
  };
};
