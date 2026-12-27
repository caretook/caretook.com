import type { MedicationSchedule, MedicationStatus } from "./medication";
import type { PassLike, PassTiming, TimedSlot } from "./medicationPass";

import { addDays } from "../../../domain/core/entryTiming";
import { dayInZone, zonedInstant } from "../../../domain/core/zonedDay";
import { isForNightBefore } from "../../../domain/medications/slotDay";
import { intervalWindowMinutes } from "./intervalRule";
import { normalizeSchedule, passTimingZSchema } from "./medication";
import { scheduleHasPass, scheduleWithPasses, slotTimes } from "./medicationPass";

// What a medication's schedule (and usual dose) was on a past day, read from
// its change entries: start from the present and undo each later change. Pure; the
// missed-dose range (`doseSlotsBetween`) reads every day through it.

/** An interval schedule (`MedicationSchedule`'s `interval` kind). */
export type IntervalSchedule = Extract<MedicationSchedule, { type: "interval" }>;

/**
 * A stretch of time one interval rule held, `[from, to)` in ms: from the
 * change that set it (or -Infinity) to the next change of rule, a stop or
 * Infinity. A dose or pass edit in between doesn't split it. One that doesn't
 * follow another rule (the medication added, switched to an interval,
 * resumed) starts a window before its first dose when that is due up to an
 * interval before the change, so a first dose set in the past is due. An
 * interval med time's rule (its `passId` set) does so only where the med time
 * itself changed: a medication joining it starts when it joins. `setAt` (ms), on one that
 * starts so, is when the rule was really set or the medication added.
 * A mistaken stop doesn't split a from-given rule: restarted less than an
 * interval after, with no other schedule in between, on its own rule or in the
 * same Med time as before, it reads as never stopped, so a dose that came due
 * meanwhile is still due. After a longer one it starts again. Once a Med time
 * is deleted, its past reads as the medication's own.
 */
export type IntervalSpan = { rule: IntervalSchedule; from: number; to: number; setAt?: number };

/** What the history needs of a pass. */
export type HistoryPass = Pick<PassLike, "id" | "time" | "timing">;

/** A `medicationChange` entry (deleted ones count: deleting the line doesn't undo the change). */
export type ScheduleChange = {
  id: string;
  /** ISO 8601. */
  occurredAt: string;
  /** The IANA zone it was written in; left out: the recipient's. */
  timeZone?: string | null;
  details?: unknown;
};

/** What the history needs of a medication. */
export type ScheduleHistoryMedication = {
  id: string;
  schedule: MedicationSchedule;
  status: MedicationStatus;
  /** The usual dose now (`slotAmount`'s fallback); left out: none. */
  dose?: string | null;
  /** ISO 8601: no slot before this moment, unless its "started" entry, at a time of its own, is earlier. */
  createdAt?: string | null;
  /**
   * "YYYY-MM-DD": no slot before this day begins, in the recipient's zone,
   * whatever its "started" entry says (one a server dated at its upload, or
   * one not read).
   */
  startedOn?: string | null;
  /** "YYYY-MM-DD": while stopped, no slots from this day on (also when no entry records the stop); with neither, none at all. */
  stoppedOn?: string | null;
};

export type ScheduleHistoryInput = {
  medication: ScheduleHistoryMedication;
  /** The group's passes, deleted ones too, at their current times and timings. */
  passes?: readonly HistoryPass[];
  /** The group's change entries from the first day asked about on, any order. */
  changes?: readonly ScheduleChange[];
  /** The recipient's IANA zone. */
  timeZone: string;
};

/** What a dose says about its slot. */
export type DoseSlotName = { passId?: string | null; scheduledFor?: string | null };

export type ScheduleHistory = {
  /** Whether it was being taken at the end of `day`. */
  takenOn: (day: string) => boolean;
  /**
   * The slots `day` has: the schedule at the end of that day, at that
   * moment's pass times, keeping a slot only if it was on the schedule at
   * its own moment. One per key. None while it's in an interval pass.
   */
  slotsOn: (day: string) => TimedSlot[];
  /**
   * What a dose names, read at the time it was given: a time that was a
   * pass's then names that pass (so it follows the pass when it moves later
   * that day). A time the schedule has since dropped still names the slot it
   * was, when that slot is within `windowMinutes` of the dose (so a 23:30 dose
   * at 00:10 keeps last night's slot through a change at 00:05); else
   * a time its day's schedule no longer has names nothing. Null for a round of
   * the interval pass it was in then: it answers no clock slot.
   */
  doseName: (
    dose: { occurredAt: string; details: DoseSlotName },
    windowMinutes?: number,
  ) => DoseSlotName | null;
  /** Whether its schedule at a moment (ms) was clock times: not every few hours, as needed or unknown. */
  isOnClock: (ms: number) => boolean;
  /**
   * Whether a moment (ms) is one a stop was set back over: typed later, as of
   * a day at or before it, then restarted. It was still taken then as far as
   * anyone knew, so a slot there stays where a dose answers it, and is never
   * missed where none does. Never before the restart ahead of that stop.
   */
  isStoppedAsOf: (ms: number) => boolean;
  /** Whether it was being taken at a moment (ms), a short stop that splits no interval left out too. */
  isTakenAt: (ms: number) => boolean;
  /** The usual dose at a moment (ms): the medication's dose then, as its change entries undo it. */
  doseAt: (ms: number) => string | null;
  /**
   * The interval rules it was taken on that overlap `[fromMs, toMs)`, in
   * time order, each with its whole span (not cut to the range). None while
   * stopped, on clock slots or as needed. In an interval pass, the
   * pass's rule, with its `passId`.
   */
  intervalsBetween: (fromMs: number, toMs: number) => IntervalSpan[];
};

type State = {
  schedule: MedicationSchedule;
  /** Each pass's clock time and timing. */
  passes: ReadonlyMap<string, { time: string; timing: PassTiming }>;
  taking: boolean;
  dose: string | null;
};

type Parsed =
  | {
      type: "move";
      ms: number;
      id: string;
      passId: string;
      beforeTime: string;
      /** The timing before it (null: a clock time), when the change was one of timing. */
      beforeTiming?: PassTiming;
      medicationIds: unknown;
    }
  | {
      type: "own";
      ms: number;
      id: string;
      change: string;
      /** Of a stop: "YYYY-MM-DD", the day it was stopped as of, when the entry says. */
      stoppedOn?: string;
      /** The zone it was written in, when the entry says. */
      zone?: string;
      before: MedicationSchedule | null;
      /** The dose before it, when the change edited the dose. */
      beforeDose?: string | null;
    };

const MINUTE = 60_000;

const record = (value: unknown) =>
  value && typeof value === "object" ? (value as Record<string, unknown>) : null;

/** A change entry as the history reads it, or null when it doesn't concern this medication. */
const parseChange = (
  { id, occurredAt, timeZone, details }: ScheduleChange,
  medicationId: string,
): Parsed | null => {
  const ms = new Date(occurredAt).getTime();
  const d = record(details);
  if (!d || Number.isNaN(ms)) return null;
  if (d.change === "passMoved") {
    if (typeof d.passId !== "string" || typeof d.beforeTime !== "string") return null;
    const timing = "beforeTiming" in d ? passTimingZSchema.safeParse(d.beforeTiming) : null;
    return {
      type: "move",
      ms,
      id,
      passId: d.passId,
      beforeTime: d.beforeTime,
      ...(timing?.success ? { beforeTiming: timing.data } : {}),
      medicationIds: d.medicationIds,
    };
  }
  if (d.medicationId !== medicationId || typeof d.change !== "string") return null;
  // A refill alone changes no schedule and no dose.
  if (d.change === "refilled") return null;
  const was = record(d.before);
  const before = was?.schedule;
  const own = {
    type: "own" as const,
    ms,
    id,
    change: d.change,
    ...(timeZone ? { zone: timeZone } : {}),
    ...(d.change === "stopped" && typeof d.stoppedOn === "string" ? { stoppedOn: d.stoppedOn } : {}),
    before: before ? normalizeSchedule(before) : null,
  };
  if (!was || !("dose" in was)) return own;
  return { ...own, beforeDose: typeof was.dose === "string" ? was.dose : null };
};

/** The state just before a change, from the state just after it. */
const undo = (state: State, change: Parsed): State => {
  if (change.type === "move") {
    const passes = new Map(state.passes);
    const after = passes.get(change.passId)?.timing ?? null;
    const timing = change.beforeTiming === undefined ? after : change.beforeTiming;
    passes.set(change.passId, { time: change.beforeTime, timing });
    return { ...state, passes };
  }
  const schedule = change.before ?? state.schedule;
  const dose = change.beforeDose === undefined ? state.dose : change.beforeDose;
  if (change.change === "stopped") return { ...state, schedule, dose, taking: true };
  if (change.change === "resumed" || change.change === "started")
    return { ...state, schedule, dose, taking: false };
  return { ...state, schedule, dose };
};

const passList = (state: State): HistoryPass[] => [...state.passes].map(([id, pass]) => ({ id, ...pass }));

/** The schedule as it read then, through its passes. */
const readSchedule = (state: State) => scheduleWithPasses(state.schedule, passList(state));

const timedSlots = (state: State) => slotTimes(readSchedule(state), passList(state));

/**
 * A schedule already read through an interval pass (`scheduleWithPasses`), as
 * the slot in that pass it was read from, so its history can be: while the
 * pass is known. Any other is unchanged (the same object).
 */
export const unreadSchedule = (
  schedule: MedicationSchedule,
  passes: readonly Pick<PassLike, "id">[],
): MedicationSchedule => {
  if (schedule.type !== "interval" || !schedule.passId) return schedule;
  const { passId, amount } = schedule;
  if (!passes.some((p) => p.id === passId)) return schedule;
  return { type: "scheduled", slots: [amount ? { passId, amount } : { passId }] };
};

/**
 * The same rule (amount aside): one span, so its chain and grid run on. The
 * pass aside too: a deleted interval pass leaves its medications its rule, and
 * their next dose stays when it was.
 */
const sameRule = (a: IntervalSchedule, b: IntervalSchedule) =>
  a.everyMinutes === b.everyMinutes && a.from === b.from && Date.parse(a.startsAt) === Date.parse(b.startsAt);

const sameSlot = (a: TimedSlot, b: TimedSlot) => a.time === b.time || (!!a.passId && a.passId === b.passId);

/**
 * A medication's schedule through time. With no entries about it, every day
 * reads the present schedule (and `stoppedOn`). A change no entry explains
 * reads as the state after it, back to the entry before it: never worse than
 * reading the present.
 */
export function scheduleHistory({
  medication: given,
  passes = [],
  changes = [],
  timeZone,
}: ScheduleHistoryInput): ScheduleHistory {
  const medication = { ...given, schedule: unreadSchedule(given.schedule, passes) };
  const parsed = changes
    .flatMap((change) => parseChange(change, medication.id) ?? [])
    .sort((a, b) => b.ms - a.ms || b.id.localeCompare(a.id));
  const own = parsed.filter((c) => c.type === "own");
  const concerns = (c: Parsed) =>
    c.type === "own" ||
    scheduleHasPass(medication.schedule, c.passId) ||
    (Array.isArray(c.medicationIds) && c.medicationIds.includes(medication.id)) ||
    own.some((o) => o.before && scheduleHasPass(o.before, c.passId));
  const hasHistory = parsed.some(concerns);

  // Newest first: each state holds from its moment until the next one up.
  const stopRecorded = own.some((c) => c.change === "stopped");
  let state: State = {
    schedule: medication.schedule,
    passes: new Map(passes.map((p) => [p.id, { time: p.time, timing: p.timing ?? null }])),
    // Stopped with no entry and no date: nobody knows when, so it was never taken rather than taken to this day.
    taking: medication.status === "current" || (!stopRecorded && !!medication.stoppedOn),
    dose: medication.dose ?? null,
  };
  const spans: { from: number; state: State; by?: Parsed }[] = [];
  for (const change of parsed) {
    spans.push({ from: change.ms, state, by: change });
    state = undo(state, change);
  }
  spans.push({ from: Number.NEGATIVE_INFINITY, state });
  const stateAt = (ms: number) => spans.find((s) => s.from <= ms)?.state ?? state;

  // No slot before the row was made. Its "started" entry may be dated
  // earlier, at the start of the day it started, or be older than the
  // changes read; one at a time of its own before the row's (a row stored at
  // its upload, after a device added it offline) says when it started. A
  // start of day is read in the zone the entry was written in, so a later
  // change of the recipient's zone leaves it one.
  const created = medication.createdAt ? new Date(medication.createdAt).getTime() : Number.NaN;
  const started = own.find((c) => c.change === "started");
  const startOfItsDay = (ms: number, zone: string) =>
    zonedInstant(dayInZone(new Date(ms), zone), "00:00", zone).getTime();
  const added =
    !Number.isNaN(created) &&
    (!started || started.ms >= created || started.ms === startOfItsDay(started.ms, started.zone ?? timeZone))
      ? created
      : Number.NEGATIVE_INFINITY;
  // Nor before its start day, when that is later.
  const startDay = medication.startedOn
    ? zonedInstant(medication.startedOn, "00:00", timeZone).getTime()
    : Number.NEGATIVE_INFINITY;
  const from = Math.max(added, startDay);

  const beforeStop = (day: string) =>
    medication.status === "current" || !medication.stoppedOn || day < medication.stoppedOn;
  const endOf = (day: string) => stateAt(zonedInstant(addDays(day, 1), "00:00", timeZone).getTime() - 1);
  const takenOn = (day: string) => beforeStop(day) && endOf(day).taking;

  const slotsOn = (day: string) => {
    if (!takenOn(day)) return [];
    const slots = timedSlots(endOf(day));
    return slots.filter((slot) => {
      const at = zonedInstant(day, slot.time, timeZone).getTime();
      if (at < from) return false;
      if (!hasHistory) return true;
      const then = stateAt(at);
      return then.taking && timedSlots(then).some((s) => sameSlot(s, slot));
    });
  };

  /**
   * Whether a day around `ms` really had a slot at `time` (in `passId`, when given) within the window, or it's last night's.
   * Never last night's once on an interval: that dose is the interval's, or its card stays overdue once given.
   */
  const hadSlotNear = (ms: number, time: string, passId: string | null, windowMinutes: number) => {
    const day = dayInZone(new Date(ms), timeZone);
    const isLastNight = readSchedule(stateAt(ms)).type !== "interval" && isForNightBefore(ms, time, timeZone);
    return [addDays(day, -1), day, addDays(day, 1)].some((d) =>
      slotsOn(d).some(
        (s) =>
          s.time === time &&
          (!passId || s.passId === passId) &&
          (Math.abs(zonedInstant(d, time, timeZone).getTime() - ms) <= windowMinutes * MINUTE ||
            (d === addDays(day, -1) && isLastNight)),
      ),
    );
  };

  const doseName: ScheduleHistory["doseName"] = ({ occurredAt, details }, windowMinutes = 120) => {
    const ms = new Date(occurredAt).getTime();
    if (!hasHistory || Number.isNaN(ms)) return details;
    const time = details.scheduledFor;
    if (details.passId) {
      // A round of the interval pass it was in then, unless it names a clock slot from just before.
      const read = readSchedule(stateAt(ms));
      if (read.type === "interval" && read.passId === details.passId)
        return time && hadSlotNear(ms, time, details.passId, windowMinutes) ? { scheduledFor: time } : null;
    }
    if (!time) return details;
    const then = timedSlots(stateAt(ms));
    if (details.passId) {
      // A pass moved since the device read it: the time says which of its slots.
      if (then.some((s) => s.passId === details.passId && s.time === time)) return details;
      return hadSlotNear(ms, time, details.passId, windowMinutes) ? { scheduledFor: time } : details;
    }
    const inPass = then.find((s) => s.time === time && s.passId);
    if (inPass) return { passId: inPass.passId, scheduledFor: time };
    const day = dayInZone(new Date(ms), timeZone);
    if (timedSlots(endOf(day)).some((s) => s.time === time)) return details;
    return hadSlotNear(ms, time, null, windowMinutes) ? { scheduledFor: time } : {};
  };

  const doseAt = (ms: number) => stateAt(ms).dose;
  const isOnClock = (ms: number) => readSchedule(stateAt(ms)).type === "scheduled";

  const setBack = own.flatMap(({ change, stoppedOn, ms }) => {
    if (change !== "stopped" || !stoppedOn || stoppedOn >= dayInZone(new Date(ms), timeZone)) return [];
    const restart = own.find((c) => c.ms < ms && c.change === "resumed")?.ms ?? Number.NEGATIVE_INFINITY;
    return [{ from: Math.max(zonedInstant(stoppedOn, "00:00", timeZone).getTime(), restart), to: ms }];
  });
  const isStoppedAsOf = (ms: number) => setBack.some(({ from, to }) => ms >= from && ms < to);
  const isTakenAt = (ms: number) => stateAt(ms).taking;

  // Oldest first, each state from its change to the next; a stop with no entry ends at `stoppedOn`.
  const stopMs =
    medication.status !== "current" && medication.stoppedOn
      ? zonedInstant(medication.stoppedOn, "00:00", timeZone).getTime()
      : Number.POSITIVE_INFINITY;
  const intervals: IntervalSpan[] = [];
  const oldestFirst = [...spans].reverse();
  // The state the last interval ends with.
  let lastState = -1;
  for (const [i, { from: spanFrom, state: s, by }] of oldestFirst.entries()) {
    const rule = s.taking ? readSchedule(s) : null;
    if (rule?.type !== "interval") continue;
    const start = Math.max(spanFrom, from);
    const end = Math.min(oldestFirst[i + 1]?.from ?? Number.POSITIVE_INFINITY, stopMs);
    if (start >= end) continue;
    const last = intervals.at(-1);
    const isShortStop =
      !!last &&
      by?.type === "own" &&
      by.change === "resumed" &&
      rule.from === "given" &&
      (last.rule.passId ?? null) === (rule.passId ?? null) &&
      start - last.to < rule.everyMinutes * MINUTE &&
      oldestFirst.slice(lastState + 1, i).every((between) => !between.state.taking);
    lastState = i;
    if (last && (last.to === start || isShortStop) && sameRule(last.rule, rule)) {
      intervals[intervals.length - 1] = { ...last, rule, to: end };
    } else {
      // Not after another rule (added, switched from clock slots or as needed,
      // resumed): a first dose set up to an interval before is due from then.
      const first = Date.parse(rule.startsAt);
      const began = !rule.passId || (by?.type === "move" && by.passId === rule.passId);
      const earlier =
        began && !(last && last.to === start) && first < start && first >= start - rule.everyMinutes * MINUTE;
      // Never before its start day.
      // Nor back into the same rule before a restart that has its first dose already.
      const opens = earlier
        ? Math.max(
            first - intervalWindowMinutes(rule.everyMinutes) * MINUTE,
            startDay,
            last && last.to > first && sameRule(last.rule, rule) ? last.to : Number.NEGATIVE_INFINITY,
          )
        : start;
      intervals.push({ rule, from: opens, to: end, ...(earlier && { setAt: start }) });
    }
  }
  const intervalsBetween = (fromMs: number, toMs: number) =>
    intervals.filter((span) => span.to > fromMs && span.from < toMs);

  return { takenOn, slotsOn, doseName, doseAt, isOnClock, isStoppedAsOf, isTakenAt, intervalsBetween };
}
