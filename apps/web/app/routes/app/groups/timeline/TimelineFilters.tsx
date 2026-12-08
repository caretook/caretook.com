import type { TimelineEntryKind, VitalType } from "@caretook/data/schema";
import type { FilterSheetOption, FilterState, LinkChip } from "~/components/ui";
import type { PeriodChoice } from "~/lib/care-periods/periodSearch";
import type { LocalQuery, MemberRow } from "~/lib/timeline/timeline.sync";
import type { Computed } from "~/lib/sync/deviceRow";
import type { ReactNode } from "react";

import { VITALS } from "@caretook/data/schema";
import { CalendarRange, ListFilter, Search, Tag, X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router";
import { MemberAvatar } from "~/components/members";
import {
  ChipGroup,
  CIRCLE,
  Collapse,
  Field,
  FilterSheet,
  ICON_SM,
  IconButton,
  SEARCH_PLACEHOLDER,
} from "~/components/ui";
import { KIND_META } from "~/lib/timeline/entryDisplay";
import { useGroup } from "~/lib/app-shell/group";
import { useFilterSectionsOpen } from "~/lib/app-shell/useFilterSectionsOpen";
import { useGroupTypedNames } from "~/lib/timeline/entryMembers.sync";
import { membersQuery } from "~/lib/timeline/timeline.sync";
import { KIND_SECTION, writeChoices } from "~/lib/timeline/timelineFilterSet";
import { useLiveQuery } from "~/lib/sync";
import { duringChipName, duringText } from "~/lib/care-periods/periodSearch";
import { recordSearch } from "~/lib/search/recentSearches";
import { useSymptomFilterTypes } from "~/lib/timeline/symptomFilter.sync";
import {
  clearAuthor,
  clearKind,
  clearPeriod,
  clearQuery,
  clearTag,
  clearVital,
  removeSymptom,
} from "~/lib/timeline/timelineFilters";
import { TIMELINE_ANY_LABELS, timelineFilterSections } from "./timelineFilterSections";
import { TimelineDayPicker } from "./TimelineDayPicker";
import { useSearchField } from "./useSearchField";

const X_ICON = <X className={ICON_SM} aria-hidden="true" />;
const NO_SYMPTOMS: readonly string[] = [];
const NO_TAGS: readonly NamedTag[] = [];

type NamedTag = { id: string; name: string };

/**
 * The filter row: one icon-only Filter button
 * (its badge the count of filters on: kind, vital type, each symptom type, tag, author, period;
 * named "Filter" or "Filter, N on"), which opens the shared `FilterSheet`
 * (`TimelineFilterSheet`), the date
 * button (`TimelineDayPicker`), the search magnifier (last, so its field opens
 * right beside it; B-1577), then the
 * optional `trailing` control at the row's right end (the full timeline's
 * View options; drawn as `TOOL_CIRCLE`, from `ui/`). All are one size of circle. Under them, each filter on is a removable chip (a link that
 * clears only it, so the URL keeps the rest; see
 * `lib/timeline/timelineFilters.ts`): the kind, the vital type (`?vital=`),
 * each symptom type (`?symptom=`, by its catalog name), the tag (`?tag=`, by its name),
 * "By <name>" (`author`: that person's name and avatar), "Matching “…”"
 * (the search, while its field is closed) and "During …" (`?period=`). No
 * filters, no chip row. The magnifier opens the search field beside the
 * button; a search used there (Enter, leaving the field) is saved to the
 * recent searches the search page lists.
 * The open field fills the room between the magnifier and `trailing`, sliding open
 * and shut (`Collapse`, inline); closed, it stays mounted but hidden.
 */
export function FilterChips({
  kind,
  author,
  q,
  vital = null,
  vitalTypes = [],
  symptoms = NO_SYMPTOMS,
  tag = null,
  tags = NO_TAGS,
  period,
  choices,
  countQuery,
  trailing,
}: {
  kind: TimelineEntryKind | null;
  author: { userId: string; name: string; image: string | null } | null;
  q: string;
  /** The vital-type filter, under the vital kind. */
  vital?: VitalType | null;
  /** The vital types the group has readings of (any order). */
  vitalTypes?: readonly string[];
  /** The symptom-type filter's catalog ids (`?symptom=`), under the symptom kind. */
  symptoms?: readonly string[];
  /** The tag filter (`?tag=`), while it's one of the group's tags. */
  tag?: NamedTag | null;
  /** The group's tags, A to Z: the sheet's Tag section (none, no section). */
  tags?: readonly NamedTag[];
  /** The group's care periods (the sheet's When), and the chosen one. */
  period: { choices: readonly PeriodChoice[]; current: PeriodChoice | null };
  /** Every filter choice on (`readChoices`): the sheet's state. */
  choices: FilterState;
  /** The query counting the entries a state shows ("Show N entries"). */
  countQuery: (state: FilterState) => LocalQuery;
  /** A control for the row's right end (`TOOL_CIRCLE`), after the magnifier and the open field. */
  trailing?: ReactNode;
}) {
  const { search } = useLocation();
  const { userId, id: groupId } = useGroup();
  const symptomTypes = useSymptomFilterTypes(groupId);
  const field = useSearchField(q, (text) => recordSearch(userId, text));
  const fieldId = useId();
  const magnifier = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  useEffect(() => {
    if (field.open) input.current?.focus();
  }, [field.open]);
  const close = () => {
    field.close();
    magnifier.current?.focus();
  };

  const during = period.current;
  const count = [kind, vital, tag, author, during].filter(Boolean).length + symptoms.length;
  const authorChip: LinkChip | null = author && {
    id: "author",
    label: `By ${author.name}`,
    name: `By ${author.name}: clear this filter`,
    to: { search: clearAuthor(search) },
    current: true,
    leading: (
      <MemberAvatar
        userId={author.userId}
        name={author.name}
        image={author.image}
        size="xs"
        className="-ml-1.5"
      />
    ),
    trailing: X_ICON,
  };
  const matchingChip: LinkChip | null = q
    ? {
        id: "search",
        label: `Matching “${chipText(q)}”`,
        name: `Matching “${q}”: clear the search`,
        to: { search: clearQuery(search) },
        current: true,
        trailing: X_ICON,
      }
    : null;
  const active: LinkChip[] = [
    ...(kind ? [removable("kind", KIND_META[kind].plural, clearKind(search))] : []),
    ...(vital ? [removable("vital", VITALS[vital].label, clearVital(search))] : []),
    ...symptoms.map((id) =>
      removable(
        `symptom-${id}`,
        symptomTypes.find((t) => t.id === id)?.name ?? "Symptom",
        removeSymptom(search, id),
      ),
    ),
    ...(tag
      ? [
          {
            ...removable("tag", tag.name, clearTag(search)),
            name: `Tagged ${tag.name}: clear this filter`,
            leading: <Tag className={ICON_SM} aria-hidden="true" />,
          },
        ]
      : []),
    ...(authorChip ? [authorChip] : []),
    ...(matchingChip && !field.open ? [matchingChip] : []),
    ...(during
      ? [
          {
            id: "period",
            label: duringText(during),
            name: duringChipName(during),
            to: { search: clearPeriod(search) },
            current: true,
            leading: <CalendarRange className={ICON_SM} aria-hidden="true" />,
            trailing: X_ICON,
          },
        ]
      : []),
  ];

  return (
    <div className="space-y-1.5" data-timeline-filters>
      <div className="flex items-center gap-1.5">
        <IconButton
          label={count ? `Filter, ${count} on` : "Filter"}
          icon={ListFilter}
          count={count}
          haspopup="dialog"
          onPress={() => setSheetOpen(true)}
          className={CIRCLE}
          data-filter-button=""
        />
        <TimelineDayPicker label="Go to a day" />
        <IconButton
          ref={magnifier}
          label="Search entries"
          icon={Search}
          expanded={field.open}
          controls={field.open ? fieldId : undefined}
          onPress={field.toggle}
          className={CIRCLE}
        />
        <Collapse open={field.open} axis="inline" id={fieldId} className="min-w-0 flex-1">
          <Field label="Search entries" labelHidden>
            {(control) => (
              <input
                {...control}
                ref={input}
                type="search"
                autoComplete="off"
                enterKeyHint="search"
                placeholder={SEARCH_PLACEHOLDER}
                className="input input-sm w-full rounded-full"
                value={field.value}
                onChange={(e) => field.change(e.currentTarget.value)}
                onBlur={field.used}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    field.submit();
                  } else if (e.key === "Escape") {
                    e.preventDefault();
                    close();
                  }
                }}
                data-search-field
              />
            )}
          </Field>
        </Collapse>
        {trailing && <div className="ml-auto flex shrink-0">{trailing}</div>}
      </div>
      {active.length > 0 && <ChipGroup label="Filters on" replace preventScrollReset links={active} />}
      {sheetOpen && (
        <TimelineFilterSheet
          onClose={() => setSheetOpen(false)}
          choices={choices}
          countQuery={countQuery}
          data={{ vitalTypes, symptomTypes, periods: period.choices, tags }}
        />
      )}
    </div>
  );
}

/** A filter's chip: its label and a ✕, named for what it does. */
const removable = (id: string, label: string, search: string): LinkChip => ({
  id,
  label,
  name: `${label}: clear this filter`,
  to: { search },
  current: true,
  trailing: X_ICON,
});

/** The search as its chip shows it: long text is cut short (the chip's name has it all). */
const chipText = (q: string) => (q.length > 32 ? `${q.slice(0, 31).trimEnd()}…` : q);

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
 * day stay); the footer counts what that state shows.
 */
function TimelineFilterSheet({
  onClose,
  choices,
  countQuery,
  data,
}: {
  onClose: () => void;
  choices: FilterState;
  countQuery: (state: FilterState) => LocalQuery;
  data: Omit<Parameters<typeof timelineFilterSections>[0], "members" | "names">;
}) {
  const { search } = useLocation();
  const navigate = useNavigate();
  const { id: groupId, userId } = useGroup();
  const [state, setState] = useState(choices);
  const membersSql = membersQuery(groupId);
  const members = useLiveQuery<MemberRow>(membersSql.sql, membersSql.params, NO_MEMBERS);
  const names = useGroupTypedNames(groupId);
  const [keepOpen, setKeepOpen] = useFilterSectionsOpen(userId);
  const count = countQuery(state);
  const [counted] = useLiveQuery<Computed<{ count: number }>>(count.sql, count.params, NO_COUNT);
  const sections = timelineFilterSections(
    { ...data, members: members.map((m) => ({ userId: m.user_id, name: m.name, image: m.image })), names },
    state,
  );
  return (
    <FilterSheet
      isOpen
      onOpenChange={(open) => !open && onClose()}
      title="Filter entries"
      sections={sections}
      state={state}
      onChange={(next) => {
        setState(next);
        void navigate({ search: writeChoices(search, next) }, { replace: true, preventScrollReset: true });
      }}
      count={counted?.count ?? 0}
      anyLabels={TIMELINE_ANY_LABELS}
      optionIcon={kindIcon}
      keepOpen={keepOpen}
      onKeepOpenChange={setKeepOpen}
    />
  );
}
