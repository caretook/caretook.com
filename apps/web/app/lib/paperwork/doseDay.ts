import { isWholeMoment, momentsTyped } from "@caretook/data/domain";

// One day for a given medicine's times that have none. Pure.

const TIME = /^\d{2}:\d{2}$/;
const KEPT = /^(?:\d{4}-\d{2}-\d{2}|(?:\d{4}-\d{2}-\d{2}T)?(?:[01]\d|2[0-3]):[0-5]\d)$/;
const partsOf = (value: string) => value.trim().split(/\s+/);
/** Whether a value is as a row keeps its times, not as a person types them. */
const isKept = (value: string) => partsOf(value).every((one) => KEPT.test(one));

/**
 * What the box holds as the row keeps it. Times kept already, one with its day, stay as they are: read as typed
 * words, a time after a day would take that day. `stay`: a one-day visit gives a time its day.
 */
export const keptTimes = (value: string, stay: Parameters<typeof momentsTyped>[1], dayFirst: boolean) =>
  isKept(value) && partsOf(value).some(isWholeMoment) ? value.trim() : momentsTyped(value, stay, dayFirst);

/** The box's moments: as the row holds them, else as the person typed them. `dayFirst`: 5/12 is December 5. */
const momentsIn = (value: string, dayFirst: boolean) =>
  (isKept(value) ? partsOf(value) : momentsTyped(value, undefined, dayFirst).split(" ")).filter(Boolean);

const hasTime = (moment: string) => /\d{2}:\d{2}$/.test(moment);

const MONTH = String.raw`(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|ene|abr|ago|dic)\p{L}*\.?`;
const WEEKDAY = String.raw`(?:sun|mon|tue|wed|thu|fri|sat|dom|lun|mar|mi[eé]|jue|vie|s[aá]b)\p{L}*\.?`;
const NAMED_DAY = String.raw`${MONTH}\s+\d{1,2}(?:st|nd|rd|th)?(?![\d:])|\d{1,2}\s+(?:de\s+)?${MONTH}`;
/** A day said with no year, as it may stand before its time: "Sunday", "Dec 13". */
const DAY_ALONE = new RegExp(String.raw`^\s*(?:${WEEKDAY}|${NAMED_DAY})\s*$`, "iu");
/** A time as typed, one that is none ("13 PM") too. */
const TYPED_TIME =
  /\d{1,2}(?::\d{2}(?!\d)|\s*h\s*\d{2}(?!\d)|(?=\s*[ap]\.?\s?m\b))(?:\s*[ap]\.?\s?m\b\.?)?/giu;
/** What else has digits and isn't half a time: a whole day, a time such as "2115", an amount, words in brackets. */
const OTHER = new RegExp(
  [
    String.raw`\([^)]*\)`,
    String.raw`\d+(?:[.,]\d+)?\s*(?:mg|mcg|ml|g|tab|pill|cap|past|unit|unid)\p{L}*`,
    String.raw`\d{4}-\d{2}-\d{2}T?`,
    String.raw`\d{1,2}([/.-])\d{1,2}\1\d{2,4}(?!\d)`,
    String.raw`\d{1,2}/\d{1,2}(?!\d)`,
    String.raw`(?:${NAMED_DAY})(?:,?\s+(?:de\s+)?\d{4}(?!\d))?`,
    String.raw`(?<!\d)\d{4}(?!\d)`,
  ].join("|"),
  "giu",
);

/**
 * The box's moments, or null where a time in it can't be read (half typed). Each piece between commas has its time,
 * or is a day before one that has ("Dec 13, 2026, 9:15 PM"); every time typed is a time of day, and no digit is
 * left over.
 */
function readIn(value: string, dayFirst: boolean) {
  const all = momentsIn(value, dayFirst);
  if (!all.length || isKept(value)) return all.length ? all : null;
  // A comma before a year is the day's own.
  const pieces = value.split(/[,;\n](?!\s*\d{4}\b)/).filter((piece) => piece.trim());
  const said = pieces.map((piece) => {
    const read = momentsIn(piece, dayFirst);
    const times = read.filter(hasTime).length;
    const typed = (piece.match(TYPED_TIME) ?? []).length;
    if (times < typed || /\d/.test(piece.replace(OTHER, " ").replace(TYPED_TIME, " "))) return "half";
    if (times) return "time";
    return read.length || DAY_ALONE.test(piece) ? "day" : "half";
  });
  return said.includes("half") || said.at(-1) !== "time" ? null : all;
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
