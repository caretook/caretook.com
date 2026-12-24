import type { Heads, PageColumn } from "./pageColumns";
import type { PageRow } from "./pageRows";
import type { ScanText } from "./scanText";
import type { ScanRow } from "./target";

import { LAB_VALUE_LIMITS } from "../../db/schema/timeline/labValues";
import { printedDay } from "./medicationRules";
import { columnAt, columnsOf, foldHead } from "./pageColumns";
import { pageRows } from "./pageRows";

// A lab report's text read into its values, a row each. A report is a table, so the rules go by its columns:
// the header names them, and a cell is its column's whatever it says. Everything is kept as printed: no unit
// is converted, no flag worked out, nothing said about what a value means. A value on the wrong test's row is
// the fault to fear, so a row whose cells don't line up is said to be unsure; and a row is never dropped for
// doubt. Nothing is read of the patient, the lab or the doctor.

/** What a lab report's row holds, each as printed text: `flag` is `low`, `high` or `abnormal`, `day` a date (2026-12-03). */
export type LabKey = "name" | "result" | "unit" | "low" | "high" | "rangeText" | "flag" | "day";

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

const YEAR_FIRST = String.raw`(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})`;
const DAY_MONTH = String.raw`(\d{1,2})(?:\s*[-./]\s*|\s+(?:de\s+)?)(${MONTH})(?:\s*[-./,]\s*|\s+(?:del?\s+)?)(\d{4})`;
const MONTH_DAY = String.raw`(${MONTH})\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})`;
const DIGITS = String.raw`(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})`;
/** A printed date, in any of the forms read. */
const DATE = `(?:${[YEAR_FIRST, DAY_MONTH, MONTH_DAY, DIGITS].join("|").replace(/\((?!\?)/g, "(?:")})`;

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
  const said = text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
  const yearFirst = whole(YEAR_FIRST).exec(said);
  if (yearFirst) return day(yearFirst[1]!, Number(yearFirst[2]), yearFirst[3]!);
  const dayMonth = whole(DAY_MONTH).exec(said);
  if (dayMonth) return day(dayMonth[3]!, monthOf(dayMonth[2]!), dayMonth[1]!);
  const monthDay = whole(MONTH_DAY).exec(said);
  if (monthDay) return day(monthDay[3]!, monthOf(monthDay[1]!), monthDay[2]!);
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
        "(?:date |date and time |specimen |sample )?(?:collected|collection|drawn|taken)(?: date| time| on| at| date time| date and time)*|date of (?:collection|service|test|exam|specimen)|(?:collection|specimen|sample|test|service|draw|exam) date(?: time)?",
    },
    {
      spanish: true,
      names:
        "fecha (?:y hora )?de (?:la )?(?:toma|recoleccion|extraccion|muestra|obtencion|examen|estudio|analisis|coleccion|recogida)(?: de (?:la )?muestra)?|toma de (?:la )?muestra|recolectad[oa](?: el)?|fecha de la prueba",
    },
  ],
  [
    {
      spanish: false,
      names:
        "(?:date )?(?:reported|resulted|released|finalized)(?: date| on| at)*|(?:report|result|results) date|date of report",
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
        if (inLine) {
          found.push({ rank, row: at, day: labDay(inLine[1]!, spanish || (pageSpanish ?? spanish)) });
          continue;
        }
        // In a row of names: its date is the cell under it.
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
  return found;
}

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
    /^(?:a|aa|abn|abnormal|anormal|\*|\*\*|!|!!|c|crit|critical|critico|out of range|fuera de rango)$/,
  ],
  ["none", /^(?:n|normal|in range|within range|wnl|dentro de rango|ok)$/],
];

/**
 * The flag a printed mark says: High or Low for "H", "HH" and a critical one, Abnormal for "A" and "*", `none`
 * for a mark that says the value is in range, and nothing for words that are no flag. A Spanish page's "A" and
 * "B" are alto and bajo.
 */
export function labFlagOf(text: string, spanish = false): "high" | "low" | "abnormal" | "none" | undefined {
  const said = text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[()[\]]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (EMPTY.test(said)) return "none";
  if (spanish && (said === "a" || said === "b")) return said === "a" ? "high" : "low";
  return FLAGS.find(([, pattern]) => pattern.test(said))?.[0];
}

/** A mark a report prints straight after a value: capital letters or stars only, so that no word is taken for one. */
const MARK =
  /^(?:\(?(?:H{1,2}|L{1,2}|A|\*{1,2})\)?|High|Low|Abnormal|HIGH|LOW|ABNORMAL|Alto|Bajo|ALTO|BAJO)$/;

/** The most words a unit is. */
const UNIT_WORDS = 3;

type ResultRead = { result: string; flag?: string; unit?: string; over?: true };

/**
 * A result cell: the value as printed ("131", "<5", "Negative"), and what a report prints after it in the same
 * cell, a flag's mark and the unit. `over`: words are left that are neither.
 */
function resultOf(text: string, spanish: boolean): ResultRead {
  const said = text.trim().replace(/\s+/g, " ");
  const number = new RegExp(`^(${COMPARED})(?![\\d/:])\\s*(.*)$`).exec(said);
  const words = (number ? number[2]! : said).split(" ").filter(Boolean);
  const read: ResultRead = { result: number ? number[1]! : said };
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
    const flag = !read.flag && MARK.test(word) ? labFlagOf(word, spanish) : undefined;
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

type Column = "name" | "result" | "flag" | "unit" | "range";

const HEADS: Heads<Column> = [
  [
    "name",
    /^(?:tests?|test names?|name|analytes?|components?|description|exam|examination|procedure|lab tests?|test description|investigation|parameter|determination|measurement|prueba|pruebas|examen|examenes|analisis|estudio|parametro|determinacion|analito|componente|nombre|descripcion|nombre de la prueba|nombre del examen)$/,
  ],
  [
    "result",
    /^(?:results?|value|values|your value|your result|result value|observed value|observation|current result|resultado|resultados|valor|valor obtenido|su resultado|su valor)$/,
  ],
  [
    "flag",
    /^(?:flags?|abn|abnormal|abnormal flag|indicator|alert|h l|out of range|bandera|indicador|alerta|fuera de rango)$/,
  ],
  ["unit", /^(?:units?|uom|units? of measure|unidad|unidades|unidad de medida|uds)$/],
  [
    "range",
    /^(?:(?:reference|ref|normal|standard|expected|biological reference) (?:range|ranges|interval|intervals|value|values|limits)|reference|ref|range|normal|expected|limits|valor(?:es)? de referencia|rango de referencia|rango|intervalo de referencia|referencia|valores normales|rango normal|intervalo biologico de referencia)$/,
  ],
];
const SPANISH_HEAD =
  /\b(?:prueba|pruebas|examen|examenes|analisis|estudio|parametro|determinacion|analito|componente|nombre|descripcion|resultado|resultados|valor|valores|unidad|unidades|uds|referencia|rango|intervalo|bandera|indicador|alerta)\b/;

/** A table of values has the test's name and its value. */
const isLabTable = (kinds: readonly Column[]) => kinds.includes("name") && kinds.includes("result");

type Table = { columns: PageColumn<Column>[]; spanish: boolean };

const tableOf = (row: PageRow): Table | null => {
  const columns = columnsOf(row, HEADS, isLabTable);
  return columns && { columns, spanish: columns.some(({ head }) => SPANISH_HEAD.test(head)) };
};

/** What stands where a test's name would but is none: the patient's block, the lab's, a footer, a comment. */
const NOT_A_TEST =
  /^(?:page|pagina|pag) \d|\b(?:patient|paciente|dob|date of birth|fecha de nacimiento|born|address|direccion|domicilio|phone|telefono|tel|fax|physician|doctor|dr|dra|medico|provider|ordering|ordered by|solicitante|collected|received|reported|printed|impreso|specimen|accession|director|clia|mrn|account|report status|laboratory|laboratorio|comments?|notes?|notas?|comentarios?|observaciones|interpretation|disclaimer|signature|firma|end of report|fin del informe|continued|continua|www|http|https)\b/;
/** A name this long in words is a sentence. */
const SENTENCE = 9;

const isTest = (name: string) => {
  const said = foldHead(name);
  return !!said && !NOT_A_TEST.test(said) && said.split(" ").length < SENTENCE && !/\p{L}:\s+\S/u.test(name);
};

/**
 * A table's row read by its columns, or null for a row that holds no value: a panel's heading, a comment, the
 * page's foot. A cell under a heading nobody knows is read into nothing.
 */
function tableRow(row: PageRow, { columns, spanish }: Table): { values: Values; unsure: boolean } | null {
  const cells = new Map<Column, string[]>();
  let unsure = !!row.unsure;
  row.cells.forEach((cell, i) => {
    const at = columnAt(columns, row.places[i]!);
    if (!at?.column.kind) return;
    cells.set(at.column.kind, [...(cells.get(at.column.kind) ?? []), cell.text.trim()]);
    // A long name runs on under the next heading; any other cell under two may be either's.
    if (at.across && at.column.kind !== "name") unsure = true;
  });
  const said = (kind: Column) => (cells.get(kind) ?? []).join(" ").trim();
  const [name, printed] = [said("name"), said("result")];
  if (!printed || EMPTY.test(printed)) return null;
  if (
    name ? !isTest(name) : !new RegExp(`^${COMPARED}\\b`).test(printed) || NOT_A_TEST.test(foldHead(row.text))
  )
    return null;
  const result = resultOf(printed, spanish);
  const range = rangeOf(said("range"));
  const flagged = said("flag");
  const flag = flagged ? labFlagOf(flagged, spanish) : (result.flag ?? "none");
  const unit = said("unit") && !EMPTY.test(said("unit")) ? said("unit") : (result.unit ?? range.unit);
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
  return { values, unsure: unsure || !name || !flag || !!result.over || long };
}

/**
 * A lab report's values, a row each, in the page's order: every line that holds a value beside a test's name,
 * with the printed line it came from. A row whose cells don't line up, that has no name, or that holds words no
 * column takes is `unsure`, never left out. Each row carries the report's day when the page names one whose
 * order is certain.
 */
export function readLabReport(text: ScanText): ScanRow<LabKey>[] {
  const rows = pageRows(text);
  const tables = rows.map(tableOf);
  const pageSpanish = tables.some((table) => table?.spanish) ? true : tables.some(Boolean) ? false : null;
  const dates = datesIn(rows, pageSpanish);
  /** The surest date named at or over a row, the nearest of those; else the surest on the page. */
  const dayAt = (at: number) => {
    const rank = Math.min(...dates.map((date) => date.rank));
    const surest = dates.filter((date) => date.rank === rank);
    return (surest.filter((date) => date.row <= at).at(-1) ?? surest[0])?.day ?? null;
  };
  const found: ScanRow<LabKey>[] = [];
  let table: Table | null = null;
  rows.forEach((row, at) => {
    if (tables[at]) {
      table = tables[at];
      return;
    }
    const read = table && tableRow(row, table);
    if (!read) return;
    const day = dayAt(at);
    found.push({
      reading: { values: { ...read.values, ...(day && { day }) }, unsure: [] },
      source: row.text,
      ...(read.unsure && { doubt: "unsure" as const }),
    });
  });
  return found;
}
