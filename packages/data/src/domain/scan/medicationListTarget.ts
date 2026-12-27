import type { MedicationForm } from "../../db/schema/medications/medication";
import type { SchedulePass } from "./directionsSchedule";
import type { ListedField, ListLists } from "./medicationListRules";
import type { LabelLists } from "./medicationRules";
import type { ScannedMedication } from "./medicationTarget";
import type { ScanField, ScanListTarget, ScanRow } from "./target";

import { proposedSchedule } from "./directionsSchedule";
import { dayPartsIn } from "./doseDays";
import { medicineKey } from "./drugMatch";
import { guessMedicationType } from "./guessMedicationType";
import { medicationRows } from "./medicationListRules";
import { markTold } from "./plainOrder";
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
 * Whether rows of one medicine are doses of their own: two strengths are stated, or two rows share no time of day.
 * As a label one of them would be filled as if sure and the other lost; a list asks about both.
 */
const saysTwoDoses = (rows: readonly ScanRow<ListedField>[]) => {
  const values = rows.map(({ reading }) => reading.values);
  const strengths = values.flatMap(({ strength }) => strength?.toLowerCase().replace(/\s/g, "") ?? []);
  const times = values
    .map(({ directions }) => dayPartsIn(directions ?? ""))
    .filter((parts) => parts.length > 0);
  return (
    new Set(strengths).size > 1 ||
    times.some((one, at) => times.slice(at + 1).some((other) => !one.some((part) => other.includes(part))))
  );
};

/**
 * How much a text is a medication list: its rows that name a listed medicine and say a strength or how to take
 * it. A page that names one medicine alone is its label, or a mention, however often it prints it (B-4486: a
 * bottle's name and strength read twice, a little differently, were two rows): unless it says it is stopped, or
 * its rows are two doses. A line that gave no row (`missed`) proves nothing.
 */
export const weighList = (
  rows: readonly ScanRow<ListedField>[],
  genericOf: (name: string) => string | null,
) => {
  const read = rows.filter(({ doubt }) => doubt !== "missed");
  // A row made from two entries of the page stands for both: it listed the medicine twice, as a list does.
  const proven = read
    .filter(({ reading: { values } }) => values.name && (values.strength || values.directions))
    .reduce((sum, { entries }) => sum + (entries ?? 1), 0);
  const medicines = new Set(
    rows.flatMap(({ reading: { values } }) => (values.name ? [medicineKey(values.name, genericOf)] : [])),
  );
  const isList = medicines.size > 1 || read.some(({ doubt }) => doubt === "stopped") || saysTwoDoses(read);
  if (proven >= 2 && isList) return proven;
  // One medicine the page says is stopped is a list of one: a label has no way to say stopped, and would add
  // it as taken now.
  const [only] = read;
  return read.length === 1 && only!.doubt === "stopped" && only!.reading.values.name ? 2 : 0;
};

/** Dose times are checked with the directions they are read from: a near med time is theirs to ask about. */
export const askNearTimes = <Key extends string>(
  rows: readonly ScanRow<Key | "directions">[],
  passes: readonly SchedulePass[],
  now: Date,
): ScanRow<Key | "directions">[] =>
  rows.map((row) => {
    const { directions } = row.reading.values as { directions?: string };
    const { unsure } = row.reading;
    return directions && !unsure.includes("directions") && proposedSchedule(directions, passes, now)?.near
      ? { ...row, reading: { ...row.reading, unsure: [...unsure, "directions" as const] } }
      : row;
  });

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
  ask,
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
    readRows: (text) =>
      markTold(
        askNearTimes(
          medicationRows(
            text,
            { matchName, nearestNames, nearName, genericOf, ...(ask && { ask }) },
            today(),
          ),
          passes,
          now(),
        ),
        text,
        (word) => !!matchName(word)?.length,
      ),
    // A message or a visit summary: the listed medicines its sentences name, when there are two or more.
    readMentions: ({ lines }) => {
      const named = new Map<string, string>();
      for (const { text } of lines) {
        const said = text.split(/\s+/).map((word) => word.replace(/^[^\p{L}]+|[^\p{L}\p{N}]+$/gu, ""));
        said.forEach((_, i) => {
          // Two words before one: "potassium chloride" is no "potassium".
          const name = [2, 1]
            .map((count) => said.slice(i, i + count).join(" "))
            .flatMap((words) => (words.length >= 4 ? (matchName(words) ?? []) : []))[0];
          if (name && !named.has(name)) named.set(name, text);
        });
      }
      if (named.size < 2) return [];
      return [...named].map(([name, source]) => ({
        reading: { values: { name }, unsure: [] },
        source,
        doubt: "unsure" as const,
      }));
    },
    toDraft({ values }) {
      const { name, nameRead, directions } = values;
      const proposed = directions ? proposedSchedule(directions, passes, now()) : null;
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
        // A best guess from its name alone, none where that is sold both ways. What else a page says of a type (a
        // heading, an Rx number) can be another row's (B-4143).
        type: guessMedicationType({ name: name ?? nameRead }),
        schedule: proposed?.schedule ?? null,
        ...(proposed?.near && { scheduleNear: true as const }),
        prescriberName: null,
        pharmacyName: null,
      };
    },
  };
}
