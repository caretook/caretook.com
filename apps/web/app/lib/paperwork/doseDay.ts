import { isWholeMoment, momentsTyped, STRENGTH_UNITS } from "@caretook/data/domain";

// One day for a given medicine's times that have none. Pure.

const TIME = /^\d{2}:\d{2}$/;
const KEPT = /^(?:\d{4}-\d{2}-\d{2}|(?:\d{4}-\d{2}-\d{2}T)?(?:[01]\d|2[0-3]):[0-5]\d)$/;
const MONTH = String.raw`(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|ene|abr|ago|dic)\p{L}*\.?`;
const WEEKDAY = String.raw`(?:sun|mon|tue|wed|thu|fri|sat|dom|lun|mar|mi[eé]|jue|vie|s[aá]b)\p{L}*\.?`;
const NAMED_DAY = String.raw`${MONTH}\s+\d{1,2}(?:st|nd|rd|th)?(?![\d:])|\d{1,2}\s+(?:de\s+)?${MONTH}`;
const YEAR = String.raw`(?:19|20)\d{2}(?!\d)`;
const AM_PM = String.raw`\s*[ap]\.?\s?m\b\.?`;
const DATED = String.raw`(?:\d{4}-\d{2}-\d{2}|\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}(?!\d)|(?:${NAMED_DAY})(?:(?:,?\s+|\s+de\s+)${YEAR})?)`;
const CLOCK = String.raw`(?<![\d:.])(?:\d{1,2}(?::|\s*h\s*)\d{2}(?::\d{2})?(?!\d)(?:${AM_PM})?|\d{1,2}(?:\.\d{2})?${AM_PM})`;
/** A day with the time after it, or else a time with the day after it ("21:15 Dec 14, 2026"). */
const PAIR = new RegExp(
  String.raw`(?<![\p{L}\d/.-])${DATED}(?:T|,?\s+)${CLOCK}|(?<time>${CLOCK})\s+(?:(?:on|el)\s+)?(?<day>${DATED})`,
  "giu",
);
/** Each time after its own day, so that a time typed before one takes that day and no later time does. */
const typed = (value: string, stay: Parameters<typeof momentsTyped>[1], dayFirst: boolean) =>
  momentsTyped(
    value.replace(PAIR, (pair: string, ...rest: unknown[]) => {
      const { time, day } = rest.at(-1) as { time?: string; day?: string };
      return time ? `${day} ${time}, ` : `${pair}, `;
    }),
    stay,
    dayFirst,
  );
const partsOf = (value: string) => value.trim().split(/\s+/);
/** Whether a value is as a row keeps its times, not as a person types them. */
const isKept = (value: string) => partsOf(value).every((one) => KEPT.test(one));

/**
 * What the box holds as the row keeps it. Times kept already, one with its day, stay as they are: read as typed
 * words, a time after a day would take that day. `stay`: a one-day visit gives a time its day.
 */
export const keptTimes = (value: string, stay: Parameters<typeof momentsTyped>[1], dayFirst: boolean) =>
  isKept(value) && partsOf(value).some(isWholeMoment) ? value.trim() : typed(value, stay, dayFirst);

/** The box's moments: as the row holds them, else as the person typed them. `dayFirst`: 5/12 is December 5. */
const momentsIn = (value: string, dayFirst: boolean) =>
  (isKept(value) ? partsOf(value) : typed(value, undefined, dayFirst).split(" ")).filter(Boolean);

const hasTime = (moment: string) => /\d{2}:\d{2}$/.test(moment);

/** 12/13 or 13/12. */
const SLASHED = String.raw`(?<![\d/])(?:(?:0?[1-9]|1[0-2])/(?:0?[1-9]|[12]\d|3[01])|(?:0?[1-9]|[12]\d|3[01])/(?:0?[1-9]|1[0-2]))(?![\d/])`;
/** A day said with no year, as it may stand before its time: "Sunday", "Dec 13". */
const DAY_ALONE = new RegExp(String.raw`^\s*(?:${WEEKDAY}|${NAMED_DAY})\s*$`, "iu");
const SLASHED_ALONE = new RegExp(String.raw`^\s*${SLASHED}\s*$`, "u");
/** Between pieces: a comma, but not the one in "Dec 13, 2026". */
const BETWEEN = new RegExp(String.raw`(?<!(?:${NAMED_DAY})\s*)[,;\n]|[,;\n](?!\s*${YEAR})`, "iu");
const NOON = String.raw`(?<!\p{L})(?:noon|midnight|mediod[ií]a|medianoche)(?!\p{L})`;
/** What may join a time to its noon: "12:00 at noon", "12 del mediodía". */
const TO_NOON = String.raw`\s*(?:(?:at|del?(?:\s+la)?)\s+)?${NOON}`;
/** A time as typed, one that is none ("13 PM") too. "12:00 noon" is one; "13:75 at noon" is two. */
const TYPED_TIME = new RegExp(
  [
    String.raw`(?<!\d)(?:12|0?0)(?:\s*[:.h]?\s*[0-5]\d(?::[0-5]\d)?)?(?:${AM_PM})?${TO_NOON}`,
    String.raw`\d{1,2}:\d{2}(?::[0-5]\d)?(?!\d)(?:${AM_PM})?`,
    String.raw`\d{1,2}\s*h\s*\d{2}(?!\d)(?:${AM_PM})?`,
    String.raw`\d{1,2}(?:\.\d{2})?${AM_PM}`,
    String.raw`(?<!\d)(?:[01]\d|2[0-3])[0-5]\d(?!\d)`,
    NOON,
  ].join("|"),
  "giu",
);
const UNITS = String.raw`(?:(?:${STRENGTH_UNITS}|gr|gtt)s?(?!\p{L})|(?:gram|gr[aá]nul|gumm|gomita|gota|tab|pill|cap|past|unit|unid)\p{L}*)`;
/**
 * What else has digits and isn't half a time: a whole day, an amount, how many, the 12 of "12 noon". An amount never
 * starts in a time ("21:15 - 2 tabs"), and a range has spaces only in brackets: "9 PM 11 - 2 tabs" may be 11 o'clock.
 */
const OTHER = new RegExp(
  [
    String.raw`(?<![\d:])(?:(?<=\([^)]*)\d+\s*[-–]\s*\d+|\d+(?:[.,/–-]\d+)?)\s*${UNITS}`,
    String.raw`\d{4}-\d{2}-\d{2}T?`,
    String.raw`\d{1,2}([/.-])\d{1,2}\1\d{2,4}(?!\d)`,
    String.raw`(?:${NAMED_DAY})(?:,?\s+|\s+de\s+)${YEAR}`,
    String.raw`(?<![\p{L}\d])[x×]\s*\d{1,2}(?![\d:/-]|\.\d|\p{L}|${AM_PM})`,
    String.raw`(?<![\d:./-])\d{1,2}\s*[x×](?![\p{L}\d])`,
    String.raw`(?<![\d:./-])12(?=${TO_NOON})`,
  ].join("|"),
  "giu",
);
const NO_YEAR = new RegExp(String.raw`${NAMED_DAY}|${SLASHED}`, "giu");
/**
 * Words in brackets, and a number in them that can't be half a time: one digit ("(2)") or two joined ("(2-3)"), a
 * half or a part of one, a strength ("(10/325)", "(12.5)"), or what is past any hour ("(30)"). "(11)" may be 11
 * o'clock and "(930)" half past nine; "(250)" is a strength, as other round numbers are.
 */
const BRACKETS = /\([^)]*\)/g;
const COUNT = new RegExp(
  String.raw`(?<![\d:./-])(?:\d{1,2}(?:\.\d{1,2})?[/-]\d{3}|[1-3]/[2-4]|[1-9][-–][1-9]|\d(?:\.\d)?|\d{2,3}\.(?:5|[6-9]\d?)|2[4-9]|[3-9]\d|[1-9](?:[6-9]\d|00|25|50))(?![\d:/-]|\.\d|\s*h\s*\d|${AM_PM})`,
  "giu",
);

/** Whether a piece has a time that is none, a digit left over, or a day with no year after a time. */
function isHalf(piece: string, dayFirst: boolean) {
  const words = piece.replace(OTHER, " ").replace(BRACKETS, (inside) => inside.replace(COUNT, " "));
  const times = (text: string) => momentsIn(text, dayFirst).filter(hasTime).length;
  if ([...words.matchAll(NO_YEAR)].some(({ index }) => times(words.slice(0, index)))) return true;
  const rest = words.replace(NO_YEAR, " ");
  return times(piece) < (rest.match(TYPED_TIME) ?? []).length || /\d/.test(rest.replace(TYPED_TIME, " "));
}

/**
 * The box's moments, or null where a time in it can't be read (half typed). Each piece between commas has its time,
 * or is a day before one that has ("Dec 13, 2026, 9:15 PM"); every time typed is a time of day, and no digit is
 * left over. "11/1" is a day only before the first time: after one it may be 11:1, half typed.
 */
function readIn(value: string, dayFirst: boolean) {
  const all = momentsIn(value, dayFirst);
  if (!all.length || isKept(value)) return all.length ? all : null;
  let last: "time" | "day" | null = null;
  let timed = false;
  for (const piece of value.split(BETWEEN).filter((one) => one.trim())) {
    if (isHalf(piece, dayFirst)) return null;
    const read = momentsIn(piece, dayFirst);
    if (read.some(hasTime)) last = "time";
    else if (read.length || DAY_ALONE.test(piece) || (!timed && SLASHED_ALONE.test(piece))) last = "day";
    else return null;
    timed ||= last === "time";
  }
  return last === "time" ? all : null;
}

/** What the box says as a row keeps it; null where a time in it can't be read. */
export const readTimes = (value: string, dayFirst: boolean) => readIn(value, dayFirst)?.join(" ") ?? null;

/** Whether a time in the box has no day. */
export const lacksDay = (value: string, dayFirst: boolean) =>
  momentsIn(value, dayFirst).some((one) => TIME.test(one));

/**
 * The times with `day` given to those that have none, and to those it gave an earlier day to (`filled`); "" takes
 * it from those again. A day the paper printed or the person typed stays. `filled`: the moments that have it now.
 * Null where a time in the box can't be read (half typed): it stays as typed. A year still being typed ("0026") is
 * no day yet.
 */
export function withDoseDay(value: string, day: string, filled: readonly string[], dayFirst: boolean) {
  const read = readIn(value, dayFirst);
  if (!read) return null;
  const given = day >= "1900" ? day : "";
  const ours = [...filled];
  const now: string[] = [];
  const moments = read.map((one) => {
    const at = isWholeMoment(one) ? ours.indexOf(one) : -1;
    if (at >= 0) ours.splice(at, 1);
    else if (!TIME.test(one)) return one;
    const time = one.slice(-5);
    if (!given) return time;
    now.push(`${given}T${time}`);
    return `${given}T${time}`;
  });
  return { value: moments.join(" "), filled: now };
}
