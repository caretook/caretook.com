import type { MedicationUpdateInput } from "@caretook/data";

import {
  changeText,
  isError,
  MEDICATION_FORMS,
  MEDICATION_LIMITS,
  MEDICATION_STATUSES,
  MEDICATION_STOP_REASONS,
  medicationChange,
  medicationContentOf,
  medicationContentZSchema,
  medicationPassService,
  medicationService,
  hasNamedLines,
  medicationStrength,
  medicationTitle,
  newError,
  normalizeSchedule,
  scheduleText,
  stoppedText,
  strengthKey,
} from "@caretook/data";
import { MEDICATION_TYPES } from "@caretook/data/domain";
import { z } from "zod";
import { linkTo, medicationPath } from "../links";
import { defineTool, OVERWRITE_ANNOTATIONS } from "../registry";
import { amountsPerInput, ingredientsInput, toStoredIngredients } from "./ingredientsInput";
import { scheduleInput, toStoredSchedule, UNKNOWN_SCHEDULE_TEXT } from "./scheduleInput";
import { asMember } from "./shared";

// update_medication: a member's assistant edits a medication's details or
// stops and restarts it through the edit sheet's service
// (`medicationService.update` as the member, with the client's name as `via`
// on the change entry it writes). The service's rules decide: a completed or
// discontinued one may have no stop day (it's unknown), a discontinued one
// needs a reason, and back to current clears the stop fields. A new schedule comes in
// add_medication's shape (`toStoredSchedule`) and goes to the service beside
// the other fields, which checks the Med times and logs the change. No
// refills, quantity or Rx number: those stay the sheet's. Its ingredients are
// one value, replaced whole (`toStoredIngredients`).

const text = (max: number, what: string) =>
  z.string().trim().max(max).nullable().optional().describe(`${what} null clears it.`);

const day = (what: string) =>
  z.iso.date().nullable().optional().describe(`${what}, "YYYY-MM-DD"; null clears it.`);

const input = z.object({
  medicationId: z.uuid().describe("The medication's id, from list_medications."),
  name: z
    .string()
    .trim()
    .min(1)
    .max(MEDICATION_LIMITS.name)
    .optional()
    .describe("A new name, as on the label."),
  strength: text(MEDICATION_LIMITS.strength, 'The strength: "10 mg".'),
  ingredients: ingredientsInput
    .nullable()
    .optional()
    .describe(
      "What is in it, every line, each with its name and strength: the list replaces the one there, so read list_medications first and send all of it, changed where it should be. Never guess a strength. null clears it. Give either this or strength, never both.",
    ),
  amountsPer: amountsPerInput
    .nullable()
    .optional()
    .describe(
      'What the amounts are for: "15 mL", "2 gummies". Alone it keeps the ingredients or strength as they are. null clears it.',
    ),
  form: z.enum(MEDICATION_FORMS).nullable().optional().describe("Its form; null clears it."),
  dose: text(MEDICATION_LIMITS.dose, 'The usual dose each time: "2 tablets".'),
  directions: text(MEDICATION_LIMITS.directions, 'How to take it: "With food".'),
  reason: text(MEDICATION_LIMITS.reason, 'What it\'s for: "Blood pressure".'),
  type: z
    .enum(MEDICATION_TYPES)
    .nullable()
    .optional()
    .describe("prescription, otc (over the counter), supplement or other; null clears it."),
  startedOn: day("The day it was started"),
  prescriberId: z
    .uuid()
    .nullable()
    .optional()
    .describe("Who prescribed it: a clinician's or practice's id from list_providers; null clears it."),
  pharmacyId: z
    .uuid()
    .nullable()
    .optional()
    .describe("Where it's filled: a pharmacy's id from list_providers; null clears it."),
  status: z
    .enum(MEDICATION_STATUSES)
    .optional()
    .describe(
      "current (being taken; a stopped one restarts, its stop day, reason and note cleared), completed (finished as planned) or discontinued (stopped early: needs stopReason).",
    ),
  stoppedOn: z.iso
    .date()
    .nullable()
    .optional()
    .describe(
      'The day it stopped, "YYYY-MM-DD"; null clears it. Leave it out when nobody knows the day, never guess: it stays unknown.',
    ),
  stopReason: z
    .enum(MEDICATION_STOP_REASONS)
    .nullable()
    .optional()
    .describe(
      "Why a discontinued one stopped: sideEffects, ineffective, prescriberStopped (the prescriber stopped it) or other.",
    ),
  stopNote: text(MEDICATION_LIMITS.stopNote, 'A few words on why it stopped: "Dizzy in the mornings".'),
  schedule: scheduleInput
    .optional()
    .describe(
      `A new schedule, from now on; what you leave out stays. { "type": "unknown" } is one too: ${UNKNOWN_SCHEDULE_TEXT}`,
    ),
});

type Args = z.output<typeof input>;

/** The fields an edit may change, as the tool names them. */
const FIELDS = [
  "name",
  "strength",
  "form",
  "dose",
  "directions",
  "reason",
  "type",
  "startedOn",
  "prescriberId",
  "pharmacyId",
  "status",
  "stoppedOn",
  "stopReason",
  "stopNote",
] as const satisfies readonly (keyof Args & keyof MedicationUpdateInput)[];

/** How each field the change entry leaves out reads in "Also changed". */
const OTHER_FIELD_WORDS = {
  reason: "what it's for",
  type: "type",
  startedOn: "start day",
  prescriberId: "prescriber",
  pharmacyId: "pharmacy",
  stoppedOn: "stop day",
  stopReason: "stop reason",
  stopNote: "stop note",
} satisfies Partial<Record<(typeof FIELDS)[number], string>>;
const OTHER_FIELDS = FIELDS.filter(
  (field) => field in OTHER_FIELD_WORDS,
) as (keyof typeof OTHER_FIELD_WORDS)[];

const STRENGTH_KEPT =
  "The strength was not changed: this medication lists its ingredients, each with its own strength. To change them, send ingredients with every line.";

export const updateMedication = defineTool({
  name: "update_medication",
  title: "Change or stop a medication",
  description: `Change a medication's details (name, strength, ingredients, what their amounts are for, form, dose, directions, what it's for, type, start day, prescriber, pharmacy) or its status: stop it (completed or discontinued, with the day it stopped when known and, for discontinued, why) or restart it (current). Use a medication's id from list_medications (includePast for stopped ones). What you leave out stays; null clears an optional one; give at least one change. ingredients replaces the whole list: read list_medications first and send every line. prescriberId and pharmacyId are ids from list_providers. A new schedule (schedule: as needed, scheduled by med time or clock time, every few hours or unknown, as add_medication takes it) may change here, from now on. A schedule is ${UNKNOWN_SCHEDULE_TEXT} Refills and Rx number change only in the app. Ask the member before calling.`,
  scope: "readWrite",
  input,
  annotations: OVERWRITE_ANNOTATIONS,
  handler: async (args, ctx) => {
    const patch: MedicationUpdateInput = {};
    for (const field of FIELDS) if (args[field] !== undefined) Object.assign(patch, { [field]: args[field] });
    // Med times by name need the group's list; only a schedule asks for it.
    const passes =
      args.schedule !== undefined
        ? await medicationPassService.list(asMember(ctx), { groupId: ctx.groupId })
        : null;
    if (isError(passes)) return passes;
    if (args.schedule !== undefined && passes) {
      const schedule = toStoredSchedule(ctx, args.schedule, passes.data);
      if (isError(schedule)) return schedule;
      patch.schedule = schedule;
    }
    if (Object.keys(patch).length === 0 && args.ingredients === undefined && args.amountsPer === undefined)
      return newError({
        code: "connectorTool:invalid",
        meta: { issues: [{ path: "medicationId", message: "Give at least one change" }] },
      });

    // Another group's medication, even one the member sees there, is not this grant's.
    const existing = await medicationService.getById(asMember(ctx), args.medicationId);
    if (isError(existing)) return existing;
    if (!existing || existing.groupId !== ctx.groupId)
      return newError({ code: "medicationService:notFound" });

    // The whole value, so the save takes the lines as they are given.
    const ingredients = toStoredIngredients(args, existing.ingredients);
    if (isError(ingredients)) return ingredients;
    if (ingredients !== undefined) {
      patch.ingredients = ingredients;
      delete patch.strength;
    }

    const stored = medicationContentZSchema.safeParse(medicationContentOf(existing));
    const before = stored.success ? stored.data : medicationContentOf(existing);

    const updated = await medicationService.update(asMember(ctx), existing.id, patch, {
      via: ctx.clientName,
    });
    if (isError(updated)) return updated;
    if (!updated) return newError({ code: "medicationService:notFound" });

    const change = medicationChange(before, updated);
    const logged = change ? changeText({ medicationId: updated.id, ...change }) : null;
    const tracked = new Set<string>(change && "fields" in change ? (change.fields ?? []) : []);
    const stopFieldsInChange = change?.change === "stopped" || change?.change === "resumed";
    const others = OTHER_FIELDS.filter(
      (field) =>
        !tracked.has(field) &&
        !(stopFieldsInChange && field.startsWith("stop")) &&
        (before[field] ?? null) !== (updated[field] ?? null),
    ).map((field) => OTHER_FIELD_WORDS[field]);
    const stopped = stoppedText(updated);
    // One strength can't say which ingredient it is for, so the save left them as they are.
    const strengthKept =
      args.strength !== undefined &&
      args.ingredients === undefined &&
      hasNamedLines(updated.ingredients) &&
      strengthKey(args.strength) !== strengthKey(medicationStrength(updated, { full: true }));
    const changed = [
      ...(logged ? [logged] : []),
      ...(others.length ? [`${logged ? "Also changed" : "Changed"}: ${others.join(", ")}`] : []),
    ];

    const storedSchedule = passes ? normalizeSchedule(updated.schedule) : null;
    const scheduleLine =
      passes && storedSchedule ? scheduleText(storedSchedule, passes.data, updated.dose) : null;

    const title = medicationTitle(updated, { full: true });
    const url = linkTo(ctx.origin, medicationPath(ctx.groupId, updated.id));
    return {
      text: [
        changed.length ? `Updated medication: ${title}` : `Nothing changed: ${title}`,
        ...changed,
        ...(strengthKept ? [STRENGTH_KEPT] : []),
        ...(stopped && changed.length ? [stopped] : []),
        ...(scheduleLine ? [`Schedule: ${scheduleLine}`] : []),
        url,
        ...(change ? [`Its change shows on the timeline as "via ${ctx.clientName}".`] : []),
      ].join("\n"),
      structured: {
        medicationId: updated.id,
        title,
        status: updated.status,
        changed,
        ...(strengthKept ? { strengthNotChanged: STRENGTH_KEPT } : {}),
        ...(scheduleLine ? { schedule: scheduleLine } : {}),
        url,
        ...(change ? { via: ctx.clientName } : {}),
      },
    };
  },
});
