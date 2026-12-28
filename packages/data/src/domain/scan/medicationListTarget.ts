import type { MedicationForm } from "../../db/schema/medications/medication";
import type { SchedulePass } from "./directionsSchedule";
import type { ListedField, ListLists } from "./medicationListRules";
import type { LabelLists } from "./medicationRules";
import type { ScannedField, ScannedMedication } from "./medicationTarget";
import type { ScanText } from "./scanText";
import type { ScanField, ScanListTarget, ScanRow } from "./target";

import { foldSearchText } from "../search/search";
import { isPlainSaid, proposedSchedule } from "./directionsSchedule";
import { WEEKDAY_WORDS, WEEKDAYS_SHORT } from "./doseDays";
import { isOtherForm, isRelease, medicineForm, medicineKey } from "./drugMatch";
import { guessMedicationType } from "./guessMedicationType";
import { isListHeading, medicationRows } from "./medicationListRules";
import { maybeLabel } from "./medicationTarget";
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
/** On what condition it is taken, for how long, or a dose more. */
const LIMITS =
  /^(?:prn|needed|required|if|when|unless|only|for|until|till|max\p{L}*|x\d*|si|cuando|necesari[oa]|solo|por|para|durante|hasta|and|then|plus|y|luego|mas)$/u;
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

type Listed = ScanRow<ListedField>;
type GenericOf = (name: string) => string | null;

/** Whether a row is of this medicine: by its name, or by one inside a name not all read ("Albuterol nebulizer"). */
const isOf = (medicine: string, { reading: { values } }: Listed, genericOf: GenericOf) => {
  const said = (values.name ?? values.nameRead ?? "").split(/\s+/);
  return values.name
    ? medicineKey(values.name, genericOf) === medicine
    : said.some((_, at) =>
        [1, 2, 3].some((count) => medicineKey(said.slice(at, at + count).join(" "), genericOf) === medicine),
      );
};

/**
 * Whether two rows of one medicine are plainly one print said again. What counts as the same is listed, and all else
 * is another dose: a label would fill one of the two as if sure and lose the other, where a list asks about both.
 * - One release, said by both or neither, and no two salts: a name that says no salt may be the one that does. A brand
 *   is its generic.
 * - One strength by its amount, one form, and the same directions or one cut short (`saysAgain`); or one row says none.
 * - A name not all read may be another product: what its row says, the other must say too.
 */
const isSaidAgain = (
  { reading: { values: a } }: Listed,
  { reading: { values: b } }: Listed,
  genericOf: GenericOf,
) => {
  const isSame = (key: ListedField, same: (one: string, other: string) => boolean) => {
    const [one, other] = [a[key], b[key]];
    if (one && other) return same(one, other);
    return !(one && !a.name) && !(other && !b.name);
  };
  const releaseOf = ({ name, nameRead }: typeof a) =>
    medicineForm(name ?? nameRead ?? "", genericOf)
      .split(" ")
      .filter(isRelease)
      .join(" ");
  return (
    releaseOf(a) === releaseOf(b) &&
    !isOtherForm(a.name ?? a.nameRead ?? "", b.name ?? b.nameRead ?? "", genericOf) &&
    isSame("strength", (one, other) => amountOf(one) === amountOf(other)) &&
    isSame("form", (one, other) => one === other) &&
    isSame("directions", saysAgain)
  );
};

/**
 * Whether the lines that name one medicine name it as one product: no release on one alone ("Oxycodone", "Oxycodone
 * ER"), and no two brands ("Lantus", "Basaglar"), which the reader may have made one row.
 */
const isOneProduct = (lines: readonly { text: string }[], medicine: string, genericOf: GenericOf) => {
  const named = lines.flatMap(({ text }) => {
    const said = foldSearchText(text).match(/[\p{L}\p{N}]+/gu) ?? [];
    const names = [1, 2, 3].flatMap((count) => said.map((_, at) => said.slice(at, at + count).join(" ")));
    const name = names.find((one) => genericOf(one) !== null && medicineKey(one, genericOf) === medicine);
    const releases = said.filter(
      (word) => isRelease(word) || /^(?:release|liberacion|acting|coated)$/.test(word),
    );
    return name === undefined ? [] : [{ name, releases: [...new Set(releases)].sort().join(" ") }];
  });
  const brands = named.flatMap(({ name }) => (name === medicine ? [] : [name]));
  return new Set(named.map(({ releases }) => releases)).size < 2 && new Set(brands).size < 2;
};

/** A time or a day, which over a row says when it is taken: "AM", "Friday", "9p", "0800". */
const WHEN = new RegExp(
  `(?<![\\p{L}\\d])(?:(?:${WEEKDAY_WORDS.join("|")})s?|${WEEKDAYS_SHORT.join("|")}|\\d{1,2}(?::?\\d\\d)? ?[ap]\\.?(?: ?m)?|[ap]\\.? ?m|hs|noon|midday|` +
    "\\p{L}*(?:morning|afternoon|evening|night|bed|day|week)\\p{L}*|breakfast|lunch|dinner|supper|" +
    "mananas?|mediodia|tardes?|noches?|desayuno|almuerzo|cena|acostarse|dormir)(?![\\p{L}\\d])|^\\W*(?:[01]?\\d|2[0-4])(?::?[0-5]\\d)?\\W*$",
  "gu",
);
/** A line about more than the one medicine, or against it: "Throw away both bottles", "Medications to avoid", "Allergies". */
const OF_MORE =
  /(?<!\p{L})(?:medications|medicines|meds|drugs|prescriptions|bottles|pills|both|avoid|allerg\p{L}*|alergi\p{L}*|old|expired|throw|toss|return\p{L}*|medicamentos|medicinas|recetas|frascos|amb[oa]s|evitar|tirar|vencid[oa]s?)(?!\p{L})/u;

/** What `weighList` weighs the rows against: the page's lines, and what its label would be read as. */
export type ListPage = Pick<ScanText, "lines"> & {
  genericOf: GenericOf;
  label: () => Partial<Record<ScannedField, string>>;
};

/** Whether a label keeps all that one medicine's rows and the lines beside them say. In doubt it doesn't. */
const isKept = (read: readonly Listed[], { lines, label }: ListPage) => {
  const said = (key: ListedField) => read.flatMap(({ reading }) => reading.values[key] ?? []);
  // A label has no place for what it is for.
  if (said("reason").length) return false;
  const values = label();
  const kept = wordsOf(values.directions ?? "");
  if (!said("directions").every((one) => wordsOf(one).every((word) => kept.includes(word)))) return false;
  if (!said("strength").every((one) => amountOf(one) === amountOf(values.strength ?? ""))) return false;
  // A time alone on its line heads the rows under it, though it was read as the end of those over it.
  const isTimed = (line: string) =>
    wordsOf(line.replace(WHEN, " ")).length === 0 ||
    (line.match(WHEN) ?? []).some((when) => !wordsOf(when).every((word) => kept.includes(word)));
  if (
    lines.some(
      ({ text }) => isListHeading(text) || (/[\p{L}\d]/u.test(text) && isTimed(foldSearchText(text))),
    )
  )
    return false;
  const whys = read.flatMap(({ why }) => why ?? []);
  if (whys.some(({ kind, changes }) => kind === "state" || changes?.length)) return false;
  // A heading the reader took for itself ("Allergies") is in no row and no `why`: every line is to be some row's.
  const isUntold =
    whys.some((why) => why.lines.length) ||
    read.some(({ reading }) => !reading.values.name) ||
    lines.some(({ text }) => !read.some(({ source }) => source.includes(text.trim())));
  // A label prints much no row takes (a shop, a patient); on any other page such a line may be a warning.
  return (
    !isUntold ||
    (!lines.some(({ text }) => OF_MORE.test(foldSearchText(text))) && !maybeLabel(values, { lines }))
  );
};

/**
 * How much a text is a medication list: its rows that name a listed medicine and say a strength or how to take
 * it. Two make a list, unless they are one print said again (`isSaidAgain`) and a label keeps all the page
 * says (`isKept`): then it is one. One such row is a label, or a mention, unless the page says it is stopped, or
 * another row of the same medicine says anything else (an inhaler beside a nebulizer's solution, whose name no
 * list knows). In doubt it is a list: that asks, where a label drops a dose unsaid. A line that gave no row
 * (`missed`) proves nothing.
 */
export const weighList = (rows: readonly Listed[], page: ListPage) => {
  const { genericOf } = page;
  const read = rows.filter(({ doubt }) => doubt !== "missed");
  const provenRows = read.filter(
    ({ reading: { values } }) => values.name && (values.strength || values.directions),
  );
  // A row made from two entries of the page stands for both: it listed the medicine twice, as a list does.
  const proven = provenRows.reduce((sum, { entries }) => sum + (entries ?? 1), 0);
  const medicine = provenRows[0] && medicineKey(provenRows[0].reading.values.name!, genericOf);
  const alike = medicine === undefined ? [] : read.filter((row) => isOf(medicine, row, genericOf));
  const isOnePrint =
    (alike.length < 2 || alike.every(({ doubt }) => doubt !== "stopped")) &&
    alike.every((one, at) => alike.slice(at + 1).every((other) => isSaidAgain(one, other, genericOf)));
  if (proven >= 2) {
    // Another medicine, or a dose of one no list knows. A name alone may be the pill's looks.
    const others = read.some(
      (row) =>
        !alike.includes(row) &&
        (row.reading.values.name || row.reading.values.strength || row.reading.values.directions),
    );
    const isStopped = read.some(({ doubt }) => doubt === "stopped");
    return isOnePrint &&
      !others &&
      !isStopped &&
      isOneProduct(page.lines, medicine!, genericOf) &&
      isKept(read, page)
      ? 0
      : proven;
  }
  if (!isOnePrint) return 2;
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
