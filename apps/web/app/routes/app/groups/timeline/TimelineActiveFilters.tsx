import type { TimelineEntryKind } from "@caretook/data/schema";
import type {
  ActiveExtraChip,
  ActiveFilterChip,
  FilterChange,
  FilterSheetSection,
  FilterState,
} from "~/components/ui";
import type { LocalQuery } from "~/lib/timeline/timeline.sync";
import type { Computed } from "~/lib/sync/deviceRow";
import type { TimelineSectionData } from "./timelineFilterSections";

import { CalendarRange, Tag } from "lucide-react";
import { ActiveFilters, ICON_SM } from "~/components/ui";
import { useGroup } from "~/lib/app-shell/group";
import { useMemberLookOf } from "~/lib/care-groups/useMemberLooks";
import { useWords } from "~/lib/i18n/useWords";
import { useLiveQuery } from "~/lib/sync";
import { KIND_META } from "~/lib/timeline/entryDisplay";
import { useGroupEntryContacts, useGroupTypedNames } from "~/lib/timeline/entryMembers.sync";
import {
  INVOLVED_SECTION,
  KIND_SECTION,
  LOGGED_BY_SECTION,
  SYMPTOM_SECTION,
  TAG_SECTION,
  VITAL_SECTION,
  WHEN_SECTION,
} from "~/lib/timeline/timelineFilterSet";
import { timelineFilterSections } from "./timelineFilterSections";

const NO_COUNT: Computed<{ count: number }>[] = [];

/** A choice chip's icon: its kind's (a vital or symptom type takes its kind's), a tag's, When's. */
const chipIcon = ({ sectionId, optionId }: Extract<ActiveFilterChip, { type: "choice" }>) => {
  const kind =
    sectionId === KIND_SECTION
      ? optionId
      : sectionId === VITAL_SECTION
        ? "vital"
        : sectionId === SYMPTOM_SECTION
          ? "symptom"
          : null;
  const Icon =
    kind && kind in KIND_META
      ? KIND_META[kind as TimelineEntryKind].Icon
      : sectionId === TAG_SECTION
        ? Tag
        : sectionId === WHEN_SECTION
          ? CalendarRange
          : null;
  return Icon && <Icon className={`${ICON_SM} shrink-0`} aria-hidden="true" />;
};

/** The people sections' options wearing each member's look (a typed name stays neutral). */
const withLooks = (
  sections: FilterSheetSection[],
  lookOf: ReturnType<typeof useMemberLookOf>,
): FilterSheetSection[] =>
  sections.map((section) =>
    section.people
      ? {
          ...section,
          options: section.options.map((o) =>
            o.person ? { ...o, person: { ...o.person, look: lookOf(o.person.id) } } : o,
          ),
        }
      : section,
  );

/**
 * The timeline's filters on, as the shared `ActiveFilters` shows them: the
 * sheet's sections (`timelineFilterSections`) with the chosen people named
 * by `personOf` (the timeline's members) the saved people on its entries and its typed names, the
 * count of what the timeline lists, and the search's chip after the rest.
 * Mounted only while something is on, so its queries run only then.
 */
export function TimelineActiveFilters({
  data,
  choices,
  countQuery,
  personOf,
  onChange,
  search,
  onEmptied,
}: {
  data: Omit<TimelineSectionData, "members" | "contacts" | "names">;
  choices: FilterState;
  countQuery: (state: FilterState) => LocalQuery;
  personOf: (userId: string) => { name: string; image: string | null };
  onChange: (next: FilterChange) => void;
  /** The search's chip, while there is one to show. */
  search: ActiveExtraChip | null;
  onEmptied: () => void;
}) {
  const { id: groupId } = useGroup();
  const words = useWords();
  const names = useGroupTypedNames(groupId);
  const contacts = useGroupEntryContacts(groupId);
  const lookOf = useMemberLookOf();
  const count = countQuery(choices);
  const [counted] = useLiveQuery<Computed<{ count: number }>>(count.sql, count.params, NO_COUNT);
  const people = [
    ...new Set([...(choices.chosen[LOGGED_BY_SECTION] ?? []), ...(choices.chosen[INVOLVED_SECTION] ?? [])]),
  ].filter((id) => !id.startsWith("name:") && !contacts.some((contact) => contact.id === id));
  const members = people.map((userId) => ({ userId, ...personOf(userId) }));
  const sections = withLooks(
    timelineFilterSections({ ...data, members, contacts, names }, choices, null, words),
    lookOf,
  );
  return (
    <ActiveFilters
      sections={sections}
      state={choices}
      onChange={onChange}
      count={counted?.count ?? null}
      icon={chipIcon}
      extra={search ? [search] : []}
      onEmptied={onEmptied}
    />
  );
}
