import type { ProviderStatus, ProviderType } from "@caretook/data/schema";
import type { ListChoiceSpec } from "../../components/ui/filterModel";
import type { ContactSide } from "./urls";

import { isPlaceType, PROVIDER_TYPES, TAG_PARAM } from "@caretook/data/schema";
import { tagIdsOf, tagIdsOn } from "../tags/tagFilter";
import { placeNameMap, placeNames } from "./providerPlaces";
import { CONTACT_SIDE_PARAM } from "./urls";

// The contacts list: one list, A to Z, and its filters in the URL (`?q=`, then
// the filter sheet's sections: `?tab=`, people or places; `?type=`, a kind, and
// `?tag=`, each repeated for any of several: `sideSpec`, `typeSpec`, `tagSpec`), the
// display order, and search matching. Pure: no React or database here; the
// list and the pickers use it, and web:unit tests it.
//
// Like `timelineFilters`: unknown values read as "no filter", and parameters
// this module doesn't own are kept.

export type { ContactSide };
export const CONTACT_SIDES: readonly ContactSide[] = ["people", "places"];

/** The side a contact of this type is on. */
const sideOf = (type: ProviderType): ContactSide => (isPlaceType(type) ? "places" : "people");

/** The filter's kind for the group's members: not a provider's type, so theirs alone. */
export const MEMBER_KIND = "member";
/** The filter's one kind for the people and places whose kind isn't set. */
export const UNSET_KIND = "unset";
type SetType = Exclude<ProviderType, "person" | "place">;
export type DirectoryKind = SetType | typeof MEMBER_KIND | typeof UNSET_KIND;

const isSet = (type: ProviderType): type is SetType => type !== "person" && type !== "place";

/** A contact's kind as the filter has it. */
const kindOf = (type: ProviderType): DirectoryKind => (isSet(type) ? type : UNSET_KIND);

/** Every kind a saved contact can have, in the filter's order: people's, then places', then not set. */
export const CONTACT_KINDS: readonly Exclude<DirectoryKind, typeof MEMBER_KIND>[] = [
  ...CONTACT_SIDES.flatMap((side) => PROVIDER_TYPES.filter(isSet).filter((type) => sideOf(type) === side)),
  UNSET_KIND,
];

/** The filter sheet's kinds: the group's members, then the contacts'. */
export const DIRECTORY_KINDS: readonly DirectoryKind[] = [MEMBER_KIND, ...CONTACT_KINDS];

export type DirectoryFilters = {
  /** People or places alone; null is both. */
  side: ContactSide | null;
  /** What's typed in the search box (trimmed), or "". */
  q: string;
  /** The kinds chosen (any of them); none is every kind. */
  types: readonly DirectoryKind[];
  /** The tag ids chosen (any of them); none is no tag filter. Whether the group has them is the screen's to check (`activeTag`). */
  tags: readonly string[];
};

export const QUERY_PARAM = "q";
export const TYPE_PARAM = "type";

export const isProviderType = (value: string | null): value is ProviderType =>
  (PROVIDER_TYPES as readonly string[]).includes(value ?? "");

/** The filters in a search string (`location.search`, with or without the `?`); unknown values drop. */
export const parseDirectoryFilters = (search: string): DirectoryFilters => {
  const params = new URLSearchParams(search);
  const side = params.get(CONTACT_SIDE_PARAM);
  const kinds = params.getAll(TYPE_PARAM).map((value) => (isProviderType(value) ? kindOf(value) : value));
  return {
    side: CONTACT_SIDES.find((known) => known === side) ?? null,
    q: (params.get(QUERY_PARAM) ?? "").trim(),
    types: [...new Set(kinds)].filter((kind): kind is DirectoryKind =>
      (DIRECTORY_KINDS as readonly string[]).includes(kind),
    ),
    tags: tagIdsOf(params),
  };
};

/** The filter sheet's sections' ids. */
export const SIDE_SECTION = "side";
export const TYPE_SECTION = "type";
export const TAG_SECTION = "tag";

/** The filter sheet's Show section in the URL: people or places, `?tab=`. */
export const sideSpec: ListChoiceSpec = {
  section: SIDE_SECTION,
  param: CONTACT_SIDE_PARAM,
  pick: "one",
  values: CONTACT_SIDES,
};

/** Its Kind section: any of the kinds, repeated `?type=`. */
export const typeSpec: ListChoiceSpec = {
  section: TYPE_SECTION,
  param: TYPE_PARAM,
  pick: "any",
  values: DIRECTORY_KINDS,
};

/** Its Tag section: any of the group's tags (`tagIds`), repeated `?tag=`. */
export const tagSpec = (tagIds: readonly string[]): ListChoiceSpec => ({
  section: TAG_SECTION,
  param: TAG_PARAM,
  pick: "any",
  values: tagIds,
});

/** Search for `q` (trimmed; empty clears the search): the search goes first, every other parameter stays. */
export const setQuery = (search: string, q: string) => {
  const params = new URLSearchParams(search);
  const next = q.trim();
  if (next === (params.get(QUERY_PARAM) ?? "").trim()) return search;
  params.delete(QUERY_PARAM);
  const out = new URLSearchParams();
  if (next) out.set(QUERY_PARAM, next);
  for (const [key, value] of params) out.append(key, value);
  const text = out.toString();
  return text ? `?${text}` : "";
};

// ---------------------------------------------------------------------------
// Order and matching
// ---------------------------------------------------------------------------

export type ListedProvider = {
  id: string;
  type: ProviderType;
  name: string;
  specialty: string | null;
  placeIds: readonly string[];
  status: ProviderStatus;
  isPrimary: boolean;
};

/** A member of the group in the list: one person, whatever saved contacts are linked to them. */
export type ListedMember<P extends ListedProvider = ListedProvider> = {
  kind: typeof MEMBER_KIND;
  /** Their user id. */
  id: string;
  /** Their own name, never a contact's. */
  name: string;
  /** What else a search finds them by: their role, how they're related. */
  words: readonly string[];
  /** The saved contacts linked to them, in the order they were saved. */
  contacts: readonly P[];
};

/** A row of the list: a saved person or place, or a member. */
export type Listed = ListedProvider | ListedMember;

export const isMember = <T extends Listed>(item: T): item is Extract<T, { kind: typeof MEMBER_KIND }> =>
  "kind" in item;

/** The saved contacts a row stands for: its own, or a member's linked ones. */
const contactsOf = (item: Listed): readonly ListedProvider[] => (isMember(item) ? item.contacts : [item]);

const sideOfItem = (item: Listed) => (isMember(item) ? "people" : sideOf(item.type));

/** A row's kinds: a linked doctor is a member and a clinician. */
const kindsOf = (item: Listed): DirectoryKind[] => [
  ...(isMember(item) ? [MEMBER_KIND as DirectoryKind] : []),
  ...contactsOf(item).map((p) => kindOf(p.type)),
];

/** A member is current, whatever a contact of theirs says. */
const isPast = (item: Listed) => !isMember(item) && item.status === "past";

const collator = new Intl.Collator(undefined, { sensitivity: "base", numeric: true });

/** By name alone, then id: the directory's own order. */
export const compareNames = (a: { id?: string; name: string }, b: { id?: string; name: string }) =>
  collator.compare(a.name, b.name) || collator.compare(a.id ?? "", b.id ?? "");

/** 0 primary (and current), 1 current, 2 past. */
const rank = (p: ListedProvider) => (p.status === "past" ? 2 : p.isPrimary ? 0 : 1);

/** The pickers' order: primary first, then current, then past, each by name (then id, so it's stable). */
export const compareProviders = (a: ListedProvider, b: ListedProvider) =>
  rank(a) - rank(b) || collator.compare(a.name, b.name) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/** Lowercased, without accents, so "jose" finds "José". */
export const fold = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();

/** The words of a search, folded. */
export const queryTokens = (q: string) => fold(q).split(/\s+/).filter(Boolean);

/**
 * Whether a provider matches every word of the search, each somewhere in its
 * name, specialty (or role) or its places' names: "cardio" finds the
 * cardiologist, and a clinic's name finds its clinicians. No words match all.
 */
export const matchesQuery = (provider: ListedProvider, tokens: string[], places?: string | null) =>
  hasTokens([provider.name, provider.specialty, places], tokens);

const haystackOf = (texts: readonly (string | null | undefined)[]) => fold(texts.filter(Boolean).join(" "));

const hasTokens = (texts: readonly (string | null | undefined)[], tokens: readonly string[]) => {
  const haystack = haystackOf(texts);
  return tokens.every((token) => haystack.includes(token));
};

/** What a kind is called where it's read ("Pharmacy Pharmacies"), for the search. */
export type KindWords = (kind: DirectoryKind) => string;

/**
 * Whether a row matches the search: a member by their name, role and
 * relationship, and all their contacts say; anyone by a word of their kind
 * too, from its start ("pharm", but "ian" isn't every clinician).
 */
const itemMatches = (
  item: Listed,
  tokens: string[],
  names: ReadonlyMap<string, string>,
  kindWords: KindWords,
) => {
  if (tokens.length === 0) return true;
  const haystack = haystackOf([
    ...(isMember(item) ? [item.name, ...item.words] : []),
    ...contactsOf(item).flatMap((p) => [p.name, p.specialty, placeNames(p, names)]),
  ]);
  const kinds = kindsOf(item).filter((kind) => kind !== UNSET_KIND);
  const starts = kinds.flatMap((kind) => queryTokens(kindWords(kind)));
  return tokens.every((token) => haystack.includes(token) || starts.some((word) => word.startsWith(token)));
};

/** The care recipient's home as the lists show it: "Edie's home", whose address it is, and the address. */
export type HomePlace = { name: string; owner: string; address: string };

/** Quotes and apostrophes, straight or curly: a phone types one kind, a name is written with the other. */
const bare = (text: string) => text.replace(/['"\u2018\u2019\u201c\u201d]/g, "");

/** Whether the home matches every word of a search, each in its name or address, as a provider would (`matchesQuery`). */
export const homeMatches = (home: HomePlace, q: string) => {
  const haystack = fold(bare(`${home.name} ${home.address}`));
  return queryTokens(bare(q)).every((token) => haystack.includes(token));
};

export type DirectoryList<P extends Listed> = {
  /** The members and current contacts that match, A to Z. */
  current: P[];
  /** Past contacts that match, listed under the current ones. */
  past: P[];
  /** The home, when it matches: among the current ones, by name. */
  home: HomePlace | null;
  /** How many are listed: current, past and the home. */
  count: number;
};

/** Each record's tags by its id (`useGroupRecordTags`). */
export type TagsByRecord = ReadonlyMap<string, readonly { id: string; name: string }[]>;

/** Whether a record carries the tag; no tag (null) keeps every record. */
export const hasTag = (tags: TagsByRecord | undefined, recordId: string, tagId: string | null) =>
  !tagId || !!tags?.get(recordId)?.some((t) => t.id === tagId);

/** Whether a record carries any of the tags; none chosen keeps every record. */
export const hasAnyTag = (tags: TagsByRecord | undefined, recordId: string, tagIds: readonly string[]) =>
  tagIds.length === 0 || tagIds.some((id) => hasTag(tags, recordId, id));

/**
 * The list for these filters: the people and places, or one side of them, that match any of
 * the kinds, any of the tags (by `tags`; pass only the ones `activeTag` knows)
 * and the search, A to Z, split into current and past. A member has every
 * kind and tag of the contacts linked to them. The home is one of
 * the places, with no kind or tag of its own, so either filter hides it.
 */
export const directoryList = <P extends Listed>(
  items: readonly P[],
  { side, q, types, tags: tagIds }: DirectoryFilters,
  {
    tags,
    home,
    kindWords = () => "",
  }: { tags?: TagsByRecord; home?: HomePlace | null; kindWords?: KindWords } = {},
): DirectoryList<P> => {
  const names = placeNameMap(items.flatMap(contactsOf));
  const tokens = queryTokens(q);
  const matching = items
    .filter(
      (item) =>
        (side === null || sideOfItem(item) === side) &&
        (types.length === 0 || kindsOf(item).some((kind) => types.includes(kind))) &&
        (tagIds.length === 0 || contactsOf(item).some((p) => hasAnyTag(tags, p.id, tagIds))) &&
        itemMatches(item, tokens, names, kindWords),
    )
    .sort(compareNames);
  const homeShows = side !== "people" && types.length === 0 && tagIds.length === 0;
  const shownHome = home && homeShows && homeMatches(home, q) ? home : null;
  return {
    current: matching.filter((item) => !isPast(item)),
    past: matching.filter(isPast),
    home: shownHome,
    count: matching.length + (shownHome ? 1 : 0),
  };
};

/**
 * The filter sheet's choices that would show something: each section's from
 * the list with that section's own choices cleared (the search and the other
 * sections still count; current and past both do).
 */
export const directoryChoices = (
  items: readonly Listed[],
  filters: DirectoryFilters,
  options: Parameters<typeof directoryList>[2] = {},
) => {
  const shown = (cleared: Partial<DirectoryFilters>) => {
    const { current, past, home } = directoryList(items, { ...filters, ...cleared }, options);
    return { rows: [...current, ...past], home };
  };
  const bySide = shown({ side: null });
  return {
    [SIDE_SECTION]: new Set<string>([...bySide.rows.map(sideOfItem), ...(bySide.home ? ["places"] : [])]),
    [TYPE_SECTION]: new Set<string>(shown({ types: [] }).rows.flatMap(kindsOf)),
    [TAG_SECTION]: tagIdsOn(
      shown({ tags: [] }).rows.flatMap((item) => contactsOf(item).map((p) => p.id)),
      options.tags ?? new Map(),
    ),
  };
};
