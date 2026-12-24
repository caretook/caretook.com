import type { KnowsWord, ScanText } from "./scanText";

/** One thing a target looks for. */
export type ScanField<Key extends string = string> = {
  key: Key;
  /** What it is, for a phone's model: English, whatever the screen's language. */
  hint: string;
  /** A model's answer as a reading has it, or null for one that can't be this field's. */
  accept?: (value: string) => string | null;
  /** Whether the text read holds the value; left out, its own words must be there (`isInText`). */
  prove?: (value: string, text: string) => boolean;
  /** Read for the draft, not shown or asked of a model. */
  quiet?: true;
  /** Shown, but never asked of a model: only the rules can tell it well enough. */
  rulesOnly?: true;
  /** The quiet field to show, unticked, while this one isn't sure. */
  unsureShows?: Key;
};

/** Each field's value, or nothing; `unsure`: seen with more than one value, so it has none. */
export type Reading<Key extends string = string> = {
  values: Partial<Record<Key, string>>;
  unsure: readonly Key[];
  /**
   * The fields filled as read that may not be right: each has a value, shown with a "?" and never as sure. Set at
   * every reading, a live view's too.
   */
  doubt?: readonly Key[];
  /**
   * Those of `doubt`, never another, whose doubt is a row cut at its start or end: turning the label cures it.
   * The rest (a garbled word, a step missing) are the person's to correct.
   */
  cut?: readonly Key[];
  /** The fields a phone's model filled, held to less than what the rules read. */
  found?: readonly Key[];
};

/**
 * What a scan looks for, as data: the camera, the screen and the checks know no
 * target. What reading it needs beyond the text (lists, the time) is given when
 * the target is made. `rows`: whether the answer is one draft or several.
 */
export type ScanTarget<Key extends string = string, Draft = unknown> = {
  fields: readonly ScanField<Key>[];
  rows: "one" | "many";
  read(text: ScanText): Reading<Key>;
  /** Whether rows of this print start, or end, with the word whole: where they do, the edge of view cut nothing (`cutEnds`). */
  knowsWord?: KnowsWord;
  toDraft(reading: Reading<Key>): Draft;
};
