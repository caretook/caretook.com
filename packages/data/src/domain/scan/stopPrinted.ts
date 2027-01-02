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

const MONTH_DAY = String.raw`\d{1,4}[/.-]\d{1,2}[/.-]\d{1,4}|\p{L}{3,10}\.?\s+\d{1,2}(?:st|nd|rd|th)?,?\s+\d{4}|\d{1,2}\s+(?:de\s+)?\p{L}{3,10}\.?\s+(?:del?\s+)?\d{4}`;
/**
 * A day of something else on the row, by the words before it: a refill's, a fill's, the next visit's, or the bottle's
 * end. Not one the stop itself waits for: "stop after your appointment on 01/15/2027".
 */
const WAITS = String.raw`(?:at|after|when|once(?!\s+(?:daily|nightly|weekly|an?|every|each|per)(?!\p{L}))|until|till|before|hasta|cuando|al|despu[eé]s de)\s+(?:(?!(?:bedtime|night|noon|meals?|mealtimes?|food|eating|breakfast|lunch|dinner|home|last|previous)(?!\p{L}))\p{L}+\s+){0,2}`;
/** The stop's own words up to what it waits for, a medicine's name and dose between them or "take it until". */
const STOP_WAITS =
  String.raw`(?<!\p{L})(?:` +
  String.raw`(?:${STOPPED_PLAINLY}|stop|discontinue)\s+(?:taking\s+)?(?:it\s+)?${WAITS}|` +
  String.raw`(?:stop|discontinue)\s+(?:(?!(?:re)?fill|rx|date)[\p{L}\d][\p{L}\d./-]*\s+){1,4}${WAITS}|` +
  // … with its form too, and never on over how it is taken.
  String.raw`(?:stop|discontinue)\s+(?:(?!(?:re)?fill|rx|date|(?:take|by|daily|nightly|once|twice|every|each|one|two)(?!\p{L}))[\p{L}\d][\p{L}\d./-]*\s+){5,8}${WAITS}|` +
  String.raw`(?:${STOPPED_PLAINLY}|stop)[\s,;:.(–—-]+(?:(?:but|and|pero|y)\s+)?(?:take|taking|keep taking|continue|tome|tomar|siga)\s+(?:it\s+)?(?:until|till|hasta)\s+(?:\p{L}+\s+){0,2})`;
const ANOTHERS_DAY = new RegExp(
  String.raw`(?<!${STOP_WAITS})(?<!\p{L})(?:(?:re)?fill(?:s|ed)?(?:\s+(?:remaining|left))?(?:\s*:?\s*\d{1,2}(?![\d/.-]))?|(?:rx|prescription|receta)\s+(?:ends?|ended|termina)|good|expir(?:es?|ation|y|ed)|exp|valid|use by|discard|due|appointment|appt|visit|follow[- ]?up|see|vence|caduca|resurtir|cita|v[aá]lid[oa])(?!\p{L})[^\d;,\n]{0,25}?(?:${MONTH_DAY})`,
  "giu",
);

/**
 * The stop a stopped row prints. `day`: none where the row prints none beside its stop, prints two, or one that reads
 * two ways where days may be written first (`dayFirst`). `still`: the medicine isn't over, only on `hold`, or with a
 * day on it still to come (`later`; `day`: that day, where it is its stop's). A day of something else, as a refill's,
 * is no stop's, and nor is any other where its own stop's day is past.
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
  if (stop.day && stop.day <= today) return stop;
  const own = source.replace(ANOTHERS_DAY, " ");
  if (!paperMoments(own, { foreign: dayFirst }).some(({ day }) => day && day > today)) return stop;
  return { ...(stop.day && stop.day > today && stop), still: "later" };
}
