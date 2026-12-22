import type { ReactNode } from "react";
import type { LocalCarePeriod } from "~/lib/care-periods/carePeriods.sync";

import { Badge, DetailHeader, STATUS_TONE } from "~/components/ui";
import { useLanguage, useText } from "~/lib/i18n/useText";
import { carePeriods } from "@caretook/data/i18n";
import { periodTitle, periodTypeMeta, periodTypeText } from "~/lib/care-periods/periodDisplay";

/**
 * The period's header (`DetailHeader`): its title with a Now badge while
 * it's where care is, and the type's full name unless the title is just that.
 *
 * - `editors`: who is editing the notes now (avatars).
 * - `actions`: Edit (the edit sheet) and Delete in a ⋯, for writers.
 */
export function PeriodHeader({
  period,
  current,
  editors,
  actions,
}: {
  period: LocalCarePeriod;
  /** The latest period on the track: where care is now. */
  current: boolean;
  editors?: ReactNode;
  actions?: ReactNode;
}) {
  const t = useText(carePeriods);
  const language = useLanguage();
  const meta = periodTypeMeta(period.type);
  const title = periodTitle(period, language);
  const type = periodTypeText(period.type, language);
  return (
    <DetailHeader
      icon={meta.icon}
      tone={current ? "primary" : "muted"}
      title={title}
      badges={current && <Badge tone={STATUS_TONE.current}>{t("now")}</Badge>}
      details={type !== title && type}
      detailsProps={{ "data-period-type": "" }}
      editors={editors}
      actions={actions}
    />
  );
}
