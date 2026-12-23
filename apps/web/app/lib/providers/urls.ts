import type { PLACE_TYPES, ProviderType } from "@caretook/data/schema";
import type { Search } from "../core/urls";

import { groupHome, searchString, segment } from "../core/urls";

/** The directory's tabs: People, then Places. */
export type DirectoryTab = "people" | "places";

/**
 * The provider types and the tab each is on, for dropping an unknown one. Not the schema's
 * PROVIDER_TYPES: that module defines the provider table, and every /app page
 * loads this one (appUrls), so it would bring drizzle-orm with it. Its type
 * keeps it in step with the schema's lists: a type missing or extra, or on
 * the other tab than PLACE_TYPES puts it, fails the typecheck.
 */
const PROVIDER_TYPE_TABS: {
  [T in ProviderType]: T extends (typeof PLACE_TYPES)[number] ? "places" : "people";
} = {
  clinician: "people",
  practice: "places",
  pharmacy: "places",
  lab: "places",
  other: "people",
  aide: "people",
  relative: "people",
  friend: "people",
  neighbor: "people",
  person: "people",
  place: "places",
};

/** A new provider's type (`contacts/new?type=pharmacy`), the same parameter as the directory's type filter. */
export const PROVIDER_TYPE_PARAM = "type";

/** The directory's tab: `?tab=places`, or nothing for People. A new provider starts on its side. */
export const PROVIDER_TAB_PARAM = "tab";

/** The tab in the URL's parameters: People is none. */
export const setTab = (params: URLSearchParams, tab: DirectoryTab) => {
  if (tab === "places") params.set(PROVIDER_TAB_PARAM, tab);
  else params.delete(PROVIDER_TAB_PARAM);
};

/** The path segment that was `providers` before the list was called Contacts: a group's, or a setup step's. */
const OLD_SEGMENT = /^(\/app\/groups\/[^/]+(?:\/setup)?)\/providers(?=\/|$)/;

/**
 * An old `/providers…` address as today's `/contacts…`: only that segment changes, so ids, the
 * search and `hash` stay as they were (a loader's request has no hash: the address bar does).
 */
export const contactsAddress = ({ pathname, search }: Pick<URL, "pathname" | "search">, hash = "") =>
  `${pathname.replace(OLD_SEGMENT, "$1/contacts")}${search}${hash}`;

export const providerUrls = {
  /** A group's provider directory, with its search and filters (`?q=`, `?tab=`, `?type=`) carried through. */
  providers: (groupId: string, search?: Search) => `${groupHome(groupId)}/contacts${searchString(search)}`,
  /**
   * The add sheet over the directory, carrying the list's search and filters.
   * `type` starts the form as that type (it's also the list's type filter, so
   * it replaces one already there), over its own tab; an unknown type is dropped.
   */
  newProvider: (groupId: string, { type, search }: { type?: ProviderType; search?: Search } = {}) => {
    const params = new URLSearchParams(searchString(search));
    if (type && Object.hasOwn(PROVIDER_TYPE_TABS, type)) {
      params.set(PROVIDER_TYPE_PARAM, type);
      setTab(params, PROVIDER_TYPE_TABS[type]);
    }
    return `${groupHome(groupId)}/contacts/new${searchString(params)}`;
  },
  /** The import sheet over the directory (copying providers from another group), carrying the list's search and filters. */
  importProviders: (groupId: string, search?: Search) =>
    `${groupHome(groupId)}/contacts/import${searchString(search)}`,
  /** The edit sheet for one provider, over the directory, carrying the list's search and filters. */
  editProvider: (groupId: string, providerId: string, search?: Search) =>
    `${groupHome(groupId)}/contacts/${segment(providerId)}/edit${searchString(search)}`,
  /** A provider's page: details, contact actions and their shared live notes. */
  provider: (groupId: string, providerId: string) => `${groupHome(groupId)}/contacts/${segment(providerId)}`,
  /** A member's page: a contact's, with their role and all that is linked to them. */
  memberPage: (groupId: string, userId: string) => `${groupHome(groupId)}/people/${segment(userId)}`,
} as const;
