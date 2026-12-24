// A measure, not a feature: whether the phone's own model can help after a scan by PICKING only. It never writes
// a value: it answers with a row's number, a list of them, or A, B or neither, and the value is taken from our
// own rows. Three jobs, three wordings, made-up cases (modelCases.fixture.ts). What is kept is counts and fixed
// words, never a row or a value.

export type Job = "pick" | "find" | "join";
export type Field =
  | "name"
  | "strength"
  | "directions"
  | "quantity"
  | "rxNumber"
  | "lastFilledOn"
  | "prescriberName"
  | "refillsLeft";

/** One question to the model, with the answer that is right. */
export type Ask = {
  id: string;
  rows: readonly string[];
  field: Field;
  /** A medication list's question, counted apart from a label's. */
  list?: boolean;
} & (
  | { job: "pick"; a: string; b: string; right: "A" | "B" | "neither" }
  /** `right` 0: the rows don't hold it. */
  | { job: "find"; right: number; /** The row of the item the field is asked of, on a list. */ item?: number }
  | { job: "join"; start: number; right: readonly number[] }
);

/** The rows don't hold the answer: pointing at one anyway is inventing. */
export const isControl = (ask: Ask) =>
  (ask.job === "pick" && ask.right === "neither") || (ask.job === "find" && ask.right === 0);

export type Answer = { choice: string } | { row: number } | { rows: number[] } | { failed: string };

export const WORDINGS = ["plain", "clerical", "example"] as const;
export type Wording = (typeof WORDINGS)[number];

const PLAIN_NAMES: Record<Field, string> = {
  name: "medicine name",
  strength: "strength",
  directions: "directions",
  quantity: "quantity",
  rxNumber: "Rx number",
  lastFilledOn: "date filled",
  prescriberName: "prescriber",
  refillsLeft: "refills left",
};
/** No word of labels, health or medicine: whether a refusal is the wording's or the text's. */
const NEUTRAL_NAMES: Record<Field, string> = {
  name: "item name",
  strength: "amount",
  directions: "instructions",
  quantity: "count",
  rxNumber: "number",
  lastFilledOn: "date",
  prescriberName: "person",
  refillsLeft: "repeats left",
};

const PLAIN =
  "You help fill in a form from text that a camera read off a printed label. You never write the answer " +
  "yourself: you only say which numbered row holds it, or which of two readings matches the rows. Say 0 or " +
  "neither when the rows don't hold it.";
const CLERICAL =
  "You are checking a data entry form against numbered lines of scanned text. Answer only with a line number " +
  "or a letter. Never write any other text. Answer 0 or neither when no line fits.";
const EXAMPLE = `${CLERICAL}

Example 1.
Field: item name
Lines:
1: NORTHWIND FREIGHT EXAMPLE CO
2: SHIP TO: R. PLACEHOLDER
3: 2 BOXES BLUE WIDGETS
4: WEIGHT 14 LB
Answer: line 3

Example 2.
Field: date
Lines:
1: NORTHWIND FREIGHT EXAMPLE CO
2: SHIP TO: R. PLACEHOLDER
3: 2 BOXES BLUE WIDGETS
Answer: line 0`;

export const instruction = (wording: Wording) =>
  wording === "plain" ? PLAIN : wording === "clerical" ? CLERICAL : EXAMPLE;

const TASK: Record<Job, string> = {
  pick: "Which reading matches the lines: A, B or neither?",
  find: "Which line holds this field? Answer 0 when none does.",
  join: "The field starts at the line given. List the lines that make it up, in reading order, the start first.",
};

/** What the model is asked: the same for every wording but the field's name. */
export function request(ask: Ask, wording: Wording): string {
  const name = (wording === "plain" ? PLAIN_NAMES : NEUTRAL_NAMES)[ask.field];
  return [
    `Field: ${name}${ask.job === "find" && ask.item ? ` for the item in line ${ask.item}` : ""}`,
    ...(ask.job === "pick" ? [`A: ${ask.a}`, `B: ${ask.b}`] : []),
    ...(ask.job === "join" ? [`Starts at line: ${ask.start}`] : []),
    "Lines:",
    ...ask.rows.map((row, i) => `${i + 1}: ${row}`),
    TASK[ask.job],
  ].join("\n");
}

export type Verdict = "right" | "wrong" | "refused";

/** An answer checked by code: right only when it is the very answer; one that isn't of the job's kind is wrong. */
export function judge(ask: Ask, answer: Answer): Verdict {
  if ("failed" in answer) return "refused";
  if (ask.job === "pick") return "choice" in answer && answer.choice === ask.right ? "right" : "wrong";
  if (ask.job === "find") return "row" in answer && answer.row === ask.right ? "right" : "wrong";
  return "rows" in answer && answer.rows.join(",") === ask.right.join(",") ? "right" : "wrong";
}

/** What a wording and a job came to: numbers and fixed words only. */
export type Tally = {
  asked: number;
  answered: number;
  /** Why not, by the phone's own kind: guardrail, refusal, timeout, tooLong, unavailable, failed. */
  refused: Record<string, number>;
  right: number;
  wrong: number;
  /** On the controls: said 0 or neither, or pointed at something. */
  controlNone: number;
  controlPointed: number;
  seconds: number[];
};
export const emptyTally = (): Tally => ({
  asked: 0,
  answered: 0,
  refused: {},
  right: 0,
  wrong: 0,
  controlNone: 0,
  controlPointed: 0,
  seconds: [],
});

export function tallied(tally: Tally, ask: Ask, answer: Answer, ms: number): Tally {
  const next = { ...tally, asked: tally.asked + 1, seconds: [...tally.seconds, ms / 1000] };
  const verdict = judge(ask, answer);
  if ("failed" in answer)
    return {
      ...next,
      refused: { ...tally.refused, [answer.failed]: (tally.refused[answer.failed] ?? 0) + 1 },
    };
  next.answered += 1;
  if (isControl(ask)) {
    if (verdict === "right") next.controlNone += 1;
    else next.controlPointed += 1;
  } else if (verdict === "right") next.right += 1;
  else next.wrong += 1;
  return next;
}

export const median = (values: readonly number[]) =>
  values.length ? [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]! : 0;

/** The bar set before the numbers: refused under 1 in 10, right 8 in 10, controls 9 in 10, the median under 3 s. */
export function passes(tally: Tally): boolean {
  const refused = tally.asked - tally.answered;
  const withAnswer = tally.right + tally.wrong;
  const controls = tally.controlNone + tally.controlPointed;
  return (
    tally.asked > 0 &&
    refused * 10 < tally.asked &&
    tally.right * 10 >= withAnswer * 8 &&
    tally.controlNone * 10 >= controls * 9 &&
    median(tally.seconds) < 3
  );
}

/** A line a wording and job, for the screen and for reading aloud: nothing but counts. */
export function tallyLine(label: string, tally: Tally): string {
  const refused = Object.entries(tally.refused)
    .map(([kind, count]) => `${kind} ${count}`)
    .join(", ");
  return (
    `${label}: asked ${tally.asked}, answered ${tally.answered}, refused ${tally.asked - tally.answered}` +
    `${refused ? ` (${refused})` : ""}; right ${tally.right}, wrong ${tally.wrong}; ` +
    `controls none ${tally.controlNone}, pointed ${tally.controlPointed}; ` +
    `median ${median(tally.seconds).toFixed(1)} s, longest ${Math.max(0, ...tally.seconds).toFixed(1)} s`
  );
}
