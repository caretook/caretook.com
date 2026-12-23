import type { ContactAction } from "../../../../lib/providers/contactActions";
import type { ShownPlace } from "../../../../lib/appointments/entryPlace";
import type { LinkedProviderName } from "../../../../lib/providers/entryProviders";
import type { ContactRow } from "../../../../lib/appointments/upcomingQueries.sync";
import type { ProviderPhone, ProviderType } from "@caretook/data/schema";
import type { Words } from "@caretook/data/i18n";

import { planner } from "@caretook/data/i18n";
import { parseProviderPhones } from "@caretook/data/schema";
import { activeWords } from "../../../../lib/i18n/useWords";
import { callAction, firstToCall, mapsHref } from "../../../../lib/providers/contactActions";
import { isProviderType } from "../../../../lib/providers/providerDirectory";
import { shownPlace } from "../../../../lib/appointments/entryPlace";

// What a Planner row says about where and with whom, and its one-tap
// actions: call the first linked provider, and map the place, from the rows
// `contactsQuery` reads. Pure, so web:unit tests it.

/** A linked provider as the Planner needs it: the "with …" name and type icon, plus how to reach them. */
export type LinkedContact = LinkedProviderName & {
  type: ProviderType | null;
  primary: boolean;
  phones: ProviderPhone[];
  address: string | null;
};

/** Contact rows grouped by entry, in link order. Rows without a name (half-synced) are skipped. */
export const contactsByEntry = (
  rows: readonly ContactRow[],
  toTimestamp: (value: string) => string = (v) => v,
): Map<string, LinkedContact[]> => {
  const byEntry = new Map<string, LinkedContact[]>();
  for (const row of rows) {
    // The query's join and `IN` keep both link ends; the schema leaves them nullable.
    if (!row.name || !row.entry_id || !row.provider_id) continue;
    const list = byEntry.get(row.entry_id) ?? [];
    list.push({
      id: row.provider_id,
      name: row.name,
      type: isProviderType(row.type) ? row.type : null,
      primary: !!row.is_primary,
      deletedAt: row.deleted_at ? toTimestamp(row.deleted_at) : null,
      phones: parseProviderPhones(row.phones),
      address: row.address,
    });
    byEntry.set(row.entry_id, list);
  }
  return byEntry;
};

/** Where an item is: the entry page's rule (`shownPlace`), over its linked contacts. */
export const placeOf = (
  entry: { place?: string | null },
  contacts: readonly LinkedContact[] = [],
): ShownPlace | null => shownPlace(entry.place, contacts);

/** A place on one line: "1200 Westside Ave, Suite 300, Springfield". */
export const placeLine = (text: string) =>
  text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .join(", ");

/**
 * A row's actions: call the first linked provider that has a number to call (its
 * first, never a fax), then map the place. Each only when there's something to reach.
 */
export const upcomingActions = (
  entry: { place?: string | null },
  contacts: readonly LinkedContact[] = [],
  words: Words = activeWords(),
): ContactAction[] => {
  const actions: ContactAction[] = [];
  const caller = contacts.find((c) => !c.deletedAt && firstToCall(c.phones, words));
  const phone = caller && firstToCall(caller.phones, words);
  const call = caller && phone ? callAction(caller.name, phone, words) : null;
  if (call) actions.push(call);
  const place = placeOf(entry, contacts);
  const href = place ? mapsHref(place.text) : null;
  if (place && href) {
    actions.push({
      kind: "map",
      href,
      label: words.of(planner)("row.directionsTo", { place: placeLine(place.text) }),
      value: place.text,
    });
  }
  return actions;
};
