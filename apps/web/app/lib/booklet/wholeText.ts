// What a printed line never parts: a date ("May 20, 2027"), a number and the word or unit after it ("6 hours"), a range
// ("8.6 to 10.2 mg/dL", "4-6 hours") and a count out of another ("(of 30)"), in English and Spanish. A date may part from its time,
// and from the day of the week before it. Pure.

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
/** Each end with its unit or none: "4-6 hours", "10:30 AM–11:15 AM". */
const RANGE = String.raw`(?:${AMOUNT}|${NUMBER})(?:(?: (?:to|a) | ?[-–—] ?)(?:${AMOUNT}|${NUMBER})){1,3}`;
const DATES = [
  String.raw`(?:${names("en")})\.? (?:\d{1,2}(?: ?[-–] ?\d{1,2})?(?!\d)(?:, \d{4})?|\d{4}(?!\d))`,
  String.raw`\d{1,2}(?: ?[-–] ?\d{1,2})? (?:de )?(?:${names("es")})(?!\p{L})\.?(?: (?:de )?\d{4})?`,
  String.raw`(?:${names("es")})\.? (?:de )?\d{4}(?!\d)`,
];
const WHOLE = new RegExp(
  [
    String.raw`\((?:of|de) ${NUMBER}\)`,
    ...DATES.map((date) => String.raw`(?<![\p{L}\d])${date}`),
    String.raw`(?<![\p{L}\d.,:/])${RANGE}`,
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
