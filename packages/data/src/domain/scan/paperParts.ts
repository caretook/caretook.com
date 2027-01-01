import type { PageRow } from "./pageRows";
import type { ScanLine, ScanText } from "./scanText";

import { foldHead } from "./pageColumns";
import { pageRows } from "./pageRows";
import { STRENGTH_UNITS } from "../medications/medicationWords";
import { paperMoments } from "./paperMoment";
import { headsOrders, isTicked, ledByBox, medicineTable, NO_CHOICE } from "./paperTables";

// A paper from a visit or a hospital stay (discharge instructions, an after-visit summary, a doctor's orders)
// cut into its parts by its headings, before anything in it is read. Each part then goes to the reader that
// knows it, and a part nobody knows goes to none: a leaflet's medicines are no medicines of the person's.

/** What a part of a paper holds. `other`: nothing any reader reads (advice, a leaflet, legal text). */
export type PaperPartKind =
  | "visit"
  | "homeMedicines"
  | "medicineChanges"
  | "given"
  | "followUp"
  | "careTeam"
  | "diagnoses"
  | "allergies"
  | "other";

/** What a paper says to do with a medicine. */
/** `hold`: not taken for now, and not stopped for good. */
export type PaperSaid = "new" | "continue" | "change" | "stop" | "hold";

/**
 * One part: its heading as printed (none for what stands before the first), and its lines, the heading's own
 * left out. `said`: what a heading of changes says of every medicine under it ("STOP taking"). `loose`: a table
 * of medicines under a heading that speaks of medicines in general, so its rows are never sure; or what comes next
 * under a heading that may hold other things too ("Plan", "What happens next"), so no more are those.
 */
export type PaperPart = {
  kind: PaperPartKind;
  heading: string;
  text: ScanText;
  said?: PaperSaid;
  loose?: true;
  /** A stay's orders: an order is no dose, so only a row that says itself it was given is one. */
  orders?: true;
  /** The lines that stood behind an empty box, which is gone from them. */
  empty?: readonly string[];
  /** The lines that stood behind a ticked one. */
  ticked?: readonly string[];
  /** The paper ticks boxes somewhere: an empty one is then a no. */
  ticks?: true;
};

const MEDS = "(?:medications?|medicines?|meds|prescriptions?)";
const MEDS_ES = "(?:medicamentos?|medicinas?|recetas?)";
const THESE = "(?: these| this| the following| estos| estas| los siguientes| las siguientes)?";

const STAY_ORDERS =
  /^(?:(?:active |all |current )?(?:inpatient|hospital|in hospital|icu|ed|er|emergency department) (?:\w+ )?orders(?: .*)?|(?:\w+ )?orders (?:during|while|for) (?:this |the |your )?(?:in the |hospital )?(?:stay|hospital|admission|hospitalization|visit)|ordenes (?:\w+ )?(?:hospitalarias|durante (?:la|su) (?:estancia|hospitalizacion|internacion)))$/;

/** The headings known, as folded (`foldHead`) and without a leading "your": the first that fits names the part. */
const KNOWN: readonly (readonly [PaperPartKind, RegExp, PaperSaid?])[] = [
  // What the paper says to do, said of every medicine under the heading.
  [
    "medicineChanges",
    new RegExp(
      `^(?:(?:start|begin)(?: taking)?${THESE}(?: new)?(?: ${MEDS})?|new ${MEDS}(?: to (?:start|take))?|${MEDS} to start)$`,
    ),
    "new",
  ],
  [
    "medicineChanges",
    new RegExp(
      `^(?:(?:empiece|comience|empezar|comenzar|inicie|iniciar)(?: a tomar)?${THESE}(?: ${MEDS_ES})?|${MEDS_ES} nuev[oa]s|nuev[oa]s ${MEDS_ES})$`,
    ),
    "new",
  ],
  [
    "medicineChanges",
    new RegExp(
      `^(?:(?:stop|do not take|don t take|quit|hold|pause|discontinue|do not (?:restart|resume)|(?:you )?no longer (?:take|need))(?: taking)?${THESE}(?: ${MEDS})?|${MEDS} (?:to stop|stopped|discontinued|on hold|to hold|held|you should stop(?: taking)?)|(?:stopped|discontinued|held) ${MEDS})$`,
    ),
    "stop",
  ],
  [
    "medicineChanges",
    new RegExp(
      `^(?:(?:deje de tomar|dejar de tomar|suspenda|suspender|no tome|no tomar)${THESE}(?: ${MEDS_ES})?|${MEDS_ES} (?:suspendid[oa]s|descontinuad[oa]s))$`,
    ),
    "stop",
  ],
  [
    "medicineChanges",
    new RegExp(
      `^(?:change(?: how you take)?${THESE}(?: ${MEDS})?|(?:changed|change in) (?:${MEDS}|doses?)|${MEDS} (?:to change|changed|with (?:a )?(?:new|changed) doses?))$`,
    ),
    "change",
  ],
  [
    "medicineChanges",
    new RegExp(
      `^(?:(?:cambie|cambiar)(?: la forma de tomar| como toma)?${THESE}(?: ${MEDS_ES})?|${MEDS_ES} (?:modificad[oa]s|con cambios|cambiad[oa]s))$`,
    ),
    "change",
  ],
  [
    "medicineChanges",
    new RegExp(
      `^(?:(?:continue|keep)(?: taking)?${THESE}(?: ${MEDS})?|${MEDS} to (?:continue|keep taking)|(?:unchanged|continued) ${MEDS})$`,
    ),
    "continue",
  ],
  [
    "medicineChanges",
    new RegExp(
      `^(?:(?:continue|continuar|siga|seguir) (?:tomando|con)${THESE}(?: ${MEDS_ES})?|${MEDS_ES} (?:sin cambios|que continuan))$`,
    ),
    "continue",
  ],
  // Changes told in sentences: each says its own.
  [
    "medicineChanges",
    new RegExp(
      `^(?:${MEDS} changes|what changed|changes to (?:your )?${MEDS}|cambios en (?:sus |los |las )?${MEDS_ES})$`,
    ),
  ],
  [
    "given",
    new RegExp(
      `^(?:${MEDS} (?:given|administered|received)(?: .*)?|${MEDS} you (?:received|were given)(?: .*)?|medication administration(?: record| summary)?|given in the (?:hospital|emergency department|ed)|(?:hospital|inpatient|ed) ${MEDS}(?: given)?)$`,
    ),
  ],
  // What a hospital ordered for the stay is the hospital's: none of it is a medicine for home, or one stopped there.
  ["given", STAY_ORDERS],
  [
    "given",
    new RegExp(
      `^(?:${MEDS_ES} (?:administrad[oa]s|recibid[oa]s|dad[oa]s)(?: .*)?|${MEDS_ES} que recibio(?: .*)?)$`,
    ),
  ],
  [
    "homeMedicines",
    new RegExp(
      `^(?:(?:(?:discharge|home|current|active|updated|prior to admission|regular|usual|daily|other) )*${MEDS}(?: list| reconciliation| orders| summary| schedule)?(?: after today| to take at home| at discharge| at home| for home)?|${MEDS} (?:you should|to) take(?: at home)?|what ${MEDS} (?:you should|to) take(?: at home)?|(?:what to )?take (?:at|when you (?:get|are)) home|(?:to|for) (?:take )?(?:at )?home|take these ${MEDS}|${MEDS} you (?:took|were taking|take) (?:before|prior to) (?:admission|your stay|coming in))$`,
    ),
  ],
  // Whether to take these is what the person is to ask: never sure, and never lost.
  [
    "homeMedicines",
    new RegExp(
      `^(?:ask|talk to|check with|pregunte a|consulte (?:a|con)) (?:\\w+ ){1,4}(?:about|before taking|sobre|antes de tomar)${THESE}(?: (?:other |otros |otras )?(?:${MEDS}|${MEDS_ES}))?$`,
    ),
  ],
  [
    "homeMedicines",
    new RegExp(
      `^(?:(?:lista de |plan de )?${MEDS_ES}(?: al alta| de alta| al egreso| para (?:tomar en )?(?:la )?casa| actuales| en casa)?|(?:para )?tomar en (?:la )?casa|tratamiento (?:al|de) (?:egreso|alta)|tratamiento ambulatorio)$`,
    ),
  ],
  [
    "followUp",
    /^(?:follow up(?: appointments?| visits?| care| instructions)?|(?:next|upcoming|future|scheduled) (?:appointment|visit)s?|appointments?(?: to (?:make|schedule)| and (?:follow up|tests?|visits|referrals))?|(?:tests?|visits) and appointments|what s next|next steps|seguimiento|citas?(?: de seguimiento| programadas| proximas| y controles)?|proximas citas|controles(?: y citas)?|proximos pasos)$/,
  ],
  [
    "careTeam",
    /^(?:(?:care|treatment|health ?care) team|(?:providers|doctors)(?: you saw| seen)?|who (?:you saw|cared for you)|equipo (?:de atencion|medico|de cuidado|tratante)(?: medica)?|medicos|proveedores)$/,
  ],
  [
    "diagnoses",
    /^(?:(?:discharge |final |primary |principal |visit |new )?diagnos[ie]s(?: .*)?|problem list|(?:new )?conditions|diagnosticos?(?: de alta| de egreso| de ingreso| principal(?:es)?)?)$/,
  ],
  [
    "allergies",
    /^(?:(?:drug |medication )?allerg(?:y|ies)(?: and reactions)?|alergias(?: a medicamentos)?)$/,
  ],
  [
    "visit",
    /^(?:(?:emergency department |emergency room |ed |er |hospital |inpatient |patient )?(?:discharge|after visit|aftercare|after care|visit|encounter|admission)(?: care)? (?:instructions|summary|information|details|paperwork|papers)|(?:doctor s |physician s |provider s |physician |nursing |medical |provider )?orders(?: and requisitions)?|(?:[a-z]+ )?(?:office|clinic|outpatient|telehealth|video) visit (?:summary|notes?|report)|hospital stay|about (?:your |this )?(?:stay|visit)|stay|admission and discharge)$/,
  ],
  [
    "visit",
    /^(?:(?:instrucciones|resumen|informe|hoja|indicaciones) (?:de|del|al|de la|de su|para el) (?:alta|visita|consulta|egreso)(?: hospitalaria| medica)?|epicrisis|ordenes(?: medicas| del medico)?|(?:informacion|datos) de (?:la visita|la hospitalizacion|ingreso|la estancia)|estancia(?: hospitalaria)?)$/,
  ],
];

/** Headings over what comes next that hold as much else: what is read under one is offered, never sure. */
const MAY_FOLLOW =
  /^(?:visits|what (?:(?:happens|comes|to do|will happen) )?next|coming up(?: for .*)?|what happens after(?: today| this| your (?:visit|stay))?|where we go from here|(?:things )?(?:for you )?(?:still |left )?to do(?: list| next| at home)?|to be (?:booked|scheduled|arranged)|(?:still open|not done yet)(?: when .*)?|tests? (?:ordered|to (?:do|schedule|have))|(?:care |treatment )?plan(?: (?:and )?orders| of care| for you)?|(?:que|lo que) (?:sigue|viene)(?: ahora)?|(?:cosas (?:por|que|para) hacer|por hacer|pendientes?)|visitas|plan(?: a seguir| de cuidados?)?)$/;
/** "Stop taking" before a reaction is still a stop: these alone may say an allergy. */
const NOT_TO_TAKE = /^(?:do not|don t|never|no) (?:take|tom\w+)\b/;
/** What a medicine did to somebody, said in brackets after its name: what not to take is then an allergy. */
const REACTED =
  /\([^)]*\b(?:rash|hives?|itch\w*|flush\w*|swell\w*|swollen|seizures?|anaphyla\w*|throat|trouble breathing|vomit\w*|nausea|reaction|sarpullido|ronchas|urticaria|picaz[oó]n|hinchaz[oó]n|convulsi\w*|anafila\w*|reacci[oó]n)\b[^)]*\)/iu;

/** A heading is a few words, never a sentence. */
const HEADING_WORDS = 8;
/** Print this much taller than the paper's usual is a heading's. */
const TALLER = 1.12;
/** How many rows at each end of a page may be its head or foot. */
const END_ROWS = 3;

const PAGE_NUMBER = /^(?:page|pagina|pag|pg)? ?# ?(?:of|de|\/)? ?#?$/;

const median = (numbers: readonly number[]) =>
  [...numbers].sort((a, b) => a - b)[Math.floor(numbers.length / 2)] ?? 0;

/** A row as compared between pages: folded, every number the same. */
const likeness = (text: string) => foldHead(text).replace(/\p{N}+/gu, "#");

/** A heading as matched: folded, with no "your" before it and no colon's rest after it. */
const asHeading = (text: string) =>
  foldHead(text).replace(/^(?:your|the|my|sus|su|tus|tu|mis|los|las|el|la) /, "");

type Known = { kind: PaperPartKind; said?: PaperSaid; loose?: true };

/**
 * What was given today or during the stay, said by its place and no word of medicines ("Done in the office",
 * "Given during today's infusion", "Treatment in clinic"), and the lists of a sedation or an operation: those
 * are never for home. As folded, with no number in it (a line of one giving has its time).
 */
const PLACE_GIVEN =
  "(?:clinic|office|hospital|ed|er|emergency|visit|stay|infusions?|procedures?|surgery|operation|recovery|sedation|anesthesia|appointment|unit|urgent care|treatment|dialysis|admission|today)";
const PLACE_GIVEN_ES =
  "(?:consultorio|clinica|hospital|urgencias|emergencias|guardia|consulta|visita|estancia|infusion|procedimiento|cirugia|sedacion|anestesia|sala|ingreso|hospitalizacion|hoy)";
/** Medicines as a clinic hands them over: a prescription given to somebody is one to take. */
const GOT = "(?:medications?|medicines?|meds|drugs?)";
const GIVEN_THERE: readonly RegExp[] = [
  new RegExp(
    `^(?:(?:${MEDS}|treatments?|injections?|what (?:we|you)(?: were)?|we)(?: we| you)?(?: were)? )?(?:done|given|gave you|administered|received|used|provided)(?: to you)?(?: (?:in|at|during|for|by|with))?\\b.*\\b${PLACE_GIVEN}\\b`,
  ),
  new RegExp(`^(?:treatments?|injections?|infusions?|${MEDS}) (?:in|at|during) .*\\b${PLACE_GIVEN}\\b`),
  new RegExp(`^today s (?:treatments?|infusions?|injections?|shots?)\\b`),
  // "What we gave you", "Meds you got here", "While you were here you received": the giving itself says it.
  new RegExp(
    `^(?:${GOT}|what|treatments?|shots?|injections?|vaccines?|doses?)(?: that)?(?: (?:we|you|you ve|we ve|the \\w+|were|was|have|had|been))* (?:gave|got|had|received|given|administered)(?: (?:you|to you|here|today|tonight|now|already))*$`,
  ),
  new RegExp(
    `^(?:during|in|at|while|before|today|here)\\b.* (?:you|we|were) (?:were )?(?:received|given|got|gave(?: you)?|had|administered)$`,
  ),
  /^(?:shots?|injections?|vaccines?|immunizations?)(?: and \w+)?(?: (?:today|this visit|here))?$/,
  /^(?:(?:lo que|medicinas que|medicamentos que) )?(?:le|se le) (?:dimos|dieron|dio|pusimos|pusieron|aplicamos|aplico|administro|administramos)(?: (?:hoy|aqui|durante .*|en .*))?$/,
  /^(?:lo que|medicinas que|medicamentos que) (?:recibio|le toco)(?: (?:hoy|aqui))?$/,
  /^(?:inyecciones|vacunas)(?: (?:de )?(?:hoy|puestas|aplicadas))?$/,
  new RegExp(
    `^(?:sedation|anesthesia|procedure|infusion|recovery(?: room)?|pre ?op(?:erative)?|intra ?op(?:erative)?|operating room|emergency(?: room| department)?|clinic|in clinic|in office)(?: and \\w+)? (?:${MEDS}|treatments?|drugs)\\b`,
  ),
  new RegExp(
    `^(?:(?:${MEDS_ES}|tratamientos?|lo que) )?(?:aplicad|administrad|dad|recibid|usad|utilizad|puest)[oa]s? .*\\b${PLACE_GIVEN_ES}\\b`,
  ),
  new RegExp(
    `^(?:tratamientos?|${MEDS_ES}) (?:en|durante) (?:el |la |su )?(?:consultorio|clinica|hospital|urgencias|emergencias|sala|consulta|procedimiento|cirugia)\\b`,
  ),
  new RegExp(`^${MEDS_ES} (?:de|para) (?:la )?(?:sedacion|anestesia|infusion|cirugia)\\b`),
];
/** What was done, medicines among it: a line of it that names none is no row. */
const DONE = /^(?:what we did(?: for you)?(?: today)?|lo que hicimos(?: por usted)?(?: hoy)?)$/;
/** Medicines to take or fetch, whatever place a heading also names. */
const FOR_HOME = /\b(?:home|pharmacy|take|casa|farmacia|tomar)\b/;
const givenThere = (folded: string) =>
  !/\p{N}/u.test(folded) && !FOR_HOME.test(folded) && GIVEN_THERE.some((pattern) => pattern.test(folded));

/** What may follow a heading's own words and say nothing of what kind it is: where, when, for whom. */
const TAIL =
  / (?:as of|sent to|for (?:this|your)|from (?:this|your)|during|while|at (?:this|your)|on \d|durante|en (?:el|la|su)) .*$/;
const TAIL_SAID: readonly (readonly [PaperSaid, RegExp])[] = [
  [
    "stop",
    /\b(?:stop(?:ped|ping)?|do not take|don t take|not to take|no longer|discontinu\w*|hold|held|on hold|avoid|quit|removed?|dej[ea]r?|suspend\w*|no tom[ea]r?|ya no|descontinu\w*|retirad[oa]s?|evit[ea]r?)\b/,
  ],
  ["continue", /\b(?:keep taking|continue|siga|continue tomando)\b/],
  ["change", /\b(?:change|new dose|cambie|dosis nueva)\b/],
  ["new", /\b(?:start|begin|new|empiece|comience|nuev[oa]s?)\b/],
];

/** A heading that is one word of what to do, and after a dash the same in a sentence ("NEW - start taking these"). */
const LEADS: readonly (readonly [PaperSaid, RegExp])[] = [
  ["stop", /^(?:stop(?:ped)?|hold|on hold|discontinued?|suspender|suspendid[oa]s?|dejar)$/],
  [
    "continue",
    /^(?:no changes?|continue|unchanged|same|keep|resume|sin cambios?|continuar|igual(?:es)?|seguir)$/,
  ],
  ["change", /^(?:changed?|different|cambi(?:ar|o|os|ad[oa]s?)|modificad[oa]s?)$/],
  ["new", /^(?:new|start|nuev[oa]s?|empezar|iniciar)$/],
];
const TAKES = /\b(?:tak(?:e|ing)|these|them|tom(?:e|ar|ando)|est[ao]s)\b/;

/**
 * The heading these words are, or null. What stands in brackets or after a dash names no kind: after a dash it
 * may still say what to do with every medicine under it ("… BEFORE ADMISSION - KEEP TAKING").
 */
const known = (text: string): Known | null => {
  const [main, ...after] = text.replace(/\([^)]*\)/g, " ").split(/\s[-–—]\s/);
  const whole = asHeading(main ?? "");
  if (whole.split(" ").length <= HEADING_WORDS && (DONE.test(whole) || givenThere(whole)))
    return { kind: "given" };
  const lead = LEADS.find(([, words]) => words.test(whole))?.[0];
  if (lead && after.length && TAKES.test(foldHead(after.join(" "))))
    return { kind: "medicineChanges", said: lead };
  const folded = whole.replace(TAIL, "");
  if (!folded || folded.split(" ").length > HEADING_WORDS) return null;
  const found = KNOWN.find(([, pattern]) => pattern.test(folded));
  if (!found)
    return MAY_FOLLOW.test(asHeading(folded.replace(/^\d{1,2} /, "")))
      ? { kind: "followUp", loose: true }
      : null;
  const tail = foldHead(after.join(" "));
  // A heading over medicines that says anywhere to stop them is one of stopping, whatever else it says.
  const told =
    found[0] !== "homeMedicines"
      ? undefined
      : TAIL_SAID[0]![1].test(folded)
        ? ("stop" as const)
        : tail
          ? TAIL_SAID.find(([, words]) => words.test(tail))?.[0]
          : undefined;
  if (told) return { kind: "medicineChanges", said: told };
  return { kind: found[0], ...(found[2] && { said: found[2] }) };
};

/**
 * What a heading nobody knows word for word is all the same, by a word it holds: the first that fits. Only for a
 * row set off as a heading, for these words stand in ordinary lines too.
 */
const BY_WORD: readonly (readonly [PaperPartKind, RegExp])[] = [
  ["allergies", /\b(?:allerg(?:y|ies)|alergias?)\b/],
  [
    "given",
    new RegExp(
      `\\b(?:${MEDS}|${MEDS_ES}|dos[ie]s)\\b.*\\b(?:administ\\w+|given|received|recibid[oa]s|dad[oa]s)\\b|\\b(?:administ\\w+|given|received)\\b.*\\b(?:${MEDS}|${MEDS_ES}|doses)\\b`,
    ),
  ],
  ["homeMedicines", new RegExp(`\\b(?:${MEDS}|${MEDS_ES}|tratamiento)\\b`)],
  ["followUp", /\b(?:follow up|appointments?|citas?|seguimiento|controles)\b/],
  ["diagnoses", /\b(?:diagnos[ie]s|diagnosticos?|what we treated|problems|conditions|padecimientos?)\b/],
  [
    "visit",
    /\b(?:discharge|going home|transfer|egreso|alta|after visit|admission|ingreso)\b.*\b(?:instructions|summary|sheet|orders|papers|packet|information|hospitalari[oa])\b|\b(?:instructions|summary|sheet|orders|hoja|resumen|informe|instrucciones|indicaciones)\b.*\b(?:discharge|going home|transfer|egreso|alta|after visit|admission|ingreso)\b/,
  ],
  ["careTeam", /\b(?:team|contacts?|doctors|providers|who (?:took care|cared)|medicos|equipo|contactos?)\b/],
];
/** A heading over what a leaflet says of medicines, not over the person's own. */
const ABOUT =
  /\b(?:side effects?|about|information|safety|tips|how to|storing|storage|questions|why|learn|brought|bring(?:ing)?|traid[oa]s|traer|efectos|informacion|sobre|como|consejos|preguntas)\b/;

/** "How to take your medicines" stands over the person's own. */
const OWN =
  /\bhow (?:and when )?to (?:take|use) (?:your|these|my|each)\b|^(?:ask|talk to|check with|pregunte a|consulte (?:a|con)) (?:\w+ ){1,4}(?:about|sobre) (?:these|estos|estas)\b/;
export const isAbout = (heading: string) => ABOUT.test(foldHead(heading).replace(OWN, " "));

/** The kind a set-off heading's words give it, or null. */
const byWord = (text: string): Known | null => {
  const folded = asHeading(text.replace(/\([^)]*\)/g, " ")).replace(OWN, "take");
  const kind =
    BY_WORD.find(([, words]) => words.test(folded))?.[0] ??
    (/^(?:to )?take (?:\w+ ){0,2}(?:at )?home$|^(?:para )?tomar (?:\w+ ){0,2}casa$/.test(folded)
      ? ("homeMedicines" as const)
      : undefined);
  if (!kind) return null;
  if (kind !== "homeMedicines") return kind === "given" && ABOUT.test(folded) ? null : { kind };
  if (ABOUT.test(folded)) return null;
  const said = TAIL_SAID.find(([, words]) => words.test(folded))?.[0];
  return said ? { kind: "medicineChanges", said } : { kind };
};

/** Whether a heading is one some rule here knows, by its words or by one word of it. */
export const isKnownHeading = (heading: string) => !!(known(heading) ?? byWord(heading));

/** One row of a page, with the lines it was made of as they came. */
type Row = { lines: ScanLine[]; text: string; page: number; tall: number; placed?: PageRow; again?: true };

/** The paper's rows, page by page, in the order each page is read. */
function rowsOf(text: Pick<ScanText, "lines">): Row[][] {
  const lines = text.lines.filter((line) => line.text.trim());
  const pages = new Map<number, ScanLine[]>();
  for (const line of lines) pages.set(line.page ?? 0, [...(pages.get(line.page ?? 0) ?? []), line]);
  const placed = lines.every((line) => line.box);
  return [...pages.entries()]
    .sort(([a], [b]) => a - b)
    .map(([page, own]) =>
      placed
        ? pageRows({ lines: own }).map((row: PageRow) => ({
            lines: row.cells,
            text: row.text,
            placed: row,
            page,
            tall: Math.max(...row.cells.map((cell) => cell.box?.height ?? 0)),
          }))
        : own.map((line) => ({ lines: [line], text: line.text.trim(), page, tall: 0 })),
    );
}

/**
 * The pages without what each repeats at an end: a head, a foot, a page's number. A row is one when a row like
 * it (its numbers aside) stands at the same end of another page; a page's number alone is one on any page.
 */
function withoutEnds(pages: readonly Row[][]): Row[][] {
  const ends = (rows: readonly Row[]) => ({
    head: rows.slice(0, END_ROWS).map(({ text }) => likeness(text)),
    foot: rows.slice(-END_ROWS).map(({ text }) => likeness(text)),
  });
  const all = pages.map(ends);
  // An hour is a dose's as easily as a print's: a cell's last time at two pages' feet ("12/18 2205", "12/20
  // 0610") is no foot. A row with one repeats only where the other page prints it the same, to the minute.
  /** A print's line without its page's number ("Printed 12/20/2026 06:10 1 of 2"). */
  const count = new RegExp(`\\s\\d{1,3}\\s?(?:of|de)\\s?${pages.length}$`, "i");
  const stamp = (text: string) => text.trim().replace(count, "");
  const repeats = ({ text }: Row, end: "head" | "foot", page: number) => {
    const like = likeness(text);
    const exact = !/\b(?:page|pagina|pag)\b/.test(like) && paperMoments(text).some(({ time }) => time);
    return (
      !!like &&
      pages.some((other, at) => {
        if (at === page) return false;
        if (!exact) return all[at]![end].includes(like);
        const rows = end === "head" ? other.slice(0, END_ROWS) : other.slice(-END_ROWS);
        return rows.some((row) => stamp(row.text) === stamp(text));
      })
    );
  };
  const isHead = (row: Row) => {
    const kind = (known(row.text) ?? byWord(row.text))?.kind;
    // Whatever else speaks of doses or medicines, or closes with a colon, may turn what stands under it.
    return (
      kind === "homeMedicines" ||
      kind === "medicineChanges" ||
      kind === "given" ||
      (row.lines.length === 1 && !DOSE.test(row.text) && MAY_HEAD.test(foldHead(row.text)))
    );
  };
  return pages.map((rows, page) =>
    rows.flatMap((row, at) => {
      if (!isHead(row)) return drops(row, at, rows, page) ? [] : [row];
      const like = likeness(row.text);
      const again = at < END_ROWS && all.slice(0, page).some(({ head }) => head.includes(like));
      return [again ? { ...row, again: true as const } : row];
    }),
  );
  function drops(row: Row, at: number, rows: readonly Row[], page: number): boolean {
    const like = likeness(row.text);
    const atHead = at < END_ROWS;
    const atFoot = at >= rows.length - END_ROWS;
    // A heading of medicines and a medicine with its dose are the paper's own, on however many pages they stand:
    // under a dropped "STOP taking", what to stop would read as what to take.
    if (DOSE.test(row.text)) return false;
    // "2100" and "21:00" are a cell's last time as easily, and no page has such a number.
    const hour = paperMoments(row.text, { bare: true }).some(({ time }) => time);
    if ((atHead || atFoot) && !hour && PAGE_NUMBER.test(like) && like.includes("#")) return true;
    // A foot that ends with the page's number is one whatever stands before it.
    if (atFoot && /(?:page|pagina|pag) # (?:of|de) #$/.test(like)) return true;
    return (atHead && repeats(row, "head", page)) || (atFoot && repeats(row, "foot", page));
  }
}

/** A table's column headings, read as one line. */
const COLUMN_WORDS =
  /^(?:(?:medications?|medicines?|drugs?|name|dose|strength|route|time|date|given|frequency|how to take|directions?|reason|medicamentos?|medicinas?|dosis|via|hora|fecha|administrad[oa]|indicaciones|como tomar)(?: |$)){2,}$/;

/** Words of a line printed page after page that may head what stands under it, and are no hospital's name. */
const MAY_HEAD =
  /\b(?:dos[ei]s?|dosis|medications?|medicines|meds|prescriptions?|drugs|refused|declined|held|missed|stop(?:ped)?|not (?:given|taken)|medicamentos?|medicinas|recetas?|rechazad[oa]s?|suspendid[oa]s?|no (?:dad|administrad)[oa]s?)\b/;

const isCapitals = (text: string) => {
  const letters = text.replace(/[^\p{L}]/gu, "");
  return letters.length >= 4 && letters === letters.toUpperCase() && letters !== letters.toLowerCase();
};

/**
 * Whether a row nobody knows is a heading all the same: alone on its line, a few words and no sentence, and set
 * off as a heading is (taller print, capitals on a paper not printed in them, a colon at its end).
 */
function looksLikeHeading(row: Row, usual: number, capitals: boolean): boolean {
  if (row.lines.length !== 1) return false;
  const text = row.text.trim();
  const words = text.split(/\s+/);
  if (words.length > HEADING_WORDS || !/\p{L}{3}/u.test(text) || /[.,;!?]$/.test(text)) return false;
  if (usual > 0 && row.tall >= TALLER * usual) return true;
  if (/\p{N}/u.test(text)) return false;
  return /:$/.test(text) || (capitals && isCapitals(text) && words.length >= 2);
}

/** A few words of medicines in no larger print than the rest, right over a medicine or a table of them. */
function overMedicines(row: Row, next: Row | undefined): boolean {
  if (row.lines.length !== 1 || !next || !/^\p{Lu}/u.test(row.text)) return false;
  const words = row.text.trim().split(/\s+/);
  if (words.length > 6 || /\p{N}|[.,;!?]$/u.test(row.text)) return false;
  if (!byWord(row.text) && !FOR_HOME.test(foldHead(row.text))) return false;
  return (!!next.placed && !!medicineTable(next.placed)) || DOSE.test(next.text);
}

const ONLY_DAY = /^\d{1,4}[-/.\s](?:\d{1,2}|\p{L}{3,9})[-/.\s]\d{2,4}(?:\s+(?:intent|request|order)\w*)?$/iu;
/** A known heading with its part's first words after a colon ("Follow-up: see Dr. Reyes in a week"). */
function headed(row: Row): (Known & { heading: string; rest: ScanLine | null }) | null {
  if (row.lines.length !== 1) return null;
  const whole = known(row.text);
  if (whole) return { ...whole, heading: row.text.trim().replace(/:$/, ""), rest: null };
  const at = row.text.indexOf(":");
  if (at < 0) return null;
  const [head, rest] = [row.text.slice(0, at), row.text.slice(at + 1).trim()];
  const first = known(head);
  // "Start: 14-Mar-2031" is a day something begins on, over no medicine.
  if (!first || !rest || first.loose || (first.said && ONLY_DAY.test(rest))) return null;
  if (NOT_TO_TAKE.test(asHeading(head)) && REACTED.test(rest))
    return { kind: "allergies", heading: head.trim(), rest: { ...row.lines[0]!, text: rest } };
  return { ...first, heading: head.trim(), rest: { ...row.lines[0]!, text: rest } };
}

const DOSE = new RegExp(`\\d[\\d.,/]*(?:-\\d[\\d.,/]*)?\\s?(?:${STRENGTH_UNITS})(?![\\p{L}])`, "iu");
/** How many rows under a medicine its own choices may start. */
const CHOICES_UNDER = 3;
/** What a choice says, as a line that opens with what to do says it (`LED` in paperMedicines.ts). */
const LED_AS: readonly (readonly [string, RegExp])[] = [
  ["STOP", /^(?:stop|do not take|hold|discontinue|suspend|dejar|no tomar)/],
  ["CONTINUE", /^(?:keep|continu|resume|restart|same|no change|reanud|seguir|igual)/],
  ["CHANGE", /^(?:chang|increase|decrease|cambi)/],
  ["START", /^/],
];
const ledAs = (choice: string) => LED_AS.find(([, words]) => words.test(foldHead(choice)))![0];

/** A row with a cell more, that says no one of its choices is ticked. */
function leftOpen(row: Row): Row {
  if (row.lines.some(({ text }) => text === NO_CHOICE)) return row;
  const last = row.lines.at(-1)!;
  const { box } = last;
  const mark: ScanLine = {
    ...last,
    text: NO_CHOICE,
    ...(box && { box: { ...box, x: box.x + box.width + 2 * box.height, width: box.height } }),
  };
  return { ...row, lines: [...row.lines, mark] };
}

/**
 * The rows with what a box before their words says settled, before any heading is looked for ("[ ] Start: …" is
 * no heading). A ticked choice opens its line as a printed word would, and `chosen` says the line is a
 * medicine's. An unticked one is no row at all where the paper ticks others; where it ticks none, nobody knows
 * what the boxes mean, and the row says so (`NO_CHOICE`). A box and its choice alone are said of the medicine
 * over them; with a colon, of what stands under them.
 */
type Settled = Row & { chosen?: true; empty?: true; ticked?: true };
function boxesSettled(rows: readonly Row[], usual: number): Settled[] {
  const boxes = rows.map((row) => ledByBox(row.lines));
  if (!boxes.some(Boolean)) return [...rows];
  const ticks = rows.some((row) => isTicked(row.text));
  const out: Settled[] = [];
  const leftOf = (row: Row) => row.lines[0]?.box?.x;
  // What an unticked line leaves behind it: its wrapped words, or, where it leads, all to the next box.
  let under: { from: Row; leads: boolean } | null = null;
  let group: { at: number; ticked: string[] } | null = null;
  // Under a table's head a choice stays a cell of its own, in its column.
  let table = false;
  const endGroup = () => {
    if (group) {
      const row = out[group.at]!;
      const [said] = group.ticked;
      if (group.ticked.length === 1) {
        const [first, ...others] = row.lines;
        const lines = [{ ...first!, text: `${first!.text.trim()} (${ledAs(said!)})` }, ...others];
        out[group.at] = { ...row, lines, text: lines.map(({ text }) => text.trim()).join(" ") };
      } else out[group.at] = leftOpen(row);
    }
    group = null;
  };
  rows.forEach((row, i) => {
    const box = boxes[i];
    if (!box) {
      if (row.placed && medicineTable(row.placed)) table = true;
      else if (row.lines.length === 1) table = false;
      if (under) {
        const heads = !!headed(row) || (usual > 0 && row.tall >= TALLER * usual);
        const [left, from] = [leftOf(row), leftOf(under.from)];
        const inside = left !== undefined && from !== undefined && left > from + row.tall / 3;
        const wrapped = /^\s*\p{Ll}/u.test(row.text) && !DOSE.test(row.text);
        if (!heads && (under.leads || inside || wrapped)) {
          if (!ticks) out.push(DOSE.test(row.text) ? leftOpen(row) : row);
          return;
        }
        under = null;
      }
      endGroup();
      out.push(row);
      return;
    }
    under = null;
    const { ticked, choice, leads, cells } = box;
    const words = cells.map(({ text }) => text.trim()).join(" ");
    if (choice && !words && !leads) {
      const near = out.slice(-CHOICES_UNDER);
      const back = [...near].reverse().findIndex((one) => DOSE.test(one.text));
      const at = group?.at ?? (back < 0 ? -1 : out.length - 1 - back);
      if (at < 0) return;
      group ??= { at, ticked: [] };
      if (ticked) group.ticked.push(choice);
      return;
    }
    endGroup();
    const made = (lines: ScanLine[], more?: Pick<Settled, "chosen" | "ticked">) => ({
      ...row,
      lines,
      text: lines.map(({ text }) => text.trim()).join(" "),
      // Its cells' places are gone with the box: it is a line of its own, no table's row.
      placed: undefined,
      ...more,
    });
    if (leads) {
      if (ticked) out.push(made([{ ...row.lines[0]!, text: `${choice}:` }]));
      else under = { from: row, leads: true };
      return;
    }
    if (ticked) {
      const [first, ...others] = cells;
      if (!first) return;
      if (choice && table && row.lines.length > cells.length) {
        out.push(made([{ ...row.lines[0]!, text: ledAs(choice) }, ...cells]));
        return;
      }
      const text = choice ? `${ledAs(choice)} ${first.text}` : first.text;
      out.push(made([{ ...first, text }, ...others], choice ? { chosen: true } : { ticked: true }));
      return;
    }
    if (!cells.length) return;
    // A box over words that name no dose and no choice is a list of things to do.
    if (!choice && !DOSE.test(words)) {
      out.push({ ...made(cells), empty: true });
      return;
    }
    if (ticks) under = { from: row, leads: false };
    else out.push(leftOpen(made(cells, choice ? { chosen: true } : undefined)));
  });
  endGroup();
  return out;
}

/**
 * The parts a table of medicines may stand in under no heading of its own: any but a part of medicines, for a
 * table follows a line of allergies or of who is on the team as often as it does a heading.
 */
const TABLES_IN: ReadonlySet<PaperPartKind> = new Set([
  "visit",
  "other",
  "followUp",
  "careTeam",
  "diagnoses",
  "allergies",
]);
/** What one line says after its own label ("Allergies: none known"): the lines under it are the paper's. */
const LABELS: ReadonlySet<PaperPartKind> = new Set(["careTeam", "diagnoses", "allergies"]);

/**
 * The paper's parts, in order. A heading is a known phrase, English or Spanish, alone on its line; one nobody
 * knows opens a part of kind `other`, as does what stands before the first. A part ends at the next heading,
 * of any kind, and runs over a page's end: each page's repeated head and foot are dropped first.
 */
export function paperParts(text: ScanText): PaperPart[] {
  const read = withoutEnds(rowsOf(text)).flat();
  const usual = median(read.flatMap((row) => row.lines.map((line) => line.box?.height ?? 0)));
  const rows = boxesSettled(read, usual);
  const alone = rows.filter((row) => row.lines.length === 1);
  // A paper printed in capitals says nothing by them.
  const capitals = alone.filter((row) => isCapitals(row.text)).length * 3 < alone.length;
  const ticks = read.some((row) => isTicked(row.text));
  type Open = Pick<PaperPart, "kind" | "heading" | "said" | "loose" | "orders"> & {
    lines: ScanLine[];
    empty?: string[];
    ticked?: string[];
    label?: true;
  };
  const parts: Open[] = [];
  for (const [i, row] of rows.entries()) {
    const found = row.chosen ? null : headed(row);
    const within = parts.at(-1);
    // Inside a medicine's own lines "What changed" is a label, not the paper's part of changes.
    const label =
      found?.kind === "medicineChanges" &&
      !found.said &&
      /^what changed$/.test(foldHead(found.heading)) &&
      (within?.kind === "homeMedicines" || (within?.kind === "medicineChanges" && !!within.said));
    const head = label ? null : found;
    if (head) {
      // Printed at the top of page after page, it heads this page's part, or is only the paper's own name: the
      // same part goes on, and one of another part before it is for a look.
      if (row.again && within?.heading === head.heading && within.kind === head.kind && !head.rest) continue;
      parts.push({
        ...((head.loose || (row.again && head.said !== "stop")) && { loose: true as const }),
        kind: head.kind,
        heading: head.heading,
        ...(head.said && { said: head.said }),
        lines: head.rest ? [head.rest] : [],
        ...(head.rest && LABELS.has(head.kind) && { label: true as const }),
      });
    } else if (
      !label &&
      !row.chosen &&
      (looksLikeHeading(row, usual, capitals) || overMedicines(row, rows[i + 1]))
    ) {
      const heading = row.text.trim().replace(/:$/, "");
      const { kind, said } = byWord(heading) ?? { kind: "other" as const };
      // A table's head read as one line stands under the heading over it, and that one may be nobody's we know.
      const under = within && !within.lines.length && within.heading && !isKnownHeading(within.heading);
      const loose = under && COLUMN_WORDS.test(foldHead(heading));
      parts.push({ kind, heading, ...(said && { said }), ...(loose && { loose: true as const }), lines: [] });
    } else {
      if (!parts.length) parts.push({ kind: "other", heading: "", lines: [] });
      // A table headed by a medicine's own columns is one wherever it stands, under its part's own heading.
      const open = parts.at(-1)!;
      const table =
        row.placed && ordersOfStay(row.placed, rows[i + 1], open.heading)
          ? "given"
          : row.placed && open.kind !== "homeMedicines" && open.kind !== "medicineChanges"
            ? medicineTable(row.placed, open.kind)
            : row.placed && medicineTable(row.placed) === "given"
              ? "given"
              : row.chosen
                ? HOME
                : null;
      const about = isAbout(open.heading);
      // Under a heading that names something else the table stands under none.
      const heading = TABLES_IN.has(open.kind) && !LABELS.has(open.kind) ? open.heading : "";
      // A few words right over it, in no larger print, may head it, and nobody here knows what they say.
      const over = rows[i - 1];
      const unread =
        table === HOME &&
        !!over &&
        over.lines.length === 1 &&
        over.lines[0] === open.lines.at(-1) &&
        !/[.!?]$/.test(over.text.trim()) &&
        !DOSE.test(over.text) &&
        !NAMED_LINE.test(over.text);
      if (
        table &&
        table !== open.kind &&
        (row.placed || TABLES_IN.has(open.kind)) &&
        !(about && table === "given")
      )
        parts.push({
          kind: table,
          heading,
          ...((about || unread) && { loose: true as const }),
          ...(row.placed && ordersOfStay(row.placed, rows[i + 1], open.heading) && { orders: true as const }),
          lines: [],
        });
      else if (open.label && (open.kind === "allergies" || DOSE.test(row.text)))
        parts.push({ kind: "other", heading: "", lines: [] });
      const into = parts.at(-1)!;
      into.lines.push(...row.lines);
      if (row.empty) (into.empty ??= []).push(row.text);
      if (row.ticked) (into.ticked ??= []).push(row.text);
    }
  }
  return parts
    .filter((part) => part.heading || part.lines.length)
    .map(({ lines, label: _, orders, ...part }) => ({
      ...part,
      ...(ticks && { ticks: true as const }),
      ...(part.kind === "given" &&
        (orders || STAY_ORDERS.test(asHeading(part.heading))) && { orders: true as const }),
      text: { lines, barcodes: [], ...(text.seen && { seen: true as const }) },
    }));
}

const HOME = "homeMedicines" as const;
/** A line of a label and what it says ("Discharge Date: 12/19/2026"): it heads nothing. */
const NAMED_LINE = /^[^:]{2,40}:\s*\S/;

/** A table of orders that began and ended at an hour, as only a stay's do, under no heading of what to take. */
const ordersOfStay = (row: PageRow, next: Row | undefined, heading: string): boolean =>
  headsOrders(row) &&
  !!next &&
  paperMoments(next.text).some(({ time }) => time) &&
  !/\b(?:home|discharge|pharmacy|take|casa|alta|egreso|farmacia|tomar)\b/.test(foldHead(heading));

/** Several files' texts as one paper's, in the order given: photos kept as one paper read as one. */
export function paperPages(stills: readonly ScanText[]): ScanText {
  let from = 0;
  const lines: ScanLine[] = [];
  for (const still of stills) {
    const last = Math.max(0, ...still.lines.map((line) => line.page ?? 0));
    lines.push(...still.lines.map((line) => ({ ...line, page: from + (line.page ?? 0) })));
    from += last + 1;
  }
  return {
    lines,
    barcodes: stills.flatMap((still) => still.barcodes),
    ...(stills.some((still) => still.seen) && { seen: true as const }),
  };
}

/** What a part counts as when a paper is weighed: a list in two parts is still one thing. */
const FAMILY: Partial<Record<PaperPartKind, string>> = {
  visit: "visit",
  homeMedicines: "medicines",
  medicineChanges: "medicines",
  given: "given",
  followUp: "followUp",
  careTeam: "careTeam",
  diagnoses: "diagnoses",
};

/**
 * How surely a text is a paper from a visit or a stay: how many different things it holds under headings of
 * their own, when it holds two or more and one of them is medicines, what was given, or what comes next. A bare
 * medication list and a lab report hold one, and weigh nothing. A letter headed as a visit's or a stay's, with
 * two headings more, is one too, though none of them is known ("Hospital course", "Plan").
 */
export function weighPaper(text: ScanText): number {
  // What may hold other things says no more of the paper than a heading nobody knows.
  const parts = paperParts(text).map((part) =>
    part.kind === "followUp" && part.loose ? { ...part, kind: "other" as const } : part,
  );
  const headed = parts.filter((part) => part.heading && part.text.lines.length);
  const letter =
    headed.some(({ kind }) => kind === "visit") && headed.filter(({ kind }) => kind === "other").length >= 2;
  const held = new Set(
    parts.flatMap((part) => (part.text.lines.length && FAMILY[part.kind] ? [FAMILY[part.kind]!] : [])),
  );
  if (held.size < 2) return letter ? 2 : 0;
  // A list of medicines with its diagnoses, a lab's report with its next steps and a sheet of a care team's
  // appointments hold two things too, and are read by the readers that know them. A paper says what it is, tells
  // what was given or what to do with each medicine, or holds three things and medicines among them.
  const tells = parts.some(
    ({ kind, said, text: own }) =>
      own.lines.length && (kind === "given" || (kind === "medicineChanges" && said)),
  );
  const paper = held.has("visit") || tells || (held.size > 2 && held.has("medicines"));
  if (!paper) return letter ? 2 : 0;
  return ["medicines", "given", "followUp"].some((family) => held.has(family)) ? held.size : 0;
}
