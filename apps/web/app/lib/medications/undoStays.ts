import type { SavedBeside } from "../core/api";

import { scan } from "@caretook/data/i18n";
import { textOf } from "../i18n/text";

/**
 * What an Undo of a medication's add says of a contact or med time its save made: only what stays, by name
 * (no reason, no second Undo), as the catalog's key and its values. Past three names, the first two and a count.
 * Null when nothing stays.
 */
export const undoStays = ({ contacts, medTimes }: SavedBeside["stays"]) => {
  const [a, b, c, ...rest] = [...contacts, ...medTimes];
  if (a === undefined) return null;
  if (b === undefined) return { key: contacts.length ? "contact" : "medTime", values: { name: a } } as const;
  if (c === undefined) return { key: "two", values: { a, b } } as const;
  if (!rest.length) return { key: "three", values: { a, b, c } } as const;
  return { key: "more", values: { a, b, count: rest.length + 1 } } as const;
};

/** `undoStays` in the user's language. */
export const undoStaysText = (stays: SavedBeside["stays"]): string | null => {
  const t = textOf(scan);
  const said = undoStays(stays);
  if (!said) return null;
  if (said.key === "two") return t("undoStays.two", said.values);
  if (said.key === "three") return t("undoStays.three", said.values);
  if (said.key === "more") return t("undoStays.more", said.values);
  return t(`undoStays.${said.key}`, said.values);
};
