import type { ReactNode } from "react";

import { createContext } from "react";
import { useLocation } from "react-router";
import { sheetlessSearch } from "~/lib/timeline/urls";

/**
 * The page's search string as the /app frame reads it once for every screen
 * (`sheetlessSearch`: a sheet's own parameters left out), or null outside the
 * frame. A row's filter links read it here rather than each from the
 * location, so a sheet opening over the list (a new path) renders none of them again.
 */
export const PageSearchContext = createContext<string | null>(null);

/** Provides `PageSearchContext` from the location (the /app frame, around every screen). */
export function PageSearch({ children }: { children: ReactNode }) {
  const { search } = useLocation();
  return <PageSearchContext.Provider value={sheetlessSearch(search)}>{children}</PageSearchContext.Provider>;
}
