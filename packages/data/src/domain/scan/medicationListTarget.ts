import type { MedicationForm } from "../../db/schema/medications/medication";
import type { SchedulePass } from "./directionsSchedule";
import type { ListedField, ListLists } from "./medicationListRules";
import type { LabelLists } from "./medicationRules";
import type { ScannedMedication } from "./medicationTarget";
import type { ScanField, ScanListTarget, ScanRow } from "./target";

import { foldSearchText } from "../search/search";
import { proposedSchedule } from "./directionsSchedule";
import { isOtherForm, isRelease, medicineForm, medicineKey } from "./drugMatch";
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

type GenericOf = (name: string) => string | null;
type Listed = ScanRow<ListedField>;

/**
 * Whether a row that proves no medicine by itself is of the proven row's, and says anything a label of that one would
 * lose: it is stopped, another salt, a release or a form the other hasn't, or, where its name isn't all read
 * ("Albuterol nebulizer" is no listed name, and may be another product), any value the other doesn't say alike.
 */
const saysOther = (proven: Listed, row: Listed, genericOf: GenericOf) => {
  const [mine, its] = [proven.reading.values, row.reading.values];
  const [name, other] = [mine.name ?? "", its.name ?? its.nameRead ?? ""];
  const said = other.split(/\s+/);
  const isOne = (one: string) => medicineKey(one, genericOf) === medicineKey(name, genericOf);
  const isOf = its.name
    ? isOne(its.name)
    : said.some((_, at) => [1, 2, 3].some((count) => isOne(said.slice(at, at + count).join(" "))));
  if (!isOf) return false;
  // "Extended-release" is two words to `medicineForm`.
  const releases = (one: string) =>
    medicineForm(one.replace(/-/g, " "), genericOf).split(" ").filter(isRelease);
  const plain = (value: string) => foldSearchText(value).replace(/\s+/g, "");
  return (
    row.doubt === "stopped" ||
    isOtherForm(name, other, genericOf) ||
    releases(other).some((release) => !releases(name).includes(release)) ||
    (["strength", "form", "directions"] as const).some((key) => {
      const [value, has] = [its[key], mine[key]];
      return !!value && (has ? plain(value) !== plain(has) : !its.name);
    })
  );
};

/**
 * How much a text is a medication list: its rows that name a listed medicine and say a strength or how to take
 * it. One such row is a label, or a mention, unless the page says it is stopped or printed it twice, or another row
 * of the same medicine says something else (`saysOther`: an inhaler beside a nebulizer's solution). In doubt it is a
 * list: that asks, where a label drops a dose unsaid. A line that gave no row (`missed`) proves nothing.
 */
export const weighList = (rows: readonly Listed[], genericOf: GenericOf) => {
  const read = rows.filter(({ doubt }) => doubt !== "missed");
  // A row made from two entries of the page stands for both: it listed the medicine twice, as a list does.
  const isProven = ({ reading: { values } }: Listed) =>
    !!values.name && !!(values.strength || values.directions);
  const one = read.find(isProven);
  const proven = read.filter(isProven).reduce((sum, { entries }) => sum + (entries ?? 1), 0);
  if (proven >= 2) return proven;
  if (one && read.some((row) => row !== one && saysOther(one, row, genericOf))) return 2;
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
