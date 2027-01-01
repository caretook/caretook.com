import type { Heads, PageColumn } from "./pageColumns";
import type { PageRow } from "./pageRows";
import type { ScanLine, ScanText } from "./scanText";

import { columnAt, columnsOf, foldHead } from "./pageColumns";
import { STRENGTH_UNITS } from "../medications/medicationWords";
import { pageRows } from "./pageRows";

// A paper's table of medicines by its columns' headings, whatever their order: what to do before the name, how
// often first, a column that says when a dose was last given. The list's reader knows a table that opens with
// the name, so one in another order is set in that order first, every word as printed. And the choices a paper
// prints beside a medicine with one of them ticked ("[x] Resume  [ ] Stop"), in a line or in columns.

type HomeKind =
  | "action"
  | "name"
  | "strength"
  | "how"
  | "every"
  | "route"
  | "reason"
  | "when"
  | "given"
  | "time"
  | "was"
  | "now";

const HOME_HEADS: Heads<HomeKind> = [
  [
    "when",
    /^(?:(?:next|last) (?:dose|given|taken|time|administered|received|due)\b.*|(?:proxima|ultima) (?:dosis|vez)\b.*)$/,
  ],
  [
    "given",
    /^(?:given(?: at| on| by)?|(?:(?:date|time)(?: and time| time)?|when)(?: was)? (?:given|administered)|administered(?: at| on| by)?|first (?:dose|given|administered|time)(?: given)?|(?:start|stop)(?:ed)? (?:date|time|date time)|date (?:and )?time|(?:started|stopped)|primera (?:dosis|vez|administracion)(?: dada| administrada)?|aplicad[oa]|administrad[oa]|(?:fecha y )?hora de (?:administracion|aplicacion)|fecha (?:y )?hora)$/,
  ],
  ["time", /^(?:time|times|date|hora|horas|fecha)$/],
  // A dose before and a dose now, side by side: the change the paper prints without the word.
  [
    "was",
    /^(?:(?:old|previous|prior|former|before|home)(?: (?:dose|strength|directions?|instructions?))?|(?:dose )?before(?: (?:admission|stay|visit))?|was|(?:dosis )?(?:anterior|antes|previa))$/,
  ],
  [
    "now",
    /^(?:(?:new|updated|current|discharge) (?:dose|strength|directions?|instructions?)|now|new|after|(?:dose )?after(?: (?:discharge|today|visit))|(?:dosis )?(?:nueva|ahora|actual))$/,
  ],
  [
    "name",
    /^(?:medications?|medicines?|meds?|drugs?|prescriptions?|medicamentos?|medicinas?|farmacos?)(?: name| ordered)?(?: (?:and |y |with )?(?:dose|strength|form|dosis|concentracion))?$/,
  ],
  ["strength", /^(?:strength|dose|dosage|dose strength|dosis|concentracion|amount|cantidad)$/],
  [
    "how",
    /^(?:directions?|instructions?|how to take(?: it)?|how to use(?: it)?|sig|take|indicaciones|instrucciones|como tomar(?:lo|la)?|modo de uso)$/,
  ],
  [
    "every",
    /^(?:frequency|how often|schedule|when(?: to take(?: it)?)?|(?:how many )?times (?:a|per) day|time of day|veces al dia|cuando(?: tomar(?:lo|la)?)?|frecuencia|cada cuanto|horario)$/,
  ],
  ["route", /^(?:route|how given|by|via|ruta|via de administracion)$/],
  [
    "reason",
    /^(?:reason|purpose|for|indication|used for|what (?:it s |is it )?for|why|para que(?: sirve| es)?|motivo|razon)$/,
  ],
  [
    "action",
    /^(?:(?:order |discharge )?(?:action|status)|order|what to do|to do|estado|accion|orden|que hacer)$/,
  ],
];
const NAME_HEAD = HOME_HEADS.find(([kind]) => kind === "name")![1];
/** What a heading of choices says, where each choice has a column to be marked in. */
const CHOICE_HEAD =
  /^(?:keep(?: taking)?|continue|resume|restart|same|no change|stop(?: taking)?|hold|new|start|changed?|continuar|reanudar|seguir|igual|suspender|dejar|nuev[oa]|iniciar|cambiar|cambio)$/;
const MARK = /^(?:[xX✓✔☒☑✅●•■⊠🗹]|\[\s*[xX✓✔]\s*\]|yes|si|sí)$/u;

const isHomeTable = (kinds: readonly HomeKind[]) =>
  kinds.includes("name") &&
  (kinds.some((kind) => kind === "strength" || kind === "how" || kind === "every" || kind === "action") ||
    (kinds.includes("was") && kinds.includes("now")));

export type TableCell = { text: string; head: string; kind: HomeKind | undefined };
/** The rows of a part's tables of medicines for home, each cell with the heading it stands under. */
export function homeTableRows(text: Pick<ScanText, "lines">): TableCell[][] {
  const lines = text.lines.filter((line) => line.text.trim() && line.text !== NO_CHOICE);
  if (!lines.every((line) => line.box)) return [];
  const out: TableCell[][] = [];
  let columns: PageColumn<HomeKind>[] | null = null;
  for (const row of pageRows({ lines })) {
    const head = columnsOf(row, HOME_HEADS, isHomeTable);
    if (head) {
      columns = head;
      continue;
    }
    if (!columns || row.cells.length < 2) continue;
    const own = columns;
    const cells = row.cells.map((cell, i): TableCell => {
      const under = columnAt(own, row.places[i]!)?.column;
      return { text: cell.text.trim(), head: under?.head ?? "", kind: under?.kind };
    });
    const over = out.at(-1);
    // A row with no name goes on from the one over it.
    if (over && !cells.some(({ kind }) => kind === "name")) over.push(...cells);
    else out.push(cells);
  }
  return out;
}

/** What a row that heads a table of medicines opens: one for home, one of what was given, or no such table. */
export function medicineTable(row: PageRow, within?: string): "homeMedicines" | "given" | null {
  const columns = columnsOf(row, HOME_HEADS, (kinds) => kinds.includes("name"));
  if (!columns) return null;
  const kinds = columns.flatMap(({ kind }) => (kind ? [kind] : []));
  // Among what was given only a table that says how to take each, and no time of any, is another list.
  const times = kinds.some((kind) => kind === "given" || kind === "time" || kind === "when");
  if (within === "given" && (times || !kinds.includes("how"))) return null;
  // The day to start and the day to stop, beside how to take it, are a list's: nobody gave it then.
  const span = columns
    .filter(({ kind }) => kind === "given")
    .every(({ head }) => /^(?:start|stop)\b/.test(head));
  if (kinds.includes("given") && !kinds.includes("action") && !(span && kinds.includes("how")))
    return "given";
  // An amount and a time and no word of how to take it: a dose somebody gave.
  if (
    kinds.includes("time") &&
    !kinds.some((kind) => kind === "how" || kind === "every" || kind === "action")
  )
    return "given";
  return isHomeTable(kinds) ? "homeMedicines" : null;
}

const ORDER_START =
  /^(?:order )?(?:start(?:ed)?|begin|began|inicio|fecha de inicio)(?: (?:date|time|date time|date and time|on))?$/;
const ORDER_END =
  /^(?:order )?(?:stop(?:ped)?|end(?:ed)?|discontinued|fin|fecha de fin|suspendid[oa])(?: (?:date|time|date time|date and time|on))?$/;
/** How to take each, said to the one who takes it: a list for home may print its days too. */
const TO_TAKE =
  /^(?:directions?|instructions?|how to (?:take|use)(?: it)?|sig|indicaciones|instrucciones|como tomar(?:lo|la)?)$/;
/** Whether a row heads a table of orders: each with when it began and when it ended, and no way to take it. */
export const headsOrders = (row: PageRow): boolean => {
  const heads = row.cells.map((cell) => foldHead(cell.text));
  return (
    heads.some((head) => ORDER_START.test(head)) &&
    heads.some((head) => ORDER_END.test(head)) &&
    !heads.some((head) => TO_TAKE.test(head))
  );
};

/** Put where a row's choices were printed and none or several are ticked: nobody knows what it says to do. */
export const NO_CHOICE = "no one choice ticked";

type Column = PageColumn<HomeKind> & { choice?: true };

/** A header's columns, with those that are only there to be marked. */
function headOf(row: PageRow): Column[] | null {
  const choices = row.cells.filter((cell) => CHOICE_HEAD.test(foldHead(cell.text))).length >= 2;
  const rest: PageRow = choices
    ? {
        ...row,
        cells: row.cells.filter((cell) => !CHOICE_HEAD.test(foldHead(cell.text))),
        places: row.places.filter((_, i) => !CHOICE_HEAD.test(foldHead(row.cells[i]!.text))),
      }
    : row;
  const columns: Column[] | null =
    columnsOf(rest, HOME_HEADS, isHomeTable) ??
    // Beside choices the name alone is enough of a table.
    (choices && rest.cells.length === 1 && NAME_HEAD.test(foldHead(rest.cells[0]!.text))
      ? [{ place: rest.places[0]!, kind: "name", head: foldHead(rest.cells[0]!.text) }]
      : null);
  if (!columns) return null;
  const marked = choices
    ? row.cells.flatMap((cell, i): Column[] =>
        CHOICE_HEAD.test(foldHead(cell.text))
          ? [{ place: row.places[i]!, kind: undefined, head: cell.text.trim(), choice: true }]
          : [],
      )
    : [];
  return [...columns, ...marked].sort((a, b) => a.place.left - b.place.left);
}

/** The order the list's reader knows; what says when a dose was given or is due is no part of it. */
const PLACE: Partial<Record<HomeKind, number>> = {
  name: 0,
  strength: 1,
  how: 2,
  route: 2,
  every: 2,
  reason: 3,
  action: 4,
};
const TITLES = ["Medication", "Dose", "Directions", "Reason", "Status"];
/** Within the directions: how to take it, by what way, how often. */
const WITHIN: readonly HomeKind[] = ["how", "route", "every"];

/** Whether the list's reader would lose its way in these columns. */
function outOfOrder(columns: readonly Column[]): boolean {
  if (columns.some(({ choice, kind }) => choice || kind === "was" || kind === "now")) return true;
  const kinds = columns.flatMap(({ kind }) => (kind && kind !== "action" ? [kind] : []));
  const places = kinds.flatMap((kind) => PLACE[kind] ?? []);
  return (
    places.some((place, i) => i > 0 && place < places[i - 1]!) ||
    columns.find(({ kind }) => kind)?.kind !== "name"
  );
}

type Made = { cells: string[][]; first: ScanLine };

/** The medicines of a table set in the list reader's order: each cell where its new column stands. */
function setInOrder(rows: readonly Made[], columns: readonly Column[], head: ScanLine): ScanLine[] {
  const beside = columns.some(({ kind }) => kind === "now");
  const has = TITLES.map(
    (_, at) =>
      at === 0 ||
      (at === 1 && beside) ||
      rows.some(({ cells }) => cells[at]!.length) ||
      columns.some(({ kind }) => kind && PLACE[kind] === at),
  );
  const texts = [TITLES, ...rows.map(({ cells }) => cells.map((words) => words.join(" ")))];
  const wide = TITLES.map((_, at) => Math.max(...texts.map((row) => row[at]!.length)));
  const letter = head.box!.height / 1.8;
  const left = wide.map((_, at) =>
    wide.slice(0, at).reduce((sum, width, i) => sum + (has[i] ? (width + 4) * letter : 0), 0),
  );
  return [head, ...rows.map(({ first }) => first)].flatMap((from, row) =>
    texts[row]!.flatMap((text, at) =>
      has[at] && text
        ? [
            {
              ...from,
              text,
              box: { ...from.box!, x: left[at]!, width: text.length * letter, height: head.box!.height },
            },
          ]
        : [],
    ),
  );
}

/** A note that says what became of a medicine. */
const SAYS_WHAT =
  /^(?:stop|discontinu|hold|held|on hold|paus|no longer|do not take|new\b|start|chang|increas|decreas|continu|unchanged|resume|same\b|suspen|descontinu|dej[ea]|no tom|nuev[oa]|inici|cambi|aument|dismin|seguir|sin cambio)/;
const NONE = /^(?:[-–—/]*|n ?a|none|not taking|nothing|new|nuev[oa]|ning[uú]n[oa]?|no tomaba)$/iu;
const ENDS = /^(?:stop(?:ped)?|discontinued?|none|hold|held|suspend\w*|ningun[oa]?)\b/;
const DOSE = new RegExp(`\\d[\\d.,/]*(?:-\\d[\\d.,/]*)?\\s?(?:${STRENGTH_UNITS})(?![\\p{L}])`, "iu");

/** A cell that holds a dose and how to take it, as the two the list's reader knows. */
function setDose(made: Made, text: string) {
  const dose = DOSE.exec(text)?.[0] ?? "";
  if (dose && !made.cells[1]!.length) made.cells[1]!.push(dose);
  const rest = (dose ? text.replace(dose, " ") : text)
    .replace(/\s{2,}/g, " ")
    .replace(/^[\s,;]+|[\s,;]+$/g, "");
  if (rest) made.cells[2]!.push(rest);
}

/**
 * What a row's old dose and new one say: the new one is its dose and directions, and its status the change, with
 * the old one as the status column of any other paper prints it. A status the row has of its own stands.
 */
function setChange(made: Made, { was, now }: { was: string; now: string }) {
  const status = made.cells[4]!;
  const ends = ENDS.test(foldHead(now));
  const kept = ends || NONE.test(now) ? was : now;
  const dose = DOSE.exec(kept)?.[0] ?? "";
  setDose(made, NONE.test(kept) ? "" : kept);
  if (status.length) return;
  const before = DOSE.exec(was)?.[0];
  // An empty new dose may be one the paper never filled in: nobody knows what it says to do.
  if (ends) status.push("STOP");
  else if (NONE.test(now)) status.push(NO_CHOICE);
  else if (NONE.test(was)) status.push(was ? "NEW" : NO_CHOICE);
  else if (before && dose && foldHead(before) !== foldHead(dose)) status.push(`CHANGED - was ${before}`);
  else if (foldHead(was) !== foldHead(now)) status.push("CHANGED");
}

/** A part's text with every table of medicines in it set in the order the list's reader knows. */
export function tablesInOrder(text: ScanText): ScanText {
  const lines = text.lines.filter((line) => line.text.trim());
  if (!lines.length || !lines.every((line) => line.box)) return text;
  const pages = new Map<number, ScanLine[]>();
  for (const line of lines) pages.set(line.page ?? 0, [...(pages.get(line.page ?? 0) ?? []), line]);
  const rows = [...pages.entries()].sort(([a], [b]) => a - b).flatMap(([, own]) => pageRows({ lines: own }));
  const out: ScanLine[] = [];
  let changed = false;
  let table: { columns: Column[]; head: ScanLine; rows: Made[] } | null = null;
  const end = () => {
    if (table?.rows.length) out.push(...setInOrder(table.rows, table.columns, table.head));
    table = null;
  };
  for (const row of rows) {
    const columns = headOf(row);
    if (columns) {
      end();
      if (outOfOrder(columns)) {
        changed = true;
        table = { columns, head: row.cells[0]!, rows: [] };
        continue;
      }
    }
    if (!table) {
      out.push(...row.cells);
      continue;
    }
    const { columns: own } = table;
    const cells = row.cells.map((cell, i) => {
      const under = columnAt(own, row.places[i]!)?.column;
      return { text: cell.text.trim(), at: own.find((column) => column === under) };
    });
    const named = cells.some(({ at }) => at?.kind === "name");
    // Words under the table are the paper's and no row.
    if (cells.length === 1 && cells[0]!.text.split(/\s+/).length > (named ? 3 : 6)) {
      end();
      out.push(...row.cells);
      continue;
    }
    if (!named && !table.rows.length) continue;
    // A cell alone in the name's column goes on from the name over it, as any wrapped cell does.
    const on = named && cells.length > 1 ? null : table.rows.at(-1);
    const made: Made = on ?? { cells: TITLES.map(() => []), first: row.cells[0]! };
    if (!on) table.rows.push(made);
    if (cells.some(({ text: said }) => said === NO_CHOICE)) made.cells[4] = [NO_CHOICE];
    const directions = new Map<HomeKind, string>();
    const doses = { was: "", now: "" };
    const ticked: string[] = [];
    for (const { text: said, at } of cells) {
      if (!at || !said || said === NO_CHOICE) continue;
      // A column of notes, or one nobody knows, may be where the paper says to stop: that is never dropped.
      if (!at.kind && !at.choice && !made.cells[4]!.length && SAYS_WHAT.test(foldHead(said)))
        made.cells[4]!.push(said);
      if (at.kind === "was" || at.kind === "now")
        doses[at.kind] = [doses[at.kind], said].filter(Boolean).join(" ");
      else if (at.choice) {
        if (MARK.test(said)) ticked.push(at.head);
      } else if (at.kind && WITHIN.includes(at.kind))
        directions.set(at.kind, [directions.get(at.kind), said].filter(Boolean).join(" "));
      else if (at.kind && PLACE[at.kind] !== undefined) made.cells[PLACE[at.kind]!]!.push(said);
    }
    made.cells[2]!.push(...WITHIN.flatMap((kind) => directions.get(kind) ?? []));
    if (doses.was || doses.now) {
      const [was, now] = (["was", "now"] as const).map((kind) => own.some((column) => column.kind === kind));
      // One of the two columns alone tells no change beside the dose's own.
      if (was && now) setChange(made, doses);
      else if (was && made.cells[1]!.length) setChange(made, { ...doses, now: made.cells[1]!.join(" ") });
      else if (MARK.test(doses.now)) made.cells[4] = ["NEW"];
      else if (doses.now) setDose(made, doses.now);
    }
    if (!on && table.columns.some(({ choice }) => choice))
      made.cells[4] = [ticked.length === 1 ? ticked[0]! : NO_CHOICE];
  }
  end();
  return changed ? { ...text, lines: out } : text;
}

const TICKED = "(?:\\[\\s*[xX✓✔✗✘]\\s*\\]|\\(\\s*[xX✓✔✗✘]\\s*\\)|[☒☑✅✔✓■⊠🗹]|_+[xX✓✔]_+)";
const EMPTY = "(?:\\[[\\s_]*\\]|\\([\\s_]*\\)|[☐□❑❏○◻⬜▢]|_{2,}(?=\\s*\\p{L}))";
const CHOICE =
  "(?:keep taking|keep|continue|resume|restart|same|no change|stop taking|do not take|stop|hold|discontinue|new|start|begin|increase|decrease|changed?|continuar|continúe|continue|reanudar|reanude|seguir|igual|suspender|suspenda|dejar de tomar|no tomar|nuev[oa]|iniciar|inicie|empezar|cambiar|cambie|cambio)";
const AFTER = "(?:\\s+(?:taking|it|today|now|tonight|tomorrow|hoy|mañana))?";
/** A box, ticked or not, with its choice, and the day it is for ("today"). */
const CHOICES = new RegExp(`(${TICKED}|${EMPTY})\\s*(${CHOICE})(?![\\p{L}])${AFTER}`, "giu");
const IS_TICKED = new RegExp(`^${TICKED}$`, "u");
const ANY_TICKED = new RegExp(TICKED, "u");
const LEADING = new RegExp(`^\\s*(${TICKED}|${EMPTY})\\s*`, "u");
const ANY_BOX = new RegExp(`${TICKED}|${EMPTY}`, "u");
const FIRST_CHOICE = new RegExp(`^(${CHOICE})(?![\\p{L}])${AFTER}\\s*(:|[-–—])?\\s*`, "iu");

/** Whether a box anywhere in these words is ticked. */
export const isTicked = (text: string) => ANY_TICKED.test(text);

const EVERY_BOX = new RegExp(`(${TICKED}|${EMPTY})`, "gu");
/** A line cut before each of its boxes: what each is of, and whether it is ticked (null: no box, or a round bullet). */
export function byBox(text: string): { ticked: boolean | null; text: string }[] {
  const [before = "", ...bits] = text.split(EVERY_BOX);
  const out: { ticked: boolean | null; text: string }[] = before.trim()
    ? [{ ticked: null, text: before }]
    : [];
  for (let i = 0; i < bits.length; i += 2)
    out.push({ ticked: bits[i] === "○" ? null : IS_TICKED.test(bits[i]!), text: bits[i + 1] ?? "" });
  return out;
}

/**
 * The one box a row opens with, and what it is of: `choice`, a word of what to do ("[ ] Start: …"), and `cells`,
 * the row's words without either. `leads`: a colon after the word and nothing more, so it speaks of what stands
 * under it. Null for a row with no box before its words, with several boxes, or a round bullet over no choice.
 */
export function ledByBox(cells: readonly ScanLine[]): {
  ticked: boolean;
  choice: string | null;
  leads: boolean;
  cells: ScanLine[];
} | null {
  const [first, ...others] = cells;
  const box = first && LEADING.exec(first.text);
  if (!box) return null;
  const own = first.text.slice(box[0].length);
  const words = [...(own.trim() ? [{ ...first, text: own.trim() }] : []), ...others];
  if (words.some(({ text }) => ANY_BOX.test(text))) return null;
  const said = words[0] ? FIRST_CHOICE.exec(words[0].text) : null;
  if (!said && /^[○■]$/u.test(box[1]!)) return null;
  const rest = said ? words[0]!.text.slice(said[0].length) : "";
  const left = said ? [...(rest ? [{ ...words[0]!, text: rest }] : []), ...words.slice(1)] : words;
  return {
    ticked: IS_TICKED.test(box[1]!),
    choice: said?.[1] ?? null,
    leads: said?.[2] === ":" && !left.length,
    cells: left,
  };
}

/**
 * What the boxes of a row say, with the row's own words left: the one choice ticked, or none where no box or
 * several are. Null for a row with no choice in a box; one box alone, not ticked, leaves the row open too.
 */
export function choicesOf(cells: readonly ScanLine[]): { cells: ScanLine[]; ticked: string | null } | null {
  const all = cells.flatMap(({ text }) => [...text.matchAll(CHOICES)]);
  if (!all.length) return null;
  const ticked = all.filter(([, box]) => IS_TICKED.test(box!)).map(([, , choice]) => choice!);
  return {
    cells: cells
      .map((cell) => ({
        ...cell,
        text: cell.text
          .replace(CHOICES, " ")
          .replace(/\s{2,}/g, " ")
          .trim(),
      }))
      .filter(({ text }) => text),
    ticked: ticked.length === 1 ? ticked[0]! : null,
  };
}
