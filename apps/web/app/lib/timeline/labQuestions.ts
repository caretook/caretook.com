import type { LabKey } from "@caretook/data/domain";
import type { LabFlag } from "@caretook/data/schema";
import type { StripAsk } from "~/components/scan/StripQuestion";
import type { RowAsk } from "../scan/rowAsks";
import type { ReviewRow } from "../scan/reviewRows";
import type { NumberMarks } from "./labResultsForm";

import { askedSpecimen, labTestOf, labUnitsOf, nearLabName, urineLabName } from "@caretook/data/domain";
import { LAB_FLAGS, LAB_VALUE_LIMITS } from "@caretook/data/schema";
import { printedFor } from "../scan/rowAsks";
import { numberPicks, numberReadings, unreadNumbers } from "./labScan";

/** A result's values that can be asked about, in the order they are. Its day is asked over the rows. */
export const LAB_ASKED = ["specimen", "name", "result", "unit", "low", "high", "rangeText", "flag"] as const;
export type LabAsked = (typeof LAB_ASKED)[number];

export type LabQuestionWords = {
  ask: (key: LabAsked) => string;
  label: (key: LabAsked) => string;
  flag: (flag: LabFlag) => string;
  noFlag: string;
  /** The two answers to whose a test both have is. */
  specimen: Record<"urine" | "blood", string>;
  /** Under the box of a value a result may do without. */
  leaveOut: string;
};

const LIMITS: Partial<Record<LabAsked, number>> = {
  // Its "Other" is a name typed.
  specimen: LAB_VALUE_LIMITS.name,
  name: LAB_VALUE_LIMITS.name,
  result: LAB_VALUE_LIMITS.text,
  unit: LAB_VALUE_LIMITS.unit,
  rangeText: LAB_VALUE_LIMITS.rangeText,
};

/** The listed name a misread one can only be: the urine test's own, for one that is urine's. */
const nearOf = ({ name = "", specimen }: ReviewRow<LabKey>["values"]) => {
  const near = nearLabName(name);
  return near && specimen === "urine" ? (urineLabName(near) ?? near) : near;
};

/** The answers to "Urine or blood?", the likelier one first: nothing says it is the likelier. */
const specimenAnswers = (values: ReviewRow<LabKey>["values"], { specimen }: LabQuestionWords) => {
  const urine = { value: "urine", label: specimen.urine };
  const blood = { value: "blood", label: specimen.blood };
  return {
    answers: askedSpecimen(values.specimenAsked)?.likely === "urine" ? [urine, blood] : [blood, urine],
  };
};

/**
 * "Urine or blood?", asked once over the results that stand together on the page: over their heading as printed, or
 * their first line. Null for a row that isn't asked, or no more (a name typed).
 */
export const specimenOver = (
  { values, source }: Pick<ReviewRow<LabKey>, "values" | "source">,
  words: LabQuestionWords,
): { group: string; asked: StripAsk } | null => {
  const asked = askedSpecimen(values.specimenAsked);
  return (
    asked && {
      group: asked.group,
      asked: {
        ask: words.ask("specimen"),
        label: words.ask("specimen"),
        printed: asked.head || printedFor(source, asked.name),
        ...specimenAnswers(values, words),
      },
    }
  );
};

/** The units a row's test is given in, to pick from where none was read; none for a test the list doesn't hold. */
const unitsFor = (values: ReviewRow<LabKey>["values"]) =>
  labUnitsOf(labTestOf(values.name ?? "", { urine: values.specimen === "urine" }));

/**
 * What a scanned result asks: each value in doubt, over its printed line. A value that can be kept as it was read
 * is offered so. A number that may be two (a mark that is a decimal's or parts thousands) offers both and never
 * itself; one the entry's own form would refuse offers the number it can only be, and with none it is typed. A name
 * read a letter off a listed test's offers that one first, and a unit nobody read its test's usual ones.
 */
export function labQuestions(
  { values, unsure, source }: Pick<ReviewRow<LabKey>, "values" | "unsure" | "source">,
  marks: NumberMarks,
  words: LabQuestionWords,
): RowAsk<LabKey>[] {
  const refused = unreadNumbers(values, marks);
  return LAB_ASKED.filter((key) => unsure.includes(key)).map((key): RowAsk<LabKey> => {
    const value = values[key]?.trim();
    const asked = {
      key,
      ask: words.ask(key),
      label: words.label(key),
      printed: printedFor(source, value),
    };
    if (key === "specimen")
      return {
        ...asked,
        printed: printedFor(source, values.name),
        ...specimenAnswers(values, words),
        maxLength: LIMITS[key],
      };
    if (key === "flag") {
      // The one read first; a printed word that is no flag of ours names none.
      const flags = [...LAB_FLAGS].sort((a, b) => Number(b === value) - Number(a === value));
      return {
        ...asked,
        only: true,
        answers: [
          ...flags.map((one) => ({ value: one, label: words.flag(one) })),
          { value: "", label: words.noFlag },
        ],
      };
    }
    const picks = numberPicks(key, values, marks);
    const likely = value && refused.includes(key) ? numberReadings(value, marks)[0] : undefined;
    const near = key === "name" ? nearOf(values) : undefined;
    const offered = key === "unit" && !value ? unitsFor(values) : near ? [near] : [];
    const answers = picks.length
      ? picks.map(({ label, values: sets }) => ({ value: sets[key] ?? label, label, values: sets }))
      : likely
        ? [likely]
        : [...offered, ...(value && !refused.includes(key) ? [value] : [])].map((one) => ({ value: one }));
    return {
      ...asked,
      answers,
      ...(!answers.length && { typed: true as const }),
      ...(LIMITS[key] && { maxLength: LIMITS[key] }),
      // A result may be a word: the number keys come only where a number was read.
      ...((key === "low" || key === "high" || (key === "result" && /^[-−]?\d/.test(value ?? ""))) && {
        inputMode: "decimal" as const,
      }),
      ...(key !== "name" && key !== "result" && { none: words.leaveOut }),
    };
  });
}
