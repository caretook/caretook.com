import type { ProblemReportDetails } from "@caretook/data/domain";
import type { ReactNode } from "react";

import { problemReport } from "@caretook/data/i18n";
import { useId } from "react";
import { TITLE_SUB } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";

/** Everything that goes with a report's words, so the sender sees it all first. */
export function ReportDetails({ details }: { details: ProblemReportDetails }) {
  const t = useText(problemReport);
  const titleId = useId();
  const { sync, errorCodes } = details;
  const shown: Record<keyof ProblemReportDetails, ReactNode> = {
    appVersion: details.appVersion,
    screen: details.screen,
    browser: details.browser ?? t("details.unknown"),
    os: details.os ?? t("details.unknown"),
    online: t(details.online ? "details.yes" : "details.no"),
    sync: t("details.syncWaiting", { state: t(`details.state.${sync.state}`), count: sync.waiting }),
    errorCodes: errorCodes.length ? errorCodes.join(", ") : t("details.none"),
  };
  return (
    <section aria-labelledby={titleId} className="space-y-1">
      <h3 id={titleId} className={TITLE_SUB}>
        {t("details.title")}
      </h3>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
        {(Object.keys(shown) as (keyof ProblemReportDetails)[]).map((name) => (
          <div key={name} className="contents">
            <dt className="text-muted">{t(`details.${name}`)}</dt>
            <dd className="break-all" data-report-detail={name}>
              {shown[name]}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
