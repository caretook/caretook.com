import type { ProposedSchedule, ScannedField, ScannedMedication, ScanRow } from "@caretook/data/domain";
import type { MedicationContentInput, MedicationForm } from "@caretook/data/schema";
import type { PickableProvider } from "../providers/providerPicker";
import type { ReviewRow } from "../scan/reviewRows";

import { guessMedicationType } from "@caretook/data/domain";
import { MEDICATION_FORMS, MEDICATION_LIMITS } from "@caretook/data/schema";
import { LONGEST, nameAsRead, suggestProvider } from "./scanFill";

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

/** The longest a value may be, as the form takes it; a contact's name has no limit here. */
const longest = (key: CheckField) => (key in LONGEST ? LONGEST[key as keyof typeof LONGEST] : undefined);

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
  return value.slice(0, longest(key) ?? Infinity);
};

/**
 * The label's reading as the review's one row. A value longer than its field takes is left out, for one cut
 * short would say something else. `unsure`: the reading's own doubts, each with its value. The
 * label's printed lines stay out of `source`: they hold the patient's name and more, and the check never shows
 * them whole. `from`: the row(s) each value here was read from, shown one value at a time as it is fixed.
 */
export function labelRow(scanned: ScannedMedication): ScanRow<CheckField> {
  const read: Checked = {
    name: scanned.name || nameAsRead(scanned),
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
  const doubted = (key: CheckField) =>
    !!scanned.doubt?.includes(SCANNED_KEY[key] ?? (key as ScannedField)) ||
    // The check says the dose times under the directions: only near what those say, they are asked about there.
    (key === "directions" && !!scanned.scheduleNear);
  const from: Checked = {};
  for (const key of CHECK_FIELDS) {
    const rows = scanned.from?.[SCANNED_KEY[key] ?? (key as ScannedField)];
    if (values[key] && rows?.length) from[key] = rows.join("\n");
  }
  return {
    reading: { values, unsure: CHECK_FIELDS.filter((key) => values[key] && doubted(key)) },
    source: "",
    ...(Object.keys(from).length > 0 && { from }),
  };
}

/** Whether the row's name is still only what was read, on no list: the nearest names are offered with it. */
export const namePicks = (scanned: ScannedMedication, values: Checked) =>
  scanned.nameRead && (!values.name || values.name === scanned.nameRead.text) ? scanned.nameRead : null;

/**
 * The type of the label as the check leaves it. What the label's words or its barcode said stands (`typeSaid`, or a
 * type the values as scanned don't account for: a view gone by the end said it). Else it was a guess from the name
 * and numbers, made again from the values as they stand now: a misread one may have been corrected.
 */
function checkedType(scanned: ScannedMedication, values: Checked) {
  const { name, rxNumber, prescriberName, pharmacyName } = scanned;
  const fromValues = guessMedicationType({ name, rxNumber, prescriberName, pharmacyName });
  if (scanned.type && (scanned.typeSaid || scanned.type !== fromValues)) return scanned.type;
  return guessMedicationType({
    name: values.name,
    rxNumber: values.rxNumber,
    prescriberName: values.prescriber,
    pharmacyName: values.pharmacy,
  });
}

/**
 * The scan as the check leaves it, for the full form ("More details"): each value as it stands now, the doubts
 * still open, the schedule its directions propose now. One only near what they say is in doubt with them, and
 * settled with them.
 */
export function checkedMedication(
  scanned: ScannedMedication,
  row: Pick<ReviewRow<CheckField>, "values" | "unsure">,
  proposed: ProposedSchedule | null,
): ScannedMedication {
  const { values } = row;
  const picks = namePicks(scanned, values);
  // In the form the dose times have a "?" of their own: the directions keep one only for how they were read.
  const near = !!proposed?.near && row.unsure.includes("directions");
  const misread = scanned.doubt?.includes("directions") && values.directions === scanned.directions?.trim();
  const unsure = row.unsure.filter((key) => key !== "directions" || !near || misread);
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
    type: checkedType(scanned, values),
    schedule: proposed?.schedule ?? null,
    ...(near && { scheduleNear: true as const }),
    prescriberName: values.prescriber ?? null,
    pharmacyName: values.pharmacy ?? null,
    ...(unsure.length > 0 && {
      doubt: unsure.map((key) => SCANNED_KEY[key] ?? (key as ScannedField)),
    }),
  };
}

/** The contact lines the check can't link: the group has no contact of that name, or two. */
export const unlinked = (values: Checked, providers: readonly PickableProvider[]) =>
  (["prescriber", "pharmacy"] as const).filter(
    (role) => !!values[role] && !suggestProvider(providers, role, values[role]).id,
  );

/**
 * What the checked row is saved as. Its prescriber and pharmacy are linked when the group has the one contact
 * of that name and kind; a name it has none for is left to the full form, which adds contacts. The schedule is
 * the one its directions plainly say, else unknown; the type is the scan's guess, else none, which the full
 * form starts the same label on: the two ways save it alike (B-3654).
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
