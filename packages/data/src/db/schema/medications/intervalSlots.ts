import type { IntervalRule } from "./intervalRule";
import type { DoseStatus } from "./medication";

import { dayInZone, timeInZone } from "../../../domain/core/zonedDay";
import { intervalWindowMinutes } from "./intervalRule";

// The doses an interval rule asks for over a range, each with what answered
// it and its state at `now`. Intervals are elapsed time (every 4 hours is 4
// real hours, across DST); only the day and clock text are the recipient's
// zone. Pure; data:unit tests it.

/** What an interval needs of a dose (a `DueDose` fits). */
export type IntervalDose = {
  id: string;
  /** ISO 8601. */
  occurredAt: string;
  details: { status: DoseStatus };
};

export type IntervalState = "upcoming" | "due" | "overdue" | "missed" | DoseStatus;

/** One dose the rule asks for. */
export type IntervalInstance<D extends IntervalDose = IntervalDose> = {
  /** The moment it's due (ISO 8601): its identity, as two can share a day and clock time at a fall-back hour. */
  at: string;
  /** The recipient's day, "YYYY-MM-DD". */
  day: string;
  /** Its clock time, "HH:MM" in the recipient's zone. */
  time: string;
  state: IntervalState;
  /** The dose that answers it, when one does. */
  dose: D | null;
};

export type IntervalSlotsInput<D extends IntervalDose> = {
  rule: IntervalRule;
  /** Live doses that can answer the rule (its own), from a window before `from` on, any order. */
  doses: readonly D[];
  /**
   * The latest dose answering the rule before `from` (given, skipped or
   * refused), or null: a from-given chain goes on from it. Required, so no
   * caller quietly leaves it out.
   */
  lastAnswer: D | null;
  /** The range's start, inclusive. */
  from: Date;
  /** The range's end, exclusive. */
  to: Date;
  now: Date;
  /** The recipient's IANA zone. */
  timeZone: string;
  /** An open dose is overdue this long after it's due (minutes). */
  overdueAfterMinutes: number;
};

const MINUTE = 60_000;

type Working<D> = { ms: number; dose: D | null };

const msOf = (dose: IntervalDose) => new Date(dose.occurredAt).getTime();

const byTime = (a: IntervalDose, b: IntervalDose) =>
  a.occurredAt.localeCompare(b.occurredAt) || a.id.localeCompare(b.id);

/** The doses in time order, `lastAnswer` among them once, bad times dropped. */
const ordered = <D extends IntervalDose>(doses: readonly D[], lastAnswer: D | null) => {
  const all = lastAnswer && !doses.some((d) => d.id === lastAnswer.id) ? [...doses, lastAnswer] : doses;
  return all.filter((d) => !Number.isNaN(msOf(d))).sort(byTime);
};

/**
 * From due: the grid `startsAt + k × interval` over the range (and a window
 * either side, so a dose just inside the range can answer one just outside).
 * Each dose, earliest first, answers the nearest open one within the window.
 */
const dueGrid = <D extends IntervalDose>(
  { rule, from, to }: IntervalSlotsInput<D>,
  all: readonly D[],
  everyMs: number,
  windowMs: number,
): Working<D>[] => {
  const startMs = new Date(rule.startsAt).getTime();
  const firstK = Math.max(0, Math.ceil((from.getTime() - windowMs - startMs) / everyMs));
  const grid: Working<D>[] = [];
  for (let ms = startMs + firstK * everyMs; ms < to.getTime() + windowMs; ms += everyMs)
    grid.push({ ms, dose: null });
  for (const dose of all) {
    const doseMs = msOf(dose);
    const open = grid.filter((w) => !w.dose && Math.abs(w.ms - doseMs) <= windowMs);
    const match = open.reduce<Working<D> | null>(
      (best, w) => (!best || Math.abs(w.ms - doseMs) < Math.abs(best.ms - doseMs) ? w : best),
      null,
    );
    if (match) match.dose = dose;
  }
  return grid;
};

/**
 * From given: a chain. The first is due at `startsAt`, or an interval after
 * `lastAnswer` when that answered it; each next one an interval after the
 * answer to the last. A dose answers the open one from a window before it's
 * due, however late (it stays open until answered); one earlier answers
 * nothing. The chain ends at an open one, or past the range.
 */
const givenChain = <D extends IntervalDose>(
  { rule, lastAnswer, to }: IntervalSlotsInput<D>,
  all: readonly D[],
  everyMs: number,
  windowMs: number,
): Working<D>[] => {
  const startMs = new Date(rule.startsAt).getTime();
  const lastMs = lastAnswer ? msOf(lastAnswer) : Number.NaN;
  let ms = lastMs >= startMs - windowMs ? lastMs + everyMs : startMs;
  let after = Number.isNaN(lastMs) ? -Infinity : lastMs;
  const chain: Working<D>[] = [];
  while (ms < to.getTime()) {
    const dueMs = ms;
    const dose = all.find((d) => {
      const doseMs = msOf(d);
      return doseMs > after && doseMs >= dueMs - windowMs;
    });
    chain.push({ ms, dose: dose ?? null });
    if (!dose) break;
    after = msOf(dose);
    ms = after + everyMs;
  }
  return chain;
};

/**
 * The doses `rule` asks for in `[from, to)`, each with its answering dose and
 * its state at `now`.
 *
 * Answered, a dose's state is its answer. Open, it's `upcoming` before it's
 * due, `due` from then, `overdue` `overdueAfterMinutes` after. From due, an
 * open one is `missed` once the next is due; from given it never is, and
 * stays overdue until answered (a from-given one open since before `from`
 * starts the list). Not laid out ahead: of the open upcoming ones only the
 * first is returned. A dose reaches for one within `intervalWindowMinutes`;
 * each dose answers at most one.
 */
export function intervalSlots<D extends IntervalDose>(input: IntervalSlotsInput<D>): IntervalInstance<D>[] {
  const { rule, doses, lastAnswer, from, now, timeZone, overdueAfterMinutes } = input;
  const everyMs = rule.everyMinutes * MINUTE;
  const windowMs = intervalWindowMinutes(rule.everyMinutes) * MINUTE;
  const startMs = new Date(rule.startsAt).getTime();
  if (!(everyMs > 0) || Number.isNaN(startMs)) return [];
  const all = ordered(doses, lastAnswer);
  const nowMs = now.getTime();

  const fromDue = rule.from === "due";
  const working = fromDue
    ? dueGrid(input, all, everyMs, windowMs)
    : givenChain(input, all, everyMs, windowMs);
  const shown = fromDue
    ? working.filter((w) => w.ms >= from.getTime() && w.ms < input.to.getTime())
    : working;

  const stateOf = (w: Working<D>): IntervalState => {
    if (w.dose) return w.dose.details.status;
    if (nowMs < w.ms) return "upcoming";
    if (fromDue && nowMs >= w.ms + everyMs) return "missed";
    return nowMs - w.ms >= overdueAfterMinutes * MINUTE ? "overdue" : "due";
  };

  let upcoming = false;
  return shown.flatMap((w): IntervalInstance<D>[] => {
    const state = stateOf(w);
    if (state === "upcoming") {
      if (upcoming) return [];
      upcoming = true;
    }
    const at = new Date(w.ms);
    return [
      {
        at: at.toISOString(),
        day: dayInZone(at, timeZone),
        time: timeInZone(at, timeZone),
        state,
        dose: w.dose,
      },
    ];
  });
}
