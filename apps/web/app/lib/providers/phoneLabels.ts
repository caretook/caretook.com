import { PHONE_LABEL_WORDS } from "@caretook/data/domain";
import type { Words } from "@caretook/data/i18n";

import { PHONE_LABELS, phoneLabelKey, phoneLabelText } from "./contactActions";
import { fold } from "./providerDirectory";

type PhoneLabel = (typeof PHONE_LABELS)[number];

const ALSO: Record<PhoneLabel, readonly string[]> = PHONE_LABEL_WORDS;

/** Whether `term` or one of its words starts with the folded `typed`. */
const startsWith = (term: string, typed: string) => {
  const folded = fold(term);
  return folded.startsWith(typed) || folded.split(/[\s-]+/).some((word) => word.startsWith(typed));
};

/**
 * The usual phone labels a label box suggests for `typed`, in their usual
 * order: all of them for an empty box, else each one whose name, English key
 * or other common word (`ALSO`), or a word in one, starts with it, ignoring
 * case and accents. As saved (English); `phoneLabelText` names them.
 */
export const phoneLabelSuggestions = (typed: string, words?: Words): PhoneLabel[] => {
  const text = fold(typed.trim());
  if (!text) return [...PHONE_LABELS];
  return PHONE_LABELS.filter((label) =>
    [label, phoneLabelText(label, words), ...ALSO[label]].some((term) => startsWith(term, text)),
  );
};

/** The letters a card puts before a number: office, work, cell, mobile. */
const LETTERS: Partial<Record<string, PhoneLabel>> = { o: "Office", w: "Office", c: "Mobile", m: "Mobile" };

/**
 * The label to save for the words a page prints beside a number: the usual one they mean ("Cell", "O"), found by
 * its name or another common word, whole or from its first three letters on ("Cel."); else the words themselves
 * ("Direct"). Empty for none.
 */
export const phoneLabelFrom = (printed: string): string => {
  const plain = printed.trim().replace(/[\s.:]+$/, "");
  const said = fold(plain);
  if (!said) return "";
  const usual =
    LETTERS[said] ??
    PHONE_LABELS.find((label) =>
      [label, ...ALSO[label]].some((term) => {
        const word = fold(term);
        return word === said || (said.length >= 3 && word.startsWith(said));
      }),
    );
  return usual ?? phoneLabelKey(plain.charAt(0).toUpperCase() + plain.slice(1));
};
