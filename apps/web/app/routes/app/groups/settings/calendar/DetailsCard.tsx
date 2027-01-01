import type { GoogleNamed } from "~/lib/calendars/useGoogleStatus";
import type { CalendarCardProps } from "./calendarPage";

import { connections, consents } from "@caretook/data/i18n";
import { SettingsCard } from "~/components/settings";
import { ToggleField } from "~/components/ui";
import { formatDayFirst } from "~/lib/core/format";
import { detailsConsentChange } from "~/lib/calendars/calendarSettings";
import { useLanguage, useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { CalendarSaveLine } from "./CalendarSaveLine";
import { detailsCardState, detailsExplained, detailsStaleNote } from "./calendarPage";
import { useCalendarSave } from "./useCalendarSave";

/**
 * Details outside Caretook: the member's consent to titles, places and
 * providers in their emails, feed and Google calendar, for this group.
 * Saved as soon as it's switched; offline it's kept on this device and sent
 * when the page next loads online and signed in. Disabled, with a note, while the group's
 * owners keep details private.
 */
export function DetailsCard({
  groupId,
  userId,
  settings,
  allowed,
  recipient,
  google,
}: CalendarCardProps & { allowed: boolean | null; recipient: string; google: GoogleNamed }) {
  const t = useText(connections);
  const consent = useText(consents);
  const words = useWords();
  const language = useLanguage();
  const agreedOn = (iso: string) => formatDayFirst(iso, "day", undefined, language);
  const state = detailsCardState({ settings, allowed, words });
  const { status, save } = useCalendarSave(userId, groupId);

  return (
    <SettingsCard id="details-outside" title={t("calendar.details.title")}>
      <p className="text-muted text-sm">{detailsExplained(recipient, google, words)}</p>
      {state.kind === "unknown" ? (
        <p className="text-sm" data-details-unknown="">
          {t("calendar.details.unknown")}
        </p>
      ) : (
        <>
          <ToggleField
            label={t("calendar.details.toggle")}
            help={consent("calendarDetails")}
            checked={state.on}
            disabled={state.disabled}
            data-details-consent=""
            onChange={(event) => save(detailsConsentChange(event.target.checked))}
          />
          {state.note && (
            <p className="text-sm" data-details-forbidden="">
              {state.note}
            </p>
          )}
          {state.stale && settings?.detailsConsentAt && (
            <p className="text-sm" data-details-stale="">
              {detailsStaleNote(agreedOn(settings.detailsConsentAt), words)}
            </p>
          )}
          {state.on && settings?.detailsConsentAt && (
            <p className="text-muted text-sm" data-details-agreed="">
              {t("calendar.details.agreed", { date: agreedOn(settings.detailsConsentAt) })}
            </p>
          )}
        </>
      )}
      {state.kind !== "unknown" && <CalendarSaveLine status={status} />}
    </SettingsCard>
  );
}
