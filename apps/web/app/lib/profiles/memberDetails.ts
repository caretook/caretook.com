import type { ContactPhone, MemberDetailsInput } from "@caretook/data/schema";
import type { SharedContact } from "@caretook/data/domain";

import { groupDetails } from "@caretook/data/domain";
import { phonesFromForm } from "../core/contactForm";
import { formString } from "../core/form";
import { parseJson } from "../core/json";
import { parsePhones } from "./phones";

// A member's details for one group as the Members page's sheet edits them:
// how they're related to the recipient, and the group's own phones, email and
// address for them. Pure, so web:unit tests it.

/** A membership's own columns, as the device has them (`contact_phones` is JSON text). */
export type MemberDetailsColumns = {
  relationship: string | null;
  contact_phones: string | null;
  contact_email: string | null;
  contact_address: string | null;
};

export type MemberDetails = SharedContact & { relationship: string | null };

/** A member's relationship and the group's own contact details for them. */
export const memberDetails = (row: MemberDetailsColumns): MemberDetails => ({
  relationship: row.relationship?.trim() || null,
  ...groupDetails({
    contactPhones: parsePhones(row.contact_phones),
    contactEmail: row.contact_email,
    contactAddress: row.contact_address,
  }),
});

/** The sheet's field names (besides the phones); `before` holds the details it opened with, as JSON. */
export const DETAILS_FIELD = {
  relationship: "relationship",
  email: "email",
  address: "address",
  before: "before",
} as const;

const phonesText = (phones: readonly ContactPhone[] | null) =>
  JSON.stringify((phones ?? []).map(({ label, number }) => [label.trim(), number.trim()]));

const same = (field: keyof MemberDetails, a: MemberDetails, b: MemberDetails) =>
  field === "phones"
    ? phonesText(a.phones) === phonesText(b.phones)
    : (a[field] ?? "").trim() === (b[field] ?? "").trim();

/** Whether the device's copy of a member's details is what was saved. */
export const sameDetails = (a: MemberDetails, b: MemberDetails) =>
  (["relationship", "phones", "email", "address"] as const).every((field) => same(field, a, b));

/**
 * A submitted sheet's changes, as `careGroup.updateMemberDetails` takes them:
 * only what differs from what it opened with, so a detail someone else changed
 * meanwhile isn't put back. `phoneRows`: each sent phone's row in the form.
 * `after`: what a next save from the same sheet differs from once these are
 * saved, a detail that wasn't sent still as it opened.
 */
export const detailsFromForm = (form: FormData) => {
  const { phones, phoneRows } = phonesFromForm(form);
  const before = (parseJson(formString(form, DETAILS_FIELD.before)) ?? {}) as Partial<MemberDetails>;
  const opened: MemberDetails = { relationship: null, phones: null, email: null, address: null, ...before };
  const typed = {
    relationship: formString(form, DETAILS_FIELD.relationship),
    phones,
    email: formString(form, DETAILS_FIELD.email),
    address: formString(form, DETAILS_FIELD.address),
  };
  const input: MemberDetailsInput = {
    ...(same("relationship", typed, opened) ? {} : { relationship: typed.relationship }),
    ...(same("phones", typed, opened) ? {} : { phones }),
    ...(same("email", typed, opened) ? {} : { email: typed.email }),
    ...(same("address", typed, opened) ? {} : { address: typed.address }),
  };
  const after: MemberDetails = {
    relationship: input.relationship === undefined ? opened.relationship : typed.relationship,
    phones: input.phones === undefined ? opened.phones : phones,
    email: input.email === undefined ? opened.email : typed.email,
    address: input.address === undefined ? opened.address : typed.address,
  };
  return { input, phoneRows, after };
};
