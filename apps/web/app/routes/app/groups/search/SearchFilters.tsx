import type { ReactNode } from "react";
import type { FilterSheetSection, ListChoiceSpec } from "~/components/ui";
import type { PeriodChoice } from "~/lib/care-periods/periodSearch";

import { search as searchText } from "@caretook/data/i18n";
import { useNavigate } from "react-router";
import { tagOptionMark } from "~/components/tags";
import { SheetFilterBar, useLatestSearch } from "~/components/ui";
import { choiceText } from "~/lib/care-periods/periodSearch";
import { useText } from "~/lib/i18n/useText";
import { SEARCH_PERIOD_PARAM, SEARCH_TAG_PARAM } from "~/lib/search/urls";

type Tag = { id: string; name: string; color?: string | null };

const PERIOD_SECTION = "period";
const TAG_SECTION = "tag";

/**
 * The search page's tools: its field (`form`), then the shared Filter button,
 * sheet and removable chips (`SheetFilterBar`), as on every list. When
 * (`?period=`) is one of the care periods, newest first, offered only with
 * text: it narrows the search to the entries within its dates, which a line
 * says while it's on. Tag (`?tag=`) is one of the group's tags: it narrows
 * every section, and with no text lists all it's on.
 */
export function SearchFilters({
  form,
  text,
  periods,
  period,
  tags,
  tag,
  count,
}: {
  /** The search field. */
  form: ReactNode;
  /** There's text to search for. */
  text: boolean;
  periods: readonly PeriodChoice[];
  /** The care period on, while it's one of `periods`. */
  period: PeriodChoice | null;
  /** The group's tags, A to Z. */
  tags: readonly Tag[];
  /** The tag on, by id, while it's one of `tags`. */
  tag: string | null;
  /** How many results there are, or null with nothing searched or chosen. */
  count: number | null;
}) {
  const t = useText(searchText);
  const navigate = useNavigate();
  const latestSearch = useLatestSearch();
  const when = text ? periods : [];
  const sections: FilterSheetSection[] = [
    {
      id: PERIOD_SECTION,
      title: t("period.label"),
      pick: "one" as const,
      options: when.map((choice) => ({ id: choice.id, label: choiceText(choice) })),
    },
    {
      id: TAG_SECTION,
      title: t("tags.legend"),
      pick: "one" as const,
      options: tags.map(({ id, name }) => ({ id, label: name })),
    },
  ].filter((section) => section.options.length > 0);
  const specs: ListChoiceSpec[] = [
    { section: PERIOD_SECTION, param: SEARCH_PERIOD_PARAM, pick: "one", values: when.map((c) => c.id) },
    { section: TAG_SECTION, param: SEARCH_TAG_PARAM, pick: "one", values: tags.map((c) => c.id) },
  ];
  const periodOn = text ? period : null;
  return (
    <div className="space-y-1.5">
      <SheetFilterBar
        form={form}
        sheet={{
          title: t("filter"),
          sections,
          specs,
          state: {
            chosen: {
              ...(periodOn ? { [PERIOD_SECTION]: [periodOn.id] } : {}),
              ...(tag ? { [TAG_SECTION]: [tag] } : {}),
            },
          },
          count,
          noun: "items",
          optionIcon: tagOptionMark(TAG_SECTION, tags),
        }}
        go={(change) =>
          void navigate({ search: change(latestSearch()) }, { replace: true, preventScrollReset: true })
        }
        className=""
      />
      {periodOn && (
        <p className="text-muted text-sm" data-search-period-help="">
          {t("period.help")}
        </p>
      )}
    </div>
  );
}
