import type { DoseDetails, MedicationSchedule, MedicationStatus } from "./medication";
import type { TimedSlot } from "./medicationPass";
import type { DoseSlotName, HistoryPass, IntervalSpan, ScheduleChange } from "./scheduleHistory";
import type { IntervalRule } from "./intervalRule";

import { addDays } from "../../../domain/core/entryTiming";
import { dayInZone, startOfDay, timeInZone, zonedInstant } from "../../../domain/core/zonedDay";
import { DAY_MS } from "../../../domain/core/time";
import { DOSE_OVERDUE_AFTER_MINUTES } from "../../../domain/medications/dosePush";
import { isForNightBefore } from "../../../domain/medications/slotDay";
import { intervalWindowMinutes } from "./intervalRule";
import { intervalRounds, intervalSlots, isReplacedBy } from "./intervalSlots";
import { hasNoSlot, MEDICATION_LIMITS, slotAmount } from "./medication";
import { scheduleWithPasses } from "./medicationPass";
import { scheduleHistory, unreadSchedule } from "./scheduleHistory";

// What's due today: a plain function of `now`, so a timer re-evaluates it
// (`useDueDoses`) and tests pin every boundary. Schedule times are the
// recipient's (`timeZone`), whatever zone the device is in. Missed doses are
// worked out here, never written. Pure; web:unit tests it.

/** What `dueDoses` needs of a medication (a `LocalMedication` fits). */
export type DueMedication = {
  id: string;
  name: string;
  strength: string | null;
  dose: string | null;
  schedule: MedicationSchedule;
  status: MedicationStatus;
  deletedAt: string | null;
  /** ISO 8601: no slots on days before the one it was added. */
  createdAt?: string | null;
  /** "YYYY-MM-DD": no slots on days before it started. */
  startedOn?: string | null;
  /** "YYYY-MM-DD": while completed or discontinued, no slots from this day on (`doseSlotsBetween`). */
  stoppedOn?: string | null;
};

/** What `dueDoses` needs of a dose entry (a `DoseEntry` fits). */
export type DueDose = {
  id: string;
  /** ISO 8601. */
  occurredAt: string;
  details: Pick<DoseDetails, "medicationId" | "status" | "scheduledFor"> & {
    passId?: DoseDetails["passId"];
    /** The round it was logged in (`duePasses`, Given all). */
    passLogId?: DoseDetails["passLogId"];
    amount?: DoseDetails["amount"];
  };
  /** Who logged it (the user id), when known. */
  createdBy?: string | null;
};

/** How long after its time an unanswered slot turns overdue, in minutes (it is due from its time). */
export const OVERDUE_AFTER_MINUTES = DOSE_OVERDUE_AFTER_MINUTES;

export type SlotState = "upcoming" | "due" | "overdue" | "given" | "skipped" | "refused" | "missed";

/** One scheduled time of one medication on one day. */
export type DoseSlot = {
  /**
   * Its schedule is the stored one, but on an interval pass's slot: there it's
   * the interval it reads as (`scheduleWithPasses`), under the rule it had then.
   */
  medication: DueMedication;
  /** The recipient's day, "YYYY-MM-DD". */
  day: string;
  /** The schedule time, "HH:MM" in the recipient's zone: its pass's time, or its own. */
  time: string;
  /** The pass the slot is in, or null for a time of its own. */
  passId: string | null;
  /** What's given: the slot's amount, else the medication's dose at the slot's time (`slotAmount`, `doseAt`). */
  amount: string | null;
  /** The moment it falls (ISO 8601). */
  at: string;
  state: SlotState;
  /** The dose that answers it, when one does. */
  dose: DueDose | null;
  /**
   * Extra doses: given ones that would have answered it but found it already
   * given (each answers nothing, `doseWarnings`'s `alreadyGiven`), in time
   * order. Empty unless `dose` was given too.
   */
  extra: DueDose[];
  /**
   * True on an unanswered interval slot whose rule a schedule change has
   * ended: `missed`, but nobody is waiting for it. Left out otherwise.
   */
  ended?: boolean;
  /**
   * True on an unanswered interval slot due before its rule was set or its
   * medication added (a first dose set in the past): it's open here, but
   * nobody is pinged for it. Left out otherwise.
   */
  beforeSet?: boolean;
};

export type AsNeededToday = {
  /** Its schedule as it reads: as needed of its own, or its as-needed Med time's (`scheduleWithPasses`). */
  medication: DueMedication;
  /** The as-needed Med time it's taken in, or null for as needed of its own. */
  passId: string | null;
  /**
   * Doses given in the last 24 hours (skipped and refused ones don't count):
   * hours, not a calendar day, so midnight frees none and a clock change moves
   * none. One exactly 24 hours old no longer counts; one dated a little ahead
   * (another phone's clock) does.
   */
  count: number;
  max: number | null;
  /** How many more now, or null without a maximum. */
  left: number | null;
  /** The counted doses past the maximum (the extra ones), in time order; none without a maximum. */
  extra: DueDose[];
  /** When the counted doses were given (ISO 8601), in time order. */
  givenAt: string[];
  /** The least gap between doses, in minutes, or null without one. */
  minMinutes: number | null;
  /**
   * When the next dose is allowed (ISO 8601), while that is still ahead; else
   * null (one is allowed now). The later of two moments: the end of the gap
   * since the latest given dose, and, with none left, when enough counted doses
   * are 24 hours old to be under the maximum again (at the maximum the oldest;
   * past it, a later one). A dose dated a little ahead counts for both.
   */
  nextAt: string | null;
  /** Every given dose fed (`doses` and `lastAnswers`: the feed's, 8 days back), when it was given, in time order. */
  recentGivenAt: string[];
};

export type DueDoses = {
  /** The moment it was read for (ISO 8601). */
  now: string;
  /** Today, in the recipient's zone. */
  day: string;
  /**
   * Today's slots, by time, then medication name. An interval dose still open
   * from an earlier day (one counted from when given stays overdue) is here
   * too, not in `yesterday`; one missed today isn't (it's in `matched`).
   */
  slots: DoseSlot[];
  /**
   * Each interval medication's next dose when it falls tomorrow (nothing of
   * its own is still to come today), by time: the real next dose, never a
   * repeat of today's first time. An interval is at most a day, so the next
   * one is never later.
   */
  tomorrow: DoseSlot[];
  /** Yesterday's slots (answered or missed), by time. */
  yesterday: DoseSlot[];
  /** Yesterday's slots nothing answered. */
  missed: DoseSlot[];
  /** The slots matching ran over: the days either side too, so `doseWarnings` reads the same ones. */
  matched: DoseSlot[];
  /** Current as-needed medications, by name, with their count over the last 24 hours. */
  asNeeded: AsNeededToday[];
  /**
   * The medications whose own schedule now has no slot (`hasNoSlot`), by id:
   * a dose of one is written to none, though `matched` has the slots of the
   * days before it changed. One in an as-needed Med time isn't here: it's
   * stored as a slot in it, and a dose from before that change still names
   * its clock slot.
   */
  slotless: ReadonlySet<string>;
  /**
   * The given doses naming a time that answer no slot and are no slot's extra,
   * in time order: their time has left the schedule since.
   */
  unslotted: DueDose[];
  windowMinutes: number;
  /** The recipient's zone the day and times are in. */
  timeZone: string;
};

export type DueDosesInput = {
  medications: readonly DueMedication[];
  /** The group's passes, deleted ones too: a pass slot falls at its pass's time, or on its interval. */
  passes?: readonly HistoryPass[];
  /** Live doses (not deleted) from yesterday's start on, any order. */
  doses: readonly DueDose[];
  /**
   * Each interval medication's doses (given, skipped or refused) from before
   * yesterday's start, from the latest one that surely answered its chain on
   * (`intervalAnswerGapMinutes`): a from-given chain goes on from the dose that
   * really answered it, never an extra one after it. Required, so no caller
   * quietly leaves it out; ones from yesterday on are left to `doses`. The feed
   * adds every medication's doses of the 7 days before (`dueFeedWindow`): an
   * as-needed one's are counted, as 24 hours can reach past yesterday's start
   * (a day the clocks go forward has 23, and a dose may be backdated).
   */
  lastAnswers: readonly DueDose[];
  now: Date;
  /** The recipient's IANA zone. */
  timeZone: string;
  /** A slot is overdue this long after its time (default `OVERDUE_AFTER_MINUTES`). */
  overdueAfterMinutes?: number;
  /** How far a dose reaches for its slot: the nearest open one this close (default 120). */
  windowMinutes?: number;
  /**
   * The group's `medicationChange` entries from the first day read on (for
   * `dueDoses`, two days before today), deleted ones too: each day reads the
   * schedule it had (`scheduleHistory`). Left out: the schedule as it is now.
   */
  changes?: readonly ScheduleChange[];
  /**
   * Completed and discontinued medications have slots too, up to their stop,
   * as `doseSlotsBetween` reads them: for an old dose of one, `now` being its
   * moment. Left out: only current ones have any.
   */
  withStopped?: boolean;
};

const MINUTE = 60_000;

/**
 * The given doses (`givenMs`, in time order) of the fullest 24 hours a dose at
 * `ms` would share: those before it, after it or on both sides, as a backdated
 * one can fill up a stretch that ends later. Of two as full, the later.
 */
const fullestDayWith = (givenMs: readonly number[], ms: number) => {
  const starts = [...givenMs.filter((g) => g > ms - DAY_MS && g <= ms), ms];
  return starts.reduce<number[]>((best, start) => {
    const within = givenMs.filter((g) => g >= start && g < start + DAY_MS);
    return within.length >= best.length ? within : best;
  }, []);
};

const byTime = (a: DueDose, b: DueDose) =>
  a.occurredAt.localeCompare(b.occurredAt) || a.id.localeCompare(b.id);

/** Whether a slot is a round of an interval pass (as `dueDoses` read it). */
export const isIntervalPassSlot = ({
  medication: { schedule },
  passId,
}: Pick<DoseSlot, "medication" | "passId">) =>
  !!passId && schedule.type === "interval" && schedule.passId === passId;

/** The medications with the schedules the history reads: one read through an interval pass already, as its slot there. */
const storedSchedules = (medications: readonly DueMedication[], passes: readonly HistoryPass[]) =>
  medications.map((m) => {
    const schedule = unreadSchedule(m.schedule, passes);
    return schedule === m.schedule ? m : { ...m, schedule };
  });

/** Whether its own schedule has no slot: not one read as needed through its Med time, which is stored as a slot. */
const isSlotless = ({ schedule }: DueMedication) =>
  hasNoSlot(schedule) && !(schedule.type === "asNeeded" && schedule.passId);

const isActive = (m: DueMedication) => m.status === "current" && !m.deletedAt;

// One collator: `localeCompare` with options makes its own at every call.
const nameOrder = new Intl.Collator(undefined, { sensitivity: "base" });

const byName = (a: DueMedication, b: DueMedication) =>
  nameOrder.compare(a.name, b.name) || a.id.localeCompare(b.id);

/** Whether a medication has slots on `day`: not before it started, nor before the day it was added. */
const scheduledOn = (m: DueMedication, day: string, timeZone: string) => {
  if (m.startedOn && day < m.startedOn) return false;
  if (m.createdAt) {
    const added = new Date(m.createdAt);
    if (!Number.isNaN(added.getTime()) && day < dayInZone(added, timeZone)) return false;
  }
  return true;
};

type Working = {
  slot: Omit<DoseSlot, "state" | "dose" | "extra">;
  ms: number;
  dose: DueDose | null;
  /** Its amount is several joined (`slotAtTime`). */
  isJoined?: boolean;
  extra?: DueDose[];
  /** Skipped or refused answers a given dose replaced: still this slot's, never another's. */
  replaced?: DueDose[];
};

/**
 * A medication's one slot at a time: a pass's, the first, ahead of a time of
 * its own. When the others there have another amount, it has them all
 * ("1 tablet + 2 tablets"), given as one dose; null when they are together
 * longer than a dose holds, never a part. One amount alone is always whole: a
 * dose too long to hold it is refused, not logged without it.
 */
const slotAtTime = (all: readonly TimedSlot[], time: string, dose: string | null) => {
  const here = all.filter((s) => s.time === time);
  const first = here.find((s) => s.passId) ?? here[0];
  const amounts = [...(first ? [first] : []), ...here].flatMap((s) => slotAmount({ dose }, s) ?? []);
  const byText = new Map([...amounts].reverse().map((a) => [a.toLowerCase(), a]));
  const each = [...new Set(amounts.map((a) => byText.get(a.toLowerCase())!))];
  const amount = each.join(" + ");
  return {
    passId: first?.passId ?? null,
    isJoined: each.length > 1,
    amount: amount && (each.length < 2 || amount.length <= MEDICATION_LIMITS.doseAmount) ? amount : null,
  };
};

/** Every medication's slots on `days`, as `slotsOn` gives them. */
const expandSlots = (
  medications: readonly DueMedication[],
  days: readonly string[],
  timeZone: string,
  slotsOn: (m: DueMedication, day: string) => readonly TimedSlot[],
  doseAt: (m: DueMedication, ms: number) => string | null,
): Working[] => {
  const working: Working[] = [];
  for (const medication of medications) {
    for (const d of days) {
      if (!scheduledOn(medication, d, timeZone)) continue;
      const slots = slotsOn(medication, d);
      for (const time of new Set(slots.map((s) => s.time))) {
        const at = zonedInstant(d, time, timeZone);
        const { passId, amount, isJoined } = slotAtTime(slots, time, doseAt(medication, at.getTime()));
        working.push({
          slot: {
            medication,
            day: d,
            time,
            passId,
            amount,
            at: at.toISOString(),
          },
          ms: at.getTime(),
          dose: null,
          ...(isJoined && { isJoined }),
        });
      }
    }
  }
  return working;
};

const nearest = (candidates: readonly Working[], ms: number) =>
  candidates.reduce<Working | null>(
    (best, w) => (!best || Math.abs(w.ms - ms) < Math.abs(best.ms - ms) ? w : best),
    null,
  );

const inWindow = (candidates: readonly Working[], ms: number, windowMinutes: number) =>
  candidates.filter((w) => Math.abs(w.ms - ms) <= windowMinutes * MINUTE);

/** The medication's slots a dose names: its pass's, else its time's; null when it names neither any more. */
const namedSlots = (own: readonly Working[], { passId, scheduledFor }: DoseSlotName) => {
  const inPass = passId ? own.filter((w) => w.slot.passId === passId) : [];
  if (inPass.length) return inPass;
  const atTime = scheduledFor ? own.filter((w) => w.slot.time === scheduledFor) : [];
  return atTime.length ? atTime : null;
};

/**
 * Of one name's slots, the one at `ms`: the nearest within the window, else the
 * one on its day, or the night before's when that is far ahead
 * (`isForNightBefore`, as `doseSlotDay` gives its id), by the time the dose
 * names, so a Med time moved since keeps its answered doses.
 */
const slotAt = (
  named: readonly Working[],
  { scheduledFor }: DoseSlotName,
  ms: number,
  windowMinutes: number,
  timeZone: string,
) => {
  const day = dayInZone(new Date(ms), timeZone);
  const isLastNight = (w: Working) => isForNightBefore(ms, scheduledFor ?? w.slot.time, timeZone);
  return (
    nearest(inWindow(named, ms, windowMinutes), ms) ??
    named.find((w) => w.slot.day === day && !isLastNight(w)) ??
    named.find((w) => w.slot.day === addDays(day, -1) && isLastNight(w)) ??
    null
  );
};

/** What a dose says about its slot, and whether its medication wasn't on clock times when it was given. */
type AnswerName = DoseSlotName & { isOffClock?: boolean };

/**
 * The slot a dose naming none is for with no slot in the window: last night's
 * latest, while its time is far ahead again tonight (`isForNightBefore`), until
 * the same hour as a dose naming it, though this morning's is nearer. So a
 * 20:00 medicine logged at 00:45 from a plain choice is last night's; by day,
 * none, nor once its schedule is another kind (`isOffClock`): on an interval,
 * that one's round. None either when one of today's came due since (00:00, for
 * a dose at 02:30): the dose may be for that one.
 */
const lastNightSlot = (
  own: readonly Working[],
  { isOffClock }: AnswerName,
  ms: number,
  windowMinutes: number,
  timeZone: string,
) => {
  if (isOffClock || inWindow(own, ms, windowMinutes).length) return null;
  const yesterday = addDays(dayInZone(new Date(ms), timeZone), -1);
  const lastNights = own.filter(
    (w) => w.slot.day === yesterday && isForNightBefore(ms, w.slot.time, timeZone),
  );
  const slot = nearest(lastNights, ms);
  return slot && own.some((w) => w.ms > slot.ms && w.ms <= ms) ? null : slot;
};

/**
 * The slot of last night's a dose of `medicationId` at `at` is written against
 * when none is in the window (`lastNightSlot`), for every writer that names the
 * slot of a plain dose (Jot's, the connector's). Null when a dose far from this
 * one answered it already: this one is a dose of its own, never a repeat of
 * that one, and stays unnamed (the engine still counts it as last night's extra).
 */
export const lastNightSlotFor = (due: DueDoses, medicationId: string, at: Date): DoseSlot | null => {
  const ms = at.getTime();
  const slots = due.matched.filter(
    (s) =>
      s.medication.id === medicationId && s.medication.schedule.type !== "interval" && !isIntervalPassSlot(s),
  );
  const own = slots.map((slot): Working => ({ slot, ms: msOf(slot.at), dose: slot.dose }));
  const isOffClock =
    due.slotless.has(medicationId) || due.asNeeded.some((a) => a.medication.id === medicationId);
  const hit = lastNightSlot(own, { isOffClock }, ms, due.windowMinutes, due.timeZone);
  const slot = hit && slots[own.indexOf(hit)];
  if (!slot) return null;
  return slot.dose && Math.abs(msOf(slot.dose.occurredAt) - ms) > due.windowMinutes * MINUTE ? null : slot;
};

/**
 * The given slot a surplus dose would have answered (an extra dose), or null:
 * the slot its name points to, else the nearest given one in the window, else
 * last night's (`lastNightSlot`), as `doseWarnings` finds it.
 */
const slotGivenTwice = (
  own: readonly Working[],
  name: AnswerName,
  ms: number,
  windowMinutes: number,
  timeZone: string,
) => {
  const named = namedSlots(own, name);
  const slot = named
    ? slotAt(named, name, ms, windowMinutes, timeZone)
    : (nearest(
        inWindow(own, ms, windowMinutes).filter((w) => w.dose?.details.status === "given"),
        ms,
      ) ?? lastNightSlot(own, name, ms, windowMinutes, timeZone));
  return slot?.dose?.details.status === "given" ? slot : null;
};

/** The open slot a dose would answer, or null (a surplus dose). */
const slotToAnswer = (
  own: readonly Working[],
  name: AnswerName,
  ms: number,
  windowMinutes: number,
  timeZone: string,
) => {
  const named = namedSlots(own, name);
  if (!named) {
    const open = own.filter((w) => !w.dose);
    const lastNight = lastNightSlot(own, name, ms, windowMinutes, timeZone);
    return nearest(inWindow(open, ms, windowMinutes), ms) ?? (lastNight?.dose ? null : lastNight);
  }
  // The slot it's for, answered or not: one already answered makes this dose surplus.
  const slot = slotAt(named, name, ms, windowMinutes, timeZone);
  return slot && !slot.dose ? slot : null;
};

/**
 * The slot whose skipped or refused answer a given dose replaces, or null: the
 * one its name points to, else the nearest in the window, answered no later
 * than the dose. For a dose with no open slot to answer (`slotToAnswer`).
 */
const slotToReplace = (
  own: readonly Working[],
  name: AnswerName,
  ms: number,
  windowMinutes: number,
  timeZone: string,
) => {
  const named = namedSlots(own, name);
  const slot = named
    ? slotAt(named, name, ms, windowMinutes, timeZone)
    : (nearest(inWindow(own, ms, windowMinutes), ms) ??
      lastNightSlot(own, name, ms, windowMinutes, timeZone));
  return slot?.dose && isReplacedBy(slot.dose, ms) ? slot : null;
};

/** Each medication's schedule history, and what a dose names when read through it. */
const historiesOf = (
  medications: readonly DueMedication[],
  { passes, changes, timeZone, windowMinutes }: HistoryInput,
) => {
  const histories = new Map(
    medications.map((medication) => [
      medication.id,
      scheduleHistory({ medication, passes, changes, timeZone }),
    ]),
  );
  return {
    slotsOn: (m: DueMedication, day: string) => histories.get(m.id)?.slotsOn(day) ?? [],
    intervalsOf: (m: DueMedication, from: Date, to: Date) =>
      histories.get(m.id)?.intervalsBetween(from.getTime(), to.getTime()) ?? [],
    doseAt: (m: DueMedication, ms: number) => histories.get(m.id)?.doseAt(ms) ?? m.dose,
    /** Whether a slot nothing answered is left out: its stop was set back over it (`isStoppedAsOf`). */
    isDropped: (m: DueMedication, ms: number) => histories.get(m.id)?.isStoppedAsOf(ms) ?? false,
    nameOf: (dose: DueDose): AnswerName | null => {
      const history = histories.get(dose.details.medicationId);
      if (!history) return dose.details;
      const name = history.doseName(dose, windowMinutes);
      return name && { ...name, isOffClock: !history.isOnClock(msOf(dose.occurredAt)) };
    },
  };
};

type HistoryInput = {
  passes: readonly HistoryPass[];
  changes: readonly ScheduleChange[];
  timeZone: string;
  windowMinutes: number;
};

/** Each dose answers at most one slot (the rules are `dueDoses`'s); one replaced answers none. */
const answerSlots = (
  working: Working[],
  doses: readonly DueDose[],
  windowMinutes: number,
  timeZone: string,
  nameOf: (dose: DueDose) => AnswerName | null,
) => {
  // Doses that name a pass or a slot first, then the rest; each in time order,
  // so the earliest keeps the slot.
  // One for an interval pass's round answers no clock slot.
  const slotNames = new Map(
    doses.flatMap((d) => {
      const name = nameOf(d);
      return name ? [[d, name] as const] : [];
    }),
  );
  const nameFor = (d: DueDose) => slotNames.get(d) ?? d.details;
  const names = (d: DueDose) => !!nameFor(d).passId || !!nameFor(d).scheduledFor;
  const ordered = [...slotNames.keys()].sort((a, b) => {
    const named = Number(!names(a)) - Number(!names(b));
    return named || a.occurredAt.localeCompare(b.occurredAt) || a.id.localeCompare(b.id);
  });
  for (const dose of ordered) {
    const ms = new Date(dose.occurredAt).getTime();
    if (Number.isNaN(ms)) continue;
    const own = working.filter((w) => w.slot.medication.id === dose.details.medicationId);
    const match = slotToAnswer(own, nameFor(dose), ms, windowMinutes, timeZone);
    if (match) {
      match.dose = dose;
      continue;
    }
    if (dose.details.status !== "given") continue;
    const refused = slotToReplace(own, nameFor(dose), ms, windowMinutes, timeZone);
    if (refused?.dose) {
      refused.replaced = [...(refused.replaced ?? []), refused.dose];
      refused.dose = dose;
      continue;
    }
    const twice = slotGivenTwice(own, nameFor(dose), ms, windowMinutes, timeZone);
    if (twice) twice.extra = [...(twice.extra ?? []), dose];
  }
};

/** The slots with their states at `now` (`today` is its day): answered, missed once their day ended, else by the clock. */
const settle = (
  working: readonly Working[],
  { now, today, overdueAfterMinutes }: { now: Date; today: string; overdueAfterMinutes: number },
): DoseSlot[] => {
  const nowMs = now.getTime();
  const stateOf = (w: Working): SlotState => {
    if (w.dose) return w.dose.details.status;
    if (w.slot.day < today) return "missed";
    if (nowMs < w.ms) return "upcoming";
    return nowMs - w.ms >= overdueAfterMinutes * MINUTE ? "overdue" : "due";
  };
  return working
    .map((w): DoseSlot => ({
      ...w.slot,
      // Given of two amounts at one time, maybe one alone: what the dose says.
      ...(w.isJoined && w.dose?.details.amount && { amount: w.dose.details.amount }),
      state: stateOf(w),
      dose: w.dose,
      extra: [...(w.extra ?? [])].sort(byTime),
    }))
    .sort(bySlotTime);
};

const bySlotTime = (a: DoseSlot, b: DoseSlot) =>
  a.at.localeCompare(b.at) || byName(a.medication, b.medication);

const msOf = (iso: string) => new Date(iso).getTime();

/** A missed slot a stop was set back over; one still open stays, as its dose may still be owed. */
const isLeftOut = (slot: DoseSlot, isDropped: (m: DueMedication, ms: number) => boolean) =>
  slot.state === "missed" && isDropped(slot.medication, msOf(slot.at));

/**
 * Of an interval medication's slots (one rule's instances), the one a dose at
 * `ms` is for: the open one it would answer (from due, the nearest within the
 * window; from given, the open one once it's a window short of due), else the
 * answered one it comes after (from due, the nearest within the window; from
 * given, the one answered latest at or before `ms`, less than an interval
 * before), or null.
 */
export const intervalSlotAt = (own: readonly DoseSlot[], rule: IntervalRule, ms: number): DoseSlot | null => {
  const windowMs = intervalWindowMinutes(rule.everyMinutes) * MINUTE;
  const nearest = (slots: readonly DoseSlot[]) =>
    slots
      .filter((s) => Math.abs(msOf(s.at) - ms) <= windowMs)
      .reduce<DoseSlot | null>(
        (best, s) => (!best || Math.abs(msOf(s.at) - ms) < Math.abs(msOf(best.at) - ms) ? s : best),
        null,
      );
  const open = own.filter((s) => !s.dose && s.state !== "missed");
  const answered = own.filter((s) => s.dose);
  if (rule.from === "due") return nearest(open) ?? nearest(answered);
  const due = open.find((s) => ms >= msOf(s.at) - windowMs);
  if (due) return due;
  return answered
    .filter((s) => {
      const doseMs = msOf(s.dose!.occurredAt);
      return doseMs <= ms && ms - doseMs < rule.everyMinutes * MINUTE;
    })
    .reduce<DoseSlot | null>(
      (latest, s) => (!latest || msOf(s.dose!.occurredAt) > msOf(latest.dose!.occurredAt) ? s : latest),
      null,
    );
};

/** An id no stored dose has (not a UUID), for the dose being planned. */
const PLANNED_DOSE_ID = "planned";

/**
 * The interval instance a dose of `dose.medicationId` at `when` is for, by the
 * rule every quick entry writer names it with: the one it answers when added
 * to the doses there are (`slotsWith` reads what's due with those doses, the
 * medication's slots only), else the answered one it comes after
 * (`intervalSlotAt`), or null. `rule` is its schedule as its passes make it
 * read (`scheduleWithPasses`).
 */
export const intervalSlotFor = (
  slotsWith: (doses: readonly DueDose[]) => DueDoses,
  doses: readonly DueDose[],
  rule: IntervalRule & { passId?: string | null },
  dose: Pick<DoseDetails, "medicationId" | "status">,
  when: Date,
): DoseSlot | null => {
  const planned: DueDose = {
    id: PLANNED_DOSE_ID,
    occurredAt: when.toISOString(),
    details: {
      medicationId: dose.medicationId,
      status: dose.status,
      scheduledFor: null,
      // As it'll be written: in an interval med time, for its rounds, not a clock slot from before.
      passId: rule.passId ?? null,
    },
  };
  const matched = slotsWith([...doses, planned]).matched;
  return (
    matched.find((s) => s.dose?.id === PLANNED_DOSE_ID) ??
    intervalSlotAt(
      matched.filter((s) => s.dose && isIntervalPassSlot(s) === !!rule.passId),
      rule,
      when.getTime(),
    )
  );
};

type IntervalInput = {
  doses: readonly DueDose[];
  lastAnswers: readonly DueDose[];
  from: Date;
  to: Date;
  now: Date;
  timeZone: string;
  overdueAfterMinutes: number;
  doseAt: (m: DueMedication, ms: number) => string | null;
  /** The interval rules a medication had over `[from, to)` (`scheduleHistory`). */
  intervalsOf: (m: DueMedication, from: Date, to: Date) => IntervalSpan[];
  /** Doses that answered a clock slot (a day before a switch to an interval): none of its instances. */
  answeredClock: ReadonlySet<string>;
  /**
   * Every medication that may have been in an interval pass, stopped ones too:
   * their doses answer its rounds.
   */
  inRounds: readonly DueMedication[];
};

const isOpenState = (state: SlotState) => state === "upcoming" || state === "due" || state === "overdue";

/** Given doses answering none, after one that's given (`intervalSlotAt`), are that one's extra doses. */
const addExtras = (slots: readonly DoseSlot[], rule: IntervalRule, doses: readonly DueDose[]) => {
  const answering = new Set(slots.flatMap((s) => (s.dose ? [s.dose.id] : [])));
  for (const dose of [...doses].sort(byTime)) {
    if (answering.has(dose.id) || dose.details.status !== "given") continue;
    const slot = intervalSlotAt(slots, rule, msOf(dose.occurredAt));
    if (slot?.dose?.details.status === "given") slot.extra.push(dose);
  }
};

/** A medication's doses over the range, and its last answers from before it, but the ones answering a clock slot. */
const intervalDoses = (medication: DueMedication, input: IntervalInput) => {
  const mine = (d: DueDose) => d.details.medicationId === medication.id && !input.answeredClock.has(d.id);
  const recent = input.doses.filter(mine);
  const recentIds = new Set(recent.map((d) => d.id));
  const earlier = input.lastAnswers.filter(
    (d) => mine(d) && msOf(d.occurredAt) < input.from.getTime() && !recentIds.has(d.id),
  );
  return { recent, earlier };
};

const inSpan = (span: IntervalSpan) => (d: DueDose) => {
  const ms = msOf(d.occurredAt);
  return ms >= span.from && ms < span.to;
};

/** The rule from a span's start on: a from-given chain never starts before it. */
const ruleFrom = (rule: IntervalSpan["rule"], from: number) =>
  rule.from === "given" && Date.parse(rule.startsAt) < from
    ? { ...rule, startsAt: new Date(from).toISOString() }
    : rule;

/** Whether a span's rounds are shared: an interval pass's, from given. */
const inSharedRounds = ({ rule }: IntervalSpan) => !!rule.passId && rule.from === "given";

/** Whether a moment came before the minute the span's rule was set in (`DoseSlot.beforeSet`). */
const isBeforeSet = (span: IntervalSpan, ms: number) =>
  ms < Math.floor((span.setAt ?? span.from) / MINUTE) * MINUTE;

/** A medication as its interval slots carry it: in a pass, read as the rule it had then. */
const asRead = (medication: DueMedication, rule: IntervalSpan["rule"]) =>
  rule.passId ? { ...medication, schedule: rule } : medication;

/**
 * One medication's slots under rules of its own chain or grid (`intervalSlots`):
 * every interval but a from-given pass's, whose chain is shared.
 */
const ownIntervalSlots = (medication: DueMedication, input: IntervalInput): DoseSlot[] => {
  const fromMs = input.from.getTime();
  const spans = input.intervalsOf(medication, input.from, input.to).filter((span) => !inSharedRounds(span));
  if (!spans.length) return [];
  const { recent, earlier } = intervalDoses(medication, input);
  const bySpan = spans.map((span) => {
    const rule = ruleFrom(span.rule, span.from);
    const ended = span.to <= input.now.getTime();
    const slots = intervalSlots({
      ...input,
      rule,
      doses: [...earlier, ...recent].filter(inSpan(span)),
      lastAnswer: null,
      from: new Date(Math.max(fromMs, span.from)),
      to: new Date(Math.min(input.to.getTime(), span.to)),
    })
      // An instance due and answered before the range is only where the chain
      // goes on from; one due inside it keeps a dose given just before it.
      .filter(
        (instance) =>
          !instance.dose || msOf(instance.dose.occurredAt) >= fromMs || msOf(instance.at) >= fromMs,
      )
      .map((instance): DoseSlot => ({
        medication: asRead(medication, span.rule),
        day: instance.day,
        time: instance.time,
        passId: span.rule.passId ?? null,
        amount: slotAmount({ dose: input.doseAt(medication, msOf(instance.at)) }, { amount: rule.amount }),
        at: instance.at,
        state: ended && isOpenState(instance.state) ? "missed" : instance.state,
        dose: instance.dose,
        extra: [],
        ...(ended && !instance.dose && { ended: true }),
        ...(!instance.dose && isBeforeSet(span, msOf(instance.at)) && { beforeSet: true }),
      }));
    addExtras(slots, rule, recent.filter(inSpan(span)));
    return slots;
  });
  // A restart whose first dose was the old rule's too has it once: the new
  // rule's, unless only the old one's was answered.
  return bySpan.flatMap((slots, i) => {
    const later = new Map(bySpan.slice(i + 1).flatMap((next) => next.map((s) => [s.at, s] as const)));
    return slots.filter((s) => {
      const again = later.get(s.at);
      return !again || (!!s.dose && s.dose.id !== again.dose?.id);
    });
  });
};

type RoundMember = { medication: DueMedication; span: IntervalSpan };

/** Earliest first (an open start is -Infinity, so no subtraction). */
const byStart = (a: RoundMember, b: RoundMember) =>
  Number(a.span.from > b.span.from) - Number(a.span.from < b.span.from);

/**
 * Who shares each chain of a from-given interval pass: one per rule it had,
 * and a new one after a time nobody was in it.
 */
const sharedChains = (input: IntervalInput): RoundMember[][] => {
  const byRule = new Map<string, RoundMember[]>();
  for (const medication of input.inRounds) {
    const spans = input.intervalsOf(medication, new Date(0), input.to).filter(inSharedRounds);
    for (const span of spans) {
      const { passId, everyMinutes, startsAt } = span.rule;
      const key = `${passId}|${everyMinutes}|${Date.parse(startsAt)}`;
      byRule.set(key, [...(byRule.get(key) ?? []), { medication, span }]);
    }
  }
  return [...byRule.values()].flatMap((members) => {
    const chains: RoundMember[][] = [];
    let end = Number.NEGATIVE_INFINITY;
    for (const member of [...members].sort(byStart)) {
      const chain = chains.at(-1);
      if (chain && member.span.from <= end) chain.push(member);
      else chains.push([member]);
      end = Math.max(end, member.span.to);
    }
    return chains;
  });
};

/**
 * The slots of from-given interval passes: each chain's rounds are read once
 * over all its medications' doses (`intervalRounds`), and each medication has
 * a slot in every round it was in the pass for (due while it was, and not
 * answered before it joined). One whose own dose didn't come is open until the
 * next round is due, then missed; of its upcoming ones only the first is here.
 */
const sharedRoundSlots = (medications: readonly DueMedication[], input: IntervalInput): DoseSlot[] => {
  const fromMs = input.from.getTime();
  const nowMs = input.now.getTime();
  const shown = new Set(medications.map((m) => m.id));
  return sharedChains(input).flatMap((members) => {
    const doses = members.map(({ medication, span }) => {
      const { recent, earlier } = intervalDoses(medication, input);
      return [...earlier, ...recent].filter(inSpan(span));
    });
    const rule = ruleFrom(members[0]!.span.rule, members[0]!.span.from);
    // Each round's moment is read once, not again for every medication in it.
    const rounds = intervalRounds({ rule, doses: doses.flat(), timeZone: input.timeZone }).map((round) => {
      const at = new Date(round.ms);
      return {
        ...round,
        at: at.toISOString(),
        day: dayInZone(at, input.timeZone),
        time: timeInZone(at, input.timeZone),
      };
    });
    return members.flatMap(({ medication, span }, m) => {
      if (!shown.has(medication.id)) return [];
      const ended = span.to <= nowMs;
      const slots: DoseSlot[] = [];
      for (const [i, round] of rounds.entries()) {
        if (round.ms >= Math.min(input.to.getTime(), span.to)) continue;
        const answer = round.answers.get(medication.id);
        const dose = answer && inSpan(span)(answer) ? answer : null;
        // Due before it joined: its own only once it's in the pass, and the round still open then.
        const closedMs = Math.min(nowMs, round.answeredMs ?? Number.POSITIVE_INFINITY);
        if (!dose && round.ms < span.from && closedMs < span.from) continue;
        const next = rounds[i + 1]?.ms ?? Number.POSITIVE_INFINITY;
        const stateNow = (): SlotState => {
          if (dose) return dose.details.status;
          if (ended || nowMs >= next) return "missed";
          if (nowMs < round.ms) return "upcoming";
          return nowMs - round.ms >= input.overdueAfterMinutes * MINUTE ? "overdue" : "due";
        };
        const state = stateNow();
        // Before the range: only one still open, or answered within it.
        if (round.ms < fromMs && !isOpenState(state) && !(dose && msOf(dose.occurredAt) >= fromMs)) continue;
        if (state === "upcoming" && slots.some((s) => s.state === "upcoming")) continue;
        slots.push({
          medication: asRead(medication, span.rule),
          day: round.day,
          time: round.time,
          passId: span.rule.passId ?? null,
          amount: slotAmount({ dose: input.doseAt(medication, round.ms) }, { amount: span.rule.amount }),
          at: round.at,
          state,
          dose,
          extra: [],
          ...(ended && !dose && { ended: true }),
          ...(!dose && isBeforeSet(span, round.ms) && { beforeSet: true }),
        });
      }
      addExtras(
        slots,
        rule,
        doses[m]!.filter((d) => !rounds.some((r) => r.answers.get(medication.id)?.id === d.id)),
      );
      return slots;
    });
  });
};

/**
 * The interval medications' slots over `[from, to)`: each instance as a slot
 * of its own time (in its interval pass, else in none), under the rule it had
 * then (`scheduleHistory`'s spans). A rule's instances stop at the change that
 * ended it, and one still open then is missed; the next rule starts at its
 * `startsAt` (never before the change), answered only by doses from the
 * change on. A from-given chain runs on from `lastAnswers`, so it seeds from
 * the dose that really answered it; an interval pass's is one chain over all
 * its medications. A given dose answering none, after one that's given
 * (`intervalSlotAt`), is that one's extra dose.
 */
const intervalDoseSlots = (medications: readonly DueMedication[], input: IntervalInput): DoseSlot[] => [
  ...medications.flatMap((medication) => ownIntervalSlots(medication, input)),
  ...sharedRoundSlots(medications, input),
];

/** The doses answering a clock slot, or that did until a given one replaced them. */
const clockAnswers = (working: readonly Working[]) =>
  new Set(working.flatMap((w) => [...(w.dose ? [w.dose] : []), ...(w.replaced ?? [])].map((d) => d.id)));

/** The given doses naming a time with no slot of theirs (`DueDoses.unslotted`). */
const unslottedDoses = (
  doses: readonly DueDose[],
  working: readonly Working[],
  interval: readonly DoseSlot[],
) => {
  const slotted = clockAnswers(working);
  for (const { dose, extra = [] } of [...working, ...interval])
    for (const d of dose ? [dose, ...extra] : extra) slotted.add(d.id);
  return doses
    .filter(({ id, details }) => details.status === "given" && !!details.scheduledFor && !slotted.has(id))
    .sort(byTime);
};

/**
 * Today's slots and yesterday's, each with its state; the as-needed counts.
 *
 * A slot in a pass falls at the pass's time (so moving a pass moves its
 * slots); a slot of its own at its time. A medication with a pass and a time
 * of its own at the same moment has one slot there (the pass's).
 *
 * A dose naming a pass (`passId`) or time (`scheduledFor`) its medication
 * still has answers only a slot of that name. The nearest one within
 * `windowMinutes`, answered or not, is its slot: open, the dose answers it
 * (so 23:30's dose given at 00:10 answers last night); already answered, the
 * dose answers nothing. With none in the window, it answers the open one on
 * the recipient's day it was given (last night's when that day's is over 16
 * hours ahead, so 20:00's given at 00:45), else nothing. So a second dose stays on
 * the timeline and never marks another day's slot. A retimed pass keeps its
 * answered doses. Any other dose answers the nearest open slot within the
 * window. Named doses go first,
 * each kind in time order, so the earliest keeps the slot; but a given dose
 * with no open slot takes the one it's for from a skipped or refused answer
 * before it, which then answers nothing. Slots on the days
 * either side take part in the matching but aren't returned, so a dose
 * answering one of them can't land on a day shown. Unanswered, a slot is
 * `upcoming` before its time, `due` from it, `overdue` `overdueAfterMinutes`
 * after it, and `missed` once its day has ended. Only current, not deleted,
 * scheduled medications have slots (stopped ones too `withStopped`). With `changes`, each day has the slots of
 * its own schedule (`scheduleHistory`), so a slot whose time passed before the
 * medication or the slot was added isn't there.
 */
export function dueDoses({
  medications,
  passes = [],
  doses,
  lastAnswers,
  now,
  timeZone,
  overdueAfterMinutes = OVERDUE_AFTER_MINUTES,
  windowMinutes = 120,
  changes = [],
  withStopped = false,
}: DueDosesInput): DueDoses {
  const day = dayInZone(now, timeZone);
  const yesterdayDay = addDays(day, -1);
  // Stopped ones too: their doses answered the rounds of an interval pass they were in.
  const live = storedSchedules(medications, passes).filter((m) => !m.deletedAt);
  const active = live.filter(isActive).sort(byName);
  const slotted = withStopped ? [...live].sort(byName) : active;
  const reach = [addDays(day, -2), yesterdayDay, day, addDays(day, 1)];
  const history = historiesOf(live, { passes, changes, timeZone, windowMinutes });
  // Every medication: a day before a switch to an interval keeps its clock slots.
  const working = expandSlots(slotted, reach, timeZone, history.slotsOn, history.doseAt);
  // Over all four days, before `settle`: a dose near midnight keeps its own slot.
  answerSlots(working, doses, windowMinutes, timeZone, history.nameOf);
  const interval = intervalDoseSlots(slotted, {
    doses,
    lastAnswers,
    from: startOfDay(yesterdayDay, timeZone),
    to: startOfDay(addDays(day, 2), timeZone),
    now,
    timeZone,
    overdueAfterMinutes,
    doseAt: history.doseAt,
    intervalsOf: history.intervalsOf,
    answeredClock: clockAnswers(working),
    inRounds: live,
  });
  const slots = [...settle(working, { now, today: day, overdueAfterMinutes }), ...interval]
    .filter((s) => !isLeftOut(s, history.isDropped))
    .sort(bySlotTime);

  // As they read: a medication in an as-needed Med time is stored as a slot in it.
  const asNeeded = active
    .map((m) => {
      const schedule = scheduleWithPasses(m.schedule, passes);
      return schedule === m.schedule ? m : { ...m, schedule };
    })
    .filter((m) => m.schedule.type === "asNeeded")
    .map((medication): AsNeededToday => {
      // By id: the two feeds never share a dose, but a screen's reads may turn over apart at midnight.
      const own = new Map(
        [...lastAnswers, ...doses]
          .filter((d) => d.details.medicationId === medication.id && d.details.status === "given")
          .map((d) => [d.id, d]),
      );
      // Moments compare as numbers: the server may feed Postgres text.
      const recent = [...own.values()]
        .map((dose) => ({ dose, iso: dose.occurredAt, ms: msOf(dose.occurredAt) }))
        .filter((d) => !Number.isNaN(d.ms))
        .sort((a, b) => a.ms - b.ms || byTime(a.dose, b.dose));
      const given = recent.filter((d) => d.ms > now.getTime() - DAY_MS);
      const count = given.length;
      const schedule = medication.schedule.type === "asNeeded" ? medication.schedule : null;
      const max = schedule?.maxPerDay ?? null;
      const minMinutes = schedule?.minMinutes ?? null;
      const latest = recent.at(-1);
      const left = max === null ? null : Math.max(0, max - count);
      const gapEndMs = minMinutes && latest ? latest.ms + minMinutes * MINUTE : 0;
      // Under the maximum again once all but `max - 1` of the counted doses are 24 hours old.
      const lastHeld = max === null ? undefined : given[count - max];
      const nextMs = Math.max(gapEndMs, lastHeld ? lastHeld.ms + DAY_MS : 0);
      return {
        medication,
        passId: schedule?.passId ?? null,
        count,
        max,
        left,
        extra: max === null ? [] : given.slice(max).map((d) => d.dose),
        givenAt: given.map((d) => d.iso),
        minMinutes,
        nextAt: nextMs > now.getTime() ? new Date(nextMs).toISOString() : null,
        recentGivenAt: recent.map((d) => d.iso),
      };
    });

  // An interval dose still open from before today is today's to give; one
  // missed today (from due, once the next is due) is no longer shown.
  const intervalSet = new Set(interval);
  const isInterval = (s: DoseSlot) => intervalSet.has(s);
  const isToday = (s: DoseSlot) =>
    isInterval(s) ? (s.day === day && s.state !== "missed") || (s.day < day && isOpen(s)) : s.day === day;
  const yesterday = slots.filter((s) => s.day === yesterdayDay && !isToday(s));
  return {
    now: now.toISOString(),
    day,
    slots: slots.filter(isToday),
    tomorrow: interval.filter((s) => s.day > day && s.state === "upcoming").sort(bySlotTime),
    yesterday,
    missed: yesterday.filter((s) => s.state === "missed"),
    matched: slots,
    asNeeded,
    slotless: new Set(live.filter(isSlotless).map((m) => m.id)),
    unslotted: unslottedDoses(doses, working, interval),
    windowMinutes,
    timeZone,
  };
}

export type DoseSlotsBetweenInput = Omit<DueDosesInput, "now" | "changes" | "lastAnswers" | "withStopped"> & {
  /** ISO 8601 or a Date: the range's start; slots from its day on. */
  from: string | Date;
  /** ISO 8601 or a Date: the range's end (usually now); slots up to it. */
  to: string | Date;
  /**
   * The group's `medicationChange` entries from the day before `from` on,
   * deleted ones too: each day reads the schedule it had (`scheduleHistory`).
   * Left out: every day reads the schedule as it is now.
   */
  changes?: readonly ScheduleChange[];
  /**
   * `dueDoses`' `lastAnswers`, from before `doses` begin: a from-given chain
   * goes on from them. Left out, it's read from `doses` alone.
   */
  lastAnswers?: readonly DueDose[];
  /**
   * ISO 8601 or a Date: when to settle the states (today is its day). Slots
   * are still kept up to `to`, so a range ending after it shows its later
   * slots as upcoming. Left out: settled at `to`.
   */
  now?: string | Date;
};

/**
 * The range version of `dueDoses` (visit prep's missed doses): every slot
 * between `from` and `to`, answered by `doses` under the same rules (the days
 * either side take part, so a dose answering a slot just outside the range
 * stays there), with the state each has at `to`: a slot nothing answered is
 * `missed` once its day has ended. Slots fall in the
 * recipient's zone, DST-safe. Each day has the slots of its own schedule
 * (`scheduleHistory`, from `changes`), so a schedule edit, a moved pass or a
 * pause doesn't rewrite earlier days; with no entries, the schedule as it is
 * now. Medications that are completed or discontinued count up to the day
 * they stopped, or, with no stop date, up to their "stopped" entry in
 * `changes` (with neither, not at all); deleted ones not at all. `doses`
 * should cover the range (a little either side is fine).
 */
export function doseSlotsBetween({
  medications,
  passes = [],
  doses,
  from,
  to,
  changes = [],
  lastAnswers = [],
  now,
  timeZone,
  overdueAfterMinutes = OVERDUE_AFTER_MINUTES,
  windowMinutes = 120,
}: DoseSlotsBetweenInput): DoseSlot[] {
  const start = new Date(from);
  const end = new Date(to);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end < start) return [];
  const lastDay = dayInZone(end, timeZone);
  const days: string[] = [];
  const pastEnd = addDays(lastDay, 1);
  for (let d = addDays(dayInZone(start, timeZone), -1); d <= pastEnd; d = addDays(d, 1)) days.push(d);
  // Stopped ones too: their history says which days they were taken (none, with no stop date or entry).
  const taken = storedSchedules(medications, passes)
    .filter((m) => !m.deletedAt)
    .sort(byName);
  const history = historiesOf(taken, { passes, changes, timeZone, windowMinutes });
  const working = expandSlots(taken, days, timeZone, history.slotsOn, history.doseAt);
  // Answered before trimming to the range, so a dose near its edge keeps its own slot.
  answerSlots(working, doses, windowMinutes, timeZone, history.nameOf);
  const inRange = working.filter((w) => w.ms >= start.getTime() && w.ms <= end.getTime());
  const at = now === undefined ? end : new Date(now);
  if (Number.isNaN(at.getTime())) return [];
  const interval = intervalDoseSlots(taken, {
    doses,
    lastAnswers,
    from: start,
    // The range's end is inclusive.
    to: new Date(end.getTime() + 1),
    now: at,
    timeZone,
    overdueAfterMinutes,
    doseAt: history.doseAt,
    intervalsOf: history.intervalsOf,
    answeredClock: clockAnswers(working),
    inRounds: taken,
  }).filter((s) => msOf(s.at) >= start.getTime());
  return [...settle(inRange, { now: at, today: dayInZone(at, timeZone), overdueAfterMinutes }), ...interval]
    .filter((s) => !isLeftOut(s, history.isDropped))
    .sort(bySlotTime);
}

/** Per medication, the slots in `slots` that were missed, skipped or refused, most first; none when all were given. */
export function missedDoseCounts(slots: readonly DoseSlot[]) {
  const byMedication = new Map<
    string,
    { medication: DueMedication; missed: number; skipped: number; refused: number; slots: number }
  >();
  for (const slot of slots) {
    if (slot.state === "upcoming" || slot.state === "due" || slot.state === "overdue") continue;
    const row = byMedication.get(slot.medication.id) ?? {
      medication: slot.medication,
      missed: 0,
      skipped: 0,
      refused: 0,
      slots: 0,
    };
    row.slots += 1;
    if (slot.state === "missed") row.missed += 1;
    if (slot.state === "skipped") row.skipped += 1;
    if (slot.state === "refused") row.refused += 1;
    byMedication.set(slot.medication.id, row);
  }
  return [...byMedication.values()]
    .filter((r) => r.missed + r.skipped + r.refused > 0)
    .sort(
      (a, b) =>
        b.missed + b.skipped + b.refused - (a.missed + a.skipped + a.refused) ||
        byName(a.medication, b.medication),
    );
}

/** Whether a slot still wants a dose now. */
export const isDueNow = (slot: DoseSlot) => slot.state === "due" || slot.state === "overdue";

/** Whether a slot hasn't been answered yet (and still can be: it's today's). */
export const isOpen = (slot: DoseSlot) =>
  slot.state === "upcoming" || slot.state === "due" || slot.state === "overdue";

/** Today's slots that are due or overdue, for the Due now strip. */
export const dueNow = (due: DueDoses) => due.slots.filter(isDueNow);

export type DoseWarning =
  | { type: "alreadyGiven"; time: string; givenAt: string }
  /** `count`: the given doses of the fullest 24 hours the dose falls in; `around`: not all in the last 24. */
  | { type: "overMax"; count: number; max: number; around?: true }
  | { type: "tooSoon"; givenAt: string; minMinutes: number };

/** A dose about to be logged. */
export type PlannedDose = {
  medicationId: string;
  status: DoseDetails["status"];
  /** The pass it's logged in, which names its slot ahead of `scheduledFor`. */
  passId?: string | null;
  scheduledFor?: string | null;
  /** ISO 8601; now when left out. */
  occurredAt?: string | null;
};

/**
 * `doseWarnings` on an as-needed medication's limits alone: for a dose from
 * before yesterday, whose slots `due` doesn't have. Its given doses it has, 8
 * days back (`recentGivenAt`).
 */
export const asNeededWarnings = (due: DueDoses, planned: PlannedDose, now: Date) =>
  doseWarnings(due, planned, now).filter((w) => w.type !== "alreadyGiven");

/**
 * The dose given on an open slot's day for a time the medication has since
 * moved from (the latest), when that slot is its only one that day; else null.
 */
const givenBeforeMove = (due: DueDoses, own: readonly Working[], { slot }: Working) => {
  if (own.filter((w) => w.slot.day === slot.day).length !== 1) return null;
  const dose = due.unslotted
    .filter(
      (d) =>
        d.details.medicationId === slot.medication.id &&
        dayInZone(new Date(d.occurredAt), due.timeZone) === slot.day,
    )
    .at(-1);
  return dose?.details.scheduledFor ? { time: dose.details.scheduledFor, givenAt: dose.occurredAt } : null;
};

/**
 * Why logging this dose might be a mistake, before it's saved: it would
 * answer nothing because its slot was already given (a double dose; the same
 * lookup as the matching), or its one slot that day is open but a dose was
 * given that day for a time it has since moved from (the slot stays open: only
 * the warning says so), an as-needed medication is at its maximum in some
 * 24 hours the dose falls in, before it, after it or across it (`overMax`),
 * or a given dose of one with a least gap is closer to it than the gap,
 * before or after (`tooSoon`, the nearest, the earlier on a tie). Both check
 * only the doses fed (`recentGivenAt`). Only a dose that's given can
 * be any of them. A medication whose schedule now has no slot (`slotless`) is
 * never already given, on a day before that change too: its dose is written
 * to no slot.
 */
export function doseWarnings(due: DueDoses, planned: PlannedDose, now: Date): DoseWarning[] {
  if (planned.status !== "given") return [];
  const at = planned.occurredAt ? new Date(planned.occurredAt) : now;
  const ms = Number.isNaN(at.getTime()) ? now.getTime() : at.getTime();
  const warnings: DoseWarning[] = [];

  const asNeeded = due.asNeeded.find((a) => a.medication.id === planned.medicationId);
  const slotless = due.slotless.has(planned.medicationId);
  // Read as now: a medication moved into or out of an interval pass had other slots before.
  const ours = slotless ? [] : due.matched.filter((s) => s.medication.id === planned.medicationId);
  const last = ours.at(-1);
  // Once its Med time is as needed, the rounds from when it was an interval are no slots of its doses.
  const inIntervalPass = !asNeeded && !!last && isIntervalPassSlot(last);
  const mine = ours.filter((s) => isIntervalPassSlot(s) === inIntervalPass);
  const own = mine.map((slot): Working => ({ slot, ms: new Date(slot.at).getTime(), dose: slot.dose }));
  const rule = mine[0]?.medication.schedule;
  let given: Working | null = null;
  if (rule?.type === "interval") {
    // An interval dose is for the instance its time reaches, whatever it names.
    const slot = intervalSlotAt(mine, rule, ms);
    if (slot?.dose?.details.status === "given") given = { slot, ms: msOf(slot.at), dose: slot.dose };
  } else {
    const args = [own, { ...planned, isOffClock: !!asNeeded }, ms, due.windowMinutes, due.timeZone] as const;
    const answers = slotToAnswer(...args);
    if (!answers && !slotToReplace(...args)) given = slotGivenTwice(...args);
    const moved = answers && givenBeforeMove(due, own, answers);
    if (moved) warnings.push({ type: "alreadyGiven", ...moved });
  }
  if (given?.dose)
    warnings.push({ type: "alreadyGiven", time: given.slot.time, givenAt: given.dose.occurredAt });

  // Any 24 hours: a backdated dose may fill up ones that end after it.
  if (asNeeded?.max != null) {
    const counted = fullestDayWith(asNeeded.recentGivenAt.map(msOf), ms);
    const isInLastDay = (moment: number) => moment > msOf(due.now) - DAY_MS;
    if (counted.length >= asNeeded.max)
      warnings.push({
        type: "overMax",
        count: counted.length,
        max: asNeeded.max,
        ...(![ms, ...counted].every(isInLastDay) && { around: true }),
      });
  }

  // Any day: a backdated dose is checked against the doses on either side.
  const gap = asNeeded?.minMinutes;
  if (asNeeded && gap) {
    let close: { iso: string; apart: number } | null = null;
    for (const iso of asNeeded.recentGivenAt) {
      const apart = Math.abs(msOf(iso) - ms);
      if (apart < gap * MINUTE && (!close || apart < close.apart)) close = { iso, apart };
    }
    if (close) warnings.push({ type: "tooSoon", givenAt: close.iso, minMinutes: gap });
  }
  return warnings;
}
