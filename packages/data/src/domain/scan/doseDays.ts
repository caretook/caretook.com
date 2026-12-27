import { foldSearchText } from "../search/search";

// Days of the week and doses of the day, as directions say them. Both are sure only when proved: the days are as
// many as the words say, and each dose has a time of its own. Anything else may be a slip or a change: it asks.

export const WEEKDAY_WORDS =
  "monday tuesday wednesday thursday friday saturday sunday lunes martes miercoles jueves viernes sabado domingo".split(
    " ",
  );
export const WEEKDAYS_SHORT = "mon tue tues wed weds thu thur thurs fri sat sun".split(" ");
const ORDER = "mon tue wed thu fri sat sun lun mar mie jue vie sab dom".split(" ");
const dayOf = (word: string) => ORDER.indexOf(word.slice(0, 3)) % 7;

const alone = (source: string) => `(?<![\\p{L}\\d])(?:${source})(?![\\p{L}\\d])`;
/** Every day, on folded text: "daily", "at bedtime every night", "3 times a day". */
export const BY_DAY =
  "daily|every ?day|each day|nightly|(?:every|each) (?:morning|afternoon|evening|night)|a day|per day|qd|bid|tid|qid|qhs|qam|qpm|diari\\p{L}*|(?:al|por|cada) dia|cada (?:manana|noche)";
/** By the week, with no day named. */
export const BY_WEEK = "weekly|(?:a|per|every|each) week|semanal\\p{L}*|a la semana|por semana|cada semana";
/** By more than a week, or by days that move through it: no list of weekdays goes with these. */
export const BY_OTHER =
  "monthly|(?:a|per|every|each) month|every (?:other|second|third|\\d+) days?|alternate days|(?:every|cada) (?:48|72) ?(?:h|hrs?|hours|horas)|cada (?:dos|tres|tercer|\\d+) dias?|mensual\\p{L}*|(?:al|cada) mes";
const DAILY = new RegExp(alone(BY_DAY), "u");
const OTHERWISE = new RegExp(alone(BY_OTHER), "u");
const COUNTED: Readonly<Record<string, number>> = {
  ...{ once: 1, twice: 2, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6 },
  ...{ una: 1, un: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6 },
};
const WEEKLY = new RegExp(
  `(?<![\\p{L}\\d])(?:(${Object.keys(COUNTED).join("|")}|\\d)(?: ?(?:x|times|days?|vez|veces|dias?))? ?)?(?:${BY_WEEK})(?![\\p{L}\\d])`,
  "u",
);
const DAY = `(?:${WEEKDAY_WORDS.join("|")})s?|${WEEKDAYS_SHORT.join("|")}`;
const DAYS = new RegExp(alone(DAY), "gu");
/** From one day to another: "Monday through Friday", "lunes a viernes". A dash may also be a list of two. */
const STRETCH = new RegExp(
  `${alone(DAY)}\\s*(?:(-|–|—)|(?:to|through|thru|a|al)(?!\\p{L}))\\s*${alone(DAY)}`,
  "u",
);
const EXCEPT = /(?<!\p{L})(?:except|excepto|salvo)(?!\p{L})/u;

/**
 * Whether directions name days of the week that aren't proved to be what the words beside them say: "weekly Monday
 * and Thursday", "daily on Monday", "3 times weekly" with two days, "Tuesday-Thursday" (two days, or three?).
 */
export function fightsWeekdays(directions: string): boolean {
  const said = foldSearchText(directions);
  const named = said.match(DAYS) ?? [];
  const days = new Set(named.map(dayOf));
  // "Avoid the sun" and "after she sat up" name no day.
  if (!days.size || (named.length === 1 && /^(?:sun|sat)$/.test(named[0]))) return false;
  if (OTHERWISE.test(said)) return true;
  const daily = DAILY.test(said);
  const week = WEEKLY.exec(said);
  const count = week && (week[1] === undefined ? 1 : (COUNTED[week[1]] ?? Number(week[1])));
  if (EXCEPT.test(said)) return !daily || count !== null;
  const stretch = STRETCH.exec(said);
  if (!stretch) return daily || (count !== null && days.size !== count);
  // A stretch and a day more ("Monday-Friday and Sunday", "Monday-Wednesday-Friday") is a list.
  if (named.length !== 2) return stretch[1] === undefined || daily || days.size !== count;
  const [from, to] = named.map(dayOf);
  const long = ((to! - from! + 7) % 7) + 1;
  if (count !== null) return long !== count;
  // With no count, a dash is a stretch only as the working week, or most of it, is written.
  return stretch[1] !== undefined && !(from === 0 && long >= 5);
}

const COUNT = "\\d+(?:[.,]\\d+)?(?: \\d\\/\\d)?|\\d\\/\\d";
const FORMS =
  "tab(?:let)?s?|cap(?:sule|let)?s?|pills?|softgels?|gumm(?:y|ies)|puffs?|inhalations?|sprays?|drops?|gtts?|patch(?:es)?|units?|iu|u|" +
  "mls?|cc|oz|ounces?|mcg|ug|mg|g|gm|grams?|meq|teaspoon(?:ful)?s?|tsp|tablespoon(?:ful)?s?|tbsp|lozenges?|packets?|scoops?|vials?|" +
  "suppositor(?:y|ies)|doses?|injections?|tabletas?|capsulas?|pastillas?|comprimidos?|gotas?|inhalacion(?:es)?|parches?|" +
  "unidad(?:es)?|cucharad(?:it)?as?|sobres?|supositorios?|ampollas?|dosis";
const NUMBER_WORDS =
  /(?<![\p{L}\d])(one|two|three|four|five|six|una?|dos|tres|cuatro|cinco|seis)(?![\p{L}\d])/gu;
const AMOUNTS = new RegExp(`(?<![\\d.,/:#$-])(?:${COUNT})(?![\\d/:])`, "gu");
/** Numbers that are no dose: how often, how long, a limit, a clock, a day, a pain's score, what it is mixed in. */
const NO_DOSE = [
  "(?<!\\p{L})(?:max(?:imum)?|maximo|up to|hasta|(?:no |not )?(?:more|less|greater) than|not (?:to )?exceed|mas de|menos de|over|above|below|under)(?: of| de)? #(?: ?(?:F))?",
  "# ?(?:oz|ounces?|mls?|cc|cups?|glass(?:es)?|vasos?) (?:(?:of|de) )?(?:water|juice|milk|agua|jugo|leche)",
  // "Mixed in 4 ounces of liquid"; "5 mL of liquid", or in mL, may be the medicine.
  "(?<!\\p{L})(?:in|en) # ?(?:oz|ounces?|cups?|glass(?:es)?|vasos?) (?:(?:of|de) )?(?:liquid|fluid|liquido)",
  "(?<!\\p{L})(?:q|x) ?#(?: ?(?:h|hrs?|hours?|d|days?|weeks?))?(?!\\p{L})",
  "# ?-?(?:times?|x|vez|veces|h|hrs?|hours?|min|mins|minutes?|seconds?|d|days?|wks?|weeks?|months?|nights?|horas?|minutos?|segundos?|dias?|semanas?|mes|meses|noches|am|pm|a\\.m|p\\.m|noon|midnight)(?!\\p{L})",
  "(?<!\\p{L})(?:days?|dias?|type|tipo|stage|etapa|at|a las?|score|level|pain|dolor|refills?|qty|quantity) (?:of )?-? ?#",
  "\\d{1,2}:\\d\\d(?: ?[ap]\\.?m\\.?)?",
  "\\d+ ?\\/ ?(?:day|dia)(?!\\p{L})",
].map((one) => new RegExp(one.replaceAll("#", `(?:${COUNT})`).replaceAll("(?:F)", `(?:${FORMS})`), "gu"));
/** An amount said again in brackets: "1 tablet (20 mg)", "0.5 mL (10 mg total)", "pain (4-6)". */
const SAID_AGAIN = /\([^()]*\)/gu;
/** From less to more is one amount: "1-2 puffs", "0.25 mL to 0.5 mL", "1 or 2 tablets"; not "5 mL or 10 mL". */
const RANGE = new RegExp(
  `(?<![\\d.,/])(${COUNT})(?:(?: ?(?:${FORMS}))? ?(?:-|–|—|to|a)| (?:or|o)) ?(${COUNT})(?![\\d/:])`,
  "gu",
);
const valueOf = (count: string) =>
  count
    .replace(",", ".")
    .split(" ")
    .reduce((sum, part) => {
      const [over, under] = part.split("/");
      return sum + Number(over) / Number(under ?? 1);
    }, 0);
const TIMES: readonly RegExp[] = [
  /morning|breakfast|manana|desayuno|(?<![\p{L}])q?am(?!\p{L})/u,
  /(?<!after)noon(?!\p{L})|midday|lunch|mediodia|almuerzo/u,
  /afternoon|tarde/u,
  /evening|dinner|supper|cena/u,
  /night|bedtime|noche|acostarse|dormir|(?<![\p{L}])q?hs(?!\p{L})/u,
];

/**
 * Whether directions say more than one dose and don't prove whose time each is: "10 units at bedtime, 14 units at
 * bedtime". One dose is sure. More are only where each part has one amount and one time, later than the last.
 */
export function fightsDoses(directions: string): boolean {
  const said = NO_DOSE.reduce(
    (text, one) => text.replace(one, " "),
    foldSearchText(directions.replace(/(\d)\s*([½¼¾⅓⅔])/gu, "$1 $2").replace(SAID_AGAIN, " "))
      .replace(/\s+/g, " ")
      .replace(/⁄/g, "/")
      .replace(/(?<!\p{L})(?:one[ -])?half(?: of)?(?: an?)?(?!\p{L})/gu, "1/2")
      .replace(/(?<!\p{L})(?:media|medio)(?!\p{L})/gu, "1/2")
      .replace(NUMBER_WORDS, (word) => String(COUNTED[word]))
      .replace(/(\d) (?:and|y) (?:an? )?(?=\d\/\d)/g, "$1 ")
      .replace(RANGE, (whole, from: string, to: string) => (valueOf(from) < valueOf(to) ? to : whole)),
  );
  const amountsIn = (text: string) => (text.match(AMOUNTS) ?? []).length;
  if (amountsIn(said) < 2) return false;
  const parts = said.split(
    /\s*(?:[,;]\s*(?:(?:and|then|y|luego)\s+)?|\s(?:and|then|y|luego)\s+)(?=(?:(?:take|give|inject|inhale|use|tome|tomar|use)\s+)?\d)/u,
  );
  let last = -1;
  return !parts.every((part) => {
    const times = TIMES.flatMap((time, i) => (time.test(part) ? [i] : []));
    const isLater = times.length === 1 && times[0]! > last;
    last = times[0] ?? last;
    return isLater && amountsIn(part) === 1;
  });
}
