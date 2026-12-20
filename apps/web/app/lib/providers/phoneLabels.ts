import type { Words } from "@caretook/data/i18n";

import { PHONE_LABELS, phoneLabelText } from "./contactActions";
import { fold } from "./providerDirectory";

type PhoneLabel = (typeof PHONE_LABELS)[number];

/**
 * Other common words for each usual phone label, in English and Spanish, so
 * nobody has to know our names for them: "cell" finds Mobile, "reception"
 * Front desk (B-3076). Matched in either language, whatever the reader's;
 * the label's own names (its English key and its name on screen) match too.
 */
const ALSO: Record<PhoneLabel, readonly string[]> = {
  Office: ["work", "main", "clinic", "practice", "business", "oficina", "trabajo", "clínica", "principal"],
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
