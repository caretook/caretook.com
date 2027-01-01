import type { Words } from "@caretook/data/i18n";
import type { ActionResult } from "~/lib/core/api";
import type { CalendarSettings } from "~/lib/calendars/calendarSettings";
import type { GoogleNamed } from "~/lib/calendars/useGoogleStatus";

import { connections } from "@caretook/data/i18n";
import { activeWords } from "~/lib/i18n/useWords";

// The Calendar & reminders page's pure parts (calendars):
// its cards, their wording, and what the details card shows. The server
// stays the authority.

/** What every card gets from the page. */
export type CalendarCardProps = {
  groupId: string;
  userId: string;
  /** The member's settings: the server's, or this device's copy offline; null offline with none. */
  settings: CalendarSettings | null;
  /** Whether the page loaded with a connection. */
  online: boolean;
};

/**
 * One card's form posts to the page's action with its own `intent`; the
 * card adds its handler to `CARD_ACTIONS` (cardActions.ts).
 */
export type CardAction = (args: { groupId: string; form: FormData }) => Promise<ActionResult>;

const EXPLAINED = {
  named: "calendar.details.explained",
  soon: "calendar.details.explainedGoogleSoon",
  unnamed: "calendar.details.explainedNoGoogle",
} as const;

/** The generic default, said before the switch; `google` (`googleNamed`) is how it names Google Calendar. */
export const detailsExplained = (
  recipient: string,
  google: GoogleNamed = "named",
  words: Words = activeWords(),
) => words.of(connections)(EXPLAINED[google], { recipient });

/** Under the switch when the member agreed to an older wording; `agreedOn` is the day, already written. */
export const detailsStaleNote = (agreedOn: string, words: Words = activeWords()) =>
  words.of(connections)("calendar.details.stale", { date: agreedOn });

/** What the details card shows: the switch (and whether it's on and usable), or why not. */
export const detailsCardState = ({
  settings,
  allowed,
  words = activeWords(),
}: {
  settings: CalendarSettings | null;
  /** The owners' switch from the device; null until it has synced (the server's copy then). */
  allowed: boolean | null;
  words?: Words;
}) => {
  if (!settings) return { kind: "unknown" as const };
  const groupAllows = allowed ?? settings.groupAllowsDetails;
  return {
    kind: "switch" as const,
    on: groupAllows && settings.detailsConsent,
    disabled: !groupAllows,
    note: groupAllows ? null : words.of(connections)("calendar.details.forbidden"),
    /** Agreed to an older wording; while the owners forbid details, there's nothing to agree to. */
    stale: groupAllows && settings.detailsConsentStale,
  };
};
