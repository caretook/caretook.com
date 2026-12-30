import type { InferInsertModel, InferSelectModel } from "drizzle-orm";
import type { ProtectedField } from "../core/columns";

import {
  date,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { z } from "zod";
import { careGroupSchema } from "../care-groups/careGroup";
import { careRecipientSchema } from "../profiles/careRecipient";
import { audits, enumCheck, id, timestamps } from "../core/columns";
import { providerSchema } from "../providers/provider";
import { uuidV5 } from "../../../domain/core/uuidV5";
import { MEDICATION_TYPES } from "../../../domain/medications/medicationTypeDisplay";
import type { IntervalRule, IntervalRuleInput } from "./intervalRule";
import { INTERVAL_LIMITS, intervalRuleZSchema } from "./intervalRule";
import type { MedicationIngredients } from "./medicationIngredients";
import {
  ingredientsAfter,
  ingredientsSaid,
  isSameIngredients,
  medicationIngredientsZSchema,
  medicationStrength,
  writtenIngredientsZSchema,
} from "./medicationIngredients";

// A care group's medication list: what the recipient takes, how and when,
// who prescribed it and which pharmacy fills it. Each belongs to one group.
//
// Shaped for PowerSync like provider: `group_id` on the row, ids made on the
// device, and soft deletes (`deleted_at`) so a removal reaches every device
// and the doses and changes already on the timeline can still name it.
//
// Doses and changes to the list are timeline entries (kinds `dose` and
// `medicationChange`, below), so the timeline is the medication's history.

export const MEDICATION_FORMS = [
  "tablet",
  "capsule",
  "liquid",
  "injection",
  "patch",
  "inhaler",
  "drops",
  "cream",
  "ointment",
  "spray",
  "powder",
  "other",
] as const;
export type MedicationForm = (typeof MEDICATION_FORMS)[number];

/** Current, completed (a course that finished as planned) or discontinued (stopped early, with a reason). */
export const MEDICATION_STATUSES = ["current", "completed", "discontinued"] as const;
export type MedicationStatus = (typeof MEDICATION_STATUSES)[number];

export type MedicationType = (typeof MEDICATION_TYPES)[number];

export const MEDICATION_STOP_REASONS = ["sideEffects", "ineffective", "prescriberStopped", "other"] as const;
export type MedicationStopReason = (typeof MEDICATION_STOP_REASONS)[number];

/**
 * One time of day a scheduled medication is taken: in one of the group's
 * passes (`passId`, at the pass's time) or at a time of its own ("14:00").
 * `amount` is what's given then, when it differs from the medication's dose
 * ("1000 mg" in the Morning, "500 mg" in the Evening).
 */
export type ScheduleSlot = { passId: string; amount?: string } | { time: string; amount?: string };

/**
 * Every day in the slots' passes and at their own times (in the recipient's
 * time zone), every few hours (an `IntervalRule`, with an optional amount
 * for each dose), or as needed with an optional maximum in 24 hours and an
 * optional least gap between doses (`minMinutes`: whole hours, 1 to 24, as
 * an interval's `everyMinutes`, with its own messages: `asNeededGapZSchema`),
 * or unknown: nobody said when it's taken, so it has no slots (no due or
 * missed dose) and isn't as needed either.
 *
 * An interval's or as-needed schedule's `passId` is the med time it comes
 * from, and an as-needed one's `amount` the slot's: `scheduleWithPasses` sets
 * them (medicationPass.ts). They're never stored; the Zod schema refuses them.
 *
 * Older builds wrote `{ type: "scheduled", times }`: every read goes through
 * `normalizeSchedule` (and the Zod schema, which uses it), so those read as
 * time slots. Writes always use `slots`.
 */
export type MedicationSchedule =
  | { type: "scheduled"; slots: ScheduleSlot[] }
  | ({ type: "interval"; amount?: string; passId?: string } & IntervalRule)
  | { type: "asNeeded"; maxPerDay?: number; minMinutes?: number; passId?: string; amount?: string }
  | { type: "unknown" };

const timestampColumn = (name: string) =>
  timestamp(name, { precision: 3, mode: "string", withTimezone: true });

export const medicationSchema = pgTable(
  "medication",
  {
    id: id(),
    groupId: uuid("group_id")
      .notNull()
      .references(() => careGroupSchema.id, { onDelete: "cascade" }),
    // Redundant while a group has one recipient; ready for several.
    recipientId: uuid("recipient_id").notNull(),
    name: text("name").notNull(),
    // What is in it and how strong, the one home of its strength (`medicationIngredients.ts`).
    // The database keeps the text column `strength` it replaced, unread, until its drop.
    ingredients: jsonb("ingredients").$type<MedicationIngredients>(),
    form: text("form", { enum: MEDICATION_FORMS }),
    // What's given each time: "1 tablet", "2 puffs".
    dose: text("dose"),
    directions: text("directions"),
    // What it's for.
    reason: text("reason"),
    // Validated by `medicationScheduleZSchema`; the database doesn't check its shape.
    schedule: jsonb("schedule").$type<MedicationSchedule>().notNull(),
    status: text("status", { enum: MEDICATION_STATUSES }).notNull().default("current"),
    startedOn: date("started_on", { mode: "string" }),
    stoppedOn: date("stopped_on", { mode: "string" }),
    stopReason: text("stop_reason", { enum: MEDICATION_STOP_REASONS }),
    stopNote: text("stop_note"),
    // From the group's provider directory: a clinician or practice, and a pharmacy.
    prescriberId: uuid("prescriber_id"),
    pharmacyId: uuid("pharmacy_id"),
    lastFilledOn: date("last_filled_on", { mode: "string" }),
    // As written on the label: "30 tablets", "1 bottle (150 mL)".
    quantity: text("quantity"),
    refillsLeft: integer("refills_left"),
    rxNumber: text("rx_number"),
    // Prescription, over the counter, supplement or other; null when not set (no backfill).
    type: text("type", { enum: MEDICATION_TYPES }),
    deletedAt: timestampColumn("deleted_at"),
    ...timestamps,
    ...audits,
  },
  (t) => [
    // Target of composite FKs (documents), so anything attached to a
    // medication is guaranteed to be in the medication's group.
    unique("medication_group_id_id_unique").on(t.groupId, t.id),
    // The recipient must belong to the medication's group. NO ACTION, like
    // timeline_entry: a recipient with medications can't be deleted on its own.
    foreignKey({
      name: "medication_recipient_fk",
      columns: [t.groupId, t.recipientId],
      foreignColumns: [careRecipientSchema.groupId, careRecipientSchema.id],
    }),
    // The prescriber and pharmacy must be in the same group. NO ACTION:
    // providers are only ever soft-deleted (a deleted one stays linked and
    // shows greyed); deleting the group removes everything at once.
    foreignKey({
      name: "medication_prescriber_fk",
      columns: [t.groupId, t.prescriberId],
      foreignColumns: [providerSchema.groupId, providerSchema.id],
    }),
    foreignKey({
      name: "medication_pharmacy_fk",
      columns: [t.groupId, t.pharmacyId],
      foreignColumns: [providerSchema.groupId, providerSchema.id],
    }),
    index("medication_group_name_idx").on(t.groupId, t.name),
    enumCheck("medication_form_check", t.form, MEDICATION_FORMS),
    enumCheck("medication_status_check", t.status, MEDICATION_STATUSES),
    enumCheck("medication_stop_reason_check", t.stopReason, MEDICATION_STOP_REASONS),
    enumCheck("medication_type_check", t.type, MEDICATION_TYPES),
  ],
);

export type MedicationSchema = typeof medicationSchema;
export type MedicationSelect = InferSelectModel<MedicationSchema>;
export type MedicationInsert = Omit<InferInsertModel<MedicationSchema>, ProtectedField>;
export type MedicationUpdate = Partial<MedicationInsert>;
export type Medication = MedicationSelect;

// ---------------------------------------------------------------------------
// Zod schemas (client-safe): the same rules run in forms, on the device and
// on the server.
// ---------------------------------------------------------------------------

export const MEDICATION_LIMITS = {
  name: 200,
  strength: 60,
  dose: 120,
  directions: 1000,
  reason: 300,
  stopNote: 500,
  quantity: 60,
  rxNumber: 60,
  refillsMax: 99,
  scheduleTimes: 8,
  maxPerDay: 24,
  doseAmount: 120,
  doseNote: 500,
} as const;

/** Optional text: trimmed, and empty means none (null). */
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((v) => (v ? v : null));

const optionalDate = z.iso
  .date({ error: "Enter a valid date" })
  .nullish()
  .transform((v) => v ?? null);

const optionalId = z
  .uuid()
  .nullish()
  .transform((v) => v ?? null);

const optionalEnum = <const T extends readonly [string, ...string[]]>(values: T) =>
  z
    .enum(values)
    .nullish()
    .transform((v) => v ?? null);

const SCHEDULE_TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

/** A time of day, 24-hour "HH:MM". */
export const scheduleTimeZSchema = z.string().regex(SCHEDULE_TIME_RE, { error: "Use a time like 08:00" });

/** Whether a slot is in a pass (else it has a time of its own). */
export const isPassSlot = (slot: ScheduleSlot): slot is { passId: string; amount?: string } =>
  "passId" in slot;

/** A slot's identity within a schedule: `pass:<id>` or `time:HH:MM`. */
export const slotKey = (slot: ScheduleSlot) =>
  isPassSlot(slot) ? `pass:${slot.passId}` : `time:${slot.time}`;

/**
 * Slots in their stored order: pass slots first (by pass id, so two equal
 * schedules store alike), then time slots by time.
 */
const slotOrder = (a: ScheduleSlot, b: ScheduleSlot) => {
  if (isPassSlot(a) !== isPassSlot(b)) return isPassSlot(a) ? -1 : 1;
  return slotKey(a).localeCompare(slotKey(b));
};

/**
 * An old-shape schedule (`{ type: "scheduled", times }`, from builds before
 * passes) as time slots; anything else as it is. Used inside the Zod schema,
 * so field messages for a new-shape schedule keep their paths.
 */
const upgradeScheduleShape = (value: unknown): unknown => {
  if (!value || typeof value !== "object" || Array.isArray(value)) return value;
  const raw = value as Record<string, unknown>;
  if (raw.type !== "scheduled" || "slots" in raw || !("times" in raw)) return value;
  const { times, ...rest } = raw;
  return { ...rest, slots: Array.isArray(times) ? times.map((time: unknown) => ({ time })) : times };
};

const slotAmountZSchema = z
  .string()
  .trim()
  .max(MEDICATION_LIMITS.doseAmount)
  .nullish()
  .transform((v) => v || undefined);

/** One slot: a pass or a time (exactly one), and an optional amount. */
const scheduleSlotZSchema = z
  .strictObject({
    passId: z.uuid({ error: "Choose a med time" }).optional(),
    time: scheduleTimeZSchema.optional(),
    amount: slotAmountZSchema,
  })
  .superRefine((slot, ctx) => {
    if ((slot.passId === undefined) === (slot.time === undefined))
      ctx.addIssue({ code: "custom", message: "Choose a med time or a time of day" });
  })
  .transform(({ passId, time, amount }): ScheduleSlot => {
    const at = passId !== undefined ? { passId } : { time: time ?? "" };
    return amount ? { ...at, amount } : at;
  });

/** An interval schedule with no amount of its own stores none (not an empty key). */
const dropEmptyAmount = (schedule: MedicationSchedule): MedicationSchedule => {
  if (schedule.type !== "interval" || schedule.amount !== undefined) return schedule;
  const { amount: _amount, ...rest } = schedule;
  return rest;
};

/**
 * An as-needed medication's least gap between doses, in minutes: the
 * interval's limits, worded as a gap ("At least 1 hour", not "every hour").
 */
const asNeededGapZSchema = z
  .number({ error: "Enter how many hours" })
  .int({ error: "Use whole hours" })
  .min(INTERVAL_LIMITS.minMinutes, { error: "At least 1 hour" })
  .max(INTERVAL_LIMITS.maxMinutes, { error: "At most 24 hours" })
  .multipleOf(INTERVAL_LIMITS.stepMinutes, { error: "Use whole hours" });

/** As needed, with an optional maximum in 24 hours and an optional least gap (a schedule's and a pass's timing's). */
const asNeededZSchema = z.strictObject({
  type: z.literal("asNeeded"),
  maxPerDay: z
    .int({ error: "Enter a whole number" })
    .min(1, { error: "At least 1 in 24 hours" })
    .max(MEDICATION_LIMITS.maxPerDay, { error: `At most ${MEDICATION_LIMITS.maxPerDay} in 24 hours` })
    .optional(),
  minMinutes: asNeededGapZSchema.optional(),
});

/** A pass that falls every few hours: the shared interval rule. */
export type IntervalTiming = { type: "interval" } & IntervalRule;
/** A pass given as needed, with the limits an as-needed schedule has. */
export type AsNeededTiming = { type: "asNeeded"; maxPerDay?: number; minMinutes?: number };
/** When a pass falls: at its clock `time` (null), every few hours, or as needed. */
export type PassTiming = IntervalTiming | AsNeededTiming | null;

/** A pass's timing: null, the shared interval rule, or as needed with its limits. */
export const passTimingZSchema = z
  .discriminatedUnion("type", [intervalRuleZSchema.extend({ type: z.literal("interval") }), asNeededZSchema])
  .nullable() satisfies z.ZodType<PassTiming, unknown>;

/** Whether a pass's timing is every few hours (it has a first dose and an anchor). */
export const isIntervalTiming = (timing: PassTiming | undefined): timing is IntervalTiming =>
  timing?.type === "interval";

/**
 * A medication's schedule: 1–8 slots, no pass or time twice, stored in
 * `slotOrder`; every few hours (`intervalRuleZSchema`); as needed; or unknown.
 * Accepts the old `times` shape too (as time slots).
 */
export const medicationScheduleZSchema = z.preprocess(
  upgradeScheduleShape,
  z
    .discriminatedUnion("type", [
      z.strictObject({
        type: z.literal("scheduled"),
        slots: z
          .array(scheduleSlotZSchema)
          .min(1, { error: "Add at least one time" })
          .max(MEDICATION_LIMITS.scheduleTimes, {
            error: `At most ${MEDICATION_LIMITS.scheduleTimes} times a day`,
          })
          .refine((slots) => new Set(slots.map(slotKey)).size === slots.length, {
            error: "List each time once",
          })
          .transform((slots) => [...slots].sort(slotOrder)),
      }),
      intervalRuleZSchema.extend({ type: z.literal("interval"), amount: slotAmountZSchema }),
      asNeededZSchema,
      z.strictObject({ type: z.literal("unknown") }),
    ])
    .transform(dropEmptyAmount),
) as z.ZodType<MedicationSchedule, MedicationScheduleInput>;

/** A schedule as callers may write it: the slots shape, or (from older builds) `times`. */
export type MedicationScheduleInput =
  | {
      type: "scheduled";
      slots: ({ passId: string; amount?: string | null } | { time: string; amount?: string | null })[];
    }
  | { type: "scheduled"; times: string[] }
  | ({ type: "interval"; amount?: string | null } & IntervalRuleInput)
  | { type: "asNeeded"; maxPerDay?: number; minMinutes?: number }
  | { type: "unknown" };

/**
 * The one normaliser every read goes through: a `schedule` as stored (jsonb,
 * or JSON text on a device), in either shape, as a `MedicationSchedule` with
 * slots; null when it's malformed.
 */
export const normalizeSchedule = (value: unknown): MedicationSchedule | null => {
  let raw = value;
  if (typeof raw === "string") {
    try {
      raw = JSON.parse(raw) as unknown;
    } catch {
      return null;
    }
  }
  const parsed = medicationScheduleZSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
};

/** `normalizeSchedule`, by its older name. */
export const parseMedicationSchedule = normalizeSchedule;

/** The time slots' times ("08:00"), sorted: what a schedule says without knowing its passes. */
export const ownTimes = (schedule: MedicationSchedule) =>
  schedule.type === "scheduled"
    ? schedule.slots.flatMap((slot) => (isPassSlot(slot) ? [] : [slot.time])).sort()
    : [];

/** Whether a schedule has no slot at all: as needed, or unknown. A dose of one names no slot. */
export const hasNoSlot = ({ type }: Pick<MedicationSchedule, "type">) =>
  type === "asNeeded" || type === "unknown";

/** The passes a schedule's slots are in. */
export const schedulePassIds = (schedule: MedicationSchedule) =>
  schedule.type === "scheduled"
    ? schedule.slots.flatMap((slot) => (isPassSlot(slot) ? [slot.passId] : []))
    : [];

/**
 * What's given in one slot: the slot's own amount ("1000 mg" in the
 * Morning), else the medication's usual dose; null when neither is set.
 */
export const slotAmount = (
  medication: { dose: string | null },
  slot: { amount?: string | null } | null | undefined,
): string | null => slot?.amount?.trim() || medication.dose?.trim() || null;

/**
 * Every content field, as callers may write it. `strength` is input only: a
 * text set onto the ingredients (`foldStrength`), never stored.
 */
const medicationFields = {
  name: z.string().trim().min(1, { error: "Enter a name" }).max(MEDICATION_LIMITS.name),
  strength: optionalText(MEDICATION_LIMITS.strength),
  ingredients: medicationIngredientsZSchema.optional(),
  form: optionalEnum(MEDICATION_FORMS),
  dose: optionalText(MEDICATION_LIMITS.dose),
  directions: optionalText(MEDICATION_LIMITS.directions),
  reason: optionalText(MEDICATION_LIMITS.reason),
  schedule: medicationScheduleZSchema,
  status: z.enum(MEDICATION_STATUSES).default("current"),
  startedOn: optionalDate,
  stoppedOn: optionalDate,
  stopReason: optionalEnum(MEDICATION_STOP_REASONS),
  stopNote: optionalText(MEDICATION_LIMITS.stopNote),
  prescriberId: optionalId,
  pharmacyId: optionalId,
  lastFilledOn: optionalDate,
  quantity: optionalText(MEDICATION_LIMITS.quantity),
  refillsLeft: z
    .int({ error: "Enter a whole number" })
    .min(0, { error: "Refills left can't be negative" })
    .max(MEDICATION_LIMITS.refillsMax)
    .nullish()
    .transform((v) => v ?? null),
  rxNumber: optionalText(MEDICATION_LIMITS.rxNumber),
  // Optional everywhere: a name alone is a medication, and a scan sets a type only when it can tell.
  type: optionalEnum(MEDICATION_TYPES),
};

type StatusFields = {
  status: MedicationStatus;
  startedOn: string | null;
  stoppedOn: string | null;
  stopReason: MedicationStopReason | null;
  stopNote: string | null;
};

/**
 * A stopped medication (completed or discontinued) needs the date it
 * stopped, and a discontinued one needs a reason.
 */
const statusRules = (value: StatusFields, ctx: z.RefinementCtx) => {
  if (value.status === "current") return;
  // No stop date is allowed: it means nobody knows when it stopped.
  if (value.startedOn && value.stoppedOn && value.stoppedOn < value.startedOn) {
    ctx.addIssue({ code: "custom", path: ["stoppedOn"], message: "It can't stop before it started" });
  }
  if (value.status === "discontinued" && !value.stopReason) {
    ctx.addIssue({ code: "custom", path: ["stopReason"], message: "Choose why it was stopped" });
  }
};

/** A current medication has no stop date, reason or note; a completed one no reason. */
const clearStopFields = <T extends StatusFields>(value: T): T =>
  value.status === "current"
    ? { ...value, stoppedOn: null, stopReason: null, stopNote: null }
    : value.status === "completed"
      ? { ...value, stopReason: null }
      : value;

/** A strength given as a text becomes the ingredients' one line; given beside `ingredients`, those win. */
const foldStrength = <T extends { strength: string | null; ingredients?: MedicationIngredients | null }>({
  strength,
  ingredients,
  ...rest
}: T) => ({ ...rest, ingredients: ingredientsAfter(null, { strength, ingredients }) });

/**
 * A medication's content. Used on create, and on update against the merged
 * row. Which prescriber and pharmacy are allowed (a clinician or practice,
 * and a pharmacy, in the same group) needs the database: `medicationService`
 * checks it.
 */
export const medicationContentZSchema = z
  .object(medicationFields)
  .superRefine(statusRules)
  .transform((value) => foldStrength(clearStopFields(value)));
export type MedicationContent = z.output<typeof medicationContentZSchema>;
export type MedicationContentInput = z.input<typeof medicationContentZSchema>;

/** Create input. `id` may come from an offline device; `recipientId` defaults to the group's recipient. */
export const medicationCreateZSchema = z
  .object({
    id: z.uuid().optional(),
    groupId: z.uuid(),
    recipientId: z.uuid().optional(),
    ...medicationFields,
  })
  .superRefine(statusRules)
  .transform((value) => foldStrength(clearStopFields(value)));
export type MedicationCreateInput = z.input<typeof medicationCreateZSchema>;

/** Upsert input (PowerSync's upload queue): a create whose `id` is required. */
export const medicationUpsertZSchema = z
  .object({ id: z.uuid(), groupId: z.uuid(), recipientId: z.uuid().optional(), ...medicationFields })
  .superRefine(statusRules)
  .transform((value) => foldStrength(clearStopFields(value)));
export type MedicationUpsertInput = z.input<typeof medicationUpsertZSchema>;

/** Update input: any content field. The group and recipient never change. */
export const medicationUpdateZSchema = z.strictObject({
  name: medicationFields.name.optional(),
  strength: z.string().trim().max(MEDICATION_LIMITS.strength).nullish(),
  ingredients: writtenIngredientsZSchema.optional(),
  form: z.enum(MEDICATION_FORMS).nullish(),
  dose: z.string().nullish(),
  directions: z.string().nullish(),
  reason: z.string().nullish(),
  schedule: medicationScheduleZSchema.optional(),
  status: z.enum(MEDICATION_STATUSES).optional(),
  startedOn: z.string().nullish(),
  stoppedOn: z.string().nullish(),
  stopReason: z.enum(MEDICATION_STOP_REASONS).nullish(),
  stopNote: z.string().nullish(),
  prescriberId: z.uuid().nullish(),
  pharmacyId: z.uuid().nullish(),
  lastFilledOn: z.string().nullish(),
  quantity: z.string().nullish(),
  refillsLeft: z.number().nullish(),
  rxNumber: z.string().nullish(),
  type: z.enum(MEDICATION_TYPES).nullish(),
});
export type MedicationUpdateInput = z.input<typeof medicationUpdateZSchema>;

/** A stored medication's content fields, ready to merge a patch over and re-validate. */
export const medicationContentOf = (medication: MedicationContent): MedicationContent => ({
  name: medication.name,
  ingredients: medication.ingredients,
  form: medication.form,
  dose: medication.dose,
  directions: medication.directions,
  reason: medication.reason,
  schedule: medication.schedule,
  status: medication.status,
  startedOn: medication.startedOn,
  stoppedOn: medication.stoppedOn,
  stopReason: medication.stopReason,
  stopNote: medication.stopNote,
  prescriberId: medication.prescriberId,
  pharmacyId: medication.pharmacyId,
  lastFilledOn: medication.lastFilledOn,
  quantity: medication.quantity,
  refillsLeft: medication.refillsLeft,
  rxNumber: medication.rxNumber,
  type: medication.type,
});

// ---------------------------------------------------------------------------
// Prescriber and pharmacy: which provider types each may be.
// ---------------------------------------------------------------------------

export const PRESCRIBER_TYPES = ["clinician", "practice"] as const;
export const PHARMACY_TYPES = ["pharmacy"] as const;
export const isPrescriberType = (type: string) => (PRESCRIBER_TYPES as readonly string[]).includes(type);
export const isPharmacyType = (type: string) => (PHARMACY_TYPES as readonly string[]).includes(type);

/** The field issues for a refused prescriber or pharmacy, the same on the device and the server. */
export const BAD_PRESCRIBER_ISSUE = {
  path: "prescriberId",
  message: "Choose a clinician or practice in this care group",
} as const;
export const BAD_PHARMACY_ISSUE = {
  path: "pharmacyId",
  message: "Choose a pharmacy in this care group",
} as const;

// ---------------------------------------------------------------------------
// Timeline entry details for the two medication kinds (see timelineEntry.ts).
// ---------------------------------------------------------------------------

export const DOSE_STATUSES = ["given", "skipped", "refused"] as const;
export type DoseStatus = (typeof DOSE_STATUSES)[number];

/**
 * A `dose` entry: a medication was given, skipped or refused at the entry's
 * time. `scheduledFor` is the slot it answers ("08:00"), when it answers one.
 * A dose logged in a pass round also has the pass (`passId`) and the round
 * (`passLogId`, shared by every dose logged together).
 */
export const doseDetailsZSchema = z.strictObject({
  medicationId: z.uuid(),
  status: z.enum(DOSE_STATUSES),
  amount: z.string().trim().max(MEDICATION_LIMITS.doseAmount).nullish(),
  scheduledFor: scheduleTimeZSchema.nullish(),
  note: z.string().trim().max(MEDICATION_LIMITS.doseNote).nullish(),
  passId: z.uuid().nullish(),
  passLogId: z.uuid().nullish(),
});
export type DoseDetails = z.infer<typeof doseDetailsZSchema>;

/** The fields whose changes are recorded on the timeline. Reason, provider and type edits aren't; a refill is, by its own rule (`refillOf`). */
export const MEDICATION_TRACKED_FIELDS = [
  "name",
  "strength",
  "form",
  "dose",
  "directions",
  "schedule",
] as const;
export type MedicationTrackedField = (typeof MEDICATION_TRACKED_FIELDS)[number];

/** What a fill is: its day, how much, how many refills are left and its Rx number. Kept in a change entry when a save is a refill. */
export const MEDICATION_FILL_FIELDS = ["lastFilledOn", "quantity", "refillsLeft", "rxNumber"] as const;
export type MedicationFillField = (typeof MEDICATION_FILL_FIELDS)[number];

export const MEDICATION_CHANGES = ["started", "changed", "stopped", "resumed", "refilled"] as const;

/**
 * The device's move of a medication's "started" entry when its start day is
 * edited (`_metadata` on that entry's PATCH): the medication's own update
 * moves it on the server (`medicationService.update`), so the upload drops it.
 */
export const STARTED_MOVE_METADATA = "medication:startedMove";

/**
 * The upload's flag on an Undo's write of a medication's fill (`_metadata` on that PATCH): putting values back
 * is no refill, whatever they say, so neither the device nor `medicationService.update` records one for it.
 */
export const FILL_UNDO_METADATA = "medication:fillUndo";

/**
 * The upload's flag on an Undo of adding several medications at once (the
 * device's `_metadata` on each delete, and on the delete of each one's
 * "started" entry): a medication someone has changed or used since it was
 * added stays, with its entry. The device can't know: it may not have synced
 * that yet. The medication's own delete takes its entry on the server, so
 * the upload drops the entry's.
 */
export const MEDICATION_UNDO_ADD_METADATA = "medication:undoAdd";

/** The tags and conditions one save put on the medication it added: the add's own, which its Undo takes back with it. */
export type MedicationAddLinks = { tagIds: readonly string[]; conditionIds: readonly string[] };

const addLinksZSchema = z.strictObject({
  tagIds: z.array(z.uuid()).max(100),
  conditionIds: z.array(z.uuid()).max(100),
});

/** The flag on the delete of a medication whose add also put `links` on it; the bare flag when it put none. */
export const medicationUndoAddMetadata = (links?: MedicationAddLinks | null) =>
  links && links.tagIds.length + links.conditionIds.length > 0
    ? `${MEDICATION_UNDO_ADD_METADATA}:${JSON.stringify({ tagIds: links.tagIds, conditionIds: links.conditionIds })}`
    : MEDICATION_UNDO_ADD_METADATA;

/** What an undo-add flag says. `unread`: it named links that couldn't be read, so it names none (the caller logs it). */
export type UndoAdd = MedicationAddLinks & { unread: boolean };

/**
 * Reads an upload's undo-add flag: null when `metadata` isn't one, else the
 * links it names as the add's own (`medicationUndoAddMetadata`). The bare
 * flag names none, and so does one that can't be read (`unread`): a link then
 * counts as work since the add, and keeps the medication.
 */
export const undoAddOf = (metadata: string | null | undefined): UndoAdd | null => {
  const none = { tagIds: [], conditionIds: [] };
  if (metadata === MEDICATION_UNDO_ADD_METADATA) return { ...none, unread: false };
  const named = `${MEDICATION_UNDO_ADD_METADATA}:`;
  if (!metadata?.startsWith(named)) return null;
  let said: unknown = null;
  try {
    said = JSON.parse(metadata.slice(named.length));
  } catch {
    // Not JSON: unread, as a wrong shape is.
  }
  const parsed = addLinksZSchema.safeParse(said);
  return parsed.success ? { ...parsed.data, unread: false } : { ...none, unread: true };
};
export type MedicationChangeType = (typeof MEDICATION_CHANGES)[number];

export const MEDICATION_STOP_STATUSES = [
  "completed",
  "discontinued",
] as const satisfies readonly MedicationStatus[];

/**
 * Tracked fields at one moment: all of them for `started`, only the changed ones otherwise. Of a refill, the
 * fill's four facts too, all four on both sides.
 */
const medicationSummaryZSchema = z.strictObject({
  lastFilledOn: z.string().nullable().optional(),
  quantity: z.string().nullable().optional(),
  refillsLeft: z.number().nullable().optional(),
  rxNumber: z.string().nullable().optional(),
  name: z.string().optional(),
  strength: z.string().nullable().optional(),
  form: z.enum(MEDICATION_FORMS).nullable().optional(),
  dose: z.string().nullable().optional(),
  directions: z.string().nullable().optional(),
  schedule: medicationScheduleZSchema.optional(),
});
export type MedicationSummary = z.infer<typeof medicationSummaryZSchema>;

/**
 * A `medicationChange` entry: written with the medication, never by hand.
 * - `started`: `after` has the tracked fields that are set.
 * - `changed`: `fields`, with `before` and `after` for just those.
 * - `stopped`: `stopStatus` (completed or discontinued), `stopReason`, `stopNote`, and `stoppedOn`, the day it
 *   was stopped as of (none: unknown, or an entry from before it was kept), which a restart clears from the row.
 * - `resumed`: back to current.
 * - `refilled`: a new fill and nothing else; `before` and `after` hold the fill's four facts.
 * A stop or restart saved together with field edits carries `fields`,
 * `before` and `after` too, and any of them saved with a refill carries the
 * fill in `before` and `after` (`refillOf`).
 */
export const medicationChangeDetailsZSchema = z.strictObject({
  medicationId: z.uuid(),
  change: z.enum(MEDICATION_CHANGES),
  fields: z.array(z.enum(MEDICATION_TRACKED_FIELDS)).min(1).optional(),
  before: medicationSummaryZSchema.optional(),
  after: medicationSummaryZSchema.optional(),
  stopStatus: z.enum(MEDICATION_STOP_STATUSES).optional(),
  stopReason: z.enum(MEDICATION_STOP_REASONS).nullish(),
  stopNote: z.string().nullish(),
  stoppedOn: z.iso.date().nullish(),
});
export type MedicationChangeDetails = z.infer<typeof medicationChangeDetailsZSchema>;

/**
 * A `medicationChange` entry for a pass whose time moved ("Morning moved
 * 08:00 → 08:30") or whose timing changed (then with both timings, null for a
 * clock time): written with the pass (see medicationPass.ts), naming the
 * medications that moved with it. It has no one medication.
 */
export const passMovedDetailsZSchema = z.strictObject({
  change: z.literal("passMoved"),
  passId: z.uuid(),
  passName: z.string(),
  beforeTime: scheduleTimeZSchema,
  afterTime: scheduleTimeZSchema,
  beforeTiming: passTimingZSchema.optional(),
  afterTiming: passTimingZSchema.optional(),
  medicationIds: z.array(z.uuid()),
});
export type PassMovedDetails = z.infer<typeof passMovedDetailsZSchema>;

/** What a `medicationChange` entry's details may be: one medication's change, or a pass's move. */
export const medicationChangeEntryDetailsZSchema = z.union([
  medicationChangeDetailsZSchema,
  passMovedDetailsZSchema,
]);
export type MedicationChangeEntryDetails = z.infer<typeof medicationChangeEntryDetailsZSchema>;

type ChangeSource = Pick<
  MedicationContent,
  | Exclude<MedicationTrackedField, "strength">
  | MedicationFillField
  | "ingredients"
  | "status"
  | "stoppedOn"
  | "stopReason"
  | "stopNote"
>;

/** A fill's four facts. */
export type MedicationFill = Pick<MedicationContent, MedicationFillField>;

/**
 * Whether two schedules are the same: the same slots (in any order), with the
 * same amounts; the same interval, anchor, first dose and amount; as
 * needed with the same maximum and gap; or both unknown.
 */
export const sameSchedule = (a: MedicationSchedule, b: MedicationSchedule) => {
  if (a.type === "interval") {
    return (
      b.type === "interval" &&
      a.everyMinutes === b.everyMinutes &&
      a.from === b.from &&
      Date.parse(a.startsAt) === Date.parse(b.startsAt) &&
      (a.amount ?? null) === (b.amount ?? null)
    );
  }
  if (a.type === "scheduled") {
    if (b.type !== "scheduled" || a.slots.length !== b.slots.length) return false;
    const amounts = new Map(b.slots.map((slot) => [slotKey(slot), slot.amount ?? null]));
    return a.slots.every((slot) => {
      const key = slotKey(slot);
      return amounts.has(key) && amounts.get(key) === (slot.amount ?? null);
    });
  }
  if (a.type === "unknown") return b.type === "unknown";
  return (
    b.type === "asNeeded" &&
    (a.maxPerDay ?? null) === (b.maxPerDay ?? null) &&
    (a.minMinutes ?? null) === (b.minMinutes ?? null)
  );
};

/** A tracked field as history keeps it: the strength is the whole text the ingredients make. */
const trackedValue = (source: ChangeSource, field: MedicationTrackedField) =>
  field === "strength" ? medicationStrength(source, { full: true }) : (source[field] ?? null);

/**
 * Whether a save changed what is in it with no word of that in the strength's
 * text: what amounts with no strengths are for, or a line its name says too.
 */
const changedUnsaid = (a: ChangeSource, b: ChangeSource) =>
  trackedValue(a, "strength") === trackedValue(b, "strength") &&
  !isSameIngredients(a.ingredients, b.ingredients);

/** Whether a save left a field as it was: the strength by what is in it, whose text also turns with the lines' order and the name. */

const sameField = (field: MedicationTrackedField, a: ChangeSource, b: ChangeSource) =>
  field === "schedule"
    ? sameSchedule(a.schedule, b.schedule)
    : field === "strength"
      ? isSameIngredients(a.ingredients, b.ingredients)
      : trackedValue(a, field) === trackedValue(b, field);

const summaryOf = (source: ChangeSource, fields: readonly MedicationTrackedField[]): MedicationSummary =>
  Object.fromEntries(fields.map((field) => [field, trackedValue(source, field)]));

const fillOf = (source: Partial<MedicationFill>): MedicationFill => ({
  lastFilledOn: source.lastFilledOn ?? null,
  quantity: source.quantity ?? null,
  refillsLeft: source.refillsLeft ?? null,
  rxNumber: source.rxNumber ?? null,
});

const sameFill = (a: MedicationFill, b: MedicationFill) =>
  MEDICATION_FILL_FIELDS.every((field) => a[field] === b[field]);

/** An Rx number as it is compared: spacing and case aside. */
const rxKey = (rx: string | null) => rx?.replace(/\s+/g, "").toLowerCase() || null;

/** Whether the fill's day moved to a later one, or was set for the first time: the refill's own day. */
const laterDay = (before: MedicationFill, after: MedicationFill) =>
  !!after.lastFilledOn && (!before.lastFilledOn || after.lastFilledOn > before.lastFilledOn);

/**
 * Whether a save is a refill: the last filled day moved later or was first
 * set; or, with no later day, the Rx number changed from one to another or
 * the refills left went down (both sides having one). A quantity alone, a day
 * set back or cleared and a first Rx number aren't.
 */
const isRefill = (before: MedicationFill, after: MedicationFill) => {
  if (laterDay(before, after)) return true;
  const [was, now] = [rxKey(before.rxNumber), rxKey(after.rxNumber)];
  if (was && now && was !== now) return true;
  return before.refillsLeft !== null && after.refillsLeft !== null && after.refillsLeft < before.refillsLeft;
};

/**
 * The refill a change entry holds: the fill before and after, and the
 * refill's day, null where it isn't known (the day stored is then the fill
 * before's, never this one's). Null for an entry with no refill. The one way
 * any reader asks.
 */
export const refillOf = (
  details: Pick<MedicationChangeDetails, "before" | "after">,
): { before: MedicationFill; after: MedicationFill; day: string | null } | null => {
  if (!details.after || !("lastFilledOn" in details.after)) return null;
  const [before, after] = [fillOf(details.before ?? {}), fillOf(details.after)];
  return { before, after, day: laterDay(before, after) ? after.lastFilledOn : null };
};

/**
 * Whether a save takes the last refill back. `last` is the medication's
 * newest live change entry with a fill. True when the save changes any of the
 * four facts, all four are now as that entry's `before` has them, and were as
 * its `after` has them. Pure, and the one rule for the device and the server:
 * such a save records no fill (without it, a changed Rx number taken back
 * would read as one more refill).
 */
export const takesRefillBack = (
  last: Pick<MedicationChangeDetails, "before" | "after"> | null | undefined,
  before: MedicationFill,
  after: MedicationFill,
) => {
  const refill = last ? refillOf(last) : null;
  if (!refill) return false;
  const [was, now] = [fillOf(before), fillOf(after)];
  return !sameFill(was, now) && sameFill(now, refill.before) && sameFill(was, refill.after);
};

/**
 * What a save did to a medication, as a `medicationChange` entry's details
 * (without the medication's id), or null when nothing the timeline records
 * changed. `before` is null for a new medication. A refill (`isRefill`) puts
 * the fill's four facts in `before` and `after`, beside whatever else the
 * save did; alone, it is `refilled`. `takesBack`: the save takes the last
 * refill back (`takesRefillBack`), so it records no fill.
 *
 * Pure, and shared: the service and the device both write the entry from it,
 * in the same transaction as the medication.
 */
export const medicationChange = (
  before: ChangeSource | null,
  after: ChangeSource,
  takesBack = false,
): Omit<MedicationChangeDetails, "medicationId"> | null => {
  if (!before) {
    const set = MEDICATION_TRACKED_FIELDS.filter((field) => trackedValue(after, field) != null);
    return { change: "started", after: summaryOf(after, set) };
  }

  const fields = MEDICATION_TRACKED_FIELDS.filter((field) => !sameField(field, before, after));
  const refill = !takesBack && isRefill(fillOf(before), fillOf(after));
  // Then every line is said, or the entry would read the same before and after.
  const unsaid = changedUnsaid(before, after);
  const strengthOf = ({ ingredients }: ChangeSource) =>
    unsaid ? { strength: ingredientsSaid(ingredients) } : {};
  const edits = {
    ...(fields.length ? { fields } : {}),
    ...(fields.length || refill
      ? {
          before: { ...summaryOf(before, fields), ...strengthOf(before), ...(refill ? fillOf(before) : {}) },
          after: { ...summaryOf(after, fields), ...strengthOf(after), ...(refill ? fillOf(after) : {}) },
        }
      : {}),
  };

  if (before.status !== after.status) {
    if (after.status === "current") return { change: "resumed", ...edits };
    return {
      change: "stopped",
      stopStatus: after.status,
      stopReason: after.stopReason ?? null,
      stopNote: after.stopNote ?? null,
      stoppedOn: after.stoppedOn ?? null,
      ...edits,
    };
  }
  if (fields.length) return { change: "changed", ...edits };
  return refill ? { change: "refilled", ...edits } : null;
};

/** The namespace for change entry ids (a fixed, random UUID; never change it). */
export const MEDICATION_CHANGE_NAMESPACE = "3b8a6d14-52c7-4e0b-9f61-a4d07c2e5b93";

/**
 * A timestamp as the change id and the entry use it: ISO 8601 in UTC at
 * millisecond precision. Accepts a device's text ("2026-11-17T21:45:25.229000Z",
 * or with a space) as well as ISO; null when it isn't a time.
 */
export const toChangeTime = (value: string | Date): string | null => {
  const text = value instanceof Date ? value.toISOString() : value.trim().replace(" ", "T");
  const m = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})(?:\.(\d+))?(Z|[+-]\d{2}(?::?\d{2})?)?$/.exec(text);
  if (!m) return null;
  const ms = (m[2] ?? "").padEnd(3, "0").slice(0, 3);
  // Postgres writes a whole-hour offset as "+00".
  const offset = /^[+-]\d{2}$/.test(m[3] ?? "") ? `${m[3]}:00` : (m[3] ?? "Z");
  const date = new Date(`${m[1]}.${ms}${offset}`);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
};

/**
 * A change's two times, from the device's `changedAt` (B-295):
 * - `key`: the device's time, unchanged (`toChangeTime`), for the entry's
 *   derived id, so a replay and the device's own copy land on one row;
 * - `date`: the earlier of that and `now`, for the entry's `occurredAt`, so a
 *   clock running ahead never puts it in the future.
 * With no `changedAt`, or one that isn't a time, both are now.
 */
export type ChangeTimes = { key: string; date: string };

export const changeTimes = (changedAt?: string | Date | null, now: Date = new Date()): ChangeTimes => {
  const nowTime = now.toISOString();
  const key = changedAt ? toChangeTime(changedAt) : null;
  if (!key) return { key: nowTime, date: nowTime };
  return { key, date: key > nowTime ? nowTime : key };
};

/**
 * A change entry's id: the version 5 UUID of the medication's id and the
 * time of the change (the medication's `updated_at` as the writer set it).
 * The device and the server derive the same id for the same save, so the
 * entry a device wrote and the one the service writes on upload are one row,
 * and a replayed upload changes nothing.
 */
export const medicationChangeId = (medicationId: string, changedAt: string | Date) => {
  const time = toChangeTime(changedAt);
  if (!time) throw new Error(`Not a time: ${String(changedAt)}`);
  return uuidV5(`${medicationId.toLowerCase()}:${time}`, MEDICATION_CHANGE_NAMESPACE);
};
