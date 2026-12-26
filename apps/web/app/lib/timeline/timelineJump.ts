import { addDays, dateTimeFormat, dayInZone, startOfDay } from "@caretook/data/domain";

// Jumping to a day on the timeline (`?day=`, read and written by
// `timelineFilters.ts`): what the day means for the window
// (`timelineJumpText.ts` says what the list says about it). A day is the viewer's calendar day, as the day headings are.
// Pure; web:unit tests it.

/** A link's state that asks the timeline to scroll to the jumped-to day (a plain `?day=` link doesn't). */
export const JUMP_LINK_STATE = { timelineJump: true } as const;

/** Whether a location's state carries the jump marker. */
export const isJumpState = (state: unknown) =>
  typeof state === "object" && state !== null && (state as { timelineJump?: unknown }).timelineJump === true;

/**
 * The history window's exclusive upper bound for `day`: the moment the next
 * day starts in `timeZone` (DST-safe). Null for today, whose window is the
 * ordinary history.
 */
export const jumpBound = (day: string, timeZone: string, now: Date): string | null =>
  day >= dayInZone(now, timeZone) ? null : startOfDay(addDays(day, 1), timeZone).toISOString();

/**
 * "Nov 3, 2026": a day key as a sentence names it, whatever the viewer's zone, in `locale`
 * (`localeFor`). It doesn't find the locale itself: `quickEntryCopy`, whose names the app's frame
 * reads, imports this module, and the text in use would then load with the frame.
 */
export const jumpDayText = (day: string, locale?: string) =>
  dateTimeFormat(locale, {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${day}T12:00:00.000Z`));
