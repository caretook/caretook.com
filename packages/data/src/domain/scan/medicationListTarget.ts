import type { MedicationForm } from "../../db/schema/medications/medication";
import type { SchedulePass } from "./directionsSchedule";
import type { ListedField, ListLists } from "./medicationListRules";
import type { LabelLists } from "./medicationRules";
import type { ScannedMedication } from "./medicationTarget";
import type { ScanText } from "./scanText";
import type { ScanField, ScanListTarget, ScanRow } from "./target";

import { foldSearchText } from "../search/search";
import { isPlainSaid, proposedSchedule } from "./directionsSchedule";
import { isOtherForm, medicineKey } from "./drugMatch";
import { guessMedicationType } from "./guessMedicationType";
import { isListHeading, medicationRows } from "./medicationListRules";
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

const MILLIGRAMS: Readonly<Record<string, number>> = { mcg: 0.001, g: 1000 };
/** A strength as an amount, however it is printed: "1,000 MG", "1000 mg" and "1 g" are one, as "50 mcg" and "0.05 mg". */
const amountOf = (strength: string) =>
  strength
    .toLowerCase()
    .replace(/\s/g, "")
    .replace(/(?<![\d.,])[1-9]\d{0,2}(?:,\d{3})+(?![\d.,])/g, (count) => count.replace(/,/g, ""))
    .replace(/(\d),(?=\d)/g, "$1.")
    .replace(/(\d+(?:\.\d+)?)(mcg|mg|g)(?![a-z])/g, (_, count: string, unit: string) => {
      const inMilligrams = Number(count) * (MILLIGRAMS[unit] ?? 1);
      return `${Number(inMilligrams.toPrecision(6))}mg`;
    });

/** Directions as their words, with the marks round them gone: a number keeps its own ("1/2", "2.5"). */
const wordsOf = (directions: string) =>
  foldSearchText(directions)
    .split(/\s+/)
    .map((word) => word.replace(/^[^\p{L}\d]+|[^\p{L}\d]+$/gu, ""))
    .filter(Boolean);
/** An amount, or what adds one: "and 1 tablet" is a dose more. */
const AMOUNT = /\d|^(?:and|one|two|three|four|half)$/;
/** On what condition it is taken, or for how long. */
const LIMITS =
  /^(?:prn|needed|required|if|when|unless|only|for|until|till|max\p{L}*|x\d*|si|cuando|necesari[oa]|solo|por|para|durante|hasta)$/u;
/**
 * Whether two directions are one print, word for word or with one cut short: a stretch of the other that lacks only
 * plain words ("by mouth"), or that says no time at all and lacks no condition or length ("Take 1 tablet"). A whole
 * order with more said on one side alone ("daily", "daily as needed") is another order.
 */
const saysAgain = (one: string, other: string) => {
  const [few, many] = [wordsOf(one), wordsOf(other)].sort((a, b) => a.length - b.length) as [
    string[],
    string[],
  ];
  const from = many.findIndex((_, at) => few.every((word, i) => many[at + i] === word));
  if (from < 0) return false;
  const lacks = [...many.slice(0, from), ...many.slice(from + few.length)];
  return (
    (isPlainSaid(lacks) && !lacks.some((word) => AMOUNT.test(word))) ||
    (isPlainSaid(few) && !lacks.some((word) => LIMITS.test(word)))
  );
};

/**
 * Whether two rows are plainly one print said again, as a label that prints its medicine twice has them. What counts
 * as the same is listed, and all else is another dose: as a label one of two doses would be filled as if sure and
 * the other lost, where a list asks about both.
 * - The same medicine: a brand is its generic, and a name with no salt or release may be the one that says it.
 * - The same strength by its amount, and the same form, or one says none.
 * - The same directions, or one cut short (`saysAgain`), or one has none.
 */
const isSaidAgain = (
  { reading: { values: a } }: ScanRow<ListedField>,
  { reading: { values: b } }: ScanRow<ListedField>,
  genericOf: (name: string) => string | null,
) =>
  !!a.name &&
  !!b.name &&
  medicineKey(a.name, genericOf) === medicineKey(b.name, genericOf) &&
  !isOtherForm(a.name, b.name, genericOf) &&
  (!a.strength || !b.strength || amountOf(a.strength) === amountOf(b.strength)) &&
  (!a.form || !b.form || a.form === b.form) &&
  (!a.directions || !b.directions || saysAgain(a.directions, b.directions));

/**
 * How much a text is a medication list: its rows that name a listed medicine and say a strength or how to take
 * it. Two make a list, unless they are one print said again (`isSaidAgain`) under no list's heading: then it is a
 * label, or a mention (B-4486: a bottle's name and strength read twice, a little differently, were two rows). A
 * medicine the page says is stopped is never a label's. A line that gave no row (`missed`) proves nothing.
 */
export const weighList = (
  rows: readonly ScanRow<ListedField>[],
  genericOf: (name: string) => string | null,
  { lines }: Pick<ScanText, "lines">,
) => {
  const read = rows.filter(({ doubt }) => doubt !== "missed");
  // A row made from two entries of the page stands for both: it listed the medicine twice, as a list does.
  const proven = read
    .filter(({ reading: { values } }) => values.name && (values.strength || values.directions))
    .reduce((sum, { entries }) => sum + (entries ?? 1), 0);
  // A row with neither says nothing of a dose, and one with no listed name may be another medicine.
  const telling = read.filter(
    ({ reading: { values } }) => values.name || (values.nameRead && (values.strength || values.directions)),
  );
  const isOnePrint =
    !read.some(({ doubt }) => doubt === "stopped") &&
    !lines.some(({ text }) => isListHeading(text)) &&
    telling.every((one, at) => telling.slice(at + 1).every((other) => isSaidAgain(one, other, genericOf)));
  if (proven >= 2 && !isOnePrint) return proven;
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
