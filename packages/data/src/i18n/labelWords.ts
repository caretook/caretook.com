import type { Catalogs } from "./types";
import type { Words } from "./words";

import { ENGLISH } from "./words";

type Labels = Catalogs["labels"];
/** A map of `labels`. */
export type LabelMap = keyof Labels;

/**
 * A fixed value's label: `labelWords({ medicationForm }, "tablet", words)`. It takes the English of the one map
 * it reads, by the map's name, so a builder brings no other; that is what English says, and what a language
 * whose labels aren't loaded falls back to.
 */
export const labelWords = <M extends LabelMap>(
  english: Pick<Labels, M>,
  value: keyof Labels[M] & string,
  words: Words = ENGLISH,
): string => {
  const [map] = Object.keys(english) as [M];
  return words.label(`${map}.${value}`) ?? (english[map][value] as string);
};
