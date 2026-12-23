import type { ProviderType } from "@caretook/data/schema";
import type { ContactAction } from "../providers/contactActions";

import { events } from "@caretook/data/i18n";
import { PLACE_TYPES, sharesContactDetails } from "@caretook/data/schema";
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
  practiceId?: string | null;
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

/**
 * Whose address a provider gives, on one line, or null. A practice, pharmacy or
 * lab gives its own; a clinician their practice's, else their own; a private
 * person (`sharesContactDetails`) and a removed provider give none.
 */
const placeSource = (provider: PlaceProvider, groupProviders: readonly PlaceProvider[]) => {
  if (provider.deletedAt || (provider.type && !sharesContactDetails(provider.type))) return null;
  const practice =
    provider.type === "clinician" && provider.practiceId
      ? groupProviders.find((p) => p.id === provider.practiceId && !p.deletedAt)
      : undefined;
  for (const source of [practice, provider]) {
    const address = oneLine(source?.address ?? "");
    if (source && address) return { id: source.id, name: source.name, address };
  }
  return null;
};

/** The address a provider gives a place, on one line, or null. */
export const providerPlace = (provider: PlaceProvider, groupProviders: readonly PlaceProvider[]) =>
  placeSource(provider, groupProviders)?.address ?? null;

/** The text that fills an event's place when a provider is added: null when one is stored or there's none to give. */
export const placeToFill = (
  storedPlace: string | null | undefined,
  provider: PlaceProvider,
  groupProviders: readonly PlaceProvider[],
) => {
  if (storedPlace?.trim()) return null;
  const source = placeSource(provider, groupProviders);
  return source ? placeText(source.name, source.address) : null;
};

/**
 * The place an event shows: its own place when one is typed, else the first
 * linked provider (in link order) that isn't removed and has an address. With
 * `groupProviders`, the address is the one `providerPlace` gives. Null when
 * there's neither.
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
      ? providerPlace(provider, groupProviders)
      : !provider.deletedAt && oneLine(provider.address ?? "");
    if (address) return { text: address, from: provider.name };
  }
  return null;
};

/**
 * The places to offer, in order: the linked providers', the group's practices,
 * pharmacies and labs, the patient's home, members' shared addresses. An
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
  const offices = groupProviders.filter(
    (p) => !p.deletedAt && (PLACE_TYPES as readonly (string | null | undefined)[]).includes(p.type),
  );
  const candidates = [
    ...[...linked, ...offices].map((provider) => {
      const source = placeSource(provider, groupProviders);
      return source && { ...source, id: `provider:${source.id ?? source.name}` };
    }),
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
