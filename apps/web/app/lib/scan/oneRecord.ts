import type { Reading, ScanField, ScanLine } from "@caretook/data/domain";

import { FEW_WORDS, scanWords } from "@caretook/data/domain";

/**
 * How long no label may be in view before the next one may be another's. A bottle turned in the hand was out of
 * view for less in most kept scans, and a swap takes longer: two bottles of one person share the pharmacy, the
 * name and most words, so nothing else tells a second one's back from the first's.
 */
export const LABEL_GONE_MS = 500;
/** Views, in a row or not, that must read another name or strength for it to be another record's. */
const OTHER_AFTER = 2;
/** Views that must have read the first record's own value for another to count against it: fewer, and it was the misread one. */
const OWN_AFTER = 3;

const words = (text: string) => text.toLowerCase().match(/[\p{L}\p{N}]+(?:[.,]\p{N}+)*/gu) ?? [];
/** Whether one is the other, or the start of it: a name read in part. */
const mayBeOne = (a: string, b: string) => {
  const [x, y] = [words(a), words(b)];
  return x.slice(0, y.length).join(" ") === y.slice(0, x.length).join(" ");
};

/**
 * Whether what is in view is still the record being read. It may not be once the label was out of view a while, or
 * once views read another name or strength; what fills an empty field from then on is asked about, until the first
 * record's own name or number is in view again (B-4065).
 */
export function oneRecord<Key extends string>() {
  let goneSince: number | null = null;
  /** What marks the first record, from when the view may have left it. */
  let left: Partial<Record<Key, string>> | null = null;
  let others = 0;
  /** What filled an empty field since a view first read another's mark: asked about once it is another's. */
  const since = new Set<Key>();
  /** By mark: the views that read each value by themselves. */
  const said: Partial<Record<Key, Record<string, number>>> = {};
  let had: Partial<Record<Key, string>> = {};
  const asked = new Set<Key>();
  return {
    /** After each read. `alone`: what the view says by itself, asked for only when it may tell another record. */
    follow(
      fields: readonly ScanField<Key>[],
      view: readonly ScanLine[],
      { values }: Reading<Key>,
      at: number,
      alone: () => Reading<Key>,
    ) {
      const seen = scanWords({ lines: view });
      const marks = fields.filter((field) => field.marks || field.tells).map(({ key }) => key);
      const named = fields.some(({ key, marks: isMark }) => isMark && had[key] !== undefined);
      const gone = () => goneSince !== null && at - goneSince >= LABEL_GONE_MS;
      if (seen.length < FEW_WORDS) goneSince ??= at;
      else {
        if (named && gone()) left ??= { ...had };
        goneSince = null;
        // Its own first word, or its number: a salt's word is on other bottles too.
        const own = left ?? had;
        const isOwn = marks.some((key) => {
          const first = words(own[key] ?? "")[0] ?? "";
          return first.length >= 4 && seen.includes(first);
        });
        const other = saysOther(fields, own, alone(), said) && named;
        if (other) others++;
        if (others >= OTHER_AFTER && !left) {
          left = { ...had };
          // Those came with the other's mark: no part of what the first is known by.
          for (const key of since) {
            asked.add(key);
            delete left[key];
          }
        }
        if (isOwn && !other) {
          left = null;
          others = 0;
          asked.clear();
          since.clear();
        }
      }
      for (const { key } of fields) {
        if (values[key] === undefined) continue;
        if (had[key] === undefined && (left || (named && gone()))) asked.add(key);
        else if (had[key] === undefined && others) since.add(key);
        if (!left || had[key] === undefined) had = { ...had, [key]: values[key] };
      }
    },
    /** The reading, with what may be another record's in doubt. */
    ask(reading: Reading<Key>): Reading<Key> {
      const more = [...asked].filter((key) => reading.values[key] !== undefined);
      return more.length ? { ...reading, doubt: [...new Set([...(reading.doubt ?? []), ...more])] } : reading;
    },
  };
}

/**
 * Whether the view alone reads another mark than `own`'s: a name or a strength with more of a medicine beside it (a
 * bare name may be a note of the brand, and a package's facts name what is in it), or another number. Counts what
 * it reads in `said`.
 */
function saysOther<Key extends string>(
  fields: readonly ScanField<Key>[],
  own: Partial<Record<Key, string>>,
  { values, doubt, absent }: Reading<Key>,
  said: Partial<Record<Key, Record<string, number>>>,
) {
  if (absent?.length) return false;
  const beside = fields.filter(({ key, needed }) => needed && values[key] !== undefined).length > 1;
  let other = false;
  for (const { key, marks, tells } of fields) {
    const [value, first] = [values[key], own[key]];
    if (!(marks ? beside : tells) || value === undefined || doubt?.includes(key)) continue;
    const times = (said[key] ??= {});
    times[value] = (times[value] ?? 0) + 1;
    if (first === undefined || mayBeOne(value, first)) continue;
    // Never read by one view alone, it was put together from several, and stands.
    if ((times[first] ?? OWN_AFTER) >= OWN_AFTER) other = true;
  }
  return other;
}
