import type { ReactNode } from "react";
import type { ListFilterSheet } from "./SheetFilterBar";

import { Search } from "lucide-react";
import { useEffect, useRef } from "react";
import { useLocation, useNavigate } from "react-router";
import { SheetFilterBar } from "./SheetFilterBar";
import { useLatestSearch } from "./useLatestSearch";

/** Navigation state that marks a URL change as the search box's own. */
const FROM_SEARCH_BOX = { listSearchBox: true } as const;
const NAVIGATION = { replace: true, preventScrollReset: true } as const;
const isFromSearchBox = (state: unknown) =>
  typeof state === "object" && state !== null && "listSearchBox" in state;

type SearchBarProps = {
  /** The search box's accessible name ("Search medications"). */
  searchLabel: string;
  /** What the empty box says, naming what it searches ("Type to search medications"). */
  placeholder: string;
  /** What the box shows (the caller filters by it as it's typed). */
  value: string;
  /** The URL's `?q=`: a change from elsewhere (a tab, Back) puts it back in the box. */
  urlQuery: string;
  onChange: (value: string) => void;
  /** `search` with `q` as its text (each list keeps its own parameters and order). */
  withQuery: (search: string, q: string) => string;
  /** Classes for the outer element. */
  className?: string;
  /** A control at the row's right end, after Filter (a list's View options: a `CIRCLE` menu). */
  trailing?: ReactNode;
};

export type SearchFilterBarProps = SearchBarProps & {
  /** The filter sheet's data (`SheetFilterBar`). */
  sheet: ListFilterSheet;
};

/**
 * Every list page's search and filter bar (the timeline keeps its own): a
 * search box (its placeholder naming what it searches, "Type to search
 * medications") filling a row, then the Filter button, then any `trailing`
 * control (as the timeline's row), and the chips of the filters on beneath. What's typed filters the list
 * at once (`onChange`) and is written to `?q=` (replacing the entry, so Back
 * leaves the list), so a reload keeps it. The Filter button opens the shared
 * filter sheet (`SheetFilterBar`), its every change (an Undo's too) made over
 * the box's live text, so a filter picked right after typing keeps the search.
 */
export function SearchFilterBar({
  searchLabel,
  placeholder,
  value,
  urlQuery,
  onChange,
  withQuery,
  sheet,
  className = "",
  trailing,
}: SearchFilterBarProps) {
  const location = useLocation();
  const navigate = useNavigate();
  // A keystroke can land before a filter choice shows, so the text is added to
  // the router's own search, not this render's.
  const latestSearch = useLatestSearch();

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
      <label className="input h-8 w-full">
        <Search className="size-4 opacity-60" aria-hidden="true" />
        <input
          type="search"
          name="q"
          aria-label={searchLabel}
          placeholder={placeholder}
          autoComplete="off"
          // A placeholder too long for the box ends in an ellipsis; typed text doesn't.
          className="placeholder-shown:text-ellipsis"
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
  const go = (change: (search: string) => string) =>
    void navigate({ search: change(withQuery(latestSearch(), text.current)) }, NAVIGATION);
  return <SheetFilterBar form={form} sheet={sheet} go={go} className={className} trailing={trailing} />;
}
