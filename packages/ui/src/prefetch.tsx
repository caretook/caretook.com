import type { LinkProps, To } from "react-router";

import { useEffect } from "react";
import { Link, useResolvedPath } from "react-router";

let ask: ((path: string) => void) | null = null;

/** How the app loads a page's code ahead (it knows its routes' files). None set: nothing is loaded ahead. */
export const setPrefetcher = (prefetch: ((path: string) => void) | null) => {
  ask = prefetch;
};

/**
 * Load the code of the page at `page` while this shows, so going there is
 * quick, and works offline.
 *
 * In place of React Router's `PrefetchPageLinks` and `prefetch="render"`:
 * those put a `<link>` for each of a page's files (about 90) in the head for
 * every link to it, and again on each navigation. A screen has a dozen such
 * links, and Safari's engine took some 100 ms over the tags alone.
 */
export function PrefetchPage({ page }: { page: To }) {
  const { pathname } = useResolvedPath(page);
  useEffect(() => {
    ask?.(pathname);
  }, [pathname]);
  return null;
}

/** A router link that loads its page's code ahead (`PrefetchPage`). */
export function PrefetchLink(props: Omit<LinkProps, "prefetch">) {
  return (
    <>
      <Link {...props} />
      <PrefetchPage page={props.to} />
    </>
  );
}
