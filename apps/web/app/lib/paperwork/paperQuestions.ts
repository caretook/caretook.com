import type { ContactField } from "@caretook/data/domain";
import type { ListQuestionWords } from "../medications/listQuestions";
import type { ContactQuestionWords } from "../providers/contactQuestions";
import type { RowAsk } from "../scan/rowAsks";
import type { ReviewRow } from "../scan/reviewRows";
import type { CheckField, CheckValues } from "./paperKinds";

import { LIST_ASKED, listQuestions } from "../medications/listQuestions";
import { contactQuestions } from "../providers/contactQuestions";
import { printedFor } from "../scan/rowAsks";
import { MOMENTS } from "./paperCheck";
import { isFind, isMedicine, partOf } from "./paperKinds";

// What a paper's row asks: its medicine's values as a scanned list asks them, which of the group's it means, and
// when its doses were given; a contact's as a page of contacts asks them. Pure.

type Moment = (typeof MOMENTS)[number];
/** The values of a stay and a visit that are asked when in doubt. */
const FIND_ASKED = ["from", "to", "when"] as const;
export type FindAsked = (typeof FIND_ASKED)[number];

export type PaperQuestionWords = ListQuestionWords & {
  which: { ask: string; label: string; answers: readonly { value: string; label: string }[] };
  /** `alone`: the one dose the row prints. */
  when: (key: Moment, alone: boolean) => string;
  whenLabel: (key: Moment) => string;
  /** Moments as they are kept, in words. */
  moments: (value: string) => string;
  /** A stay's first and last moment, and a visit's. */
  find: (key: FindAsked) => { ask: string; label: string };
  /** A contact's own questions, as a page of contacts asks them. */
  contact: (values: CheckValues) => ContactQuestionWords;
};

/**
 * What a paper's row asks, one value after the other, over its printed line. A day and time read whole but in
 * doubt is an answer to tap. "Other" opens the row at its own boxes of a day and a time.
 */
export function paperQuestions(
  { values, unsure, source }: Pick<ReviewRow<CheckField>, "values" | "unsure" | "source">,
  nearestNames: (text: string) => readonly string[],
  words: PaperQuestionWords,
): RowAsk<CheckField>[] {
  if (isFind(values))
    return FIND_ASKED.flatMap((key) => {
      const value = values[key];
      if (!value || !unsure.includes(key)) return [];
      return {
        key,
        ...words.find(key),
        printed: printedFor(source, undefined),
        opens: true as const,
        answers: [{ value, label: words.moments(value) }],
      };
    });
  if (!isMedicine(values))
    return contactQuestions(
      { values, unsure: unsure as readonly ContactField[], source },
      words.contact(values),
    );
  const given = partOf(values) === "given";
  const listed = LIST_ASKED.filter((key) => unsure.includes(key) && (!given || key === "name"));
  const own = listQuestions({ values, unsure: listed, source }, nearestNames, words);
  const named = own.filter(({ key }) => key === "name");
  const which: RowAsk<CheckField>[] = unsure.includes("which")
    ? [
        {
          key: "which",
          ask: words.which.ask,
          label: words.which.label,
          printed: printedFor(source, values.name ?? values.nameRead),
          only: true,
          answers: words.which.answers,
        },
      ]
    : [];
  return [
    ...named,
    ...which,
    ...own.filter((ask) => !named.includes(ask)),
    ...whenAsks(values, unsure, source, words),
  ];
}

/** A moment not printed whole is never asked about (`unlogged`): its row says that no dose is logged at it. */
const whenAsks = (
  values: CheckValues,
  unsure: readonly CheckField[],
  source: string,
  words: PaperQuestionWords,
): RowAsk<CheckField>[] =>
  MOMENTS.flatMap((key) => {
    const value = values[key];
    if (!value || !unsure.includes(key)) return [];
    return {
      key,
      ask: words.when(key, key === "first" && !values.last),
      label: words.whenLabel(key),
      printed: printedFor(source, values.name ?? values.nameRead),
      opens: true as const,
      answers: [{ value, label: words.moments(value) }],
    };
  });
