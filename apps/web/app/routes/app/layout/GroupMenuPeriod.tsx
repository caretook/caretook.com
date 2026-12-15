import type { LucideIcon } from "lucide-react";

import { useLayoutEffect } from "react";
import { useCurrentCarePeriod } from "~/lib/care-periods/currentPeriod.sync";
import { periodName, periodTypeMeta } from "~/lib/care-periods/periodDisplay";
import { useLanguage } from "~/lib/i18n/useText";

/** The group menu's care period: whose group, its name (the button's label and hint), its type and icon. */
export type MenuPeriod = { groupId: string; label: string; type: string; Icon: LucideIcon };

/**
 * Tells the group menu the group's current care period, live (a new period
 * shows without a reload, the day turning over at midnight), in the language
 * on screen; null with none. Renders nothing. Its own chunk, off the /app
 * shell: the period queries and their text load with the screens that list
 * periods, not with every /app page.
 */
export function GroupMenuPeriod({
  groupId,
  timeZone,
  onPeriod,
}: {
  groupId: string;
  timeZone: string | null;
  onPeriod: (period: MenuPeriod | null) => void;
}) {
  const language = useLanguage();
  const period = useCurrentCarePeriod(groupId, timeZone)?.span.period;
  const label = period ? periodName(period, language) : null;
  const type = period?.type ?? null;

  useLayoutEffect(() => {
    onPeriod(label && type ? { groupId, label, type, Icon: periodTypeMeta(type).icon } : null);
  }, [groupId, label, type, onPeriod]);

  // Another group, or the menu gone: before paint, so the old period never shows.
  useLayoutEffect(() => () => onPeriod(null), [onPeriod]);

  return null;
}
