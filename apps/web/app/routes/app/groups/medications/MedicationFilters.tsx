import type { TFunction } from "i18next";
import type { Words } from "@caretook/data/i18n";
import type { MedicationStatus, MedicationType } from "@caretook/data/schema";
import type {
  AvailableChoices,
  FilterSheetSection,
  FilterState,
  ListChoiceSpec,
} from "~/components/ui/filterModel";

import { labelWords, medicationPages } from "@caretook/data/i18n";
import { medicationStatus } from "@caretook/data/labels/medications";
import { medicationType } from "@caretook/data/labels/medicationTypes";
import { MEDICATION_STATUSES, TAG_PARAM } from "@caretook/data/schema";
import { tagOptionMark } from "~/components/tags";
import { SearchFilterBar } from "~/components/ui";
import {
  setQuery,
  STATUS_PARAM,
  TAG_SECTION,
  TYPE_PARAM,
  TYPE_SECTION,
} from "~/lib/medications/medicationList";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { MEDICATION_TYPES } from "@caretook/data/domain";

type Tag = { id: string; name: string; color?: string | null };

const STATUS_SECTION = "status";

/** Where each section lives in the URL: Status one (`?status=`), Type and Tag any (repeated `?type=`, `?tag=`). */
const specs = (tags: readonly Tag[]): ListChoiceSpec[] => [
  { section: STATUS_SECTION, param: STATUS_PARAM, pick: "one", values: MEDICATION_STATUSES },
  { section: TYPE_SECTION, param: TYPE_PARAM, pick: "any", values: MEDICATION_TYPES },
  { section: TAG_SECTION, param: TAG_PARAM, pick: "any", values: tags.map((tag) => tag.id) },
];

/** The sheet's sections: Status, Type and, once the group has tags, Tag; none has an All. */
const sections = (
  tags: readonly Tag[],
  t: TFunction<"medicationPages">,
  words: Words,
): FilterSheetSection[] => [
  {
    id: STATUS_SECTION,
    title: t("list.status"),
    pick: "one",
    options: MEDICATION_STATUSES.map((s) => ({ id: s, label: labelWords({ medicationStatus }, s, words) })),
  },
  {
    id: TYPE_SECTION,
    title: t("list.type"),
    pick: "any",
    options: MEDICATION_TYPES.map((v) => ({ id: v, label: labelWords({ medicationType }, v, words) })),
  },
  ...(tags.length === 0
    ? []
    : [
        {
          id: TAG_SECTION,
          title: t("list.tag"),
          pick: "any" as const,
          options: tags.map((tag) => ({ id: tag.id, label: tag.name })),
        },
      ]),
];

/**
 * The list's tools: the shared search and filter bar, its Filter button
 * opening the filter sheet with Status (one: `?status=`), Type (any of:
 * repeated `?type=`) and, once the group has tags, Tag (any of: repeated
 * `?tag=`). Nothing chosen is all; `count` is the rows listed.
 */
export function MedicationFilterRow({
  value,
  urlQuery,
  onChange,
  status,
  types,
  tags = [],
  groupTags = [],
  count,
  available,
}: {
  value: string;
  urlQuery: string;
  onChange: (value: string) => void;
  status: MedicationStatus | null;
  types: readonly MedicationType[];
  /** The ids of the tags filtering the list, the ones the group has (`activeTag`). */
  tags?: readonly string[];
  /** The group's tags, A to Z: none, no Tag section. */
  groupTags?: readonly Tag[];
  /** The medications listed (current and stopped). */
  count: number;
  /** The choices that would show something; the open sheet calls it. */
  available?: () => AvailableChoices;
}) {
  const t = useText(medicationPages);
  const words = useWords();
  const state: FilterState = {
    chosen: {
      ...(status ? { [STATUS_SECTION]: [status] } : {}),
      ...(types.length ? { [TYPE_SECTION]: types } : {}),
      ...(tags.length ? { [TAG_SECTION]: tags } : {}),
    },
  };
  return (
    <SearchFilterBar
      searchLabel={t("list.search")}
      placeholder={t("list.placeholder")}
      value={value}
      urlQuery={urlQuery}
      onChange={onChange}
      withQuery={setQuery}
      sheet={{
        title: t("list.filter"),
        sections: sections(groupTags, t, words),
        specs: specs(groupTags),
        state,
        count,
        noun: "medications",
        available,
        optionIcon: tagOptionMark(TAG_SECTION, groupTags),
      }}
    />
  );
}
