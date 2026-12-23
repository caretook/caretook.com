import { isPlaceType } from "@caretook/data/schema";

// The places a person or a lab works at, as the screens read them: any
// number of the group's practices, pharmacies and labs. Pure and
// client-safe; web:unit tests it. The rows are `providerPlaces.sync.ts`'s.

/** What a save says about someone's places. Neither given leaves them as they are. */
export type PlacesInput = {
  /** Every place they work at, by id: the whole list. */
  placeIds?: readonly string[];
  /**
   * The places the form opened with. Given, an edit applies only what differs
   * from them, so a place someone else linked or deleted meanwhile stays so.
   */
  placesBefore?: readonly string[];
  /** Places typed by name, made with the save. */
  newPlaces?: readonly string[];
};

const collator = new Intl.Collator(undefined, { sensitivity: "base", numeric: true });

/** Places' names as a line says them, A to Z: "Mercy Hospital, Westside Family Medicine"; null for none. */
export const joinPlaceNames = (names: readonly string[]) =>
  names.length ? [...names].sort(collator.compare).join(", ") : null;

/** The names of a provider's places (`joinPlaceNames`), by id in `names`; one it doesn't hold (deleted) is left out. */
export const placeNames = (provider: { placeIds: readonly string[] }, names: ReadonlyMap<string, string>) =>
  joinPlaceNames(provider.placeIds.flatMap((id) => names.get(id) ?? []));

/** The names `placeNames` reads: every live place among `providers`, by id. */
export const placeNameMap = (
  providers: readonly { id: string; type: string; name: string; deletedAt?: string | null }[],
): ReadonlyMap<string, string> =>
  new Map(providers.flatMap((p) => (isPlaceType(p.type) && !p.deletedAt ? [[p.id, p.name] as const] : [])));

/**
 * The places an edit leaves someone with: `stored` now, with what the form
 * took off and put on since it opened (`placesBefore`). Without that, the
 * form's list as it is.
 */
export const mergedPlaces = (
  stored: readonly string[],
  { placeIds, placesBefore }: Pick<PlacesInput, "placeIds" | "placesBefore">,
): string[] => {
  if (!placeIds) return [...stored];
  if (!placesBefore) return [...placeIds];
  const kept = stored.filter((id) => placeIds.includes(id) || !placesBefore.includes(id));
  return [...new Set([...kept, ...placeIds.filter((id) => !placesBefore.includes(id))])];
};
