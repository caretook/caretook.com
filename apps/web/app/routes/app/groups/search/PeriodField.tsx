import type { PeriodChoice } from "~/lib/care-periods/periodSearch";
import type { SearchItemType } from "@caretook/data/schema";

import { useNavigate } from "react-router";
import { search } from "@caretook/data/i18n";
import { Field } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { choiceText } from "~/lib/care-periods/periodSearch";
import { useText } from "~/lib/i18n/useText";

const ANY_TIME = "";

/**
 * "When": any time, or one of the group's care periods, newest first. A
 * period narrows the search to the entries within its dates (the current
 * one's up to now); it's kept in the URL (`?period=`), replacing the
 * history entry as the text does, so Back and a reload keep it.
 */
export function PeriodField({
  groupId,
  q,
  all,
  tag,
  choices,
  current,
}: {
  groupId: string;
  q: string;
  all: SearchItemType | null;
  tag: string | null;
  choices: readonly PeriodChoice[];
  current: PeriodChoice | null;
}) {
  const t = useText(search);
  const navigate = useNavigate();
  return (
    <Field label={t("period.label")} help={current ? t("period.help") : undefined}>
      {(control) => (
        <select
          {...control}
          className="select select-sm w-full sm:w-auto"
          value={current?.id ?? ANY_TIME}
          data-search-period
          onChange={(e) => {
            const period = e.currentTarget.value || null;
            void navigate(appUrls.search(groupId, q, { all, period, tag }), {
              replace: true,
              preventScrollReset: true,
            });
          }}
        >
          <option value={ANY_TIME}>{t("period.any")}</option>
          {choices.map((choice) => (
            <option key={choice.id} value={choice.id}>
              {choiceText(choice)}
            </option>
          ))}
        </select>
      )}
    </Field>
  );
}
