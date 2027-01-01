import { foldSearchText } from "../search/search";

// An allergy to a kind of medicine ("Allergies: statins") speaks of every medicine of that kind on the list. A
// small fixed table of the kinds people write, never a guess from a name's ending. It only ever puts rows in
// doubt.
//
// Members: the FDA's own established pharmacologic classes (public domain), as the National Drug Code Directory's
// product.txt gives them (PHARM_CLASSES, its file of 2026-12-31; the same file buildDrugNames.mjs takes): each
// medicine sold as one of the class, by its plain name without the salt. The FDA splits some kinds people name as
// one: sulfonamide antibacterial and antimicrobial; quinolone antimicrobial and fluoroquinolone antibacterial;
// macrolide, macrolide antimicrobial and macrolide antibacterial; the tetracycline-class drug, antimicrobial and
// antibacterial. Opioids are its opioid agonists, the partial one and the agonist/antagonists (butorphanol, nalbuphine,
// pentazocine), without three nobody means by one: loperamide and eluxadoline, which act on the gut, and
// difelikefalin, given for the itch of dialysis.
//
// Where the directory says no class, by what the medicine's own US label calls it: levofloxacin and cefprozil (sold,
// their class left blank); and some no longer sold, which an old list may still name (cefditoren, chlorpropamide,
// eprosartan, tolazamide, tolbutamide, and the opioids alfentanil and propoxyphene). Glibenclamide is glyburide's
// name elsewhere.
//
// Each kind is known by its English and its Spanish name, in our plain words. Ours too, by their names' plain sense:
// beta-lactams, beta blockers, proton pump inhibitors and benzodiazepines (`MORE_KINDS`).

const PENICILLINS = "amoxicillin ampicillin dicloxacillin nafcillin oxacillin penicillin piperacillin";
const CEPHALOSPORINS =
  "cefaclor cefadroxil cefazolin cefdinir cefditoren cefepime cefiderocol cefixime cefotaxime cefotetan cefoxitin " +
  "cefpodoxime cefprozil ceftaroline ceftazidime ceftobiprole ceftolozane ceftriaxone cefuroxime cephalexin";

type Kinds = readonly (readonly [said: RegExp, members: string])[];
const KINDS: Kinds = [
  [
    /\bace[- ]?(?:i|inhibitors?)\b|\biecas?\b|\binhibidor(?:es)? de la (?:eca\b|enzima (?:convertidora|conversora)\b)/,
    "benazepril captopril enalapril enalaprilat fosinopril lisinopril moexipril perindopril quinapril ramipril trandolapril",
  ],
  [
    /\barbs?\b|\bangiotensin (?:ii |2 )?receptor blockers?\b|\bara[- ]?(?:ii|2)\b|\b(?:antagonistas?|bloqueador(?:es)?) (?:de |del |de los |de la )?(?:receptor(?:es)? )?(?:de |de la )?angiotensina\b/,
    "azilsartan candesartan eprosartan irbesartan losartan olmesartan sparsentan telmisartan valsartan",
  ],
  [
    /\bstatins?\b|\bestatinas?\b/,
    "atorvastatin fluvastatin lovastatin pitavastatin pravastatin rosuvastatin simvastatin",
  ],
  [/\bpenicillins?\b|\bpcn\b|\bpenicilinas?\b/, PENICILLINS],
  [/\bcephalosporins?\b|\bcefalosporinas?\b/, CEPHALOSPORINS],
  [
    /\bsulfas?\b|\bsulfonamides?\b|\bsulfonamidas?\b|\bsulfamidas?\b/,
    "mafenide sulfacetamide sulfadiazine sulfamethoxazole",
  ],
  [
    /\bsulfonylureas?\b|\bsulfonilureas?\b/,
    "chlorpropamide glibenclamide glimepiride glipizide glyburide tolazamide tolbutamide",
  ],
  [/\bmacrolid(?:e|o)s?\b/, "azithromycin clarithromycin erythromycin fidaxomicin"],
  [
    /\b(?:fluoro)?quinolon(?:e|a)s?\b/,
    "besifloxacin ciprofloxacin delafloxacin finafloxacin gatifloxacin levofloxacin moxifloxacin ofloxacin",
  ],
  [
    /\btetracyclines?\b|\btetraciclinas?\b/,
    "demeclocycline doxycycline eravacycline minocycline omadacycline sarecycline tetracycline tigecycline",
  ],
  [
    /\bnsaids?\b|\bnon-?steroidal\b|\baines?\b|\bno esteroide(?:o|a)s?\b/,
    "aspirin bromfenac celecoxib diclofenac diflunisal etodolac fenoprofen flurbiprofen ibuprofen indomethacin " +
      "ketoprofen ketorolac mefenamic meloxicam nabumetone naproxen nepafenac oxaprozin piroxicam sulindac tolmetin",
  ],
  [
    /\b(?:opioids?|opiates?|narcotics?|opioides?|opiaceos?|narcoticos?)\b/,
    "alfentanil buprenorphine butorphanol codeine dihydrocodeine fentanyl hydrocodone hydromorphone levorphanol " +
      "meperidine methadone morphine nalbuphine oxycodone oxymorphone pentazocine propoxyphene remifentanil " +
      "sufentanil tapentadol tramadol",
  ],
];

/** Kinds that only make a relative wait (`allergyRelatives`): elsewhere a line that says one is still an unknown one. */
const MORE_KINDS: Kinds = [
  [
    /\bbeta[- ]?lactams?\b|\bbetalactamicos?\b/,
    `${PENICILLINS} ${CEPHALOSPORINS} aztreonam ertapenem imipenem meropenem`,
  ],
  [
    /\bbeta[- ]?blockers?\b|\b(?:beta ?bloqueador(?:es)?|betabloqueantes?)\b/,
    "acebutolol atenolol betaxolol bisoprolol carvedilol esmolol labetalol metoprolol nadolol nebivolol penbutolol " +
      "pindolol propranolol sotalol timolol",
  ],
  [
    /\bppis?\b|\bproton pump inhibitors?\b|\binhibidor(?:es)? de la bomba de protones\b/,
    "dexlansoprazole esomeprazole lansoprazole omeprazole pantoprazole rabeprazole",
  ],
  [
    /\bbenzos?\b|\bbenzodiazepines?\b|\bbenzodia[zc]epinas?\b/,
    "alprazolam chlordiazepoxide clobazam clonazepam clorazepate diazepam estazolam flurazepam lorazepam midazolam " +
      "oxazepam quazepam temazepam triazolam",
  ],
];

/** A line with a denial of an allergy anywhere in it: with none, every kind it names holds. */
const NONE =
  /\b(?:no|denies|without)\b.*\b(?:allerg\w*|reactions?|intoleranc\w*)\b|\bdenies\b|\b(?:sin|niega|ninguna?)\b.*\b(?:alergi\w*|reaccion\w*|intoleranci\w*)\b|\bniega\b/;

/** Where a denial ends: a mark, or a word that takes something out of it ("No known allergies except statins"). */
const CLAUSE = /[;,.()[\]]|\s[-–—/]\s|\b(?:but|except|other than|besides|excepto|salvo|pero|menos)\b/;
/** The noun only: "no penicilina alérgico" is a "no" to something else, then an allergy. */
const NOUN =
  "(?:allerg(?:y|ies)|intolerances?|sensitivit(?:y|ies)|alergias?|intolerancias?|sensibilidad(?:es)?)";
const REACTION = `(?:${NOUN}|allergic|alergicas?|reactions?|reaccion(?:es)?)`;
/** All that may stand between a denial and the kind it denies. */
const LEADS = `((?:[\\s/]|(?:${REACTION}|known|any|history|hx|of|to|the|drug|or|and|nor|a|al|las?|los|el|de|con|conocidas?|ni|o|y)\\b)*)$`;
/** A denial opens its clause: a "no" after another label answers that one ("Food allergy: no Penicillin …"). */
const OPENS = "^\\s*(?:(?:allergies|alergias)\\s*:)?\\s*(?:(?:the\\s+)?(?:patient|pt|paciente)\\s+)?";
const DENIES = new RegExp(`${OPENS}(?:denies|niega)\\b${LEADS}`);
const SAYS_NO = new RegExp(`${OPENS}(?:no|without|sin|ningun[ao]?)\\b${LEADS}`);
const REACTS = new RegExp(`\\b${REACTION}\\b`);
const REACTS_TO = new RegExp(`\\b${REACTION}\\s+(?:(?:known|conocidas?)\\s+)?(?:to|of|a|al|de|con)\\b`);
const THEN_NOUN = new RegExp(`^\\s*${NOUN}\\b`);
/** All that may follow the kind in its clause: any more limits the denial ("until 2020", "allergy test yet"). */
const TAIL = new RegExp(`^(?:[\\s/!?*]|(?:${REACTION}|or|and|nor|o|y|ni|known|conocidas?|the|a|las?)\\b)*$`);
/** The kind is a label of its own, or is answered: "Penicillin allergy: yes", "penicilina - sí". */
const ANSWERED = new RegExp(`^\\s*${REACTION}?\\s*(?:[:=]|(?:yes|si|positive|positivo)\\b)`);

/**
 * "No allergy to NSAIDs", "No penicillin allergy", "Sin alergia a penicilinas": the clause says there is none of
 * that kind. It must open with the denial and only lead to the kind: a symptom or another allergy denied beside it
 * ("statins (muscle pain; denies rash)", "statins, no known food allergies") denies no kind. In doubt it holds.
 */
const isDenied = (before: string, after: string, next: string) => {
  if (ANSWERED.test(`${after} ${next}`)) return false;
  const noKinds = (said: string) =>
    KINDS.reduce((text, [kind]) => text.replace(new RegExp(kind.source, "g"), " "), said);
  if (!TAIL.test(noKinds(after))) return false;
  const lead = noKinds(before);
  const denies = DENIES.exec(lead);
  if (denies) return !REACTS.test(denies[1]!) || REACTS_TO.test(denies[1]!);
  const no = SAYS_NO.exec(lead);
  return no !== null && (REACTS.test(no[1]!) ? REACTS_TO.test(no[1]!) : THEN_NOUN.test(after));
};

/** A label that says only that allergies follow ("Known allergies:"): a denial may open after it. */
const LABEL =
  /^\s*(?:(?:known|drug|medications?|medicines?|allerg(?:y|ies)|intolerances?|sensitivit(?:y|ies)|reactions?|list|and|or|alergias?|intolerancias?|reacciones|conocidas?|medicamentos|a|y|o)\b[\s/&]*)+:/;
/** Stands for a kind's name of any number of words ("beta blockers") while its clause is judged. */
const A_KIND = "qqkind";

/**
 * A line less the clauses that only deny an allergy ("Denies codeine allergy; penicillin - rash"), as `isDenied`
 * tells one. `isAllergen`: a word that names what people are allergic to, a medicine's name included.
 */
export function lessDenied(line: string, isAllergen: (word: string) => boolean): string {
  const said = foldSearchText(line);
  if (!NONE.test(said)) return line;
  const lessNames = (text: string) =>
    text.replace(/[\p{L}\p{N}]+/gu, (word) =>
      word === A_KIND || (isAllergen(word) && !REACTS.test(word)) ? " " : word,
    );
  const oneWord = (text: string) =>
    [...KINDS, ...MORE_KINDS].reduce(
      (kept, [kind]) => kept.replace(new RegExp(kind.source, "g"), A_KIND),
      text,
    );
  return said
    .replace(LABEL, "")
    .split(CLAUSE)
    .filter((part, at, clauses) => {
      const clause = oneWord(part);
      return ![...clause.matchAll(/\p{L}{3,}/gu)].some(({ 0: word, index }) =>
        isDenied(
          lessNames(clause.slice(0, index)),
          lessNames(clause.slice(index + word.length)),
          clauses[at + 1] ?? "",
        ),
      );
    })
    .join("; ");
}

/**
 * The medicines of each kind that a line names, or that a medicine it names is of ("codeine": every opioid).
 * One penicillin asks about the penicillins, not about every beta-lactam. `named`: its medicines' generic names.
 */
export const allergyRelatives = (line: string, named: readonly string[]): ReadonlySet<string> => {
  const said = foldSearchText(line);
  const names = new Set(named.flatMap((name) => foldSearchText(name).split(/[\s-]+/)));
  return new Set(
    [...KINDS, ...MORE_KINDS].flatMap(([kind, members]) => {
      const all = members.split(" ");
      const isNamed = !kind.source.includes("lactam") && all.some((member) => names.has(member));
      return isNamed || kind.test(said) ? all : [];
    }),
  );
};

/** The medicines of every kind a line under allergies names, or none ("statins", "PCN", "ACE inhibitors"). */
export function allergyClassMembers(line: string): ReadonlySet<string> {
  const said = foldSearchText(line);
  const none = NONE.test(said);
  const clauses = none ? said.split(CLAUSE) : [said];
  const named = KINDS.filter(([kind]) =>
    clauses.some((clause, at) =>
      [...clause.matchAll(new RegExp(kind.source, "g"))].some(
        ({ 0: name, index }) =>
          !none ||
          !isDenied(clause.slice(0, index), clause.slice(index + name.length), clauses[at + 1] ?? ""),
      ),
    ),
  );
  return new Set(named.flatMap(([, members]) => members.split(" ")));
}
