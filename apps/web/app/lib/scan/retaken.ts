import type { Reading } from "@caretook/data/domain";
import type { ReviewRow } from "./reviewRows";

/**
 * A check's row once the panel it was read from is photographed again: the new photo's values in place of the old
 * one's. What the person answered or typed stands and is asked no more, and so is nothing the old photo had settled;
 * only what is new to this photo may ask. `wasOf`: which value of the old reading one of the new is, null for none.
 */
export function retakenRow<Key extends string>(
  was: ReviewRow<Key>,
  next: Pick<Reading<Key>, "values" | "unsure">,
  wasOf: (key: Key) => Key | null,
): ReviewRow<Key> {
  const answered = new Set<Key>([...(was.byHand ?? []), ...(was.settled ?? [])]);
  const keys = [...new Set([...(Object.keys(next.values) as Key[]), ...next.unsure])];
  const before = new Map(keys.map((key) => [key, wasOf(key)]));
  const values: Partial<Record<Key, string>> = {};
  const unsure: Key[] = [];
  for (const [key, old] of before) {
    const stands = old !== null && answered.has(old);
    const value = stands ? was.values[old] : next.values[key];
    if (value !== undefined) values[key] = value;
    if (!stands && next.unsure.includes(key) && (old === null || was.unsure.includes(old))) unsure.push(key);
  }
  /** The old reading's values, by what each is called in the new one. */
  const now = (list: readonly Key[] | undefined) =>
    list && keys.filter((key) => before.get(key) != null && list.includes(before.get(key)!));
  const { typed: _typed, ...rest } = was;
  return {
    ...rest,
    values,
    unsure,
    asked: [...new Set([...(now(was.asked) ?? []), ...unsure])],
    ...(was.byHand && { byHand: now(was.byHand) }),
    ...(was.settled && { settled: now(was.settled) }),
    ...(was.order && { order: now(was.order) }),
  };
}
