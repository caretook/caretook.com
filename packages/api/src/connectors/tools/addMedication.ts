import type { MedicationSchedule, MedicationScheduleInput, NewMedicationDraft } from "@caretook/data";

import {
  INTERVAL_ANCHORS,
  intervalPassMixIssue,
  isError,
  MEDICATION_FORMS,
  MEDICATION_LIMITS,
  MEDICATION_PASS_LIMITS,
  MEDICATION_STATUSES,
  MEDICATION_STOP_REASONS,
  medicationPassService,
  medicationScheduleZSchema,
  medicationService,
  medicationTitle,
  medicationTypeZSchema,
  newError,
  newItemPreview,
  normalizeSchedule,
  passNameKey,
  scheduleText,
  scheduleTimeZSchema,
  sortPasses,
  stoppedText,
} from "@caretook/data";
import { z } from "zod";
import { linkTo, medicationPath } from "../links";
import { defineTool, WRITE_ANNOTATIONS } from "../registry";
import { asMember, loadGroup } from "./shared";
import { foldSearchText, zonedInstant } from "@caretook/data/domain";

// add_medication: a member's assistant adds a medication with its type and
// schedule, current or past (completed or discontinued, by the service's
// status rules: the day it stopped, and for discontinued a reason) through the Add medication sheet's schemas and service
// (`medicationService.create` as the member, with the client's name as `via`
// on its "started" entry). Med times come by name and become the group's
// passes, at a clock time, every few hours or as needed; a timed one (every
// few hours or as needed) only as the schedule's one slot, refused beside
// another as the device's save refuses it. The schedule's own rules (1 to 8
// distinct slots; every 1 to 24 whole hours; an as-needed least gap of 1 to
// 24 whole hours) are `medicationScheduleZSchema`'s. Every few hours comes in
// hours with its first dose's moment (now by default). A current medication
// of the same name and strength is answered, not added again; a past one is
// always added, its "started" entry dated at the recipient's midnight on the
// day it started (else the day it stopped), never today. No refills or Rx
// number: those stay the sheet's.

const text = (max: number, what: string) => z.string().trim().max(max).optional().describe(what);

const slotInput = z
  .object({
    medTime: z
      .string()
      .trim()
      .min(1)
      .max(MEDICATION_PASS_LIMITS.name)
      .optional()
      .describe(
        'One of the care group\'s med times by name, as todays_doses and dose_schedule name them ("Morning"). A med time may be at a clock time, every few hours or as needed; one every few hours or as needed must be the only slot.',
      ),
    time: scheduleTimeZSchema
      .optional()
      .describe('A time of its own, 24-hour "HH:MM" in the care recipient\'s time zone ("14:00").'),
    amount: text(
      MEDICATION_LIMITS.doseAmount,
      'How much at this time, when it differs from the usual dose ("2 tablets").',
    ),
  })
  .superRefine((slot, ctx) => {
    if ((slot.medTime === undefined) === (slot.time === undefined))
      ctx.addIssue({ code: "custom", message: "Give either medTime or time, not both" });
  });

const scheduleInput = z
  .discriminatedUnion("type", [
    z.object({
      type: z.literal("asNeeded"),
      maxPerDay: z
        .int()
        .min(1)
        .max(MEDICATION_LIMITS.maxPerDay)
        .optional()
        .describe("At most this many a day, when the prescriber set a limit."),
      minHoursBetween: z
        .number()
        .optional()
        .describe(
          "The least hours between doses, when the label sets one: a whole number from 1 to 24 (at least 4 hours apart is 4).",
        ),
    }),
    z.object({
      type: z.literal("interval"),
      everyHours: z
        .number()
        .describe("Hours between doses: a whole number from 1 to 24 (every 4 hours is 4)."),
      from: z
        .enum(INTERVAL_ANCHORS)
        .describe(
          "What the next dose is counted from: due (the last due time, so the times stay fixed: 8:00, 12:00, 16:00 …) or given (when the last dose was given, so a late dose moves the next one).",
        ),
      nextDoseAt: z.iso
        .datetime({ offset: true })
        .optional()
        .describe(
          'When the next dose is due, ISO 8601 with the care recipient\'s offset ("2026-11-29T14:00:00-08:00"). Default: now.',
        ),
      amount: text(
        MEDICATION_LIMITS.doseAmount,
        'How much each time, when it differs from the usual dose ("2 tablets").',
      ),
    }),
    z.object({
      type: z.literal("scheduled"),
      slots: z
        .array(slotInput)
        .min(1)
        .max(MEDICATION_LIMITS.scheduleTimes)
        .describe(
          `When it's given each day: 1 to ${MEDICATION_LIMITS.scheduleTimes} slots, each a med time or a time of its own.`,
        ),
    }),
  ])
  .describe(
    'Required. { "type": "asNeeded", "maxPerDay"?, "minHoursBetween"? }, { "type": "scheduled", "slots": [...] } or { "type": "interval", "everyHours", "from", "nextDoseAt"?, "amount"? } (every few hours).',
  );

/** The tool's names for the stored schedule's fields, in its issues. */
const SCHEDULE_PATHS: Record<string, string> = {
  everyMinutes: "everyHours",
  startsAt: "nextDoseAt",
  minMinutes: "minHoursBetween",
};

/** The shared schema's limits and wording, under the tool's own field names. */
const scheduleIssues = (schedule: MedicationScheduleInput) => {
  const parsed = medicationScheduleZSchema.safeParse(schedule);
  if (parsed.success) return null;
  const issues = parsed.error.issues.map((issue) => {
    const field = String(issue.path[0] ?? "");
    return { path: `schedule.${SCHEDULE_PATHS[field] ?? field}`, message: issue.message };
  });
  return newError({ code: "connectorTool:invalid", meta: { issues } });
};

const input = z.object({
  name: z
    .string()
    .trim()
    .min(1)
    .max(MEDICATION_LIMITS.name)
    .describe('The medication\'s name, as on the label: "Lisinopril", "Vitamin D3".'),
  type: medicationTypeZSchema.describe(
    "Required: prescription, otc (over the counter), supplement or other. Ask the member when it isn't clear.",
  ),
  strength: text(MEDICATION_LIMITS.strength, 'The strength: "10 mg", "500 mg/5 mL".'),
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
      "current (being taken; the default), or for one no longer taken: completed (finished as planned: needs stoppedOn) or discontinued (stopped early: needs stoppedOn and stopReason).",
    ),
  stoppedOn: z.iso.date().optional().describe('A past one\'s day it stopped, "YYYY-MM-DD".'),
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
  description:
    "Add a medication to the care recipient's medication list: current by default, or a past one (status completed or discontinued, with stoppedOn and, for discontinued, stopReason; its schedule is the one it had). type and schedule are required: ask the member for them, never guess. A schedule is as needed (with an optional most a day and least hours between doses); scheduled, each slot either one of the group's med times by name (as todays_doses and dose_schedule name them) or a time of its own (HH:MM), where a med time may be at a clock time, every few hours or as needed, and one every few hours or as needed must be the only slot; or every few hours (interval: every 1 to 24 hours, counted from the due time or from when given, with when the next dose is due, now by default). prescriberId and pharmacyId are ids from list_providers. A current one already on the list with the same name and strength isn't added twice. Ask the member before calling.",
  scope: "readWrite",
  input,
  annotations: WRITE_ANNOTATIONS,
  handler: async (args, ctx) => {
    const passes = await medicationPassService.list(asMember(ctx), { groupId: ctx.groupId });
    if (isError(passes)) return passes;

    // Med times by name, any case; every unknown one is an issue naming the group's.
    let schedule: MedicationScheduleInput;
    if (args.schedule.type === "scheduled") {
      const known = sortPasses(passes.data);
      const named = (name: string) => known.find((p) => passNameKey(p.name) === passNameKey(name));
      const listed = known.length
        ? `Med times: ${known.map((p) => `${p.name} (${p.time})`).join(", ")}.`
        : "This care group has no med times.";
      const issues = args.schedule.slots.flatMap((slot, n) =>
        slot.medTime !== undefined && !named(slot.medTime)
          ? [
              {
                path: `schedule.slots.${n}.medTime`,
                message: `No med time called ${slot.medTime}. ${listed}`,
              },
            ]
          : [],
      );
      if (issues.length) return newError({ code: "connectorTool:invalid", meta: { issues } });
      const scheduled: MedicationSchedule = {
        type: "scheduled",
        slots: args.schedule.slots.map((slot) => {
          const at = slot.medTime !== undefined ? { passId: named(slot.medTime)!.id } : { time: slot.time! };
          return slot.amount ? { ...at, amount: slot.amount } : at;
        }),
      };
      // One rhythm per medication: a timed med time is its only slot.
      const mix = intervalPassMixIssue(scheduled, passes.data);
      if (mix)
        return newError({
          code: "connectorTool:invalid",
          meta: { issues: [{ path: "schedule.slots", message: mix.message }] },
        });
      schedule = scheduled;
    } else if (args.schedule.type === "interval") {
      const { everyHours, from, nextDoseAt, amount } = args.schedule;
      const interval: MedicationScheduleInput = {
        type: "interval",
        everyMinutes: everyHours * 60,
        from,
        startsAt: nextDoseAt ?? ctx.now.toISOString(),
        ...(amount ? { amount } : {}),
      };
      const refused = scheduleIssues(interval);
      if (refused) return refused;
      schedule = interval;
    } else {
      // Mapped field by field: the stored schema is strict.
      const { maxPerDay, minHoursBetween } = args.schedule;
      const asNeeded: MedicationScheduleInput = {
        type: "asNeeded",
        ...(maxPerDay !== undefined ? { maxPerDay } : {}),
        ...(minHoursBetween !== undefined ? { minMinutes: minHoursBetween * 60 } : {}),
      };
      const refused = scheduleIssues(asNeeded);
      if (refused) return refused;
      schedule = asNeeded;
    }

    const status = args.status ?? "current";
    const medicationUrl = (id: string) => linkTo(ctx.origin, medicationPath(ctx.groupId, id));
    const meds = await medicationService.list(asMember(ctx), { groupId: ctx.groupId });
    if (isError(meds)) return meds;
    // Only a current one is a repeat of a current one; a past one is history beside it.
    const same =
      status === "current" &&
      meds.data.find(
        (m) =>
          m.status === "current" &&
          textKey(m.name) === textKey(args.name) &&
          textKey(m.strength) === textKey(args.strength),
      );
    if (same) {
      const url = medicationUrl(same.id);
      return {
        text: [`Already on the medication list, nothing added: ${medicationTitle(same)}`, url].join("\n"),
        structured: { medicationId: same.id, alreadyThere: true, url },
      };
    }

    // A past one's "started" entry is dated when it started (else stopped), at the
    // recipient's midnight; a missing stop day is the service's refusal below.
    let changedAt: string | undefined;
    const startedDay = status === "current" ? undefined : (args.startedOn ?? args.stoppedOn);
    if (startedDay) {
      const loaded = await loadGroup(ctx);
      if (isError(loaded)) return loaded;
      changedAt = zonedInstant(startedDay, "00:00", loaded.timeZone).toISOString();
    }

    const medication = await medicationService.create(
      asMember(ctx),
      {
        groupId: ctx.groupId,
        status,
        name: args.name,
        type: args.type,
        strength: args.strength,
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
      { via: ctx.clientName, changedAt },
    );
    if (isError(medication)) return medication;
    if (!medication) return newError({ code: "medicationService:notFound" });

    const draft: NewMedicationDraft = {
      kind: "medication",
      name: medication.name,
      strength: medication.strength,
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
