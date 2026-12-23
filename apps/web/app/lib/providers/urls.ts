import type { ProviderType } from "@caretook/data/schema";
import type { Search } from "../core/urls";

import { groupHome, searchString, segment } from "../core/urls";

/** The two sides of the contacts, which the list can show alone. */
export type ContactSide = "people" | "places";

/**
 * The provider types, for dropping an unknown one. Not the schema's
 * PROVIDER_TYPES: that module defines the provider table, and every /app page
 * loads this one (appUrls), so it would bring drizzle-orm with it. Its type
 * keeps it in step: a type missing or extra fails the typecheck.
 */
const KNOWN_TYPES: Record<ProviderType, true> = {
  clinician: true,
  practice: true,
  pharmacy: true,
  lab: true,
  other: true,
  aide: true,
  relative: true,
  friend: true,
  neighbor: true,
  person: true,
  place: true,
};

/** A new provider's type (`contacts/new?type=pharmacy`), the same parameter as the directory's type filter. */
export const PROVIDER_TYPE_PARAM = "type";

/** People or places alone (`?tab=places`): a filter, named for the tabs it once was so their links still open it. A new contact starts on its side. */
export const CONTACT_SIDE_PARAM = "tab";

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
   * it replaces one already there, and a side it may not be on); an unknown type is dropped.
   */
  newProvider: (groupId: string, { type, search }: { type?: ProviderType; search?: Search } = {}) => {
    const params = new URLSearchParams(searchString(search));
    if (type && Object.hasOwn(KNOWN_TYPES, type)) {
      params.set(PROVIDER_TYPE_PARAM, type);
      params.delete(CONTACT_SIDE_PARAM);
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
