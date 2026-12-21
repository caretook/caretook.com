import type { CalendarCardProps } from "./calendarPage";

import { connections } from "@caretook/data/i18n";
import { useId } from "react";
import { SettingsCard } from "~/components/settings";
import { CheckField, ToggleField } from "~/components/ui";
import { FIELD_LABEL } from "~/components/ui/styles";
import { CalendarSaveLine } from "./CalendarSaveLine";
import { leadChoices, leadsCapNote, withLead } from "~/lib/calendars/reminderChoices";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { useCalendarSave } from "./useCalendarSave";

/**
 * Reminder emails for this group: on or off, and up to three lead times
 * (the preset is the evening before and 1 h before), with a note that
 * todos reach their assignee. The member's own, viewers included; saved as
 * soon as it's changed, and kept on this device offline (useCalendarSave).
 */
export function RemindersCard({ groupId, userId, settings }: CalendarCardProps) {
  const t = useText(connections);
  const words = useWords();
  const { status, save } = useCalendarSave(userId, groupId);
  const capId = useId();
  const leads = settings?.reminderLeads ?? [];

  return (
    <SettingsCard id="reminders" title={t("calendar.reminders.title")}>
      <p className="text-muted text-sm">{t("calendar.reminders.explained")}</p>
      {!settings ? (
        <p className="text-sm" data-reminders-unknown="">
          {t("calendar.reminders.unknown")}
        </p>
      ) : (
        <>
          <ToggleField
            label={t("calendar.reminders.on")}
            checked={settings.remindersOn}
            data-reminders-on=""
            onChange={(event) => save({ remindersOn: event.target.checked })}
          />
          {settings.remindersOn && (
            <fieldset className="flex flex-col gap-2" aria-describedby={capId} data-reminder-leads="">
              <legend className={FIELD_LABEL}>{t("calendar.reminders.when")}</legend>
              {leadChoices(leads, words).map((choice) => (
                <CheckField
                  key={choice.lead}
                  label={choice.label}
                  checked={choice.checked}
                  disabled={choice.disabled}
                  onChange={(event) =>
                    save({ reminderLeads: withLead(leads, choice.lead, event.target.checked) })
                  }
                />
              ))}
              <p id={capId} className="text-muted text-sm">
                {leadsCapNote(words)}
              </p>
            </fieldset>
          )}
          <p className="text-muted text-sm" data-reminders-todos="">
            {t("calendar.reminders.todosNote")}
          </p>
        </>
      )}
      <CalendarSaveLine status={status} />
    </SettingsCard>
  );
}
