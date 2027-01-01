import { scan } from "@caretook/data/i18n";
import { textOf } from "../i18n/text";

/** The names of what stays. */
export type UndoStays = {
  contacts: string[];
  medTimes: string[];
  tags: string[];
  medications?: string[];
  /** What else a paper's save made: a care period, a visit, a to-do, a condition. */
  others?: string[];
};

/**
 * What an Undo of a medication's add says of a contact, med time or tag its save made and something else has used
 * since, and an Undo of several records' save of a medication somebody changed since (`medications`, said first):
 * only what stays, by name
 * (no reason, no second Undo), as the catalog's key and its values. Past three names, the first two and a count.
 * Null when nothing stays.
 */
export const undoStays = ({ contacts, medTimes, tags, medications = [], others = [] }: UndoStays) => {
  const [a, b, c, ...rest] = [...medications, ...contacts, ...medTimes, ...tags, ...others];
  if (a === undefined) return null;
  if (b === undefined)
    return {
      key: medications.length
        ? "medication"
        : contacts.length
          ? "contact"
          : medTimes.length
            ? "medTime"
            : tags.length
              ? "tag"
              : "other",
      values: { name: a },
    } as const;
  if (c === undefined) return { key: "two", values: { a, b } } as const;
  if (!rest.length) return { key: "three", values: { a, b, c } } as const;
  return { key: "more", values: { a, b, count: rest.length + 1 } } as const;
};

/** `undoStays` in the user's language. */
export const undoStaysText = (stays: UndoStays): string | null => {
  const t = textOf(scan);
  const said = undoStays(stays);
  if (!said) return null;
  if (said.key === "two") return t("undoStays.two", said.values);
  if (said.key === "three") return t("undoStays.three", said.values);
  if (said.key === "more") return t("undoStays.more", said.values);
  return t(`undoStays.${said.key}`, said.values);
};
