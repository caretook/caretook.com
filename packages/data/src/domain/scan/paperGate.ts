import type { PaperField, PaperLists } from "./paperMedicines";
import type { PaperPart } from "./paperParts";
import type { ScanRow } from "./target";

import { STRENGTH_UNITS } from "../medications/medicationWords";
import { foldHead } from "./pageColumns";
import { pageRows } from "./pageRows";
import { medicineKey } from "./drugMatch";
import { mentionsIn, statusOf } from "./paperMedicines";
import { paperMoments } from "./paperMoment";
import type { TableCell } from "./paperTables";
import { homeTableRows, NO_CHOICE } from "./paperTables";
import { listAside, mayTurn, onlyGiven, sentencesOf, SOMEBODY, WHY, withoutLater } from "./paperSure";

// The one gate every row of a paper passes last, whichever reader made it. A row may open ticked only where each
// thing the paper says of it is made of words known to change nothing: the row's own line, any sentence that
// names its medicine, and any that speaks of the list or the doses as a whole. All else is for a look.

const set = (words: string) => new Set(words.split(/\s+/).filter(Boolean));

/** Words a sentence about medicines may be made of and leave a list as it stands. */
const PLAIN = set(
  `a an the and or of to for in on at with by from as is are be will can may your you yours our we us it its this these that all any every each
   take taking keep continue continuing medicine medicines medication medications meds pill pills tablet tablets list lists prescription
   prescriptions refill refills paper papers sheet copy bring carry show share visit visits appointment appointments clinic pharmacy
   pharmacist doctor doctors nurse provider team questions question call ask about if have has when come next time exactly directed prescribed
   instructions follow following food meals water glass help helps please talk tell always regularly pick up sent ready new started start daily day
   morning evening night bedtime mouth blood pressure cholesterol heart sugar thyroid pain treat treats used use home
   diabetes hypertension asthma copd anemia gout depression anxiety seizures nausea sleep high
   su sus la el los las lo un una de del a al y o en con por para que es son sera esta este estos estas todos todas tome tomar tomando siga
   continue medicina medicinas medicamento medicamentos lista pastilla pastillas receta recetas traiga lleve muestre visita visitas cita citas
   farmacia medico doctor doctora enfermera preguntas pregunta llame pregunte si tiene cuando venga proxima indicado indicada indicadas
   indicaciones agua comida alimentos cada dia manana noche presion colesterol corazon azucar dolor nueva nuevo`,
);
/** "Do not stop taking these without talking to your doctor" leaves them as they are. */
const KEEPS =
  /\b(?:(?:do not|don t|never) (?:stop|skip|miss|run out of)|no (?:deje|suspenda))(?: (?:taking|using|any|de tomar))*\b|\bwithout (?:talking|speaking) (?:to|with)\b|\b(?:no|without) (?:dose )?changes?\b|\bsin cambios?\b|\bsin (?:hablar|consultar) (?:con|a)\b/g;
/** Names of places and callings that hold the word: "Family Medicine", "medical record", "su médico". */
const NOT_MEDICINES =
  /\b(?:(?:family|internal|hospital|emergency|sports|general|community) medicine|medicina (?:interna|familiar|general|de urgencias)|medical\w*|medic[oa]s? (?:residente|tratante|responsable|de cabecera)|(?:su|un|el|al|la|a) medic[oa]|medic[oa]|medicion|medir)\b/g;
/** What a sentence may call medicines without a name. */
const OF_MEDICINES =
  /\b(?:medic\w+|meds?|pills?|tablets?|capsules?|drugs?|prescriptions?|lists?|nsaids?|\w*thinners?|\w*blockers?|inhibitors?|anticoagulants?|antibiotics?|diuretics?|arbs?|steroids?|statins?|insulin|anti(?:hypertensiv|coagulant|biotic|depressant|epileptic|psychotic|platelet)\w*|hypoglycemics?|pastillas?|tabletas?|comprimidos?|recetas?|listas?|anticoagulantes?|antibioticos?|diureticos?|farmacos?)\b/;
/** … as the person's own, or the ones of this paper: whatever it says of them may be said of any row. */
const THESE =
  /\b(?:your|these|this|the|my|any|all|sus?|est[ao]s?|el|la|los|las|mis?) (?:\w+ ){0,4}(?:medic\w+|meds?|pills?|tablets?|capsules?|drugs?|prescriptions?|lists?|thinners?|\w*blockers?|anticoagulants?|antibiotics?|diuretics?|insulin|pastillas?|tabletas?|comprimidos?|recetas?|listas?|anticoagulantes?|antibioticos?|diureticos?)\b/;
/** Somebody else's paper, or one that is wrong. */
const NOT_THIS_ONE =
  /\b(?:in error|by mistake|another (?:patient|person)|wrong|belongs?|out of date|por error|otr[oa] pacien\w+|equivocad[oa])\b|^(?:draft|void|borrador|anulad[oa])\b|\b(?:not (?:yet )?(?:been )?(?:reviewed|verified|final|signed|confirmed)|unverified|preliminary|superseded|(?:sin|no) (?:revisar|verificad[oa])|corrected (?:copy|version|list)|misprint|shred|(?:sheet|paper|copy|list) of (?:mr|mrs|ms)|(?:hoja|lista|copia) es de)\b|\bwhat you (?:told|said)\b|\byou told us\b|\blo que (?:nos )?dijo\b/;
/** "Carlos Fictional's list": whose, no rule here can tell. */
const ofSomebody = (text: string) =>
  /\b\p{Lu}\p{Ll}+['’]s (?:\w+ )?(?:medic\w+|meds|pills|lists?)\b/u.test(text) &&
  !/\b(?:Today|Patient|Doctor|Women|Men|Children)['’]s\b/.test(text);
/** A heading that only names what stands under it, whatever the paper calls it. */
const TITLE =
  /^(?:(?:your|the|all|other|sus|los|otros|resident|patient|interfacility|form|formulario|physician|doctor|provider|nursing|transfer|discharge|admission|medication|medications?|medicines?|prescription|new|changes?|cambios|en|a|to|and|y|of|de|orders?|ordenes|medicas|list|lista|summary|resumen|information|informacion|instructions?|treatments?|therapy|diet|activity|laboratory|consults?|indicaciones|instrucciones|medicamentos?|medicinas?|placed|made|today|hoy|visit|visita)(?: |$))+$/;
/** What a line orders of the medicine it goes on to name. */
const ORDERED = /^(?:x )?(?:start|continue|new|keep|resume|inicie|continue|continuar|nuevo)$/;
/** Nothing at all to be swallowed, pills no more than food. */
const NOTHING_IN = /\bnothing by mouth\b|\bnpo\b|\bnot even (?:pills|medicines?)\b|\bnada por (?:la )?boca\b/;
/**
 * A stop of something that no name here is of ("Stop Jantoven today", "The narcotic was stopped", "D/C HCTZ"): it
 * may be any of the list.
 */
const STOPS_SOMETHING =
  /\b(?:stop(?:ped)?|discontinu\w+|took you off|taken off|no longer needed|no more|replaced (?:by|with)|finished|suspendi\w+|suspend(?:a|er)|le quitamos)\b|\bd c\b(?! (?:home|date|time|instructions|summary|to|from|on|diagnos\w+|meds?|medic\w+|plan\w*|disposition|\d))/;
const AVOIDS_CODE = /\b(?:[Aa]void|[Nn]o|[Hh]old|AVOID|HOLD)\s+[A-Z]{3,}\b/;
/** … where it is a habit, an activity or what the body does, and no medicine. */
const STOPS_NO_MEDICINE =
  /\b(?:smok\w*|tobacco|vaping|alcohol|stop\w* (?:the |any |your )?bleed\w*|bleed\w* (?:has |does not |doesn t )?stop\w*|breathing|do not stop|don t stop|never stop|without stopping|stop (?:and|by|at|if|when)|antibiotics? even|fumar|sangrado|no (?:deje|suspenda)|stop(?:s|ped)? (?:working|itself)|pain (?:has )?stopped|heart (?:has )?stopped|visitors?|bus|you stop \w+ing (?:urine|fluids?|water|food))\b/;
/**
 * A sentence that speaks of what stands over it, or of all there is, and names nothing: "Everything above is on
 * hold", "Both are on hold until 12/26".
 */
const OF_WHAT_STANDS =
  /\b(?:(?:the|any of the|all of the|everything|anything|nothing|all|none of the) above|everything (?:below|here|on this)|nothing (?:below|here|on this)|lo de arriba|todo lo de|both (?:of|are|were|is|should|will|need|must)|neither|all of (?:these|them|this)|any of (?:these|them|this)|none of (?:these|them|this)|(?:the )?(?:first|last|second|third) (?:one|two)|items? \d|ambos|ambas|ningun[oa]s? de|held|on hold|en pausa)\b/;
/** … or tells when to begin and leaves out what: "Wait for the lab results before starting". */
const WHEN_TO_START =
  /^(?:(?:please |do not |don t |only |not |no )*(?:start|begin|resume|restart|hold|pause|pending|until)|(?:only|not) (?:once|after|when|if)|espere|empiece|comience|reanude|pendiente|hasta)\b|\b(?:before|after|until|when|once|time) (?:you |we |to )*(?:start\w*|begin\w*|resum\w*|restart\w*|tak(?:e|ing))(?: (?:it|them|these|this|any))?$|\bwait\b|\bpending\b/;
/** … where it is of something one does and no medicine. */
const TO_DO =
  /\b(?:walk\w*|activit\w+|exercis\w*|shower\w*|bath\w*|driv\w+|lift\w*|work|school|diet|eat\w*|drink\w*|pressure|sports|swim\w*|therapy|foods?|solid|bandage|dressing|caminar|ejercicio|actividad\w*|comer|beber|manejar|trabaj\w+|dieta)\b/;
/** The last day a medicine is taken: it ends there, whatever its directions say. */
const LAST_DAY =
  /\b(?:last|final) (?:dose|day)(?: \w+){0,2} (?:is|will be)\b|\bultim[oa] (?:dosis|dia) (?:es|sera)\b/;
/** Sentences many papers print, known whole: each leaves every row as it stands. */
const KNOWN_WHOLE: readonly RegExp[] = [
  /^sin alergias\b/,
  /^your pharmacy\b/,
  /\bpills? often cause\b/,
  /\bvaccines? (?:\d|one|two) doses?$/,
  /^(?:ordering provider|orders noted by)\b/,
  /^if you (?:received|got) (?:it|this|this \w+) in error\b/,
  /\bnot a (?:complete|substitute)\b/,
  /^(?:please )?(?:throw (?:away|out)|discard) (?:any|all|your)? ?(?:old|older|previous|other) (?:\w+ ){0,2}lists?$/,
  /^(?:always )?(?:use|keep) (?:only )?(?:your|the|this) (?:most recent|newest|latest|new) (?:\w+ )?list$/,
  /^no (?:other )?(?:medic\w+|dose|other)(?: \w+)? changes(?: (?:today|were made|at this visit))*$/,
  /\btell (?:\w+ ){1,5}(?:about all your medicines|that you take)\b/,
  /^never take a double dose$/,
  /^(?:take|finish) (?:all (?:of )?)?(?:your|the) antibiotics? (?:until (?:it is|they are) (?:all )?gone|even if)\b/,
  /^(?:termine|tome) todo el antibiotico\b/,
  /\baunque se sienta (?:bien|mejor)\b/,
  /\bpain\b.*\b(?:not controlled by|does not control)\b|^pain that your medicine does not control$/,
  /\b(?:low|high) blood sugar is (?:less likely|uncommon|rare)\b/,
  /\b(?:lowers?|raises?|cuts?) the (?:chance|risk)\b/,
  /^(?:you (?:fall|notice)|le (?:sale|cuesta))\b/,
  /^(?:what changed|que cambio)\b/,
  /^(?:next dose(?: due)?|last (?:time|dose)\b.*|proxima dosis)\b.*\d/,
  /\b(?:not|no es) a list of what to take at home\b/,
  /^one of your medicines is on hold$|\bso one of your medicines is on hold$/,
  /^every dose (?:recorded|given) (?:\w+ ){0,4}is listed$/,
  /^times (?:shown |listed )?are (?:when each dose was given|(?:shown )?in 24 hour format|local)$/,
  /^all times are local$/,
  /^(?:your |the |all )?(?:new )?prescriptions? (?:was|were|have been|has been) (?:sent|faxed|called in|e prescribed) (?:electronically )?to\b/,
  /^(?:please )?(?:keep|store) (?:all |your |these |the )*(?:medic\w+|pills) (?:out of|away from|in a (?:cool|safe|locked))\b/,
  /^(?:mantenga|guarde) (?:todos |todas |sus |los |las )*(?:medic\w+|pastillas) fuera\b/,
  /^(?:please )?(?:throw (?:away|out)|dispose of|get rid of) (?:any |all |old |unused |expired )*(?:medic\w+|pills)(?: (?:that )?you no longer need| safely)?$/,
  /^(?:do not|don t|avoid) (?:drink(?:ing)? )?(?:any )?alcohol (?:while|when) (?:you are )?(?:taking|on) (?:your |these |this |any )?(?:pain )?(?:medic\w+|pills)$/,
  /^(?:ask|talk to|check with|tell) (?:\w+ ){1,5}before (?:you )?(?:tak(?:e|ing)|start(?:ing)?|us(?:e|ing)) (?:any )?(?:\w+ ){0,2}(?:over the counter|new|other|otc|herbal)\b/,
  /^use a pill ?box\b/,
  /^(?:if you have |any |have )?(?:any )?questions(?: about (?:your |these |any )*(?:medic\w+|pills|prescriptions?))?(?: (?:please )?(?:call|ask|talk to|contact)\b(?: (?:\w+ ){0,6}\w+)?)?$/,
  /^(?:please )?bring (?:this |your |all |the |of )*(?:medic\w+|pills|pill bottles|lists?)(?: \w+){0,4} (?:to|when|with)\b/,
];
/** … and what a sentence calls the doses a record tells, or says of all of them. */
const OF_DOSES =
  /\b(?:doses?|dosis|administered|administrad\w+|refused|declined|missed|charted|not (?:be )?given|never given|entr(?:y|ies)|(?:doses|ones|rows|times) above|above (?:are|is|was|were|belongs?)|de arriba|planned|programad\w+|bed \d+|night shift|turno de (?:la )?noche|times (?:shown|listed|above|below|are)|orders|error|wrong|another patient|no se (?:dio|dieron|administr\w+)|rechaz\w+)\b/;
/** The key to a record's marks: a row that carries one is held by its mark. */
const LEGEND = /^\S{1,12}(?: \S+)?\s*=/;

/** What may stand in a sentence that names one medicine and leaves when, or whether, to take it to something else. */
const LEAVES_OPEN = set(
  `if when ask call start next talk come about visit doctor appointment have has questions question time morning evening night bedtime
   si cuando pregunte llame venga proxima medico doctora visita cita tiene manana noche`,
);
const DIRECTED =
  /\b(?:exactly )?(?:as )?(?:directed|prescribed)(?: by (?:your|the) (?:doctor|provider|nurse|pharmacist))?\b|\bseg?un (?:lo )?indicado\b/g;
/** Whether it does, but for what the medicine's own row says too. */
const leavesOpen = (text: string, own: string) => {
  const mine = new Set(foldHead(own).split(" "));
  return foldHead(foldHead(text).replace(KEEPS, " ").replace(DIRECTED, " "))
    .split(" ")
    .some((word) => LEAVES_OPEN.has(word) && !mine.has(word));
};
/** Words by which a sentence may take a dose back, in whole or in part, or give it another hour or another person. */
const TAKES_BACK =
  /\b(?:not|no|never|only|half|part\w*|none|wasn t|didn t|stopp?\w*|wast\w*|spil\w*|sp[iau]t|thr[eo]w|turned off|shut off|went in|disconnect\w*|vomit\w*|full|leak\w*|infiltrat\w*|really|actually|instead|entry|entries|bed|roommate|for another|mistak\w*|error|held|hold|until|pulled|before|cancel\w*|delay\w*|late|early|nunca|solo|mitad|suspend\w*|realidad|cama)\b/;
/** … said of doses by what they were. */
const OF_INFUSIONS = /\b(?:infusions?|antibiotics?|injections?|shots?|bag|antibioticos?|inyeccion(?:es)?)\b/;
/** Words that tell how a dose went and take nothing back. */
const WENT_WELL =
  "tolerated well without no any reaction reactions problem problems side effects while here during stay you were was given got received gave antibiotic antibiotics fluids we hospital treated infection pneumonia nausea fever emergency department room was started vein iv through";
/** Words by which a sentence about medicines leaves them to somebody, or to something still to come. */
const LEFT_TO =
  /\b(?:if|when|wait|pending|ask|call|start|next|talk|come|si|cuando|pregunte|llame|venga|proxima|espere)\b/;
/** Whether two words are one but for a letter: a name spelled another way. */
const oneOff = (a: string, b: string) => {
  if (a === b || Math.abs(a.length - b.length) > 1 || Math.min(a.length, b.length) < 6) return false;
  let from = 0;
  while (from < Math.min(a.length, b.length) && a[from] === b[from]) from++;
  const [restA, restB] = [a.slice(from), b.slice(from)];
  return restA.slice(1) === restB.slice(1) || restA.slice(1) === restB || restA === restB.slice(1);
};

const plain = (text: string, own: string) => {
  const mine = new Set(foldHead(own).split(" "));
  return foldHead(foldHead(text).replace(KEEPS, " "))
    .split(" ")
    .every((word) => !word || mine.has(word) || PLAIN.has(word));
};

/** What a sentence may add of a medicine whose own row says that it is new, or changed and to what. */
const NEW_TOO =
  "added adding add started starting start new begin beginning went put empezamos agregamos nuevo nueva still high low so";
const UP_TOO =
  "raised raising raise increased increasing increase went up higher more was before took still high so adding dose now aumentamos aumento subimos antes tomaba tomar dosis";
const DOWN_TOO =
  "lowered lowering lower decreased decreasing decrease reduced reducing went down less was before took dose now bajamos redujimos disminuyo antes tomaba tomar dosis";
const alsoSaid = ({ said, was, strength }: Partial<Record<PaperField, string | undefined>>) => {
  if (said === "new") return NEW_TOO;
  const amount = (text: string | undefined) =>
    Number(/\d[\d,]*(?:\.\d+)?/.exec(text ?? "")?.[0].replace(/,/g, "") ?? NaN);
  const [before, now] = [amount(was), amount(strength)];
  if (said !== "change" || !was || !(before > 0) || !(now > 0) || before === now) return "";
  return now > before ? UP_TOO : DOWN_TOO;
};

const AMOUNTS = new RegExp(`\\d[\\d.,/-]*\\s?(?:${STRENGTH_UNITS})(?!\\p{L})`, "giu");
const numbersIn = (text: string) =>
  (text.replace(/(?<=\d),(?=\d{3})/g, "").match(/\d+(?:\.\d+)?/g) ?? []).map((one) => String(Number(one)));
const LEFT = /\b(?:left|discharged|departed|went home|salio|egreso|alta)\b/;

/** A mark that points at a note somewhere else. */
const MARK = /[*†‡§¶#^~✗✘☐□]|\(\s*(?:\d|[a-z])\s*\)|[¹²³⁴⁵⁶]/iu;
const flat = (text: string) => text.replace(/\s+/g, " ").trim();

/** Words of a table's cell that say nothing against its medicine: what it is for, or what every list says. */
const ofReason = (text: string, own = "") => {
  const mine = new Set(foldHead(own).split(" "));
  return foldHead(foldHead(text).replace(KEEPS, " "))
    .split(" ")
    .every((word) => !word || WHY.has(word) || PLAIN.has(word) || mine.has(word));
};
/** What a cell that says changed may add: the dose before, or the day of the change. */
const SAID_TOO =
  /[\s(,;:–—-]*\b(?:was|from|antes|previously|on|today|hoy)?\s*\d[\d.,/]*\s?(?:mg|mcg|g|units?|mL|unidades)?(?:\s*(?:to|a)\s*\d[\d.,/]*\s?\p{L}*)?\s*(?:daily|a day|al dia)?\)?/giu;
const WAS_HOW_OFTEN = /\bwas (?:once|twice|three times) (?:a day|daily)\b/iu;
/** The word of what to do that such a cell opens with. */
const SAID_FIRST =
  /^\s*(?:new|added|changed?|increased?|decreased?|adjusted|dose|dosis|nuev[oa]|cambi\p{L}+|modificad[oa]|ajustad[oa]|agregad[oa]|no change|unchanged|same|continued?|continu\p{L}+|resume|sin cambios?|igual|reanud\p{L}+|seguir|(?:start(?:ed)?|inici\p{L}+|empezar)(?=\s*$))(?!\p{L})/iu;
/** Words by which a cell puts a medicine off, or leaves it to somebody ("ask first", "when your visit is over"). */
const PUTS_OFF =
  /\b(?:if|when|once|after|wait|pending|per|ask|call|start|next|talk|come|si|cuando|pregunte|llame|venga|proxima|espere|segun)\b/;
/** When a dose is next due, or was last given. */
const WHEN_HEAD = /\b(?:next|last|proxima|ultima) (?:dose|dosis)\b|\bnext due\b/;
const WHEN_SAYS =
  /^(?:(?:today|tonight|tomorrow|this|at|in|the|morning|afternoon|evening|noon|night|bedtime|as needed|hoy|manana|esta|la|por|noche|tarde|\d+|am|pm|a m|p m)(?: |$))+$/;
/** A heading over the row's own dose and how to take it, which are judged as its values. */
const HOW_HEAD = /\b(?:dose|dosis|directions?|instructions?|how|indicaciones)\b/;
const START_HEAD = /^(?:start\w*|begin\w*|first dose|date|inicio|empezar|comenzar|fecha)\b/;
const END_HEAD =
  /^(?:stop|end|ends|ended|until|through|finish|hasta|fin|termina)(?: (?:date|on|day|taking))?$/;
const dayAfter = (day: string) => new Date(Date.parse(day) + 86_400_000).toISOString().slice(0, 10);
/** Whether a cell beside a medicine for home may turn it round: under each heading only what is known does not. */
function turnsRow({ text, head, kind }: TableCell, own: string, until: string | undefined): boolean {
  if (!text || listAside(head, text)) return false;
  if (END_HEAD.test(head)) return true;
  const folded = foldHead(text);
  if (SOMEBODY.test(folded)) return true;
  if (kind === "reason") return !ofReason(text) || PUTS_OFF.test(folded) || mayTurn(text);
  if (
    kind === "when" ||
    kind === "given" ||
    kind === "time" ||
    WHEN_HEAD.test(head) ||
    START_HEAD.test(head)
  ) {
    // A day after the paper's own: it isn't taken yet.
    const days = paperMoments(text).flatMap(({ day }) => day ?? []);
    if (days.some((day) => (until ? day > dayAfter(until) : START_HEAD.test(head)))) return true;
    // An hour to take it that its directions may not have.
    if (kind === "time" && /[a-z]{3}/.test(folded)) return true;
    return !onlyGiven(text) && !WHEN_SAYS.test(folded);
  }
  if (kind ? kind !== "action" : HOW_HEAD.test(head)) return false;
  const said = statusOf(text);
  if (said === "stop") return true;
  const rest = (said === "change" ? text.replace(WAS_HOW_OFTEN, " ").replace(SAID_TOO, " ") : text).replace(
    SAID_FIRST,
    " ",
  );
  return PUTS_OFF.test(foldHead(rest)) || !ofReason(rest, own);
}

/** A few words on a line of their own among medicines that belong to the one over them. */
const OF_THE_ONE_OVER =
  /^(?:commonly known as|also known as|brand|generic|quantity|qty|refills?|what changed|(?:last|next) (?:dose|time|given|taken|filled|refill)|ordered by|prescribed by|given by|rx|pharmacy|conocid[oa] como|cantidad|indicaciones|instructions?|directions?)\b|^(?:for|para|take|use|inject|inhale|apply|give|tome|aplique|inyecte) (?:\d|one|two|half|a|una?|dos|media|with|con)\b(?!.*\b(?:if|only|when|si|solo|cuando)\b)/;
/** What a line among doses says of those under it, whatever it names: they are still to come. */
const NOT_YET = /\bnot yet\b|\b(?:ordered|scheduled|due)\b|^(?:once|after|when|until|if)\b/;
const HEAD_WORDS = 6;
/** Whether a line may head the medicines under it in words nobody here knows ("Husband", "Held for now"). */
const mayHead = (text: string, lists: PaperLists, long = false) =>
  /\p{L}{2}/u.test(text) &&
  !/^\p{Ll}|[.!?;]$/u.test(text) &&
  (long ||
    text.split(/\s+/).length <= (/\b(?:only|if|when|solo|si|cuando)\b/i.test(text) ? 2 : 1) * HEAD_WORDS) &&
  !OF_THE_ONE_OVER.test(foldHead(text)) &&
  !onlyGiven(text) &&
  (!ofReason(text.replace(/^(?:reason|motivo|indication)\b/i, "")) || PUTS_OFF.test(foldHead(text))) &&
  !mentionsIn(text, lists).length;

const AT_HOME: ReadonlySet<PaperPart["kind"]> = new Set(["homeMedicines", "medicineChanges", "allergies"]);

/**
 * The rows, each that the paper leaves open marked for a look. `mixed`: it holds two people's pages, or two stays'.
 * `until`: the last day of the stay or visit it tells. `dropped`: its lines that stand in no part (a page's head).
 */
export function gated(
  rows: readonly ScanRow<PaperField>[],
  parts: readonly PaperPart[],
  lists: PaperLists,
  {
    mixed = false,
    until,
    dropped = [],
  }: { mixed?: boolean; until?: string | undefined; dropped?: readonly string[] } = {},
): ScanRow<PaperField>[] {
  const noteOf = (kind: PaperPart["kind"], said: string, table = false, under = "") => ({
    kind,
    table,
    said,
    folded: foldHead(said),
    names: [under, said].flatMap((text) =>
      mentionsIn(text, lists).map(({ key, from, to }) => ({ key, word: text.slice(from, to) })),
    ),
  });
  const notes = [
    ...parts.flatMap(({ kind, heading, text }) => {
      const cells = pageRows({
        lines: text.lines.filter((line) => line.text.trim() && line.text !== NO_CHOICE),
      }).map((row) => row.cells.map((cell) => cell.text.trim()));
      const table = kind !== "given" && homeTableRows(text).length > 0;
      const ofMedicines = kind === "given" || kind === "homeMedicines" || kind === "medicineChanges";
      const named = !ofMedicines && !!heading && mentionsIn(heading, lists).length > 0;
      const alone = sentencesOf(cells.flatMap((row) => (row.length === 1 ? row : [])));
      // Under a heading that names a medicine each line is of it, and a line that is a name is what its heading says.
      const own = alone.map((said) =>
        !ofMedicines &&
        heading &&
        mentionsIn(said, lists).some(({ from, to }) => to - from >= said.length - 1)
          ? noteOf(kind, `${heading}: ${said}`)
          : noteOf(kind, said, table, named ? heading : ""),
      );
      // A note in two columns ("Losartan | Ask your kidney doctor first") is one sentence.
      const wide = ofMedicines
        ? cells.flatMap((row) =>
            row.length > 1 && NOT_THIS_ONE.test(foldHead(row.join(" ")))
              ? [noteOf("other", row.join(" "))]
              : [],
          )
        : cells
            .filter((row) => row.length > 1)
            .map((row) => noteOf(kind, row.join(" ").replace(/^\d+\. /, "")));
      // A heading with nothing under it is a sentence printed large; so is one over no list of medicines.
      const head =
        heading &&
        !TITLE.test(foldHead(heading)) &&
        (!ofMedicines || !cells.length || ofSomebody(heading) || NOT_THIS_ONE.test(foldHead(heading)))
          ? [noteOf("other", heading)]
          : [];
      return [...head, ...own, ...wide];
    }),
    ...dropped
      .filter(
        (said) => !TITLE.test(foldHead(said).replace(/ ?\b(?:page|pagina) \d+(?: (?:of|de) \d+)?$/, "")),
      )
      .map((said) => noteOf("other", said)),
  ];
  const lines = [
    ...parts.flatMap(({ kind, heading, text }) =>
      kind === "given" ? [] : [heading, ...text.lines.map((line) => line.text)],
    ),
    ...dropped,
  ].map(foldHead);
  /** The sentences no row of that part was read from: a row's own line said what it had to when it was made. */
  const openTo = (part: "home" | "given") => {
    const sources = rows
      .filter(({ doubt, reading }) => doubt !== "missed" && reading.values.part === part)
      .map(({ source }) => flat(source));
    return notes.filter(({ said }) => !sources.some((source) => source.includes(flat(said))));
  };
  const [forHome, forGiven] = [openTo("home"), openTo("given")];
  /** What stands under such a line, up to the part's end, as its rows open. */
  const headedOff = parts.flatMap(({ kind, text }) => {
    if (kind !== "given" && kind !== "homeMedicines" && kind !== "medicineChanges") return [];
    const all = pageRows({ lines: text.lines.filter((line) => line.text.trim()) }).map((row) =>
      row.cells.map((cell) => flat(cell.text)),
    );
    const at = all.findIndex(
      (cells) =>
        cells.length === 1 &&
        (kind !== "given" || /\d/.test(cells[0]!)
          ? mayHead(cells[0]!, lists)
          : mayHead(cells[0]!, lists, true) || NOT_YET.test(foldHead(cells[0]!))),
    );
    return at < 0 ? [] : all.slice(at + 1).map((cells) => ({ given: kind === "given", opens: cells[0]! }));
  });
  const names = (one: (typeof notes)[number]) => one.names.map(({ word }) => word).join(" ");
  /** A way to take one medicine, on a line of its own under it. */
  const ofRow = (said: string) =>
    /^(?:take|inject|apply|use|inhale|tome|tomar|inyecte|aplique) \d/i.test(said) &&
    !THESE.test(foldHead(said));
  const unnamed = (all: typeof notes) =>
    all.filter(
      (one) =>
        !one.names.length &&
        (!plain(one.said, "") ||
          (OF_MEDICINES.test(one.folded) && LEFT_TO.test(one.folded.replace(KEEPS, " ")))),
    );
  const known = (one: (typeof notes)[number]) =>
    LEGEND.test(one.said) || KNOWN_WHOLE.some((words) => words.test(one.folded));
  // What a sentence says of the whole list it says of every row, though one row took it for its own.
  const ofAll = notes.filter(
    (one) =>
      !forHome.includes(one) &&
      (NOT_THIS_ONE.test(one.folded) ||
        OF_WHAT_STANDS.test(one.folded) ||
        // Under a table a sentence that stands in a column may be the last row's, or the whole table's.
        (one.table && /^\p{Lu}.*\.$/u.test(one.said) && WHEN_TO_START.test(one.folded)) ||
        (THESE.test(one.folded) && (!/\d/.test(one.said) || /^this (?:list|page|paper)\b/.test(one.folded)))),
  );
  /** A medicine's last day, on a line under it: what stands over it ends, and its directions don't say so. */
  const ends = notes.some(
    ({ kind, said, folded }) =>
      AT_HOME.has(kind) &&
      (LAST_DAY.test(folded) ||
        (/^(?:last|final|ultim[oa]) (?:dose|day|dosis|dia)\b/.test(folded) &&
          paperMoments(said).some(({ day }) => !!day && !!until && day > until))),
  );
  const allNumbers = new Set(numbersIn(rows.flatMap((row) => Object.values(row.reading.values)).join(" ")));
  /** "What changed: … the new prescription is 112 mcg": a strength no row has, so one of them is the old one. */
  const elsewhere = notes.some(
    ({ said, folded }) =>
      /^(?:what changed|que cambio)\b/.test(folded) &&
      !/\b(?:were taking|was|used to|previously|before|tomaba|antes)\b/.test(folded) &&
      (said.match(AMOUNTS) ?? []).flatMap(numbersIn).some((one) => !allNumbers.has(one)),
  );
  const homeWide =
    ends ||
    elsewhere ||
    unnamed([...forHome, ...ofAll]).some((one) => {
      const said = one.folded.replace(KEEPS, " ").replace(NOT_MEDICINES, " ").replace(/ +/g, " ").trim();
      if (one.kind === "allergies" || known(one) || ofRow(one.said)) return false;
      if (NOT_THIS_ONE.test(one.folded) || ofSomebody(one.said) || OF_WHAT_STANDS.test(said)) return true;
      if (NOTHING_IN.test(said) || AVOIDS_CODE.test(one.said)) return true;
      if (STOPS_SOMETHING.test(said) && !STOPS_NO_MEDICINE.test(one.folded) && !TO_DO.test(said)) return true;
      if (WHEN_TO_START.test(said) && !TO_DO.test(said)) return true;
      return OF_MEDICINES.test(said) && (THESE.test(said) || mayTurn(said) || LEFT_TO.test(said));
    });
  const dosesWide = unnamed(forGiven).some(
    (one) =>
      !AT_HOME.has(one.kind) &&
      (OF_DOSES.test(one.folded) ||
        // "Maxipime was held at 9 PM": a dose of something nobody here can name.
        /\b(?:was|were|fue|fueron) (?:held|refused|missed|wasted|not (?:given|hung)|retenid[oa]s?|rechazad[oa]s?)\b/.test(
          one.folded,
        ) ||
        NOT_THIS_ONE.test(one.folded) ||
        (OF_INFUSIONS.test(one.folded) &&
          !/\b(?:do not (?:get|have|take)|avoid|no se (?:ponga|aplique)|evite)\b/.test(one.folded) &&
          (TAKES_BACK.test(one.folded) || /\d/.test(one.said)))) &&
      !known(one) &&
      !onlyGiven(withoutLater(one.said)),
  );
  const tables = parts
    .filter(({ kind }) => kind !== "given")
    .flatMap(({ text }) => homeTableRows(text))
    .map((cells) => {
      const name = cells.find(({ kind }) => kind === "name")?.text ?? cells[0]!.text;
      return { name: flat(name), cells, odd: cells.some((cell) => turnsRow(cell, name, until)) };
    });
  const turned = tables.filter(({ odd }) => odd).map(({ name }) => name);
  /** A number a table's row prints of how to take its medicine, that no value of the row has: a cell was lost. */
  const lost = (source: string, own: ReadonlySet<string>) =>
    tables.some(
      ({ name, cells }) =>
        source.includes(name) &&
        cells.some(
          ({ text, head, kind }) =>
            (kind === "strength" || kind === "how" || kind === "every" || (!kind && HOW_HEAD.test(head))) &&
            !listAside(head, text) &&
            numbersIn(text).some((number) => !own.has(number)),
        ),
    );
  /** When the person left, where a line says so: no dose was given there after it. */
  const left = notes
    .filter(({ folded }) => LEFT.test(folded))
    .flatMap(({ said }) =>
      paperMoments(said).flatMap(({ day, time }) => (day && time ? `${day}T${time}` : [])),
    )
    .sort()
    .at(-1);
  // One medicine at one minute in two amounts: two doses, or one printed twice, nobody can tell.
  const givenAt = new Map<string, Set<string>>();
  const momentsOf = ({ reading: { values } }: ScanRow<PaperField>) =>
    values.part !== "given" || !values.name
      ? []
      : [values.first, values.last, ...(values.times ?? "").split(" ")]
          .filter(Boolean)
          .map((moment) => `${medicineKey(values.name!, lists.genericOf)} ${moment}`);
  for (const row of rows)
    for (const at of momentsOf(row))
      givenAt.set(at, (givenAt.get(at) ?? new Set()).add(foldHead(row.reading.values.amount ?? "")));
  return rows.map((row) => {
    if (row.doubt) return row;
    if (momentsOf(row).some((at) => givenAt.get(at)!.size > 1)) return { ...row, doubt: "unsure" as const };
    if (mixed) return { ...row, doubt: "unsure" as const };
    const { values } = row.reading;
    const key = values.name ? medicineKey(values.name, lists.genericOf) : null;
    const given = values.part === "given";
    const source = flat(row.source);
    // What another row took for its own may still be said of this one.
    const about = notes.filter(
      (one) =>
        one.names.some((name) => name.key === key) &&
        ((given ? forGiven : forHome).includes(one) ||
          ((given ? TAKES_BACK.test(one.folded) : AT_HOME.has(one.kind)) &&
            !source.includes(flat(one.said)))),
    );
    if (headedOff.some((one) => one.given === given && source.includes(one.opens)))
      return { ...row, doubt: "unsure" as const };
    if (given && left && momentsOf(row).some((at) => at.slice(-left.length) > left))
      return { ...row, doubt: "unsure" as const };
    if (!given) {
      const numbers = new Set(numbersIn(Object.values(values).join(" ")));
      // A strength among the row's own lines that is none of its values: which one stands, nobody can tell.
      const another = (row.source.match(AMOUNTS) ?? []).flatMap(numbersIn).some((one) => !numbers.has(one));
      const bare = !numbers.size && /\binsulin/i.test(`${values.name} ${values.nameRead}`);
      if (another || bare || lost(source, numbers)) return { ...row, doubt: "unsure" as const };
    }
    const own = `${Object.values(values).join(" ")} ${alsoSaid(values)}`;
    // A medicine no list knows: whatever else the paper says of it is found by its first word alone.
    if (!values.name && !given) {
      const [word = ""] = foldHead(values.nameRead ?? "").split(" ");
      if (word.length < 3 || lines.filter((line) => line.split(" ").includes(word)).length > 1)
        return { ...row, doubt: "unsure" as const };
    }
    const called = foldHead(`${values.name ?? ""} ${values.nameRead ?? ""}`).split(" ");
    const misspelt = notes.some(
      (one) =>
        !one.names.length &&
        !source.includes(flat(one.said)) &&
        (!given || TAKES_BACK.test(one.folded)) &&
        one.folded.split(" ").some((word) => called.some((name) => oneOff(word, name))),
    );
    const held = given
      ? dosesWide ||
        about.some(
          (one) =>
            !/^(?:next dose|proxima dosis)\b/.test(one.folded) &&
            (OF_DOSES.test(one.folded) || (!AT_HOME.has(one.kind) && TAKES_BACK.test(one.folded))) &&
            !onlyGiven(withoutLater(one.said), names(one)) &&
            !plain(one.said, `${names(one)} ${WENT_WELL}`),
        ) ||
        misspelt
      : homeWide ||
        turned.some((name) => source.includes(name)) ||
        MARK.test(row.source) ||
        misspelt ||
        about.some(
          (one) =>
            !ORDERED.test(foldHead(flat(one.said).replace(source, ""))) &&
            (!plain(one.said, `${own} ${names(one)}`) || leavesOpen(one.said, `${own} ${names(one)}`)) &&
            // A dose of the stay ("losartan 50 mg by mouth 12/18 9:00 AM") says nothing of what to take at home.
            !(
              paperMoments(one.said).some(({ time }) => time) && onlyGiven(withoutLater(one.said), names(one))
            ),
        );
    return held ? { ...row, doubt: "unsure" as const } : row;
  });
}
