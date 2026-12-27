import type { Heads, PageColumn } from "./pageColumns";
import type { PageRow } from "./pageRows";
import type { ScanLine, ScanText } from "./scanText";

import { columnAt, columnsOf, foldHead } from "./pageColumns";
import { pageRows } from "./pageRows";

// A paper's table of medicines by its columns' headings, whatever their order: what to do before the name, how
// often first, a column that says when a dose was last given. The list's reader knows a table that opens with
// the name, so one in another order is set in that order first, every word as printed. And the choices a paper
// prints beside a medicine with one of them ticked ("[x] Resume  [ ] Stop"), in a line or in columns.

type HomeKind = "action" | "name" | "strength" | "how" | "every" | "route" | "reason" | "when" | "given";

const HOME_HEADS: Heads<HomeKind> = [
  ["when", /^(?:(?:next|last) (?:dose|given|taken|time)\b.*|(?:proxima|ultima) (?:dosis|vez)\b.*)$/],
  [
    "given",
    /^(?:given(?: at| on)?|(?:time|date|when) given|administered(?: at| on)?|first given|aplicad[oa]|administrad[oa]|hora de administracion)$/,
  ],
  [
    "name",
    /^(?:medications?|medicines?|meds?|drugs?|prescriptions?|medicamentos?|medicinas?|farmacos?)(?: name| ordered)?$/,
  ],
  ["strength", /^(?:strength|dose|dosage|dose strength|dosis|concentracion|amount|cantidad)$/],
  [
    "how",
    /^(?:directions?|instructions?|how to take(?: it)?|how to use(?: it)?|sig|take|indicaciones|instrucciones|como tomar(?:lo|la)?|modo de uso)$/,
  ],
  ["every", /^(?:frequency|how often|schedule|when to take(?: it)?|frecuencia|cada cuanto|horario)$/],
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
/** What a heading of choices says, where each choice has a column to be marked in. */
const CHOICE_HEAD =
  /^(?:keep(?: taking)?|continue|resume|restart|same|no change|stop(?: taking)?|hold|new|start|changed?|continuar|reanudar|seguir|igual|suspender|dejar|nuev[oa]|iniciar|cambiar|cambio)$/;
const MARK = /^(?:[xX✓✔☒☑✅●•]|\[\s*[xX✓✔]\s*\]|yes|si|sí)$/u;

const isHomeTable = (kinds: readonly HomeKind[]) =>
  kinds.includes("name") &&
  kinds.some((kind) => kind === "strength" || kind === "how" || kind === "every" || kind === "action");

/** What a row that heads a table of medicines opens: one for home, one of what was given, or no such table. */
export function medicineTable(row: PageRow): "homeMedicines" | "given" | null {
  const columns = columnsOf(row, HOME_HEADS, (kinds) => kinds.includes("name"));
  if (!columns) return null;
  const kinds = columns.flatMap(({ kind }) => (kind ? [kind] : []));
  if (kinds.includes("given") && !kinds.includes("action")) return "given";
  return isHomeTable(kinds) ? "homeMedicines" : null;
}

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
    (choices && rest.cells.length === 1 && HOME_HEADS[2]![1].test(foldHead(rest.cells[0]!.text))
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
  if (columns.some(({ choice }) => choice)) return true;
  const kinds = columns.flatMap(({ kind }) => (kind && kind !== "action" ? [kind] : []));
  const places = kinds.flatMap((kind) => PLACE[kind] ?? []);
  return places.some((place, i) => i > 0 && place < places[i - 1]!) || kinds[0] !== "name";
}

type Made = { cells: string[][]; first: ScanLine };

/** The medicines of a table set in the list reader's order: each cell where its new column stands. */
function setInOrder(rows: readonly Made[], columns: readonly Column[], head: ScanLine): ScanLine[] {
  const has = TITLES.map(
    (_, at) =>
      at === 0 ||
      (at === 4 && columns.some(({ choice }) => choice)) ||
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
    const directions = new Map<HomeKind, string>();
    const ticked: string[] = [];
    for (const { text: said, at } of cells) {
      if (!at || !said) continue;
      if (at.choice) {
        if (MARK.test(said)) ticked.push(at.head);
      } else if (at.kind && WITHIN.includes(at.kind))
        directions.set(at.kind, [directions.get(at.kind), said].filter(Boolean).join(" "));
      else if (at.kind && PLACE[at.kind] !== undefined) made.cells[PLACE[at.kind]!]!.push(said);
    }
    made.cells[2]!.push(...WITHIN.flatMap((kind) => directions.get(kind) ?? []));
    if (!on && table.columns.some(({ choice }) => choice))
      made.cells[4] = [ticked.length === 1 ? ticked[0]! : NO_CHOICE];
  }
  end();
  return changed ? { ...text, lines: out } : text;
}

const TICKED = "(?:\\[\\s*[xX✓✔]\\s*\\]|\\(\\s*[xX✓✔]\\s*\\)|[☒☑✅✔✓])";
const EMPTY = "(?:\\[\\s*\\]|\\(\\s*\\)|[☐□❑❏○])";
const CHOICE =
  "(?:keep taking|keep|continue|resume|restart|same|no change|stop taking|stop|hold|new|start|changed?|continuar|continúe|reanudar|reanude|seguir|igual|suspender|suspenda|dejar de tomar|nuev[oa]|iniciar|inicie|cambiar|cambio)";
/** A box, ticked or not, with its choice, and the day it is for ("today"). */
const CHOICES = new RegExp(
  `(${TICKED}|${EMPTY})\\s*(${CHOICE})(?![\\p{L}])(?:\\s+(?:taking|it|today|now|tonight|tomorrow|hoy|mañana))?`,
  "giu",
);
const IS_TICKED = new RegExp(`^${TICKED}$`, "u");

/**
 * What the boxes of a row say, with the row's own words left: the one choice ticked, or none where no box or
 * several are. Null for a row with fewer than two choices (one box alone is a list's bullet).
 */
export function choicesOf(cells: readonly ScanLine[]): { cells: ScanLine[]; ticked: string | null } | null {
  const all = cells.flatMap(({ text }) => [...text.matchAll(CHOICES)]);
  if (all.length < 2) return null;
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
