/**
 * A dose warning after its medication's title, as Today's Given all and the
 * connector's give_pass word an as-needed round's warnings: "Ibuprofen 200
 * mg: …". A medication not found (an empty title) gives the warning alone.
 * Pure; the title and text come worded (`medicationTitle`, `doseWarningText`).
 */
export const titledWarning = (title: string, text: string): string => (title ? `${title}: ${text}` : text);
