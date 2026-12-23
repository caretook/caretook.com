import type {
  ProviderContentInput,
  ProviderPhone,
  ProviderStatus,
  ProviderType,
} from "@caretook/data/schema";

import { canBeAt, isPlaceType } from "@caretook/data/schema";
import { fold } from "./providerDirectory";

// Importing providers from another care group the user belongs to: a copy,
// not a share. Pure and client-safe; `importProviders` (providers.sync.ts)
// writes what it plans, and web:unit tests it.
//
// - Copied: type, name, specialty, phones, email, address, website,
//   hours and status. `isPrimary` is off (the other group's primary isn't this one's).
//   Provider notes, links and todos stay behind.
// - Already here: a live provider in the target with the same type and name
//   (folded: case, accents and spacing ignored). Skipped.
// - Each of a person's (or a lab's) places maps to a live provider here with
//   the same type and name, else it's copied too (once, however many of its
//   people come along). A deleted (or missing) source place isn't copied.
// - The links come apart from the rows: they are written after them all.

/** A provider in the source group, as the device lists it (deleted ones may be included). */
export type ImportSource = {
  id: string;
  type: ProviderType;
  name: string;
  specialty: string | null;
  placeIds: readonly string[];
  phones: ProviderPhone[];
  email: string | null;
  address: string | null;
  website: string | null;
  hours: string | null;
  status: ProviderStatus;
  isPrimary: boolean;
  deletedAt: string | null;
};

/** A provider in the target group (deleted ones are ignored). */
export type ImportTarget = { id: string; type: ProviderType; name: string; deletedAt: string | null };

/** A provider to create in the target: its new id, the source it copies, and its content. */
export type ImportRow = { id: string; sourceId: string; content: ProviderContentInput };

/** What happened to one chosen provider. */
export type ImportResult = {
  sourceId: string;
  /** `added`: copied here; `alreadyHere`: the same type and name is here, so it was skipped. */
  status: "added" | "alreadyHere";
  /** The provider here: the new copy, or the one that was already here. */
  id: string;
  /** The places that came with a copy, by their id here: copied too, or one that was here (`reused`). */
  places: { id: string; status: "reused" | "copied" }[];
};

export type ImportPlan = {
  rows: ImportRow[];
  /** Who works where, among the copies, by the ids here. */
  links: { providerId: string; placeId: string }[];
  results: ImportResult[];
};

/** A name as duplicates compare it: case, accents and spacing ignored. */
export const foldName = (name: string) => fold(name).replace(/\s+/g, " ").trim();

const keyOf = (p: { type: ProviderType; name: string }) => `${p.type}\u0000${foldName(p.name)}`;

const contentOf = (p: ImportSource): ProviderContentInput => ({
  type: p.type,
  name: p.name,
  specialty: p.specialty,
  phones: p.phones.map((phone) => ({ ...phone })),
  email: p.email,
  address: p.address,
  website: p.website,
  hours: p.hours,
  status: p.status,
  isPrimary: false,
});

/** The ids of source providers that are already here (same type and folded name as a live one). */
export const alreadyHereIds = (source: readonly ImportSource[], target: readonly ImportTarget[]) => {
  const here = new Set(target.filter((t) => !t.deletedAt).map(keyOf));
  return new Set(source.filter((p) => here.has(keyOf(p))).map((p) => p.id));
};

/**
 * Plan copying the chosen source providers into the target. Ids that aren't
 * a live source provider are ignored; each chosen one gets a result, in the
 * order chosen. `newId` makes the copies' ids.
 */
export const planImport = (
  source: readonly ImportSource[],
  target: readonly ImportTarget[],
  chosenIds: readonly string[],
  newId: () => string = () => crypto.randomUUID(),
): ImportPlan => {
  const byId = new Map(source.map((p) => [p.id, p]));
  const original = new Set<string>();
  const here = new Map<string, string>();
  for (const t of target) {
    if (t.deletedAt) continue;
    const key = keyOf(t);
    if (!here.has(key)) here.set(key, t.id);
    original.add(t.id);
  }

  const chosen = [...new Set(chosenIds)]
    .map((id) => byId.get(id))
    .filter((p): p is ImportSource => !!p && !p.deletedAt);
  const rows: ImportRow[] = [];
  const links: ImportPlan["links"] = [];
  /** What each copy came from, and the places it came with. */
  const copies = new Map<string, { sourceId: string; places: ImportResult["places"] }>();

  /** Copy a provider here, with its places, unless the same one is; its id here. */
  const copy = (p: ImportSource): string => {
    const existing = here.get(keyOf(p));
    if (existing) return existing;
    // A person's lab brings its own place along; `canBeAt` ends it there.
    const places = p.placeIds.flatMap((placeId) => {
      const place = byId.get(placeId);
      if (!place || place.deletedAt || !canBeAt(p.type, place.type)) return [];
      const id = copy(place);
      return [{ id, status: original.has(id) ? ("reused" as const) : ("copied" as const) }];
    });
    const id = newId();
    here.set(keyOf(p), id);
    copies.set(id, { sourceId: p.id, places });
    rows.push({ id, sourceId: p.id, content: contentOf(p) });
    for (const placeId of new Set(places.map((place) => place.id))) links.push({ providerId: id, placeId });
    return id;
  };

  const results = new Map<string, ImportResult>();
  // Chosen places first, so a place's own copy is the one its people point at.
  for (const p of [
    ...chosen.filter((c) => isPlaceType(c.type)),
    ...chosen.filter((c) => !isPlaceType(c.type)),
  ]) {
    const id = copy(p);
    const made = copies.get(id);
    const added = made?.sourceId === p.id;
    results.set(p.id, {
      sourceId: p.id,
      status: added ? "added" : "alreadyHere",
      id,
      places: added ? made.places : [],
    });
  }

  return { rows, links, results: chosen.map((p) => results.get(p.id)!) };
};
