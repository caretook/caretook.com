import { HELD, STOPPED_PLAINLY } from "./medicationListRules";
import { paperMoment, paperMoments } from "./paperMoment";

// What a scanned list's row, already read as stopped, prints of its stop: whether the medicine is over at all (one on
// hold, or stopped only later, is still the person's), and the day it stopped, where that day stands right beside the
// word that says so. By the list's own words of a stop and a hold, and those a row may say beside its state. Pure.

const word = (words: string) => new RegExp(`(?<!\\p{L})(?:${words})(?!\\p{L})`, "iu");
const ON_HOLD = word(`${HELD}|hold|holding|paused?|for now|por ahora`);
const OVER = word(`${STOPPED_PLAINLY}|stop|no longer|ya no`);
/** A word that says it ended, then at once a day with its year, in figures or with its month's name. */
const ENDED_ON = new RegExp(
  String.raw`(?<!\p{L})(?:${STOPPED_PLAINLY}|stop|end(?:ed)?|suspensi[oó]n|fin)(?:\s+(?:date|taking|on|since|el|desde))*[\s:,(–—-]*` +
    String.raw`(\d{4}-\d{1,2}-\d{1,2}|\d{1,2}([/.-])\d{1,2}\2(?:\d{4}|\d{2})|\p{L}{3,10}\.?\s+\d{1,2}(?:st|nd|rd|th)?,?\s+\d{4}|\d{1,2}\s+(?:de\s+)?\p{L}{3,10}\.?\s+(?:del?\s+)?\d{4})(?![\p{L}\d/-])`,
  "giu",
);

/**
 * The stop a stopped row prints. `day`: none where the row prints none beside its stop, prints two, or one that reads
 * two ways where days may be written first (`dayFirst`). `still`: the medicine isn't over, only on `hold`, or with a
 * day on it still to come (`later`; `day`: that day, where it is its stop's).
 */
export function stopPrinted(
  source: string,
  today: string,
  dayFirst = false,
): { day?: string; still?: "hold" | "later" } {
  if (ON_HOLD.test(source) && !OVER.test(source)) return { still: "hold" };
  const days = new Set(
    [...source.matchAll(ENDED_ON)].map(([, printed]) => {
      const { day, doubt } = paperMoment(printed!, { foreign: dayFirst });
      return doubt ? undefined : day;
    }),
  );
  const [day] = days;
  const stop = days.size === 1 && day ? { day } : {};
  if (!paperMoments(source, { foreign: dayFirst }).some(({ day }) => day && day > today)) return stop;
  return { ...(stop.day && stop.day > today && stop), still: "later" };
}
