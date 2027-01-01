const WORDS = ["one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
const WORDED = new RegExp(
  String.raw`(^|/)\s*(${WORDS.join("|")})(?=\s+(?:tablet|caplet|capsule|softgel|lozenge|scoop|teaspoon|tablespoon|packet|gumm(?:y|ies))s?\b)`,
  "gi",
);

/**
 * What amounts are for, with a label's number word as its number: "One tablet" is "1 tablet", and so after a slash
 * ("210 mg/One tablet"). Only a plain number right before a unit we know; any other text stays as printed.
 */
export const servingInNumbers = (text: string) =>
  text.replace(
    WORDED,
    (_, before: string, word: string) => `${before}${WORDS.indexOf(word.toLowerCase()) + 1}`,
  );
