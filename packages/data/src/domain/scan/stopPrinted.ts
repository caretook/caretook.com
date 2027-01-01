import { paperMoment, paperMoments } from "./paperMoment";

// What a scanned list's row, already read as stopped, prints of its stop: whether the medicine is over at all (one on
// hold, or stopped only later, is still the person's), and the day it stopped, where that day stands right beside the
// word that says so. Pure.

const HELD =
  /(?<!\p{L})(?:on hold|en hold|hold|holding|held|paused?|en pausa|en espera|for now|por ahora)(?!\p{L})/iu;
const OVER =
  /(?<!\p{L})(?:stop(?:ped)?|discontinued|d\/c(?:'?e?d)?|dc'?e?d|no longer|not taking|suspendid[oa]s?|descontinuad[oa]s?|interrumpid[oa]s?|ya no|dej(?:ar|e|[oó]) de tomar)(?!\p{L})/iu;
/** A word that says it ended, then at once a day with its year, in figures or with its month's name. */
const ENDED_ON =
  /(?<!\p{L})(?:stop(?:ped)?|discontinued|d\/c(?:'?e?d)?|dc'?e?d|inactive|end(?:ed)?|suspendid[oa]|suspensi[oó]n|descontinuad[oa]|interrumpid[oa]|fin)(?:\s+(?:date|taking|on|since|el|desde))*[\s:,(–—-]*(\d{4}-\d{1,2}-\d{1,2}|\d{1,2}([/.-])\d{1,2}\2(?:\d{4}|\d{2})|\p{L}{3,10}\.?\s+\d{1,2}(?:st|nd|rd|th)?,?\s+\d{4}|\d{1,2}\s+(?:de\s+)?\p{L}{3,10}\.?\s+(?:del?\s+)?\d{4})(?![\p{L}\d/-])/giu;

/**
 * The stop a stopped row prints, or null where the medicine isn't over: only on hold, or with a day on it still to
 * come. `day`: none where the row prints none beside its stop, prints two, or one that reads two ways where days may
 * be written first (`dayFirst`).
 */
export function stopPrinted(source: string, today: string, dayFirst = false): { day?: string } | null {
  if (HELD.test(source) && !OVER.test(source)) return null;
  if (paperMoments(source, { foreign: dayFirst }).some(({ day }) => day && day > today)) return null;
  const days = new Set(
    [...source.matchAll(ENDED_ON)].map(([, printed]) => {
      const { day, doubt } = paperMoment(printed!, { foreign: dayFirst });
      return doubt ? undefined : day;
    }),
  );
  const [day] = days;
  return days.size === 1 && day ? { day } : {};
}
