import type { TFunction } from "i18next";
import type { Words } from "@caretook/data/i18n";
import type { MedicationStatus, MedicationType } from "@caretook/data/schema";
import type { FilterMenuProps, FilterSection } from "~/components/ui";

import { labelWords, medicationPages } from "@caretook/data/i18n";
import { medicationStatus } from "@caretook/data/labels/medications";
import { medicationType } from "@caretook/data/labels/medicationTypes";
import { MEDICATION_STATUSES } from "@caretook/data/schema";
import { SearchFilterBar } from "~/components/ui";
import {
  clearFilters,
  clearStatus,
  clearTag,
  clearType,
  setQuery,
  setStatus,
  setTag,
  setType,
} from "~/lib/medications/medicationList";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { MEDICATION_TYPES } from "@caretook/data/domain";

type Tag = { id: string; name: string };

/**
 * The list's tools: the shared search and filter bar. The menu has Status
 * (All, or one status: `?status=`), Type (All types, or one: `?type=`) and,
 * once the group has tags, Tag (All tags, or one: `?tag=`); each choice
 * changes only its own parameter, and Clear filters resets them all but
 * keeps the search.
 */
export function MedicationFilterRow({
  value,
  urlQuery,
  onChange,
  status,
  type,
  tag = null,
  tags = [],
}: {
  value: string;
  urlQuery: string;
  onChange: (value: string) => void;
  status: MedicationStatus | null;
  type: MedicationType | null;
  /** The tag filtering the list, if the group has it (`activeTag`). */
  tag?: string | null;
  /** The group's tags, A to Z: none, no Tag section. */
  tags?: readonly Tag[];
}) {
  const t = useText(medicationPages);
  const words = useWords();
  return (
    <SearchFilterBar
      searchLabel={t("list.search")}
      value={value}
      urlQuery={urlQuery}
      onChange={onChange}
      withQuery={setQuery}
      filters={(search) => medicationFilterMenu(search, status, type, tag, tags, t, words)}
    />
  );
}

const tagSection = (
  search: string,
  tag: string | null,
  tags: readonly Tag[],
  t: TFunction<"medicationPages">,
): FilterSection[] =>
  tags.length === 0
    ? []
    : [
        {
          id: "tag",
          title: t("list.tag"),
          current: tag ?? "all",
          defaultId: "all",
          options: [
            { id: "all", label: t("list.allTags"), search: clearTag(search) },
            ...tags.map((t) => ({ id: t.id, label: t.name, search: setTag(search, t.id) })),
          ],
        },
      ];

/** The Filter menu's data for the list: its sections and where Clear filters goes. */
const medicationFilterMenu = (
  search: string,
  status: MedicationStatus | null,
  type: MedicationType | null,
  tag: string | null,
  tags: readonly Tag[],
  t: TFunction<"medicationPages">,
  words: Words,
): FilterMenuProps => ({
  label: t("list.filter"),
  clear: clearFilters(search),
  sections: [
    {
      id: "status",
      title: t("list.status"),
      current: status ?? "all",
      defaultId: "all",
      options: [
        { id: "all", label: t("list.all"), search: clearStatus(search) },
        ...MEDICATION_STATUSES.map((s) => ({
          id: s,
          label: labelWords({ medicationStatus }, s, words),
          search: setStatus(search, s),
        })),
      ],
    },
    {
      id: "type",
      title: t("list.type"),
      current: type ?? "all",
      defaultId: "all",
      options: [
        { id: "all", label: t("list.allTypes"), search: clearType(search) },
        ...MEDICATION_TYPES.map((value) => ({
          id: value,
          label: labelWords({ medicationType }, value, words),
          search: setType(search, value),
        })),
      ],
    },
    ...tagSection(search, tag, tags, t),
  ],
});
