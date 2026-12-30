import type { MedicationIngredients, NewMedicationDraft } from "@caretook/data";

import {
  hasNamedLines,
  isError,
  isSameIngredients,
  MEDICATION_FORMS,
  MEDICATION_LIMITS,
  MEDICATION_STATUSES,
  MEDICATION_STOP_REASONS,
  medicationPassService,
  medicationService,
  medicationStrength,
  medicationTitle,
  newError,
  newItemPreview,
  normalizeSchedule,
  scheduleText,
  stoppedText,
  strengthKey,
  strengthsTogether,
  withStrength,
} from "@caretook/data";
import { z } from "zod";
import { linkTo, medicationPath } from "../links";
import { defineTool, WRITE_ANNOTATIONS } from "../registry";
import { amountsPerInput, ingredientsInput, toStoredIngredients } from "./ingredientsInput";
import { scheduleInput, toStoredSchedule, UNKNOWN_SCHEDULE_TEXT } from "./scheduleInput";
import { asMember } from "./shared";
import { foldSearchText, MEDICATION_TYPES } from "@caretook/data/domain";

// add_medication: a member's assistant adds a medication with its type and
// schedule, current or past (completed or discontinued, by the service's
// status rules: the day it stopped when known, and for discontinued a reason)
// through the Add medication sheet's schemas and service
// (`medicationService.create` as the member, with the client's name as `via`
// on its "started" entry). Med times come by name and become the group's
// passes, at a clock time, every few hours or as needed; a timed one (every
// few hours or as needed) only as the schedule's one slot, refused beside
// another as the device's save refuses it. The schedule's own rules (1 to 8
// distinct slots; every 1 to 24 whole hours; an as-needed least gap of 1 to
// 24 whole hours) are `medicationScheduleZSchema`'s. Every few hours comes in
// hours with its first dose's moment (now by default). A current medication
// of the same name and strength, or the same ingredients, is answered, not
// added again; a past one is always added. Its "started" entry is dated at the
// recipient's midnight on the day it started (a past one with none: the day it
// stopped, if known) when that was before today. No refills or Rx number:
// those stay the sheet's.

const text = (max: number, what: string) => z.string().trim().max(max).optional().describe(what);

const input = z.object({
  name: z
    .string()
    .trim()
    .min(1)
    .max(MEDICATION_LIMITS.name)
    .describe('The medication\'s name, as on the label: "Lisinopril", "Vitamin D3".'),
  type: z
    .enum(MEDICATION_TYPES)
    .optional()
    .describe(
      "prescription, otc (over the counter), supplement or other. Leave it out when it isn't clear: a medication needs no type.",
    ),
  strength: text(MEDICATION_LIMITS.strength, 'The strength: "10 mg", "500 mg/5 mL".'),
  ingredients: ingredientsInput.optional(),
  amountsPer: amountsPerInput.optional(),
  form: z.enum(MEDICATION_FORMS).optional().describe("Its form."),
  dose: text(MEDICATION_LIMITS.dose, 'The usual dose each time: "1 tablet", "5 mL".'),
  directions: text(MEDICATION_LIMITS.directions, 'How to take it: "With food".'),
  reason: text(MEDICATION_LIMITS.reason, 'What it\'s for: "Blood pressure".'),
  startedOn: z.iso.date().optional().describe('The day it was started, "YYYY-MM-DD".'),
  prescriberId: z
    .uuid()
    .optional()
    .describe("Who prescribed it: a clinician's or practice's id from list_providers."),
  pharmacyId: z.uuid().optional().describe("Where it's filled: a pharmacy's id from list_providers."),
  schedule: scheduleInput,
  status: z
    .enum(MEDICATION_STATUSES)
    .optional()
    .describe(
      "current (being taken; the default), or for one no longer taken: completed (finished as planned) or discontinued (stopped early: needs stopReason).",
    ),
  stoppedOn: z.iso
    .date()
    .optional()
    .describe(
      'A past one\'s day it stopped, "YYYY-MM-DD". Leave it out when nobody knows the day, never guess: it stays unknown.',
    ),
  stopReason: z
    .enum(MEDICATION_STOP_REASONS)
    .optional()
    .describe(
      "Why a discontinued one stopped: sideEffects, ineffective, prescriberStopped (the prescriber stopped it) or other.",
    ),
  stopNote: text(
    MEDICATION_LIMITS.stopNote,
    'A past one\'s few words on why it stopped: "Dizzy in the mornings".',
  ),
});

/** Text as the duplicate check compares it: folded, its spacing collapsed (none is ""). */
const textKey = (value: string | null | undefined) =>
  foldSearchText(value ?? "")
    .replace(/\s+/g, " ")
    .trim();

export const addMedication = defineTool({
  name: "add_medication",
  title: "Add a medication",
  description: `Add a medication to the care recipient's medication list: current by default, or a past one (status completed or discontinued, with stoppedOn when known and, for discontinued, stopReason; its schedule is the one it had). type and schedule are required, never guessed: ask the member when the type isn't clear. A schedule is ${UNKNOWN_SCHEDULE_TEXT} Otherwise it's as needed (with an optional most in 24 hours and least hours between doses); scheduled, each slot either one of the group's med times by name (as todays_doses and dose_schedule name them) or a time of its own (HH:MM), where a med time may be at a clock time, every few hours or as needed, and one every few hours or as needed must be the only slot; or every few hours (interval: every 1 to 24 hours, counted from the due time or from when given, with when the next dose is due, now by default). prescriberId and pharmacyId are ids from list_providers. A current one already on the list with the same name and strength, or the same ingredients, isn't added twice. One with several ingredients takes ingredients, every line of its label with its own strength, in place of strength; never guess a strength. Read list_medications first. Ask the member before calling.`,
  scope: "readWrite",
  input,
  annotations: WRITE_ANNOTATIONS,
  handler: async (args, ctx) => {
    const passes = await medicationPassService.list(asMember(ctx), { groupId: ctx.groupId });
    if (isError(passes)) return passes;

    const converted = toStoredSchedule(ctx, args.schedule, passes.data);
    if (isError(converted)) return converted;
    const schedule = converted;

    const given = toStoredIngredients(args);
    if (isError(given)) return given;
    /** What is in it as it would be stored, whichever field said it. */
    const ingredients = given ?? withStrength(null, args.strength);
    // One that names its ingredients is told by them all; else by its strength, as it always was.
    const said = strengthKey(strengthsTogether({ name: args.name, ingredients }, { basis: true }));
    const isSame = (m: { name: string; ingredients: MedicationIngredients | null }) =>
      hasNamedLines(ingredients)
        ? isSameIngredients(m.ingredients, ingredients)
        : // As it is shown, or its ingredients' strengths without their names: "325 mg" for a brand.
          [
            medicationStrength(m, { full: true }),
            strengthsTogether(m),
            strengthsTogether(m, { basis: true }),
          ].some((strength) => strengthKey(strength) === said);

    const status = args.status ?? "current";
    const medicationUrl = (id: string) => linkTo(ctx.origin, medicationPath(ctx.groupId, id));
    const meds = await medicationService.list(asMember(ctx), { groupId: ctx.groupId });
    if (isError(meds)) return meds;
    // Only a current one is a repeat of a current one; a past one is history beside it.
    const same =
      status === "current" &&
      meds.data.find((m) => m.status === "current" && textKey(m.name) === textKey(args.name) && isSame(m));
    if (same) {
      const url = medicationUrl(same.id);
      return {
        text: [
          `Already on the medication list, nothing added: ${medicationTitle(same, { full: true })}`,
          url,
        ].join("\n"),
        structured: { medicationId: same.id, alreadyThere: true, url },
      };
    }

    const medication = await medicationService.create(
      asMember(ctx),
      {
        groupId: ctx.groupId,
        status,
        name: args.name,
        type: args.type,
        ingredients,
        form: args.form,
        dose: args.dose,
        directions: args.directions,
        reason: args.reason,
        startedOn: args.startedOn,
        prescriberId: args.prescriberId,
        pharmacyId: args.pharmacyId,
        schedule,
        stoppedOn: args.stoppedOn,
        stopReason: args.stopReason,
        stopNote: args.stopNote,
      },
      { via: ctx.clientName },
    );
    if (isError(medication)) return medication;
    if (!medication) return newError({ code: "medicationService:notFound" });

    const draft: NewMedicationDraft = {
      kind: "medication",
      name: medication.name,
      strength: medicationStrength(medication, { full: true }),
      form: medication.form,
      directions: medication.directions,
    };
    const preview = newItemPreview(draft);
    const stored = normalizeSchedule(medication.schedule);
    const scheduleLine = stored ? scheduleText(stored, passes.data, medication.dose) : null;
    const url = medicationUrl(medication.id);
    const line = [preview.title, preview.detail].filter(Boolean).join(" · ");
    const stopped = stoppedText(medication);
    return {
      text: [
        stopped ? `Added a stopped medication: ${line}` : `Added medication: ${line}`,
        ...(stopped ? [stopped] : []),
        ...(scheduleLine ? [`Schedule: ${scheduleLine}`] : []),
        url,
        `Shown as "via ${ctx.clientName}" on its started entry.`,
      ].join("\n"),
      structured: {
        medicationId: medication.id,
        status: medication.status,
        ...(stopped ? { stopped } : {}),
        preview,
        schedule: scheduleLine,
        url,
        via: ctx.clientName,
      },
    };
  },
});
