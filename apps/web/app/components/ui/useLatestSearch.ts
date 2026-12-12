import { useCallback, useContext, useEffect, useRef } from "react";
import { UNSAFE_DataRouterContext, useLocation } from "react-router";

/**
 * Reads this page's search string as the router has it at the moment of the
 * call, a pending navigation's first: what a change to the search string is
 * made over. The rendered location is older (a navigation's loaders run, then
 * it renders in a transition), so a change made from it takes back whatever
 * was chosen just before. A pending move to another page isn't this page's.
 * The function stays the same for the component's life.
 */
export function useLatestSearch() {
  const router = useContext(UNSAFE_DataRouterContext)?.router;
  const { search } = useLocation();
  // Without a data router there is nothing newer than the render.
  const rendered = useRef(search);
  useEffect(() => {
    rendered.current = search;
  }, [search]);
  return useCallback(() => {
    if (!router) return rendered.current;
    const { navigation, location } = router.state;
    const pending = navigation.location;
    return pending?.pathname === location.pathname ? pending.search : location.search;
  }, [router]);
}
