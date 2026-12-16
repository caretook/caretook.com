import type { ReactNode } from "react";
import type { ProviderRow } from "~/lib/providers/providers.sync";

import { TIMELINE_LIMITS } from "@caretook/data/schema";
import { DrizzleQueryError } from "drizzle-orm";
import { createContext, useCallback, useContext } from "react";
import { placeToFill } from "~/lib/appointments/entryPlace";
import { providersQuery, toProviders } from "~/lib/providers/providers.sync";
import { getSync } from "~/lib/sync";
import { readEntryRows } from "~/lib/timeline/entryPage.sync";
import { fillPlace, readRows, toTimelineEntry } from "~/lib/timeline/timeline.sync";

/**
 * Fills the event's empty place from a provider just put on it. Everything is
 * read as stored now, not as last drawn: a draft may have been saved (as a
 * series' visit, or with a place) by the same tap.
 */
const fillFrom = async (groupId: string, entryId: string, providerId: string) => {
  const db = getSync();
  const [row] = await readEntryRows(db, entryId, groupId);
  const entry = row && toTimelineEntry(row);
  if (!entry || entry.kind !== "event") return;
  // A visit still on its series: its place is the series', and writing it would take it off.
  if (entry.seriesId && !entry.seriesDetached) return;
  const providers = toProviders(await readRows<ProviderRow>(db, providersQuery(groupId)));
  const provider = providers.find(({ id }) => id === providerId);
  const place = provider && placeToFill(entry.place, provider, providers);
  // Cut to what a place holds, as a typed one is.
  if (!place) return;
  const res = await fillPlace(db, entryId, place.slice(0, TIMELINE_LIMITS.place));
  if (!res.ok) console.error(`Couldn't fill the place of event ${entryId}: refused`, res.error);
};

/** What to log of a failed read or write: a query's error holds its values (the place), its cause doesn't. */
const loggable = (e: unknown) => (e instanceof DrizzleQueryError ? (e.cause ?? "query failed") : e);

type Filled = (providerId: string) => Promise<void>;

const PlaceFill = createContext<Filled | null>(null);

/** Lets what's below it, on an entry's page, fill the event's empty place when it adds a provider. */
export function PlaceFillProvider({
  groupId,
  entryId,
  children,
}: {
  groupId: string;
  entryId: string;
  children: ReactNode;
}) {
  const filled = useCallback<Filled>(
    // The provider is linked whatever comes of this: a fill that fails leaves the place empty, and is only logged.
    (providerId) =>
      fillFrom(groupId, entryId, providerId).catch((e: unknown) =>
        console.error(`Couldn't fill the place of event ${entryId}`, loggable(e)),
      ),
    [groupId, entryId],
  );
  return <PlaceFill.Provider value={filled}>{children}</PlaceFill.Provider>;
}

/** To call once a provider is linked to the page's entry, with their id; null outside an entry's page. */
export const usePlaceFill = () => useContext(PlaceFill);
