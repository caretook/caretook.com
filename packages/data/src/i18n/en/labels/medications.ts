export const medicationForm = {
  tablet: "Tablet",
  capsule: "Capsule",
  liquid: "Liquid",
  injection: "Injection",
  patch: "Patch",
  inhaler: "Inhaler",
  drops: "Drops",
  cream: "Cream",
  ointment: "Ointment",
  spray: "Spray",
  powder: "Powder",
  other: "Other",
} as const;

export const medicationStatus = {
  current: "Current",
  completed: "Completed",
  discontinued: "Discontinued",
} as const;

export const stopReason = {
  sideEffects: "Side effects",
  ineffective: "Not working",
  prescriberStopped: "Prescriber stopped it",
  other: "Other reason",
} as const;

export const medicationField = {
  name: "name",
  strength: "strength",
  form: "form",
  dose: "dose",
  directions: "directions",
  schedule: "schedule",
} as const;

export const doseStatus = { given: "Given", skipped: "Skipped", refused: "Refused" } as const;
