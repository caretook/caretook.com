import type { Reading, ScanField, ScanLine } from "@caretook/data/domain";

import { FEW_WORDS, scanWords } from "@caretook/data/domain";

/** How long no label may be in view for what fills after it to be looked back on once another's marks are read. */
export const LABEL_GONE_MS = 500;
/** Marks that must say another value in one view: one alone was a misreading on every kept scan where one did. */
const OTHER_MARKS = 2;
/** Readings, in a row or not, that must say so. */
const OTHER_AFTER = 2;

type Values<Key extends string> = Partial<Record<Key, string>>;

const words = (text: string) => text.toLowerCase().match(/[\p{L}\p{N}]+(?:[.,]\p{N}+)*/gu) ?? [];
const same = (a: string, b: string) => words(a).join(" ") === words(b).join(" ");
/** Whether one is the other, or the start of it: a name read in part. */
const mayBeOne = (a: string, b: string) => {
  const [x, y] = [words(a), words(b)];
  return x.slice(0, y.length).join(" ") === y.slice(0, x.length).join(" ");
};

/**
 * Whether what is in view is still the record being read. It is another's once views read by themselves say two other
 * marks at once (a name and a strength, a strength and a number). What was filled or changed since the label was
 * last out of view, or since the first such view, is then asked about, and so is what follows. The label out of view
 * says nothing alone: one bottle turned in the hand was out of it for two to ten seconds. So a second bottle that
 * shows no two marks of its own goes unseen (B-4065). The first one back in view says nothing of whose the rest was:
 * each value stays asked about until one view reads it together with the first one's own name or number.
 */
export function oneRecord<Key extends string>() {
  let goneSince: number | null = null;
  /** The record's values when its label last came back into view, until one of its own marks is read again. */
  let away: Values<Key> | null = null;
  /** The record's values from before another's marks, which marks those were, and the readings that said so. */
  let other: { own: Values<Key>; by: Set<Key>; times: number } | null = null;
  let had: Values<Key> = {};
  /** The first record's own values, once another was seen. */
  let first: Values<Key> = {};
  const asked = new Set<Key>();

  return {
    /** After each reading. `alone`: what the view says by itself. */
    follow(
      fields: readonly ScanField<Key>[],
      view: readonly ScanLine[],
      { values }: Reading<Key>,
      at: number,
      alone: () => Reading<Key>,
    ) {
      const seen = scanWords({ lines: view });
      if (seen.length < FEW_WORDS) goneSince ??= at;
      else {
        if (goneSince !== null && at - goneSince >= LABEL_GONE_MS) away ??= { ...had };
        goneSince = null;
        const now = alone();
        const own = other?.own ?? away ?? had;
        const marks = fields.filter((field) => field.marks || field.tells).map(({ key }) => key);
        const read = marks.filter((key) => now.values[key] !== undefined && !now.doubt?.includes(key));
        const others = read.filter((key) => own[key] !== undefined && !mayBeOne(now.values[key]!, own[key]));
        // A package's facts name what is in it, beside the name on its front.
        if (others.length >= OTHER_MARKS && !now.absent?.length) {
          other ??= { own: { ...own }, by: new Set(), times: 0 };
          for (const key of others) other.by.add(key);
          if (++other.times === OTHER_AFTER) {
            first = other.own;
            for (const { key } of fields) if (had[key] !== first[key]) asked.add(key);
          }
        } else if (other) {
          if ([...other.by].every((key) => read.includes(key) && !others.includes(key))) other = away = null;
        } else if (read.some((key) => own[key] !== undefined && !others.includes(key))) away = null;
        // Its own first word, or its number: a salt's word is on other bottles too.
        const ties = marks.some((key) => {
          const word = words(first[key] ?? "")[0] ?? "";
          return word.length >= 4 && seen.includes(word);
        });
        if (!other && ties)
          for (const key of asked) {
            const [value, stands] = [now.values[key], values[key]];
            if (
              value !== undefined &&
              stands !== undefined &&
              !now.doubt?.includes(key) &&
              same(value, stands)
            )
              asked.delete(key);
          }
      }
      if (other && other.times >= OTHER_AFTER)
        for (const { key } of fields)
          if (values[key] !== undefined && had[key] !== values[key]) asked.add(key);
      had = { ...values };
    },
    /** The reading, with what may be another record's in doubt. */
    ask(reading: Reading<Key>): Reading<Key> {
      const more = [...asked].filter((key) => reading.values[key] !== undefined);
      return more.length ? { ...reading, doubt: [...new Set([...(reading.doubt ?? []), ...more])] } : reading;
    },
  };
}
