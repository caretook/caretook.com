import type { Reading, ScanTarget, ScanText } from "@caretook/data/domain";

import { keepRead, scanLinesText } from "@caretook/data/domain";
import { sortText } from "~/lib/native/textCapture";

/** Whether the phone's own model gets a pass after Done, on a phone that has one. */
export const USE_PHONE_MODEL: boolean = true;

/**
 * The reading with the fields the rules left empty filled by the phone's own
 * model, where the text read holds its answer. What the rules read stands, a
 * field seen two ways stays empty, and a phone with no model, or one that fails
 * or is slow, changes nothing. On the phone only.
 */
export async function sortScan<Key extends string>(
  target: Pick<ScanTarget<Key>, "fields">,
  text: ScanText,
  reading: Reading<Key>,
): Promise<Reading<Key>> {
  const empty = target.fields.filter(
    ({ key, quiet }) => !quiet && reading.values[key] === undefined && !reading.unsure.includes(key),
  );
  const said = scanLinesText(text);
  if (!USE_PHONE_MODEL || !empty.length || !said.trim()) return reading;
  const sorted = await sortText(
    empty.map(({ key, hint }) => ({ key, hint })),
    said,
  );
  if ("failed" in sorted) return reading;
  const found = keepRead({ fields: empty }, sorted.values as Partial<Record<Key, string>>, said);
  return { ...reading, values: { ...found, ...reading.values } };
}
