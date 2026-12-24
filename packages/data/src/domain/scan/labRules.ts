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

const NOT_THE_DAY =
  /\b(?:birth|dob|born|nacimiento|nac|printed|print|impreso|impresion|page|pagina|fax|sent|enviado|received|recibido|expires|vence|ordered|solicitado|age|edad|since|desde|next|proxima|proximo|due|appointment|cita)\b/;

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
  /^\(?(?:H{1,2}|L{1,2}|A|\*{1,2}|↑{1,2}|↓{1,2}|High|Low|Abnormal|HIGH|LOW|ABNORMAL|Alto|Bajo|ALTO|BAJO)\)?$/;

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
};

/** A value in words, as reports print one. */
const RESULT_WORDS =
  /^(?:not detected|none detected|non[- ]?reactive|no detectado|no reactivo|negative|positive|detected|reactive|normal|abnormal|trace|absent|present|clear|yellow|indeterminate|equivocal|negativo|positivo|detectado|reactivo|ausente|presente)(?![\p{L}\p{N}])/iu;

/** A unit that is a medicine's or a count's, never a lab's when it stands alone. */
const NOT_A_LAB_UNIT =
  /^(?:mg|mcg|ug|g|ml|l|iu|units?|tablets?|tabs?|capsules?|caps?|puffs?|drops?|doses?|times?|x|days?|weeks?|months?|years?|hours?|hrs?|h|min|mins|minutes?|horas?|am|pm|st|ave|rd|suite|of)$/i;
const isLabUnit = (unit: string) =>
  unit.split(" ").length <= 2 &&
  !unit.split(" ").some((word) => NOT_A_LAB_UNIT.test(word)) &&
  unit.length <= 20;

const RANGE_IN_LINE = new RegExp(
  String.raw`[([]?\s*(?:(${NUMBER})\s*(?:-|–|—|to)\s*(${NUMBER})|((?:[<>≤≥]\s?=?|less than|greater than|up to|under|over)\s?${NUMBER}))\s*[)\]]?`,
  "i",
);

/**
 * What stands after a test's name on its line: the value, then in any order a flag's mark, the unit and the
 * range. Null when it starts with no value. `over`: words are left that are none of them.
 */
function tailOf(text: string, spanish: boolean): (Values & { over: boolean; proof: boolean }) | null {
  const said = text.trim().replace(/\s+/g, " ");
  const grade = QUALITATIVE.exec(said);
  const number = grade ? null : new RegExp(`^(${COMPARED})(?![\\d/:])(?=\\s|$|[%*HLA])`).exec(said);
  const words = grade ?? (number ? null : RESULT_WORDS.exec(said));
  const value = number?.[1] ?? words?.[0];
  if (!value) return null;
  let rest = said.slice(value.length).trim();
  const values: Values = { result: value };
  // The range first: what stands before it is the flag and the unit, what stands after it a unit or a flag.
  const range = RANGE_IN_LINE.exec(rest);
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
    const flag = !values.flag && !flagged && MARK.test(word) ? labFlagOf(word, spanish) : undefined;
    if (flag) {
      flagged = true;
      if (flag !== "none") values.flag = flag;
    } else unit.push(word);
  }
  const printed = unit.join(" ");
  const over =
    !!printed && (!isLabUnit(printed) || unit.some((word) => new RegExp(`^${NUMBER}$`).test(word)));
  if (printed && !over) values.unit = printed;
  const proof = !!range || flagged || !!values.rangeText;
  // A unit a medicine has is no lab's, and words nothing takes with nothing that shows a lab value: the line
  // is something else.
  if (printed && unit.every((word) => NOT_A_LAB_UNIT.test(word))) return null;
  if (over && (!proof || unit.some((word) => NOT_A_LAB_UNIT.test(word)))) return null;
  return { ...values, over, proof };
}

/** A test's name as it ends before its value: no colon, no dots leading across to it. */
const nameEnd = (name: string) => name.replace(/[\s:.·…_-]+$/u, "").trim();

/** The most words a test's name has on a line with no header to say where it ends. */
const NAME_WORDS = 6;

/** A line that holds a test and its value with no header over it, by its shape; null for any other line. */
function shapeRow(row: PageRow, spanish: boolean): Loose | null {
  /** Dots leading across from a name to its value part them, and are nobody's. */
  const undotted = (text: string) => text.replace(/(?:\s*[.·…_]){3,}\s*/g, " ").trim();
  const cells = row.cells.map((cell) => undotted(cell.text)).filter(Boolean);
  const read = (name: string, rest: string) => {
    // A label of a stacked block, a question, a phone number or a sentence is no name.
    const label =
      VALUE_LABEL.test(fold(name)) ||
      RANGE_LABEL.test(fold(name)) ||
      /[?!@]|\d{3}[-. ]\d{4}/.test(name) ||
      name.split(" ").length > NAME_WORDS;
    const tail = isTest(name) && !label && /\p{L}{2}/u.test(name) ? tailOf(rest, spanish) : null;
    return tail && { name, tail };
  };
  // A page's foot and a line with a date in it are no test's.
  if (/^(?:page|pagina|pag) \d/.test(foldHead(row.text)) || HAS_DATE.test(foldLine(row.text))) return null;
  // The cells say where the name ends; one cell is cut at the first word that is a value.
  let found = cells.length > 1 ? read(nameEnd(cells[0]!), cells.slice(1).join(" ")) : null;
  if (!found) {
    const words = undotted(row.text).split(/\s+/);
    // A number that is a word of its own: "25-OH" and "B12" are the name's.
    const value = new RegExp(`^${COMPARED}(?:[%*]|[HLA]{1,2})?(?=\\s|$)`);
    for (let at = 1; at < words.length; at++) {
      const rest = words.slice(at).join(" ");
      if (!value.test(rest) && !RESULT_WORDS.test(rest) && !QUALITATIVE.test(rest)) continue;
      found = read(nameEnd(words.slice(0, at).join(" ")), rest);
      break;
    }
  }
  if (!found) return null;
  const { over, proof, ...values } = found.tail;
  const half = !!values.unit && values.unit.split(" ").every((word) => UNIT_ALONE.test(word));
  // With no range or flag to show a lab value, words after the number must be a lab's unit by their shape.
  if (!proof && values.unit && !half) return null;
  return {
    values: { name: found.name, ...values },
    unsure: over || !!row.unsure,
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
  /^(?:[\p{L}.']+ ){0,2}(?:range|ranges|interval|intervalo|rango|rangos|referencia|reference|ref|expected|esperado|esperados|normal|normales|standard|limits|limites|healthy|optimal|goal|target|deseable|optimo)\b(?: [\p{L}.']+){0,3}\s*:?\s*/iu;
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
  /^(?:%|[\p{L}µ%\d^.]*[/^][\p{L}µ%\d^./]*|(?:x ?)?10(?:\^|e|\*)\d\S*|m?iu|fl|pg|ng|mmhg|meq|mmol|sec|seconds|segundos|ratio|index|cells|thou|million)$/iu;
/** A range on a line of its own: two numbers, or a number after "<" or ">", then at most its unit. */
const RANGE_ALONE = new RegExp(
  String.raw`^[([]?\s*(?:${NUMBER}\s*(?:-|–|—|to|a|hasta)\s*${NUMBER}|(?:[<>≤≥]\s?=?|less than|greater than|up to|under|over|menor (?:de|que|a)|mayor (?:de|que|a))\s?${NUMBER})(?:\s+\S+){0,2}\s*[)\]]?$`,
  "i",
);
/** Words and a colon before what they name. */
const UNKNOWN_LABEL = /^[\p{L}][\p{L}.' ]{1,38}:\s*/u;
/** A date somewhere on a line: in digits only with one mark between all three, so that "12.0-15.5" is none. */
const HAS_DATE = new RegExp(
  String.raw`(?:^|[^\p{L}\p{N}.,])(?:\d{4}([-/.])\d{1,2}\1\d{1,2}|\d{1,2}([-/.])\d{1,2}\2(?:\d{4}|\d{2})|${DAY_MONTH}|${MONTH_DAY})(?![\d/.-]*\d)`,
  "u",
);
/** The most lines a stacked test has under its name, and how far under it its value may stand. */
const BLOCK_LINES = 8;
const VALUE_WITHIN = 3;

/** A line that can be a test's name over its value: words, and none of what stands under a name. */
const isBlockName = (text: string, spanish: boolean) => {
  const said = fold(text);
  return (
    isTest(text) &&
    /\p{L}{2}/u.test(text) &&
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
function blockRow(rows: readonly PageRow[], at: number, spanish: boolean, head: Loose | null): Loose | null {
  const first = rows[at]!.text.trim();
  if (!head && !isBlockName(first, spanish)) return null;
  const values: Values = head ? { ...head.values } : { name: nameEnd(first) };
  let result: ResultRead | null = head ? { result: head.values.result! } : null;
  let [labelled, flagged, used, over] = [false, !!head?.values.flag, 0, false];
  let ranged = values.low !== undefined || !!values.rangeText;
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
    const said = text.trim();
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
    if (!named && (read.over || (read.unit !== undefined && !isLabUnit(read.unit)))) return false;
    if (read.over) over = true;
    if (read.flag) flagged = true;
    result = read;
    return true;
  };
  for (let k = at + 1; k < rows.length && k <= at + BLOCK_LINES; k++) {
    const line = fold(rows[k]!.text);
    /** What a label names: the rest of its line, or the line under it. */
    const named = (label: RegExp) => {
      const rest = line.replace(label, "").trim();
      if (rest) return rest;
      k++;
      return rows[k] ? fold(rows[k]!.text) : "";
    };
    const flag = labFlagOf(line, spanish);
    if (!result && k > at + VALUE_WITHIN && !labelled) break;
    if (NO_RESULT.test(line) && !result) return null;
    if (VALUE_LABEL.test(line) && !result) {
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
    } else if (result && !ranged && RANGE_ALONE.test(line)) {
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
    } else if (result && !result.unit && !values.unit && UNIT_ALONE.test(line)) {
      values.unit = rows[k]!.text.trim();
    } else if (HAS_DATE.test(foldLine(rows[k]!.text)) && !isLooseLine(rows[k]!, spanish)) {
      // A date inside a block is nobody's.
      continue;
    } else if (result && new RegExp(`^${NUMBER}$`).test(line)) {
      // A bar's leftover number.
      continue;
    } else break;
    used = k - at;
  }
  const read = result;
  if (!read) return null;
  const unit = read.unit ?? values.unit;
  const flagOf = values.flag ?? read.flag;
  const proof = (ranged || flagged || labelled) && !over;
  return {
    values: { ...values, result: read.result, ...(unit && { unit }), ...(flagOf && { flag: flagOf }) },
    unsure: over || !!head?.unsure || rows.slice(at, at + used + 1).some((row) => row.unsure),
    proof,
    strong: proof && used > 0 && (ranged || labelled),
    half: !!unit && unit.split(" ").every((word) => UNIT_ALONE.test(word)),
    source: rows
      .slice(at, at + used + 1)
      .map((row) => row.text)
      .join("\n"),
    rows: used + 1,
  };
}

/** Whether a row is a line with a test and its value on it. */
const isLooseLine = (row: PageRow, spanish: boolean) => !!shapeRow(row, spanish);

/** A page's lines with no header this many of which show themselves to be lab values are a report. */
const LOOSE_PROOF = 2;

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
  const looseSpanish = rows.some((row) => SPANISH_LINE.test(foldHead(row.text)));
  const dates = datesIn(rows, pageSpanish ?? looseSpanish);
  /** The surest date named at or over a row, the nearest of those; else the surest on the page. */
  const dayAt = (at: number) => {
    const rank = Math.min(...dates.map((date) => date.rank));
    const surest = dates.filter((date) => date.rank === rank);
    return (surest.filter((date) => date.row <= at).at(-1) ?? surest[0])?.day ?? null;
  };
  const found: (ScanRow<LabKey> & { at: number })[] = [];
  const loose: { row: Loose; at: number }[] = [];
  const push = (at: number, values: Values, source: string, unsure: boolean, last = at) => {
    // A block's own date line stands under its name.
    const day = dayAt(last);
    const long =
      (values.name?.length ?? 0) > LAB_VALUE_LIMITS.name ||
      (values.result?.length ?? 0) > LAB_VALUE_LIMITS.text ||
      (values.unit?.length ?? 0) > LAB_VALUE_LIMITS.unit ||
      (values.rangeText?.length ?? 0) > LAB_VALUE_LIMITS.rangeText;
    found.push({
      at,
      reading: { values: { ...values, ...(day && { day }) }, unsure: [] },
      source,
      ...((unsure || long) && { doubt: "unsure" as const }),
    });
  };
  let table: Table | null = null;
  /** The table row last read, for a name that goes on under it. */
  let last: { at: number; row: PageRow } | null = null;
  for (let at = 0; at < rows.length; at++) {
    const row = rows[at]!;
    if (tables[at]) {
      table = tables[at]!;
      last = null;
      continue;
    }
    if (table) {
      const read = tableRow(row, table);
      if (read) {
        push(at, read.values, row.text, read.unsure);
        last = { at, row };
      } else if (last && last.at === at - 1 && goesOn(row, last.row, table)) {
        // A long name wrapped under its row: the rest of it.
        const above = found.at(-1)!;
        above.reading.values.name = `${above.reading.values.name ?? ""} ${row.text.trim()}`.trim();
        above.source += `\n${row.text}`;
        if ((above.reading.values.name?.length ?? 0) > LAB_VALUE_LIMITS.name) above.doubt = "unsure";
        last = null;
      } else last = null;
      continue;
    }
    const spanish = pageSpanish ?? looseSpanish;
    const line = shapeRow(row, spanish);
    const one = blockRow(rows, at, spanish, line) ?? line;
    if (!one) continue;
    loose.push({ row: one, at });
    at += one.rows - 1;
  }
  // Lines with no header are a report's only when enough of them show it, or one is a block with its own
  // words; then a plain "name value" line beside one is a value too, unsure.
  if (
    loose.filter(({ row }) => row.proof).length >= LOOSE_PROOF ||
    loose.filter(({ row }) => row.half).length >= LOOSE_PROOF ||
    loose.some(({ row }) => row.strong)
  )
    loose.forEach(({ row, at }, i) => {
      const beside = [loose[i - 1], loose[i + 1]].some((near) => near?.row.proof);
      const plain = !row.proof && !row.values.unit;
      if (plain && !beside) return;
      push(at, row.values, row.source, row.unsure || !row.proof, at + row.rows - 1);
    });
  return found.sort((a, b) => a.at - b.at).map(({ at: _, ...row }) => row);
}

const SPANISH_LINE = /\b(?:valor|resultado|rango|referencia|fecha|paciente|laboratorio)\b/;

/**
 * Whether a row under a table's row is the rest of that row's name: it stands in the name's column alone, and
 * reads as words going on (a small letter, a bracket or a number first), where a panel's heading starts anew.
 */
function goesOn(row: PageRow, above: PageRow, { columns }: Table) {
  if (row.cells.length !== 1) return false;
  const at = columnAt(columns, row.places[0]!);
  const text = row.text.trim();
  const tall = above.place.bottom - above.place.top || 1;
  return (
    at?.column.kind === "name" &&
    !at.across &&
    row.place.top - above.place.bottom < tall &&
    /^[\p{Ll}\p{N}([]/u.test(text) &&
    !NOT_A_TEST.test(foldHead(text))
  );
}
