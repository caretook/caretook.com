import type { Heads, PageColumn } from "./pageColumns";
import type { PagePlace, PageRow } from "./pageRows";
import type { ScanLine, ScanText } from "./scanText";
import type { ScanRow } from "./target";

import { isListedLabName, labTestOf, nearLabName } from "../labs/labTestLookup";
import { type HeadKind, partPage } from "./labColumns";
import { LAB_TEXT_LIMITS as LAB_VALUE_LIMITS } from "./labLimits";
import { specimensOf } from "./labSpecimen";
import { holdsTestWord, isKnownTest, isWhollyTest } from "./labTests";
import { unitMisfits, unitTest } from "./labUnits";
import { isReportStatus, STATUS_CELLS } from "./labWords";
import { printedDay } from "./medicationRules";
import { columnAt, columnsOf, foldHead } from "./pageColumns";
import { pageRows } from "./pageRows";
import { escaped } from "./scanText";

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
 *
 * `dayAsked`: the date as printed ("03/04/2026"), a line break, then its page's number, of a row whose day is
 * in doubt only because that date reads two ways and nothing says which: the review asks which day it is, once
 * for the date, and one answer goes for its page. It is no field of a result. A row whose day is in doubt for
 * another reason too (a second day of taking, a later page) carries none: an answer would prove no day.
 *
 * `dayApart`: what keeps the row from any day said for others: the date as printed that gives it none (it can't be read, or stands under a heading nobody
 * knows), a line break, then its page's number, where one day picked for the whole page can't be this row's:
 * other rows wait for another day, or the row is a past result. No field of a result.
 *
 * `dayOffer`: on a row with no day, the one date its page prints that nobody proved the day of taking, as a
 * day, a line break, then its words as printed ("2026-04-11\nVisit date: 04/11/2026"): the review offers the
 * day, one tap, and quotes the words. "none" where the page prints several such dates or one nobody can read:
 * nothing is offered, another page's day neither. No field of a result.
 *
 * `specimen`: "urine" on a row whose bare name both urine and blood have and that is surely urine's; `specimenAsked` on one
 * that may be urine's or blood's, asked once with its group (`specimensOf`). The name stays as printed. No field
 * of a result.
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
  | "dayAsked"
  | "dayApart"
  | "dayOffer"
  | "specimen"
  | "specimenAsked"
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

const DATES = new RegExp(DATE, "g");

// A year of two digits with a colon after it is a time's hour ("4 Mar 08:15").
const whole = (form: string) => new RegExp(`^${form}(?![\\d/-]|:\\d)`);
const WHOLE_DIGITS = whole(DIGITS);
const day = (year: string | number, month: number, date: string | number) =>
  // A year no report has is a time or a count read as one ("Mar 4 0815").
  month && Number(year) >= 1900 && Number(year) <= 2100
    ? printedDay(`${month}/${Number(date)}/${Number(year)}`)
    : null;

/** A way to read a date all in digits: the month first, the day first, the year first. */
export type DateWay = "us" | "dmy" | "ymd";
/**
 * Every day a date all in digits may be, read from the start of `text`, each with the order that gives it; the
 * same day once. The year stands first only where it has two digits and can't be a month ("26-01-09"), so there
 * are never more than two. None for any other date: it reads one way.
 */
export function daysOf(text: string): { way: DateWay; day: string }[] {
  const said = text.trim();
  const digits = WHOLE_DIGITS.exec(said);
  if (!digits || !/^\d+([-/.])\d+\1/.test(said)) return [];
  const [first, second, third] = [Number(digits[1]), Number(digits[2]), Number(digits[3])];
  const short = digits[3]!.length === 2;
  const year = short ? 2000 + third : third;
  const ways: [DateWay, string | null][] = [
    ["us", first <= 12 ? day(year, first, second) : null],
    ["dmy", second <= 12 ? day(year, second, first) : null],
    ["ymd", short && first > 12 && second <= 12 ? day(2000 + first, second, third) : null],
  ];
  const found: { way: DateWay; day: string }[] = [];
  for (const [way, one] of ways)
    if (one && !found.some((other) => other.day === one)) found.push({ way, day: one });
  return found;
}
/** Whether a date all in digits may be two days, one of them with its year first ("26-01-09"). */
const mayBeYearFirst = (printed: string) => {
  const days = daysOf(printed);
  return days.length > 1 && days.some(({ way }) => way === "ymd");
};
/** The first of the days a date may be, where it may be two: the one its rows are told apart by until it is said. */
const firstWay = (printed: string) => {
  const days = daysOf(printed);
  return days.length > 1 ? days[0]!.day : null;
};

/**
 * The day a printed date says (2026-12-03), read from the start of `text`; null for no date, and for one whose
 * order can't be told. A date with the year first or a named month is certain. One all in digits is read in
 * U.S. form, the month first: "01/02/2026" is January 2. One that can't be so ("18/08/2026") is read by what
 * fits. And a date that reads two ways gives no day, it asks, when what was scanned shows another order may be
 * meant (`foreign`): a date that can't be U.S., or a date under a Spanish word ("Fecha de toma: 03/11/2026").
 * One that may start with its year ("26-01-09", "25/12/26") is read only by an order somebody said (`order`).
 * No language is worked out for a page: it is a fact of the words that stand with a date.
 */
export function labDay(text: string, foreign = foreignDates, order: DateOrder = null): string | null {
  const said = text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
  const yearFirst = whole(YEAR_FIRST).exec(said);
  if (yearFirst) return day(yearFirst[1]!, Number(yearFirst[2]), yearFirst[3]!);
  const dayMonth = whole(DAY_MONTH).exec(said);
  if (dayMonth) return day(dayMonth[3]!, monthOf(dayMonth[2]!), dayMonth[1]!);
  const monthDay = whole(MONTH_DAY).exec(said);
  if (monthDay) return day(monthDay[3]!, monthOf(monthDay[1]!), monthDay[2]!);
  const short = whole(DAY_MONTH_SHORT).exec(said) ?? whole(DAY_MONTH_SPACED).exec(said);
  if (short) return day(2000 + Number(short[3]), monthOf(short[2]!), short[1]!);
  const digits = WHOLE_DIGITS.exec(said);
  // One mark through a date: "03/04-03/05/2026" is two days, not one.
  if (!digits || !/^\d+([-/.])\d+\1/.test(said)) return null;
  const [first, second] = [Number(digits[1]), Number(digits[2])];
  const year = digits[3]!.length === 2 ? 2000 + Number(digits[3]) : Number(digits[3]);
  if (first > 12 && second > 12) return null;
  if (first > 12 && order === "ymd") return daysOf(said).find(({ way }) => way === "ymd")?.day ?? null;
  if (first > 12) return order !== "dmy" && firstWay(said) ? null : day(year, second, first);
  if (order === "ymd") return null;
  // What the report itself says of its dates' order comes before any guess.
  if (order === "dmy" && second <= 12) return day(year, second, first);
  if (!order && foreign && second <= 12 && first !== second) return null;
  return day(year, first, second);
}

/** The order dates are written in, or nothing said. */
type DateOrder = DateWay | null;
/**
 * The order each page says its dates are written in ("Dates are day/month/year", "DD/MM/YYYY", "MM/DD/YYYY"
 * in a heading or a note), by the page's number: worked out once for a report, before anything is read, and
 * never changed while it is. It holds for its own page: another page of the file may be another report's.
 * Null for a page that says none, or both.
 */
let saidOrders: ReadonlyMap<number, DateOrder> | undefined;
/**
 * Whether the text in hand gives its lines where the file itself puts them (a PDF's own text), and not where a
 * camera saw them: only then is a line's distance from its neighbours exact enough to say whose it is.
 */
let printedPlaces = false;
/**
 * The page in hand is read by the rules for cards (`readOne`): its rows are filled and every one is for a
 * look. Whose a value in large type is, only where it stands says, and four readers each found a page that
 * fooled a narrower rule: ticks there wait for real reports.
 */
let cardsPage = false;
/**
 * The order a page's own dates show: one that can be read one way only ("03/14/2026") says how the page writes
 * the rest. Null where none does, or where two disagree. Weaker than what the page says: used only for an
 * earlier result's day, which is always for a look.
 */
let shownOrders: ReadonlyMap<number, DateOrder> | undefined;
const shownByPage = (lines: readonly ScanLine[]) => {
  const shown = new Map<number, Set<"us" | "dmy">>();
  for (const line of lines) {
    // When a browser printed the page is no date of the report's.
    if (PRINT_STAMP.test(line.text.trim())) continue;
    for (const [date] of line.text.matchAll(new RegExp(`(?<![\\d.,])${DATE}(?![.,]?\\d)`, "g"))) {
      const digits = WHOLE_DIGITS.exec(date);
      const [us, dmy] = [labDay(date, false, "us"), labDay(date, false, "dmy")];
      // Read the same day whichever order is said, with two numbers that differ: it reads one way only.
      if (!digits || !us || us !== dmy || Number(digits[1]) === Number(digits[2])) continue;
      const way = Number(us.slice(5, 7)) === Number(digits[1]) ? "us" : "dmy";
      shown.set(line.page ?? 0, (shown.get(line.page ?? 0) ?? new Set()).add(way));
    }
  }
  return new Map(
    [...shown].map(([page, ways]): [number, DateOrder] => [page, ways.size === 1 ? [...ways][0]! : null]),
  );
};
/** The order the page a row stands on says its dates are written in: every date is read with its own row's. */
const orderOf = (row: PageRow | undefined): DateOrder => saidOrders?.get(row?.cells[0]?.page ?? 0) ?? null;
const SAYS_DMY =
  /(?:^|[^\p{L}])(?:dd?[/.-]mm?[/.-](?:yy(?:yy)?|aa(?:aa)?)|(?:day|dia)[/ ,-]+(?:month|mes)[/ ,-]+(?:year|ano))(?!\p{L})/u;
const SAYS_US =
  /(?:^|[^\p{L}])(?:mm?[/.-]dd?[/.-](?:yy(?:yy)?|aa(?:aa)?)|(?:month|mes)[/ ,-]+(?:day|dia)[/ ,-]+(?:year|ano))(?!\p{L})/u;
/**
 * A line that says the order of one field's date alone, and that field no day of taking ("DOB (DD/MM/YYYY):
 * 01/02/1980", "Printed dd/mm/yyyy 05/06/2026"): it says nothing of the page's other dates for sure.
 */
const saysOwnOrder = (line: string) => {
  const said = SAYS_DMY.exec(line) ?? SAYS_US.exec(line);
  const before = said ? line.slice(0, said.index) : "";
  return !!said && NOT_THE_DAY.test(before) && !/[.;]/.test(before) && new RegExp(DATE).test(line);
};
const orderSaid = (lines: readonly { text: string }[]) => {
  const said = lines.map(({ text }) => lower(text)).filter((line) => !saysOwnOrder(line));
  const [dmy, us] = [said.some((line) => SAYS_DMY.test(line)), said.some((line) => SAYS_US.test(line))];
  return dmy === us ? null : dmy ? "dmy" : "us";
};
/** Such a field written the day first shows the page's other dates may be: they ask, where nothing says. */
const saysDayFirstAside = (lines: readonly { text: string }[]) =>
  lines.some(({ text }) => saysOwnOrder(lower(text)) && SAYS_DMY.test(lower(text)));
/** A line that only says the order of the page's dates: no part of a test's name. */
const saysOrder = (text: string) => orderSaid([{ text }]) !== null;

/**
 * Whether a date that reads two ways must ask: set for the length of one report's reading, which never waits.
 * This only ever takes a day away.
 */
let foreignDates = false;
/** A date that can't be U.S.: its first number over 12, its second a month ("18/08/2026", "18.08.2026"). */
const NOT_US_DATE =
  /(?<![\d.,/-])(\d{1,2})(?:([/-])(\d{1,2})\2(?:\d{4}|\d{2})|\.(\d{1,2})\.\d{4})(?![.,]?\d|[/-])/g;
/** Whether anything that was scanned holds such a date, wherever it stands: a birth date and a printing's count. */
const hasForeignDate = (lines: readonly { text: string }[]) =>
  lines.some(({ text }) =>
    [...text.matchAll(NOT_US_DATE)].some((date) => {
      const [first, second] = [Number(date[1]), Number(date[3] ?? date[4])];
      return first > 12 && second >= 1 && second <= 12;
    }),
  );
/** A Spanish word that names a date, whosever: the sample's, the report's, a birth's, a printing's. */
const SPANISH_DATE_WORD =
  /(?:^|[^\p{L}])(?:fecha|fec|f\.? ?(?:de )?(?:extr|inf|nac|toma|muestra)\p{L}*|emision|validacion|ingreso|toma de (?:la )?muestra|recolectad[oa]|reportado|emitido|informado|validado|nacimiento|nacid[oa]|impreso|impresion|recibid[oa]|recepcion)(?!\p{L})/u;
/**
 * Whether a report's own words show its dates may be written the day first: a Spanish word for a date
 * anywhere in it, wherever its date stands (beside it, under it, a cell or a colon away), or a Spanish table's
 * header with a date for a column. A date with no word of its own follows these.
 */
const hasSpanishDate = (lines: readonly { text: string }[]) => {
  const dated = new RegExp(`(?<![\\d.,])${DATE}`);
  return lines.some(({ text }) => {
    const line = foldLine(text);
    return SPANISH_DATE_WORD.test(line) || (SPANISH_HEAD.test(line) && dated.test(line));
  });
};

/** What stands after the last date, time or number alone on a line: a digit inside a word ("A1c") parts nothing. */
const afterNumber = (text: string) => text.replace(/^.*(?<![\p{L}\d])[\d/:.,-]*\d(?!\p{L})/u, "");

/** A day of the week before a date ("Wed Mar 4, 2026"). */
const WEEKDAY = "(?:mon|tue|wed|thu|fri|sat|sun|lun|mar|mie|jue|vie|sab|dom)[a-z]*";
/** What names a date on a report, the surest first: when the sample was taken, when it was reported, a bare "Date". */
const DATE_NAMES: readonly string[][] = [
  [
    "(?:date |date and time |specimen |sample )?(?:collected|collection|drawn|taken)(?: date| time| on| at| date time| date and time| date/time)*|date of (?:collection|test|exam|specimen)|(?:collection|specimen|sample|test|draw|exam) date(?:[ /](?:and )?time)?|coll(?:d|\\.)?(?: ?(?:dt|date))?|cltd|clct",
    "fecha (?:y hora )?de (?:la )?(?:toma|recoleccion|extraccion|muestra|obtencion|examen|estudio|analisis|coleccion|recogida)(?: de (?:la )?muestra)?|toma de (?:la )?muestra|recolectad[oa](?: el)?|fecha de la prueba|f\\.? ?(?:de )?(?:extr|extraccion|toma|muestra)",
  ],
  [
    "(?:date )?(?:reported|resulted|released|finalized)(?: date| on| at)*|(?:report|result|results) date|date of report|rept|rptd|rprt",
    "fecha (?:y hora )?de (?:reporte|informe|resultado|resultados|emision|validacion|liberacion|entrega)|reportado(?: el)?|emitido(?: el)?|informado(?: el)?",
  ],
  ["date", "fecha"],
];

/** Each of those names with a date after it, anywhere on a line (`named`) and as a cell's start (`alone`). */
const DATED_NAMES = DATE_NAMES.map((names) =>
  names.map((pattern) => ({
    pattern,
    named: new RegExp(`(?:^|[^\\p{L}])(?:${pattern})[ :.-]*(?:${WEEKDAY},? )?(${DATE})`, "gu"),
    alone: new RegExp(`^(?:${pattern})[ :.-]*(${DATE})`, "g"),
    label: new RegExp(`^(?:${pattern})$`),
  })),
);

/** A line's words as compared, the marks of a date kept. */
const foldLine = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\-/.,]+/gu, " ")
    .trim();

/**
 * `first`: the first day its date may be (`firstWay`), where it reads two ways and so gives no `day`; `printed`:
 * that date as it stands on the page.
 */
type Dated = { rank: number; day: string | null; row: number; first?: string | null; printed?: string };

/** A date all in digits as it stands at the start of `text` ("03/04/2026"): the form that may read two ways. */
const digitsOf = (text: string) => WHOLE_DIGITS.exec(text.trim())?.[0];

/** A named date as the page prints it, wherever its name stands: its day, else the first it may be. */
const datedAs = (rank: number, row: number, printed: string, order: DateOrder): Dated => {
  const day = labDay(printed, foreignDates, order);
  const first = day ? null : firstWay(printed);
  const asked = first ? digitsOf(printed) : undefined;
  return { rank, row, day, ...(!day && { first }), ...(asked && { printed: asked }) };
};
/** A date as a row's line prints one: no part of a number ("0.60-1.20" holds none). */
const PRINTED_DATE = () => new RegExp(`(?<![\\d.,])${DATE}(?![.,]?\\d)`, "g");
/**
 * The one day a row's own line prints in a date that reads two ways, the first it may be; null with none, or
 * with two that differ.
 */
const ownFirst = (source: string, order: DateOrder) => {
  const days = new Map(
    [...foldLine(source).matchAll(PRINTED_DATE())].flatMap(([printed]) => {
      const first = labDay(printed, foreignDates, order) === null ? firstWay(printed) : null;
      return first ? [[first, digitsOf(printed)] as const] : [];
    }),
  );
  const [one] = [...days];
  return days.size === 1 && one ? { day: one[0], printed: one[1] } : null;
};
/** Every day a row's own line prints in a date that reads two ways, each the first it may be. */
const ownTwoWay = (source: string, order: DateOrder) =>
  [...foldLine(source).matchAll(PRINTED_DATE())].flatMap(([printed]) =>
    labDay(printed, foreignDates, order) === null ? (firstWay(printed) ?? []) : [],
  );

/**
 * The dates the page names as the report's, each with how sure its name is and the row it stands in: a name
 * with its date after it on the line, or over it in the row below. A date nothing names is nobody's: never the
 * birth date, never when the page was printed.
 */
function datesIn(rows: readonly PageRow[]): Dated[] {
  const found: Dated[] = [];
  rows.forEach((row, at) => {
    const order = orderOf(row);
    const cells = row.cells.map((cell) => foldLine(cell.text));
    const line = cells.join(" ");
    DATED_NAMES.forEach((names, rank) => {
      for (const { pattern, named, alone, label: labelled } of names) {
        // On the line: the name, then its date. A bare "date" only at a cell's start, where it is the whole name.
        // Every such date counts: two on one line are two days, as on two lines.
        const inLines =
          rank < 2 ? [...line.matchAll(named)] : cells.flatMap((cell) => [...cell.matchAll(alone)]);
        for (const inLine of inLines) {
          // "Next test date", "Last collected": the words before the name say it is another day's.
          // Only the words right before it: what stands before another label's date is that label's.
          if (NOT_THE_DAY.test(inLine.input.slice(0, inLine.index + 1).replace(/^.*\d/, ""))) continue;
          // A word for the taking in small letters inside other words ("compared with specimen collected
          // 01/15/2026") names no day. One written as a label does, wherever it stands on its line: a
          // capital first, its date right after it ("Status: Final Collected 03/04/2026"). So does one that
          // starts its cell, follows a date or a number, or has a colon before its date.
          const starts = inLine.index + (/^\p{L}/u.test(inLine[0]) ? 0 : 1);
          const before = inLine.input.slice(0, starts).trim();
          const raw = lower(row.text);
          const dated = raw.indexOf(inLine[1]!);
          const cased = row.text.normalize("NFD").replace(/\p{M}/gu, "").replace(/\s+/g, " ");
          const words = (dated > 0 ? cased.slice(0, dated) : "").replace(/[\s:.-]+$/, "").split(" ");
          const label = [1, 2, 3, 4, 5, 6].some((count) => {
            const last = words.slice(-count).join(" ");
            return /^\p{Lu}/u.test(last) && labelled.test(foldLine(last));
          });
          const placed =
            label ||
            !before ||
            /(?:\d|\b[ap]m)$/.test(before) ||
            cells.some((_, k) => cells.slice(0, k).join(" ").trim() === before) ||
            (dated > 0 && /:\s*$/.test(raw.slice(0, dated)));
          // A month's name with a time right after it has no year: the hour is none ("4 Mar 08:15").
          const timed = new RegExp(`(?:${MONTH_NAME})\\.? \\d{1,2}:\\d{2}`).test(raw);
          if (rank > 0 || placed)
            found.push(timed ? { rank, row: at, day: null } : datedAs(rank, at, inLine[1]!, order));
        }
        if (inLines.length) continue;
        // In a row of names: its date is the cell under it. A table's header names a column, not the page's day.
        if (tableOf(row)) continue;
        // A label and its date stand on one page: the line over or under the page's edge is no part of it.
        const below = pageOn(rows[at + 1]) === pageOn(row) ? rows[at + 1] : undefined;
        const above = at > 0 && pageOn(rows[at - 1]) === pageOn(row) ? rows[at - 1] : undefined;
        // Labels in a stack over their values in a stack ("DOB:" / "Collected:" / a date / a date), and a row
        // of labels over fewer values: nothing says which date is whose.
        const over = above?.cells.length === 1 ? foldLine(above.text) : "";
        const stacked =
          cells.length === 1 &&
          !!over &&
          !/\d/.test(over) &&
          (/:$/.test(above!.text.trim()) || NOT_THE_DAY.test(over) || /\b(?:date|fecha)\b/.test(over));
        if (stacked || (below && below.cells.length < cells.length)) continue;
        cells.forEach((cell, i) => {
          if (!below || !new RegExp(`^(?:${pattern})[ :.]*$`).test(cell)) return;
          const place = row.places[i]!;
          // The cell that stands under it most: a wide value under the label before it runs under this one too.
          const shared = (k: number) =>
            Math.min(below.places[k]!.right, place.right) - Math.max(below.places[k]!.left, place.left);
          const most = below.cells.reduce((best, _, k) => (shared(k) > shared(best) ? k : best), 0);
          const under = shared(most) > 0 ? below.cells[most] : undefined;
          const date = under && new RegExp(`^${DATE}`).exec(foldLine(under.text));
          // A cell with two dates in it holds another label's too: nothing says which is this one's.
          const merged = under && [...foldLine(under.text).matchAll(new RegExp(DATE, "g"))].length > 1;
          if (date && !merged) found.push(datedAs(rank, at, date[0], order));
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
      found.push(datedAs(DATE_NAMES.length, at, heading[1]!, orderOf(row)));
  });
  return found;
}

const NOT_THE_DAY =
  /\b(?:birth|dob|born|nacimiento|nac|printed|print|impreso|impresion|page|pagina|fax|sent|enviado|received|recibido|expires|vence|ordered|solicitado|age|edad|since|desde|next|proxima|proximo|due|appointment|cita|last|previous|prior|baseline|basal|anterior|ultima|ultimo|policy|revised|revision|version|effective|medicare|updated|issued|valid|renewal|scheduled|follow|copyright|form|expected|repeat|requested|planned|future|pending|to be|previously|not|re|recommended|medication|dose|vitals|x-ray|xray|photo|vaccine|copay|payment|balance|pregnancy|eye|insurance|physical)\b/;

// ---------------------------------------------------------------------------
// Cells
// ---------------------------------------------------------------------------

const NUMBER = String.raw`[-+]?(?:\d[\d.,]*\d|\d|\.\d+)`;
const COMPARED = String.raw`(?:[<>≤≥]\s?=?\s?)?${NUMBER}`;
/** A result that is a number or a range, or a dipstick's ("2+"), and nothing else. */
const NUMBER_ALONE = new RegExp(String.raw`^${COMPARED}\s*(?:\+|[-–]\s*${NUMBER})?$`);

/** A cell that says nothing: a dash, "N/A". */
const EMPTY = /^(?:[-–—.]*|n\/?a|none|ninguno)$/i;

const FLAGS: readonly (readonly ["high" | "low" | "abnormal" | "none", RegExp])[] = [
  [
    "high",
    /^(?:h|hh|hi|high|h h|ch|c h|critical high|high critical|panic high|high panic|above|above range|above high(?: normal)?|alto|alta|elevado|elevada|↑|↑↑)$/,
  ],
  [
    "low",
    /^(?:l|ll|lo|low|l l|cl|c l|critical low|low critical|panic low|low panic|below|below range|below low(?: normal)?|bajo|baja|↓|↓↓)$/,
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
): "high" | "low" | "abnormal" | "none" | "unknown" | undefined {
  const said = text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[()[\]]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (EMPTY.test(said)) return "none";
  // What the page's own legend says a mark means comes first ("H = Abnormal").
  const own = pageLegend?.get(said);
  // A mark the legend gives another meaning ("* sent to an outside lab", "* see comment", a banner's star) is
  // no flag to save, and nothing proves the value in range either: kept in its line, in doubt, never guessed.
  if (own) return own === "note" ? "unknown" : own;
  // A mark of signs nobody explains means something, and nothing says what: kept, in doubt, never guessed.
  if (UNEXPLAINED.test(said)) return "unknown";
  if (spanish && (said === "a" || said === "b")) return said === "a" ? "high" : "low";
  return FLAGS.find(([, pattern]) => pattern.test(said))?.[0];
}

type Flag = "high" | "low" | "abnormal";
/** A mark made of signs that has no meaning of its own: only a page's legend says what it is. */
const SIGNS = String.raw`(?:[\^#†‡§~+]{1,2}|>>|<<)`;
const UNEXPLAINED = new RegExp(`^${SIGNS}$`);
/** Every mark made of signs, the star and the arrows too. */
const SIGN = String.raw`(?:[*!↑↓\^#†‡§~+]{1,2}|>>|<<)`;
/** What a legend's words say a sign means, where they aren't a flag's own word. */
const MEANS: readonly (readonly [Flag, RegExp])[] = [
  // A word of direction says so only of the range ("above the interval"): "see comment below", "under
  // review" and "over the counter" say nothing of the value.
  [
    "high",
    /\b(?:above|over|higher than|encima|superior|mayor)(?: (?:the|of|del?|al?|la|el|que|normal|reference|expected))* (?:range|ranges|limits?|interval|normal|reference|rango|intervalo|limites?|referencia|valor|valores)\b/,
  ],
  [
    "low",
    /\b(?:below|under|lower than|debajo|inferior|menor)(?: (?:the|of|del?|al?|la|el|que|normal|reference|expected))* (?:range|ranges|limits?|interval|normal|reference|rango|intervalo|limites?|referencia|valor|valores)\b/,
  ],
  // "Outside" alone says nothing of the value: "sent to an outside lab" is a note.
  [
    "abnormal",
    /\b(?:abnormal|anormal|alterado|alterada|(?:out of|outside)(?: (?:the|of|normal|reference|expected))* (?:range|ranges|limits?|interval|normal|reference)|fuera del? (?:rango|intervalo|limites?|referencia|lo normal|los valores))\b/,
  ],
];
/**
 * What a legend's words say a mark means: a flag by a flag's own words ("abnormal", "indicates a critical
 * value", "below the range"), else `note`, whatever the words (a lab it was sent to, a comment to see, a
 * banner, words nobody reads).
 */
const meant = (said: string): Flag | "note" => {
  const words = said
    .replace(/^(?:(?:indicates|denotes|means|marks|is|indica|significa) )?(?:(?:an?|the|un|una|el|la) )?/, "")
    .replace(/ (?:results?|values?|flags?|resultados?|valor|valores)\b.*$/, "")
    .trim();
  const flag = FLAGS.find(([, pattern]) => pattern.test(words))?.[0];
  if (flag && flag !== "none") return flag;
  if (/^(?:critical|panic|critico|alert|flagged)\b/.test(words)) return "abnormal";
  return MEANS.find(([, pattern]) => pattern.test(said))?.[0] ?? "note";
};
/** A letter a report flags a value with: one a legend gives another meaning ("C = Corrected") is no flag. */
const FLAG_LETTER = /^(?:h|hh|l|ll|a|aa|c|ch|cl)$/;

/**
 * The marks the page being read explains itself, each with what it says it means: a flag, or `note` for
 * anything else ("sent to an outside lab"). Set for the length of one read.
 */
let pageLegend: ReadonlyMap<string, Flag | "note"> | undefined;
/**
 * Each page's own legend, by its number. `pageLegend` is the one of the row being read, and only while it is
 * read: set at each row of the main reading, in `push` and in `byLegend`, each putting back what it found, and
 * none between them. So no row is ever read by the legend of the page read last.
 */
let legends: ReadonlyMap<number, ReadonlyMap<string, Flag | "note"> | undefined> | undefined;
const LEGEND =
  /(?:^|[\s,;:(])([a-z*!↑↓]{1,2})\s?[=:]\s?([a-z ]+?)(?=\s*(?:[,;.)]|$|\s[a-z*!↑↓]{1,2}\s?[=:]))/g;
const SIGN_LEGEND = new RegExp(
  `(?:^|[\\s,;(])(${SIGN})\\s?[=:]?\\s?([a-z][a-z ]*?)(?=\\s*(?:[,;.)]|$|\\s${SIGN}(?:\\s|$)))`,
  "g",
);
/**
 * A page's legend of flags: a line with no number that says what a mark means, a letter or two with "=" or
 * ":" after it ("H = High"), or a sign with its words after it ("* sent out", ">> above the interval").
 */
function legendOf(rows: readonly PageRow[]): ReadonlyMap<string, Flag | "note"> | undefined {
  const legend = new Map<string, Flag | "note">();
  for (const row of rows) {
    const line = row.text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/\s+/g, " ");
    // A sign's legend starts its line with the sign, whatever follows (an address has numbers): a row with a
    // sign in a cell explains nothing. A sign among letters' meanings ("H = High * = sent out") is explained too.
    const signed = new RegExp(`^\\s*${SIGN}[\\s=:]`).test(line);
    if (/\d/.test(line) && !signed) continue;
    let lettered = false;
    if (!/\d/.test(line))
      for (const [, mark, meaning] of line.matchAll(LEGEND)) {
        if (FLAGS.find(([, pattern]) => pattern.test(meaning!.trim()))?.[0] === "none") continue;
        const flag = meant(meaning!.trim());
        if (flag === "note" && !FLAG_LETTER.test(mark!)) continue;
        legend.set(mark!, flag);
        lettered ||= flag !== "note";
      }
    if (!signed && !lettered) continue;
    for (const [, mark, meaning] of line.matchAll(SIGN_LEGEND)) {
      legend.set(mark!, meant(meaning!.trim()));
    }
  }
  return legend.size ? legend : undefined;
}

/** A mark a report prints straight after a value: capital letters or stars only, so that no word is taken for one. */
const MARK =
  /^\(?(?:H{1,2}|L{1,2}|A|\*{1,2}|↑{1,2}|↓{1,2}|[\^#†‡§~+]{1,2}|>>|<<|High|Low|Abnormal|HIGH|LOW|ABNORMAL|Alto|Bajo|ALTO|BAJO)\)?$/;

/** A flag's whole word after a value, in any case: never a unit. */
const FLAG_WORD =
  /^(?:high|low|abnormal|normal|alto|alta|bajo|baja|anormal|elevado|elevada|critical|critico)$/i;

/**
 * An H alone beside a value: the flag, never a unit. In a bracket on both sides or on none; a camera's text gives
 * a printed box as two that differ ("(H]"). An L may be a litre.
 */
const LONE_H = /^(?:H|[([]H[)\]])$/;
/** That H, or one with half a bracket, which is no flag: "mg/(24 H)". */
const ANY_H = /^[([]?H[)\]]?$/;
/** A unit that stops short of its end ("mL /", "mg/24", "mg per"): an H after it is that end, its hour. */
const OPEN_UNIT = /(?:\/|(?:^|[\s/([])(?:\d+|per|por))$/i;
/**
 * Whether the word at `k` is a flag's mark, among the words printed after a value. Every place that takes a mark
 * asks here, for an H may be a unit's hour ("mg/24 H", "mL / H").
 */
function isMark(words: readonly string[], k: number): boolean {
  const word = words[k]!;
  if (!ANY_H.test(word)) return MARK.test(word);
  return LONE_H.test(word) && !OPEN_UNIT.test(words.slice(0, k).join(" "));
}
/** What is printed where a unit stands, parted from an H alone there ("H mg/dL", "H"): the unit, and the flag. */
function partFlag(printed: string, spanish: boolean): { unit: string; flag?: ReturnType<typeof labFlagOf> } {
  const words = printed.trim().split(/\s+/);
  const isFlag = (word: string, k: number) => LONE_H.test(word) && isMark(words, k);
  if (!words.some(isFlag)) return { unit: printed };
  return { unit: words.filter((word, k) => !isFlag(word, k)).join(" "), flag: labFlagOf("H", spanish) };
}

/** The most words a unit is. */
const UNIT_WORDS = 3;

/**
 * A flag said in two or three words among what stands after a value, in brackets or not ("Out of range",
 * "(Below range)"): the flag, and the words without it. Null with none. One word is a mark's own business.
 */
function flagPhrase(
  words: readonly string[],
  spanish: boolean,
): { flag: NonNullable<ReturnType<typeof labFlagOf>>; rest: string[] } | null {
  for (const count of [3, 2])
    for (let at = 0; at + count <= words.length; at++) {
      const said = words.slice(at, at + count);
      // Words only, with at most a bracket round them all: no unit's stroke, no number.
      if (!/^\(?\p{L}+$/u.test(said[0]!) || !said.slice(1).every((word) => /^\p{L}+\)?$/u.test(word)))
        continue;
      if (ANY_H.test(said[0]!) && !isMark(words, at)) continue;
      const flag = labFlagOf(said.join(" "), spanish);
      if (flag) return { flag, rest: [...words.slice(0, at), ...words.slice(at + count)] };
    }
  return null;
}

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
  if (GLUED_MARK.test(glued) || GLUED_UNIT.test(glued)) return { value, rest: `${glued} ${rest}`.trim() };
  return { value: `${value}${glued}`, rest, whole: true };
}

/**
 * A result cell: the value as printed ("131", "<5", "Negative"), and what a report prints after it in the same
 * cell, a flag's mark and the unit. `over`: words are left that are neither.
 */
function resultOf(text: string, spanish: boolean): ResultRead {
  const said = text.trim().replace(/\s+/g, " ");
  // A grade or a titer is a value whole ("2+", "1:160"), with at most a flag's mark after it.
  const grade = QUALITATIVE.exec(said);
  const graded =
    grade &&
    said
      .slice(grade[0].length)
      .split(" ")
      .filter(Boolean)
      .every((_, k, words) => isMark(words, k))
      ? { value: grade[0], rest: said.slice(grade[0].length).trim() }
      : null;
  const number: ReturnType<typeof numberAt> = graded ?? numberAt(said);
  const words = (number ? number.rest : said).split(" ").filter(Boolean);
  const read: ResultRead = { result: number ? number.value : said };
  if (number?.mended) read.mended = true;
  if (number?.whole) read.over = true;
  if (!number) {
    // Words: only a mark that ends them is taken off.
    const last = words.at(-1)!;
    // A flag's word too, after a result's word whole: "Trace Abnormal". After other words it may be theirs.
    if (
      words.length > 1 &&
      isMark(words, words.length - 1) &&
      (!/^(?:High|Low|Abnormal|HIGH|LOW|ABNORMAL|Alto|Bajo|ALTO|BAJO)$/.test(last) ||
        isWhole(RESULT_WORDS, words.slice(0, -1).join(" ")))
    ) {
      const flag = labFlagOf(last, spanish);
      if (flag && flag !== "none") return { result: words.slice(0, -1).join(" "), flag };
    }
    return read;
  }
  const unit: string[] = [];
  const phrase = flagPhrase(words, spanish);
  if (phrase && phrase.flag !== "none") read.flag = phrase.flag;
  const all = phrase ? phrase.rest : words;
  for (const [k, word] of all.entries()) {
    const flag = !read.flag && !phrase && isMark(all, k) ? labFlagOf(word, spanish) : undefined;
    if (flag && flag !== "none") read.flag = flag;
    else if (LONE_H.test(word) && isMark(all, k)) {
      // The flag said again, or another one: for a look, and no unit either way.
      if (labFlagOf(word, spanish) !== read.flag) read.over = true;
    } else unit.push(word);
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

/** A result's word beside the date in one heading, folded: "result 12 01 2026", "12 01 2026 resultado". */
const RESULT_DATED =
  /^(?:results?|values?|resultados?|valor(?:es)?) (?=\d|[a-z]+ \d)|(?<=\d) (?:results?|values?|resultados?|valor(?:es)?)$/;
/** A column's heading that is a date, folded: the day its values were taken ("12 01 2026", "dec 1 2026"). */
const DATE_ONLY_HEAD =
  /^(?:\d{1,2} \d{1,2} (?:\d{4}|\d{2})|\d{4} \d{1,2} \d{1,2}|\d{1,2} (?:de )?[a-z]{3,10}(?: de)? \d{4}|\d{1,2} [a-z]{3,10} \d{2}|[a-z]{3,10} \d{1,2} \d{4})$/;
const DATE_HEAD = { test: (head: string) => DATE_ONLY_HEAD.test(head.replace(RESULT_DATED, "")) };

/** A heading of the names' column, folded. */
const NAME_HEAD =
  /^(?:tests?|test names?|name|analytes?|components?|description|exam|examination|procedure|lab tests?|test description|investigation|parameter|determination|measurement|measure|marker|biomarker|marcador|prueba|pruebas|examen|examenes|analisis|estudio|parametro|determinacion|analito|componente|nombre|descripcion|nombre de la prueba|nombre del examen)$/;
const HEADS: Heads<Column> = [
  ["name", NAME_HEAD],
  [
    "result",
    /^(?:results?|value|values|your value|your result|result value|observed value|observation|current|current result|current value|current result and flag|result and flag|resultado|resultados|valor|valor obtenido|su resultado|su valor)$/,
  ],
  [
    "flag",
    /^(?:flags?|abn|abnormal|abnormal flag|indicator|alert|h l|out of range|bandera|indicador|alerta|fuera de rango)$/,
  ],
  ["date", DATE_HEAD],
  [
    "previous",
    /^(?:(?:previous|prior|last|earlier)(?: (?:result|results|value|values))?(?: and date)?|(?:resultado |valor )?(?:anterior|previo))$/,
  ],
  ["unit", /^(?:units?|uom|units? of measure|unidad|unidades|unidad de medida|uds)$/],
  // Where the test was run: no part of its value.
  ["apart", /^(?:lab|labs|site|performing (?:lab|site)|performed (?:at|by)|location|loc|laboratorio|sede)$/],
  [
    "range",
    /^(?:(?:reference|ref|normal|standard|expected|biological reference) (?:range|ranges|interval|intervals|value|values|limits)|reference|ref|range|normal|expected|limits|target|goal|(?:target|goal|desired|optimal) (?:range|value|values)|objetivo|meta|valor(?:es)? de referencia|rango de referencia|rango|intervalo de referencia|referencia|valores normales|rango normal|intervalo biologico de referencia)$/,
  ],
];
const SPANISH_HEAD =
  /\b(?:prueba|pruebas|examen|examenes|analisis|estudio|parametro|determinacion|analito|componente|nombre|descripcion|resultado|resultados|valor|valores|unidad|unidades|uds|referencia|rango|intervalo|bandera|indicador|alerta)\b/;

const RANGE_HEAD = HEADS.find(([kind]) => kind === "range")![1];
/** A table of values has the test's name and its value, under "Result" or under a date a column. */
const isLabTable = (kinds: readonly Column[]) =>
  kinds.includes("name") && (kinds.includes("result") || kinds.includes("date"));

/**
 * Columns of a lab's own that say nothing of the value, each with the only cells that are set apart there: a
 * lab's code (a letter or more with a number, "2951-2", "001453"), a result that is in, and how it was measured.
 * Anything else under such a heading is left unread, for a look: "Pending", a flag, or a number that may be the
 * result of a row that stands shifted.
 */
const SET_APART: readonly (readonly [head: RegExp, cell: RegExp])[] = [
  [
    /^(?:(?:test |order |lab )?code|loinc(?: code)?|cpt(?: code)?|codigo(?: de prueba)?)$/,
    /^(?:[a-z]{1,5}-?\d{2,6}|0\d{3,7}|\d{3,5}-\d)$/,
  ],
  [/^(?:(?:result |test )?status|estado|estatus)$/, new RegExp(`^(?:${STATUS_CELLS.join("|")})$`)],
  [
    /^(?:(?:test )?method(?:ology)?|technique|metodo|metodologia|tecnica)$/,
    /^(?:immunoassay|immunoturbidimetric|enzymatic|colorimetric|enzymatic colorimetric|hplc|calculated|calculation|electrode|ion selective electrode|ise|photometric|spectrophotometry|turbidimetric|nephelometry|chemiluminescence|eclia|clia|elisa|pcr|lc-ms\/ms|flow cytometry|microscopy|automated|hexokinase|jaffe|kinetic|inmunoensayo|enzimatico|colorimetrico|calculado|quimioluminiscencia)$/,
  ],
];
const isSetApart = (head: string, cell: string) =>
  SET_APART.some(([heads, cells]) => heads.test(head) && cells.test(fold(cell).toLowerCase()));

type Table = {
  columns: PageColumn<Column>[];
  spanish: boolean;
  /** The day each date column's heading says, when its order is certain. */
  days: Map<PageColumn<Column>, string | null>;
  /** The names' column has a heading nobody knows: its rows are for a look. */
  unnamed?: boolean;
  /**
   * Its date columns whose heads read two ways where nothing says which, each with its date as printed: "" where
   * it is in doubt and nothing is asked by it. A column whose head reads one way ("4 Mar 2026") is sure beside
   * them.
   */
  asksDays?: ReadonlyMap<PageColumn<Column>, string>;
  /** Each date column's date as its heading prints it. */
  heads: ReadonlyMap<PageColumn<Column>, string>;
  /** The day the page names for its column of earlier results ("Previous results of 18 Mar 2026"). */
  previousDay?: string;
  /**
   * The header's own second line names the range ("Reference Interval" alone under the headings, in a table
   * with no range's column): each row's range stands alone on the line under it.
   */
  rangeUnder?: true;
  /** Where the heading "Out Of Range" stands, in a table that parts its results in two columns by it. */
  outOf?: PagePlace;
};

/** A line that names the day of a table's earlier results and nothing else: the word, then its date. */
const PREVIOUS_DAY = new RegExp(
  `^(?:previous|prior|last|earlier|anterior(?:es)?|previos?)(?: (?:results?|values?|tests?|labs?|resultados?|valores))?(?: (?:of|from|on|dated|date|collected|del?|el))*[ :.-]*(${DATE})$`,
  "u",
);
/**
 * The one day a page names for earlier results, in a line over or under a table that is no row of it: null
 * with none, with two that differ, or with one whose order can't be told.
 */
function previousDayOf(rows: readonly PageRow[]): string | null {
  const days = new Set(
    rows.flatMap((row) => {
      const named = row.cells.length <= 2 ? PREVIOUS_DAY.exec(foldLine(row.text)) : null;
      return named ? [labDay(named[1]!, foreignDates, orderOf(row))] : [];
    }),
  );
  return days.size === 1 ? [...days][0]! : null;
}

/** A date all in digits as it reads in one order alone: null where that order can't be meant. */
const strictDay = (head: string, order: DateWay) => {
  // A year first or a month's name reads one way whatever the order.
  const digits = /^(\d{1,2})[-/.](\d{1,2})[-/.]\d+$/.exec(head);
  // Asked of the digits, not of `daysOf`: "25-02-25" is one day both ways, and runs with its neighbours in both.
  if (digits && order === "ymd") {
    const [, year, month, date] = /^(\d{2})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(head) ?? [];
    return year && Number(year) > 12 ? day(2000 + Number(year), Number(month), date!) : null;
  }
  const month = digits ? Number(digits[order === "us" ? 1 : 2]) : 1;
  return month > 12 ? null : labDay(head, false, order);
};
/**
 * The order a table's date columns are written in, where their heads read two ways and the page says none:
 * month first, as a U.S. report writes them, unless time speaks against it: three columns or more that run
 * in no time order month first (old to new or new to old). Then day first, or the year first, where they run in
 * order so and not the other way too, else nothing proves it (null). `byTime`: the columns' own time order proves it, whatever else was scanned.
 */
function columnOrder(heads: readonly string[]): { order: DateOrder; byTime: boolean } {
  const runs = (order: DateWay) => {
    const days = heads.map((head) => strictDay(head, order));
    return (
      days.every(Boolean) &&
      (days.every((day, i) => !i || day! > days[i - 1]!) || days.every((day, i) => !i || day! < days[i - 1]!))
    );
  };
  const [us, dmy, ymd] = [runs("us"), runs("dmy"), runs("ymd")];
  if (heads.length < 3 || us) return { order: "us", byTime: heads.length >= 3 && us && !dmy };
  const one = dmy === ymd ? null : dmy ? ("dmy" as const) : ("ymd" as const);
  return { order: one, byTime: !!one };
}

/** Dates a column with no heading known for the tests' names: the first column, under a word nobody knows. */
const isDatesTable = (kinds: readonly Column[]) =>
  !kinds.includes("name") && !kinds.includes("result") && kinds.filter((kind) => kind === "date").length >= 2;

/**
 * A header that parts the result in two columns, "In Range" beside "Out Of Range": the value stands in one of
 * them, and which one says only what its flag says again. The two are one column of results, as wide as both.
 * `joined` says which way round they stood: "In Range" first is the `usual` one.
 */
const oneResult = (row: PageRow): { row: PageRow; joined?: "usual" | "flipped" } => {
  const heads = row.cells.map((cell) => foldHead(cell.text));
  const at = heads.findIndex(
    (head, i) => IN_RANGE_HEAD.test(head) && OUT_OF_RANGE_HEAD.test(heads[i + 1] ?? ""),
  );
  const flipped = heads.findIndex(
    (head, i) => OUT_OF_RANGE_HEAD.test(head) && IN_RANGE_HEAD.test(heads[i + 1] ?? ""),
  );
  const first = at >= 0 ? at : flipped;
  if (first < 0 || !row.places[first] || !row.places[first + 1]) return { row };
  const [left, right] = [row.places[first], row.places[first + 1]!];
  const place = {
    top: Math.min(left.top, right.top),
    bottom: Math.max(left.bottom, right.bottom),
    left: left.left,
    right: right.right,
  };
  const cells = [
    ...row.cells.slice(0, first),
    { ...row.cells[first]!, text: "Result" },
    ...row.cells.slice(first + 2),
  ];
  return {
    row: {
      ...row,
      cells,
      text: cells.map((cell) => cell.text).join(" "),
      places: [...row.places.slice(0, first), place, ...row.places.slice(first + 2)],
    },
    joined: at >= 0 ? "usual" : "flipped",
  };
};
const IN_RANGE_HEAD = /^(?:in range|within range|dentro de rango)$/;
const OUT_OF_RANGE_HEAD = /^(?:out of range|outside range|fuera de rango)$/;

const tableOf = (printed: PageRow): Table | null => {
  const { row, joined } = oneResult(printed);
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
  // A result's column made of two, "In Range" then "Out Of Range", is how a common lab prints: read as one.
  // The odd ones are this reader's guess, filled and for a look: the two the other way round, or beside a
  // result's column of the table's own, or of a day's: which half a value stood in flags the row's own
  // result, and would flag a dated one beside it too.
  if (
    joined &&
    (joined === "flipped" || columns.filter(({ kind }) => kind === "result" || kind === "date").length > 1)
  )
    unnamed = true;
  // A word that is no month under a date's shape is no date: "test 1 2026" is a heading nobody knows.
  const spanish = columns.some(({ head }) => SPANISH_HEAD.test(head));
  const dated = columns
    .filter(({ kind }) => kind === "date")
    .map(
      (column) =>
        [
          column,
          column.head
            .replace(RESULT_DATED, "")
            .replace(/^(\d+) (\d+) (\d+)$/, "$1/$2/$3")
            .replace(/^(\d+) ([a-z]+) (\d{2})$/, "$1-$2-$3"),
        ] as const,
    );
  // As its heading prints it: a heading is compared with its marks gone, and the review quotes the page.
  const printedHead = (column: PageColumn<Column>, head: string) =>
    /(?<!\d)\d{1,2}([-/.])\d{1,2}\1(?:\d{4}|\d{2})(?!\d)/.exec(
      row.cells[row.places.indexOf(column.place)]?.text ?? "",
    )?.[0] ?? head;
  // Heads that read two ways are read as the report says, else as the columns themselves prove; with neither
  // they keep the day read month first, in doubt (a pick for the page would put every column on one day).
  const twoWay = dated.some(([, head]) => firstWay(head));
  const saidOrder = orderOf(row);
  const proved = twoWay && !saidOrder ? columnOrder(dated.map(([, head]) => head)) : null;
  // Where what was scanned shows another order may be meant, month first is nobody's to assume: only what
  // the page says or the columns' own time order proves. An unproved head gives no day there, as any date.
  const foreign = foreignDates || spanish;
  const order = saidOrder ?? (proved && (!foreign || proved.byTime) ? proved.order : null);
  const days = new Map(
    dated.map(([column, head]) => [column, order ? labDay(head, false, order) : labDay(head, foreign, null)]),
  );
  // A head the order in hand settles is sure; any other that may be two days asks which.
  const asksDays = new Map(
    dated.flatMap(([column, head]) => {
      const day = days.get(column) ?? null;
      if (!firstWay(head) || (order && day)) return [];
      // Where another column's day is the same (one that reads one way, or this date turned round),
      // nothing is asked by the head: the two would be told apart by nothing. In doubt as it is.
      const shared = !!day && dated.some(([other]) => other !== column && days.get(other) === day);
      return [[column, shared ? "" : printedHead(column, head)] as const];
    }),
  );
  // Where the result's column is two, the part under "Out Of Range" says of a value in it what a flag would.
  const outAt = printed.cells.findIndex((cell) => OUT_OF_RANGE_HEAD.test(foldHead(cell.text)));
  const outOf = row !== printed && outAt >= 0 ? printed.places[outAt] : undefined;
  return {
    columns,
    spanish,
    days,
    heads: new Map(dated.map(([column, head]) => [column, printedHead(column, head)])),
    ...(unnamed && { unnamed }),
    ...(asksDays.size && { asksDays }),
    ...(outOf && { outOf }),
  };
};

/** What stands where a test's name would but is none: the patient's block, the lab's, a footer, a comment. */
const NOT_A_TEST =
  /^(?:page|pagina|pag) \d|\b(?:patient|paciente|dob|date of birth|fecha de nacimiento|born|address|direccion|domicilio|phone|telefono|tel|fax|physician|doctor|dr|dra|medico|provider|ordering|ordered by|solicitante|collected|collection (?:time|date)|draw (?:time|date)|time (?:drawn|collected)|(?:time of )?last dose(?: time)?|hora de (?:toma|recoleccion)|received|reported|printed|impreso|specimen|accession|director|clia|mrn|account|report status|laboratory|laboratorio|comments?|notes?|notas?|comentarios?|observaciones|interpretation|disclaimer|signature|firma|end of report|fin del informe|continued|continua|www|http|https)\b/;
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

/** Words that compare open a range said in words ("Below 100 is normal"), never a test's name. */
const COMPARES_FIRST =
  /^(?:below|above|under|over|less than|greater than|more than|up to|at least|at most|menor|mayor|menos de|mas de|hasta)$/;
/** A button's or a menu's word, whole: a page's own furniture, never a test's name. */
const CHROME =
  /^(?:share|download|print|export|email|save|close|cancel|back|next|previous page|next page|help|menu|home|sign out|log out|logout|view|view all|view details|details|more|show more|see more|compartir|descargar|imprimir|exportar|guardar|cerrar|cancelar|atras|siguiente|ayuda|inicio|salir|ver mas|ver todo)$/;
const isTest = (name: string) => {
  const said = foldHead(name);
  return (
    !!said &&
    !CHROME.test(said) &&
    /^[\p{L}\p{N}(]/u.test(name.trim()) &&
    // A unit is no name: "mL/min/1.73m2". "A/G" is albumin over globulin, a test on every metabolic panel.
    (!PER_VOLUME.test(name.trim().split(/\s+/)[0]!) || /^a\/g\b/i.test(name.trim())) &&
    !NOT_A_TEST.test(said) &&
    !COMPARES_FIRST.test(said) &&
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
  /** The date its day is read from, as printed. */
  printedDay?: string;
  /** That date where it reads two ways and nothing says which: "" where the day is in doubt and nothing is asked. */
  asks?: string;
  /** The row itself shows a lab value: a unit of a lab's shape, a range or a flag. */
  shown?: boolean;
  /** Cells the table itself sets apart from this value: an earlier result's. */
  apart?: readonly string[];
  /** Values in doubt by name: a name the reader gave in pieces. */
  fields?: readonly LabKey[];
  /** A joined name as its pieces were printed, so that nothing of them counts as unread. */
  pieces?: string;
  /** An earlier result, from the table's own column of them: for a look, as any history is. */
  past?: true;
};

/** A test's name in one word: two of them side by side are two tests ("Sodium Glucose"). */
const KNOWN_TEST =
  /^(?:hemoglobin|hematocrit|platelets?|neutrophils|lymphocytes|monocytes|eosinophils|basophils|sodium|potassium|chloride|bicarbonate|creatinine|glucose|calcium|magnesium|phosphorus|phosphate|albumin|globulin|bilirubin|cholesterol|triglycerides|ferritin|transferrin|fibrinogen|troponin|thyroxine|testosterone|cortisol|hemoglobina|hematocrito|plaquetas|neutrofilos|linfocitos|monocitos|eosinofilos|basofilos|sodio|potasio|cloro|creatinina|glucosa|calcio|magnesio|fosforo|albumina|globulina|bilirrubina|colesterol|trigliceridos|ferritina)$/;

/**
 * Whether a name is no known test's but can only be a listed one misread: a letter off ("Potasium"), or its spaces
 * elsewhere ("Hemo globin A1c").
 */
const nearKnown = (name: string) => !isWhollyTest(name) && nearLabName(name) !== undefined;

/**
 * A lab test that has no unit by its nature, by its name: a ratio, an index, pH. Its name shows a lab's table
 * where no unit can.
 */
const UNITLESS_TEST =
  /\b(?:inr|international normalized ratio|ph|specific gravity|gravedad especifica|densidad|ratio|index|indice|razon|relacion|cociente)\b/;
/** A ratio to creatinine has a unit of its own (mg/g), unitless by no nature; urea's (BUN's) to it has none. */
const isUnitless = (name: string | undefined) =>
  !!name &&
  UNITLESS_TEST.test(foldHead(name)) &&
  (!/\bcreat/.test(foldHead(name)) || /\b(?:bun|urea)\b/.test(foldHead(name)));

/** A unit a lab's value has by its shape, each word of it; a pressure's too on a gas. */
const isShapedUnit = (unit: string, gas = false) =>
  unit.split(/\s+/).every((word) => UNIT_ALONE.test(word) || (gas && /^mmhg$/i.test(word)));

/** Where a value was run, as a lab prints it beside the unit: capitals with a digit or two ("TC1"), or two digits. */
const SITE_CODE = /^(?:[A-Z]{2,4}\d{1,2}|0\d)$/;
/** What looks a site's code and is a test's or a substance's short name. */
const NO_SITE =
  /^(?:H?CO[23]|P?O2|PO4|CD\d+|HB\d*|HGB\d*|PT\d|T[34]|D[23]|B\d+|A1C|HBA1C|IG[AGME]\d?|PSA\d?|C[34]|CA\d+|HLA\w*)$/;
/** A unit with a site's code after it, parted; only from what is a unit by its shape or its name. */
function partSite(printed: string): { unit: string; site?: string } {
  const words = printed.trim().split(/\s+/);
  const rest = words.slice(0, -1).join(" ");
  return words.length > 1 && SITE_CODE.test(words.at(-1)!) && !NO_SITE.test(words.at(-1)!) && isSureUnit(rest)
    ? { unit: rest, site: words.at(-1)! }
    : { unit: printed };
}
/** A cell that holds a range by what is in it: two numbers, a bound, or a result's word. */
const isRangeText = (text: string) =>
  rangeOf(text).low !== undefined ||
  new RegExp(
    `^(?:[<>]\\s?or\\s?=|[<>≤≥]\\s?=?|less than|greater than|up to|under|over)\\s?${NUMBER}(?:\\s+\\S+)?$`,
    "i",
  ).test(text.trim()) ||
  isResultWords(text);
/** A cell that holds a unit by what is in it: each word a unit's by shape or by name, a site's code after it or not. */
const isUnitText = (text: string) => isSureUnit(partSite(text).unit) && !/^[HL]$/.test(text.trim());

/**
 * A table's row read by its columns: one value, or one for each date column that holds one; none for a row that
 * holds no value (a panel's heading, a comment, the page's foot). A cell under a heading nobody knows, or under
 * "Previous result", is read into nothing.
 */
function tableRow(
  row: PageRow,
  { columns, spanish, days, heads, asksDays, unnamed, previousDay, outOf }: Table,
  /** The row's range as it stands alone on the line under it, in a table with no range's column. */
  under?: string,
): TableRead[] {
  const cells = new Map<PageColumn<Column>, string[]>();
  const apart: string[] = [];
  const earlier: string[] = [];
  /** Flags of a lone H printed where a unit stands. */
  const beside: NonNullable<ReturnType<typeof labFlagOf>>[] = [];
  /** Dates alone in a cell under an earlier result's heading: the day that result was taken, printed beside it. */
  const earlierDays: string[] = [];
  let unsure = !!row.unsure || !!unnamed;
  row.cells.forEach((cell, i) => {
    const at = columnAt(columns, row.places[i]!);
    const dateAlone = at?.column.kind === "previous" ? DATE_CELL.exec(foldLine(cell.text)) : null;
    if (dateAlone) earlierDays.push(cell.text.trim());
    // A flag's column with an earlier result's nearer on its left than this result's may be that one's: for a look.
    if (
      at?.column.kind === "flag" &&
      cell.text.trim() &&
      columns
        .slice(0, columns.indexOf(at.column))
        .filter(({ kind }) => kind === "previous" || kind === "result")
        .at(-1)?.kind === "previous"
    )
      unsure = true;
    // An earlier result's cell is set apart by its heading; one under a heading nobody knows is left unread.
    // Where it was run is a short code; words there are left unread.
    if (
      (at?.column.kind === "previous" && isEarlier(cell.text)) ||
      (at?.column.kind === "apart" && /^\S{1,8}$/.test(cell.text.trim())) ||
      (!!at && !at.column.kind && !at.across && isSetApart(at.column.head, cell.text))
    )
      apart.push(cell.text.trim());
    if (at?.column.kind === "previous" && isEarlier(cell.text)) earlier.push(cell.text.trim());
    // A site's code under no heading, or under one nobody knows, is where it was run too.
    if (!at?.column.kind && /^[A-Z]{2,4}\d{1,2}$/.test(cell.text.trim()) && !NO_SITE.test(cell.text.trim()))
      apart.push(cell.text.trim());
    if (!at?.column.kind || at.column.kind === "previous" || at.column.kind === "apart") return;
    cells.set(at.column, [...(cells.get(at.column) ?? []), cell.text.trim()]);
    // A long name runs on under the next heading; any other cell under two may be either's.
    if (at.across && at.column.kind !== "name") unsure = true;
  });
  // An H alone where a unit stands is the value's flag, and the unit is what is left. Told by all the column
  // holds: a page may give one unit in pieces ("mg/24", "H").
  for (const [column, texts] of cells) {
    if (column.kind !== "unit") continue;
    const { unit, flag } = partFlag(texts.join(" "), spanish);
    if (!flag) continue;
    beside.push(flag);
    if (unit) cells.set(column, [unit]);
    else cells.delete(column);
  }
  const under_ = (kind: Column) =>
    [...cells]
      .flatMap(([column, texts]) => (column.kind === kind ? texts : []))
      .join(" ")
      .trim();
  // A cell is what is in it, whatever heading it stands under: a unit's cell never holds a range, nor a
  // range's a unit. A row a paste gave fewer cells than the header has (an empty one dropped) stands shifted,
  // and a report may print its columns in an order its headings don't say. So a unit, a range and a flag
  // told by their content alone go where they belong; one that could be two things stays, for a look.
  const placed = new Map<Column, string>();
  {
    const KINDS = ["flag", "unit", "range"] as const;
    const kindsOf = (text: string): Column[] => [
      ...(isRangeText(text) ? ["range" as const] : []),
      ...(isUnitText(text) ? ["unit" as const] : []),
      ...(labFlagOf(text, spanish) !== undefined ? ["flag" as const] : []),
    ];
    const held = KINDS.flatMap((kind) => {
      const text = under_(kind);
      return text && !EMPTY.test(text) ? [{ kind, text, kinds: kindsOf(text) }] : [];
    });
    const astray = held.filter(({ kind, kinds }) => kinds.length && !kinds.includes(kind));
    if (astray.length) {
      for (const one of held) if (!astray.includes(one)) placed.set(one.kind, one.text);
      for (const kind of KINDS) if (!placed.has(kind)) placed.set(kind, "");
      for (const one of astray) {
        const free = one.kinds.filter((kind) => !placed.get(kind));
        if (free.length === 1) {
          placed.set(free[0]!, one.text);
          // A lone letter under a unit's heading may be a litre or a flag, and a result's word out of its
          // place may be the result itself where the row stands shifted: for a look.
          if (/^[HL]$/.test(one.text) || isResultWords(one.text)) unsure = true;
        } else {
          // Nowhere of its own to go: as its heading says, for a look.
          placed.set(one.kind, [placed.get(one.kind), one.text].filter(Boolean).join(" "));
          unsure = true;
        }
      }
    }
  }
  const said = (kind: Column) => placed.get(kind) ?? under_(kind);
  // A name the reader gave in pieces: joined when that is a listed test's own name, else as read and for a look.
  const pieces = [...cells].flatMap(([column, texts]) => (column.kind === "name" ? texts : []));
  const joined =
    pieces.length > 1 ? ([pieces.join(" "), pieces.join("")].find(isListedLabName) ?? null) : null;
  const split = pieces.length > 1 && !joined;
  const name = joined ?? said("name");
  const range = rangeOf(said("range") || (under ?? ""));
  if (range.unit) {
    // So is one after the range, where some portals print the unit.
    const { unit, flag } = partFlag(range.unit, spanish);
    range.unit = unit || undefined;
    if (flag) beside.push(flag);
  }
  const flagged = said("flag");
  const dated = [...days].flatMap(([column, day]) => {
    const printed = (cells.get(column) ?? []).join(" ").trim();
    const asks = asksDays?.get(column);
    return printed && !EMPTY.test(printed)
      ? [{ printed, day, printedDay: heads.get(column), ...(asks !== undefined && { asks }) }]
      : [];
  });
  // A Result column beside the dates' is this report's value, on the page's day.
  // "None" under Result is what was seen, a value; a dash or "N/A" there is no result.
  // Against a range that starts over nought it is no count of anything seen: no result, as a dash is.
  // So it is against a bound to be over (">30"), and with no range at all.
  const none =
    /^(?:none|ninguno)$/i.test(said("result")) &&
    (range.low !== undefined
      ? // A decimal comma is a point there ("3,9-5,5").
        !(Number(range.low.replace(",", ".")) > 0)
      : // A range printed "None" is one in words, though alone it reads as nothing said.
        /^(?:none|ninguno)\b/i.test((said("range") || (under ?? "")).trim()) ||
        (!!range.rangeText && !OVER_BOUND.test(fold(range.rangeText))));
  const current =
    said("result") && (none || !EMPTY.test(said("result"))) ? [{ printed: said("result") }] : [];
  // An earlier result is a value of its own where the page names the day of the column: a past result.
  const before = earlier.join(" ").trim();
  // Or where its own row prints one date beside it, under the same heading or the next one's ("Previous
  // Result and Date", "PREVIOUS | PREV DATE"): that is the day it was taken, when it reads one way.
  // Only one that reads the same whichever order its numbers stand in, under one earlier column and its
  // date's: nothing else proves whose day it is. The row's own date goes before any the page names.
  const oneDate = earlierDays.length === 1 ? DATE_CELL.exec(foldLine(earlierDays[0]!))![1]! : null;
  // One that reads two ways ("12/02/2025") is read the way the page's own dates prove, where they do.
  const oneWay =
    oneDate && labDay(oneDate, false, "us") === labDay(oneDate, false, "dmy")
      ? "us"
      : (orderOf(row) ?? shownOrders?.get(row.cells[0]?.page ?? 0) ?? null);
  const besideDay =
    oneDate && oneWay && columns.filter(({ kind }) => kind === "previous").length <= 2
      ? labDay(oneDate, false, oneWay)
      : null;
  const pastDay = earlierDays.length ? besideDay : previousDay;
  // Read as that result's day, the date is no cell left unread on the row.
  if (besideDay && before && !EMPTY.test(before)) apart.push(...earlierDays);
  const past =
    pastDay && before && !EMPTY.test(before) ? [{ printed: before, day: pastDay, past: true as const }] : [];
  const printed: { printed: string; day?: string | null; printedDay?: string; asks?: string; past?: true }[] =
    [...current, ...dated, ...past];
  return printed.flatMap((one) => {
    // A test with no result yet is no value.
    if (NO_RESULT.test(one.printed)) return [];
    // A name only its shape refuses, on a row with a number and a range under a lab's header, is no row to drop
    // in silence: it is shown, for a look. What a page says of a person, a body or a history is still nobody's.
    const refused =
      !!name &&
      !isTest(name) &&
      new RegExp(`^${COMPARED}(?![\\d/:])`).test(one.printed) &&
      range.low !== undefined &&
      /\p{L}{2}/u.test(name) &&
      ![NOT_A_TEST, BODY_MEASURE, HISTORY_PART].some((no) => no.test(foldHead(name))) &&
      !isHistoryHeading(name) &&
      !new RegExp(`^${DATE}`).test(foldLine(name));
    if (
      name
        ? !isTest(name) && !refused
        : !new RegExp(`^${COMPARED}\\b`).test(one.printed) || NOT_A_TEST.test(foldHead(row.text))
    )
      return [];
    const result = resultOf(one.printed, spanish);
    // A flag's column beside several dates is none of theirs for certain: only a mark in the cell is taken.
    // Nor an earlier result's: the flag's column is this report's.
    // A value under "Out Of Range" with no mark of its own is out of range by where it stands: abnormal.
    const out =
      !!outOf &&
      !one.past &&
      row.cells.some(
        (_, i) =>
          columnAt(columns, row.places[i]!)?.column.kind === "result" &&
          Math.min(row.places[i]!.right, outOf.right) - Math.max(row.places[i]!.left, outOf.left) > 0 &&
          row.places[i]!.left >= outOf.left - (outOf.right - outOf.left) / 4,
      );
    // So is a letter alone beside the unit or the range, but not one that may end a unit the row has begun.
    const mine = dated.length < 2 && !one.past;
    const open = [result.unit, said("unit"), range.unit].some((begun) => OPEN_UNIT.test(begun ?? ""));
    const lone = mine && !open && current.length + dated.length < 2 ? beside[0] : undefined;
    const printedFlag = flagged && mine ? labFlagOf(flagged, spanish) : result.flag;
    const flag = flagged && mine ? printedFlag : (printedFlag ?? lone ?? (out ? "abnormal" : "none"));
    // One that says another flag than the row's, or that could be any date's, is for a look.
    // So is one that may end the row's unit, whatever the row's own flag says.
    const clash = !one.past && beside.some((said) => open || said !== flag);
    // A site's code printed after the unit is where the test was run, no part of the unit.
    const sited = partSite(said("unit"));
    if (sited.site) apart.push(said("unit"));
    // So is one after the unit a range's cell ends on.
    const ranged_ = partSite(range.unit ?? "");
    if (ranged_.site) apart.push(range.unit!);
    const unit =
      sited.unit && !EMPTY.test(sited.unit) ? sited.unit : (result.unit ?? (ranged_.unit || undefined));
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
    return [
      {
        values,
        // A row that shows nothing of a lab's (no unit of its shape, no range, no flag) may be anything's.
        unsure:
          unsure ||
          refused ||
          !name ||
          !flag ||
          !!result.over ||
          !!result.mended ||
          clash ||
          long ||
          (!shown && !days.size),
        // A date column whose day can't be told gives its value no day: in doubt by it (`push`).
        ...(one.day !== undefined && { day: one.day }),
        ...(one.printedDay && { printedDay: one.printedDay }),
        ...(one.asks !== undefined && { asks: one.asks }),
        shown,
        // What stands apart from this report's value; an earlier result's own row is read from that cell.
        apart: one.past ? current.map(({ printed: now }) => now) : apart,
        ...(one.past && { past: true as const }),
        ...(split && { fields: ["name" as const] }),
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
  /** That date as printed. */
  printedDay?: string;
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
/** A capital H left among a unit's words is its hour ("mg/24 H"): any other is the flag (`isMark`). */
const notLabWord = (word: string, gas = false) =>
  NOT_A_LAB_UNIT.test(word) && !(gas && /^mmhg$/i.test(word)) && word !== "H";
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
): (Values & { over: boolean; proof: boolean; mended: boolean; site?: string }) | null {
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
    // Words that only name the range, in a bracket that closes after it or in none ("(Normal range: 135 -
    // 145 mmol/L)", "Ref: 70-99"): the label's, and the bracket's end is nobody's.
    const labelled = RANGE_NAMED.exec(` ${rest}`);
    // "High normal 3.5 - 5.1" says where in the range the value stands: no flag and a label, so left unread.
    const graded =
      !!labelled &&
      /^\s*(?:normal|normales)\b/i.test(labelled[0]) &&
      /(?:^|\s)(?:high|low|alto|alta|bajo|baja)$/i.test(` ${rest}`.slice(0, labelled.index));
    if (labelled && !graded) {
      rest = ` ${rest}`.slice(0, labelled.index).trim();
      if (/[([]/.test(labelled[0])) after = after.replace(/^([^()[\]]*)[)\]]/, "$1 ").trim();
    }
  } else if (words) {
    // Words after a value in words are its range ("Negative Negative").
    if (rest && isResultWords(rest)) {
      values.rangeText = rest;
      rest = "";
    }
  }
  const unit: string[] = [];
  let [flagged, clash] = [false, false];
  const before = rest.split(" ").filter(Boolean);
  // A unit said again beside the range is the same unit, said once.
  // The same unit in other capitals ("mg/dl" beside "mg/dL") is the same unit.
  const saidBefore = new Set(before.filter((_, k) => !isMark(before, k)).map((word) => word.toLowerCase()));
  // The unit's hour is said again with it; a flag is not.
  const afterWords = after
    .split(" ")
    .filter(Boolean)
    .filter(
      (word, k, words) => !saidBefore.has(word.toLowerCase()) || (LONE_H.test(word) && isMark(words, k)),
    );
  // A flag in a phrase: "Out of range", "(Below range)".
  const phrase = flagPhrase([...before, ...afterWords], spanish);
  if (phrase) {
    flagged = true;
    if (phrase.flag !== "none") values.flag = phrase.flag;
  }
  const all = phrase ? phrase.rest : [...before, ...afterWords];
  for (const [k, word] of all.entries()) {
    // A flag's mark, or its word in brackets in any case: "(high)".
    const marked =
      isMark(all, k) ||
      FLAG_WORD.test(word) ||
      (!ANY_H.test(word) && /^\(.+\)$/.test(word) && labFlagOf(word, spanish) !== undefined);
    const flag = !values.flag && !flagged && marked ? labFlagOf(word, spanish) : undefined;
    if (flag) {
      flagged = true;
      if (flag !== "none") values.flag = flag;
    } else if (LONE_H.test(word) && isMark(all, k)) {
      // The flag said again, or another one: for a look, and no unit either way.
      clash ||= labFlagOf(word, spanish) !== values.flag;
    } else unit.push(word);
  }
  // After a value in words and its flag, a result's word is the range ("Trace Abnormal Negative"): no unit.
  if (words && !values.rangeText && flagged && unit.length && isResultWords(unit.join(" "))) {
    values.rangeText = unit.join(" ");
    unit.length = 0;
  }
  // A site's code after the unit is where the test was run, no part of the unit.
  // Only at the line's very end: a code between the unit and the range is something else's.
  const ends = said.split(" ").at(-1) === unit.at(-1);
  const site = unit.length > 1 && ends ? partSite(unit.join(" ")).site : undefined;
  if (site) unit.pop();
  const printed = unit.join(" ");
  const over =
    !!number?.whole ||
    (!!printed && (!isLabUnit(printed, gas) || unit.some((word) => new RegExp(`^${NUMBER}$`).test(word))));
  if (printed && !over) values.unit = printed;
  const proof = !!range || flagged || !!values.rangeText;
  // A unit a medicine has is no lab's, and words nothing takes with nothing that shows a lab value: the line
  // is something else.
  // An H in a box is a lab's own mark: such a line is kept, for a look.
  const boxed = all.some((word, k) => word !== "H" && LONE_H.test(word) && isMark(all, k));
  if (!boxed && printed && unit.every((word) => notLabWord(word, gas))) return null;
  if (!boxed && over && (!proof || unit.some((word) => notLabWord(word, gas)))) return null;
  return {
    ...values,
    over: over || clash,
    proof,
    mended: !!number?.mended,
    ...(site && { site: `${printed} ${site}` }),
  };
}

/** A test's name as it ends before its value: no colon, no dots leading across to it. */
const nameEnd = (name: string) => name.replace(/[\s:.·…_-]+$/u, "").trim();

const NO_LABELS: ReadonlySet<string> = new Set();
/** The most words a test's name has on a line with no header to say where it ends. */
const NAME_WORDS = 6;

/** A name with a lone small letter after it: a footnote's mark ("Creatinine a"). */
const FOOTNOTED = /^(.*\p{L}{2}\S*) ([a-z])$/u;
/** A footnote's line: its lone small letter, then its words, a capital first ("a Performed at ..."). */
const FOOTNOTE_LINE = /^([a-z])[).:]?\s+(\p{Lu}.*)$/u;
/**
 * A footnote by its words, where no mark parts its letter from them: a sentence has small words in it
 * ("a Performed at a reference laboratory"). "e Antigen Qualitative" under "Hepatitis B" is a name's end.
 */
const FOOTNOTE_WORDS =
  /^[a-z][).:]\s|\s(?:at|by|in|of|to|the|a|an|see|sent|from|for|is|was|are|not|may|with|en|de|por|ver|del|la|el)\s/;
/** Whether a text is a date, or several, and nothing else. */
const isDates = (text: string) => {
  const line = foldLine(text);
  const rest = line.replace(DATES, "");
  return rest !== line && !/[\p{L}\p{N}]/u.test(rest);
};

/** Whether a text is a report's status, a date beside it or not, and nothing else ("Final 12/13/2026"). */
const isStatus = (text: string) => isReportStatus(foldLine(text).replace(DATES, " "));
/**
 * Whether words over a date, under a row's name, are a heading and not the name's end: a status, or a listed test's
 * whole name ("CREATININE" under "Glucose"), but one that makes a listed test with the name ("A1c" under
 * "Hemoglobin") or is the name's own test in a bracket ("(TSH)" under "Thyroid Stimulating Hormone").
 */
const isHeadingUnder = (words: string, name: string) => {
  if (isStatus(words)) return true;
  if (!isListedLabName(words) || isListedLabName(`${name} ${words}`)) return false;
  return !/^[([]/.test(words) || labTestOf(words) !== labTestOf(name);
};

/** A line that explains the page, and so is no part of a name: a footnote, a legend, the order of its dates. */
const explains = (row: PageRow) =>
  // A footnote by its length: "e Antigen" under "Hepatitis B" is a name's end.
  (FOOTNOTE_LINE.test(row.text.trim()) &&
    row.text.trim().split(/\s+/).length >= 3 &&
    FOOTNOTE_WORDS.test(`${row.text.trim()} `)) ||
  !!legendOf([row]) ||
  saysOrder(row.text);
/** A footnote's line by its star: it names nothing. */
const STARRED = /^\s*\*/;
/**
 * Whether words alone beside a row say its name whole and nothing more: the heading of a panel of one test, or a
 * small table's title. More words may be the name's own ("Urine Creatinine" over "Creatinine"): those ask.
 */
const saysOwn = (words: string, name: string) => !!foldHead(name) && foldHead(words) === foldHead(name);
/** A name that ends on a footnote's sign: a dagger, a star or a raised digit, against it or a space away. */
const FOOT_SIGN = /^(.*[\p{L}0-9)\]])\s*((?:[†‡§*]|[⁰¹²³⁴⁵⁶⁷⁸⁹]+)(?:[,\s]?(?:[†‡§*]|[⁰¹²³⁴⁵⁶⁷⁸⁹]+)){0,2})$/u;
/** A range that is a bound to be over: what is measured there is an amount, never "None". */
const OVER_BOUND =
  /^(?:>|≥|=>|over|above|greater than|more than|at least|mayor|mas de|sobre)|\d\s*(?:\+|(?:or|and|o|y) (?:more|higher|greater|above|over|up|mas|mayor|superior))$/i;
/** A heading of a table that is no lab's: of medicines, vitals, shots, allergies. */
const NOT_LAB_HEAD =
  /^(?:medications?|medicines?|drugs?|dose|dosage|strength|route|frequency|sig|directions|instructions|refills?|quantity|qty|prescriber|pharmacy|vaccines?|immunizations?|vitals?(?: signs?)?|readings?|allerg(?:y|ies|ens?)|reactions?|severity|procedures?|diagnos[ie]s|problems?|conditions?|medicamentos?|dosis|via|frecuencia|vacunas?|alergias?)$/;
/** A raised digit is a footnote's only after a word: after a letter or two ("C³", "CO²", "T⁴") it is the name's. */
const RAISED_IN_NAME = /(?:^|[\s/-])\p{L}{1,2}[⁰¹²³⁴⁵⁶⁷⁸⁹]+$/u;
/** A name, then its range in brackets with or without the unit, then the value: the range printed first. */
const RANGE_FIRST = new RegExp(
  String.raw`^(.*\p{L}.*?)\s*[([]\s*((?:${NUMBER}\s*(?:-|–|—|to)\s*${NUMBER}|(?:[<>≤≥]\s?=?|less than|greater than|up to|under|over)\s?${NUMBER})(?:\s+[^()[\]\d][^()[\]]*)?)\s*[)\]]\s+(\S.*)$`,
  "iu",
);
/** The page a row stands on, and where the rows of the page of row `at` end. */
const pageOn = (row: PageRow | undefined) => row?.cells[0]?.page ?? 0;
const pageEnd = (rows: readonly PageRow[], at: number) => {
  const end = rows.findIndex((row, k) => k > at && pageOn(row) !== pageOn(rows[at]));
  return end < 0 ? rows.length : end;
};
/** What a bracket's numbers count when they are no range of results: years of age, hours, weeks. */
const RANGE_OF_AGE =
  /\b(?:yrs?|years?|yo|age|ages|anos|hrs?|hours?|horas|am|pm|wks?|weeks?|months?|days?|min)\b/i;
/** A line that holds a test and its value with no header over it, by its shape; null for any other line. */
const NAME_MARK = /(?:^| )(?:\(?(?:H|HH|L|LL)\)?|High|Low|HIGH|LOW|Abnormal|ABNORMAL|\*{1,2}|[↑↓]{1,2})$/;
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
  // The cells say where the name ends; one cell is cut at the first word that is a value.
  let found = cells.length > 1 ? read(nameEnd(cells[0]!), cells.slice(1).join(" ")) : null;
  // A range in brackets between the name and its value ("Glucose (70-99 mg/dL) 104 H") is the value's own.
  // Only where nothing else could be meant: no number stands in the name before the bracket ("WBC 6.2 (4.0-11.0)
  // 10^3/uL" has its value there), the bracket holds no age or hour ("(18-49 yrs)"), a number comes right after
  // it ("HIV (1-2) Nonreactive" has the bracket in its name), no second bracket follows (two tests a line) and
  // no range stands after the value already ("HIV (1-2) 0.04 S/CO <1.0": the bracket is the name's).
  const first = found ? null : RANGE_FIRST.exec(undotted(row.text));
  if (
    first &&
    !first[1]!
      .split(/\s+/)
      .slice(1)
      .some((word) => /^[<>]?\d[\d.,]*$/.test(word)) &&
    !RANGE_OF_AGE.test(first[2]!) &&
    /^[<>]?\d/.test(first[3]!) &&
    !/[([]/.test(first[3]!) &&
    !/\s(?:[<>≤≥]\s?=?\s?\d|\d[\d.,]*\s*(?:-|–|—|to)\s*\d)/.test(first[3]!)
  )
    found = read(nameEnd(first[1]!), `${first[3]} ${first[2]}`);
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
  const { over, proof, mended, site, ...values } = found.tail;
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
    // A name that ends on a mark has the flag a line prints before its value ("Glucose H 112"): for a look.
    unsure: over || mended || !!row.unsure || skipped || NAME_MARK.test(found.name),
    proof: proof && !over,
    half,
    source: row.text,
    rows: 1,
    ...(site && { apart: [site] }),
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
/** Such words inside a name: another test's, not back yet, beside this one's ("Potassium Pending Calcium"). */
const NOT_BACK =
  /(?:^|\s)(?:pending|in process|in progress|cancell?ed|not (?:performed|done)|tnp|pendiente|en proceso|cancelado|no realizado)(?!\p{L})/iu;
/** What two tests' words make one test's name with: a ratio, one worked out from another. */
const OF_TWO = /[/(,]|\b(?:ratio|index|corrected|indice|razon|relacion|cociente|corregid[oa])\b/i;
/**
 * Whether a name may be two tests': two tests' words side by side ("Sodium Glucose"), in cells of their own or
 * more than a space apart ("LDL | Ferritin"), or a test's beside words for a result still to come. A name that is
 * wholly one listed test's is one ("LDL Cholesterol").
 */
const isTwoNames = (name: string, row: PageRow | undefined) => {
  const said = fold(name);
  if (NOT_BACK.test(said) && isKnownTest(said.replace(NOT_BACK, " "))) return true;
  if (OF_TWO.test(said) || isListedLabName(name)) return false;
  const words = foldHead(name).split(" ");
  if (
    words.some(
      (word, i) => word !== words[i + 1] && [word, words[i + 1] ?? ""].every((one) => KNOWN_TEST.test(one)),
    )
  )
    return true;
  const pieces = (row?.cells ?? []).flatMap((cell) => cell.text.trim().split(/\s{2,}|\t/)).map(foldHead);
  return pieces.some((piece, i) => {
    const next = pieces[i + 1];
    return !!next && isKnownTest(piece) && isKnownTest(next) && foldHead(name).includes(`${piece} ${next}`);
  });
};
/** A value that is no number, as a report prints one: a word, a grade, a titer. */
const QUALITATIVE =
  /^(?:[1-4]\+|\d+:\d+|[<>]\s?\d+:\d+|no growth(?: to date| at \d+ (?:hours|days))?|sin crecimiento)(?![\p{L}\p{N}])/iu;
const fold = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").trim();
/** A unit as it stands alone on a line under its value: by its shape, so that no test's name is taken for one. */
const UNIT_ALONE =
  /^(?:%|[\p{L}µ%\d^.]*[/^][\p{L}µ%\d^./²³]*|(?:x ?)?10(?:\^|e|\*)\d\S*|m?iu|fl|pg|ng|meq|mmol|sec|seconds|segundos|ratio|index|cells|thou|million)$/iu;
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
/** The most lines of a block that say nothing of its value and are stepped over. */
const STEPPED = 2;
/** A bar drawn in signs, with a letter for where the value stands on it: "|--o--|=====|----|". */
const BAR = /^(?=(?:.*[-=|_.·•○●◦▬─━<>[\]~+#▲▼◆■□▮▯░▒▓█]){3})(?:[^\p{L}\d]|(?<!\p{L})[oOxXvV](?!\p{L}))+$/u;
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

/** A row of two cells, a test's name and its value with a unit ("WBC" and, at the card's right, "3.1 K/uL"). */
const namedValue = (row: PageRow) => {
  if (row.cells.length !== 2) return false;
  const [words, value] = [...row.cells].sort(
    (a, b) => Number(/^[<>]?\s?\d/.test(a.text.trim())) - Number(/^[<>]?\s?\d/.test(b.text.trim())),
  );
  const name = fold(words!.text);
  const read = resultOf(fold(value!.text), false);
  return (
    !/\d/.test(name) &&
    !/:/.test(name) &&
    /^\p{L}{2}/u.test(name) &&
    !VALUE_LABEL.test(name) &&
    !RANGE_LABEL.test(name) &&
    !FLAG_LABEL.test(name) &&
    /^[<>]?\s?\d/.test(value!.text.trim()) &&
    !!read.unit &&
    isLabUnit(read.unit, false)
  );
};

/**
 * A test that stands over several lines, from the row that starts it: its name, or its name and value on one
 * line (`head`). Under the name the value, within a few lines; then whatever is near attaches by its own shape,
 * under a label or under none: the unit, the range, a flag's word, and a date or a bar's leftover numbers, which
 * are nobody's. Null when no value stands under the name, or the test has none yet.
 */
function blockRow(
  all: readonly PageRow[],
  at: number,
  spanish: boolean,
  head: Loose | null,
  labels: ReadonlySet<string> = NO_LABELS,
  /** Asked only whether a block starts here: nothing is stepped over. */
  probe = false,
): Loose | null {
  // A block ends with its page: the next page's lines may be another report's.
  const rows = all.slice(0, pageEnd(all, at));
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
  /** Lines stepped over, and whether one of them may be the name's end. */
  let [stepped, ended] = [0, false];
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
  const takeValue = (text: string, named: boolean, marked = named): boolean => {
    const said = text.trim().replace(named ? /^(?:is|was|es|fue|=)\s+/i : /^$/, "");
    if (NO_RESULT.test(said)) return false;
    // A step of a portal's path ("Results > Lipid Panel") is no value: an arrow, then words.
    // Glued to its word, ">" compares (">ULOQ"): a value still.
    // After a result's own label and its colon it is a value all the same ("Result: > ULOQ").
    if (!marked && /^(?:[»›→]\s*|>\s+)\p{L}{2}/u.test(said)) return false;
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
  /**
   * What a line that fits nothing of a block says, where it may be stepped over: `nothing` (a question, a
   * person's name under a known test's), `name` (it may be the name's end), `words` (a remark nobody read:
   * the row is for a look). Null where it is a wall: a number in it, a label with what it names, a line that
   * starts a row or a block of its own, a test not back yet.
   */
  const says = (k: number): "nothing" | "name" | "words" | null => {
    const row = rows[k]!;
    const text = row.text.trim();
    const next = rows[k + 1] ? fold(rows[k + 1]!.text) : "";
    if (
      !/\p{L}{2}/u.test(text) ||
      /\d|:\s*\S|:$/.test(text) ||
      text.split(/\s+/).length > STRAY_WORDS ||
      NO_RESULT.test(text) ||
      NO_RESULT.test(next) ||
      OTHER_SECTION.test(foldHead(text)) ||
      NOT_A_TEST.test(foldHead(text)) ||
      tableOf(row) ||
      acrossOf(row) ||
      isLooseLine(row, spanish) ||
      historyRows(all, k, spanish)
    )
      return null;
    if (!result && isBlockName(text, spanish)) {
      // Between a name and its value, a line that could be the name itself: only right under a test the app
      // knows, where it is none. The upper is the test, as over a history's lines.
      // Only over a name that is a test's whole and no panel's title ("Iron Studies" over its test is none):
      // and what the lower line is (a person's name, the test's second line: "Clearance", "Ionized") no
      // list can prove, so the name is always for a look, with that line shown.
      if (k !== at + 1 || head || !isKnownTest(values.name ?? "") || isKnownTest(text)) return null;
      if (!isWhollyTest(values.name ?? "") || PANEL.test(foldHead(values.name ?? ""))) return null;
      return "name";
    }
    if ((!result && (k !== at + 1 || head)) || blockRow(all, k, spanish, null, labels, true)) return null;
    // Under a value, only where the block has shown a lab's value already (a unit of a lab's shape, a flag, a
    // range, a label): a room's number over "Visiting hours" and "9 - 5" reaches no range.
    const shown =
      !result || ranged || flagged || labelled || isShapedUnit(result.unit ?? values.unit ?? "-", gas);
    if (!shown) return null;
    return /\?$/.test(text) ? "nothing" : "words";
  };
  /** A table's header is no line of a block: its columns read the rows under it ("Results" over one names no value). */
  const heads = (k: number) =>
    !!rows[k] && rows[k].cells.length > 1 && !!(tableOf(rows[k]) ?? acrossOf(rows[k]));
  for (let k = at + 1; k < rows.length && k <= at + BLOCK_LINES; k++) {
    if (heads(k)) break;
    const line = fold(rows[k]!.text);
    /** What a label names: the rest of its line, or the line under it. */
    const named = (label: RegExp) => {
      const rest = label === RANGE_LABEL ? afterRangeLabel(line) : line.replace(label, "").trim();
      if (rest || heads(k + 1)) return rest;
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
      if (heads(k + 1)) return "";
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
      if (!said || !takeValue(said, true, line.includes(":"))) return null;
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
    } else if (!result && k === at + 1 && PANEL.test(foldHead(first)) && namedValue(rows[k]!)) {
      // A test's own name beside its value, right under a panel's heading: the heading is no test.
      return null;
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
    } else if (result && (!/[\p{L}\d]/u.test(line) || BAR.test(line))) {
      // A bar drawn in signs between the value and its range is nobody's, its marker too.
      if (/\p{L}/u.test(line)) apart.push(rows[k]!.text);
      continue;
    } else if (!probe && stepped < STEPPED && says(k) !== null) {
      // A line that says nothing of the value is stepped over, never a wall.
      const said = says(k)!;
      stepped++;
      if (said === "nothing") apart.push(rows[k]!.text);
      if (said === "name") ended = true;
      continue;
    } else {
      // A range the block never reached, a line or two under what ended it: the row is for a look.
      if (result && !ranged && [1, 2].some((n) => rows[k + n] && RANGE_LABEL.test(fold(rows[k + n]!.text))))
        doubt = true;
      break;
    }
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
    apart: [...(head?.apart ?? []), ...apart],
    ...(ended && { fields: ["name" as const] }),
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
  // A line that holds a test and its value by its own shape is no value of the heading over it ("Thyroid"
  // over "TSH 0.02 mIU/L Low").
  // Only a number with its unit after a name known as a test's: "Trace 2+" and "Surface Antigen Negative"
  // under a name may be its value, and "Capacity 310 ug/dL" under "Iron Binding Test" the end of its name.
  const own = shapeRow(rows[at]!, spanish)?.values;
  // And only under a panel's heading with no range or flag alone over it: "Goal" or "Last year" over a
  // test is no panel, and a range over the heading shows ranges standing over their tests, out of step.
  const [head, over] = [rows[at - 1], rows[at - 2]];
  // (A card's own range over the next panel's heading has its card's value over it.)
  const before = rows[at - 3]?.text ?? "";
  const cardOver = /\d/.test(before) && !HAS_DATE.test(foldLine(before));
  const loose = over && over.cells.length === 1 && !cardOver ? fold(over.text) : "";
  if (
    own?.unit &&
    new RegExp(`^${COMPARED}$`).test(own.result ?? "") &&
    isKnownTest(own.name ?? "") &&
    cardsPage &&
    !!head &&
    PANEL.test(foldHead(head.text)) &&
    !(
      loose &&
      (RANGE_ALONE.test(loose) ||
        (RANGE_LABEL.test(loose) && afterRangeLabel(loose) !== "") ||
        labFlagOf(loose, spanish) !== undefined)
    )
  )
    return false;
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
  const isNamed = (names: string) => new RegExp(`^(?:${names})$`).test(first);
  const named = DATE_NAMES.flat().some(isNamed);
  // A column of another day's dates (born, printed, received, reported, a previous result's) is no day the
  // values were taken on.
  const other = DATE_NAMES[1]!.some(isNamed);
  if (NOT_THE_DAY.test(first) || other) return null;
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
  return {
    columns,
    tests,
    spanish: named ? DATE_NAMES.some(([, spanish]) => isNamed(spanish!)) : null,
    read: 0,
    ...(!named && { unknown: true }),
  };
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
  // A column of dates under a Spanish word ("Fecha") may be written the day first, and one under a heading
  // nobody knows ("Draw day", "Día") is nobody's proved day.
  const day = table.unknown ? null : labDay(first, foreignDates || !!table.spanish, orderOf(row));
  const asks = !table.unknown && !day && firstWay(foldLine(first)) ? digitsOf(first) : undefined;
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
        unsure: !!row.unsure || across || !value || !!result.over || !!result.mended,
        day,
        printedDay: first,
        ...(asks && { asks }),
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
function historyNameOf(
  row: PageRow,
  spanish: boolean,
): { name: string; range: ReturnType<typeof rangeOf>; unit?: string; headed: boolean } | null {
  const said = row.text.trim().replace(/\s+/g, " ");
  // A heading that names its test is the test's line: "Past values for Sodium".
  const headed = HISTORY_FOR.exec(fold(said));
  const first = headed ? said.slice(said.length - headed[1]!.length) : said;
  // A range alone on its line is no test's name.
  if (RANGE_ALONE.test(fold(first))) return null;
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
  if (isRange && isBlockName(before, spanish)) return { name: before, range: besideRange, headed: !!headed };
  if (ended?.lab && isBlockName(ended.name, spanish))
    return { name: nameEnd(ended.name.replace(/,$/, "")), range: {}, unit: ended.unit, headed: !!headed };
  return isBlockName(first, spanish) ? { name: nameEnd(first), range: {}, headed: !!headed } : null;
}

function historyRows(rows: readonly PageRow[], at: number, spanish: boolean, title = false): Loose[] | null {
  const named = historyNameOf(rows[at]!, spanish);
  if (!named) return null;
  const { name, headed } = named;
  let { range, unit } = named;
  // Two lines that could each be the test's name, one over the other: the upper is the page's title and the
  // lower the test ("My results" over "Ferritin"), unless the upper is a test this app knows and the lower
  // is none: then the line under it is read into nothing. A line with no word of any test's in it is a
  // person's name, and says nothing; one with such a word may be the name's end ("Antibody" under "Hepatitis
  // B Surface"), or a person whose name is a test's word: shown with the row, the name for a look.
  let passed: PageRow | null = null;
  let doubted: PageRow | null = null;
  // Only on the name's own page: the next page's first line is its own test's name, never passed over.
  if (!title && !headed && rows[at + 1] && pageOn(rows[at + 1]) === pageOn(rows[at])) {
    const under = historyRows(rows, at + 1, spanish, true);
    const theirs = under?.[0]!.values.name ?? "";
    // Both known: the one that is a test's name whole, the lower where both are; nothing proves either.
    const mine = isKnownTest(name) && (!isKnownTest(theirs) || (isWhollyTest(name) && !isWhollyTest(theirs)));
    if (under && !mine) return null;
    if (under) passed = rows[at + 1]!;
    if (under && holdsTestWord(theirs)) doubted = passed;
  }
  // The other way round, a name with a line over it that could be the name too is for a look, with that line
  // shown, where no list knows the name, or knows both: nothing says which of the two the test is.
  const above = at > 0 && pageOn(rows[at - 1]) === pageOn(rows[at]) ? rows[at - 1]! : null;
  const over = !headed && above?.cells.length === 1 ? historyNameOf(above, spanish) : null;
  // A known test under a heading by its words ("Iron Studies" over "Ferritin") is sure of its name.
  const rival =
    over && (!isKnownTest(name) || (isKnownTest(over.name) && !PANEL.test(foldHead(over.name))))
      ? above
      : null;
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
  let k = at + 1 + (passed ? 1 : 0);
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
    const day = labDay(date, foreignDates, orderOf(rows[k]));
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
      source: [
        ...(rival ? [rival.text] : []),
        rows[at]!.text,
        ...(doubted ? [doubted.text] : []),
        ...rows.slice(k, k + lines).map((row) => row.text),
      ].join("\n"),
      rows: lines,
      day,
      printedDay: date,
      startsAt: k,
      ...((rival || doubted) && { fields: ["name" as const] }),
    });
    k += lines - 1;
  }
  return found.length ? found : null;
}

/** Whether a row is a line with a test and its value on it. */
const isLooseLine = (row: PageRow, spanish: boolean) => !!shapeRow(row, spanish);

/** A range of one bound, then its unit, with the few words a report prints after it: "<30 mg/g", "<100 mg/dL (calc)". */
const ONE_BOUND = new RegExp(
  `^((?:[<>]\\s?or\\s?=|[<>≤≥]\\s?=?|less than|greater than|up to|under|over|menor (?:de|que|a)|mayor (?:de|que|a)|menos de|m[aá]s de|hasta)\\s?${NUMBER})\\s+(\\S+(?: \\S+){0,3})$`,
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
  // A flag's letter beside the unit or in its place ("L mmol/L", "mmol/L L", "L") is no litre.
  !/^[HL](?: \S|$)|\S [HL]$/.test(unit) &&
  unit.split(/\s+/).length <= 2 &&
  // A result's word on either side of a stroke is no unit ("Negative/Trace"), nor a long word under one.
  !unit.split(/[/\s]+/).some((part) => isWhole(RESULT_WORDS, part)) &&
  !/\/\p{L}{6,}$/u.test(unit) &&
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
const farOut = ({ result, low, high, rangeText, flag }: Values) => {
  const [value, from, to] = [plain(result), plain(low), plain(high)];
  if (Number.isNaN(value)) return false;
  // A range of one bound: High on a value under "<100", or Low on one over ">40", is said of another value.
  const bound = /^([<>≤≥])\s?=?\s?(\S+)$/.exec(rangeText?.trim() ?? "");
  if (bound) {
    const [end, under] = [plain(bound[2]), /[<≤]/.test(bound[1]!)];
    if ((under && flag === "high" && value < end) || (!under && flag === "low" && value > end)) return true;
  }
  if ((flag === "low" && value > to) || (flag === "high" && value < from)) return true;
  const times = flag ? FAR_FLAGGED : 2;
  return (to > 0 && value > to * times) || (from > 0 && value < from / times);
};
/**
 * A value outside its own printed range with no flag read: a lab marks such a value, so the mark may stand
 * where nobody looked (under a label nobody knows). The flag is for a look.
 */
const unflagged = ({ result, low, high, flag }: Values) => {
  const [value, from, to] = [plain(result), plain(low), plain(high)];
  return !flag && !Number.isNaN(value) && (value < from || value > to);
};
/** A range in words a row may be sure of: one bound, or a result's word ("<200", "Negative"). */
const SURE_RANGE = new RegExp(
  `^(?:(?:[<>]\\s?or\\s?=|[<>≤≥]\\s?=?|less than|greater than|up to|under|over|below|above|menor (?:de|que|a)|mayor (?:de|que|a)|menos de|m[aá]s de|hasta)\\s?${NUMBER}|${NUMBER}\\s?(?:or (?:less|more|below|above|lower|higher)|o (?:menos|m[aá]s))|[<>≤≥]\\s?=?\\s?\\d+:\\d+)$`,
  "i",
);
const isWhole = (pattern: RegExp, text: string) => pattern.exec(text)?.[0].length === text.length;
/** A result's words, one or several parted by a stroke or an "or": "Negative", "Negative/Trace". */
const isResultWords = (text: string) =>
  text
    .trim()
    .split(/\s*\/\s*|\s+or\s+|\s+o\s+/i)
    .every((part) => !!part && isWhole(RESULT_WORDS, part));
/** A value as a report prints one: a number, compared or not, or a result's own words. */
const isSureResult = (result: string) =>
  new RegExp(`^${COMPARED}$`).test(result) ||
  isWhole(RESULT_WORDS, result) ||
  isWhole(QUALITATIVE, result) ||
  SEEN_WORDS.test(fold(result).replace(/\s+/g, " "));
/**
 * What a sample looks like or holds, in a report's own words: a colour, how clear it is, how much was seen.
 * A value whole where a row gave it as its result; no line is cut at one of these (`RESULT_WORDS` does that).
 */
const SEEN_WORDS =
  /^(?:none|ninguno|(?:(?:pale|light|dark|deep|bright|slightly|mildly|moderately|very|amarillo|ligeramente|levemente) )?(?:yellow|straw|amber|colou?rless|orange|red|brown|pink|green|clear|cloudy|hazy|turbid|amarillo|ambar|paja|incoloro|rojo|naranja|marron|claro|transparente|turbio|limpido)|few|rare|occasional|scant|moderate|many|numerous|small|large|none seen|escasos?|escasas?|moderados?|moderadas?|abundantes?|no se observan?)$/i;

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
  /** The day the row was given from its own line's two-way date (`ownFirst`). */
  given: string | null,
  /** The order the row's page says its dates are written in. */
  order: DateOrder,
): string[] {
  let text = lower(apart.reduce((left, one) => left.replace(one, " "), source));
  const days = new Set(took.map(({ day }) => day));
  const sure = [...days].some(Boolean);
  // A date is no part of a number: "0.60-1.20" holds none.
  text = text.replace(new RegExp(`(?<![\\d.,])${DATE}(?![.,]?\\d)${TIME}`, "g"), (printed) => {
    const said = labDay(foldLine(printed), foreignDates, order);
    // One that can't be read is no day anyone can call the row's own, once the row has a day.
    // Unless it is the day the row was given from it (`ownFirst`).
    const mine = said === null ? !sure || (!!given && firstWay(foldLine(printed)) === given) : days.has(said);
    return mine ? " " : " another-date ";
  });
  for (const { name, rangeText, unit, result, low, high } of took) {
    // A result in words that holds its range's word ("Pale Yellow" beside "Yellow") goes first, whole.
    const first = result && rangeText && !/\d/.test(result) && lower(result).includes(lower(rangeText));
    for (const value of [name, first ? result : "", rangeText]) text = without(text, value ?? "") ?? text;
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
 * Whether a line is one short run of marks with four upright strokes together, as a rule read for letters is:
 * "1111", "MEllll". Never a number with its decimal mark ("1.1111"), nor a line of several words: one printed up a page's margin may say how its dates are
 * written, or hold its day.
 */
const strokes = (text: string) =>
  /^\S{4,8}$/.test(text.trim()) && /[1Il|]{4}/.test(text) && !/^[<>≤≥]?\d+[.,]\d+$/.test(text.trim());

/**
 * The lines that lie as their page does. One the reader says stands on end, a quarter turn from the rest of
 * its page, and a run of strokes, is no part of any row: a photo's rule or a table's edge read as a run of
 * letters. Left in, it would stand across the rows it runs past and tie them together.
 */
export function lying(lines: ScanText["lines"]): ScanText["lines"] {
  const leans = new Map<number, number[]>();
  for (const { tilt, page = 0 } of lines)
    if (tilt !== undefined) leans.set(page, [...(leans.get(page) ?? []), tilt]);
  const lean = new Map(
    [...leans].map(([page, all]) => [page, all.sort((a, b) => a - b)[Math.floor(all.length / 2)]!] as const),
  );
  // Only a run of strokes: a value or a word a reader gives a wrong lean is still the page's own.
  const kept = lines.filter(
    ({ tilt, page = 0, text }) =>
      tilt === undefined ||
      (leans.get(page)?.length ?? 0) < 3 ||
      // Within a sixth of a turn of upright, either way up: a lean is an angle, and comes round.
      Math.abs(Math.cos(tilt - lean.get(page)!)) > 0.5 ||
      !strokes(text),
  );
  return kept.length === lines.length ? lines : kept;
}

/** A date printed with spaces round its slashes ("03 / 04 / 2026") is the same date without them. */
const closeDates = (line: ScanLine): ScanLine => {
  const text = line.text.replace(
    /(?<![\d/])(\d{1,2}) ?\/ ?(\d{1,2}) ?\/ ?(\d{4}|\d{2})(?![\d/])/g,
    "$1/$2/$3",
  );
  return text === line.text ? line : { ...line, text };
};

/**
 * A lab report's values, a row each, in the page's order: every line that holds a value beside a test's name,
 * with the printed line it came from. A row whose cells don't line up, that has no name, or that holds words no
 * column takes is `unsure`, never left out. Each row carries the report's day when the page names one that
 * reads one way.
 */
export function readLabReport(scanned: ScanText): ScanRow<LabKey>[] {
  const text = { ...scanned, lines: lying(scanned.lines).map(closeDates) };
  // Weighed for the whole file, whatever language run a page falls in: a date that can't be U.S., and a page
  // that says its dates are written the day first.
  const notUs =
    hasForeignDate(text.lines) ||
    saysDayFirstAside(text.lines) ||
    [...saidByPage(text.lines).values()].includes("dmy");
  const rows = settleApart(byLanguage(text.lines).flatMap((lines) => readOne({ ...text, lines }, notUs)));
  // Lines that are only offered make no report.
  if (rows.every(({ doubt }) => doubt === "missed")) return [];
  return usNumbers(
    rows,
    text.lines.some((line) => NOT_US.test(line.text.replace(NOT_A_NUMBER, " "))),
  );
}

/**
 * A number in the scanned words that fits no U.S. form, wherever it stands (a range in words, a unit, a
 * note, a column that is set apart, a row that is dropped): a comma before one, two, four or more digits
 * ("4,1", "5,2x10^3", "1.234,5"), after a lone nought ("0,400") or with no digit before it (",450").
 */
const NOT_US = /\d,\d{1,2}(?!\d)|\d,\d{4}|(?<![\d.,])0,\d|\d\.\d{3},\d|(?:^|\s),\d/;
/** What is no number of the page though it looks one: a chemical's places ("1,25-Dihydroxy", "1,25 (OH)2"). */
const NOT_A_NUMBER = /\b\d{1,2},\d{1,2}(?=[- ]?\(?(?:di|oh|hydroxy|beta|alpha)|-\p{L})/giu;

/**
 * The rows with their numbers weighed as U.S. numbers, over everything that was scanned at once: a point for
 * decimals, commas for thousands, whatever the device, the setting or the language. This rule only ever
 * raises doubt, so nothing of one report can make another's number sure.
 * - A number anywhere that fits no U.S. form ("4,1", "1.234,5", "0,400") puts every number with a mark in
 *   it in doubt, in every row: beside a decimal comma, "2,350" is no thousands.
 * - A number that may be thousands parted by a point ("250.000") puts its own row's marked numbers in doubt,
 *   unless a number of that row can only be a decimal ("0.450 - 4.500").
 * - Any other number a device's own marks could read another way rides on its row as the number it is
 *   (`resultIs`): the save uses it.
 */
function usNumbers(rows: readonly ScanRow<LabKey>[], seen = false): ScanRow<LabKey>[] {
  const NUMBERS = ["result", "low", "high"] as const;
  const marked = (said: string | undefined) => /^[<>≤≥]?\s?=?\s?-?\d[\d.,]*[.,]\d/.test(said?.trim() ?? "");
  const printed = ({ reading: { values } }: ScanRow<LabKey>) => [
    values.result,
    values.low,
    values.high,
    values.rangeText,
  ];
  const foreign =
    seen ||
    rows.some((row) =>
      printed(row).some(
        (one) =>
          !isUsNumber(one, row.reading.values.name, true) ||
          // A specific gravity with a comma: read right, and proof that a comma is a decimal's here.
          (!!one && one.includes(",") && !!onlyDecimal(row.reading.values.name, one.trim())),
      ),
    );
  return rows.map((row) => {
    const { values } = row.reading;
    const pointed = printed(row).some((one) =>
      /^[<>≤≥]?\s?=?\s?(?:0\.\d+|\d+\.(?:\d{1,2}|\d{4,}))$/.test(one?.trim() ?? ""),
    );
    const asks = foreign || printed(row).some((one) => !isUsNumber(one, values.name, pointed));
    const doubted = asks
      ? NUMBERS.filter(
          (key) =>
            marked(values[key]) &&
            !onlyDecimal(values.name, values[key]!) &&
            !row.reading.unsure.includes(key),
        )
      : [];
    const unsure = [...row.reading.unsure, ...doubted];
    const known: Partial<Record<LabKey, string>> = {};
    for (const key of NUMBERS) {
      const said = values[key]?.trim() ?? "";
      if (unsure.includes(key) || !/^-?(?:\d[\d.,]*[.,][\d.,]*[.,]\d+|\d+[.,]\d{3})$/.test(said)) continue;
      const own = onlyDecimal(values.name, said);
      const number = own ? `${own[1]}.${own[2]}` : numberBy(said, ".");
      if (number) known[`${key}Is`] = `${values[key]}\n${number}`;
    }
    return {
      ...row,
      reading: { values: { ...values, ...known }, unsure },
      ...(doubted.length && !row.doubt && { doubt: "unsure" as const, byField: true as const }),
    };
  });
}

/**
 * A file's pages, parted where its language changes: an English report and a Spanish one in one file are read
 * each by itself, so that neither's words say what the other's marks mean (a Spanish page's "A" is alto) or
 * how its dates may be written. A page is Spanish by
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
const onlyDecimal = (name: string | undefined, printed: string) =>
  ONLY_DECIMAL.find(([test]) => test.test(foldHead(name ?? "")))?.[1].exec(printed.trim()) ?? null;

/**
 * Whether a printed number reads one way in U.S. form: a point for decimals, commas for thousands in threes.
 * Not one that fits no such form ("4,1", "1.234,5"), nor one that may be thousands parted by a point (three
 * digits after one point, no nought before it: "250.000"), unless its own row shows the point to be a
 * decimal's (`pointed`). What is no number at all is not this rule's.
 */
function isUsNumber(said: string | undefined, name?: string, pointed = false): boolean {
  const printed = (said ?? "").trim().replace(/^[<>≤≥]\s?=?\s?/, "");
  if (!/^-?\d[\d.,]*$/.test(printed) || onlyDecimal(name, printed)) return true;
  // Thousands follow 1 to 999, never a lone nought: "0,400" is none.
  if (/^-?[1-9]\d{0,2}(?:,\d{3})+(?:\.\d+)?$/.test(printed)) return true;
  return /^-?\d+(?:\.\d+)?$/.test(printed) && (pointed || !/^-?[1-9]\d{0,2}\.\d{3}$/.test(printed));
}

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

/**
 * Whether what was scanned shows its dates may be written the day first: a date that can't be U.S., a Spanish
 * word for a date, or a page that says so. Then a date that reads two ways asks, wherever nothing says its
 * order; a page that says its own order is still read so.
 */
export const mayBeDayFirst = (text: ScanText) =>
  hasForeignDate(text.lines) ||
  saysDayFirstAside(text.lines) ||
  hasSpanishDate(text.lines) ||
  hasSpanishDate(pageRows(text)) ||
  [...saidByPage(text.lines).values()].includes("dmy");
/** The order each page says its dates are written in, by the page's number. */
const saidByPage = (lines: ScanText["lines"]): Map<number, DateOrder> => {
  const pages = new Map<number, { text: string }[]>();
  for (const line of lines) pages.set(line.page ?? 0, [...(pages.get(line.page ?? 0) ?? []), line]);
  return new Map([...pages].map(([page, own]) => [page, orderSaid(own)]));
};

/** A value printed as less or more than one number, with or without its flag's letter. */
const BOUND_VALUE = /^[<>≤≥]\s?=?\s?\d[\d.,]*(?:\s+[A-Za-z*]{1,2})?$/;
/**
 * Whether a row's cells are each what their column of a table holds: a number or a result's word under a
 * result's or a date's heading, no bare number under the units'. Asked of a row on a
 * later page than the header's, whose cells may stand in another order.
 */
const fits = (row: PageRow, { columns, days }: Table) =>
  row.cells.every((cell, i) => {
    const at = columnAt(columns, row.places[i]!);
    const text = cell.text.trim();
    const valued = at?.column.kind === "result" || (!!at && days.has(at.column));
    if (valued)
      return (
        // Less or more than one number is a value as often as a range ("<0.01 L"); a range of two is none.
        (BOUND_VALUE.test(text) || !RANGE_ALONE.test(fold(text))) &&
        (!!numberAt(text) ||
          RESULT_WORDS.test(text) ||
          QUALITATIVE.test(text) ||
          NO_RESULT.test(text) ||
          EMPTY.test(text))
      );
    if (at?.column.kind === "unit") return !/^[<>]?\d[\d.,]*$/.test(text);
    return true;
  });

/** The names a column of each row's own date of taking has: a word for the taking, or a bare "Date". */
const OWN_DATE = [...DATE_NAMES[0]!, ...DATE_NAMES[2]!].map((names) => new RegExp(`^(?:${names})$`));
/** A row's own date in such a column, as printed, where it is no day anyone can read ("02/31/2026"). */
const unreadDate = (row: PageRow, { columns }: Table) =>
  row.cells.flatMap((cell, i) => {
    const column = columnAt(columns, row.places[i]!)?.column;
    const date = DATE_CELL.exec(foldLine(cell.text))?.[1];
    return date &&
      !column?.kind &&
      OWN_DATE.some((name) => name.test(column?.head ?? "")) &&
      !firstWay(date) &&
      labDay(date, foreignDates, orderOf(row)) === null
      ? [date]
      : [];
  })[0];

/** A row's own date in such a column, as printed, where it may start with its year: which day it is is asked. */
const ownAsked = (row: PageRow, { columns }: Table) =>
  row.cells.flatMap((cell, i) => {
    const column = columnAt(columns, row.places[i]!)?.column;
    const date = DATE_CELL.exec(foldLine(cell.text))?.[1];
    return date &&
      !column?.kind &&
      OWN_DATE.some((name) => name.test(column?.head ?? "")) &&
      mayBeYearFirst(date) &&
      labDay(date, foreignDates, orderOf(row)) === null
      ? [digitsOf(date)!]
      : [];
  })[0];

/**
 * The rows whose own date gives them no day, once all are read. One such date alone on what was scanned waits
 * for the one day the review asks for, as rows with no date do. With two of them, or beside rows that wait for
 * that day already, one pick would put two days' rows on one: they stay marked (`dayApart`), and so does a past
 * result, or a line only offered, which is no row of the page's.
 */
const settleApart = (rows: readonly ScanRow<LabKey>[]): ScanRow<LabKey>[] => {
  const waiting = rows.filter(
    ({ reading: { values, unsure }, doubt }) =>
      doubt !== "past" && doubt !== "missed" && !values.day && !values.dayAsked && unsure.includes("day"),
  );
  if (new Set(waiting.map(({ reading }) => reading.values.dayApart ?? "")).size !== 1) return [...rows];
  return rows.map((row) => {
    if (!waiting.includes(row)) return row;
    const { dayApart: _, ...values } = row.reading.values;
    return { ...row, reading: { ...row.reading, values } };
  });
};

const BIRTH = /\b(?:birth|dob|born|nacimiento|nac)\b/;
/** A browser's print: when it was printed, at each page's head. */
const PRINT_STAMP = /^\d{1,2}\/\d{1,2}\/\d{2,4}, \d{1,2}:\d{2}(?:\s?[AP]M)?$/i;
/** A browser's print: the web page's address, at each page's foot. */
const PRINT_ADDRESS = /^https?:\/\/\S+$/;
/** A browser's print: the sheet's number of how many, at each page's foot ("2/3"). */
const PRINT_SHEET = /^(\d{1,2})\/(\d{1,2})$/;
/** A page's number among its report's ("Page 2 of 3"), and a report's own number under any of its names. */
const PAGE_OF = /\b(?:page|pagina|pag)\.? (\d{1,2}) (?:of|de) (\d{1,2})\b/;
const REPORT_NUMBER =
  /\b(?:(?:accession|requisition)(?: (?:no|number|num|id))?|(?:report|order|specimen|lab|control|folio|orden|informe) (?:no|number|num|id|numero))[ .:#]+((?=(?:[a-z-]*\d){4})[a-z0-9-]{6,})\b/;

/** A line that opens on words that compare and a number: a range said in words. */
const RANGE_WORDS_LINE = new RegExp(
  `^(?:below|above|under|over|less than|greater than|more than|up to|at least|at most|menor (?:de|que|a)|mayor (?:de|que|a)|menos de|mas de|hasta) ${NUMBER}`,
);

/** One report's rows. `notUs`: a date somewhere in what was scanned can't be U.S. */
/**
 * A header whose headings stand on two lines with their feet level: the first words of a long one stand alone on
 * the line over it ("Current Result and" over "Test | Flag | Previous Result and Date"). Where the line under
 * heads no lab's table as it stands and does once each cell over it is read with the cell under, the two are
 * one header. Told by the headings alone: the upper line has no digit, fewer cells, and each stands over one.
 */
function joinHeads(rows: readonly PageRow[]): PageRow[] {
  const out: PageRow[] = [];
  for (let at = 0; at < rows.length; at++) {
    const [over, under] = [rows[at]!, rows[at + 1]];
    const tall = over.place.bottom - over.place.top || 1;
    if (
      under &&
      onePage(over, under) &&
      !/\d/.test(over.text) &&
      over.cells.length < under.cells.length &&
      under.place.top - over.place.bottom < tall &&
      !tableOf(under) &&
      !tableOf(over)
    ) {
      const onto = over.places.map((place) =>
        under.places.findIndex(
          (below) => Math.min(place.right, below.right) - Math.max(place.left, below.left) > 0,
        ),
      );
      if (onto.every((k) => k >= 0) && new Set(onto).size === onto.length) {
        const cells = under.cells.map((cell, k) => {
          const i = onto.indexOf(k);
          return i < 0 ? cell : { ...cell, text: `${over.cells[i]!.text.trim()} ${cell.text.trim()}` };
        });
        const places = under.places.map((place, k) => {
          const i = onto.indexOf(k);
          const up = i < 0 ? place : over.places[i]!;
          return i < 0
            ? place
            : {
                top: up.top,
                bottom: place.bottom,
                left: Math.min(up.left, place.left),
                right: Math.max(up.right, place.right),
              };
        });
        const joined: PageRow = {
          ...under,
          cells,
          places,
          text: cells.map((cell) => cell.text).join(" "),
          place: { ...under.place, top: over.place.top },
        };
        if (tableOf(joined)) {
          out.push(joined);
          at++;
          continue;
        }
      }
    }
    out.push(over);
  }
  return out;
}

/**
 * A portal's card says how a value stands in words beside its labelled range ("Standard range: 150 - 450 K/uL"
 * and, at the card's right, "Below low normal"): the words are the row's flag, on a line of their own as
 * printed, and no end of the range.
 */
function flagsApart(rows: readonly PageRow[]): PageRow[] {
  return rows.flatMap((row): PageRow[] => {
    const [range, words] = row.cells;
    if (row.cells.length !== 2 || !range || !words) return [row];
    const said = fold(words.text).toLowerCase();
    const flag = FLAGS.find(([, pattern]) => pattern.test(said))?.[0];
    if (!flag || flag === "none" || !/\s/.test(said)) return [row];
    if (!RANGE_LABEL.test(fold(range.text)) || !afterRangeLabel(fold(range.text))) return [row];
    const one = (cell: (typeof row.cells)[number], place: (typeof row.places)[number]): PageRow => ({
      ...row,
      cells: [cell],
      places: [place],
      text: cell.text,
      place,
    });
    return [one(range, row.places[0]!), one(words, row.places[1]!)];
  });
}

/**
 * A report that prints after each test's name the code of the laboratory that ran it ("WBC 01", "Glucose 02"),
 * and lists the codes at the page's foot, each at the start of its own line before the laboratory's name and
 * address ("01 NGTN Northgate Tennyson, 5 Cedar Commons"). The code is where the test was run: off the name,
 * and the list's lines are nobody's value. Only where the page itself proves it: every code after a name is
 * one the list explains, and two names or more carry one.
 */
function offSiteCodes(printed: readonly PageRow[]): PageRow[] {
  let rows = printed;
  const listed = (row: PageRow) => {
    const said = /^(\d{2})\s+(\S.*)$/.exec(row.text.trim());
    // Words, and many of them: a laboratory's name and where it stands. No row of numbers.
    // One line, or the code in a cell of its own, with the comma of a name before its address: no row of
    // the table ("17 Hydroxyprogesterone LCMS 01 | 44"), no sentence ("16 and 18 are the high risk types").
    return said &&
      (row.cells.length === 1 || /^\d{2}$/.test(row.cells[0]!.text.trim())) &&
      /,/.test(said[2]!) &&
      (said[2]!.match(/\p{L}{2,}/gu)?.length ?? 0) >= 4 &&
      !/\d\s*-\s*\d/.test(said[2]!)
      ? said[1]!
      : null;
  };
  // After a name, never after a label's colon ("Age: 56").
  const ends = (row: PageRow) => /^([^:]*\p{L}[^:]*?)\s+(\d{2})$/u.exec(row.cells[0]?.text.trim() ?? "");
  // What a lab works out from other results says so after its unit or range ("mg/dL (calc)", "<130 mg/dL
  // (calc)", "6-22 (calc)"): the mark is nobody's value.
  rows = rows.map((row) => {
    if (!row.cells.slice(1).some((cell) => /\S\s*\(calc\)$/i.test(cell.text.trim()))) return row;
    const cells = row.cells.map((cell, i) =>
      i ? { ...cell, text: cell.text.trim().replace(/(\S)\s*\(calc\)$/i, "$1") } : cell,
    );
    return { ...row, cells, text: cells.map((cell) => cell.text).join(" ") };
  });
  // The list may stand on the report's last page only: its codes hold for every page of the file.
  const codes = new Set(rows.flatMap((row) => listed(row) ?? []));
  // A code with a leading zero ("01", "02") is no part of a test's name ("Vitamin B 12", "HPV 16" have none):
  // where most names of a file end on one, alone on their line or before their values, it comes off for sure.
  const zero = (row: PageRow) => {
    const end = listed(row) ? null : ends(row);
    return end && /^0\d$/.test(end[2]!) ? end : null;
  };
  // Over the whole file: a report's last page may hold two tests alone.
  const zeroed = (() => {
    const coded = rows.filter(zero).length;
    // Names with a value on their row and no code: the file's other tests.
    const plain = rows.filter(
      (row) =>
        row.cells.length > 1 &&
        /\p{L}/u.test(row.cells[0]!.text) &&
        !zero(row) &&
        !tableOf(row) &&
        row.cells.slice(1).some((cell) => /\d/.test(cell.text)),
    ).length;
    return coded >= 3 && coded > plain;
  })();
  if (!codes.size && !zeroed) return [...rows];
  // The listed codes the file's names carry, on any page.
  const inUse = new Set(
    rows.flatMap((row) => {
      const end = row.cells.length > 1 && !listed(row) ? ends(row) : null;
      return end && codes.has(end[2]!) ? [end[2]!] : [];
    }),
  );
  const out: PageRow[] = [];
  for (const page of new Set(rows.map(pageOn))) {
    const own = rows.filter((row) => pageOn(row) === page);
    const coded = own.filter((row) => row.cells.length > 1 && ends(row) && !listed(row));
    // Two codes in use in the file: with one alone ("Vitamin B 12", "Holo Vitamin B 12" over a street's
    // "12 Harbor Row, …"), the two digits are the names' own, and the foot's line an address.
    const proved = coded.length >= 2 && coded.every((row) => codes.has(ends(row)![2]!)) && inUse.size >= 2;
    for (const row of own) {
      const sure = zeroed ? zero(row) : null;
      if (sure) {
        const cells = [{ ...row.cells[0]!, text: sure[1]! }, ...row.cells.slice(1)];
        out.push({ ...row, cells, text: cells.map((cell) => cell.text).join(" ") });
        continue;
      }
      const end = proved && !listed(row) ? ends(row) : null;
      // The list of the sites at the page's foot is nobody's value.
      if ((proved || zeroed) && listed(row)) continue;
      if (!end || !codes.has(end[2]!)) out.push(row);
      else {
        const cells = [{ ...row.cells[0]!, text: end[1]! }, ...row.cells.slice(1)];
        // The name is this reader's cut: filled, for a look.
        out.push({ ...row, cells, text: cells.map((cell) => cell.text).join(" "), unsure: true });
      }
    }
  }
  return out;
}

/**
 * A row in which two lines stand one over the other at the same edge: a value in large type beside a name and
 * the labelled line under it is level with both, and ties them into one row ("Magnesium" over "Normal value:
 * 1.6 - 2.6 mg/dL", "2.0 mg/dL" beside the two). Lines one over the other are never one row's cells: where the
 * lower ones are each a label with what it names, and a taller cell beside them ties them, every line is a
 * row of its own again, and what stands beside them is the card's own, on the name's row.
 */
/** The rows `partStacked` made of a plain card: sure as they are. */
const plainCards = new WeakSet<PageRow>();

function partStacked(rows: readonly PageRow[]): PageRow[] {
  const tall = (place: PagePlace) => place.bottom - place.top;
  return rows.flatMap((row) => {
    if (row.cells.length < 3 || row.places.some((place) => tall(place) <= 0)) return [row];
    const at = row.places.map((_, i) => i);
    const first = row.places[0]!;
    // The lines of the first column: each starts where the first does, and stands clear under the one before.
    const stack = at
      .filter((i) => Math.abs(row.places[i]!.left - first.left) < tall(first) / 2)
      .sort((a, b) => row.places[a]!.top - row.places[b]!.top);
    if (stack.length < 2 || stack.length === row.cells.length) return [row];
    const clear = stack.every(
      (i, k) => k === 0 || row.places[i]!.top >= row.places[stack[k - 1]!]!.bottom - tall(row.places[i]!) / 4,
    );
    if (!clear || !stack.slice(1).every((i) => fieldOf(row.cells[i]!.text)?.rest)) return [row];
    const beside = at.filter((i) => !stack.includes(i));
    const over = (a: number, b: number) =>
      Math.min(row.places[a]!.bottom, row.places[b]!.bottom) -
      Math.max(row.places[a]!.top, row.places[b]!.top);
    const level = (a: number, b: number) =>
      over(a, b) >= 0.3 * Math.min(tall(row.places[a]!), tall(row.places[b]!));
    // What ties the lines into one row: a cell beside them, taller than they are, level with the name's line
    // and with a line under it. Everything else beside them must be level with it or with the name's line (a
    // chip by the value), and no labelled line itself: any other row stays whole, for a look.
    const ties = beside.filter(
      (i) =>
        level(i, stack[0]!) &&
        stack.slice(1).some((k) => level(i, k)) &&
        tall(row.places[i]!) > tall(first) &&
        // A value as a report prints one: a number with its unit, no change's sign before it, or words.
        (new RegExp(`^${COMPARED}\\s*\\S`).test(row.cells[i]!.text.trim()) ||
          isWhole(RESULT_WORDS, fold(row.cells[i]!.text))),
    );
    if (
      !ties.length ||
      beside.some((i) => fieldOf(row.cells[i]!.text)?.rest) ||
      !beside.every((i) => ties.includes(i) || level(i, stack[0]!) || ties.some((k) => level(i, k)))
    )
      // Lines one under the other in a row nothing here can part: whose each is, is for a look.
      return [{ ...row, unsure: true }];
    const parts = new Map<number, number[]>(stack.map((i) => [i, i === stack[0] ? [i, ...beside] : [i]]));
    // Sure only as the plain card: one value, one line under the name and that a range's, and nothing else
    // beside but a flag's word. A second labelled line ("Critical: <6.0", "Last: 10.9") or a stray word by
    // the value ("Average") may be anything: parted still, and for a look.
    const plain =
      ties.length === 1 &&
      stack.length === 2 &&
      !fieldOf(row.cells[stack[0]!]!.text)?.rest &&
      RANGE_LABEL.test(fold(row.cells[stack[1]!]!.text)) &&
      beside.every((i) => ties.includes(i) || labFlagOf(row.cells[i]!.text, false) !== undefined);
    return stack.map((start): PageRow => {
      const own = parts.get(start)!.sort((a, b) => row.places[a]!.left - row.places[b]!.left);
      const places = own.map((i) => row.places[i]!);
      const cells = own.map((i) => row.cells[i]!);
      const part: PageRow = {
        cells,
        places,
        text: cells.map((cell) => cell.text.trim()).join(" "),
        place: {
          top: Math.min(...places.map((place) => place.top)),
          bottom: Math.max(...places.map((place) => place.bottom)),
          left: Math.min(...places.map((place) => place.left)),
          right: Math.max(...places.map((place) => place.right)),
        },
        ...((row.unsure || !plain) && { unsure: true as const }),
      };
      if (plain && !row.unsure) plainCards.add(part);
      return part;
    });
  });
}

/**
 * Cards set side by side: rows whose cells start at the same few edges all the way down, one of them a row
 * of a range's label in every cell, each with its range ("Normal range: 65 - 99 mg/dL" beside "Normal
 * range: 6 - 20 mg/dL"). A table's row holds a cell of each kind; a range said across a row is a line of
 * each card. Such a run is read a column at a time, each as a page of its own cards would be: the left
 * column's lines downward, then the next one's.
 */
function partAcross(rows: readonly PageRow[]): PageRow[] {
  const out: PageRow[] = [];
  const tall = (place: PagePlace) => place.bottom - place.top;
  /** A row of one range's label in every cell, each with its range: a range is one test's, so two are two tests'. */
  const ranges = (row: PageRow) => {
    const fields = row.cells.map((cell) => fieldOf(cell.text));
    const label = fields[0]?.rest ? fields[0].label : null;
    return (
      !!label &&
      fields.every((field) => field?.rest && field.label === label) &&
      row.cells.every((cell) => RANGE_LABEL.test(fold(cell.text)) && afterRangeLabel(fold(cell.text)) !== "")
    );
  };
  const isValue = (text: string) => {
    const said = fold(text);
    return !!numberAt(said) || RESULT_WORDS.test(said) || QUALITATIVE.test(said);
  };
  const dated = (row: PageRow | undefined) =>
    !!row && row.cells.some((cell) => HAS_DATE.test(foldLine(cell.text)));
  for (let at = 0; at < rows.length;) {
    const first = rows[at]!;
    const edges = first.places.map((place) => place.left);
    const near = tall(first.places[0] ?? first.place) / 2;
    /** Which column each cell of a row stands in: null when one starts at no edge, or runs into the next. */
    const columnsOf = (row: PageRow) => {
      const found = row.places.map((place) => edges.findIndex((edge) => Math.abs(edge - place.left) < near));
      const fits = found.every(
        (k, i) => k >= 0 && (edges[k + 1] === undefined || row.places[i]!.right < edges[k + 1]! - near),
      );
      return fits && new Set(found).size === found.length ? found : null;
    };
    let end = at;
    if (edges.length >= 2 && tall(first.place) > 0 && columnsOf(first))
      while (rows[end + 1] && onePage(rows[end + 1]!, first) && columnsOf(rows[end + 1]!)) end++;
    // The run ends on its last row of ranges: what stands under that is no card's line by anything here
    // ("Hematocrit | 41.2 % 36.0-46.0" under three cards is a row of its own).
    while (end > at && !(rows[end]!.cells.length === edges.length && ranges(rows[end]!))) end--;
    const run = rows.slice(at, end + 1);
    const whole = run.filter((row) => row.cells.length === edges.length);
    const lines = whole.filter((row) => !ranges(row));
    // Cards, and nothing else: a row of ranges under other rows, every row of names names only and every
    // row of values values only (a table's row holds one of each), and no date in the run or beside its
    // top, which would be one card's alone. A header of a table over it is a table.
    const cards =
      run.length > 1 &&
      !ranges(first) &&
      // Every row a cell for each card: a row of fewer is one card's alone, and whose is not said.
      whole.length === run.length &&
      whole.some(ranges) &&
      lines.every((row) => {
        const values = row.cells.filter((cell) => isValue(cell.text)).length;
        return values === 0 || values === row.cells.length;
      }) &&
      lines.some((row) => row.cells.every((cell) => isValue(cell.text))) &&
      lines.some((row) => !row.cells.some((cell) => isValue(cell.text))) &&
      !run.some((row) => dated(row) || tableOf(row) || acrossOf(row)) &&
      !(rows[at - 1] && rows[at - 1]!.cells.length > 1 && dated(rows[at - 1]));
    if (!cards) {
      out.push(...(run.length > 1 && ranges(first) ? run : [first]));
      at = run.length > 1 && ranges(first) ? end + 1 : at + 1;
      continue;
    }
    // Where a column's own heading, day or chip stands outside the run nothing here can tell, so every card
    // read this way is for a look: filled, never ticked.
    edges.forEach((_, column) => {
      for (const row of run) {
        const i = columnsOf(row)!.indexOf(column);
        if (i < 0) continue;
        const place = row.places[i]!;
        out.push({
          cells: [row.cells[i]!],
          places: [place],
          text: row.cells[i]!.text.trim(),
          place,
          unsure: true,
        });
      }
    });
    at = end + 1;
  }
  return out;
}

/** What a cell names as a table's heading, for telling two columns of tests apart (`partPage`). */
const headKind = (text: string): HeadKind => {
  const head = foldHead(text);
  const kind = HEADS.find(([, pattern]) => pattern.test(head))?.[0];
  return kind === "name" || kind === "result" || kind === "date" ? kind : kind && "other";
};
/**
 * The text in the parts its rows are tied in: pages with two columns of tests side by side each by its columns,
 * what stands between them together. The text whole where no page has any, or it has no places.
 */
function partsOf(text: ScanText): ScanLine[][] {
  if (!text.lines.every((line) => line.box)) return [[...text.lines]];
  const pages = new Map<number, ScanLine[]>();
  for (const line of text.lines) pages.set(line.page ?? 0, [...(pages.get(line.page ?? 0) ?? []), line]);
  const parts: ScanLine[][] = [];
  let open = false;
  for (const [, page] of [...pages].sort(([a], [b]) => a - b)) {
    const own = partPage(page, headKind);
    if (own.length === 1 && open) parts.at(-1)!.push(...page);
    else parts.push(...own);
    open = own.length === 1;
  }
  return parts;
}
/** An empty row where one part ends: a column's last row and the next one's first are no neighbours. */
const seam = (after: PageRow): PageRow => {
  const place = { ...after.place, top: after.place.bottom };
  return { cells: [{ text: "", page: pageOn(after) }], text: "", place, places: [place] };
};

function readOne(text: ScanText, notUs: boolean): ScanRow<LabKey>[] {
  // The page's rows as every reader finds them. A file's own text, which no reader gave a lean, is read as
  // it stands only where that shows cards a tall value ties (their value's size passes for a lean): any
  // other page, a turned table under a straight letter too, is read as before.
  const parts = partsOf(text);
  const rowsIn = (flat: boolean) =>
    parts.flatMap((lines, i) => {
      const own = partAcross(pageRows({ lines }, undefined, flat));
      return i < parts.length - 1 && own.length ? [...own, seam(own.at(-1)!)] : own;
    });
  const leant = rowsIn(false);
  const printed = !text.seen && text.lines.every((line) => line.tilt === undefined);
  const flat = printed ? rowsIn(true) : leant;
  const tied = partStacked(flat);
  // Read as it stands only where that parts plain cards and leaves every other row as every reader finds
  // it: a page the two readings part differently anywhere else is read as before.
  const cellsOf = (row: PageRow) =>
    row.cells
      .map((cell) => cell.text.trim())
      .sort()
      .join("\n");
  const found = new Set(leant.map(cellsOf));
  // No table on such a page (a card over it would take the doubt off its rows), and no line close over a
  // card's name, or over any other row of cells, at its own edge but another card's range: such a line may
  // be the name's start, or the card's true first line with another value beside it.
  const tall = (row: PageRow) => row.places[0]!.bottom - row.places[0]!.top;
  const headsCard = (row: PageRow) => plainCards.has(row) && !RANGE_LABEL.test(fold(row.cells[0]!.text));
  const cards =
    tied.length > flat.length &&
    tied.every((row, i) => {
      const over = tied[i - 1];
      return (
        (plainCards.has(row) || found.has(cellsOf(row))) &&
        !tableOf(row) &&
        !(
          (headsCard(row) || (!plainCards.has(row) && row.cells.length > 1)) &&
          over &&
          !plainCards.has(over) &&
          onePage(over, row) &&
          Math.abs(over.places[0]!.left - row.places[0]!.left) < tall(row) / 2 &&
          row.places[0]!.top - over.places[0]!.bottom < 1.5 * tall(row)
        )
      );
    });
  cardsPage = cards;
  const rows = offSiteCodes(
    flagsApart(joinHeads(cards ? tied.map((row): PageRow => ({ ...row, unsure: true })) : leant)),
  );
  // A placed table's header is a row of cells, each a line of its own to the scan.
  // Each page's said order, worked out once, before any date is read.
  saidOrders = saidByPage(text.lines);
  shownOrders = shownByPage(text.lines);
  printedPlaces = !text.seen;
  foreignDates = notUs || mayBeDayFirst(text);
  // A legend explains its own page's marks: another report in the file may mean something else by the same one.
  const pages = new Map<number, PageRow[]>();
  for (const row of rows) {
    const page = row.cells[0]?.page ?? 0;
    pages.set(page, [...(pages.get(page) ?? []), row]);
  }
  legends = new Map([...pages].map(([page, own]) => [page, legendOf(own)]));
  try {
    return readRows(rows);
  } finally {
    foreignDates = false;
    saidOrders = undefined;
    shownOrders = undefined;
    pageLegend = undefined;
    legends = undefined;
  }
}

/**
 * The rows of a page no day was proved for, once the day is said (`day`: an entry's own, which its rows go on)
 * or set aside (none: for judging what was read of the rows themselves). The day's doubt is dropped, and a row
 * with no other doubt is in none.
 */
export const labDaySaid = (rows: readonly ScanRow<LabKey>[], day?: string): ScanRow<LabKey>[] =>
  rows.map(({ doubt, byField, ...row }) => {
    // One day for the page is never a row's whose own date is another (`dayApart`).
    if (!row.reading.unsure.includes("day") || (day && row.reading.values.dayApart))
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
  // A line of dates under a table's row, each under the column of this report's results or of the earlier
  // ones, says when the values over it were taken ("10/14/2026" under "6.82 H"): it heads no table of dates
  // of its own, whatever words stand before the dates (the end of the name over it).
  {
    let over: Table | null = null;
    rows.forEach((row, at) => {
      if (tables[at] && over && pageOn(row) === pageOn(rows[at - 1]) && daysUnder(row, over, rows[at - 1]))
        tables[at] = null;
      else if (tables[at])
        over = tables[at].columns.some(({ kind }) => kind === "result") ? tables[at] : null;
    });
  }
  const pageSpanish = tables.some((table) => table?.spanish) ? true : tables.some(Boolean) ? false : null;
  const looseSpanish = rows.some((row) => SPANISH_LINE.test(foldHead(row.text)));
  // A date's name that heads a column of dates names no day for the page.
  // A day is proved only by a label for when the sample was taken, beside its date: a reported date, a bare
  // "Date" and a heading's date are somebody's guess at it, and a guess ticks no row.
  const dates = datesIn(rows).filter((date) => !acrossOf(rows[date.row]!));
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
  /**
   * A row's day, by one rule: a day is sure only for rows on the page that names it itself, by a word for when
   * the sample was taken at a label's place, when no other day could claim them. Of the dates its page so
   * names, the nearest at or over the row (else the first). `mixed`: no day is proved, so the row is for a look
   * by its day and the person says the day once: the page names no such date (a page after the dated one too:
   * nothing proves it the same report), or one that reads two ways, or another date of another day stands
   * under rows already read, whatever names it and wherever it stands (a second report may begin there).
   */
  const otherDays = (at: number, table?: Table) => {
    const line = foldLine(
      table
        ? rows[at]!.cells.filter(
            (_, i) => columnAt(table.columns, rows[at]!.places[i]!)?.column.kind !== "previous",
          )
            .map((cell) => cell.text)
            .join(" ")
        : rows[at]!.text,
    );
    const days = [...line.matchAll(new RegExp(`(?<![\\d.,])${DATE}(?![.,]?\\d)`, "g"))].map((date) =>
      labDay(date[0], foreignDates, orderOf(rows[at])),
    );
    // A month's name beside a number in a form nobody reads ("January 9", "09JAN2026") is a date all the same.
    const named = new RegExp(`(?:^|[^\\p{L}])(?:${MONTH_NAME})(?!\\p{L})`, "u");
    return days.length ||
      !/\d/.test(line) ||
      !named.test(line.replace(/(\d)(?=\p{L})|(\p{L})(?=\d)/gu, "$1$2 "))
      ? days
      : [null];
  };
  /** A date that rows over it took their day from, with the last such row. */
  const late = new Map<number, number>();
  /**
   * The page a later page goes on from, by two proofs the pages print themselves: "Page 2 of 3" right after
   * "Page 1 of 3", and the same report's number on both. Such a page with no date of its own has the day of
   * the page it goes on from.
   */
  const goesOnFrom = new Map<number, number>();
  {
    const pages = [...new Set(rows.map(pageOn))];
    const said = new Map(
      pages.map((page) => {
        const own = rows.filter((row) => pageOn(row) === page).map((row) => foldLine(row.text));
        const numbered = own.flatMap((line) => PAGE_OF.exec(line) ?? []);
        const report = new Set(own.flatMap((line) => REPORT_NUMBER.exec(line)?.[1] ?? []));
        // A browser's print of one web page: its address and "2/3" at each page's foot, and when it was
        // printed at each page's head.
        const cellsOf = rows.filter((row) => pageOn(row) === page).flatMap((row) => row.cells);
        const one = (pattern: RegExp) => {
          const all = new Set(cellsOf.flatMap((cell) => pattern.exec(cell.text.trim())?.[0] ?? []));
          return all.size === 1 ? [...all][0]! : null;
        };
        const sheet = PRINT_SHEET.exec(one(PRINT_SHEET) ?? "");
        return [
          page,
          {
            n: Number(numbered[1]),
            of: Number(numbered[2]),
            report: report.size === 1 ? [...report][0]! : null,
            print:
              sheet && one(PRINT_ADDRESS) && one(PRINT_STAMP)
                ? {
                    n: Number(sheet[1]),
                    of: Number(sheet[2]),
                    from: `${one(PRINT_ADDRESS)} ${one(PRINT_STAMP)}`,
                  }
                : null,
          },
        ];
      }),
    );
    pages.forEach((page, i) => {
      const [now, before] = [said.get(page)!, i ? said.get(pages[i - 1]!)! : null];
      const printed =
        !!before?.print &&
        !!now.print &&
        now.print.from === before.print.from &&
        // Two reports' numbers on the two sheets are two reports, whatever the browser printed around them.
        !(now.report && before.report && now.report !== before.report) &&
        now.print.of === before.print.of &&
        now.print.n === before.print.n + 1;
      if (
        printed ||
        (before &&
          now.report &&
          now.report === before.report &&
          now.of === before.of &&
          now.n === before.n + 1)
      )
        // The page right before it, never the report's first: a page between them may name another day, and
        // then that day is this page's too (`dayAt` asks each page in turn).
        goesOnFrom.set(page, pages[i - 1]!);
    });
  }
  const dayAt = (
    at: number,
  ): { day: string | null; mixed?: true; asked?: string | null; askedAs?: string; unread?: true } => {
    const page = pageOf(at);
    const proved = dates.filter((date) => date.rank === 0 && pageOf(date.row) === page);
    // A page that goes on from another and prints no date of its own (a birth's aside) has that
    // page's day, where that page has one day alone.
    const first = goesOnFrom.get(page);
    if (first !== undefined && !proved.length) {
      const dated = rows.some(
        (row, k) =>
          pageOn(row) === page &&
          otherDays(k).length > 0 &&
          !BIRTH.test(foldLine(row.text)) &&
          // When a browser printed the page is no day of the report's.
          !PRINT_STAMP.test(row.cells[0]!.text.trim()),
      );
      const last = rows.map(pageOn).lastIndexOf(first);
      const from = dated || last < 0 ? null : dayAt(last);
      if (from?.day && !from.mixed) return { day: from.day };
    }
    const over = proved.filter((date) => date.row <= at);
    // Each result with its own day on the line under it: where a row stands over the page's first date of
    // taking, a date right under a row is that row's, never the next one's. It stays in doubt as any day
    // of a page that names two.
    const starts = (k: number) => found.some((row) => row.at === k) || loose.some((one) => one.at === k);
    const led =
      proved.length > 1 &&
      (at < proved[0]!.row ||
        [...found.map((row) => row.at), ...loose.map((one) => one.at)].some(
          (k) => k < proved[0]!.row && pageOf(k) === page,
        ));
    const under = led ? proved.find((date) => date.row === at + 1 && !starts(date.row)) : undefined;
    const chosen = under ?? over.at(-1) ?? proved[0];
    // Two dates of taking that each read two ways are two reports all the same: each keeps its own, as it
    // reads month first, in doubt. With no day at all, one pick for the page would put both on one day.
    const apart = proved.some((date) => !date.day && !!date.first && date.first !== chosen?.first);
    if (chosen && !chosen.day && chosen.first && apart) return { day: chosen.first, mixed: true };
    /**
     * Whether nothing else speaks against `day` as this row's: no second day of taking on the page, and no
     * line with a date of another day between the rows read under the chosen date and this row.
     */
    const alone = (day: string) => {
      // A page that names two days of taking: either could claim a row, wherever each stands (a card's date
      // may stand under its result as well as over it).
      // A date that reads two ways is the same day as one that reads one way only by a guess: like is
      // compared with like, and the two together are two days of taking.
      if (
        !chosen ||
        proved.some((date) => !date.day !== !chosen.day || (date.day ?? date.first ?? null) !== day)
      )
        return false;
      // A date under the row is its day only while no row is read under that date (see `late`).
      if (!over.length) late.set(chosen.row, Math.max(at, late.get(chosen.row) ?? 0));
      // Any line with a date of another day (one that can't be read too) between the rows read under the
      // chosen date and this row; a row's own line is its own.
      let readUnder = false;
      for (let k = chosen.row + 1; k < at; k++) {
        // The days of a row's own values, under their columns: this report's is the row's day said again,
        // and an earlier result's day claims no row. One that names another day for this report's value does.
        if (daysLines.has(k)) {
          const own = daysLines.get(k);
          if (own !== undefined && own !== day) return null;
          continue;
        }
        // A line read as a row for a look may be a heading with a date ("Visit on February 10").
        // A line with no header over it is a row too, though it joins `found` only at the end.
        const row = found.find((one) => one.at === k);
        // A date beside an earlier result, in that column of the row's own table, is that result's day.
        const strays = row?.table ? otherDays(k, row.table) : otherDays(k);
        const waits = !row && loose.some((one) => one.at === k) && !otherDays(k).length;
        // One whose day its own table gives (a date's column, a date down the side) is a row for certain, even
        // where that date can't be read.
        if (waits || (row && !(row.doubt && strays.length && !row.dated))) readUnder = true;
        else if (readUnder && pageOf(k) === page && strays.some((other) => !chosen.day || other !== day))
          return null;
      }
      return true;
    };
    // `unread`: the page names a date of taking that can't be read for sure. `asked`: it reads two ways, and
    // is asked once for the page; `askedAs`, as printed, only where its order is all that is in doubt: with
    // anything else against it (see `alone`) an answer to the order would prove no day.
    if (!chosen?.day)
      return {
        day: null,
        mixed: true,
        ...(chosen && { unread: true as const }),
        ...(chosen?.first && { asked: chosen.first }),
        ...(chosen?.first && chosen.printed && alone(chosen.first) === true && { askedAs: chosen.printed }),
      };
    // The nearest stays as what the page gave, in doubt: the review shows each day over its rows, and no
    // one pick answers for both.
    const sole = alone(chosen.day);
    if (sole === null) return { day: null, mixed: true };
    return sole ? { day: chosen.day } : { day: chosen.day, mixed: true };
  };
  // The labels each page repeats, for its own rows: another page's blocks may be another report's.
  const pageLabels = new Map(
    [...new Set(rows.map(pageOn))].map((page) => [
      page,
      labelsOf(rows.filter((row) => pageOn(row) === page)),
    ]),
  );
  const labelsOn = (row: PageRow | undefined) => pageLabels.get(pageOn(row)) ?? NO_LABELS;
  /** Each page's footnotes, by page and letter: a line of one cell, a lone small letter, then its words. */
  const footnotes = new Map(
    rows.flatMap((row, at) => {
      const note = row.cells.length === 1 ? FOOTNOTE_LINE.exec(row.text.trim()) : null;
      return note ? [[`${pageOf(at)} ${note[1]}`, lower(note[2]!)] as const] : [];
    }),
  );
  /** The values of the other rows a line gave, each with its day. */
  const besideOf = (read: readonly TableRead[], own: TableRead) =>
    read.filter((one) => one !== own).map((one) => ({ ...one.values, ...(one.day && { day: one.day }) }));
  /** One line's rows stand or fall together: a doubt in one cell may be any of theirs. */
  const together = (count: number, unread: boolean) => {
    if (!unread || !count) return;
    for (const one of found.slice(-count)) {
      one.doubt = "unsure";
      // The day said for it settles nothing of the line; a value in doubt by name is still asked about itself.
      if (count > 1 && one.reading.unsure.every((key) => key === "day")) delete one.byField;
    }
  };
  /** Tables a date of an earlier result was read in: by this reader's own say, so every row of theirs is for a look. */
  const earlierDated = new Set<Table>();
  /** How many lines of a table are such a date under its earlier results: a layout prints one under every row that has an earlier result. */
  const datesUnder = new Map<Table, number>();
  const doubtName = (row: ScanRow<LabKey>) => {
    if (row.doubt !== "past") row.doubt = "unsure";
    if (!row.reading.unsure.includes("name"))
      row.reading = { ...row.reading, unsure: [...row.reading.unsure, "name"] };
  };
  const found: PlacedRow[] = [];
  const loose: { row: Loose; at: number; last?: number; under?: true }[] = [];
  // A date alone on its line, that no line over it says is a birth or a printing: a stacked block's day when
  // it stands inside the block, or over it with no surer date on the page. For a look, since nothing names it.
  const bare = rows.flatMap((row, at) => {
    const date = new RegExp(`^(${DATE})(?:[ ,]+(?:at )?\\d{1,2}:\\d{2}(?: ?[ap]m)?)?$`).exec(
      foldLine(row.text),
    );
    const over = at > 0 && pageOf(at - 1) === pageOf(at) ? foldLine(rows[at - 1]!.text) : "";
    // One that can't be read for sure still stands there, with no day: no earlier date takes its place.
    return date && !NOT_THE_DAY.test(over) ? [{ at, day: labDay(date[1]!, foreignDates, orderOf(row)) }] : [];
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
      /** Its date column's head (or its own line's date) as printed, where it reads two ways and nothing says which. */
      askedAs?: string;
      /** The date its day is read from, as printed: quoted where it gives none. */
      printedDay?: string;
      /** The row's own date as printed, in a column of them, where nobody can read it: no other day is the row's. */
      unreadDate?: string;
      /** That date where it may start with its year (`ownAsked`): the row's day is asked by it. */
      ownAsked?: string;
    } = {},
  ) => {
    // The legend of the row's own page for as long as the row is made, whoever makes it and when (a headerless
    // row is made after the rest): what was in hand before comes back after.
    const outer = pageLegend;
    pageLegend = legends?.get(pageOf(at));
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
      bound && UNIT_ALONE.test(bound[2]!.split(" ")[0]!) && (!named.unit || named.unit === bound[2])
        ? { ...named, rangeText: bound[1]!, unit: bound[2]! }
        : named;
    // A mark nobody explains is no flag to save: the row keeps it in its line, in doubt by its flag.
    const unexplained = bounded.flag === "unknown";
    // A sign after a name that the legend gives another meaning ("Potassium *": sent out) is no part of it.
    const noted = new RegExp(`^(.*\\S)\\s*(${SIGN})$`).exec(bounded.name ?? "");
    // A footnote's sign at a name's end (a dagger, a star, a raised digit) is no part of the name: off it.
    // What it means is the page's to say: a flag the row doesn't show, by the page's legend, leaves the flag
    // for a look; so does a star nothing explains on a row with no flag, for a star may mark a value.
    const raised = RAISED_IN_NAME.test(bounded.name ?? "");
    const signed = raised ? null : FOOT_SIGN.exec(bounded.name ?? "");
    const signMeans = signed ? pageLegend?.get(signed[2]!) : undefined;
    // With no legend read for it, a sign may still be the page's mark for a value out of range ("Values
    // marked † are outside the reference range"): on a value outside its own range with no flag, it asks.
    const [value, bottom, top] = [plain(bounded.result), plain(bounded.low), plain(bounded.high)];
    const outside = value < bottom || value > top;
    const signFlag =
      !!signed &&
      (signMeans === undefined
        ? !bounded.flag && (/\*/.test(signed[2]!) || outside)
        : signMeans !== "note" && bounded.flag !== signMeans);
    // A lone small letter after a name is a footnote's mark where the page has that letter's footnote ("a
    // Performed at a reference laboratory"): off the name. Its words set no flag (they may tell of the test,
    // not of this value); where they speak of one the row's own flag doesn't show, the flag is for a look.
    const lettered = FOOTNOTED.exec(bounded.name ?? "");
    const footnote = lettered ? footnotes.get(`${pageOf(at)} ${lettered[2]}`) : undefined;
    const footFlag = footnote === undefined ? "note" : meant(footnote);
    const values: Values = {
      ...bounded,
      ...(noted && pageLegend?.get(noted[2]!) === "note" && { name: noted[1]! }),
      ...(signed && { name: signed[1]! }),
      ...(lettered && footnote !== undefined && { name: lettered[1]! }),
    };
    if (unexplained) delete values.flag;
    // A block's own date line stands under its name; a date column's day is its values' own.
    // One that can't be read gives no day: in doubt by it, and so is a row whose own Date can't be.
    const noDay = { day: null, mixed: true as const } as ReturnType<typeof dayAt>;
    const paged =
      more.unreadDate !== undefined || more.ownAsked !== undefined || column === null
        ? noDay
        : column === undefined
          ? dayAt(last)
          : { day: column };
    const said = paged.day;
    // Of its own page: a date alone on another page is another report's for all anyone knows.
    const alone =
      last > at ? bare.filter((one) => one.at <= last && pageOf(one.at) === pageOf(at)).at(-1) : undefined;
    // Over the block it is the day only with no named date on the page: one that can't be read still asks.
    const mine = !!alone && (alone.at > at || (!said && !paged.unread));
    const own = mine ? alone.day : null;
    /** The block's own date can't be read for sure: its day is asked. */
    const unreadOwn = mine && !own;
    // A row with no day whose own line prints a date that reads two ways keeps that date, read month first,
    // in doubt: rows that print different dates never wait for one pick together.
    // One that prints the page's own asked date again waits for that one pick with the rest.
    const printedOwn =
      !own && !said && !unreadOwn && column === undefined ? ownFirst(source, orderOf(rows[at])) : null;
    // One that may start with its year is under no day until it is said: neither of the two is near the other.
    const yearOwn =
      more.ownAsked ??
      (printedOwn && printedOwn.day !== paged.asked && mayBeYearFirst(printedOwn.printed ?? "")
        ? printedOwn.printed
        : undefined);
    const printedDay = printedOwn && !yearOwn && printedOwn.day !== paged.asked ? printedOwn.day : null;
    // The date in doubt as it is printed, where the doubt is which way it reads: the review asks by it.
    // Never a row's own date in some column (a printing's, a birth's): an answer to its order would prove no
    // day of taking. It stays as read month first, in doubt.
    // Nor where its line prints another such date than the page's: the page's answer says nothing of it.
    const others =
      column === undefined && ownTwoWay(source, orderOf(rows[at])).some((one) => one !== paged.asked);
    const askedAs = yearOwn
      ? // On a line of its own, or in a column of dates of taking; another column's date is nobody's day.
        more.ownAsked || !from
        ? yearOwn
        : undefined
      : unreadOwn || printedDay || others
        ? undefined
        : !own && column === undefined
          ? paged.askedAs
          : more.askedAs;
    const day = unreadOwn || yearOwn ? null : (own ?? said ?? printedDay);
    const apart = day
      ? undefined
      : (more.unreadDate ?? yearOwn ?? (column === null ? more.printedDay : undefined));
    // A day that may be another report's is in doubt by name: the review marks its date.
    const mixed = (!own && !!paged.mixed) || !!printedDay || unreadOwn || !!yearOwn;
    // The day's doubt is named (`fields`), so that saying the day settles it and nothing else of the row.
    unsure ||= !!own;
    const long =
      (values.name?.length ?? 0) > LAB_VALUE_LIMITS.name ||
      (values.result?.length ?? 0) > LAB_VALUE_LIMITS.text ||
      (values.unit?.length ?? 0) > LAB_VALUE_LIMITS.unit ||
      (values.rangeText?.length ?? 0) > LAB_VALUE_LIMITS.rangeText;
    // A value that isn't one by its shape is in doubt by name: the unit, the range in words, the result.
    // A name that ends on a comma or an open bracket isn't title, and one with a unit in it took too much.
    const title = (values.name ?? "").trim();
    const fields: LabKey[] = [
      ...(more.fields ?? []),
      ...(mixed && !more.fields?.includes("day") ? ["day" as const] : []),
      // A footnote that speaks of a flag the row doesn't show: the flag is for a look.
      ...(unexplained || signFlag || (footFlag !== "note" && values.flag !== footFlag)
        ? ["flag" as const]
        : []),
      ...(/[,(/-]$/.test(title) ||
      // A flag's mark at a name's end is the row's flag printed in the name's cell, not a test's name.
      NAME_MARK.test(title) ||
      // Nor is a lone small letter there, a footnote's mark nothing on the page explains.
      FOOTNOTED.test(title) ||
      raised ||
      nearKnown(title) ||
      (!more.fields?.includes("name") && isTwoNames(title, rows[at])) ||
      title.split(/\s+/).some((word) => {
        const bare = word.replace(/^[([]|[)\],]$/g, "");
        return word === "(%)" || (PER_VOLUME.test(bare) && !/^a\/g$/i.test(bare));
      })
        ? ["name" as const]
        : []),
      ...((values.result && !isSureResult(values.result.trim())) || farOut(values)
        ? ["result" as const]
        : []),
      ...(values.unit && !isSureUnit(values.unit) && !(isGas(values.name) && /^mmhg$/i.test(values.unit))
        ? ["unit" as const]
        : []),
      // A number with no unit read is never sure, unless its test has none by its nature (a ratio, pH): the
      // unit may stand on the page where nobody looked (a "%" the reader never saw).
      ...(!values.unit &&
      !more.past &&
      new RegExp(`^${COMPARED}$`).test((values.result ?? "").trim()) &&
      !isUnitless(values.name)
        ? ["unit" as const]
        : []),
      ...(values.rangeText &&
      !SURE_RANGE.test(values.rangeText.trim()) &&
      !isResultWords(values.rangeText) &&
      !SEEN_WORDS.test(fold(values.rangeText).replace(/\s+/g, " "))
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
          [
            ...(more.apart ?? []),
            ...(lettered && footnote !== undefined ? [lettered[0]] : []),
            ...(signed ? [signed[2]!] : []),
          ],
          pageSpanish ?? looseSpanish,
          // A stacked page's own labels stand in its blocks, never in a table's cells.
          from ? NO_LABELS : labelsOn(rows[at]),
          printedDay,
          orderOf(rows[at]),
        );
    // The line under a row with no range that says one in words ("Below 100 is normal; 100 to 125 is ...") is
    // the row's own: its range is in doubt by name, for nobody read it.
    const under = pageOf(last + 1) === pageOf(at) ? rows[last + 1] : undefined;
    const worded =
      !!under && values.low === undefined && !values.rangeText && RANGE_WORDS_LINE.test(foldLine(under.text));
    if (worded) fields.push("rangeText");
    found.push({
      at,
      last,
      reading: {
        values:
          askedAs && fields.includes("day")
            ? { ...dated, dayAsked: `${askedAs}\n${pageOf(at)}` }
            : apart
              ? { ...dated, dayApart: `${apart}\n${pageOf(at)}` }
              : dated,
        unsure: fields,
      },
      source: worded ? `${source}\n${under.text}` : source,
      ...(more.past
        ? { doubt: "past" as const }
        : (unsure || long || left.length > 0 || fields.length > 0) && { doubt: "unsure" as const }),
      ...(!more.past && !unsure && !long && !left.length && fields.length > 0 && { byField: true as const }),
      ...(from && { table: from.table, shown: from.shown || !!parted?.lab }),
      ...(column !== undefined && { dated: true as const }),
    });
    pageLegend = outer;
    return left.length > 0 || fields.some((key) => key !== "day");
  };
  /** A reading of row `at` by its own page's legend, with what was in hand before put back after. */
  const byLegend = <Read>(at: number, read: () => Read): Read => {
    const outer = pageLegend;
    pageLegend = legends?.get(pageOf(at));
    try {
      return read();
    } finally {
      pageLegend = outer;
    }
  };
  /** Whether a row under row `at`, on its page and before any header, is the table's by a range or a unit of a lab's. */
  let onward: { table: Table; from: number; end: number; hit: number } | undefined;
  const goesOnUnder = (at: number, from: Table) => {
    // A cell that is a column's heading makes the row a header, whatever stands under it.
    // So does a heading of a table that is no lab's (medicines, vitals): its rows hold numbers and units too.
    if (
      rows[at]!.cells.some((cell) => {
        const head = foldHead(cell.text);
        return NOT_LAB_HEAD.test(head) || HEADS.some(([, pattern]) => pattern.test(head));
      })
    )
      return false;
    // One walk down serves every row over its find: a long run of rows of words is read once, not once each.
    if (onward && onward.table === from && at >= onward.from && at < onward.end) return onward.hit > at;
    let k = at + 1;
    let hit = -1;
    for (; hit < 0 && k < rows.length && pageOf(k) === pageOf(at) && !tables[k]; k++)
      if (
        tableRow(rows[k]!, from).some(
          ({ values }) => new RegExp(`^${COMPARED}$`).test(values.result ?? "") && values.low !== undefined,
        )
      )
        hit = k;
    onward = { table: from, from: at, end: hit < 0 ? k : hit, hit };
    return hit > at;
  };
  /** Whether a range stands alone, in numbers or words or after a label, before the first row from `at` on. */
  const rangeOver = (at: number, from: Table) => {
    for (let k = at; k < rows.length && pageOf(k) === pageOf(at) && !tables[k]; k++) {
      const line = fold(rows[k]!.text);
      // A range in words after whose it is ("Adult: Negative"): no row of a test, though it reads like one.
      if (
        rows[k]!.cells.length === 1 &&
        /^[^:\d]+:\s*\S/.test(line) &&
        isResultWords(line.replace(/^[^:]+:\s*/, ""))
      )
        return true;
      if (tableRow(rows[k]!, from).some(({ values }) => !!values.name)) return false;
      if (
        rows[k]!.cells.length === 1 &&
        (RANGE_ALONE.test(line) ||
          isWhole(RESULT_WORDS, line) ||
          (RANGE_LABEL.test(line) && afterRangeLabel(line) !== "") ||
          // A range after whose it is ("Adult: 8.0 - 10.5"): a number in a line of one cell is enough.
          /\d/.test(line))
      )
        return true;
    }
    return false;
  };
  let table: Table | null = null;
  let across: Across | null = null;
  /** The table row last read, for a name that goes on under it. */
  let last: { at: number; row: PageRow; count: number } | null = null;
  /** The page the table's header stands on. */
  let tablePage = 0;
  /** The row last taken as the end of the name over it. */
  let wrapped = -1;
  /** Tables where a range under a row was joined with no heading to say whose it is. */
  const unsaid = new Set<Table>();
  /** A header's second line: a heading, no part of the name under it. */
  const headed = new Set<number>();
  /** A line taken as the end of the name over it: no start of the name under it. */
  const ended = new Set<number>();
  /** Lines that say when the values over them were taken, each with the day under this report's results, if any. */
  const daysLines = new Map<number, string | null | undefined>();
  /** Under a heading over what is no lab result (`OTHER_SECTION`): nothing is read. */
  let off = false;
  /** Lines of a table with only an earlier result printed. */
  const earlierOnly = new Set<number>();
  for (let at = 0; at < rows.length; at++) {
    const row = rows[at]!;
    pageLegend = legends?.get(pageOf(at));
    /** A line under a table read by its own shape: nothing but its shape says it is a result. */
    let shaped = false;
    if (tables[at]) {
      // Its column of earlier results has a day only where its own page names one.
      const named = tables[at]!.columns.some(({ kind }) => kind === "previous")
        ? previousDayOf(rows.filter((_, k) => pageOf(k) === pageOf(at)))
        : null;
      tablePage = pageOf(at);
      table = named ? { ...tables[at]!, previousDay: named } : tables[at]!;
      across = null;
      last = null;
      off = false;
      // A header's cell wrapped onto a second line ("Standard" over "Range"): a column nobody knew whose two
      // lines together are a heading's words. Only where every cell of that line ends a heading so.
      const second = pageOf(at + 1) === pageOf(at) ? rows[at + 1] : undefined;
      if (
        second &&
        !tables[at + 1] &&
        !/\d/.test(second.text) &&
        second.cells.length < table.columns.length
      ) {
        const columns = [...table.columns];
        const ends = second.cells.every((cell, i) => {
          const over = columnAt(columns, second.places[i]!);
          const k = over && !over.across ? columns.indexOf(over.column) : -1;
          const head = k < 0 || columns[k]!.kind ? "" : `${columns[k]!.head} ${foldHead(cell.text)}`;
          const kind = head ? HEADS.find(([, pattern]) => pattern.test(head))?.[0] : undefined;
          if (!kind || kind === "name" || kind === "date" || columns.some((column) => column.kind === kind))
            return false;
          columns[k] = { ...columns[k]!, kind, head };
          return true;
        });
        if (ends) {
          table = { ...table, columns };
          at++;
          headed.add(at);
          continue;
        }
      }
      // A heading for the range alone on the header's second line, where no column is the range's.
      if (
        second?.cells.length === 1 &&
        !tables[at + 1] &&
        !table.columns.some(({ kind }) => kind === "range") &&
        RANGE_HEAD.test(foldHead(second.text)) &&
        // A range before any row shows the ranges stand over their rows: unsaid.
        !rangeOver(at + 2, table)
      ) {
        table = { ...table, rangeUnder: true };
        at++;
        headed.add(at);
      }
      continue;
    }
    // A visit summary's other sections are no results: off at their heading, on again at a results heading.
    const heading =
      row.cells.length === 1 && !/\d/.test(row.text) ? foldHead(row.text.replace(/[:\s]+$/, "")) : "";
    // Only a lab's table ends so: lines with no header over them are each judged by their own shape, and a
    // pasted page's menu ("Medications") is over no table. A new page starts on again.
    if (off && at > 0 && pageOf(at) !== pageOf(at - 1)) off = false;
    // In a table a heading stands where its names do: a word alone under another column is that cell's end
    // (a range wrapped to "Goal" under "<100").
    // Only as a cell's end shows itself: lined up with a cell of the row right over it (the last of the page
    // before too), by where both start, where both end, or their middles: a range set right or centered
    // wraps so. A heading set in the middle of the page ("Medications" over the values) lines up with none.
    const over = at > 0 && !tables[at - 1] ? rows[at - 1]! : null;
    const own = row.places[0];
    const near = Math.max(own ? (own.right - own.left) / Math.max(row.text.trim().length, 1) : 0, 1);
    const aside =
      !!table &&
      !!heading &&
      !!own &&
      columnAt(table.columns, own)?.column.kind !== "name" &&
      !!over?.places.some(
        (place, k) =>
          k > 0 &&
          (Math.abs(place.left - own.left) <= near ||
            Math.abs(place.right - own.right) <= near ||
            Math.abs(place.left + place.right - own.left - own.right) <= near),
      );
    if (heading && !aside && OTHER_SECTION.test(heading) && (table || across || off)) {
      [table, across, last, off] = [null, null, null, true];
      continue;
    }
    if (off && heading && RESULTS_SECTION.test(heading)) off = false;
    if (off) continue;
    // With only an earlier result printed, a row has none of this report's to miss.
    if (table && !tables[at]) {
      const { columns } = table;
      const kinds = row.places.map((place) => columnAt(columns, place)?.column.kind);
      if (kinds.includes("previous") && !kinds.includes("result")) earlierOnly.add(at);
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
      headed.add(at);
      continue;
    }
    if (across) {
      const read = acrossRow(row, across);
      if (read) {
        // A row of the columns' units or ranges is the header's own.
        if (!read.length) headed.add(at);
        const before = found.length;
        const unread = read.map((one) =>
          push(at, one.values, row.text, one.unsure, at, one.day, undefined, {
            beside: besideOf(read, one),
            ...(one.asks && { askedAs: one.asks }),
            ...(one.printedDay && { printedDay: one.printedDay }),
          }),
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
      !row.cells.some((cell) => /\d/.test(cell.text)) &&
      row.cells.every((cell) => {
        const said = cell.text.trim();
        return (
          said.split(/\s+/).length <= 3 &&
          !isWhole(RESULT_WORDS, said) &&
          // What a sample looks like or holds is a value too ("Few", "None seen"), and no heading.
          !SEEN_WORDS.test(fold(said)) &&
          !EMPTY.test(said) &&
          labFlagOf(said) === undefined
        );
      }) &&
      // And no row under it still shows the lab's table going on: then it is a row of words itself.
      !goesOnUnder(at, table)
    ) {
      [table, last] = [null, null];
      continue;
    }
    // Date columns give their days for sure on their header's page alone: the next page's rows may be another
    // report's. A page that names its own day of taking is one: the table ends. On any other, the rows that
    // fit the columns are still read by them, each day for a look.
    const away = !!table?.days.size && pageOf(at) !== tablePage;
    if (away && dates.some((date) => date.rank === 0 && pageOf(date.row) === pageOf(at)))
      [table, last] = [null, null];
    if (table && pageOf(at) === tablePage && daysUnder(row, table, rows[at - 1])) {
      // The days of the row over it: no row. Words before the dates are the end of that row's name, but a heading's.
      const words = row.cells.find((_, i) => !DATE_CELL.test(foldLine(row.cells[i]!.text)));
      if (words && last?.count && last.at === at - 1)
        for (const above of found.slice(-last.count)) {
          if (isHeadingUnder(words.text.trim(), above.reading.values.name ?? "")) continue;
          above.reading.values.name = `${above.reading.values.name ?? ""} ${words.text.trim()}`.trim();
          above.source += `\n${row.text}`;
          doubtName(above);
        }
      if (
        row.cells.some(
          (cell, i) =>
            DATE_CELL.test(foldLine(cell.text)) &&
            columnAt(table!.columns, row.places[i]!)?.column.kind === "previous",
        )
      )
        datesUnder.set(table, (datesUnder.get(table) ?? 0) + 1);
      const own = row.cells.find(
        (cell, i) =>
          DATE_CELL.test(foldLine(cell.text)) &&
          columnAt(table!.columns, row.places[i]!)?.column.kind === "result",
      );
      daysLines.set(
        at,
        own
          ? labDay(DATE_CELL.exec(foldLine(own.text))![1] ?? own.text, foreignDates, orderOf(row))
          : undefined,
      );
      wrapped = at;
      ended.add(at);
      last = null;
      continue;
    }
    if (table) {
      const from = table;
      /**
       * Words alone that say the name of the row right under them, its heading, or of the row over them again, a
       * small table's title: no end of the name over them.
       */
      const heading =
        row.cells.length === 1 &&
        ((last?.at === at - 1 && saysOwn(row.text, last.row.cells[0]?.text ?? "")) ||
          (pageOf(at + 1) === pageOf(at) &&
            (rows[at + 1]?.cells.length ?? 0) > 1 &&
            saysOwn(row.text, rows[at + 1]!.cells[0]!.text)));
      // On a later page than the header's, the columns are another page's: a row is read by them only where
      // each of its cells is what its column holds; any other is read by its own shape.
      const fit = pageOf(at) === tablePage || fits(row, from);
      // A range alone on the line under its row, in a table with no column for it: the row's own. It is sure
      // where the header's second line says so; with nothing to say whose it is, it is for a look by name.
      const next = pageOf(at + 1) === pageOf(at) && !tables[at + 1] ? rows[at + 1] : undefined;
      const lone = (one: PageRow | undefined) =>
        one?.cells.length === 1 &&
        (RANGE_ALONE.test(fold(one.text)) ||
          // A result's word is a range where the heading says ranges stand so; a flag's word never is one.
          (!!from.rangeUnder &&
            isWhole(RESULT_WORDS, one.text.trim()) &&
            labFlagOf(one.text, from.spanish) === undefined));
      // A second range alone under the first (one for men, one for women): nothing says which is the row's.
      // So with a second one after a label, with a colon or none ("Female: 12.0 - 15.5", "Female 12.0 - 15.5").
      // Proved from the row outward: its block is the lines of one cell under it, down to the next row of
      // the table, and a second line there with a number or a label's colon may be a range too.
      // Looked for only where a range under the row is taken: no other row asks it (B-3880).
      const isTwice = () => {
        let twice = false;
        for (let k = at + 2; !twice && k < rows.length; k++) {
          // Over a page's end too: the block may go on there, under the table's header printed again.
          if (tables[k]) {
            if (pageOf(k) === pageOf(at)) break;
            const first =
              rows[headed.has(k + 1) || RANGE_HEAD.test(foldHead(rows[k + 1]?.text ?? "")) ? k + 2 : k + 1];
            twice = !!first && first.cells.length === 1 && (lone(first) || /\d|:/.test(first.text));
            break;
          }
          // A line of more cells that gives the table no row is no row's end: a page's foot ("Patient: … |
          // Page 2 of 2"), or a second range after whose it is ("> 50 years | 0 - 30").
          if (rows[k]!.cells.length > 1 && tableRow(rows[k]!, from).length) break;
          twice = lone(rows[k]) || /\d|:/.test(rows[k]!.text);
        }
        return twice;
      };
      const under =
        fit && !from.columns.some(({ kind }) => kind === "range") && lone(next) && !lone(row)
          ? next
          : undefined;
      const ranged = under ? tableRow(row, from, under.text) : [];
      const below = ranged.length && ranged.every(({ past }) => !past) ? under : undefined;
      const read = below ? ranged : fit ? tableRow(withDayUnder(row, next, from), from) : [];
      // A line of one cell that the columns read nothing from and that shows a lab's value by its own shape
      // (a range or a flag on it) is a row all the same: lines pasted with no tabs under a tabbed table.
      const whole =
        !read.length && row.cells.length === 1
          ? shapeRow(row, pageSpanish ?? looseSpanish, labelsOn(row))
          : null;
      const byShape = !!whole?.proof;
      if (read.length) {
        const before = found.length;
        const unreadOwn = unreadDate(row, from);
        const asksOwn = ownAsked(row, from);
        const unread = read.map((one) => {
          const guessed =
            below && (!from.rangeUnder || isTwice())
              ? [one.values.low !== undefined ? ("low" as const) : ("rangeText" as const)]
              : [];
          const days = one.asks !== undefined || (away && !!one.day) ? ["day" as const] : [];
          if (guessed.length) unsaid.add(from);
          const fields = [...(one.fields ?? []), ...days, ...guessed];
          return push(
            at,
            one.values,
            below ? `${row.text}\n${below.text}` : row.text,
            one.unsure,
            below ? at + 1 : at,
            one.day,
            { table: from, shown: !!one.shown },
            {
              beside: [...besideOf(read, one), ...(one.pieces ? [{ name: one.pieces }] : [])],
              apart: one.apart ?? [],
              ...(one.past && { past: true }),
              // On the header's own page: on a later one the columns are another page's, a doubt of its own.
              ...(one.asks && !away && { askedAs: one.asks }),
              ...(one.printedDay && { printedDay: one.printedDay }),
              ...(unreadOwn && one.day === undefined && { unreadDate: unreadOwn }),
              ...(asksOwn && one.day === undefined && { ownAsked: asksOwn }),
              ...(fields.length > 0 && { fields }),
            },
          );
        });
        together(found.length - before, unread.some(Boolean));
        // Words alone over a row, that no heading's look sets apart, may be the start of its name ("Urine"
        // over "Creatinine", "Estimated Average" over "Glucose"): the name is for a look, with those words.
        const over =
          at > 0 && wrapped !== at - 1 && !tables[at - 1] && !headed.has(at - 1) ? rows[at - 1]! : null;
        if (over && mayStart(over, row, from) && !tableRow(over, from).length)
          for (const under of found.slice(before)) {
            if (saysOwn(over.text, under.reading.values.name ?? "")) continue;
            under.source = `${over.text}\n${under.source}`;
            doubtName(under);
          }
        last = below ? null : { at, row, count: found.length - before };
        if (below) at++;
      } else if (
        byShape &&
        // Only a bracket opens a wrapped name's end that holds a value's shape ("(CA) 125 High"): a line
        // that opens on a small letter or a digit there is a row of its own ("eGFR 75 mL/min/1.73m2 >59").
        !(/^[([]/.test(row.text.trim()) && last?.count && last.at === at - 1 && goesOn(row, last.row, table))
      ) {
        [last, wrapped, shaped] = [null, at, true];
      } else if (
        last?.count &&
        last.at === at - 1 &&
        !heading &&
        goesOn(row, last.row, table, printedPlaces ? next : undefined)
      ) {
        // A line that is the name's end only by standing close under it may as well start the next row's
        // name ("Alkaline" over "Phosphatase | 61"): that row still sees it over itself, and asks.
        if (goesOn(row, last.row, table)) wrapped = at;
        ended.add(at);
        // A long name wrapped under its row: the rest of it, for each value the row gave.
        for (const above of found.slice(-last.count)) {
          above.reading.values.name = `${above.reading.values.name ?? ""} ${row.text.trim()}`.trim();
          above.source += `\n${row.text}`;
          // Words under a name may be its end or a remark: the name is for a look.
          doubtName(above);
        }
        last = null;
      } else if (last?.count && last.at === at - 1 && !heading && mayGoOn(row, last.row, table)) {
        // Words under a name that start anew may still be its end ("Hepatitis B Surface" over "Antibody").
        for (const above of found.slice(-last.count)) {
          above.source += `\n${row.text}`;
          doubtName(above);
        }
        last = null;
      } else last = null;
      // On a later page than the header's, a line the columns don't read may be a row with no header of its
      // own: it is read by its shape, never dropped unsaid.
      // One that fits a table with a column of earlier results and has no value of its own has none: its
      // earlier value is never read as this report's.
      if (
        read.length ||
        (!shaped &&
          (pageOf(at) === tablePage || (fit && from.columns.some(({ kind }) => kind === "previous"))))
      )
        continue;
    }
    const spanish = pageSpanish ?? looseSpanish;
    const labels = labelsOn(row);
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
    if (!one) {
      // A row under a table from the page before that neither fits its columns nor reads by its own shape
      // is still read by the columns, for a look: never dropped unsaid.
      if (table && pageOf(at) !== tablePage) {
        const from = table;
        const read = tableRow(row, from);
        for (const each of read)
          push(
            at,
            each.values,
            row.text,
            true,
            at,
            each.day,
            { table: from, shown: !!each.shown },
            {
              beside: besideOf(read, each),
              apart: each.apart ?? [],
              ...(each.printedDay && { printedDay: each.printedDay }),
              ...(each.day && { fields: ["day" as const] }),
            },
          );
      }
      continue;
    }
    // Under a table that goes on from the page before, a row is the report's by where it stands.
    // One read by its shape under a table on the table's own page may be a note in a result's shape (a goal,
    // an earlier value, a cut-off with its flag): for a look, and it says so by its name.
    const mine: Loose = shaped
      ? { ...one, unsure: true, fields: [...(one.fields ?? []).filter((key) => key !== "name"), "name"] }
      : one;
    loose.push({ row: mine, at, ...(table && { under: true as const }) });
    at += one.rows - 1;
  }
  // No row is in hand now: no page's legend holds until one is read again (`push`, `byLegend`).
  pageLegend = undefined;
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
  /** Words that open on a label's and hold nothing else, or a value in words, a flag or a unit after them. */
  const labelled = (words: readonly string[]) => {
    const first = words.findIndex((word) => !STRAY_LABEL.test(foldHead(word)));
    if (first < 0) return true;
    const rest = words.slice(first).join(" ");
    return (
      first > 0 &&
      (isWhole(RESULT_WORDS, rest) ||
        isWhole(QUALITATIVE, rest) ||
        SEEN_WORDS.test(rest) ||
        UNIT_ALONE.test(rest) ||
        labFlagOf(rest, pageSpanish ?? looseSpanish) !== undefined)
    );
  };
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
      // A flag in words alone on its line ("Out of range", "Within range").
      (few && labFlagOf(line, pageSpanish ?? looseSpanish) !== undefined) ||
      // A label alone ("Result", "Normal range"), or before a value, a flag or a unit ("Reference: Yellow",
      // "Result: Not detected"). A report's status ("Status: Final") and a note that only has a label's word
      // in it ("Fasting reference interval") are the page's own, and no part of a block.
      (few && labelled(words)) ||
      // A range's label with its colon and anything after it ("Reference: Not established") is a range's line.
      (few && /^[^:]+:\s*\S/.test(line) && RANGE_LABEL.test(line) && afterRangeLabel(line) !== "") ||
      // So is a value's label with its colon and words nobody knows after it ("Result: Borderline"); a
      // report's status is not.
      (few &&
        /^[^:]+:\s*\S/.test(line) &&
        line
          .split(":")[0]!
          .trim()
          .split(/\s+/)
          .every(
            (word) => STRAY_LABEL.test(foldHead(word)) && !/^(?:status|estado)$/.test(foldHead(word)),
          )) ||
      // And a value's own label with no colon before words nobody knows ("Result Borderline"): the block
      // reader takes that for a value too, so it is one here.
      (few && words.length > 1 && /^(?:value|results?|valor|resultados?)$/.test(foldHead(words[0]!))) ||
      // And a range's own label with no colon before words nobody knows ("Reference Not established"): the
      // block reader takes that for a range's line too.
      (few &&
        words.length > 1 &&
        /^(?:reference|ref|referencia|range|rango|normal|expected|esperado|standard|interval|intervalo)$/.test(
          foldHead(words[0]!),
        )) ||
      (few &&
        words.some(
          (word) =>
            new RegExp(`^${COMPARED}$`).test(word) ||
            ((word.length > 1 || /[↑↓*!]/.test(word)) &&
              byLegend(at, () => labFlagOf(word, pageSpanish ?? looseSpanish)) !== undefined),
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
    if (
      !byLegend(one.at - 1, () => isBlockName(said, pageSpanish ?? looseSpanish)) ||
      !(/,$/.test(said) || /^[\p{Ll}\d]/u.test(name))
    )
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
    loose.forEach(({ row, at, under }, i) => {
      const listed = row.day !== undefined;
      if (!shown && !listed && !under) return;
      const beside = [loose[i - 1], loose[i + 1]].some((near) => near?.row.proof);
      const plain = !row.proof && !row.values.unit;
      // A history's line is its test's value by where it stands, whatever it shows.
      if (plain && !beside && !listed) return;
      // A card of a name over its value alone, with no range's line, right against a full card of the same
      // run, its unit a lab's by its shape: nothing but where it stands shows the words over the value to be
      // a test's name ("Goal", "Last visit" stand so too), so the row is for a look, and says so by its name.
      const [prev, after] = [loose[i - 1], loose[i + 1]];
      const full = (near: (typeof loose)[number] | undefined, joins: boolean) =>
        !!near && joins && near.row.proof && near.row.rows > 2 && near.row.day === undefined;
      const carded =
        !row.proof &&
        !listed &&
        row.rows === 2 &&
        !!row.values.unit &&
        isShapedUnit(row.values.unit, isGas(row.values.name)) &&
        // A card with its range said in words under it says why already.
        !RANGE_WORDS_LINE.test(foldLine(rows[at + row.rows]?.text ?? "")) &&
        (full(prev, !!prev && prev.at + prev.row.rows === at) || full(after, after?.at === at + row.rows));
      push(at, row.values, row.source, row.unsure || !row.proof, at + row.rows - 1, row.day, undefined, {
        apart: row.apart ?? [],
        past: listed,
        ...(row.printedDay && {
          printedDay: row.printedDay,
          ...(row.day === null && firstWay(row.printedDay) && { askedAs: digitsOf(row.printedDay)! }),
        }),
        ...((row.fields || carded) && {
          fields: [
            ...(row.fields ?? []),
            ...(carded && !row.fields?.includes("name") ? ["name" as const] : []),
          ],
        }),
      });
    });
  // A table with a date a column is a lab's only when one of its rows shows it: a unit of a lab's shape, a
  // range or a flag. With none it is anybody's log (doses, a watch's numbers), and gives nothing.
  const logs = new Set(
    found.flatMap(({ table: from }) =>
      from?.days.size && !found.some((row) => row.table === from && row.shown) ? [from] : [],
    ),
  );
  const doubt = (row: PlacedRow, key: LabKey) => {
    if (row.reading.unsure.includes(key)) return;
    row.reading = { ...row.reading, unsure: [...row.reading.unsure, key] };
    if (!row.doubt) [row.doubt, row.byField] = ["unsure", true];
  };
  // In a table whose ranges stand apart with nothing to say whose each is, a row left with none may have
  // lost its own to the row over it: its range is for a look.
  for (const row of found)
    if (
      row.table &&
      unsaid.has(row.table) &&
      row.doubt !== "past" &&
      row.reading.values.low === undefined &&
      !row.reading.values.rangeText
    )
      doubt(row, "rangeText");
  // Where the header says the ranges stand under their rows, a range is its row's for sure only while every
  // row of the table has one and none was in doubt: a row with none shows the ranges may stand over their
  // rows, the first with none, or that a line of two cells was a second range ("Female | 12.0 - 15.5").
  const under = new Map<Table, PlacedRow[]>();
  for (const row of found)
    if (row.table?.rangeUnder && row.doubt !== "past")
      under.set(row.table, [...(under.get(row.table) ?? []), row]);
  for (const [from, theirs] of under) {
    const has = (row: PlacedRow) => row.reading.values.low !== undefined || !!row.reading.values.rangeText;
    if (theirs.every(has) && !unsaid.has(from)) continue;
    for (const row of theirs)
      if (has(row)) doubt(row, row.reading.values.low !== undefined ? "low" : "rangeText");
  }
  // A range or a unit said on a labelled line of its own that no row took ("Reference range: 4.8 - 5.6",
  // "Desired: <150", "Goal: 0.4-4.5", "Units: ng/mL" under a table) is some row's over it, and nothing says
  // whose: a row over it with none of its own never ticks without it. Known by what stands after the colon
  // (a range's or a unit's shape), whatever the label's words; a date's, a phone's or a page's line is none.
  rows.forEach((line, k) => {
    if (taken.has(k) || tables[k] || headed.has(k) || line.cells.length !== 1) return;
    const said = /^([^:]{1,40}):\s*(\S.*)$/.exec(fold(line.text));
    if (!said || HAS_DATE.test(foldLine(line.text)) || NOT_A_TEST.test(foldHead(said[1]!))) return;
    // Nor is a page's or a phone's number.
    if (/^(?:page|pagina|pag|ext|suite|room)\b/i.test(said[1]!.trim()) || /\d{3}-\d{4}/.test(said[2]!))
      return;
    const rest = said[2]!.trim();
    const ranged =
      RANGE_ALONE.test(rest) ||
      (RANGE_LABEL.test(fold(line.text)) && afterRangeLabel(fold(line.text)) !== "");
    const united = !ranged && rest.split(/\s+/).length === 1 && isShapedUnit(rest, false);
    if (!ranged && !united) return;
    const over = found.filter((row) => row.at < k && pageOf(row.at) === pageOf(k)).at(-1);
    if (!over) return;
    // Under a test not back yet ("Zinc" / "Pending"), the line is that test's: nobody's here.
    if (rows.slice(over.last + 1, k).some((between) => NO_RESULT.test(fold(between.text)))) return;
    // Its table's rows; with no table (dates across, cards), every row over the line on its page.
    const theirs = found.filter(
      (row) =>
        row.doubt !== "past" &&
        (over.table ? row.table === over.table : row.at < k && pageOf(row.at) === pageOf(k) && !row.table),
    );
    // Where they are all one test's, the line is that test's: each takes it, still for a look.
    const one = new Set(theirs.map((row) => fold(row.reading.values.name ?? ""))).size === 1;
    const given = ranged
      ? rangeOf(RANGE_ALONE.test(rest) ? rest : afterRangeLabel(fold(line.text)))
      : { unit: rest };
    for (const row of theirs) {
      const { low, high, rangeText, unit } = row.reading.values;
      const bare = ranged ? low === undefined && high === undefined && !rangeText : !unit;
      if (!bare) continue;
      if (one) row.reading = { ...row.reading, values: { ...row.reading.values, ...given } };
      doubt(row, ranged ? (one && given.low !== undefined ? "low" : "rangeText") : "unit");
    }
  });
  // Rows over the only date they could take, with rows read under it too: another report may begin at that
  // date, so the rows over it are in doubt by their day.
  for (const [date, last] of late)
    if (found.some((row) => row.at > date && pageOf(row.at) === pageOf(date)))
      for (const row of found)
        if (row.at <= last && pageOf(row.at) === pageOf(date)) {
          doubt(row, "day");
          // More than its order is in doubt now: nothing is asked by the date as printed.
          if (row.reading.values.dayAsked) {
            const { dayAsked: _, ...values } = row.reading.values;
            row.reading = { ...row.reading, values };
          }
        }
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
  // A row with no range is sure only where nothing beside it went unread: a line right over or under it that
  // no row took and nobody understood (no header, no date's line, no legend, no page's number) may hold it.
  {
    const read = new Set([
      ...found.flatMap((row) => Array.from({ length: row.last - row.at + 1 }, (_, k) => row.at + k)),
      ...dates.map((date) => date.row),
    ]);
    const unread = (k: number, beside: number, from?: Table) => {
      const line = rows[k];
      // A line of the row's own table with nothing under a value's or a range's heading is read: a test
      // with an earlier result only.
      const own =
        !!from &&
        !!line &&
        line.cells.length > 1 &&
        line.cells.every((_, i) => {
          const kind = columnAt(from.columns, line.places[i]!)?.column.kind;
          return kind === "name" || kind === "previous" || kind === "apart" || kind === "unit";
        });
      return (
        !!line &&
        !own &&
        pageOf(k) === pageOf(beside) &&
        !read.has(k) &&
        !tables[k] &&
        !headed.has(k) &&
        !explains(line) &&
        // Only what could hold a range: a number, a range's label, a result's word alone. A title's words
        // hold none, and a page's own number, a date's line and a person's block are understood as they are.
        (/\d/.test(line.text) ||
          RANGE_LABEL.test(fold(line.text)) ||
          isWhole(RESULT_WORDS, line.text.trim())) &&
        !HAS_DATE.test(foldLine(line.text)) &&
        !NOT_A_TEST.test(foldHead(line.text))
      );
    };
    for (const row of found)
      if (
        row.doubt !== "past" &&
        row.reading.values.low === undefined &&
        !row.reading.values.rangeText &&
        (unread(row.at - 1, row.at, row.table) || unread(row.last + 1, row.last, row.table))
      )
        doubt(row, "rangeText");
    // So with a flag: a value outside its own range with none read, beside a line nobody read that ends on a
    // flag's mark or word ("Alert: L" under a label nobody knows), has its flag there.
    const marked = (k: number, beside: number) => {
      const line = rows[k];
      if (!line || pageOf(k) !== pageOf(beside) || read.has(k) || tables[k] || headed.has(k)) return false;
      const last =
        line.text
          .trim()
          .split(/[\s:]+/)
          .at(-1) ?? "";
      return line.text.trim().split(/\s+/).length <= 4 && (MARK.test(last) || FLAG_WORD.test(last));
    };
    for (const row of found)
      if (
        row.doubt !== "past" &&
        unflagged(row.reading.values) &&
        (marked(row.at - 1, row.at) || marked(row.last + 1, row.last))
      )
        doubt(row, "flag");
  }
  // One rule for a name, whatever read the row (a table, a line by its shape, a stacked block) and whatever
  // the page's case: words alone on the line right over a row, or right under it, that no row took and no
  // heading's look sets apart, may be the start or the end of its name ("Urine" over "Creatinine",
  // "ANTIBODY" under "HEPATITIS B SURFACE"). The row is for a look by its name, with those words in its line.
  const spans = new Set(
    found.flatMap((row) => Array.from({ length: row.last - row.at + 1 }, (_, k) => row.at + k)),
  );
  for (const row of found) {
    if (row.doubt === "past") continue;
    const name = row.reading.values.name ?? "";
    const lone = (k: number, over: boolean) => {
      const one = rows[k];
      if (!one || spans.has(k) || tables[k] || headed.has(k) || one.cells.length !== 1) return null;
      if (over && ended.has(k)) return null;
      if (!onePage(one, rows[over ? row.at : row.last]!)) return null;
      const text = one.text.trim();
      const head = foldHead(text);
      const next = rows[k + 1]?.text.trim();
      const words =
        /\p{L}{2}/u.test(text) &&
        // A footnote, a legend's line and a line that says the order of the dates explain; they name nothing.
        !explains(one) &&
        !STARRED.test(text) &&
        !isStatus(text) &&
        // The row's own name over it heads its panel, and under it is a small table's title: the name is whole.
        !saysOwn(text, name) &&
        // Nor does it end the name over it where it heads the row under it.
        !(
          !over && found.some((below) => below.at === k + 1 && saysOwn(text, below.reading.values.name ?? ""))
        ) &&
        // No number of its own (a name's "B12" is none) and no label with its value after a colon.
        !/(?:^|\s)[<>]?\d[\d.,]*(?:\s|$)|:\s*\S/.test(text) &&
        // A line with a date in it says a day: no part of any name.
        !HAS_DATE.test(foldLine(text)) &&
        text.split(/\s+/).length <= 5 &&
        // Capitals alone are a heading's look, unless the page prints its names so or it is one short word
        // ("LDL" over "Cholesterol").
        (/\p{Ll}/u.test(text) || !/\p{Ll}/u.test(name) || /^\p{Lu}{2,4}$/u.test(text)) &&
        !labelsOn(one).has(head) &&
        !NOT_A_TEST.test(head) &&
        !OTHER_SECTION.test(foldHead(text.replace(/[:\s]+$/, ""))) &&
        !NOT_THE_DAY.test(foldLine(text)) &&
        !isHistoryHeading(text) &&
        !HISTORY_FOR.test(fold(text)) &&
        !NO_RESULT.test(text) &&
        // Words that go on from the line before (a small letter first) are the end of the name over them.
        (!over || !/^\p{Ll}/u.test(text) || !/\p{Ll}/u.test(name)) &&
        // Under a row, words that head what follows them are its own: a test not back yet, a history, a date.
        (over ||
          !next ||
          !(NO_RESULT.test(next) || isHistoryHeading(next) || HAS_DATE.test(foldLine(next)))) &&
        // A heading by its words starts a name only where the row's own begins as a name's end ("Hormone").
        (!PANEL.test(head) || (over && NAME_END.test(foldHead(name))));
      return words ? text : null;
    };
    const [over, under] = [lone(row.at - 1, true), lone(row.last + 1, false)];
    if (over === null && under === null) continue;
    if (over !== null && !row.source.includes(over)) row.source = `${over}\n${row.source}`;
    if (under !== null && !row.source.includes(under)) row.source += `\n${under}`;
    doubtName(row);
  }
  // A row with no day, on a page that prints dates nobody proved the day of taking: the page's one date is
  // offered for it (`dayOffer`), and where the page prints several, or one nobody can read, nothing is ("none").
  // A birth's date and one its own words give to something else (printed, received, due) are no offer and
  // count for nothing.
  {
    const offers = new Map<number, string | undefined>();
    const offerOn = (page: number) => {
      if (offers.has(page)) return offers.get(page);
      const days = rows.flatMap((row, k) => {
        if (pageOf(k) !== page || found.some((one) => one.at <= k && k <= one.last)) return [];
        const line = foldLine(row.text);
        if (BIRTH.test(line)) return [];
        // As printed, for the review to quote: the cell that holds a date, else the line.
        const printed =
          row.cells.find((cell) => HAS_DATE.test(foldLine(cell.text)))?.text.trim() ?? row.text.trim();
        return otherDays(k)
          .filter((_, i) => {
            // What stands before the line's first date says whose it is; a later date on the line counts.
            const before = i ? "" : afterNumber(line.slice(0, line.search(new RegExp(DATE))));
            return !NOT_THE_DAY.test(before);
          })
          .map((day) => ({ day, printed }));
      });
      const said = new Set(days.map(({ day }) => day));
      const one = said.size === 1 ? days[0]! : undefined;
      const offer = !days.length ? undefined : one?.day ? `${one.day}\n${one.printed}` : "none";
      offers.set(page, offer);
      return offer;
    };
    for (const row of found) {
      const { day, dayAsked } = row.reading.values;
      if (day || dayAsked || row.doubt === "past" || !row.reading.unsure.includes("day")) continue;
      // A row whose own date gives none is offered no other the page prints.
      const dayOffer = row.reading.values.dayApart ? "none" : offerOn(pageOf(row.at));
      if (dayOffer) row.reading = { ...row.reading, values: { ...row.reading.values, dayOffer } };
    }
  }
  // A date left out of a row's line as an earlier result's is this reader's say: the table's rows are for a look.
  for (const row of found)
    if (row.table && otherDays(row.at, row.table).length !== otherDays(row.at).length)
      earlierDated.add(row.table);
  // One such date alone may be anything (a second visit's day); under row after row it is the layout's way.
  for (const [table, count] of datesUnder) if (count < 2) earlierDated.add(table);
  for (const row of found)
    if (row.table && earlierDated.has(row.table) && row.doubt !== "past") {
      row.doubt = "unsure";
      delete row.byField;
    }
  // A unit that can't be its test's shows a value read beside the wrong test: that row is for a look, and where
  // two rows of a page do it, the whole page's rows may stand a row off.
  const misfits = found.filter(
    ({ reading: { values } }) => !!values.name && !!values.unit && unitMisfits(values.name, values.unit),
  );
  for (const row of misfits) if (row.doubt !== "past") doubt(row, "unit");
  // Two tests, not one test's two values, and none an earlier result's. The page's rows are then in doubt
  // whole, not by a field: saying the day settles none of them.
  for (const page of new Set(misfits.map((row) => pageOf(row.at)))) {
    const tests = new Set(
      misfits.flatMap((row) =>
        pageOf(row.at) === page && row.doubt !== "past" ? [unitTest(row.reading.values.name ?? "")] : [],
      ),
    );
    if (tests.size < 2) continue;
    for (const row of found)
      if (pageOf(row.at) === page && row.doubt !== "past") {
        row.doubt = "unsure";
        delete row.byField;
      }
  }
  const kept = withoutHeadings(
    found.filter((row) => !row.table || !logs.has(row.table)),
    pageOf,
  );
  // A report's own words on what a value means, read as a row ("Desirable <200" over "High >240"), are no result.
  for (const row of kept)
    if (row.doubt !== "past" && isLevelLine(rows, row.at) && row.at === row.last) {
      row.doubt = "missed";
      delete row.byField;
      row.reading = { ...row.reading, unsure: row.reading.unsure.filter((key) => key === "day") };
    }
  const understood = new Set([
    ...headed,
    ...ended,
    ...earlierOnly,
    ...daysLines.keys(),
    ...dates.map((date) => date.row),
  ]);
  for (const { at, last: end } of found) for (let k = at; k <= end; k++) understood.add(k);
  tables.forEach((one, k) => one && understood.add(k));
  /**
   * The day of a line nobody could read: what the row read right over it says of its own, else the one right
   * under it, on its page and with no date printed between them, whatever that date is of. So it is never on a
   * day no read row has, and one answer goes for both. Else it is asked of the line itself (`dayApart`).
   */
  const missedDay = (at: number): Pick<ScanRow<LabKey>["reading"], "values" | "unsure"> => {
    const beside = (step: 1 | -1) => {
      for (let k = at; rows[k] && pageOf(k) === pageOf(at) && !otherDays(k).length; k += step) {
        const here = kept.filter(
          (row) => row.at <= k && k <= row.last && row.doubt !== "past" && row.doubt !== "missed",
        );
        if (here.length) return here;
      }
      return [];
    };
    const over = beside(-1);
    const says = (over.length ? over : beside(1)).map(
      ({ at: from, last, table: one, reading: { values, unsure } }) => ({
        // A row with a date in its own lines has it for itself alone, and one under several dates' heads its column's.
        own:
          !!values.dayApart ||
          (one?.heads.size ?? 0) > 1 ||
          rows.slice(from, last + 1).some((_, k) => otherDays(from + k).length > 0),
        values: {
          ...(values.day && { day: values.day }),
          ...(values.dayAsked && { dayAsked: values.dayAsked }),
          ...(values.dayOffer && { dayOffer: values.dayOffer }),
        },
        unsure: unsure.filter((key) => key === "day"),
      }),
    );
    const [first] = says;
    // A line of several dates' columns gave a row a date.
    if (first && !first.own && new Set(says.map((one) => JSON.stringify(one))).size === 1)
      return { values: first.values, unsure: first.unsure };
    return { values: { dayApart: `${rows[at]!.text.trim()}\n${pageOf(at)}` }, unsure: ["day"] };
  };
  for (const row of kept)
    if (row.doubt === "missed" && row.reading.unsure.includes("day")) {
      const { day: _, dayAsked: __, dayOffer: ___, dayApart: ____, ...values } = row.reading.values;
      const own = missedDay(row.at);
      row.reading = { ...row.reading, values: { ...values, ...own.values }, unsure: own.unsure };
    }
  const every = [...kept, ...missedLabRows(rows, kept, understood, missedDay)].sort((a, b) => a.at - b.at);
  const whose = specimensOf(
    rows,
    every.map(({ at, last, reading: { values } }) => ({ at, last: last ?? at, values })),
    { isDates, isStatus, isNumber: (text) => !isDates(text) && NUMBER_ALONE.test(text) },
  );
  return every.map(({ at: _, last: __, table: ___, shown: ____, dated: _____, ...row }, i) => ({
    ...row,
    reading: { ...row.reading, values: { ...row.reading.values, ...whose[i] } },
  }));
}

/** A word that says how good a value is, folded: a report's table of what its values mean is named by these alone. */
const LEVEL_WORDS =
  /^(?:desirable|optimal|optimum|ideal|normal|acceptable|adequate|borderline|elevated|high|low|moderate|very|near|above|below|increased|decreased|risk|average|deficient|deficiency|insufficient|insufficiency|sufficient|sufficiency|toxic|target|goal|deseable|optimo|aceptable|adecuado|limitrofe|limite|elevado|alto|bajo|moderado|muy|riesgo|aumentado|promedio|deficiente|deficiencia|insuficiente|insuficiencia|suficiente|suficiencia|toxico|meta|objetivo)$/;
const LEVEL_LINE = new RegExp(
  String.raw`^([\p{L} /()-]+?)\s*[:=]?\s*(?:(?:[<>≤≥]\s?=?|less than|greater than|over|under|menos de|mas de)\s?${NUMBER}|${NUMBER}\s*(?:-|–|—|to|a)\s*${NUMBER})(?:\s*(\S+(?: \S+)?))?$`,
  "iu",
);
/**
 * Whether a line is one of a report's table of levels ("Desirable <200"): level words alone, a bare bound or a range,
 * and another such line right over or under it. Any other word in it ("Cat Dander <0.10") makes it a result.
 */
function isLevelLine(rows: readonly PageRow[], at: number): boolean {
  const says = (k: number) => {
    const row = rows[k];
    if (!row || pageOn(row) !== pageOn(rows[at])) return false;
    const [, name, unit] = LEVEL_LINE.exec(fold(row.text)) ?? [];
    return (
      !!name &&
      foldHead(name)
        .split(" ")
        .every((word) => LEVEL_WORDS.test(word)) &&
      (!unit || isLabUnit(unit))
    );
  };
  return says(at) && (says(at - 1) || says(at + 1));
}

/** A row with where on the page it was read. */
type PlacedRow = ScanRow<LabKey> & {
  at: number;
  last: number;
  table?: Table;
  shown?: boolean;
  dated?: true;
};
/**
 * The rows without a heading read as one: a test's name with only a status or a date for its result, right over the
 * same test's row with a real one ("CREATININE | Final" over "Creatinine | 1.1"). Any other such row stays, in doubt.
 */
function withoutHeadings(found: readonly PlacedRow[], pageOf: (at: number) => number): PlacedRow[] {
  const inOrder = [...found].sort((a, b) => a.at - b.at);
  const saysNone = ({ reading: { values } }: PlacedRow) =>
    !!values.result && (isStatus(values.result) || isDates(values.result));
  const testOf = ({ reading: { values } }: PlacedRow) =>
    labTestOf(values.name ?? "") ?? foldHead(values.name ?? "");
  return found.filter((row) => {
    if (!saysNone(row)) return true;
    const next = inOrder.find((one) => one.at > row.last);
    return !next || pageOf(next.at) !== pageOf(row.at) || testOf(next) !== testOf(row) || saysNone(next);
  });
}
/** The most words after a test's name, with no number among them, that may be a value nobody could read. */
const UNREAD_WORDS = 2;
/**
 * The lines no row took that look like a result: one that starts with a listed test's name and goes on, or has a
 * number with a lab's unit and a range beside it. Offered under the rows for the person to add (`missed`), its
 * printed line as its source, never counted as read. None is taken of another section, a patient's or a doctor's
 * line, a sentence or a note. `understood`: the lines that a row, a heading or a date took.
 */
function missedLabRows(
  rows: readonly PageRow[],
  read: readonly PlacedRow[],
  understood: ReadonlySet<number>,
  dayOf: (at: number) => Pick<ScanRow<LabKey>["reading"], "values" | "unsure">,
): PlacedRow[] {
  const has = new Set(
    read.map((row) => `${pageOn(rows[row.at])} ${foldHead(row.reading.values.name ?? "")}`),
  );
  const taken = new Set(read.flatMap(({ source }) => source.split("\n").map((line) => line.trim())));
  let other = false;
  return rows.flatMap((row, at) => {
    const [text, page] = [row.text.trim().replace(/\s+/g, " "), pageOn(row)];
    if (at > 0 && pageOn(rows[at - 1]) !== page) other = false;
    const heading = row.cells.length === 1 && !/\d/.test(text) ? foldHead(text.replace(/[:\s]+$/, "")) : "";
    if (heading && OTHER_SECTION.test(heading)) other = true;
    else if (understood.has(at) || (heading && RESULTS_SECTION.test(heading))) other = false;
    const words = text.split(" ");
    if (
      other ||
      understood.has(at) ||
      words.length > STRAY_WORDS ||
      explains(row) ||
      STARRED.test(text) ||
      NO_RESULT.test(fold(text)) ||
      NOT_BACK.test(fold(text)) ||
      isHistoryHeading(text) ||
      HISTORY_FOR.test(fold(text)) ||
      NOT_A_TEST.test(foldHead(text))
    )
      return [];
    const ends = words.map((_, i) => words.length - i);
    const count = ends.find(
      (n) =>
        /[\p{L}\p{N})%]/u.test(words[n - 1]!) &&
        isListedLabName(
          words
            .slice(0, n)
            .join(" ")
            .replace(/[:,.·…_-]+$/u, ""),
        ),
    );
    const name =
      count &&
      words
        .slice(0, count)
        .join(" ")
        .replace(/[\s:,.·…_-]+$/u, "");
    const rest = words.slice(count ?? 0).filter((word) => /[^\s:.,·…_|–—-]/u.test(word));
    if (name) {
      const numbered = /(?:^|[\s<>≤≥([])\d/.test(rest.join(" "));
      // Printed as none, a panel's title, or a medicine's amount: no result of the report's.
      if (
        EMPTY.test(rest[0] ?? "") ||
        (!numbered && PANEL.test(foldHead(rest.join(" ")))) ||
        (!RANGE_IN_LINE.test(rest.join(" ")) &&
          rest.some((word) => word.length > 1 && NOT_A_LAB_UNIT.test(word.replace(/[()]/g, ""))))
      )
        return [];
      const valued = !!rest[0] && !RANGE_ALONE.test(rest.slice(0, 1).join(" ")) && /^[<>≤≥]?\d/.test(rest[0]);
      if (!rest.length || (!numbered && (rest.length > UNREAD_WORDS || taken.has(row.text.trim()))))
        return [];
      if (!valued && has.has(`${page} ${foldHead(name)}`)) return [];
    } else {
      // Shown in the line of a row beside it already.
      if (taken.has(row.text.trim()) || HAS_DATE.test(foldLine(text))) return [];
      const unit = words.findIndex(
        (word, i) => i > 0 && isShapedUnit(word) && new RegExp(`^${COMPARED}$`).test(words[i - 1]!),
      );
      if (unit < 0 || !RANGE_IN_LINE.test(words.filter((_, i) => i !== unit && i !== unit - 1).join(" ")))
        return [];
    }
    const { values, unsure } = dayOf(at);
    return [
      {
        at,
        last: at,
        reading: { values: { ...(name && { name }), ...values }, unsure },
        source: row.text,
        doubt: "missed" as const,
      },
    ];
  });
}

const SPANISH_LINE = /\b(?:valor|resultado|rango|referencia|fecha|paciente|laboratorio)\b/;

/**
 * Whether a row under a table's row is the rest of that row's name: it stands in the name's column alone, and
 * reads as words going on (a small letter, a bracket or a number first), where a panel's heading starts anew.
 */
/** A name ends with its page: the next page's first line is its own (another lab's name, a heading). */
const onePage = (row: PageRow, above: PageRow) => (row.cells[0]?.page ?? 0) === (above.cells[0]?.page ?? 0);
const PANEL =
  /\b(?:panel|profile|perfil|count|differential|diferencial|chemistry|quimica|hematology|hematologia|urinalysis|uroanalisis|lipids?|lipidos|metabolic|thyroid|tiroides|studies|screen|serology|coagulation|electrolytes|electrolitos|hemograma|biometria|function|tests?|results?|basic|comprehensive|complete|general|hormones|vitamins|markers|funcion|pruebas|resultados|cbc|cmp|bmp|report|informe|laboratory|laboratorio|comments?|notes?|comentarios?|notas?)\b/;
/**
 * A heading over what is no lab result on a visit's summary: its medicines, goals, plan, vital signs. A table
 * ends at it, and nothing under it is read until a results heading or a lab's own header comes again.
 */
const OTHER_SECTION =
  /^(?:(?:your|current|active|home|new|tus|sus|mis) )*(?:medications?|medicines?|meds|medication list|prescriptions?|allergies|immunizations?|vaccines?|vitals?|vital signs|goals?|plan|care plan|plan of care|treatment plan|instructions|problems?|problem list|diagnos[ei]s|appointments?|upcoming appointments|follow[- ]up|medicamentos|medicinas|recetas|alergias|vacunas|inmunizaciones|signos vitales|metas|objetivos|plan de (?:cuidado|tratamiento)|instrucciones|problemas|lista de problemas|diagnosticos?|citas|proximas citas|seguimiento)(?: actuales| activos)?$/;
/** A heading that results stand under again. */
const RESULTS_SECTION =
  /\b(?:results?|resultados?|labs?|laboratory|laboratorio|panel|profile|perfil|chemistry|quimica|hematology|hematologia|urinalysis|uroanalisis|cbc|cmp|bmp)\b/;
/** Whether a row under a table's row may be the end of its name though it starts anew: no heading by its look. */
function mayGoOn(row: PageRow, above: PageRow, { columns }: Table) {
  if (row.cells.length !== 1 || !onePage(row, above) || explains(row) || STARRED.test(row.text)) return false;
  const at = columnAt(columns, row.places[0]!);
  const text = row.text.trim();
  const tall = above.place.bottom - above.place.top || 1;
  return (
    at?.column.kind === "name" &&
    row.place.top - above.place.bottom < tall &&
    text.split(/\s+/).length <= 5 &&
    /\p{Ll}/u.test(text) &&
    !isStatus(text) &&
    !/:/.test(text) &&
    !HAS_DATE.test(foldLine(text)) &&
    !/:$/.test(text) &&
    !PANEL.test(foldHead(text)) &&
    !NOT_A_TEST.test(foldHead(text)) &&
    !isHistoryHeading(text)
  );
}

/** Whether words alone over a table's row may be the start of its name: in the name's column, no heading by their look. */
function mayStart(row: PageRow, under: PageRow, { columns }: Table) {
  if (row.cells.length !== 1 || !onePage(under, row) || explains(row) || STARRED.test(row.text)) return false;
  const at = columnAt(columns, row.places[0]!);
  const text = row.text.trim();
  const tall = row.place.bottom - row.place.top || 1;
  return (
    at?.column.kind === "name" &&
    under.place.top - row.place.bottom < tall &&
    text.split(/\s+/).length <= 5 &&
    /\p{Ll}/u.test(text) &&
    !isStatus(text) &&
    !/:/.test(text) &&
    !HAS_DATE.test(foldLine(text)) &&
    // A heading by its look starts a name only where the row's own begins as a name's end ("Hormone").
    (!PANEL.test(foldHead(text)) || NAME_END.test(foldHead(under.cells[0]?.text ?? ""))) &&
    !NOT_A_TEST.test(foldHead(text)) &&
    !isHistoryHeading(text)
  );
}
/** A word a test's name ends on, that begins none: under a heading it may be the rest of that heading's name. */
const NAME_END =
  /^(?:hormone|antibody|antibodies|antigen|ratio|index|calculated|fasting|hormona|anticuerpo|anticuerpos|antigeno|indice|calculado)\b/;

/** A cell that is a date and nothing else, a time after it or not. */
const DATE_CELL = new RegExp(`^(${DATE})(?:[ ,]+(?:at )?\\d{1,2}:\\d{2}(?: ?[ap]m)?)?$`);
/**
 * A row with the date that stands alone on the line under its earlier result ("5.6" under "Previous Result and
 * Date", "12/02/2025" under it): the day that result was taken, as if printed beside it.
 */
function withDayUnder(row: PageRow, next: PageRow | undefined, { columns }: Table): PageRow {
  const kindAt = (of: PageRow, i: number) => columnAt(columns, of.places[i]!)?.column.kind;
  if (
    next?.cells.length !== 1 ||
    pageOn(next) !== pageOn(row) ||
    !DATE_CELL.test(foldLine(next.cells[0]!.text)) ||
    kindAt(next, 0) !== "previous" ||
    // The row has an earlier result, and no date of its own beside it.
    !row.cells.some((cell, i) => kindAt(row, i) === "previous" && !DATE_CELL.test(foldLine(cell.text))) ||
    row.cells.some((cell, i) => kindAt(row, i) === "previous" && DATE_CELL.test(foldLine(cell.text)))
  )
    return row;
  return {
    ...row,
    cells: [...row.cells, next.cells[0]!],
    places: [...row.places, next.places[0]!],
    text: `${row.text} ${next.text}`,
  };
}

/**
 * Whether a line under a table's row says only when the values over it were taken: a date under the results'
 * column or the earlier results', one for each at most, and nothing else but words in the names' column.
 */
function daysUnder(row: PageRow, { columns }: Table, above?: PageRow) {
  // A number is no name's end, but in a listed test's own name ("A1c") or one it ends ("A2" under "Hemoglobin").
  const isNamed = (text: string) =>
    !/\d/.test(text) || [text, `${above?.cells[0]?.text ?? ""} ${text}`].some(isListedLabName);
  let dates = 0;
  const kinds = row.cells.map((cell, i) => {
    const kind = columnAt(columns, row.places[i]!)?.column.kind;
    const date = DATE_CELL.test(foldLine(cell.text));
    if (date) dates++;
    if (date) return kind === "result" || kind === "previous";
    return kind === "name" && isNamed(cell.text);
  });
  // Words that head a names' column ("Test" before the dates) open a table of dates of their own.
  const heads = row.cells.some(
    (cell) => !DATE_CELL.test(foldLine(cell.text)) && NAME_HEAD.test(foldHead(cell.text)),
  );
  return (
    dates > 0 && !heads && row.cells.length <= 3 && kinds.every(Boolean) && row.cells.length - dates <= 1
  );
}

/**
 * Whether a line of one cell under a table's row is the end of its name. `below`: the table's next row on the
 * page, given only for a file's own places (a photo's lines stand a little off): the line is the name's end by
 * where it stands, whatever letter it
 * opens on, when it sits tighter under its row than half its way to the next one (a cell's lines stand closer
 * than a table's rows). So is one that closes the bracket its name left open ("eGFR (Estimated Glomerular"
 * over "Filtration Rate)").
 */
function goesOn(row: PageRow, above: PageRow, { columns }: Table, below?: PageRow) {
  if (row.cells.length !== 1 || !onePage(row, above) || STARRED.test(row.text)) return false;
  const at = columnAt(columns, row.places[0]!);
  const text = row.text.trim();
  const tall = above.place.bottom - above.place.top || 1;
  const gap = row.place.top - above.place.bottom;
  const name = above.cells[0]?.text ?? "";
  const open = (said: string) => (said.match(/\(/g)?.length ?? 0) - (said.match(/\)/g)?.length ?? 0);
  const closes = open(name) > 0 && open(text) < 0 && open(name) + open(text) === 0;
  const tight =
    !!below &&
    below.cells.length > 1 &&
    onePage(below, row) &&
    gap * 2 < below.place.top - row.place.bottom &&
    /\p{L}{2}/u.test(text) &&
    !/\d|:/.test(text) &&
    // A panel's heading close under a row heads the rows after it ("Thyroid", "Lipid Panel").
    !PANEL.test(foldHead(text)) &&
    text.split(/\s+/).length <= 5;
  return (
    at?.column.kind === "name" &&
    // Pasted, a line alone has no place across the page: it starts where the names do.
    (!at.across || row.places[0]!.left <= at.column.place.left) &&
    gap < tall &&
    (/^[\p{Ll}\p{N}([]/u.test(text) || closes || tight) &&
    !isStatus(text) &&
    !NOT_A_TEST.test(foldHead(text))
  );
}
