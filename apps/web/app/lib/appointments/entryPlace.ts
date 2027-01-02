import type { ProviderType } from "@caretook/data/schema";
import type { ContactAction } from "../providers/contactActions";

import { events } from "@caretook/data/i18n";
import { isPlaceType, sharesContactDetails } from "@caretook/data/schema";
import { activeLanguage, textOf } from "../i18n/text";
import { mapsHref } from "../providers/contactActions";

// Where an appointment (an event) is: the place typed on it, else the first
// linked provider that gives one. Also which address a provider gives, what
// fills an empty place and what a place suggests. Pure: screens pass rows in
// and restate none of it. Unit-tested in web:unit.

/** What the rules read from a provider. Without a `type`, its own address counts. */
export type PlaceProvider = {
  name: string;
  address: string | null;
  deletedAt?: string | null;
  id?: string;
  type?: ProviderType | null;
  placeIds?: readonly string[];
  /** The member they are, and their place among the emergency contacts: either keeps their own address out. */
  memberId?: string | null;
  emergencyRank?: number | null;
};

/** A member's address, as they share it with the group. */
export type PlaceMember = { userId: string; name: string; address: string | null };

export type PlaceSuggestion = {
  id: string;
  name: string;
  /** The address on one line. */
  address: string;
  /** What picking it saves as the place. */
  text: string;
};

export type ShownPlace = {
  /** The address or place, as it shows (lines joined with commas). */
  text: string;
  /** The provider it comes from, while nothing is typed; null for a typed place. */
  from: string | null;
};

const oneLine = (text: string) =>
  text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .join(", ");

const placeText = (name: string, address: string) => `${name.trim()}, ${address}`;

/** `unsorted`: a place whose kind isn't set, which may be someone's home. */
type PlaceSource = { id: string | undefined; name: string; address: string; unsorted: boolean };

const sourcesOf = (providers: readonly PlaceProvider[]): PlaceSource[] =>
  providers.flatMap(({ id, name, address, type }) => {
    const line = oneLine(address ?? "");
    return line ? [{ id, name, address: line, unsorted: type === "place" }] : [];
  });

/**
 * Whose addresses a provider gives, each on one line, by name. A place gives
 * its own; a clinician, or a person whose kind isn't set, each of their places' that has
 * one, else their own, unless it's a private person's (`sharesContactDetails`); a removed
 * provider gives none.
 */
export const placeSources = (
  provider: PlaceProvider,
  groupProviders: readonly PlaceProvider[],
): PlaceSource[] => {
  const { type, memberId = null, emergencyRank = null } = provider;
  if (provider.deletedAt) return [];
  const offices =
    type === "clinician" || type === "person"
      ? groupProviders.filter((p) => !p.deletedAt && !!p.id && !!provider.placeIds?.includes(p.id))
      : [];
  const sources = sourcesOf(offices).sort((x, y) => x.name.localeCompare(y.name));
  if (sources.length) return sources;
  const own = !type || isPlaceType(type) || sharesContactDetails({ type, memberId, emergencyRank });
  return own ? sourcesOf([provider]) : [];
};

/** The one place a provider gives, or null: with several, nobody can say which. */
const onlySource = (provider: PlaceProvider, groupProviders: readonly PlaceProvider[]) => {
  const [source, ...others] = placeSources(provider, groupProviders);
  return source && !others.length ? source : null;
};

/**
 * The text that fills an event's place when a provider is added: null when one
 * is stored, or there's none or several to give. A place whose kind isn't set
 * is only ever offered: it may be someone's home, and an assistant reads an
 * event's place.
 */
export const placeToFill = (
  storedPlace: string | null | undefined,
  provider: PlaceProvider,
  groupProviders: readonly PlaceProvider[],
) => {
  if (storedPlace?.trim()) return null;
  const source = onlySource(provider, groupProviders);
  return source && !source.unsorted ? placeText(source.name, source.address) : null;
};

/**
 * The place an event shows: its own place when one is typed, else the first
 * linked provider (in link order) that isn't removed and has an address. With
 * `groupProviders`, the address is the one of its places', and a provider with
 * several gives none. Null when there's neither.
 */
export const shownPlace = (
  place: string | null | undefined,
  providers: readonly PlaceProvider[],
  groupProviders?: readonly PlaceProvider[],
): ShownPlace | null => {
  const typed = oneLine(place ?? "");
  if (typed) return { text: typed, from: null };
  for (const provider of providers) {
    const address = groupProviders
      ? onlySource(provider, groupProviders)?.address
      : !provider.deletedAt && oneLine(provider.address ?? "");
    if (address) return { text: address, from: provider.name };
  }
  return null;
};

/**
 * The places to offer, in order: the linked providers', the group's places, the patient's home, members' shared addresses. An
 * address shows once, where it first comes; `typed` narrows by name or address.
 */
export const placeSuggestions = ({
  linked,
  groupProviders,
  home,
  members = [],
  typed = "",
}: {
  linked: readonly PlaceProvider[];
  groupProviders: readonly PlaceProvider[];
  home?: { name: string; address: string | null } | null;
  members?: readonly PlaceMember[];
  typed?: string;
}): PlaceSuggestion[] => {
  const offices = groupProviders.filter((p) => !p.deletedAt && !!p.type && isPlaceType(p.type));
  const candidates = [
    ...[...linked, ...offices].flatMap((provider) =>
      placeSources(provider, groupProviders).map((source) => ({
        ...source,
        id: `provider:${source.id ?? source.name}`,
      })),
    ),
    home && { id: "home", name: home.name, address: home.address },
    ...members.map((m) => ({ id: `member:${m.userId}`, name: m.name, address: m.address })),
  ];
  const needle = typed.trim().toLowerCase();
  const listed = new Set<string>();
  return candidates.flatMap((candidate) => {
    const address = oneLine(candidate?.address ?? "");
    if (!candidate || !address) return [];
    const { id, name } = candidate;
    // Filtered first: a match mustn't be lost to an earlier one the text leaves out.
    if (needle && ![name, address].some((value) => value.toLowerCase().includes(needle))) return [];
    const key = address.toLowerCase();
    if (listed.has(key)) return [];
    listed.add(key);
    return [{ id, name, address, text: placeText(name, address) }];
  });
};

/**
 * The group's place that an event's stored place is, or null: the text a pick
 * saves (its name and address), else its name alone, else its address alone.
 */
export const placeRecord = <P extends PlaceProvider>(
  place: string | null | undefined,
  groupProviders: readonly P[],
): P | null => {
  const text = oneLine(place ?? "").toLowerCase();
  if (!text) return null;
  const places = groupProviders.filter((p) => !p.deletedAt && !!p.type && isPlaceType(p.type));
  const saying = (words: (name: string, address: string) => string) =>
    places.find((p) => words(p.name.trim(), oneLine(p.address ?? "")).toLowerCase() === text);
  return saying(placeText) ?? saying((name) => name) ?? saying((_, address) => address) ?? null;
};

/** The map action for a shown place: "Open <place> in maps", or null when it can't be mapped. */
export const placeMapAction = (
  shown: ShownPlace | null,
  language = activeLanguage(),
): ContactAction | null => {
  const href = shown ? mapsHref(shown.text) : null;
  if (!shown || !href) return null;
  const label = textOf(events)("openInMaps", { place: shown.text, lng: language });
  return { kind: "map", href, label, value: shown.text };
};
