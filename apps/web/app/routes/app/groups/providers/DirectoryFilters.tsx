import type { ReactNode } from "react";
import type { TFunction } from "i18next";
import type { Words } from "@caretook/data/i18n";
import type { LucideIcon } from "lucide-react";
import type { ContactSide, DirectoryKind, KindWords } from "~/lib/providers/providerDirectory";
import type {
  AvailableChoices,
  FilterSheetOption,
  FilterSheetSection,
  FilterState,
} from "~/components/ui/filterModel";

import { labelWords, providers } from "@caretook/data/i18n";
import { filterName } from "@caretook/data/labels/filters";
import { providerType, providerTypes } from "@caretook/data/labels/providers";
import { CircleQuestionMark, Map as MapIcon, UserRound, Users } from "lucide-react";
import { PLAIN_FILL, ProviderTypeIcon } from "~/components/providers";
import { tagOptionMark } from "~/components/tags";
import { SearchFilterBar } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import {
  CONTACT_SIDES,
  DIRECTORY_KINDS,
  isProviderType,
  MEMBER_KIND,
  setQuery,
  SIDE_SECTION,
  sideSpec,
  TAG_SECTION,
  tagSpec,
  TYPE_SECTION,
  typeSpec,
  UNSET_KIND,
} from "~/lib/providers/providerDirectory";

type Tag = { id: string; name: string; color?: string | null };

/** A kind as the filter names it: "Members", "Clinicians". */
export const kindName = (kind: DirectoryKind, t: TFunction<"providers">, words: Words) =>
  kind === MEMBER_KIND
    ? t("directory.members")
    : labelWords({ providerTypes }, kind === UNSET_KIND ? "person" : kind, words);

/** What a search finds a kind by: its name, of one and of several ("Pharmacy Pharmacies"). */
export const kindSearchWords =
  (t: TFunction<"providers">, words: Words): KindWords =>
  (kind) =>
    kind === MEMBER_KIND || kind === UNSET_KIND
      ? kindName(kind, t, words)
      : `${labelWords({ providerType }, kind, words)} ${kindName(kind, t, words)}`;

/** The sheet's sections: Show (people or places), Kind and, once the group has tags, Tag; none has an All. */
const sections = (tags: readonly Tag[], t: TFunction<"providers">, words: Words): FilterSheetSection[] => [
  {
    id: SIDE_SECTION,
    title: labelWords({ filterName }, "show", words),
    pick: "one",
    options: CONTACT_SIDES.map((side) => ({ id: side, label: t(`directory.all.${side}`) })),
  },
  {
    id: TYPE_SECTION,
    title: t("directory.type"),
    pick: "any",
    options: DIRECTORY_KINDS.map((value) => ({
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

/** The marks of the choices that are no one type's. Places' is a map, as a pin is a place whose kind isn't set. */
const PLAIN_MARKS: Partial<Record<string, LucideIcon>> = {
  people: UserRound,
  places: MapIcon,
  [MEMBER_KIND]: Users,
  [UNSET_KIND]: CircleQuestionMark,
};

/** A choice's mark: a type's icon in its color, as its rows show it; the rest a plain one; a tag's swatch. */
const optionMark =
  (tags: readonly Tag[]) =>
  (sectionId: string, option: FilterSheetOption): ReactNode => {
    if (sectionId === TAG_SECTION) return tagOptionMark(TAG_SECTION, tags)(sectionId, option);
    const Plain = PLAIN_MARKS[option.id];
    if (Plain)
      return (
        <span
          aria-hidden="true"
          data-provider-type={option.id}
          className={`grid size-6 shrink-0 place-items-center rounded-full ${PLAIN_FILL}`}
        >
          <Plain className="size-4" />
        </span>
      );
    return isProviderType(option.id) ? (
      <ProviderTypeIcon decorative type={option.id} className="size-6" />
    ) : null;
  };

/**
 * The directory's tools: the shared search and filter bar, its Filter button
 * opening the filter sheet with Show (people or places, `?tab=`), Kind (any of: repeated `?type=`) and, once
 * the group has tags, Tag (any of: repeated `?tag=`). Nothing chosen is all;
 * `count` is how many are listed; `trailing` (View options) ends the row, after Filter.
 */
export function DirectoryFilterRow({
  side,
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
  side: ContactSide | null;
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
      ...(side ? { [SIDE_SECTION]: [side] } : {}),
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
        specs: [sideSpec, typeSpec, tagSpec(groupTags.map((tag) => tag.id))],
        state,
        count,
        noun: "providers",
        available,
        optionIcon: optionMark(groupTags),
      }}
    />
  );
}
