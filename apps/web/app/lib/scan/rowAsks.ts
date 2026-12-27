import type { StripAsk } from "~/components/scan/StripQuestion";

// What a page's rows ask: one question a value in doubt, over the printed line it was read from. Pure.

/** What is asked of one of a row's values, with the line it was read from (`printed`). */
export type RowAsk<Key extends string> = StripAsk & {
  key: Key;
  /** "Other" opens the row at this value's own box (a day and a time), where a box of words would not do. */
  opens?: true;
};

/** An entry of this many printed lines is shown whole: a result over its unit, a name over its number. */
const FEW_LINES = 2;

/** A text's letters and digits alone: how a printed line and a value read from it are compared, everywhere. */
export const lettersOf = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

/** An entry's printed lines that hold one of these values, as printed; none where no line does. */
export const linesHolding = (source: string, values: readonly string[]): string[] => {
  const held = values.map(lettersOf).filter(Boolean);
  return source.split("\n").filter((line) => held.some((value) => lettersOf(line).includes(value)));
};

/**
 * The words a question stands over: an entry of a line or two whole, and of a longer one the lines that hold the
 * value, else its first. Never more than two: one glance compares them.
 */
export const printedFor = (source: string, value: string | undefined): string => {
  const lines = source.split("\n").filter((line) => line.trim());
  if (lines.length <= FEW_LINES) return lines.join("\n");
  const held = linesHolding(source, [value ?? ""]);
  return (held.length ? held : lines).slice(0, FEW_LINES).join("\n");
};
