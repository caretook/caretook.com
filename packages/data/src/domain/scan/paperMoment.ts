import type { PaperPart } from "./paperParts";

import { STRENGTH_UNITS } from "../medications/medicationWords";
import { foldHead } from "./pageColumns";

// A moment as a paper prints it: a day, a time of day, or both. Only what is printed is read: a time with no
// day stays a time, and a date with no year takes one only from the paper's own stay.

/**
 * `day` as "2026-12-18", `time` as "21:00", either missing when it wasn't printed. `doubt`: the date reads two
 * ways (the day or the month first) and nothing settles which; `day` is then the likelier reading.
 */
export type PaperMoment = { day?: string; time?: string; doubt?: true };

/**
 * How a paper writes its dates: the month first (`false`), maybe the day first (`true`: a date that reads two
 * ways is in doubt), or the day first for sure (`dayFirst`: some date on it can be read no other way, and none
 * only the other).
 */
export type PaperDates = boolean | "dayFirst";

/** The days a stay ran, as far as the paper prints them. */
export type PaperStay = {
  from?: string;
  to?: string;
  /** The time of day the person came, where it is printed. */
  came?: string;
};

const MONTHS: readonly (readonly [RegExp, number])[] = [
  [/^(?:jan|ene)/, 1],
  [/^feb/, 2],
  [/^mar/, 3],
  [/^(?:apr|abr)/, 4],
  [/^may/, 5],
  [/^jun/, 6],
  [/^jul/, 7],
  [/^(?:aug|ago)/, 8],
  [/^sep|^set/, 9],
  [/^oct/, 10],
  [/^nov/, 11],
  [/^(?:dec|dic)/, 12],
];
const MONTH_WORD =
  "(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?|enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre|ene|abr|ago|set|dic)";
const monthOf = (word: string) => MONTHS.find(([pattern]) => pattern.test(word))?.[1];

const two = (n: number) => String(n).padStart(2, "0");
const isDay = (year: number, month: number, day: number) => {
  if (month < 1 || month > 12 || day < 1) return false;
  return day <= new Date(Date.UTC(year, month, 0)).getUTCDate();
};
const dayOf = (year: number, month: number, day: number) =>
  isDay(year, month, day) ? `${year}-${two(month)}-${two(day)}` : undefined;
const yearOf = (text: string) => (text.length === 2 ? 2000 + Number(text) : Number(text));

/** The year in which a day with none falls inside the stay, when there is one. */
function yearIn(month: number, day: number, stay: PaperStay | undefined): number | undefined {
  const [from, to] = [stay?.from ?? stay?.to, stay?.to ?? stay?.from];
  if (!from || !to) return undefined;
  const years = [...new Set([Number(from.slice(0, 4)), Number(to.slice(0, 4))])];
  const fits = years.filter((year) => {
    const at = dayOf(year, month, day);
    return !!at && at >= from && at <= to;
  });
  return fits.length === 1 ? fits[0] : undefined;
}

/** With its seconds, if printed ("9:15:00 PM"), and never begun inside another time (that one's "15:00 PM"). */
const TIME_12 =
  /(?<![\p{L}\d]|\d[:.h])(\d{1,2})(?:[:.h](\d{2})(?::\d{2})?)?\s*([ap])\.?\s?m\b\.?|(?<![\p{L}\d]|\d[:.h])(\d{1,2}):(\d{2})(?::\d{2})?\s*([ap])\b\.?/iu;
/** The half of the day said in words after a time ("9:15 de la noche", "12:00 midnight"). */
const HALF_SAID =
  /^\s*(?:h(?:rs?|oras)?\.?\s*)?(?:(?:de|en|por|in|at)\s+(?:la\s+|the\s+)?)?(tarde|noche|afternoon|evening|night|midnight|medianoche|noon|mediod[ií]a)\b/iu;
const TIME_24 = /(?<![\p{L}\d]|\d[:.h])([01]?\d|2[0-3])[:h]([0-5]\d)(?::[0-5]\d)?\b/u;
/** What stands in the place of a date or a time already read. */
const READ = "\u0001";
const NO_UNIT = `(?!\\s?(?:${STRENGTH_UNITS}|ml|cc|%|tab|cap|puff|drop|gota)(?!\\p{L}))(?!\\s?%)`;
/** Four digits by themselves ("0645"): as likely a strength, a year or a room. */
const TIME_4 = new RegExp(
  `(?<![\\d/.,-])([01]\\d|2[0-3])([0-5]\\d)(\\s?(?:h|hrs?|hours)(?!\\p{L}))?(?![\\d/-]|[.,]\\d)${NO_UNIT}`,
  "giu",
);
/** Where they are a time: right after a day or another time, or after "at". */
const BEFORE_TIME = new RegExp(`(?:${READ}[\\s,]*|(?:^|\\s)(?:at|a las?)\\s+|@\\s*)$`, "iu");

/** Nothing but four digits, once or more, the first with its zero ("0900, 2100"): no strength and no year. */
const ONLY_TIMES = /^\s*0\d[0-5]\d(?:[\s,;]+[0-2]\d[0-5]\d)*\s*$/u;

/** `half`: which half of the day is said ("said"), or isn't though it may be meant ("open": 9:00). */
type TimeRead = { time: string; at: number; length: number; half?: "said" | "open" };

/** A time of day in the words, with where it stood. `bare`: the words stand where only times do (a column of them). */
function timeIn(text: string, bare: boolean): TimeRead | null {
  const noon = /\b(noon|mediod[ií]a|midnight|medianoche)\b/iu.exec(text);
  const half = TIME_12.exec(text);
  if (half) {
    const hour = Number(half[1] ?? half[4]);
    const minute = Number(half[2] ?? half[5] ?? "0");
    if (hour >= 1 && hour <= 12 && minute < 60) {
      const late = (half[3] ?? half[6])!.toLowerCase() === "p";
      const of24 = (hour % 12) + (late ? 12 : 0);
      return { time: `${two(of24)}:${two(minute)}`, at: half.index, length: half[0].length, half: "said" };
    }
  }
  const whole = TIME_24.exec(text);
  if (whole) {
    let hour = Number(whole[1]);
    const said = HALF_SAID.exec(text.slice(whole.index + whole[0].length));
    // Twelve is midnight's or noon's own; any other hour of the later half is after noon.
    if (said && hour === 12) hour = /^(?:noch|night|midn|median)/iu.test(said[1]!) ? 0 : 12;
    else if (said && hour >= 1 && hour < 12) hour += 12;
    return {
      time: `${two(hour)}:${whole[2]}`,
      at: whole.index,
      length: whole[0].length + (said?.[0].length ?? 0),
      ...(said ? { half: "said" as const } : hour >= 1 && hour <= 12 && { half: "open" as const }),
    };
  }
  const four = [...text.matchAll(TIME_4)].find(
    (one) => bare || !!one[3] || BEFORE_TIME.test(text.slice(0, one.index)),
  );
  if (four) return { time: `${four[1]}:${four[2]}`, at: four.index, length: four[0].length };
  if (noon)
    return {
      time: /^(?:noon|mediod)/iu.test(noon[1]!) ? "12:00" : "00:00",
      at: noon.index,
      length: noon[0].length,
      half: "said",
    };
  return null;
}

const DATE_DIGITS = new RegExp(
  `(?<![\\d/.-])(\\d{1,2})([/.-])(\\d{1,2})(?:\\2(\\d{4}|\\d{2}))?(?![\\d/-])${NO_UNIT}`,
  "giu",
);
const HALVES = /\d\/\d\s*(?:of\s|(?:a\s)?(?:tab|cap|pill|patch|pastilla|comprimido))/iu;

type Read = { day?: string; doubt?: true; at: number; length: number };

/**
 * Whether four digits that begin as a year does are a time all the same: "Dec 18 2000: given" on a paper of a stay
 * in 2026. Only right after the day (a comma or "de" says a year) and with a colon after them, where they can be a
 * time and are no year next to the stay's.
 */
const isTimeByStay = (date: string, digits: string, after: string, stay: PaperStay | undefined) => {
  const years = [stay?.from, stay?.to].flatMap((day) => (day ? [Number(day.slice(0, 4))] : []));
  return (
    /^\s*:/.test(after) &&
    !/(?:,|(?<!\p{L})del?)\s*\d{4}$/iu.test(date) &&
    Number(digits.slice(2)) < 60 &&
    years.length > 0 &&
    years.every((year) => Math.abs(year - Number(digits)) > 1)
  );
};

/** A date in the words, with where it stood: the day, or nothing where no year can be told. */
function dateIn(text: string, stay: PaperStay | undefined, foreign: boolean | "dayFirst"): Read | null {
  const iso = /\b(\d{4})-(\d{1,2})-(\d{1,2})\b/u.exec(text);
  if (iso) {
    const day = dayOf(Number(iso[1]), Number(iso[2]), Number(iso[3]));
    return { ...(day && { day }), at: iso.index, length: iso[0].length };
  }
  const named =
    new RegExp(
      `\\b(${MONTH_WORD})\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s+(\\d{4})(?!\\d|:\\d)|(?![\\d:]))`,
      "iu",
    ).exec(text) ?? null;
  const dayFirst = new RegExp(
    `\\b(\\d{1,2})(?:\\s+(?:de\\s+)?|-)(${MONTH_WORD})\\.?(?:(?:,?\\s+(?:de\\s+|del\\s+)?|-)(\\d{4}))?\\b`,
    "iu",
  ).exec(text);
  const word = dayFirst && (!named || dayFirst.index <= named.index) ? dayFirst : named;
  if (word) {
    const [monthWord, dayWord] = word === dayFirst ? [word[2]!, word[1]!] : [word[1]!, word[2]!];
    const month = monthOf(foldHead(monthWord));
    const date = Number(dayWord);
    const inStay = month ? yearIn(month, date, stay) : undefined;
    // "Dec 18 2130" is a day and a time, "Dec 18 1000 mg" a day and a dose; what may be a year is one, and no time.
    const after = text.slice(word.index + word[0].length);
    const printed =
      word[3] && /^(?:19|20)/.test(word[3]) && !isTimeByStay(word[0], word[3], after, stay)
        ? Number(word[3])
        : undefined;
    const apart = !!word[3] && !printed;
    const year = printed ?? inStay;
    const day = month && year ? dayOf(year, month, date) : undefined;
    const length = word[0].length - (apart ? word[3]!.length : 0);
    return { ...(day && { day }), at: word.index, length };
  }
  const digits = [...text.matchAll(DATE_DIGITS)].find(
    ([, a, by, b, year]) =>
      // "12.5" is a number and "1/2" half a tablet: with no year only a stroke or a dash makes a day of them.
      year ||
      (by !== "." && !(by === "/" && /^(?:1\/[234]|[23]\/[34])$/.test(`${a}/${b}`) && HALVES.test(text))),
  );
  if (!digits) return null;
  const [a, b] = [Number(digits[1]), Number(digits[3])];
  const place = { at: digits.index, length: digits[0].length };
  const read = (month: number, date: number) => {
    const year = digits[4] ? yearOf(digits[4]) : yearIn(month, date, stay);
    return year ? dayOf(year, month, date) : undefined;
  };
  const [monthFirst, dateFirst] = [read(a, b), read(b, a)];
  if (a === b || !dateFirst || !monthFirst) {
    const day = b > 12 || !dateFirst ? monthFirst : a > 12 || !monthFirst ? dateFirst : monthFirst;
    // One reading is no date at all: the other is the day, however the paper writes its dates.
    return { ...(day && { day }), ...place };
  }
  if (foreign === "dayFirst") return { day: dateFirst, ...place };
  if (!foreign) return { day: monthFirst, ...place };
  // Both readings are days: the stay settles it where only one falls inside it.
  const inside = (day: string) =>
    !!stay?.from && !!stay.to && day >= stay.from && day <= stay.to ? day : undefined;
  const [first, second] = [inside(monthFirst), inside(dateFirst)];
  if (first && !second) return { day: first, ...place };
  if (second && !first) return { day: second, ...place };
  return { day: dateFirst, doubt: true, ...place };
}

/**
 * The moment these words print. `stay`: the days the paper's stay ran, from which a date with no year takes the
 * year it falls in; with none, or outside it, the day is missing. `foreign`: the paper may write the day before
 * the month (`mayBeDayFirst`), so a date that reads two ways is in doubt unless only one reading is in the stay.
 */
export function paperMoment(
  words: string,
  { stay, foreign = false, bare = false }: { stay?: PaperStay; foreign?: PaperDates; bare?: boolean } = {},
): PaperMoment {
  const date = dateIn(words, stay, foreign);
  // The date's own digits are no time ("12/19 0645": the time stands after it).
  const rest = date
    ? words.slice(0, date.at) + READ.repeat(date.length) + words.slice(date.at + date.length)
    : words;
  const time = timeIn(rest, bare || ONLY_TIMES.test(words));
  return {
    ...(date?.day && { day: date.day }),
    ...(time && { time: time.time }),
    ...(date?.doubt && { doubt: true as const }),
  };
}

type Reading = { stay?: PaperStay; foreign?: PaperDates; bare?: boolean };

/** Every moment the words print, in order: for a line that tells several ("given 11/02 14:10 and 11/02 18:25"). */
export const paperMoments = (words: string, how: Reading = {}): PaperMoment[] =>
  momentsAndRest(words, how).moments;

/** Four digits or "9:00" that no moment was read from, whatever touches them but a unit ("0900/2100"). */
const MAY_BE_TIME = new RegExp(
  `(?<![\\d.])(?:(?:[01]\\d|2[0-4])[0-5]\\d|\\d{1,2}:\\d{2})(?!\\d|\\.\\d)${NO_UNIT}`,
  "giu",
);
/**
 * How many times of day the words print, counted on them as they stand: every number that can be one, but a
 * date's and one with a unit. A line of doses given that gave fewer moments has a dose nobody read.
 */
export function clockTimes(words: string, how: Omit<Reading, "bare"> = {}): number {
  const { moments, rest } = momentsAndRest(words, { ...how, bare: true });
  return moments.filter(({ time }) => time).length + [...rest.matchAll(MAY_BE_TIME)].length;
}

/** What a length of time is counted in, as printed: "weeks", "wks". */
export const SPAN_UNITS =
  "(?:hours?|hrs?|days?|weeks?|wks?|months?|years?|yrs?|horas?|d[ií]as?|semanas?|mes(?:es)?|años?)";
/** "in 1-2 weeks" is how long, and no January 2; its dash is hidden while days are looked for. */
const DASH = "\u0002";
const SPAN_OF_TWO = new RegExp(
  String.raw`(?<![\d/.-])(\d{1,3})[-–](\d{1,3})(?=\s*(?:${SPAN_UNITS}|min(?:ute|uto)?s?)(?!\p{L}))`,
  "giu",
);

/**
 * … and the words without what those moments were read from: a number still in them is one nobody read. `days`: each
 * date printed, in order, undefined where its year can't be told. `between`: the words from each date to the next.
 */
export function momentsAndRest(words: string, how: Reading = {}): ReturnType<typeof momentsIn> {
  // The same length, so every place in the words stays.
  const read = momentsIn(words.replace(SPAN_OF_TWO, `$1${DASH}$2`), how);
  const printed = (text: string) => text.replaceAll(DASH, "-");
  return { ...read, rest: printed(read.rest), between: read.between.map(printed) };
}
function momentsIn(
  words: string,
  { stay, foreign = false, bare = false }: Reading = {},
): { moments: PaperMoment[]; rest: string; days: (string | undefined)[]; between: string[] } {
  const blank = (text: string, at: number, length: number) =>
    text.slice(0, at) + READ.repeat(length) + text.slice(at + length);
  const dates: Read[] = [];
  let rest = words;
  for (
    let date = dateIn(rest, stay, foreign);
    date && dates.length < 40;
    date = dateIn(rest, stay, foreign)
  ) {
    dates.push(date);
    rest = blank(rest, date.at, date.length);
  }
  dates.sort((a, b) => a.at - b.at);
  const days = dates.map(({ day }) => day);
  const between = dates.slice(1).map(({ at }, i) => words.slice(dates[i]!.at + dates[i]!.length, at));
  const only4 = bare || ONLY_TIMES.test(words);
  const timesIn = (text: string) => {
    const found: TimeRead[] = [];
    let left = text;
    for (let time = timeIn(left, only4); time && found.length < 40; time = timeIn(left, only4)) {
      found.push(time);
      left = blank(left, time.at, time.length);
    }
    return { found: found.sort((a, b) => a.at - b.at), left };
  };
  // A time stands after its date; what stands before the first date is a time alone, but for one tied to it by
  // a word ("at 3:40 PM on 02/18/2027"), where no time follows.
  const [only] = dates;
  const ahead = rest.slice(0, only?.at ?? rest.length);
  if (only?.day && dates.length === 1 && !timesIn(READ + rest.slice(only.at + only.length)).found.length) {
    const tied = timeIn(ahead, bare);
    if (tied && /^[\s,]*(?:on|del?|el)\s+$/iu.test(ahead.slice(tied.at + tied.length)))
      return {
        moments: [{ day: only.day, ...(only.doubt && { doubt: true as const }), time: tied.time }],
        rest: plain(blank(rest, tied.at, tied.length)),
        days,
        between,
      };
  }
  const before = timesIn(ahead);
  const after = dates.map((date, i) => ({
    date,
    ...timesIn(READ + rest.slice(date.at + date.length, dates[i + 1]?.at ?? rest.length)),
  }));
  // "9:00 & 9:30 PM": which half of the day the first one is of, the words leave open.
  const halves = [before, ...after].some(({ found }) => found.some(({ half }) => half === "said"));
  const open = ({ half }: TimeRead) => halves && half === "open" && { doubt: true as const };
  return {
    moments: [
      ...before.found.map((one) => ({ time: one.time, ...open(one) })),
      ...after.flatMap(({ date, found }): PaperMoment[] => {
        const day = { ...(date.day && { day: date.day }), ...(date.doubt && { doubt: true as const }) };
        // "12/18 2100 0300": a time earlier than the one before it is of another day, and nothing prints which.
        const back = found.findIndex(({ time }, i) => i > 0 && time < found[i - 1]!.time);
        return found.length
          ? found.map((one, i) => ({ ...(back < 0 || i < back ? day : {}), time: one.time, ...open(one) }))
          : [day];
      }),
    ],
    rest: plain([before.left, ...after.map(({ left }) => left)].join(" ")),
    days,
    between,
  };
}
const plain = (text: string) => text.replaceAll(READ, " ");

/** A piece that is one time of four digits and nothing else ("2100", "at 0900"). */
export const isBareTime = (piece: string) =>
  /^\s*(?:(?:at|a las?)\s+)?(?:[01]\d|2[0-3])[0-5]\d(?:\s?(?:h|hrs?|hours|horas))?[\s.]*$/iu.test(piece);

const DAY_ENDS = `\\b${MONTH_WORD}\\.?\\s+\\d{1,2}(?:st|nd|rd|th)?|\\b\\d{1,2}\\s+(?:de\\s+)?${MONTH_WORD}\\.?|(?<!\\d)\\d{1,4}[/.-]\\d{1,2}(?:[/.-]\\d{2,4})?|\\b(?:19|20)\\d{2}`;
const COMMA_IN_MOMENT = new RegExp(
  `(${DAY_ENDS}),(?=\\s*(?:(?:at|a las?)\\s+)?(?:\\d{1,2}[:.h]\\d{2}|\\d{1,2}\\s?[ap]\\.?\\s?m\\b|\\d{4}(?![\\d.,/-]))${NO_UNIT})`,
  "giu",
);
/**
 * The pieces of words that tell several things ("first …, last …"). A day keeps the year or the time printed
 * after its own comma ("Dec 18, 2026, 9:15 PM").
 */
export const piecesOf = (text: string): string[] =>
  text
    .replace(COMMA_IN_MOMENT, "$1 ")
    .replace(COMMA_IN_MOMENT, "$1 ")
    .split(/[,;\n]| and | y /);

/** A moment as a row's value: "2026-12-18T21:00", or the day or the time alone. */
export const momentText = ({ day, time }: PaperMoment) =>
  day && time ? `${day}T${time}` : (day ?? time ?? "");

/** Whether a row's value is a whole moment: a day and a time. */
export const isWholeMoment = (text: string) => /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(text);

const WHEN = "(?: date| time| date time| date and time|(?: date)? ?/ ?time)?";
const FROM = new RegExp(
  `(?:^| )(?:(?:date of |fecha de |fecha y hora de )?(?:admit(?:ted)?|admission|arriv(?:ed|al)|ingreso|admision|llegada)(?: to (?:the )?(?:facility|hospital|unit))?${WHEN})$`,
);
const TO = new RegExp(
  `(?:^| )(?:(?:date of |fecha de |fecha y hora de )?(?:discharged?|departed|departure|left|transfer(?:red)?|alta|egreso|salida|traslado)${WHEN})$`,
);
const VISIT =
  /(?:^| )(?:visit date|date of visit|date of (?:service|surgery|(?:the |your )?procedure)|(?:surgery|procedure|service) date|order date|encounter date|appointment date|date|fecha|fecha de la visita|fecha de la consulta|fecha de la orden|fecha de(?: la| el|l)? (?:cirugia|procedimiento|atencion))$/;

/** A date that is none of the visit's. */
const OTHER_DATE =
  /\b(?:birth|born|dob|print(?:ed)?|sign(?:ed)?|issued?|generated|faxed|next|follow|due|refill|nacimiento|impresion|impreso|emision|firma|proxima)\b/;

/** A line's labels, folded, each with what follows it: "Arrived: 10/03/2026 9:47 PM Discharged: 10/04/2026 1:12 AM". */
const labelled = (text: string) => {
  // Each run of words is looked at once, for the colon after it: never again from each of its words.
  const labels = [...text.matchAll(/[\p{L} ]+/gu)].flatMap(({ 0: run, index }) => {
    const end = index + run.length;
    // The words before the colon, but for a time's "PM". Looked for in this run alone, with the three signs after it
    // that an "A.M." cut at its dot needs; and before the colon, so blanks alone never look past themselves.
    const word = /(?<!\p{L})(?![AaPp]\.?[Mm]\b)\p{L}/u;
    const from = index + (word.exec(text.slice(index, end + 3))?.index ?? run.length);
    if (from >= end) return [];
    const colon = /\s*:\s*/y;
    colon.lastIndex = end;
    return colon.test(text) ? [{ from, said: text.slice(from, end), to: colon.lastIndex }] : [];
  });
  return labels.map(({ said, to }, i) => ({
    said: foldHead(said),
    value: text.slice(to, labels[i + 1]?.from ?? text.length),
  }));
};

/**
 * The days the paper's stay ran, read from its `visit` part: where it says the person arrived and left, or the
 * one day of a visit. A day that reads two ways is taken as none.
 */
export function paperStay(parts: readonly PaperPart[], foreign: PaperDates = false): PaperStay {
  const stay: PaperStay = {};
  let visit: string | undefined;
  let bare = false;
  for (const part of parts) {
    if (part.kind !== "visit") continue;
    for (const { text } of part.text.lines) {
      labelled(text).forEach(({ said, value }) => {
        if (OTHER_DATE.test(said)) return;
        const { day, doubt, time } = paperMoment(value, { foreign });
        if (time && FROM.test(said)) stay.came ??= time;
        if (!day || doubt) return;
        if (FROM.test(said)) stay.from ??= day;
        else if (TO.test(said)) stay.to ??= day;
        else if (VISIT.test(said) && !visit) [visit, bare] = [day, /^(?:date|fecha)$/.test(said)];
      });
    }
  }
  // A bare "Date" beside another day of the visit may be the day it was printed.
  if (bare && visit && !stay.from && !stay.to) {
    const others = parts
      .filter(({ kind }) => kind === "visit")
      .flatMap(({ text }) => text.lines)
      .filter(({ text }) => !OTHER_DATE.test(foldHead(text)))
      .flatMap(({ text }) => paperMoment(text, { foreign }).day ?? []);
    if (others.some((day) => day !== visit)) return stay;
  }
  if (!stay.from && !stay.to && visit) return { ...stay, from: visit, to: visit };
  return stay;
}

/**
 * How this paper writes its dates. One paper is one place's printing: where a date on it can only be the day
 * first (13/11/2026) and none can only be the month first, every date on it is day first. Else `maybe` decides:
 * whether anything suggests it may be (`mayBeDayFirst`).
 */
export function paperDates(lines: readonly { text: string }[], maybe: boolean): PaperDates {
  let [dayFirst, monthFirst] = [false, false];
  for (const { text } of lines)
    for (const date of text.matchAll(/(?<![\d/.-])(\d{1,2})([/.-])(\d{1,2})\2(\d{4}|\d{2})(?![\d/-])/gu)) {
      const [a, b] = [Number(date[1]), Number(date[3])];
      if (a > 12 && b >= 1 && b <= 12) dayFirst = true;
      if (b > 12 && a >= 1 && a <= 12) monthFirst = true;
    }
  return dayFirst && !monthFirst ? "dayFirst" : maybe || dayFirst;
}

/** A stay's first or last moment as its label prints it: `text` is a row's value (`momentText`). */
export type StayEnd = { text: string; doubt: boolean };

/**
 * The moments between which a paper says somebody was in: from where they came or were admitted to where they left,
 * each by its own label. `admitted`: the label says so, not only that they arrived. A visit's one day is no stay, but
 * for one that prints when they came (`day`, for a time with none beside it).
 */
export function stayEnds(
  parts: readonly PaperPart[],
  foreign: PaperDates = false,
): { from?: StayEnd; to?: StayEnd; admitted: boolean; line: string } {
  const ends: { from?: PaperMoment; to?: PaperMoment } = {};
  let admitted = false;
  let visit: string | undefined;
  const lines: string[] = [];
  for (const { kind, text: own } of parts) {
    if (kind !== "visit") continue;
    for (const { text } of own.lines) {
      for (const { said, value } of labelled(text)) {
        if (OTHER_DATE.test(said)) continue;
        const moment = paperMoment(value, { foreign });
        if (!moment.day && !moment.time) continue;
        const end = FROM.test(said) ? "from" : TO.test(said) ? "to" : null;
        if (!end) {
          if (VISIT.test(said) && !moment.doubt) visit ??= moment.day;
          continue;
        }
        if (ends[end]) continue;
        ends[end] = moment;
        if (end === "from") admitted = /admi|ingreso/.test(said);
        if (!lines.includes(text)) lines.push(text);
      }
    }
  }
  const asEnd = (moment: PaperMoment | undefined): StayEnd | undefined => {
    const day = moment?.day ?? visit;
    return moment && day ? { text: momentText({ ...moment, day }), doubt: !!moment.doubt } : undefined;
  };
  const [from, to] = [asEnd(ends.from), asEnd(ends.to)];
  return { ...(from && { from }), ...(to && { to }), admitted, line: lines.join("\n") };
}
