import type { ShowOnlyLinks } from "~/components/entry";
import type { ReactNode } from "react";

import { useMemo } from "react";
import { ShowOnlyContext } from "~/components/entry";
import {
  KIND_SECTION,
  LOGGED_BY_SECTION,
  readChoices,
  showOnlyChoice,
  writeChoices,
} from "~/lib/timeline/timelineFilterSet";
import { useSearchWriter } from "./useSearchWriter";

/** Show only one choice; the search as it is when that already shows (however its parameters are ordered). */
const only = (search: string, sectionId: string, optionId: string) => {
  const next = showOnlyChoice(search, sectionId, optionId);
  return next === writeChoices(search, readChoices(search)) ? search : next;
};

/**
 * The timeline's rows as filters: a kind icon replaces Kind with that kind
 * (its own types kept), an avatar replaces Logged by with that person, every
 * other section stays; Undo puts back the choices from before the tap.
 */
export function TimelineShowOnly({ children }: { children: ReactNode }) {
  const write = useSearchWriter();
  const links = useMemo<ShowOnlyLinks>(
    () => ({
      kind: (search, kind) => only(search, KIND_SECTION, kind),
      author: (search, userId) => only(search, LOGGED_BY_SECTION, userId.toLowerCase()),
      restore: (before) => write((now) => writeChoices(now, readChoices(before))),
    }),
    [write],
  );
  return <ShowOnlyContext.Provider value={links}>{children}</ShowOnlyContext.Provider>;
}
