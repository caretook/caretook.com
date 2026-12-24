import type { Heads, PageColumn } from "./pageColumns";
import type { PagePlace, PageRow } from "./pageRows";
import type { ScanLine, ScanText } from "./scanText";
import type { ScanRow } from "./target";

import { LAB_TEXT_LIMITS as LAB_VALUE_LIMITS } from "./labLimits";
import { printedDay } from "./medicationRules";
import { columnAt, columnsOf, foldHead } from "./pageColumns";
import { pageRows } from "./pageRows";

// A lab report's text read into its values, a row each. A report is a table, so the rules go by its columns:
// the header names them, and a cell is its column's whatever it says. Everything is kept as printed: no unit
// is converted, no flag worked out, nothing said about what a value means. A value on the wrong test's row is
// the fault to fear, so a row whose cells don't line up is said to be unsure; and a row is never dropped for
// doubt. Nothing is read of the patient, the lab or the doctor.

/** What a lab report's row holds, each as printed text: `flag` is `low`, `high` or `abnormal`, `day` a date (2026-12-03). */
/**
 * `resultIs`, `lowIs`, `highIs`: the number a printed value is by the page's own decimal mark, after the
 * printed words and a line break ("312,000\n312000"), for a number a device's own marks could read another
 * way. It holds while the value stands as printed; a retyped value is read as typed.
 */
export type LabKey =
  | "name"
  | "result"
  | "unit"
  | "low"
  | "high"
  | "rangeText"
  | "flag"
  | "day"
  | "resultIs"
  | "lowIs"
  | "highIs";

type Values = Partial<Record<LabKey, string>>;

// ---------------------------------------------------------------------------
// Dates
// ---------------------------------------------------------------------------

const MONTH_STARTS = [
  "jan|ene",
  "feb",
  "mar",
  "apr|abr",
  "may",
  "jun",
  "jul",
  "aug|ago",
  "sep|set",
  "oct",
  "nov",
  "dec|dic",
];
const MONTH = `(?:${MONTH_STARTS.join("|")})[a-z]*\\.?`;
const monthOf = (word: string) =>
  MONTH_STARTS.findIndex((starts) => starts.split("|").includes(word.slice(0, 3))) + 1;

const MONTH_NAME =
  "jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?|ene(?:ro)?|febrero|marzo|abr(?:il)?|mayo|junio|julio|ago(?:sto)?|sept?iembre|set|octubre|noviembre|dic(?:iembre)?";

const YEAR_FIRST = String.raw`(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})`;
const DAY_MONTH = String.raw`(\d{1,2})(?:\s*[-./]\s*|\s+(?:de\s+)?)(${MONTH})(?:\s*[-./,]\s*|\s+(?:del?\s+)?)(\d{4})`;
const MONTH_DAY = String.raw`(${MONTH})\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})`;
/** A named month between its day and a year of two digits, a mark between them: "03-Dec-26". */
const DAY_MONTH_SHORT = String.raw`(\d{1,2})[-./](${MONTH})[-./](\d{2})`;
/** The same with spaces for marks, only around a month's own name: "3 Dec 26". */
const DAY_MONTH_SPACED = String.raw`(\d{1,2}) (${MONTH_NAME})\.? (\d{2})`;
const DIGITS = String.raw`(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})`;
/** A printed date, in any of the forms read. */
const DATE = `(?:${[YEAR_FIRST, DAY_MONTH, MONTH_DAY, DAY_MONTH_SHORT, DAY_MONTH_SPACED, DIGITS].join("|").replace(/\((?!\?)/g, "(?:")})`;

const whole = (form: string) => new RegExp(`^${form}(?![\\d/-])`);
const day = (year: string | number, month: number, date: string | number) =>
  month ? printedDay(`${month}/${Number(date)}/${Number(year)}`) : null;

/**
 * The day a printed date says (2026-12-03), read from the start of `text`; null for no date, and for one whose
 * order can't be told. A date with the year first or a named month is certain. One all in digits is read by
 * whichever number is over 12, else by the page's language: month first in English, day first in Spanish
 * (`spanish`; null when the page says neither).
 */
export function labDay(text: string, spanish: boolean | null): string | null {
  return dayOf(text, pageOrder === undefined ? spanish : pageOrder);
}

/**
 * The order of day and month the page being read shows by its own dates (one with a number over 12 shows it):
 * true for day first, null when its dates show both orders, undefined when none shows any. Set for the length of
 * one `readLabReport`, which reads one page at a time and never waits.
 */
let pageOrder: boolean | null | undefined;
const SHOWS_ORDER = /(?<![\d.,/-])(\d{1,2})([/-])(\d{1,2})\2(?:\d{4}|\d{2})(?![.,]?\d|[/-])/g;
const orderOf = (rows: readonly PageRow[]) => {
  const shown = new Set<boolean>();
  for (const row of rows)
    for (const date of row.text.matchAll(SHOWS_ORDER)) {
      const [first, second] = [Number(date[1]), Number(date[3])];
      if (first > 12 && second <= 12) shown.add(true);
      if (second > 12 && first <= 12) shown.add(false);
    }
  return shown.size === 2 ? null : shown.has(true) ? true : shown.has(false) ? false : undefined;
};

function dayOf(text: string, spanish: boolean | null): string | null {
  const said = text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
  const yearFirst = whole(YEAR_FIRST).exec(said);
  if (yearFirst) return day(yearFirst[1]!, Number(yearFirst[2]), yearFirst[3]!);
  const dayMonth = whole(DAY_MONTH).exec(said);
  if (dayMonth) return day(dayMonth[3]!, monthOf(dayMonth[2]!), dayMonth[1]!);
  const monthDay = whole(MONTH_DAY).exec(said);
  if (monthDay) return day(monthDay[3]!, monthOf(monthDay[1]!), monthDay[2]!);
  const short = whole(DAY_MONTH_SHORT).exec(said) ?? whole(DAY_MONTH_SPACED).exec(said);
  if (short) return day(2000 + Number(short[3]), monthOf(short[2]!), short[1]!);
  const digits = whole(DIGITS).exec(said);
  if (!digits) return null;
  const [first, second] = [Number(digits[1]), Number(digits[2])];
  const year = digits[3]!.length === 2 ? 2000 + Number(digits[3]) : Number(digits[3]);
  if (first > 12 && second > 12) return null;
  const dayFirst = first > 12 ? true : second > 12 || first === second ? false : spanish;
  if (dayFirst === null) return null;
  return dayFirst ? day(year, second, first) : day(year, first, second);
}

/** What names a date on a report, the surest first: when the sample was taken, when it was reported, a bare "Date". */
const DATE_NAMES: readonly { spanish: boolean; names: string }[][] = [
  [
    {
      spanish: false,
      names:
        "(?:date |date and time |specimen |sample )?(?:collected|collection|drawn|taken)(?: date| time| on| at| date time| date and time)*|date of (?:collection|service|test|exam|specimen)|(?:collection|specimen|sample|test|service|draw|exam) date(?: time)?|coll(?:d|\\.)?(?: ?(?:dt|date))?|cltd|clct|(?:date )?sampled(?: on| at)?|sampling date|date of sampling|date (?:drawn|taken|obtained)|blood (?:drawn|taken)(?: on)?",
    },
    {
      spanish: true,
      names:
        "fecha (?:y hora )?de (?:la )?(?:toma|recoleccion|extraccion|muestra|obtencion|examen|estudio|analisis|coleccion|recogida)(?: de (?:la )?muestra)?|toma de (?:la )?muestra|recolectad[oa](?: el)?|fecha de la prueba|f\\.? ?(?:de )?(?:extr|extraccion|toma|muestra)|muestra (?:recogida|tomada|obtenida|extraida|recolectada)(?: el)?|(?:extraid|tomad|recogid|obtenid)[oa] el|fecha (?:toma|extraccion|muestra|recogida)",
    },
    // A word for taking the sample in a neighbouring language, its date day first as a Spanish one.
    {
      spanish: true,
      names:
        "(?:date (?:de |du )?)?prelevement(?: du| le| effectue le)?|preleve le|data (?:del |di )?prelievo|prelievo del|data (?:da |de )?(?:coleta|colheita)|colhido em|coletado em",
    },
  ],
  [
    {
      spanish: false,
      names:
        "(?:date )?(?:reported|resulted|released|finalized)(?: date| on| at)*|(?:report|result|results) date|date of report|rept|rptd|rprt",
    },
    {
      spanish: true,
      names:
        "fecha (?:y hora )?de (?:reporte|informe|resultado|resultados|emision|validacion|liberacion|entrega)|reportado(?: el)?|emitido(?: el)?|informado(?: el)?",
    },
  ],
  [
    { spanish: false, names: "date" },
    { spanish: true, names: "fecha" },
  ],
];

/** A line's words as compared, the marks of a date kept. */
const foldLine = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\-/.,]+/gu, " ")
    .trim();

type Dated = { rank: number; day: string | null; row: number };

/**
 * The dates the page names as the report's, each with how sure its name is and the row it stands in: a name
 * with its date after it on the line, or over it in the row below. A date nothing names is nobody's: never the
 * birth date, never when the page was printed.
 */
function datesIn(rows: readonly PageRow[], pageSpanish: boolean | null): Dated[] {
  const found: Dated[] = [];
  rows.forEach((row, at) => {
    const cells = row.cells.map((cell) => foldLine(cell.text));
    const line = cells.join(" ");
    DATE_NAMES.forEach((names, rank) => {
      for (const { spanish, names: pattern } of names) {
        // On the line: the name, then its date. A bare "date" only at a cell's start, where it is the whole name.
        const named = new RegExp(`(?:^|[^\\p{L}])(?:${pattern})[ :.-]*(${DATE})`, "u");
        const inLine =
          rank < 2
            ? named.exec(line)
            : cells.map((cell) => new RegExp(`^(?:${pattern})[ :.-]*(${DATE})`).exec(cell)).find(Boolean);
        // "Next test date", "Last collected": the words before the name say it is another day's.
        if (inLine && NOT_THE_DAY.test(inLine.input.slice(0, inLine.index + 1))) continue;
        if (inLine) {
          found.push({ rank, row: at, day: labDay(inLine[1]!, spanish || (pageSpanish ?? spanish)) });
          continue;
        }
        // In a row of names: its date is the cell under it. A table's header names a column, not the page's day.
        if (tableOf(row)) continue;
        const below = rows[at + 1];
        cells.forEach((cell, i) => {
          if (!below || !new RegExp(`^(?:${pattern})[ :.]*$`).test(cell)) return;
          const place = row.places[i]!;
          const under = below.cells.find(
            (_, k) =>
              Math.min(below.places[k]!.right, place.right) - Math.max(below.places[k]!.left, place.left) > 0,
          );
          const date = under && new RegExp(`^${DATE}`).exec(foldLine(under.text));
          if (date) found.push({ rank, row: at, day: labDay(date[0], spanish || (pageSpanish ?? spanish)) });
        });
      }
    });
  });
  // A heading that ends in a date ("Results from 06/17/2026", "Lipids 06/17/2026") dates the rows under it,
  // whatever word leads it: the least sure, and never a birth date or when the page was printed or sent.
  rows.forEach((row, at) => {
    if (found.some((one) => one.row === at)) return;
    const line = foldLine(row.text);
    const heading = new RegExp(
      `^\\p{L}[\\p{L} ,.:'-]*?[ :,-](${DATE})(?:[ ,]+(?:at )?\\d{1,2}:\\d{2}(?: ?[ap]m)?)?$`,
      "u",
    ).exec(line);
    if (heading && !NOT_THE_DAY.test(line))
      found.push({ rank: DATE_NAMES.length, row: at, day: labDay(heading[1]!, pageSpanish) });
  });
  return found;
}

/** A report's own number after its label ("Accession: A-1234", "Orden 5567"): the same on each of its pages. */
const REPORT_ID =
  /\b(?:accession|report|order|requisition|specimen|sample|lab|folio|orden|informe|solicitud|muestra|peticion)(?: (?:no|num|number|numero|id|n))?\.? ?([a-z0-9][a-z0-9-]{3,})\b/g;

const NOT_THE_DAY =
  /\b(?:birth|dob|born|nacimiento|nac|printed|print|impreso|impresion|page|pagina|fax|sent|enviado|received|recibido|expires|vence|ordered|solicitado|age|edad|since|desde|next|proxima|proximo|due|appointment|cita|last|previous|prior|anterior|ultima|ultimo|policy|revised|revision|version|effective|medicare|updated|issued|valid|renewal|scheduled|follow|copyright|form)\b/;

// ---------------------------------------------------------------------------
// Cells
// ---------------------------------------------------------------------------

const NUMBER = String.raw`[-+]?(?:\d[\d.,]*\d|\d|\.\d+)`;
const COMPARED = String.raw`(?:[<>≤≥]\s?=?\s?)?${NUMBER}`;

/** A cell that says nothing: a dash, "N/A". */
const EMPTY = /^(?:[-–—.]*|n\/?a|none|ninguno)$/i;

const FLAGS: readonly (readonly ["high" | "low" | "abnormal" | "none", RegExp])[] = [
  [
    "high",
    /^(?:h|hh|hi|high|h h|ch|c h|critical high|high critical|panic high|high panic|above|above range|above high normal|alto|alta|elevado|elevada|↑|↑↑)$/,
  ],
  [
    "low",
    /^(?:l|ll|lo|low|l l|cl|c l|critical low|low critical|panic low|low panic|below|below range|below low normal|bajo|baja|↓|↓↓)$/,
  ],
  [
    "abnormal",
    /^(?:a|aa|abn|abnormal|anormal|alterado|alterada|\*|\*\*|!|!!|c|crit|critical|critico|out of range|fuera de rango)$/,
  ],
  ["none", /^(?:n|normal|in range|within range|wnl|dentro de rango|ok)$/],
];

/**
 * The flag a printed mark says: High or Low for "H", "HH" and a critical one, Abnormal for "A" and "*", `none`
 * for a mark that says the value is in range, and nothing for words that are no flag. A Spanish page's "A" and
 * "B" are alto and bajo.
 */
export function labFlagOf(
  text: string,
  spanish = false,
  /** The words stand in a flag's own place (its column, or a mark after a number), not anywhere on a line. */
  placed = false,
): "high" | "low" | "abnormal" | "none" | "unknown" | undefined {
  const said = text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[()[\]]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  // What the page's own legend says a mark means comes first ("H = Abnormal", "-- below the range").
  const own = pageLegend?.get(said);
  // A mark the legend gives another meaning ("* sent to an outside lab") is no flag.
  if (own) return own === "note" ? "none" : own;
  if (EMPTY.test(said)) return "none";
  // A mark of signs nobody explains means something, and nothing says what: kept, in doubt, never guessed.
  if (UNEXPLAINED.test(said)) return "unknown";
  const standard =
    spanish && (said === "a" || said === "b")
      ? said === "a"
        ? "high"
        : "low"
      : FLAGS.find(([, pattern]) => pattern.test(said))?.[0];
  // Nor is a mark the page's legend leaves out, where it explains others of its kind (letters, or signs). A
  // mark that says "normal" gives no flag to save either way: it stays what it is.
  if (placed && standard !== "none" && pageLegend && /^(?:[a-z]{1,2}|[*!↑↓]{1,2})$/.test(said)) {
    const letters = /^[a-z]/.test(said);
    if ([...pageLegend.keys()].some((mark) => /^[a-z]/.test(mark) === letters)) return "unknown";
  }
  if (standard) return standard;
  // A flag's word with its own mark after it ("ALTO (A)", "Low L") is the word's.
  const worded = /^([a-z ]{3,}) [a-z*!↑↓]{1,2}$/.exec(said);
  return worded ? FLAGS.find(([, pattern]) => pattern.test(worded[1]!))?.[0] : undefined;
}

type Flag = "high" | "low" | "abnormal";
/** A mark made of signs that has no meaning of its own: only a page's legend says what it is. */
const SIGNS = String.raw`(?:[\^#†‡§~+]{1,2}|>>|<<)`;
const UNEXPLAINED = new RegExp(`^${SIGNS}$`);
/** Every mark made of signs, the star and the arrows too. */
const SIGN = String.raw`(?:[*!↑↓\^#†‡§~+]{1,2}|--|>>|<<)`;
/** What a legend's words say a sign means, where they aren't a flag's own word. */
const MEANS: readonly (readonly [Flag, RegExp])[] = [
  ["high", /\b(?:high|above|over|alto|alta|elevado|elevada|encima|superior|mayor)\b/],
  ["low", /\b(?:low|below|under|bajo|baja|debajo|inferior|menor)\b/],
  // "Outside" alone says nothing of the value: "sent to an outside lab" is a note.
  [
    "abnormal",
    /\b(?:abnormal|anormal|alterado|alterada|(?:out of|outside)(?: (?:the|of|normal|reference|expected))* (?:range|ranges|limits?|interval|normal|reference)|fuera del? (?:rango|intervalo|limites?|referencia|lo normal|los valores))\b/,
  ],
];
/**
 * The marks the page being read explains itself, each with what it says it means: a flag, or `note` for
 * anything else ("sent to an outside lab"). Set as `pageOrder` is.
 */
let pageLegend: ReadonlyMap<string, Flag | "note"> | undefined;
/** Each page's own legend, by its number: `pageLegend` is the one of the row being read. */
let legends: ReadonlyMap<number, ReadonlyMap<string, Flag | "note"> | undefined> | undefined;
/** The page being read was read off a picture, whose edge may have cut a row's end. Set as `pageOrder` is. */
let pageSeen = false;
const LEGEND =
  /(?:^|[\s,;:(])([a-z*!↑↓]{1,2})\s?[=:]\s?([a-z ]+?)(?=\s*(?:[,;.)]|$|\s[a-z*!↑↓]{1,2}\s?[=:]))/g;
const SIGN_LEGEND = new RegExp(
  `(?:^|[\\s,;(])(${SIGN})\\s?[=:]?\\s?([a-z][a-z ]*?)(?=\\s*(?:[,;.()]|$|\\s${SIGN}(?:\\s|$)))`,
  "g",
);
/**
 * A page's legend of flags: a line with no number that says what a mark means, a letter or two with "=" or
 * ":" after it ("H = High"), or a sign with its words after it ("* sent out", ">> above the interval").
 */
function legendOf(rows: readonly PageRow[]): ReadonlyMap<string, Flag | "note"> | undefined {
  const legend = new Map<string, Flag | "note">();
  for (const row of rows) {
    const line = row.text
      .normalize("NFD")
      .replace(/\p{M}/gu, "")
      .toLowerCase()
      .replace(/\s+/g, " ")
      // A mark in brackets is the mark, with or without a sign after it: "(+) = High", "(A) Abnormal result".
      .replace(/\(([^\s()]{1,2})\)\s*[=:]?\s*/g, "$1 = ")
      // A dash between a mark and its words says the same as "=".
      .replace(/(^|[\s,;(])([a-z*!↑↓]{1,2}) [-–—] (?=[a-z])/g, "$1$2 = ");
    if (/\d/.test(line)) continue;
    let lettered = false;
    for (const [, mark, meaning] of line.matchAll(LEGEND)) {
      const words = meaning!.trim();
      // A flag's own letter may be explained in more words than the flag's ("A = Abnormal result").
      const flag =
        FLAGS.find(([, pattern]) => pattern.test(words))?.[0] ??
        (/^(?:[hlabc]{1,2})$/.test(mark!)
          ? MEANS.find(([, pattern]) => pattern.test(words))?.[0]
          : undefined);
      if (flag && flag !== "none") {
        legend.set(mark!, flag);
        lettered = true;
      }
    }
    // A sign's legend starts its line with the sign, or stands in a line that explains letters: a row with a
    // sign in a cell explains nothing.
    if (!lettered && !new RegExp(`^\\s*${SIGN}[\\s=:]`).test(line)) continue;
    for (const [, mark, meaning] of line.matchAll(SIGN_LEGEND)) {
      const words = meaning!.trim();
      const flag = FLAGS.find(([, pattern]) => pattern.test(words))?.[0];
      legend.set(
        mark!,
        flag && flag !== "none" ? flag : (MEANS.find(([, pattern]) => pattern.test(words))?.[0] ?? "note"),
      );
    }
  }
  return legend.size ? legend : undefined;
}

/** A mark the page's own legend explains: "v", "++". */
const isLegendMark = (word: string) => !!pageLegend?.has(word.toLowerCase().replace(/[()]/g, ""));
/** A mark a report prints straight after a value: capital letters or stars only, so that no word is taken for one. */
const MARK =
  /^\(?(?:H{1,2}|L{1,2}|A|\*{1,2}|↑{1,2}|↓{1,2}|[\^#†‡§~+]{1,2}|>>|<<|High|Low|Abnormal|HIGH|LOW|ABNORMAL|Alto|Bajo|ALTO|BAJO)\)?$/;

/** A flag's whole word after a value, in any case: never a unit. */
const FLAG_WORD =
  /^(?:high|low|abnormal|normal|alto|alta|bajo|baja|anormal|elevado|elevada|critical|critico)$/i;

/** The most words a unit is. */
const UNIT_WORDS = 3;

type ResultRead = { result: string; flag?: string; unit?: string; over?: true; mended?: true };

/** A unit printed against its number with no space: "140mg/dL", "12%". */
const GLUED_UNIT = /^(?:%|[\p{L}µ]+\/[\p{L}µ\d.^]+(?:\/[\p{L}\d.]+)?|[\p{L}µ]{1,2}[lLgG])$/u;
/** A flag's mark printed against its number: "5.6H", "131*", "5.6(H)". */
const GLUED_MARK = /^\(?(?:\*{1,2}|H{1,2}|L{1,2}|A|[\^#†‡§]{1,2})\)?$/;
/** A number with a letter that looks like a digit in it or against it: "1O4", "4.O", "l2". */
const LOOKALIKE = /^[<>≤≥]?(?=[\dOoIl|.,]*\d)(?=[\d.,]*[OoIl|])[\dOoIl|][\dOoIl|.,]*$/;

/**
 * The number that starts `said`, and what stands after it. A number is never cut at a letter: one with a
 * letter that looks like a digit in it is read as the digits it stands for (`mended`: for a look); one that
 * runs on into anything else that is no unit and no flag's mark is kept whole as printed (`whole`). Null when
 * `said` starts with no number, or with a date, a time or a ratio.
 */
function numberAt(said: string): { value: string; rest: string; mended?: true; whole?: true } | null {
  const token = /^\S+/.exec(said)?.[0] ?? "";
  if (LOOKALIKE.test(token))
    return {
      value: token.replace(/[Oo]/g, "0").replace(/[Il|]/g, "1"),
      rest: said.slice(token.length).trim(),
      mended: true,
    };
  const number = new RegExp(`^(${COMPARED})(\\S*)(?:\\s+(.*))?$`).exec(said);
  if (!number || /^[\d/:]/.test(number[2]!)) return null;
  const [value, glued, rest] = [number[1]!, number[2]!, number[3] ?? ""];
  if (!glued) return { value, rest };
  if (GLUED_MARK.test(glued) || GLUED_UNIT.test(glued) || isLegendMark(glued))
    return { value, rest: `${glued} ${rest}`.trim() };
  return { value: `${value}${glued}`, rest, whole: true };
}

/**
 * A result cell: the value as printed ("131", "<5", "Negative"), and what a report prints after it in the same
 * cell, a flag's mark and the unit. `over`: words are left that are neither.
 */
function resultOf(text: string, spanish: boolean): ResultRead {
  const said = text.trim().replace(/\s+/g, " ");
  // A mark before the number ("v 3.4", "H 5.6") is the flag's, and no part of the value. One nobody explains
  // is kept as unknown: the value is still the number.
  const led = /^(\S{1,3})\s+(\S.*)$/.exec(said);
  if (led && (MARK.test(led[1]!) || isLegendMark(led[1]!) || /^[v^▲▼]$/.test(led[1]!)) && numberAt(led[2]!)) {
    const read = resultOf(led[2]!, spanish);
    const flag = labFlagOf(led[1]!, spanish, true) ?? "unknown";
    return read.flag || flag === "none" ? read : { ...read, flag };
  }
  const number = numberAt(said);
  const words = (number ? number.rest : said).split(" ").filter(Boolean);
  const read: ResultRead = { result: number ? number.value : said };
  if (number?.mended) read.mended = true;
  if (number?.whole) read.over = true;
  if (!number) {
    // Words: only a mark that ends them is taken off.
    const last = words.at(-1)!;
    if (
      words.length > 1 &&
      MARK.test(last) &&
      !/^(?:High|Low|Abnormal|HIGH|LOW|ABNORMAL|Alto|Bajo|ALTO|BAJO)$/.test(last)
    ) {
      const flag = labFlagOf(last, spanish);
      if (flag && flag !== "none") return { result: words.slice(0, -1).join(" "), flag };
    }
    return read;
  }
  const unit: string[] = [];
  for (const word of words) {
    const flag =
      !read.flag && (MARK.test(word) || isLegendMark(word)) ? labFlagOf(word, spanish, true) : undefined;
    if (flag && flag !== "none") read.flag = flag;
    else unit.push(word);
  }
  if (unit.length > UNIT_WORDS || unit.some((word) => new RegExp(`^${NUMBER}$`).test(word))) read.over = true;
  else if (unit.length) read.unit = unit.join(" ");
  return read;
}

/**
 * A range cell: two numbers are `low` and `high` as printed, a unit after them the row's when it has none; any
 * other range is its words ("<200", "Negative").
 */
function rangeOf(text: string): Pick<Values, "low" | "high" | "rangeText" | "unit"> {
  const said = text
    .trim()
    .replace(/\s+/g, " ")
    .replace(/^[([]\s*(.*?)\s*[)\]]$/, "$1");
  if (EMPTY.test(said)) return {};
  const two = new RegExp(`^(${NUMBER})\\s*(?:-|–|—|to|a|hasta)\\s*(${NUMBER})(?:\\s+(\\S.*))?$`, "i").exec(
    said,
  );
  if (two && (!two[3] || two[3].split(" ").length <= UNIT_WORDS))
    return { low: two[1]!, high: two[2]!, ...(two[3] && { unit: two[3] }) };
  return { rangeText: said };
}

// ---------------------------------------------------------------------------
// Tables
// ---------------------------------------------------------------------------

type Column = "name" | "result" | "flag" | "unit" | "range" | "date" | "previous" | "apart";

/** A column's heading that is a date, folded: the day its values were taken ("12 01 2026", "dec 1 2026"). */
const DATE_HEAD =
  /^(?:\d{1,2} \d{1,2} (?:\d{4}|\d{2})|\d{4} \d{1,2} \d{1,2}|\d{1,2} (?:de )?[a-z]{3,10}(?: de)? \d{4}|\d{1,2} [a-z]{3,10} \d{2}|[a-z]{3,10} \d{1,2} \d{4})$/;

const HEADS: Heads<Column> = [
  [
    "name",
    /^(?:tests?|test names?|name|analytes?|components?|description|exam|examination|procedure|lab tests?|test description|investigation|parameter|determination|measurement|measure|marker|biomarker|marcador|prueba|pruebas|examen|examenes|analisis|estudio|parametro|determinacion|analito|componente|nombre|descripcion|nombre de la prueba|nombre del examen)$/,
  ],
  [
    "result",
    /^(?:results?|value|values|your value|your result|result value|observed value|observation|current|current result|current value|resultado|resultados|valor|valor obtenido|su resultado|su valor)$/,
  ],
  [
    "flag",
    /^(?:flags?|abn|abnormal|abnormal flag|indicator|alert|h l|out of range|bandera|indicador|alerta|fuera de rango)$/,
  ],
  ["date", DATE_HEAD],
  [
    "previous",
    /^(?:(?:previous|prior|last|earlier)(?: (?:result|results|value|values))?|(?:resultado |valor )?(?:anterior|previo))$/,
  ],
  ["unit", /^(?:units?|uom|units? of measure|unidad|unidades|unidad de medida|uds)$/],
  // Where the test was run: no part of its value.
  ["apart", /^(?:lab|labs|site|performing (?:lab|site)|performed (?:at|by)|location|loc|laboratorio|sede)$/],
  [
    "range",
    /^(?:(?:reference|ref|normal|standard|expected|biological reference) (?:range|ranges|interval|intervals|value|values|limits)|reference|ref|range|normal|expected|limits|target|goal|(?:target|goal|desired|optimal) (?:range|value|values)|objetivo|meta|valor(?:es)? de referencia|rango de referencia|rango|intervalo de referencia|referencia|valores normales|rango normal|intervalo biologico de referencia|(?:valor(?:es)?|val|v|rango|intervalo|int) (?:de )?ref|ref (?:range|interval|values?)|normal values?|normales?|valores? normal(?:es)?)$/,
  ],
];
const SPANISH_HEAD =
  /\b(?:prueba|pruebas|examen|examenes|analisis|estudio|parametro|determinacion|analito|componente|nombre|descripcion|resultado|resultados|valor|valores|unidad|unidades|uds|referencia|rango|intervalo|bandera|indicador|alerta)\b/;

/** A table of values has the test's name and its value, under "Result" or under a date a column. */
const isLabTable = (kinds: readonly Column[]) =>
  kinds.includes("name") && (kinds.includes("result") || kinds.includes("date"));

type Table = {
  columns: PageColumn<Column>[];
  spanish: boolean;
  /** The day each date column's heading says, when its order is certain. */
  days: Map<PageColumn<Column>, string | null>;
  /** The names' column has a heading nobody knows: its rows are for a look. */
  unnamed?: boolean;
};

/** Dates a column with no heading known for the tests' names: the first column, under a word nobody knows. */
const isDatesTable = (kinds: readonly Column[]) =>
  !kinds.includes("name") && !kinds.includes("result") && kinds.filter((kind) => kind === "date").length >= 2;

const tableOf = (row: PageRow): Table | null => {
  let columns = columnsOf(row, HEADS, isLabTable);
  let unnamed = false;
  if (!columns) {
    // Two dates or more head a table of values whatever its first heading says: that column is the names', and
    // every row is for a look, since nothing says so.
    const dated = columnsOf(row, HEADS, isDatesTable);
    if (
      dated &&
      dated[0]!.kind === undefined &&
      dated.filter(({ kind }) => kind === undefined).length === 1
    ) {
      columns = dated.map((column, i) => (i ? column : { ...column, kind: "name" as const }));
      unnamed = true;
    }
  }
  if (!columns) return null;
  // A word that is no month under a date's shape is no date: "test 1 2026" is a heading nobody knows.
  const spanish = columns.some(({ head }) => SPANISH_HEAD.test(head));
  const days = new Map(
    columns
      .filter(({ kind }) => kind === "date")
      .map((column) => [
        column,
        labDay(
          column.head
            .replace(/^(\d+) (\d+) (\d+)$/, "$1/$2/$3")
            .replace(/^(\d+) ([a-z]+) (\d{2})$/, "$1-$2-$3"),
          spanish,
        ),
      ]),
  );
  return { columns, spanish, days, ...(unnamed && { unnamed }) };
};

/** What stands where a test's name would but is none: the patient's block, the lab's, a footer, a comment. */
const NOT_A_TEST =
  /^(?:page|pagina|pag) \d|\b(?:patient|paciente|dob|date of birth|fecha de nacimiento|born|address|direccion|domicilio|phone|telefono|tel|fax|physician|doctor|dr|dra|medico|provider|ordering|ordered by|solicitante|collected|received|reported|printed|impreso|specimen|accession|director|clia|mrn|account|report status|laboratory|laboratorio|comments?|notes?|notas?|comentarios?|observaciones|interpretation|disclaimer|signature|firma|end of report|fin del informe|continued|continua|www|http|https)\b/;
/**
 * What a body or a device on it measures, with no sample taken: a vital sign, a scale's or a watch's number.
 * These stand on visit summaries, scale exports and pressure logs in a lab value's shape (a name, a number,
 * often a range), so only their names tell them apart. They belong to a Vitals entry, never to a lab report.
 * The whole name must be one: "Iron saturation", "Smooth muscle antibody" and "Bone-specific alkaline
 * phosphatase" are tests. "Oxygen saturation" is left to read, for a blood gas prints it too; a finger's
 * reading is told only where the page calls it SpO2 or pulse oximetry. A watch's own numbers (HRV, VO2 max)
 * are a body's too.
 */
const BODY_MEASURE =
  /\bspo2\b|^(?:(?:avg|average|mean|min|max|minimum|maximum|lowest|highest|daily|nightly|overnight|resting|sleeping|promedio|media) )?(?:(?:hrv|heart rate variability|variabilidad de la frecuencia cardiaca|vo2 ?max|blood oxygen|oxigeno en sangre|blood pressure|bp|systolic|diastolic|sistolica|diastolica|presion(?: arterial)?|tension(?: arterial)?|pulse|pulso|heart rate|resting heart rate|frecuencia cardiaca|ritmo cardiaco|respiratory rate|respiration|respirations|breathing rate|frecuencia respiratoria|temperature|temp|temperatura|weight|body weight|peso|height|estatura|talla|altura|bmi|body mass index|imc|indice de masa corporal|body fat|grasa corporal|visceral fat|grasa visceral|body water|agua corporal|muscle mass|masa muscular|bone mass|masa osea|lean mass|waist|cintura|spo2|sp o2|pulse ox|pulse oximetry|oximetria de pulso|steps|pasos|sleep|sueno|calories|calorias|distance|distancia|pain|pain score|dolor)(?: (?:rate|score|level|reading|percentage|percent|pct|systolic|diastolic|sys|dia|avg|average|min|max))?)$/;

/**
 * Words that head a test's earlier values, whole: a heading over a history's lines, never a test's name and
 * never a label of this result.
 */
const HISTORY_HEADING =
  /^(?:trends?|history|historial|historia|tendencias?|over time|(?:results?|values?|test|lab) (?:history|trends?)|(?:previous|prior|past|earlier|older|historical|all) (?:results?|values?|tests?)|(?:resultados|valores|examenes|pruebas) (?:anteriores|previos|pasados|historicos)|(?:historial|historia|tendencia) de (?:resultados|valores))(?: (?:for|of|de) (?:this|the|esta|este|la|el) (?:test|result|prueba|examen|analisis))?$/;

/** A word that names earlier values, one of two that say the same in two languages: "Previous / Anteriores". */
const HISTORY_PART =
  /^(?:previous|prior|past|earlier|older|history|historical|trend|anterior|anteriores|previos|pasados|historial|historico|tendencia)$/;
/** Whether a line heads a test's earlier values: the words whole, or said twice with a mark between. */
const isHistoryHeading = (text: string) => {
  if (HISTORY_HEADING.test(foldHead(text))) return true;
  const parts = text.split(/\s*[/|·–—-]\s*/).map(foldHead);
  return (
    parts.length > 1 &&
    parts.every((part) => !!part && (HISTORY_HEADING.test(part) || HISTORY_PART.test(part)))
  );
};

/** A name this long in words is a sentence. */
const SENTENCE = 9;

const isTest = (name: string) => {
  const said = foldHead(name);
  return (
    !!said &&
    /^[\p{L}\p{N}(]/u.test(name.trim()) &&
    // A unit is no name: "mL/min/1.73m2".
    !PER_VOLUME.test(name.trim().split(/\s+/)[0]!) &&
    !NOT_A_TEST.test(said) &&
    !BODY_MEASURE.test(said) &&
    !isHistoryHeading(name) &&
    !HISTORY_PART.test(said) &&
    // A date is never a test's name.
    !new RegExp(`^${DATE}`).test(foldLine(name)) &&
    said.split(" ").length < SENTENCE &&
    !/\p{L}:\s+\S/u.test(name)
  );
};

/** An earlier result as a page sets one apart: a value with at most its unit and its flag's mark, or nothing. */
const isEarlier = (text: string) => {
  const said = text.trim().replace(/\s+/g, " ");
  if (!said || EMPTY.test(said) || isWhole(RESULT_WORDS, said) || isWhole(QUALITATIVE, said)) return true;
  const number = numberAt(said);
  return (
    !!number &&
    !number.whole &&
    number.rest
      .split(" ")
      .filter(Boolean)
      .every(
        (word) =>
          MARK.test(word) || UNIT_ALONE.test(word) || /^(?:mg|g|u|iu|fl|pg|ng|meq|mmol|sec)$/i.test(word),
      )
  );
};

type TableRead = {
  values: Values;
  unsure: boolean;
  day?: string | null;
  /** The row itself shows a lab value: a unit of a lab's shape, a range or a flag. */
  shown?: boolean;
  /** Cells the table itself sets apart from this value: an earlier result's. */
  apart?: readonly string[];
  /** Values in doubt by name: a name the reader gave in pieces. */
  fields?: readonly LabKey[];
  /** A joined name as its pieces were printed, so that nothing of them counts as unread. */
  pieces?: string;
};

/** A test's name in one word, as a reader may split it ("Hemo globin"): only these are joined again. */
const KNOWN_TEST =
  /^(?:hemoglobin|hematocrit|platelets?|neutrophils|lymphocytes|monocytes|eosinophils|basophils|sodium|potassium|chloride|bicarbonate|creatinine|glucose|calcium|magnesium|phosphorus|phosphate|albumin|globulin|bilirubin|cholesterol|triglycerides|ferritin|transferrin|fibrinogen|troponin|thyroxine|testosterone|cortisol|hemoglobina|hematocrito|plaquetas|neutrofilos|linfocitos|monocitos|eosinofilos|basofilos|sodio|potasio|cloro|creatinina|glucosa|calcio|magnesio|fosforo|albumina|globulina|bilirrubina|colesterol|trigliceridos|ferritina)$/;

/**
 * A lab test that has no unit by its nature, by its name: a ratio, an index, pH. Its name shows a lab's table
 * where no unit can.
 */
const KNOWN_NAMES = KNOWN_TEST.source.slice("^(?:".length, -")$".length).split("|");
/** One letter off: a letter changed, lost or added. */
const oneOff = (a: string, b: string) => {
  if (a === b || Math.abs(a.length - b.length) > 1) return false;
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  let i = 0;
  while (i < short.length && short[i] === long[i]) i++;
  return short.length === long.length
    ? short.slice(i + 1) === long.slice(i + 1)
    : short.slice(i) === long.slice(i + 1);
};
/** A one-word name one letter off a known test's and no known test itself ("Potasium"): a letter read wrong. */
const nearKnown = (name: string) => {
  const word = foldHead(name);
  return (
    /^[a-z]{5,}$/.test(word) && !KNOWN_TEST.test(word) && KNOWN_NAMES.some((known) => oneOff(word, known))
  );
};

const UNITLESS_TEST =
  /\b(?:inr|international normalized ratio|ph|specific gravity|gravedad especifica|densidad|ratio|index|indice|razon|relacion|cociente)\b/;
const isUnitless = (name: string | undefined) => !!name && UNITLESS_TEST.test(foldHead(name));

/** A unit a lab's value has by its shape, each word of it; a pressure's too on a gas. */
const isShapedUnit = (unit: string, gas = false) =>
  unit.split(/\s+/).every((word) => UNIT_ALONE.test(word) || (gas && /^mmhg$/i.test(word)));

/**
 * A table's row read by its columns: one value, or one for each date column that holds one; none for a row that
 * holds no value (a panel's heading, a comment, the page's foot). A cell under a heading nobody knows, or under
 * "Previous result", is read into nothing.
 */
function tableRow(row: PageRow, { columns, spanish, days, unnamed }: Table): TableRead[] {
  const cells = new Map<PageColumn<Column>, string[]>();
  const apart: string[] = [];
  let unsure = !!row.unsure || !!unnamed;
  // A range by its shape under a heading nobody knows: the page prints one, and the row goes without it.
  let lost = false;
  row.cells.forEach((cell, i) => {
    const at = columnAt(columns, row.places[i]!);
    if (!at?.column.kind && RANGE_ALONE.test(fold(cell.text))) lost = true;
    // An earlier result's cell is set apart by its heading; one under a heading nobody knows is left unread.
    // Where it was run is a short code; words there are left unread.
    if (
      (at?.column.kind === "previous" && isEarlier(cell.text)) ||
      (at?.column.kind === "apart" && /^\S{1,8}$/.test(cell.text.trim()))
    )
      apart.push(cell.text.trim());
    if (!at?.column.kind || at.column.kind === "previous" || at.column.kind === "apart") return;
    cells.set(at.column, [...(cells.get(at.column) ?? []), cell.text.trim()]);
    // A long name runs on under the next heading; any other cell under two may be either's.
    if (at.across && at.column.kind !== "name") unsure = true;
  });
  const said = (kind: Column) =>
    [...cells]
      .flatMap(([column, texts]) => (column.kind === kind ? texts : []))
      .join(" ")
      .trim();
  // A name the reader gave in pieces: joined when that is a test's own name, else as read and for a look.
  const pieces = [...cells].flatMap(([column, texts]) => (column.kind === "name" ? texts : []));
  const joined = pieces.length > 1 && KNOWN_TEST.test(foldHead(pieces.join(""))) ? pieces.join("") : null;
  const split = pieces.length > 1 && !joined;
  const name = joined ?? said("name");
  const range = rangeOf(said("range"));
  const flagged = said("flag");
  const dated = [...days].flatMap(([column, day]) => {
    const printed = (cells.get(column) ?? []).join(" ").trim();
    return printed && !EMPTY.test(printed) ? [{ printed, day }] : [];
  });
  // A Result column beside the dates' is this report's value, on the page's day.
  const current = said("result") && !EMPTY.test(said("result")) ? [{ printed: said("result") }] : [];
  const printed: { printed: string; day?: string | null }[] = [...current, ...dated];
  return printed.flatMap((one) => {
    // A test with no result yet is no value.
    if (NO_RESULT.test(one.printed)) return [];
    if (
      name
        ? !isTest(name)
        : !new RegExp(`^${COMPARED}\\b`).test(one.printed) || NOT_A_TEST.test(foldHead(row.text))
    )
      return [];
    const result = resultOf(one.printed, spanish);
    // A flag's column beside several dates is none of theirs for certain: only a mark in the cell is taken.
    const flag = flagged && dated.length < 2 ? labFlagOf(flagged, spanish, true) : (result.flag ?? "none");
    const unit = said("unit") && !EMPTY.test(said("unit")) ? said("unit") : (result.unit ?? range.unit);
    const gas = isGas(name);
    // Under a date, a medicine's amount or a body's measure is no lab value: a log of doses, a watch's export.
    if (days.size && unit && unit.split(/\s+/).every((word) => notLabWord(word, gas))) return [];
    const ranged = range.low !== undefined || !!range.rangeText;
    const shown =
      ranged ||
      (!!flag && flag !== "none") ||
      (!!unit && isShapedUnit(unit, gas)) ||
      isUnitless(name) ||
      isWhole(RESULT_WORDS, result.result) ||
      isWhole(QUALITATIVE, result.result);
    const values: Values = {
      ...(name && { name }),
      result: result.result,
      ...(unit && { unit }),
      ...(range.low !== undefined && { low: range.low, high: range.high }),
      ...(range.rangeText && { rangeText: range.rangeText }),
      ...(flag && flag !== "none" && { flag }),
    };
    const long =
      name.length > LAB_VALUE_LIMITS.name ||
      result.result.length > LAB_VALUE_LIMITS.text ||
      (unit?.length ?? 0) > LAB_VALUE_LIMITS.unit ||
      (range.rangeText?.length ?? 0) > LAB_VALUE_LIMITS.rangeText;
    // A date column whose day can't be told gives its value no day: for a look.
    const undated = one.day === null;
    return [
      {
        values,
        // A row that shows nothing of a lab's (no unit of its shape, no range, no flag) may be anything's.
        unsure:
          unsure ||
          !name ||
          !flag ||
          !!result.over ||
          !!result.mended ||
          long ||
          undated ||
          (!shown && !days.size),
        ...(one.day !== undefined && { day: one.day }),
        shown,
        apart,
        fields: [...(split ? ["name" as const] : []), ...(lost && !ranged ? ["rangeText" as const] : [])],
        ...(joined && { pieces: pieces.join(" ") }),
      },
    ];
  });
}

// ---------------------------------------------------------------------------
// Without a header: a line by its own shape, and a portal's stacked blocks
// ---------------------------------------------------------------------------

/** What a row found outside a table is: `proof` when the line itself shows it is a lab value (a range, a flag, a label). */
type Loose = {
  values: Values;
  unsure: boolean;
  proof: boolean;
  /** A block whose range or label stands on its own line: a lab value even alone on its page. */
  strong?: boolean;
  /** Its unit is a lab's by its shape ("mg/dL", "%"): two such rows show a report, as rows with ranges do. */
  half?: boolean;
  source: string;
  rows: number;
  /** The day its own line prints (a history's line), null for one whose order can't be told; else the page's. */
  day?: string | null;
  /** Lines the page itself sets apart from the value: another field of its card, an earlier result. */
  apart?: readonly string[];
  /** Values in doubt by name. */
  fields?: readonly LabKey[];
  /** The page's row a history's line starts at. */
  startsAt?: number;
};

/** A value in words, as reports print one. */
const RESULT_WORDS =
  /^(?:not detected|none detected|non[- ]?reactive|no detectado|no reactivo|negative|positive|detected|reactive|normal|abnormal|trace|absent|present|clear|yellow|indeterminate|equivocal|negativo|positivo|detectado|reactivo|ausente|presente)(?![\p{L}\p{N}])/iu;

/** A unit that is a medicine's or a count's, never a lab's when it stands alone. */
const NOT_A_LAB_UNIT =
  /^(?:mg|mcg|ug|g|ml|l|iu|units?|tablets?|tabs?|capsules?|caps?|puffs?|drops?|doses?|times?|x|days?|weeks?|months?|years?|hours?|hrs?|h|min|mins|minutes?|horas?|bpm|lpm|lbs?|kg|oz|steps|pasos|kcal|cal|km|mi|mph|ft|in|cm|°[fc]|mmhg|breaths|floors|am|pm|st|ave|rd|suite|of)$/i;
/**
 * A gas's pressure in blood, by the test's name ("pCO2", "PaO2, arterial", "Partial pressure of oxygen"): a lab
 * test whose unit is a pressure's, which must not lose it its row.
 */
const GAS_PRESSURE =
  /\b(?:p[av]?c?o2|p50)\b|\b(?:partial pressure|presion parcial)\b|\b(?:oxygen|carbon dioxide|o2|co2) tension\b/;
const isGas = (name: string | undefined) => !!name && GAS_PRESSURE.test(foldHead(name));
/** Whether a unit's word is a medicine's or a body's; a pressure's is a lab's own on a gas's row (`gas`). */
const notLabWord = (word: string, gas = false) => NOT_A_LAB_UNIT.test(word) && !(gas && /^mmhg$/i.test(word));
const isLabUnit = (unit: string, gas = false) =>
  unit.split(" ").length <= 2 &&
  !/\d{2}[-/.]\d|^(?:on|at|from|el|de)\b/i.test(unit) &&
  !unit.split(" ").some((word) => notLabWord(word, gas)) &&
  unit.length <= 20;

const RANGE_IN_LINE = new RegExp(
  String.raw`[([]?\s*(?:(${NUMBER})\s*(?:-|–|—|to)\s*(${NUMBER})|((?:[<>≤≥]\s?=?|less than|greater than|up to|under|over)\s?${NUMBER}))\s*[)\]]?`,
  "i",
);

/**
 * What stands after a test's name on its line: the value, then in any order a flag's mark, the unit and the
 * range. Null when it starts with no value. `over`: words are left that are none of them.
 */
function tailOf(
  text: string,
  spanish: boolean,
  gas = false,
): (Values & { over: boolean; proof: boolean; mended: boolean }) | null {
  const said = text.trim().replace(/\s+/g, " ");
  const grade = QUALITATIVE.exec(said);
  const number = grade ? null : numberAt(said);
  const words = grade ?? (number ? null : RESULT_WORDS.exec(said));
  const value = number?.value ?? words?.[0];
  // A number that starts with a nought and has no point is a code, not a value: a postcode, a phone's end.
  if (!value || /^0\d/.test(value)) return null;
  let rest = number ? number.rest : said.slice(value.length).trim();
  const values: Values = { result: value };
  // The range first: what stands before it is the flag and the unit, what stands after it a unit or a flag.
  const ranged = RANGE_IN_LINE.exec(rest);
  const range = ranged && ![ranged[1], ranged[2]].some((end) => /^0\d/.test(end ?? "")) ? ranged : null;
  let after = "";
  if (range) {
    if (range[1] !== undefined) Object.assign(values, { low: range[1], high: range[2] });
    else values.rangeText = range[3]!.trim();
    after = rest.slice(range.index + range[0].length).trim();
    rest = rest.slice(0, range.index).trim();
  } else if (words) {
    // Words after a value in words are its range ("Negative Negative").
    const normal = RESULT_WORDS.exec(rest);
    if (normal && normal[0].length === rest.length) {
      values.rangeText = rest;
      rest = "";
    }
  }
  const unit: string[] = [];
  let flagged = false;
  for (const word of [...rest.split(" "), ...after.split(" ")].filter(Boolean)) {
    // A flag's mark, or its word in brackets in any case: "(high)".
    const marked =
      MARK.test(word) ||
      FLAG_WORD.test(word) ||
      (/^\(.+\)$/.test(word) && labFlagOf(word, spanish) !== undefined);
    const flag = !values.flag && !flagged && marked ? labFlagOf(word, spanish) : undefined;
    if (flag) {
      flagged = true;
      if (flag !== "none") values.flag = flag;
    } else unit.push(word);
  }
  const printed = unit.join(" ");
  const over =
    !!number?.whole ||
    (!!printed && (!isLabUnit(printed, gas) || unit.some((word) => new RegExp(`^${NUMBER}$`).test(word))));
  if (printed && !over) values.unit = printed;
  const proof = !!range || flagged || !!values.rangeText;
  // A unit a medicine has is no lab's, and words nothing takes with nothing that shows a lab value: the line
  // is something else.
  if (printed && unit.every((word) => notLabWord(word, gas))) return null;
  if (over && (!proof || unit.some((word) => notLabWord(word, gas)))) return null;
  return { ...values, over, proof, mended: !!number?.mended };
}

/** A test's name as it ends before its value: no colon, no dots leading across to it. */
const nameEnd = (name: string) => name.replace(/[\s:.·…_-]+$/u, "").trim();

const NO_LABELS: ReadonlySet<string> = new Set();
/** The most words a test's name has on a line with no header to say where it ends. */
const NAME_WORDS = 6;

/** A line that holds a test and its value with no header over it, by its shape; null for any other line. */
function shapeRow(row: PageRow, spanish: boolean, labels: ReadonlySet<string> = NO_LABELS): Loose | null {
  /** Dots leading across from a name to its value part them, and are nobody's. */
  const undotted = (text: string) => text.replace(/(?:\s*[.·…_]){3,}\s*/g, " ").trim();
  const cells = row.cells.map((cell) => undotted(cell.text)).filter(Boolean);
  const read = (name: string, rest: string) => {
    // A label of a stacked block, a question, a phone number or a sentence is no name.
    const label =
      VALUE_LABEL.test(fold(name)) ||
      RANGE_LABEL.test(fold(name)) ||
      /[?!@]|\d{3}[-. ]\d{4}|\(\d+\)|\d{5}/.test(name) ||
      !isName(name) ||
      kindOf(foldHead(name), labels) !== undefined ||
      name.split(" ").length > NAME_WORDS;
    const tail = isTest(name) && !label && /\p{L}{2}/u.test(name) ? tailOf(rest, spanish, isGas(name)) : null;
    return tail && { name, tail };
  };
  // A page's foot and a line with a date in it are no test's.
  if (/^(?:page|pagina|pag) \d/.test(foldHead(row.text)) || HAS_DATE.test(foldLine(row.text))) return null;
  // The range before the value, in a table with no header: the name, the range, then the value and its unit.
  const first = RANGE_FIRST.exec(undotted(row.text).replace(/\s+/g, " "));
  const bounds = first && !NUMBERED_NAME.test(first[1]!) ? boundsOf(first[2]!) : null;
  const ahead = bounds ? read(nameEnd(first![1]!), first![3]!) : null;
  // The cells say where the name ends; one cell is cut at the first word that is a value.
  let found =
    ahead && ahead.tail.low === undefined && !ahead.tail.rangeText && !ahead.tail.over
      ? { name: ahead.name, tail: { ...ahead.tail, ...bounds, proof: true } }
      : cells.length > 1
        ? read(nameEnd(cells[0]!), cells.slice(1).join(" "))
        : null;
  if (!found) {
    const words = undotted(row.text).split(/\s+/);
    // A number that is a word of its own, or with its unit or mark against it: "25-OH" and "B12" are the name's.
    // A clean value first; a number that runs on into letters ("15-20") only when the line has no other.
    const clean = (at: number) => {
      const rest = words.slice(at).join(" ");
      const number = numberAt(rest);
      return (number && !number.whole) || RESULT_WORDS.test(rest) || QUALITATIVE.test(rest);
    };
    const places = words.map((_, at) => at).slice(1);
    const cut = places.find(clean) ?? places.find((at) => numberAt(words.slice(at).join(" "))?.whole);
    if (cut !== undefined) found = read(nameEnd(words.slice(0, cut).join(" ")), words.slice(cut).join(" "));
  }
  if (!found) return null;
  const { over, proof, mended, ...values } = found.tail;
  const shaped =
    !!values.unit &&
    values.unit
      .split(" ")
      .every((word) => UNIT_ALONE.test(word) || (isGas(found.name) && /^mmhg$/i.test(word)));
  const half = !!values.unit && PER_VOLUME.test(values.unit);
  // With no range or flag to show a lab value, words after the number must be a lab's unit by their shape.
  if (!proof && values.unit && !shaped) return null;
  // A pasted line with an empty cell in it comes from a table whose header nobody read: which column the
  // value stands in is unknown (it may be an earlier result's).
  const skipped = row.places.some(
    (place, i) =>
      i > 0 &&
      place.right - place.left < 1 &&
      Number.isInteger(place.left) &&
      Number.isInteger(row.places[i - 1]!.left) &&
      place.left - row.places[i - 1]!.left >= 2,
  );
  return {
    values: { name: found.name, ...values },
    unsure: over || mended || !!row.unsure || skipped,
    proof: proof && !over,
    half,
    source: row.text,
    rows: 1,
  };
}

const VALUE_LABEL =
  /^(?:(?:your|su|tu) (?:value|result|valor|resultado)|value|result|results|valor|resultado|resultados)\b\s*:?\s*/i;
/** Words that name a range, whatever stands around them: "Normal range", "Expected:", "Intervalo normal:". */
const RANGE_LABEL =
  /^(?:[\p{L}.']+ ){0,2}(?:range|ranges|interval|intervalo|rango|rangos|referencia|reference|ref|expected|esperado|esperados|normal|normales|standard|limits|limites|healthy|optimal|deseable|optimo)\b(?: [\p{L}.']+){0,3}\s*:?\s*/iu;
/** Words that compare, which a range's label may end in and the range must keep: "Normal is less than 1.0". */
const COMPARES =
  /\b(less than|greater than|more than|up to|under|over|below|above|at least|at most|menor (?:de|que|a)|mayor (?:de|que|a)|menos de|mas de|hasta)\s*:?\s*$/i;
/** What a range's label names on its line: the range, with the words that compare when the label ran over them. */
const afterRangeLabel = (line: string) => {
  const label = RANGE_LABEL.exec(line)?.[0] ?? "";
  const compares = COMPARES.exec(label)?.[1];
  return `${compares ? `${compares} ` : ""}${line.slice(label.length)}`.trim();
};
const FLAG_LABEL =
  /^(?:flag|status|indicator|interpretation|bandera|estado|indicador|interpretacion)\b\s*:?\s*/i;
/** What stands where a value would and is none: the test isn't done yet, or was never run. */
const NO_RESULT =
  /^(?:(?:result|resultado|results|status|estado)\s*:?\s*)?(?:pending|in process|in progress|cancell?ed|not performed|test not performed|tnp|see (?:below|note|comment|comments)|pendiente|en proceso|cancelado|no realizado)\b/i;
/** A value that is no number, as a report prints one: a word, a grade, a titer. */
const QUALITATIVE =
  /^(?:[1-4]\+|\d+:\d+|[<>]\s?\d+:\d+|no growth(?: to date| at \d+ (?:hours|days))?|sin crecimiento)(?![\p{L}\p{N}])/iu;
const fold = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").trim();
/** A unit as it stands alone on a line under its value: by its shape, so that no test's name is taken for one. */
const UNIT_ALONE =
  /^(?:%|[\p{L}µ%\d^.]*[/^][\p{L}µ%\d^./]*|(?:x ?)?10(?:\^|e|\*)\d\S*|m?iu|fl|pg|ng|meq|mmol|sec|seconds|segundos|ratio|index|cells|thou|million)$/iu;
/** A range on a line of its own: two numbers, or a number after "<" or ">", then at most its unit. */
const RANGE_ALONE = new RegExp(
  String.raw`^[([]?\s*(?:${NUMBER}\s*(?:-|–|—|to|a|hasta)\s*${NUMBER}|(?:[<>≤≥]\s?=?|less than|greater than|up to|under|over|menor (?:de|que|a)|mayor (?:de|que|a))\s?${NUMBER})(?:\s+\S+){0,2}\s*[)\]]?$`,
  "i",
);
/** Words and a colon before what they name. */
const UNKNOWN_LABEL = /^[\p{L}][\p{L}.' ]{1,38}:\s*/u;
/** A date somewhere on a line: in digits only with one mark between all three, so that "12.0-15.5" is none. */
const TWO_NUMBERS = new RegExp(`^[([]?\\s*${NUMBER}\\s*(?:-|–|—|to|a|hasta)\\s*${NUMBER}`, "i");
const HAS_DATE = new RegExp(
  String.raw`(?:^|[^\p{L}\p{N}.,])(?:\d{4}([-/.])\d{1,2}\1\d{1,2}|\d{1,2}([-/.])\d{1,2}\2(?:\d{4}|\d{2})|${DAY_MONTH}|${MONTH_DAY}|${DAY_MONTH_SHORT}|${DAY_MONTH_SPACED})(?![\d/.-]*\d)`,
  "u",
);
/** The most lines a stacked test has under its name, and how far under it its value may stand. */
const BLOCK_LINES = 8;
const VALUE_WITHIN = 3;

/** What names an earlier result beside this one: never this result. */
const PREVIOUS =
  /^(?:previous|prior|last|earlier|before|anterior|previo|previa|ultimo|ultima)(?: (?:result|results|value|test|resultado|valor))?$/;
/** A word that names the newest value: a label of the value, as "Result" is. */
const NEWEST =
  /^(?:latest|current|newest|most recent|this result|actual|reciente|mas reciente)(?: (?:result|value|resultado|valor))?$/;
/** A field's label and what it names on its line: a word or three, then a colon ("Latest: 5.4 mmol/L"). */
const fieldOf = (text: string) => {
  const field = /^([\p{L}][\p{L}'’.]*(?: [\p{L}'’.]+){0,2})\s*:\s*(.*)$/u.exec(text.trim());
  return field && { label: foldHead(field[1]!), rest: field[2]!.trim() };
};
/** A label alone on its line, over what it names: only one that names a value, the newest or an earlier one. */
const aloneOf = (text: string) => {
  const label = foldHead(text);
  const kind = kindOf(label, NO_LABELS);
  return kind === "result" || kind === "previous" ? { label, rest: "" } : null;
};
type FieldKind = Column | "previous" | "other";
/**
 * What a label names, by the words a table's header would use for the same column; `other` for a label the page
 * itself shows to be one, by repeating it (`labels`).
 */
const kindOf = (label: string, labels: ReadonlySet<string>): FieldKind | undefined =>
  PREVIOUS.test(label)
    ? "previous"
    : NEWEST.test(label)
      ? "result"
      : (HEADS.find(([, pattern]) => pattern.test(label))?.[0] ?? (labels.has(label) ? "other" : undefined));

/** The labels a page repeats: the same words before a colon twice, or alone on a line three times. */
function labelsOf(rows: readonly PageRow[]): ReadonlySet<string> {
  const [before, alone] = [new Map<string, number>(), new Map<string, number>()];
  for (const row of rows) {
    const field = fieldOf(row.text);
    if (field) before.set(field.label, (before.get(field.label) ?? 0) + 1);
    else if (
      /^[\p{L}][\p{L}' ]*$/u.test(row.text.trim()) &&
      row.text.trim().split(/\s+/).length <= 3 &&
      // A flag's word, a result's or a unit under each test is no label, however often it stands.
      labFlagOf(row.text) === undefined &&
      labFlagOf(row.text, true) === undefined &&
      !RESULT_WORDS.test(row.text.trim()) &&
      !UNIT_ALONE.test(row.text.trim())
    )
      alone.set(foldHead(row.text), (alone.get(foldHead(row.text)) ?? 0) + 1);
  }
  return new Set([
    ...[...before].filter(([, count]) => count >= 2).map(([label]) => label),
    ...[...alone].filter(([, count]) => count >= 3).map(([label]) => label),
  ]);
}

/** What is no test's name: a date's words, a sentence's, a street's number first. */
const NOT_A_NAME = new RegExp(
  String.raw`^(?:\d{1,2} )?(?:de )?(?:${MONTH_NAME})\.?$|^\d[\d.,]* |\b(?:the|is|are|was|were|your|you|please|if|this|that|has|have|will|es|son|su|sus|usted|favor|este|esta|si)\b`,
);
const isName = (text: string) =>
  !NOT_A_NAME.test(
    fold(text)
      .toLowerCase()
      .replace(/[.,;]+(?= |$)/g, ""),
  );

/** A unit a lab's value has by its shape, an amount in a volume: "mg/dL", "10^3/uL". Two such rows show a report. */
const PER_VOLUME = /^[\p{L}µ%\d^.]+\/(?:[dmµu]?l|mcl|mm3|hpf|lpf|campo|g|min\/1\.73 ?m2)$/iu;

/** A line that can be a test's name over its value: words, and none of what stands under a name. */
const isBlockName = (text: string, spanish: boolean) => {
  const said = fold(text);
  return (
    isTest(text) &&
    isName(text) &&
    /\p{L}{2}/u.test(text) &&
    // A label's word first or last is a label with something in it, not a name.
    ![foldHead(text).split(" ")[0]!, foldHead(text).split(" ").at(-1)!].some((word) =>
      STRAY_LABEL.test(word),
    ) &&
    said.split(/\s+/).length <= NAME_WORDS + 2 &&
    !/(?:^|\s)\d[\d.,]*(?:\s|$)/.test(text) &&
    !VALUE_LABEL.test(said) &&
    !RANGE_LABEL.test(said) &&
    !FLAG_LABEL.test(said) &&
    !NO_RESULT.test(said) &&
    !RESULT_WORDS.test(said) &&
    !QUALITATIVE.test(said) &&
    !UNIT_ALONE.test(said) &&
    !HAS_DATE.test(foldLine(text)) &&
    labFlagOf(text, spanish) === undefined
  );
};

/**
 * A test that stands over several lines, from the row that starts it: its name, or its name and value on one
 * line (`head`). Under the name the value, within a few lines; then whatever is near attaches by its own shape,
 * under a label or under none: the unit, the range, a flag's word, and a date or a bar's leftover numbers, which
 * are nobody's. Null when no value stands under the name, or the test has none yet.
 */
function blockRow(
  rows: readonly PageRow[],
  at: number,
  spanish: boolean,
  head: Loose | null,
  labels: ReadonlySet<string> = NO_LABELS,
): Loose | null {
  let first = rows[at]!.text.trim();
  if (!head) {
    // "Component: Sodium" names the test; any other label, and a line the page repeats as one, is no name.
    const field = fieldOf(first) ?? aloneOf(first);
    const kind = field ? kindOf(field.label, labels) : undefined;
    if (kind === "name" && field!.rest) first = field!.rest;
    else if (kind || labels.has(foldHead(first))) return null;
    if (!isBlockName(first, spanish)) return null;
  }
  const values: Values = head ? { ...head.values } : { name: nameEnd(first) };
  let result: ResultRead | null = head ? { result: head.values.result! } : null;
  let [labelled, flagged, used, over, doubt] = [false, !!head?.values.flag, 0, false, false];
  const apart: string[] = [];
  let ranged = values.low !== undefined || !!values.rangeText;
  const gas = isGas(values.name);
  const takeRange = (text: string) => {
    const range = rangeOf(text);
    if (range.low === undefined && !range.rangeText) return;
    ranged = true;
    Object.assign(values, range.low !== undefined ? { low: range.low, high: range.high } : {}, {
      ...(range.rangeText && { rangeText: range.rangeText }),
      ...(range.unit && !values.unit && { unit: range.unit }),
    });
  };
  const takeValue = (text: string, named: boolean): boolean => {
    const said = text.trim().replace(named ? /^(?:is|was|es|fue|=)\s+/i : /^$/, "");
    if (NO_RESULT.test(said)) return false;
    const words = QUALITATIVE.exec(said) ?? RESULT_WORDS.exec(said);
    const number = !QUALITATIVE.test(said) && new RegExp(`^${COMPARED}(?![\\d/:])`).test(said);
    if (!number && !words && !named) return false;
    let read: ResultRead = number || !words ? resultOf(said, spanish) : { result: words[0] };
    if (!number && words && words[0].length < said.length) {
      const rest = said.slice(words[0].length).trim();
      const flag = labFlagOf(rest, spanish);
      if (flag === undefined) return false;
      if (flag !== "none") read.flag = flag;
    }
    // A chip beside the value in large type is on its line: the flag, not the unit.
    const chip = read.unit === undefined ? undefined : labFlagOf(read.unit, spanish);
    if (chip !== undefined) read = { result: read.result, ...(chip !== "none" && { flag: chip }) };
    // With no word over it to name it, a value is a number or a result's word with at most its unit.
    if (!named && (read.over || (read.unit !== undefined && !isLabUnit(read.unit, gas)))) return false;
    if (read.over || read.mended || (named && !number && !words)) over = true;
    if (read.flag) flagged = true;
    result = read;
    return true;
  };
  /** Whether the row under row `k` starts with a value and is no range: then a range at `k` stands over it. */
  const valueUnder = (k: number) => {
    const next = rows[k + 1] && fold(rows[k + 1]!.text);
    return (
      !!next &&
      !RANGE_ALONE.test(next) &&
      (!!numberAt(next) || RESULT_WORDS.test(next) || QUALITATIVE.test(next))
    );
  };
  for (let k = at + 1; k < rows.length && k <= at + BLOCK_LINES; k++) {
    const line = fold(rows[k]!.text);
    /** What a label names: the rest of its line, or the line under it. */
    const named = (label: RegExp) => {
      const rest = label === RANGE_LABEL ? afterRangeLabel(line) : line.replace(label, "").trim();
      if (rest) return rest;
      k++;
      return rows[k] ? fold(rows[k]!.text) : "";
    };
    const flag = labFlagOf(line, spanish);
    // The test's earlier values start here: none of them is this value.
    if (isHistoryHeading(line)) break;
    if (!result && k > at + VALUE_WITHIN && !labelled) break;
    if (NO_RESULT.test(line) && !result) return null;
    const field = fieldOf(line) ?? aloneOf(line);
    const known = VALUE_LABEL.test(line) || RANGE_LABEL.test(line) || FLAG_LABEL.test(line);
    const repeated = field ? kindOf(field.label, labels) : labels.has(foldHead(line)) ? "other" : undefined;
    // Words the rules know come before a label only the page's repeating shows.
    const kind = repeated === "other" && known ? undefined : repeated;
    /** What a field names: the rest of its line, or the line under it. */
    const under = () => {
      if (field?.rest) return field.rest;
      k++;
      return rows[k] ? fold(rows[k]!.text) : "";
    };
    if (kind === "name") break;
    if (kind === "previous") {
      // An earlier result beside this one: never this one's value.
      const from = k;
      if (isEarlier(under())) apart.push(...rows.slice(from, k + 1).map((one) => one.text));
      continue;
    } else if (kind === "result" && !result) {
      labelled = true;
      if (!takeValue(under(), true)) return null;
    } else if (kind === "unit") {
      const said = under();
      if (said && !values.unit) values.unit = said;
    } else if (kind === "other" && !result) {
      // A label the page repeats, over a value: the value, for a look.
      if (takeValue(under(), false)) doubt = true;
      else continue;
    } else if (kind === "other" && !RANGE_ALONE.test(field?.rest ?? "")) {
      // Some other field of the card: nobody's.
      apart.push(rows[k]!.text);
      continue;
    } else if (VALUE_LABEL.test(line) && !result) {
      labelled = true;
      const said = named(VALUE_LABEL);
      if (!said || !takeValue(said, true)) return null;
    } else if (FLAG_LABEL.test(line) && !values.flag) {
      const said = labFlagOf(named(FLAG_LABEL), spanish);
      if (said !== undefined) flagged = true;
      if (said && said !== "none") values.flag = said;
    } else if (flag !== undefined && !values.flag) {
      flagged = true;
      if (flag !== "none") values.flag = flag;
    } else if (!ranged && RANGE_ALONE.test(line) && (result || (TWO_NUMBERS.test(line) && valueUnder(k)))) {
      // A range alone on its line, under its value or over it.
      takeRange(line);
    } else if (!ranged && RANGE_LABEL.test(line)) {
      labelled = true;
      takeRange(named(RANGE_LABEL));
    } else if (
      result &&
      !ranged &&
      UNKNOWN_LABEL.test(line) &&
      RANGE_ALONE.test(line.replace(UNKNOWN_LABEL, ""))
    ) {
      // Words nobody knows, then a range by its shape: the range, for the value is already read.
      labelled = true;
      takeRange(line.replace(UNKNOWN_LABEL, ""));
    } else if (result && !ranged && RESULT_WORDS.exec(line)?.[0].length === line.length) {
      // A result's word under the value is what is normal: "Negative".
      ranged = true;
      values.rangeText = rows[k]!.text.trim();
    } else if (!result && takeValue(line, false)) {
      // The value, read.
    } else if (!result && k === at + 1 && isWordValue(rows, k, spanish)) {
      // Words nobody knows where the value stands, and its range or flag under them: the value as printed.
      result = { result: rows[k]!.text.trim() };
      doubt = true;
    } else if (
      result &&
      !result.unit &&
      !values.unit &&
      (UNIT_ALONE.test(line) || (gas && /^mmhg$/i.test(line)))
    ) {
      values.unit = rows[k]!.text.trim();
    } else if (HAS_DATE.test(foldLine(rows[k]!.text)) && !isLooseLine(rows[k]!, spanish)) {
      // A date inside a block is nobody's.
      continue;
    } else if (
      result &&
      new RegExp(`^${NUMBER}$`).test(line) &&
      [result.result, values.low, values.high].includes(line)
    ) {
      // A bar's leftover number says again the value or an end of its range; any other number is nobody's,
      // and ends the block.
    } else break;
    used = k - at;
  }
  const read = result;
  if (!read) return null;
  const unit = read.unit ?? values.unit;
  // A body's measure or an activity's is no lab value: a vitals card, a fitness summary.
  if (unit && unit.split(" ").every((word) => notLabWord(word, gas))) return null;
  const flagOf = values.flag ?? read.flag;
  const proof = (ranged || flagged || labelled) && !over;
  return {
    values: { ...values, result: read.result, ...(unit && { unit }), ...(flagOf && { flag: flagOf }) },
    unsure: over || doubt || !!head?.unsure || rows.slice(at, at + used + 1).some((row) => row.unsure),
    proof,
    strong: proof && used > 0 && (ranged || labelled),
    half: !!unit && PER_VOLUME.test(unit),
    source: rows
      .slice(at, at + used + 1)
      .map((row) => row.text)
      .join("\n"),
    rows: used + 1,
    apart,
  };
}

/**
 * Whether the row under a name is its value in words the rules don't know ("Pale yellow", "15-20 per field"):
 * short, no label, and the row under it a range or a flag, which only a value has under it.
 */
function isWordValue(rows: readonly PageRow[], at: number, spanish: boolean) {
  const [line, next] = [fold(rows[at]!.text), rows[at + 1] && fold(rows[at + 1]!.text)];
  if (!next || line.length > 40 || line.split(/\s+/).length > 6 || /:/.test(line)) return false;
  if (HAS_DATE.test(foldLine(line)) || RANGE_LABEL.test(line) || VALUE_LABEL.test(line)) return false;
  return (
    RANGE_ALONE.test(next) ||
    (RANGE_LABEL.test(next) && next.replace(RANGE_LABEL, "").trim() !== "") ||
    labFlagOf(next, spanish) !== undefined ||
    RESULT_WORDS.exec(next)?.[0].length === next.length
  );
}

// ---------------------------------------------------------------------------
// Dates down the side, a test a column
// ---------------------------------------------------------------------------

type AcrossColumn = { place: PagePlace; kind: "day" | "test" | undefined; head: string };
/** A table with its dates down the first column and a test a column: what each column's values are. */
type Across = {
  columns: AcrossColumn[];
  tests: Map<AcrossColumn, { name: string; unit?: string; range?: ReturnType<typeof rangeOf> }>;
  /** Null where the date's heading is a word nobody knows: a date all in digits has no order. */
  spanish: boolean | null;
  /** The date's heading is a word nobody knows: a header only when the row under it is this table's. */
  unknown?: true;
  /** Rows read so far: a row of units or of ranges stands only between the header and the first. */
  read: number;
};

/** A column that holds no test: when in the day, who, where, what was noted. */
const NOT_A_COLUMN =
  /^(?:time|hour|hora|notes?|notas?|comments?|comentarios?|observaciones|location|lugar|provider|ordered by|status|estado|source|fuente|day|dia)$/;
/**
 * A column of a diary kept at home, by when in the day it was measured: a meter's readings, several a day, are
 * no lab report's, whatever the page calls them.
 */
const DIARY =
  /\b(?:before|after|pre|post|breakfast|lunch|dinner|supper|meal|meals|snack|bedtime|bed|waking|wake|morning|midday|noon|afternoon|evening|night|antes|despues|desayuno|almuerzo|comida|cena|merienda|dormir|acostarse|despertar|manana|mediodia|tarde|noche|ayunas)\b|^(?:am|pm|fasting|reading \d+|lectura \d+)$/;
/** A unit in brackets at a heading's end: "Sodium (mmol/L)". */
const HEAD_UNIT = /^(.*\S)\s*[([]\s*([^()[\]]+?)\s*[)\]]$/;

/**
 * A heading or a name with its unit in brackets after it, parted: `lab` for a unit a lab's value has by its
 * shape (a pressure's too on a gas), false for a medicine's or a body's ("units", "lb"). Null when the brackets
 * hold no unit: a flag's mark, or any other words.
 */
function partUnit(text: string, bare = false): { name: string; unit: string; lab: boolean } | null {
  // A column's heading may end in its unit with no bracket: only an amount in a volume, or a percent.
  const ends = bare ? /^(.*\p{L}.*\S)\s+(\S+)$/u.exec(text.trim()) : null;
  if (ends && !/[)\]]$/.test(ends[2]!) && (PER_VOLUME.test(ends[2]!) || ends[2] === "%"))
    return { name: ends[1]!, unit: ends[2]!, lab: true };
  // After a comma only a unit of a lab's shape: "Potassium, mmol/L", never "Glucose, urine".
  const comma = /^(.*\S),\s*(\S+)$/.exec(text.trim());
  if (comma && UNIT_ALONE.test(comma[2]!) && /\p{L}{2}/u.test(comma[1]!))
    return { name: comma[1]!, unit: comma[2]!, lab: true };
  const parted = HEAD_UNIT.exec(text.trim());
  if (!parted || MARK.test(`(${parted[2]!})`)) return null;
  const [name, unit] = [parted[1]!, parted[2]!];
  const words = unit.split(/\s+/);
  const gas = isGas(name);
  if (words.every((word) => UNIT_ALONE.test(word) || (gas && /^mmhg$/i.test(word))))
    return { name, unit, lab: true };
  return words.every((word) => notLabWord(word, gas)) ? { name, unit, lab: false } : null;
}

/**
 * The header of a table whose first column is the date and whose others are a test each, or null: a name for
 * the date first, then two tests or more. A heading a values table has ("Result", "Units") makes it that
 * table's, and a column by the time of day a diary, which is nobody's.
 */
function acrossOf(row: PageRow): Across | null {
  if (row.cells.length < 3) return null;
  const order = row.cells.map((_, i) => i).sort((a, b) => row.places[a]!.left - row.places[b]!.left);
  const first = foldHead(row.cells[order[0]!]!.text);
  const named = DATE_NAMES.flat().find(({ names }) => new RegExp(`^(?:${names})$`).test(first));
  // A heading nobody knows may name the date ("Draw day"), where the other headings show a lab's table.
  if (!named && (first.split(" ").length > 3 || !/^\p{L}/u.test(first) || !isName(first))) return null;
  const tests: Across["tests"] = new Map();
  const columns: AcrossColumn[] = [];
  for (const [k, i] of order.entries()) {
    const text = row.cells[i]!.text.trim();
    const head = foldHead(text);
    const column: AcrossColumn = { place: row.places[i]!, kind: k ? undefined : "day", head };
    columns.push(column);
    if (!k || NOT_A_COLUMN.test(head)) continue;
    if (head.split(" ").length > NAME_WORDS + 2 || HEADS.some(([, pattern]) => pattern.test(head)))
      return null;
    if (DIARY.test(head)) return null;
    const parted = partUnit(text, true);
    const name = parted ? parted.name : text;
    // A column of a body's measure or a medicine's amount: a diary kept at home, which is nobody's.
    if ((parted && !parted.lab) || BODY_MEASURE.test(foldHead(name))) return null;
    if (!isTest(name) || !isName(name) || !/\p{L}{2}/u.test(name)) continue;
    column.kind = "test";
    tests.set(column, { name, ...(parted && { unit: parted.unit }) });
  }
  if (tests.size < 2) return null;
  return { columns, tests, spanish: named ? named.spanish : null, read: 0, ...(!named && { unknown: true }) };
}

/**
 * A row under such a header: a value for each test's column that holds one, all of the row's day. A row of
 * units or of ranges right under the header is taken for the columns'. Null for a row that is none of the
 * table's: it has ended.
 */
function acrossRow(row: PageRow, table: Across): TableRead[] | null {
  const cells = new Map<AcrossColumn, string[]>();
  let across = false;
  row.cells.forEach((cell, i) => {
    const at = columnAt(table.columns, row.places[i]!);
    if (!at) return;
    cells.set(at.column, [...(cells.get(at.column) ?? []), cell.text.trim()]);
    if (at.across) across = true;
  });
  const said = (column: AcrossColumn) => (cells.get(column) ?? []).join(" ").trim();
  const first = said(table.columns[0]!);
  const dated = new RegExp(`^${DATE}`).test(foldLine(first));
  if (!dated) {
    if (table.read) return null;
    const label = foldHead(first);
    const under = [...table.tests].map(([column, test]) => ({ test, text: said(column) }));
    const filled = under.filter(({ text }) => text && !EMPTY.test(text));
    if (!filled.length) return null;
    // The columns' units, or their ranges, between the header and the first date.
    if (
      (!label || /^(?:units?|unidad|unidades)$/.test(label)) &&
      filled.every(({ test, text }) => isShapedUnit(text, isGas(test.name)))
    ) {
      for (const { test, text } of filled) test.unit ??= text;
      return [];
    }
    if (
      (!label || RANGE_LABEL.test(label)) &&
      filled.every(
        ({ text }) => RANGE_ALONE.test(fold(text)) || RESULT_WORDS.exec(text)?.[0].length === text.length,
      )
    ) {
      for (const { test, text } of filled) test.range = rangeOf(text);
      return [];
    }
    return null;
  }
  table.read++;
  const day = labDay(first, table.spanish);
  // Nothing but a unit, a range or a test with no unit by its nature shows such a table to be a lab's: with none it is anybody's log, and ends.
  const shown = [...table.tests.values()].some((test) => test.unit ?? test.range ?? isUnitless(test.name));
  if (!shown) return null;
  return [...table.tests].flatMap(([column, test]) => {
    const printed = said(column);
    if (!printed || EMPTY.test(printed) || NO_RESULT.test(printed)) return [];
    const result = resultOf(printed, !!table.spanish);
    const value =
      new RegExp(`^${COMPARED}$`).test(result.result) ||
      RESULT_WORDS.exec(result.result)?.[0].length === result.result.length ||
      QUALITATIVE.exec(result.result)?.[0].length === result.result.length;
    const unit = result.unit ?? test.unit ?? test.range?.unit;
    // A medicine's amount or a body's measure under a name is no lab value.
    if (result.unit && result.unit.split(" ").every((word) => notLabWord(word, isGas(test.name)))) return [];
    const values: Values = {
      name: test.name,
      result: result.result,
      ...(unit && { unit }),
      ...(test.range?.low !== undefined && { low: test.range.low, high: test.range.high }),
      ...(test.range?.rangeText && { rangeText: test.range.rangeText }),
      ...(result.flag && result.flag !== "none" && { flag: result.flag }),
    };
    return [
      {
        values,
        unsure: !!row.unsure || across || !value || !!result.over || !!result.mended || day === null,
        day,
      },
    ];
  });
}

// ---------------------------------------------------------------------------
// A test's history: its name, its range, then a line a date
// ---------------------------------------------------------------------------

const TIME = String.raw`(?:[ ,]+(?:at |a las )?\d{1,2}:\d{2}(?::\d{2})?(?: ?[ap]\.?m\.?)?)?`;
const DATE_THEN_VALUE = new RegExp(`^(${DATE})${TIME}\\s*[:,;|-]?\\s+(\\S.*)$`);
/** The value first; a flag's word may stand after the day, in brackets or not: "5,2 el 30/09/2026 (alto)". */
const VALUE_THEN_DATE = new RegExp(
  `^(\\S.*?)\\s*[,;|-]?\\s+(?:(?:on|at|from|el|del|de)\\s+)?(${DATE})${TIME}(?:\\s+(\\(?[a-z]{1,12}\\)?))?$`,
);
const DATE_ALONE = new RegExp(`^(${DATE})${TIME}$`);
/** A range in a name's line, as a history prints one: "to" in Spanish too, and a bound in words. */
const RANGE_IN_NAME = new RegExp(
  String.raw`[([]?\s*(?:(${NUMBER})\s*(?:-|–|—|to|a|hasta)\s*(${NUMBER})|((?:[<>≤≥]\s?=?|less than|greater than|up to|under|over|menor (?:de|que|a)|mayor (?:de|que|a)|menos de|mas de)\s?${NUMBER}))\s*[)\]]?`,
  "i",
);
/**
 * A label before a range on a line of its own, in any words: with a colon a few words in one language or two
 * ("VR:", "Goal / Meta:"), without one a single word ("goal 2.0-3.0").
 */
const RANGE_UNDER = /^(?:[\p{L}.'/ ]{1,30}:\s*|[\p{L}.']{1,12}\s+)(?=\S)/u;
/** A history's heading that names its test: "Past values for Sodium". */
const HISTORY_FOR =
  /^(?:(?:previous|prior|past|earlier|older|historical|all) (?:results?|values?|readings?|tests?)|(?:results?|values?) history|history|historial|(?:resultados|valores) (?:anteriores|previos|pasados)) (?:for|of|de|del|para)\s+(\S.*)$/i;
/** One flag said in two languages: "High / Alto". */
const TWO_TONGUES = /([\p{L}]{2,12})\s*\/\s*([\p{L}]{2,12})/gu;
/** Words that name a range, where a name ends and its range starts on one line: "Ferritin Ref:", "Potassium (Normal". */
const RANGE_NAMED =
  /[\s,;:([-]+(?:(?:normal|reference|ref|expected|standard|rango|intervalo|valores?)\.?\s+(?:de\s+)?)?(?:range|ranges|interval|reference|referencia|ref|normal|normales|expected|rango|intervalo|goal|target|meta|objetivo)\.?\s*:?\s*[([]?\s*$/i;
/** The words over a history's lines: nobody's. */
const HISTORY_HEAD =
  /^(?:date|fecha|collected|when)(?: and time)? (?:value|result|results|valor|resultado)(?: units?| unidades)?$/;

/** Words left of a range that only say whose range it is: no test's name. */
const RANGE_WORDS =
  /^(?:(?:normal|reference|ref|expected|standard|healthy|optimal|adult|typical|usual|lab|the|your|is|valor|valores|rango|intervalo|limites|de|del|la|el|su|es|goal|target|meta|objetivo|range|vr|rv|ri|rr|nr|vn)\b[\s.:/]*)*$/i;
/** One word of those, alone on its line. */
const HISTORY_WORD =
  /^(?:date|fecha|collected|when|value|values|result|results|valor|valores|resultado|resultados|flags?|units?|bandera|unidades)$/;

/**
 * A test's earlier values listed under its name, from the row that names it: the name, with its range beside it
 * or on the next line, then lines of a date and a value. A row each, with its line's day; the range and the unit
 * are the test's, so every line's. Null when no such line stands under the name.
 */
function historyRows(rows: readonly PageRow[], at: number, spanish: boolean, title = false): Loose[] | null {
  const said = rows[at]!.text.trim().replace(/\s+/g, " ");
  // A heading that names its test is the test's line: "Past values for Sodium".
  const headed = HISTORY_FOR.exec(fold(said));
  const first = headed ? said.slice(said.length - headed[1]!.length) : said;
  // A range alone on its line is no test's name.
  if (RANGE_ALONE.test(fold(first))) return null;
  let name: string;
  let range: ReturnType<typeof rangeOf> = {};
  let unit: string | undefined;
  // The name with its range beside it: "Hemoglobin A1c (4.0 - 5.6 %)". Two numbers with no bracket are a range
  // only low end first: "CA 19-9" is a name.
  const beside = RANGE_IN_NAME.exec(fold(first));
  // A bracket opened before the range's own words closes after it: nobody's.
  const tail = beside?.index ? first.slice(beside.index).trim() : "";
  const rest = /^[^([]*[)\]]$/.test(tail) ? tail.slice(0, -1).trim() : tail;
  const before = beside?.index ? nameEnd(first.slice(0, beside.index).replace(RANGE_NAMED, "")) : "";
  const besideRange = rest ? rangeOf(rest) : {};
  const isRange =
    (besideRange.low !== undefined || !!besideRange.rangeText) &&
    (/^[([]/.test(rest) ||
      beside?.[1] === undefined ||
      Number(beside[1].replace(",", ".")) < Number(beside[2]!.replace(",", ".")));
  if (isRange && RANGE_WORDS.test(before)) return null;
  // A name that ends in its unit, with no range: "Zinc ug/dL".
  const ended = isRange ? null : partUnit(first, true);
  if (isRange && isBlockName(before, spanish)) {
    name = before;
    range = besideRange;
  } else if (ended?.lab && isBlockName(ended.name, spanish)) {
    name = nameEnd(ended.name.replace(/,$/, ""));
    unit = ended.unit;
  } else if (isBlockName(first, spanish)) name = nameEnd(first);
  else return null;
  // A line over a test's name is the page's title, not the test: the next row starts the history.
  if (!title && !headed && rows[at + 1] && historyRows(rows, at + 1, spanish, true)) return null;
  const gas = isGas(name);
  const found: Loose[] = [];
  /** A history's line as it is read: no bullet, one kind of dash, a flag said once. */
  const lineAt = (k: number) =>
    fold(rows[k]?.text ?? "")
      .replace(/\s+/g, " ")
      .replace(/^[-•*·]\s+/, "")
      .replace(/\s[–—]\s/g, " - ")
      .replace(TWO_TONGUES, (both, one: string, other: string) => {
        const flag = labFlagOf(one, false) ?? labFlagOf(one, true);
        return flag && flag === (labFlagOf(other, true) ?? labFlagOf(other, false)) ? one : both;
      });
  const isDated = (k: number) => {
    const line = lineAt(k).toLowerCase();
    return DATE_THEN_VALUE.test(line) || VALUE_THEN_DATE.test(line) || DATE_ALONE.test(line);
  };
  let k = at + 1;
  for (; k < rows.length && k <= at + BLOCK_LINES; k++) {
    // A range in brackets on a line of its own is the range all the same.
    const line = fold(rows[k]!.text).replace(/^[([]\s*(.*?)\s*[)\]]$/, "$1");
    const ranged = range.low !== undefined || !!range.rangeText;
    // A heading over the lines, in one row or stacked ("Past results", "Date", "Result"): nobody's.
    const head = foldHead(line);
    if (HISTORY_HEAD.test(head) || isHistoryHeading(line) || HISTORY_WORD.test(head)) continue;
    const under = RANGE_UNDER.exec(line);
    if (!ranged && RANGE_ALONE.test(line)) range = rangeOf(line);
    else if (!ranged && RANGE_LABEL.test(line) && afterRangeLabel(line))
      range = rangeOf(afterRangeLabel(line));
    else if (!ranged && under && RANGE_ALONE.test(line.slice(under[0].length)))
      range = rangeOf(line.slice(under[0].length));
    else if (!unit && UNIT_ALONE.test(line)) unit = rows[k]!.text.trim();
    // Under the range, words with no number over the dated lines are their heading, in any language.
    else if (ranged && !/\d/.test(line) && isDated(k + 1)) continue;
    else break;
  }
  const ranged = range.low !== undefined || !!range.rangeText;
  for (; k < rows.length; k++) {
    const text = lineAt(k);
    const said = text.toLowerCase();
    // A comment between two lines is nobody's, and ends nothing; so is a note in words that names no test.
    if (found.length && /^(?:comments?|notes?|notas?|comentarios?|observaciones)\s*:/.test(said)) continue;
    if (found.length && !/\d/.test(said) && !isBlockName(rows[k]!.text, spanish) && isDated(k + 1)) continue;
    // A day alone on its line has its value under it, and a flag's mark under that.
    const alone = DATE_ALONE.exec(said);
    const under = alone && !isDated(k + 1) ? lineAt(k + 1) : "";
    const mark = under && MARK.test(lineAt(k + 2)) && !isDated(k + 2) ? lineAt(k + 2) : "";
    const [before, after] = alone ? [null, null] : [DATE_THEN_VALUE.exec(said), VALUE_THEN_DATE.exec(said)];
    const date = alone?.[1] ?? before?.[1] ?? after?.[2];
    // The value as printed, its letters' case kept: cut from the line where the date's match says.
    const printed = alone
      ? `${under} ${mark}`.trim()
      : before
        ? text.slice(text.length - before[2]!.length)
        : after
          ? `${text.slice(0, after[1]!.length)} ${after[3] ?? ""}`.trim()
          : "";
    // A day whose test has no result yet ("see note") gives nothing, and ends nothing.
    if (date && found.length && NO_RESULT.test(printed)) continue;
    const read = date ? tailOf(printed, spanish, gas) : null;
    if (!date || !read) break;
    const lines = alone ? (mark ? 3 : 2) : 1;
    const { over, proof, mended: _, ...values } = read;
    const day = labDay(date, spanish);
    const own = values.low !== undefined || !!values.rangeText;
    const theirs = values.unit ?? unit ?? range.unit;
    found.push({
      values: {
        name,
        ...values,
        ...(theirs && { unit: theirs }),
        ...(!own && range.low !== undefined && { low: range.low, high: range.high }),
        ...(!own && range.rangeText && { rangeText: range.rangeText }),
      },
      // Every line of a history is for a look, until this reader has passed an unseen set clean.
      unsure: true,
      proof: (proof || ranged) && !over,
      strong: ranged && !over,
      half: !!theirs && PER_VOLUME.test(theirs),
      source: [rows[at]!.text, ...rows.slice(k, k + lines).map((row) => row.text)].join("\n"),
      rows: lines,
      day,
      startsAt: k,
    });
    k += lines - 1;
  }
  return found.length ? found : null;
}

/** Whether a row is a line with a test and its value on it. */
const isLooseLine = (row: PageRow, spanish: boolean) => !!shapeRow(row, spanish);

/** A range of one bound, then one word: "<30 mg/g". */
const ONE_BOUND = new RegExp(
  `^((?:[<>≤≥]\\s?=?|less than|greater than|up to|under|over|menor (?:de|que|a)|mayor (?:de|que|a)|menos de|m[aá]s de|hasta)\\s?${NUMBER})\\s+(\\S+)$`,
  "i",
);

// ---------------------------------------------------------------------------
// Nothing left unread: what a row's printed lines hold that none of its values took
// ---------------------------------------------------------------------------

/** Words a report prints beside a value that say nothing of it: a label of what stands next to it. */
const SAYS_NOTHING = new Set(
  (
    "result results value values your range ranges reference ref normal expected standard healthy optimal " +
    "interval limits unit units flag status indicator test name component analyte latest current collected " +
    "collection date drawn time hora final our usual typical lab lab's is was of the valor valores resultado resultados su tu rango referencia " +
    "intervalo unidad unidades de es fue prueba componente nombre estado bandera indicador fecha toma"
  ).split(" "),
);
/** A unit's word a lab prints that has no mark of its shape. */
const UNIT_WORD =
  /^(?:g|mg|mcg|ug|ng|pg|fl|l|dl|ml|u|iu|miu|uiu|meq|mmol|umol|nmol|pmol|mosm|mm|sec|secs|seconds|segundos|s|ratio|index|titer|units?|copies|cells|thou|million|mmhg|years?|score)$/i;
/** A unit a row may be sure of: each word a lab's by its shape or by name. */
const isSureUnit = (unit: string) =>
  unit.length <= 20 &&
  // A unit that ends on its stroke was cut ("mmol/").
  !/[/^]$/.test(unit) &&
  // A capital I or a bar where a unit has its L ("ng/mI") is a letter read wrong.
  !/[a-zµ]I$|\|/.test(unit) &&
  unit.split(/\s+/).length <= 2 &&
  unit.split(/\s+/).every((word) => UNIT_ALONE.test(word) || UNIT_WORD.test(word));
/** A number as printed, its decimal mark a point or a comma, or NaN: "36,0" is 36, and "1,234" may be either. */
const plain = (said: string | undefined) => {
  const text = said?.trim() ?? "";
  if (/^\d+(?:\.\d+)?$/.test(text)) return Number(text);
  return /^\d+,\d{1,2}$/.test(text) || /^\d+,\d{4,}$/.test(text) ? Number(text.replace(",", ".")) : NaN;
};
/** How many times outside its range a flagged value is before it is doubted all the same. */
const FAR_FLAGGED = 5;
/**
 * A value far outside its printed range: more likely one that lost its point ("87" for 8.7, "354" for 35,4)
 * than a true one, so a real extreme costs one look. Unflagged, beyond twice the top or under half the bottom:
 * a lab flags such a value. Flagged, five times: a flag says it is out of range, not that it is that far out.
 * And a flag that says the other side than the value stands on.
 */
const farOut = ({ result, low, high, flag }: Values) => {
  const [value, from, to] = [plain(result), plain(low), plain(high)];
  if (Number.isNaN(value)) return false;
  if ((flag === "low" && value > to) || (flag === "high" && value < from)) return true;
  const times = flag ? FAR_FLAGGED : 2;
  return (to > 0 && value > to * times) || (from > 0 && value < from / times);
};
/** A range in words a row may be sure of: one bound, or a result's word ("<200", "Negative"). */
const SURE_RANGE = new RegExp(
  `^(?:(?:[<>≤≥]\\s?=?|less than|greater than|up to|under|over|below|above|menor (?:de|que|a)|mayor (?:de|que|a)|menos de|m[aá]s de|hasta)\\s?${NUMBER}|${NUMBER}\\s?(?:or (?:less|more|below|above|lower|higher)|o (?:menos|m[aá]s))|[<>≤≥]\\s?=?\\s?\\d+:\\d+)$`,
  "i",
);
const isWhole = (pattern: RegExp, text: string) => pattern.exec(text)?.[0].length === text.length;
/** A value as a report prints one: a number, compared or not, or a result's own words. */
const isSureResult = (result: string) =>
  new RegExp(`^${COMPARED}$`).test(result) || isWhole(RESULT_WORDS, result) || isWhole(QUALITATIVE, result);

const lower = (text: string) =>
  text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/\s+/g, " ");
/** `text` with the first `value` that stands whole in it taken out; null when it stands nowhere. */
const without = (text: string, value: string) => {
  const said = lower(value).trim();
  if (!said) return text;
  const edge = (char: string | undefined, mine: string) =>
    !char || (/\d/.test(mine) ? !/\d/.test(char) : /\p{L}/u.test(mine) ? !/\p{L}/u.test(char) : true);
  for (let at = text.indexOf(said); at >= 0; at = text.indexOf(said, at + 1))
    if (edge(text[at - 1], said[0]!) && edge(text[at + said.length], said.at(-1)!))
      return `${text.slice(0, at)} ${text.slice(at + said.length)}`;
  return null;
};

/**
 * What a row's printed lines hold that nothing took: the lines less what the page set apart (`apart`), the
 * values read from them (`took`: the row's, and those of the other rows the same lines gave), the row's day as
 * printed, the flag's mark, and the words that only label what stands next (the rules', and the page's own
 * `labels`). A row with anything left is never sure: nobody guessed what the rest meant.
 */
function leftOver(
  source: string,
  took: readonly Values[],
  apart: readonly string[],
  spanish: boolean,
  labels: ReadonlySet<string>,
): string[] {
  let text = lower(apart.reduce((left, one) => left.replace(one, " "), source));
  const days = new Set(took.map(({ day }) => day));
  // A date is no part of a number: "0.60-1.20" holds none.
  text = text.replace(new RegExp(`(?<![\\d.,])${DATE}(?![.,]?\\d)${TIME}`, "g"), (printed) => {
    const said = labDay(foldLine(printed), spanish);
    return said === null || days.has(said) ? " " : " another-date ";
  });
  for (const { name, rangeText, unit, result, low, high } of took) {
    for (const value of [name, rangeText]) text = without(text, value ?? "") ?? text;
    if (low !== undefined && high !== undefined) {
      const both = new RegExp(
        `(?<![\\d.])${escaped(lower(low))}\\s*(?:-|–|—|to|a|hasta)\\s*${escaped(lower(high))}(?!\\d)`,
      ).exec(text);
      if (both) text = `${text.slice(0, both.index)} ${text.slice(both.index + both[0].length)}`;
    }
    // A unit said again beside the range is the same unit, and a number said again (a bar's ends) the same number.
    // A result in words said again is the range's ("Negative Negative"): only the one is the value.
    for (const value of [result, low, high, unit]) {
      const again = value === unit || /^[\d.,<>≤≥\s=+-]+$/.test(value ?? "");
      for (
        let less = without(text, value ?? "");
        value && less !== null;
        less = again ? without(text, value) : null
      )
        text = less;
    }
  }
  // The time of day beside a row's date is the date's.
  if ([...days].some(Boolean))
    // Two digits for the hour, or an "am" after it: "1:40" alone may be a titer.
    text = text.replace(
      /(?<![\d:<>≤≥=])(?:\d{2}:\d{2}(?::\d{2})?(?: ?[ap]\.?m\b\.?)?|\d:\d{2}(?::\d{2})? ?[ap]\.?m\b\.?)(?![\d:])/g,
      " ",
    );
  const flags = new Set(took.map(({ flag }) => flag ?? "none"));
  /** The flag's own words, or ones that only say "abnormal" beside a high or a low. */
  const isFlag = (said: string) => {
    const flag = labFlagOf(said, spanish);
    return flag !== undefined && (flags.has(flag) || (flag === "abnormal" && !flags.has("none")));
  };
  const known = new Set([...labels].flatMap((label) => label.split(" ")));
  const words = text
    .split(/[\s|:;,()[\]=·…_]+/)
    .map((word) => word.replace(/^[.\-–—]+|[.\-–—]+$/g, ""))
    .filter((word) => /[\p{L}\p{N}*↑↓!%]/u.test(word));
  const left: string[] = [];
  for (let at = 0; at < words.length; at++) {
    // A flag in words: "out of range", "critical high".
    const flag = [3, 2, 1].find(
      (count) => at + count <= words.length && isFlag(words.slice(at, at + count).join(" ")),
    );
    if (flag) at += flag - 1;
    else if (!SAYS_NOTHING.has(words[at]!) && !known.has(words[at]!)) left.push(words[at]!);
  }
  return left;
}
const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * A name with something of its row in it: a bracket of numbers alone (a range: "Sodium (133 - 146)"), a
 * flag's letters in brackets ("ESR [HH]"), or a sign after it ("Platelets #"). A test's own name may hold a
 * number or a bracket of words ("Vitamin B12", "Vitamina D (25-OH)").
 */
const NAME_RANGE = new RegExp(
  `^(.*?\\p{L}.*?)(?:\\s*[([]\\s*([^()[\\]]*\\d[^()[\\]]*?)\\s*[)\\]]|\\s+(${NUMBER}\\s*[-–—]\\s*${NUMBER}|[<>≤≥]\\s?=?\\s?${NUMBER}))$`,
  "u",
);
const NAME_MARK = new RegExp(`^(.*\\p{L}.*?)\\s*(?:[([](H{1,2}|L{1,2}|A)[)\\]]|(${SIGN}))$`, "u");
/** A tumour marker's own number ("CA 19-9", "CA 27-29") is its name. */
const NUMBERED_NAME = /^ca$/i;

/** A range's words as a row's range, when they are bounds: two numbers the right way round, or one bound. */
function boundsOf(body: string): Pick<Values, "low" | "high" | "rangeText"> | null {
  const range = rangeOf(body);
  if (range.low !== undefined)
    return plain(range.low) < plain(range.high) && !range.unit ? { low: range.low, high: range.high! } : null;
  return /^[<>≤≥]\s?=?\s?[\d.,]+$/.test(range.rangeText ?? "") ? { rangeText: range.rangeText! } : null;
}

/** A line that prints the range before the value: "Glicemia 70-100 92 mg/dL". */
const RANGE_FIRST = new RegExp(
  `^(.*?\\p{L}.*?)\\s+(${NUMBER}\\s*[-–—]\\s*${NUMBER}|[<>≤≥]\\s?=?\\s?${NUMBER})\\s+(\\d\\S*(?:\\s.*)?)$`,
  "u",
);

/**
 * A row whose name ends with something of the row, read apart: a range, bracketed or not ("Sodium (133 -
 * 146)", "Glicemia 70-100"), when its numbers are bounds and the row has no range; a flag's letters in
 * brackets ("ESR [HH]") or a sign ("Platelets #") when the row has no flag. A sign is what the page's legend
 * says it is, and with none it is unknown: the flag is in doubt, and the name is the test's.
 */
function nameApart(values: Values, spanish: boolean): Values {
  const name = (values.name ?? "").trim();
  const ranged = NAME_RANGE.exec(name);
  if (ranged && values.low === undefined && !values.rangeText) {
    const [front, body, bare] = [ranged[1]!.trim(), ranged[2] ?? ranged[3]!, !ranged[2]];
    const range = boundsOf(body);
    if (range && !(bare && NUMBERED_NAME.test(front))) return { ...values, name: front, ...range };
  }
  const marked = NAME_MARK.exec(name);
  if (marked) {
    const said = pageLegend?.get(marked[3] ?? "");
    // A sign the legend gives another meaning ("Potassium *": sent out) is no part of the name, nor a flag.
    if (said === "note") return { ...values, name: marked[1]!.trim() };
    if (!values.flag) {
      const flag = marked[3] ? (said ?? "unknown") : labFlagOf(marked[2]!, spanish, true);
      if (flag && flag !== "none") return { ...values, name: marked[1]!.trim(), flag };
    }
  }
  return values;
}

const NAME_HOLDS =
  /[([][\s\d.,<>≤≥=–—%-]*\d[\s\d.,<>≤≥=–—%-]*[)\]]|[([](?:H{1,2}|L{1,2}|A|[*!↑↓^#†‡§+]{1,2})[)\]]|[*!↑↓^#†‡§]+$/;

/** A line of at most this many words beside a block may be a part of it that nothing took. */
const STRAY_WORDS = 8;
/** And of at most this many when only a label's word, a flag's or a bare number shows it. */
const STRAY_LABEL_WORDS = 4;
/** A word that labels a value, a range or a flag. */
const STRAY_LABEL =
  /^(?:value|result|results|range|ranges|reference|ref|normal|expected|standard|interval|flag|status|units?|latest|current|previous|valor|valores|resultado|resultados|rango|referencia|intervalo|estado|unidad|unidades|fuera|out|in|dentro)$/;

/** A page's lines with no header this many of which show themselves to be lab values are a report. */
const LOOSE_PROOF = 2;

/**
 * A lab report's values, a row each, in the page's order: every line that holds a value beside a test's name,
 * with the printed line it came from. A row whose cells don't line up, that has no name, or that holds words no
 * column takes is `unsure`, never left out. Each row carries the report's day when the page names one whose
 * order is certain.
 */
export function readLabReport(text: ScanText): ScanRow<LabKey>[] {
  return byLanguage(text.lines).flatMap((lines) => readOne({ ...text, lines }));
}

/**
 * A file's pages, parted where its language changes: an English report and a Spanish one in one file are read
 * each by itself, so that neither's language or dates say how the other's dates are read. A page is Spanish by
 * a Spanish table's header (else by a Spanish word that labels a value), English by any other lab table's; a
 * page that shows neither goes on with the pages before it. One language, or one page: the file whole.
 */
function byLanguage(lines: ScanText["lines"]): ScanText["lines"][] {
  const pages = new Map<number, ScanLine[]>();
  for (const line of lines) pages.set(line.page ?? 0, [...(pages.get(line.page ?? 0) ?? []), line]);
  if (pages.size < 2) return [lines];
  const runs: { spanish: boolean | null; lines: ScanLine[] }[] = [];
  for (const [, page] of [...pages.entries()].sort(([a], [b]) => a - b)) {
    const rows = pageRows({ lines: page });
    const tables = rows.flatMap((row) => tableOf(row) ?? []);
    const spanish = tables.some((table) => table.spanish)
      ? true
      : tables.length
        ? false
        : rows.some((row) => SPANISH_LINE.test(foldHead(row.text)))
          ? true
          : null;
    const run = runs.at(-1);
    if (run && (spanish === null || run.spanish === null || spanish === run.spanish)) {
      run.lines.push(...page);
      run.spanish ??= spanish;
    } else runs.push({ spanish, lines: [...page] });
  }
  return runs.length > 1 ? runs.map((run) => run.lines) : [lines];
}

/**
 * Tests whose value can only be a decimal, each with the shape it has: a urine's specific gravity runs from
 * 1.000 to 1.050, never a thousand and some. A closed list.
 */
const ONLY_DECIMAL: readonly (readonly [RegExp, RegExp])[] = [
  [
    /\b(?:specific gravity|gravedad especifica|densidad(?: urinaria| especifica)?|sp gr)\b/,
    /^(1)[.,](0(?:[0-4]\d|50))$/,
  ],
];

/**
 * A printed number as the page's own decimal mark says it, in plain digits with a point: the other mark parts
 * thousands, in groups of three. Null for what is no such number.
 */
const numberBy = (printed: string, decimal: "." | ","): string | null => {
  const other = decimal === "." ? "," : ".";
  const got = /^(-?)(\d[\d.,]*\d|\d)$/.exec(printed.trim());
  const [whole, part, ...more] = got?.[2]!.split(decimal) ?? [];
  if (!got || !whole || more.length || part === "" || part?.includes(other)) return null;
  if (whole.includes(other) && !new RegExp(`^\\d{1,3}(?:\\${other}\\d{3})+$`).test(whole)) return null;
  return `${got[1]}${whole.split(other).join("")}${part ? `.${part}` : ""}`;
};

function readOne(text: ScanText): ScanRow<LabKey>[] {
  const rows = pageRows(text);
  pageOrder = orderOf(rows);
  // A legend explains its own page's marks: another report in the file may mean something else by the same one.
  const pages = new Map<number, PageRow[]>();
  for (const row of rows) {
    const page = row.cells[0]?.page ?? 0;
    pages.set(page, [...(pages.get(page) ?? []), row]);
  }
  legends = new Map([...pages].map(([page, own]) => [page, legendOf(own)]));
  pageSeen = !!text.seen;
  try {
    return readRows(rows);
  } finally {
    pageOrder = undefined;
    pageLegend = undefined;
    legends = undefined;
    pageSeen = false;
  }
}

/**
 * The rows of a page no day was proved for, once the day is said (`day`: an entry's own, which its rows go on)
 * or set aside (none: for judging what was read of the rows themselves). The day's doubt is dropped, and a row
 * with no other doubt is in none.
 */
export const labDaySaid = (rows: readonly ScanRow<LabKey>[], day?: string): ScanRow<LabKey>[] =>
  rows.map(({ doubt, byField, ...row }) => {
    if (!row.reading.unsure.includes("day"))
      return { ...row, ...(doubt && { doubt }), ...(byField && { byField }) };
    const unsure = row.reading.unsure.filter((key) => key !== "day");
    const only = doubt === "unsure" && byField && !unsure.length;
    return {
      ...row,
      reading: { values: { ...row.reading.values, ...(day && { day }) }, unsure },
      ...(doubt && !only && { doubt }),
      ...(byField && !only && { byField }),
    };
  });

function readRows(rows: readonly PageRow[]): ScanRow<LabKey>[] {
  const tables = rows.map(tableOf);
  const pageSpanish = tables.some((table) => table?.spanish) ? true : tables.some(Boolean) ? false : null;
  const looseSpanish = rows.some((row) => SPANISH_LINE.test(foldHead(row.text)));
  // A date's name that heads a column of dates names no day for the page.
  // A day is proved only by a label for when the sample was taken, beside its date: a reported date, a bare
  // "Date" and a heading's date are somebody's guess at it, and a guess ticks no row.
  const dates = datesIn(rows, pageSpanish ?? looseSpanish).filter((date) => !acrossOf(rows[date.row]!));
  /** Whether the row under a header is its table's: read on a copy, so that nothing is taken twice. */
  const isAcross = (heads: Across, under: PageRow | undefined) =>
    !!under &&
    acrossRow(under, {
      ...heads,
      tests: new Map([...heads.tests].map(([column, test]) => [column, { ...test }])),
    }) !== null &&
    // And the row itself, or the header, must show a lab's table.
    (new RegExp(`^${DATE}`).test(foldLine(under.text)) ||
      under.cells.some((cell) => isShapedUnit(cell.text.trim() || "-")));
  const pageOf = (at: number) => rows[at]?.cells[0]?.page ?? 0;
  /** What ties a page to its report: its place in a count of pages ("Page 2 of 3"), and the report's numbers. */
  const tiesOf = (page: number) => {
    const ties = { at: 0, of: 0, ids: new Set<string>() };
    rows.forEach((row, at) => {
      if (pageOf(at) !== page) return;
      const line = foldLine(row.text);
      const counted = /\b(?:page|pagina|pag|hoja)\.? ?(\d{1,3}) (?:of|de|\/) ?(\d{1,3})\b/.exec(line);
      if (counted) [ties.at, ties.of] = [Number(counted[1]), Number(counted[2])];
      for (const [, id] of line.matchAll(REPORT_ID)) if (/\d/.test(id!)) ties.ids.add(id!);
    });
    return ties;
  };
  /** Whether two pages are one report's: both in one count of pages, or both with the same report number. */
  const sameReport = (page: number, other: number) => {
    if (page === other) return true;
    const [mine, theirs] = [tiesOf(page), tiesOf(other)];
    if ([...mine.ids].some((id) => theirs.ids.has(id))) return true;
    // Another number where each page has one says another report, whatever the pages' count.
    if (mine.ids.size && theirs.ids.size) return false;
    return mine.of > 1 && mine.of === theirs.of && mine.at !== theirs.at;
  };
  /**
   * A row's day: a date holds for its own page and its own report, and only a date named as when the sample
   * was taken proves one. Of those its page names, the nearest at or over the row (else the first); a page
   * that names no date goes on from the nearest page that names any. `mixed`: no day is proved, so the row is
   * for a look by its day and the person says the day once for the page: the page names no such date, or one
   * whose order can't be told, or another date of another day stands under rows already read (another
   * report may have begun there, and nothing tells the two apart).
   */
  const dayAt = (at: number): { day: string | null; mixed?: true } => {
    const page = pageOf(at);
    const before = dates.filter((date) => pageOf(date.row) < page);
    const own = dates.filter((date) => pageOf(date.row) === page);
    // The nearest by where it stands: the dates come by kind, not in the page's order.
    const pagesOf = (some: readonly Dated[]) => some.map((date) => pageOf(date.row));
    const near = own.length
      ? page
      : before.length
        ? Math.max(...pagesOf(before))
        : Math.min(...pagesOf(dates));
    // A page with no date of its own goes on from another only when it proves it is the same report.
    if (!own.length && !sameReport(page, near)) return { day: null, mixed: true };
    const named = own.length ? own : dates.filter((date) => pageOf(date.row) === near);
    const proved = named.filter((date) => date.rank === 0);
    const chosen = proved.filter((date) => date.row <= at).at(-1) ?? proved[0];
    if (!chosen?.day) return { day: null, mixed: true };
    const under = named.some(
      (date) =>
        date.rank > 0 &&
        !!date.day &&
        date.day !== chosen.day &&
        date.row > chosen.row &&
        date.row <= at &&
        found.some((row) => row.at > chosen.row && row.at < date.row),
    );
    return under ? { day: null, mixed: true } : { day: chosen.day };
  };
  const labels = labelsOf(rows);
  /** The values of the other rows a line gave, each with its day. */
  const besideOf = (read: readonly TableRead[], own: TableRead) =>
    read.filter((one) => one !== own).map((one) => ({ ...one.values, ...(one.day && { day: one.day }) }));
  /** One line's rows stand or fall together: a doubt in one cell may be any of theirs. */
  const together = (count: number, unread: boolean) => {
    if (unread && count) for (const one of found.slice(-count)) one.doubt = "unsure";
  };
  const doubtName = (row: ScanRow<LabKey>) => {
    if (row.doubt !== "past") row.doubt = "unsure";
    if (!row.reading.unsure.includes("name"))
      row.reading = { ...row.reading, unsure: [...row.reading.unsure, "name"] };
  };
  /** `columned`: its day is its own column's or line's (a sheet of dates, a history), where no flag is read. */
  const found: (ScanRow<LabKey> & { at: number; table?: Table; shown?: boolean; columned?: boolean })[] = [];
  const loose: { row: Loose; at: number; last?: number }[] = [];
  // A date alone on its line, that no line over it says is a birth or a printing: a stacked block's day when
  // it stands inside the block, or over it with no surer date on the page. For a look, since nothing names it.
  const bare = rows.flatMap((row, at) => {
    const date = new RegExp(`^(${DATE})(?:[ ,]+(?:at )?\\d{1,2}:\\d{2}(?: ?[ap]m)?)?$`).exec(
      foldLine(row.text),
    );
    const over = at > 0 ? foldLine(rows[at - 1]!.text) : "";
    const day = date && !NOT_THE_DAY.test(over) ? labDay(date[1]!, pageSpanish ?? looseSpanish) : null;
    return day ? [{ at, day }] : [];
  });
  const push = (
    at: number,
    printed: Values,
    source: string,
    unsure: boolean,
    last = at,
    column?: string | null,
    from?: { table: Table; shown: boolean },
    more: {
      /** The values of every row these lines gave, this one's among them. */
      beside?: readonly Values[];
      /** What the page itself set apart from the value: an earlier result's cell, another field of a card. */
      apart?: readonly string[];
      /** An earlier result under a test's name: for a look by what the page is, whatever its values. */
      past?: boolean;
      /** Values in doubt by name already: a name that may run over two lines. */
      fields?: readonly LabKey[];
    } = {},
  ) => {
    // A unit printed in brackets after the name ("Iron (ug/dL)") is the row's unit, not the name's end. One
    // that is a medicine's or a body's shows the row to be no lab value, unless a range says it is one.
    const parted =
      printed.name && (!printed.unit || partUnit(printed.name)?.unit === printed.unit)
        ? partUnit(printed.name)
        : null;
    const ranged = printed.low !== undefined || !!printed.rangeText;
    if (parted && (!isTest(parted.name) || (!parted.lab && !ranged))) return false;
    const named: Values = parted?.lab ? { ...printed, name: parted.name, unit: parted.unit } : printed;
    // One bound with its unit after it ("<30 mg/g"): the unit is the row's, said once, when it has no other.
    const bound = named.rangeText ? ONE_BOUND.exec(named.rangeText) : null;
    const bounded: Values =
      bound && UNIT_ALONE.test(bound[2]!) && (!named.unit || named.unit === bound[2])
        ? { ...named, rangeText: bound[1]!, unit: bound[2]! }
        : named;
    // Something of the row on the end of its name is read apart: a range where the row has none, a flag's
    // mark where it has no flag. What can't be read apart leaves the name in doubt (`NAME_HOLDS`).
    const apartOf = nameApart(bounded, pageSpanish ?? looseSpanish);
    // A flag on the name of a row of several dates is none of theirs for certain: unknown, as a flag's column.
    const values: Values =
      column !== undefined && apartOf.flag && !bounded.flag ? { ...apartOf, flag: "unknown" } : apartOf;
    // A mark nobody explains is no flag to save: the row keeps it in its line, in doubt by its flag.
    const unexplained = values.flag === "unknown";
    if (unexplained) delete values.flag;
    // A block's own date line stands under its name; a date column's day is its values' own.
    // A date's column or line whose date can't be read gives no day: in doubt by it, as a page that proves none.
    const paged =
      column === undefined ? dayAt(last) : { day: column, ...(column === null && { mixed: true as const }) };
    const said = paged.day;
    const alone = last > at ? bare.filter((one) => one.at <= last).at(-1) : undefined;
    const own = alone && (alone.at > at || !said) ? alone.day : null;
    const day = own ?? said;
    // A day that may be another report's is in doubt by name: the review marks its date.
    const mixed = !own && !!paged.mixed;
    // The day's doubt is named (`fields`), so that saying the day settles it and nothing else of the row.
    unsure ||= !!own;
    const long =
      (values.name?.length ?? 0) > LAB_VALUE_LIMITS.name ||
      (values.result?.length ?? 0) > LAB_VALUE_LIMITS.text ||
      (values.unit?.length ?? 0) > LAB_VALUE_LIMITS.unit ||
      (values.rangeText?.length ?? 0) > LAB_VALUE_LIMITS.rangeText;
    // A value that isn't one by its shape is in doubt by name: the unit, the range in words, the result.
    // On a Spanish page "250.000" is 250 thousand, where the app's own marks would read 250: for a look.
    // And on any other page "1,234" is 1234, where an app set to a decimal comma would read 1.234.
    const grouped = (said: string | undefined) =>
      !!said &&
      (/^[<>≤≥]?\s?\d{1,3}(?:\.\d{3}){2,}$/.test(said) ||
        ((pageSpanish ?? looseSpanish)
          ? /^[<>≤≥]?\s?[1-9]\d{0,2}\.\d{3}$/.test(said)
          : /^[<>≤≥]?\s?[1-9]\d{0,2},\d{3}$/.test(said)));
    // A name that ends on a comma or an open bracket isn't title, and one with a unit in it took too much.
    const title = (values.name ?? "").trim();
    const fields: LabKey[] = [
      ...(more.fields ?? []),
      ...(mixed ? ["day" as const] : []),
      ...(unexplained ? ["flag" as const] : []),
      ...(/[,(/-]$/.test(title) ||
      NAME_HOLDS.test(title) ||
      nearKnown(title) ||
      title.split(/\s+/).some((word) => {
        const bare = word.replace(/^[([]|[)\],]$/g, "");
        return word === "(%)" || PER_VOLUME.test(bare);
      })
        ? ["name" as const]
        : []),
      ...(["low", "high"] as const).filter((bound) => grouped(values[bound])),
      ...((values.result && !isSureResult(values.result.trim())) || grouped(values.result) || farOut(values)
        ? ["result" as const]
        : []),
      ...(values.unit && !isSureUnit(values.unit) && !(isGas(values.name) && /^mmhg$/i.test(values.unit))
        ? ["unit" as const]
        : []),
      ...(values.rangeText &&
      !SURE_RANGE.test(values.rangeText.trim()) &&
      !isWhole(RESULT_WORDS, values.rangeText.trim())
        ? ["rangeText" as const]
        : []),
    ];
    // And a row is sure only when nothing on its lines was left unread. A history's lines are for a look anyway.
    const dated = { ...values, ...(day && { day }) };
    const left = more.past
      ? []
      : leftOver(
          source,
          [dated, ...(more.beside ?? [])],
          more.apart ?? [],
          pageSpanish ?? looseSpanish,
          // A stacked page's own labels stand in its blocks, never in a table's cells.
          from ? NO_LABELS : labels,
        );
    found.push({
      at,
      reading: { values: dated, unsure: fields },
      source,
      ...(more.past
        ? { doubt: "past" as const }
        : (unsure || long || left.length > 0 || fields.length > 0) && { doubt: "unsure" as const }),
      ...(!more.past && !unsure && !long && !left.length && fields.length > 0 && { byField: true as const }),
      ...(from && { table: from.table, shown: from.shown || !!parted?.lab }),
      ...(column !== undefined && { columned: true }),
    });
    return left.length > 0 || fields.some((key) => key !== "day");
  };
  let table: Table | null = null;
  let across: Across | null = null;
  /** The table row last read, for a name that goes on under it. */
  let last: { at: number; row: PageRow; count: number } | null = null;
  for (let at = 0; at < rows.length; at++) {
    const row = rows[at]!;
    pageLegend = legends?.get(pageOf(at));
    if (tables[at]) {
      table = tables[at]!;
      across = null;
      last = null;
      continue;
    }
    // A heading over earlier values ends a table: what stands under it is a test's history, a line a date.
    if ((table || across) && isHistoryHeading(row.text)) {
      [table, across, last] = [null, null, null];
      continue;
    }
    // One that names its test ends the table too, and starts that test's history.
    if ((table || across) && HISTORY_FOR.test(fold(row.text))) [table, across, last] = [null, null, null];
    const heads = acrossOf(row);
    if (heads && (!heads.unknown || isAcross(heads, rows[at + 1]))) {
      [across, table, last] = [heads, null, null];
      continue;
    }
    if (across) {
      const read = acrossRow(row, across);
      if (read) {
        const before = found.length;
        const unread = read.map((one) =>
          push(at, one.values, row.text, one.unsure, at, one.day, undefined, { beside: besideOf(read, one) }),
        );
        together(found.length - before, unread.some(Boolean));
        continue;
      }
      across = null;
    }
    // Another table's header under a lab's ends it: three headings or more, no number, no result's word.
    if (
      table &&
      row.cells.length >= 3 &&
      !/\d/.test(row.text) &&
      row.cells.every((cell) => {
        const said = cell.text.trim();
        return said.split(/\s+/).length <= 3 && !isWhole(RESULT_WORDS, said) && labFlagOf(said) === undefined;
      })
    ) {
      [table, last] = [null, null];
      continue;
    }
    if (table) {
      const from = table;
      const read = tableRow(row, from);
      if (read.length) {
        const before = found.length;
        const unread = read.map((one) =>
          push(
            at,
            one.values,
            row.text,
            one.unsure,
            at,
            one.day,
            { table: from, shown: !!one.shown },
            {
              beside: [...besideOf(read, one), ...(one.pieces ? [{ name: one.pieces }] : [])],
              apart: one.apart ?? [],
              ...(one.fields && { fields: one.fields }),
            },
          ),
        );
        together(found.length - before, unread.some(Boolean));
        last = { at, row, count: found.length - before };
      } else if (legendOf([row])) {
        // A legend's line under a row explains marks: no end of that row's name.
        last = null;
      } else if (last?.count && last.at === at - 1 && goesOn(row, last.row, table)) {
        // A long name wrapped under its row: the rest of it, for each value the row gave.
        for (const above of found.slice(-last.count)) {
          above.reading.values.name = `${above.reading.values.name ?? ""} ${row.text.trim()}`.trim();
          above.source += `\n${row.text}`;
          // Words under a name may be its end or a remark: the name is for a look.
          doubtName(above);
        }
        last = null;
      } else if (last?.count && last.at === at - 1 && mayGoOn(row, last.row, table)) {
        // Words under a name that start anew may still be its end ("Hepatitis B Surface" over "Antibody").
        for (const above of found.slice(-last.count)) {
          above.source += `\n${row.text}`;
          doubtName(above);
        }
        last = null;
      } else last = null;
      continue;
    }
    const spanish = pageSpanish ?? looseSpanish;
    const history = labels.has(foldHead(row.text)) ? null : historyRows(rows, at, spanish);
    if (history) {
      // Each line is a row where its date stands; the name's row and the range's are all of theirs.
      history.forEach((one) => loose.push({ row: one, at: one.startsAt ?? at }));
      const end = history.at(-1)!;
      at = (end.startsAt ?? at) + end.rows - 1;
      continue;
    }
    const line = shapeRow(row, spanish, labels);
    // A title over a test's history is no test with the name under it for its value.
    if (!line && rows[at + 1] && historyRows(rows, at + 1, spanish)) continue;
    const one = blockRow(rows, at, spanish, line, labels) ?? line;
    if (!one) continue;
    loose.push({ row: one, at });
    at += one.rows - 1;
  }
  // Lines with no header are a report's only when enough of them show it, or one is a block with its own
  // words; then a plain "name value" line beside one is a value too, unsure. Under a table that gave values, a
  // test's history is the report's too, whatever its lines show.
  const shown =
    loose.filter(({ row }) => row.proof).length >= LOOSE_PROOF ||
    loose.filter(({ row }) => row.half).length >= LOOSE_PROOF ||
    loose.some(({ row }) => row.strong);
  const tabled = found.length > 0;
  // Stacked blocks read in step only when nothing of a block's stands outside them: a value or a range left
  // over right before or after a run of blocks shows the page puts them in another order (the value over the
  // name, the range over the name, a column at a time), so the whole run is for a look.
  const taken = new Set([
    ...found.map((row) => row.at),
    ...loose.flatMap(({ row, at }) => Array.from({ length: row.rows }, (_, i) => at + i)),
  ]);
  const stray = (at: number) => {
    const row = rows[at];
    if (!row || taken.has(at) || tables[at]) return false;
    const line = fold(row.text);
    const words = line.split(/\s+/);
    // A sentence, a date's line, a test not back yet, a history's heading and the page's own furniture are nobody's.
    if (
      words.length > STRAY_WORDS ||
      HAS_DATE.test(foldLine(row.text)) ||
      new RegExp(`^(?:${MONTH})\\s+\\d{1,2}$`).test(line.toLowerCase()) ||
      NO_RESULT.test(line) ||
      isHistoryHeading(row.text) ||
      NOT_A_TEST.test(foldHead(row.text))
    )
      return false;
    const range = RANGE_IN_LINE.exec(line);
    const few = words.length <= STRAY_LABEL_WORDS;
    return (
      RANGE_ALONE.test(line) ||
      // A range in the line, never a phone number's end.
      (!!range && ![range[1], range[2]].some((end) => /^0\d/.test(end ?? ""))) ||
      words.some((word) => UNIT_ALONE.test(word)) ||
      (few && words.slice(0, 2).some((word) => STRAY_LABEL.test(foldHead(word)))) ||
      (few &&
        words.some(
          (word) =>
            new RegExp(`^${COMPARED}$`).test(word) ||
            ((word.length > 1 || /[↑↓*!]/.test(word)) &&
              labFlagOf(word, pageSpanish ?? looseSpanish) !== undefined),
        ))
    );
  };
  const blocks = loose.filter(({ row }) => row.day === undefined);
  for (let i = 0; i < blocks.length;) {
    let end = i;
    while (blocks[end + 1] && blocks[end + 1]!.at === blocks[end]!.at + blocks[end]!.row.rows) end++;
    const run = blocks.slice(i, end + 1);
    if (stray(run[0]!.at - 1) || stray(run.at(-1)!.at + run.at(-1)!.row.rows))
      for (const one of run) one.row = { ...one.row, unsure: true, proof: one.row.proof };
    i = end + 1;
  }
  // A name over two lines: the line over a block's name that nothing took, where it ends in a comma or the
  // name starts small. The whole name, for a look.
  for (const one of blocks) {
    const over = rows[one.at - 1];
    const name = one.row.values.name;
    if (
      !over ||
      !name ||
      taken.has(one.at - 1) ||
      tables[one.at - 1] ||
      one.row.source.split("\n")[0]!.trim() !== name
    )
      continue;
    const said = over.text.trim();
    if (!isBlockName(said, pageSpanish ?? looseSpanish) || !(/,$/.test(said) || /^[\p{Ll}\d]/u.test(name)))
      continue;
    one.row = {
      ...one.row,
      values: { ...one.row.values, name: `${said} ${name}` },
      source: `${over.text}\n${one.row.source}`,
      unsure: true,
      fields: ["name"],
    };
  }
  if (shown || tabled)
    loose.forEach(({ row, at }, i) => {
      const listed = row.day !== undefined;
      if (!shown && !listed) return;
      const beside = [loose[i - 1], loose[i + 1]].some((near) => near?.row.proof);
      const plain = !row.proof && !row.values.unit;
      // A history's line is its test's value by where it stands, whatever it shows.
      if (plain && !beside && !listed) return;
      push(at, row.values, row.source, row.unsure || !row.proof, at + row.rows - 1, row.day, undefined, {
        apart: row.apart ?? [],
        past: listed,
        ...(row.fields && { fields: row.fields }),
      });
    });
  // A table with a date a column is a lab's only when one of its rows shows it: a unit of a lab's shape, a
  // range or a flag. With none it is anybody's log (doses, a watch's numbers), and gives nothing.
  const logs = new Set(
    found.flatMap(({ table: from }) =>
      from?.days.size && !found.some((row) => row.table === from && row.shown) ? [from] : [],
    ),
  );
  const doubt = (row: (typeof found)[number], key: LabKey) => {
    if (row.reading.unsure.includes(key)) return;
    row.reading = { ...row.reading, unsure: [...row.reading.unsure, key] };
    if (!row.doubt) [row.doubt, row.byField] = ["unsure", true];
  };
  // A unit cut short of one the page's other rows print whole ("x10E3/u" among "x10E3/uL"), or the same but
  // for a letter easily read wrong ("ng/mI" among "ng/mL"), is in doubt.
  const alike = (unit: string) =>
    unit
      .replace(/[Il1|]/g, "l")
      .replace(/[O0]/g, "o")
      .toLowerCase();
  const units = new Map<string, number>();
  for (const { reading } of found)
    if (reading.values.unit) units.set(reading.values.unit, (units.get(reading.values.unit) ?? 0) + 1);
  for (const row of found) {
    const unit = row.reading.values.unit;
    if (!unit) continue;
    const mine = units.get(unit)!;
    const whole = [...units].some(
      ([other, count]) =>
        other !== unit &&
        ((other.startsWith(unit) && count > 1 && count > mine) ||
          (alike(other) === alike(unit) && other.toLowerCase() !== unit.toLowerCase() && count >= mine)),
    );
    if (whole) doubt(row, "unit");
  }
  // A row against itself. Its flag: a value outside its own range with no flag read, or a flag on a value
  // inside it, is a flag or a number read wrong. (The other side's flag is `farOut`'s.)
  for (const row of found) {
    const { result, low, high, rangeText, flag } = row.reading.values;
    const value = plain(result);
    if (Number.isNaN(value)) continue;
    const one = new RegExp(`^([<>≤≥])\\s?(=?)\\s?(${NUMBER})$`).exec(rangeText?.trim() ?? "");
    const [from, to, limit] = [plain(low), plain(high), plain(one?.[3])];
    const out =
      !Number.isNaN(from) && !Number.isNaN(to)
        ? value < from || value > to
        : one && !Number.isNaN(limit)
          ? /[<≤]/.test(one[1]!)
            ? one[1] === "<" && !one[2]
              ? value >= limit
              : value > limit
            : one[1] === ">" && !one[2]
              ? value <= limit
              : value < limit
          : null;
    if (out === null || row.reading.unsure.includes("result")) continue;
    // Under a date's column and in a list of past results no flag is read at all: its lack says nothing there.
    const unread = !!row.columned || !!row.table?.days.size;
    if (out ? !flag && !unread : !!flag) doubt(row, "flag");
  }
  // Bounds the wrong way round are no range as printed: an end was lost ("70-10" for "70-100").
  for (const row of found) {
    const [from, to] = [plain(row.reading.values.low), plain(row.reading.values.high)];
    if (from >= to) for (const key of ["low", "high"] as const) doubt(row, key);
  }
  // On a picture, a range that ends its line may have lost its end to the picture's edge, and nothing else
  // on the row would show it: one bound (">4" for ">45"), or bounds printed to different places ("0,50-1,0").
  if (pageSeen)
    for (const row of found) {
      const { low, high, rangeText } = row.reading.values;
      const ends = (said: string) => row.source.replace(/\s+/g, "").endsWith(said.replace(/\s+/g, ""));
      const places = (said: string | undefined) => /[.,](\d+)$/.exec(said ?? "")?.[1]!.length ?? 0;
      if (rangeText && /^[<>≤≥]\s?=?\s?[\d.,]+$/.test(rangeText.trim()) && ends(rangeText))
        doubt(row, "rangeText");
      if (high && ends(high) && places(low) && places(high) && places(low) !== places(high))
        for (const key of ["low", "high"] as const) doubt(row, key);
    }
  // Its unit: a number with none, unless the test has none by its name or the table's own unit column is
  // blank for it.
  for (const row of found) {
    const { result, unit, name } = row.reading.values;
    if (unit || !result || !new RegExp(`^${COMPARED}$`).test(result.trim()) || isUnitless(name)) continue;
    if (row.table?.columns.some(({ kind }) => kind === "unit")) continue;
    doubt(row, "unit");
  }
  // Its range: none, on a page where most other rows print one.
  const ranged = (row: (typeof found)[number]) =>
    row.reading.values.low !== undefined || !!row.reading.values.rangeText;
  for (const row of found) {
    if (ranged(row) || row.doubt === "past") continue;
    const others = found.filter((other) => other !== row && pageOf(other.at) === pageOf(row.at));
    const withOne = others.filter(ranged).length;
    if (withOne >= 2 && withOne * 2 >= others.length) doubt(row, "rangeText");
  }
  // A decimal comma on a page of points, or a point on a page of commas, is a mark read wrong or a number of
  // another kind: in doubt. A page's own way is what most of its numbers show, three to one or better.
  const marked = (said: string | undefined, mark: string) =>
    new RegExp(`^[<>≤≥]?\\s?\\d+\\${mark}\\d{1,2}$`).test(said?.trim() ?? "");
  const NUMBERS = ["result", "low", "high"] as const;
  const count = (mark: string) =>
    found.reduce(
      (sum, { reading }) => sum + NUMBERS.filter((key) => marked(reading.values[key], mark)).length,
      0,
    );
  const [points, commas] = [count("."), count(",")];
  const odd = points >= 3 * commas && commas ? "," : commas >= 3 * points && points ? "." : null;
  if (odd)
    for (const row of found)
      for (const key of NUMBERS) if (marked(row.reading.values[key], odd)) doubt(row, key);
  // The page's own decimal mark, proved only by a number that can't be read the other way: one or two digits
  // after the mark ("1,2", "7.25"), a nought before it ("0.125"), or the other mark parting two groups of thousands ("1.250.000"), in a
  // value or a bound. Numbers that prove opposite marks prove none.
  const proofs = [".", ","].map((mark) => {
    const [own, other] = [`\\${mark}`, mark === "." ? "," : "\\."];
    const proof = new RegExp(
      `^[<>≤≥]?\\s?(?:\\d+${own}\\d{1,2}|0${own}\\d+|\\d{1,3}(?:${other}\\d{3}){2,}(?:${own}\\d+)?|\\d{1,3}(?:${other}\\d{3})+${own}\\d+)$`,
    );
    return found.some(({ reading }) => NUMBERS.some((key) => proof.test(reading.values[key]?.trim() ?? "")));
  });
  const decimal = proofs[0] && !proofs[1] ? "." : proofs[1] && !proofs[0] ? "," : null;
  /** A number a device's own marks could read another way: several marks, or one with three digits after it. */
  const TWO_WAYS = /^-?(?:\d[\d.,]*[.,][\d.,]*[.,]\d+|\d+[.,]\d{3})$/;
  /** One mark, and it may be a decimal's or part thousands: "312,000", "1.234". */
  const EITHER = /^[1-9]\d{0,2}[.,]\d{3}$/;
  for (const row of found)
    for (const key of NUMBERS) {
      const printed = row.reading.values[key]?.trim() ?? "";
      if (!TWO_WAYS.test(printed)) continue;
      // A test whose value can only be a decimal settles its own mark, whatever the page proves.
      const own = ONLY_DECIMAL.find(([test]) => test.test(foldHead(row.reading.values.name ?? "")))?.[1].exec(
        printed,
      );
      if (own) {
        const unsure = row.reading.unsure.filter((one) => one !== key);
        if (row.byField && !unsure.length) [row.doubt, row.byField] = [undefined, undefined];
        row.reading = {
          unsure,
          values: { ...row.reading.values, [`${key}Is`]: `${row.reading.values[key]}\n${own[1]}.${own[2]}` },
        };
        continue;
      }
      if (!decimal) {
        // Nothing on the page says which: for a look, whatever the page's language.
        if (EITHER.test(printed)) doubt(row, key);
        continue;
      }
      const number = numberBy(printed, decimal);
      if (!number) continue;
      // Parted by the mark that is no decimal's here, it is thousands for sure: no doubt of that kind is left.
      if (EITHER.test(printed) && !printed.includes(decimal) && row.reading.unsure.includes(key)) {
        const unsure = row.reading.unsure.filter((one) => one !== key);
        row.reading = { ...row.reading, unsure };
        if (row.byField && !unsure.length) [row.doubt, row.byField] = [undefined, undefined];
      }
      if (row.reading.unsure.includes(key)) continue;
      row.reading = {
        ...row.reading,
        values: { ...row.reading.values, [`${key}Is`]: `${row.reading.values[key]}\n${number}` },
      };
    }
  return found
    .filter((row) => !row.table || !logs.has(row.table))
    .sort((a, b) => a.at - b.at)
    .map(({ at: _, table: __, shown: ___, columned: ____, ...row }) => row);
}

const SPANISH_LINE = /\b(?:valor|resultado|rango|referencia|fecha|paciente|laboratorio)\b/;

/**
 * Whether a row under a table's row is the rest of that row's name: it stands in the name's column alone, and
 * reads as words going on (a small letter, a bracket or a number first), where a panel's heading starts anew.
 */
/** A name ends with its page: the next page's first line is its own (another lab's name, a heading). */
const onePage = (row: PageRow, above: PageRow) => (row.cells[0]?.page ?? 0) === (above.cells[0]?.page ?? 0);
const PANEL =
  /\b(?:panel|profile|perfil|count|differential|diferencial|chemistry|quimica|hematology|hematologia|urinalysis|uroanalisis|lipids?|lipidos|metabolic|thyroid|tiroides|studies|screen|serology|coagulation|electrolytes|electrolitos|hemograma|biometria)\b/;
/** Whether a row under a table's row may be the end of its name though it starts anew: no heading by its look. */
function mayGoOn(row: PageRow, above: PageRow, { columns }: Table) {
  if (row.cells.length !== 1 || !onePage(row, above)) return false;
  const at = columnAt(columns, row.places[0]!);
  const text = row.text.trim();
  const tall = above.place.bottom - above.place.top || 1;
  return (
    at?.column.kind === "name" &&
    row.place.top - above.place.bottom < tall &&
    text.split(/\s+/).length <= 5 &&
    /\p{Ll}/u.test(text) &&
    !/:/.test(text) &&
    !HAS_DATE.test(foldLine(text)) &&
    !/:$/.test(text) &&
    !PANEL.test(foldHead(text)) &&
    !NOT_A_TEST.test(foldHead(text)) &&
    !isHistoryHeading(text)
  );
}

function goesOn(row: PageRow, above: PageRow, { columns }: Table) {
  if (row.cells.length !== 1 || !onePage(row, above)) return false;
  const at = columnAt(columns, row.places[0]!);
  const text = row.text.trim();
  const tall = above.place.bottom - above.place.top || 1;
  return (
    at?.column.kind === "name" &&
    // Pasted, a line alone has no place across the page: it starts where the names do.
    (!at.across || row.places[0]!.left <= at.column.place.left) &&
    row.place.top - above.place.bottom < tall &&
    /^[\p{Ll}\p{N}([]/u.test(text) &&
    !NOT_A_TEST.test(foldHead(text))
  );
}
