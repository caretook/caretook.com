import type { ContactField, ContactKind } from "./contactRules";
import type { ScanListTarget, ScanRow } from "./target";

import { contactRows } from "./contactRules";

/** What Add contact starts from after a scan. Lengths are the form's to clip. */
export type ScannedContact = {
  kind: ContactKind;
  name: string;
  specialty: string | null;
  phone: string | null;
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
      values.name && (values.phone || values.address || values.specialty || values.placeName),
  ).length;

/**
 * A printed or pasted care team page, staff list, discharge sheet or business card as a scan's target: a
 * contact a row. A row reads the name, what they do, one phone, the address and where they work; the patient's
 * own details and fax numbers are read into nothing.
 */
export function contactsTarget(): ScanListTarget<ContactField, ScannedContact> {
  return {
    fields: [
      { key: "name", hint: "The person's or the place's name as printed" },
      { key: "specialty", hint: "The specialty or role, such as Cardiology" },
      { key: "phone", hint: "The phone number, never a fax number" },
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
      address: values.address ?? null,
      placeName: values.placeName ?? null,
    }),
  };
}
