import type { NoteMention } from "../../../domain/live-notes/noteYjs";
import type { NutritionDetails } from "../timeline/nutrition";

import { z } from "zod";
import {
  recipientConditionContentZSchema,
  recipientConditionUpdateZSchema,
} from "../profiles/recipientCondition";
import { doseDetailsZSchema, scheduleTimeZSchema } from "../medications/medication";
import { parseRule } from "../../../domain/appointments/repeatRule";
import { REPEAT_NEEDS_DAY_ISSUE, TODO_LIMITS, TIME_NEEDS_DAY_ISSUE } from "../todos/todo";
import { symptomDetailsZSchema, TIMELINE_LIMITS } from "../timeline/timelineEntry";
import { timeZoneZSchema } from "../core/timeZone";
import { labResultsDetailsZSchema } from "../timeline/labValues";
import { vitalDetailsZSchema } from "../timeline/vitals";
import { drinkDetailsZSchema, foodDetailsZSchema, knownNutrients } from "../timeline/nutrition";

// Assistant actions: what quick entry (and later a user's own AI, through
// `connectors`) asks Caretook to do, one small validated shape per thing.
// Client-safe and pure. Each schema is built from the content schemas the
// forms and the server already use, so an action that passes here makes an
// entry those rules accept (apart from the time, which is checked against
// "now" where it's carried out). Actions carry no ids of their own and
// nothing device-only: whoever carries them out makes the rows.

const occurredAt = z.iso.datetime({ offset: true });
const optionalText = (max: number) => z.string().trim().max(max).nullish();

/** One sitting's readings, as the vitals form makes one entry: at most one of each type. */
export const logVitalActionZSchema = z
  .strictObject({
    type: z.literal("logVital"),
    readings: vitalDetailsZSchema.shape.readings,
    note: optionalText(TIMELINE_LIMITS.body),
    occurredAt,
  })
  .refine((a) => new Set(a.readings.map((r) => r.type)).size === a.readings.length, {
    path: ["readings"],
    message: "Each vital can appear once per entry",
  });

/** Something the recipient feels or reports, with an optional 0–10 severity and a note. */
export const logSymptomActionZSchema = z.strictObject({
  type: z.literal("logSymptom"),
  name: symptomDetailsZSchema.shape.name,
  severity: symptomDetailsZSchema.shape.severity,
  note: optionalText(TIMELINE_LIMITS.body),
  occurredAt,
});

/**
 * One food or one drink (a nutrition entry): a food's portion and optional
 * energy (kcal), or a drink's volume (mL), with what it was as an optional
 * title ("lunch", "water") and an optional note.
 */
const nutritionAction = {
  type: z.literal("logNutrition"),
  title: optionalText(TIMELINE_LIMITS.title),
  note: optionalText(TIMELINE_LIMITS.body),
  occurredAt,
};
export const logNutritionActionZSchema = z.discriminatedUnion("item", [
  z.strictObject({ ...nutritionAction, ...foodDetailsZSchema.shape }),
  z.strictObject({ ...nutritionAction, ...drinkDetailsZSchema.shape }),
]);

/** The entry's details for one food or drink. What isn't known has no key, but for a food's `energy`: null. */
export const nutritionDetailsOf = (action: z.infer<typeof logNutritionActionZSchema>): NutritionDetails => {
  const nutrients = knownNutrients(action.nutrients);
  const others = {
    ...(nutrients && { nutrients }),
    ...(action.serving !== undefined && { serving: action.serving }),
    ...(action.servings !== undefined && { servings: action.servings }),
  };
  return action.item === "food"
    ? { item: action.item, portion: action.portion, energy: action.energy ?? null, ...others }
    : {
        item: action.item,
        volume: action.volume,
        ...(action.energy != null && { energy: action.energy }),
        ...others,
      };
};

/** One medication given, skipped or refused. */
export const logDoseActionZSchema = z.strictObject({
  type: z.literal("logDose"),
  medicationId: doseDetailsZSchema.shape.medicationId,
  status: doseDetailsZSchema.shape.status,
  amount: doseDetailsZSchema.shape.amount,
  note: doseDetailsZSchema.shape.note,
  occurredAt,
});

/**
 * A pass's Given all: every medication in the pass still open on its day,
 * given at `occurredAt`, as one round (what the medication strip's Given all
 * writes). Whoever carries it out works out which medications those are.
 */
export const givePassActionZSchema = z.strictObject({
  type: z.literal("givePass"),
  passId: z.uuid(),
  occurredAt,
});

/**
 * A note: a title, a text or both. Its text becomes the note's live document
 * (`actionDocument`); each of its providers is mentioned in the text (where
 * it says "@<their name>", else at the end) and linked to the note, as a
 * mention typed in the editor would be. With a title alone they are only linked.
 */
export const addNoteActionZSchema = z
  .strictObject({
    type: z.literal("addNote"),
    title: optionalText(TIMELINE_LIMITS.title),
    text: z.string().trim().max(TIMELINE_LIMITS.body),
    occurredAt,
    providerIds: z.array(z.uuid()).max(20).default([]),
  })
  .refine((a) => !!a.title || !!a.text, { path: ["text"], message: "Give a title or a text" });

/**
 * An event: something that happened, or (in the future) an appointment, with
 * its providers and optionally a text (its live document). An all-day event
 * starts at the start of its day in `timeZone`, as the content rules require.
 */
export const addEventActionZSchema = z.strictObject({
  type: z.literal("addEvent"),
  title: z.string().trim().min(1).max(TIMELINE_LIMITS.title),
  text: optionalText(TIMELINE_LIMITS.body),
  occurredAt,
  endsAt: occurredAt.nullish(),
  allDay: z.boolean().optional(),
  place: optionalText(TIMELINE_LIMITS.place),
  providerIds: z.array(z.uuid()).max(20).default([]),
  timeZone: timeZoneZSchema,
});

/**
 * A todo: a title, at most one member to do it, and an optional due day
 * with an optional time (wall-clock in the recipient's zone), plus optional
 * links, and optionally a repeat (RRULE text, as todos store it; it needs a
 * due day to start from). Not a timeline entry, so it has no `occurredAt`.
 * Whoever carries it out checks the assignee is a member and the links are
 * live in the group.
 */
export const addTodoActionZSchema = z
  .strictObject({
    type: z.literal("addTodo"),
    title: z.string().trim().min(1).max(TODO_LIMITS.title),
    assigneeId: z.uuid().nullish(),
    dueOn: z.iso.date().nullish(),
    dueTime: scheduleTimeZSchema.nullish(),
    providerId: z.uuid().nullish(),
    medicationId: z.uuid().nullish(),
    eventId: z.uuid().nullish(),
    repeatRule: z
      .string()
      .trim()
      .min(1)
      .nullish()
      .superRefine((rule, ctx) => {
        const parsed = rule ? parseRule(rule) : null;
        if (parsed && !parsed.ok) ctx.addIssue({ code: "custom", message: parsed.problem });
      }),
  })
  .refine((a) => !a.dueTime || !!a.dueOn, {
    path: [TIME_NEEDS_DAY_ISSUE.path],
    message: TIME_NEEDS_DAY_ISSUE.message,
  })
  .refine((a) => !a.repeatRule || !!a.dueOn, {
    path: [REPEAT_NEEDS_DAY_ISSUE.path],
    message: REPEAT_NEEDS_DAY_ISSUE.message,
  });

/**
 * Lab results that have come back: the report's values (the entry's details),
 * a text or both, with an optional title. Written like a note: the text is
 * their live document, which mentions each provider (with none it's empty, and
 * the providers are only linked). All day, they start at
 * the start of their day in the recipient's zone.
 */
export const addLabResultsActionZSchema = z
  .strictObject({
    type: z.literal("addLabResults"),
    title: optionalText(TIMELINE_LIMITS.title),
    text: optionalText(TIMELINE_LIMITS.body),
    results: labResultsDetailsZSchema.shape.results.nullish(),
    occurredAt,
    allDay: z.boolean().optional(),
    providerIds: z.array(z.uuid()).max(20).default([]),
  })
  .refine((a) => !!a.text || !!a.results, { path: ["text"], message: "Give results, a text or both" });
export type AddLabResultsAction = z.output<typeof addLabResultsActionZSchema>;

/** Every action. */
export const assistantActionZSchema = z.discriminatedUnion("type", [
  logVitalActionZSchema,
  logSymptomActionZSchema,
  logNutritionActionZSchema,
  logDoseActionZSchema,
  addNoteActionZSchema,
  addEventActionZSchema,
  givePassActionZSchema,
  addTodoActionZSchema,
  addLabResultsActionZSchema,
]);
export type AssistantAction = z.output<typeof assistantActionZSchema>;
export type AssistantActionInput = z.input<typeof assistantActionZSchema>;
export type AssistantActionType = AssistantAction["type"];
export type ActionOf<T extends AssistantActionType> = Extract<AssistantAction, { type: T }>;

/**
 * What a note's, event's or lab results' live document starts with: its text,
 * and the providers mentioned in it (`mentions`: all of the action's). With no
 * text it's empty and mentions none, since a mention would give it text. An
 * event mentions only those its text names as "@<label>"; a note and lab
 * results, all of them.
 */
export const actionDocument = (
  action: ActionOf<"addNote" | "addEvent" | "addLabResults">,
  mentions: readonly NoteMention[],
): { text: string | null; mentions: NoteMention[] } => {
  const text = action.text?.trim();
  if (!text) return { text: null, mentions: [] };
  return {
    text,
    mentions:
      action.type === "addEvent" ? mentions.filter((m) => text.includes(`@${m.label}`)) : [...mentions],
  };
};

/** The kind each action writes: a timeline kind, or `todo` (not an entry). */
export const ACTION_KINDS = {
  logVital: "vital",
  logSymptom: "symptom",
  logNutrition: "nutrition",
  logDose: "dose",
  addNote: "note",
  addEvent: "event",
  givePass: "dose",
  addTodo: "todo",
  addLabResults: "labResults",
} as const satisfies Record<AssistantActionType, string>;
export type ActionKind = (typeof ACTION_KINDS)[AssistantActionType];

// ---------------------------------------------------------------------------
// Edits: a connected assistant adding to, or retitling or
// moving, a note or event that already exists. Carried out only on the
// server (`assistantActionService.run`), so they aren't quick entry's
// actions (`assistantActionZSchema`). Each names its entry; whoever carries
// it out checks the entry is a live note or event in the group.
// ---------------------------------------------------------------------------

/** How much one append may add. */
export const ENTRY_APPEND_LIMITS = { lines: 50, characters: 5_000 } as const;

/** One line an append adds: a paragraph (the default) or a bullet (runs of them make one list). */
export const appendLineZSchema = z.strictObject({
  text: z.string().trim().min(1).max(ENTRY_APPEND_LIMITS.characters),
  style: z.enum(["paragraph", "bullet"]).optional(),
});

/** Lines added at the end of a note's or event's live document, leaving what's there alone. */
export const appendToEntryActionZSchema = z
  .strictObject({
    type: z.literal("appendToEntry"),
    entryId: z.uuid(),
    lines: z.array(appendLineZSchema).min(1).max(ENTRY_APPEND_LIMITS.lines),
  })
  .refine((a) => a.lines.reduce((sum, line) => sum + line.text.length, 0) <= ENTRY_APPEND_LIMITS.characters, {
    path: ["lines"],
    message: `At most ${ENTRY_APPEND_LIMITS.characters.toLocaleString("en-US")} characters at a time`,
  });

/**
 * A note's, event's or lab results' new title or time, or a lab results
 * entry's first values (at least one of the three). Whoever carries it out
 * checks the entry takes values and has none yet.
 */
export const updateEntryActionZSchema = z
  .strictObject({
    type: z.literal("updateEntry"),
    entryId: z.uuid(),
    title: z.string().trim().min(1).max(TIMELINE_LIMITS.title).optional(),
    occurredAt: occurredAt.optional(),
    results: labResultsDetailsZSchema.shape.results.optional(),
  })
  .refine((a) => a.title !== undefined || a.occurredAt !== undefined || a.results !== undefined, {
    message: "Give a new title, a new time or results",
  });

/** Every edit. */
export const entryEditActionZSchema = z.discriminatedUnion("type", [
  appendToEntryActionZSchema,
  updateEntryActionZSchema,
]);
export type EntryEditAction = z.output<typeof entryEditActionZSchema>;

// ---------------------------------------------------------------------------
// Conditions: adding, updating and resolving one of the care
// recipient's conditions, through `recipientConditionService` (its rules and
// change entries apply). Server only, like the edits. Who manages a
// condition (provider links) isn't an assistant's to change.
// ---------------------------------------------------------------------------

const conditionContent = recipientConditionContentZSchema.shape;

/** A new condition: a name, active unless resolved, optionally since when, a resolved one's end, a note and who diagnosed it. */
export const addConditionActionZSchema = z.strictObject({
  type: z.literal("addCondition"),
  name: conditionContent.name,
  status: conditionContent.status,
  sinceYear: conditionContent.sinceYear,
  sinceMonth: conditionContent.sinceMonth,
  endYear: conditionContent.endYear,
  endMonth: conditionContent.endMonth,
  note: conditionContent.note,
  diagnosedById: conditionContent.diagnosedById,
});

/** A condition's new name, status, since, end, note or diagnosing provider (at least one; null clears an optional one). */
export const updateConditionActionZSchema = z
  .strictObject({
    type: z.literal("updateCondition"),
    conditionId: z.uuid(),
    ...recipientConditionUpdateZSchema.shape,
  })
  .refine(
    (a) => Object.entries(a).some(([key, v]) => key !== "type" && key !== "conditionId" && v !== undefined),
    {
      message: "Give at least one thing to change",
    },
  );

/** A condition no longer active: it moves to Past, optionally with when it ended (none keeps an end it has). */
export const resolveConditionActionZSchema = z.strictObject({
  type: z.literal("resolveCondition"),
  conditionId: z.uuid(),
  endYear: conditionContent.endYear,
  endMonth: conditionContent.endMonth,
});

/** Every condition action. */
export const conditionActionZSchema = z.discriminatedUnion("type", [
  addConditionActionZSchema,
  updateConditionActionZSchema,
  resolveConditionActionZSchema,
]);
export type ConditionAction = z.output<typeof conditionActionZSchema>;
