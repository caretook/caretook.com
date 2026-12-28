import type { PickableProvider } from "../providers/providerPicker";
import type { ProviderRole } from "./medicationProviders";

import { isContactOf, isOneContact } from "@caretook/data/domain";
import { fitsRole } from "./medicationProviders";
import { isSamePerson } from "./scanFill";

// Which of the group's contacts a label's prescriber or pharmacy is, where the name read fits closely enough to
// link it with no question. Pure.

export type ContactMatch = { one: PickableProvider } | { several: readonly PickableProvider[] } | null;

const asContact = ({ name }: PickableProvider, role: ProviderRole) => ({
  name,
  pharmacy: role === "pharmacy",
});

/** Whether two of the group's contacts are the same one, entered twice. */
export const isEnteredTwice = (a: PickableProvider, b: PickableProvider, role: ProviderRole) =>
  isOneContact(asContact(a, role), asContact(b, role));

/**
 * The contact a name read closely fits, or the several different ones it may be; null where it fits none. One
 * entered twice is one: the contact named as read, else the one with the fullest name, else the group's first.
 */
export function contactMatch(
  read: string | null,
  role: ProviderRole,
  providers: readonly PickableProvider[],
): ContactMatch {
  const name = read?.trim();
  if (!name) return null;
  const fit = providers.filter(
    (one) => !one.deletedAt && fitsRole(role, one.type) && isContactOf(name, asContact(one, role)),
  );
  if (!fit.length) return null;
  // Every pair, not each beside the first: "J Smith" agrees with both "Jane Smith" and "John Smith".
  if (fit.some((a, i) => fit.slice(i + 1).some((b) => !isEnteredTwice(a, b, role)))) return { several: fit };
  const fullest = fit.reduce((best, one) => (one.name.trim().length > best.name.trim().length ? one : best));
  return { one: fit.find((one) => isSamePerson(one.name, name)) ?? fullest };
}
