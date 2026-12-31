import { isWholeMoment, momentsTyped } from "@caretook/data/domain";

// One day for a given medicine's times that have none. Pure.

const TIME = /^\d{2}:\d{2}$/;
const KEPT = /^(?:\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2})?|\d{2}:\d{2})$/;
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

/**
 * The box's moments, or null where a time in it can't be read (half typed). Each piece between commas has its time,
 * or is a whole day right before one that has ("Dec 13, 2026, 9:15 PM").
 */
function readIn(value: string, dayFirst: boolean) {
  const all = momentsIn(value, dayFirst);
  if (!all.length || isKept(value)) return all.length ? all : null;
  if (all.filter(hasTime).length < (value.match(/\d{1,2}:\d{0,2}/g) ?? []).length) return null;
  // A comma before a year is the day's own.
  const pieces = value
    .split(/[,;\n](?!\s*\d{4}\b)/)
    .filter((piece) => piece.trim())
    .map((piece) => momentsIn(piece, dayFirst));
  const timed = (piece: string[] | undefined) => !!piece?.some(hasTime);
  return pieces.every((piece, at) => timed(piece) || (piece.length > 0 && timed(pieces[at + 1])))
    ? all
    : null;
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
