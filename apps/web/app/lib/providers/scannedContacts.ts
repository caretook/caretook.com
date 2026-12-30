import type { ContactField, ScannedContact, ScanRow } from "@caretook/data/domain";
import type { ProviderContentInput, ProviderType } from "@caretook/data/schema";
import type { Here } from "../scan/reviewRows";
import type { ImportPlan } from "./providerImport";

import {
  bareContactName,
  isContactKind,
  isJobTitle,
  isPlaceContact,
  placeKindOf,
} from "@caretook/data/domain";
import { canBeAt, isPlaceType, PROVIDER_LIMITS, providerEmailZSchema } from "@caretook/data/schema";
import { phoneLabelFrom } from "./phoneLabels";
import { foldName } from "./providerImport";

// A scanned page's contacts on their way into the group: which are here
// already, what a typed value may be, and the rows and place links a save
// writes. Pure; `addScannedProviders` (providers.sync.ts) writes the plan.

type Listed = Partial<Record<ContactField, string>>;
/** A contact in the group, as the device lists it. */
export type ContactHere = { id: string; type: ProviderType; name: string; deletedAt: string | null };

const isPlaceRow = (values: Listed) => isContactKind(values.kind) && isPlaceContact(values.kind);
/** A name as duplicates compare it: a person without title and letters, a place as it is. */
const nameKey = (name: string, place: boolean) => (place ? foldName(name) : bareContactName(name));

/** The group's live contact of this name: a person among people, a place among places. */
export function contactHere(values: Listed, here: readonly ContactHere[]): ContactHere | undefined {
  if (!values.name?.trim()) return undefined;
  const place = isPlaceRow(values);
  const key = nameKey(values.name, place);
  if (!key) return undefined;
  return here.find(
    (one) => !one.deletedAt && isPlaceType(one.type) === place && nameKey(one.name, place) === key,
  );
}
/** Whether the group has it already (`contactHere`). */
export const isContactHere = (values: Listed, here: readonly ContactHere[]): Here =>
  contactHere(values, here) ? "here" : false;

/** What two rows of one contact share; empty for a row with no name. */
export const sameContact = (values: Listed) => {
  const key = values.name ? nameKey(values.name, isPlaceRow(values)) : "";
  return key && `${isPlaceRow(values) ? "place" : "person"}|${key}`;
};

/** The longest each field takes. */
export const CONTACT_LONGEST: Partial<Record<ContactField, number>> = {
  name: PROVIDER_LIMITS.name,
  specialty: PROVIDER_LIMITS.specialty,
  phone: PROVIDER_LIMITS.phoneNumber,
  phoneLabel: PROVIDER_LIMITS.phoneLabel,
  phone2: PROVIDER_LIMITS.phoneNumber,
  phone2Label: PROVIDER_LIMITS.phoneLabel,
  email: PROVIDER_LIMITS.email,
  address: PROVIDER_LIMITS.address,
  placeName: PROVIDER_LIMITS.name,
};

/** A number's label has no line of its own in the review: one left out is no question to answer. */
const LABELS: readonly ContactField[] = ["phoneLabel", "phone2Label"];

const EMAIL = /[\p{L}\p{N}._%+-]+@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+/gu;
/** The email addresses an entry's printed lines hold, each once. */
export const emailsIn = (source: string) => [
  ...new Map((source.match(EMAIL) ?? []).map((one) => [one.toLowerCase(), one])).values(),
];
/** A phone number of ten digits, or eleven with the country's one. */
const PHONE = /(?<![\d-])(?:\+?1[\s.-]?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}(?![\d-])/g;
/** The phone numbers they hold, never one on a fax's line. */
export const phonesIn = (source: string) =>
  source.split("\n").flatMap((line) => (/\bfax\b/i.test(line) ? [] : (line.match(PHONE) ?? [])));

/**
 * The rows as the review may hold them: a value longer than its field takes is left out and its field unsure.
 * Asked about too: which email, where the entry prints another than the one read (B-4323), and a person's name
 * that is a job's (B-4348).
 */
export const fitContacts = (found: readonly ScanRow<ContactField>[]): ScanRow<ContactField>[] =>
  found.map((row) => {
    const long = (Object.keys(row.reading.values) as ContactField[]).filter(
      (key) => (row.reading.values[key]?.length ?? 0) > (CONTACT_LONGEST[key] ?? Infinity),
    );
    // An email no save would take ("mira..lark@…") would hold up the whole page: kept as seen, and asked about.
    const { name = "", kind, email: read } = row.reading.values;
    const email =
      !long.includes("email") &&
      (!providerEmailZSchema.safeParse(read).success ||
        (!!read && emailsIn(row.source).some((one) => one.toLowerCase() !== read.toLowerCase())));
    const job = !(isContactKind(kind) && isPlaceContact(kind)) && isJobTitle(name);
    if (!long.length && !email && !job) return row;
    const values = { ...row.reading.values };
    for (const key of long) delete values[key];
    const asked = [
      ...long.filter((key) => !LABELS.includes(key)),
      ...(email ? (["email"] as const) : []),
      ...(job ? (["name"] as const) : []),
    ];
    return { ...row, reading: { values, unsure: [...new Set([...row.reading.unsure, ...asked])] } };
  });

/** A value typed into a row, as it is kept: no longer than its field, and a kind only if it is one. */
export const acceptContact = (key: ContactField, value: string) =>
  key === "kind" ? (isContactKind(value) ? value : "") : value.slice(0, CONTACT_LONGEST[key] ?? Infinity);

/** The numbers in the page's order, each under the label its printed words mean. */
const phonesOf = (contact: ScannedContact) =>
  [
    { label: contact.phoneLabel, number: contact.phone },
    { label: contact.phone2Label, number: contact.phone2 },
  ].flatMap(({ label, number }) => (number ? [{ label: phoneLabelFrom(label ?? ""), number }] : []));

const contentOf = (contact: ScannedContact): ProviderContentInput => ({
  type: contact.kind,
  name: contact.name,
  specialty: contact.specialty,
  phones: phonesOf(contact),
  email: contact.email?.trim() || null,
  address: contact.address,
});

/**
 * The rows and place links that add the chosen contacts, in the order to write them: places before the people
 * at them, links last. Where a person works is a chosen place of that name, else a live place here, else one
 * new place, made once however many people share it. A link the rules refuse (`canBeAt`) is left out, with the
 * place it would have made. `rows[n].sourceId` is the chosen row's index, or empty for a place made for a link;
 * `made`: those places' ids.
 */
export function planScannedContacts(
  chosen: readonly ScannedContact[],
  here: readonly ContactHere[],
  newId: () => string = () => crypto.randomUUID(),
): ImportPlan & { made: string[] } {
  const places = new Map<string, { id: string; type: ProviderType }>();
  for (const one of here)
    if (!one.deletedAt && isPlaceType(one.type) && !places.has(foldName(one.name)))
      places.set(foldName(one.name), { id: one.id, type: one.type });

  const ids = chosen.map(() => newId());
  // A chosen place is the one its people point at, over one here of the same name.
  chosen.forEach((contact, i) => {
    if (isPlaceContact(contact.kind)) places.set(foldName(contact.name), { id: ids[i]!, type: contact.kind });
  });

  const added: ImportPlan["rows"] = [];
  const links: ImportPlan["links"] = [];
  const made: string[] = [];
  chosen.forEach((contact, i) => {
    const at = contact.placeName?.trim();
    if (!at || foldName(at) === foldName(contact.name)) return;
    let place = places.get(foldName(at));
    if (!place) {
      const type = placeKindOf(at);
      if (!canBeAt(contact.kind, type)) return;
      place = { id: newId(), type };
      places.set(foldName(at), place);
      made.push(place.id);
      added.push({ id: place.id, sourceId: "", content: { type, name: at } });
    }
    if (canBeAt(contact.kind, place.type)) links.push({ providerId: ids[i]!, placeId: place.id });
  });

  const rows = chosen.map((contact, i) => ({
    id: ids[i]!,
    sourceId: String(i),
    content: contentOf(contact),
  }));
  const placeFirst = (row: ImportPlan["rows"][number]) => (isPlaceType(row.content.type) ? 0 : 1);
  return {
    rows: [...added, ...rows].sort((a, b) => placeFirst(a) - placeFirst(b)),
    links,
    results: [],
    made,
  };
}
