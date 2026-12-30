import type {
  DueDose,
  DueDoses,
  IntervalAnchor,
  MedicationForm,
  MedicationIngredients,
  MedicationSchedule,
  MedicationType,
  PassLike,
  ScheduleSlot,
} from "@caretook/data/schema";
import type { FieldIssue } from "../core/api";
import type { NewMedicationPass, NewWithMedication } from "./medications.sync";

import {
  currentRound,
  intervalWindowMinutes,
  isIntervalPassSlot,
  isIntervalTiming,
  isPassSlot,
  MEDICATION_FORMS,
  normalizeSchedule,
  passKeyOf,
} from "@caretook/data/schema";
import { dayInZone, doseSlotDay, MEDICATION_TYPES } from "@caretook/data/domain";

import { formString } from "../core/form";

// The medication sheet's form as a medication: the fields `MedicationForm`
// posts, read into the shape the device writes (`createMedication`,
// `updateMedication`) validate. The status fields aren't on the form (the
// status actions change them). Pure, so web:unit tests it.

/** The form's field names. */
export const FIELD = {
  name: "name",
  /** Prescription, otc, supplement or other (required on save). */
  type: "type",
  strength: "strength",
  /** An ingredient line's name and strength, one each per line, so they line up. */
  ingredientName: "ingredientName",
  ingredientStrength: "ingredientStrength",
  /** What the lines' amounts are for. Posted whenever the form speaks for the ingredients: with lines, or with all of a saved medication's removed. */
  ingredientsPer: "ingredientsPer",
  /** Posted while a saved medication's lines stand as the form opened with them: the save leaves them alone. */
  ingredientsUntouched: "ingredientsUntouched",
  form: "form",
  dose: "dose",
  directions: "directions",
  reason: "reason",
  scheduleType: "scheduleType",
  /** A ticked pass's check box (its value is the pass's id). */
  passId: "passId",
  time: "time",
  /** A time row's amount, beside its `time` (one each per row, so they line up). */
  timeAmount: "timeAmount",
  /** A time row's name, one per row too: a named one becomes a med time for the group. */
  timeName: "timeName",
  maxPerDay: "maxPerDay",
  /** As needed: the least hours between doses (1–24). */
  minHours: "minHours",
  /** Every few hours: the hours between doses (1–24). */
  everyHours: "everyHours",
  /** Every few hours: counted from the due time or from when given. */
  intervalFrom: "intervalFrom",
  /** Every few hours: the next dose's moment (ISO 8601, hidden): the default, or `nextDoseAt`'s once changed. */
  startsAt: "startsAt",
  /** Every few hours: the next dose as its date field posts it, zoned (only compared, by a Med time's edit). */
  nextDoseAt: "nextDoseAt",
  startedOn: "startedOn",
  prescriberId: "prescriberId",
  newPrescriber: "newPrescriber",
  pharmacyId: "pharmacyId",
  newPharmacy: "newPharmacy",
  lastFilledOn: "lastFilledOn",
  quantity: "quantity",
  refillsLeft: "refillsLeft",
  rxNumber: "rxNumber",
  /** A chosen condition the medication is for (one hidden field each). */
  conditionId: "conditionId",
} as const;

/** A pass's amount field: "passAmount:<passId>". */
export const passAmountField = (passId: string) => `passAmount:${passId}`;

/** What the form edits: every content field but the status ones. */
export type MedicationFormInput = {
  name: string;
  /** None chosen (an old medication) is null: the save refuses it. */
  type: MedicationType | null;
  /** A plain medication's Strength box. With ingredient lines, `ingredients` in its place; neither where a saved one's lines weren't touched. */
  strength?: string;
  ingredients?: MedicationIngredients | null;
  form: MedicationForm | null;
  dose: string;
  directions: string;
  reason: string;
  schedule: MedicationSchedule;
  startedOn: string | null;
  prescriberId: string | null;
  pharmacyId: string | null;
  lastFilledOn: string | null;
  quantity: string;
  refillsLeft: number | null;
  rxNumber: string;
};

export type MedicationFormData = {
  input: MedicationFormInput;
  /** A prescriber or pharmacy to add by name, and new med times, written with the medication. */
  added: NewWithMedication;
  /** Where each slot sent came from: a pass's check box, or a time row (blank rows are left out). */
  slotRows: SlotRow[];
  /** The conditions it's for (written beside the medication: `setMedicationConditions`). */
  conditionIds: string[];
};

/** A schedule slot's place in the form. */
export type SlotRow = { pass: string } | { time: number; passId?: string };

/** A number field: empty is none; anything else is passed on for the schema to judge ("1.5" is refused there). */
const number = (form: FormData, name: string) => {
  const value = formString(form, name).trim();
  return value === "" ? null : Number(value);
};

const isForm = (value: string): value is MedicationForm =>
  (MEDICATION_FORMS as readonly string[]).includes(value);

const isType = (value: string): value is MedicationType =>
  (MEDICATION_TYPES as readonly string[]).includes(value);

/**
 * The form's ingredients: its lines, or, with all of a saved medication's
 * lines removed, the Strength box's text as the one line. From a form that
 * never had a line, only the Strength text, which the save sets by its own
 * rule: it never takes away lines someone else has added since. Lines nobody
 * touched aren't said at all, so what another device made of them stays.
 */
const strengthFields = (form: FormData): Pick<MedicationFormInput, "strength" | "ingredients"> => {
  if (form.has(FIELD.ingredientsUntouched)) return {};
  const strength = formString(form, FIELD.strength);
  if (!form.has(FIELD.ingredientsPer)) return { strength };
  const text = (value: FormDataEntryValue | undefined) => (typeof value === "string" ? value : "");
  const strengths = form.getAll(FIELD.ingredientStrength);
  const lines = form
    .getAll(FIELD.ingredientName)
    .map((name, i) => ({ name: text(name), strength: text(strengths[i]) }));
  return {
    ingredients: lines.length
      ? { per: formString(form, FIELD.ingredientsPer), lines }
      : { lines: [{ strength }] },
  };
};

/**
 * The medication in a submitted form. A scheduled medication's slots are the
 * ticked passes (each with its amount, if typed), then the time rows with a
 * time (each with its amount); blank time rows are dropped. A time row with a
 * name is a new med time (`added.passes`) and its slot names it; one with no
 * time is kept, so the save asks for it. An as-needed
 * one's maximum and least gap, or an interval's hours, anchor and next dose (`startsAt`,
 * already a moment), is read instead, by the chosen schedule type; an unknown
 * schedule has nothing to read. A new
 * prescriber's or pharmacy's name replaces a chosen one. The form has no
 * field for an interval's own amount, so an edit passes the stored schedule
 * (`current`) and an interval keeps the amount it had. Validation is the
 * write's (the shared Zod schema), so this never refuses anything.
 */
export const medicationFromForm = (form: FormData, current?: MedicationSchedule): MedicationFormData => {
  const slots: ScheduleSlot[] = [];
  const slotRows: SlotRow[] = [];
  const withAmount = <S extends ScheduleSlot>(slot: S, amount: string): S =>
    amount ? { ...slot, amount } : slot;
  const passIds = form.getAll(FIELD.passId).flatMap((v) => (typeof v === "string" && v ? [v] : []));
  for (const passId of new Set(passIds)) {
    slots.push(withAmount({ passId }, formString(form, passAmountField(passId)).trim()));
    slotRows.push({ pass: passId });
  }
  const scheduleType = formString(form, FIELD.scheduleType);
  const amounts = form.getAll(FIELD.timeAmount);
  // A name typed before switching to another schedule makes no med time.
  const names = scheduleType === "scheduled" ? form.getAll(FIELD.timeName) : [];
  const passes: NewMedicationPass[] = [];
  const text = (value: FormDataEntryValue | undefined) => (typeof value === "string" ? value.trim() : "");
  form.getAll(FIELD.time).forEach((value, row) => {
    const time = text(value);
    const name = text(names[row]);
    const amount = text(amounts[row]);
    if (name) {
      const passId = crypto.randomUUID();
      passes.push({ id: passId, name, time });
      slots.push(withAmount({ passId }, amount));
      slotRows.push({ time: row, passId });
    } else if (time) {
      slots.push(withAmount({ time }, amount));
      slotRows.push({ time: row });
    }
  });
  const maxPerDay = number(form, FIELD.maxPerDay);
  const everyHours = number(form, FIELD.everyHours);
  const minHours = number(form, FIELD.minHours);
  const schedule: MedicationSchedule =
    scheduleType === "asNeeded"
      ? {
          type: "asNeeded",
          ...(maxPerDay !== null && { maxPerDay }),
          // A fraction of an hour is the schema's to refuse.
          ...(minHours !== null && { minMinutes: minHours * 60 }),
        }
      : scheduleType === "unknown"
        ? { type: "unknown" }
        : scheduleType === "interval"
          ? {
              type: "interval",
              // None typed is NaN, so the schema asks for the hours.
              everyMinutes: everyHours === null ? Number.NaN : everyHours * 60,
              // Anything but due or given is the schema's to refuse.
              from: formString(form, FIELD.intervalFrom) as IntervalAnchor,
              startsAt: formString(form, FIELD.startsAt),
              ...(current?.type === "interval" && current.amount && { amount: current.amount }),
            }
          : { type: "scheduled", slots };

  const newPrescriber = formString(form, FIELD.newPrescriber).trim();
  const newPharmacy = formString(form, FIELD.newPharmacy).trim();
  const added: NewWithMedication = {
    ...(newPrescriber && { prescriber: newPrescriber }),
    ...(newPharmacy && { pharmacy: newPharmacy }),
    ...(passes.length > 0 && { passes }),
  };
  const rawForm = formString(form, FIELD.form);
  const rawType = formString(form, FIELD.type);

  return {
    input: {
      name: formString(form, FIELD.name),
      type: isType(rawType) ? rawType : null,
      ...strengthFields(form),
      form: isForm(rawForm) ? rawForm : null,
      dose: formString(form, FIELD.dose),
      directions: formString(form, FIELD.directions),
      reason: formString(form, FIELD.reason),
      schedule,
      startedOn: formString(form, FIELD.startedOn) || null,
      prescriberId: newPrescriber ? null : formString(form, FIELD.prescriberId) || null,
      pharmacyId: newPharmacy ? null : formString(form, FIELD.pharmacyId) || null,
      lastFilledOn: formString(form, FIELD.lastFilledOn) || null,
      quantity: formString(form, FIELD.quantity),
      refillsLeft: number(form, FIELD.refillsLeft),
      rxNumber: formString(form, FIELD.rxNumber),
    },
    added,
    slotRows,
    conditionIds: [
      ...new Set(form.getAll(FIELD.conditionId).flatMap((v) => (typeof v === "string" && v ? [v] : []))),
    ],
  };
};

/**
 * The schedule the form holds now, for the words that say it: null while it isn't one yet (no hours typed, a
 * time listed twice). A new med time reads as its clock time. `text` tells one from another, a new med time's
 * name and what isn't finished included.
 */
export const postedSchedule = (form: FormData): { schedule: MedicationSchedule | null; text: string } => {
  const { input, added } = medicationFromForm(form);
  const made = new Map(added.passes?.map((pass) => [pass.id, pass]));
  const schedule: MedicationSchedule =
    input.schedule.type === "scheduled"
      ? {
          type: "scheduled",
          slots: input.schedule.slots.map((slot) => {
            const pass = isPassSlot(slot) ? made.get(slot.passId) : undefined;
            return pass ? { time: pass.time, ...(slot.amount && { amount: slot.amount }) } : slot;
          }),
        }
      : input.schedule;
  return {
    schedule: normalizeSchedule(schedule),
    text: JSON.stringify([schedule, added.passes?.map((pass) => pass.name)]),
  };
};

const MINUTE = 60_000;

/** What the Next dose at default reads of a medication's doses (`intervalAnchors`) or a Med time's (`passIntervalAnchors`). */
export type IntervalAnchors = {
  /** Its latest due time at or before now (ISO 8601), any schedule's. */
  lastDueAt: string | null;
  /** Its latest answered dose's time (given, skipped or refused); a Med time's, its latest answered round's earliest. */
  lastAnswerAt: string | null;
  /** The next open interval dose or round (the one due, overdue or upcoming). */
  nextAt: string | null;
};

/** The latest of `times` (ISO 8601) at or before `now`, or null. */
const latestBy = (times: readonly string[], now: Date) =>
  times
    .filter((t) => Date.parse(t) <= now.getTime())
    .reduce<string | null>((best, t) => (!best || Date.parse(t) > Date.parse(best) ? t : best), null);

/**
 * A medication's last due time, last answer and next open interval dose, as
 * `dueDoses` reads them (`matched`: each slot, its dose and its extra ones),
 * with its last answer from before yesterday (`lastAnswers`) when nothing
 * since answered it, and an as-needed one's doses of the last 24 hours.
 */
export const intervalAnchors = ({
  due,
  lastAnswers,
  medicationId,
  now,
}: {
  due: DueDoses;
  lastAnswers: readonly DueDose[];
  medicationId: string;
  now: Date;
}): IntervalAnchors => {
  const own = due.matched.filter((s) => s.medication.id === medicationId);
  const answers = [
    ...own.flatMap((s) => [...(s.dose ? [s.dose] : []), ...s.extra]),
    ...lastAnswers.filter((d) => d.details.medicationId === medicationId),
  ].map((d) => d.occurredAt);
  // An as-needed one's doses answer no slot: the last 24 hours' given ones count.
  const asNeeded = due.asNeeded.find((a) => a.medication.id === medicationId)?.givenAt ?? [];
  const interval = own.filter((s) => s.medication.schedule.type === "interval");
  return {
    lastDueAt: latestBy(
      own.map((s) => s.at),
      now,
    ),
    lastAnswerAt: latestBy([...answers, ...asNeeded], now),
    nextAt: interval.find((s) => !s.dose && s.state !== "missed")?.at ?? null,
  };
};

const earliest = (times: readonly string[]) =>
  times.reduce<string | null>((best, t) => (!best || Date.parse(t) < Date.parse(best) ? t : best), null);

/**
 * Of `answers`, the doses of one Med time's round with `dose`: those sharing
 * its `passLogId`; without one, those naming the same pass and time within the
 * interval's window of it, or for any other Med time (a clock or an as-needed
 * one) the same day's.
 */
const sameRound = (
  dose: DueDose,
  answers: readonly DueDose[],
  timing: PassLike["timing"],
  timeZone: string,
): DueDose[] => {
  const { passLogId, passId, scheduledFor } = dose.details;
  if (passLogId) return answers.filter((d) => d.details.passLogId === passLogId);
  const dayOf = ({ occurredAt }: DueDose) =>
    scheduledFor
      ? doseSlotDay({ occurredAt, time: scheduledFor, timeZone })
      : dayInZone(new Date(occurredAt), timeZone);
  const near = (d: DueDose) =>
    isIntervalTiming(timing)
      ? Math.abs(Date.parse(d.occurredAt) - Date.parse(dose.occurredAt)) <=
        intervalWindowMinutes(timing.everyMinutes) * MINUTE
      : dayOf(d) === dayOf(dose);
  return answers.filter(
    (d) =>
      (d.details.passId ?? null) === (passId ?? null) &&
      (d.details.scheduledFor ?? null) === (scheduledFor ?? null) &&
      near(d),
  );
};

/**
 * A Med time's last due time, last answered round and next open interval
 * round, over every medication in it, as `dueDoses` reads them. A round
 * counts from its earliest dose, as a from-given chain does, so a late dose of
 * an earlier round never wins. With no round answered since yesterday, the
 * latest of its medications' last answers from before (`lastAnswers`) tells
 * the round.
 */
export const passIntervalAnchors = ({
  due,
  lastAnswers,
  passId,
  medicationIds,
  passes,
  now,
}: {
  due: DueDoses;
  lastAnswers: readonly DueDose[];
  passId: string;
  /** The medications in the Med time. */
  medicationIds: readonly string[];
  passes: readonly Pick<PassLike, "id" | "name" | "timing">[];
  now: Date;
}): IntervalAnchors => {
  const own = due.matched.filter((s) => s.passId === passId);
  const rounds = new Map<string, string[]>();
  for (const slot of own) {
    if (!slot.dose) continue;
    const key = `${passKeyOf(slot)} ${slot.day}`;
    rounds.set(key, [...(rounds.get(key) ?? []), slot.dose.occurredAt]);
  }
  const answered = latestBy(
    [...rounds.values()].flatMap((times) => earliest(times) ?? []),
    now,
  );
  const lastRound = () => {
    const answers = lastAnswers.filter((d) => medicationIds.includes(d.details.medicationId));
    const at = latestBy(
      answers.map((d) => d.occurredAt),
      now,
    );
    const last = answers.find((d) => d.occurredAt === at);
    const timing = passes.find((p) => p.id === passId)?.timing;
    return last && earliest(sameRound(last, answers, timing, due.timeZone).map((d) => d.occurredAt));
  };
  const round = currentRound(due, passes, passId);
  const next = round?.open.find(isIntervalPassSlot);
  return {
    lastDueAt: latestBy(
      own.map((s) => s.at),
      now,
    ),
    lastAnswerAt: answered ?? lastRound() ?? null,
    nextAt: next?.at ?? null,
  };
};

/**
 * Next dose at's default after a change of interval (or a first one): from
 * due, the last due time plus the new interval; from given, the last answer
 * plus it; with neither (or no interval yet), now, to the minute. ISO 8601.
 */
export const nextDoseDefault = ({
  from,
  everyMinutes,
  anchors,
  now,
}: {
  from: IntervalAnchor;
  /** The interval as chosen; null while it isn't a valid one. */
  everyMinutes: number | null;
  anchors: IntervalAnchors | null;
  now: Date;
}): string => {
  const base = from === "due" ? anchors?.lastDueAt : anchors?.lastAnswerAt;
  if (base && everyMinutes) return new Date(Date.parse(base) + everyMinutes * MINUTE).toISOString();
  return new Date(Math.floor(now.getTime() / MINUTE) * MINUTE).toISOString();
};

/**
 * Issues on sent slots moved to the form's fields, so they show in the right
 * place: a time row's `schedule.slots.1.time` (or `schedule.slots.1`) is
 * `schedule.times.<row>` and its amount `schedule.times.<row>.amount`; a
 * pass's amount is `schedule.passes.<passId>.amount`, anything else about a
 * pass `schedule.passes`; and the whole list's (`schedule.slots`: none, too
 * many, one twice) is `schedule.times`. A new med time's `passes.<id>.name`
 * is its row's `schedule.times.<row>.name`, and its `passes.<id>.time` the
 * row's `schedule.times.<row>`. Others are left as they are.
 */
export const issuesForSlotRows = (issues: FieldIssue[], slotRows: SlotRow[]): FieldIssue[] =>
  issues.map((issue) => {
    if (issue.path === "schedule.slots") return { ...issue, path: "schedule.times" };
    const added = /^passes\.([^.]+)\.(name|time)$/.exec(issue.path);
    if (added) {
      const own = slotRows.find((r) => "time" in r && r.passId === added[1]);
      if (!own || !("time" in own)) return issue;
      return { ...issue, path: `schedule.times.${own.time}${added[2] === "name" ? ".name" : ""}` };
    }
    const match = /^schedule\.slots\.(\d+)(?:\.(time|amount|passId))?$/.exec(issue.path);
    const row = match ? slotRows[Number(match[1])] : undefined;
    if (!match || !row) return issue;
    const amount = match[2] === "amount";
    if ("pass" in row)
      return { ...issue, path: amount ? `schedule.passes.${row.pass}.amount` : "schedule.passes" };
    return { ...issue, path: `schedule.times.${row.time}${amount ? ".amount" : ""}` };
  });

/** The message on the field at `path`, if it has one. */
export const issueFor = (issues: FieldIssue[], path: string) => issues.find((i) => i.path === path)?.message;

/** The fields the form shows issues on; an issue on anything else is shown above the buttons. */
const SHOWN = new Set([
  "name",
  "type",
  "strength",
  "form",
  "dose",
  "directions",
  "reason",
  "schedule",
  "schedule.times",
  "schedule.passes",
  "schedule.maxPerDay",
  "schedule.minMinutes",
  "schedule.everyMinutes",
  "schedule.from",
  "schedule.startsAt",
  "startedOn",
  "prescriberId",
  "pharmacyId",
  "lastFilledOn",
  "quantity",
  "refillsLeft",
  "rxNumber",
  "conditionIds",
]);

/** Whether the form shows this issue on a field (a time row's or a pass's own issue included). */
export const isFieldIssue = (path: string) =>
  SHOWN.has(path) || /^schedule\.(times\.\d+(\.(amount|name))?|passes\.[^.]+(\.amount)?)$/.test(path);
