import type { Reading, ScanField } from "@caretook/data/domain";

import { mayBeOne } from "@caretook/data/domain";

/** One name, strength or number seen in view, and what was in view with it. */
type Seen<Key extends string> = { value: string; views: number; with: Partial<Record<Key, string[]>> };
/** By field that tells a record (`marks`, `tells`): every value the views alone have said. */
export type Records<Key extends string> = Partial<Record<Key, readonly Seen<Key>[]>>;

/** Readings, in a row or not, that must have said another value before it is taken for another record's. */
const OTHER_AFTER = 3;

/**
 * Whether what is in view alone says a record's own value for a field. A name with neither a strength nor
 * directions beside it may be a note of the brand, and a package's facts name what is in it.
 */
const saysRecord = <Key extends string>({ values, doubt, absent }: Reading<Key>, key: Key) =>
  values[key] !== undefined &&
  !doubt?.includes(key) &&
  (key !== "name" ||
    (!absent?.length && ["strength", "directions"].some((beside) => values[beside as Key] !== undefined)));

/** The records after a reading of what is in view alone (`alone`): a view that names none says nothing. */
export function seeRecords<Key extends string>(
  was: Records<Key>,
  fields: readonly ScanField<Key>[],
  alone: Reading<Key>,
): Records<Key> {
  const next = { ...was };
  for (const { key, marks, tells } of fields) {
    if (!(marks || tells) || !saysRecord(alone, key)) continue;
    const value = alone.values[key]!;
    const seen = next[key] ?? [];
    const at = seen.findIndex((one) => mayBeOne(one.value, value));
    const one: Seen<Key> = at < 0 ? { value, views: 0, with: {} } : seen[at]!;
    const beside = { ...one.with };
    for (const other of fields) {
      const said = other.key === key || other.quiet ? undefined : alone.values[other.key];
      if (said !== undefined && !beside[other.key]?.includes(said))
        beside[other.key] = [...(beside[other.key] ?? []), said];
    }
    const now = { ...one, views: one.views + 1, with: beside };
    next[key] = at < 0 ? [...seen, now] : seen.map((one, i) => (i === at ? now : one));
  }
  return next;
}

/**
 * The fields that tell a record and say the reading is two records' at once: another value than the one that stands
 * was in view often enough, and some field's value was only ever in view with it. Where every value was seen with the
 * one that stands too, the other was a misreading, whenever it came and however long it stood. A second bottle that
 * filled nothing took nothing, and one that filled everything is the record.
 */
export function twoRecords<Key extends string>(
  records: Records<Key>,
  { values }: Pick<Reading<Key>, "values">,
): Key[] {
  return (Object.keys(records) as Key[]).filter((key) => {
    const [seen, stands] = [records[key]!, values[key]];
    if (stands === undefined) return false;
    const own = seen.find((one) => mayBeOne(one.value, stands));
    const says = (one: Seen<Key> | undefined, field: Key) =>
      !!one?.with[field]?.some((said) => mayBeOne(said, values[field]!));
    return seen.some(
      (one) =>
        one !== own &&
        one.views >= OTHER_AFTER &&
        (Object.keys(one.with) as Key[]).some(
          (field) => values[field] !== undefined && says(one, field) && !says(own, field),
        ),
    );
  });
}
