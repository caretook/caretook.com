import type { ShowOnlyLinks } from "~/components/entry";
import type { ReactNode } from "react";

import { useMemo } from "react";
import { ShowOnlyContext, timelineShowOnly } from "~/components/entry";
import { readChoices, writeChoices } from "~/lib/timeline/timelineFilterSet";
import { useSearchWriter } from "./useSearchWriter";

/**
 * The timeline's rows as filters: a kind icon replaces Kind with that kind
 * (its own types kept), an avatar replaces Logged by with that person, every
 * other section stays; Undo puts back the choices from before the tap. Where
 * a link leads is the search itself when that already shows; the search is
 * read once for all the rows (`timelineShowOnly`).
 */
export function TimelineShowOnly({ children }: { children: ReactNode }) {
  const write = useSearchWriter();
  const links = useMemo<ShowOnlyLinks>(
    () => ({
      ...timelineShowOnly(),
      restore: (before) => write((now) => writeChoices(now, readChoices(before))),
    }),
    [write],
  );
  return <ShowOnlyContext.Provider value={links}>{children}</ShowOnlyContext.Provider>;
}
