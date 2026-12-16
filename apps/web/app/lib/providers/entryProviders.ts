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
  /** Primary: the icon's star (where `type` draws one). */
  primary?: boolean;
};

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

/** Device timestamp text (`toLocalTimestamp`'s, or the server's copy) → epoch milliseconds. */
const toMillis = (value: string) => Date.parse(value.replace(" ", "T").replace(/(\.\d{3})\d*/, "$1"));

/**
 * The `created_at` of `count` links to one entry written at `at` (device
 * timestamp text), in the order they are linked. An entry's providers read
 * back by `created_at, id`, and links written in one write or the same
 * millisecond would tie there and fall to their ids (a hash): so each is a
 * millisecond after the one before, and the first is after `after` (the
 * entry's latest link, when it has one).
 */
export const linkTimes = (at: string, count: number, after?: string | null): string[] => {
  const now = toMillis(at);
  const latest = after ? toMillis(after) : NaN;
  const first = Number.isNaN(latest) ? now : Math.max(now, Math.floor(latest) + 1);
  if (Number.isNaN(first)) return Array.from({ length: count }, () => at);
  return Array.from({ length: count }, (_, i) =>
    i === 0 && first === now ? at : new Date(first + i).toISOString().replace(/Z$/, "000Z"),
  );
};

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
