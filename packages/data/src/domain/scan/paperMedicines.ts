import type { ListedField } from "./medicationListRules";
import type { Heads, PageColumn } from "./pageColumns";
import type { PagePlace, PageRow } from "./pageRows";
import type { PaperDates, PaperMoment, PaperStay } from "./paperMoment";
import type { PaperPart, PaperSaid } from "./paperParts";
import type { ScanLine, ScanText } from "./scanText";
import type { ScanRow } from "./target";

import { STRENGTH_UNITS } from "../medications/medicationWords";
import { medicineForm, medicineKey } from "./drugMatch";
import { medicationListTarget } from "./medicationListTarget";
import { columnAt, columnsOf, foldHead } from "./pageColumns";
import { pageRows } from "./pageRows";
import { isAbout, isKnownHeading } from "./paperParts";
import { choicesOf, medicineTable, NO_CHOICE, tablesInOrder } from "./paperTables";
import {
  mayTurn,
  LAB_HEAD,
  laterIn,
  MAY_BE_GIVEN,
  hasStrayNumber,
  NO_DOSE,
  isLabResult,
  mayYetChange,
  onlyGiven,
  partOfOne,
  plainlyPart,
  saysAside,
  saysHowMany,
  saysWho,
  ORDER_SAYS,
  ORDER_STATE,
  saysGiven,
  saysHome,
  saysNotThere,
  saysToTake,
  sentencesOf,
  stopsOne,
  stopsSome,
  withoutAmounts,
  withoutLater,
} from "./paperSure";
import {
  isBareTime,
  isWholeMoment,
  clockTimes,
  momentsAndRest,
  momentText,
  paperMoment,
  paperMoments,
  piecesOf,
} from "./paperMoment";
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
const STRENGTH = new RegExp(`\\d[\\d.,/]*(?:-\\d[\\d.,/]*)?\\s?${UNIT}(?![\\p{L}])`, "iu");
const strengthIn = (text: string) => STRENGTH.exec(text)?.[0]?.replace(/\s+/g, " ").trim();
const tight = (text: string | undefined) => scanTokens(text ?? "").join("");

/** The words as printed: without the mark a line of boxes left unticked carries. */
const printed = (text: ScanText): ScanText =>
  text.lines.some((line) => line.text === NO_CHOICE)
    ? { ...text, lines: text.lines.filter((line) => line.text !== NO_CHOICE) }
    : text;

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
  /^\s*(?:(\d+)[.)]\s*)?(START|BEGIN|NEW|ADD|INCREASE|DECREASE|REDUCE|CHANGE|DISCONTINUED?|D\/C|STOP(?:PED)?|HOLD|HELD|PAUSE|CONTINUE|RESUME|INICIAR|INICIE|SUSPENDER|SUSPENDA|CONTINUAR|CAMBIAR|AUMENTAR|DISMINUIR)(?: TAKING| taking)?\b[:\s-]+(?=\p{L})/u;
/** The same in small letters, where the line prints a dose too ("Hold lisinopril 10 mg"). */
const LED_SMALL = new RegExp(LED.source, "iu");
const ledOf = (text: string, whole: string) =>
  LED.exec(text) ?? (STRENGTH.test(whole) ? LED_SMALL.exec(text) : null);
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
  DISCONTINUED: "stop",
  STOPPED: "stop",
  HELD: "stop",
  PAUSE: "stop",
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
    /^(?:stop(?:ped)?(?: taking)?|discontinued?|on hold|hold|held|paused?|withh[eo]ld|cancel(?:l?ed)?|removed?|no longer (?:take|taking|needed)|do not (?:take|resume|restart|continue)|not continued|suspendid[oa]|suspender|descontinuad[oa]|en pausa|no tomar|dejar(?: de tomar)?|d c)$/,
  ],
  ["new", /^(?:new|start(?:ed)?|begin|added|nuev[oa]|iniciar|inicie|empezar|comenzar|agregad[oa])$/],
  [
    "change",
    /^(?:changed?|dose changed?|new dose|increased?|decreased?|adjusted|cambiad[oa]|cambiar|cambio|modificad[oa]|dosis nueva|ajustad[oa])$/,
  ],
  [
    "continue",
    /^(?:continued?|unchanged|no change|same|keep(?: taking)?|resume|restart|continuar|reanudar|reanude|seguir|continue|continue tomando|sin cambios?|igual|siga tomando)$/,
  ],
];
/** A status cell's word, without an old dose printed after it ("CHANGED - was 20 mg"). */
export const statusOf = (text: string): PaperSaid | null => {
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
  // "… 10 mg tablet - HOLD. Do not take until your visit": what follows says why, not how to take it.
  const mid = /\s[:–—-]\s*(\p{Lu}[\p{Lu} ]{3,})[.,;:]\s/u.exec(text);
  if (mid && statusOf(mid[1]!) === "stop") return { at: mid.index, said: "stop" };
  const word = /\s*[:–—-]\s*(\p{Lu}[\p{Lu} ]{3,})\s*$/u.exec(text);
  const said = word ? statusOf(word[1]!) : null;
  return word && said ? { at: word.index, said } : null;
}

/** The verbs of stopping or holding, in the forms that say it is done or to do; then those that only speak of it. */
const STOPS = String.raw`stop(?:ped|ping)?|hold|held|withh[eo]ld|quit|discontinu\p{L}*|descontin[uú]\p{L}*|paus(?:e|ed|ing)|suspend\p{L}*|interrump\p{L}*|(?:dej[ea]r?|parar?|pare) de (?:tomar|usar)`;
const TO_STOP = String.raw`${STOPS}|stops|holds|holding|withhold(?:s|ing)|pauses|pausa\p{L}*|quits|quitting`;
/** Words of stopping or holding, wherever they stand in a row's lines. */
const STOP_WORDS = new RegExp(
  String.raw`\b(?:${STOPS}|no longer|do not (?:take|resume|restart|continue)|don t take|ya no|no tom[ea]r?)\b`,
  "u",
);
const OR_ELSE = "(?:miss (?:(?:a|any) )?doses?|start|change|skip|reduce|lower|stop|hold|cambi[ea]r?|empezar)";
const NO_HABIT = "(?!\\p{L})(?!\\s+(?:smoking|vaping|drinking|de (?:fumar|beber)))";
/** An order not to stop: "Do not stop taking lisinopril", "never stop warfarin", "no deje de tomar". */
const NOT_STOPPED = new RegExp(
  // "If you have not stopped it, do so now" is none.
  `(?<!(?<!\\p{L})(?:if|si)\\s+(?:\\p{L}+\\s+){0,2})(?<!\\p{L})(?:(?:do|does|did|should|must|can|could|was|were|is|are|has|have)(?:\\s+not|n['’]?t)|cannot|never|not|no|nunca|jam[aá]s)\\s+` +
    `(?:(?:be|been|to|ever|just|\\p{L}+ly|on|debe)\\s+){0,2}(?:${OR_ELSE}\\s+(?:or|o|ni)\\s+)?(?:${TO_STOP})${NO_HABIT}(?:\\s+(?:or|o|ni)\\s+${OR_ELSE}(?!\\p{L}))?`,
  "giu",
);
/** A stop only spoken of: "ask your doctor before you stop warfarin", "instead of stopping it". */
const BEFORE_A_STOP = new RegExp(
  String.raw`(?<!\p{L})(?:before|without|instead of|rather than|about|antes de(?: que)?|sin|en (?:lugar|vez) de)\s+(?:(?:you|he|she|they)\s+)?(?:\p{L}+ly\s+)?` +
    `(?:${OR_ELSE.replace("(?:", "(?:changing|starting|skipping|")}\\s+(?:or|o)\\s+)?` +
    // One already made is none: "instead of discontinued lisinopril".
    `(?!(?:held|\\p{L}+(?:ed|[ai]d[oa]s?))(?!\\p{L}))(?:${TO_STOP})${NO_HABIT}(?:\\s+(?:or|o)\\s+(?:changing|starting|skipping|${OR_ELSE})(?!\\p{L}))?`,
  "giu",
);
/** An order to start, but later or in one way: "do not start losartan until Monday", "… 50 mg daily without food"; not "… without talking to us". */
const STARTS_LATER =
  /(?<!\p{L})(?:do\s+not|don['’]?t|no)\s+(?:start|begin|empiece|comience|inicie)(?=\s+(?!(?:taking\s+)?(?:it|them)(?!\p{L}))(?:(?!(?<!\p{L})again(?!\p{L}))[^.;,])*(?<!\p{L})(?:until|till|before|hasta|antes)(?!\p{L})|(?=[^.;,]*\d[^.;,]*(?<!\p{L})(?:without|sin)\s+(?:(?:any|an?|some|your|the|first|full|large|glass|of|enough|plenty|una?|vaso|de|algo|su|la|el)\s+)*(?:food|eating|meals?|breakfast|lunch|dinner|supper|snack|water|milk|juice|comida|comer|alimentos?|agua|leche|desayun\p{L}*|cena\p{L}*)(?!\p{L})))/giu;
/**
 * A text with each order not to stop as the word to go on, each stop only spoken of left out, and a start of later as
 * a start. As long as it was, so that a place in one is the same place in the other.
 */
const withoutNoStops = (text: string) =>
  text
    .replace(NOT_STOPPED, (words) => "continue".padEnd(words.length).slice(0, words.length))
    .replace(BEFORE_A_STOP, (words) => " ".repeat(words.length))
    .replace(STARTS_LATER, (words) => "start".padStart(words.length));
export const saysStop = (text: string) =>
  STOP_WORDS.test(foldHead(withoutNoStops(text).replace(STOPS_A_HABIT, " ")));
const CHANGE_WORDS =
  /\b(?:increas\w*|decreas\w*|lower\w*|rais\w*|reduc\w*|went (?:up|down)|chang\w*|new dose|aument\w*|baj[ea]\w*|sub[ae]\w*|cambi\w*|dosis nueva)\b/;
const NEW_WORDS = /\b(?:start\w*|begin\w*|new|add\w*|empiece|empezar|comience|comenzar|inici\w*|nuev[oa])\b/;
const CONTINUE_WORDS = /\b(?:continu\w*|keep taking|siga|seguir|sin cambios?)\b/;

/** Words of holding a medicine, or of not taking it for now; and those of stopping it, which stand over them. */
const HOLD_WORDS =
  /\b(?:hold(?:ing)?|held|withh[eo]ld|paus(?:e|ed|ing)|(?:en )?pausa|until|till|for now|hasta|por ahora)\b/;
const ENDED =
  /\b(?:stop(?:ped|ping)?|discontinu\w*|d c|quit|no longer|ya no|dej[ea]r? de tomar|descontinu\w*)\b/;
/** Directions that are none, but that it is on hold: "on hold until you see Dr. Fenn". */
const HOLD_ONLY = /^(?:(?:on|put on) hold|hold|held|paused|en pausa)\b/iu;
/**
 * A row of a medicine only held, by its own words, its heading's or its status's (`said`): read as one to stop up to
 * here, for it isn't taken now, but the medicine isn't over. It is for a look, and changes nothing the group has.
 */
const heldOnly = (row: ScanRow<PaperField>, said: string): ScanRow<PaperField> => {
  const words = foldHead(withoutNoStops(`${said} ${row.source}`));
  const { values } = row.reading;
  const bare = HOLD_ONLY.test(values.directions ?? "");
  if (ENDED.test(words) || !(bare || (values.said === "stop" && HOLD_WORDS.test(words)))) return row;
  return { ...withValues(row, { said: "hold" }), doubt: "unsure" };
};

/** Words of stopping or changing that are of no medicine: "the day you stop smoking", "no change from us". */
const STOPS_A_HABIT =
  /\b(?:stop|quit)(?:s|ped|ping|ting)?\s+(?:smoking|vaping|drinking)\b|\bquit (?:date|day)\b|\bdej(?:e|ar|a) de (?:fumar|beber)\b/giu;
const NO_CHANGE = /\b(?:no|not|without|sin)\s+(?:\p{L}+\s+)?(?:chang|cambi)\p{L}*/giu;
/** A dose that is another now: "amlodipine: now 10 mg once a day". */
const NOW_TAKES = new RegExp(
  `\\b(?:now|ahora)\\s+(?:take\\s+|tome\\s+)?\\d[\\d.,/]*\\s?${UNIT}(?![\\p{L}])`,
  "iu",
);
/** Why, or since when: what it tells of another medicine ("… now that the water pill is stopped"). */
const WHY = /(?<!\p{L})(?:now that|because|ahora que|porque|ya que)(?!\p{L})[^,;.]*/giu;

/** An order not to start, up to the name: "do not start taking", "no empiece". */
const NO_START = String.raw`(?:\b(?:(?:do|does|did|should|must|was|were|is|are) not|(?:do|does|did|should|was|were|is|are)n t|never) (?:(?:yet|be|been|\w+ly) )?(?:start|begin|began|begun)\w*|\b(?:no|nunca) (?:(?:empiec|comienc|inici)\w+|empezar|comenzar))(?: (?:taking|on|a|any|the|your|both|new|tomar|su|la|el))*`;
const NOT_TO_START = new RegExp(`${NO_START}(?!\\w)`, "g");
const REFUSED_START = new RegExp(`${NO_START}$`);
/** … once more, which is to stay off it: "do not start lisinopril again". */
const NOT_ONCE_MORE = new RegExp(`${NO_START}(?: \\w+){0,2} (?:again|de nuevo|otra vez)\\b`);
/** What a sentence says to do, by its own words: a stop before anything else it may also say. */
function saidBy(text: string): PaperSaid | undefined {
  const own = withoutNoStops(text).replace(STOPS_A_HABIT, " ").replace(WHY, " ");
  const whole = foldHead(own.replace(NO_CHANGE, " "));
  if (STOP_WORDS.test(whole) || NOT_ONCE_MORE.test(whole)) return "stop";
  const folded = whole.replace(NOT_TO_START, " ");
  if (FROM_TO.test(text) || NOW_TAKES.test(text) || CHANGE_WORDS.test(folded)) return "change";
  if (own.search(NO_CHANGE) >= 0) return "continue";
  if (NEW_WORDS.test(folded)) return "new";
  if (CONTINUE_WORDS.test(folded)) return "continue";
  return undefined;
}

/** `open`: the paper prints choices beside it, and not one of them ticked: what it says to do is anyone's guess. */
/** … `words`: those that said it, which are no part of the row's own. */
type Beside = { key: string; said?: PaperSaid; words?: string; was?: string; open?: true };
type Page = { lines: ScanLine[]; beside: Beside[] };

/** A part's rows as they stand, each with its cells' places; lines with no places are a row each. */
function rowsOf(text: ScanText): { cells: ScanLine[]; places: (PagePlace | null)[] }[] {
  const lines = text.lines.filter((line) => line.text.trim());
  if (lines.length && lines.every((line) => line.box))
    return pageRows({ lines }).map((row) => ({ cells: row.cells, places: row.places }));
  return lines.map((line) => ({ cells: [line], places: [null] }));
}

/**
 * The column whose cells say what to do under a heading that doesn't ("After surgery": NEW, RESUME, HOLD), with
 * the row that heads it. Only right under a table's own head, and where at least two cells and most of them do.
 */
function statusByCells(rows: ReturnType<typeof rowsOf>): { row: (typeof rows)[number]; at: number } | null {
  for (const [i, row] of rows.entries()) {
    if (row.cells.length < 2 || !row.places.every(Boolean)) continue;
    if (!MEDICINE_HEAD.test(foldHead(row.cells[0]!.text))) continue;
    for (let at = row.cells.length - 1; at > 0; at--) {
      const head = row.places[at]!;
      const cells = rows.slice(i + 1).flatMap((other) =>
        other.cells.filter((_, j) => {
          const place = other.places[j];
          return !!place && Math.abs(place.left - head.left) <= 12;
        }),
      );
      const saying = cells.filter((cell) => statusOf(cell.text)).length;
      if (saying >= 2 && saying * 10 >= cells.length * 7) return { row, at };
    }
  }
  return null;
}
/** A column of how to take the medicine, in words. */
const HOW_HEAD = /^(?:how to|directions?|instructions?|sig|how (?:much|you)|indicacion(?:es)?|como)\b/;
/** Whether a column headed by a time of day holds numbers: how many to take, and no mere mark. */
function countsUnder(rows: ReturnType<typeof rowsOf>, head: ReturnType<typeof rowsOf>[number]): boolean {
  const columns = head.places.filter((place, i) => place && TICK_HEAD.test(foldHead(head.cells[i]!.text)));
  return rows
    .slice(rows.indexOf(head) + 1)
    .some(({ cells, places }) =>
      cells.some(
        (cell, i) =>
          /^[\d½¼¾./ ]+$/.test(cell.text.trim()) &&
          columns.some((column) => !!places[i] && Math.abs(places[i].left - column!.left) <= 12),
      ),
    );
}
const MEDICINE_HEAD =
  /^(?:medications?|medicines?|meds?|drugs?|medicamentos?|medicinas?|farmacos?)(?: name)?$/;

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
  const rows = rowsOf(tablesInOrder(part.text));
  // Where lines open with what to do, a line that doesn't goes on from the one over it.
  const wholeOf = (cells: readonly ScanLine[]) => cells.map((cell) => cell.text.trim()).join(" ");
  const led = rows.some(({ cells }) => ledOf(cells[0]?.text ?? "", wholeOf(cells)));
  const under = (place: PagePlace | null, column: PagePlace) =>
    !!place &&
    (Math.abs(place.left - column.left) <= 12 || (place.left < column.right && place.right > column.left));
  const byCells = statusByCells(rows);
  for (const row of rows) {
    const known = row.cells.findIndex((cell) => STATUS_HEAD.test(foldHead(cell.text)));
    const at = known < 0 && byCells?.row === row ? byCells.at : known;
    const ticks = row.cells.filter((cell) => TICK_HEAD.test(foldHead(cell.text))).length >= 2;
    // How many to take at each time of day is how it is taken, where no other column says it.
    const how = row.cells.some((cell) => HOW_HEAD.test(foldHead(cell.text)));
    const counted = ticks && !how && countsUnder(rows, row);
    const ticked = ticks && !counted;
    if (!headed && row.cells.length > 1 && ((at >= 0 && row.places[at]) || ticked)) {
      headed = true;
      status = at >= 0 ? row.places[at]! : null;
      row.cells.forEach((cell, i) => {
        const folded = foldHead(cell.text);
        if ((WHEN_HEAD.test(folded) || (!counted && TICK_HEAD.test(folded))) && row.places[i])
          when.push(row.places[i]);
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
    if (shown.every(({ cell }) => cell.text === NO_CHOICE)) {
      const over = entries.at(-1)?.beside;
      if (over) over.open = true;
      continue;
    }
    const choices = choicesOf(shown.map(({ cell }) => cell));
    const picked = choices?.ticked ? (statusOf(choices.ticked) ?? undefined) : undefined;
    if (choices && !choices.cells.length) {
      // The boxes stand on a line of their own, under their medicine.
      const over = entries.at(-1)?.beside;
      if (over && picked) [over.said, over.words] = [picked, choices.ticked ?? undefined];
      else if (over) over.open = true;
      continue;
    }
    const cells = choices?.cells ?? shown.map(({ cell }) => cell);
    const places = choices ? cells.map(() => null) : shown.map(({ place }) => place);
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
    const none = !choices && cells.findIndex((one) => one.text === NO_CHOICE);
    const open = choices ? !picked : none !== false && none >= 0;
    const cell = cells.findIndex(
      (one, i) =>
        !!status &&
        !choices &&
        (under(places[i]!, status) || (i > 0 && i === cells.length - 1)) &&
        statusOf(one.text),
    );
    const opens = cell < 0 && !choices ? ledOf(cells[0]!.text, whole) : null;
    const ends = cell < 0 && !opens && !choices ? tailOf(cells[0]!.text) : null;
    // Beside other cells only brackets say it ("Amlodipine 10 mg tablet (CHANGED - was 5 mg)").
    const tail = cells.length === 1 || cells[0]!.text.trim().endsWith(")") ? ends : null;
    const said =
      cell >= 0
        ? statusOf(cells[cell]!.text)!
        : opens
          ? LED_SAID[opens[2]!.toUpperCase()]
          : (picked ?? tail?.said);
    const words =
      cell >= 0
        ? cells[cell]!.text
        : opens
          ? opens[2]!
          : picked
            ? (choices?.ticked ?? "")
            : tail
              ? cells[0]!.text.slice(tail.at)
              : "";
    const kept = (
      tail ? [{ ...cells[0]!, text: cells[0]!.text.slice(0, tail.at) }, ...cells.slice(1)] : cells
    )
      .filter((one, i) => i !== cell && one.text !== NO_CHOICE)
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
    const goesOn = !!status || (led && !opensOne(whole));
    if (goesOn && cell < 0 && !opens && !tail && !choices && !open && last) {
      last.lines.push(...lines);
      if (was) last.beside.was ??= was;
    } else {
      entries.push({
        lines,
        beside: {
          key: lines[0]?.text.trim() ?? "",
          ...(said && { said, words }),
          ...(was && { was }),
          ...(open && { open }),
        },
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

/** A line that opens with a name and prints its dose: a medicine of its own, whatever stands over it. */
function opensOne(line: string): boolean {
  const text = line.replace(/^\s*(?:\d+[.)]|[•*-])\s*/u, "");
  const dose = STRENGTH.exec(text);
  const words = dose ? text.slice(0, dose.index).trim() : "";
  return (
    /^\p{L}{4}/u.test(words) &&
    words.split(/\s+/).length <= 4 &&
    !GOES_ON.test(foldHead(words)) &&
    !HOW_SENTENCE.test(words) &&
    !/^(?:from|dose|total|new|increase|decrease|was|desde|hasta)\b/i.test(words)
  );
}

/** `advice`: a sentence that says not to take something, which nobody may be taking: no row of its own. */
/** … `words`: what said its state outside its own lines. */
type Found = { row: ScanRow<PaperField>; part: PaperPart; key: string | null; advice?: true; words?: string };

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

/** A row whose paper leaves open what to do with it is for a look, however well its words were read. */
const undecided = (row: ScanRow<PaperField>, open: boolean): ScanRow<PaperField> => {
  if (!open || row.doubt === "stopped" || row.doubt === "missed") return row;
  const { byField: _, ...plain } = row;
  return { ...plain, doubt: "unsure" };
};

/** A part with a list in it, read by the list's reader. */
function listed(part: PaperPart, lists: PaperLists): Found[] {
  const target = medicationListTarget(lists);
  return pagesOf(part).flatMap(({ lines, beside }) => {
    const left = [...beside];
    const own = lines.map((line) => ofItsOwn(line, lists));
    const read = (lines: readonly ScanLine[]) =>
      target.readRows({ ...printed(part.text), lines: [...lines] });
    // Two names no list has, a line each, run into one row: a line that is a name and its dose is a row of its own.
    const rows = read(own).flatMap((row) => {
      const of = own.filter((line) => row.source.split("\n").includes(line.text.trim()));
      const second = of.findIndex(
        ({ text }, i) => i > 0 && opensOne(text) && of.slice(0, i).some((over) => STRENGTH.test(over.text)),
      );
      if (second < 0 || row.reading.values.name) return [row];
      const apart = [...read(of.slice(0, second)), ...read(of.slice(second))];
      return apart.length === 2
        ? apart.map((one) => (row.doubt && !one.doubt ? { ...one, doubt: row.doubt } : one))
        : [row];
    });
    return rows.map((row): Found => {
      // A row's own lines, from its first on: what stood beside any of them is said of it.
      const at = left.findIndex(({ key }) => key && row.source.includes(key));
      let count = at < 0 ? 0 : 1;
      while (count && left[at + count]?.key && row.source.includes(left[at + count]!.key)) count++;
      const mine = at >= 0 ? left.splice(at, count) : [];
      const open = mine.some((one) => one.open);
      const own = mine.length
        ? { said: mine.find((one) => one.said)?.said, was: mine.find((one) => one.was)?.was }
        : undefined;
      const fromTo = FROM_TO.exec(row.source);
      const said =
        own?.said ??
        part.said ??
        (row.doubt === "stopped" ? "stop" : fromTo || own?.was ? ("change" as const) : undefined);
      // A name no list has as printed ("potassium chloride ER (Klor-Con)") may hold one it has: still in doubt.
      const { nameRead, name: listedName } = row.reading.values;
      // One part of a combination is another medicine.
      const held =
        !listedName && nameRead && row.doubt && !/[/+]|\s(?:and|y|con|with)\s/iu.test(nameRead)
          ? mentionsIn(nameRead, lists)[0]?.name
          : undefined;
      const read = withValues(row, {
        ...(held && { name: held }),
        part: "home",
        said,
        was: own?.was ?? fromTo?.[1],
      });
      const name = read.reading.values.name;
      return {
        row: undecided(
          judged(said === "stop" || row.doubt !== "stopped" ? read : { ...read, doubt: "stopped" }),
          open || !!part.loose,
        ),
        part,
        key: name ? medicineKey(name, lists.genericOf) : null,
        words: mine.find((one) => one.said)?.words,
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
  const sentences = printed(part.text)
    .lines.map((line) => line.text.trim())
    .join(" ")
    .split(/(?<=[.!?;])\s+/);
  return sentences.flatMap((printed): Found[] => {
    const source = withoutNoStops(withoutWhy(printed, lists));
    const words = source
      .replace(WHY, " ")
      .split(/\s+/)
      .map((word) => word.replace(/^[^\p{L}]+|[^\p{L}\p{N}]+$/gu, ""));
    const names = new Set<string>();
    words.forEach((_, i) => {
      // Two words before one: "potassium chloride" is no "potassium".
      const name = [2, 1]
        .map((count) => words.slice(i, i + count).join(" "))
        .flatMap((said) => (said.length >= 4 ? (lists.matchName(said) ?? []) : []))[0];
      if (name) names.add(name);
    });
    const mention = mentionsIn(source, lists)[0];
    const to = mention?.to ?? source.length;
    if (names.size < 2 && isNobodys(source, to, true)) return [];
    // A sentence that names two medicines is shared out between them.
    if (names.size > 1)
      return inSentences(
        [{ ...part, text: { ...part.text, lines: [{ ...part.text.lines[0]!, text: printed }] } }],
        lists,
        true,
      );
    if (!names.size) return [];
    const [name] = [...names];
    const order = saidOf(source, to);
    // An order not to take what somebody reacts to, or not to start it, is only of a medicine the paper lists.
    const advice =
      isNobodys(source, to) ||
      (order !== "stop" && REFUSED_START.test(foldHead(source.slice(0, mention?.from ?? 0))));
    // "Do not take lisinopril if you get hives" stops nothing yet.
    const said = order === "stop" && stopMayCome(source, mention?.from ?? 0) ? undefined : order;
    const fromTo = FROM_TO.exec(source);
    const strength = fromTo?.[2] ?? strengthIn(source);
    return [
      {
        ...(advice && { advice }),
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
          source: printed,
          doubt: said === "stop" ? "stopped" : "unsure",
        },
        part,
        key: medicineKey(name!, lists.genericOf),
      },
    ];
  });
}

/**
 * Whether two rows of one name are two medicines: two salts or releases of it that each say which they are, or
 * one of them stopped and another form started ("STOP metoprolol tartrate", "START metoprolol succinate ER").
 */
function twoForms(a: Found, b: Found, lists: PaperLists): boolean {
  const formOf = ({ row }: Found) => {
    const { name, nameRead } = row.reading.values;
    return medicineForm(`${name ?? ""} ${nameRead ?? ""}`, lists.genericOf);
  };
  const [one, other] = [formOf(a), formOf(b)];
  if (one === other) return false;
  const said = [a, b].map(({ row }) => row.reading.values.said);
  if (said.filter((word) => word === "stop").length !== 1) return false;
  return (!!one && !!other) || said.every(Boolean);
}

/** Words of directions that say nothing of how much or how often. */
const WAY_FILLER =
  /\b(?:take|use|by|mouth|oral|orally|po|the|a|an|of|at|your|with|water|tome|tomar|por|via|boca|la|el|una?|each|every|cada|al|tablets?|tabs?|capsules?|caps?|tabletas?|pastillas?|comprimidos?)\b/g;
const wayWords = (text: string) =>
  foldHead(text)
    .replace(/\bonce (?:a day|daily)\b|\bevery day\b|\ba day\b/g, " daily ")
    .replace(WAY_FILLER, " ")
    .split(" ")
    .filter(Boolean);
/** Whether one of two directions says all that the other does, so that they are one way to take a medicine. */
function sameWay(one: string, other: string): boolean {
  const [a, b] = [wayWords(one), wayWords(other)];
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  return (
    short.every((word) => long.includes(word)) &&
    !(long.some((word) => HOW_MANY.has(word)) && !short.some((word) => HOW_MANY.has(word)))
  );
}
const HOW_MANY = new Set("twice three four half bid tid qid dos tres cuatro veces media".split(" "));

/** One medicine said in two parts, as one row: the change's word, the fuller directions. */
function joined(a: Found, b: Found): Found {
  const old = [a, b].find(({ row }) => row.reading.values.said === "stop");
  const begun = [a, b].find(({ row }) => row.reading.values.said === "new");
  const [from, to] = [old?.row.reading.values.strength, begun?.row.reading.values.strength];
  // "STOP lisinopril 10 mg", "START lisinopril 20 mg": one medicine at another dose.
  if (old && begun && from && to && tight(from) !== tight(to)) {
    const row = withValues(begun.row, { said: "change", was: from });
    const { byField: _, ...plain } = { ...row, source: `${old.row.source}\n${begun.row.source}` };
    return {
      ...begun,
      row: { ...plain, doubt: "unsure", reading: { ...plain.reading, unsure: ["strength"] } },
    };
  }
  // What a list says from now on stands over what one says of today, whichever is the longer.
  if (a.part.kind === "homeMedicines" && b.part.kind === "homeMedicines") {
    const [one, other] = [saysHome(a.part.heading), saysHome(b.part.heading)];
    if (one !== other) {
      const [stands, past] = one > other ? [a, b] : [b, a];
      const [now, was] = [stands.row.reading.values, past.row.reading.values];
      if (now.said || !was.strength || !now.strength || tight(was.strength) === tight(now.strength))
        return stands;
      const { byField: _, ...plain } = withValues(stands.row, { said: "change", was: was.strength });
      return { ...stands, row: { ...plain, doubt: stands.row.doubt ?? "unsure" } };
    }
  }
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
  // Two ways to take it: the paper's own two parts disagree, and the change's word is the newer.
  const ways = !!mine.directions && !!theirs.directions && !sameWay(mine.directions, theirs.directions);
  const row = withValues(list.row, {
    said,
    directions: (ways && changes?.directions) || directions,
    strength: mine.strength ?? theirs.strength,
    form: mine.form ?? theirs.form,
    was: mine.was ?? theirs.was,
  });
  const both = { ...row, source: `${list.row.source}\n${other.row.source}` };
  // A stop that only may come is no word of the row's, and its line is what raises the doubt.
  const doubted = other.part.kind === "medicineChanges" && !theirs.said && saysStop(other.row.source);
  const { byField: _, ...plain } = both;
  return {
    ...list,
    row: judged(
      differ
        ? { ...plain, doubt: "unsure", reading: { ...plain.reading, unsure: ["strength"] } }
        : ways
          ? { ...plain, doubt: "unsure", reading: { ...plain.reading, unsure: ["directions"] } }
          : said === (mine.said as PaperSaid | undefined) && !doubted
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
export function homeMedicines(all: readonly PaperPart[], lists: PaperLists): ScanRow<PaperField>[] {
  const parts = givenByTimes(all);
  const found: Found[] = [];
  const advised: Found[] = [];
  for (const part of parts) {
    if (part.kind !== "homeMedicines" && part.kind !== "medicineChanges") continue;
    const rows =
      part.kind === "medicineChanges" && !part.said && !holdsTable(part)
        ? told(part, lists)
        : listed(part, lists);
    if (part.said) {
      // "ibuprofen, naproxen" is two medicines, which a list's reader takes for one name.
      const single = rows.filter(
        ({ row }) => row.reading.values.strength || !namesSeveral(row.source, lists),
      );
      rows.splice(0, rows.length, ...single, ...namedOnly(part, single, lists));
    }
    for (const one of rows) {
      if (one.advice) {
        advised.push(one);
        continue;
      }
      const at = one.key
        ? found.findIndex(
            (other) => other.key === one.key && other.part !== one.part && !twoForms(other, one, lists),
          )
        : -1;
      if (at < 0 || one.row.doubt === "missed" || found[at]!.row.doubt === "missed") found.push(one);
      else {
        const over = found[at]!;
        // The words of each that says to stop it: a list's "hold" beside a change's "stopped" is a stop.
        const words = [over, one]
          .flatMap(({ row, words = "", part: { heading } }) =>
            row.reading.values.said === "stop" ? [`${heading} ${words}`] : [],
          )
          .join(" ");
        found[at] = { ...joined(over, one), words };
      }
    }
  }
  const { elsewhere, never } = wordsOf(parts);
  for (const one of [...advised, ...inSentences(elsewhere(found), lists)]) {
    const at = found.findIndex(
      (other) => other.key === one.key && other.row.doubt !== "missed" && !twoForms(other, one, lists),
    );
    // A line the list's reader only offers as a medicine is this one, where the sentence says it whole.
    const offered = found.findIndex((other) => other.key === one.key && other.row.doubt === "missed");
    if (at < 0) {
      if (one.advice) continue;
      if (offered < 0) found.push(one);
      else found[offered] = one;
    } else found[at] = alsoTold(found[at]!, one);
  }
  // Whatever the list's reader finds in the paper's own words that no part gave is offered too, for a look.
  const offer = (all: readonly Found[]) => {
    for (const one of all) {
      const has = one.key
        ? found.some(
            (other) => other.key === one.key && other.row.doubt !== "missed" && !twoForms(other, one, lists),
          )
        : found.some(({ row }) => sameLine(row.source, one.row.source));
      if (!has && !never(one, lists)) found.push(one);
    }
  };
  offer(leftOver(parts, lists));
  // A medicine printed with its dose that still has no row: its table may be one that the parts cut or that no
  // rule here knows, so the paper is read whole, as the list's reader alone would read it.
  const whole = parts.filter((part) => READ_WHOLE.has(part.kind) && !isAbout(part.heading));
  const missing = whole.some((part) =>
    rowsOf(printed(part.text)).some(({ cells }) => {
      const text = cells.map((cell) => cell.text.trim()).join(" ");
      if (!STRENGTH.test(text) || (!opensOne(text) && HISTORY.test(foldHead(text)))) return false;
      const named = mentionsIn(text, lists);
      if (!named.length)
        return (
          opensOne(text) &&
          SOLID.test(STRENGTH.exec(text)![0]) &&
          !found.some(({ row }) => row.source.includes(text))
        );
      return named.some(({ key }) => !found.some((one) => one.key === key));
    }),
  );
  if (missing)
    offer(
      leftOver(
        [
          {
            kind: "homeMedicines",
            heading: "",
            text: { lines: whole.flatMap(({ text }) => text.lines), barcodes: [] },
          },
        ],
        lists,
      ),
    );
  // A medicine the paper also stops, in this form or another, is for a look.
  const keyOf = ({ row, key }: Found) => {
    const { nameRead } = row.reading.values;
    return key ?? (nameRead ? medicineKey(nameRead, lists.genericOf) : null);
  };
  const stopped = new Set(
    found.flatMap((one) => (one.row.reading.values.said === "stop" ? [keyOf(one)] : [])),
  );
  const doubted = doubtedHome(all, found, lists);
  return found
    .map((one) => undecided(one.row, (!!keyOf(one) && stopped.has(keyOf(one))) || doubted(one)))
    .map((row, at) => heldOnly(row, `${found[at]!.part.heading} ${found[at]!.words ?? ""}`))
    .filter((row) => !isColumnWord(row));
}

/**
 * Whether a table's line of a row with no way to take it holds a number that is in none of its values: a count
 * under no column ("carvedilol 6.25 mg   1   1"), so how to take it is there and wasn't read.
 */
const leavesNumbers = (row: ScanRow<PaperField>, tables: readonly string[]) => {
  const { nameRead, name, strength, was, directions } = row.reading.values;
  if (directions) return false;
  const own = flat(row.source.split("\n")[0]!).split(" ").slice(0, 2).join(" ");
  const known: readonly string[] = [nameRead, name, strength, was].join(" ").match(/\d[\d.,]*/g) ?? [];
  return tables.some(
    (line) =>
      line.startsWith(own) && (line.match(/\d[\d.,]*/g) ?? []).some((number) => !known.includes(number)),
  );
};

/** A list that stands in another's place. */
const NEWER = /\b(?:new|updated|final|latest|revised|corrected|nueva|actualizada|definitiva)\b/;
/** A heading over a list of another day, another place or another person, whatever its rows' own words say. */
const namesAnother = (heading: string) =>
  // "As of" a day is how a list of now is dated.
  /['’]s\b|\d/.test(heading.replace(/\b(?:Today|Patient)['’]s\b|\bas of .*$/gi, "")) ||
  /\b(?:proposed|waiting|pending|draft|last|previous|prior|old|icu|while|during|propuest[oa]|pendiente|anterior|ultima)\b/.test(
    foldHead(heading),
  );
/** A day as "12/20", and no part of a tablet ("1/2"). */
const SOME_DAY = /\b(?!(?:1\/[234]|2\/3|3\/4)\b)\d{1,2}\/\d{1,2}\b/;
/**
 * The last word on a row for home, whichever rule made it: whether the paper leaves it open. It is sure only
 * under a heading that plainly says to take what stands there (or where its own row says to), where no list
 * says better what is to be taken from now on, and where nothing else on the paper may turn it round.
 */
function doubtedHome(all: readonly PaperPart[], found: readonly Found[], lists: PaperLists) {
  const sources = found.filter(({ row }) => row.doubt !== "missed").map(({ row }) => row.source);
  const notes = all
    .filter((part) => part.kind !== "given")
    .flatMap((part) => {
      const rows = rowsOf(printed(part.text)).map(({ cells }) => cells.map(({ text }) => text.trim()));
      const alone = sentencesOf(rows.flatMap((cells) => (cells.length === 1 ? cells : [])));
      const tables = rows.flatMap((cells) => (cells.length > 1 ? [cells.join(" ")] : []));
      return [...alone, ...tables].map((text) => ({
        text,
        names: new Set(mentionsIn(text, lists).map(({ key }) => key)),
      }));
    });
  const headings = all.map(({ heading }) => heading).filter(Boolean);
  const tables = all
    .filter((part) => part.kind !== "given")
    .flatMap((part) => rowsOf(part.text).filter(({ cells }) => cells.length > 1))
    .map(({ cells }) => flat(cells.map(({ text }) => text).join(" ")));
  // "Do not take these until we call you": which ones it means, nobody can tell.
  const stopsAny = notes.some(
    ({ text, names }) =>
      !names.size &&
      stopsSome(text) &&
      !(stopsOne(text) && found.some(({ row }) => row.doubt === "stopped")) &&
      !sources.some((source) => within(text, source) || holdsRow(text, source)),
  );
  const fromNow = found.some(
    ({ part, row }) =>
      part.kind === "homeMedicines" && row.doubt !== "missed" && saysHome(part.heading) === 2,
  );
  // A newer list, or the one of what to go on with: what it leaves out the paper may not mean to be taken.
  const newer = all.filter(
    ({ kind, heading, said }) =>
      (kind !== "given" && NEWER.test(foldHead(heading)) && /\b(?:list|lista)\b/.test(foldHead(heading))) ||
      (kind === "homeMedicines" && NEWER.test(foldHead(heading))) ||
      (kind === "medicineChanges" && said === "continue"),
  );
  const kept = new Set(
    all
      .filter((part) => newer.includes(part) || (part.kind === "medicineChanges" && !!part.said))
      .flatMap((part) =>
        part.text.lines.flatMap(({ text }) => mentionsIn(text, lists).map((one) => one.key)),
      ),
  );
  return ({ row, part, key }: Found): boolean => {
    if (row.doubt) return false;
    if (newer.length && part.kind === "homeMedicines" && !newer.includes(part) && saysHome(part.heading) < 2)
      if (!key || !kept.has(key)) return true;
    const said = row.reading.values.said ?? "";
    const own = !part.said && ["new", "continue", "change"].includes(said) && !namesAnother(part.heading);
    const says = part.said && saysToTake(part.heading) ? 2 : saysHome(part.heading);
    if (part.loose) return true;
    // "Medicines that need to change": what stands there may be the dose to change.
    if (!own && mayYetChange(part.heading)) return true;
    if (!own && (!says || (says === 1 && fromNow && !part.said))) return true;
    if (stopsAny) return true;
    if (leavesNumbers(row, tables)) return true;
    // "At 2:00 PM and 8:00 PM" may be today's clock and no way to take it from now on.
    const { directions } = row.reading.values;
    // Nor is a day of the calendar: a column of the next dose, read as one of the hours to take it.
    const when = directions ? paperMoments(directions) : [];
    if (/\b(?:next|tomorrow|proxim[oa]|manana por)\b/.test(foldHead(directions ?? ""))) return true;
    if (when.some(({ day }) => day) || SOME_DAY.test(directions ?? "")) return true;
    if (when.some(({ time }) => time) && !EVERY.test(directions!)) return true;
    const told = said === "new" || said === "change";
    // A line that is this row's own said what it had to before the row was made.
    const mine = (text: string) => within(text, row.source) || holdsRow(text, row.source);
    return (
      notes.some(({ text, names }) => !!key && names.has(key) && !mine(text) && mayTurn(text, told)) ||
      headings.some(
        (heading) => mayTurn(heading) && mentionsIn(heading, lists).some((one) => one.key === key),
      )
    );
  };
}

const flat = (text: string) => text.replace(/\s+/g, " ").trim();
/** Whether words stand among a row's own. */
const within = (text: string, source: string) => flat(source).includes(flat(text));
/** Whether a table's line is the one a row was read from: the row's first words open it. */
const holdsRow = (text: string, source: string) => {
  const own = flat(source.split("\n")[0]!);
  return !!own && !/[.!?]\s/.test(text) && flat(text).startsWith(own.split(" ").slice(0, 3).join(" "));
};

/** The parts that may hold a medicine for home, whatever their headings made of them. */
const READ_WHOLE: ReadonlySet<PaperPart["kind"]> = new Set([
  "homeMedicines",
  "medicineChanges",
  "visit",
  "other",
  "followUp",
  "careTeam",
  "diagnoses",
]);

/** A strength only a medicine has: a number of milliliters or percent may be a drink, or a vital sign. */
const SOLID = /(?:mg|mcg|µg|g|units?|unidades|iu|ui|meq)(?:\/\S+)?$/i;

/** A line that says how to take its medicine, or to stop it. */
const TOLD_TO =
  /\b(?:daily|a day|every|twice|at bedtime|as needed|al d[ií]a|cada|veces)\b|^\W*(?:stop|hold|do not take|suspend\p{L}*|deje|no tome)\b/iu;
/**
 * What the list's reader finds in the whole paper that is in none of its rows, for home or given: offered for a
 * look, whichever part it stands in and whatever that part was taken for. Never from a leaflet, and from a line
 * of allergies only a medicine printed with its dose.
 */
export function restOf(
  parts: readonly PaperPart[],
  rows: readonly ScanRow<PaperField>[],
  lists: PaperLists,
): ScanRow<PaperField>[] {
  // A paper of nothing but orders (a nursing home's) still names what the person takes, for a look.
  if (!rows.length && parts.some((part) => part.orders)) {
    const lines = parts.filter(({ orders }) => orders).flatMap((part) => printed(part.text).lines);
    return medicationListTarget(lists)
      .readRows({ lines, barcodes: [] })
      .filter(({ reading: { values } }) => values.name && values.strength)
      .map(({ byField: _, ...row }) => ({ ...withValues(row, { part: "home" }), doubt: "unsure" }));
  }
  const keyOf = (name: string | undefined) => (name ? medicineKey(name, lists.genericOf) : null);
  const has = new Set(
    rows.flatMap(({ doubt, reading }) => (doubt === "missed" ? [] : [keyOf(reading.values.name)])),
  );
  const lines = parts
    .filter((part) => !part.orders)
    // Under a heading of information a line of its own with a dose and how to take it is the person's all the same.
    .flatMap((part) =>
      printed(part.text).lines.filter(
        ({ text }) => !isAbout(part.heading) || (STRENGTH.test(text) && !isProse(text) && TOLD_TO.test(text)),
      ),
    )
    .filter((line) => line.text.trim());
  // Only where a dose is printed on a line that no row holds: a second reading of the paper costs its time.
  if (
    !pageRows({ lines }).some(
      ({ text }) => STRENGTH.test(text) && !rows.some((row) => row.source.includes(text)),
    )
  )
    return [];
  return leftOver([{ kind: "homeMedicines", heading: "", text: { lines, barcodes: [] } }], lists).flatMap(
    ({ row, key }) => {
      // A name in the paper's advice is no medicine of the person's, and a dose there and then is none for home.
      if (
        !row.reading.values.strength ||
        THERE.test(row.source) ||
        paperMoments(row.source, {}).some(({ time }) => time) ||
        // A record's line of a dose refused or held, by a 24-hour clock ("1400 heparin 5,000 units Refused").
        (CLOCK.test(row.source) && notGiven(foldHead(row.source)))
      )
        return [];
      if (key ? has.has(key) : rows.some((other) => sameLine(other.source, row.source))) return [];
      has.add(key);
      return [row];
    },
  );
}

/**
 * A row whose directions were cut from words that say not to ("Do not take until your visit" as "take until your
 * visit") has none, and is for a look: directions never lose their "do not".
 */
export function notTurned(row: ScanRow<PaperField>): ScanRow<PaperField> {
  const { directions } = row.reading.values;
  const opens = directions?.split(/\s+/).slice(0, 3).join(" ");
  const source = row.source.replace(/\s+/g, " ");
  const at = opens ? source.toLowerCase().indexOf(opens.toLowerCase()) : -1;
  if (at < 0 || !/\b(?:not|never|don['’]?t|no|nunca)\s+$/iu.test(source.slice(0, at))) return row;
  const { byField: _, ...plain } = withValues(row, { directions: undefined });
  return { ...plain, doubt: row.doubt ?? "unsure" };
}

/** A way of giving that nobody uses at home by themselves. */
const THERE = /\b(?:IV|intravenous(?:ly)?|intravenos[oa])\b/i;

const sameLine = (a: string, b: string) => {
  const [one, other] = [a, b].map((source) => source.split("\n")[0]!.trim());
  return a.includes(other!) || b.includes(one!);
};

/** A row whose name is a table's own word ("OLD", "New dose") is no medicine. */
const isColumnWord = ({ reading: { values } }: ScanRow<PaperField>) =>
  !values.name &&
  /^(?:(?:old|new|before|after|now|was|previous|current|antes|ahora|anterior|nuev[oa]|actual)(?: (?:dose|strength|directions?))?|dose|strength|status|action|dosis|estado)$/.test(
    foldHead(values.nameRead ?? ""),
  );

const holdsTable = (part: PaperPart) =>
  part.text.lines.every((line) => line.box) &&
  pageRows({ lines: part.text.lines.filter((line) => line.text.trim()) }).some(
    (row) => medicineTable(row) === "homeMedicines",
  );

const namesSeveral = (source: string, lists: PaperLists) =>
  source.includes(",") && new Set(mentionsIn(source, lists).map(({ key }) => key)).size > 1;

/** The medicines a part of one change only names ("STOP: ibuprofen, naproxen"), where its list's rows have none. */
function namedOnly(part: PaperPart, rows: readonly Found[], lists: PaperLists): Found[] {
  const has = new Set(rows.flatMap(({ key, row }) => (key && row.doubt !== "missed" ? [key] : [])));
  const { said } = part;
  return printed(part.text).lines.flatMap((line) =>
    mentionsIn(line.text, lists).flatMap(({ name, key, from }, i, all): Found[] => {
      if (has.has(key) || line.text.split(/\s+/).length > NAMING_WORDS) return [];
      // "Enoxaparin, stopped when apixaban was started": past the first, only names in a row are of the list.
      const between = line.text.slice(all[i - 1]?.to ?? 0, from);
      if (i > 0 ? !/^[\s,;/&()]*(?:(?:and|or|y|o)\s+)?$/iu.test(between) : between.trim().includes(" "))
        return [];
      has.add(key);
      return [
        {
          row: {
            reading: { values: { part: "home", name, said }, unsure: [] },
            source: line.text.trim(),
            doubt: said === "stop" ? "stopped" : "unsure",
          },
          part,
          key,
        },
      ];
    }),
  );
}
/** A line that names medicines is short: a long one says something about them. */
const NAMING_WORDS = 14;

/** The parts whose words may name a medicine to take, change or stop though they are no list. */
const SPEAKS: ReadonlySet<PaperPart["kind"]> = new Set([
  "visit",
  "other",
  "followUp",
  "careTeam",
  "diagnoses",
]);
const speaks = (part: PaperPart) => SPEAKS.has(part.kind) && !isAbout(part.heading);

function wordsOf(parts: readonly PaperPart[]) {
  return {
    /** The parts told in sentences: those that are no list, and the lines of a list that no row took. */
    elsewhere: (found: readonly Found[]) =>
      parts
        .filter((part) => speaks(part) || part.kind === "homeMedicines")
        .map((part) => ({ ...part, text: printed(part.text) }))
        .map((part) => {
          if (part.kind !== "homeMedicines") return part;
          // Of a list, the lines no row took: a note under it, or a part told in sentences.
          const taken = found
            .filter((one) => one.part.heading === part.heading && one.key && one.row.doubt !== "missed")
            .map(({ row }) => row.source);
          const lines = part.text.lines.filter(
            ({ text }) => !taken.some((source) => source.includes(text.trim())),
          );
          return { ...part, text: { ...part.text, lines } };
        }),
    /** What only a given list or an allergy names is no medicine for home; what a list for home names is one. */
    never: ({ row }: Found, lists: PaperLists) => {
      const { name, strength, directions } = row.reading.values;
      if (!name) return false;
      const key = medicineKey(name, lists.genericOf);
      const forHome =
        (!!strength && !!directions) ||
        parts.some(
          (one) =>
            (one.kind === "homeMedicines" || one.kind === "medicineChanges") &&
            one.text.lines.some((line) => mentionsIn(line.text, lists).some((said) => said.key === key)),
        );
      return parts.some(
        ({ kind, text }) =>
          ((kind === "given" && !forHome) || kind === "allergies") &&
          text.lines.some((line) => mentionsIn(line.text, lists).some((one) => one.key === key)),
      );
    },
  };
}

type Mention = { name: string; key: string; from: number; to: number };

/**
 * A row of the whole paper's reading without the form and the directions it took from a line under its own that
 * names another medicine.
 */
export const withoutTheirs = <Row extends ScanRow<ListedField>>(row: Row, lists: PaperLists): Row => {
  const { name, form: _form, directions: _directions, ...values } = row.reading.values;
  const [, ...under] = row.source.split("\n");
  const key = name && medicineKey(name, lists.genericOf);
  if (!key || !under.some((line) => mentionsIn(line, lists).some((one) => one.key !== key))) return row;
  return { ...row, reading: { ...row.reading, values: { name, ...values } } };
};

/** Each listed medicine a text names, with where its name stands. */
export function mentionsIn(text: string, lists: PaperLists): Mention[] {
  const words = [...text.matchAll(/[\p{L}\p{N}][\p{L}\p{N}'-]*/gu)];
  const found: Mention[] = [];
  for (let i = 0; i < words.length; i++) {
    // Two words before one: "potassium chloride" is no "potassium".
    for (const count of [2, 1]) {
      const last = words[i + count - 1];
      if (!last) continue;
      const [from, to] = [words[i]!.index, last.index + last[0].length];
      const said = text.slice(from, to);
      const name = said.length >= 4 ? lists.matchName(said) : null;
      if (!name) continue;
      const key = medicineKey(name, lists.genericOf);
      // A name with its brand after it ("naproxen (Aleve)") is the name; the brand stands beside it.
      const first = count === 2 ? lists.matchName(words[i]![0]) : null;
      const second = count === 2 ? lists.matchName(last[0]) : null;
      // "ibuprofen, naproxen" is one and then the other, never one name of two words.
      if (first && second && medicineKey(first, lists.genericOf) !== medicineKey(second, lists.genericOf))
        continue;
      const one = first && second ? first : name;
      found.push({ name: one, key: one === name ? key : medicineKey(one, lists.genericOf), from, to });
      i += count - 1;
      break;
    }
  }
  return found;
}

/** What was done to the person already: a medicine it names is no word of what to take. */
const HISTORY =
  /\b(?:completed|finished|were|was|been|had|have|has|gave|got|received|treated|took|recibio|recibi|tomaba|tomo|fue|le dimos|se le)\b/;
/** What stands between what to do and the medicine it is said of ("Stop taking your lisinopril"). */
const TO_DO =
  /\b(?:start|begin|stop|stopped|hold|held|holding|pause|paused|quit|discontinued?|no longer (?:take|need)|ya no|suspendimos|do not (?:take|resume|restart)|don t take|continue|keep|resume|restart|increase|decrease|change|empiece|comience|inicie|deje|suspenda|no tome|continue|siga|reanude|aumente|cambie)(?: (?:taking|using|take|with|on|the|your|this|both|all|also|dose|of|to|other|usual|regular|home|medicines?|medications?|sus|otr[oa]s|tomar|tomando|de|a|con|su|la|el|usar))*$/;
const ADVICE = /\b(?:do not|don t|avoid|never|not take|no tome|no tomar|evite)\b/;
const PRESCRIBED = /\b(?:prescribed|recet\w+)\b/;
const HOW_SENTENCE = /^(?:take|use|inject|inhale|apply|place|tom[ae]|use|inyect\w+|inhale|aplique)\b/i;
/** A stop said after the medicine's name ("Your lisinopril was stopped", "warfarin: on hold until Friday"). */
const STOPPED_AFTER =
  /^(?:[^.]{0,60}\s)?(?:(?:was|were|is|are|(?:has|have)\s+(?:(?:both|all|also|now)\s+)?been|should\s+(?:(?:both|all)\s+)?be|fue|fueron|ha\s+sido|han\s+sido|quedan?|estan?)\s+(?:(?:now|also|being|both|all|ya|amb[oa]s)\s+)?(?:stopped|discontinued|held|paused|on hold|put on hold|suspendid[oa]s?|descontinuad[oa]s?)|on hold)\b/;
/** … and with no verb, where changes are told side by side: "Lisinopril stopped, metformin unchanged". */
const BARE_STOPPED =
  /^(?:stopped|discontinued|held|paused|suspendid[oa]s?|descontinuad[oa]s?)(?: (?:today|now|yesterday|last \w+|hoy|ayer))?(?: (?:due to|because|per|by|on|por) .*)?$/;
/** … and taken again since, up to the next medicine: "Lisinopril stopped last week, restarted today". */
const STARTED_SINCE =
  /\b(?:restarted|resumed|reanudad[oa]s?|reiniciad[oa]s?|(?:started|taking|taken)(?: \w+){0,2} again|back on)\b/;
/** Medicines spoken of in general, as an example of their kind: nobody's own. */
const IN_GENERAL =
  /\b(?:(?:some|many|most|other) (?:people|patients|adults)|(?:algunas|muchas) personas|such as|like|includ\w+|for example|sometimes|tales como|por ejemplo|incluy\w+|a veces)\b/;
/** What a medicine may do to anybody: of no one's own, unless the sentence says what to do with it. */
const MAY_DO =
  /\b(?:can (?:cause|raise|make|lower|increase|decrease)|may (?:cause|raise|make|lower|help|increase|decrease)|pued\w+ (?:causar|subir|bajar|ayudar))\b/;
/** What may be taken one day: "Consider metformin if the A1c stays high". */
const MAY_COME =
  /\b(?:consider(?:ing|ar)?|(?:may|might|could|can) (?:start|try|add|need|begin)|(?:was|were) discussed|(?<!as )(?<!as we )(?<!as you )discussed (?!with\b)[a-z]+|podria\w* (?:empezar|probar|necesitar))\b/;
/** Somebody of the family who takes it, and not the person: "Mother takes warfarin". */
const THEIRS =
  /\b(?:mother|father|mom|dad|brother|sister|son|daughter|aunt|uncle|grand(?:mother|father)|husband|wife|spouse|cousin|madre|padre|herman[oa]|hij[oa]|ti[oa]|abuel[oa]|espos[oa]) (?:also |too |tambien )?(?:takes?|took|is (?:on|taking)|was (?:on|taking)|uses?|has|had|toma|tomaba|usa)\b/;
/** A line of what somebody reacts to. */
const ALLERGY = /\b(?:allerg\w*|reacted to|alergi\w*|hives|anaphyl\w*)\b/;
/** A reason or a remark behind a medicine, which says nothing of whose it is: "for seasonal allergies", ", as discussed". */
const REMARK =
  /(?:[,;(–—]\s*(?:it|this|that|they|as|which|can|may|discussed|esto|lo que)(?!\p{L})|(?<!\p{L})(?:because|porque|ya que|(?:for|para)\s+(?:\p{L}+\s+){0,3}(?:allerg|alergi)\p{L}*)).*$/isu;
/** What a medicine does to somebody, in words that are orders too: "it can raise your potassium". */
const MAY_RAISE =
  /(?<!\p{L})(?:can|may|could|might|pued\p{L}+)\s+(?:raise|lower|increase|decrease|reduce|change|subir|bajar|aumentar|cambiar)(?!\p{L})/giu;
/** What a sentence says to do with the medicine whose name ends at `to`, and not what that may do. */
const saidOf = (sentence: string, to: number) =>
  saidBy(sentence.slice(0, to) + sentence.slice(to).replace(MAY_RAISE, " "));
const REASON_FIRST =
  /^\s*(?:(?:because|due to|since|like|as|porque|debido a|como)\s[^,:;]*,|for (?:your|his|her|their|the|seasonal)\s[^,:;]*[,:]|para (?:su|sus|la|las)\s[^,:;]*[,:])\s+/iu;
/** The same of a reason alone, to where the order begins: a comma inside it ends none ("Because you had hives, itching, …, we stopped"). */
const WHY_FIRST =
  /^\s*(?:because|due to|since|as(?=\s(?:you|he|she|your|his|her)\s)|porque|debido a|ya que)\s[^.:;]*?,\s+(?=(?:(?:so|then|please|por favor)\s+)?(?:we(?!\s+(?:know|think))|your (?:doctor|team)|stop|start|begin|take|do not|don['’]t|avoid|hold|continue|keep|increase|decrease|reduce|change|switch|suspendimos|le|deje|suspenda|empiece|comience|tome|no tome|evite|contin[uú]e|siga|aumente|cambie)(?!\p{L}))/iu;
const AFTER_STOP = String.raw`(?<=^[^,;]*(?<!\p{L})(?:stop(?:ped)?|h[oe]ld|paused?|discontinued?|quit|do not take)(?:\s+(?:taking|using))?\s+)`;
/** A stop of what the reason before it names: "Because lisinopril made you cough, stop it, and start losartan". */
const STOPS_IT = new RegExp(
  String.raw`${AFTER_STOP}(?:it|(?:this|that)(?:\s+(?:medicine|medication|drug|pill))?)(?!\p{L})`,
  "iu",
);
/** … and of each of several: "stop them", "stop both medicines". */
const STOPS_THEM = new RegExp(
  String.raw`${AFTER_STOP}(?:(?:both|all|the\s+(?:two|three|[23]))(?:\s+of)?\s+)?(?:them(?:\s+(?:both|all|two|three))?|the\s+(?:two|three|[23])|(?:these|those|both)(?:\s+(?:both|two|three|[23]))?(?:\s+(?:medicines|medications|drugs|pills))?)(?=\s*(?:[,;.]|$|(?:and|then|so|because|for|until|now|today)(?!\p{L})))`,
  "iu",
);
/** What was done to a medicine, said right behind its name: "ibuprofen was stopped". */
const WAS_CHANGED =
  /^\s*(?:(?:was|is|has been|should be)|(?<many>were|are|have been))\s+(?:now\s+|also\s+|both\s+)?(?:stopped|discontinued|held|paused|on hold|put on hold|started|restarted|resumed|changed|increased|decreased|lowered|raised|reduced)(?!\p{L})/iu;
/**
 * Where the order begins behind a reason that opens the sentence, by the medicine it is of: "Because your mother takes
 * warfarin, ibuprofen was stopped". None where the reason tells a stop too, or its comma may stand in a list of names.
 */
const orderBehindWhy = (sentence: string, lists: PaperLists) => {
  if (!/^\s*(?:because|due to|since|as|porque|debido a|ya que)\s/iu.test(sentence)) return null;
  const mentions = mentionsIn(sentence, lists);
  for (const { 0: mark, index } of sentence.matchAll(/,\s+(?:(?:so|then)\s+)?(?:(?:your|the|both)\s+)*/giu)) {
    const from = index + mark.length;
    let last = mentions.findIndex((one) => one.from === from);
    if (last < 0 || saysStop(sentence.slice(0, index))) continue;
    const first = last;
    const behind = () => sentence.slice(mentions[last]!.to, mentions[last + 1]?.from).replace(STRENGTH, " ");
    while (mentions[last + 1] && ONLY_JOINED.test(behind())) last++;
    const told = WAS_CHANGED.exec(behind());
    if (!told) continue;
    const over = mentions[first - 1];
    const inList = !!over && !sentence.slice(over.to, index).replace(STRENGTH, " ").trim();
    if (last === first ? !told.groups!.many : !inList) return sentence.slice(from);
  }
  return null;
};
/**
 * A sentence without the reason it opens with, whose medicines are another's or the cause; whole where the rest names
 * none. An "it" the rest stops is the one medicine of the reason, by its name, and a "them" each of several.
 */
const withoutWhy = (sentence: string, lists: PaperLists) => {
  const order = sentence.replace(WHY_FIRST, "");
  const rest = order === sentence ? (orderBehindWhy(sentence, lists) ?? sentence) : order;
  if (rest === sentence) return sentence;
  const causes = mentionsIn(sentence.slice(0, sentence.length - rest.length), lists).map(({ name }) => name);
  const all = causes.length > 1 ? rest.replace(STOPS_THEM, () => causes.join(" and ")) : rest;
  if (!mentionsIn(all, lists).length) return sentence;
  return causes.length === 1 ? rest.replace(STOPS_IT, () => causes[0]!) : all;
};
/** A medicine not to take "anymore" is one they took. */
const TAKEN_TILL_NOW = /(?<!\p{L})(?:any ?more|any longer|no longer|ya no|ya m[aá]s)(?!\p{L})/iu;
/** How far behind its name a medicine's order is looked for. */
const ORDER_WITHIN = 200;
/**
 * Whether a sentence speaks of nobody's own medicine: anybody's, a relative's, or one they can't take. `to`: where the
 * medicine's name ends in it. Where the sentence says what to do with it ("Stop naproxen …", "Your lisinopril was
 * stopped …", "New: loratadine …"), only the words up to both tell whose it is: what follows is the reason or a remark.
 * `isListed`: taken as one the paper lists for home, which an order not to take it stops, allergy or not.
 */
function isNobodys(whole: string, nameEnd: number, isListed = false): boolean {
  // A reason may stand first too: "Because you had hives, we stopped levofloxacin".
  const reason = REASON_FIRST.exec(whole)?.[0].length ?? 0;
  const [sentence, to] = reason < nameEnd ? [whole.slice(reason), nameEnd - reason] : [whole, nameEnd];
  const ends = [
    to,
    ...[...sentence.slice(to, to + ORDER_WITHIN).matchAll(/(?<=\S)(?=\s|$)/gu)].map((one) => to + one.index),
  ];
  const until = ends.find((end) => !!saidOf(sentence.slice(0, end), to));
  const tells = foldHead(until === undefined ? sentence.replace(REMARK, "") : sentence.slice(0, until));
  // "Do not take levofloxacin, you had hives" is an allergy, and no change.
  if (!isListed && ADVICE.test(tells) && ALLERGY.test(foldHead(sentence)) && !TAKEN_TILL_NOW.test(sentence))
    return true;
  // "Avoid ibuprofen, it can raise your blood pressure" is told to everybody.
  if (until === undefined && ADVICE.test(tells) && MAY_DO.test(foldHead(sentence))) return true;
  return [MAY_COME, IN_GENERAL, THEIRS, ALLERGY, ...(until === undefined ? [MAY_DO] : [])].some((words) =>
    words.test(tells),
  );
}
/** Food, by what one serving of it holds. */
const FOOD = /\b(?:per serving|servings?|porcion(?:es)?)\b/;
/** A course that is over: "Completed amoxicillin 500 mg for 10 days". */
const COURSE_OVER = /^(?:\W*\b)?(?:completed|finished|completo|termino)\b/;
/** Whether a printed line names a medicine nobody here takes: one to consider, a relative's, a course over, a food. */
export const isNobodysLine = (source: string) => {
  const folded = foldHead(source);
  // Behind a medicine and its dose, what may come or was discussed is a remark on it.
  const first = opensOne(source) ? foldHead(source.split(/(?<=\p{L})[,.;(]|\s[–—-]\s/u)[0]!) : folded;
  return MAY_COME.test(first) || [THEIRS, FOOD, COURSE_OVER].some((words) => words.test(folded));
};
/** A sentence of something given that day, which is none of the line's own medicine's. */
const GIVEN_THEN = /\b(?:injection|shot|vaccine|vacuna|inyeccion)\b.*\b(?:today|given|hoy)\b/;
/** The way another medicine is used, said with no name: "Use the cream on your rash". */
const ITS_FORM =
  /\b(?:the|this|your|la|el|su) (creams?|ointments?|drops|patch(?:es)?|inhaler|spray|crema|pomada|gotas|parche)\b/;
/** A medicine's line without the sentences after it that speak of another medicine: their form and way are not its own. */
const ofItsOwn = (line: ScanLine, lists: PaperLists): ScanLine => {
  const [first = "", ...more] = line.text.split(/(?<=\p{L}[.;])\s+(?=\p{Lu})/u);
  if (!more.length || !opensOne(first)) return line;
  const key = mentionsIn(first, lists)[0]?.key;
  const others = (sentence: string) => {
    const form = ITS_FORM.exec(foldHead(sentence))?.[1];
    if (form && !foldHead(first).includes(form)) return true;
    return GIVEN_THEN.test(foldHead(sentence)) || mentionsIn(sentence, lists).some((one) => one.key !== key);
  };
  const until = key ? more.findIndex(others) : -1;
  return until < 0 ? line : { ...line, text: [first, ...more.slice(0, until)].join(" ") };
};
/** A most, which is nobody's dose. */
const MOST = /\b(?:more than|up to|at most|maximum(?: of)?|max|mas de|hasta|maximo(?: de)?)$/;
const CONDITION = /(?<!\beven )\b(?:if|unless|when|whenever|si|cuando|salvo)\b/;
/** A stop already made, whatever "when" follows it: "We stopped lisinopril when your potassium was high". */
const STOP_MADE =
  /(?<!\b(?:be|ser) )\b(?:stopped|discontinued|held|paused|suspendimos|suspendi[od]\w*|descontinuad\w*)\b|(?<!\bbe |\bput\b.*)\bon hold\b|\b(?:is|are|was|were|been) put on hold\b|(?<!\bwill )\bno longer\b|\bya no\b/;
/** An "if" or a "when" that leaves nothing open: the day they go home, one not done yet, what the next visit is for. */
const NO_CONDITION =
  /(?<!\p{L})(?:(?:when|once)\s+(?:(?:you|he|she|they)\s+)?(?:(?:get|go|come|arrive|return|are|is|leave)s?\s+)?(?:back\s+)?(?:home|discharged|the hospital)|cuando\s+(?:(?:llegue|regrese|vuelva|est[eé])\s+a\s+(?:su\s+)?casa|salga\s+del\s+hospital)|if\s+(?:you|he|she|they)\s+ha(?:ve|s)(?:\s+not|n['’]t)(?:\s+(?:already|yet|done\s+so|stopped))+|when\s+(?:we|they|he|she|(?:the|your)\s+doctor)\s+(?:will|can))(?!\p{L})/giu;
/** … nor does a "when" of what was: "you got hives when you took it". */
const WHEN_IT_WAS =
  /\b(?:when|cuando)\b(?=.*\b(?:was|were|had|got|did|came|took|went|stood|felt|fell|estaba|tuvo|tomo)\b)/g;
/** Where one clause ends and the next one begins. */
const CLAUSE = /[,:;()–—]|\s-\s|(?<=\s)(?=(?:and|but|so|then|y|pero)\s)/giu;
/** Words of asking or telling somebody: a condition beside them is of when to. */
const ASKS =
  /\b(?:call|phone|tell|contact|notify|message|ask|talk|speak|let|seek|go to|llame|avise|hable|consulte|digan?os|vaya)\b(?! (?:you|him|her|them)\b)/;
/** A clause of its own, whose condition is no stop's: who does what, or when to come back or to take it again. */
const ITS_OWN =
  /\b(?:i|you|we|he|she|it|they|can|may|will|should|is|are|was|were|says?|tells|knows?|decides?|see|go|come|return|resume|restart|report|check|watch|get|start|begin|take|use|continue|keep|bring|measure|weigh|avoid|increase|decrease|change|hold|puede|debe|es|esta|fue|empiece|tome|use|siga|reanude|vuelva|regrese|evite)\b/;
/** What a condition may have to do with the medicine once it is stopped: "but if it goes over 160 start it again". */
const TAKE_AGAIN =
  /\b(?:restart|resume)\b|\b(?:start|take|begin)\b.*\bagain\b|(?<!\b(?:you|he|she|they)(?: (?!(?:can|could|may|should|must)\b)\w+)? |\b(?:if|when|whenever|unless|feel|think) (?:you|he|she|they) \w+ )\b(?:start taking|(?:start|begin|take) (?:it|them)\b(?! (?:back|easy|slow\w*|to|off|out|away)\b))/;
/** … and not to: "and do not start it again". */
const NOT_AGAIN = /\b(?:do not|don t|never|not) (?:\w+ )?(?:restart|resume|start|take|begin)\b.*$/;
/** A clause with an order of its own behind a condition's, and not more of the condition: "and call us", not "and you feel ill". */
const NEXT_ORDER =
  /^(?:and|but|so|y|pero) (?!(?:then )?(?:if|when|you|your|it|he|she|they|the|is|are|feel|have|has|get|gets|goes)\b)/;
/** Taking no more of it, which is the stop said again. */
const NO_MORE =
  /\b(?:take|use) (?:no (?:more|further)|none)\b|\b(?:do not|don t|never) (?:take|use) (?:any )?more\b|\bno (?:tome|use) mas\b/;
/**
 * Whether the stop a sentence says of the medicine named at `name` only may come: "stop it if you get a rash". Only a
 * condition of the stop's own leaves it open, never one of another clause ("Stop lisinopril and call us if you feel
 * dizzy"), and none that stands behind a stop already made or behind "anymore".
 */
function stopMayCome(sentence: string, name: number): boolean {
  const blank = (words: string) => " ".repeat(words.length);
  const text = sentence.replace(WHY, blank).replace(NO_CONDITION, blank);
  const marks = [0, ...[...text.matchAll(CLAUSE)].map(({ index }) => index), text.length];
  const clauses = marks.slice(1).map((end, i) => {
    const own = text.slice(marks[i], end).replace(STOPS_A_HABIT, " ");
    return { from: marks[i]!, end, words: foldHead(own).replace(WHEN_IT_WAS, " ") };
  });
  const stops = clauses.filter(({ words }) => STOP_WORDS.test(words));
  const stop =
    stops.find(({ from, end }) => from <= name && name < end) ??
    stops.filter(({ from }) => from <= name).at(-1) ??
    stops[0];
  if (!stop) return CONDITION.test(foldHead(text));
  const made = STOP_MADE.exec(stop.words);
  const { index, 0: word } = (made ?? STOP_WORDS.exec(stop.words))!;
  const [ahead, behind] = [stop.words.slice(0, index), stop.words.slice(index + word.length)];
  // "If your lisinopril was stopped, call us", and not "call us if you feel dizzy after we stopped it".
  if (made) return CONDITION.test(ahead.replace(/^.*\b(?:after|since|despues)\b/, ""));
  const open = (words: string) => {
    const at = CONDITION.exec(words);
    return at && { head: words.slice(0, at.index), word: at[0], rest: words.slice(at.index) };
  };
  if (open(ahead)) return true;
  const at = clauses.indexOf(stop);
  if (
    clauses.slice(0, at).some(({ words }) => {
      const one = open(words);
      return one && ((!ITS_OWN.test(one.head) && !STOP_WORDS.test(one.head)) || ASKS.test(one.head));
    })
  )
    return true;
  if (/\b(?:any ?more|any longer|ya mas)\b/.test(stop.words)) return false;
  const after = open(behind);
  if (after)
    return !/\b(?:call|tell|ask|talk|speak|contact|says?|knows?|decides?|llame|avise|diga)\b/.test(
      after.head,
    );
  const later = clauses.slice(at + 1);
  for (const [i, { words }] of later.entries()) {
    const one = open(words);
    const unless = !!one && /^(?:unless|salvo)$/.test(one.word);
    const head = unless ? one.head : (one?.head ?? words).replace(NO_MORE, " ");
    if (ITS_OWN.test(head) || ASKS.test(head)) return false;
    if (!one) continue;
    const behindIt = later.slice(i + 1).map((more) => more.words);
    const next = behindIt.findIndex((more) => NEXT_ORDER.test(more));
    const order = [one.rest, ...(next < 0 ? behindIt : behindIt.slice(0, next))].join(" ");
    const asks = ASKS.test([one.rest, ...behindIt].join(" "));
    return unless || !(asks || TAKE_AGAIN.test(order.replace(NOT_AGAIN, " ")));
  }
  return false;
}
/** What joins a name to the one before it: "lisinopril, and also your metformin". */
const JOINS = String.raw`(?:[,;/&+]|(?<!\p{L})(?:and|y|e|or|o|nor|ni))\s*(?:(?:and|y|also|both|your|the|tambi[eé]n|su|el|la)\s+)*$`;
const JOINED = new RegExp(JOINS, "iu");
const ONLY_JOINED = new RegExp(String.raw`^\s*${JOINS}`, "iu");
/** What is said of more than one: "… were stopped", "… are on hold". */
const SAID_OF_SEVERAL =
  /^(?:(?:\S+ ){0,6}?(?:were|are|have (?:(?:both|all|also|now) )?been|should (?:(?:both|all) )?be|fueron|estan|quedan|han sido)|on hold)\b/;
/** One medicine in another's place, which ends the other: "Start losartan 50 mg daily instead of lisinopril". */
const INSTEAD =
  /(?<!\p{L})(?:instead of|in place of|rather than|en (?:lugar|vez) de)(?:\s+(?:taking|using|your|the|tomar|sus?|la|el))*\s*$/iu;
/** A swap for a time, a symptom or a need, or of a later day, which ends nothing yet: "… instead of naproxen for pain". */
const SWAPPED_FOR_A_WHILE = new RegExp(
  [
    String.raw`\b(?:until|till|this|tonight|tomorrow|while|during|temporar\w+|as needed|prn|when needed|hasta|esta|durante|mientras|si es necesario|(?:just|only|solo) (?:today|hoy)|(?:today|hoy) (?:only|solo|solamente))\b`,
    String.raw`(?<!\b(?:la|cada) )\bmanana\b`,
    // "for 2 weeks", "for now", "por unos dias"; not "for your blood pressure", "by mouth for life".
    String.raw`\b(?:for|por|para) (?:(?:up|to|at|least|about|around|over|just|only|the|an?|another|more|next|first|rest|remainder|total|few|couple|several|of|or|short|little|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|\w+teen|twenty|thirty|sixty|ninety|full|whole|entire|\d+|hasta|solo|el|la|los|las|una?|unos|unas|proxim[oa]s?|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez) )*(?:hours?|days?|nights?|weeks?|weekends?|months?|years?|doses?|time|while|bit|now|today|tonight|horas?|dias?|noches?|semanas?|mes|meses|tiempo|ahora|hoy)\b`,
    // … and for what comes and goes: "for pain", "for your sore throat", "para el dolor".
    String.raw`\b(?:for|para) (?:\w+ ){0,3}?(?:\w*pains?|\w*aches?|sore|soreness|fevers?|cough|colds?|cramps?|nausea|vomiting|dizziness|diarrhea|constipation|heartburn|indigestion|congestion|spasms?|rash|hives|itch\w*|swelling|stiffness|migraines?|attacks?|flares?|surgery|procedure|trip|dolor(?:es)?|fiebre|tos|nauseas?|colicos?|cirugia)\b`,
    String.raw`\b(?:instead of|in place of|rather than|en (?:lugar|vez) de)\b.*\b(?:at|before|on|from|starting|al|antes|desde)\b(?! (?:today|hoy)\b)`,
  ].join("|"),
);
/** A no before a name: "never take losartan instead of lisinopril". */
const A_NO = /\b(?:not|never|cannot|\w*n t|avoid|no|nunca|evite)\b/;
/** A change only to ask about. */
const ASKED_FIRST =
  /\b(?:ask(?:ing)?|discuss\w*|talk|speak|call|whether|decides?|before|if|unless|pregunte|hable|llame|antes|si)\b/;
/** Words before the first of several that say it is taken, so that what ends the others is none of its. */
const TAKEN =
  /\b(?:on|of|with|for|takes?|taking|took|uses?|using|need|needs|have|has|had|tom[ae]|usa|con)(?: (?:now|also|both|your|the|sus?|la|el|los))*$/;
/** What is said of a name joined to the one before it that ends the order before: "… and metformin is unchanged". */
const ITS_OWN_STATE =
  /^(?:(?:dose|dosis) )?(?:is|was|stays?|remains?|continues?|keeps?|should|will|can|may|has|unchanged|no change|es|esta|sigue|queda|continua|sin cambios?)\b/;
/** … and what ends a stop alone: "stop lisinopril, metformin same as before", where "keep taking" both says it too. */
const AS_IT_WAS = /^(?:the same|same|as before|igual)\b/;
/** … and behind a comma, a colon or a bracket, where nothing else is said: "metformin: unchanged", "(no change)". */
const AS_IT_WAS_ALONE =
  /^(?:(?:the )?(?:dose|dosis) )?(?:(?:is |stays? |remains? |sigue )?(?:unchanged|igual)|(?:with )?(?:no changes?|sin cambios?)(?: in dose)?|(?:(?:stays?|keep|remains?|continue|keep taking(?: it)?) )?(?:at )?(?:the )?same(?: dose)?(?: as (?:before|usual|now))?|(?:continues?|keep taking(?: it)?|take(?: it)?)(?: as (?:before|usual|now))?)$/;
/** An order told as done, which under a heading of changes is one still: "we started losartan". */
const TOLD_DONE =
  /\b(?:started|restarted|resumed|continued|increased|decreased|lowered|raised|reduced|changed)(?: (?:on|taking|you|your|the|to|dose|of))*$/;
/** Words before a name that only join it to what came before, or nothing. */
const ONLY_JOINERS = /^(?:(?:and|y|or|o|nor|also|both|your|the|tambien|su|el|la)(?: |$))*$/;
/** Words that open how a medicine is taken. */
const HOW =
  /^(?:(?:by|at|in|as|with|once|twice|three|four|every|each|daily|nightly|one|two|\d|take|por|cada|una|dos|tres|cuatro|con|al|en|tome|diari)\w*)\b/i;

/**
 * The medicines a paper tells in sentences: a row a medicine, never sure. It wants the medicine's strength, how
 * often it is taken, or the word of what to do right before its name; what was given or taken before is none,
 * and neither is a stop on a condition ("stop it if you get a rash"), which only leaves the medicine's own row
 * for a look. `changes`: they stand under a heading of changes, where a stop is no advice to everybody.
 */
function inSentences(parts: readonly PaperPart[], lists: PaperLists, changes = false): Found[] {
  const found: Found[] = [];
  for (const part of parts) {
    // A bullet opens a sentence of its own, whatever the one over it ends with.
    const sentences = part.text.lines
      .map((line) => line.text.trim().replace(/^[•*–-]\s+(?=\p{L})/u, "\n"))
      .join(" ")
      .split(/(?<=[.!?;])\s+(?=[\p{Lu}¿¡])|\s*\n/u);
    for (const [at, printed] of sentences.entries()) {
      const asSaid = withoutWhy(printed, lists);
      const source = withoutNoStops(asSaid);
      const mentions = mentionsIn(source, lists);
      let from = 0;
      let before: PaperSaid | undefined;
      let advised = false;
      let kept = false;
      let refused = false;
      let isNot = false;
      const isOpenSwap =
        SWAPPED_FOR_A_WHILE.test(foldHead(source)) ||
        ASKED_FIRST.test(foldHead(source.slice(0, mentions[0]?.from)));
      mentions.forEach((mention, i) => {
        const next = mentions[i + 1];
        // Where one medicine's words end and the next one's begin: the last pause between them.
        const gap = next ? source.slice(mention.to, next.from) : "";
        const cut = Math.max(
          ...[...gap.matchAll(/[,;]|\s(?:and|y|then|luego)\s/giu)].map(({ index }) => index),
          -1,
        );
        // With no pause, the next one's own order opens its words: "CONTINUE losartan 50 mg daily STOP lisinopril".
        const order = [...gap.matchAll(/(?<=\s)\p{L}/gu)].find(
          ({ index }) => TO_DO.exec(foldHead(gap.slice(index)))?.index === 0,
        );
        const instead = INSTEAD.exec(gap)?.index;
        const until = !next
          ? source.length
          : mention.to +
            (instead !== undefined && instead > cut ? instead : cut < 0 ? (order?.index ?? gap.length) : cut);
        const [start, ahead, after] = [
          from,
          source.slice(from, mention.from),
          source.slice(mention.to, until),
        ];
        from = until;
        const lead = foldHead(ahead);
        const nearest = foldHead(ahead.split(/[,;:]/).at(-1)!);
        const isEnded = (words: string) =>
          STOPPED_AFTER.test(foldHead(words)) && !CONTINUE_WORDS.test(foldHead(words));
        // "Lisinopril and metformin were stopped": a word of several behind the last name is said of each.
        let last = i;
        while (
          mentions[last + 1] &&
          ONLY_JOINED.test(source.slice(mentions[last]!.to, mentions[last + 1]!.from).replace(STRENGTH, " "))
        )
          last++;
        const behindAll = source.slice(mentions[last]!.to, mentions[last + 1]?.from);
        const isBare = (words: string) =>
          changes &&
          mentions.length > 1 &&
          !STARTED_SINCE.test(foldHead(words)) &&
          BARE_STOPPED.test(foldHead(words.replace(STRENGTH, " ").split(/[,;.]/)[0]!));
        // Only where the name opens its clause ("after lisinopril stopped" is another's when), and of several only
        // with an "and" ("continue warfarin, lisinopril stopped").
        const opens = ONLY_JOINERS.test(nearest);
        const isBareOwn =
          opens && isBare(after) && !STARTED_SINCE.test(foldHead(source.slice(mention.to, next?.from)));
        const isBareAll =
          opens &&
          last > i &&
          /(?<!\p{L})(?:and|y|e)(?!\p{L})/iu.test(
            source.slice(mentions[last - 1]!.to, mentions[last]!.from),
          ) &&
          isBare(behindAll);
        const bare = isBareOwn || isBareAll;
        const ended =
          bare ||
          isEnded(after) ||
          (last > i &&
            // An order right before the name is its own; one of the opening is none: "At your new clinic visit, …".
            !TO_DO.test(nearest) &&
            !TOLD_DONE.test(nearest) &&
            !TAKEN.test(lead) &&
            SAID_OF_SEVERAL.test(foldHead(behindAll)) &&
            isEnded(behindAll));
        const own = ended
          ? ("stop" as const)
          : INSTEAD.test(ahead) &&
              !(i && (before === "stop" || advised || kept || refused)) &&
              (changes || (!!i && !!before && !isOpenSwap))
            ? ("stop" as const)
            : (saidBy(ahead) ?? (PRESCRIBED.test(lead) ? ("new" as const) : undefined));
        // "Stop taking aspirin and ibuprofen": the word carries on to a name with none of its own.
        // Never on past another word: "Do not take ibuprofen while you take warfarin".
        const between = i ? source.slice(mentions[i - 1]!.to, mention.from) : "";
        const listed = JOINED.test(between);
        // Past a comma or a bracket it is a remark on them all ("…, may cause bleeding"), but for its being as it was.
        const beside = after.replace(STRENGTH, " ");
        const mark = /^\s*(?!\p{L})\S\s*/u.exec(beside)?.[0];
        const state = mark ? "" : foldHead(beside);
        const isAsItWas =
          !!mark && AS_IT_WAS_ALONE.test(foldHead(beside.slice(mark.length).split(/[.,;:()]/)[0]!));
        const carries =
          !own &&
          listed &&
          ONLY_JOINERS.test(lead) &&
          !ITS_OWN_STATE.test(state) &&
          !isAsItWas &&
          !(before === "stop" && AS_IT_WAS.test(state));
        const said = own ?? (carries ? before : undefined);
        // "Lisinopril stopped, metformin 500 mg daily": a word behind one name is none of the next one's.
        before = bare ? undefined : said;
        advised = ADVICE.test(lead) || (carries && advised);
        // "Do not stop taking it" goes for whoever takes it: no word that this person does.
        kept = asSaid.slice(start, mention.from) !== ahead || (carries && kept);
        refused = REFUSED_START.test(lead) || (carries && refused);
        if (refused) return;
        isNot = A_NO.test(lead) || (carries && isNot);
        const prescribed = PRESCRIBED.test(lead);
        // Only a word of what to do makes a sentence of the past one of now ("you were taking 10 mg; now take").
        if (
          !prescribed &&
          !ended &&
          HISTORY.test(foldHead(source.slice(0, until))) &&
          !(own && (TO_DO.test(lead) || (changes && TOLD_DONE.test(lead))))
        )
          return;
        // "Do not take ibuprofen": advice, unless it is a medicine the paper lists.
        if (isNobodys(source.slice(0, until), mention.to, ADVICE.test(lead))) return;
        const advice =
          (said === "stop" && !ended && ((mentions.length > 1 && !changes) || advised)) ||
          (said === "continue" && kept && !changes) ||
          undefined;
        const conditional = said === "stop" && stopMayCome(source, mention.from);
        // "Take losartan instead of lisinopril": what takes another's place is named, whatever its dose.
        const replaces = changes && said !== "stop" && !isNot && INSTEAD.test(behindAll);
        const fromTo = FROM_TO.exec(after);
        const dose = STRENGTH.exec(after);
        const most = !!dose && MOST.test(foldHead(after.slice(0, dose.index)));
        const strength = most ? undefined : (fromTo?.[2] ?? dose?.[0])?.replace(/\s+/g, " ").trim();
        const rest = fromTo
          ? after.slice(fromTo.index + fromTo[0].length)
          : strength
            ? after.slice(dose!.index + dose![0].length)
            : after;
        const tail = rest.replace(/^[\s,(]+|[\s,;.)]+$/g, "");
        // How to take it may be a sentence of its own, right after ("prednisone 20 mg tablets. Take 2 tablets …").
        const following = sentences[at + 1] ?? "";
        const then =
          !next && strength && HOW_SENTENCE.test(following) && !mentionsIn(following, lists).length
            ? following.replace(/[.\s]+$/, "")
            : undefined;
        const directions = said === "stop" ? undefined : HOW.test(tail) && EVERY.test(tail) ? tail : then;
        if (
          !strength &&
          !directions &&
          !ended &&
          !(replaces && !ASKED_FIRST.test(foldHead(source.slice(0, mention.from)))) &&
          !(said && (TO_DO.test(lead) || (changes && TOLD_DONE.test(lead)) || INSTEAD.test(ahead) || !own))
        )
          return;
        const { name, key } = mention;
        // Of changes told in one sentence, its own words alone, where they say it: another's stop is none of its.
        const alone =
          changes && !carries && !conditional && (said !== "stop" || isBareOwn) && mentions.length > 1;
        found.push({
          ...(advice && { advice }),
          row: {
            reading: {
              values: {
                part: "home",
                name,
                ...(strength && { strength }),
                ...(directions && { directions }),
                ...(said && !conditional && { said }),
                ...(fromTo && { was: fromTo[1]!.replace(/\s+/g, " ") }),
              },
              unsure: [],
            },
            source:
              isBareAll && !isBareOwn
                ? (asSaid.slice(start, mentions[last]!.to) + behindAll.split(/[,;.]/)[0]!)
                    .replace(/^[\s,;]+(?:(?:and|y)\s+)?/iu, "")
                    .trim()
                : alone
                  ? asSaid
                      .slice(start, until)
                      .replace(/^[\s,;]+(?:(?:and|y|then|luego)\s+)?|[\s,;]+(?:(?:and|or|y|o)\s*)?$/giu, "")
                      .trim()
                  : printed,
            doubt: said === "stop" && !conditional ? "stopped" : "unsure",
          },
          part,
          key,
        });
      });
    }
  }
  return found;
}

/**
 * A medicine's row, with what a sentence elsewhere in the paper says of it. A stop is taken where the row says
 * nothing to do; against a row that says to take it, or on a condition, the row is for a look with both lines.
 */
function alsoTold(one: Found, sentence: Found): Found {
  const [mine, told] = [one.row.reading.values, sentence.row.reading.values];
  const stops = told.said === "stop" || (!told.said && saysStop(sentence.row.source));
  const differ = !!mine.strength && !!told.strength && tight(mine.strength) !== tight(told.strength);
  if (!stops && !differ) return one;
  if (mine.said === "stop") return one;
  const { byField: _, ...plain } = one.row;
  const source = `${one.row.source}\n${sentence.row.source}`;
  if (told.said === "stop" && !mine.said)
    return { ...one, row: { ...withValues(plain, { said: "stop" }), source, doubt: "stopped" } };
  return { ...one, row: { ...plain, source, doubt: "unsure" } };
}

/** A line of what was given, wherever it stands: no medicine to take. */
const GIVING = /\b(?:given|administered|administrad[oa]|aplicad[oa])\b/;

/** What the list's reader finds in the lines of the parts that are no list of the paper's: never sure. */
function leftOver(parts: readonly PaperPart[], lists: PaperLists): Found[] {
  return parts
    .filter((part) => speaks(part) || part.kind === "homeMedicines" || part.kind === "medicineChanges")
    .flatMap((part) =>
      medicationListTarget(lists)
        .readRows(printed(part.text))
        .flatMap((row): Found[] => {
          const { name, nameRead, strength, directions } = row.reading.values;
          if (row.doubt === "missed" || !(strength || directions)) return [];
          // A name no list has is offered as printed, where its line is a medicine and its dose.
          if (
            !name &&
            !(
              nameRead &&
              strength &&
              (SOLID.test(strength) ||
                (/%$/.test(strength) &&
                  /\b(?:drops?|gotas?|cream|ointment|gel|crema|unguento|apply|aplique)\b/i.test(
                    row.source,
                  ))) &&
              opensOne(row.source)
            )
          )
            return [];
          const folded = foldHead(row.source);
          if (GIVING.test(folded)) return [];
          // A line that is the medicine and its dose is a list's, whatever it goes on to say ("… (was 5 mg)").
          if (!opensOne(row.source) && [HISTORY, IN_GENERAL, MAY_DO].some((words) => words.test(folded)))
            return [];
          if (isNobodysLine(row.source)) return [];
          const [named] = mentionsIn(row.source, lists);
          if (named && REFUSED_START.test(foldHead(row.source.slice(0, named.from)))) return [];
          const stopped = row.doubt === "stopped" || saysStop(row.source);
          const { byField: _, ...plain } = row;
          return [
            {
              row: {
                ...withValues(plain, { part: "home", ...(stopped && { said: "stop" }) }),
                doubt: stopped ? "stopped" : "unsure",
              },
              part,
              key: name ? medicineKey(name, lists.genericOf) : null,
            },
          ];
        }),
    );
}

// ---------------------------------------------------------------------------
// Given during the stay
// ---------------------------------------------------------------------------

type GivenKind = "name" | "amount" | "route" | "every" | "first" | "last" | "end" | "time" | "day" | "next";
/** The columns whose cells are days and hours. */
const WHEN_KINDS: ReadonlySet<GivenKind | null | undefined> = new Set<GivenKind>([
  "first",
  "last",
  "end",
  "time",
  "day",
  "next",
]);

/** A grid's column of one day: its heading is a date and nothing else ("12/30", "Dec 30"). */
const DAY_HEAD = {
  test: (said: string) =>
    /^(?:[a-z]{3,9} )?\d{1,2} \d{1,2}(?: (?:20)?\d{2})?$|^(?:[a-z]{3} )?[a-z]{3,10} \d{1,2}$/.test(said),
};

/** The head of when an order was to begin: "Started" may be the first dose. */
const ORDER_START = /\bstart\b/;
const ORDER_END = /\b(?:stop(?:ped)?|ended|end|fin|suspendid[oa])\b/;
const GIVEN_HEADS: Heads<GivenKind> = [
  ["next", /\b(?:next|due|proxima|siguiente)\b/],
  ["first", /\b(?:first|start(?:ed)?|begun|primera|inicio|inicial)\b/],
  ["last", /\b(?:last|ultima|final)\b/],
  // When an order ended is no dose.
  ["end", ORDER_END],
  [
    "name",
    /^(?:medications?|medicines?|drugs?|medicamentos?|medicinas?|farmacos?|name|nombre)(?: name| given| dose| and dose| y dosis)?$/,
  ],
  ["amount", /^(?:dose|dosage|amount|dose given|dosis|cantidad)$/],
  ["route", /^(?:route|how given|via|ruta|via de administracion)$/],
  ["every", /^(?:frequency|how often|schedule|frecuencia|horario)$/],
  [
    "time",
    /^(?:given|time|times?|date|when|administered|hora|fecha|administrad[oa])(?: (?:given|and time|time|y hora|de administracion|administered|today|hoy|at|on))*$/,
  ],
  ["day", DAY_HEAD],
];

const ROUTE =
  /\b(?:iv|intravenous(?:ly)?|by mouth|oral(?:ly)?|po|subcutaneous(?:ly)?|subq|sub q|sc|sq|im|intramuscular|under the skin|into (?:a|the) (?:vein|muscle)|topical|inhaled|nebuli[sz]ed|rectal|sublingual|via oral|por (?:la )?boca|intravenos[oa]|subcutane[oa]|intramuscular|inhalad[oa])\b/iu;
const NOT_GIVEN =
  /\b(?:not given|not administered|not needed|not required|refused|declined|held|hold|omitted|no administrad[oa]|no requerid[oa]|rechaz\w*|omitid[oa]|no se dio|suspendid[oa])\b/;
/** The same as a sentence says it: a dose offered and not taken, or one nobody gave. */
const NOT_GIVEN_SAID =
  /\b(?:offered|ofreci\w*|no se (?:administr|aplic)\w+|no (?:lo |la )?(?:preciso|necesito|quiso|tomo)|no tomarl[oa])\b/;
const CLOCK = /(?:^|\s)(?:[01]\d|2[0-3])[0-5]\d(?=\s|$)/;
/** Whether folded words say that a dose wasn't given. */
const notGiven = (folded: string) =>
  NOT_GIVEN.test(folded) || NOT_GIVEN_SAID.test(folded) || NO_DOSE.test(folded);
/** How much of a medicine a cell says: an amount before how strong it is mixed ("0.9% 1,000 mL" is 1,000 mL). */
const amountIn = (text: string) => {
  const all = [...text.matchAll(new RegExp(STRENGTH, "giu"))].map(([one]) => one.replace(/\s+/g, " ").trim());
  return all.find((one) => !one.endsWith("%")) ?? all[0];
};
/** Every amount a text prints, as many as differ: of several nobody can tell which was given. */
const amountsIn = (text: string) => [
  ...new Set(
    [...text.matchAll(new RegExp(STRENGTH, "giu"))]
      .map(([one]) => tight(one))
      .filter((one) => !one.endsWith("%")),
  ),
];
const SALTS = `sodium potassium chloride hydrochloride hcl sulfate sulphate tartrate succinate phosphate acetate maleate mesylate besylate
  insulina solucion solution citrate gluconate carbonate magnesium calcium bromide fumarate sodica sodico clorhidrato sulfato`;
/** The words of a text that are the record's medicine: the listed name's, each other name of it, and its salts. */
const nameWords = (text: string, record: GivenRecord, lists: PaperLists) => {
  if (!record.name) return record.nameRead;
  const key = medicineKey(record.name, lists.genericOf);
  const said = mentionsIn(text, lists).filter((one) => one.key === key);
  const near = text.split(/\s+/).filter((word) => nameIn(word, lists) === record.name);
  return `${record.name} ${near.join(" ")} ${said.map(({ from, to }) => text.slice(from, to)).join(" ")} ${SALTS}`;
};
type GivenCell = { text: string; at: PageColumn<GivenKind> | null | undefined };
/** A column with a cell every dose given has: when, how much, or that it was. */
const needed = (at: GivenCell["at"]) =>
  !!at &&
  at.kind !== "last" &&
  (at.kind === "time" || at.kind === "amount" || GIVEN_HEAD.test(foldHead(at.head)) || saysWho(at.head));
/** An amount where none belongs: thrown away, left in the bag, or a dose under the hours. */
const strayAmount = ({ text, at }: GivenCell) =>
  !!at &&
  at.kind !== "name" &&
  at.kind !== "amount" &&
  at.kind !== "every" &&
  at.kind !== "next" &&
  !notGiven(foldHead(text)) &&
  amountsIn(text).length > 0;
/** Whether a row's columns tell two amounts, or two times of one giving (when it was due and when given). */
const unlikeCells = (columns: readonly PageColumn<GivenKind>[], cells: readonly GivenCell[]) => {
  const amounts = columns.filter(
    ({ kind, head }) => kind === "amount" || (/\b(?:dose|dosis)\b/.test(foldHead(head)) && !kind),
  );
  const timed = cells.filter(
    ({ at, text }) =>
      at &&
      at.kind !== "next" &&
      at.kind !== "end" &&
      at.kind !== "day" &&
      at.kind !== "name" &&
      !OTHER_TIME.test(foldHead(at.head)) &&
      paperMoments(text, { bare: at.kind === "time" }).some(({ time }) => time),
  );
  const ends = timed.every(({ at }) => at!.kind === "first" || at!.kind === "last");
  const named = cells.find(({ at }) => at?.kind === "name");
  return amounts.length > 1 || (timed.length > 1 && !ends) || (!!named && amountsIn(named.text).length > 1);
};
const NEXT_START = /^(?:next dose|next due|due next|proxima dosis|siguiente dosis)\b/;
/** What a line opens with whose time is no dose's: the next one due, or something measured. */
const NO_DOSE_OF =
  /^(?:next dose|next due|due next|proxima dosis|siguiente dosis|blood pressure|bp|pulse|heart rate|temp(?:erature)?|vitals?|vital signs|oxygen|spo2|weight|blood sugar|glucose|presion|pulso|temperatura|signos vitales|peso|glucosa)\b/;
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
  /** A box beside it is unticked, on a paper that ticks none; a sentence told it; or an order's end: never sure. */
  loose?: true;
  /** It prints a number that may be a dose and wasn't read as one: a row to look at, whatever else it says. */
  unread?: true;
  /** Its heading, a column or its own words say that it was given. */
  told?: true;
  /** What its last row's column of what became of it said ("given", "stopped"). */
  state?: string;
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

const ONE_DAY =
  /\b(?:today|here|gave|got|shots?|injections?|vaccines?|dimos|aqui|inyecciones|vacunas|visit|office|clinic|infusions?|procedures?|surgery|sedation|hoy|visita|consulta|consultorio|clinica|infusion|procedimiento|cirugia|sedacion)\b/;

/** What a line opens with that goes on from the medicine over it: when it was given, how, or how much. */
const GOES_ON =
  /^(?:\d|given|first|last|started?|stopped|ended|times?|doses?|dates?|at|on|and|then|every|by|via|iv|im|mon|tue|wed|thu|fri|sat|sun|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|primera|ultima|hora|fecha|dosis (?:dada|administrada)|administrad[oa]|dad[oa]|cada|el|las?|y|ene|abr|ago|dic|noon|midnight)\b/;

/** What a line opens with that may be somebody's signature. */
const SIGNED =
  /^(?:dates?|times?|at|by|nurse|signed|signature|(?:given|administered) by|fecha|hora|por|firma|enfermera|administrad[oa] por)\b/;

/** The words before a line's dose, where no list knows them: a medicine all the same. */
const unknownIn = (text: string) => {
  // How strong a fluid is mixed is part of its name ("sodium chloride 0.9% 1,000 mL").
  const dose = [...text.matchAll(new RegExp(STRENGTH, "giu"))].find(([one]) => !one.trim().endsWith("%"));
  const words = dose ? text.slice(0, dose.index).trim() : "";
  if (!words || GOES_ON.test(foldHead(words)) || !/\p{L}{4}/u.test(words)) return null;
  return words.split(/\s+/).length <= 4 ? words : null;
};

/** A day column's head as a date: "Sat 03/14" is 03/14, "Dec 18" stays. */
const dayHead = (head: string) => {
  const words = head.split(" ");
  const numbers = words.filter((word) => /^\d+$/.test(word)).length;
  return (numbers >= 2 && !/^\d/.test(words[0]!) ? words.slice(1) : words).join("/");
};

/** The words before a dose on a line of one giving: a day, a time and the medicine's name. */
const BEFORE_DOSE = 7;

/**
 * The parts, with one under a heading nobody knows taken as what was given where its lines are givings: most
 * that print a dose print the time of it too. A list of what to take prints none.
 */
function givenByTimes(parts: readonly PaperPart[]): PaperPart[] {
  return parts.flatMap((part): PaperPart | PaperPart[] => {
    // A list a table heads by how to take it is one for home, though it says when each was last given.
    if (part.kind === "given") return homeAfter(part);
    const listed = part.kind === "homeMedicines";
    if (!listed && !SPEAKS.has(part.kind)) return part;
    if (isAbout(part.heading) || saysNotThere(part.heading)) return part;
    if (listed && FOR_HOME.test(foldHead(part.heading))) return part;
    const rows = rowsOf(printed(part.text));
    if (rows.some(({ cells }) => cells.some((cell) => LAB_HEAD.test(foldHead(cell.text))))) return part;
    if (listed && rows.some(({ cells }) => cells.some((cell) => HOME_ONLY.test(foldHead(cell.text)))))
      return part;
    // Under a head that says when each was last given or is next due, a time beside each says nothing of a stay.
    const lastOnly = rows.some(
      ({ cells }) =>
        cells.length > 2 &&
        cells.some((cell) => WHEN_COLUMN.test(foldHead(cell.text))) &&
        !cells.some((cell) => FIRST_COLUMN.test(foldHead(cell.text))),
    );
    if (lastOnly) return part;
    // Each line that prints a dose, with the lines under it up to the next one that does.
    const blocks: { lines: ScanLine[]; dosed: boolean; timed: boolean; whole: boolean; home: boolean }[] = [];
    for (const { cells } of rows) {
      const text = cells.map((cell) => cell.text).join(" ");
      const dose = STRENGTH.exec(text);
      const dosed = !!dose && text.slice(0, dose.index).split(/\s+/).length <= BEFORE_DOSE;
      const home = HOW_SENTENCE.test(text) || (/\s[-–—]\s/.test(text) && saysStop(text));
      // Four digits in a cell of their own are a time; inside a line they may be a strength.
      const moments = NEXT_DUE.test(foldHead(text))
        ? []
        : [
            ...paperMoments(text, {}),
            ...cells
              .slice(1)
              .flatMap((cell) =>
                /^[\d\s,;]+$/.test(cell.text) ? paperMoments(cell.text, { bare: true }) : [],
              ),
          ];
      if (dosed && !home)
        blocks.push({
          lines: [...cells],
          dosed,
          timed: moments.some(({ time }) => time),
          whole: moments.some(({ day, time }) => day && time),
          home: false,
        });
      else {
        const last = blocks.at(-1);
        // A table's own head stands with the rows under it.
        const head = cells.length > 2 && !/\p{N}/u.test(text) && !home;
        if (last && !head) {
          last.lines.push(...cells);
          last.home ||= home;
        } else blocks.push({ lines: [...cells], dosed: false, timed: false, whole: false, home });
      }
    }
    const dosed = blocks.filter((block) => block.dosed);
    const timed = dosed.filter((block) => block.timed).length;
    const most = timed > 0 && timed * 2 > dosed.length;
    // Under one heading, or none, what was given and what to take may follow each other.
    const isGiven = (block: (typeof blocks)[number]) =>
      block.dosed && !block.home && (block.whole || (most && (block.timed || !listed)));
    if (!blocks.some(isGiven)) return part;
    const out: PaperPart[] = [];
    let was: boolean | undefined;
    for (const [i, block] of blocks.entries()) {
      const next = blocks[i + 1];
      const now = isGiven(block) || (!block.dosed && block.lines.length > 2 && !!next && isGiven(next));
      const open = out.at(-1);
      if (open && now === was)
        out[out.length - 1] = {
          ...open,
          text: { ...open.text, lines: [...open.text.lines, ...block.lines] },
        };
      else
        out.push({
          ...part,
          ...(now && { kind: "given" as const }),
          text: { ...part.text, lines: [...block.lines] },
        });
      was = now;
    }
    return out;
  });
}

/**
 * What was given, and the list to take home that follows it with no heading the paper's parts know: from the
 * first line on that prints a dose, no moment and what to do or how to take it, where rows with a moment stand
 * over it and none under it.
 */
function homeAfter(part: PaperPart): PaperPart | PaperPart[] {
  const rows = rowsOf(part.text).map(({ cells }) => {
    const text = cells.map((cell) => cell.text.trim()).join(" ");
    return { cells, text, timed: paperMoments(text, {}).some(({ time }) => time) };
  });
  const last = rows.map(({ timed }) => timed).lastIndexOf(true);
  if (last < 0) return part;
  const from = rows.findIndex(
    ({ cells, text }, i) =>
      i > last &&
      cells.length <= 2 &&
      opensOne(text) &&
      (/^\s*\d+[.)]/.test(text) ||
        !!tailOf(text) ||
        /\s[-–—]\s/.test(text) ||
        HOW_SENTENCE.test(rows[i + 1]?.text ?? "")),
  );
  if (from < 0) return part;
  const of = (own: typeof rows, kind: PaperPart["kind"], heading: string): PaperPart => ({
    kind,
    heading,
    text: { ...part.text, lines: own.flatMap(({ cells }) => cells) },
  });
  return [
    of(rows.slice(0, from), "given", part.heading),
    { ...of(rows.slice(from), "homeMedicines", ""), loose: true },
  ];
}

/** A heading over medicines to take, and a column or a line that only a list to take from has. */
const FOR_HOME = /\b(?:home|take|pharmacy|discharge|casa|tomar|farmacia|alta|egreso)\b/;
const WHEN_COLUMN = /^(?:last|next|ultima|proxima)\b/;
const FIRST_COLUMN = /^(?:first|start(?:ed)?|given|administered|primera|inicio|administrad[oa])\b/;
const HOME_ONLY =
  /^(?:next (?:dose|due)|last (?:dose|given|taken)|frequency|how often|directions?|instructions?|how to take|sig|frecuencia|indicaciones|proxima dosis|ultima dosis)\b|\b(?:take|tome) (?:1|one|two|una?|\d)\b/;

/** A record's number, or a birth date, in a cell of its own. */
const PERSON_LINE =
  /\b(?:mrn|dob|acct|account|medical record|expediente|fecha de nacimiento)\b|^\D{0,4}\d{6,}$/i;

/** What a cell of doses adds to a record: its moments, or that one wasn't given. */
function momentsOf(
  text: string,
  given: { stay?: PaperStay; foreign: PaperDates },
  day?: string,
): PaperMoment[] {
  return piecesOf(text)
    .flatMap((piece) => {
      if (notGiven(foldHead(piece)) || NEXT_DUE.test(foldHead(piece))) return [];
      return paperMoments(withoutLater(piece), { ...given, bare: true });
    })
    .map((moment) => (day && !moment.day ? { ...moment, day } : moment));
}

/**
 * Whether words of what was given print a number that is accounted for by nothing: no amount, no how often, and
 * no moment read from it. A piece that says its dose wasn't given accounts for one moment, not for two. `bare`:
 * four digits are a time (a column of them); in a line they are one only after another moment.
 */
function leavesNumber(
  text: string,
  given: { stay?: PaperStay; foreign: PaperDates },
  own: string,
  bare: boolean,
): boolean {
  let after = bare;
  return piecesOf(withoutAmounts(text)).some((piece) => {
    const folded = foldHead(piece);
    const { moments, rest } = momentsAndRest(piece, { ...given, bare: bare || (after && isBareTime(piece)) });
    after ||= moments.length > 0;
    if (notGiven(folded)) return moments.filter(({ time }) => time).length > 1;
    if (NEXT_DUE.test(folded)) return wasGiven(piece);
    return hasStrayNumber(rest, own);
  });
}
/** Whether what a line says of later ("repeat at 7:10 AM", "given again 0710") prints a time of its own. */
const againTimed = (text: string) =>
  laterIn(text).some((clause) => {
    const folded = foldHead(clause);
    const timed = paperMoments(clause, { bare: true }).filter(({ time }) => time);
    // "May be repeated after 9:00 PM" is of later; with its day too it may be a dose that was given.
    const later = /^(?:until|hasta|(?:you )?(?:may|can))\b/.test(folded) && !wasGiven(clause);
    if (notGiven(folded)) return false;
    // Two times in what is of later ("peak 1000 2100"): one of them may be the next dose.
    return timed.length > 1 || (MAY_BE_GIVEN.test(folded) && timed.some(({ day }) => day || !later));
  });
/** Whether words print a day or a time of day, whatever they say became of the dose. */
const printsWhen = (text: string, given: { stay?: PaperStay; foreign: PaperDates }) =>
  clockTimes(text, given) > 0 || paperMoments(text, given).length > 0;
/** The moments with a time a record holds so far. */
const timesOf = ({ first, last, times }: GivenRecord) =>
  [...first, ...last, ...times].filter(({ time }) => time).length;
/** Words that tell the first dose and the last with nothing between them, each on its own. */
const endsApart = (piece: string) => piece.split(/(?<!\p{L})(?=(?:first|last|primera|[úu]ltima)(?!\p{L}))/iu);
const distinct = (moments: readonly PaperMoment[]) => [
  ...new Map(moments.map((one) => [momentText(one), one])).values(),
];

/**
 * The medicines given during the stay, a row a medicine: how much, how given, how often, and the moments the
 * paper prints (the first and the last, or every one). Only what is printed: a dose not given, refused or held
 * is none, the next one due is none, and a medicine never given makes no row. A first or last with no time or no
 * day is in doubt (`reading.unsure`), and `dosesOf` gives no dose for it.
 */
export function givenMedicines(
  all: readonly PaperPart[],
  lists: PaperLists,
  { stay, foreign = false }: { stay?: PaperStay; foreign?: PaperDates } = {},
): ScanRow<PaperField>[] {
  const parts = givenByTimes(all);
  const given = { ...(stay && { stay }), foreign };
  const doses: GivenRecord[] = [];
  /** What tables of orders say: offered only where nothing tells of the medicine's own doses. */
  const orders: GivenRecord[] = [];
  /** Lines among what was given that were read as no dose, each with the medicines it may be of. */
  const passed: { text: string; of: GivenRecord[] }[] = [];
  const recordOf = (text: string, records = doses, own?: string): GivenRecord => {
    const name = nameIn(text, lists);
    const amount = own ?? amountIn(text);
    const same = records.find(
      (one) =>
        (name ? one.name === name : !one.name && one.nameRead === (unknownIn(text) ?? text.trim())) &&
        (!amount || !one.amount || tight(one.amount) === tight(amount)),
    );
    if (same) return same;
    const made: GivenRecord = {
      name,
      nameRead: name ? text.trim() : (unknownIn(text) ?? text.trim()),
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
    // What one day's visit gave "today" was given on that day: its times need no date beside them.
    const today = stay?.from && stay.from === stay.to && ONE_DAY.test(foldHead(part.heading));
    // Doses late in the evening and before dawn: the visit ran over midnight, and those have another day.
    const hours = today
      ? part.text.lines.flatMap(({ text }) => paperMoments(text, given)).flatMap(({ time }) => time ?? [])
      : [];
    const overnight = hours.some((time) => time >= "18:00");
    const onDay = (moments: PaperMoment[]) =>
      moments.map((moment) =>
        today &&
        !(overnight && moment.time && moment.time < "06:00") &&
        moment.time &&
        !moment.day &&
        !(stay.came && moment.time < stay.came)
          ? { ...moment, day: stay.from! }
          : moment,
      );
    const said = saysGiven(part.heading);
    // Under a heading nobody knows ("Baby Girl Fictional") a dose given may be somebody else's.
    const elsewhere =
      !!part.loose ||
      saysNotThere(part.heading) ||
      (!!part.heading && !said && !isKnownHeading(part.heading));
    let columns: PageColumn<GivenKind>[] | null = null;
    let last = null as GivenRecord | null;
    let over = null as GivenRecord | null;
    const from = doses.length;
    // A sentence, or a note under a table, may be of any medicine over it; a few words, of the one right over them.
    const pass = (text: string) => {
      const wide = !!columns || /[.!?]$/.test(text.trim());
      const of = over ? [...(wide ? doses.slice(from).filter((one) => one !== over) : []), over] : [];
      if (!part.orders) passed.push({ text, of });
      last = null;
    };
    /** A table's head read as one line, with another time beside the giving's ("Dose Ordered Given"). */
    let mixed = false;
    const lines = part.text.lines.filter((line) => line.text.trim());
    const rows: PageRow[] = pageRows({ lines });
    // A time on a line by itself is of the dose over it or under it, and a page at a tilt doesn't say which.
    const adrift = rows.some(
      ({ cells, text }) =>
        cells.length === 1 &&
        /\d/.test(text) &&
        paperMoments(text, given).some(({ time }) => time) &&
        !/\p{L}{3}/u.test(text),
    );
    const before = doses.length;
    for (const printedRow of rows) {
      const open = printedRow.cells.some((cell) => cell.text === NO_CHOICE);
      const row = open ? withoutMark(printedRow) : printedRow;
      if (!row.cells.length) continue;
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
      if (NEXT_START.test(foldHead(row.text)) && !wasGiven(row.text)) continue;
      if (columns) {
        const cells = row.cells.map((cell, i) => ({
          text: cell.text.trim(),
          at: columnAt(columns!, row.places[i]!)?.column,
        }));
        const named = cells.find(({ at }) => at?.kind === "name");
        // The next page's top line, who the paper is of and the record's number, goes on with no row.
        if (!nameIn(row.text, lists) && cells.some(({ text }) => PERSON_LINE.test(text))) {
          last = null;
          continue;
        }
        const gave = cells.some(
          ({ text, at }) =>
            wasGiven(text) ||
            (!!at && GIVEN_HEAD.test(foldHead(at.head)) && momentsOf(text, given).length > 0),
        );
        if (part.orders && !gave) {
          last = null;
          continue;
        }
        // A line under the table that names no medicine is the paper's own words, not a row.
        // Nor is a sentence under it: a time it tells is no dose of the medicine over it.
        const alone = cells.length === 1 ? cells[0]!.text : "";
        const words = alone.split(/\s+/).filter((word) => /\p{L}{3}/u.test(word)).length;
        if ((named && alone && !nameIn(named.text, lists)) || (!named && words > 2)) {
          pass(row.text);
          continue;
        }
        // A row with no name goes on from the one over it: a wrapped cell, or a table cut by the page's end.
        const ordered = columns.some(({ kind, head }) => kind === "end" || ORDER_START.test(foldHead(head)));
        // How much was given then: another amount of the same medicine is a row of its own.
        const inColumn = cells.find(({ at, text }) => at?.kind === "amount" && /\d/.test(text))?.text;
        const much = inColumn && (amountIn(inColumn) ?? inColumn);
        const called: string | undefined = named?.text ?? (much ? last?.nameRead : undefined);
        const record: GivenRecord | null = called ? recordOf(called, ordered ? orders : doses, much) : last;
        if (!record) {
          pass(row.text);
          continue;
        }
        last = over = record;
        // An order's start and end: whether a dose was given then is for the person to say.
        if (open || ordered) record.loose = true;
        // Nor is it sure where neither the heading nor a column says "given", or a cell says what nobody knows.
        const givenColumn = columns.some(({ head }) => GIVEN_HEAD.test(foldHead(head)));
        if (said || givenColumn || cells.some(({ text }) => wasGiven(text))) record.told = true;
        if (elsewhere || !(said || givenColumn || cells.some(({ text }) => wasGiven(text))))
          record.loose = true;
        // Two columns read as one ("Ordered Given"): which moment is whose, nobody can tell.
        if (columns.some(({ head }) => GIVEN_HEAD.test(foldHead(head)) && OTHER_TIME.test(foldHead(head))))
          record.loose = true;
        // How strong it is mixed, in its name, beside the amount given in a column of its own.
        const mixed = (text: string) => (much ? text.replace(/(?<=\p{L})\s?\/\s?\d*\s?mL\b/giu, "") : text);
        // What became of a drip has a time of its own, and is no other dose.
        const state = cells.find(({ at }) => at && ORDER_STATE.test(foldHead(at.head)))?.text;
        if (state && cells.some(({ at, text }) => text && at?.kind === "time")) {
          const now = foldHead(state);
          const turned = !!record.state && record.state !== now;
          if (now === "stopped" || (turned && [now, record.state!].some((one) => ORDER_SAYS.test(one))))
            record.loose = true;
          record.state = now;
        }
        const ends = (["first", "last"] as const).every((kind) =>
          cells.some(({ at, text }) => at?.kind === kind && paperMoments(text).some(({ day }) => day)),
        );
        const plainly = cells.every(
          ({ text, at }) =>
            !text ||
            (at && at.kind === "next") ||
            (at && saysAside(at.head, text)) ||
            // How many from the first dose to the last: each was the amount printed.
            (at && ends && saysHowMany(at.head, text)) ||
            (said && at && ORDER_STATE.test(foldHead(at.head)) && ORDER_SAYS.test(foldHead(text))) ||
            notGiven(foldHead(text)) ||
            onlyGiven(withoutLater(at?.kind === "name" ? mixed(text) : text), nameWords(text, record, lists)),
        );
        // A column the row leaves blank: "Given" with nothing under it is no giving.
        const blank =
          !!named &&
          columns.some((column) => needed(column) && !cells.some(({ at, text }) => at === column && text));
        // "1/2 tablet", in any column; "1/2" alone in a column of days may be one.
        const portion = cells.some(({ at, text }) => {
          const said = at?.kind === "name" ? mixed(text) : text;
          return WHEN_KINDS.has(at?.kind) ? plainlyPart(said, row.text) : partOfOne(said);
        });
        if (!plainly || portion || blank || unlikeCells(columns, cells) || cells.some(strayAmount))
          record.loose = true;
        // A row that prints no amount where others of its medicine do has none that anybody said.
        if (named && !much && record.source.length && record.amount && !amountIn(named.text))
          record.loose = true;
        // Every number of the row is accounted for, each by its own column: one left over may be a dose.
        // Beside one column of times, a word that a dose was refused doesn't say which.
        const turnedDown = cells.some(({ text, at }) => at?.kind !== "name" && notGiven(foldHead(text)));
        const whens = cells.filter(({ at }) => at?.kind === "time");
        const unread = cells.some(({ text, at }) => {
          if (!text || !at || at.kind === "next" || at.kind === "end" || saysAside(at.head, text))
            return false;
          if (againTimed(text)) return true;
          const own = nameWords(text, record, lists);
          const words = withoutLater(at.kind === "name" ? mixed(text) : text);
          if (WHEN_KINDS.has(at.kind)) return leavesNumber(words, given, own, true);
          // When it was ordered or charted is that column's own; any other column has no time to print.
          if (OTHER_TIME.test(foldHead(at.head)) && !GIVEN_HEAD.test(foldHead(at.head))) return false;
          return momentsOf(withoutAmounts(words), given).some(({ time }) => time);
        });
        const several =
          whens.flatMap(({ text }) => momentsOf(text, given)).filter(({ time }) => time).length > 1;
        if (unread || (turnedDown && several)) record.loose = record.unread = true;
        record.source.push(row.text);
        if (much) record.amount ??= much;
        if (named) describe(record, named.text);
        // Counted as printed, whatever stands between: a time that became no dose makes the row wait.
        const printedTimes = cells.reduce((sum, { text, at }) => {
          const aside =
            !at ||
            at.kind === "next" ||
            at.kind === "end" ||
            saysAside(at.head, text) ||
            (OTHER_TIME.test(foldHead(at.head)) && !GIVEN_HEAD.test(foldHead(at.head)));
          return aside ? sum : sum + clockTimes(text, given);
        }, 0);
        const had = timesOf(record);
        // A row of one giving that says it was refused or held is no dose, whatever time stands on it.
        const refused = cells.some(({ text, at }) => at?.kind !== "name" && notGiven(foldHead(text)));
        const timed: PaperMoment[] = [];
        for (const { text, at } of cells) {
          const folded = foldHead(text);
          if (!at || at.kind === "name" || at.kind === "next" || at.kind === "end" || !text) continue;
          if (notGiven(folded)) record.skipped = true;
          if (at.kind === "amount") {
            // The column's own amount, over how strong the name says it is mixed.
            if (record.amount?.endsWith("%")) record.amount = undefined;
            record.amount ??= amountIn(text) ?? (/^\d/.test(text) ? text : undefined);
            record.route ??= ROUTE.exec(text)?.[0];
          } else if (at.kind === "route") record.route ??= text;
          else if (at.kind === "every") record.every ??= text;
          else if (at.kind === "first" && ORDER_START.test(foldHead(at.head))) continue;
          else if (at.kind === "first") record.first.push(...momentsOf(text, given));
          else if (at.kind === "last") record.last.push(...momentsOf(text, given));
          else if (at.kind === "time") timed.push(...(refused ? [] : momentsOf(text, given)));
          else if (at.kind === "day") {
            const under = momentsOf(text, given, paperMoment(dayHead(at.head), given).day);
            // "2100 0500" under one day: the second may be the next morning's.
            if (under.some(({ time }, i) => !!time && !!under[i - 1]?.time && time < under[i - 1]!.time!))
              record.loose = true;
            record.times.push(...under);
          } else describe(record, text);
        }
        // A day in one column and its time in the next are one moment.
        timed.forEach((moment, i) => {
          const next = timed[i + 1];
          if (moment.day && !moment.time && next?.time && !next.day)
            timed.splice(i, 2, { ...moment, time: next.time, ...(next.doubt && { doubt: next.doubt }) });
        });
        record.times.push(...onDay(timed));
        if (timesOf(record) - had < printedTimes) record.loose = true;
        // Whatever it says was held: a row that prints a day or a time of its own never leaves unsaid.
        if (cells.some(({ text, at }) => at?.kind !== "name" && printsWhen(text, given)))
          record.unread = true;
        continue;
      }
      // No table: a line a medicine, with what it says of when; a line that names none goes on from the last.
      const text = row.text;
      // "No ibuprofen until 8:15 PM": a medicine not to take was none given.
      if (/^(?:no|not|do not|don t|avoid|evite|no tome)\b/.test(foldHead(text)) && !DAY_HEAD.test(text)) {
        last = null;
        continue;
      }
      if (!/\d/.test(text) && GAVE_HEAD.test(foldHead(text)) && OTHER_TIME.test(foldHead(text))) mixed = true;
      // Sentences among the lines: the time of one is never the next one's medicine's (`givenInSentences`).
      if (isProse(text) || (part.orders && !wasGiven(text))) {
        pass(text);
        continue;
      }
      // A line with a dose of its own names a medicine, known or not: its times are never the last one's.
      const own = nameIn(text, lists) ?? unknownIn(text);
      // Words that aren't the last one's times or its dose are the paper's own, and end it.
      const record: GivenRecord | null = own ? recordOf(text) : last;
      if (!record || (!own && !GOES_ON.test(foldHead(text)))) {
        pass(text);
        continue;
      }
      last = over = record;
      if (open) record.loose = true;
      // A day and an hour under a dose that has its own are a signature's, or another dose's: nobody can tell.
      if (
        !own &&
        SIGNED.test(foldHead(text)) &&
        [...record.first, ...record.last, ...record.times].some(({ time }) => time)
      )
        record.loose = true;
      if (said || wasGiven(text)) record.told = true;
      if (elsewhere || mixed || !(said || wasGiven(text))) record.loose = true;
      const dose = withoutLater(text);
      if (!onlyGiven(dose, nameWords(dose, record, lists)) || partOfOne(dose) || amountsIn(dose).length > 1)
        record.loose = true;
      if (/\b(?:started|begun|hung|inici\w+)\b/.test(foldHead(dose)) && paperMoments(dose, given).length > 1)
        record.loose = true;
      record.source.push(text);
      describe(record, dose);
      if (notGiven(foldHead(text))) record.skipped = true;
      if (againTimed(text) || leavesNumber(dose, given, nameWords(dose, record, lists), false))
        record.loose = record.unread = true;
      const had = timesOf(record);
      let after = false;
      // "first dose 12/18 9:00 PM, last dose 12/20 9:00 PM": each piece by the word before its moment.
      for (const piece of piecesOf(dose).flatMap(endsApart)) {
        const folded = foldHead(piece);
        // "at 0900 and 2100": four digits by themselves are a time after another one.
        const how = { ...given, bare: after && isBareTime(piece) };
        const moments = paperMoments(piece, how);
        after ||= moments.length > 0;
        if (notGiven(folded) || NEXT_DUE.test(folded)) continue;
        if (/\b(?:first|started|primera|inicio)\b/.test(folded)) record.first.push(...moments);
        else if (/\b(?:last|ultima|final)\b/.test(folded)) record.last.push(...moments);
        else if (ORDER_END.test(folded)) record.loose ||= moments.length > 0 || undefined;
        else record.times.push(...onDay(moments));
      }
      // Counted as printed, whatever stands between: a time that became no dose makes the row wait.
      if (timesOf(record) - had < clockTimes(text, given)) record.loose = true;
      if (printsWhen(text, given)) record.unread = true;
    }
    if (adrift) for (const record of doses.slice(before)) record.loose = true;
  }

  const keyOf = (name: string) => medicineKey(name, lists.genericOf);
  for (const one of givenInSentences(parts, lists, given))
    if (!doses.some(({ name }) => name && keyOf(name) === keyOf(one.name!))) doses.push(one);
  // A line that prints a time is never passed over unsaid, though it was read as no dose: one that names a
  // medicine makes a row, and any other ("Repeated at 9:00 PM") holds what stands over it.
  for (const { text, of } of passed) {
    const said = withoutLater(text);
    const name = nameIn(text, lists);
    const moments = momentsOf(said, given).filter(({ time }) => time);
    if (isLabResult(text) || (NO_DOSE_OF.test(foldHead(text)) && !wasGiven(text))) continue;
    if (!moments.length && !againTimed(text)) continue;
    const there = name ? doses.find((one) => one.name && keyOf(one.name) === keyOf(name)) : of.at(-1);
    for (const one of name ? [] : of) one.loose = true;
    if (!there && !name) continue;
    if (!there) {
      const only = moments.length === 1 ? moments : [];
      const made: GivenRecord = {
        name,
        nameRead: name!,
        first: [],
        last: [],
        times: only,
        skipped: false,
        loose: true,
        unread: true,
        source: [text],
      };
      describe(made, said);
      doses.push(made);
    } else if (!there.source.some((source) => source.includes(text) || text.includes(source))) {
      there.loose = there.unread = true;
      there.source.push(text);
    }
  }
  const keyIn = ({ name, nameRead }: GivenRecord) => (name ? keyOf(name) : nameRead);
  const records = [
    ...doses,
    ...orders.filter((order) => !doses.some((dose) => keyIn(dose) === keyIn(order))),
  ];

  const today = localDay(lists.now());
  return records.flatMap((record): ScanRow<PaperField>[] => {
    const ahead = ({ day }: PaperMoment) => !!day && day > today;
    if ([...record.first, ...record.last, ...record.times].some(ahead)) {
      // A day still to come had no dose yet, whatever its table is headed.
      record.loose = true;
      record.skipped = true;
      for (const key of ["first", "last", "times"] as const)
        record[key] = record[key].filter((one) => !ahead(one));
    }
    const moments = [...record.first, ...record.last, ...record.times];
    // A day outside the stay is another stay's, or a slip.
    if (stay?.from && stay.to && moments.some(({ day }) => !!day && (day < stay.from! || day > stay.to!)))
      record.loose = true;
    // Never given: it says held or refused, and prints no day or time that somebody could mean otherwise.
    if (!moments.length && record.skipped) {
      if (!record.unread) return [];
      // Kept for a look alone: ticked, it would be saved as a medicine somebody was given.
      record.loose = true;
    }
    // An amount of none is no dose.
    if (/^0+(?:[.,]0+)?(?![\d.,])/.test(record.amount ?? "")) record.loose = true;
    // Nothing says it is a medicine, nor that it was given: a test, a supply, a visit.
    if (!record.name && !record.told) return [];
    // Words with no listed name, no amount and no moment are the paper's own: a heading, a page's head.
    if (!moments.length && !record.name && !record.amount) return [];
    const whole = (moment: PaperMoment | undefined) =>
      !!moment && !!moment.day && !!moment.time && !moment.doubt;
    // One moment short of its day or its time is asked for as the first dose is: in a field of a day and a time.
    if (record.times.length === 1 && !whole(record.times[0]) && !record.first.length && !record.last.length)
      record.first.push(record.times.pop()!);
    // Beside others, the first and the last are two more of the doses printed.
    record.first = distinct(record.first);
    record.last = distinct(record.last);
    const ends = [...record.first, ...record.last];
    if ((record.times.length && ends.length) || record.first.length > 1 || record.last.length > 1) {
      const all = distinct([...record.first, ...record.times, ...record.last]);
      if (all.every(whole)) [record.first, record.times, record.last] = [[], all, []];
      else record.loose = true;
    }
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
    const doubt = unsure.length || !record.name || record.loose;
    return [
      {
        reading: {
          values: Object.fromEntries(Object.entries(values).filter(([, value]) => value)),
          unsure: [...new Set(unsure)],
        },
        source: record.source.join("\n"),
        ...(doubt && { doubt: "unsure" as const }),
        ...(unsure.length && record.name && !record.loose && { byField: true as const }),
      },
    ];
  });
}

const localDay = (at: Date) =>
  [at.getFullYear(), at.getMonth() + 1, at.getDate()].map((part) => String(part).padStart(2, "0")).join("-");

const withoutMark = (row: PageRow): PageRow => {
  const kept = row.cells.map((cell) => cell.text !== NO_CHOICE);
  const cells = row.cells.filter((_, i) => kept[i]);
  return {
    ...row,
    cells,
    places: row.places.filter((_, i) => kept[i]),
    text: cells.map((cell) => cell.text.trim()).join(" "),
  };
};

/** A column of when a dose was given, and words that say one was: not one to be given, or not given. */
const GIVEN_HEAD = /\b(?:given|administered|administrad[oa]|aplicad[oa])\b/;
const GAVE_HEAD = /\b(?:given|admin\w*|last|aplicad[oa]|ultima)\b/;
/** … and of another moment beside it. */
const OTHER_TIME =
  /\b(?:order(?:ed)?|scheduled?|due|next|documented|charted|verified|stop(?:ped)?|ordenad[oa]|proxim[oa])\b/;
const wasGiven = (text: string) => {
  const folded = foldHead(text).replace(
    /\b(?:be|been ordered|ser|para) (?:given|administered|administrad[oa])\b/g,
    " ",
  );
  return (
    /\b(?:given|gave|administered|administrad[oa]|aplicad[oa]|dimos|dieron)\b/.test(folded) &&
    !notGiven(folded)
  );
};

/** Words that say a medicine was given there and then, as folded. */
const GAVE =
  /\b(?:(?:was|were|been) (?:given|treated with|started on)|we (?:gave|treated you with)|(?:you|he|she|they|patient|pt) (?:received|got)|received|gave you|administered|(?:se )?(?:le|les) (?:dimos|dieron|dio|administr\w+|aplic\w+|pus\w+)|recibio|fue tratad[oa] con)\b/;
/** … and a paper that was handed over, a medicine for later, or none given at all. */
const NOT_THERE =
  /\b(?:prescri\w+|recet\w+|samples?|to take|at home|instructions?|handout|not|never|no se|en casa|para tomar|if|should|may|will)\b/;

/** A line of the paper speaking to the person, one sentence ending in it and another beginning. */
const isProse = (text: string) =>
  /[.!?]\s+\p{Lu}/u.test(text) && /\b(?:you|your|we|usted|su|sus|le)\b/.test(foldHead(text));

const AMOUNT_OF = new RegExp(`(\\d[\\d.,/]*\\s?${UNIT})\\s+(?:of|de)\\s+(?:(?:IV|oral)\\s+)?$`, "iu");
/** Where a sentence turns to something else than the medicine it named. */
const ANOTHER_TURN =
  /,\s+(?:and|which|then|but|y|que|pero|luego)\s|\s(?:and|y)\s+(?:felt|your|the|it|were|was|had|we|you|then|its|su|se|el|la)\s/iu;

/**
 * What a paper tells in sentences was given during the stay ("In the emergency department you were given
 * ketorolac 30 mg IV at 9:15 PM"): a record a medicine, for a look. Its moment is the one printed among its own
 * words; where several stand there and none is called the first or the last, or none has its day, it has none.
 */
function givenInSentences(
  parts: readonly PaperPart[],
  lists: PaperLists,
  given: { stay?: PaperStay; foreign: PaperDates },
): GivenRecord[] {
  const found: GivenRecord[] = [];
  for (const part of parts) {
    if (!speaks(part) && part.kind !== "given") continue;
    const sentences = printed(part.text)
      .lines.filter((line) => part.kind !== "given" || isProse(line.text))
      .map((line) => line.text.trim())
      .join(" ")
      .split(/(?<=[.!?;])\s+(?=[\p{Lu}¿¡])/u);
    for (const source of sentences) {
      const mentions = mentionsIn(source, lists);
      const [first] = mentions;
      if (!first) continue;
      const lead = foldHead(source.slice(0, first.from));
      if (!GAVE.test(lead) || NOT_THERE.test(lead)) continue;
      const alone = mentions.length === 1;
      for (const [i, mention] of mentions.entries()) {
        // "30 mg of ketorolac": the amount before a name is that name's, and never the one's before it.
        const own = source.slice(mention.to, mentions[i + 1]?.from ?? source.length).replace(AMOUNT_OF, "");
        const before = source.slice(mentions[i - 1]?.to ?? 0, mention.from);
        // A new turn in the sentence ("…, and started lisinopril 10 mg at home") is no more of what was given.
        if (i > 0 && saidBy(before)) break;
        // The words after a pause say something else, unless they still tell how much, how or when.
        const said = own.split(ANOTHER_TURN)[0]!;
        const at = alone && i === 0 ? `${source.slice(0, mention.from)} ${said}` : said;
        if (notGiven(foldHead(said))) continue;
        const record: GivenRecord = {
          name: mention.name,
          nameRead: mention.name,
          amount: amountIn(said) ?? AMOUNT_OF.exec(before)?.[1]?.replace(/\s+/g, " "),
          route: ROUTE.exec(said)?.[0],
          every: EVERY.exec(said)?.[0],
          first: [],
          last: [],
          times: [],
          skipped: false,
          loose: true,
          source: [source],
        };
        const moments = paperMoments(at, given).filter(({ time }) => time);
        const day =
          moments.length === 1 && !moments[0]!.day && given.stay?.from && given.stay.from === given.stay.to
            ? { day: given.stay.from }
            : {};
        // With several moments and no word of which is which, none is taken as a dose.
        if (moments.length === 1) record.times.push({ ...moments[0]!, ...day });
        if (!found.some(({ name }) => name === record.name)) found.push(record);
      }
    }
  }
  return found;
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

/**
 * Moments as a person types them ("12/18 9:15 PM, 12/19 6:00 AM"), as a row's `times` holds them. A time with no
 * day takes the day of a stay of one day. `dayFirst`: the person writes 5/12 for December 5.
 */
export const momentsTyped = (text: string, stay?: PaperStay, dayFirst = false): string =>
  momentsOf(
    // As the row held them ("2026-12-18T21:15").
    text.replace(/(\d{4}-\d{2}-\d{2})T(?=\d{2}:\d{2})/g, "$1 "),
    { ...(stay && { stay }), foreign: dayFirst && "dayFirst" },
    stay?.from && stay.from === stay.to ? stay.from : undefined,
  )
    .map(momentText)
    .filter(Boolean)
    .join(" ");
