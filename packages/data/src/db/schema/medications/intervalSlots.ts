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

/** What a shared round needs of a dose (a `DueDose` fits). */
export type RoundDose = IntervalDose & {
  details: IntervalDose["details"] & { medicationId: string; scheduledFor?: string | null };
};

/** One round several medications are given in, from given. */
export type IntervalRound<D extends RoundDose = RoundDose> = {
  /** The moment it's due, in ms. */
  ms: number;
  /** When a dose first answered it (ms), one replaced since too, or null while none has. */
  answeredMs: number | null;
  /** Each medication's dose in it, by medication id. */
  answers: ReadonlyMap<string, D>;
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

/**
 * Whether a given dose at `ms` for the same slot or instance replaces this
 * answer: a skipped or refused one from no later. The one rule for clock slots
 * and intervals.
 */
export const isReplacedBy = (answer: IntervalDose, ms: number) =>
  answer.details.status !== "given" && msOf(answer) <= ms;

/** The doses in time order, `lastAnswer` among them once, bad times dropped. */
const ordered = <D extends IntervalDose>(doses: readonly D[], lastAnswer: D | null) => {
  const all = lastAnswer && !doses.some((d) => d.id === lastAnswer.id) ? [...doses, lastAnswer] : doses;
  return all.filter((d) => !Number.isNaN(msOf(d))).sort(byTime);
};

/**
 * From due: the grid `startsAt + k × interval` over the range (and a window
 * either side, so a dose just inside the range can answer one just outside).
 * Each dose, earliest first, answers the nearest open one within the window;
 * with none, a given one replaces the nearest's skip or refusal (`isReplacedBy`).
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
    const near = grid.filter((w) => Math.abs(w.ms - doseMs) <= windowMs);
    const nearest = (among: readonly Working<D>[]) =>
      among.reduce<Working<D> | null>(
        (best, w) => (!best || Math.abs(w.ms - doseMs) < Math.abs(best.ms - doseMs) ? w : best),
        null,
      );
    const open = nearest(near.filter((w) => !w.dose));
    const match = open ?? nearest(near);
    if (match && (!match.dose || (dose.details.status === "given" && isReplacedBy(match.dose, doseMs))))
      match.dose = dose;
  }
  return grid;
};

/**
 * From given: a chain. The first is due at `startsAt`, or an interval after
 * `lastAnswer` when that answered it; each next one an interval after the
 * answer to the last. A dose answers the open one from a window before it's
 * due, however late (it stays open until answered); one earlier answers
 * nothing, but the first given one after a skipped or refused answer replaces
 * it. The chain ends at an open one, or past the range.
 */
const givenChain = <D extends IntervalDose>(
  startsAt: Date,
  lastAnswer: D | null,
  toMs: number,
  all: readonly D[],
  everyMs: number,
  windowMs: number,
): Working<D>[] => {
  const startMs = startsAt.getTime();
  /** The answer that stands: a given dose too early for the next one replaces a skip or refusal. */
  const standing = (answer: D) =>
    all.find((d) => {
      const doseMs = msOf(d);
      return (
        d.details.status === "given" &&
        isReplacedBy(answer, doseMs) &&
        doseMs < msOf(answer) + everyMs - windowMs
      );
    }) ?? answer;
  const lastMs = lastAnswer ? msOf(standing(lastAnswer)) : Number.NaN;
  let ms = lastMs >= startMs - windowMs ? lastMs + everyMs : startMs;
  let after = Number.isNaN(lastMs) ? -Infinity : lastMs;
  const chain: Working<D>[] = [];
  while (ms < toMs) {
    const dueMs = ms;
    const first = all.find((d) => {
      const doseMs = msOf(d);
      return doseMs > after && doseMs >= dueMs - windowMs;
    });
    const dose = first && standing(first);
    chain.push({ ms, dose: dose ?? null });
    if (!dose) break;
    after = msOf(dose);
    ms = after + everyMs;
  }
  return chain;
};

/**
 * When the dose after these is due (ms), from given: their chain walked from
 * the earliest, so an extra one moves nothing. Null with none.
 */
export const nextAfterDoses = (doses: readonly IntervalDose[], everyMinutes: number): number | null => {
  const all = ordered(doses, null);
  const [first] = all;
  if (!first || !(everyMinutes > 0)) return null;
  const everyMs = everyMinutes * MINUTE;
  const windowMs = intervalWindowMinutes(everyMinutes) * MINUTE;
  const chain = givenChain(new Date(msOf(first)), null, Number.POSITIVE_INFINITY, all, everyMs, windowMs);
  return chain.at(-1)!.ms;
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
    : givenChain(new Date(startMs), lastAnswer, input.to.getTime(), all, everyMs, windowMs);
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

/**
 * From given, shared by several medications: one chain of rounds over all
 * their doses. The first is due at `startsAt`; the earliest dose of any
 * medication from a window before a round is due, however late, answers the
 * round, and the next is due an interval after it. Until the next one's window
 * (or, for a dose naming the round's time, until the next is due) another
 * medication's dose is its own answer in the same round and moves nothing. A
 * medication's second dose in a round answers nothing, but a given one after its
 * own skip or refusal replaces that, and the next round is counted from the
 * round's earliest given dose; one that reaches the next round answers that. The last is unanswered.
 */
export function intervalRounds<D extends RoundDose>({
  rule,
  doses,
  timeZone,
}: {
  rule: IntervalRule;
  /** The medications' doses, any order. */
  doses: readonly D[];
  /** The recipient's IANA zone. */
  timeZone: string;
}): IntervalRound<D>[] {
  const everyMs = rule.everyMinutes * MINUTE;
  const windowMs = intervalWindowMinutes(rule.everyMinutes) * MINUTE;
  const startMs = new Date(rule.startsAt).getTime();
  if (!(everyMs > 0) || Number.isNaN(startMs)) return [];
  const round = (ms: number) => ({
    ms,
    time: timeInZone(new Date(ms), timeZone),
    answeredMs: null as number | null,
    answers: new Map<string, D>(),
  });
  const rounds = [round(startMs)];
  /** Whether the medication's answer in a round stands against this dose. */
  const isAnswered = (r: IntervalRound<D>, { details }: D, ms: number) => {
    const answer = r.answers.get(details.medicationId);
    return !!answer && !(details.status === "given" && isReplacedBy(answer, ms));
  };
  /**
   * The dose as its medication's answer in an earlier round. One replacing a
   * skip or refusal moves the next round, while that's open, to an interval
   * after the earliest given one.
   */
  const answerEarlier = (r: ReturnType<typeof round>, dose: D) => {
    const replaces = r.answers.has(dose.details.medicationId);
    r.answers.set(dose.details.medicationId, dose);
    if (!replaces) return;
    const given = [...r.answers.values()].filter((d) => d.details.status === "given").map(msOf);
    if (r === rounds.at(-2)) rounds[rounds.length - 1] = round(Math.min(...given) + everyMs);
  };
  for (const dose of ordered(doses, null)) {
    const ms = msOf(dose);
    const { medicationId, scheduledFor } = dose.details;
    const open = rounds.at(-1)!;
    const before = rounds.at(-2);
    const reaches = ms >= open.ms - windowMs;
    const named = rounds
      .filter(
        (r, i) =>
          r.time === scheduledFor &&
          !(reaches ? r.answers.has(medicationId) : isAnswered(r, dose, ms)) &&
          ms >= r.ms - windowMs &&
          ms < (rounds[i + 1]?.ms ?? -Infinity),
      )
      .at(-1);
    if (named && !(reaches && open.time === scheduledFor)) {
      answerEarlier(named, dose);
    } else if (reaches) {
      open.answers.set(medicationId, dose);
      open.answeredMs = ms;
      rounds.push(round(ms + everyMs));
    } else if (before && !isAnswered(before, dose, ms)) {
      answerEarlier(before, dose);
    }
  }
  return rounds;
}
