import type { ProviderContentInput, ProviderType } from "@caretook/data/schema";
import type { PlacesInput } from "./providerPlaces";
import { canHavePlaces, isPlaceType, PROVIDER_TYPES } from "@caretook/data/schema";
import { PHONE_FIELD, phonesFromForm } from "../core/contactForm";
import { formString } from "../core/form";

export { issuesForRows } from "../core/contactForm";

// The provider sheet's form as a provider: the fields `ProviderForm` posts,
// read into the shape the device writes (`createProvider`, `updateProvider`)
// validate. Pure, so web:unit tests it.

/** The form's field names. */
export const FIELD = {
  /** Person or place, while adding: the type says which, so nothing reads it. */
  side: "side",
  type: "type",
  name: "name",
  specialty: "specialty",
  placeIds: "placeIds",
  /** The places the form opened with, whatever is chosen since. */
  placeBefore: "placeBefore",
  newPlace: "newPlace",
  phoneLabel: PHONE_FIELD.label,
  phoneNumber: PHONE_FIELD.number,
  email: "email",
  address: "address",
  website: "website",
  hours: "hours",
  isPrimary: "isPrimary",
  past: "past",
} as const;

/**
 * The kinds the form offers, in order, for a person and for a place, the one
 * not set yet first. Their own lists: PROVIDER_TYPES also builds a database
 * check, so reordering that one would need a migration.
 */
export const KIND_CHOICES = {
  person: ["person", "clinician", "aide", "relative", "friend", "neighbor", "other"],
  place: ["place", "practice", "pharmacy", "lab"],
} as const satisfies Record<"person" | "place", readonly ProviderType[]>;

/** Whether a provider is a person or a place; also that side's type while its kind isn't set. */
export type ProviderSide = keyof typeof KIND_CHOICES;
export const sideOf = (type: string): ProviderSide => (isPlaceType(type) ? "place" : "person");

const isProviderType = (value: string): value is ProviderType =>
  (PROVIDER_TYPES as readonly string[]).includes(value);

export type ProviderFormData = {
  input: ProviderContentInput & Required<PlacesInput>;
  /** For each phone sent, its row in the form (blank rows are left out). */
  phoneRows: number[];
};

/**
 * The provider in a submitted form. Blank phone rows (no label, no number)
 * are dropped; places are only read for types that can be at one. Validation
 * is the write's (the shared Zod schema), so this never refuses anything.
 */
export const providerFromForm = (form: FormData): ProviderFormData => {
  const rawType = formString(form, FIELD.type);
  const type: ProviderType = isProviderType(rawType) ? rawType : "person";
  const { phones, phoneRows } = phonesFromForm(form);
  const texts = (name: string) => (canHavePlaces(type) ? form.getAll(name).map(String) : []);
  return {
    input: {
      type,
      name: formString(form, FIELD.name),
      // A place's form shows it only when one is saved: not shown, it stays as it is.
      ...(form.has(FIELD.specialty) && { specialty: formString(form, FIELD.specialty) }),
      placeIds: texts(FIELD.placeIds),
      placesBefore: form.getAll(FIELD.placeBefore).map(String),
      newPlaces: texts(FIELD.newPlace),
      phones,
      email: formString(form, FIELD.email),
      address: formString(form, FIELD.address),
      website: formString(form, FIELD.website),
      ...(isPlaceType(type) && { hours: formString(form, FIELD.hours) }),
      status: form.get(FIELD.past) ? "past" : "current",
      isPrimary: !!form.get(FIELD.isPrimary),
    },
    phoneRows,
  };
};
