import type {
  ActionPreview,
  AppError,
  AssistantAction,
  ConditionAction,
  PreviewContext,
  RecipientCondition,
  TimelineEntry,
} from "@caretook/data";
import type { ToolContext, ToolOutput } from "../registry";

import {
  actionPreview,
  addConditionActionZSchema,
  addEventActionZSchema,
  addNoteActionZSchema,
  addTodoActionZSchema,
  appendLineZSchema,
  CONDITION_STATUSES,
  conditionSinceWords,
  assistantActionService,
  DOSE_STATUSES,
  ENTRY_APPEND_LIMITS,
  givePassActionZSchema,
  isDoseDetails,
  isError,
  logDoseActionZSchema,
  logSymptomActionZSchema,
  logVitalActionZSchema,
  medicationPassService,
  medicationService,
  newError,
  providerService,
  recipientConditionService,
  resolveConditionActionZSchema,
  resolveUnits,
  SYSTEM_USER,
  timelineEntryService,
  updateConditionActionZSchema,
  updateEntryActionZSchema,
  userModel,
  whenText,
} from "@caretook/data";
import { z } from "zod";
import { entryPath, linkTo, passLogPath, profilePath, todoPath } from "../links";
import { defineTool, OVERWRITE_ANNOTATIONS, WRITE_ANNOTATIONS } from "../registry";
import { asNeededRoundNotices, doseWarningNotices } from "./doseWarnings";
import { asMember, loadGroup, loadMembers } from "./shared";
import type { Weekday } from "@caretook/data/domain";
import {
  addDays,
  dayInZone,
  DEVICE_FUTURE_SKEW_MS,
  FUTURE_DATE_MESSAGE,
  isTooFarAhead,
  ruleText,
  SERIES_LIMITS,
  todoRepeatText,
  WEEKDAYS,
} from "@caretook/data/domain";
import { entryKind } from "@caretook/data/labels/timeline";

// The write tools: one per assistant action, each a batch
// of one through the server's runner (`assistantActionService.run`) with
// `via` set to the connection's client name. Inputs are the actions' own
// shapes minus `type` (a time defaults to now; an event's zone, and a todo's
// assignee by name, are filled in here). Each answers with quick entry's
// preview wording and a link to what it made. Nothing deletes or completes:
// people do that in the app. The edits only add to a note's
// or event's text, change its title or time, or give a lab results entry its
// first values, and don't set `via`.

export const when = z.iso
  .datetime({ offset: true })
  .optional()
  .describe("When it happened (ISO 8601 with an offset, best in the recipient's time zone). Default: now.");

/** The events a vital, symptom, dose, note or lab results belongs to: an optional input, kept out of the action. */
export const eventIdsInput = z
  .array(z.uuid())
  .max(assistantActionService.EVENT_LINKS_MAX)
  .optional()
  .describe(
    `Events this belongs to, such as the ER visit or appointment it happened at (event ids from list_timeline or upcoming), at most ${assistantActionService.EVENT_LINKS_MAX}. Its page then lists it.`,
  );

/**
 * What the answer says of `eventIds`: "Linked to the event.", or that a dose
 * already logged stayed as it was; nothing without them.
 */
export const eventLinkNotice = (eventIds: readonly string[] | undefined, alreadyLogged: boolean) =>
  !eventIds?.length
    ? []
    : alreadyLogged
      ? ["Not linked to the event: that dose was already logged, so it was left as it was."]
      : [eventIds.length === 1 ? "Linked to the event." : `Linked to ${eventIds.length} events.`];

export const shapeOf = <S extends z.ZodRawShape & { type: unknown }>(schema: { shape: S }) => {
  const { type: _type, ...rest } = schema.shape;
  return rest;
};

/**
 * The member's units, for the preview's wording (the readings themselves are
 * canonical). Read in the caller's transaction when it has one (an import's),
 * so a record doesn't take a second connection.
 */
export const unitsOf = async (ctx: ToolContext) => {
  const me = await userModel.getWholeById(ctx.authUser.id, {
    authUser: SYSTEM_USER,
    ...(ctx.tx ? { tx: ctx.tx } : {}),
  });
  return isError(me) ? me : resolveUnits(me?.preferences);
};

/** What a note or lab results ahead is answered with: both are for what has happened. */
const futureNoteRefusal = (kind: string) =>
  newError({
    code: "assistantActionService:invalid",
    meta: {
      issues: [
        {
          path: "occurredAt",
          message: `${kind === "labResults" ? entryKind.labResults : "A note"} can't be in the future. Use add_todo with a due day for something to do later.`,
        },
      ],
    },
  });

/** How an assistant gives a report's values: the end of a description whose tool takes `results`. */
export const LAB_RESULTS_TEXT =
  "Give each test on the report as a result: its name, its value as a number, or as text when it isn't one, and the unit, range and flag the report prints. Never work out, convert or guess one. Use the same name for a test each time, so its values line up. Ask the member before calling.";

/** The `results` input. */
export const LAB_RESULTS_INPUT_TEXT =
  "One item per test, each test once. Its value is a number in `value` or words in `text`, never both; its range is numbers in `low` and `high` (or just one of them) or words in `rangeText`. Leave out what the report doesn't print.";

export const valuesAdded = (count: number) => `${count} ${count === 1 ? "value" : "values"} added`;

/** A service's "Can't be in the future" (never an event's) in the connector's words. */
export const withNoteRefusal = <T>(res: T | AppError, kind = "note"): T | AppError => {
  if (!isError(res)) return res;
  const issues = (res.meta as { issues?: { message?: string }[] } | undefined)?.issues;
  return issues?.some((i) => i.message === FUTURE_DATE_MESSAGE) ? futureNoteRefusal(kind) : res;
};

type Made =
  { kind: "entry"; id: string; entryKind: string; passLogId?: string | null } | { kind: "todo"; id: string };

/**
 * Run one action, then answer in quick entry's words with a link. `names`
 * fills the preview's names (a medication, a pass, providers, members);
 * `warnings`, read before the action runs, follow the first line unless
 * nothing was added. What it adds is linked to `eventIds` (a dose already
 * logged isn't), and the answer says so.
 */
const carryOut = async (
  ctx: ToolContext,
  action: AssistantAction,
  names: (ids: string[]) => Promise<Partial<PreviewContext> | AppError> = () => Promise.resolve({}),
  warnings?: readonly string[],
  eventIds?: readonly string[],
): Promise<ToolOutput | AppError> => {
  const loaded = await loadGroup(ctx);
  if (isError(loaded)) return loaded;
  const res = withNoteRefusal(
    await assistantActionService.run(asMember(ctx), ctx.groupId, [action], {
      via: ctx.clientName,
      now: ctx.now,
      eventIds,
    }),
  );
  if (isError(res)) return res;
  const ids = res.byAction[0] ?? [];

  const units = await unitsOf(ctx);
  if (isError(units)) return units;
  const named = await names(ids);
  if (isError(named)) return named;
  const preview = actionPreview(action, {
    units,
    now: ctx.now,
    medications: new Map(),
    providers: new Map(),
    timeZone: loaded.timeZone,
    recipientTimeZone: loaded.timeZone,
    locale: "en-US",
    ...named,
  });

  const made: Made[] = [];
  for (const id of ids) {
    if (action.type === "addTodo") {
      made.push({ kind: "todo", id });
      continue;
    }
    const entry = await timelineEntryService.getById(asMember(ctx), id);
    if (isError(entry)) return entry;
    made.push({
      kind: "entry",
      id,
      entryKind: entry?.kind ?? "note",
      passLogId: isDoseDetails(entry?.details) ? entry.details.passLogId : null,
    });
  }
  const first = made[0];
  const path = !first
    ? null
    : first.kind === "todo"
      ? todoPath(ctx.groupId, first.id)
      : action.type === "givePass" && first.passLogId
        ? passLogPath(ctx.groupId, first.passLogId)
        : entryPath(ctx.groupId, { id: first.id, kind: first.entryKind });
  const url = path ? linkTo(ctx.origin, path) : null;
  const line = [preview.title, preview.detail, preview.when].filter(Boolean).join(" · ");
  const what =
    action.type === "addTodo"
      ? "Added todo"
      : res.alreadyLogged.length
        ? "Already logged, nothing added"
        : made.length > 1
          ? `Logged ${made.length} entries`
          : "Logged";
  const notices = res.alreadyLogged.length ? [] : (warnings ?? []);
  const linked = eventLinkNotice(eventIds, res.alreadyLogged.length > 0);
  return {
    text: [
      `${what}: ${line}`,
      ...notices,
      ...linked,
      ...(url ? [url] : []),
      `Shown as "via ${ctx.clientName}".`,
    ].join("\n"),
    structured: {
      preview,
      ...(warnings ? { warnings: notices } : {}),
      ...(action.type === "addTodo"
        ? {
            todoId: first?.id ?? null,
            dueOn: action.dueOn ?? null,
            repeats: todoRepeatText({
              dueTime: action.dueTime ?? null,
              repeatRule: action.repeatRule ?? null,
              repeatStartsOn: action.dueOn ?? null,
            }),
          }
        : { entryIds: ids }),
      ...(res.alreadyLogged.length ? { alreadyThere: true } : {}),
      ...(eventIds?.length ? { eventIds: res.alreadyLogged.length ? [] : eventIds } : {}),
      url,
      via: ctx.clientName,
    },
  };
};

/** The providers' names, for the preview's "with Dr. Lee". */
const providerNames = async (ctx: ToolContext, ids: readonly string[]) => {
  const providers = new Map<string, { name: string }>();
  for (const id of ids) {
    const provider = await providerService.getById(asMember(ctx), id);
    if (isError(provider)) return provider;
    if (provider) providers.set(id, { name: provider.name });
  }
  return { providers };
};

// ---------------------------------------------------------------------------
// The tools
// ---------------------------------------------------------------------------

export const logVitals = defineTool({
  name: "log_vitals",
  title: "Log vital signs",
  description:
    "Record one sitting's vital signs as a timeline entry (at most one reading of each type). Values are in fixed units, whatever the member's display units: blood pressure and heart rate as usual (mmHg, bpm), temperature in °C, oxygen saturation in %, breathing rate per minute, weight in kg, blood sugar in mg/dL, urine output in mL, sleep in hours, a bowel movement's Bristol type 1–7. Convert first (98.6 °F is 37 °C; 150 lb is 68 kg). Blood pressure's bottom number must be lower than the top. Ask the member before calling.",
  scope: "readWrite",
  input: z.object({
    ...shapeOf(logVitalActionZSchema),
    readings: logVitalActionZSchema.shape.readings.describe(
      'Each reading has a `type` and its numbers, e.g. {"type":"bloodPressure","systolic":130,"diastolic":85}, {"type":"heartRate","value":72}, {"type":"temperature","value":37.2}.',
    ),
    note: logVitalActionZSchema.shape.note.describe("A short note with the readings."),
    occurredAt: when,
    eventIds: eventIdsInput,
  }),
  annotations: WRITE_ANNOTATIONS,
  handler: ({ eventIds, ...input }, ctx) =>
    carryOut(
      ctx,
      { type: "logVital", ...input, occurredAt: input.occurredAt ?? ctx.now.toISOString() },
      undefined,
      undefined,
      eventIds,
    ),
});

export const logSymptom = defineTool({
  name: "log_symptom",
  title: "Log a symptom",
  description:
    "Record a symptom the care recipient has or reports, with an optional severity from 0 (none) to 10 (worst) and a note. Ask the member before calling.",
  scope: "readWrite",
  input: z.object({
    ...shapeOf(logSymptomActionZSchema),
    name: logSymptomActionZSchema.shape.name.describe('What it is, in a few words: "Headache", "Dizzy".'),
    occurredAt: when,
    eventIds: eventIdsInput,
  }),
  annotations: WRITE_ANNOTATIONS,
  handler: ({ eventIds, ...input }, ctx) =>
    carryOut(
      ctx,
      { type: "logSymptom", ...input, occurredAt: input.occurredAt ?? ctx.now.toISOString() },
      undefined,
      undefined,
      eventIds,
    ),
});

const medicationNames = (ctx: ToolContext, medicationId: string) => async () => {
  const medication = await medicationService.getById(asMember(ctx), medicationId, {
    includeDeleted: true,
  });
  if (isError(medication)) return medication;
  return { medications: new Map(medication ? [[medication.id, medication]] : []) };
};

export const logDose = defineTool({
  name: "log_dose",
  title: "Log a medication dose",
  description: `Record one dose of a current medication, or an old dose of a stopped one, as ${DOSE_STATUSES.join(", ")}, with an optional amount ("1 tablet") and note. Use a medication's id from the medication list. A stopped medication takes doses up to the day it stopped, or any past day when that isn't known. A dose near a scheduled time counts for that slot: repeating the same status, amount and note adds nothing, while a different amount or note records a separate dose. A given dose is still logged when its slot was already given, its as-needed maximum for the day is reached or its least gap hasn't passed; the answer says so on the line after the first (and in warnings): tell the member. To mark a whole med time given, use give_pass instead. Ask the member before calling.`,
  scope: "readWrite",
  input: z.object({
    ...shapeOf(logDoseActionZSchema),
    medicationId: logDoseActionZSchema.shape.medicationId.describe("The medication's id."),
    occurredAt: when,
    eventIds: eventIdsInput,
  }),
  annotations: WRITE_ANNOTATIONS,
  handler: async ({ eventIds, ...input }, ctx) => {
    const loaded = await loadGroup(ctx);
    if (isError(loaded)) return loaded;
    const occurredAt = input.occurredAt ?? ctx.now.toISOString();
    // Read before the dose is saved, as the Dose sheet warns before it saves.
    const warnings = await doseWarningNotices(ctx, loaded.timeZone, {
      medicationId: input.medicationId,
      status: input.status,
      occurredAt,
    });
    if (isError(warnings)) return warnings;
    return carryOut(
      ctx,
      { type: "logDose", ...input, occurredAt },
      medicationNames(ctx, input.medicationId),
      warnings,
      eventIds,
    );
  },
});

export const givePass = defineTool({
  name: "give_pass",
  title: "Give a med time",
  description:
    "Mark a med time (a named time of day for medications, such as Morning or Evening, or medications given together every few hours) given, one dose for each medication in its round that nothing has answered yet, as the app's Given all does: at a time of day, the round due now, else the next one. An every-few-hours med time gives the round the time falls in, and is refused when none is near. An as-needed med time gives a round of all its medications at the time; it is still given when that is over a medication's daily maximum or before its least gap has passed, and the answer says so on the line after the first (and in warnings): tell the member. Doses already logged are left alone. Use a med time's id from today's doses. Ask the member before calling.",
  scope: "readWrite",
  input: z.object({
    ...shapeOf(givePassActionZSchema),
    passId: givePassActionZSchema.shape.passId.describe("The med time's id."),
    occurredAt: when,
    eventIds: eventIdsInput,
  }),
  annotations: WRITE_ANNOTATIONS,
  handler: async ({ eventIds, ...input }, ctx) => {
    const loaded = await loadGroup(ctx);
    if (isError(loaded)) return loaded;
    const occurredAt = input.occurredAt ?? ctx.now.toISOString();
    // Read before the round is saved, as Given all warns before it saves.
    const warnings = await asNeededRoundNotices(ctx, loaded.timeZone, input.passId, new Date(occurredAt));
    if (isError(warnings)) return warnings;
    return carryOut(
      ctx,
      { type: "givePass", ...input, occurredAt },
      async (ids) => {
        const pass = await medicationPassService.getById(asMember(ctx), input.passId);
        if (isError(pass)) return pass;
        return { passes: new Map(pass ? [[pass.id, { name: pass.name, open: ids.length }]] : []) };
      },
      warnings,
      eventIds,
    );
  },
});

export const addNote = defineTool({
  name: "add_note",
  title: "Add a note",
  description:
    "Add a note to the timeline, for what has happened (a note can't be in the future: use add_todo with a due day for something to do later, or add_event for an event or appointment ahead): plain text (new lines for paragraphs), with an optional short title and providers it mentions (ids from the provider directory; each is mentioned where the text says @ and their name, else at the end, and linked). Members can go on editing it in the app. Ask the member before calling.",
  scope: "readWrite",
  input: z.object({
    ...shapeOf(addNoteActionZSchema),
    // The action allows a title alone; a connector's note always has text.
    text: addNoteActionZSchema.shape.text.min(1),
    occurredAt: when,
    eventIds: eventIdsInput,
  }),
  annotations: WRITE_ANNOTATIONS,
  handler: ({ eventIds, ...input }, ctx) => {
    const providerIds = input.providerIds ?? [];
    return carryOut(
      ctx,
      { type: "addNote", ...input, providerIds, occurredAt: input.occurredAt ?? ctx.now.toISOString() },
      () => providerNames(ctx, providerIds),
      undefined,
      eventIds,
    );
  },
});

export const addEvent = defineTool({
  name: "add_event",
  title: "Add an event",
  description:
    "Add an event to the timeline: something that happened, or an event ahead such as an appointment (a future time is fine). Optionally all day, an end time, a place, a text (its notes: plain text, new lines for paragraphs) and providers (ids from the provider directory). Ask the member before calling.",
  scope: "readWrite",
  input: z.object({
    ...shapeOf(addEventActionZSchema),
    occurredAt: z.iso
      .datetime({ offset: true })
      .describe("When it starts (ISO 8601 with an offset). All day: the start of that day."),
    timeZone: addEventActionZSchema.shape.timeZone
      .optional()
      .describe("The IANA zone it's in. Default: the recipient's."),
  }),
  annotations: WRITE_ANNOTATIONS,
  handler: async (input, ctx) => {
    const loaded = await loadGroup(ctx);
    if (isError(loaded)) return loaded;
    const providerIds = input.providerIds ?? [];
    return carryOut(
      ctx,
      { type: "addEvent", ...input, providerIds, timeZone: input.timeZone ?? loaded.timeZone },
      () => providerNames(ctx, providerIds),
    );
  },
});

const ASSIGNEE_ISSUE = (message: string) =>
  newError({ code: "assistantActionService:invalid", meta: { issues: [{ path: "assignee", message }] } });

const REPEAT_EVERY = ["day", "week", "month"] as const;
const REPEAT_FREQ = { day: "daily", week: "weekly", month: "monthly" } as const;

/** `add_todo`'s repeat: structured, never RRULE text (the rule is built here). */
export const todoRepeatZSchema = z.object({
  every: z.enum(REPEAT_EVERY).describe("Repeat every day, week or month."),
  interval: z
    .number()
    .int()
    .min(1)
    .max(SERIES_LIMITS.interval)
    .optional()
    .describe("Every N days, weeks or months, e.g. 2 for every other week. Default: 1."),
  weekdays: z
    .array(z.enum(WEEKDAYS))
    .min(1)
    .max(WEEKDAYS.length)
    .optional()
    .describe(
      "Weekly only: the days it repeats on (MO, TU, WE, TH, FR, SA, SU). Default: the due day's weekday.",
    ),
});
export type TodoRepeat = z.infer<typeof todoRepeatZSchema>;

const weekdayOfDay = (day: string) => {
  const [y, m, d] = day.split("-").map(Number);
  // getUTCDay counts from Sunday; WEEKDAYS from Monday.
  return WEEKDAYS[(new Date(Date.UTC(y!, m! - 1, d)).getUTCDay() + 6) % 7]!;
};

/** The first day on or after `from` that falls on one of `days` (as quick entry's repeats count it). */
const nextWeekday = (from: string, days: readonly Weekday[]) => {
  let day = from;
  while (!days.includes(weekdayOfDay(day))) day = addDays(day, 1);
  return day;
};

/**
 * A todo's repeat (B-253) as the action takes it: the rule as text
 * (`ruleText`, as the Repeat sheet and quick entry write it) and the due day
 * it starts on. Without a due day it starts today (the recipient's day), or
 * for a week on given weekdays the first of them from today. A week repeats
 * on its weekdays, else the due day's; a month on the due day's date (the
 * 31st skips months without one, as quick entry's "every month on the 31st").
 * No end: a member stops it in the app.
 */
export const todoRepeatInput = (
  repeat: TodoRepeat,
  dueOn: string | null | undefined,
  today: string,
): { repeatRule: string; dueOn: string } | { issue: { path: "repeat"; message: string } } => {
  const issue = (message: string) => ({ issue: { path: "repeat" as const, message } });
  const interval = repeat.interval ?? 1;
  if (!Number.isInteger(interval) || interval < 1 || interval > SERIES_LIMITS.interval)
    return issue(`Repeat every 1 to ${SERIES_LIMITS.interval}.`);
  const listed = repeat.weekdays?.length ? [...new Set(repeat.weekdays)] : null;
  if (listed && repeat.every !== "week") return issue("Only a weekly repeat takes weekdays.");

  const freq = REPEAT_FREQ[repeat.every];
  let start = dueOn ?? today;
  if (listed) {
    const next = nextWeekday(start, listed);
    if (dueOn && next !== dueOn)
      return issue(`The due day isn't one of the repeat's days. The next one is ${next}.`);
    start = next;
  }
  const repeatRule = ruleText({
    freq,
    interval,
    weekdays: freq === "weekly" ? (listed ?? [weekdayOfDay(start)]) : [],
    monthly: freq === "monthly" ? { by: "date", day: Number(start.slice(8, 10)) } : null,
    end: { type: "never" },
  });
  return { repeatRule, dueOn: start };
};

export const addTodo = defineTool({
  name: "add_todo",
  title: "Add a todo",
  description:
    "Add a todo to the group's list, the way to remember something for later: a title, optionally a member to do it (by name, as the group overview lists them), a due day (YYYY-MM-DD) with an optional time (HH:MM, the recipient's time zone), and links to a provider, a medication or an event by id. To repeat it, set repeat: every day, week (optionally on weekdays) or month, optionally every N; without a due day it starts on the first matching day from today; a member stops a repeat in the app. Ask the member before calling.",
  scope: "readWrite",
  input: z.object({
    // RRULE text is never an input (B-253): `repeat` is built into the rule, and a raw `repeatRule` sent is dropped with the other unknown keys.
    ...(({ assigneeId: _assigneeId, repeatRule: _repeatRule, ...rest }) => rest)(
      shapeOf(addTodoActionZSchema),
    ),
    assignee: z.string().trim().min(1).max(120).optional().describe("The member to do it, by name."),
    repeat: todoRepeatZSchema.optional().describe("Make it a repeating todo. Default: it doesn't repeat."),
  }),
  annotations: WRITE_ANNOTATIONS,
  handler: async ({ assignee, repeat, ...input }, ctx) => {
    const members = await loadMembers(ctx);
    if (isError(members)) return members;
    let assigneeId: string | null = null;
    if (assignee) {
      const fold = (name: string | null) => (name ?? "").trim().toLocaleLowerCase("en-US");
      const exact = members.filter((m) => fold(m.name) === fold(assignee));
      const matches = exact.length
        ? exact
        : members.filter((m) => fold(m.name).split(/\s+/).includes(fold(assignee)));
      if (matches.length !== 1)
        return ASSIGNEE_ISSUE(
          matches.length
            ? `More than one member is called ${assignee}: use their full name.`
            : `No member is called ${assignee}. Members: ${members.map((m) => m.name ?? "Someone").join(", ")}.`,
        );
      assigneeId = matches[0]!.id;
    }
    let repeating = {};
    if (repeat) {
      const loaded = await loadGroup(ctx);
      if (isError(loaded)) return loaded;
      const worked = todoRepeatInput(repeat, input.dueOn, dayInZone(ctx.now, loaded.timeZone));
      if ("issue" in worked)
        return newError({ code: "assistantActionService:invalid", meta: { issues: [worked.issue] } });
      repeating = worked;
    }
    return carryOut(ctx, { type: "addTodo", ...input, assigneeId, ...repeating }, () =>
      Promise.resolve({
        members: new Map(members.map((m) => [m.id, { name: m.name ?? "Someone" }])),
      }),
    );
  },
});

// ---------------------------------------------------------------------------
// Edits
// ---------------------------------------------------------------------------

const entryIdInput = z
  .uuid()
  .describe("The note's, event's or lab results entry's id, from list_timeline, search or upcoming.");

/** What an entry is called in an answer: its title, else its first line, else its kind. */
const entryName = (entry: Pick<TimelineEntry, "kind" | "title" | "body">) => {
  const first = entry.body
    ?.split("\n")
    .find((line) => line.trim())
    ?.trim();
  const name = entry.title?.trim() || first || entryKind[entry.kind];
  return name.length > 80 ? `${name.slice(0, 79)}…` : name;
};

type Loaded = Exclude<Awaited<ReturnType<typeof loadGroup>>, AppError>;
const entryWhen = (entry: Pick<TimelineEntry, "occurredAt" | "allDay">, ctx: ToolContext, loaded: Loaded) =>
  whenText(new Date(entry.occurredAt).toISOString(), {
    now: ctx.now,
    locale: "en-US",
    timeZone: loaded.timeZone,
    allDay: !!entry.allDay,
  });

/** Run one edit, then answer with what changed (`detail`) and a link to the entry. */
const carryOutEdit = async (
  ctx: ToolContext,
  action: { type: "appendToEntry" | "updateEntry"; entryId: string } & Record<string, unknown>,
  what: string,
  detail: (before: TimelineEntry | null, after: TimelineEntry, loaded: Loaded) => string | null,
): Promise<ToolOutput | AppError> => {
  const loaded = await loadGroup(ctx);
  if (isError(loaded)) return loaded;
  const before = await timelineEntryService.getById(asMember(ctx), action.entryId);
  // An entry already dated ahead (a note stored before notes became past-only) takes no more text.
  if (
    action.type === "appendToEntry" &&
    !isError(before) &&
    before &&
    isTooFarAhead(before.kind, new Date(before.occurredAt).toISOString(), ctx.now, DEVICE_FUTURE_SKEW_MS)
  )
    return futureNoteRefusal(before.kind);
  const res = withNoteRefusal(
    await assistantActionService.run(asMember(ctx), ctx.groupId, [action], {
      via: ctx.clientName,
      now: ctx.now,
    }),
    isError(before) ? undefined : before?.kind,
  );
  if (isError(res)) return res;
  const after = await timelineEntryService.getById(asMember(ctx), action.entryId);
  if (isError(after)) return after;
  if (!after) return newError({ code: "assistantActionService:entryNotFound" });

  const preview: ActionPreview = {
    title: entryName(after),
    detail: detail(isError(before) ? null : before, after, loaded),
    when: entryWhen(after, ctx, loaded),
  };
  const url = linkTo(ctx.origin, entryPath(ctx.groupId, after));
  const line = [preview.title, preview.detail, preview.when].filter(Boolean).join(" · ");
  return {
    text: [`${what}: ${line}`, url].join("\n"),
    structured: { preview, entryIds: [after.id], url },
  };
};

export const appendToEntry = defineTool({
  name: "append_to_entry",
  title: "Add to a note, event or lab results",
  description: `Add lines at the end of an existing note's, event's or lab results entry's text (say, questions for an upcoming visit; notes and lab results are for what has happened), leaving what's there as it is. Each line is a paragraph or a bullet; runs of bullets make one list. At most ${ENTRY_APPEND_LIMITS.lines} lines and ${ENTRY_APPEND_LIMITS.characters.toLocaleString("en-US")} characters. Anyone with the entry open sees the lines arrive. Ask the member before calling.`,
  scope: "readWrite",
  input: z.object({
    entryId: entryIdInput,
    lines: appendLineZSchema
      .array()
      .min(1)
      .max(ENTRY_APPEND_LIMITS.lines)
      .describe("The lines to add, in order."),
  }),
  annotations: WRITE_ANNOTATIONS,
  handler: ({ entryId, lines }, ctx) =>
    carryOutEdit(ctx, { type: "appendToEntry", entryId, lines }, "Added to", () =>
      lines.length === 1 ? "1 line" : `${lines.length} lines`,
    ),
});

export const updateEntry = defineTool({
  name: "update_entry",
  title: "Change a note's, event's or lab results' title or time, or add lab values",
  description: `Change an existing note's, event's or lab results entry's title, its time, or both (an event's end moves with its start; a note's or lab results entry's time can't be moved into the future, since they're for what has happened). Its text is left alone: use append_to_entry to add to it. A lab results entry that has no values yet can be given them (results); ones already there are never changed. ${LAB_RESULTS_TEXT}`,
  scope: "readWrite",
  input: z.object({
    entryId: entryIdInput,
    title: updateEntryActionZSchema.shape.title.describe("The new title."),
    occurredAt: updateEntryActionZSchema.shape.occurredAt.describe(
      "The new time (ISO 8601 with an offset, best in the recipient's time zone). All day: the start of that day.",
    ),
    results: updateEntryActionZSchema.shape.results.describe(LAB_RESULTS_INPUT_TEXT),
  }),
  annotations: OVERWRITE_ANNOTATIONS,
  handler: (input, ctx) =>
    carryOutEdit(ctx, { type: "updateEntry", ...input }, "Updated", (before, after, loaded) => {
      const added = input.results ? valuesAdded(input.results.length) : null;
      if (!before) return added;
      const changes = [
        added,
        before.title !== after.title ? `renamed from ${entryName(before)}` : null,
        new Date(before.occurredAt).getTime() !== new Date(after.occurredAt).getTime()
          ? `moved from ${entryWhen(before, ctx, loaded)}`
          : null,
      ].filter(Boolean);
      const text = changes.join(", ");
      return text ? text.charAt(0).toUpperCase() + text.slice(1) : null;
    }),
});

// ---------------------------------------------------------------------------
// Conditions
// ---------------------------------------------------------------------------

const conditionIdInput = z.uuid().describe("The condition's id, from recipient_profile.");

const END_YEAR_TEXT =
  "The year it ended, such as 2023, for a resolved one. Leave it out when nobody knows, never guess.";
const END_MONTH_TEXT = "The month it ended (1-12); needs a year.";

/** A condition as an answer says it: its name, and what else it has (resolved, since, ended, note, diagnosed by). */
const conditionPreview = async (ctx: ToolContext, c: RecipientCondition): Promise<ActionPreview> => {
  let diagnosedBy: string | null = null;
  if (c.diagnosedById) {
    const provider = await providerService.getById(asMember(ctx), c.diagnosedById);
    if (!isError(provider)) diagnosedBy = provider?.name ?? null;
  }
  const since = conditionSinceWords(c.sinceYear, c.sinceMonth);
  const ended = conditionSinceWords(c.endYear, c.endMonth);
  const bits = [
    c.status === "resolved" ? "Resolved" : "Active",
    since && `since ${since}`,
    ended && `ended ${ended}`,
    c.note?.trim() || null,
    diagnosedBy && `diagnosed by ${diagnosedBy}`,
  ].filter(Boolean);
  return { title: c.name, detail: bits.join(", "), when: "Now" };
};

/** Run one condition action, then answer with the condition as it now stands and a link to the profile. */
const carryOutCondition = async (
  ctx: ToolContext,
  action: ConditionAction,
  what: string,
): Promise<ToolOutput | AppError> => {
  const res = await assistantActionService.run(asMember(ctx), ctx.groupId, [action], {
    via: ctx.clientName,
    now: ctx.now,
  });
  if (isError(res)) return res;
  const id = res.byAction[0]?.[0];
  const condition = id ? await recipientConditionService.getById(asMember(ctx), id) : null;
  if (isError(condition)) return condition;
  if (!condition) return newError({ code: "assistantActionService:conditionNotFound" });

  const preview = await conditionPreview(ctx, condition);
  const url = linkTo(ctx.origin, profilePath(ctx.groupId));
  const line = [preview.title, preview.detail].filter(Boolean).join(" · ");
  return {
    text: [`${what}: ${line}`, url, `Its change shows on the timeline as "via ${ctx.clientName}".`].join(
      "\n",
    ),
    structured: { preview, conditionId: condition.id, url, via: ctx.clientName },
  };
};

export const addCondition = defineTool({
  name: "add_condition",
  title: "Add a condition",
  description:
    "Add a condition to the care recipient's profile, active or already resolved: a name (\"Type 2 diabetes\"), optionally since which year (and month), when a resolved one ended, a short note and the provider who diagnosed it (an id from the provider directory; a lab can't be the one who diagnosed it). It also clears \"no known conditions\" and adds a line to the timeline. Check recipient_profile first so you don't add one that's already there. Ask the member before calling.",
  scope: "readWrite",
  input: z.object({
    ...shapeOf(addConditionActionZSchema),
    name: addConditionActionZSchema.shape.name.describe("The condition, in plain words."),
    status: addConditionActionZSchema.shape.status.describe(
      "active (the default) or resolved (over: it goes under Past).",
    ),
    sinceYear: addConditionActionZSchema.shape.sinceYear.describe("The year it started, such as 2015."),
    sinceMonth: addConditionActionZSchema.shape.sinceMonth.describe(
      "The month it started (1-12); needs a year.",
    ),
    endYear: addConditionActionZSchema.shape.endYear.describe(END_YEAR_TEXT),
    endMonth: addConditionActionZSchema.shape.endMonth.describe(END_MONTH_TEXT),
    diagnosedById: addConditionActionZSchema.shape.diagnosedById.describe("The diagnosing provider's id."),
  }),
  annotations: WRITE_ANNOTATIONS,
  handler: (input, ctx) => carryOutCondition(ctx, { type: "addCondition", ...input }, "Added condition"),
});

export const updateCondition = defineTool({
  name: "update_condition",
  title: "Change a condition",
  description: `Change an existing condition's name, status (${CONDITION_STATUSES.join(" or ")}: "active" brings a resolved one back and clears its end), since, end, note or diagnosing provider (a lab can't be the one who diagnosed it). What you leave out stays; null clears an optional one. Use a condition's id from recipient_profile. To mark one over, resolve_condition is simpler. Ask the member before calling.`,
  scope: "readWrite",
  input: z.object({
    ...shapeOf(updateConditionActionZSchema),
    conditionId: conditionIdInput,
    endYear: updateConditionActionZSchema.shape.endYear.describe(END_YEAR_TEXT),
    endMonth: updateConditionActionZSchema.shape.endMonth.describe(END_MONTH_TEXT),
  }),
  annotations: OVERWRITE_ANNOTATIONS,
  handler: (input, ctx) => carryOutCondition(ctx, { type: "updateCondition", ...input }, "Updated condition"),
});

export const resolveCondition = defineTool({
  name: "resolve_condition",
  title: "Resolve a condition",
  description:
    "Mark a condition resolved: it moves to Past on the profile, with when it ended if known, and a line on the timeline. Use a condition's id from recipient_profile. Ask the member before calling.",
  scope: "readWrite",
  input: z.object({
    ...shapeOf(resolveConditionActionZSchema),
    conditionId: conditionIdInput,
    endYear: resolveConditionActionZSchema.shape.endYear.describe(END_YEAR_TEXT),
    endMonth: resolveConditionActionZSchema.shape.endMonth.describe(END_MONTH_TEXT),
  }),
  annotations: OVERWRITE_ANNOTATIONS,
  handler: (input, ctx) =>
    carryOutCondition(ctx, { type: "resolveCondition", ...input }, "Resolved condition"),
});
