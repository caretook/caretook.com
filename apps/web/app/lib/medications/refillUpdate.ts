import type { ScannedMedication } from "@caretook/data/domain";
import type { MedicationIngredients, MedicationStatus, MedicationUpdateInput } from "@caretook/data/schema";
import type { PickableProvider } from "../providers/providerPicker";

import { isEnteredTwice } from "./contactMatch";
import { scannedProvider } from "./scanFill";
import { isSameName, isSameStrength, sameText } from "./scannedMedications";

// A scanned refill bottle of a medication the group already has: which one it is, and what of its fill the
// label says anew. Only the fill's five facts are ever written: never the name, strength, form, directions or
// schedule, which say what the medication is and have their own history. Pure.

/** The fill's facts a refill bottle may change, in the order they are shown. */
export const REFILL_FIELDS = ["refillsLeft", "lastFilledOn", "rxNumber", "quantity", "pharmacy"] as const;
export type RefillField = (typeof REFILL_FIELDS)[number];

/** A current medication of the group, with its fill as stored. */
export type RefillCurrent = {
  id: string;
  name: string;
  strength: string | null;
  ingredients?: MedicationIngredients | null;
  refillsLeft: number | null;
  lastFilledOn: string | null;
  rxNumber: string | null;
  quantity: string | null;
  pharmacyId: string | null;
  /** Given by a caller whose list holds more than the current ones: only a current one is updated. */
  status?: MedicationStatus;
};

/** One fact the label says anew, as stored values to show (a day as "YYYY-MM-DD", a pharmacy by its name). */
export type RefillChange = { field: RefillField; from: string | null; to: string };

type RefillPatch = Pick<
  MedicationUpdateInput,
  "refillsLeft" | "lastFilledOn" | "rxNumber" | "quantity" | "pharmacyId"
>;

export type RefillUpdate = {
  id: string;
  name: string;
  /** Empty: the label says nothing new. */
  changes: RefillChange[];
  /** What Update writes. */
  patch: RefillPatch;
  /** The same keys' values before, for Undo. */
  before: RefillPatch;
};

/** The current medications a label may be of: the same name (`isSameName`) and strength (`isSameStrength`). */
export const labelMatches = (scanned: ScannedMedication, current: readonly RefillCurrent[]) =>
  current.filter(
    (one) =>
      (one.status ?? "current") === "current" &&
      isSameName(one.name, scanned.name) &&
      isSameStrength(scanned, one),
  );

/**
 * The one current medication this label is a refill of, and what would change; null when the group has none of
 * that name and strength (`isSameStrength`), or two, for the scan can't tell which to change. A fact the
 * label lacks is never changed; the pharmacy only when the group has the one contact of that name, and not where
 * the medicine has that same shop's other entry, unless the person picked this one (`own`).
 */
export function refillUpdate(
  scanned: ScannedMedication,
  current: readonly RefillCurrent[],
  providers: readonly PickableProvider[],
  own = false,
): RefillUpdate | null {
  const same = labelMatches(scanned, current);
  const [match] = same;
  if (!match || same.length > 1) return null;

  const changes: RefillChange[] = [];
  const patch: RefillPatch = {};
  const before: RefillPatch = {};
  if (scanned.refillsLeft !== null && scanned.refillsLeft !== match.refillsLeft) {
    changes.push({
      field: "refillsLeft",
      from: match.refillsLeft === null ? null : String(match.refillsLeft),
      to: String(scanned.refillsLeft),
    });
    patch.refillsLeft = scanned.refillsLeft;
    before.refillsLeft = match.refillsLeft;
  }
  for (const field of ["lastFilledOn", "rxNumber", "quantity"] as const) {
    const to = scanned[field]?.trim();
    if (!to || sameText(to, match[field])) continue;
    changes.push({ field, from: match[field], to });
    patch[field] = to;
    before[field] = match[field];
  }
  // One nobody has said yes to yet changes nothing.
  const pharmacyId = scanned.doubt?.includes("pharmacyName")
    ? null
    : scannedProvider(providers, "pharmacy", scanned).id;
  const pharmacy = providers.find((one) => one.id === pharmacyId);
  const was = providers.find((one) => one.id === match.pharmacyId && !one.deletedAt);
  const twice = !own && !!pharmacy && !!was && isEnteredTwice(pharmacy, was, "pharmacy");
  if (pharmacy && pharmacy.id !== match.pharmacyId && !twice) {
    changes.push({
      field: "pharmacy",
      from: providers.find((one) => one.id === match.pharmacyId)?.name ?? null,
      to: pharmacy.name,
    });
    patch.pharmacyId = pharmacy.id;
    before.pharmacyId = match.pharmacyId;
  }
  // In the order they are shown.
  changes.sort((a, b) => REFILL_FIELDS.indexOf(a.field) - REFILL_FIELDS.indexOf(b.field));
  return { id: match.id, name: match.name, changes, patch, before };
}
