import type { ScanTarget } from "./target";

import { scanTokens } from "./scanText";

/**
 * Whether the text has the value: its words one after another, spacing, case
 * and marks aside, digits exact. A number or a word cut short isn't the value
 * ("0 mg" isn't in "10 mg"), though "10MG" and "10 mg" are the same.
 */
export const isInText = (value: string, text: string): boolean => {
  const part = scanTokens(value);
  const whole = scanTokens(text);
  return part.length > 0 && whole.some((_, i) => part.every((word, k) => whole[i + k] === word));
};

/**
 * A model's values that are this field's kind and that the text read holds. Any
 * other was made up or misplaced, so it's dropped, never corrected.
 */
export const keepRead = <Key extends string>(
  target: Pick<ScanTarget<Key>, "fields">,
  values: Partial<Record<Key, string>>,
  text: string,
): Partial<Record<Key, string>> => {
  const kept: Partial<Record<Key, string>> = {};
  for (const { key, accept, prove = isInText } of target.fields) {
    const said = values[key]?.trim();
    const value = said && accept ? accept(said) : said;
    if (value && prove(value, text)) kept[key] = value;
  }
  return kept;
};
