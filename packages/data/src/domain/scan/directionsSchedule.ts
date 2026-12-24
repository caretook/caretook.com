import type { MedicationSchedule } from "../../db/schema/medications/medication";
import type { PassTiming } from "../../db/schema/medications/medicationPass";

/** A group's med time, as far as a proposal needs it. */
export type SchedulePass = { id: string; time: string; timing: PassTiming; deletedAt?: string | null };

const NUMBERS: Record<string, number> = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  six: 6,
  eight: 8,
  twelve: 12,
};
const HOURS = `(\\d{1,2}|${Object.keys(NUMBERS).join("|")})`;

const MORNING = "08:00";
const AFTERNOON = "14:00";
const EVENING = "20:00";
const BEDTIME = "21:00";

type Rule = { say: RegExp; times: readonly string[] };
const PER_DAY = "(?:daily|(?:a|per|each|every) day)";
const ONCE = `(?:(?:(?:once|one time|1 time) )?${PER_DAY},? )?`;
const MEALS = "(?: with (?:food|meals))?";
const RULES: readonly Rule[] = [
  {
    say: new RegExp(`\\b(?:three times|3 times|3x) ${PER_DAY}${MEALS}`),
    times: [MORNING, AFTERNOON, EVENING],
  },
  {
    say: new RegExp(
      `\\b(?:twice|two times|2 times|2x) ${PER_DAY}(?:,? (?:with breakfast and (?:supper|dinner)|(?:in the )?morning and (?:in the )?evening)|${MEALS})`,
    ),
    times: [MORNING, EVENING],
  },
  {
    say: new RegExp(
      `\\b${ONCE}(?:at (?:bedtime|night)|(?:every|each) night(?: at bedtime)?|nightly(?: at bedtime)?)\\b`,
    ),
    times: [BEDTIME],
  },
  {
    say: new RegExp(`\\b${ONCE}(?:in the evening|(?:every|each) evening|with (?:supper|dinner))\\b`),
    times: [EVENING],
  },
  {
    say: new RegExp(`\\b${ONCE}(?:in the morning|(?:every|each) morning|with breakfast)(?: with food)?\\b`),
    times: [MORNING],
  },
  { say: new RegExp(`\\b(?:once|one time|1 time) ${PER_DAY}${MEALS}`), times: [MORNING] },
];
/** "Take 1 tablet daily": once, but "take 3 tablets daily" may be spread over the day. */
const DAILY = new RegExp(`\\b${PER_DAY}${MEALS}`);
const ONE_A_DAY = /\b(?:1|one|1\/2|half|a|an)\b/;
const SAID_AGAIN = new RegExp(`\\(\\s*(?:\\d+|${Object.keys(NUMBERS).join("|")})\\s*\\)`, "g");
const EVERY = new RegExp(`\\bevery ${HOURS} (?:hours?|hrs?)\\b`);
const AS_NEEDED = /\b(?:as|if|when) needed\b/;

/**
 * Any other word about how often, when, for how long or on what condition ("if", "for 6 doses"): then these
 * aren't plain directions.
 */
const OTHER_TIME =
  /\b(?:if|unless|while|when|whenever|required?|doses?|every|each|daily|days?|weeks?|weekly|months?|monthly|hours?|hrs?|hourly|minutes?|times?|once|twice|thrice|then|until|alternat\w*|other|mornings?|noon|afternoons?|evenings?|nights?|nightly|bedtime|midnight|meals?|breakfast|lunch|dinner|supper|max\w*|exceed|more than|no more|[ap]\.?m|needed|needs|awake|waking|wakes?|asleep|sleep\w*|increas\w*|decreas\w*|reduc\w*|taper\w*|directed|instructed|prn|bid|tid|qid|qd|qhs|q\d+h?|(?:mon|tues|wednes|thurs|fri|satur|sun)days?)\b|\d+x\b/;

/**
 * The plain words of directions: what to do, how much of what, by which way, with what. A schedule is proposed
 * only when every word the schedule's own words leave is one of these, a number, or what it is for at the end
 * ("for pain"): any other word may limit the schedule in a way the form can't hold.
 */
const PLAIN =
  /^(?:\d+(?:[./]\d+)?|take|use|apply|inhale|instill|place|give|chew|swallow|dissolve|inject|insert|spray|put|tablets?|tabs?|capsules?|caps?|caplets?|softgels?|pills?|puffs?|drops?|sprays?|patch|patches|units?|ml|milliliters?|teaspoons?|teaspoonfuls?|tsp|tablespoons?|tbsp|mg|mcg|lozenges?|by|mouth|orally|oral|po|under|the|tongue|into|in|to|on|both|left|right|eyes?|ears?|nostrils?|nose|skin|affected|areas?|topically|with|without|food|water|milk|a|an|full|glass|of|and|whole|empty|stomach|one|two|three|four|half)$/;
const FOR_WHAT = /\bfor(?: [a-z]+){1,4}$/;
/** Whether words are left that say more than the plain ones. */
const saysMore = (rest: string) =>
  OTHER_TIME.test(rest) ||
  (
    rest
      .trim()
      .replace(FOR_WHAT, "")
      .match(/[a-z0-9]+(?:[./][0-9]+)?/g) ?? []
  ).some((word) => !PLAIN.test(word));

const minutesOf = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
/** A med time this near a usual time is the group's own for it. */
const NEAR_MINUTES = 120;

const slotsFor = (times: readonly string[], passes: readonly SchedulePass[]): MedicationSchedule => {
  const free = new Set(passes.filter((pass) => !pass.deletedAt && !pass.timing));
  const slots = times.map((time) => {
    const far = (pass: SchedulePass) => Math.abs(minutesOf(pass.time) - minutesOf(time));
    // As near on both sides: the later one, so bedtime isn't given early.
    const [near] = [...free].sort((a, b) => far(a) - far(b) || minutesOf(b.time) - minutesOf(a.time));
    if (!near || far(near) > NEAR_MINUTES) return { time };
    free.delete(near);
    return { passId: near.id };
  });
  return { type: "scheduled", slots };
};

/**
 * The schedule plain English directions say: once, twice or three times a day,
 * at bedtime, every so many hours, or as needed. Anything more said about how
 * often or for how long gives null, never a guess. `now`: when an every-few-hours
 * schedule starts, as the form's own does.
 */
export function scheduleFrom(
  directions: string,
  passes: readonly SchedulePass[],
  now: Date,
): MedicationSchedule | null {
  const text = directions
    .toLowerCase()
    // "every 8 (eight) hours", "2 (two) times a day": only a number said again, never another word ("(PRN)").
    .replace(SAID_AGAIN, " ")
    .replace(/[.;:]+(?=\s|$)/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const without = (pattern: RegExp, from = text) => from.replace(pattern, " ");

  const needed = AS_NEEDED.test(text);
  const every = EVERY.exec(text);
  if (every) {
    const hours = NUMBERS[every[1]!] ?? Number(every[1]);
    if (hours < 1 || hours > 24 || saysMore(without(AS_NEEDED, without(EVERY)))) return null;
    return needed
      ? { type: "asNeeded", minMinutes: hours * 60 }
      : { type: "interval", everyMinutes: hours * 60, from: "due", startsAt: now.toISOString() };
  }
  if (needed) return saysMore(without(AS_NEEDED)) ? null : { type: "asNeeded" };

  const rule = RULES.find(({ say }) => say.test(text));
  if (rule) return saysMore(without(rule.say)) ? null : slotsFor(rule.times, passes);
  const rest = without(DAILY);
  if (DAILY.test(text) && ONE_A_DAY.test(rest) && !/\b[2-9]\b|\b\d{2,}\b/.test(rest) && !saysMore(rest))
    return slotsFor([MORNING], passes);
  return null;
}
