import { parseDate } from "@internationalized/date";

/** The day a "YYYY-MM-DD" text names; null for none, or text that isn't a day (a link's prefill can be anything). */
export const dayOf = (text: string | null | undefined) => {
  try {
    return text ? parseDate(text) : null;
  } catch {
    return null;
  }
};
