// An entry's linked providers, the same on the entry page's With row and the
// timeline's "with …" line (their words are `entryProvidersText`). Pure; unit-tested in web:unit.

import type { ProviderType } from "@caretook/data/schema";
import type { Filled } from "../sync/deviceRow";
import type { DeviceRow, providers, timelineEntryProviders } from "../sync/schema";

/** A linked provider as an entry shows it; with its `type`, the "with …" line shows its icon. */
export type LinkedProviderName = {
  id: string;
  name: string;
  deletedAt: string | null;
  type?: ProviderType | null;
};

/**
 * What a deleted provider or practice reads as, everywhere it's named: never
 * its name, which a delete scrubs (and which a row deleted before the scrub
 * reached this device still has).
 */
export const REMOVED_PROVIDER = "Removed provider";

/** How many names the timeline's "with …" line shows before "+N". */
export const WITH_NAMES_SHOWN = 2;

/**
 * The timeline's "with …" line: the first `shown` providers, in link order,
 * and how many more there are ("+N").
 */
export const withSummary = <P extends LinkedProviderName>(
  providers: readonly P[],
  shown = WITH_NAMES_SHOWN,
): { names: P[]; more: number } => ({
  names: providers.slice(0, shown),
  more: Math.max(0, providers.length - shown),
});

export type EntryProviderLinkRow = Filled<
  DeviceRow<typeof timelineEntryProviders, "entry_id" | "provider_id">,
  "entry_id" | "provider_id"
> &
  DeviceRow<typeof providers, "name" | "deleted_at">;

/**
 * Link rows (already in link order) grouped by entry. A live row without a
 * name (a half-synced provider) is skipped; a deleted one is kept, since a
 * delete scrubs the name. `toTimestamp` normalises `deleted_at`.
 */
export const groupLinksByEntry = (
  rows: readonly EntryProviderLinkRow[],
  toTimestamp: (value: string) => string = (v) => v,
): Map<string, LinkedProviderName[]> => {
  const byEntry = new Map<string, LinkedProviderName[]>();
  for (const row of rows) {
    if (!row.name && !row.deleted_at) continue;
    const list = byEntry.get(row.entry_id) ?? [];
    list.push({
      id: row.provider_id,
      name: row.name ?? "",
      deletedAt: row.deleted_at ? toTimestamp(row.deleted_at) : null,
    });
    byEntry.set(row.entry_id, list);
  }
  return byEntry;
};
