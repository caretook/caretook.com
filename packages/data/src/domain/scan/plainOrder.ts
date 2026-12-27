import type { PaperPart } from "./paperParts";
import type { ScanText } from "./scanText";
import type { ScanRow } from "./target";

import { STRENGTH_UNITS } from "../medications/medicationWords";
import { POINTS, saysChange } from "./medicationListRules";
import { foldHead } from "./pageColumns";
import { clockTimes, paperMoments } from "./paperMoment";
import { paperParts } from "./paperParts";
import { DOSE_WORDS, NO_DOSE, WHY } from "./paperSure";
import { CHANGE_WORDS, STOP_WORDS } from "./stateWords";

// Which rows of a page, read as a list or as a paper, may change a medication the group has: only one whose
// line is a plain current order, every word of it known (name, strength, form, dose, how often, what for). A
// dose a hospital gave, held or was refused, and any line with a word nobody here knows, changes nothing: the
// row stays, for the person to add or to link.

/** What tells of a dose somebody gave or didn't, and when: of `DOSE_WORDS`, none of an order's. */
const TOLD = new Set(
  `given administered yes gave received were first last started date time administrado administrada aplicado aplicada dado dada
   si completo completa dio dimos hora fecha primera ultima iv intravenous intravenously intravenosa intravenoso push bolus
   infusion drip premix bag vial january february march april may june july august september october november december
   jan feb mar apr jun jul aug sep sept oct nov dec enero febrero marzo abril mayo junio julio agosto septiembre octubre
   noviembre diciembre ene abr ago dic`.split(/\s+/),
);
const ORDER_WORDS = new Set(
  `take taking per two three citrate gluconate dinitrate cloruro d3 b12 tablets times total al days todos todas acostarse tabs caps drop qhs qam qd bid disp dispense rfl sig active activo use using apply put place inhale inhale puff puffs chew chewable dissolve swallow instill inject half whole one five six eight ten twelve
   pill pills softgel softgels gel lotion powder ointment inhaler inhalation nasal nostril nostrils eye eyes ear ears both affected
   area scalp lozenge film coated enteric strip packet dose doses hfa neb sodium potassium hcl tartrate succinate
   food meal meals breakfast lunch dinner supper water glass empty stomach without before after between while up more than max maximum
   morning mornings evening evenings night nights afternoon weekly week weeks month monthly other alternate tablespoon teaspoon tsp tbsp cucharada
   cucharadita white round otc supply takes help helps lowers lower controls control thinner bp arterial hipertension insomnia
   nerve muscle bladder prostate dementia headaches spasms sleep dormir ayunas diariamente mondays wednesdays fridays
   medication medicine name strength directions frequency route form instructions reason qty quantity refill refills rx prescribed directed
   doctor dr current active continue keep same unchanged new to only cholesterol diabetes hypertension arthritis memory mood water pill anxiety
   tome tomar toma use usar aplique aplicar inhale mastique media medio entera comida comidas alimentos desayuno almuerzo cena agua sin con antes
   despues tardes noches mananas semana semanas mes durante hasta medicamento medicina nombre concentracion indicaciones frecuencia motivo
   cantidad continuar continue siga igual nuevo nueva pastilla pastillas gotas ojo ojos
   gota aplicacion aplicaciones necesario necesidad segun colesterol azucar corazon`.split(/\s+/),
);
/** Whole turns whose words alone would not do ("if", "no", "not"). */
const TURNS =
  /\b(?:(?:if|when) needed|(?:last|date) (?:re)?filled|filled(?: on)?|start(?:ed)?(?: date| on)?|since|desde|until (?:gone|finished)|used for|indicat(?:ed|ion)(?: for)?|as instructed|do not crush or chew|(?:once|one time) (?:a|every|daily|per|each|at|in the|with|weekly|monthly|nightly)|with or without|con o sin|\d (?:or|o) \d|commonly known as|also known as|conocid[oa] como|for (?:your|high|the)|para (?:su|la|el)|status (?:active|taking)|estado activo|no changes?|sin cambios?|si (?:es |hay |lo )?(?:necesario|necesita)|do not (?:crush|chew|exceed|stop)(?: without)?|no mas de|not more than|no more than)\b/g;
const NOT_GIVEN =
  /\b(?:not (?:given|administered|taken)|refused|declined|held|withheld|omitted|missed|(?:last )?given (?=\d)|rechazad[oa]s?|omitid[oa]s?|no se (?:dio|administro))/;
/** A line over rows that says they are no list of what is taken now. */
const NOT_NOW =
  /\b(?:refused|declined|missed|held|on hold|withheld|omitted|(?:given|administered)(?! (?:daily|every|each|with|(?:at|in the|before|after) (?:bedtime|night|noon|morning|evening|afternoon|breakfast|lunch|dinner|supper|meals)))|not (?:given|taken|taking|administered)|old|previous|former|past|stopped|discontinued|last visit|were taking|before|rechazad[oa]s?|omitid[oa]s?|administrad[oa]s?|dad[oa]s|anterior(?:es)?|suspendid[oa]s?|antes)\b/;
/** What a row says of a dose that changed ("10 mg, now 40 mg"): which of the two is taken now, no word here tells. */
const CHANGED =
  /\b(?:was|now|from|chang(?:e|ed)|increased?|decreased?|raised|lowered|ahora|antes|era|cambio|cambiado|aument(?:ar|ado)|bajar)\b/g;
/** One dose alone ("oral once", "one dose"): an order for that day. */
const ONE_DOSE = /\bonce\b|\b(?:one|1|single|una) (?:dose|dosis)\b/;
/** A day with no year ("12/19"), which a half ("1/2") isn't. */
const DAY = /(?<![\d/])(?!(?:1\/[234]|2\/3|3\/4)(?!\d))\d{1,2}\/\d{1,2}(?![\d/])/;
/** A day with its year, and a time of day. */
const WHOLE_DAY = /\b\d{1,2}[/-]\d{1,2}[/-]\d{2,4}\b|\b\d{4}-\d{2}-\d{2}\b/g;
const TIME = /\d\s?[ap]\.?m\b|\d:\d{2}/i;
/** Marks a plain line has: any other ("✗", "~", "?") may say it is not taken. */
const ODD_MARK = /[^\p{L}\p{N}\p{M}\s.,;:()[\]/'’&+%\-–—•·▪◦*"#|®™]/u;
const UNIT = new RegExp(
  `\\d[\\d.,/]*\\s?-?(?:${STRENGTH_UNITS})(?![\\p{L}])(?:/\\s?\\d*\\s?\\p{L}+)?`,
  "giu",
);
/** "Dr. Ana Fictional", "Prescribed by: Ana Fictional, MD": who prescribed it is no word on the dose. */
const WHO =
  /\b(?:(?:[Pp]rescribed by|[Pp]rescriber|[Oo]rdered by|[Rr]ecetado por):?\s+(?:Dra?\.?\s+)?|Dra?\.?\s+)\p{Lu}[\p{L}'’.-]*(?:\s\p{Lu}[\p{L}'’-]+)?(?:,?\s(?:MD|DO|NP|PA|PA-C)\b)?|\b\p{Lu}[\p{L}'’.-]*\s\p{Lu}[\p{L}'’-]+,\s(?:MD|DO|NP|PA|PA-C)\b/gu;
/** A clock no home list prints: "0900", "at 1410". */
const CLOCK = /\b(?:[01]\d|2[0-3])[0-5]\d\b(?!\s*\p{L})/u;

/**
 * Whether a plain list's line, as folded, may tell of a dose given, held, ended or changed, by the words the
 * readers have: in doubt, it does. `strange`: its words that no order has.
 */
const mayTell = (said: string, strange: readonly string[]) =>
  saysChange(said) ||
  [STOP_WORDS, CHANGE_WORDS, NOT_GIVEN, NO_DOSE].some((words) => words.test(said)) ||
  said.search(CHANGED) >= 0 ||
  POINTS.test(strange.join(" ")) ||
  strange.some((word) => TOLD.has(word));

/**
 * Whether a row's printed lines hold nothing but a plain current order. `own`: the row's own name. What the row
 * says it is for is no such word: "- Missed" is read as one. `changed`: the paper's reader told old from new.
 * A whole day alone is when it was filled or started; with a time, or on a `record`, it is a dose's.
 * `list`: a plain medication list, where a word nobody knows ("ask Ana") is no reason by itself, but on a line that
 * prints a time of day or may tell of a dose (`mayTell`).
 */
export function isPlainOrder(
  source: string,
  own: string,
  knows: (word: string) => boolean = () => false,
  { changed = false, record = false, list = false } = {},
) {
  if (ODD_MARK.test(source)) return false;
  let bare = source
    .replace(UNIT, " ")
    .replace(WHO, " ")
    // "p.o. q.d." as "po qd".
    .replace(/\b(\p{L})\.(\p{L})\.(?:(\p{L})\.)?/gu, "$1$2$3 ");
  if (DAY.test(bare) || CLOCK.test(bare.replace(WHOLE_DAY, " "))) return false;
  if (!record && !TIME.test(bare)) bare = bare.replace(WHOLE_DAY, " ");
  if (paperMoments(bare).some(({ day }) => day)) return false;
  const mine = new Set(foldHead(own).split(" "));
  const said = foldHead(bare)
    .replace(changed ? CHANGED : /$^/, " ")
    .replace(TURNS, " ");
  if (ONE_DOSE.test(said)) return false;
  const strange = said
    .split(" ")
    .filter(
      (word) =>
        !!word &&
        !/^\d+(?:st|nd|rd|th)?$/.test(word) &&
        (TOLD.has(word) || !(DOSE_WORDS.has(word) || ORDER_WORDS.has(word) || WHY.has(word))) &&
        !mine.has(word) &&
        !knows(word),
    );
  return !strange.length || (list && !clockTimes(bare) && !mayTell(said, strange));
}

/** A heading that names the stay or the place, or a dose by needle or drip: a hospital's record. */
const STAY =
  /\b(?:stay|visit|hospital\w*|admission|emergency|ed|er|icu|inpatient|clinic|office|unit|procedure|surgery|sedation|recovery|infusion|today|during|estancia|estadia|visita|ingreso|urgencias?|emergencias?|hospitalizacion|clinica|consultorio|cirugia|hoy|durante)\b/;
const BY_LINE = /\b(?:iv|ivpb|im|infusion|infusion iv)\b/;
/** Orders for the stay, whichever kind of part they were taken for. */
const STAY_ORDERS = /^(?:inpatient|hospital|ed|er|icu) (?:orders?|medic\w+|meds)\b/;
/**
 * Whether a part of doses given is a hospital's. A home aide's sheet has the same headings ("Medication
 * Administration Record", "Meds given at bedtime") over what is taken every day: it names no stay and no day.
 */
const isRecord = ({ kind, heading, text }: PaperPart) =>
  STAY_ORDERS.test(foldHead(heading)) ||
  (kind === "given" &&
    (STAY.test(foldHead(heading)) ||
      text.lines.some(
        (line) => BY_LINE.test(foldHead(line.text)) || paperMoments(line.text).some(({ day }) => day),
      )));

/** The rows, each `told` whose line is no plain current order, or stands in a hospital's record. */
export function markTold<Key extends string>(
  rows: readonly ScanRow<Key>[],
  text: ScanText,
  knows: (word: string) => boolean,
  /** The page's parts, where its reader has cut them. */
  cut?: readonly PaperPart[],
): ScanRow<Key>[] {
  if (!rows.length) return [];
  const lines = text.lines.map((line) => foldHead(line.text));
  // A list seldom has a record's words: only then is it cut into its parts.
  const record =
    /\b(?:given|gave|administ\w*|received|inpatient|hospital|sedation|orders?|dad[oa]s?|recibi\w*)\b/;
  const records = lines.some((line) => record.test(line));
  const there = records
    ? (cut ?? paperParts(text))
        // A paper's reader has parted what was given from what is for home, the same medicine in both.
        .filter((part) => (cut ? STAY_ORDERS.test(foldHead(part.heading)) : isRecord(part)))
        .flatMap((part) => part.text.lines.map((line) => foldHead(line.text)))
    : [];
  const taken = new Set(rows.flatMap((row) => row.source.split("\n").map(foldHead)));
  const inRow = (line: string) => taken.has(line) || rows.some((row) => foldHead(row.source).includes(line));
  /** Whether the nearest line over a row that is no row's says its rows are not taken now. */
  const underOld = (source: string) => {
    const first = foldHead(source.split("\n")[0] ?? "");
    let at = lines.findIndex((line) => !!line && (line === first || first.startsWith(line)));
    while (--at >= 0) if (lines[at] && !inRow(lines[at]!)) return NOT_NOW.test(lines[at]!);
    return false;
  };
  return rows.map((row) => {
    const { name, nameRead, part, said, was } = row.reading.values as Partial<Record<string, string>>;
    // A line with no name is no entry's.
    if (part === "given" || !(name || nameRead)) return row;
    const words = [name, nameRead].flatMap((one) => foldHead(one ?? "").split(" ")[0] || []);
    const source = foldHead(row.source);
    const under = lines.lastIndexOf(foldHead(row.source.split("\n").at(-1) ?? ""));
    if (
      there.some((line) => words.some((word) => line.includes(word)) && source.includes(line)) ||
      // What became of the dose may stand on the line under it, or in the next cell.
      (under >= 0 &&
        !text.lines[under + 1]?.text.includes("?") &&
        NOT_GIVEN.test((lines[under + 1] ?? "").split(" ").slice(0, 4).join(" "))) ||
      underOld(row.source) ||
      !isPlainOrder(row.source, [name, nameRead?.split(" ")[0]].join(" "), knows, {
        changed: said === "change" || !!was,
        record: records,
        // A page with a record's words is read as strictly as a paper, though it is read as a list.
        list: !cut && !records,
      })
    )
      return { ...row, told: true as const };
    return row;
  });
}
