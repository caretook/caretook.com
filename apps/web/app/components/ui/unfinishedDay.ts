import { revealField } from "./FormTabs";

/** The event `unfinishedDay` sends to an unfinished date or date and time; its field answers by saying so. */
export const UNFINISHED = "caretook:unfinished-day";

const PART = '[role="spinbutton"]';

/** A blank part of a `DateTimeField` or a `DayField`. */
export const BLANK_PART = `${PART}[data-placeholder]`;

/** The blank parts in `scope` that still need filling: an empty `DayField` is "no day", so it has none. */
const unfinishedParts = (scope: ParentNode) =>
  [...scope.querySelectorAll<HTMLElement>(BLANK_PART)].filter((part) => {
    const day = part.closest("[data-day-field]");
    return !day || day.querySelector(`${PART}:not([data-placeholder])`) !== null;
  });

/** Whether `field` (or a date field in it) has a part that still needs filling. */
export const hasUnfinishedPart = (field: ParentNode) => unfinishedParts(field).length > 0;

/**
 * Whether a date in `scope` (the form) is unfinished, a `DayField` half typed
 * or a `DateTimeField` with a blank part: if so, don't save. Each one says so,
 * and the first takes focus (on its blank part), its `FormTabs` tab opening.
 */
export function unfinishedDay(scope: ParentNode | null): boolean {
  const parts = scope ? unfinishedParts(scope) : [];
  for (const part of parts) part.dispatchEvent(new Event(UNFINISHED, { bubbles: true }));
  if (parts[0]) revealField(scope, parts[0]);
  return parts.length > 0;
}
