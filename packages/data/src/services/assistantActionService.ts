import type {
  AddLabResultsAction,
  AssistantAction,
  ConditionAction,
  DoseDetails,
  DoseRecordInput,
  DoseSlot,
  DueDose,
  DueMedication,
  HistoryPass,
  IntervalRule,
  EntryEditAction,
  BatchDose,
  SheetDosePlanned,
  TimelineEntry,
  TimelineEntryCreateInput,
  TimelineEntryUpdateInput,
  Tx,
} from "../db";
import type { AppError } from "../errors";
import type { ServiceContext } from "./types";

import { z } from "zod";
import { withTransaction } from "../db";
import {
  actionDocument,
  addLabResultsActionZSchema,
  assistantActionZSchema,
  BAD_TODO_LINK_ISSUES,
  conditionActionZSchema,
  canHaveNoteDocument,
  entryEditActionZSchema,
  doseRecord,
  DOSE_STATUSES,
  doseSlotIdFor,
  dueDoses,
  intervalSlotFor,
  intervalWindowMinutes,
  isIntervalPassSlot,
  lastNightSlotFor,
  slotIdReach,
  FALLBACK_TIME_ZONE,
  givenInBatch,
  hasNoSlot,
  isDoseDetails,
  isLabResultsDetails,
  isSymptomDetails,
  medicationsInPass,
  asNeededGivenThen,
  isIntervalTiming,
  nothingAtThatTime,
  nothingLeftToday,
  nutritionDetailsOf,
  passHasNoMedications,
  normalizeSchedule,
  passKeyOf,
  passRoundId,
  scheduleHistory,
  scheduleWithPasses,
  SHEET_DOSE_MARKS_MAX,
  sheetDoseMarkZSchema,
  sheetDoseOutcomes,
  sheetDosePlan,
  timelineEntryContentZSchema,
} from "../db/schema";
import { SYSTEM_USER, isWriterRole } from "../constants";
import { atIndex, isError, newError } from "../errors";
import {
  careGroupMemberModel,
  careRecipientModel,
  medicationModel,
  medicationPassModel,
  providerModel,
  recipientConditionModel,
  timelineEntryMemberModel,
  timelineEntryModel,
} from "../models";
import { rejectError } from "../permissions";
import { invalid } from "./invalid";
import * as entryEventService from "./entryEventService";
import * as entryProviderService from "./entryProviderService";
import * as entryTodoService from "./entryTodoService";
import * as noteDocumentService from "./noteDocumentService";
import * as recipientConditionService from "./recipientConditionService";
import * as symptomTypeService from "./symptomTypeService";
import * as todoService from "./todoService";
import * as timelineEntryService from "./timelineEntryService";
import { appendNoteSection, encodeNoteDoc, noteDocFromText, toBase64 } from "../domain/live-notes/noteYjs";
import {
  DEVICE_FUTURE_SKEW_MS,
  FUTURE_DATE_MESSAGE,
  isTooFarAhead,
  addDays,
} from "../domain/core/entryTiming";
import { dayInZone, startOfDay } from "../domain/core/zonedDay";
import { dueFeedWindow, isDueFeedMedication } from "../domain/medications/dueFeed";
import type { NoteMention, NoteSectionLine } from "../domain/live-notes/noteYjs";

// Carrying out assistant actions on the server: the twin of
// the device's `runActions` (lib/assistant/quickEntry.sync.ts), for a
// member's own AI assistant through /mcp. The whole batch is checked first
// (the action schemas, no future time on a past-only kind against the
// server's clock, the writer role, live medications not stopped by the
// dose's day, live providers, a pass's doses planned with `givenInBatch`),
// then written in ONE transaction through the services, which check
// everything again. A refusal anywhere writes nothing and names the action
// (`meta.index`; null when it's the whole batch). Entries and todos are the
// member's own (author, permissions, filters), carrying `via`: the
// assistant's name.
//
// Edits ride the same batch: `appendToEntry` adds lines at
// the end of a live note's or event's document (one `note_update`, the
// member its author), and `updateEntry` changes its title or time, or gives a
// lab results entry with no values its first ones, through the entry service.
// Either works on any live note, event or lab results in the group, as the
// member can in the app; another group's id reads as not found. Edits don't
// set `via`: it says who created a row.
//
// Conditions ride it too: `addCondition`, `updateCondition`
// and `resolveCondition` go through `recipientConditionService` (its rules,
// refusals and condition change entries; the change entry carries `via`).
// Another group's condition id reads as not found.

export type RunOptions = {
  /** The assistant the batch came through ("Claude"): stored on every entry and todo. */
  via: string;
  /** The server's clock (tests pin it). */
  now?: Date;
  /**
   * Events every entry the batch adds is linked to (a connector's, never an
   * uploaded action's): live events of the group, at most `EVENT_LINKS_MAX`.
   * A dose already logged is left as it was, unlinked.
   */
  eventIds?: readonly string[];
};

/** The most events a batch's entries are linked to. */
export const EVENT_LINKS_MAX = 10;

export type RunResult = {
  /** Every entry (and todo) written, in order (a pass writes one per medication). */
  ids: string[];
  /** Each action's entries (an `addTodo`'s todo), in the actions' order. */
  byAction: string[][];
  /** Of `ids`, the doses a repeat `logDose` (same slot, answer, amount and note) found and left alone. */
  alreadyLogged: string[];
};

type EntryPlan = {
  type: "entry";
  input: TimelineEntryCreateInput;
  /** A note's, event's or lab results' live document: its text, with its providers mentioned. */
  document?: { text: string | null; mentions: NoteMention[] };
  providerIds: string[];
};
/** A repeat `logDose`: the same dose already there, written again by nobody. */
type LoggedDose = { type: "logged"; id: string };
type EditPlan =
  | { type: "append"; entryId: string; lines: NoteSectionLine[] }
  | { type: "update"; entryId: string; patch: TimelineEntryUpdateInput };
type ConditionPlan =
  | { type: "addCondition"; input: Parameters<typeof recipientConditionService.create>[1] }
  | { type: "updateCondition"; id: string; patch: Parameters<typeof recipientConditionService.update>[2] }
  | { type: "resolveCondition"; id: string };
/** A todo, and the event it's linked to by a link row. */
type TodoPlan = { input: Parameters<typeof todoService.create>[1]; entryId: string | null };
type Plan =
  | { index: number; rows: (EntryPlan | LoggedDose)[] }
  | { index: number; todo: TodoPlan }
  | { index: number; edit: EditPlan }
  | { index: number; condition: ConditionPlan };

const isEditPlan = (plan: TodoPlan | EditPlan | ConditionPlan): plan is EditPlan =>
  "type" in plan && (plan.type === "append" || plan.type === "update");
const isConditionPlan = (plan: TodoPlan | EditPlan | ConditionPlan): plan is ConditionPlan =>
  "type" in plan &&
  (plan.type === "addCondition" || plan.type === "updateCondition" || plan.type === "resolveCondition");

/** What `run` carries out: quick entry's actions, and the lab results, edits and conditions only the server makes. */
const runnableActionZSchema = z.discriminatedUnion("type", [
  ...assistantActionZSchema.options,
  addLabResultsActionZSchema,
  ...entryEditActionZSchema.options,
  ...conditionActionZSchema.options,
]);

type Setting = {
  groupId: string;
  recipientId: string;
  timeZone: string;
  now: Date;
  /** Slot ids this batch has planned: its rows aren't in Postgres yet. */
  usedDoseIds: Set<string>;
  /** The doses this batch has planned, logged or a pass's, which a later pass is planned with (`givenInBatch`). */
  plannedDoses: BatchDose[];
  /** The entries this batch has planned values for: theirs aren't in Postgres yet either. */
  filledEntryIds: Set<string>;
};

/** The content an action writes (a pass's doses and a todo are planned apart). */
const contentOf = (
  action: Exclude<AssistantAction, { type: "givePass" | "addTodo" }> | AddLabResultsAction,
  timeZone: string,
) => {
  switch (action.type) {
    case "logVital":
      return {
        kind: "vital",
        occurredAt: action.occurredAt,
        timeZone,
        body: action.note ?? null,
        details: { readings: action.readings },
      };
    case "logSymptom":
      return {
        kind: "symptom",
        occurredAt: action.occurredAt,
        timeZone,
        body: action.note ?? null,
        details: { name: action.name, severity: action.severity ?? null },
      };
    case "logNutrition":
      return {
        kind: "nutrition",
        title: action.title ?? null,
        occurredAt: action.occurredAt,
        timeZone,
        body: action.note ?? null,
        details: nutritionDetailsOf(action),
      };
    case "logDose":
      return {
        kind: "dose",
        occurredAt: action.occurredAt,
        timeZone,
        details: {
          medicationId: action.medicationId,
          status: action.status,
          ...(action.amount && { amount: action.amount }),
          ...(action.note && { note: action.note }),
        },
      };
    case "addNote":
      return {
        kind: "note",
        title: action.title ?? null,
        occurredAt: action.occurredAt,
        timeZone,
        details: null,
      };
    case "addLabResults":
      return {
        kind: "labResults",
        title: action.title ?? null,
        occurredAt: action.occurredAt,
        timeZone,
        details: action.results ? { results: action.results } : null,
        ...(action.allDay && { allDay: true }),
      };
    case "addEvent":
      return {
        kind: "event",
        title: action.title,
        occurredAt: action.occurredAt,
        timeZone: action.timeZone,
        details: null,
        ...(action.allDay && { allDay: true }),
        ...(action.endsAt && { endsAt: action.endsAt }),
        ...(action.place && { place: action.place }),
      };
  }
};

const future = (kind: string, occurredAt: string, now: Date) =>
  isTooFarAhead(kind, occurredAt, now, DEVICE_FUTURE_SKEW_MS)
    ? invalid("assistantActionService:invalid", [{ path: ["occurredAt"], message: FUTURE_DATE_MESSAGE }])
    : null;

/** Postgres timestamptz text → ISO 8601, so the due-doses core compares like with like. */
const toIso = (value: string) => new Date(value).toISOString();

/**
 * The medications `dueDoses` and `lastAnswers` read: every one not deleted,
 * whatever its status (`isDueFeedMedication`: a stopped one's doses answered
 * the rounds of an interval med time). The device's `dueMedicationsQuery`
 * takes the same ones, so both find the same rounds and slot ids.
 */
const dueMedicationsOf = (medications: readonly DueMedication[]): DueMedication[] =>
  medications
    .filter(isDueFeedMedication)
    .map((m) => ({ ...m, createdAt: m.createdAt ? toIso(m.createdAt) : null }));

/**
 * The medication a dose at `occurredAt` is of: one the member can see in the
 * group, live, and current or not yet stopped on the dose's day in the
 * recipient's zone; or why not. A stopped one takes doses up to and including
 * the day it stopped, or, when that isn't known, on any day before today.
 */
const doseMedication = async (
  ctx: ServiceContext,
  tx: Tx,
  { groupId, timeZone, now }: Setting,
  id: string,
  occurredAt: string,
) => {
  const medication = await medicationModel.getById(id, { ...ctx, tx });
  if (isError(medication)) return medication;
  if (!medication || medication.groupId !== groupId)
    return newError({ code: "assistantActionService:medicationGone" });
  if (medication.status === "current") return medication;
  const { name, stoppedOn } = medication;
  const day = dayInZone(new Date(occurredAt), timeZone);
  if (stoppedOn ? day <= stoppedOn : day < dayInZone(now, timeZone)) return medication;
  return newError({
    code: "assistantActionService:medicationStopped",
    message: stoppedOn
      ? `${name} stopped on ${stoppedOn}. Doses can be logged up to that day.`
      : `${name} has stopped. Only doses from before today can be logged.`,
  });
};

/**
 * A pass given by name at `occurredAt` (`givenInBatch`): one dose per open slot
 * of the round that moment is for, given then, as one round (joining one
 * already started), as the device plans it. An as-needed one: a dose of each
 * of its current medications at that moment, in one round, whatever the time.
 * Refused with nothing to give: the round is done (or this batch has given it
 * already), or on an interval none is near or a dose wouldn't answer it.
 */
const passDoses = async (
  ctx: ServiceContext,
  tx: Tx,
  setting: Setting,
  action: Extract<AssistantAction, { type: "givePass" }>,
): Promise<EntryPlan[] | AppError> => {
  const { groupId, timeZone } = setting;
  const when = new Date(action.occurredAt);
  const refused = future("dose", action.occurredAt, setting.now);
  if (refused) return refused;

  const filter = { groupId: { type: "eq" as const, value: groupId } };
  const pass = await medicationPassModel.getById(action.passId, { ...ctx, tx });
  if (isError(pass)) return pass;
  if (!pass || pass.groupId !== groupId) return newError({ code: "assistantActionService:passGone" });
  // An as-needed round's dose ids are random, so no slot id locks it: hold its Med time and
  // minute to the transaction's end before reading the doses, so a simultaneous run giving
  // it waits, then reads this round and gives nothing more.
  if (pass.timing?.type === "asNeeded") {
    const minute = new Date(Math.floor(when.getTime() / 60_000) * 60_000).toISOString();
    const locked = await timelineEntryModel.lockId(`pass:${pass.id}@${minute}`, tx);
    if (isError(locked)) return locked;
  }

  const [medications, passes] = await Promise.all([
    // Every row: a page stops at 100 (B-986).
    medicationModel.list({ ...ctx, tx, filter }),
    medicationPassModel.list({ ...ctx, tx, filter, includeDeleted: true }),
  ]);
  if (isError(medications)) return medications;
  if (isError(passes)) return passes;
  // The due feed (`dueFeedWindow`): doses from the start of the day before (yesterday's
  // slots answer as today's do), the answers before then and the schedule changes.
  const feed = dueFeedWindow(dayInZone(when, timeZone), timeZone);
  const doses = await dosesSince(ctx, tx, groupId, feed.answersBefore.toISOString());
  if (isError(doses)) return doses;
  const dueMedications = dueMedicationsOf(medications.data);
  const lastAnswers = await lastAnswersOf(ctx, tx, groupId, dueMedications, passes.data, feed);
  if (isError(lastAnswers)) return lastAnswers;
  const changes = await timelineEntryService.scheduleChanges(
    { ...ctx, tx },
    { groupId, from: feed.changesFrom.toISOString() },
  );
  if (isError(changes)) return changes;

  const { round, writes } = givenInBatch(
    {
      medications: dueMedications,
      passes: passes.data,
      doses,
      lastAnswers,
      changes,
      now: when,
      timeZone,
    },
    passes.data,
    action.passId,
    setting.plannedDoses,
  );
  const nothingLeft = () =>
    newError({
      code: "assistantActionService:nothingLeft",
      message:
        pass.timing?.type === "asNeeded"
          ? asNeededGivenThen(pass.name)
          : isIntervalTiming(pass.timing)
            ? nothingAtThatTime(pass.name)
            : nothingLeftToday(pass.name),
    });
  // Writes first: one from due can have doses to give with no round today or tomorrow.
  if (!writes.length && !round) {
    // Only current ones: a stopped medication fed for its doses leaves its med time empty.
    const scheduled = dueMedications.flatMap((m) => {
      const schedule = normalizeSchedule(m.schedule);
      return schedule && m.status === "current" ? [{ ...m, schedule }] : [];
    });
    // Medications but no round today or tomorrow: not an empty pass.
    if (medicationsInPass(scheduled, pass.id).length) return nothingLeft();
    return newError({
      code: "assistantActionService:passEmpty",
      message: passHasNoMedications(pass.name),
    });
  }
  if (!writes.length) return nothingLeft();
  const seen = new Set(doses.map((dose) => dose.id));
  // Each medication's slot ids as its schedule reads through its med time: as needed, none (random ids).
  const reach = new Map(
    dueMedications.map((m) => [m.id, slotIdReach(scheduleWithPasses(m.schedule, passes.data))]),
  );
  const ids = await slotDoseIds(tx, setting, writes, pass.time, seen, (dose) => reach.get(dose.medicationId));
  if (isError(ids)) return ids;
  const rows: EntryPlan[] = [];
  for (const [i, { occurredAt, slotAt: _, ...details }] of writes.entries()) {
    const id = ids[i];
    if (!id) continue;
    rows.push({
      type: "entry",
      input: { id, groupId, recipientId: setting.recipientId, kind: "dose", occurredAt, timeZone, details },
      providerIds: [],
    });
  }
  if (!rows.length) return nothingLeft();
  return rows;
};

/**
 * The ids a Given all's doses take, in `doses`' order: each its slot's
 * (`doseSlotIdFor`; none for one `reachOf` says has no slot), unless a row in Postgres has it, live or deleted, or this
 * batch already used it (an earlier dose in `doses` included); then a random
 * one, so a dose logged again after an Undo is a new row. Null when another run
 * or upload answered this slot after this plan read the doses (`seen`): given,
 * skipped or refused, it is already answered. An id holds its answer, so the ids
 * of every answer are locked, to the end of the transaction: a simultaneous
 * first write of any waits, or is waited for and seen. Set-based
 * (B-1051): every lock in one statement, then one read of the rows holding the
 * ids, never a lock and a read per medication.
 */
const slotDoseIds = async (
  tx: Tx,
  { timeZone, usedDoseIds }: Setting,
  doses: readonly Parameters<typeof doseSlotIdFor>[0][],
  passTime: string,
  seen: ReadonlySet<string>,
  reachOf: (dose: Parameters<typeof doseSlotIdFor>[0]) => { noSlot?: boolean } | undefined = () => undefined,
): Promise<(string | null)[] | AppError> => {
  // Only an interval slot's dose has its moment: its id keys by it. An as-needed one has no slot.
  const idFor = (dose: Parameters<typeof doseSlotIdFor>[0]) =>
    doseSlotIdFor(dose, { timeZone, passTime, byMoment: !!dose.slotAt, noSlot: reachOf(dose)?.noSlot });
  const slotIds = doses.map(idFor);
  const answerIds = doses.map((dose) => DOSE_STATUSES.flatMap((status) => idFor({ ...dose, status }) ?? []));
  const wanted = [...new Set(answerIds.filter((_, i) => slotIds[i] && !usedDoseIds.has(slotIds[i])).flat())];
  if (!wanted.length) return slotIds.map(() => crypto.randomUUID());
  const locked = await timelineEntryModel.lockIds(wanted, tx);
  if (isError(locked)) return locked;
  const taken = await timelineEntryModel.list({
    authUser: SYSTEM_USER,
    tx,
    includeDeleted: true,
    filter: { id: { type: "inArray", value: wanted } },
  });
  if (isError(taken)) return taken;
  const rows = new Map(taken.data.map((row) => [row.id, row]));
  const isNew = (id: string) => rows.get(id)?.deletedAt === null && !seen.has(id);
  return slotIds.map((slotId, i) => {
    if (!slotId || usedDoseIds.has(slotId)) return crypto.randomUUID();
    if (answerIds[i]!.some(isNew)) return null;
    if (rows.has(slotId)) return crypto.randomUUID();
    usedDoseIds.add(slotId);
    return slotId;
  });
};

type SlotName = { passId: string | null; scheduledFor: string };

/**
 * Whether a `logDose` says what a recorded dose says. An amount or note left
 * out states nothing different, so it matches whatever is recorded: a retry
 * with identical arguments always repeats, and a bare call doesn't double a
 * dose whose amount came from its slot. One given must equal the recorded one.
 */
const saysTheSame = (
  { amount, note }: Pick<Extract<AssistantAction, { type: "logDose" }>, "amount" | "note">,
  recorded: Pick<DoseDetails, "amount" | "note">,
) => (!amount || amount === recorded.amount) && (!note || note === recorded.note);

/** A dose as `dosesSince` reads it. */
type RecordedDose = DueDose & { details: DoseDetails };

/** An id no stored dose has (not a UUID), for the dose being planned. */
const PLANNED_DOSE_ID = "planned";

/**
 * The recorded dose a `logDose` at `when` repeats, on an interval counted from
 * when given, or undefined. Its rounds hang on the doses already there, so
 * sharing a round says nothing: a dose hours later answers the same open one.
 * A repeat is of a dose saying the same (`saysTheSame`) less than the
 * interval's window away, either side: two so near never each answer a round
 * of one medication's own chain. In a Med time's shared rounds they can: when
 * each does (`answersOwnRound`), they are two doses, unless at the very same
 * moment. The nearest wins, then the one saying exactly the same.
 */
const repeatedGivenDose = (
  candidates: readonly RecordedDose[],
  action: Extract<AssistantAction, { type: "logDose" }>,
  when: Date,
  windowMinutes: number,
  answersOwnRound: (dose: RecordedDose) => boolean,
) => {
  const off = (d: RecordedDose) => Math.abs(new Date(d.occurredAt).getTime() - when.getTime());
  const differs = ({ details }: RecordedDose) =>
    Number((action.amount || null) !== (details.amount || null)) +
    Number((action.note || null) !== (details.note || null));
  return candidates
    .filter(
      (d) =>
        saysTheSame(action, d.details) &&
        off(d) < windowMinutes * 60_000 &&
        (off(d) === 0 || !answersOwnRound(d)),
    )
    .sort((a, b) => off(a) - off(b) || differs(a) - differs(b))[0];
};

/**
 * The scheduled slot a `logDose` is for, as a named dose finds its own: the
 * medication's nearest slot within the window, answered or not, else last
 * night's (`lastNightSlotFor`); for an
 * interval, the instance the dose would answer, else the answered one it
 * comes after (`intervalSlotAt`). With one, the dose names it and takes its id
 * (`doseSlotIdFor`, with the schedule's `slotIdReach`: an interval dose's is
 * keyed by its instance's moment). A medication in an interval med time is read
 * through it (`scheduleWithPasses`), with the group's others: they share its
 * rounds. A repeat is the same
 * answer for the slot with the same amount and note (`saysTheSame`): it is the
 * dose already there (`logged`). The same answer saying something different is
 * a real extra dose: it still names the slot, so its own retry is a repeat, on
 * a random id, as is a new dose after an Undo left the id on a deleted row.
 * Null for no slot (as needed, unknown, or off schedule): the dose stays as it came.
 * A stopped medication's is the slot it had on the dose's day
 * (`scheduleHistory`); none on a day it wasn't taken, from its stop day on, so
 * a dose then is never read as a repeat of the last one before it.
 * On an interval counted from when given, a repeat is told by its time, not by
 * its slot (`repeatedGivenDose`), so doses logged in any order are all kept;
 * one too early for any round has no slot, but is still checked for a repeat.
 * The id's lock is taken before the doses are read and held to the end of the
 * transaction, so two simultaneous calls make one dose.
 */
const scheduledDose = async (
  ctx: ServiceContext,
  tx: Tx,
  setting: Setting,
  medication: DueMedication,
  action: Extract<AssistantAction, { type: "logDose" }>,
): Promise<{ logged: string } | { id: string; named: SlotName } | null | AppError> => {
  const { groupId, timeZone, usedDoseIds } = setting;
  // Checked here, not by finding no slot: a day before the change to either still has the old schedule's.
  if (hasNoSlot(medication.schedule)) return null;
  const when = new Date(action.occurredAt);
  const filter = { groupId: { type: "eq" as const, value: groupId } };
  // Every row: a page stops at 100, deleted passes counted (B-987).
  const passes = await medicationPassModel.list({
    ...ctx,
    tx,
    filter,
    includeDeleted: true,
  });
  if (isError(passes)) return passes;
  const schedule = scheduleWithPasses(medication.schedule, passes.data);
  const today = dayInZone(when, timeZone);
  const feed = dueFeedWindow(today, timeZone);
  let dueMedications: DueMedication[] = [medication];
  // A round is read over every medication in its med time.
  if (passes.data.some((p) => p.timing)) {
    const medications = await medicationModel.list({ ...ctx, tx, filter });
    if (isError(medications)) return medications;
    dueMedications = dueMedicationsOf(medications.data);
  }
  const changes = await timelineEntryService.scheduleChanges(
    { ...ctx, tx },
    { groupId, from: feed.changesFrom.toISOString() },
  );
  if (isError(changes)) return changes;
  const stopped = medication.status !== "current";
  const history = scheduleHistory({ medication, passes: passes.data, changes, timeZone });
  if (stopped && !history.takenOn(today)) return null;
  const [spanThen] = history.intervalsBetween(when.getTime(), when.getTime() + 1);
  // The interval rule at the dose's moment, else (on none then) the one `intervalSlotFor` reads it by.
  const ruleThen = spanThen?.rule ?? schedule;
  const givenRule = ruleThen.type === "interval" && ruleThen.from === "given" ? ruleThen : null;
  const givenThen = !!spanThen && !!givenRule;
  const lastAnswers = await lastAnswersOf(ctx, tx, groupId, dueMedications, passes.data, feed);
  if (isError(lastAnswers)) return lastAnswers;
  const slotsWith = (doses: readonly DueDose[]) => {
    const due = dueDoses({
      medications: dueMedications,
      passes: passes.data,
      doses,
      lastAnswers,
      changes,
      now: when,
      timeZone,
      withStopped: stopped,
    });
    return { ...due, matched: due.matched.filter((s) => s.medication.id === medication.id) };
  };
  const readDoses = () =>
    dosesSince(ctx, tx, groupId, startOfDay(addDays(today, -2), timeZone).toISOString());

  let slot: DoseSlot | null;
  if (schedule.type === "interval") {
    // An interval's instances hang on the doses: read them, then see which one this dose answers.
    const doses = await readDoses();
    if (isError(doses)) return doses;
    slot = intervalSlotFor(slotsWith, doses, schedule, action, when);
  } else {
    const due = slotsWith([]);
    const off = (at: string) => Math.abs(new Date(at).getTime() - when.getTime());
    // A round from before its med time went back to a clock time isn't one of its slots.
    slot = due.matched
      .filter((s) => !isIntervalPassSlot(s) && off(s.at) <= due.windowMinutes * 60_000)
      .reduce<DoseSlot | null>((best, s) => (!best || off(s.at) < off(best.at) ? s : best), null);
    if (!slot && lastNightSlotFor(due, medication.id, when)) {
      // Last night's, unless a dose hours before answered it: this one is then a dose of its own.
      const doses = await readDoses();
      if (isError(doses)) return doses;
      slot = lastNightSlotFor(slotsWith(doses), medication.id, when);
    }
  }
  const repeatOf = (
    rule: IntervalRule,
    doses: readonly RecordedDose[],
    candidates: readonly RecordedDose[],
  ) => {
    const planned: DueDose = {
      id: PLANNED_DOSE_ID,
      occurredAt: when.toISOString(),
      details: {
        medicationId: medication.id,
        status: action.status,
        scheduledFor: null,
        passId: schedule.type === "interval" ? (schedule.passId ?? null) : null,
      },
    };
    const answering = new Set(slotsWith([...doses, planned]).matched.map((s) => s.dose?.id));
    return repeatedGivenDose(
      candidates,
      action,
      when,
      intervalWindowMinutes(rule.everyMinutes),
      (d) => answering.has(PLANNED_DOSE_ID) && answering.has(d.id),
    );
  };
  const sameStatus = (doses: readonly RecordedDose[]) =>
    doses.filter((d) => d.details.medicationId === medication.id && d.details.status === action.status);
  if (!slot) {
    if (!givenRule || !givenThen) return null;
    // No slot id to lock: its day's, as a sheet's interval marks do (`logPastDoses`).
    const locked = await timelineEntryModel.lockDoseSlot(`${medication.id}:${today}:interval`, tx);
    if (isError(locked)) return locked;
    const doses = await readDoses();
    if (isError(doses)) return doses;
    const repeated = repeatOf(givenRule, doses, sameStatus(doses));
    return repeated ? { logged: repeated.id } : null;
  }

  const named: SlotName = { passId: slot.passId, scheduledFor: slot.time };
  const passTime = passes.data.find((p) => p.id === slot.passId && !p.deletedAt)?.time;
  // The slot's kind, as it was then: a clock slot from before its med time became an interval keeps its id.
  const slotSchedule = slot.medication.schedule;
  const reach = { timeZone, passTime, ...slotIdReach(slotSchedule) };
  const slotId = doseSlotIdFor(
    { medicationId: medication.id, status: action.status, occurredAt: when, slotAt: slot.at, ...named },
    reach,
  )!;
  // This batch's rows aren't in Postgres to compare: each action is its own dose.
  if (usedDoseIds.has(slotId)) return { id: crypto.randomUUID(), named };
  const locked = await timelineEntryModel.lockId(slotId, tx);
  if (isError(locked)) return locked;

  const doses = await readDoses();
  if (isError(doses)) return doses;
  const sameSlot = (s: DoseSlot) =>
    slotSchedule.type === "interval" ? s.at === slot.at : s.day === slot.day && s.time === slot.time;
  const answer = slotsWith(doses).matched.find(sameSlot)?.dose;
  // The slot's doses with this answer: the one answering it first, then any extra ones naming it.
  const sameAnswer = doses.filter(
    (d) =>
      (d.id === answer?.id && d.details.status === action.status) ||
      doseSlotIdFor({ ...d.details, occurredAt: d.occurredAt }, reach) === slotId,
  );
  sameAnswer.sort((a, b) => Number(b.id === answer?.id) - Number(a.id === answer?.id));
  const repeated = givenRule
    ? repeatOf(givenRule, doses, givenThen ? sameStatus(doses) : sameAnswer)
    : sameAnswer.find((d) => saysTheSame(action, d.details));
  if (repeated) return { logged: repeated.id };
  if (sameAnswer.length) return { id: crypto.randomUUID(), named };
  const taken = await timelineEntryModel.getById(slotId, {
    authUser: SYSTEM_USER,
    tx,
    includeDeleted: true,
  });
  if (isError(taken)) return taken;
  if (taken) return { id: crypto.randomUUID(), named };
  usedDoseIds.add(slotId);
  return { id: slotId, named };
};

/**
 * `dueDoses`' `lastAnswers` for these medications over the due feed's window
 * (`dueFeedWindow`): before `answersBefore`, each interval one's doses from its
 * latest sure answer on (one in an interval med time by that med time's rule),
 * with every not-deleted medication's doses from `dosesFrom`.
 */
const lastAnswersOf = (
  ctx: ServiceContext,
  tx: Tx,
  groupId: string,
  medications: readonly DueMedication[],
  passes: readonly Pick<HistoryPass, "id" | "timing">[],
  { answersBefore, dosesFrom }: Pick<ReturnType<typeof dueFeedWindow>, "answersBefore" | "dosesFrom">,
): Promise<DueDose[] | AppError> =>
  timelineEntryService.lastAnswers(
    { ...ctx, tx },
    {
      groupId,
      medications: medications.map((m) => ({ ...m, schedule: scheduleWithPasses(m.schedule, passes) })),
      before: answersBefore.toISOString(),
      dosesFrom: dosesFrom.toISOString(),
    },
  );

/** The group's live doses from `from` on, as the due-doses core reads them. */
const dosesSince = async (ctx: ServiceContext, tx: Tx, groupId: string, from: string) => {
  const doses: (DueDose & { details: DoseDetails })[] = [];
  let cursor: string | null = null;
  do {
    const page = await timelineEntryModel.listPage({
      ...ctx,
      tx,
      filter: {
        groupId: { type: "eq", value: groupId },
        kind: { type: "eq", value: "dose" },
        occurredAt: { type: "gte", value: from },
      },
      cursor,
      limit: 500,
    });
    if (isError(page)) return page;
    for (const entry of page.data)
      if (isDoseDetails(entry.details))
        doses.push({
          id: entry.id,
          occurredAt: toIso(entry.occurredAt),
          details: entry.details,
          createdBy: entry.createdBy,
        });
    cursor = page.nextCursor;
  } while (cursor);
  return doses;
};

/**
 * An edit's entry: a live note, event or lab results in the group, as the
 * member sees it. One in another group (or none) is `entryNotFound`, never
 * saying it exists; a deleted one, or a symptom, vital or dose, is refused by
 * name. So is paperwork: an assistant reads a paper, and never changes one.
 */
const editableEntry = async (ctx: ServiceContext, tx: Tx, groupId: string, entryId: string) => {
  const entry = await timelineEntryModel.getById(entryId, { ...ctx, tx, includeDeleted: true });
  if (isError(entry)) return entry;
  if (!entry || entry.groupId !== groupId) return newError({ code: "assistantActionService:entryNotFound" });
  if (entry.deletedAt) return newError({ code: "assistantActionService:entryDeleted" });
  if (!canHaveNoteDocument(entry.kind) || entry.kind === "paperwork")
    return newError({ code: "assistantActionService:notEditable" });
  return entry;
};

/** A live condition in the group (read as the system, so another group's reads the same as none), or why not. */
const editableCondition = async (tx: Tx, groupId: string, id: string) => {
  const condition = await recipientConditionModel.getById(id, {
    authUser: SYSTEM_USER,
    tx,
    includeDeleted: true,
  });
  if (isError(condition)) return condition;
  if (!condition || condition.groupId !== groupId)
    return newError({ code: "assistantActionService:conditionNotFound" });
  if (condition.deletedAt) return newError({ code: "assistantActionService:conditionDeleted" });
  return condition;
};

/** A condition action, checked; or why it's refused. The service checks the content and providers as it writes. */
const planCondition = async (
  tx: Tx,
  setting: Setting,
  action: ConditionAction,
): Promise<ConditionPlan | AppError> => {
  const { groupId, recipientId } = setting;
  if (action.type === "addCondition") {
    const { type: _type, ...content } = action;
    return { type: "addCondition", input: { groupId, recipientId, ...content } };
  }
  const condition = await editableCondition(tx, groupId, action.conditionId);
  if (isError(condition)) return condition;
  if (action.type === "resolveCondition") {
    const { endYear, endMonth } = action;
    if (endYear === null && endMonth === null) return { type: "resolveCondition", id: condition.id };
    // A year alone is the whole end (no month left from an earlier one); a month alone goes with the year on file.
    const end = endYear === null ? { endMonth } : { endYear, endMonth };
    return { type: "updateCondition", id: condition.id, patch: { status: "resolved", ...end } };
  }
  const { type: _type, conditionId: _id, ...patch } = action;
  return { type: "updateCondition", id: condition.id, patch };
};

/** Carry out a condition action; the condition's id. */
const writeCondition = async (ctx: ServiceContext, plan: ConditionPlan, via: string) => {
  const opts = { via };
  const written =
    plan.type === "addCondition"
      ? await recipientConditionService.create(ctx, plan.input, opts)
      : plan.type === "updateCondition"
        ? await recipientConditionService.update(ctx, plan.id, plan.patch, opts)
        : await recipientConditionService.resolve(ctx, plan.id, opts);
  if (isError(written)) return written;
  return written ? written.id : rejectError(ctx.authUser);
};

const refuseResults = (message: string) =>
  invalid("assistantActionService:invalid", [{ path: ["results"], message }]);

/**
 * The entry, its row held to the end of `tx`, when it can be given values: lab
 * results with none yet. Read again under the lock, so of two calls at once
 * the second sees the first's values. `seen` is the entry as the member sees
 * it: someone who can't see one never holds its lock.
 */
const entryForResults = async (ctx: ServiceContext, tx: Tx, setting: Setting, seen: TimelineEntry) => {
  if (seen.kind !== "labResults") return refuseResults("Only lab results take values");
  const live = await timelineEntryMemberModel.lockEntryForClaim(seen.id, tx);
  if (isError(live)) return live;
  const entry = await editableEntry(ctx, tx, setting.groupId, seen.id);
  if (isError(entry)) return entry;
  if (isLabResultsDetails(entry.details) || setting.filledEntryIds.has(entry.id))
    return refuseResults("It already has values. People correct them in Caretook.");
  setting.filledEntryIds.add(entry.id);
  return entry;
};

/** An edit, checked; or why it's refused. */
const planEdit = async (
  ctx: ServiceContext,
  tx: Tx,
  setting: Setting,
  action: EntryEditAction,
): Promise<EditPlan | AppError> => {
  const seen = await editableEntry(ctx, tx, setting.groupId, action.entryId);
  if (isError(seen)) return seen;
  if (action.type === "appendToEntry")
    return {
      type: "append",
      entryId: seen.id,
      lines: action.lines.map(({ text, style }) => (style === "bullet" ? { text, style } : { text })),
    };

  const entry = action.results ? await entryForResults(ctx, tx, setting, seen) : seen;
  if (isError(entry)) return entry;
  const patch: TimelineEntryUpdateInput = {};
  if (action.results) patch.details = { results: action.results };
  if (action.title !== undefined) patch.title = action.title;
  if (action.occurredAt !== undefined) {
    const refused = future(entry.kind, action.occurredAt, setting.now);
    if (refused) return refused;
    const from = new Date(entry.occurredAt).getTime();
    const to = new Date(action.occurredAt).getTime();
    patch.occurredAt = new Date(to).toISOString();
    // An end moves with the start, keeping the length.
    if (entry.endsAt) patch.endsAt = new Date(new Date(entry.endsAt).getTime() + to - from).toISOString();
    // A series visit changed on its own ("Only this visit"), as the app does.
    if (entry.seriesId && to !== from) patch.seriesDetached = true;
  }
  if (patch.title !== undefined && entry.seriesId) patch.seriesDetached = true;
  return { type: "update", entryId: entry.id, patch };
};

/** Carry out an edit; its entry's id. */
const writeEdit = async (ctx: ServiceContext, setting: Setting, plan: EditPlan) => {
  const { groupId, now } = setting;
  if (plan.type === "update") {
    const updated = await timelineEntryService.update(ctx, plan.entryId, plan.patch, { now });
    if (isError(updated)) return updated;
    return updated ? plan.entryId : rejectError(ctx.authUser);
  }
  // A document is made first if the entry has none yet (idempotent).
  const doc = await noteDocumentService.create(ctx, { id: plan.entryId, groupId });
  if (isError(doc)) return doc;
  const ydoc = await noteDocumentService.currentDoc(ctx, plan.entryId);
  if (isError(ydoc)) return ydoc;
  const update = appendNoteSection(ydoc, plan.lines);
  ydoc.destroy();
  const stored = await noteDocumentService.appendUpdate(ctx, {
    id: crypto.randomUUID(),
    groupId,
    documentId: plan.entryId,
    data: toBase64(update),
  });
  if (isError(stored)) return stored;
  // Compacted at once (folding in anyone's pending updates), so reads have the text.
  const compacted = await noteDocumentService.compact(plan.entryId, { tx: ctx.tx });
  if (isError(compacted)) return compacted;
  return plan.entryId;
};

/** One action's rows, checked; or why it's refused. */
const planAction = async (
  ctx: ServiceContext,
  tx: Tx,
  setting: Setting,
  input: unknown,
): Promise<(EntryPlan | LoggedDose)[] | TodoPlan | EditPlan | ConditionPlan | AppError> => {
  const parsed = runnableActionZSchema.safeParse(input);
  if (!parsed.success) return invalid("assistantActionService:invalid", parsed.error);
  const action = parsed.data;
  const { groupId, recipientId, timeZone } = setting;

  if (action.type === "appendToEntry" || action.type === "updateEntry")
    return planEdit(ctx, tx, setting, action);
  if (
    action.type === "addCondition" ||
    action.type === "updateCondition" ||
    action.type === "resolveCondition"
  )
    return planCondition(tx, setting, action);
  if (action.type === "givePass") return passDoses(ctx, tx, setting, action);
  // Checked by todoService as it writes (the assignee, the other links);
  // the event here, as todoService checked it (live, in the group, an event).
  if (action.type === "addTodo") {
    const { type: _type, eventId, ...todo } = action;
    if (eventId) {
      const event = await timelineEntryModel.getById(eventId, { ...ctx, tx });
      if (isError(event)) return event;
      if (event?.groupId !== groupId || event.kind !== "event")
        return newError({
          code: "todoService:badLink",
          meta: { issues: [{ ...BAD_TODO_LINK_ISSUES.eventId }] },
        });
    }
    return { input: { groupId, recipientId, ...todo }, entryId: eventId ?? null };
  }

  const content = timelineEntryContentZSchema.safeParse(contentOf(action, timeZone));
  if (!content.success) return invalid("assistantActionService:invalid", content.error);
  const refused = future(content.data.kind, content.data.occurredAt, setting.now);
  if (refused) return refused;

  // A symptom named like a catalog row (any case or spacing) takes its
  // spelling, and a deleted one its replacement's; a new
  // name is added as it is when the entry is written (`timelineEntryService`),
  // with no similar-name question: nobody is there to answer it.
  if (content.data.kind === "symptom" && isSymptomDetails(content.data.details)) {
    const type = await symptomTypeService.getResolved({ ...ctx, tx }, groupId, content.data.details.name);
    if (isError(type)) return type;
    if (type) content.data.details = { ...content.data.details, name: type.name };
  }

  if (action.type === "logDose") {
    const medication = await doseMedication(ctx, tx, setting, action.medicationId, content.data.occurredAt);
    if (isError(medication)) return medication;
    if (content.data.kind !== "dose")
      return invalid("assistantActionService:invalid", [{ path: ["type"], message: "Not a dose." }]);
    const planned = await scheduledDose(
      ctx,
      tx,
      setting,
      { ...medication, createdAt: medication.createdAt ? toIso(medication.createdAt) : null },
      action,
    );
    if (isError(planned)) return planned;
    if (planned && "logged" in planned) return [{ type: "logged", id: planned.logged }];
    const details = { ...content.data.details, ...planned?.named };
    setting.plannedDoses.push({ occurredAt: content.data.occurredAt, details });
    if (planned)
      return [
        {
          type: "entry",
          input: { id: planned.id, groupId, recipientId, ...content.data, details },
          providerIds: [],
        },
      ];
  }
  const documented =
    action.type === "addNote" || action.type === "addEvent" || action.type === "addLabResults"
      ? action
      : null;
  const providerIds = [...new Set(documented?.providerIds)];
  const mentions: NoteMention[] = [];
  for (const providerId of providerIds) {
    const provider = await providerModel.getById(providerId, { ...ctx, tx });
    if (isError(provider)) return provider;
    if (!provider || provider.groupId !== groupId)
      return newError({ code: "assistantActionService:providerGone" });
    mentions.push({ id: provider.id, label: provider.name });
  }
  return [
    {
      type: "entry",
      input: { groupId, recipientId, ...content.data },
      // A note's, event's or lab results' text is its live document, written with it.
      // Each links its providers, mentioned in the text or not.
      ...(documented && { document: actionDocument(documented, mentions) }),
      providerIds,
    },
  ];
};

/** Write one entry with its document and provider links. */
const writeEntry = async (ctx: ServiceContext, plan: EntryPlan, via: string) => {
  const entry = await timelineEntryService.create(ctx, plan.input, { via });
  if (isError(entry)) return entry;
  if (!entry) return rejectError(ctx.authUser);
  const { groupId } = plan.input;
  if (plan.document) {
    const doc = await noteDocumentService.create(ctx, { id: entry.id, groupId });
    if (isError(doc)) return doc;
    if (plan.document.text?.trim()) {
      const ydoc = noteDocFromText(plan.document.text, plan.document.mentions);
      const update = await noteDocumentService.appendUpdate(ctx, {
        id: crypto.randomUUID(),
        groupId,
        documentId: entry.id,
        data: encodeNoteDoc(ydoc),
      });
      ydoc.destroy();
      if (isError(update)) return update;
      // Compacted at once, so reads (and the assistant's next list) have its text.
      const compacted = await noteDocumentService.compact(entry.id, { tx: ctx.tx });
      if (isError(compacted)) return compacted;
    }
  }
  for (const providerId of plan.providerIds) {
    const link = await entryProviderService.link(ctx, { groupId, entryId: entry.id, providerId });
    if (isError(link)) return link;
  }
  return entry.id;
};

/**
 * A batch's opening, `run`'s and `logPastDoses`'s: the member must be a
 * writer in the group, and the group must have a recipient (its zone dates
 * every entry). A refusal names the whole batch (`meta.index` null).
 */
const openBatch = async (
  ctx: ServiceContext,
  tx: Tx,
  groupId: string,
  now: Date,
): Promise<Setting | AppError> => {
  if (!ctx.authUser) return atIndex(rejectError(ctx.authUser), null);
  const role = await careGroupMemberModel.getRole(groupId, ctx.authUser.id, { tx });
  if (isError(role)) return role;
  if (!isWriterRole(role)) return atIndex(rejectError(ctx.authUser), null);
  const recipient = await careRecipientModel.get({
    ...ctx,
    tx,
    filter: { groupId: { type: "eq", value: groupId } },
  });
  if (isError(recipient)) return recipient;
  if (!recipient) return atIndex(newError({ code: "timelineEntryService:noRecipient" }), null);
  return {
    groupId,
    recipientId: recipient.id,
    timeZone: recipient.timeZone || FALLBACK_TIME_ZONE,
    now,
    usedDoseIds: new Set(),
    plannedDoses: [],
    filledEntryIds: new Set(),
  };
};

/** A refusal of the batch's `eventIds`, naming it. */
const eventIdsRefusal = (message: string) =>
  atIndex(invalid("assistantActionService:invalid", [{ path: ["eventIds"], message }]), null);

/** `entryEventService`'s refusals of an event, which `eventIdsRefusal` words; any other error stays as it is. */
const EVENT_REFUSALS = new Set([
  "entryEventService:eventNotFound",
  "entryEventService:wrongKind",
  "entryEventService:immutable",
]);

/**
 * `RunOptions.eventIds` for a batch, `run`'s and `logPastDoses`'s: in its
 * transaction, the events are checked once, before anything is written (live
 * events of the group the member can see, at most `EVENT_LINKS_MAX`; else a
 * refusal naming `eventIds`), and the function it returns links the entries
 * the batch added to each of them (`entryEventService.linkIn`).
 */
const eventLinker = async (ctx: ServiceContext, tx: Tx, groupId: string, eventIds?: readonly string[]) => {
  const events = [...new Set(eventIds ?? [])];
  if (events.length > EVENT_LINKS_MAX) return eventIdsRefusal(`At most ${EVENT_LINKS_MAX} events`);
  const refused = await entryEventService.checkEvents(ctx, tx, groupId, events);
  if (refused)
    return EVENT_REFUSALS.has(refused.code) ? eventIdsRefusal(refused.message) : atIndex(refused, null);
  return async (entryIds: readonly string[]) => {
    if (!events.length || !entryIds.length) return null;
    const linked = await entryEventService.linkIn(ctx, tx, { groupId, entryIds, eventIds: events });
    return isError(linked) ? atIndex(linked, null) : null;
  };
};

/** Whether an action, not parsed yet, writes doses. */
const writesDoses = (action: unknown) =>
  typeof action === "object" &&
  action !== null &&
  "type" in action &&
  (action.type === "logDose" || action.type === "givePass");

/**
 * Carry out `actions` in the group as the member in `ctx`, in order, in one
 * transaction, each entry and todo carrying `via`. Returns the ids written,
 * or the first refusal (an AppError whose `meta.index` is the action
 * refused, null for the whole batch: a viewer, a non-member, a group with no
 * recipient) with nothing written. Entries are dated in the recipient's
 * zone; an event carries its own. With a dose among them, the group's dose
 * lock (`lockForDoses`) is held before anything is read, so a medication being
 * deleted is gone by the time a dose chooses it. With `eventIds`, every entry
 * it adds is linked to those events (`eventLinker`); edits, conditions and
 * todos aren't entries it adds.
 */
export const run = (
  ctx: ServiceContext,
  groupId: string,
  actions: readonly unknown[],
  { via, now = new Date(), eventIds }: RunOptions,
): Promise<RunResult | AppError> =>
  withTransaction(async (tx): Promise<RunResult | AppError> => {
    const inTx = { ...ctx, tx };
    const setting = await openBatch(ctx, tx, groupId, now);
    if (isError(setting)) return setting;
    const linkEvents = await eventLinker(inTx, tx, groupId, eventIds);
    if (isError(linkEvents)) return linkEvents;
    if (!actions.length) return { ids: [], byAction: [], alreadyLogged: [] };
    if (actions.some(writesDoses)) {
      const locked = await medicationModel.lockForDoses(groupId, "shared", tx);
      if (isError(locked)) return locked;
    }
    const plans: Plan[] = [];
    for (const [index, input] of actions.entries()) {
      const planned = await planAction(inTx, tx, setting, input);
      if (isError(planned)) return atIndex(planned, index);
      plans.push(
        Array.isArray(planned)
          ? { index, rows: planned }
          : isEditPlan(planned)
            ? { index, edit: planned }
            : isConditionPlan(planned)
              ? { index, condition: planned }
              : { index, todo: planned },
      );
    }

    const byAction: string[][] = [];
    const alreadyLogged: string[] = [];
    /** The entries written, for `eventIds`. */
    const added: string[] = [];
    for (const plan of plans) {
      if ("edit" in plan) {
        const id = await writeEdit(inTx, setting, plan.edit);
        if (isError(id)) return atIndex(id, plan.index);
        byAction.push([id]);
        continue;
      }
      if ("condition" in plan) {
        const id = await writeCondition(inTx, plan.condition, via);
        if (isError(id)) return atIndex(id, plan.index);
        byAction.push([id]);
        continue;
      }
      if ("todo" in plan) {
        const todo = await todoService.create(inTx, plan.todo.input, { via });
        if (isError(todo)) return atIndex(todo, plan.index);
        if (!todo) return atIndex(rejectError(ctx.authUser), plan.index);
        if (plan.todo.entryId) {
          const link = { groupId, entryId: plan.todo.entryId, todoId: todo.id };
          const linked = await entryTodoService.linkIn(inTx, tx, link);
          if (isError(linked)) return atIndex(linked, plan.index);
        }
        byAction.push([todo.id]);
        continue;
      }
      // A Given all's doses (no document, no providers) go in one INSERT (B-1051).
      const plain = plan.rows.filter(
        (row) => row.type === "entry" && !row.document && !row.providerIds.length,
      );
      if (plain.length > 1 && plain.length === plan.rows.length) {
        const created = await timelineEntryService.createMany(
          inTx,
          plain.map((row) => (row as EntryPlan).input),
          { via },
        );
        if (isError(created)) return atIndex(created, plan.index);
        if (created.length !== plain.length) return atIndex(rejectError(ctx.authUser), plan.index);
        byAction.push(created.map((entry) => entry.id));
        added.push(...created.map((entry) => entry.id));
        continue;
      }
      const ids: string[] = [];
      for (const row of plan.rows) {
        if (row.type === "logged") {
          alreadyLogged.push(row.id);
          ids.push(row.id);
          continue;
        }
        const id = await writeEntry(inTx, row, via);
        if (isError(id)) return atIndex(id, plan.index);
        ids.push(id);
        added.push(id);
      }
      byAction.push(ids);
    }
    const linked = await linkEvents(added);
    if (linked) return linked;
    return { ids: byAction.flat(), byAction, alreadyLogged };
  }, ctx);

// ---------------------------------------------------------------------------
// A dose sheet at once (`log_past_doses`)
// ---------------------------------------------------------------------------

/** How many days back a sheet's marks reach, today included. */
const SHEET_REACH_DAYS = 14;

export type PastDoseResult = {
  outcome: SheetDosePlanned["outcome"];
  /** The dose written (`add`), or the one there (`alreadyLogged`, `conflict`). */
  entryId?: string;
  /** A conflict's recorded dose: its answer and who logged it (a user id). */
  recorded?: { status: DoseDetails["status"]; loggedBy: string | null };
  /** The slot's pass when the mark found a slot (null: a medication's own time). */
  passId?: string | null;
};

export type LogPastDosesResult = { results: PastDoseResult[] };

const sheetMarksZSchema = z.array(sheetDoseMarkZSchema).min(1).max(SHEET_DOSE_MARKS_MAX);

/** Whole days from `a` to `b`, both "YYYY-MM-DD". */
const daysFrom = (a: string, b: string) =>
  Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);

/**
 * Log a paper dose sheet's marks in the group as the member in `ctx`, in one
 * transaction: each open scheduled slot a mark names is written as a dose
 * where `sheetDosePlan` puts it (the slot's moment, or a late round's answer),
 * with its amount, its pass and time, its round (`passLogId`: one the round
 * already has, else `passRoundId`) and the mark's note, carrying `via`; every
 * other mark is reported, never written (already logged, a conflict, no slot,
 * not yet, too old, repeated, can't be placed). The slots come from the dose record (`doseRecord`, the
 * due-dose core), the same `past_doses` reads. Each slot (any answer), then
 * its id (`doseSlotIdFor`, as `log_dose` gives it), is locked in sorted order
 * before the doses are read, so two simultaneous sheets add each slot once.
 * The group's dose lock (`lockForDoses`) comes before all of it, so a
 * medication being deleted has no slot. With `eventIds`, each dose added is
 * linked to those events (`eventLinker`); one already logged isn't. A
 * malformed batch, a viewer or a group without a recipient writes nothing.
 */
export const logPastDoses = (
  ctx: ServiceContext,
  groupId: string,
  marks: unknown,
  { via, now = new Date(), eventIds }: RunOptions,
): Promise<LogPastDosesResult | AppError> =>
  withTransaction(async (tx): Promise<LogPastDosesResult | AppError> => {
    const inTx = { ...ctx, tx };
    const setting = await openBatch(ctx, tx, groupId, now);
    if (isError(setting)) return setting;
    const linkEvents = await eventLinker(inTx, tx, groupId, eventIds);
    if (isError(linkEvents)) return linkEvents;
    const parsed = sheetMarksZSchema.safeParse(marks);
    if (!parsed.success) return atIndex(invalid("assistantActionService:invalid", parsed.error), null);
    const sheet = parsed.data;
    const { timeZone, recipientId } = setting;
    const today = dayInZone(now, timeZone);
    const earliestDay = addDays(today, -(SHEET_REACH_DAYS - 1));

    // The record covers the marks' days within the reach (through today).
    const days = sheet
      .map((m) => m.day)
      .filter((d) => d >= earliestDay && d <= today)
      .sort();
    const from = days[0];
    const last = days.at(-1);
    let recordInput: Omit<DoseRecordInput, "doses"> = {
      medications: [],
      from: today,
      days: 0,
      now,
      timeZone,
    };
    let doses: readonly DueDose[] = [];
    // An interval dose's id keys by its instance's moment, as log_dose and the device give it.
    const slotIdOf = (slot: DoseSlot, status: DoseDetails["status"], passTime: string | undefined) =>
      doseSlotIdFor(
        {
          medicationId: slot.medication.id,
          status,
          occurredAt: slot.at,
          slotAt: slot.at,
          passId: slot.passId,
          scheduledFor: slot.time,
        },
        { timeZone, passTime, ...slotIdReach(slot.medication.schedule) },
      );
    let passTimeOf = (_passId: string | null): string | undefined => undefined;

    if (from && last) {
      const locked = await medicationModel.lockForDoses(groupId, "shared", tx);
      if (isError(locked)) return locked;
      const filter = { groupId: { type: "eq" as const, value: groupId } };
      const [medications, passes] = await Promise.all([
        // Every row: a page stops at 100 (B-986).
        medicationModel.list({ ...inTx, filter }),
        medicationPassModel.list({ ...inTx, filter, includeDeleted: true }),
      ]);
      if (isError(medications)) return medications;
      if (isError(passes)) return passes;
      // The due feed for the sheet's first day (`dueFeedWindow`), as `past_doses` reads it.
      const feed = dueFeedWindow(from, timeZone);
      const changes = await timelineEntryService.scheduleChanges(inTx, {
        groupId,
        from: feed.changesFrom.toISOString(),
      });
      if (isError(changes)) return changes;
      const live = new Map(passes.data.filter((p) => !p.deletedAt).map((p) => [p.id, p.time]));
      passTimeOf = (passId) => (passId ? live.get(passId) : undefined);
      const scheduled = medications.data.filter(isDueFeedMedication).flatMap((m): DueMedication[] => {
        const schedule = normalizeSchedule(m.schedule);
        return schedule ? [{ ...m, schedule, createdAt: m.createdAt ? toIso(m.createdAt) : null }] : [];
      });
      recordInput = {
        medications: scheduled,
        passes: passes.data,
        changes,
        from,
        days: daysFrom(from, last) + 1,
        now,
        timeZone,
      };

      // The slots the sheet would add, from the schedule alone; locked before the doses are read:
      // each slot whatever its answer (another sheet's refused for it waits), then each id (an upload of it waits).
      const planned = sheetDoseOutcomes({
        record: doseRecord({ ...recordInput, doses: [] }),
        marks: sheet,
        now,
        earliestDay,
      });
      const slotKeys = new Set<string>();
      const ids = new Set<string>();
      // An interval medication's marks lock its day, whatever was planned: without its doses a
      // from-given chain ends at its first open round, so its later slots aren't in the plan.
      // The id locks still cover only the slots planned.
      const fromMs = startOfDay(from, timeZone).getTime();
      const toMs = startOfDay(addDays(last, 1), timeZone).getTime();
      const onInterval = new Set(
        scheduled.flatMap((medication) => {
          const history = scheduleHistory({ medication, passes: passes.data, changes, timeZone });
          return history.intervalsBetween(fromMs, toMs).length ? [medication.id] : [];
        }),
      );
      for (const mark of sheet) {
        const medicationId = mark.medicationId.toLowerCase();
        if (onInterval.has(medicationId)) slotKeys.add(`${medicationId}:${mark.day}:interval`);
      }
      planned.forEach((o, i) => {
        if (o.outcome !== "add") return;
        slotKeys.add(`${o.slot.medication.id}:${o.slot.day}:${o.slot.passId ?? o.slot.time}`);
        const id = slotIdOf(o.slot, sheet[i]!.status, passTimeOf(o.slot.passId));
        if (id) ids.add(id);
      });
      for (const key of [...slotKeys].sort()) {
        const locked = await timelineEntryModel.lockDoseSlot(key, tx);
        if (isError(locked)) return locked;
      }
      for (const id of [...ids].sort()) {
        const locked = await timelineEntryModel.lockId(id, tx);
        if (isError(locked)) return locked;
      }

      const read = await dosesSince(ctx, tx, groupId, feed.answersBefore.toISOString());
      if (isError(read)) return read;
      doses = read;
      // The same as `past_doses` reads on from, so both list one chain.
      const lastAnswers = await lastAnswersOf(ctx, tx, groupId, scheduled, passes.data, feed);
      if (isError(lastAnswers)) return lastAnswers;
      recordInput = { ...recordInput, lastAnswers };
    }

    const record = doseRecord({ ...recordInput, doses });
    const outcomes = sheetDosePlan({ record: recordInput, doses, marks: sheet, earliestDay });
    /**
     * Each round on a day (`passKeyOf`: an interval pass's is at its moment):
     * one a dose in it already has, else the one its key and day derive.
     */
    const rounds = new Map<string, string>();
    const roundOf = (slot: DoseSlot) => {
      const passKey = passKeyOf(slot);
      const key = `${passKey}|${slot.day}`;
      const known = rounds.get(key);
      if (known) return known;
      const started = record.days
        .find((d) => d.day === slot.day)
        ?.rounds.flatMap((r) => r.slots)
        .filter((s) => passKeyOf(s) === passKey)
        .map((s) => s.dose?.details.passLogId)
        .find((id) => !!id);
      const round = started ?? passRoundId(passKey, slot.day);
      rounds.set(key, round);
      return round;
    };

    const results: PastDoseResult[] = [];
    for (const [i, outcome] of outcomes.entries()) {
      const mark = sheet[i]!;
      if (!("slot" in outcome)) {
        results.push({ outcome: outcome.outcome });
        continue;
      }
      const { slot } = outcome;
      if (outcome.outcome === "alreadyLogged" || outcome.outcome === "conflict") {
        results.push({
          outcome: outcome.outcome,
          entryId: outcome.dose.id,
          passId: slot.passId,
          ...(outcome.outcome === "conflict" && {
            recorded: { status: outcome.dose.details.status, loggedBy: outcome.dose.createdBy ?? null },
          }),
        });
        continue;
      }
      if (outcome.outcome !== "add") {
        results.push({ outcome: outcome.outcome, passId: slot.passId });
        continue;
      }
      const id = await sheetDoseId(tx, setting, slotIdOf(slot, mark.status, passTimeOf(slot.passId)));
      if (isError(id)) return id;
      const details: DoseDetails = {
        medicationId: slot.medication.id,
        status: mark.status,
        ...(slot.amount && { amount: slot.amount }),
        scheduledFor: slot.time,
        ...(slot.passId && { passId: slot.passId, passLogId: roundOf(slot) }),
        ...(mark.note && { note: mark.note }),
      };
      const written = await writeEntry(
        inTx,
        {
          type: "entry",
          input: {
            id,
            groupId,
            recipientId,
            kind: "dose",
            occurredAt: outcome.occurredAt,
            timeZone,
            details,
          },
          providerIds: [],
        },
        via,
      );
      if (isError(written)) return atIndex(written, i);
      results.push({ outcome: "add", entryId: written, passId: slot.passId });
    }
    const linked = await linkEvents(
      results.flatMap((r) => (r.outcome === "add" && r.entryId ? [r.entryId] : [])),
    );
    if (linked) return linked;
    return { results };
  }, ctx);

/**
 * The id a sheet's dose takes: its slot's, locked above, unless a row has it
 * (live or deleted: a dose logged again after an Undo is a new row) or this
 * batch used it; then a random one.
 */
const sheetDoseId = async (tx: Tx, { usedDoseIds }: Setting, slotId: string | null) => {
  if (!slotId || usedDoseIds.has(slotId)) return crypto.randomUUID();
  const taken = await timelineEntryModel.getById(slotId, { authUser: SYSTEM_USER, tx, includeDeleted: true });
  if (isError(taken)) return taken;
  if (taken) return crypto.randomUUID();
  usedDoseIds.add(slotId);
  return slotId;
};
