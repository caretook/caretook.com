import type { ReactNode } from "react";
import type { TFunction } from "i18next";
import type { Words } from "@caretook/data/i18n";
import type { ProviderType } from "@caretook/data/schema";
import type {
  AvailableChoices,
  FilterSheetOption,
  FilterSheetSection,
  FilterState,
} from "~/components/ui/filterModel";

import { labelWords, providers } from "@caretook/data/i18n";
import { providerTypes } from "@caretook/data/labels/providers";
import { PROVIDER_TYPES } from "@caretook/data/schema";
import { ProviderTypeIcon } from "~/components/providers";
import { tagOptionMark } from "~/components/tags";
import { SearchFilterBar } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { setQuery, TAG_SECTION, tagSpec, TYPE_SECTION, TYPE_SPEC } from "~/lib/providers/providerDirectory";

type Tag = { id: string; name: string; color?: string | null };

/** The sheet's sections: Type and, once the group has tags, Tag; both any of, neither has an All. */
const sections = (tags: readonly Tag[], t: TFunction<"providers">, words: Words): FilterSheetSection[] => [
  {
    id: TYPE_SECTION,
    title: t("directory.type"),
    pick: "any",
    options: PROVIDER_TYPES.map((value) => ({
      id: value,
      label: labelWords({ providerTypes }, value, words),
    })),
  },
  ...(tags.length === 0
    ? []
    : [
        {
          id: TAG_SECTION,
          title: t("directory.tag"),
          pick: "any" as const,
          options: tags.map((tag) => ({ id: tag.id, label: tag.name })),
        },
      ]),
];

/** A choice's mark, the one its rows show: a type's icon in its color, a tag's swatch. */
const optionMark =
  (tags: readonly Tag[]) =>
  (sectionId: string, option: FilterSheetOption): ReactNode => {
    const type = sectionId === TYPE_SECTION && PROVIDER_TYPES.find((value) => value === option.id);
    if (type) return <ProviderTypeIcon decorative type={type} className="size-6" />;
    return tagOptionMark(TAG_SECTION, tags)(sectionId, option);
  };

/**
 * The directory's tools: the shared search and filter bar, its Filter button
 * opening the filter sheet with Type (any of: repeated `?type=`) and, once
 * the group has tags, Tag (any of: repeated `?tag=`). Nothing chosen is all;
 * `count` is the providers listed; `trailing` (View options) ends the row, after Filter.
 */
export function DirectoryFilterRow({
  value,
  urlQuery,
  onChange,
  types,
  tags,
  groupTags,
  count,
  available,
  trailing,
}: {
  value: string;
  urlQuery: string;
  onChange: (value: string) => void;
  types: readonly ProviderType[];
  /** The ids of the tags filtering the list, the ones the group has (`activeTag`). */
  tags: readonly string[];
  /** The group's tags, A to Z: none, no Tag section. */
  groupTags: readonly Tag[];
  /** The providers listed (current and past). */
  count: number;
  /** The choices that would show something; the open sheet calls it. */
  available?: () => AvailableChoices;
  /** The row's last control, after Filter. */
  trailing?: ReactNode;
}) {
  const t = useText(providers);
  const words = useWords();
  const state: FilterState = {
    chosen: {
      ...(types.length ? { [TYPE_SECTION]: types } : {}),
      ...(tags.length ? { [TAG_SECTION]: tags } : {}),
    },
  };
  return (
    <SearchFilterBar
      searchLabel={t("directory.search")}
      placeholder={t("directory.placeholder")}
      value={value}
      urlQuery={urlQuery}
      onChange={onChange}
      withQuery={setQuery}
      trailing={trailing}
      sheet={{
        title: t("directory.filter"),
        sections: sections(groupTags, t, words),
        specs: [TYPE_SPEC, tagSpec(groupTags.map((tag) => tag.id))],
        state,
        count,
        noun: "providers",
        available,
        optionIcon: optionMark(groupTags),
      }}
    />
  );
}
