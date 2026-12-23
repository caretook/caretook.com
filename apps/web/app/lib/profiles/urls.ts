import type { FileOwner } from "@caretook/data/domain";

import { carePeriodUrls } from "../care-periods/urls";
import { groupHome, segment } from "../core/urls";
import { medicationUrls } from "../medications/urls";
import { providerUrls } from "../providers/urls";
import { todoUrls } from "../todos/urls";

/** The recipient's profile's edit sheets, in the order the page shows them (`…/profile/<sheet>`). */
export const PROFILE_SHEETS = ["basics", "location", "note", "routine", "contact", "emergency"] as const;
export type ProfileSheet = (typeof PROFILE_SHEETS)[number];
const isProfileSheet = (sheet: unknown): sheet is ProfileSheet =>
  (PROFILE_SHEETS as readonly unknown[]).includes(sheet);

/** On the emergency sheet's URL: the saved person to add to the list as it opens. */
export const EMERGENCY_ADD_PARAM = "add";

/** The profile's bands a link can land on: their HTML ids. */
export const PROFILE_ANCHORS = { allergies: "allergies", location: "location" } as const;

/** The page of what a file is on: the entry's, or the record's. */
const ownerPage = (groupId: string, owner: FileOwner) => {
  if ("entryId" in owner) return `${groupHome(groupId)}/entries/${segment(owner.entryId)}`;
  const { subject, id } = owner.noteOf;
  if (subject === "provider") return providerUrls.provider(groupId, id);
  if (subject === "medication") return medicationUrls.medication(groupId, id);
  if (subject === "carePeriod") return carePeriodUrls.period(groupId, id);
  return todoUrls.todo(groupId, id);
};

export const profileUrls = {
  /**
   * The care recipient's profile (not a group section), or one of its edit
   * sheets over it. An unknown sheet is dropped (the profile).
   */
  profile: (groupId: string, sheet?: ProfileSheet) =>
    `${groupHome(groupId)}/profile${isProfileSheet(sheet) ? `/${sheet}` : ""}`,
  /** The emergency sheet with a saved person put on the list, for the phone they lack. */
  addEmergencyContact: (groupId: string, contactId: string) =>
    `${groupHome(groupId)}/profile/emergency?${EMERGENCY_ADD_PARAM}=${encodeURIComponent(contactId)}`,
  /** The recipient's printable emergency sheet (a page, not a sheet over the profile). */
  profilePrint: (groupId: string) => `${groupHome(groupId)}/profile/print`,
  /** The add-an-insurance-plan sheet over the profile (writers). */
  newInsurancePlan: (groupId: string) => `${groupHome(groupId)}/profile/insurance/new`,
  /** One insurance plan's sheet over the profile: change or remove it (writers). */
  insurancePlan: (groupId: string, planId: string) =>
    `${groupHome(groupId)}/profile/insurance/${segment(planId)}`,
  /** The profile at its Allergies band, where every member reads them and writers add and open them. */
  profileAllergies: (groupId: string) => `${groupHome(groupId)}/profile#${PROFILE_ANCHORS.allergies}`,
  /** The profile at its Location, where every member reads the home's address. */
  profileLocation: (groupId: string) => `${groupHome(groupId)}/profile#${PROFILE_ANCHORS.location}`,
  /** The add-an-allergy sheet over the profile (writers). */
  newAllergy: (groupId: string) => `${groupHome(groupId)}/profile/allergies/new`,
  /** One allergy's sheet over the profile: change or remove it (writers). */
  allergy: (groupId: string, allergyId: string) =>
    `${groupHome(groupId)}/profile/allergies/${segment(allergyId)}`,
  /** The add-a-condition sheet over the profile (conditions). */
  newCondition: (groupId: string) => `${groupHome(groupId)}/profile/conditions/new`,
  /** One condition's sheet over the profile. */
  condition: (groupId: string, conditionId: string) =>
    `${groupHome(groupId)}/profile/conditions/${segment(conditionId)}`,
  /** A condition's edit sheet over the profile. */
  editCondition: (groupId: string, conditionId: string) =>
    `${groupHome(groupId)}/profile/conditions/${segment(conditionId)}/edit`,
  /** The add-a-document sheet over the profile (writers). */
  newDocument: (groupId: string) => `${groupHome(groupId)}/profile/documents/new`,
  /** One document's sheet over the profile. */
  document: (groupId: string, documentId: string) =>
    `${groupHome(groupId)}/profile/documents/${segment(documentId)}`,
  /** One file of a note or event: its sheet, a page of the entry's own. */
  entryFile: (groupId: string, entryId: string, documentId: string) =>
    `${ownerPage(groupId, { entryId })}/files/${segment(documentId)}`,
  /** The page of what a file is on: an entry's, a provider's, a medication's, a care period's or a todo's. */
  fileOwner: ownerPage,
  /** One file of an entry or a record: its sheet, under that page. */
  ownerFile: (groupId: string, owner: FileOwner, documentId: string) =>
    `${ownerPage(groupId, owner)}/files/${segment(documentId)}`,
} as const;
