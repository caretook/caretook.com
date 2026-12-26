import type { ContactField, ContactKind } from "./contactRules";
import type { ScanListTarget, ScanRow } from "./target";

import { contactRows } from "./contactRules";

/** What Add contact starts from after a scan. Lengths are the form's to clip. */
export type ScannedContact = {
  kind: ContactKind;
  name: string;
  specialty: string | null;
  phone: string | null;
  /** The page's own words for the number, as printed ("Cell"). */
  phoneLabel: string | null;
  phone2: string | null;
  phone2Label: string | null;
  email: string | null;
  /** Its lines, a line break between. */
  address: string | null;
  /** Where a person works, by the place's name. */
  placeName: string | null;
};

const KINDS: readonly ContactKind[] = ["clinician", "person", "practice", "pharmacy", "lab", "place"];
export const isContactKind = (kind: string | undefined): kind is ContactKind =>
  (KINDS as readonly (string | undefined)[]).includes(kind);
/** Whether a contact of this kind is a place, which people work at. */
export const isPlaceContact = (kind: ContactKind) => kind !== "clinician" && kind !== "person";

/**
 * How much a text is a page of contacts: its rows that name someone and say how to reach them, what they do or
 * where they work. A name alone is only a mention.
 */
export const weighContacts = (rows: readonly ScanRow<ContactField>[]) =>
  rows.filter(
    ({ reading: { values } }) =>
      values.name && (values.phone || values.email || values.address || values.specialty || values.placeName),
  ).length;

/**
 * A printed or pasted care team page, staff list, discharge sheet or business card as a scan's target: a
 * contact a row. A row reads the name, what they do, two phones with their labels, an email, the address and
 * where they work; the patient's own details and fax numbers are read into nothing.
 */
export function contactsTarget(): ScanListTarget<ContactField, ScannedContact> {
  return {
    fields: [
      { key: "name", hint: "The person's or the place's name as printed" },
      { key: "specialty", hint: "The specialty or role, such as Cardiology" },
      { key: "phone", hint: "The phone number, never a fax number" },
      { key: "phoneLabel", hint: "What the page calls the phone number, such as Office", quiet: true },
      { key: "phone2", hint: "A second phone number, never a fax number", rulesOnly: true },
      { key: "phone2Label", hint: "What the page calls the second phone number", quiet: true },
      { key: "email", hint: "The email address" },
      { key: "address", hint: "The street address" },
      { key: "placeName", hint: "The clinic or hospital where the person works" },
      { key: "kind", hint: "Whether this is a person or a place", quiet: true },
    ],
    rows: "many",
    readRows: contactRows,
    toDraft: ({ values }) => ({
      kind: isContactKind(values.kind) ? values.kind : "person",
      name: values.name ?? "",
      specialty: values.specialty ?? null,
      phone: values.phone ?? null,
      phoneLabel: values.phoneLabel ?? null,
      phone2: values.phone2 ?? null,
      phone2Label: values.phone2Label ?? null,
      email: values.email ?? null,
      address: values.address ?? null,
      placeName: values.placeName ?? null,
    }),
  };
}
