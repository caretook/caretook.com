import type { ScannedField, ScannedMedication, ScanRow } from "@caretook/data/domain";
import type { MedicationContentInput, MedicationForm, MedicationSchedule } from "@caretook/data/schema";
import type { PickableProvider } from "../providers/providerPicker";
import type { ReviewRow } from "../scan/reviewRows";

import { readsNoName } from "@caretook/data/domain";
import { MEDICATION_FORMS, MEDICATION_LIMITS } from "@caretook/data/schema";
import { suggestProvider } from "./scanFill";

// One scanned label on its way through its quick check (`MedicationLabelCheck`): the label's reading as the
// shared review's one row, what a typed value may be, and what the row is saved as or handed to the form as. Pure.

/** The check's lines, in their order: the four to compare first, then what else was read. */
export const CHECK_FIELDS = [
  "name",
  "strength",
  "directions",
  "refillsLeft",
  "form",
  "quantity",
  "rxNumber",
  "lastFilledOn",
  "prescriber",
  "pharmacy",
] as const;
export type CheckField = (typeof CHECK_FIELDS)[number];
type Checked = Partial<Record<CheckField, string>>;

const LONGEST: Partial<Record<CheckField, number>> = {
  name: MEDICATION_LIMITS.name,
  strength: MEDICATION_LIMITS.strength,
  directions: MEDICATION_LIMITS.directions,
  quantity: MEDICATION_LIMITS.quantity,
  rxNumber: MEDICATION_LIMITS.rxNumber,
};

/** The scan's own keys for the check's two contact lines. */
const SCANNED_KEY: Partial<Record<CheckField, ScannedField>> = {
  prescriber: "prescriberName",
  pharmacy: "pharmacyName",
};

const isDay = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value));

/** A value as the check keeps it: no longer than its field takes, a form, a count or a day only if it is one. */
export const acceptChecked = (key: CheckField, value: string): string => {
  if (key === "form") return (MEDICATION_FORMS as readonly string[]).includes(value) ? value : "";
  if (key === "refillsLeft")
    return /^\d{1,2}$/.test(value) && Number(value) <= MEDICATION_LIMITS.refillsMax
      ? String(Number(value))
      : "";
  if (key === "lastFilledOn") return isDay(value) ? value : "";
  return value.slice(0, LONGEST[key] ?? Infinity);
};

/** The name the check opens with: the listed one, else what was read when that can be a name. */
const nameOf = ({ name, nameRead }: ScannedMedication) => {
  const read = nameRead?.text ?? "";
  return name || (read.length > MEDICATION_LIMITS.name || readsNoName(read) ? "" : read);
};

/**
 * The label's reading as the review's one row. A value longer than its field takes is left out, for one cut
 * short would say something else. `unsure`: the reading's own doubts, each with its value. `source`: the
 * label's printed lines.
 */
export function labelRow(scanned: ScannedMedication, source: string): ScanRow<CheckField> {
  const read: Checked = {
    name: nameOf(scanned),
    strength: scanned.strength ?? "",
    directions: scanned.directions ?? "",
    refillsLeft: scanned.refillsLeft === null ? "" : String(scanned.refillsLeft),
    form: scanned.form ?? "",
    quantity: scanned.quantity ?? "",
    rxNumber: scanned.rxNumber ?? "",
    lastFilledOn: scanned.lastFilledOn ?? "",
    prescriber: scanned.prescriberName ?? "",
    pharmacy: scanned.pharmacyName ?? "",
  };
  const values: Checked = {};
  for (const key of CHECK_FIELDS) {
    const value = acceptChecked(key, (read[key] ?? "").trim());
    // Cut to fit is another value: left out.
    if (value && value === (read[key] ?? "").trim()) values[key] = value;
  }
  const doubted = (key: CheckField) => scanned.doubt?.includes(SCANNED_KEY[key] ?? (key as ScannedField));
  return {
    reading: { values, unsure: CHECK_FIELDS.filter((key) => values[key] && doubted(key)) },
    source,
  };
}

/** Whether the row's name is still only what was read, on no list: the nearest names are offered with it. */
export const namePicks = (scanned: ScannedMedication, values: Checked) =>
  scanned.nameRead && (!values.name || values.name === scanned.nameRead.text) ? scanned.nameRead : null;

/**
 * The scan as the check leaves it, for the full form ("More details"): each value as it stands now, the doubts
 * still open, the schedule its directions propose now.
 */
export function checkedMedication(
  scanned: ScannedMedication,
  row: Pick<ReviewRow<CheckField>, "values" | "unsure">,
  schedule: MedicationSchedule | null,
): ScannedMedication {
  const { values } = row;
  const picks = namePicks(scanned, values);
  return {
    name: picks ? "" : (values.name ?? ""),
    nameRead: picks,
    strength: values.strength ?? null,
    form: (values.form as MedicationForm | undefined) ?? null,
    directions: values.directions ?? null,
    quantity: values.quantity ?? null,
    refillsLeft: values.refillsLeft === undefined ? null : Number(values.refillsLeft),
    rxNumber: values.rxNumber ?? null,
    lastFilledOn: values.lastFilledOn ?? null,
    type: scanned.type,
    schedule,
    prescriberName: values.prescriber ?? null,
    pharmacyName: values.pharmacy ?? null,
    ...(row.unsure.length > 0 && {
      doubt: row.unsure.map((key) => SCANNED_KEY[key] ?? (key as ScannedField)),
    }),
  };
}

/** The contact lines whose name the group has no one contact for: the check can't link them. */
export const unlinked = (values: Checked, providers: readonly PickableProvider[]) =>
  (["prescriber", "pharmacy"] as const).filter(
    (role) => !!values[role] && !suggestProvider(providers, role, values[role]).id,
  );

/**
 * What the checked row is saved as. Its prescriber and pharmacy are linked when the group has the one contact
 * of that name and kind; a name it has none for is left to the full form, which adds contacts. The schedule is
 * the one its directions plainly say, else unknown.
 */
export const checkedInput = (
  checked: ScannedMedication,
  providers: readonly PickableProvider[],
): MedicationContentInput => ({
  name: checked.name || (checked.nameRead?.text ?? ""),
  strength: checked.strength,
  form: checked.form,
  directions: checked.directions,
  type: checked.type,
  schedule: checked.schedule ?? { type: "unknown" },
  quantity: checked.quantity,
  refillsLeft: checked.refillsLeft,
  rxNumber: checked.rxNumber,
  lastFilledOn: checked.lastFilledOn,
  prescriberId: suggestProvider(providers, "prescriber", checked.prescriberName).id,
  pharmacyId: suggestProvider(providers, "pharmacy", checked.pharmacyName).id,
});
