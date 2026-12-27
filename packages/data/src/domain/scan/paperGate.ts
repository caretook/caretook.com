import type { PaperField, PaperLists } from "./paperMedicines";
import type { PaperPart } from "./paperParts";
import type { ScanRow } from "./target";

import { foldHead } from "./pageColumns";
import { pageRows } from "./pageRows";
import { medicineKey } from "./drugMatch";
import { mentionsIn } from "./paperMedicines";
import { paperMoments } from "./paperMoment";
import { NO_CHOICE } from "./paperTables";
import { mayTurn, onlyGiven, sentencesOf, withoutLater } from "./paperSure";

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
  /\b(?:medic\w+|meds?|pills?|tablets?|capsules?|drugs?|prescriptions?|lists?|nsaids?|\w*thinners?|\w*blockers?|inhibitors?|anticoagulants?|antibiotics?|diuretics?|arbs?|steroids?|statins?|insulin|pastillas?|tabletas?|comprimidos?|recetas?|listas?|anticoagulantes?|antibioticos?|diureticos?|farmacos?)\b/;
/** … as the person's own, or the ones of this paper: whatever it says of them may be said of any row. */
const THESE =
  /\b(?:your|these|this|the|my|any|all|sus?|est[ao]s?|el|la|los|las|mis?) (?:\w+ ){0,4}(?:medic\w+|meds?|pills?|tablets?|capsules?|drugs?|prescriptions?|lists?|thinners?|\w*blockers?|anticoagulants?|antibiotics?|diuretics?|insulin|pastillas?|tabletas?|comprimidos?|recetas?|listas?|anticoagulantes?|antibioticos?|diureticos?)\b/;
/** Somebody else's paper, or one that is wrong. */
const NOT_THIS_ONE =
  /\b(?:in error|by mistake|another (?:patient|person)|wrong|belongs?|out of date|por error|otr[oa] pacien\w+|equivocad[oa])\b/;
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
];
/** … and what a sentence calls the doses a record tells, or says of all of them. */
const OF_DOSES =
  /\b(?:doses?|dosis|administered|administrad\w+|refused|declined|missed|charted|not (?:be )?given|never given|times (?:shown|listed|above|below|are)|orders|error|wrong|another patient|no se (?:dio|dieron|administr\w+)|rechaz\w+)\b/;
/** The key to a record's marks: a row that carries one is held by its mark. */
const LEGEND = /^\S{1,12}(?: \S+)?\s*=/;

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

/** A mark that points at a note somewhere else. */
const MARK = /[*†‡§¶#^~✗✘☐□]|\(\s*(?:\d|[a-z])\s*\)|[¹²³⁴⁵⁶]/iu;
const flat = (text: string) => text.replace(/\s+/g, " ").trim();

const AT_HOME: ReadonlySet<PaperPart["kind"]> = new Set(["homeMedicines", "medicineChanges", "allergies"]);

/** The rows, each that the paper leaves open marked for a look. */
export function gated(
  rows: readonly ScanRow<PaperField>[],
  parts: readonly PaperPart[],
  lists: PaperLists,
): ScanRow<PaperField>[] {
  const notes = parts.flatMap(({ kind, text }) => {
    const cells = pageRows({
      lines: text.lines.filter((line) => line.text.trim() && line.text !== NO_CHOICE),
    }).map((row) => row.cells.map((cell) => cell.text.trim()));
    return sentencesOf(cells.flatMap((row) => (row.length === 1 ? row : []))).map((said) => ({
      kind,
      said,
      folded: foldHead(said),
      names: mentionsIn(said, lists).map(({ key, from, to }) => ({ key, word: said.slice(from, to) })),
    }));
  });
  /** The sentences no row of that part was read from: a row's own line said what it had to when it was made. */
  const openTo = (part: "home" | "given") => {
    const sources = rows
      .filter(({ doubt, reading }) => doubt !== "missed" && reading.values.part === part)
      .map(({ source }) => flat(source));
    return notes.filter(({ said }) => !sources.some((source) => source.includes(flat(said))));
  };
  const [forHome, forGiven] = [openTo("home"), openTo("given")];
  const names = (one: (typeof notes)[number]) => one.names.map(({ word }) => word).join(" ");
  /** A way to take one medicine, on a line of its own under it. */
  const ofRow = (said: string) =>
    /^(?:take|inject|apply|use|inhale|tome|tomar|inyecte|aplique) \d/i.test(said) &&
    !THESE.test(foldHead(said));
  const unnamed = (all: typeof notes) => all.filter((one) => !one.names.length && !plain(one.said, ""));
  const known = (one: (typeof notes)[number]) =>
    LEGEND.test(one.said) || KNOWN_WHOLE.some((words) => words.test(one.folded));
  const homeWide = unnamed(forHome).some((one) => {
    const said = one.folded.replace(KEEPS, " ").replace(NOT_MEDICINES, " ").replace(/ +/g, " ").trim();
    if (one.kind === "allergies" || known(one) || ofRow(one.said)) return false;
    return NOT_THIS_ONE.test(said) || (OF_MEDICINES.test(said) && (THESE.test(said) || mayTurn(said)));
  });
  const dosesWide = unnamed(forGiven).some(
    (one) =>
      !AT_HOME.has(one.kind) &&
      OF_DOSES.test(one.folded) &&
      !known(one) &&
      !onlyGiven(withoutLater(one.said)),
  );
  return rows.map((row) => {
    if (row.doubt) return row;
    const { values } = row.reading;
    const key = values.name ? medicineKey(values.name, lists.genericOf) : null;
    const given = values.part === "given";
    const about = (given ? forGiven : forHome).filter((one) => one.names.some((name) => name.key === key));
    const own = `${Object.values(values).join(" ")} ${alsoSaid(values)}`;
    const held = given
      ? dosesWide ||
        about.some(
          (one) =>
            OF_DOSES.test(one.folded) &&
            !onlyGiven(withoutLater(one.said), names(one)) &&
            !plain(one.said, names(one)),
        )
      : homeWide ||
        MARK.test(row.source) ||
        about.some(
          (one) =>
            !plain(one.said, `${own} ${names(one)}`) &&
            // A dose of the stay ("losartan 50 mg by mouth 12/18 9:00 AM") says nothing of what to take at home.
            !(
              paperMoments(one.said).some(({ time }) => time) && onlyGiven(withoutLater(one.said), names(one))
            ),
        );
    return held ? { ...row, doubt: "unsure" as const } : row;
  });
}
