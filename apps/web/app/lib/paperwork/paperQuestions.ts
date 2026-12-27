import type { ListQuestionWords } from "../medications/listQuestions";
import type { RowAsk } from "../scan/rowAsks";
import type { ReviewRow } from "../scan/reviewRows";
import type { CheckField, CheckValues } from "./paperCheck";

import { LIST_ASKED, listQuestions } from "../medications/listQuestions";
import { printedFor } from "../scan/rowAsks";

// What a paper's row asks: its medicine's values as a scanned list asks them, which of the group's it means, and
// when its doses were given. Pure.

/** A given medicine's values that say when, in the order they are asked. */
const MOMENTS = ["first", "last", "times"] as const;
type Moment = (typeof MOMENTS)[number];

export type PaperQuestionWords = ListQuestionWords & {
  which: { ask: string; label: string; answers: readonly { value: string; label: string }[] };
  /** `alone`: the one dose the row prints. */
  when: (key: Moment, alone: boolean) => string;
  whenLabel: (key: Moment) => string;
  /** Moments as they are kept, in words. */
  moments: (value: string) => string;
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
  const given = values.part === "given";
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
