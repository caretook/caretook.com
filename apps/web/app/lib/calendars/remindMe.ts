import type { Words } from "@caretook/data/i18n";
import type { ReminderLead } from "@caretook/data/schema";
import type { ApiOutputs } from "../core/rpc";
import type { TimedEntry } from "../appointments/upcoming";

import { isUpcoming } from "../appointments/upcoming";
import { REMINDER_LEADS } from "@caretook/data/domain";
import { connections, ENGLISH, labelWords } from "@caretook/data/i18n";
import { reminderLead } from "@caretook/data/labels/calendars";

// The "Remind me" sheet's pure parts: when an entry
// offers it, and the line that says what will be sent. The server stays the
// authority (`reminderOverrideService`, `planReminders`).

export type RemindChoice = ApiOutputs["calendars"]["overrides"]["get"];

/** The member's own settings the summary reads. */
export type RemindSettings = { remindersOn: boolean; reminderLeads: readonly ReminderLead[] };

export const REMIND_OFFLINE = connections.text.remind.offline;

/** Events that are still to come and not cancelled or moved on (a note is never offered). */
export const canRemind = (entry: TimedEntry & { kind: string; rescheduledTo?: string | null }, now: Date) =>
  entry.kind === "event" && !entry.cancelledAt && !entry.rescheduledTo && isUpcoming(entry, now);

/** The leads' labels, a run of facts joined with " · ". */
const list = (leads: readonly ReminderLead[], words: Words) =>
  leads.map((lead) => labelWords({ reminderLead }, `${lead}`, words)).join(" · ");

/** The leads that will send: the member's own plus an extra, in lead order, none when reminders are off. */
export const effectiveLeads = (choice: RemindChoice, settings: RemindSettings): ReminderLead[] => {
  if (!settings.remindersOn || choice.mode === "mute") return [];
  const extra = choice.mode === "extra" ? choice.leads : [];
  return REMINDER_LEADS.filter((lead) => settings.reminderLeads.includes(lead) || extra.includes(lead));
};

/** What this choice sends, in words ("Email: The evening before, at 18:00 · 1 h before"). */
export const remindSummary = (
  choice: RemindChoice,
  settings: RemindSettings,
  words: Words = ENGLISH,
): string => {
  const t = words.of(connections);
  if (choice.mode === "mute") return t("remind.muted");
  if (!settings.remindersOn) return t("remind.off");
  const leads = effectiveLeads(choice, settings);
  if (!leads.length) return t("remind.nothing");
  return t("remind.email", { when: list(leads, words) });
};
