import type { TFunction } from "i18next";
import type { Words } from "@caretook/data/i18n";
import type { ProviderType } from "@caretook/data/schema";
import type { FilterMenuProps, FilterSection } from "~/components/ui";

import { labelWords, providers } from "@caretook/data/i18n";
import { providerTypes } from "@caretook/data/labels/providers";
import { PROVIDER_TYPES } from "@caretook/data/schema";
import { SearchFilterBar } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import {
  clearFilters,
  clearTag,
  clearType,
  setQuery,
  setTag,
  setType,
} from "~/lib/providers/providerDirectory";

type Tag = { id: string; name: string };

/**
 * The directory's tools: the shared search and filter bar. Type (All, or one
 * type: `?type=`), then Tag (All tags, or one: `?tag=`) once the group has
 * tags; Clear filters resets both and keeps the search.
 */
export function DirectoryFilterRow({
  value,
  urlQuery,
  onChange,
  type,
  tag,
  tags,
}: {
  value: string;
  urlQuery: string;
  onChange: (value: string) => void;
  type: ProviderType | null;
  /** The tag filtering the list, if the group has it (`activeTag`). */
  tag: string | null;
  /** The group's tags, A to Z: none, no Tag section. */
  tags: readonly Tag[];
}) {
  const t = useText(providers);
  const words = useWords();
  return (
    <SearchFilterBar
      searchLabel={t("directory.search")}
      value={value}
      urlQuery={urlQuery}
      onChange={onChange}
      withQuery={setQuery}
      filters={(search) => directoryFilterMenu(search, type, tag, tags, t, words)}
    />
  );
}

const tagSection = (
  search: string,
  tag: string | null,
  tags: readonly Tag[],
  t: TFunction<"providers">,
): FilterSection[] =>
  tags.length === 0
    ? []
    : [
        {
          id: "tag",
          title: t("directory.tag"),
          current: tag ?? "all",
          defaultId: "all",
          options: [
            { id: "all", label: t("directory.allTags"), search: clearTag(search) },
            ...tags.map(({ id, name }) => ({ id, label: name, search: setTag(search, id) })),
          ],
        },
      ];

const directoryFilterMenu = (
  search: string,
  type: ProviderType | null,
  tag: string | null,
  tags: readonly Tag[],
  t: TFunction<"providers">,
  words: Words,
): FilterMenuProps => ({
  label: t("directory.filter"),
  clear: clearFilters(search),
  sections: [
    {
      id: "type",
      title: t("directory.type"),
      current: type ?? "all",
      defaultId: "all",
      options: [
        { id: "all", label: t("directory.allTypes"), search: clearType(search) },
        ...PROVIDER_TYPES.map((value) => ({
          id: value,
          label: labelWords({ providerTypes }, value, words),
          search: setType(search, value),
        })),
      ],
    },
    ...tagSection(search, tag, tags, t),
  ],
});
