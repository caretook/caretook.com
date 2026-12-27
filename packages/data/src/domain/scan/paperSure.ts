import { foldHead } from "./pageColumns";
import { STRENGTH_UNITS } from "../medications/medicationWords";

// The last word on whether a paper's row may open ticked. The rules before this one find rows; here a row is
// sure only where the paper positively says so in words all known: a heading that says "for home" or "given",
// and no word anywhere about the medicine that nobody understood. Unknown words mean a look, never a tick, so
// a paper no rule has seen asks once too often and never says a wrong thing as if it were certain.

const set = (words: string) => new Set(words.split(/\s+/).filter(Boolean));

/** Words a heading over what to take now may be made of; one more, and nobody knows what it says. */
const HOME_WORDS = set(
  `medication medications medicine medicines meds med prescription prescriptions rx drug drugs list lists reconciliation summary schedule plan
   your my the a an these this that following all other new and or of to for at in on with when how what which is are be
   you should must need needs will can take taking use using home discharge discharged after leave leaving go going get
   start starting begin beginning continue continuing keep same unchanged change changed changes dose doses current
   active updated daily regular usual instructions today now sent pharmacy pick up from paper visit
   resume prescribed outpatient routine as often go
   medicamento medicamentos medicina medicinas medicacion receta recetas tratamiento lista plan horario indicaciones
   su sus mi mis el la los las lo un una estos estas este esta siguientes que de del al a en para con y o cuando como debe usted
   tomar tome tomando seguir siga sigue continuar continue empezar empiece comenzar comience iniciar inicie cambiar cambie
   cambios cambiados cambiadas modificados modificadas nuevo nueva nuevos nuevas mismo misma mismos mismas sin dosis casa alta egreso
   actual actuales diario diarios diaria diarias habitual habituales hoy ambulatorio farmacia domicilio hogar despues salir`,
);
/** … and those of which it holds one: medicines, or what to do with them. */
const HOME_SAYS =
  /\b(?:medications?|medicines?|meds?|prescriptions?|rx|drugs?|take|taking|home|start|begin|continue|keep|medicamentos?|medicinas?|medicacion|recetas?|tratamiento|tom[ae]r?|tomando|casa|domicilio|siga|seguir|continuar|empiece|empezar|comience|comenzar|inici\w+)\b/;
/** A list as it is to be from now on, which outranks one that only says what somebody takes. */
const FROM_NOW =
  /\b(?:discharge|discharged|after|leav\w+|going|to take|should take|take these|alta|egreso|para tomar)\b/;

const allIn = (words: readonly string[], known: ReadonlySet<string>) =>
  words.every((word) => known.has(word));

/**
 * How plainly a heading says that what stands under it is to be taken: 2, from now on ("Discharge medications");
 * 1, now ("Your medications"); 0, nobody knows ("Previous medications", "On pause", no heading at all).
 */
export function saysHome(heading: string): 0 | 1 | 2 {
  const folded = foldHead(heading);
  if (!folded || !HOME_SAYS.test(folded) || !allIn(folded.split(" "), HOME_WORDS)) return 0;
  return FROM_NOW.test(folded) ? 2 : 1;
}

/**
 * Whether a heading of changes says in so many words to take what stands under it, whatever else it says of it
 * ("CAMBIE la forma de tomar", "Medications you took before admission - KEEP TAKING").
 */
export const saysToTake = (heading: string) =>
  heading
    .split(/\s[-–—:]\s/)
    .some((words) =>
      /^(?:keep|continue|continued (?:med\w*|prescriptions?)|start|begin|resume|change|new|siga|sigue|continue|empiece|comience|inicie|cambie|nuev[oa]s?)\b/.test(
        foldHead(words),
      ),
    ) && !TURNS_OFF.test(foldHead(heading));

/** Words of a heading that says its medicines are now to be taken another way, as printed under it. */
const CHANGE_SO = set(
  `change changing cambie how the way you take use these this your following all other to as follows and
   medication medications medicine medicines meds prescription prescriptions home
   la forma de tomar como toma estos estas sus los las siguientes medicamento medicamentos medicina medicinas`,
);
/**
 * Whether a heading says that some of its medicines change, and not plainly that they are now to be taken as
 * printed ("CHANGE how you take"): what stands under it may be the dose to change.
 */
export function mayYetChange(heading: string): boolean {
  const folded = foldHead(heading);
  if (
    !/(?<!\b(?:no|not|without|sin) )\b(?:chang|cambi|modific|adjust|ajust)|\b(?:new|different) (?:dose|dosage)|\b(?:nueva|otra) dosis|\bdosis nueva|\b(?:be|needs?|needing) (?:an? )?(?:update|review|adjust)/.test(
      folded,
    )
  )
    return false;
  return !/^(?:change|changing|cambie)\b/.test(folded) || !allIn(folded.split(" "), CHANGE_SO);
}

/** Words a heading over what was given may be made of. */
const GIVEN_WORDS = set(
  `medication medications medicine medicines meds drug drugs treatment treatments injection injections shot shots infusion infusions
   vaccine vaccines dose doses administration record records summary mar what the your you we i were was have had been did done
   given gave got received administered provided to by us in at during for on this that these today tonight last past
   hours hour h hrs days day while here stay visit hospital hospitalization admission emergency department room ed er clinic office
   urgent care icu unit procedure surgery operation recovery anesthesia sedation dialysis and with inpatient
   medicamento medicamentos medicina medicinas medicacion dosis tratamiento tratamientos inyeccion inyecciones vacunas
   administrado administrados administrada administradas administracion registro recibido recibidos recibidas recibio
   dado dados dadas dimos dieron aplicado aplicados aplicadas aplicamos le les se lo que los las el la su sus durante en de
   del al por hoy aqui ultimas horas hospitalizacion hospitalaria hospital estancia ingreso internacion urgencias emergencias
   guardia visita consulta consultorio clinica sala procedimiento cirugia infusion y hicimos usted
   history final used transfer s`,
);
const GIVEN_SAYS =
  /\b(?:given|gave|got|received|administered|administration|mar|done|did|used|treatments? in|hicimos|administrad[oa]s?|administracion|recibid[oa]s?|recibio|dad[oa]s?|dimos|dieron|aplicad[oa]s?|aplicamos)\b/;
/** Whether a heading says plainly that what stands under it was given there. */
export function saysGiven(heading: string): boolean {
  // "In the last 24 hours" counts; any other number is a year or a day nobody placed.
  const folded = foldHead(heading).replace(/\b\d{1,2} (?=(?:hours?|hrs?|days?|horas?|dias?)\b)/g, "");
  return GIVEN_SAYS.test(folded) && allIn(folded.split(" "), GIVEN_WORDS);
}
/** A heading over doses that are not, or not yet, or not there: whatever its table's columns say. */
const NOT_THERE =
  /\b(?:next|schedul\w*|plan\w*|upcoming|future|order(?:s|ed)?|due|home|take|before|prior|arriv\w*|will|brought|proxim[oa]s?|horario|futur[oa]s?|ordenes|ordenad[oa]s?|casa|tomar|antes|previ[oa]s?|llegada|pendientes?)\b/;
export const saysNotThere = (heading: string) => NOT_THERE.test(foldHead(heading));

// ---------------------------------------------------------------------------
// What a line says beside a dose
// ---------------------------------------------------------------------------

const UNIT = new RegExp(`\\d[\\d.,/]*\\s?-?(?:${STRENGTH_UNITS})(?![\\p{L}])(?:/\\S+)?`, "giu");
const BY_WHAT = new RegExp(
  `\\d\\s?-?(?:${STRENGTH_UNITS})\\s?(?:/\\s?(?!\\d[\\d.,]*\\s?(?:mg|mcg|g)\\b)\\S|(?:an?|per|por|a la) (?:hour|hr|minute|min|kg|hora|minuto)\\b)`,
  "iu",
);
/** Words that go with a dose given and say nothing against it. */
export const DOSE_WORDS = set(
  `given administered yes gave received at on the a an of and in by via with over once dose doses
   first last started time date am pm noon h hr hrs hour hours min mins minute minutes
   iv im po sc sq subq subcut subcutaneous subcutaneously intravenous intravenously intramuscular oral orally mouth
   topical inhaled nebulized nebulizer sublingual rectal under skin tongue into vein muscle arm left right push bolus infusion drip
   injection tablet tab capsule capsules cap caps solution suspension syrup patch cream ointment drops spray
   ec er xr sr dr ir extended release delayed mix premix bag vial each every daily nightly twice three four times day bid tid qid
   prn needed as q bedtime units unit you were deltoid thigh abdomen for para pain dolor nausea nauseas fever fiebre
   monday tuesday wednesday thursday friday saturday sunday mon tue tues wed thu thur thurs fri sat sun
   january february march april may june july august september october november december
   jan feb mar apr jun jul aug sep sept oct nov dec
   administrado administrada aplicado aplicada dado dada si completo completa se le dio dimos hora horas fecha el la las los de del
   y por via boca oral cada dia dias vez veces una dos tres cuatro primera ultima dosis tableta tabletas comprimido comprimidos
   capsula capsulas inyeccion inyectable bajo piel subcutanea subcutaneo intravenosa intravenoso intramuscular en
   enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre ene abr ago dic
   vo unica unico tarde manana mediodia
   lunes martes miercoles jueves viernes sabado domingo unidad unidades noche diario diaria`,
);
const MONTH = "(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|ene|abr|ago|dic)[a-z]*\\.?";
const PRINTED_DAY = new RegExp(
  `\\b\\d{4}-\\d{1,2}-\\d{1,2}\\b|(?<![\\d/.-])\\d{1,2}[/-]\\d{1,2}(?:[/-]\\d{2,4})?(?![\\d/])|\\b\\d{1,2}\\.\\d{1,2}\\.\\d{2,4}\\b|\\b${MONTH}\\s+\\d{1,2}(?:st|nd|rd|th)?(?:,?\\s+\\d{4})?\\b|\\b\\d{1,2}\\s+(?:de\\s+)?${MONTH}(?:,?\\s+(?:del?\\s+)?\\d{4})?\\b`,
  "giu",
);
const HOW_OFTEN =
  /\b(?:(?:every|cada|q)\s*\d{1,2}(?:\s*(?:to|-|a)\s*\d{1,2})?\s*(?:h|hrs?|hours?|horas?|days?|dias?|d[ií]as?)|\d\s*(?:times|x|veces)\s*(?:a|per|al)?\s*(?:day|daily|d[ií]a))\b/giu;
const MORE_THAN_ONE =
  /\b(?<!(?:every|cada|q)\s*)(?:twice|two|three|four|dos|tres|cuatro)\b(?!\s+(?:(?:times|veces)\s+)?(?:a|per|each|every|al|por|cada|daily)\b)/iu;
const PRINTED_TIME =
  /\b\d{1,2}[:.h]\d{2}(?::\d{2})?(?:\s*[ap]\.?\s?m\b\.?|\s*[ap]\b)?|\b\d{1,2}\s*[ap]\.?\s?m\b\.?|\b(?:[01]\d|2[0-3])[0-5]\d\b(?:\s?h(?:rs?)?\b)?/giu;
/** Who gave it, by name and calling: "by T. Mockridge, MA". */
const BY_NAME =
  /\b(?:by|por)\s+(?:\p{Lu}[\p{L}.'’-]*\s+){0,2}\p{Lu}[\p{L}.'’-]*,\s*(?:RN|LPN|LVN|MA|CMA|MD|DO|NP|PA|RT)\b/gu;
/**
 * "1/2 tablet", "1-2": a part of one, or one or two, wherever no hour after it makes it a day, nor "every" before
 * it how often. How much was given is then not the amount printed beside it.
 */
export const partOfOne = (text: string) =>
  /(?<![\d/.-])\d\s?[/-]\s?\d(?![\d/-]|\.\d)(?!,?\s+(?:(?:at|a las?)\s+)?(?:\d{1,2}(?::\d{2}|\s?[ap]\.?\s?m\b)|\d{4}\b))/iu.test(
    text.replace(HOW_OFTEN, " "),
  );
/** … and one that is no day in any column: tablets are named after it, or a day with its year stands beside it. */
export const plainlyPart = (text: string, beside: string) =>
  /\d\s?[/-]\s?\d\s?-?\s?(?:tab|pill|cap|comp|past|c[aá]ps|of\b|de\b)/iu.test(text) ||
  (partOfOne(text) && /\d[/-]\d{1,2}[/-]\d{2,4}/.test(beside));
/**
 * Whether every word a line or a cell of one giving says is known: the medicine's own (`own`), its amount, its
 * route, its moments, or that it was given. "Missed", "(0900)" and "2100 H" say something else.
 */
export function onlyGiven(text: string, own: string = ""): boolean {
  // A whole line in brackets is an aside: a dose planned, or one taken back.
  if (/^\s*[([].*[)\]][\s.]*$/u.test(text)) return false;
  // From one moment to another: what was given between them, and at the end of it, isn't said.
  if (/\bdel?\b.*\d.*\bal\b.*\d/iu.test(text)) return false;
  if (/\d\s+[HAPMR]\b(?!\.?\s?m\b)/u.test(text.replace(/\d{1,2}:\d{2}\s*[AP]\b/g, " "))) return false;
  // By weight, by the hour or as mixed ("15 mg/kg", "12 units/hr", "10 mg/mL"): how much went in isn't said.
  if (BY_WHAT.test(text)) return false;
  // "500 mg tablet twice", "two tablets": how much that is in all isn't said.
  if (MORE_THAN_ONE.test(text.replace(HOW_OFTEN, " "))) return false;
  const bare = text
    .replace(UNIT, " \uE001 ")
    .replace(BY_NAME, " ")
    .replace(HOW_OFTEN, " ")
    .replace(PRINTED_DAY, " \uE002 ")
    .replace(PRINTED_TIME, " \uE002 ");
  // A mark, a bracket round a moment, a dash from one to the next, or a number nobody placed.
  if (/\uE002[\s\uE002]*[-–—~][\s\uE002]*\uE002|[([]\s*\uE002[\s\uE002]*[)\]]/u.test(bare)) return false;
  if (/[^\p{L}\p{N}\s\uE001\uE002.,;:()/'’&+%-]/u.test(bare)) return false;
  if (/^[\s\p{P}]*$/u.test(bare) && bare.trim()) return false;
  const mine = new Set(foldHead(own).split(" "));
  return foldHead(bare.replace(/[\uE001\uE002]/g, " "))
    .split(" ")
    .filter(Boolean)
    .every((word) => mine.has(word) || DOSE_WORDS.has(word));
}

/** Words without how much and how often: "2,5 mg" has a comma of its own, and is taken out before they are parted. */
export const withoutAmounts = (text: string) =>
  text.replace(UNIT, " ").replace(BY_NAME, " ").replace(HOW_OFTEN, " ");
/**
 * Whether a number stands in the words that is no amount, no how often and none of the medicine's own (`own`).
 * Of a line of doses given less the moments read from it, such a number may be a dose nobody read.
 */
export const hasStrayNumber = (text: string, own: string = "") => {
  const mine = new Set(foldHead(own).split(" "));
  return foldHead(withoutAmounts(text))
    .split(" ")
    .some((word) => /\d/.test(word) && !mine.has(word));
};

export const WHY = set(
  `pain fever nausea vomiting infection pneumonia uti sepsis cellulitis blood pressure high low potassium sugar heart failure
   edema swelling cough allergy allergic reaction itching anxiety sleep clot clots prevention dvt prophylaxis constipation reflux
   heartburn diabetes seizure seizures fluid fluids dehydration anemia asthma copd wheezing breathing afib rate control and
   severe mild moderate breakthrough postop surgical headache kidney kidneys protect protects prevent prevents stroke cholesterol thyroid acid stomach gout depression bone bones dolor fiebre nauseas infeccion neumonia presion alta alergia`,
);
const HOW_MANY = /^(?:dosis totales|(?:total|number of|no of) ?doses|doses)$/;
/** Whether a cell counts a medicine's doses. */
export const saysHowMany = (head: string, cell: string) =>
  HOW_MANY.test(foldHead(head)) && /^[1-9]\d?$/.test(cell.trim());
/**
 * Columns that say nothing of whether a dose was given, each with what its cells may say: a person's name or
 * letters (never one letter, a code, nor in brackets), what it was for, a room there, that it was one dose.
 */
const ASIDES: readonly (readonly [RegExp, (cell: string) => boolean])[] = [
  [
    /^(?:(?:given |administered |documented |entered )?by|nurse|rn|initials|staff|provider|prescriber|enfermer[oa]|iniciales)$/,
    (cell) =>
      /^(?:RN\s+)?(?:\p{Lu}{2,3}|(?:\p{Lu}\.?\s*)?\p{Lu}[\p{Ll}'’-]+(?:\s\p{Lu}[\p{Ll}'’-]+)?)(?:,?\s*(?:RN|LPN|LVN|MA|CMA|MD|DO|NP|PA|RT))?$/u.test(
        cell,
      ) &&
      !/^(?:Ask|Call|Wait|See|Check|Hold|Stop|Not|No)\s/.test(cell) &&
      // One word alone may be what became of the dose ("Withheld", "Daughter"), and so may letters.
      !/^\p{Lu}\p{Ll}*(?:ed|eld|ing|ido|ado|ida|ada|self|er|or|oid|one|ome|ent|e)$/u.test(cell) &&
      !/^(?:NPO|REF|NG|DC|HLD|LOA|OOF|OOB|NR|OFF|WH|HH|ND|NT|ABS|VOM|SLP|CXL|REJ|HSP|NN|NS|N\/?A|PTA|Held|Missed|Refused|Home|Patient|Self|Wife|Husband|Family)$/i.test(
        cell,
      ),
  ],
  [
    /^(?:indication|for|used for|what (?:it s|its) for|why given|reason|para que|indicacion)$/,
    (cell) =>
      foldHead(cell)
        .split(" ")
        .every((word) => !word || WHY.has(word)),
  ],
  [
    /^(?:site|location|unit|sitio)$/,
    (cell) =>
      // "Unit: 2" may be how many were given: a number alone is no place.
      !/^\d+$/.test(cell) &&
      /^(?:(?:room|rm|bed|unit|floor|tower|icu|ed|er|or|pacu|[nsew]|\d+|(?:left|right|l|r) (?:arm|hand|thigh|abdomen|deltoid|forearm)|abdomen)\s*){1,3}$/i.test(
        cell,
      ),
  ],
  [/^(?:room|rm|cuarto|habitacion)$/, (cell) => /^(?:(?:room|rm)\s*)?\d{1,4}[A-Z]?$/i.test(cell)],
  // Two or more, and how much each amount was, or whether all are here, isn't said.
  [HOW_MANY, (cell) => cell === "1"],
  [/^lot(?: number)?$/, (cell) => /^[A-Z]{0,3}\d{3,}[A-Z]?$/.test(cell)],
];
/** Whether a cell under a column that isn't the dose's own says only what such a column may. */
export const saysAside = (head: string, cell: string) =>
  ASIDES.some(([heads, allows]) => heads.test(foldHead(head)) && allows(cell.trim()));

/** Somebody a paper's medicine may be for who isn't the one the paper is of. */
export const SOMEBODY =
  /\b(?:husband|wife|spouse|partner|mother|mom|father|dad|son|daughter|baby|infant|newborn|child|sister|brother|twin|caregiver|neighbor|family|esposo|esposa|marido|mama|papa|madre|padre|hij[oa]|bebe|hermano|hermana|cuidadora?)\b/;
/** Columns of a list that say nothing of whether to take a medicine, and what each may say. */
const LIST_ASIDES: readonly (readonly [RegExp, RegExp])[] = [
  [
    /^(?:refills?|qty|quantity|count|amount left|supply|days supply|disp(?:ense)?|cantidad|resurtidos?)$/,
    /^\d{0,4}(?:\s*(?:refills?|tablets?|tabs?|capsules?|days?|dias?|each|ea|ml))?$/i,
  ],
  [
    /^(?:prescriber|prescribed by|ordered by|doctor|provider|medico)$/,
    /^(?!(?:Ask|Call|Wait|See|Check|Hold|Stop|Not|No)\s)(?:Dr\.?\s+)?\p{Lu}[\p{L}.'’-]*(?:\s\p{Lu}[\p{L}.'’-]*){0,2}(?:,?\s*(?:MD|DO|NP|PA))?$/u,
  ],
  [/^(?:still )?(?:taking|toma|tomando)$/, /^(?:yes|taking|s[ií])$/i],
  [/^(?:rx(?: (?:number|no))?|ndc|number|no)$/, /^[\d-]*$/],
  [
    /^(?:morning|noon|midday|afternoon|evening|night|bedtime|a ?m|p ?m|manana|mediodia|tarde|noche|al acostarse)$/,
    /^(?:[xX✓✔]|[\d½¼¾./ ]*(?:\s*(?:tablets?|tabs?|capsules?))?)$/,
  ],
];
export const listAside = (head: string, cell: string) =>
  LIST_ASIDES.some(([heads, says]) => heads.test(foldHead(head)) && says.test(cell.trim()));

/** Whether a column is of who gave a dose: left blank beside a time, nobody did. */
export const saysWho = (head: string) => ASIDES[0]![0].test(foldHead(head));

/** A column of what became of the order, and what it may say of a medicine whose doses are printed as given. */
export const ORDER_STATE = /^(?:order )?(?:status|action)$/;
export const ORDER_SAYS = /^(?:continued?|stopped|completed?)$/;

/** A cell or a line that says no dose was given then, in the words a record of doses uses. */
export const NO_DOSE =
  /\b(?:missed|skipped|npo|nil by mouth|asleep|sleeping|unavailable|off unit|not (?:done|available|charted|taken|on unit)|unable|cancel(?:l?ed)?|overdue|pending|scheduled|due|to be given|not yet|no iv access|pendiente|programad[oa]|ausente|dormid[oa]|cancelad[oa]|atrasad[oa]|perdid[oa]|no (?:dad[oa]|disponible|realizad[oa])|en ayunas)\b|^0(?: 0+)?(?: (?:units?|mg|mcg|g|ml|unidades))?$|\b0 of \d/;

/**
 * A line of one giving without what it says of a later one, or of something else with a time of its own
 * ("Next at 10:15 PM", "removed 9:00 PM", "Do not take ibuprofen until 3:05 PM"): from such a word to the end of
 * its clause.
 */
const LATER =
  /[\s([–—-]*\b(?:(?:you )?(?:(?<!\d\s*(?:de\s+)?)may\b(?!\.?,?\s*\d)|can\b)|ok to|okay to|again|repeat|next|until|do not|don[’']?t|due|removed|remove by|change|trough|peak|level|blood sugar|glucose|observed|(?:se )?puede|pueden|repetir|hasta|pr[oó]xim[oa]|siguiente|no tom[ae]r?|retirad[oa])\b[^.;,)]*(?:[.;,)]|$)/giu;
/** What `withoutLater` takes out, clause by clause. */
export const laterIn = (text: string): string[] => [...text.matchAll(LATER)].map(([clause]) => clause);
/** Whether such a clause, as folded, may yet tell of a dose given ("given again at 7:10 AM", "level … and dose …"). */
export const MAY_BE_GIVEN =
  /^(?:again|repeat|repetir|until|hasta|(?:you )?(?:may|can))\b|\b(?:dose|dosis)\b|\b(?<!be |ser )(?:given|gave|administered|administrad[oa]|dad[oa])\b/;
export const withoutLater = (text: string) =>
  text
    .replace(LATER, " ")
    .replace(/\s{2,}/g, " ")
    .trim();

// ---------------------------------------------------------------------------
// What else the paper says of a medicine for home
// ---------------------------------------------------------------------------

/** Words by which a sentence may say not to take a medicine a list has, whatever the rest of it says. */
const TURNS_OFF =
  /\b(?:not|no|never|none|nor|without|stop\w*|discontinu\w*|hold|held|holding|paus\w*|quit|avoid\w*|wean\w*|taper\w*|off|longer|until|till|unless|except|skip\w*|finish\w*|complet\w*|end|ended|ends|remov\w*|temporar\w*|allerg\w*|caus\w*|throw|refus\w*|ya|nunca|sin|dej\w+|suspend\w*|evit\w*|retir\w*|quit[eo]\w*|hasta|alergi\w*|termin\w*)\b/;
/** … and by which it may say another way to take it, or another medicine in its place. */
const TURNS_HOW =
  /\b(?:switch\w*|replac\w*|substitut\w*|swap\w*|instead|only|chang\w*|increas\w*|decreas\w*|reduc\w*|rais\w*|lower\w*|half|double|two|three|more|less|adjust\w*|restart\w*|resum\w*|go to|goes|went|up|down|now|cambi\w*|reemplaz\w*|sustitu\w*|solo|solamente|mitad|doble|aument\w*|disminu\w*|baj[eo]\w*|sub[ea]\w*|reduj\w*|ajust\w*|reinici\w*|en lugar|en vez)\b/;
/** … and the same words where they say that nothing changes. */
const NO_TURN =
  /\b(?:(?:no|without|sin) (?:dose )?(?:changes?|cambios?)|not? chang\w+|do not (?:stop|skip|miss|run out)|don t (?:stop|skip|miss)|no (?:deje|suspenda))\b/g;
/** `told`: the row itself says that the medicine is new or changed, so a sentence that says so too adds nothing. */
export const mayTurn = (text: string, told = false) => {
  const folded = foldHead(text).replace(NO_TURN, " ");
  return TURNS_OFF.test(folded) || (!told && TURNS_HOW.test(folded));
};

/** What a note may call the person's medicines without their names. */
const SOME_MEDICINE =
  "(?:medications?|medicines?|meds|pills?|tablets?|drugs?|nsaids?|blood thinners?|anticoagulants?|diuretics?|water pills?|blood pressure (?:pills?|medicines?)|pain (?:pills?|medicines?)|insulin|these|them|this|medicamentos?|medicinas?|pastillas?|tabletas?|anticoagulantes?|diureticos?|est[ao]s?)";
/** Words of stopping, said of medicines nobody named ("Do not take any of the medicines below"). */
const STOPS_SOME = new RegExp(
  `\\b(?:stop|hold|pause|quit|off|do not (?:take|start|begin|restart|resume|use|continue)|don t (?:take|start)|not (?:take|taking)|no longer (?:take|need)|deje(?: de tomar)?|dejar(?: de tomar)?|suspenda|suspender|no tom[ea]r?|ya no tom[ea])(?: (?:taking|using|all|any|of|the|your|my|these|following|other|todos?|todas?|los|las|el|la|sus?|siguientes))* ${SOME_MEDICINE}\\b|\\b${SOME_MEDICINE} (?:\\w+ )?(?:is|are|was|were|have been|has been) (?:on hold|stopped|held|paused|discontinued)\\b`,
);
/** Whether a note tells to stop medicines it doesn't name, so that any row of the list may be meant. */
export const stopsSome = (text: string) => STOPS_SOME.test(foldHead(text).replace(NO_TURN, " "));

/** … and one medicine that is off, told without its name: accounted for where a row of the paper is the one. */
export const stopsOne = (text: string) =>
  /\b(?:one of (?:your|the) \w+ (?:is|was|has been)|una? de sus \w+ (?:esta|fue|ha sido))\b/.test(
    foldHead(text),
  );

/** What a lab measures in, or the range it calls normal: never a dose. */
const LAB_UNIT = /\/dL\b|\b(?:[np]g\/mL|mmol\/L|m?[IU]U?\/L)\b|\d\s*[-–]\s*[\d.,]+\s*\S+\/m?L\b/iu;
const TO_TAKE =
  /\b(?:take|inject|use|give|if|when|over|above|below|tablets?|tome|inyecte|si|cuando|mayor|tabletas?)\b/iu;
/** A head only a lab's table has. */
export const LAB_HEAD =
  /^(?:(?:reference|ref|normal)(?: (?:range|interval|values?))?|flag|results?|resultados?|valores? (?:normal(?:es)?|de referencia))$/;
/** Whether a line is a lab's result: a drug's level names a medicine too, and its time is the blood's. */
export const isLabResult = (text: string) => LAB_UNIT.test(text) && !TO_TAKE.test(text);

/** Lines of running words as sentences: a line goes on from the one over it only where it plainly does. */
export function sentencesOf(lines: readonly string[]): string[] {
  const runs: string[] = [];
  for (const line of lines.map((one) => one.trim()).filter(Boolean)) {
    const over = runs.at(-1);
    if (over && !/[.!?:;]$/.test(over) && /^[\p{Ll}(]/u.test(line) && !line.match(UNIT))
      runs[runs.length - 1] = `${over} ${line}`;
    else runs.push(line);
  }
  return runs.flatMap((run) => run.split(/(?<=[.!?;])\s+(?=[\p{Lu}¿¡])/u));
}
