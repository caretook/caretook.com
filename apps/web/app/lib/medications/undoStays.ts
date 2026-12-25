import type { SavedBeside } from "../core/api";

import { scan } from "@caretook/data/i18n";
import { textOf } from "../i18n/text";

/**
 * What to say after an Undo of a medication's add that left a contact or med time its save made: only what
 * stays, by name (no reason, no second Undo). Past three names, the first two and a count. Null when nothing stays.
 */
export const undoStaysText = ({ contacts, medTimes }: SavedBeside["stays"]): string | null => {
  const t = textOf(scan);
  const [a, b, c, ...rest] = [...contacts, ...medTimes];
  if (a === undefined) return null;
  if (b === undefined) return t(contacts.length ? "undoStays.contact" : "undoStays.medTime", { name: a });
  if (c === undefined) return t("undoStays.two", { a, b });
  if (!rest.length) return t("undoStays.three", { a, b, c });
  return t("undoStays.more", { a, b, count: rest.length + 1 });
};
