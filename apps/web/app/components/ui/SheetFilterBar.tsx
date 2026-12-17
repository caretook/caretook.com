import type { ReactNode } from "react";
import type { ActiveExtraChip, FilterChange } from "./ActiveFilters";
import type {
  AvailableChoices,
  FilterNoun,
  FilterSheetOption,
  FilterSheetSection,
  FilterState,
  ListChoiceSpec,
} from "./filterModel";

import { ListFilter } from "lucide-react";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { ActiveFilters } from "./ActiveFilters";
import { keepAvailable, readListChoices, sectionsOn, writeListChoices } from "./filterModel";
import { IconButton } from "./IconButton";
import { CIRCLE } from "./styles";
import { common } from "@caretook/data/i18n";
import { useText } from "~/lib/i18n/useText";

// The sheet's code loads apart from the list's; it starts loading once the bar is up, so a first tap opens it at once.
const loadSheet = () => import("./filters");
const FilterSheet = lazy(() => loadSheet().then((m) => ({ default: m.FilterSheet })));

/** A removable chip that isn't one of the sheet's choices (the Planner's author), as search changes. */
export type ListExtraChip = Omit<ActiveExtraChip, "remove" | "restore"> & {
  /** The search with this filter off. */
  remove: (search: string) => string;
  /** The search with it back on (Undo). */
  restore: (search: string) => string;
};

/** A list's filter sheet: its sections, where each lives in the URL, and what is on now. */
export type ListFilterSheet = {
  /** The sheet's title ("Filter tags"). */
  title: string;
  sections: readonly FilterSheetSection[];
  /** Each section's search parameter (`readListChoices`, `writeListChoices`). */
  specs: readonly ListChoiceSpec[];
  /** What the URL has chosen. */
  state: FilterState;
  /** How many rows the list shows: the result line and "Show N" (null: nothing is listed yet, so "Done"). */
  count: number | null;
  /** What the list's rows are called there ("3 medications"). */
  noun: FilterNoun;
  /** Chips after the sections' (not counted, not in the sheet). */
  extra?: readonly ListExtraChip[];
  /** The choices that would show something, per section id; only the open sheet calls it (null: all). */
  available?: () => AvailableChoices;
  /** A chip's mark in the sheet (a tag's swatch: `tagOptionMark`); null: the person's avatar, if any. */
  optionIcon?: (sectionId: string, option: FilterSheetOption) => ReactNode;
};

/**
 * The search and filter bar's sheet path: the search box (`form`) and the
 * Filter button (its badge the sections on, `sectionsOn`), then `trailing`, in a row, the
 * shared `ActiveFilters` under them, and the lazy `FilterSheet` as a short
 * centred card. The sheet shows each tap at once (its own state); every
 * change, from the sheet, a chip's x, Clear all or their Undo, goes through
 * `go` with the URL's choices replaced (`writeListChoices`), an updater
 * applied to the choices in the URL then.
 */
export function SheetFilterBar({
  form,
  sheet,
  go,
  className,
  trailing,
}: {
  form: ReactNode;
  sheet: ListFilterSheet;
  /** Navigates to the search a change makes of the current one (the box's live text in it). */
  go: (change: (search: string) => string) => void;
  className: string;
  /** A control after the Filter button, at the row's end. */
  trailing?: ReactNode;
}) {
  const t = useText(common);
  const button = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    void loadSheet().catch((error: unknown) => {
      console.warn("Couldn't preload the filter sheet", error);
    });
  }, []);
  const { sections, specs, state, count, extra = [] } = sheet;
  const on = sectionsOn(sections, state);
  const change = (next: FilterChange) =>
    go((search) =>
      writeListChoices(
        search,
        specs,
        typeof next === "function" ? next(readListChoices(search, specs)) : next,
      ),
    );
  const chips: ActiveExtraChip[] = extra.map((chip) => ({
    ...chip,
    remove: () => go(chip.remove),
    restore: () => go(chip.restore),
  }));

  return (
    <div className={`space-y-1.5 ${className}`} data-search-filter-bar="">
      <div className="flex items-center gap-2">
        {form}
        {/* Nothing to filter by, no button (the form stays put, so what's typed keeps its focus). */}
        {sections.length > 0 && (
          <IconButton
            ref={button}
            label={on ? t("kit.filterOn", { count: on }) : t("kit.filter")}
            icon={ListFilter}
            count={on}
            haspopup="dialog"
            onPress={() => setOpen(true)}
            className={CIRCLE}
            data-filter-button=""
          />
        )}
        {trailing && <div className="flex shrink-0">{trailing}</div>}
      </div>
      {(on > 0 || chips.length > 0) && (
        <ActiveFilters
          sections={sections}
          state={state}
          onChange={change}
          count={count}
          noun={sheet.noun}
          extra={chips}
          onEmptied={() => button.current?.focus()}
        />
      )}
      {open && (
        <Suspense fallback={null}>
          <OpenSheet sheet={sheet} onChange={change} onClose={() => setOpen(false)} />
        </Suspense>
      )}
    </div>
  );
}

/** The open sheet, holding its own state from the URL's so taps show (and build on each other) at once. */
function OpenSheet({
  sheet,
  onChange,
  onClose,
}: {
  sheet: ListFilterSheet;
  onChange: (next: FilterState) => void;
  onClose: () => void;
}) {
  const [state, setState] = useState(sheet.state);
  return (
    <FilterSheet
      isOpen
      onOpenChange={(isOpen) => !isOpen && onClose()}
      title={sheet.title}
      sections={keepAvailable(sheet.sections, sheet.available?.() ?? null, state)}
      state={state}
      onChange={(next) => {
        setState(next);
        onChange(next);
      }}
      count={sheet.count}
      noun={sheet.noun}
      optionIcon={sheet.optionIcon}
      short
    />
  );
}
