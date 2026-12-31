import type { CalendarCardProps } from "./calendarPage";

import { connections } from "@caretook/data/i18n";
import { useId } from "react";
import { SettingsCard } from "~/components/settings";
import { CheckField, ToggleField } from "~/components/ui";
import { FIELD_LABEL } from "~/components/ui/styles";
import { CalendarSaveLine } from "./CalendarSaveLine";
import { leadChoices, leadsCapNote, withLead } from "~/lib/calendars/reminderChoices";
import { useReminderPush } from "~/lib/calendars/useReminderPush";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { useCalendarSave } from "./useCalendarSave";

/**
 * Reminders for this group: emails on or off, with up to three lead times
 * (the preset is the evening before and 1 h before); a ping when doses are
 * due, and one when they aren't marked an hour later; and a note that todos
 * reach their assignee. The member's own, viewers included; saved as soon as
 * it's changed, and kept on this device offline (useCalendarSave). While any
 * is on, a switch also sends them to the device in hand (useReminderPush):
 * the device's, so it covers every group, and shown only where the device
 * can. A browser that never can says so once a dose ping is on, as those come
 * no other way.
 * `alone`: the page's only card, under a page title that already says
 * Reminders (the easy roles' page), so it has no heading of its own.
 */
export function RemindersCard({
  groupId,
  userId,
  settings,
  alone = false,
}: CalendarCardProps & { alone?: boolean }) {
  const t = useText(connections);
  const words = useWords();
  const { status, save } = useCalendarSave(userId, groupId);
  const capId = useId();
  const leads = settings?.reminderLeads ?? [];
  const push = useReminderPush(userId);
  // Every reminder the device switch delivers: dose pings need no emails.
  const dosesOn = !!settings && (settings.doseDueOn || settings.doseUnmarkedOn);
  const anyOn = dosesOn || !!settings?.remindersOn;

  return (
    <SettingsCard id="reminders" title={alone ? undefined : t("calendar.reminders.title")}>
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
          <div className="flex flex-col gap-2" data-dose-reminders="">
            <p className="text-muted text-sm">{t("calendar.reminders.doses.note")}</p>
            <ToggleField
              label={t("calendar.reminders.doses.due")}
              checked={settings.doseDueOn}
              onChange={(event) => save({ doseDueOn: event.target.checked })}
            />
            <ToggleField
              label={t("calendar.reminders.doses.unmarked")}
              checked={settings.doseUnmarkedOn}
              onChange={(event) => save({ doseUnmarkedOn: event.target.checked })}
            />
          </div>
          {dosesOn && push.state === "unsupported" && (
            <p className="text-sm" data-reminders-no-push="">
              {t("calendar.reminders.push.unsupported")}
            </p>
          )}
          {anyOn && push.state !== "hidden" && push.state !== "unsupported" && push.state !== "checking" && (
            <ToggleField
              label={t("calendar.reminders.push.on")}
              checked={push.state === "on"}
              busy={push.busy}
              disabled={push.state === "blocked"}
              help={t(
                push.state === "blocked" ? "calendar.reminders.push.blocked" : "calendar.reminders.push.note",
              )}
              error={push.problem ? t(`calendar.reminders.push.${push.problem}`) : undefined}
              data-reminders-push=""
              onChange={(event) => (event.target.checked ? push.turnOn() : push.turnOff())}
            />
          )}
          <p className="text-muted text-sm" data-reminders-todos="">
            {t("calendar.reminders.todosNote")}
          </p>
        </>
      )}
      {settings && <CalendarSaveLine status={status} />}
    </SettingsCard>
  );
}
