const WORDS = "one two three four five six seven eight nine ten".split(" ");

/**
 * What amounts are for, with a label's number word as its number: "One tablet" is "1 tablet", and so after a slash
 * ("210 mg/One tablet"). Only a plain number with one word after it; any other text stays as printed ("One and a half
 * tablets", "One half-tablet"). No list of units here: this is in every group page's first load (`pnpm build:budget`).
 */
export const servingInNumbers = (text: string) =>
  text.replace(
    /(^|\/)\s*([a-z]+)(?=\s+(?!hal[fv]|third|fourth|quarter)[a-z]+\b(?!\s+[a-z]))/gi,
    (printed, before: string, word: string) => {
      const number = WORDS.indexOf(word.toLowerCase()) + 1;
      return number ? before + number : printed;
    },
  );
