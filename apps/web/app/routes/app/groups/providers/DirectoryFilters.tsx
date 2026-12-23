import type { ReactNode } from "react";
import type { TFunction } from "i18next";
import type { Words } from "@caretook/data/i18n";
import type { DirectoryKind, DirectoryTab } from "~/lib/providers/providerDirectory";
import type {
  AvailableChoices,
  FilterSheetOption,
  FilterSheetSection,
  FilterState,
} from "~/components/ui/filterModel";

import { labelWords, providers } from "@caretook/data/i18n";
import { providerTypes } from "@caretook/data/labels/providers";
import { Users } from "lucide-react";
import { PLAIN_FILL, ProviderTypeIcon } from "~/components/providers";
import { tagOptionMark } from "~/components/tags";
import { SearchFilterBar } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import {
  MEMBER_KIND,
  setQuery,
  tabKinds,
  TAG_SECTION,
  tagSpec,
  TYPE_SECTION,
  typeSpec,
} from "~/lib/providers/providerDirectory";

type Tag = { id: string; name: string; color?: string | null };

/** A kind as the filter names it: "Members", "Clinicians". */
export const kindName = (kind: DirectoryKind, t: TFunction<"providers">, words: Words) =>
  kind === MEMBER_KIND ? t("directory.members") : labelWords({ providerTypes }, kind, words);

/** The sheet's sections: Kind (the tab's own) and, once the group has tags, Tag; both any of, neither has an All. */
const sections = (
  tab: DirectoryTab,
  tags: readonly Tag[],
  t: TFunction<"providers">,
  words: Words,
): FilterSheetSection[] => [
  {
    id: TYPE_SECTION,
    title: t("directory.type"),
    pick: "any",
    options: tabKinds(tab).map((value) => ({
      id: value,
      label: kindName(value, t, words),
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

/** A choice's mark, the one its rows show: a type's icon in its color, the members' plain one, a tag's swatch. */
const optionMark =
  (tab: DirectoryTab, tags: readonly Tag[]) =>
  (sectionId: string, option: FilterSheetOption): ReactNode => {
    const type = sectionId === TYPE_SECTION && tabKinds(tab).find((value) => value === option.id);
    if (type === MEMBER_KIND)
      return (
        <span
          aria-hidden="true"
          data-provider-type={MEMBER_KIND}
          className={`grid size-6 shrink-0 place-items-center rounded-full ${PLAIN_FILL}`}
        >
          <Users className="size-4" />
        </span>
      );
    if (type) return <ProviderTypeIcon decorative type={type} className="size-6" />;
    return tagOptionMark(TAG_SECTION, tags)(sectionId, option);
  };

/**
 * The directory's tools: the shared search and filter bar, its Filter button
 * opening the filter sheet with Kind (the tab's, any of: repeated `?type=`) and, once
 * the group has tags, Tag (any of: repeated `?tag=`). Nothing chosen is all;
 * `count` is how many are listed; `trailing` (View options) ends the row, after Filter.
 */
export function DirectoryFilterRow({
  tab,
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
  tab: DirectoryTab;
  value: string;
  urlQuery: string;
  onChange: (value: string) => void;
  types: readonly DirectoryKind[];
  /** The ids of the tags filtering the list, the ones the group has (`activeTag`). */
  tags: readonly string[];
  /** The group's tags, A to Z: none, no Tag section. */
  groupTags: readonly Tag[];
  /** How many are listed (current, past and the home). */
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
        sections: sections(tab, groupTags, t, words),
        specs: [typeSpec(tab), tagSpec(groupTags.map((tag) => tag.id))],
        state,
        count,
        noun: "providers",
        available,
        optionIcon: optionMark(tab, groupTags),
      }}
    />
  );
}
