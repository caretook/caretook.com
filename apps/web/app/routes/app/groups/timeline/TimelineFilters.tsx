import type { ActiveExtraChip, FilterState } from "~/components/ui";
import type { PeriodChoice } from "~/lib/care-periods/periodSearch";
import type { CountQuery } from "~/lib/timeline/timeline.sync";
import type { ChangeEvent, KeyboardEvent, ReactNode } from "react";

import { common, timelineFilters } from "@caretook/data/i18n";
import { ListFilter, Search } from "lucide-react";
import { lazy, Suspense, useEffect, useId, useRef, useState } from "react";
import { Button, CIRCLE, Collapse, Field, IconButton, sectionsOn } from "~/components/ui";
import { useGroup } from "~/lib/app-shell/group";
import { recordSearch } from "~/lib/search/recentSearches";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { useSymptomFilterTypes } from "~/lib/timeline/symptomFilter.sync";
import { readChoices, writeChoices } from "~/lib/timeline/timelineFilterSet";
import { clearQuery, setQuery } from "~/lib/timeline/timelineFilters";
import { TimelineActiveFilters } from "./TimelineActiveFilters";
import { TimelineDayPicker } from "./TimelineDayPicker";
import { timelineFilterSections } from "./timelineFilterSections";
import { useSearchField } from "./useSearchField";
import { useSearchWriter } from "./useSearchWriter";

// The sheet's code is apart from the timeline's; it starts loading once the row is up, so a first tap opens it at once.
const loadSheet = () => import("./TimelineFilterSheet");
const TimelineFilterSheet = lazy(() => loadSheet().then((m) => ({ default: m.TimelineFilterSheet })));

const NO_TAGS: readonly NamedTag[] = [];
const NO_PEOPLE: readonly never[] = [];

type NamedTag = { id: string; name: string; color?: string | null };

/**
 * The filter row, in the list pages' order (`SearchFilterBar`): the search
 * field ("Search timeline", always open, filling the room), the icon-only
 * Filter button (its badge the sections with a choice on, `sectionsOn`;
 * named "Filter" or "Filter, N on"), which opens the shared `FilterSheet`
 * (`TimelineFilterSheet`), the date button (`TimelineDayPicker`), then the
 * optional `trailing` control (the full timeline's View options; drawn as
 * `TOOL_CIRCLE`, from `ui/`). The buttons are one size of circle. Under
 * them, the filters on (`TimelineActiveFilters`): a chip per choice and one
 * per person section, each x taking it off with Undo, and the result line.
 * A choice changed there replaces the URL's choices (`writeChoices`; the
 * search and the day stay). A search used in the field (Enter, leaving it)
 * is saved to the recent searches the search page lists.
 *
 * Easy mode keeps the search behind a Search button (Filter, Date, Search,
 * each outlined with its word, in a row that wraps), so it isn't taken for quick
 * entry: the button slides the field open under the row (`Collapse`) and
 * Escape closes it; while it's closed, a "Matching “…”" chip stands for the
 * search, its x clearing it.
 */
export function FilterChips({
  q,
  vitalTypes = [],
  tags = NO_TAGS,
  period,
  choices,
  countQuery,
  personOf,
  trailing,
  easy = false,
}: {
  q: string;
  /** The vital types the group has readings of (any order). */
  vitalTypes?: readonly string[];
  /** The group's tags, A to Z: the sheet's Tag section (none, no section). */
  tags?: readonly NamedTag[];
  /** The group's care periods (the sheet's When), and the chosen one. */
  period: { choices: readonly PeriodChoice[]; current: PeriodChoice | null };
  /** Every filter choice on (`readChoices`): the sheet's state. */
  choices: FilterState;
  /** The query counting the entries a state shows ("Show N entries"), with the entries as its `from`. */
  countQuery: (state: FilterState) => CountQuery;
  /** A member's name and picture ("Former member" for one who left): the people chips. */
  personOf: (userId: string) => { name: string; image: string | null };
  /** A control for the row's right end (`TOOL_CIRCLE`), after the date button. */
  trailing?: ReactNode;
  /** Easy mode: Filter, the day and the search are buttons with a word beside their icon, in a row that wraps. */
  easy?: boolean;
}) {
  const t = useText(timelineFilters);
  const tCommon = useText(common);
  const words = useWords();
  const { userId, id: groupId } = useGroup();
  const symptomTypes = useSymptomFilterTypes(groupId);
  const field = useSearchField(q, (text) => recordSearch(userId, text));
  const write = useSearchWriter();
  const fieldId = useId();
  const filterButton = useRef<HTMLButtonElement>(null);
  const searchButton = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  useEffect(() => {
    void loadSheet().catch((error: unknown) => {
      console.warn("Couldn't preload the filter sheet", error);
    });
  }, []);
  // Easy mode's Search button focuses the field it opens.
  useEffect(() => {
    if (field.open) input.current?.focus();
  }, [field.open]);
  const close = () => {
    field.close();
    searchButton.current?.focus();
  };

  const data = { vitalTypes, symptomTypes, periods: period.choices, tags };
  // The badge needs no names: a chosen person always has an option ("Former member" at worst).
  const count = sectionsOn(
    timelineFilterSections(
      { ...data, members: NO_PEOPLE, contacts: NO_PEOPLE, names: NO_PEOPLE },
      choices,
      null,
      words,
    ),
    choices,
  );
  const matching: ActiveExtraChip | null =
    easy && q && !field.open
      ? {
          id: "search",
          label: t("search.chip", { text: chipText(q) }),
          name: t("search.chipName", { text: q }),
          leading: <Search className="size-3.5 shrink-0" aria-hidden="true" />,
          remove: () => write(clearQuery),
          restore: () => write((now) => setQuery(now, q)),
        }
      : null;

  const inputProps = {
    ref: input,
    type: "search",
    autoComplete: "off",
    enterKeyHint: "search",
    placeholder: t("search.placeholder"),
    value: field.value,
    onChange: (e: ChangeEvent<HTMLInputElement>) => field.change(e.currentTarget.value),
    onBlur: field.used,
    onKeyDown: (e: KeyboardEvent<HTMLInputElement>) => {
      if (e.key === "Enter") {
        e.preventDefault();
        field.submit();
      } else if (easy && e.key === "Escape") {
        e.preventDefault();
        close();
      }
    },
    "data-search-field": "",
  } as const;

  return (
    <div className="space-y-1.5" data-timeline-filters>
      {easy ? (
        <>
          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              ref={filterButton}
              variant="outlined"
              icon={ListFilter}
              className="min-h-11 text-base"
              aria-haspopup="dialog"
              onClick={() => setSheetOpen(true)}
              data-filter-button=""
            >
              {count ? tCommon("kit.filterOn", { count }) : tCommon("kit.filter")}
            </Button>
            <TimelineDayPicker label={t("day.goTo")} easy />
            <Button
              ref={searchButton}
              variant="outlined"
              icon={Search}
              className="min-h-11 text-base"
              expanded={field.open}
              controls={field.open ? fieldId : undefined}
              onClick={field.toggle}
            >
              {t("search.word")}
            </Button>
          </div>
          <Collapse open={field.open} id={fieldId}>
            <Field label={t("search.open")} labelHidden>
              {(control) => (
                <input
                  {...control}
                  {...inputProps}
                  className="input input-sm w-full rounded-full placeholder-shown:text-ellipsis"
                />
              )}
            </Field>
          </Collapse>
        </>
      ) : (
        <div className="flex items-center gap-1.5">
          <form role="search" className="min-w-0 flex-1" onSubmit={(e) => e.preventDefault()}>
            <label className="input h-8 w-full">
              <Search className="size-4 shrink-0 opacity-60" aria-hidden="true" />
              {/* The ellipsis is `SearchFilterBar`'s: a placeholder too long for the box, never typed text. */}
              <input
                {...inputProps}
                aria-label={t("search.open")}
                className="placeholder-shown:text-ellipsis"
              />
            </label>
          </form>
          <IconButton
            ref={filterButton}
            label={count ? tCommon("kit.filterOn", { count }) : tCommon("kit.filter")}
            icon={ListFilter}
            count={count}
            haspopup="dialog"
            onPress={() => setSheetOpen(true)}
            className={CIRCLE}
            data-filter-button=""
          />
          <TimelineDayPicker label={t("day.goTo")} />
          {trailing && <div className="flex shrink-0">{trailing}</div>}
        </div>
      )}
      {(count > 0 || matching) && (
        <TimelineActiveFilters
          data={data}
          choices={choices}
          countQuery={countQuery}
          personOf={personOf}
          onChange={(next) =>
            write((now) => writeChoices(now, typeof next === "function" ? next(readChoices(now)) : next))
          }
          search={matching}
          onEmptied={() => filterButton.current?.focus()}
        />
      )}
      {sheetOpen && (
        <Suspense fallback={null}>
          <TimelineFilterSheet
            onClose={() => setSheetOpen(false)}
            choices={choices}
            countQuery={countQuery}
            data={data}
          />
        </Suspense>
      )}
    </div>
  );
}

/** The search as its chip shows it: long text is cut short (the chip's name has it all). */
const chipText = (q: string) => (q.length > 32 ? `${q.slice(0, 31).trimEnd()}…` : q);
