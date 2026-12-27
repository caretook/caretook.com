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
/** Whether the words of directions (folded, no marks) are all plain ones: they say nothing of when, how long or whether. */
export const isPlainSaid = (words: readonly string[]) =>
  words.every((word) => PLAIN.has(word) || NUMBER.test(word));
const FOR_WHAT = /\bfor((?: [a-z]+){1,6})$/;
/**
 * What a medicine is for, in the words known to say nothing else: any other word after "for" may be a limit ("for
 * nausea after chemo", "for ten", "for blood pressure greater than"), and then no schedule is proposed. These last
 * the day through, so every so many hours for one is by the clock.
 */
const LASTING: ReadonlySet<string> = new Set(
  (
    "infection infections bacterial viral fungal urinary tract bladder overactive kidney lung sinus eye ear skin " +
    "blood pressure hypertension cholesterol lipids diabetes heart failure disease rhythm atrial fibrillation afib " +
    "thyroid hypothyroidism seizure seizures epilepsy depression memory parkinsons parkinson dementia alzheimers " +
    "glaucoma prostate osteoporosis bone bones arthritis gout anemia copd stroke clots clot prevention protection " +
    "transplant rejection hiv tb edema fluid retention high chronic your the and or of"
  ).split(" "),
);
/** What comes and goes: once or twice a day for one is as said, but every so many hours may be only while it is there. */
const COMES_AND_GOES: ReadonlySet<string> = new Set(
  (
    "pain pains ache aches headache headaches migraine migraines nausea vomiting cough fever itch itching wheezing " +
    "shortness breath spasm spasms cramps cramping anxiety agitation congestion diarrhea constipation heartburn " +
    "indigestion reflux acid dizziness swelling allergy allergies asthma rash inflammation nerve muscle joint back " +
    "chest stomach throat sore severe moderate mild breakthrough mood gerd insomnia restless legs low sugar glucose"
  ).split(" "),
);
/** Pain that breaks through is treated as it comes: never by the clock. */
const BREAKTHROUGH = "breakthrough";
/** A reason that ends so was cut short: a limit may have followed. */
const CUT_SHORT = /^(?:the|and|or|of|your)$/;
const INFECTION = /^infections?$/;
/** Where it hurts, and where an infection is: "for chest infection" lasts, "for chest tightness" doesn't. */
const BODY_PART = /^(?:chest|throat|stomach|joint|muscle|back)$/;
/** The words after "for" at the end, if any. */
const reasonIn = (rest: string) => FOR_WHAT.exec(rest.trim())?.[1]?.trim().split(" ") ?? [];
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
  reasonIn(rest).some((word) => !LASTING.has(word) && !COMES_AND_GOES.has(word)) ||
  CUT_SHORT.test(reasonIn(rest).at(-1) ?? "") ||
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
/** A med time this near a usual time may be the group's own for it. */
const NEAR_MINUTES = 120;
/** One named for it, farther: people sup and go to bed at their own hours. Farther still, name and hour disagree. */
const NAMED_MINUTES = 180;
const BED_MINUTES = 240;
/** A group's evening is often its supper, well before the usual time. */
const EVENING_FROM = "17:00";
const NIGHT_UNTIL = "05:00";
/** A clock time proposed beside a med time this near would be one round twice. */
const ROUND_MINUTES = 60;
/** The least between two doses a day, between three or more, and the longest a day of three may leave without one. */
const TWO_APART = 8 * 60;
const MORE_APART = 3 * 60;
const MEALS_APART = 2 * 60;
const LONGEST = 15.5 * 60;

/** What a med time's own name says of its time of day, in the app's languages (its own Spanish evening is "Noche"). */
const NAMED: readonly (readonly [RegExp, string])[] = [
  [/(?<!out of )\b(?:bed ?time|bed|nights?|night ?time|hs|sleep|acostarse|dormir)\b/, BEDTIME],
  [/\b(?:evening|(?:supper|dinner)(?: ?time)?|cena|noche)\b/, EVENING],
  [/\b(?:noon|midday|afternoon|lunch(?: ?time)?|mediodia|almuerzo|tarde)\b/, AFTERNOON],
  [/^am\b|\b(?:morning|breakfast|manana|desayuno)\b/, MORNING],
];
const nameOf = ({ name }: SchedulePass) => foldSearchText(name ?? "");
const namedTime = (pass: SchedulePass) =>
  NAMED.find(([word]) => word.test(nameOf(pass)))?.[1] ??
  // "PM" is the evening's only by its hour: 14:00 is PM too.
  (/^pm\b/.test(nameOf(pass)) && pass.time >= EVENING_FROM ? EVENING : undefined);
/**
 * The one usual time a med time stands for: by its name, where its hour doesn't disagree; with no such name, the
 * usual time nearest to it. Never two: the group's Evening is no Bedtime, however near the usual hours lie.
 */
const usualOf = (pass: SchedulePass) => {
  const named = namedTime(pass);
  if (named)
    return apart(named, pass.time) <= (named === BEDTIME ? BED_MINUTES : NAMED_MINUTES) ? named : null;
  if (pass.time >= EVENING_FROM && pass.time < EVENING) return EVENING;
  const [nearest] = [BEDTIME, EVENING, AFTERNOON, MORNING].sort(
    (a, b) => apart(a, pass.time) - apart(b, pass.time),
  );
  return nearest && apart(nearest, pass.time) <= NEAR_MINUTES ? nearest : null;
};
/** When a meal is eaten, for the nearest of a group's med times to it: supper is before the usual evening time. */
const MEAL_TIMES: Record<string, string> = { [AFTERNOON]: "12:00", [EVENING]: "18:00" };
const AT_MEALS = /\bwith (?:meals|supper|dinner|breakfast)\b/;
/** A med time that is the meal itself, not before or after it. */
const MEAL_NAMED: Record<string, RegExp> = {
  [MORNING]: /^(?!.*\b(?:before|after|antes|despues)\b).*\b(?:breakfast|desayuno)\b/,
  [AFTERNOON]: /^(?!.*\b(?:before|after|antes|despues)\b).*\b(?:lunch(?: ?time)?|almuerzo)\b/,
  [EVENING]: /^(?!.*\b(?:before|after|antes|despues)\b).*\b(?:(?:supper|dinner)(?: ?time)?|cena)\b/,
};
/** A med time before or after a meal. */
const BESIDE_MEAL = /\b(?:before|after|antes|despues)\b/;
const BEFORE_MEAL = /\b(?:before|antes)\b/;
const WITH_FOOD = /\bwith food\b/;
/** Supper is hardly this late, whatever an evening med time's hour. */
const SUPPER_UNTIL = "21:30";
const NIGHT_SAID = /\b(?:at night|(?:every|each) night|nightly|and night)\b/;
const BED_SAID = /\bbedtime\b/;

/** A schedule directions propose. `near`: as near as it can be told, for the person to check. */
export type ProposedSchedule = { schedule: MedicationSchedule; near?: true };

/** A med time of the evening or the night, by its hour or its name: where it isn't the one said, the person is asked. */
const isLate = (pass: SchedulePass) =>
  pass.time >= EVENING_FROM ||
  pass.time < NIGHT_UNTIL ||
  [EVENING, BEDTIME].some((time) => time === namedTime(pass));

/** A med time that may be the one said, where none surely is. */
type Near = { pass: SchedulePass; sure?: boolean };
/**
 * Bedtime where none stands at a usual hour: the group's own by its name, to be checked (someone who works nights
 * sleeps by day, so for "at night" only one at night), else the last med time of the evening, surely where that is
 * late enough.
 */
const nearBedtime = (own: readonly SchedulePass[], night: boolean): Near | undefined => {
  const beds = own
    .filter((one) => namedTime(one) === BEDTIME)
    .sort((a, b) => apart(a.time, BEDTIME) - apart(b.time, BEDTIME));
  if (beds.length) {
    const bed = beds.find(({ time }) => !night || time >= EVENING_FROM || time < NIGHT_UNTIL);
    return bed && { pass: bed };
  }
  const [pass] = own
    .filter(
      (one) => one.time >= EVENING_FROM && ![MORNING, AFTERNOON].some((time) => time === namedTime(one)),
    )
    .sort((a, b) => minutesOf(b.time) - minutesOf(a.time));
  // A supper's is another round, however late.
  return pass && { pass, sure: pass.time >= EVENING && !MEAL_NAMED[EVENING]!.test(nameOf(pass)) };
};
/**
 * Any other time of day: the med time named for it at an hour somewhat off, then, for the evening, the one at
 * supper's hour under another name, or bedtime's. A meal is never bedtime's.
 */
const nearTime = (own: readonly SchedulePass[], said: string, atMeals: boolean): Near | undefined => {
  const nearest = (among: readonly SchedulePass[]) =>
    [...among].sort((a, b) => apart(a.time, said) - apart(b.time, said))[0];
  const pass =
    nearest(own.filter((one) => namedTime(one) === said && apart(one.time, said) < BED_MINUTES)) ??
    (said === EVENING
      ? nearest(
          own.filter((one) =>
            atMeals
              ? usualOf(one) === EVENING
              : usualOf(one) === BEDTIME && apart(one.time, said) <= NAMED_MINUTES,
          ),
        )
      : undefined);
  return pass && { pass };
};

/**
 * The group's med times for these usual times. Where none is surely the one said, a near one is
 * proposed to be checked (`near`). With none near, the usual time itself is proposed, but the person is asked where
 * the group has an evening's or a night's med time that doesn't fit an evening or bedtime word, or, for a morning
 * or an afternoon, one right beside it or one of that name at another part of the day.
 */
const slotsFor = (
  text: string,
  times: readonly string[],
  passes: readonly SchedulePass[],
): ProposedSchedule | null => {
  const own = passes.filter((pass) => !pass.deletedAt && !pass.timing);
  const atMeals = AT_MEALS.test(text);
  const forFood = atMeals || WITH_FOOD.test(text);
  const passFor = (time: string) => {
    const wanted = (atMeals && MEAL_TIMES[time]) || time;
    // For food, the meal's own med time first. Then those named for the part of the day, the evening's own before
    // supper's and those beside it where no meal is said. Then any other.
    const rank = (pass: SchedulePass) => {
      const isMeal = !!MEAL_NAMED[time]?.test(nameOf(pass));
      if (isMeal && forFood) return 0;
      if (!isMeal && !namedTime(pass)) return 3;
      return time === EVENING && !forFood && (isMeal || BESIDE_MEAL.test(nameOf(pass))) ? 2 : 1;
    };
    // As near on both sides: the later one, so bedtime isn't given early.
    const [pass] = own
      .filter((one) => usualOf(one) === time)
      .sort(
        (a, b) =>
          rank(a) - rank(b) ||
          apart(a.time, wanted) - apart(b.time, wanted) ||
          minutesOf(b.time) - minutesOf(a.time),
      );
    // A med time at supper's hour with another name ("After work") may be no supper.
    const unsure = pass && atMeals && time === EVENING && !MEAL_NAMED[EVENING]!.test(nameOf(pass));
    return unsure && ((pass.name && rank(pass) === 3) || pass.time > SUPPER_UNTIL) ? undefined : pass;
  };
  const chosen = times.map((said) => {
    // "At night" is the group's Night or Bedtime, else its evening where that is late enough.
    const night = NIGHT_SAID.test(text) && !BED_SAID.test(text) && said === times.at(-1);
    const pass = passFor(night ? BEDTIME : said);
    // Food with the group's time before a meal, and no other: asked about.
    if (pass) {
      const beforeFood = forFood && BEFORE_MEAL.test(nameOf(pass));
      return { slot: { passId: pass.id }, time: pass.time, near: beforeFood };
    }
    const near = night || said === BEDTIME ? nearBedtime(own, night) : nearTime(own, said, atMeals);
    if (near) return { slot: { passId: near.pass.id }, time: near.pass.time, near: !near.sure };
    const asks =
      said === EVENING || said === BEDTIME
        ? own.some(isLate)
        : own.some((one) => apart(one.time, said) < ROUND_MINUTES || namedTime(one) === said);
    return asks ? null : { slot: { time: said }, time: said };
  });
  const slots = chosen.flatMap((one) => (one ? [one] : []));
  if (slots.length < times.length) return null;
  const closest = Math.min(
    ...slots.flatMap((one, i) => slots.slice(i + 1).map((other) => apart(one.time, other.time))),
  );
  if (closest < (slots.length === 2 ? TWO_APART : atMeals ? ROUND_MINUTES : MORE_APART)) return null;
  const minutes = slots.map((one) => minutesOf(one.time)).sort((a, b) => a - b);
  const waits = minutes.map((at, i) => (minutes[i + 1] ?? minutes[0]! + DAY_MINUTES) - at);
  if (slots.length > 2 && !atMeals && waits.some((wait) => wait > LONGEST)) return null;
  return {
    schedule: { type: "scheduled", slots: slots.map(({ slot }) => slot) },
    // Two meals this close together may not be the two the label means.
    ...((slots.some((one) => one.near) || closest <= MEALS_APART) && { near: true }),
  };
};

/**
 * The schedule plain English directions say: once, twice or three times a day,
 * at bedtime, every so many hours, or as needed; and whether it is only near
 * what they say. Anything more said about how often or for how long gives null,
 * never a guess. `now`: when an every-few-hours schedule starts, as the form's
 * own does.
 */
export function proposedSchedule(
  directions: string,
  passes: readonly SchedulePass[],
  now: Date,
): ProposedSchedule | null {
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
    const reason = reasonIn(without(EVERY));
    if (needed) return { schedule: { type: "asNeeded", minMinutes: hours * 60 } };
    if (reason.includes(BREAKTHROUGH)) return null;
    // "Every 4 hours for pain" may mean only while there is some: by the clock, to be checked.
    const infected = reason.some((word) => INFECTION.test(word));
    const near = reason.some((word) => !LASTING.has(word) && !(infected && BODY_PART.test(word)));
    return {
      schedule: { type: "interval", everyMinutes: hours * 60, from: "due", startsAt: now.toISOString() },
      ...(near && { near }),
    };
  }
  if (needed) return saysMore(without(AS_NEEDED)) ? null : { schedule: { type: "asNeeded" } };

  const rule = RULES.find(({ say }) => say.test(text));
  const rest = without(rule?.say ?? DAILY);
  if (saysMore(rest)) return null;
  if (!rule && !(DAILY.test(text) && ONE_A_DAY.test(rest) && !SEVERAL.test(rest))) return null;
  const proposed = slotsFor(text, rule?.times ?? [MORNING], passes);
  return proposed && reasonIn(rest).includes(BREAKTHROUGH) ? { ...proposed, near: true } : proposed;
}
