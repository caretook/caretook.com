import type { TimelineEntryKind } from "@caretook/data/schema";
import type { FilterSheetOption, FilterState } from "~/components/ui/filterModel";
import type { CountQuery, MemberRow } from "~/lib/timeline/timeline.sync";
import type { Computed } from "~/lib/sync/deviceRow";

import { timelineFilters } from "@caretook/data/i18n";
import { useState } from "react";
import { useNavigate } from "react-router";
import { FilterSheet } from "~/components/ui/filters";
import { ICON_SM, useLatestSearch } from "~/components/ui";
import { KIND_META } from "~/lib/timeline/entryDisplay";
import { useGroup } from "~/lib/app-shell/group";
import { useFilterSectionsOpen } from "~/lib/app-shell/useFilterSectionsOpen";
import { useGroupTypedNames } from "~/lib/timeline/entryMembers.sync";
import { availableChoicesQuery, useAvailableChoices } from "~/lib/timeline/filterChoices.sync";
import { membersQuery } from "~/lib/timeline/timeline.sync";
import { KIND_SECTION, writeChoices } from "~/lib/timeline/timelineFilterSet";
import { useLiveQuery } from "~/lib/sync";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { timelineAnyLabels, timelineFilterSections } from "./timelineFilterSections";

const NO_COUNT: Computed<{ count: number }>[] = [];
const NO_MEMBERS: MemberRow[] = [];

/** A kind chip's icon (the row's), while it is off. */
const kindIcon = (sectionId: string, option: FilterSheetOption) => {
  if (sectionId !== KIND_SECTION || !(option.id in KIND_META)) return null;
  const { Icon } = KIND_META[option.id as TimelineEntryKind];
  return <Icon className={ICON_SM} aria-hidden="true" />;
};

/**
 * The Filter button's sheet: the shared `FilterSheet` over the timeline's
 * sections (`timelineFilterSections`), with the group's members and typed
 * names read while it is open. Each change shows at once (the sheet's own
 * state) and replaces the URL's choices (`writeChoices`; the search and the
 * day stay); the footer counts what that state shows. While open it also
 * watches which people, tags and types have entries under the other
 * sections' choices (`useAvailableChoices`, over the count's entries) and
 * leaves the rest out once it knows.
 */
export function TimelineFilterSheet({
  onClose,
  choices,
  countQuery,
  data,
}: {
  onClose: () => void;
  choices: FilterState;
  /** The count query a state shows; its `from` (`filteredCountQuery`'s) checks the choices. */
  countQuery: (state: FilterState) => CountQuery;
  data: Omit<Parameters<typeof timelineFilterSections>[0], "members" | "names">;
}) {
  const t = useText(timelineFilters);
  const words = useWords();
  const latestSearch = useLatestSearch();
  const navigate = useNavigate();
  const { id: groupId, userId } = useGroup();
  const [state, setState] = useState(choices);
  const membersSql = membersQuery(groupId);
  const members = useLiveQuery<MemberRow>(membersSql.sql, membersSql.params, NO_MEMBERS);
  const names = useGroupTypedNames(groupId);
  const [keepOpen, setKeepOpen] = useFilterSectionsOpen(userId);
  const count = countQuery(state);
  const [counted] = useLiveQuery<Computed<{ count: number }>>(count.sql, count.params, NO_COUNT);
  const available = useAvailableChoices(availableChoicesQuery(state, (s) => countQuery(s).from));
  const sections = timelineFilterSections(
    { ...data, members: members.map((m) => ({ userId: m.user_id, name: m.name, image: m.image })), names },
    state,
    available,
    words,
  );
  return (
    <FilterSheet
      isOpen
      onOpenChange={(open) => !open && onClose()}
      title={t("title")}
      sections={sections}
      state={state}
      onChange={(next) => {
        setState(next);
        void navigate(
          { search: writeChoices(latestSearch(), next) },
          { replace: true, preventScrollReset: true },
        );
      }}
      count={counted?.count ?? 0}
      anyLabels={timelineAnyLabels(words)}
      optionIcon={kindIcon}
      keepOpen={keepOpen}
      onKeepOpenChange={setKeepOpen}
    />
  );
}
