import type { MedicationSchedule } from "../../db/schema/medications/medication";
import type { PassTiming } from "../../db/schema/medications/medicationPass";

import { USUAL_TIMES } from "../medications/usualTimes";
import { foldSearchText } from "../search/search";
import { HANDLING_CAUTION } from "./directionsWords";
import { lettersApart } from "./gatherLines";

/** A caution about handling, anywhere in directions already in small letters. */
const CAUTION_SAID = new RegExp(`(?<![\\p{L}\\d])(?:${HANDLING_CAUTION})(?![\\p{L}\\d])`, "gu");

/** A group's med time, as far as a proposal needs it. */
export type SchedulePass = {
  id: string;
  name?: string;
  time: string;
  timing: PassTiming;
  deletedAt?: string | null;
};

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

const { morning: MORNING, afternoon: AFTERNOON, evening: EVENING, bedtime: BEDTIME } = USUAL_TIMES;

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
    say: new RegExp(`\\b(?:every|each) morning and (?:(?:every|each) )?(?:evening|night)\\b`),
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
/** More than one, in digits or in a word: "four tablets daily with a full glass of water". */
const SEVERAL = /\b(?:[2-9]|\d{2,}|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\b/;
const SAID_AGAIN = new RegExp(`\\(\\s*(?:\\d+|${Object.keys(NUMBERS).join("|")})\\s*\\)`, "g");
const EVERY = new RegExp(`\\bevery ${HOURS} (?:hours?|hrs?)\\b`);
const AS_NEEDED = /\b(?:as|if|when) needed\b/;

/**
 * Any other word about how often, when, for how long or on what condition ("if", "for 6 doses"): then these
 * aren't plain directions.
 */
const OTHER_TIME =
  /\b(?:if|unless|while|when|whenever|required?|doses?|every|each|daily|days?|weeks?|weekly|months?|monthly|hours?|hrs?|hourly|minutes?|times?|once|twice|thrice|then|until|alternat\w*|other|mornings?|noon|afternoons?|evenings?|nights?|nightly|bedtime|midnight|meals?|breakfast|lunch|dinner|supper|max\w*|exceed|more than|no more|[ap]\.?m|needed|needs|awake|waking|wakes?|asleep|sleep\w*|increas\w*|decreas\w*|reduc\w*|taper\w*|directed|instructed|prn|bid|tid|qid|qd|qhs|q\d+h?|(?:mon|tues|wednes|thurs|fri|satur|sun)days?|weekends?|weekdays?|only|except)\b|\d+x\b/;

/**
 * The plain words of directions: what to do, how much of what, by which way, with what. A schedule is proposed
 * only when every word the schedule's own words leave is one of these, a number, or what it is for at the end
 * ("for pain"): any other word may limit the schedule in a way the form can't hold.
 */
const PLAIN: ReadonlySet<string> = new Set(
  (
    "take use apply inhale instill place give chew swallow dissolve inject insert spray put drink mix " +
    "tablet tablets tab tabs capsule capsules cap caps caplet caplets softgel softgels pill pills puff puffs drop " +
    "drops sprays patch patches unit units ml mls milliliter milliliters teaspoon teaspoons teaspoonful " +
    "teaspoonfuls tsp tablespoon tablespoons tablespoonful tbsp mg mcg lozenge lozenges packet contents scoop " +
    "film strip thin layer small amount " +
    "by mouth orally oral po under the tongue into in to on both left right each eye eyes ear ears nostril " +
    "nostrils nose skin scalp face affected area areas topically nasal " +
    "with without food water milk juice a an full glass of and whole empty stomach one two three four half"
  ).split(" "),
);
const NUMBER = /^\d+(?:[./]\d+)?$/;
const FOR_WHAT = /\bfor(?: [a-z]+){1,4}$/;
/** Words after "for" that say when, how long or on what condition, not what for: "for nausea after chemo", "for ten". */
const FOR_LIMIT =
  /\bfor\b.*\b(?:before|after|during|until|till|hold|held|stop|stopped|not|no|now|fortnight|under|below|above|over|up|least|next|first|short|course|total|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fourteen|twenty|thirty)\b/;
/** What comes and goes: every so many hours "for pain" is when it is there, never six fixed doses round the clock. */
const FOR_SYMPTOM =
  /\bfor\b.*\b(?:pain|pains|ache|aches|headaches?|migraines?|nausea|vomiting|cough\w*|fever|itch\w*|wheez\w*|breath|spasms?|cramps?|cramping|anxiety|agitation|congestion|diarrhea|heartburn|indigestion|dizziness|breakthrough|severe|discomfort|symptoms?|relief)\b/;
/** Words that limit a schedule, or count: a word as near to one of these is never taken for a plain one. */
const LIMITS =
  "not until before after above below over unless while awake asleep sleep needed night nights month months week weeks other every hours times twice thrice daily weekly then three eight seven eleven twelve".split(
    " ",
  );
/**
 * A long word read a letter off, or cut a letter short by the edge of view ("TABLE"), is the one plain word
 * that near: for the proposal only, the directions stay as read.
 */
const isNearlyPlain = (word: string) =>
  word.length >= 5 &&
  !/\d/.test(word) &&
  !LIMITS.some((limit) => lettersApart(word, limit, 1) <= 1) &&
  [...PLAIN].filter((plain) => plain.length >= 5 && lettersApart(word, plain, 1) <= 1).length === 1;
/** Whether words are left that say more than the plain ones. A word that limits (`OTHER_TIME`) is never taken for one. */
const saysMore = (rest: string) =>
  OTHER_TIME.test(rest) ||
  FOR_LIMIT.test(rest) ||
  (
    rest
      .trim()
      .replace(FOR_WHAT, "")
      .match(/[a-z0-9]+(?:[./][0-9]+)?/g) ?? []
  ).some((word) => !PLAIN.has(word) && !NUMBER.test(word) && !isNearlyPlain(word));

const DAY_MINUTES = 24 * 60;
const minutesOf = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
/** How far two clock times are from each other, over midnight too. */
const apart = (a: string, b: string) => {
  const between = Math.abs(minutesOf(a) - minutesOf(b));
  return Math.min(between, DAY_MINUTES - between);
};
/** A med time this near a usual time may be the group's own for it; one named for it, twice as far. */
const NEAR_MINUTES = 120;
/** A group's evening is often its supper, well before the usual time. */
const EVENING_FROM = "17:00";
/** Two doses of one medicine nearer than this are no even spread over a day. */
const LEAST_APART = 180;

/** What a med time's own name says of its time of day, in the app's languages (its own Spanish evening is "Noche"). */
const NAMED: readonly (readonly [RegExp, string])[] = [
  [/\b(?:bed ?time|bed|acostarse|dormir)\b/, BEDTIME],
  [/\b(?:evening|supper|dinner|cena|noche)\b/, EVENING],
  [/\b(?:noon|midday|afternoon|lunch|mediodia|almuerzo)\b/, AFTERNOON],
  [/\b(?:morning|breakfast|manana|desayuno)\b/, MORNING],
];
/**
 * The one usual time a med time stands for: by its name where that is near enough, else the usual time nearest to it
 * (the later of two as near). Never two: the group's Evening is no Bedtime, however near the usual hours lie.
 */
const usualOf = ({ name, time }: SchedulePass) => {
  const said = foldSearchText(name ?? "");
  const named = NAMED.find(([word]) => word.test(said))?.[1];
  if (named && apart(named, time) <= 2 * NEAR_MINUTES) return named;
  if (time >= EVENING_FROM && time < EVENING) return EVENING;
  const [nearest] = [BEDTIME, EVENING, AFTERNOON, MORNING].sort((a, b) => apart(a, time) - apart(b, time));
  return nearest && apart(nearest, time) <= NEAR_MINUTES ? nearest : null;
};
/** When a meal is eaten, for the nearest of a group's med times to it: supper is before the usual evening time. */
const MEAL_TIMES: Record<string, string> = { [AFTERNOON]: "12:00", [EVENING]: "18:00" };
const AT_MEALS = /\bwith (?:meals|supper|dinner|breakfast and)\b/;

/**
 * The group's med times for these usual times, or the usual time itself where it has none for it. None (the person
 * is asked) where that would guess: a med time named for another part of the day stands right there, supper has no
 * evening med time to go to, or two doses would come close together.
 */
const slotsFor = (
  text: string,
  times: readonly string[],
  passes: readonly SchedulePass[],
): MedicationSchedule | null => {
  const own = passes.filter((pass) => !pass.deletedAt && !pass.timing);
  const atMeals = AT_MEALS.test(text);
  const chosen = times.map((time) => {
    const wanted = (atMeals && MEAL_TIMES[time]) || time;
    // As near on both sides: the later one, so bedtime isn't given early.
    const [pass] = own
      .filter((one) => usualOf(one) === time)
      .sort((a, b) => apart(a.time, wanted) - apart(b.time, wanted) || minutesOf(b.time) - minutesOf(a.time));
    if (pass) return { slot: { passId: pass.id }, time: pass.time };
    const guesses =
      own.some((one) => apart(one.time, time) < 30) || (atMeals && time === EVENING && own.length > 0);
    return guesses ? null : { slot: { time }, time };
  });
  const slots = chosen.flatMap((one) => (one ? [one] : []));
  if (slots.length < times.length) return null;
  if (slots.some((one, i) => slots.slice(i + 1).some((other) => apart(one.time, other.time) < LEAST_APART)))
    return null;
  return { type: "scheduled", slots: slots.map(({ slot }) => slot) };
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
  // "1-3 times daily", "2 to 3 times a day": how often is the person's to choose, and no time is proposed.
  if (
    /(?:\d|\b(?:one|two|three|una|dos|tres))\s*(?:[-–—]|to|or|a|o)\s*(?:\d+|two|three|four|dos|tres|cuatro)\s*(?:times|x\b|veces)/i.test(
      directions,
    )
  )
    return null;
  const text = directions
    .toLowerCase()
    // "every 8 (eight) hours", "2 (two) times a day": only a number said again, never another word ("(PRN)").
    .replace(SAID_AGAIN, " ")
    // One word on many labels, and a phrase that limits nothing.
    .replace(/\bevery(day|night|morning|evening)\b/g, "every $1")
    .replace(/\bwith or without (?:food|meals)\b/g, " ")
    // How a tablet is handled limits no time: "do not crush or chew", "never crush", "no triturar".
    .replace(CAUTION_SAID, " ")
    .replace(/[.;:]+(?=\s|$)/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const without = (pattern: RegExp, from = text) => from.replace(pattern, " ");

  const needed = AS_NEEDED.test(text);
  const every = EVERY.exec(text);
  if (every) {
    const hours = NUMBERS[every[1]!] ?? Number(every[1]);
    if (hours < 1 || hours > 24 || saysMore(without(AS_NEEDED, without(EVERY)))) return null;
    if (!needed && FOR_SYMPTOM.test(text)) return null;
    return needed
      ? { type: "asNeeded", minMinutes: hours * 60 }
      : { type: "interval", everyMinutes: hours * 60, from: "due", startsAt: now.toISOString() };
  }
  if (needed) return saysMore(without(AS_NEEDED)) ? null : { type: "asNeeded" };

  const rule = RULES.find(({ say }) => say.test(text));
  if (rule) return saysMore(without(rule.say)) ? null : slotsFor(text, rule.times, passes);
  const rest = without(DAILY);
  if (DAILY.test(text) && ONE_A_DAY.test(rest) && !SEVERAL.test(rest) && !saysMore(rest))
    return slotsFor(text, [MORNING], passes);
  return null;
}
