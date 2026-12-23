import type {
  MedicationForm,
  MedicationSchedule,
  MedicationType,
} from "../../db/schema/medications/medication";
import type { SchedulePass } from "./directionsSchedule";
import type { LabelField, LabelLists } from "./medicationRules";
import type { ScanBarcode, ScanText } from "./scanText";
import type { Reading, ScanField, ScanTarget } from "./target";

import { scheduleFrom } from "./directionsSchedule";
import { printedDay, readLabel, saysForm, saysRefills } from "./medicationRules";
import { scanTokens } from "./scanText";

export type ScannedField = LabelField | "type";

/** A product a box's barcode names. */
export type ScannedProduct = {
  name: string;
  strength: string | null;
  form: MedicationForm | null;
  type: MedicationType | null;
};

/** What the Add medication form starts from after a scan. Lengths are the form's to clip. */
export type ScannedMedication = {
  name: string;
  /** The name as read when it wasn't sure, with the nearest listed ones to pick from. */
  nameRead: { text: string; nearest: string[] } | null;
  strength: string | null;
  form: MedicationForm | null;
  directions: string | null;
  quantity: string | null;
  refillsLeft: number | null;
  rxNumber: string | null;
  /** "YYYY-MM-DD". */
  lastFilledOn: string | null;
  type: MedicationType | null;
  /** Proposed from plain directions, for the person to confirm. */
  schedule: MedicationSchedule | null;
  prescriberName: string | null;
  pharmacyName: string | null;
};

const FIELDS: readonly ScanField<ScannedField>[] = [
  {
    key: "name",
    hint: "The medicine's name as printed, with its salt and release letters, without its strength or form. Not the brand after 'generic for'.",
    unsureShows: "nameRead",
  },
  { key: "strength", hint: "The strength with its unit, such as 20 mg" },
  { key: "form", hint: "The form, such as tablet, capsule or cream", prove: saysForm },
  {
    key: "directions",
    hint: "The full directions for taking or using it, word for word, and nothing after them",
  },
  { key: "quantity", hint: "The quantity dispensed, the number only" },
  { key: "refillsLeft", hint: "The refills left, the number only", prove: saysRefills },
  { key: "rxNumber", hint: "The prescription (Rx) number" },
  { key: "lastFilledOn", hint: "The date it was filled, as printed" },
  { key: "prescriberName", hint: "The name of the doctor who prescribed it" },
  { key: "pharmacyName", hint: "The name of the pharmacy" },
  { key: "nameRead", hint: "The medicine's name as read", quiet: true },
  { key: "type", hint: "Prescription or over the counter", quiet: true },
];

/** "MAPLE EXAMPLE PHARMACY" → "Maple Example Pharmacy", as a contact is written; mixed case stays. */
const nameCase = (text: string | undefined) =>
  !text
    ? null
    : text !== text.toUpperCase()
      ? text
      : text
          .toLowerCase()
          .replace(
            /(^|[^\p{L}'’])(\p{L})/gu,
            (_, before: string, letter: string) => before + letter.toUpperCase(),
          )
          .replace(/\b(?:Md|Do|Np)\b/g, (letters) => letters.toUpperCase());

/** A medicine's label as a scan's target, one medication a scan. */
export function medicationTarget({
  matchName,
  nearestNames,
  lookUpBarcode,
  passes,
  now,
}: LabelLists & {
  /** The one product a barcode names, or null: for none, or more than one. */
  lookUpBarcode: (barcode: ScanBarcode) => ScannedProduct | null;
  /** The group's med times, for the proposed schedule. */
  passes: readonly SchedulePass[];
  now: () => Date;
}): ScanTarget<ScannedField, ScannedMedication> {
  return {
    fields: FIELDS,
    rows: "one",
    read({ lines, barcodes }: ScanText): Reading<ScannedField> {
      // Today where the phone is: a fill date can't be later.
      const at = now();
      const today = new Date(at.getTime() - at.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
      const values: Reading<ScannedField>["values"] = {};
      const unsure = new Set<ScannedField>();
      for (const [key, answer] of Object.entries(readLabel(lines, { matchName, nearestNames }, today)) as [
        LabelField,
        { value?: string; unsure?: true },
      ][])
        if (answer.unsure) unsure.add(key);
        else if (answer.value) values[key] = answer.value;
      if (values.rxNumber) values.type = "prescription";

      const products = new Map(
        barcodes.flatMap((code) => {
          const product = lookUpBarcode(code);
          return product ? [[scanTokens(Object.values(product).join(" ")).join(" "), product]] : [];
        }),
      );
      const product = [...products.values()][0];
      if (products.size === 1 && product) {
        for (const key of ["name", "strength", "form", "type"] as const) {
          const value = product[key];
          if (value) {
            values[key] = value;
            unsure.delete(key);
          }
        }
        delete values.nameRead;
        unsure.delete("nameRead");
      } else if (products.size > 1)
        // Two boxes in view: the words are of both as well.
        for (const key of ["name", "strength", "form"] as const) {
          delete values[key];
          unsure.add(key);
        }
      return { values, unsure: [...unsure] };
    },
    toDraft({ values }) {
      const { name, nameRead, directions } = values;
      return {
        name: name ?? "",
        nameRead: !name && nameRead ? { text: nameRead, nearest: nearestNames(nameRead) } : null,
        strength: values.strength ?? null,
        form: (values.form as MedicationForm | undefined) ?? null,
        directions: directions ?? null,
        quantity: values.quantity ?? null,
        refillsLeft: values.refillsLeft === undefined ? null : Number(values.refillsLeft),
        rxNumber: values.rxNumber ?? null,
        lastFilledOn: values.lastFilledOn ? printedDay(values.lastFilledOn) : null,
        type: (values.type as MedicationType | undefined) ?? null,
        schedule: directions ? scheduleFrom(directions, passes, now()) : null,
        prescriberName: nameCase(values.prescriberName),
        pharmacyName: nameCase(values.pharmacyName),
      };
    },
  };
}
