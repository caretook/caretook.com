import type { FilterMenuProps } from "./FilterMenu";
import type { ListFilterSheet } from "./SheetFilterBar";

import { Search } from "lucide-react";
import { useContext, useEffect, useRef } from "react";
import { UNSAFE_DataRouterContext, useLocation, useNavigate } from "react-router";
import { FilterMenu, FilterMenuChips } from "./FilterMenu";
import { SheetFilterBar } from "./SheetFilterBar";
import { common } from "@caretook/data/i18n";
import { useText } from "~/lib/i18n/useText";

/** Navigation state that marks a URL change as the search box's own. */
const FROM_SEARCH_BOX = { listSearchBox: true } as const;
const NAVIGATION = { replace: true, preventScrollReset: true } as const;
const isFromSearchBox = (state: unknown) =>
  typeof state === "object" && state !== null && "listSearchBox" in state;

/** The placeholder in English, for what isn't translated yet; the box itself follows the language. */
export const SEARCH_PLACEHOLDER = common.text.kit.typeToSearch;

type SearchBarProps = {
  /** The search box's accessible name ("Search medications"). */
  searchLabel: string;
  /** What the box shows (the caller filters by it as it's typed). */
  value: string;
  /** The URL's `?q=`: a change from elsewhere (a tab, Back) puts it back in the box. */
  urlQuery: string;
  onChange: (value: string) => void;
  /** `search` with `q` as its text (each list keeps its own parameters and order). */
  withQuery: (search: string, q: string) => string;
  /** Classes for the outer element. */
  className?: string;
};

export type SearchFilterBarProps = SearchBarProps &
  (
    | {
        /** The Filter menu's data, given the search with the box's live text in it. */
        filters: (search: string) => FilterMenuProps;
        sheet?: never;
      }
    | {
        /** The filter sheet's data (`SheetFilterBar`), in place of the menu. */
        sheet: ListFilterSheet;
        filters?: never;
      }
  );

/**
 * Every list page's search and filter bar (the timeline keeps its own): a
 * search box ("Type to search") filling a row with the Filter button at its
 * end, and the chips of the filters on beneath. What's typed filters the list
 * at once (`onChange`) and is written to `?q=` (replacing the entry, so Back
 * leaves the list), so a reload keeps it. The menu's choices carry the box's
 * live text, so a filter picked right after typing keeps the search. With
 * `sheet` the Filter button opens the shared filter sheet instead
 * (`SheetFilterBar`), its every change (an Undo's too) made over the box's
 * live text in the same way.
 */
export function SearchFilterBar({
  searchLabel,
  value,
  urlQuery,
  onChange,
  withQuery,
  filters,
  sheet,
  className = "",
}: SearchFilterBarProps) {
  const t = useText(common);
  const location = useLocation();
  const navigate = useNavigate();
  // The router renders a navigation in a transition, so a keystroke can land
  // before a filter choice shows: the router's own location (a pending one
  // first) is the search to add the text to, not this render's.
  const router = useContext(UNSAFE_DataRouterContext)?.router;
  const latestSearch = () =>
    router ? (router.state.navigation.location ?? router.state.location).search : location.search;

  const sync = useRef(onChange);
  // The box's text now, for a change that lands later (a chip's Undo).
  const text = useRef(value);
  useEffect(() => {
    sync.current = onChange;
    text.current = value;
  });
  // Only a change to `?q=` itself goes back in the box: a filter choice keeps the
  // query it was made with, and can render after the next keystroke, which a
  // sync on every navigation would undo.
  const shownQuery = useRef(urlQuery);
  useEffect(() => {
    if (urlQuery === shownQuery.current) return;
    shownQuery.current = urlQuery;
    if (!isFromSearchBox(location.state)) sync.current(urlQuery);
  }, [location.state, urlQuery]);

  const form = (
    <form role="search" className="min-w-0 flex-1" onSubmit={(e) => e.preventDefault()}>
      <label className="input w-full">
        <Search className="size-4 opacity-60" aria-hidden="true" />
        <input
          type="search"
          name="q"
          aria-label={searchLabel}
          placeholder={t("kit.typeToSearch")}
          autoComplete="off"
          value={value}
          onChange={(e) => {
            const next = e.currentTarget.value;
            onChange(next);
            void navigate(
              { search: withQuery(latestSearch(), next) },
              { ...NAVIGATION, state: FROM_SEARCH_BOX },
            );
          }}
        />
      </label>
    </form>
  );
  if (sheet) {
    const go = (change: (search: string) => string) =>
      void navigate({ search: change(withQuery(latestSearch(), text.current)) }, NAVIGATION);
    return <SheetFilterBar form={form} sheet={sheet} go={go} className={className} />;
  }
  const menu = filters(withQuery(location.search, value));
  return (
    <div className={`space-y-1.5 ${className}`} data-search-filter-bar="">
      <div className="flex items-center gap-2">
        {form}
        <FilterMenu {...menu} />
      </div>
      <FilterMenuChips {...menu} />
    </div>
  );
}
