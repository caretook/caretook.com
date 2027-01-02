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
const NOON = String.raw`(?<!\p{L})(?:noon|midnight|mediod[ií]a|medianoche)(?!\p{L})`;
/** What may join a time to its noon: "12:00 at noon", "12 del mediodía". */
const TO_NOON = String.raw`\s*(?:(?:at|del?(?:\s+la)?)\s+)?${NOON}`;
const UNITS = String.raw`(?:(?:${STRENGTH_UNITS}|gr|gtt)s?(?!\p{L})|(?:gram|gr[aá]nul|gumm|gomita|gota|tab|pill|cap|past|unit|unid)\p{L}*)`;
const CLOCK = [
  // Noon first: the 12 before it is its own.
  String.raw`(?<![\d:.])(?:(?:12|0?0)(?::00)?(?:${AM_PM})?${TO_NOON}|${NOON})`,
  String.raw`(?<![\d:.])(?:\d{1,2}(?::|\s*h\s*)\d{2}(?::\d{2})?(?!\d)(?:${AM_PM})?|\d{1,2}(?:\.\d{2})?${AM_PM})`,
  // Four digits, but no amount ("1000 mg") and no part of a number.
  String.raw`(?<![\d:./-])(?:[01]\d|2[0-3])[0-5]\d(?![\d:/-]|[.,]\d|\s*${UNITS})`,
].join("|");
const PIECES = new RegExp(
  String.raw`(?<day>(?<![\p{L}\d/.-])(?:${WEEKDAY},?\s+)?${DATED})|(?<time>${CLOCK})|(?<stop>[,;\n])`,
  "giu",
);
/** A 24-hour time before a day: joined by "on", its minutes are no day of the month ("15 Dec"). */
const TIME_THEN_DAY = new RegExp(String.raw`(?<![\d:])(\d{1,2}:\d{2})\s+(?=${MONTH}\s+\d)`, "giu");

/**
 * The words with each day before its time: a time right before a day takes it ("21:15 Dec 14, 2026, 22:15"), and
 * no time after it does. Not where a day stands before that time already ("Dec 14, 2026 at 9 PM Dec 15, 2026 …")
 * or another time comes right after it ("8 AM Dec 14, 2026 9 PM"): then a day is for what follows it.
 */
function dayFirstOf(value: string) {
  let [out, done, dayBefore] = ["", 0, false];
  const asIs = (to: number) => value.slice(done, to).replace(TIME_THEN_DAY, "$1 on ");
  let last: RegExpExecArray | undefined;
  const pieces = [...value.matchAll(PIECES)];
  for (const [i, piece] of pieces.entries()) {
    const { day, stop } = piece.groups!;
    const time = last?.groups!.time;
    const forNext = pieces[i + 1]?.groups!.time && !pieces[i + 2]?.groups!.day;
    if (day && time && !dayBefore && !forNext) {
      const between = value.slice(last!.index + time.length, piece.index);
      if (/^\s+(?:(?:on|el)\s+)?$/iu.test(between)) {
        out += `${asIs(last!.index)}, ${day} ${time}, `;
        done = piece.index + day.length;
        last = undefined;
        continue;
      }
    }
    // A comma ends what a day is for, but not right after the day.
    if (day) dayBefore = true;
    else if (stop && !last?.groups!.day) dayBefore = false;
    last = piece;
  }
  return out + asIs(value.length);
}
/**
 * Whether a time may be either day's: between commas a run that opens and ends with a time has a day in the middle
 * ("21:15 Dec 14, 2026 22:15"), or the list opens with a day and its comma, and a later time stands right before a
 * day whose own comma a time follows ("Dec 14, 2026, 8 AM, 2 PM Dec 15, 2026, 8 AM").
 */
function eitherDay(value: string) {
  const runs: ("day" | "time")[][] = [[]];
  for (const { groups } of value.matchAll(PIECES))
    if (groups!.stop) runs.push([]);
    else runs.at(-1)!.push(groups!.day ? "day" : "time");
  const said = runs.filter((run) => run.length);
  const opensWithDay = said[0]?.length === 1 && said[0][0] === "day";
  return said.some(
    (run, i) =>
      run[0] === "time" &&
      run.includes("day") &&
      (run.at(-1) === "time" || (opensWithDay && said[i + 1]?.[0] === "time")),
  );
}
const typed = (value: string, stay: Parameters<typeof momentsTyped>[1], dayFirst: boolean) =>
  momentsTyped(dayFirstOf(value), stay, dayFirst);
const partsOf = (value: string) => value.trim().split(/\s+/);
/** Whether a value is as a row keeps its times, not as a person types them. */
const isKept = (value: string) => {
  const parts = partsOf(value);
  // A time alone beside a day alone is typed: no row keeps a day's time apart from it ("21:15 2026-12-14").
  const apart = parts.some((one) => TIME.test(one)) && parts.some((one) => /^\d{4}-\d{2}-\d{2}$/.test(one));
  return !apart && parts.every((one) => KEPT.test(one));
};

/** Whether a time in the box may be either day's, so that the row can't keep it before the person says which. */
export const isUnsureDay = (value: string) => !isKept(value) && eitherDay(value);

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
 * half or a part of one, a strength ("(10/325)", "(12.5)", and "(6.25)", but "(11.25)" may be 11:25), or what is past any hour ("(30)"). "(11)" may be 11
 * o'clock and "(930)" half past nine; "(250)" is a strength, as other round numbers are.
 */
const BRACKETS = /\([^)]*\)/g;
const COUNT = new RegExp(
  String.raw`(?<![\d:./-])(?:\d{1,2}[/-]\d{3}|(?:\d{1,2}\.(?:5|[6-9]\d?)|(?:0|6|31|62)\.25)[/-]\d{2,3}|0\.\d{1,3}|[1-3]/[2-4]|[1-9][-–][1-9]|\d(?:\.\d)?|\d{1,3}\.(?:5|[6-9]\d?)|(?:0|6|31|62)\.25|2[4-9]|[3-9]\d|[1-9](?:[6-9]\d|00|25|50))(?![\d:/-]|\.\d|\s*h\s*\d|${AM_PM})`,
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
  if (isUnsureDay(value)) return null;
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
