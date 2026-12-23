import type { ProviderStatus, ProviderType } from "@caretook/data/schema";
import type { ListChoiceSpec } from "../../components/ui/filterModel";
import type { DirectoryTab } from "./urls";

import { isPlaceType, PROVIDER_TYPES, TAG_PARAM } from "@caretook/data/schema";
import { tagIdsOf, tagIdsOn } from "../tags/tagFilter";
import { placeNameMap, placeNames } from "./providerPlaces";
import { PROVIDER_TAB_PARAM, setTab } from "./urls";

// The provider directory's list: its tab (`?tab=places`, else People) and its
// filters in the URL (`?q=`, then `?type=`, one of the tab's own kinds, and `?tag=`, each repeated for any of several, where the filter sheet's
// sections live: `typeSpec`, `tagSpec`), the display order, and search
// matching. Pure: no React or database here; the list, and later the With
// picker, use it, and web:unit tests it.
//
// Like `timelineFilters`: unknown values read as "no filter", and parameters
// this module doesn't own are kept.

export type { DirectoryTab };
export const DIRECTORY_TABS: readonly DirectoryTab[] = ["people", "places"];

export const otherTab = (tab: DirectoryTab): DirectoryTab => (tab === "people" ? "places" : "people");

/** The tab a provider of this type is on. */
const tabOf = (type: ProviderType): DirectoryTab => (isPlaceType(type) ? "places" : "people");

/** The filter's kind for the group's members: not a provider's type, so theirs alone. */
export const MEMBER_KIND = "member";
export type DirectoryKind = ProviderType | typeof MEMBER_KIND;

/** A tab's kinds, in the filter sheet's order: the group's members head the people. */
export const tabKinds = (tab: DirectoryTab): DirectoryKind[] => [
  ...(tab === "people" ? [MEMBER_KIND as DirectoryKind] : []),
  ...PROVIDER_TYPES.filter((type) => tabOf(type) === tab),
];

export type DirectoryFilters = {
  /** The tab shown; null lists both (the import sheet). */
  tab: DirectoryTab | null;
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

/** The filters in a search string (`location.search`, with or without the `?`); unknown values, and the other tab's kinds, drop. */
export const parseDirectoryFilters = (search: string): DirectoryFilters & { tab: DirectoryTab } => {
  const params = new URLSearchParams(search);
  const tab: DirectoryTab = params.get(PROVIDER_TAB_PARAM) === "places" ? "places" : "people";
  return {
    tab,
    q: (params.get(QUERY_PARAM) ?? "").trim(),
    types: [...new Set(params.getAll(TYPE_PARAM))].filter((kind): kind is DirectoryKind =>
      (tabKinds(tab) as string[]).includes(kind),
    ),
    tags: tagIdsOf(params),
  };
};

/** The filter sheet's sections' ids. */
export const TYPE_SECTION = "type";
export const TAG_SECTION = "tag";

/** The filter sheet's Kind section in the URL: any of the tab's kinds, repeated `?type=`. */
export const typeSpec = (tab: DirectoryTab): ListChoiceSpec => ({
  section: TYPE_SECTION,
  param: TYPE_PARAM,
  pick: "any",
  values: tabKinds(tab),
});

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

/** The other tab's search, or a tab's own: the text (as typed now) and the tags stay; the kinds, which are one tab's, go. */
export const tabSearch = (search: string, tab: DirectoryTab, q: string) => {
  const params = new URLSearchParams(setQuery(search, q));
  params.delete(TYPE_PARAM);
  setTab(params, tab);
  const text = params.toString();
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

const tabOfItem = (item: Listed) => (isMember(item) ? "people" : tabOf(item.type));

/** Everyone and everything on a tab. */
export const onTab = <T extends Listed>(items: readonly T[], tab: DirectoryTab) =>
  items.filter((item) => tabOfItem(item) === tab);

/** A row's kinds: a linked doctor is a member and a clinician. */
const kindsOf = (item: Listed): DirectoryKind[] => [
  ...(isMember(item) ? [MEMBER_KIND as DirectoryKind] : []),
  ...contactsOf(item).map((p) => p.type),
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

const hasTokens = (texts: readonly (string | null | undefined)[], tokens: readonly string[]) => {
  if (tokens.length === 0) return true;
  const haystack = fold(texts.filter(Boolean).join(" "));
  return tokens.every((token) => haystack.includes(token));
};

/** Whether a row matches the search: a member by their name, role and relationship, and all their contacts say. */
const itemMatches = (item: Listed, tokens: string[], names: ReadonlyMap<string, string>) =>
  hasTokens(
    [
      ...(isMember(item) ? [item.name, ...item.words] : []),
      ...contactsOf(item).flatMap((p) => [p.name, p.specialty, placeNames(p, names)]),
    ],
    tokens,
  );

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
  /** The members and current providers that match, A to Z. */
  current: P[];
  /** Past providers that match, listed under the current ones. */
  past: P[];
  /** The home, when it's on this tab and matches: among the current ones, by name. */
  home: HomePlace | null;
  /** How many the tab lists: current, past and the home. */
  count: number;
  /** How many match the same search and tags on the other tab. */
  other: number;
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
 * The list for these filters: the tab's people or places that match any of
 * the kinds, any of the tags (by `tags`; pass only the ones `activeTag` knows)
 * and the search, A to Z, split into current and past. A member has every
 * kind and tag of the contacts linked to them. The home is one of
 * the places, with no kind or tag of its own, so either filter hides it.
 */
export const directoryList = <P extends Listed>(
  items: readonly P[],
  filters: DirectoryFilters,
  tags?: TagsByRecord,
  home?: HomePlace | null,
): DirectoryList<P> => {
  const names = placeNameMap(items.flatMap(contactsOf));
  const tokens = queryTokens(filters.q);
  const tagged = (item: Listed) =>
    filters.tags.length === 0 || contactsOf(item).some((p) => hasAnyTag(tags, p.id, filters.tags));
  const found = items.filter((item) => tagged(item) && itemMatches(item, tokens, names));
  const foundHome = home && filters.tags.length === 0 && homeMatches(home, filters.q) ? home : null;
  const { tab, types } = filters;
  const matching = (tab === null ? found : onTab(found, tab))
    .filter((item) => types.length === 0 || kindsOf(item).some((kind) => types.includes(kind)))
    .sort(compareNames);
  const shownHome = tab === "places" && types.length === 0 ? foundHome : null;
  return {
    current: matching.filter((item) => !isPast(item)),
    past: matching.filter(isPast),
    home: shownHome,
    count: matching.length + (shownHome ? 1 : 0),
    other: tab === null ? 0 : onTab(found, otherTab(tab)).length + (tab === "people" && foundHome ? 1 : 0),
  };
};

/**
 * The filter sheet's choices that would show something: each section's from
 * the list with that section's own choices cleared (the search and the other
 * section still count; current and past both do).
 */
export const directoryChoices = (
  items: readonly Listed[],
  filters: DirectoryFilters,
  tags?: TagsByRecord,
): { [TYPE_SECTION]: Set<string>; [TAG_SECTION]: Set<string> } => {
  const all = (f: DirectoryFilters) => {
    const { current, past } = directoryList(items, f, tags);
    return [...current, ...past];
  };
  return {
    [TYPE_SECTION]: new Set(all({ ...filters, types: [] }).flatMap(kindsOf)),
    [TAG_SECTION]: tagIdsOn(
      all({ ...filters, tags: [] }).flatMap((item) => contactsOf(item).map((p) => p.id)),
      tags ?? new Map(),
    ),
  };
};
