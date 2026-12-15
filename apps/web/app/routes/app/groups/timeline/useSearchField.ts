import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { useLatestSearch } from "~/components/ui";
import { DAY_PARAM, normalizeQuery, parseFilters, setQuery } from "~/lib/timeline/timelineFilters";

/** How long typing pauses before the URL (and so the list) follows. */
export const SEARCH_DEBOUNCE_MS = 250;

/** What typing would replace: the search and the day jump (a jump ends a search, and a search a jump). */
const replaced = (search: string) =>
  JSON.stringify([parseFilters(search).q, new URLSearchParams(search).get(DAY_PARAM)]);

/**
 * The timeline's search field: whether it's open (easy mode's; elsewhere it always is), what's typed, and the URL
 * following the typing (`?q=`, debounced, replacing the history entry and
 * keeping the scroll). `q` is the search in the URL now; a change from
 * elsewhere (the chip's ✕, Back) shows in the field, and typing that a day
 * jump (or another search) overtook is dropped. `onUsed` hears a
 * search that was used (Enter, leaving the field, closing it), never keystrokes.
 */
export function useSearchField(q: string, onUsed?: (text: string) => void) {
  const latestSearch = useLatestSearch();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState(q);
  // What this field last sent, so its own URL change doesn't overwrite newer typing.
  const [sent, setSent] = useState(q);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  // What the URL had (`replaced`) at the last keystroke or send; null while nothing is typed.
  const typedOver = useRef<string | null>(null);

  // A search changed from elsewhere shows in the field.
  const [seen, setSeen] = useState(q);
  if (seen !== q) {
    setSeen(q);
    if (q !== sent) {
      setSent(q);
      setValue(q);
    }
  }

  useEffect(() => () => clearTimeout(timer.current), []);

  const send = (text: string) => {
    clearTimeout(timer.current);
    const next = normalizeQuery(text);
    const now = latestSearch();
    if (next === parseFilters(now).q) return;
    const search = setQuery(now, next);
    typedOver.current = replaced(search);
    setSent(next);
    void navigate({ search }, { replace: true, preventScrollReset: true });
  };

  /** Send what was typed, unless the URL's search or day changed since: then the field shows the URL's. */
  const follow = (text: string) => {
    clearTimeout(timer.current);
    if (typedOver.current === null) return;
    const now = latestSearch();
    if (replaced(now) === typedOver.current) return send(text);
    typedOver.current = null;
    const { q: current } = parseFilters(now);
    setSent(current);
    setValue(current);
  };

  return {
    open,
    value,
    /** The field changed: show it, and update the URL once typing pauses. */
    change: (text: string) => {
      setValue(text);
      typedOver.current = replaced(latestSearch());
      clearTimeout(timer.current);
      timer.current = setTimeout(() => follow(text), SEARCH_DEBOUNCE_MS);
    },
    /** Update the URL now (Enter). */
    submit: () => {
      send(value);
      onUsed?.(value);
    },
    /** The search was used (the field lost focus). */
    used: () => onUsed?.(value),
    toggle: () => setOpen((o) => !o),
    /** Close the field; the search stays (its chip shows it). */
    close: () => {
      follow(value);
      onUsed?.(value);
      setOpen(false);
    },
  };
}
