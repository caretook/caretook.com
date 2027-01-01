/**
 * Other common words for each usual phone label, in English and Spanish, so
 * nobody has to know our names for them: "cell" finds Mobile, "reception"
 * Front desk (B-3076). Matched in either language, whatever the reader's;
 * the label's own names (its English key and its name on screen) match too.
 * The scanner knows a number's label by them (`contactRules.ts`).
 */
export const PHONE_LABEL_WORDS = {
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
    "emergencies",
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
} satisfies Record<string, readonly string[]>;
