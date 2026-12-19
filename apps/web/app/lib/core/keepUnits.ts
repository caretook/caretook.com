/** The units a number stays with; a letter or digit after one means it's another word ("4 good days"). */
const UNITS = "mg/dL|mmol/L|mmHg|mcg|mg|mEq|mL|kg|g|L|IU|units|bpm|%|°F|°C|lb|oz";
const PAIR = new RegExp(`(\\d) (?=(?:${UNITS})(?![\\p{L}\\p{N}]))`, "gu");

/**
 * `text` with the space between a number and its unit made a no-break space, so a wrap never parts
 * them. For what's shown only: nothing stored, searched or exported. The length doesn't change, so
 * highlight ranges from either text fit.
 */
export const keepUnits = (text: string) => text.replace(PAIR, "$1\u00a0");
