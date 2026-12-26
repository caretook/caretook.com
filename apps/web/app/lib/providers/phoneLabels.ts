import type { Words } from "@caretook/data/i18n";

import { PHONE_LABELS, phoneLabelKey, phoneLabelText } from "./contactActions";
import { fold } from "./providerDirectory";

type PhoneLabel = (typeof PHONE_LABELS)[number];

/**
 * Other common words for each usual phone label, in English and Spanish, so
 * nobody has to know our names for them: "cell" finds Mobile, "reception"
 * Front desk (B-3076). Matched in either language, whatever the reader's;
 * the label's own names (its English key and its name on screen) match too.
 */
const ALSO: Record<PhoneLabel, readonly string[]> = {
  Office: [
    "work",
    "main",
    "clinic",
    "practice",
    "business",
    "oficina",
    "consultorio",
    "trabajo",
    "clínica",
    "principal",
  ],
  Mobile: ["cell", "cell phone", "cellphone", "mobile phone", "móvil", "celular", "teléfono celular"],
  "Front desk": [
    "reception",
    "receptionist",
    "appointments",
    "scheduling",
    "recepción",
    "citas",
    "mostrador",
  ],
  "Nurse line": ["nurse", "nursing", "triage", "enfermera", "enfermero", "enfermería"],
  "After hours": [
    "emergency",
    "urgent",
    "on call",
    "on-call",
    "night",
    "weekend",
    "answering service",
    "emergencia",
    "urgencia",
    "guardia",
    "noche",
  ],
  Refills: [
    "refill",
    "pharmacy",
    "pharmacy refill",
    "prescription",
    "prescriptions",
    "rx",
    "farmacia",
    "receta",
    "resurtido",
  ],
  Fax: ["facsimile"],
};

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
