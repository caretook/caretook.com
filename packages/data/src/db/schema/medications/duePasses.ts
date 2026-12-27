import type { AsNeededToday, DoseSlot, DoseWarning, DueDose, DueDoses, DueDosesInput } from "./dueDoses";
import type { AsNeededTiming, DoseDetails, MedicationSchedule } from "./medication";
import type { PassLike, PassTiming } from "./medicationPass";

import { addDays } from "../../../domain/core/entryTiming";
import { uuidV5 } from "../../../domain/core/uuidV5";
import { dayInZone, startOfDay, timeInZone, zonedInstant } from "../../../domain/core/zonedDay";
import {
  doseSlotDay,
  isForNightBefore,
  slotDayInReach,
  SLOT_REACH_MINUTES,
} from "../../../domain/medications/slotDay";
import { doseWarnings, dueDoses, isIntervalPassSlot, isOpen, OVERDUE_AFTER_MINUTES } from "./dueDoses";
import { intervalAnswerGapMinutes, intervalWindowMinutes } from "./intervalRule";
import { hasNoSlot, isIntervalTiming, slotAmount } from "./medication";
import { passLabel } from "./medicationPass";
import { scheduleHistory } from "./scheduleHistory";

// Today's slots rolled up into passes (medication rounds): what Today, the
// Dose sheet, Upcoming and the timeline's medication strip show, and what
// Given all writes. A slot in a pass belongs to that pass; a slot at a time of
// its own is a pass of one (one medication at one time). Pure; web:unit
// tests it.

/**
 * A pass's state: `done` once every slot in it is answered (given, skipped or
 * refused); otherwise its open slots' timing (they share one moment), as a
 * slot's: `upcoming`, `due`, `overdue`. `partly` says some of it is answered.
 */
export type PassState = "upcoming" | "due" | "overdue" | "done";

export type DuePass = {
  /**
   * `pass:<passId>`, or `<medicationId>@HH:MM` for a pass of one: unique for
   * the day. An interval dose's is `<medicationId>@<its moment, ISO 8601>`,
   * as two can share a day and clock time at a fall-back hour; an interval
   * pass's is `pass:<passId>@<its moment>`, as it has several rounds a day.
   */
  key: string;
  /** The pass, or null for a time of its own. */
  passId: string | null;
  /** The pass's name, or null for a time of its own. */
  name: string | null;
  /** "HH:MM" in the recipient's zone. */
  time: string;
  /** The moment it falls (ISO 8601). */
  at: string;
  /** Every slot in it, by medication name. */
  slots: DoseSlot[];
  /** Its slots still wanting a dose. */
  open: DoseSlot[];
  state: PassState;
  /** Some slots answered, some still open. */
  partly: boolean;
  /** Who logged its answered slots, in the order they first logged, with how many each. */
  loggedBy: { userId: string; count: number }[];
  /** The round its answered doses were logged in, when they were (the first such): a later mark joins it. */
  passLogId: string | null;
};

const passNameIn = (byId: ReadonlyMap<string, Pick<PassLike, "name">>, id: string) => {
  const pass = byId.get(id);
  return pass ? passLabel(pass) : null;
};

/** A pass's key (`DuePass.key`): `pass:<passId>`, or at a moment (ISO 8601) for one with several rounds a day. */
export const passKey = (passId: string, at?: string | null) =>
  at ? `pass:${passId}@${at}` : `pass:${passId}`;

/** A pass of one's key (`DuePass.key`): its medication at its time ("HH:MM") or moment (ISO 8601). */
export const medicationKey = (medicationId: string, at: string) => `${medicationId}@${at}`;

/** A slot's pass key (`DuePass.key`): its pass's (an interval pass's at its moment), else its medication's at its time (an interval dose's at its moment). */
export const passKeyOf = (slot: DoseSlot) => {
  if (isIntervalPassSlot(slot)) return passKey(slot.passId!, slot.at);
  if (slot.passId) return passKey(slot.passId);
  const at = slot.medication.schedule.type === "interval" ? slot.at : slot.time;
  return medicationKey(slot.medication.id, at);
};

/** Today's passes: named passes in the day's order by time, then name; a time of its own after a pass at the same time. */
export function duePasses(
  due: Pick<DueDoses, "slots">,
  passes: readonly Pick<PassLike, "id" | "name">[],
): DuePass[] {
  const byId = new Map(passes.map((p) => [p.id, p]));
  const groups = new Map<string, DoseSlot[]>();
  for (const slot of due.slots) {
    const key = passKeyOf(slot);
    groups.set(key, [...(groups.get(key) ?? []), slot]);
  }
  const out = [...groups.entries()].map(([key, slots]): DuePass => {
    const first = slots[0]!;
    const open = slots.filter(isOpen);
    const answered = slots.filter((s) => s.dose);
    const loggedBy: DuePass["loggedBy"] = [];
    for (const slot of [...answered].sort((a, b) => a.dose!.occurredAt.localeCompare(b.dose!.occurredAt))) {
      const userId = slot.dose!.createdBy;
      if (!userId) continue;
      const seen = loggedBy.find((l) => l.userId === userId);
      if (seen) seen.count += 1;
      else loggedBy.push({ userId, count: 1 });
    }
    const timing = open[0]?.state;
    return {
      key,
      passId: first.passId,
      name: first.passId ? passNameIn(byId, first.passId) : null,
      time: first.time,
      at: first.at,
      slots,
      open,
      state: timing === "upcoming" || timing === "due" || timing === "overdue" ? timing : "done",
      partly: open.length > 0 && answered.length > 0,
      loggedBy,
      passLogId: answered.map((s) => s.dose!.details.passLogId).find((id) => !!id) ?? null,
    };
  });
  const order = (p: DuePass) => (p.passId ? 0 : 1);
  const label = (p: DuePass) => p.name ?? p.slots[0]?.medication.name ?? "";
  return out.sort(
    (a, b) =>
      a.at.localeCompare(b.at) ||
      order(a) - order(b) ||
      label(a).localeCompare(label(b), undefined, { sensitivity: "base" }) ||
      a.key.localeCompare(b.key),
  );
}

/** Whether a pass still wants doses now (due or overdue, partly done or not). */
export const isPassDueNow = (pass: DuePass) => pass.state === "due" || pass.state === "overdue";

/**
 * The round of a pass that matters now: the one due or overdue (the earliest,
 * if several), else the next upcoming one (tomorrow's too), else the day's
 * last. A clock pass has one round a day: that one. Null when it has none
 * today (or tomorrow). Pass `tomorrow: []` for today's rounds only. Every
 * reader that wants "the round" of a pass asks here.
 */
export function currentRound(
  due: Pick<DueDoses, "slots" | "tomorrow">,
  passes: readonly Pick<PassLike, "id" | "name">[],
  passId: string,
): DuePass | null {
  const slots = [...due.slots, ...due.tomorrow].filter((s) => s.passId === passId);
  const rounds = duePasses({ slots }, passes);
  return rounds.find(isPassDueNow) ?? rounds.find((r) => r.state === "upcoming") ?? rounds.at(-1) ?? null;
}

/**
 * Whether naming a round's pass may give it now: not an interval round that's
 * upcoming by more than its window (`intervalWindowMinutes`), as a dose that
 * early answers no slot and would be an extra one.
 */
export const canGiveRound = (round: DuePass, now: Date) => {
  const slot = round.open[0];
  if (round.state !== "upcoming" || !slot) return true;
  const { schedule } = slot.medication;
  // A clock pass's slot keeps its medication's schedule as it is now, which may be an interval.
  if (schedule.type !== "interval" || (slot.passId && !isIntervalPassSlot(slot))) return true;
  const untilMs = new Date(round.at).getTime() - now.getTime();
  return untilMs <= intervalWindowMinutes(schedule.everyMinutes) * MINUTE;
};

/** A named pass (not a time of its own). */
export const isNamedPass = (pass: DuePass): pass is DuePass & { passId: string; name: string } =>
  !!pass.passId && !!pass.name;

/** UUID v5 namespace of a slot's dose ids (`doseSlotId`). Never change it: ids already written use it. */
export const DOSE_SLOT_NAMESPACE = "846cc01a-9a20-4ddf-b3ef-232fb19ea155";
/** UUID v5 namespace of a pass's round ids (`passRoundId`). Never change it: ids already written use it. */
export const PASS_ROUND_NAMESPACE = "ab6f6bf5-b1a8-4e64-9897-b1c05ef519cf";

const MINUTE = 60_000;

const msOf = (iso: string) => new Date(iso).getTime();

/** Every moment `time` falls on `day` in `timeZone`: one, or two in a fall-back hour, or the moment after a gap. */
const momentsOf = (day: string, time: string, timeZone: string) => {
  const first = zonedInstant(day, time, timeZone);
  const repeat = [30, 60]
    .map((m) => new Date(first.getTime() + m * MINUTE))
    .find((d) => timeInZone(d, timeZone) === time && dayInZone(d, timeZone) === day);
  return repeat ? [first, repeat] : [first];
};

/**
 * The moment of the interval dose a dose at `occurredAt` naming `time` is
 * for: that time's nearest moment within the window, else its latest one
 * before (a dose counted from when given is answered however late).
 */
export const doseSlotMoment = ({
  occurredAt,
  time,
  timeZone,
  windowMinutes,
}: {
  occurredAt: string | Date;
  /** The instance's time, "HH:MM" in the recipient's zone. */
  time: string;
  timeZone: string;
  windowMinutes: number;
}) => {
  const ms = new Date(occurredAt).getTime();
  const given = dayInZone(new Date(ms), timeZone);
  const moments = [addDays(given, -1), given, addDays(given, 1)].flatMap((d) => momentsOf(d, time, timeZone));
  const off = (d: Date) => Math.abs(d.getTime() - ms);
  const near = moments
    .filter((d) => off(d) <= windowMinutes * MINUTE)
    .reduce<Date | null>((best, d) => (!best || off(d) < off(best) ? d : best), null);
  return near ?? moments.filter((d) => d.getTime() <= ms).at(-1) ?? moments[0]!;
};

/** The slot key (`doseSlotId`) of an interval dose: its instance's moment (ISO 8601). */
export const momentSlotKey = (at: string) => `@${at}`;

/**
 * The id two members' same answer for one slot shares: from the medication,
 * the slot's day, the slot (its pass's id, else its time) and the answer, so
 * Given and Skipped for one slot stay two rows.
 */
export const doseSlotId = (
  medicationId: string,
  day: string,
  slotKey: string,
  status: DoseDetails["status"],
) => uuidV5(`${medicationId.toLowerCase()}:${day}:${slotKey.toLowerCase()}:${status}`, DOSE_SLOT_NAMESPACE);

/** The round id two members share for one pass on one day (`DuePass.key`). */
export const passRoundId = (passKey: string, day: string) =>
  uuidV5(`${passKey.toLowerCase()}:${day}`, PASS_ROUND_NAMESPACE);

/**
 * The flag on a device's PATCH of a dose it still holds as its own (`_metadata`
 * on the upload's op, B-614). If the server's row turns out to be another
 * member's, this device's PUT was a duplicate, so its edit or Undo was of its
 * own tap and leaves their dose alone. A PATCH of a dose the device shows as
 * another member's has no flag: that's a deliberate change of the shared row.
 */
export const OWN_DOSE_COPY_METADATA = "dose:ownCopy";

/**
 * The slot id a dose gets, or null for a dose naming no slot (it takes a
 * random id). Every dose writer asks here, and uses the answer only when no
 * row with that id exists where it writes, live or deleted: a deliberate
 * extra dose, or one logged again after an Undo, is a new row.
 */
export const doseSlotIdFor = (
  dose: Pick<DoseDetails, "medicationId" | "status"> & {
    passId?: string | null;
    scheduledFor?: string | null;
    occurredAt: string | Date;
    /**
     * An interval dose's instance moment, when the writer knows it (`DoseSlot.at`):
     * its id keys by it, however late it's logged. Left out, it's found from the
     * time and `occurredAt` (`doseSlotMoment`).
     */
    slotAt?: string | Date | null;
  },
  {
    timeZone,
    passTime,
    windowMinutes,
    byMoment,
    noSlot,
  }: {
    /** The recipient's zone. */
    timeZone: string;
    /** The time its pass falls at now, when it names a live pass: places a dose whose own time doesn't. */
    passTime?: string | null;
    windowMinutes?: number;
    /** An interval dose's (`slotIdReach`): keyed by its instance's moment, not its day and time. */
    byMoment?: boolean;
    /** An as-needed dose's (`slotIdReach`): it names no slot, so a round in an as-needed Med time is a new row. */
    noSlot?: boolean;
  },
) => {
  if (noSlot) return null;
  // To the minute, as its clock time names it: the id a writer finding the moment from the time gives.
  const known = dose.slotAt ? Math.floor(new Date(dose.slotAt).getTime() / MINUTE) * MINUTE : Number.NaN;
  if (byMoment && !Number.isNaN(known)) {
    const at = new Date(known);
    return doseSlotId(
      dose.medicationId,
      dayInZone(at, timeZone),
      momentSlotKey(at.toISOString()),
      dose.status,
    );
  }
  if (byMoment && dose.scheduledFor) {
    const at = doseSlotMoment({
      occurredAt: dose.occurredAt,
      time: dose.scheduledFor,
      timeZone,
      windowMinutes: windowMinutes ?? SLOT_REACH_MINUTES,
    });
    return doseSlotId(
      dose.medicationId,
      dayInZone(at, timeZone),
      momentSlotKey(at.toISOString()),
      dose.status,
    );
  }
  const slotKey = dose.passId || dose.scheduledFor;
  if (!slotKey) return null;
  const { occurredAt } = dose;
  const now = (dose.passId && passTime) || null;
  const time = dose.scheduledFor || now;
  const near = (t: string) => slotDayInReach({ occurredAt, time: t, timeZone, windowMinutes });
  // As the engine reads it: its own time first, so last night's dose keeps its
  // day when its Med time moves; one that reaches none goes by the time now.
  const isPlaced =
    !!time && (!!near(time) || isForNightBefore(new Date(occurredAt).getTime(), time, timeZone));
  const day =
    (!isPlaced && now && near(now)) ||
    (time
      ? doseSlotDay({ occurredAt, time, timeZone, windowMinutes })
      : dayInZone(new Date(occurredAt), timeZone));
  return doseSlotId(dose.medicationId, day, slotKey, dose.status);
};

/**
 * What `doseSlotIdFor` needs of a dose's medication: for an interval, its
 * window (`intervalWindowMinutes`) and ids keyed by the instance's moment; for
 * as needed (of its own or its Med time's) or unknown, no slot id (a random one);
 * nothing for a schedule of clock slots. Every dose writer passes it.
 */
export const slotIdReach = (
  schedule: MedicationSchedule,
): { windowMinutes?: number; byMoment?: boolean; noSlot?: boolean } => {
  if (schedule.type === "interval")
    return { windowMinutes: intervalWindowMinutes(schedule.everyMinutes), byMoment: true };
  return hasNoSlot(schedule) ? { noSlot: true } : {};
};

/** The round a new dose in this pass joins: the pass's, else the one its key and day derive. */
export const passLogIdFor = (pass: Pick<DuePass, "passLogId" | "key" | "slots">) => {
  if (pass.passLogId) return pass.passLogId;
  const day = pass.slots[0]?.day;
  return day ? passRoundId(pass.key, day) : crypto.randomUUID();
};

/**
 * A dose to log, as the device's `logDoses` takes it (a plain shape, so the wording and the
 * connector share it with the device).
 */
export type DoseInput = Omit<DoseDetails, "medicationId"> & {
  medicationId: string;
  /** When it was given, skipped or refused (ISO 8601). Now, when left out. */
  occurredAt?: string;
  /** The device's IANA zone, when left out. */
  timeZone?: string;
  /** An interval dose's instance moment (ISO 8601), so its slot id keys by it (`doseSlotIdFor`); never stored. */
  slotAt?: string;
};

/**
 * What a dose for `slot` carries so its id is its slot's (`doseSlotIdFor`):
 * an interval slot's moment (`slotAt`), however late it's logged; nothing for
 * a clock slot, whose id keys by its day and time. Every control that logs a
 * slot's dose spreads it in.
 */
export const slotMomentOf = (slot: Pick<DoseSlot, "medication" | "at">): { slotAt?: string } =>
  slot.medication.schedule.type === "interval" ? { slotAt: slot.at } : {};

/**
 * The dose one tap on a slot logs (Given, Skipped or Refused, with a note):
 * its time, pass and round, the slot's amount when given, and its moment
 * (`slotMomentOf`), so its id is the one Given all gives it. Logged now.
 */
export const slotDose = (
  slot: Pick<DoseSlot, "medication" | "at" | "time" | "passId" | "amount">,
  status: DoseDetails["status"],
  { note, passLogId }: { note?: string | null; passLogId?: string | null } = {},
): DoseInput => ({
  medicationId: slot.medication.id,
  status,
  scheduledFor: slot.time,
  passId: slot.passId,
  passLogId: passLogId ?? null,
  amount: status === "given" ? slot.amount : null,
  note: note?.trim() || null,
  ...slotMomentOf(slot),
});

/** One dose Given all writes, as `logDoses` takes it. */
export type GivenAllWrite = DoseInput & { occurredAt: string; passLogId: string };

/** A warning giving an as-needed round may want confirmed, with the medication it's about. */
export type AsNeededRoundWarning = Extract<DoseWarning, { type: "overMax" | "tooSoon" }> & {
  medicationId: string;
};

/**
 * An as-needed Med time as Today and the Dose sheet show it: no slots, a
 * round whenever it's given, each round one dose of every medication in it.
 */
export type AsNeededRound = {
  passId: string;
  /** The pass's name. */
  name: string;
  timing: AsNeededTiming;
  /** Its current, live medications, by name, each with its count over the last 24 hours and next allowed moment. */
  medications: AsNeededToday[];
  /**
   * When the next round is allowed (ISO 8601): the latest of its medications'
   * `nextAt`; null while it is now.
   */
  nextAt: string | null;
  /** Rounds given in the last 24 hours: the most doses given in them of any one of its medications. */
  count: number;
  /** The recipient's zone (`DueDoses.timeZone`): a round's id keys by its day there. */
  timeZone: string;
  /** Why a round given at `at` might be a mistake: any medication's `overMax` or `tooSoon` (`doseWarnings`). */
  warnings: (at: Date) => AsNeededRoundWarning[];
};

/** Whether a round is an as-needed Med time's (`asNeededRounds`), not a slot pass's. */
export const isAsNeededRound = (pass: object): pass is AsNeededRound => "medications" in pass;

/**
 * Today's as-needed Med times: each live one with at least one current, live
 * medication in it (from `due.asNeeded`, by `passId`), in the order given.
 */
export function asNeededRounds(
  due: DueDoses,
  passes: readonly (Pick<PassLike, "id" | "name" | "deletedAt"> & { timing?: PassTiming })[],
): AsNeededRound[] {
  return passes.flatMap((pass): AsNeededRound[] => {
    const { timing } = pass;
    if (pass.deletedAt || timing?.type !== "asNeeded") return [];
    const medications = due.asNeeded.filter((a) => a.passId === pass.id);
    if (!medications.length) return [];
    const nextAt = medications.reduce<string | null>(
      (last, a) => (a.nextAt && (!last || msOf(a.nextAt) > msOf(last)) ? a.nextAt : last),
      null,
    );
    const warnings = (at: Date) =>
      medications.flatMap(({ medication }) =>
        doseWarnings(
          due,
          { medicationId: medication.id, status: "given", passId: pass.id, occurredAt: at.toISOString() },
          at,
        ).flatMap((w): AsNeededRoundWarning[] =>
          w.type === "overMax" || w.type === "tooSoon" ? [{ ...w, medicationId: medication.id }] : [],
        ),
      );
    return [
      {
        passId: pass.id,
        name: passLabel(pass),
        timing,
        medications,
        nextAt,
        count: Math.max(...medications.map((a) => a.count)),
        timeZone: due.timeZone,
        warnings,
      },
    ];
  });
}

/**
 * The doses an as-needed round given at `at` writes: one given dose per
 * medication, with its amount, its pass and one round (`passRoundId` of the
 * pass at that minute), so a replay at the same minute is the same round.
 * No time and no slot: each dose's id is random (`slotIdReach`'s `noSlot`).
 */
const asNeededWrites = (round: AsNeededRound, at: Date): GivenAllWrite[] => {
  const minute = new Date(Math.floor(at.getTime() / MINUTE) * MINUTE);
  const passLogId = passRoundId(
    passKey(round.passId, minute.toISOString()),
    dayInZone(minute, round.timeZone),
  );
  const occurredAt = at.toISOString();
  return round.medications.map(({ medication }) => ({
    medicationId: medication.id,
    status: "given",
    amount: slotAmount(medication, medication.schedule.type === "asNeeded" ? medication.schedule : null),
    scheduledFor: null,
    passId: round.passId,
    passLogId,
    occurredAt,
  }));
};

/**
 * The doses Given all writes for a pass: one per open slot, given now, with
 * the slot's amount, its time (`scheduledFor`), its pass and one round
 * (`passLogId`: the round already started in the pass, else `passRoundId`);
 * an interval dose also its instance's moment (`slotAt`), so its id is the
 * instance's however late. Answered slots are left alone, so a dose someone
 * else logged isn't doubled. An as-needed round (`asNeededRounds`) writes
 * one dose of each of its medications at `now`.
 */
export function givenAllWrites(
  pass: Pick<DuePass, "open" | "passLogId" | "key" | "slots"> | AsNeededRound,
  now: Date,
): GivenAllWrite[] {
  if (isAsNeededRound(pass)) return asNeededWrites(pass, now);
  if (!pass.open.length) return [];
  const passLogId = passLogIdFor(pass);
  const occurredAt = now.toISOString();
  return pass.open.map((slot) => ({
    medicationId: slot.medication.id,
    status: "given",
    amount: slot.amount,
    scheduledFor: slot.time,
    passId: slot.passId,
    passLogId,
    occurredAt,
    ...slotMomentOf(slot),
  }));
}

/** The interval of a round of an interval pass (minutes); null for a clock slot. */
const everyOf = (slot: DoseSlot) => {
  const { schedule } = slot.medication;
  // A clock pass's slot keeps its medication's schedule as it is now, which may be an interval.
  return isIntervalPassSlot(slot) && schedule.type === "interval" ? schedule.everyMinutes : null;
};

/**
 * How close (ms) doses under two rules may not be: the smaller of their
 * intervals (minutes; null for a clock time) less their windows, so a shorter
 * old rule's dose never blocks a longer new one's on-time dose. 0 for two clock times.
 */
const gapBetween = (...everyMinutes: (number | null)[]) => {
  const gaps = everyMinutes.flatMap((every) => (every ? [intervalAnswerGapMinutes(every)] : []));
  return gaps.length ? Math.min(...gaps) * MINUTE : 0;
};

/** Whether a dose at `now` naming a slot's time is for that slot's own day (`doseSlotDay`); an interval's always is. */
const isOfItsDay = (
  slot: Pick<DoseSlot, "medication" | "passId" | "time" | "day">,
  now: Date,
  { timeZone, windowMinutes }: Pick<DueDosesInput, "timeZone" | "windowMinutes">,
) => {
  const isInterval =
    slot.medication.schedule.type === "interval" && (!slot.passId || isIntervalPassSlot(slot));
  return (
    isInterval || doseSlotDay({ occurredAt: now, time: slot.time, timeZone, windowMinutes }) === slot.day
  );
};

/** The answered slots, each with when its dose was given (ms). */
const answeredIn = (slots: readonly DoseSlot[]) =>
  slots.flatMap((slot) => (slot.dose ? [{ slot, doseMs: msOf(slot.dose.occurredAt) }] : []));

/**
 * The clock times a pass was moved from since yesterday began: last night's
 * round may have been at one. None once today's round has come (moved past
 * midnight, 23:30 to 00:30): that one is the round, given or not, and
 * yesterday's at the new time was never due.
 */
const movedFrom = (due: DueDoses, passId: string, changes: DueDosesInput["changes"] = []) => {
  const nowMs = msOf(due.now);
  const hasCome = due.slots.some((s) => s.passId === passId && !isIntervalPassSlot(s) && msOf(s.at) <= nowMs);
  if (hasCome) return [];
  const fromMs = startOfDay(addDays(due.day, -1), due.timeZone).getTime();
  return changes.flatMap(({ occurredAt, details }) => {
    const moved = details as
      { change?: unknown; passId?: unknown; beforeTime?: unknown; beforeTiming?: unknown } | null | undefined;
    const isOurs = moved?.change === "passMoved" && moved.passId === passId && !moved.beforeTiming;
    const ms = msOf(occurredAt);
    return isOurs && typeof moved.beforeTime === "string" && ms >= fromMs && ms <= nowMs
      ? [moved.beforeTime]
      : [];
  });
};

/** A pass's clock time today, or null with no slot of it today: it may have moved since the night before. */
const timeToday = (due: DueDoses, { passId }: Pick<DoseSlot, "passId">) =>
  due.slots.find((s) => s.passId === passId && !isIntervalPassSlot(s))?.time ?? null;

/**
 * The clock round of a pass a dose at `now` answers by name: its clock slots'
 * nearest moment within the window (a tie is the earlier's), today's or
 * earlier, so a 23:30 one given at 00:10 is last night's. A later day's is
 * never picked: a 00:00 one given at 23:45 stays today's round. With none in
 * reach, last night's when its own time, the pass's today or one it was moved
 * from since yesterday (`movedFrom`) is far ahead (`isForNightBefore`): a 20:00 one given at 00:45, never while the pass is on
 * an interval (`onInterval`), whose own round is the one to give. Null with neither. A slot left open on a day that has ended reads by the clock again
 * (`due` or `overdue`), as it's still the one the dose answers.
 */
const nearestClockRound = (
  due: DueDoses,
  passes: readonly Pick<PassLike, "id" | "name">[],
  own: readonly DoseSlot[],
  now: Date,
  {
    onInterval,
    overdueAfterMinutes,
    before,
  }: { onInterval: boolean; overdueAfterMinutes: number; before: readonly string[] },
): DuePass | null => {
  const nowMs = now.getTime();
  const off = (s: DoseSlot) => Math.abs(msOf(s.at) - nowMs);
  const clock = own.filter((s) => !isIntervalPassSlot(s));
  const near = clock.filter((s) => s.day <= due.day && off(s) <= due.windowMinutes * MINUTE);
  const lastNight = addDays(due.day, -1);
  const inReach = near.length
    ? near
    : clock.filter(
        (s) =>
          !onInterval &&
          s.day === lastNight &&
          [s.time, timeToday(due, s) ?? s.time, ...before].some((time) =>
            isForNightBefore(nowMs, time, due.timeZone),
          ),
      );
  const nearest = inReach.reduce<DoseSlot | null>(
    (best, s) => (!best || off(s) < off(best) || (off(s) === off(best) && s.at < best.at) ? s : best),
    null,
  );
  if (!nearest) return null;
  const slots = inReach
    .filter((s) => s.at === nearest.at)
    .map((s): DoseSlot => {
      if (s.state !== "missed") return s;
      const late = nowMs - msOf(s.at) >= overdueAfterMinutes * MINUTE;
      return { ...s, state: late ? "overdue" : "due" };
    });
  return duePasses({ slots }, passes)[0] ?? null;
};

/** The round of a pass a dose at `now` is for, by its timing (`givenByName`), or null for none. */
const roundByName = (
  due: DueDoses,
  passes: readonly Pick<PassLike, "id" | "name">[],
  {
    pass,
    current,
    now,
    onInterval,
    overdueAfterMinutes,
    before,
  }: {
    pass: { id: string; timing: PassTiming };
    current: DuePass | null;
    now: Date;
    onInterval: boolean;
    overdueAfterMinutes: number;
    /** The clock times it was moved from since yesterday (`movedFrom`). */
    before: readonly string[];
  },
): DuePass | null => {
  const nowMs = now.getTime();
  const { timing } = pass;
  const own = due.matched.filter((s) => s.passId === pass.id);
  /** Whether a dose of an earlier round leaves the picked one's still to wait for. */
  const tooSoon = (picked: DuePass, blocks: (doseMs: number, gap: number) => boolean) =>
    answeredIn(own).some(
      ({ slot, doseMs }) =>
        msOf(slot.at) < msOf(picked.at) &&
        blocks(doseMs, gapBetween(everyOf(slot), everyOf(picked.slots[0]!))),
    );

  if (isIntervalTiming(timing) && timing.from === "due") {
    const off = (p: Pick<DuePass, "at">) => Math.abs(msOf(p.at) - nowMs);
    const inReach = own.filter(
      (s) =>
        isIntervalPassSlot(s) &&
        s.medication.schedule.type === "interval" &&
        s.medication.schedule.from === "due" &&
        off(s) <= intervalWindowMinutes(s.medication.schedule.everyMinutes) * MINUTE,
    );
    // In time order, so a tie keeps the earlier.
    const picked = duePasses({ slots: inReach }, passes).reduce<DuePass | null>(
      (best, p) => (!best || off(p) < off(best) ? p : best),
      null,
    );
    if (!picked) return null;
    const early = msOf(picked.at) > nowMs;
    return early && tooSoon(picked, (doseMs, gap) => doseMs <= nowMs && nowMs - doseMs < gap) ? null : picked;
  }

  const round =
    nearestClockRound(due, passes, own, now, {
      onInterval: isIntervalTiming(timing),
      overdueAfterMinutes,
      before,
    }) ?? current;
  if (!round || !canGiveRound(round, now)) return null;
  const early = round.state === "upcoming" && onInterval;
  return early && tooSoon(round, (doseMs, gap) => doseMs > nowMs || nowMs - doseMs < gap) ? null : round;
};

/**
 * A pass given by name at `input.now` (the moment the doses are given). An
 * as-needed Med time has no round (null): a dose of each of its current
 * medications at that moment (`asNeededRounds`), however soon or many (they
 * only warn), but one already given in that minute's round (its `passLogId`). Any other: its
 * `currentRound` (null for a pass with no medications due) and the doses to write, of
 * the round that moment is for:
 *
 * - At a clock time: the round of its clock slot nearest the moment within the
 *   window, today's or earlier (so 23:30's given at 00:10 is last night's), else
 *   the current round's.
 * - From due: the round nearest the moment within the window, answered or open
 *   (a tie is the earlier's); one ahead isn't given while an earlier round's dose
 *   is too close before. With none in reach nothing is written, though a round is overdue.
 * - From given: the current round's; one ahead isn't given while an earlier
 *   round's dose is later, or too close before (nor at a clock time that was on
 *   an interval).
 *
 * On an interval (and at a clock time while `input.changes` has the pass on one),
 * a dose is written only when none of its medication's answering another round
 * (or naming the pass and answering none, its round gone with a retime) is too
 * close (`gapBetween`), and the engine, read again with it, makes it its
 * own slot's answer. If any answered slot would lose its dose, nothing is written. So
 * giving it again writes nothing, and no round already given moves. At a clock
 * time never on an interval, a dose is written only when the engine, read again
 * with it, makes it an answer of the pass on some day (so a 00:00 one given at
 * 23:45 still answers tomorrow's slot, as it always has).
 */
export function givenByName(
  input: DueDosesInput,
  passes: readonly (Pick<PassLike, "id" | "name"> & { timing: PassTiming })[],
  passId: string,
): { round: DuePass | null; writes: GivenAllWrite[] } {
  const { now } = input;
  const due = dueDoses(input);
  const pass = passes.find((p) => p.id === passId);
  if (pass?.timing?.type === "asNeeded") {
    const asNeeded = asNeededRounds(due, passes).find((r) => r.passId === passId);
    // A medication already given in this round (logged, or planned before it in a batch) isn't given again.
    const inRound = new Set(
      [...input.doses, ...input.lastAnswers].flatMap(({ details }) =>
        details.status === "given" && details.passLogId
          ? [`${details.medicationId} ${details.passLogId}`]
          : [],
      ),
    );
    const writes = asNeeded ? asNeededWrites(asNeeded, now) : [];
    return {
      round: null,
      writes: writes.filter((w) => !inRound.has(`${w.medicationId} ${w.passLogId}`)),
    };
  }
  const round = currentRound(due, passes, passId);
  // On an interval now, or on one as far back as the changes go.
  const wasOnInterval = (input.changes ?? []).some(({ details }) => {
    const moved = details as
      { change?: unknown; passId?: unknown; beforeTiming?: unknown } | null | undefined;
    return (
      moved?.change === "passMoved" &&
      moved.passId === passId &&
      isIntervalTiming(moved.beforeTiming as PassTiming | undefined)
    );
  });
  const onInterval = isIntervalTiming(pass?.timing) || wasOnInterval;
  const overdueAfterMinutes = input.overdueAfterMinutes ?? OVERDUE_AFTER_MINUTES;
  const before = movedFrom(due, passId, input.changes);
  const picked = pass
    ? roundByName(due, passes, { pass, current: round, now, onInterval, overdueAfterMinutes, before })
    : null;
  if (!picked) return { round, writes: [] };
  // Last night's round after its Med time moved: named by the time it has now or had then, the one far ahead.
  const writes = givenAllWrites(picked, now).map((write, i) => {
    const slot = picked.open[i]!;
    const time = [timeToday(due, slot), ...before].find(
      (t) => t && isForNightBefore(now.getTime(), t, due.timeZone),
    );
    const renamed = time && !isIntervalPassSlot(slot) && !isOfItsDay(slot, now, due) && slot.day < due.day;
    return renamed ? { ...write, scheduledFor: time } : write;
  });

  const nowMs = now.getTime();
  const answered = answeredIn(due.matched);
  // Doses at one moment are read in id order, and a written one's isn't known here: both ends.
  const asDose = (write: GivenAllWrite, i: number, end: string): DueDose => ({
    id: `${end}by-name:${i}`,
    occurredAt: write.occurredAt,
    details: {
      medicationId: write.medicationId,
      status: write.status,
      scheduledFor: write.scheduledFor,
      passId: write.passId,
      passLogId: write.passLogId,
    },
  });
  const inPass = answered.filter(({ slot }) => slot.passId === passId);
  const answers = new Set(inPass.map(({ slot }) => slot.dose!.id));
  /** When one medication's doses in the pass were given, and the rule each was given under. */
  const givenIn = (medication: DoseSlot["medication"]) => {
    const history = scheduleHistory({ ...input, medication });
    return [
      ...inPass
        .filter(({ slot }) => slot.medication.id === medication.id)
        .map(({ slot, doseMs }) => ({ doseMs, every: everyOf(slot) })),
      // One naming the pass that answers none of its slots: its round went with a retime since.
      ...[...input.doses, ...input.lastAnswers].flatMap(({ id, occurredAt, details }) => {
        if (details.medicationId !== medication.id || details.passId !== passId || answers.has(id)) return [];
        const doseMs = msOf(occurredAt);
        const rule = history.intervalsBetween(doseMs, doseMs + 1)[0]?.rule;
        return [{ doseMs, every: rule?.everyMinutes ?? null }];
      }),
    ];
  };
  const all = picked.open.map((slot, i) => ({
    slot,
    write: writes[i]!,
    doses: [" ", "\uffff"].map((e) => asDose(writes[i]!, i, e)),
  }));
  let kept = onInterval
    ? all.filter(({ slot }) =>
        givenIn(slot.medication).every(
          ({ doseMs, every }) => !(Math.abs(doseMs - nowMs) < gapBetween(every, everyOf(slot))),
        ),
      )
    : all;
  const holds = (after: readonly DoseSlot[], slot: DoseSlot, doseId: string, anyDay = false) =>
    after.some(
      (s) =>
        s.medication.id === slot.medication.id &&
        (anyDay ? s.passId === slot.passId && !isIntervalPassSlot(s) : s.at === slot.at) &&
        s.dose?.id === doseId,
    );
  // Dropping one can take the round from another: read again until each kept one answers its slot.
  for (let size = -1; kept.length && size !== kept.length;) {
    size = kept.length;
    const readings = [0, 1].map(
      (end) => dueDoses({ ...input, doses: [...input.doses, ...kept.map((k) => k.doses[end]!)] }).matched,
    );
    // On an interval, its own slot's answer; at a clock time, an answer of the pass on any day.
    kept = kept.filter((k) =>
      readings.every((after, end) => holds(after, k.slot, k.doses[end]!.id, !onInterval)),
    );
    if (kept.length !== size) continue;
    const unmoved = readings.every((after) =>
      answered.every(({ slot }) => holds(after, slot, slot.dose!.id)),
    );
    if (!unmoved) kept = [];
  }
  return { round, writes: kept.map((k) => k.write) };
}

/**
 * The doses a pass's Given all writes at `input.now`: the round the card shows
 * while it's due or overdue (its open slots, `givenAllWrites`); a named pass's
 * card whose round is still to come (or answered), the round giving it by name
 * writes then (`givenByName`), so tonight's 23:30 card at 00:10 gives last
 * night's round, or nothing once that's given, never tonight's early. A card's
 * own clock slot is written only while the moment is still for that slot's day
 * (`doseSlotDay`): last night's card left on screen until morning, or an
 * upcoming time of its own after midnight, writes nothing. An
 * as-needed round is given at `input.now`, as `givenByName` gives it.
 */
export function givenAllByName(
  input: DueDosesInput,
  passes: Parameters<typeof givenByName>[1],
  pass: Pick<DuePass, "passId" | "open" | "passLogId" | "key" | "slots" | "state"> | AsNeededRound,
): GivenAllWrite[] {
  if (isAsNeededRound(pass)) return givenByName(input, passes, pass.passId).writes;
  const dueNow = pass.state === "due" || pass.state === "overdue";
  if (!pass.passId || dueNow) {
    const open = pass.open.filter((s) => isOfItsDay(s, input.now, input));
    // Today's 00:00 still open near midnight: its dose answers the next one, and only once.
    const isTodays = pass.open.some((s) => s.day === dayInZone(input.now, input.timeZone));
    if (open.length || !isTodays) return givenAllWrites({ ...pass, open }, input.now);
    if (!pass.passId) {
      const next = dueDoses(input).matched.filter((s) => !s.dose && isOfItsDay(s, input.now, input));
      const isNext = (s: DoseSlot) =>
        next.some(
          (o) => o.medication.id === s.medication.id && !o.passId && o.time === s.time && o.day > s.day,
        );
      return givenAllWrites({ ...pass, open: pass.open.filter(isNext) }, input.now);
    }
  }
  return givenByName(input, passes, pass.passId).writes;
}

/** A dose a batch has planned and not yet written, as its row will have it. */
export type BatchDose = Pick<DueDose, "occurredAt" | "details">;

/**
 * What's due read with the doses a batch has planned, as if they were logged
 * (split as the reads split them, at yesterday's start): the i-th one's id is
 * `planned:<i>`.
 */
export function withBatchDoses(input: DueDosesInput, planned: readonly BatchDose[]): DueDosesInput {
  if (!planned.length) return input;
  const from = startOfDay(addDays(dayInZone(input.now, input.timeZone), -1), input.timeZone).getTime();
  // Ids no stored dose has: its row's isn't known yet. In UTC, as the reads give
  // them: the engine orders doses by this text, and a logged one's may have an offset.
  const doses = planned.map((d, i): DueDose => ({
    id: `planned:${i}`,
    occurredAt: new Date(d.occurredAt).toISOString(),
    details: d.details,
  }));
  return {
    ...input,
    doses: [...input.doses, ...doses.filter((d) => msOf(d.occurredAt) >= from)],
    lastAnswers: [...input.lastAnswers, ...doses.filter((d) => msOf(d.occurredAt) < from)],
  };
}

/**
 * `givenByName` for a batch that logs doses and gives passes in order: planned
 * with the doses the batch has planned so far (its runner adds each logged
 * one; `withBatchDoses`), then its own added to `planned`. So a dose logged
 * before its pass is given, or a round named twice, isn't written again. With
 * nothing planned yet, it's `givenByName`.
 */
export function givenInBatch(
  input: DueDosesInput,
  passes: Parameters<typeof givenByName>[1],
  passId: string,
  planned: BatchDose[],
): ReturnType<typeof givenByName> {
  const given = givenByName(withBatchDoses(input, planned), passes, passId);
  for (const write of given.writes) planned.push({ occurredAt: write.occurredAt, details: write });
  return given;
}
