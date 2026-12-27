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
export const BY_WEEK =
  "weekly|(?:a|per|every|each) week|semanal\\p{L}*|a la semana|por semana|cada semana|every 7 days|cada 7 dias";
/** By more than a week, or by days that move through it: no list of weekdays goes with these. */
export const BY_OTHER =
  "monthly|(?:a|per|every|each) month|every (?:other|second|third|(?!7 )\\d+) days?|alternate days|(?:every|cada) (?:48|72) ?(?:h|hrs?|hours|horas)|cada (?:dos|tres|tercer|(?!7 )\\d+) dias?|mensual\\p{L}*|(?:al|cada) mes";
const EVERY_24 = "(?:every|cada|q) ?24 ?(?:h|hrs?|hours|horas)";
const DAILY = new RegExp(
  alone(`${BY_DAY}|${EVERY_24}|all (?:days|week)|whole week|both days|todos los dias|toda la semana`),
  "u",
);
const OTHERWISE = new RegExp(alone(BY_OTHER), "u");
const COUNTED: Readonly<Record<string, number>> = {
  ...{ once: 1, twice: 2, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6 },
  ...{ seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12 },
  ...{ una: 1, un: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6 },
  ...{ siete: 7, ocho: 8, nueve: 9, diez: 10, doce: 12 },
};
const HOW_MANY = `(?:(${Object.keys(COUNTED).join("|")}|\\d+)(?: ?(?:x|times?|days?|vez|veces|dias?))? ?)?`;
/** Every few weeks is once in each: one day goes with it. */
const WEEKLY = new RegExp(
  `(?<![\\p{L}\\d])${HOW_MANY}(?:${BY_WEEK}|(?:every|cada) (?:other|\\d+) (?:weeks?|semanas))(?![\\p{L}\\d])`,
  "u",
);
const AGAIN = new RegExp(
  `(?<=(?:\\d|(?<!\\p{L})(?:${Object.keys(COUNTED).join("|")}))) ?\\((?:\\d+|${Object.keys(COUNTED).join("|")})\\)`,
  "gu",
);
const DAY = `(?:${WEEKDAY_WORDS.join("|")})s?|${WEEKDAYS_SHORT.join("|")}`;
const DAYS = new RegExp(alone(DAY), "gu");
/** From one day to another: "Monday through Friday", "lunes a viernes". A dash may also be a list of two. */
const STRETCH = new RegExp(
  `${alone(DAY)}\\s*(?:(-|–|—)|(?:to|through|thru|a|al)(?!\\p{L}))\\s*${alone(DAY)}`,
  "u",
);
/** What the words beside a list of days say of how often, once the week's own count and "daily" are taken out. */
const DAILY_COUNTED = new RegExp(`(?<![\\p{L}\\d])${HOW_MANY}(?:${BY_DAY}|${EVERY_24})(?![\\p{L}\\d])`, "gu");
/** "Once every Sunday", "1 time on Mondays". Any more times ("2 times on Monday, Wednesday and Friday") asks. */
const ON_DAY = `(?:(?:every|each|other|on|cada|el|los) )*(?:${DAY})(?!\\p{L})`;
/** "In each eye", "with each meal": where it goes, or what with. */
const EACH_OF = "(?:meals?|comidas?|dose|eyes?|nostrils?|ears?|sides?|ojos?|oidos?|fosas?)";
/** A course of weeks or months is how long, and no count of a week's days. */
const LONG_COURSE =
  /(?<!\p{L})(?:for|por|durante) (?:up to |hasta )?(?:\d+|the next \d+) ?(?:weeks?|months?|semanas?|mes(?:es)?)(?!\p{L})/gu;
/** Words of weeks, months, a limit or an order left beside the days: "weekends Tuesday", "Monday, first week of the month". */
const OTHER_TIME =
  /(?<!\p{L})(?:day|dia|both|ambos|[ap]\.?c|weeks?|wks|weekends?|weekdays?|semanas?|months?|mes(?:es)?|years?|anos?|(?:a|per|al|por) (?:day|night|morning|evening|dia|noche)|max(?:imum)?|maximo|up to|hasta|at (?:most|least)|(?:more|less|fewer) than|mas de|menos de|repeat|repetir|first|second|third|fourth|fifth|last|1st|2nd|3rd|4th|5th|altern\p{L}+|none|then|luego|despues|unless|a menos que|skip|omit[ae]?r?|other than|apart from|but|segund[oa]s?|tercer[oa]?s?|cuart[oa]s?|primer[oa]?s?|ultim[oa]s?|couple|few|several|some|most|algun[oa]s?|vari[oa]s)(?!\p{L})/u;
/** A word that turns the days away or ends at one: "not on Monday", "skip Sundays", "until Monday". "Do not crush" does not. */
const NOT_ON = new RegExp(
  `(?<!\\p{L})(?:not|no|never|without|skip|omit|avoid|hold|off|stop|until|till|before|after|start\\p{L}*|begin\\p{L}*|sin|nunca|menos|hasta|desde|antes de|despues de|empe[zc]\\p{L}*|omit[ae]r?)[ ,:;]+(?:(?:on|every|each|any|el|los|cada|taken?|tomar) )*${alone(DAY)}`,
  "u",
);
/** A start or an end, no list of days: "from Monday", "through Friday" with no day before it. */
const TILL_DAY = new RegExp(`(?<!\\p{L})(?:from|through|thru|by) ${alone(DAY)}`, "u");
/** A course: "for 5 days". */
const COURSE =
  /(?<!\p{L})(?:for|por|durante) (?:up to |hasta )?(\d+) ?(?:days?|nights?|dias?|noches?)(?!\p{L})/gu;
const EXCEPT = /(?<!\p{L})(?:except|excepto|salvo)(?!\p{L})/u;

/**
 * Whether directions name days of the week that aren't proved to be what the words beside them say: "weekly Monday
 * and Thursday", "daily on Monday", "3 times weekly" with two days, "Tuesday-Thursday" (two days, or three?).
 */
export function fightsWeekdays(directions: string): boolean {
  // "Two (2) times a week": the count said again. "3x/week", "every seven days", "q7d", as they are said in full.
  const said = foldSearchText(directions)
    .replace(AGAIN, "")
    .replace(NUMBER_WORDS, (word) => String(COUNTED[word]))
    .replace(/[()]/g, " ")
    // "Each-day", "3-times"; "Monday-Friday" stays as it is.
    .replace(new RegExp(`(?<!${alone(DAY)})-(?=\\p{L})`, "gu"), " ")
    .replace(/\s+/g, " ")
    // "Monday/Wednesday/Friday" is a list.
    .replace(new RegExp(`(?<=${alone(DAY)}) ?/ ?(?=${alone(DAY)})`, "gu"), ", ")
    .replace(/ ?\/ ?(?=(?:day|d|week|wk|month|dia|semana|mes)(?!\p{L}))/gu, " a ")
    .replace(/(?<!\p{L})(?:wk|sem)(?!\p{L})/gu, "week")
    .replace(/(?<!\p{L})q ?(?=(?:week|month|day)(?!\p{L}))/gu, "every ")
    .replace(/(?<!\p{L})q ?(\d+) ?(?:d|days?)(?!\p{L})/gu, "every $1 days")
    .replace(/(?<!\p{L})(?:qod|eod)(?!\p{L})/gu, "every other day");
  const named = said.match(DAYS) ?? [];
  const days = new Set(named.map(dayOf));
  // "Avoid the sun" and "after she sat up" name no day.
  if (!days.size || (named.length === 1 && /^(?:sun|sat)$/.test(named[0]))) return false;
  if (OTHERWISE.test(said)) return true;
  // Two parts of the day are two doses, and beside named days any more than one a day asks ("twice daily", "BID").
  if (timesSaid(said) > 1) return true;
  const daily = DAILY.test(said);
  const week = WEEKLY.exec(said);
  const count = week && (week[1] === undefined ? 1 : (COUNTED[week[1]] ?? Number(week[1])));
  // A course is proved where it is as many days as are named ("for 3 days Monday, Wednesday and Friday"), or a
  // week and more, which is how long and no count of a week's days ("every Monday for up to 90 days").
  const stretch = STRETCH.exec(said);
  if (!stretch && TILL_DAY.test(said)) return true;
  const run = stretch && named.length === 2 ? ((dayOf(named[1]!) - dayOf(named[0]) + 7) % 7) + 1 : days.size;
  const rest = said
    .replace(COURSE, (course, long: string) => (Number(long) === run || Number(long) >= 7 ? " " : course))
    .replace(WEEKLY, " ")
    .replace(DAILY_COUNTED, (daily, times?: string) => (/^(?:once|1|una?)$/.test(times ?? "1") ? " " : daily))
    .replace(LONG_COURSE, " ");
  if (HOW_OFTEN.test(rest) || OTHER_TIME.test(rest) || NOT_ON.test(rest) || LOOSE_NUMBER.test(rest))
    return true;
  // "Every other Monday" is one day; "every other Monday, Wednesday and Friday" may be two of the three.
  if (days.size > 1 && /(?<!\p{L})(?:other|otr[oa]s?|or|o|u)(?!\p{L})/u.test(rest)) return true;
  // "6 days a week except Friday".
  if (EXCEPT.test(said)) return daily ? count !== null : count !== 7 - days.size;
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
/** Every form a dose comes in, on folded text: the one list, for this file and `doseWords.ts`. */
export const FORMS =
  "tab(?:let)?s?|cap(?:sule|let|ful)?s?|pills?|softgels?|gummy|gummies|gels?|puffs?|inhalations?|sprays?|squirts?|pumps?|drops?|gtts?|" +
  "patch(?:es)?|units?|iu|u|ml|mls|cc|oz|ounces?|cups?|mcg|ug|mg|g|gm|grams?|meq|teaspoon(?:ful)?s?|tsp|tablespoon(?:ful)?s?|tbsp|" +
  "lozenges?|syringes?|scoops?|packets?|sachets?|vials?|ampules?|pens?|applications?|applicator(?:ful)?s?|" +
  "suppository|suppositories|doses?|pieces?|inch(?:es)?|cm|strips?|sticks?|films?|rings?|injections?|nebs?|nebules?|glass(?:es)?|" +
  "tabletas?|capsulas?|pastillas?|comprimidos?|grageas?|gotas?|inhalacion(?:es)?|disparos?|parches?|unidad(?:es)?|" +
  "cucharad(?:it)?as?|sobres?|supositorios?|ampollas?|dosis|vasos?|aplicacion(?:es)?";
const NUMBER_WORDS = new RegExp(
  alone(
    Object.keys(COUNTED)
      .filter((word) => !/^(?:once|twice)$/.test(word))
      .join("|"),
  ),
  "gu",
);
/** What may stand between "a" and its form: "a new patch", "a full syringe". */
const SIZES = "full|whole|single|small|large|big|tall|level|new|oral|chewable|soft|second|extra|more";
/**
 * Any word of how many times or days that is left once what is proved is taken out: it asks, whatever it says ("2 times
 * on", "up to 3 times", "a couple of days"). No list of what is wrong is ever whole.
 */
const HOW_OFTEN = new RegExp(
  `(?<![\\p{L}\\d])(?:once(?! ${ON_DAY})|twice|thrice|1 ?(?:x|time|vez)(?! ${ON_DAY})|(?!1 ?\\p{L})\\d+ ?(?:x|time|vez)|times|veces|\\d+ ?(?:doses|dosis)|single(?! (?:${FORMS})(?!\\p{L}))|days|nights|dias|noches|bid|tid|qid|\\d+ ?(?:day|night|dia|noche)|each (?:day|night|morning|afternoon|evening|week|month|hour|\\d)\\p{L}*|(?:every|per|cada|q)(?! (?:(?:other )?(?:${DAY})|${EACH_OF})(?!\\p{L})))(?!\\p{L})|\\d(?:x|times|days|nights|veces|dias|noches)(?!\\p{L})|/ ?\\p{L}|(?<!\\p{L})q ?\\d`,
  "u",
);
/** A number that is no dose, no hour and no time to wait: "max 2", "2 on". One straight after what to do is a dose. */
const LOOSE_NUMBER = new RegExp(
  `(?<![\\d.,/:]|(?:^|(?<!\\p{L})(?:take|give|use|apply|inject|inhale|instill|spray|chew|place|insert|dissolve|at|tom[aeo]r?|aplicar?|aplique|inyect(?:ar|e)|inhal(?:ar|e)|usar?|use|a las?)) ?)(?:${COUNT})(?![\\d.,/:]*\\d| ?(?:-|–|to|or|and|a|o|y) ?(?:${COUNT})| ?(?:\\d|:)| ?(?:(?:${SIZES}|extra strength) )*(?:${FORMS}|%|h|hrs?|hours?|horas?|min|mins|minutes?|minutos?|x|time|vez|am|pm|a\\.m|p\\.m|nostrils?|eyes?|ears?|sides?)(?!\\p{L}))`,
  "u",
);
const AMOUNTS = new RegExp(`(?<![\\d.,/:#$-])(?:${COUNT})(?![\\d/:])`, "gu");
/** A dose stands here after all: "a day 2 tablets" is no "day 2". */
const NO_FORM = `(?! ?(?:${FORMS})(?!\\p{L}))`;
const N = `(?:${COUNT})`;
const GLASS = "(?:(?:full|large|big|whole|tall|small) )?(?:cups?|glass(?:es)?|vasos?)";
const VESSEL = `(?:(?:oz|ounces?|${GLASS})(?: (?:lleno|grande))?)`;
/** Numbers that are no dose: how often, how long, a limit, a day, a pain's score, what it is mixed in. */
const NO_DOSE = [
  `(?<!\\p{L})(?:max(?:imum)?|maximo|up to|hasta|(?:no |not )?(?:more|less|greater) than|not (?:to )?exceed|mas de|menos de)(?: of| de)? ${N}(?: ?(?:${FORMS}))?(?!\\p{L})`,
  `(?<!\\p{L})(?:over|above|below|under) ${N}(?!\\p{L})${NO_FORM}`,
  // "1 full glass (8 oz) of water" is one.
  `(?:${N} ${GLASS} (?=${N} ?(?:oz|ounces?)(?!\\p{L})))?${N} ?-?(?:(?:oz|ounces?) ${GLASS}|${VESSEL}|mls?|cc) (?:(?:of|de) )?(?:(?:plain|cold|cool|warm|hot|tap|apple|orange|cranberry|prune) )?(?:water|juice|milk|agua|jugo|leche)`,
  `(?<!\\p{L})(?:in|with|en|con) ${N} (?:tea|table)spoon(?:ful)?s? (?:of )?(?:applesauce|pudding|yogurt|honey|food)`,
  // "May take a second tablet after 2 hours" is once more, later; "take for a single dose" is the dose above.
  `1 second (?:${FORMS})(?= (?:if|as) needed(?!\\p{L})| (?:in|after|within|en|despues de) ${N} ?(?:h|hrs?|hours?|min|minutes?|days?|horas?|minutos?|dias?)(?!\\p{L}))`,
  "(?<!\\p{L})(?:for|as|in) 1 (?:single )?dose(?!\\p{L})",
  // "Mixed in 4 ounces of liquid"; "5 mL of liquid", or in mL, may be the medicine.
  `(?<!\\p{L})(?:in|with|en|con) ${N} ?${VESSEL} (?:(?:of|de) )?(?:liquid|fluid|liquido)`,
  `(?<!\\p{L})(?:q|x) ?${N}(?: ?(?:h|hrs?|hours?|d|days?|weeks?))?(?!\\p{L})${NO_FORM}`,
  `${N} ?-?(?:times?|x|vez|veces|h|hrs?|hours?|min|mins|minutes?|seconds?${NO_FORM}|d|days?|wks?|weeks?|months?|nights?|horas?|minutos?|segundos?|dias?|semanas?|mes|meses|noches)(?!\\p{L})`,
  `(?<!\\p{L})(?<!(?:a|per|every|each|al|por|cada|other) )(?:days?|dias?|type|tipo|stage|etapa|score|level|refills?|qty|quantity) (?:of )?-? ?${N}${NO_FORM}`,
  `(?<!\\p{L})(?:pain|dolor) -? ?(?:[4-9]|10)(?![\\d.,/])(?=\\W*$|[,;.])`,
  "\\d+ ?\\/ ?(?:day|dia)(?!\\p{L})",
  // What it is measured or taken with: "5 mL with a syringe".
  "(?<!\\p{L})(?:with|using|in|from|by|con|en) 1 (?:(?:oral|full|small|whole|new) )*(?:syringe|applicator|pen)(?!\\p{L}| ?\\d)",
  // Where it goes, and what it is breathed in from.
  `${N} (?:nostrils?|eyes?|ears?|sides?|ojos?|oidos?)(?!\\p{L})`,
  "(?<=(?:puffs?|inhalations?) (?:daily )?)from 1 cap(?:sule)?(?!\\p{L})",
  // "2 capsules after the first loose stool, then 1 after each".
  `(?<=after (?:the |your )?(?:first|1st) (?:loose|unformed|bowel|bm|stool|diarrhea)[^\\d]{0,40})${N}(?: ?(?:${FORMS}))?(?= after (?:each|every)(?!\\p{L}))`,
].map((one) => new RegExp(one, "gu"));
/** A time of the clock, as the part of the day it is: each dose at its own is two, both at 8 pm are one. */
const CLOCK =
  /(?<![\d.,/:])(?:(?:at|a las?) )?(\d{1,2})(?::(\d\d))? ?(?:([ap])\.? ?m(?!\p{L})\.?)?(?![\d/:]|[.,]\d)/gu;
const partOfDay = (whole: string, hour: string, minutes: string | undefined, half: string | undefined) => {
  if (minutes === undefined && half === undefined) return whole;
  const at = half ? (Number(hour) % 12) + (half === "p" ? 12 : 0) : Number(hour);
  if (at < 4 || at >= 21) return " night ";
  return at < 12 ? " morning " : at < 13 ? " noon " : at < 17 ? " afternoon " : " evening ";
};
const valueOf = (count: string) =>
  count
    .replace(",", ".")
    .split(" ")
    .reduce((sum, part) => {
      const [over, under] = part.split("/");
      return sum + Number(over) / Number(under ?? 1);
    }, 0);
/** What an amount is of, and how much, so that one said again in brackets can be told from another. */
const measured = (text: string): { of: string; much: number } | null => {
  const found = [...text.matchAll(new RegExp(`(?<![\\d.,/])(${COUNT}) ?-?(${FORMS})(?!\\p{L})`, "gu"))];
  const [, count, form] = found.at(-1) ?? [];
  if (count === undefined || form === undefined) return null;
  const units: readonly (readonly [RegExp, string, number])[] = [
    [/^(?:mls?|cc)$/, "volume", 1],
    [/^(?:teaspoon|tsp|cucharadita)/, "volume", 5],
    [/^(?:tablespoon|tbsp|cucharada)/, "volume", 15],
    [/^(?:oz|ounce)/, "volume", 30],
    [/^(?:mcg|ug)$/, "mass", 0.001],
    [/^mg$/, "mass", 1],
    [/^(?:g|gm|gram)/, "mass", 1000],
    [/^(?:units?|iu|u|unidad)/, "units", 1],
    [/^(?:puff|inhala|spray)/, "puff", 1],
    [/^(?:tab|cap(?!ful)|pill|softgel|gumm|pastilla|comprimido)/, "tablet", 1],
  ];
  const [, of, size] = units.find(([one]) => one.test(form)) ?? [null, form.slice(0, 4), 1];
  return { of, much: valueOf(count) * size };
};
const IN_EACH = /(?<!\p{L})(?:each|per|every|cada) (?:nostril|nare|eye|ear|side|fosa|ojo|oido)/u;
/** Nothing but numbers, what they are of and where each goes. */
const ONLY_AMOUNT = new RegExp(
  `^(?:[^\\p{L}]|(?:${FORMS}|${SIZES}|total|equals?|of|to|or|a|an|in|per|each|every|dose|and|cada|en|de|por|y|o|nostrils?|nares?|eyes?|ears?|sides?|fosas?|ojos?|oidos?|nasal(?:es)?)(?!\\p{L}))*$`,
  "u",
);
/** "1 tablet (20 mg)", "5 mL (1 teaspoon)": said again, and dropped. "1 tablet (2 tablets)" is another dose. */
const withoutSaidAgain = (text: string) =>
  text.replace(/\(([^()]*)\)/gu, (_, inside: string, at: number) => {
    const before = text.slice(0, at);
    // Only an amount: "1 tablet (1 tablet twice daily) daily" says more than that again.
    if (!/\d/.test(inside) || !ONLY_AMOUNT.test(inside)) return ` ${inside} `;
    if (/(?:pain|dolor) ?$/u.test(before) && /^[\d\s/–—-]+$/u.test(inside)) return " ";
    if (/^ ?\d+ ?$/.test(inside))
      return Number(/(\d+) ?$/.exec(before)?.[1]) === Number(inside) ? " " : ` ${inside} `;
    // "2 sprays (1 spray in each nostril)", "1 spray in each nostril (2 sprays)": twice the one is the other.
    if (IN_EACH.test(before) !== IN_EACH.test(inside)) {
      const [here, there] = [before.match(AMOUNTS)?.at(-1), inside.match(AMOUNTS)?.[0]];
      const [each, both] = IN_EACH.test(before) ? [here, there] : [there, here];
      if (each && both && (inside.match(AMOUNTS) ?? []).length === 1 && valueOf(both) === 2 * valueOf(each))
        return " ";
    }
    const [one, again] = [measured(before), measured(inside)];
    if ((inside.match(AMOUNTS) ?? []).length !== 1 || !one || !again) return ` ${inside} `;
    // "1 tablet (20 mg)", "1 packet (2 tablets)", "2 sprays (0.27 mL)" say how much is in it; "5 mL (2 tablets)" and
    // "2 tablets (5 mL)" are one or the other.
    const isCounted = (of: string) => of === "tablet" || of === "puff";
    if (one.of === "volume" && isCounted(again.of)) return ` ${inside} `;
    if (one.of === "tablet" && again.of === "volume" && again.much > 2 * one.much) return ` ${inside} `;
    return one.of !== again.of || Math.abs(one.much - again.much) < 0.01 * one.much ? " " : ` ${inside} `;
  });
/** From less to more is one amount: "1-2 puffs", "0.25 mL to 0.5 mL", "1 or 2 tablets"; not "5 mL or 10 mL". */
const RANGE = new RegExp(
  `(?<![\\d.,/])(${COUNT})(?:(?: ?(?:${FORMS}))? ?(?<!\\p{L})(?:to|a)|(?: ?(?!tab|cap|pill|softgel|gumm|pastilla|comprimido)(?:${FORMS}))? ?(?:-|–|—)| (?:or|o)) ?(${COUNT})(?![\\d/:])`,
  "gu",
);
/** "1 tablet daily tablet": a table's own column of forms, run into the directions. */
const STRAY_FORM =
  /\d ?(?:tab|cap|pill|softgel|pastilla|comprimido)\p{L}* .*(?<!(?:\d|\b(?:an?|the|this|each|every|per|of|whole|half|full|chewable|oral|la|el|cada|por|otra?)) ?)(?<=\s)(?:tab(?:let)?s?|cap(?:sule|let)?s?|pills?|softgels?|tabletas?|capsulas?|pastillas?|comprimidos?)\W*$/u;
const UP_TO = new RegExp(
  `(?<!\\p{L})(?:up to|hasta) ${N}(?![\\d/]| ?-?(?:times?|x|vez|veces|h|hrs?|hours?|min|mins|minutes?|d|days?|wks?|weeks?|months?|horas?|minutos?|dias?|semanas?|mes|meses)(?!\\p{L}))`,
  "u",
);
const EVENING_SAID = /evening|dinner|supper|(?<!\p{L})cena(?!\p{L})/u;
const NIGHT_SAID = /(?<!\p{L})(?:nights?|nightly|noches?)(?!\p{L})/u;
const isLateClock = (text: string) =>
  [...text.matchAll(CLOCK)].some((at) => / (?:evening|night) /.test(partOfDay(at[0], at[1]!, at[2], at[3])));
const TIMES: readonly RegExp[] = [
  /morning|breakfast|(?:meals|(?:each|every) meal|comidas)(?!\p{L})|manana|desayuno|(?<![\p{L}])q?am(?!\p{L})/u,
  /(?<!after)noon(?!\p{L})|midday|lunch|(?:meals|(?:each|every) meal|comidas)(?!\p{L})|mediodia|almuerzo/u,
  /afternoon|tarde/u,
  /evening|dinner|supper|cena|(?:meals|(?:each|every) meal|comidas)(?!\p{L})|(?<![\p{L}])q?pm(?!\p{L})/u,
  /night|bedtime|noche|acostarse|dormir|(?<![\p{L}])q?hs(?!\p{L})/u,
];

/** The parts of the day directions say, each by its place among them: none where they say no time. */
export const dayPartsIn = (directions: string): readonly number[] => {
  const plain = foldSearchText(directions).replace(CLOCK, partOfDay);
  return TIMES.flatMap((time, part) => (time.test(plain) ? [part] : []));
};

/** How many times of the day are said: hours of the clock, each its own, or parts of the day. */
const timesSaid = (said: string) => {
  const plain = said.replace(/(?<!\p{L})([ap])\. ?m(?!\p{L})\.?/gu, "$1m");
  const hours = [...plain.matchAll(CLOCK)]
    .filter(([whole, , minutes, half]) => minutes ?? half ?? /^a/.test(whole))
    .map(([whole]) => whole.replace(/^(?:at|a las?) /, ""));
  const parts = TIMES.filter((time) => time.test(plain.replace(CLOCK, partOfDay))).length;
  const others = /(?<!\p{L})(?:waking|wake|rising|arising|work|levantarse|despertar|trabajo)(?!\p{L})/u.test(
    plain,
  );
  return Math.max(
    new Set(hours).size,
    parts + Number(others),
    /before and after|antes y despues/.test(plain) ? 2 : 0,
  );
};

/**
 * Whether directions say more than one dose and don't prove whose time each is: "10 units at bedtime, 14 units at
 * bedtime". One dose is sure. More are only where each part has one amount, and a time no other part names.
 */
export function fightsDoses(directions: string): boolean {
  const plain = foldSearchText(directions.replace(/(\d)\s*([½¼¾⅓⅔])/gu, "$1 $2"))
    .replace(/⁄/g, "/")
    .replace(/\s+/g, " ")
    .replace(
      /(?<!\p{L})(?:an? |one[ -])?half(?: of)?(?: an?)?(?!\p{L})|(?<!\p{L})(?:media|medio)(?!\p{L})/gu,
      "1/2",
    )
    .replace(/(?<!\p{L})(?:an? |one[ -])?quarter(?: of)?(?: an?)?(?!\p{L})/gu, "1/4")
    .replace(/(\d\/\d)(?: of)? an? /g, "$1 ")
    .replace(NUMBER_WORDS, (word) => String(COUNTED[word]))
    .replace(/(?<!\p{L})another (?=\p{L})/gu, "a second ")
    .replace(
      new RegExp(
        `(?<!\\p{L}|\\d )an? (?!(?:(?:${SIZES}) )*(?:cups?|glass(?:es)?|vasos?)(?!\\p{L}))(?=(?:(?:${SIZES}) )*(?:${FORMS})(?!\\p{L}))`,
        "gu",
      ),
      "1 ",
    )
    .replace(/(\d) (?:and|y) (?:(?:an?|1) )?(?=\d\/\d)/g, "$1 ")
    // "1 tablet and a half", "12 noon".
    .replace(new RegExp(`(\\d) (${FORMS}) (?:and|y) (1/2)(?! ?(?:${FORMS})(?!\\p{L}))`, "gu"), "$1 $3 $2")
    .replace(/(?<![\d.,/:])12 ?(?=noon|midday|midnight|mediodia|medianoche)/gu, "");
  const said = NO_DOSE.reduce(
    (text, one) => text.replace(one, " "),
    withoutSaidAgain(plain)
      .replace(/\s+/g, " ")
      .replace(CLOCK, partOfDay)
      .replace(RANGE, (whole, from: string, to: string) =>
        valueOf(from) < valueOf(to) && (!/\p{L} ?[-–—]/u.test(whole) || valueOf(to) <= 4 * valueOf(from))
          ? to
          : whole,
      ),
  );
  if (STRAY_FORM.test(plain)) return true;
  const amountsIn = (text: string) => (text.match(AMOUNTS) ?? []).length;
  // A limit is no dose: "1 tablet, up to 3 tablets daily". "Up to 3 times a day" and "for up to 7 days" hold no amount.
  if (amountsIn(said) && UP_TO.test(plain)) return true;
  if (amountsIn(said) < 2) return false;
  // How often said beside doses with times of their own, or an evening beside a night or a late hour, which may be one time ("at bedtime" is another).
  if (
    /(?<!\p{L})(?:once|twice|una vez|bid|tid|qid|\d ?(?:x|times|veces)|(?:every|cada|q) ?\d+ ?(?:h|hrs?|hours?|horas?))(?!\p{L})/u.test(
      plain,
    )
  )
    return true;
  if (EVENING_SAID.test(plain) && (NIGHT_SAID.test(plain) || isLateClock(plain))) return true;
  const parts = said.split(
    /\s*(?:[,;&]\s*(?:(?:and|then|y|luego)\s+)?|\s\/\s+|\s(?:and|then|y|luego)\s+)(?=(?:(?:take|give|inject|inhale|use|tome|tomar|use)\s+)?\d)/u,
  );
  const given = new Set<number>();
  return !parts.every((part) => {
    const times = TIMES.flatMap((time, i) => (time.test(part) ? [i] : []));
    // "Before breakfast and lunch" is two times; "in the evening at bedtime" may be one or two.
    const isPlain = times.length === 1 || (times.length > 1 && /\s(?:and|y)\s|,|meal|comidas/.test(part));
    const isNew = times.every((time) => !given.has(time));
    for (const time of times) given.add(time);
    return isPlain && isNew && amountsIn(part) === 1;
  });
}
