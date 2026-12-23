import type { ProviderContentInput, ProviderType } from "@caretook/data/schema";
import { isPracticeType, PROVIDER_TYPES } from "@caretook/data/schema";
import { PHONE_FIELD, phonesFromForm } from "../core/contactForm";
import { formString } from "../core/form";

export { issuesForRows } from "../core/contactForm";

// The provider sheet's form as a provider: the fields `ProviderForm` posts,
// read into the shape the device writes (`createProvider`, `updateProvider`)
// validate. Pure, so web:unit tests it.

/** The form's field names. */
export const FIELD = {
  type: "type",
  name: "name",
  specialty: "specialty",
  practiceId: "practiceId",
  phoneLabel: PHONE_FIELD.label,
  phoneNumber: PHONE_FIELD.number,
  email: "email",
  address: "address",
  website: "website",
  isPrimary: "isPrimary",
  past: "past",
} as const;

/**
 * The form's type choices, in order: practices first, so one is there to pick
 * when its clinicians are added (B-2630); `person` (shown as "Not set") last. Its own list: PROVIDER_TYPES also
 * builds a database check, so reordering that one would need a migration.
 */
export const PROVIDER_TYPE_CHOICES = [
  "practice",
  "pharmacy",
  "clinician",
  "lab",
  "aide",
  "relative",
  "friend",
  "neighbor",
  "other",
  "person",
] as const satisfies readonly ProviderType[];

const isProviderType = (value: string): value is ProviderType =>
  (PROVIDER_TYPES as readonly string[]).includes(value);

/** Whether a type can say which practice it works at (practices and pharmacies can't). */
export const hasPractice = (type: ProviderType) => !isPracticeType(type);

export type ProviderFormData = {
  input: ProviderContentInput;
  /** For each phone sent, its row in the form (blank rows are left out). */
  phoneRows: number[];
};

/**
 * The provider in a submitted form. Blank phone rows (no label, no number)
 * are dropped; a practice is only read for types that have one. Validation
 * is the write's (the shared Zod schema), so this never refuses anything.
 */
export const providerFromForm = (form: FormData): ProviderFormData => {
  const rawType = formString(form, FIELD.type);
  const type: ProviderType = isProviderType(rawType) ? rawType : "clinician";
  const { phones, phoneRows } = phonesFromForm(form);
  const practiceId = hasPractice(type) ? formString(form, FIELD.practiceId) : "";
  return {
    input: {
      type,
      name: formString(form, FIELD.name),
      specialty: formString(form, FIELD.specialty),
      practiceId: practiceId || null,
      phones,
      email: formString(form, FIELD.email),
      address: formString(form, FIELD.address),
      website: formString(form, FIELD.website),
      status: form.get(FIELD.past) ? "past" : "current",
      isPrimary: !!form.get(FIELD.isPrimary),
    },
    phoneRows,
  };
};
