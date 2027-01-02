// What a printed line never parts: a date ("May 20, 2027"), a number and the word or unit after it ("6 hours"), a range
// ("8.6 to 10.2 mg/dL", "4-6 hours") and a count out of another ("(of 30)"), in English and Spanish. A date may part from its time,
// and from the day of the week before it; two amounts of different things may part too ("400 mg/5 mL - 2 tablets"). Pure.

const monthNames = (locale: string) =>
  (["long", "short"] as const).flatMap((month) => {
    const format = new Intl.DateTimeFormat(locale, { month, timeZone: "UTC" });
    return Array.from({ length: 12 }, (_, i) => format.format(Date.UTC(2027, i, 15)).replace(/\./g, ""));
  });
const names = (locale: string) =>
  [...new Set([...monthNames(locale), ...(locale === "es" ? ["sep"] : [])])]
    .sort((a, b) => b.length - a.length)
    .join("|");

/** A number with its sign and its fraction: "6.25", "1 1/2", "½", "<0.5", "97%". */
const NUMBER = String.raw`(?:[<>≤≥] ?)?(?:\d+ \d+/\d+(?![\d/])|(?:\d+ ?)?[½¼¾⅓⅔⅛⅜⅝⅞]|\d+(?:[.,:/]\d+)*)%?`;
/** A space a clock's format may hold: the plain one, or one that doesn't break. */
const SPACE = String.raw`[ \u00a0\u202f]`;
const WORD = String.raw`[\p{L}°µ][\p{L}\d°µ²³/.%]{0,15}(?![\p{L}\d])`;
/** A unit or a short word, and what it is per ("mg/5 mL", "mL/min/1.73 m²"); a longer word is a name, and may need the next line. */
const UNIT = String.raw`(?:%|[ap]\.?${SPACE}?m(?!\p{L})\.?|${WORD}(?:(?<=/\d+(?:[.,]\d+)?) ${WORD}| / ${NUMBER} ${WORD})?)`;
const AMOUNT = String.raw`${NUMBER}(?:${SPACE}|-)${UNIT}`;
const DATES = [
  String.raw`(?:${names("en")})\.? (?:\d{1,2}(?: ?[-–] ?\d{1,2})?(?!\d)(?:, \d{4})?|\d{4}(?!\d))`,
  String.raw`\d{1,2}(?: ?[-–] ?\d{1,2})? (?:de )?(?:${names("es")})(?!\p{L})\.?(?: (?:de )?\d{4})?`,
  String.raw`(?:${names("es")})\.? (?:de )?\d{4}(?!\d)`,
];
/** Between a range's ends. What follows is no date of its own: "2:00 p.m. – 9 jun 2027" is a time, then a day. */
const TO = String.raw`(?: (?:to|a) | ?[-–—] ?)(?!${DATES.join("|")})`;
const CLOCK = String.raw`\d{1,2}(?::\d{2})?${SPACE}[ap]\.?${SPACE}?m(?!\p{L})\.?`;
/** Bare numbers, the last with its unit or none ("4-6 hours"); two times ("10:30 AM–11:15 AM"); or amounts in one unit ("5 mg-325 mg"). */
const RANGE = [
  String.raw`${NUMBER}(?:${TO}${NUMBER}){0,2}${TO}(?:${AMOUNT}|${NUMBER})`,
  String.raw`${CLOCK}${TO}${CLOCK}`,
  String.raw`${NUMBER}(?:${SPACE}|-)(?<unit>${UNIT})(?:${TO}${NUMBER}(?:${SPACE}|-)\k<unit>(?:e?s)?(?![\p{L}\d/])){1,3}`,
].join("|");
const WHOLE = new RegExp(
  [
    String.raw`\((?:of|de) ${NUMBER}\)`,
    ...DATES.map((date) => String.raw`(?<![\p{L}\d]|\d:)${date}`),
    String.raw`(?<![\p{L}\d.,:/])(?:${RANGE})`,
    String.raw`(?<![\p{L}\d.,:/])${AMOUNT}`,
  ].join("|"),
  "giu",
);

/** What never ends a line, before a whole part, and never starts one, after it. */
const OPENS = /[([¿¡"“«]+$/u;
const CLOSES = /^[)\].,;:!?"”»]+/u;

/** `text` as its parts, in order: those that stay whole, and what stands between them. */
export const wholeParts = (text: string): { text: string; whole: boolean }[] => {
  const parts: { text: string; whole: boolean }[] = [];
  let at = 0;
  for (const { index, 0: match } of text.matchAll(WHOLE)) {
    const before = text.slice(at, index).replace(OPENS, "");
    const start = at + before.length;
    const end = index + match.length;
    const after = CLOSES.exec(text.slice(end))?.[0].length ?? 0;
    if (before) parts.push({ text: before, whole: false });
    parts.push({ text: text.slice(start, end + after), whole: true });
    at = end + after;
  }
  if (at < text.length) parts.push({ text: text.slice(at), whole: false });
  return parts;
};

/** The most letters kept whole in crossed-out or underlined text, which a narrow column must still hold. */
const MOST_LINED = 20;
/** Where a longer one may part after all: after what joins a range's ends, and before a date's year. */
const LINED_ENDS =
  /(?<= (?:to|a) |[-–—] ?)(?=[<>≤≥]? ?[\d½¼¾⅓⅔⅛⅜⅝⅞])|(?<=[\p{L}.,] )(?<! de )(?=(?:de )?\d{4}(?!\d))/u;

/**
 * `wholeParts` for crossed-out or underlined text, which can't stand as a block that wraps inside: a long whole part
 * comes as its own amounts and dates, each whole, with the space after each between them.
 */
export const linedParts = (text: string) =>
  wholeParts(text).flatMap((part) =>
    part.whole && part.text.length > MOST_LINED
      ? part.text.split(LINED_ENDS).flatMap((end) => {
          const own = end.trimEnd();
          return [
            { text: own, whole: own.length <= MOST_LINED },
            ...(own === end ? [] : [{ text: end.slice(own.length), whole: false }]),
          ];
        })
      : [part],
  );
