import type { LocalQuery } from "~/lib/timeline/timeline.sync";

import { useState } from "react";

/**
 * Whether rows from `useLiveRows` are `query`'s own: the watch has answered
 * it (`fresh`), or they're still the loader's and the query is the one they
 * came with. False while a query that changed on its own (a deleted tag, the
 * day) still shows the rows of the one before it.
 */
export const useCurrentRows = <T>(
  query: LocalQuery,
  initial: T[],
  { rows, fresh }: { rows: T[]; fresh: boolean },
): boolean => {
  const key = JSON.stringify([query.sql, query.params]);
  const [loaded, setLoaded] = useState({ initial, key });
  let from = loaded;
  if (loaded.initial !== initial) {
    from = { initial, key };
    setLoaded(from);
  }
  return fresh || (rows === initial && from.key === key);
};
