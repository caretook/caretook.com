import type { MedicationForm } from "../../db/schema/medications/medication";
import type { SchedulePass } from "./directionsSchedule";
import type { ListedField, ListLists } from "./medicationListRules";
import type { LabelLists } from "./medicationRules";
import type { ScannedMedication } from "./medicationTarget";
import type { ScanField, ScanListTarget, ScanRow } from "./target";

import { scheduleFrom } from "./directionsSchedule";
import { medicationRows } from "./medicationListRules";
import { asDirections, asForm, asStrength, saysDirections, saysForm, saysStrength } from "./medicationRules";

const fieldsFor = (matchName: LabelLists["matchName"]): readonly ScanField<ListedField>[] => [
  {
    key: "name",
    hint: "The medicine's name as printed, without its strength or form",
    unsureShows: "nameRead",
    rulesOnly: true,
  },
  {
    key: "strength",
    hint: "The strength with its unit, such as 20 mg",
    accept: asStrength,
    prove: saysStrength,
  },
  { key: "form", hint: "The form, such as tablet, capsule or cream", accept: asForm, prove: saysForm },
  {
    key: "directions",
    hint: "The full directions for taking or using it, word for word",
    accept: asDirections,
    prove: saysDirections(matchName),
  },
  { key: "reason", hint: "What it is taken for, such as blood pressure", rulesOnly: true },
  { key: "nameRead", hint: "The medicine's name as read", quiet: true },
];

/**
 * How much a text is a medication list: its rows that name a listed medicine and say a strength or how to take
 * it. One such row is a label, or a mention, unless the page says it is stopped or printed it twice.
 */
export const weighList = (rows: readonly ScanRow<ListedField>[]) => {
  // A row two printed lines were made into stands for both: the page listed the medicine twice, as no label does.
  const printed = ({ reading: { values }, source }: ScanRow<ListedField>) => {
    const names = [values.nameRead, values.name].flatMap((name) => (name ? name.toLowerCase() : []));
    return Math.max(
      1,
      source.split("\n").filter((line) => names.some((name) => line.toLowerCase().includes(name))).length,
    );
  };
  const proven = rows
    .filter(({ reading: { values } }) => values.name && (values.strength || values.directions))
    .reduce((sum, row) => sum + printed(row), 0);
  if (proven >= 2) return proven;
  // One medicine the page says is stopped is a list of one: a label has no way to say stopped, and would add
  // it as taken now.
  const [only] = rows;
  return rows.length === 1 && only!.doubt === "stopped" && only!.reading.values.name ? 2 : 0;
};

/**
 * A printed or pasted medication list as a scan's target: a medication a row. A row reads only what every list
 * prints (name, strength, form, directions, and what it is for where the page says); the rest is on the
 * medication's own page.
 */
export function medicationListTarget({
  matchName,
  nearestNames,
  nearName,
  genericOf,
  passes,
  now,
}: ListLists & {
  /** The group's med times, for the proposed schedule. */
  passes: readonly SchedulePass[];
  now: () => Date;
}): ScanListTarget<ListedField, ScannedMedication> {
  const today = () => {
    const at = now();
    return new Date(at.getTime() - at.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
  };
  return {
    fields: fieldsFor(matchName),
    rows: "many",
    readRows: (text) => medicationRows(text, { matchName, nearestNames, nearName, genericOf }, today()),
    toDraft({ values }) {
      const { name, nameRead, directions } = values;
      return {
        name: name ?? "",
        nameRead: !name && nameRead ? { text: nameRead, nearest: nearestNames(nameRead) } : null,
        strength: values.strength ?? null,
        form: (values.form as MedicationForm | undefined) ?? null,
        directions: directions ?? null,
        reason: values.reason ?? null,
        quantity: null,
        refillsLeft: null,
        rxNumber: null,
        lastFilledOn: null,
        type: null,
        schedule: directions ? scheduleFrom(directions, passes, now()) : null,
        prescriberName: null,
        pharmacyName: null,
      };
    },
  };
}
