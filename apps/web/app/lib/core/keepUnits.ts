/** The units a number stays with; a letter or digit after one means it's another word ("4 good days"). */
const UNITS = "mg/dL|mmol/L|mmHg|mcg|mg|mEq|mL|kg|g|L|IU|units|bpm|%|°F|°C|lb|oz|fl oz|kcal|kJ|h";
const PAIR = new RegExp(`(\\d) (?=(?:${UNITS})(?![\\p{L}\\p{N}]))`, "gu");
/** The space inside "fl oz", once its number is kept with it. */
const FL_OZ = /(\d\u00a0fl) (?=oz(?![\p{L}\p{N}]))/gu;

/**
 * `text` with the space between a number and its unit made a no-break space, so a wrap never parts
 * them. For what's shown only: nothing stored, searched or exported. The length doesn't change, so
 * highlight ranges from either text fit.
 */
export const keepUnits = (text: string) => text.replace(PAIR, "$1\u00a0").replace(FL_OZ, "$1\u00a0");
