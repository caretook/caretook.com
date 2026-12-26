import type { ListedField } from "./medicationListRules";
import type { Heads, PageColumn } from "./pageColumns";
import type { PagePlace, PageRow } from "./pageRows";
import type { PaperDates, PaperMoment, PaperStay } from "./paperMoment";
import type { PaperPart, PaperSaid } from "./paperParts";
import type { ScanLine, ScanText } from "./scanText";
import type { ScanRow } from "./target";

import { STRENGTH_UNITS } from "../medications/medicationWords";
import { medicineKey } from "./drugMatch";
import { medicationListTarget } from "./medicationListTarget";
import { columnAt, columnsOf, foldHead } from "./pageColumns";
import { pageRows } from "./pageRows";
import { isWholeMoment, momentText, paperMoment, paperMoments } from "./paperMoment";
import { scanTokens } from "./scanText";

// A paper's medicines for home: each medicine part read by the medication list's own reader, as a page of its
// own, with what the paper says to do with each medicine (new, continue, change, stop) taken out first and kept
// beside its row. The list's rules aren't changed, and nothing outside a medicine part is read.

/**
 * What a paper's row says. `part`: `home` (a medicine to take, change or stop at home) or `given` (one given
 * during the stay). `said`: what the paper says to do with it. `was`: the dose it had before, as printed.
 * A given medicine's: `amount` (how much each time), `route`, `every` (how often, as printed), `first` and
 * `last` (the moments printed, as "2026-12-18T21:00", or a day or a time alone where that is all there is),
 * `times` (every moment printed, a space between).
 */
export type PaperField =
  ListedField | "part" | "said" | "was" | "amount" | "route" | "every" | "first" | "last" | "times";

/** What the list reader is given: the names, the group's med times, now. */
export type PaperLists = Parameters<typeof medicationListTarget>[0];

const UNIT = `(?:${STRENGTH_UNITS})`;
const STRENGTH = new RegExp(`\\d[\\d.,/]*\\s?${UNIT}(?![\\p{L}])`, "iu");
const strengthIn = (text: string) => STRENGTH.exec(text)?.[0]?.replace(/\s+/g, " ").trim();
const tight = (text: string | undefined) => scanTokens(text ?? "").join("");

/** A line that only says the dose a medicine had before ("was 20 mg", "antes 500 mg"). */
const WAS_LINE =
  /^\(?\s*(?:was|previously|formerly|before|old dose|antes(?: tomaba)?|anteriormente|era)\b[:\s]/iu;
/** The same in brackets inside a line. */
const WAS_INSIDE = /\((?:was|previously|formerly|antes(?: tomaba)?|anteriormente|era)\b[^)]*\)/iu;
/** A dose that went from one amount to another. */
const FROM_TO = new RegExp(
  `(?:from|de)\\s+(\\d[\\d.,/]*\\s?${UNIT})\\s+(?:to|a)\\s+(\\d[\\d.,/]*\\s?${UNIT})(?![\\p{L}])`,
  "iu",
);

const STATUS_HEAD =
  /^(?:(?:discharge |order )?(?:status|action)(?: at discharge)?|estado|accion|observacion(?:es)?|what to do|que hacer|changes?|cambios?|comments?|notes?|comentarios?|notas?)$/;
/** A column ticked for a time of day the medicine is taken at: its marks are no words of the medicine's. */
const TICK_HEAD =
  /^(?:morning|noon|midday|afternoon|evening|night|bedtime|a ?m|p ?m|manana|mediodia|tarde|noche|al acostarse)$/;
/** A line of a medicine's own that tells its change in words ("What changed: dose increased from …"). */
const CHANGED_LINE = /^(?:what(?:'s| has)? changed|qu[eé] cambi[oó]|cambio)\s*:/iu;
/** A column of a home list that says when a dose was or is due: nothing of how the medicine is taken. */
const WHEN_HEAD =
  /^(?:next dose(?: due)?|last (?:dose|given)(?: given)?|last time given|proxima dosis|ultima dosis)$/;
/** A line of a medicine's own that says the same. */
const WHEN_LINE =
  /^(?:last time this was given|last (?:dose )?given|last dose|next dose(?: due)?|ultima dosis|proxima dosis)\b/;
/** A line that opens with what to do, in capitals or numbered ("3. DISCONTINUE lisinopril 10 mg"). */
const LED =
  /^\s*(?:(\d+)[.)]\s*)?(START|BEGIN|NEW|ADD|INCREASE|DECREASE|REDUCE|CHANGE|DISCONTINUE|D\/C|STOP|HOLD|CONTINUE|RESUME|INICIAR|INICIE|SUSPENDER|SUSPENDA|CONTINUAR|CAMBIAR|AUMENTAR|DISMINUIR)(?: TAKING| taking)?\b[:\s-]+(?=\p{L})/u;
const LED_SAID: Record<string, PaperSaid> = {
  START: "new",
  BEGIN: "new",
  NEW: "new",
  ADD: "new",
  INICIAR: "new",
  INICIE: "new",
  INCREASE: "change",
  DECREASE: "change",
  REDUCE: "change",
  CHANGE: "change",
  CAMBIAR: "change",
  AUMENTAR: "change",
  DISMINUIR: "change",
  DISCONTINUE: "stop",
  "D/C": "stop",
  STOP: "stop",
  HOLD: "stop",
  SUSPENDER: "stop",
  SUSPENDA: "stop",
  CONTINUE: "continue",
  RESUME: "continue",
  CONTINUAR: "continue",
};
const STATUS: readonly (readonly [PaperSaid, RegExp])[] = [
  [
    "stop",
    /^(?:stop(?:ped)?(?: taking)?|discontinued?|on hold|hold|held|do not take|suspendid[oa]|suspender|descontinuad[oa]|en pausa|no tomar|dejar de tomar)$/,
  ],
  ["new", /^(?:new|start(?:ed)?|begin|added|nuev[oa]|iniciar|empezar|comenzar|agregad[oa])$/],
  [
    "change",
    /^(?:changed?|dose changed?|new dose|increased?|decreased?|adjusted|cambiad[oa]|cambio|modificad[oa]|dosis nueva|ajustad[oa])$/,
  ],
  [
    "continue",
    /^(?:continued?|unchanged|no change|same|keep taking|continuar|continue tomando|sin cambios?|igual|siga tomando)$/,
  ],
];
/** A status cell's word, without an old dose printed after it ("CHANGED - was 20 mg"). */
const statusOf = (text: string): PaperSaid | null => {
  const word = text.replace(/[\s(–—-]+(?:was|antes|previously|formerly)\b.*$/iu, "");
  const said = (words: string) => STATUS.find(([, pattern]) => pattern.test(foldHead(words)))?.[0] ?? null;
  // A note may follow the word ("HOLD - do not take until you see your doctor").
  const first = word.split(/\s[-–—]\s|[:(]/)[0] ?? "";
  // … or with no dash before it ("HOLD until seen by primary care", "Changed 12/07/2026").
  const words = first.trim().split(/\s+/);
  return said(word) ?? said(first) ?? said(words.slice(0, 2).join(" ")) ?? said(words[0] ?? "");
};

/** The dose a medicine had before, where words say it: "from 20 mg to 40 mg", "was 10 mg daily". */
const wasIn = (text: string) => {
  const before = /\b(?:was|previously|formerly|antes(?: tomaba)?|anteriormente|era)\b(.*)$/iu.exec(text)?.[1];
  return FROM_TO.exec(text)?.[1] ?? (before ? strengthIn(before) : undefined);
};

/** What a line says of its medicine's state at its end, in brackets or after a colon: "… (nuevo)", "…: SUSPENDER". */
function tailOf(text: string): { at: number; said: PaperSaid; was?: string } | null {
  const bracket = /\s*\(([^()]*)\)\s*$/u.exec(text);
  if (bracket) {
    const inside = bracket[1]!;
    const said = statusOf(inside) ?? saidBy(inside.split(/[;,]/)[0] ?? "");
    return said ? { at: bracket.index, said, was: wasIn(inside) } : null;
  }
  const word = /\s*[:–—-]\s*(\p{Lu}[\p{Lu} ]{3,})\s*$/u.exec(text);
  const said = word ? statusOf(word[1]!) : null;
  return word && said ? { at: word.index, said } : null;
}

/** Words of stopping or holding, wherever they stand in a row's lines. */
const STOP_WORDS =
  /\b(?:stop(?:ped|ping)?|discontinu\w*|hold|held|do not take|don t take|quit|suspend\w*|dej[ea]r? de tomar|no tom[ea]r?|descontinu\w*)\b/;
export const saysStop = (text: string) => STOP_WORDS.test(foldHead(text));
const CHANGE_WORDS =
  /\b(?:increas\w*|decreas\w*|lower\w*|rais\w*|reduc\w*|went (?:up|down)|chang\w*|new dose|aument\w*|baj[ea]\w*|sub[ae]\w*|cambi\w*|dosis nueva)\b/;
const NEW_WORDS = /\b(?:start\w*|begin\w*|new|add\w*|empiece|empezar|comience|comenzar|inici\w*|nuev[oa])\b/;
const CONTINUE_WORDS = /\b(?:continu\w*|keep taking|siga|seguir|sin cambios?)\b/;

/** What a sentence says to do, by its own words: a stop before anything else it may also say. */
function saidBy(text: string): PaperSaid | undefined {
  const folded = foldHead(text);
  if (STOP_WORDS.test(folded)) return "stop";
  if (FROM_TO.test(text) || CHANGE_WORDS.test(folded)) return "change";
  if (NEW_WORDS.test(folded)) return "new";
  if (CONTINUE_WORDS.test(folded)) return "continue";
  return undefined;
}

type Beside = { key: string; said?: PaperSaid; was?: string };
type Page = { lines: ScanLine[]; beside: Beside[] };

/** A part's rows as they stand, each with its cells' places; lines with no places are a row each. */
function rowsOf(text: ScanText): { cells: ScanLine[]; places: (PagePlace | null)[] }[] {
  const lines = text.lines.filter((line) => line.text.trim());
  if (lines.length && lines.every((line) => line.box))
    return pageRows({ lines }).map((row) => ({ cells: row.cells, places: row.places }));
  return lines.map((line) => ({ cells: [line], places: [null] }));
}

/**
 * A part as the pages to read: its lines without what says a medicine's state from outside its own words (a
 * status column's cells, a line that only says an old dose), each kept beside the row it stood in (`key`: that
 * row's first cell). Rows a status column calls stopped are a page of their own, so that the others are read as
 * a list that speaks of no state.
 */
function pagesOf(part: PaperPart): Page[] {
  let status: PagePlace | null = null;
  let headed = false;
  const when: PagePlace[] = [];
  const head: ScanLine[] = [];
  const entries: { lines: ScanLine[]; beside: Beside }[] = [];
  const rows = rowsOf(part.text);
  // Where lines open with what to do, a line that doesn't goes on from the one over it.
  const led = rows.some(({ cells }) => LED.test(cells[0]?.text ?? ""));
  const under = (place: PagePlace | null, column: PagePlace) =>
    !!place &&
    (Math.abs(place.left - column.left) <= 12 || (place.left < column.right && place.right > column.left));
  for (const row of rows) {
    const at = row.cells.findIndex((cell) => STATUS_HEAD.test(foldHead(cell.text)));
    const ticked = row.cells.filter((cell) => TICK_HEAD.test(foldHead(cell.text))).length >= 2;
    if (!headed && row.cells.length > 1 && ((at >= 0 && row.places[at]) || ticked)) {
      headed = true;
      status = at >= 0 ? row.places[at]! : null;
      row.cells.forEach((cell, i) => {
        const folded = foldHead(cell.text);
        if ((WHEN_HEAD.test(folded) || TICK_HEAD.test(folded)) && row.places[i]) when.push(row.places[i]);
        else if (i !== at) head.push(cell);
      });
      continue;
    }
    // What says when a dose was given or is due is no part of how the medicine is taken.
    const shown = row.cells
      .map((cell, i) => ({ cell, place: row.places[i] ?? null }))
      .filter(
        ({ cell, place }) => !WHEN_LINE.test(foldHead(cell.text)) && !when.some((one) => under(place, one)),
      );
    if (!shown.length) continue;
    const cells = shown.map(({ cell }) => cell);
    const places = shown.map(({ place }) => place);
    const whole = cells.map((cell) => cell.text.trim()).join(" ");
    const last = entries.at(-1);
    if (CHANGED_LINE.test(whole)) {
      if (last) {
        last.beside.said ??= "change";
        last.beside.was ??= wasIn(whole);
      }
      continue;
    }
    if (WAS_LINE.test(whole) && strengthIn(whole) && last) {
      last.beside.was ??= strengthIn(whole);
      continue;
    }
    // A photo's next page may stand a little aside: there a row's last cell that says a state is its status.
    const cell = cells.findIndex(
      (one, i) =>
        !!status && (under(places[i]!, status) || (i > 0 && i === cells.length - 1)) && statusOf(one.text),
    );
    const opens = cell < 0 ? LED.exec(cells[0]!.text) : null;
    const tail = cell < 0 && !opens && cells.length === 1 ? tailOf(cells[0]!.text) : null;
    const said =
      cell >= 0
        ? statusOf(cells[cell]!.text)!
        : opens
          ? LED_SAID[opens[2]!.toUpperCase()]
          : (tail?.said ?? undefined);
    const kept = (tail ? [{ ...cells[0]!, text: cells[0]!.text.slice(0, tail.at) }] : cells)
      .filter((_, i) => i !== cell)
      .map((line, i) =>
        opens && i === 0
          ? // "INCREASE sertraline to 50 mg": the dose it goes to is its strength.
            { ...line, text: line.text.slice(opens[0].length).replace(/\s(?:to|a)\s(?=\d)/iu, " ") }
          : line,
      )
      .map((line) => {
        const inside = WAS_INSIDE.exec(line.text)?.[0];
        return inside && strengthIn(inside) ? { line, was: strengthIn(inside) } : { line };
      });
    const was =
      tail?.was ??
      kept.find((one) => one.was)?.was ??
      (cell >= 0 ? strengthIn(cells[cell]!.text.replace(/^[^(–—-]*/u, "")) : undefined);
    const lines = kept.map(({ line, was }) =>
      was
        ? {
            ...line,
            text: line.text
              .replace(WAS_INSIDE, "")
              .replace(/\s{2,}/g, " ")
              .trim(),
          }
        : line,
    );
    // Under a status column, or among lines that open with what to do, a row that says neither goes on from
    // the row over it.
    if ((status || led) && cell < 0 && !opens && !tail && last) {
      last.lines.push(...lines);
      if (was) last.beside.was ??= was;
    } else {
      entries.push({
        lines,
        beside: { key: lines[0]?.text.trim() ?? "", ...(said && { said }), ...(was && { was }) },
      });
    }
  }
  const pageOf = (own: typeof entries): Page => ({
    lines: [...head, ...own.flatMap((entry) => entry.lines)],
    beside: own.map((entry) => entry.beside),
  });
  const stopped = entries.filter((entry) => entry.beside.said === "stop");
  if (!stopped.length || stopped.length === entries.length) return [pageOf(entries)];
  return [pageOf(entries.filter((entry) => entry.beside.said !== "stop")), pageOf(stopped)];
}

type Found = { row: ScanRow<PaperField>; part: PaperPart; key: string | null };

const withValues = (
  row: ScanRow<ListedField | PaperField>,
  values: Partial<Record<PaperField, string | undefined>>,
): ScanRow<PaperField> => {
  const all = { ...row.reading.values, ...values } as Partial<Record<PaperField, string | undefined>>;
  return {
    ...row,
    reading: {
      ...row.reading,
      values: Object.fromEntries(Object.entries(all).filter(([, value]) => value)),
    },
  };
};

/** A row with the doubt its `said` and its own words leave it in. */
function judged(row: ScanRow<PaperField>): ScanRow<PaperField> {
  const { said } = row.reading.values;
  const { byField: _, ...plain } = row;
  if (said === "stop") return { ...plain, doubt: "stopped" };
  // Words of stopping or holding that nothing took as the medicine's state may be meant of it.
  if (saysStop(row.source) && row.doubt !== "missed") return { ...plain, doubt: "unsure" };
  return row;
}

/** A part with a list in it, read by the list's reader. */
function listed(part: PaperPart, lists: PaperLists): Found[] {
  const target = medicationListTarget(lists);
  return pagesOf(part).flatMap(({ lines, beside }) => {
    const left = [...beside];
    return target.readRows({ ...part.text, lines }).map((row): Found => {
      // A row's own lines, from its first on: what stood beside any of them is said of it.
      const at = left.findIndex(({ key }) => key && row.source.includes(key));
      let count = at < 0 ? 0 : 1;
      while (count && left[at + count]?.key && row.source.includes(left[at + count]!.key)) count++;
      const mine = at >= 0 ? left.splice(at, count) : [];
      const own = mine.length
        ? { said: mine.find((one) => one.said)?.said, was: mine.find((one) => one.was)?.was }
        : undefined;
      const fromTo = FROM_TO.exec(row.source);
      const said =
        own?.said ??
        part.said ??
        (row.doubt === "stopped" ? "stop" : fromTo || own?.was ? ("change" as const) : undefined);
      const read = withValues(row, {
        part: "home",
        said,
        was: own?.was ?? fromTo?.[1],
      });
      const name = read.reading.values.name;
      return {
        row: judged(said === "stop" || row.doubt !== "stopped" ? read : { ...read, doubt: "stopped" }),
        part,
        key: name ? medicineKey(name, lists.genericOf) : null,
      };
    });
  });
}

/**
 * A part that tells its changes in sentences: a row for each listed medicine a sentence names, with what that
 * sentence says to do. Never read as sure: alone it is for a look, and beside the list's own row of the
 * medicine it only adds its word.
 */
function told(part: PaperPart, lists: PaperLists): Found[] {
  const sentences = part.text.lines
    .map((line) => line.text.trim())
    .join(" ")
    .split(/(?<=[.!?;])\s+/);
  return sentences.flatMap((source): Found[] => {
    const words = source.split(/\s+/).map((word) => word.replace(/^[^\p{L}]+|[^\p{L}\p{N}]+$/gu, ""));
    const names = new Set<string>();
    words.forEach((_, i) => {
      // Two words before one: "potassium chloride" is no "potassium".
      const name = [2, 1]
        .map((count) => words.slice(i, i + count).join(" "))
        .flatMap((said) => (said.length >= 4 ? (lists.matchName(said) ?? []) : []))[0];
      if (name) names.add(name);
    });
    // A sentence that names two medicines says nobody knows what of which.
    if (names.size !== 1) return [];
    const [name] = [...names];
    const said = saidBy(source);
    const fromTo = FROM_TO.exec(source);
    const strength = fromTo?.[2] ?? strengthIn(source);
    return [
      {
        row: {
          reading: {
            values: {
              part: "home",
              name: name!,
              ...(said && { said }),
              ...(strength && { strength: strength.replace(/\s+/g, " ") }),
              ...(fromTo && { was: fromTo[1]!.replace(/\s+/g, " ") }),
            },
            unsure: [],
          },
          source,
          doubt: said === "stop" ? "stopped" : "unsure",
        },
        part,
        key: medicineKey(name!, lists.genericOf),
      },
    ];
  });
}

/** One medicine said in two parts, as one row: the change's word, the fuller directions. */
function joined(a: Found, b: Found): Found {
  // The list's own row stands; a sentence about it adds its word.
  const [list, other] = a.part.kind === "homeMedicines" || b.part.kind !== "homeMedicines" ? [a, b] : [b, a];
  const [mine, theirs] = [list.row.reading.values, other.row.reading.values];
  const changes = [a, b].find(({ part }) => part.kind === "medicineChanges")?.row.reading.values;
  const said = (changes?.said ?? mine.said ?? theirs.said) as PaperSaid | undefined;
  const differ = !!mine.strength && !!theirs.strength && tight(mine.strength) !== tight(theirs.strength);
  const directions =
    (theirs.directions?.length ?? 0) > (mine.directions?.length ?? 0) && other.part.kind !== "medicineChanges"
      ? theirs.directions
      : (mine.directions ?? (other.part.said ? theirs.directions : undefined));
  const row = withValues(list.row, {
    said,
    directions,
    strength: mine.strength ?? theirs.strength,
    form: mine.form ?? theirs.form,
    was: mine.was ?? theirs.was,
  });
  const both = { ...row, source: `${list.row.source}\n${other.row.source}` };
  const { byField: _, ...plain } = both;
  return {
    ...list,
    row: judged(
      differ
        ? { ...plain, doubt: "unsure", reading: { ...plain.reading, unsure: ["strength"] } }
        : said === (mine.said as PaperSaid | undefined)
          ? row
          : both,
    ),
  };
}

/**
 * The paper's medicines for home, a row a medicine: every medicine part read as a page of its own. One medicine
 * in the changes and in the full list is one row; where the two disagree on its strength the row is in doubt
 * and shows both printed lines. A row the paper stops or holds has doubt `stopped`; one whose lines hold a word
 * of stopping that its `said` doesn't is `unsure`.
 */
export function homeMedicines(parts: readonly PaperPart[], lists: PaperLists): ScanRow<PaperField>[] {
  const found: Found[] = [];
  for (const part of parts) {
    if (part.kind !== "homeMedicines" && part.kind !== "medicineChanges") continue;
    const rows = part.kind === "medicineChanges" && !part.said ? told(part, lists) : listed(part, lists);
    for (const one of rows) {
      const at = one.key ? found.findIndex((other) => other.key === one.key && other.part !== one.part) : -1;
      if (at < 0 || one.row.doubt === "missed" || found[at]!.row.doubt === "missed") found.push(one);
      else found[at] = joined(found[at]!, one);
    }
  }
  return found.map(({ row }) => row);
}

// ---------------------------------------------------------------------------
// Given during the stay
// ---------------------------------------------------------------------------

type GivenKind = "name" | "amount" | "route" | "every" | "first" | "last" | "time" | "day" | "next";

/** A grid's column of one day: its heading is a date and nothing else ("12/30", "Dec 30"). */
const DAY_HEAD = {
  test: (said: string) =>
    /^(?:[a-z]{3,9} )?\d{1,2} \d{1,2}(?: \d{2,4})?$|^(?:[a-z]{3} )?[a-z]{3,10} \d{1,2}$/.test(said),
};

const GIVEN_HEADS: Heads<GivenKind> = [
  ["next", /\b(?:next|due|proxima|siguiente)\b/],
  ["first", /\b(?:first|started?|begun|primera|inicio|inicial)\b/],
  ["last", /\b(?:last|stopped|ended|end|ultima|final|fin)\b/],
  [
    "name",
    /^(?:medications?|medicines?|drugs?|medicamentos?|medicinas?|farmacos?|name|nombre)(?: name| given| dose| and dose| y dosis)?$/,
  ],
  ["amount", /^(?:dose|dosage|amount|dose given|dosis|cantidad)$/],
  ["route", /^(?:route|how given|via|ruta|via de administracion)$/],
  ["every", /^(?:frequency|how often|schedule|frecuencia|horario)$/],
  [
    "time",
    /^(?:given|time|times?|date|when|administered|hora|fecha|administrad[oa])(?: (?:given|and time|time|y hora|de administracion|administered))*$/,
  ],
  ["day", DAY_HEAD],
];

const ROUTE =
  /\b(?:iv|intravenous(?:ly)?|by mouth|oral(?:ly)?|po|subcutaneous(?:ly)?|subq|sub q|sc|sq|im|intramuscular|under the skin|into (?:a|the) (?:vein|muscle)|topical|inhaled|nebuli[sz]ed|rectal|sublingual|via oral|por (?:la )?boca|intravenos[oa]|subcutane[oa]|intramuscular|inhalad[oa])\b/iu;
const NOT_GIVEN =
  /\b(?:not given|not administered|not needed|not required|refused|declined|held|hold|omitted|no administrad[oa]|no requerid[oa]|rechaz\w*|omitid[oa]|no se dio|suspendid[oa])\b/;
/** How much of a medicine a cell says: an amount before how strong it is mixed ("0.9% 1,000 mL" is 1,000 mL). */
const amountIn = (text: string) => {
  const all = [...text.matchAll(new RegExp(STRENGTH, "giu"))].map(([one]) => one.replace(/\s+/g, " ").trim());
  return all.find((one) => !one.endsWith("%")) ?? all[0];
};
const NEXT_START = /^(?:next dose|next due|due next|proxima dosis|siguiente dosis)\b/;
const NEXT_DUE = /\b(?:next dose|next due|due next|proxima dosis|siguiente dosis)\b/;
const EVERY =
  /\b(?:every \d+(?: to \d+)? (?:hours?|hrs?|h|minutes?|days?)|(?:once|twice|three times|four times|\d+ times) (?:a|per) day|(?:once|twice) daily|daily|nightly|at bedtime|as needed|prn|q\d+h|bid|tid|qid|cada \d+ (?:horas?|dias?)|(?:una|dos|tres|cuatro) veces? al dia|diari[oa]|segun sea necesario)\b/iu;

type GivenRecord = {
  name: string | null;
  nameRead: string;
  amount?: string;
  route?: string;
  every?: string;
  first: PaperMoment[];
  last: PaperMoment[];
  times: PaperMoment[];
  /** Some cell said a dose wasn't given. */
  skipped: boolean;
  source: string[];
};

/**
 * The listed medicine a cell names: its words as the list has them, else as the list's own reader takes them
 * (a name as another language spells it, or a letter off).
 */
const nameIn = (text: string, lists: PaperLists) => {
  const words = text.split(/\s+/).map((word) => word.replace(/^[^\p{L}]+|[^\p{L}\p{N}]+$/gu, ""));
  for (let i = 0; i < words.length; i++)
    for (const count of [2, 1]) {
      const said = words.slice(i, i + count).join(" ");
      // "Insulina lispro" is the list's "Insulin lispro": a word may end as another language ends it.
      const ended = (words: string, all: boolean) =>
        words.replace(all ? /(\p{L}{5,})[ao]\b/gu : /^(\p{L}{5,})[ao]\b/u, "$1");
      const name =
        said.length >= 4
          ? (lists.matchName(said) ??
            lists.matchName(ended(said, false)) ??
            lists.matchName(ended(said, true)))
          : null;
      // A generic with its brand after it ("ceftriaxone (Rocephin)") is the generic.
      const [first, second] =
        name && count === 2
          ? [lists.matchName(words[i]!), lists.matchName(words[i + 1] ?? "")]
          : [null, null];
      const one = (listed: string) => medicineKey(listed, lists.genericOf);
      if (name) return first && second && one(first) === one(second) ? first : name;
    }
  const [read] = medicationListTarget(lists).readRows({ lines: [{ text: text.trim() }], barcodes: [] });
  return read?.reading.values.name ?? null;
};

/** A day column's head as a date: "Sat 03/14" is 03/14, "Dec 18" stays. */
const dayHead = (head: string) => {
  const words = head.split(" ");
  const numbers = words.filter((word) => /^\d+$/.test(word)).length;
  return (numbers >= 2 && !/^\d/.test(words[0]!) ? words.slice(1) : words).join("/");
};

/** What a cell of doses adds to a record: its moments, or that one wasn't given. */
function momentsOf(
  text: string,
  given: { stay?: PaperStay; foreign: PaperDates },
  day?: string,
): PaperMoment[] {
  return text
    .split(/[,;\n]| and | y /)
    .flatMap((piece) => {
      if (NOT_GIVEN.test(foldHead(piece)) || NEXT_DUE.test(foldHead(piece))) return [];
      return paperMoments(piece, given);
    })
    .map((moment) => (day && !moment.day ? { ...moment, day } : moment));
}

/**
 * The medicines given during the stay, a row a medicine: how much, how given, how often, and the moments the
 * paper prints (the first and the last, or every one). Only what is printed: a dose not given, refused or held
 * is none, the next one due is none, and a medicine never given makes no row. A first or last with no time or no
 * day is in doubt (`reading.unsure`), and `dosesOf` gives no dose for it.
 */
export function givenMedicines(
  parts: readonly PaperPart[],
  lists: PaperLists,
  { stay, foreign = false }: { stay?: PaperStay; foreign?: PaperDates } = {},
): ScanRow<PaperField>[] {
  const given = { ...(stay && { stay }), foreign };
  const records: GivenRecord[] = [];
  const recordOf = (text: string): GivenRecord => {
    const name = nameIn(text, lists);
    const amount = amountIn(text);
    const same = records.find(
      (one) =>
        (name ? one.name === name : !one.name && one.nameRead === text.trim()) &&
        (!amount || !one.amount || tight(one.amount) === tight(amount)),
    );
    if (same) return same;
    const made: GivenRecord = {
      name,
      nameRead: text.trim(),
      first: [],
      last: [],
      times: [],
      skipped: false,
      source: [],
    };
    records.push(made);
    return made;
  };
  const describe = (record: GivenRecord, text: string) => {
    record.amount ??= amountIn(text);
    record.route ??= ROUTE.exec(text)?.[0];
    record.every ??= EVERY.exec(text)?.[0];
  };

  for (const part of parts) {
    if (part.kind !== "given") continue;
    let columns: PageColumn<GivenKind>[] | null = null;
    let last: GivenRecord | null = null;
    const lines = part.text.lines.filter((line) => line.text.trim());
    const rows: PageRow[] = pageRows({ lines });
    for (const row of rows) {
      // A grid's first column is its medicines, whatever it is headed.
      const head = columnsOf(
        row,
        GIVEN_HEADS,
        (kinds) => kinds.includes("name") || kinds.filter((kind) => kind === "day").length >= 2,
      );
      if (head) {
        columns = head.some(({ kind }) => kind === "name")
          ? head
          : head.map((column, i) => (i === 0 ? { ...column, kind: "name" as const } : column));
        continue;
      }
      if (NEXT_START.test(foldHead(row.text))) continue;
      if (columns) {
        const cells = row.cells.map((cell, i) => ({
          text: cell.text.trim(),
          at: columnAt(columns!, row.places[i]!)?.column,
        }));
        const named = cells.find(({ at }) => at?.kind === "name");
        // A line under the table that names no medicine is the paper's own words, not a row.
        if (named && cells.length === 1 && !nameIn(named.text, lists)) {
          last = null;
          continue;
        }
        // A row with no name goes on from the one over it: a wrapped cell, or a table cut by the page's end.
        const record: GivenRecord | null = named?.text ? recordOf(named.text) : last;
        if (!record) continue;
        last = record;
        record.source.push(row.text);
        if (named) describe(record, named.text);
        // A row of one giving that says it was refused or held is no dose, whatever time stands on it.
        const refused = cells.some(({ text, at }) => at?.kind !== "name" && NOT_GIVEN.test(foldHead(text)));
        const timed: PaperMoment[] = [];
        for (const { text, at } of cells) {
          const folded = foldHead(text);
          if (!at || at.kind === "name" || at.kind === "next" || !text) continue;
          if (NOT_GIVEN.test(folded)) record.skipped = true;
          if (at.kind === "amount") {
            // The column's own amount, over how strong the name says it is mixed.
            if (record.amount?.endsWith("%")) record.amount = undefined;
            record.amount ??= amountIn(text) ?? (/^\d/.test(text) ? text : undefined);
            record.route ??= ROUTE.exec(text)?.[0];
          } else if (at.kind === "route") record.route ??= text;
          else if (at.kind === "every") record.every ??= text;
          else if (at.kind === "first") record.first.push(...momentsOf(text, given));
          else if (at.kind === "last") record.last.push(...momentsOf(text, given));
          else if (at.kind === "time") timed.push(...(refused ? [] : momentsOf(text, given)));
          else if (at.kind === "day")
            record.times.push(...momentsOf(text, given, paperMoment(dayHead(at.head), given).day));
          else describe(record, text);
        }
        // A day in one column and its time in the next are one moment.
        timed.forEach((moment, i) => {
          const next = timed[i + 1];
          if (moment.day && !moment.time && next?.time && !next.day)
            timed.splice(i, 2, { ...moment, time: next.time, ...(next.doubt && { doubt: next.doubt }) });
        });
        record.times.push(...timed);
        continue;
      }
      // No table: a line a medicine, with what it says of when; a line that names none goes on from the last.
      const text = row.text;
      const record: GivenRecord | null = nameIn(text, lists) ? recordOf(text) : last;
      if (!record) continue;
      last = record;
      record.source.push(text);
      describe(record, text);
      if (NOT_GIVEN.test(foldHead(text))) record.skipped = true;
      // "first dose 12/18 9:00 PM, last dose 12/20 9:00 PM": each piece by the word before its moment.
      for (const piece of text.split(/[,;]| and | y /)) {
        const folded = foldHead(piece);
        if (NOT_GIVEN.test(folded) || NEXT_DUE.test(folded)) continue;
        const moments = paperMoments(piece, given);
        if (/\b(?:first|started|primera|inicio)\b/.test(folded)) record.first.push(...moments);
        else if (/\b(?:last|stopped|ultima|final)\b/.test(folded)) record.last.push(...moments);
        else record.times.push(...moments);
      }
    }
  }

  return records.flatMap((record): ScanRow<PaperField>[] => {
    const printed = [...record.first, ...record.last, ...record.times];
    // Never given: every dose it prints was held or refused.
    if (!printed.length && record.skipped) return [];
    const whole = (moment: PaperMoment | undefined) =>
      !!moment && !!moment.day && !!moment.time && !moment.doubt;
    const [first] = record.first;
    const lastOne = record.last.at(-1);
    const unsure: PaperField[] = [];
    if (record.times.length) {
      if (!record.times.every(whole)) unsure.push("times");
    } else {
      if (!whole(first)) unsure.push("first");
      if (lastOne && !whole(lastOne)) unsure.push("last");
    }
    if (whole(first) && whole(lastOne) && momentText(lastOne!) < momentText(first!))
      unsure.push("first", "last");
    const directions = [record.amount, record.route, record.every].filter(Boolean).join(" ");
    const values: Partial<Record<PaperField, string | undefined>> = {
      part: "given",
      name: record.name ?? undefined,
      nameRead: record.name ? undefined : record.nameRead,
      amount: record.amount,
      route: record.route,
      every: record.every,
      directions: directions || undefined,
      first: first ? momentText(first) : undefined,
      last: lastOne ? momentText(lastOne) : undefined,
      times: record.times.length ? record.times.map(momentText).join(" ") : undefined,
    };
    const doubt = unsure.length || !record.name;
    return [
      {
        reading: {
          values: Object.fromEntries(Object.entries(values).filter(([, value]) => value)),
          unsure: [...new Set(unsure)],
        },
        source: record.source.join("\n"),
        ...(doubt && { doubt: "unsure" as const }),
        ...(unsure.length && record.name && { byField: true as const }),
      },
    ];
  });
}

/**
 * The moments to log for a given medicine, each as "2026-12-18T21:00": only those printed. Every one of its
 * `times`, else its first and its last (one dose where they are the same moment, or there is no last). A value
 * in doubt gives none until the person has typed it.
 */
export function dosesOf({
  values,
  unsure,
}: Pick<ScanRow<PaperField>["reading"], "values" | "unsure">): string[] {
  const sure = (key: PaperField) => (unsure.includes(key) ? "" : (values[key] ?? ""));
  const moments = sure("times") ? sure("times").split(/\s+/) : [sure("first"), sure("last")];
  return [...new Set(moments.filter(isWholeMoment))].sort();
}
