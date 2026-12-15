import type { DoseSlot, DueDose, DueMedication } from "./dueDoses";
import type { PassLike } from "./medicationPass";
import type { ScheduleChange } from "./scheduleHistory";

import { z } from "zod";
import { addDays } from "../../../domain/core/entryTiming";
import { dayInZone, startOfDay } from "../../../domain/core/zonedDay";
import { doseSlotsBetween, dueDoses, isIntervalPassSlot } from "./dueDoses";
import { duePasses, passKeyOf } from "./duePasses";
import { DOSE_STATUSES, MEDICATION_LIMITS, scheduleTimeZSchema } from "./medication";
import { scheduleHistory } from "./scheduleHistory";

// The dose record (the connector's `past_doses`): each past day's rounds with
// every slot's state and the dose that answered it, the shape of the printed
// weekly sheet. The slots come from the due-dose core's range expansion
// (`doseSlotsBetween`, settled at `now`) and are grouped by `duePasses`, so a
// day has the rounds Today showed. Pure; data:unit tests it.

export type RecordedRound = {
  /** The pass, or null for a medication's own time. */
  passId: string | null;
  /** The pass's name, or null for a medication's own time. */
  name: string | null;
  /** "HH:MM" in the recipient's zone. */
  time: string;
  /** Its slots, by medication name, each with its state and answering dose. */
  slots: DoseSlot[];
};

export type RecordedDay = {
  /** The recipient's day, "YYYY-MM-DD". */
  day: string;
  /** As `duePasses` orders them: by time, a pass ahead of a time of its own at the same time. */
  rounds: RecordedRound[];
};

export type DoseRecord = { days: RecordedDay[] };

export type DoseRecordInput = {
  /** Current and stopped medications (not deleted): a stopped one counts up to its stop day. */
  medications: readonly DueMedication[];
  /** The group's passes, deleted ones too. */
  passes?: readonly Pick<PassLike, "id" | "name" | "time" | "timing">[];
  /** Live doses from the day before `from` through `now`, any order. */
  doses: readonly DueDose[];
  /** Each interval medication's answers from before `doses` begin, as `dueDoses`' `lastAnswers` (default none). */
  lastAnswers?: readonly DueDose[];
  /** The group's `medicationChange` entries from two days before `from` on, deleted ones too. */
  changes?: readonly ScheduleChange[];
  /** The first day, "YYYY-MM-DD" in the recipient's zone. */
  from: string;
  /** How many days, from `from`; none after `now`'s day. */
  days: number;
  /** What the states are settled at: today's later slots are upcoming. */
  now: Date;
  /** The recipient's IANA zone. */
  timeZone: string;
};

/**
 * Each day's rounds from `from` for `days` days, with each slot's state at
 * `now`: answered ones given, skipped or refused; earlier days' open ones
 * missed; today's due, overdue or upcoming. Each day has the schedule it had
 * then (`changes`). Times are wall-clock in `timeZone`, DST-safe.
 */
export function doseRecord({
  medications,
  passes = [],
  doses,
  lastAnswers = [],
  changes = [],
  from,
  days,
  now,
  timeZone,
}: DoseRecordInput): DoseRecord {
  const dayList = Array.from({ length: Math.max(0, days) }, (_, i) => addDays(from, i));
  const end = addDays(from, dayList.length);
  // From the first day's start to the last day's end; a 00:00 slot of the day after stays out.
  const slots = dayList.length
    ? doseSlotsBetween({
        medications,
        passes,
        doses,
        lastAnswers,
        changes,
        from: startOfDay(from, timeZone),
        to: startOfDay(end, timeZone),
        now,
        timeZone,
      }).filter((s) => s.day >= from && s.day < end)
    : [];

  return {
    days: dayList.map((day) => ({
      day,
      rounds: duePasses({ slots: slots.filter((s) => s.day === day) }, passes).map((pass) => ({
        passId: pass.passId,
        name: pass.name,
        time: pass.time,
        slots: pass.slots,
      })),
    })),
  };
}

// ---------------------------------------------------------------------------
// A dose sheet's marks (the connector's `log_past_doses`): a photographed
// week of the paper sheet, each box marked given, skipped or refused, read
// against the record. Pure; the server writes the `add`s.
// ---------------------------------------------------------------------------

/** At most this many marks a call (a week of a full sheet fits). */
export const SHEET_DOSE_MARKS_MAX = 200;

/** One marked box: a scheduled slot named as `past_doses` lists it, and the answer on the sheet. */
export const sheetDoseMarkZSchema = z.object({
  medicationId: z.uuid(),
  /** The recipient's day, "YYYY-MM-DD". */
  day: z.iso.date(),
  /** The slot's time, "HH:MM" in the recipient's zone. */
  time: scheduleTimeZSchema,
  /**
   * The slot's moment (ISO 8601, as `past_doses` lists it), when a day has
   * the time twice (an interval dose at the fall-back hour); without it the
   * day and time name the earlier.
   */
  at: z.iso.datetime({ offset: true }).optional(),
  status: z.enum(DOSE_STATUSES),
  note: z.string().trim().max(MEDICATION_LIMITS.doseNote).optional(),
});
export type SheetDoseMark = z.infer<typeof sheetDoseMarkZSchema>;

/**
 * What a mark comes to: `add` (the slot is open: missed, or due or overdue
 * today), `alreadyLogged` (its dose has the mark's status), `conflict` (its
 * dose has another; never changed), `noSlot` (no slot for that medication,
 * day and time, or none at its `at`), `notYet` (the slot is after `now`), `tooOld` (its day is
 * before `earliestDay`), `repeated` (an earlier mark named the slot).
 */
export type SheetDoseOutcome =
  | { outcome: "add"; slot: DoseSlot }
  | { outcome: "alreadyLogged" | "conflict"; slot: DoseSlot; dose: DueDose }
  | { outcome: "notYet" | "repeated"; slot: DoseSlot }
  | { outcome: "noSlot" | "tooOld" };

/** A slot's name on a sheet: medication, day and time. */
const markKey = (medicationId: string, day: string, time: string) =>
  `${medicationId.toLowerCase()}|${day}|${time}`;

const MINUTE = 60_000;

/** A moment to the minute, as its clock time names it. */
const minuteOf = (iso: string) => Math.floor(new Date(iso).getTime() / MINUTE);

/**
 * Each mark's outcome, in the marks' order, against `record` (built with the
 * doses and settled at `now`, covering the marks' days from `earliestDay`).
 * The day's reach is decided first, then the slot (from the record only: no
 * slot rule of its own), then an earlier mark for it, then its dose. A day
 * and time that two slots share (interval doses at the fall-back hour) name
 * the earlier; a mark's `at` names either.
 */
export function sheetDoseOutcomes({
  record,
  marks,
  now,
  earliestDay,
}: {
  record: DoseRecord;
  marks: readonly Pick<SheetDoseMark, "medicationId" | "day" | "time" | "at" | "status">[];
  now: Date;
  /** The first day a mark may name, "YYYY-MM-DD". */
  earliestDay: string;
}): SheetDoseOutcome[] {
  const slots = new Map<string, DoseSlot[]>();
  for (const day of record.days)
    for (const round of day.rounds)
      for (const slot of round.slots) {
        const key = markKey(slot.medication.id, slot.day, slot.time);
        slots.set(key, [...(slots.get(key) ?? []), slot]);
      }
  for (const same of slots.values()) same.sort((a, b) => a.at.localeCompare(b.at));
  const named = new Set<DoseSlot>();
  return marks.map((mark): SheetDoseOutcome => {
    if (mark.day < earliestDay) return { outcome: "tooOld" };
    const same = slots.get(markKey(mark.medicationId, mark.day, mark.time)) ?? [];
    const at = mark.at;
    const slot = at ? same.find((s) => minuteOf(s.at) === minuteOf(at)) : same[0];
    if (!slot) return { outcome: "noSlot" };
    if (named.has(slot)) return { outcome: "repeated", slot };
    named.add(slot);
    if (slot.dose)
      return {
        outcome: slot.dose.details.status === mark.status ? "alreadyLogged" : "conflict",
        slot,
        dose: slot.dose,
      };
    if (new Date(slot.at).getTime() > now.getTime()) return { outcome: "notYet", slot };
    return { outcome: "add", slot };
  });
}

/** A mark's outcome with where its dose goes: `sheetDosePlan`. */
export type SheetDosePlanned =
  | Exclude<SheetDoseOutcome, { outcome: "add" }>
  /** The dose is recorded at `occurredAt` (ISO 8601). */
  | { outcome: "add"; slot: DoseSlot; occurredAt: string }
  /** No dose for the slot would answer it without moving or repeating another: nothing to write. */
  | { outcome: "cantPlace"; slot: DoseSlot };

const DAY = 86_400_000;

/** Whole days from `a` to `b`, both "YYYY-MM-DD". */
const daysBetween = (a: string, b: string) =>
  Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY);

const slotsOf = (record: DoseRecord) => record.days.flatMap((d) => d.rounds.flatMap((r) => r.slots));

/** A slot's round: a clock pass's key is every day's, so with its day. */
const roundKey = (slot: DoseSlot) => `${passKeyOf(slot)}|${slot.day}`;

/** A slot's medication and moment. */
const momentKey = (slot: DoseSlot) => `${slot.medication.id}|${slot.at}`;

/** The slots as the record reads them, and as `dueDoses` does. */
type Readings = { wide: DoseSlot[]; due: DoseSlot[] };

/** Each medication and moment with the dose ids of the slots there ("" for none): an interval rejoined has two. */
const dosesAt = (slots: readonly DoseSlot[]) => {
  const byKey = new Map<string, string[]>();
  for (const slot of slots) {
    const key = momentKey(slot);
    byKey.set(key, [...(byKey.get(key) ?? []), slot.dose?.id ?? ""]);
  }
  return byKey;
};

/** Whether `dose` answers `slot`, with no other slot of its medication at that minute left for a mark to name. */
const answers = (slot: DoseSlot, dose: DueDose, after: readonly DoseSlot[]) => {
  const same = after.filter(
    (s) => s.medication.id === slot.medication.id && minuteOf(s.at) === minuteOf(slot.at),
  );
  return same.some((s) => s.at === slot.at && s.dose?.id === dose.id) && same.every((s) => s.dose);
};

/** The slots of `slots` that `others` has none for (the same medication, moment and dose, or none). */
const without = (slots: readonly DoseSlot[], others: readonly DoseSlot[]) => {
  const left = dosesAt(others);
  return slots.filter((s) => {
    const there = left.get(momentKey(s)) ?? [];
    const i = there.indexOf(s.dose?.id ?? "");
    if (i >= 0) there.splice(i, 1);
    return i < 0;
  });
};

/** Whether every slot is still there with the dose it had (or still none), but the undosed ones of `slot`'s round. */
const unmoved = (slot: DoseSlot, before: readonly DoseSlot[], after: readonly DoseSlot[]) =>
  without(before, after).every((s) => !s.dose && roundKey(s) === roundKey(slot));

/**
 * Whether a new open slot takes an answered one's name (the same day and time,
 * at its minute or earlier): a mark for the answered one, sent again, would find it.
 */
const takesName = (before: readonly DoseSlot[], after: readonly DoseSlot[]) => {
  const nameOf = (s: DoseSlot) => markKey(s.medication.id, s.day, s.time);
  return without(after, before).some(
    (open) =>
      !open.dose &&
      after.some((s) => s.dose && nameOf(s) === nameOf(open) && minuteOf(open.at) <= minuteOf(s.at)),
  );
};

/**
 * `sheetDoseOutcomes` with where each dose to add goes, so a past dose never
 * moves the next round and a repeat of the sheet never adds it twice. A dose
 * is added only when the record, read again with it (and the doses added by
 * the marks before it), makes it that slot's answer and leaves every other
 * slot as it was: through the day after `now`'s, so past the marks' days too,
 * and as `dueDoses` reads it. Nor may a round it opens take the name of a slot
 * already answered. Else it's `cantPlace`.
 *
 * A mark with no slot is read again with the doses placed, until a pass places
 * nothing more: each round of a chain nothing answered opens once the one
 * before it is answered. A slot a mark already named is `repeated`.
 *
 * Its time is the slot's, but in a from-given interval pass's round someone
 * answered later, that earliest answer's.
 */
export function sheetDosePlan({
  record: input,
  doses,
  marks,
  earliestDay,
}: {
  /** The record the marks are read against (the marks' days), its doses apart. */
  record: Omit<DoseRecordInput, "doses">;
  /** Live doses, as `doseRecord`'s. */
  doses: readonly DueDose[];
  marks: readonly Pick<SheetDoseMark, "medicationId" | "day" | "time" | "at" | "status">[];
  /** The first day a mark may name, "YYYY-MM-DD". */
  earliestDay: string;
}): SheetDosePlanned[] {
  const { medications, passes, changes, lastAnswers = [], now, timeZone, from } = input;
  const outcomes = sheetDoseOutcomes({ record: doseRecord({ ...input, doses }), marks, now, earliestDay });

  const intervals = new Map(
    medications.map((medication) => [
      medication.id,
      scheduleHistory({ medication, passes, changes, timeZone }).intervalsBetween(-Infinity, Infinity),
    ]),
  );
  // Passes ever from given: only these share their rounds, so only their doses move one another's slots.
  const sharing = new Set(
    [...intervals.values()].flatMap((spans) =>
      spans.flatMap(({ rule }) => (rule.from === "given" ? (rule.passId ?? []) : [])),
    ),
  );
  const passesOf = (id: string) =>
    (intervals.get(id) ?? []).flatMap(({ rule: { passId } }) =>
      passId && sharing.has(passId) ? passId : [],
    );
  /**
   * The medications a slot is read with: its own, and any that was ever in a
   * pass that shared its rounds with one of them, as such a round is read over
   * all its doses.
   */
  const readWith = (slot: DoseSlot) => {
    const ids = new Set([slot.medication.id]);
    const shared = new Set(passesOf(slot.medication.id));
    for (let size = 0; size < ids.size;) {
      size = ids.size;
      for (const { id } of medications) {
        const own = passesOf(id);
        if (!own.some((p) => shared.has(p))) continue;
        ids.add(id);
        own.forEach((p) => shared.add(p));
      }
    }
    return medications.filter((m) => ids.has(m.id));
  };
  const today = dayInZone(now, timeZone);
  const wideDays = daysBetween(from, today) + 2;
  const yesterdayMs = startOfDay(addDays(today, -1), timeZone).getTime();
  const isBefore = (d: DueDose) => new Date(d.occurredAt).getTime() < yesterdayMs;
  const readings = (read: readonly DueMedication[], given: readonly DueDose[]): Readings => ({
    wide: slotsOf(doseRecord({ ...input, medications: read, doses: given, days: wideDays })),
    due: dueDoses({
      medications: read,
      passes,
      changes,
      doses: given.filter((d) => !isBefore(d)),
      lastAnswers: [...lastAnswers, ...given.filter(isBefore)],
      now,
      timeZone,
    }).matched,
  });

  const placed: DueDose[] = [...doses];
  // Each set of medications (no two overlap) as read with the doses so far.
  const read = new Map<string, Readings>();
  const place = (outcome: SheetDoseOutcome, i: number): SheetDosePlanned => {
    if (outcome.outcome !== "add") return outcome;
    const { slot } = outcome;

    const meds = readWith(slot);
    const readIds = new Set(meds.map((m) => m.id));
    const key = [...readIds].join();
    const before = read.get(key) ?? readings(meds, placed);
    read.set(key, before);
    const { schedule } = slot.medication;
    const followsRound =
      isIntervalPassSlot(slot) && schedule.type === "interval" && schedule.from === "given";
    const answered = followsRound
      ? before.wide.flatMap((s) =>
          s.dose && roundKey(s) === roundKey(slot) ? [new Date(s.dose.occurredAt).getTime()] : [],
        )
      : [];
    const slotMs = new Date(slot.at).getTime();
    const ms = answered.length ? Math.max(slotMs, Math.min(...answered)) : slotMs;
    if (ms > now.getTime()) return { outcome: "cantPlace", slot };

    const occurredAt = new Date(ms).toISOString();
    const dose = (id: string): DueDose => ({
      id,
      occurredAt,
      details: {
        medicationId: slot.medication.id,
        status: marks[i]!.status,
        scheduledFor: slot.time,
        passId: slot.passId,
      },
    });
    // Doses at one moment are read in id order, and its id isn't known here: both ends.
    const tied = placed.filter((d) => new Date(d.occurredAt).getTime() === ms);
    const last = `${tied.length ? "\uffff" : ""}sheet:${i}`;
    const ids = tied.some((d) => readIds.has(d.details.medicationId)) ? [` sheet:${i}`, last] : [last];
    let after = before;
    const fits = ids.every((id) => {
      after = readings(meds, [...placed, dose(id)]);
      return (
        answers(slot, dose(id), after.wide) &&
        unmoved(slot, before.wide, after.wide) &&
        unmoved(slot, before.due, after.due) &&
        !takesName(before.wide, after.wide)
      );
    });
    if (!fits) return { outcome: "cantPlace", slot };
    placed.push(dose(last));
    read.set(key, after);
    return { outcome: "add", slot, occurredAt };
  };

  const plan = outcomes.map(place);
  // A slot a mark has named, by medication and moment: a later pass's slot there is a repeat.
  const named = new Set(plan.flatMap((o) => ("slot" in o ? [momentKey(o.slot)] : [])));
  // The marks with no slot, read again with the doses placed: a dose answering an
  // unanswered chain's round opens its next, so each pass may fill one round more.
  for (let pass = 0; pass < marks.length; pass += 1) {
    const open = plan.flatMap((o, i) => (o.outcome === "noSlot" ? [i] : []));
    if (!open.length) break;
    const again = sheetDoseOutcomes({
      record: doseRecord({ ...input, doses: placed }),
      marks: open.map((i) => marks[i]!),
      now,
      earliestDay,
    });
    let added = false;
    for (const [n, outcome] of again.entries()) {
      if (outcome.outcome === "noSlot") continue;
      const i = open[n]!;
      if ("slot" in outcome && named.has(momentKey(outcome.slot))) {
        plan[i] = { outcome: "repeated", slot: outcome.slot };
        continue;
      }
      plan[i] = place(outcome, i);
      if ("slot" in outcome) named.add(momentKey(outcome.slot));
      added ||= plan[i].outcome === "add";
    }
    if (!added) break;
  }
  return plan;
}
