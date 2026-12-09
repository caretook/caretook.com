import type { AppError, MedicationPass, PassTiming } from "@caretook/data";
import type { KeptSchedule } from "@caretook/data/domain";
import type { ToolContext } from "../registry";

import {
  INTERVAL_ANCHORS,
  isError,
  isIntervalTiming,
  medicationPassService,
  medicationService,
  medicationsInPass,
  MEDICATION_LIMITS,
  MEDICATION_PASS_LIMITS,
  newError,
  normalizeSchedule,
  passTimingText,
  passTimingZSchema,
  scheduleHasPass,
  scheduleTimeZSchema,
  sortPasses,
  TOO_MANY_PASSES_MESSAGE,
} from "@caretook/data";
import { timeInZone } from "@caretook/data/domain";
import { z } from "zod";
import { linkTo, medTimesPath } from "../links";
import { defineTool, READ_ANNOTATIONS, WRITE_ANNOTATIONS } from "../registry";
import { asMember, loadGroup } from "./shared";
import { idSuffix } from "./textIds";

// list_med_times, add_med_time, update_med_time, remove_med_time and
// restore_med_time: the care group's Med
// times (Morning, Evening, "Every 4 hours") through medicationPassService as
// the member. The service keeps names unique and the count capped, refuses a
// timing change while a medication in the Med time has other times, and writes
// the move entry on the timeline for a retime or a timing change.

const notFound = () => newError({ code: "medicationPassService:notFound" });

/** A refusal at one of the tool's fields. */
const refusal = (code: "connectorTool:invalid", path: string, message: string) =>
  newError({ code, meta: { issues: [{ path, message }] } });

/** The tool's names for the stored timing's fields, in its issues. */
const TIMING_PATHS: Record<string, string> = {
  everyMinutes: "everyHours",
  startsAt: "firstAt",
  minMinutes: "minHoursBetween",
};

const timingInput = z.union([
  z.strictObject({
    everyHours: z.number().describe("Hours between doses: a whole number from 1 to 24 (every 4 hours is 4)."),
    from: z
      .enum(INTERVAL_ANCHORS)
      .describe(
        "What the next dose is counted from: due (the last due time, so the times stay fixed) or given (when the last dose was given).",
      ),
    firstAt: z.iso
      .datetime({ offset: true })
      .optional()
      .describe(
        'When the first dose is due, ISO 8601 with the care recipient\'s offset ("2026-11-29T14:00:00-08:00"). Default: now.',
      ),
  }),
  z.strictObject({
    asNeeded: z.strictObject({
      maxPerDay: z
        .int()
        .min(1)
        .max(MEDICATION_LIMITS.maxPerDay)
        .optional()
        .describe("At most this many a day, when there is a limit."),
      minHoursBetween: z
        .number()
        .optional()
        .describe("The least hours between doses: a whole number from 1 to 24."),
    }),
  }),
]);

type TimingInput = z.infer<typeof timingInput>;

/** The tool's timing as the stored one, checked by the shared schema with issues under the tool's names. */
const storedTiming = (timing: TimingInput, now: Date) => {
  const raw =
    "asNeeded" in timing
      ? {
          type: "asNeeded" as const,
          ...(timing.asNeeded.maxPerDay === undefined ? {} : { maxPerDay: timing.asNeeded.maxPerDay }),
          ...(timing.asNeeded.minHoursBetween === undefined
            ? {}
            : { minMinutes: timing.asNeeded.minHoursBetween * 60 }),
        }
      : {
          type: "interval" as const,
          everyMinutes: timing.everyHours * 60,
          from: timing.from,
          startsAt: timing.firstAt ?? now.toISOString(),
        };
  const parsed = passTimingZSchema.safeParse(raw);
  if (parsed.success) return parsed.data as NonNullable<PassTiming>;
  return newError({
    code: "connectorTool:invalid",
    meta: {
      issues: parsed.error.issues.map((issue) => {
        const field = String(issue.path[0] ?? "");
        return { path: `timing.${TIMING_PATHS[field] ?? field}`, message: issue.message };
      }),
    },
  });
};

/** A Med time in the group of the grant, else the service's not-found (another group's id too). */
const medTimeHere = async (ctx: ToolContext, id: string) => {
  const found = await medicationPassService.getById(asMember(ctx), id);
  if (isError(found)) return found;
  if (!found || found.groupId !== ctx.groupId) return notFound();
  return found;
};

/** The service's refusals under the tool's field names. */
const refused = (error: AppError): AppError =>
  error.code === "medicationPassService:tooMany"
    ? newError({
        code: "medicationPassService:tooMany",
        meta: { issues: [{ path: "name", message: TOO_MANY_PASSES_MESSAGE }] },
      })
    : error;

/** A Med time as every answer shows it. */
const shown = (pass: MedicationPass, medications: number) => {
  const timing = pass.timing ?? null;
  const asNeeded = timing?.type === "asNeeded" ? timing : null;
  return {
    id: pass.id,
    name: pass.name,
    time: pass.time,
    timingKind: timing ? timing.type : "clock",
    everyHours: isIntervalTiming(timing) ? timing.everyMinutes / 60 : null,
    from: isIntervalTiming(timing) ? timing.from : null,
    maxPerDay: asNeeded?.maxPerDay ?? null,
    minHoursBetween: asNeeded?.minMinutes ? asNeeded.minMinutes / 60 : null,
    timingText: passTimingText(timing),
    medications,
  };
};

type Shown = ReturnType<typeof shown>;

const lineOf = (p: Shown) =>
  `${p.name}, ${p.timingText ?? p.time}${p.timingText && p.timingKind === "interval" ? ` (first at ${p.time})` : ""}`;

/** How many current medications are in each of the group's Med times. */
const medicationCounts = async (ctx: ToolContext, passes: readonly MedicationPass[]) => {
  const meds = await medicationService.list(asMember(ctx), { groupId: ctx.groupId });
  if (isError(meds)) return meds;
  const schedules = meds.data.flatMap((m) => {
    const schedule = normalizeSchedule(m.schedule);
    return schedule ? [{ ...m, schedule }] : [];
  });
  return new Map(passes.map((p) => [p.id, medicationsInPass(schedules, p.id).length]));
};

const countOf = async (ctx: ToolContext, pass: MedicationPass) => {
  const counts = await medicationCounts(ctx, [pass]);
  return isError(counts) ? counts : (counts.get(pass.id) ?? 0);
};

export const listMedTimes = defineTool({
  name: "list_med_times",
  title: "List Med times",
  description:
    "The care group's Med times (named times of day when medications are given, such as Morning and Evening), in the day's order: each with its id, name, time, timing (a clock time, every few hours, or as needed with its limits) and how many current medications are in it.",
  scope: "read",
  input: z.object({}),
  annotations: READ_ANNOTATIONS,
  handler: async (_args, ctx) => {
    const loaded = await loadGroup(ctx);
    if (isError(loaded)) return loaded;
    const res = await medicationPassService.list(asMember(ctx), { groupId: ctx.groupId });
    if (isError(res)) return res;
    const passes = sortPasses(res.data);
    const counts = await medicationCounts(ctx, passes);
    if (isError(counts)) return counts;
    const medTimes = passes.map((p) => shown(p, counts.get(p.id) ?? 0));
    const text = medTimes.length
      ? [
          `${medTimes.length} Med time${medTimes.length === 1 ? "" : "s"}:`,
          ...medTimes.map(
            (p) =>
              `- ${lineOf(p)}, ${p.medications} medication${p.medications === 1 ? "" : "s"}${idSuffix(p.id)}`,
          ),
        ].join("\n")
      : "No Med times.";
    return { text, structured: { medTimes, url: linkTo(ctx.origin, medTimesPath(ctx.groupId)) } };
  },
});

const nameField = z
  .string()
  .trim()
  .min(1)
  .max(MEDICATION_PASS_LIMITS.name)
  .describe('The Med time\'s name as people say it ("Bedtime"); each one in the group has its own.');

const timeField = scheduleTimeZSchema.describe(
  'The time of day, 24-hour "HH:MM" in the care recipient\'s time zone ("08:00"). For one every few hours, the first dose\'s time is taken from timing.firstAt.',
);

const timingDescription =
  'How it falls: { "everyHours", "from": "due"|"given", "firstAt"? } for every few hours, or { "asNeeded": { "maxPerDay"?, "minHoursBetween"? } } for as needed. Left out, it is at its clock time.';

export const addMedTime = defineTool({
  name: "add_med_time",
  title: "Add a Med time",
  description: `Add a Med time to the care group: a name and a time of day, at that clock time unless timing says every few hours or as needed. A care group has at most ${MEDICATION_PASS_LIMITS.live}.`,
  scope: "readWrite",
  input: z.object({
    name: nameField,
    time: timeField,
    timing: timingInput.optional().describe(timingDescription),
  }),
  annotations: WRITE_ANNOTATIONS,
  handler: async (args, ctx) => {
    const loaded = await loadGroup(ctx);
    if (isError(loaded)) return loaded;
    let timing: PassTiming | undefined;
    if (args.timing) {
      const stored = storedTiming(args.timing, ctx.now);
      if (isError(stored)) return stored;
      timing = stored;
    }
    const created = await medicationPassService.create(asMember(ctx), {
      groupId: ctx.groupId,
      name: args.name,
      time: args.time,
      ...(timing ? { timing } : {}),
    });
    if (isError(created)) return refused(created);
    if (!created) return notFound();

    const medTime = shown(created, 0);
    const url = linkTo(ctx.origin, medTimesPath(ctx.groupId));
    return {
      text: [`Added Med time: ${lineOf(medTime)}`, url].join("\n"),
      structured: { medTime, url },
    };
  },
});

export const updateMedTime = defineTool({
  name: "update_med_time",
  title: "Change a Med time",
  description:
    "Rename a Med time, move it to another time of day, or change its timing (every few hours, as needed, or null for a clock time). Send only what changes. A new time or timing moves every medication in it and adds a line to the timeline; a rename adds none. A timing of every few hours or as needed is refused while a medication in the Med time is also given at other times.",
  scope: "readWrite",
  input: z.object({
    medTimeId: z.uuid().describe("The Med time's id from list_med_times."),
    name: nameField.optional(),
    time: timeField.optional(),
    timing: timingInput.nullable().optional().describe(`${timingDescription} null: back to its clock time.`),
  }),
  annotations: WRITE_ANNOTATIONS,
  handler: async (args, ctx) => {
    if (args.name === undefined && args.time === undefined && args.timing === undefined)
      return refusal("connectorTool:invalid", "medTimeId", "Name at least one of name, time or timing.");

    const loaded = await loadGroup(ctx);
    if (isError(loaded)) return loaded;
    const existing = await medTimeHere(ctx, args.medTimeId);
    if (isError(existing)) return existing;

    let timing: PassTiming | undefined;
    let time = args.time;
    if (args.timing === null) timing = null;
    else if (args.timing) {
      const stored = storedTiming(args.timing, ctx.now);
      if (isError(stored)) return stored;
      timing = stored;
      // An every-few-hours Med time's time is its first dose's.
      if (isIntervalTiming(timing)) time = timeInZone(new Date(timing.startsAt), loaded.timeZone);
    }

    const updated = await medicationPassService.update(asMember(ctx), existing.id, {
      name: args.name,
      time,
      timing,
    });
    if (isError(updated)) return refused(updated);
    if (!updated) return notFound();

    const count = await countOf(ctx, updated);
    if (isError(count)) return count;
    const medTime = shown(updated, count);
    const url = linkTo(ctx.origin, medTimesPath(ctx.groupId));
    return {
      text: [`Changed Med time: ${lineOf(medTime)}`, url].join("\n"),
      structured: { medTime, url },
    };
  },
});

const keptSchedulesInput = z.array(
  z.strictObject({
    medicationId: z.uuid(),
    schedule: z.record(z.string(), z.unknown()),
  }),
);

export const removeMedTime = defineTool({
  name: "remove_med_time",
  title: "Delete a Med time",
  description:
    "Delete a Med time. Every medication in it, stopped ones too, keeps its dose at the Med time's own time instead, as in the app. The answer's undo (the name and the kept schedules) is what restore_med_time takes to bring the Med time back, so keep it for the member's next turn. Always ask the member first, naming the Med time, and call only once they say yes.",
  scope: "readWrite",
  input: z.object({ medTimeId: z.uuid().describe("The Med time's id from list_med_times.") }),
  annotations: { ...WRITE_ANNOTATIONS, destructiveHint: true },
  handler: async (args, ctx) => {
    const existing = await medTimeHere(ctx, args.medTimeId);
    if (isError(existing)) return existing;

    // The delete rewrites every live medication with a slot in it, stopped ones
    // too, and scrubs the name: keep both for the undo. The answer names the
    // current ones, as the Med times page counts them.
    const meds = await medicationService.list(asMember(ctx), { groupId: ctx.groupId });
    if (isError(meds)) return meds;
    const inside = meds.data.flatMap((m) => {
      const schedule = normalizeSchedule(m.schedule);
      return !m.deletedAt && schedule && scheduleHasPass(schedule, existing.id)
        ? [{ id: m.id, name: m.name, status: m.status, schedule: m.schedule }]
        : [];
    });
    const schedules: KeptSchedule[] = inside.map((m) => ({ medicationId: m.id, schedule: m.schedule }));

    const removed = await medicationPassService.remove(asMember(ctx), existing.id);
    if (isError(removed)) return removed;

    const medications = inside.filter((m) => m.status === "current").map((m) => ({ id: m.id, name: m.name }));
    const undo = { name: existing.name, schedules };
    const url = linkTo(ctx.origin, medTimesPath(ctx.groupId));
    const moved = medications.length
      ? `${medications.map((m) => m.name).join(", ")} now ${medications.length === 1 ? "has its" : "have their"} own time${medications.length === 1 ? "" : "s"}.`
      : "No medications were in it.";
    return {
      text: [
        `Deleted Med time: ${existing.name}. ${moved}`,
        "To undo, call restore_med_time with this undo.",
        url,
      ].join("\n"),
      structured: { medTimeId: existing.id, name: existing.name, medications, undo, url },
    };
  },
});

export const restoreMedTime = defineTool({
  name: "restore_med_time",
  title: "Undo a Med time's delete",
  description:
    "Bring back a Med time the member's assistant just deleted with remove_med_time: send its medTimeId and the undo it returned (name and schedules, unchanged). The medications go back into it unless they were changed since; those keep their changes. Refused when the Med time was not deleted by this member, its name is now taken, or the group has the most Med times.",
  scope: "readWrite",
  input: z.object({
    medTimeId: z.uuid().describe("The deleted Med time's id, from remove_med_time."),
    name: nameField.describe("The name from remove_med_time's undo."),
    schedules: keptSchedulesInput.describe("The schedules from remove_med_time's undo, as returned."),
  }),
  annotations: WRITE_ANNOTATIONS,
  handler: async (args, ctx) => {
    const loaded = await loadGroup(ctx);
    if (isError(loaded)) return loaded;
    const found = await medicationPassService.getById(asMember(ctx), args.medTimeId, {
      includeDeleted: true,
    });
    if (isError(found)) return found;
    if (!found || found.groupId !== ctx.groupId) return notFound();

    const restored = await medicationPassService.restoreOwn(
      asMember(ctx),
      found.id,
      { name: args.name },
      { schedules: args.schedules },
    );
    if (isError(restored)) return refused(restored);
    if (!restored)
      return refusal(
        "connectorTool:invalid",
        "medTimeId",
        "Only the member who deleted this Med time can bring it back.",
      );

    const count = await countOf(ctx, restored);
    if (isError(count)) return count;
    const medTime = shown(restored, count);
    const url = linkTo(ctx.origin, medTimesPath(ctx.groupId));
    return {
      text: [`Restored Med time: ${lineOf(medTime)}, ${count} medication${count === 1 ? "" : "s"}`, url].join(
        "\n",
      ),
      structured: { medTime, url },
    };
  },
});
