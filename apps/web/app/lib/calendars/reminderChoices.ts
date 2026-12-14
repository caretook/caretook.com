import type { Words } from "@caretook/data/i18n";
import type { ReminderLead } from "@caretook/data/schema";

import { MAX_REMINDER_LEADS } from "@caretook/data/schema";
import { clockText, REMINDER_LEADS } from "@caretook/data/domain";
import { connections, labelWords } from "@caretook/data/i18n";
import { reminderLead } from "@caretook/data/labels/calendars";
import { activeWords } from "../i18n/useWords";

// The Reminders card's pure parts: the
// lead choices with the three-lead cap, and the wording. The server checks
// the same cap (reminderLeadsZSchema).

/** "Pick up to 3." */
export const leadsCapNote = (words: Words = activeWords()) =>
  words.of(connections)("calendar.reminders.cap", { max: MAX_REMINDER_LEADS });

/** The hours the two timed leads send at; `reminderPlan.ts` (in `@caretook/data/domain`) is where they are planned. */
const LEAD_HOURS = { eveningBefore: "18:00", morningOf: "07:00" } as const;

/** A lead's label, its hour (where it has one) read by the locale: "The evening before, at 6:00 PM". */
export const leadLabel = (lead: ReminderLead, words?: Words): string => {
  const label = labelWords({ reminderLead }, `${lead}`, words);
  return lead === "eveningBefore" || lead === "morningOf"
    ? label.replace("{{time}}", clockText(LEAD_HOURS[lead], words))
    : label;
};

export type LeadChoice = { lead: ReminderLead; label: string; checked: boolean; disabled: boolean };

/** Each lead as a checkbox: once three are picked, the others wait. */
export const leadChoices = (leads: readonly ReminderLead[], words?: Words): LeadChoice[] => {
  const full = leads.length >= MAX_REMINDER_LEADS;
  return REMINDER_LEADS.map((lead) => {
    const checked = leads.includes(lead);
    return {
      lead,
      label: leadLabel(lead, words),
      checked,
      disabled: !checked && full,
    };
  });
};

/** The leads after ticking or unticking one, in `REMINDER_LEADS` order, never more than three. */
export const withLead = (leads: readonly ReminderLead[], lead: ReminderLead, on: boolean): ReminderLead[] => {
  const next = on ? [...new Set([...leads, lead])] : leads.filter((l) => l !== lead);
  if (next.length > MAX_REMINDER_LEADS) return [...leads];
  return REMINDER_LEADS.filter((l) => next.includes(l));
};
