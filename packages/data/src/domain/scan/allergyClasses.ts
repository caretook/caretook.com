import { foldSearchText } from "../search/search";

// An allergy to a kind of medicine ("Allergies: statins") speaks of every medicine of that kind on the list. A
// small fixed table of the kinds people write, never a guess from a name's ending. It only ever puts rows in
// doubt.
//
// Members: the National Library of Medicine's RxClass (rxnav.nlm.nih.gov/REST/rxclass), read 2026-12-26, less
// those not sold in the United States. By ATC class: C09AA ACE inhibitors, C09CA angiotensin receptor blockers,
// C10AA statins, J01C penicillins, J01DB to J01DE cephalosporins, J01E sulfonamides, J01FA macrolides, J01MA
// quinolones, J01AA tetracyclines, A10BB sulfonylureas (with glibenclamide, glyburide's name elsewhere). By the
// FDA's own classes: N0000175722 NSAIDs, N0000175690 opioids (without loperamide and difelikefalin, which nobody
// means by one). Each kind is known by its English and its Spanish name; the Spanish ones are our plain
// translations, for RxClass has none.
//
// Ours, not RxClass's: "antibiotics" (every antibiotic above and the other common ones), beta-lactams, beta
// blockers, proton pump inhibitors and benzodiazepines, by their names' plain sense; and beside the sulfonamides the
// three whose own leaflets warn of a sulfa allergy (sulfasalazine, celecoxib, zonisamide). Beside the classes above,
// members of the same kind that RxClass files by another use: those for the eye or the skin (sulfacetamide,
// besifloxacin, gatifloxacin, bacitracin), salsalate, and the opioids butorphanol, nalbuphine and pentazocine.

const KINDS: readonly (readonly [said: RegExp, members: string])[] = [
  [
    /\bace[- ]?(?:i|inhibitors?)\b|\biecas?\b|\binhibidor(?:es)? de la (?:eca\b|enzima (?:convertidora|conversora)\b)/,
    "benazepril captopril enalapril fosinopril lisinopril moexipril perindopril quinapril ramipril trandolapril",
  ],
  [
    /\barbs?\b|\bangiotensin (?:ii |2 )?receptor blockers?\b|\bara[- ]?(?:ii|2)\b|\b(?:antagonistas?|bloqueador(?:es)?) (?:de |del |de los |de la )?(?:receptor(?:es)? )?(?:de |de la )?angiotensina\b/,
    "azilsartan candesartan eprosartan irbesartan losartan olmesartan telmisartan valsartan",
  ],
  [
    /\bstatins?\b|\bestatinas?\b/,
    "atorvastatin fluvastatin lovastatin pitavastatin pravastatin rosuvastatin simvastatin",
  ],
  [
    /\bpenicillins?\b|\bpcns?\b|\bpenicilinas?\b|\bamox\b|\bpen[ -]?vk\b/,
    "amoxicillin ampicillin dicloxacillin nafcillin oxacillin penicillin piperacillin",
  ],
  [
    /\bcephalosporins?\b|\b(?:rocephin|ceftin|omnicef)\b|\bcefalosporinas?\b/,
    "cefaclor cefadroxil cefazolin cefdinir cefditoren cefepime cefixime cefotaxime cefotetan cefoxitin " +
      "cefpodoxime cefprozil ceftazidime ceftriaxone cefuroxime cephalexin",
  ],
  [
    /\bsul(?:f|ph)as?\b|\bsulfonamides?\b|\bsulfonamidas?\b|\bsulfamidas?\b|\bseptra\b|\bsm[xz]\b/,
    "sulfacetamide sulfadiazine sulfamethoxazole sulfisoxazole sulfasalazine celecoxib zonisamide",
  ],
  [
    /\bsulfonylureas?\b|\bsulfonilureas?\b/,
    "chlorpropamide glibenclamide glimepiride glipizide glyburide tolazamide tolbutamide",
  ],
  [/\bmacrolid(?:e|o)s?\b|\bbiaxin\b|\bz-?pac?ks?\b/, "azithromycin clarithromycin erythromycin"],
  [
    /\b(?:fluoro)?quinolon(?:e|a)s?\b/,
    "besifloxacin ciprofloxacin delafloxacin gatifloxacin levofloxacin moxifloxacin ofloxacin",
  ],
  [
    /\btetracyclines?\b|\btetraciclinas?\b/,
    "demeclocycline doxycycline eravacycline minocycline omadacycline sarecycline tetracycline tigecycline",
  ],
  [
    /\bnsaids?\b|\bnon-?steroidal\b|\banti-?inflammator(?:y|ies)\b|\bantiinflamatorios?\b|\btoradol\b|\baines?\b|\bno esteroide(?:o|a)s?\b/,
    "aspirin bromfenac celecoxib diclofenac diflunisal etodolac fenoprofen flurbiprofen ibuprofen indomethacin " +
      "ketoprofen ketorolac mefenamic meloxicam nabumetone naproxen nepafenac oxaprozin piroxicam salsalate sulindac tolmetin",
  ],
  [
    /\btylenol (?:#|no\.? ?|number )?[34]\b|\b(?:ms contin|percodan|duragesic|lortab|opioids?|opiates?|narcotics?|opioides?|opiaceos?|narcoticos?)\b/,
    "alfentanil benzhydrocodone buprenorphine butorphanol codeine dihydrocodeine fentanyl hydrocodone hydromorphone levorphanol meperidine " +
      "methadone morphine nalbuphine oxycodone oxymorphone pentazocine propoxyphene remifentanil sufentanil tapentadol tramadol",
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
  [
    /\bbeta[- ]?lactams?\b|\bbetalactamicos?\b/,
    "amoxicillin ampicillin dicloxacillin nafcillin oxacillin penicillin piperacillin cefaclor cefadroxil cefazolin " +
      "cefdinir cefepime cefixime cefotaxime cefoxitin cefpodoxime cefprozil ceftazidime ceftriaxone cefuroxime " +
      "cephalexin aztreonam ertapenem imipenem meropenem",
  ],
];
const isAntibiotic = /penicillins|cephalosporins|sulfonamides|macrolid|quinolon|tetracyclines/;
const ANTIBIOTICS =
  KINDS.filter(([kind]) => isAntibiotic.test(kind.source))
    .map(([, members]) => members)
    .join(" ")
    .replace(/ (?:celecoxib|zonisamide)/g, "") +
  " bacitracin clindamycin fidaxomicin fosfomycin polymyxin gentamicin linezolid metronidazole mupirocin neomycin nitrofurantoin rifaximin rifampin " +
  "tinidazole tobramycin trimethoprim vancomycin aztreonam ertapenem imipenem meropenem";
const ANTIBIOTIC = /\bantibiotics?\b|\bantibioticos?\b/;
/** "Sulfonamide antibiotics", "Vancomycin - rash (antibiotic)": the word says what the one named is, not all of them. */
const ITS_KIND = new RegExp(
  `(?:${KINDS.map(([kind]) => kind.source).join("|")}|\\btriple)\\s+antibiotic(?:o?s|o)?\\b|(?<=\\p{L}.*)\\(antibiotico?\\)`,
  "gu",
);
const MEMBERS = new Set(KINDS.flatMap(([, members]) => members.split(" ")));
/** Whether a medicine, by its plain generic name, is of a kind people write as an allergy. */
export const isAllergyKindMember = (name: string) => MEMBERS.has(foldSearchText(name));

const TAKEN_FOR_ALLERGY = new Set(
  (
    "epinephrine diphenhydramine cetirizine levocetirizine loratadine desloratadine fexofenadine hydroxyzine " +
    "chlorpheniramine hydrocortisone triamcinolone betamethasone clobetasol mometasone fluticasone fluocinonide " +
    "budesonide azelastine olopatadine ketotifen montelukast cromolyn calamine prednisone prednisolone methylprednisolone"
  ).split(" "),
);
/** Whether a medicine is one taken for a rash, an itch or a reaction: "EpiPen - anaphylaxis" says what it is for. */
export const isTakenForAllergy = (name: string) => TAKEN_FOR_ALLERGY.has(foldSearchText(name));

/** One medicine under two names, or an allergen that a medicine is made of: an allergy to one asks about the other. */
const KIN: readonly (readonly [said: RegExp, members: string])[] = [
  [/\b(?:es)?omeprazole\b/, "omeprazole esomeprazole"],
  [/\b(?:dex)?lansoprazole\b/, "lansoprazole dexlansoprazole"],
  [/\b(?:es)?citalopram\b/, "citalopram escitalopram"],
  [/\b(?:lev)?albuterol\b/, "albuterol levalbuterol"],
  [/\b(?:levo)?cetirizine\b/, "cetirizine levocetirizine"],
  [/\b(?:des)?loratadine\b/, "loratadine desloratadine"],
  [
    /\b(?:(?:methyl)?predniso(?:lo)?ne|(?:hydro)?cortisone|cortisona|dexamethasone)\b/,
    "prednisone prednisolone methylprednisolone hydrocortisone cortisone dexamethasone",
  ],
  [/\b(?:ar)?modafinil\b/, "modafinil armodafinil"],
  [/\b(?:des)?venlafaxine\b/, "venlafaxine desvenlafaxine"],
  [/\bmethylphenidate\b|\bdexmethylphenidate\b/, "methylphenidate dexmethylphenidate"],
  [/\b(?:iodine|contrast|yodo)\b/, "iodine iodide amiodarone"],
  [/\b(?:shellfish|shrimp|crab|lobster|mariscos?|camaron(?:es)?)\b/, "krill glucosamine"],
  [/\b(?:fish|pescado)\b/, "fish omega icosapent lovaza"],
  [/\b(?:wheat|gluten|trigo)\b/, "wheat"],
  [/\b(?:paracetamol|acetaminophen|acetaminofen)\b/, "acetaminophen paracetamol"],
  [/\btriple antibiotic\b|\bneosporin\b/, "neomycin bacitracin polymyxin"],
  // Brands with one of these in them, whose parts the names' list doesn't give.
  [
    /\b(?:aspirin|nsaids?|aggrenox|percodan|excedrin|fiorinal)\b/,
    "aspirin aggrenox percodan excedrin fiorinal",
  ],
  // "Losartan potassium": there it is the salt.
  [/(?<!\p{L}{3}[ -])\bpotassium\b/u, "klor klorcon potassium"],
  [/\b(?:sulfas?|sulfonamides?)\b/, "dapsone"],
  [/\b(?:premarin|estrogens?|estradiol)\b/, "estradiol estrogen estrogens estropipate"],
  // Kinds said by name only: an allergy to one of these asks about no other of them.
  [
    /\b(?:cortico)?steroids?\b|(?<!\bno )\b(?:cortico)?esteroid(?:e|es)\b/,
    "prednisone prednisolone methylprednisolone dexamethasone hydrocortisone cortisone betamethasone triamcinolone " +
      "budesonide fluticasone mometasone clobetasol fluocinonide beclomethasone",
  ],
  [/\bssris?\b/, "citalopram escitalopram fluoxetine fluvoxamine paroxetine sertraline"],
  [
    /\b(?:thiazides?|tiazidas?)\b/,
    "hydrochlorothiazide chlorothiazide chlorthalidone indapamide metolazone methyclothiazide",
  ],
  [
    /\bcalcium channel blockers?\b|\bccbs?\b/,
    "amlodipine diltiazem felodipine isradipine levamlodipine nicardipine nifedipine nimodipine nisoldipine verapamil",
  ],
];
/** The words of a medicine's name an allergy line speaks of beside its kinds. `named`: the listed names in it, plain. */
export const allergyKin = (line: string, named: readonly string[]): string[] => {
  const said = `${foldSearchText(line)} ${named.join(" ")}`;
  return KIN.flatMap(([one, members]) => (one.test(said) ? members.split(" ") : []));
};

/** Whether two words are one letter apart: one more, one less, another, or two swapped. */
const isLetterOff = (a: string, b: string) => {
  let from = 0;
  while (from < a.length && a[from] === b[from]) from++;
  const [one, other] = [a.slice(from), b.slice(from)];
  return (
    one.slice(1) === other.slice(1) ||
    one.slice(1) === other ||
    one === other.slice(1) ||
    (one.length > 1 && one[0] === other[1] && one[1] === other[0] && one.slice(2) === other.slice(2))
  );
};
/** The allergen a word no list has is a letter off ("Penicilin", "Codine"), or null. It only holds rows. */
export const nearAllergen = (word: string): string | null => {
  const said = foldSearchText(word);
  return said.length < 6 ? null : ([...MEMBERS].find((member) => isLetterOff(said, member)) ?? null);
};

/**
 * The other medicines of each kind a named one is of ("codeine": every opioid): an allergy to one asks about them.
 * One penicillin asks about the penicillins, not about every beta-lactam.
 */
export const allergyRelatives = (named: readonly string[]): string[] => {
  const said = new Set(named.flatMap((name) => foldSearchText(name).split(/[\s-]+/)));
  return KINDS.filter(([kind]) => !kind.source.includes("lactam"))
    .map(([, members]) => members.split(" "))
    .filter((members) => members.some((member) => said.has(member)))
    .flat();
};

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

/**
 * A line less the clauses that only deny an allergy ("Denies codeine allergy; penicillin - rash"), as `isDenied`
 * tells one. `isAllergen`: a word that names what people are allergic to, a medicine's name included.
 */
export function lessDenied(line: string, isAllergen: (word: string) => boolean): string {
  const said = foldSearchText(line);
  if (!NONE.test(said)) return line;
  const lessNames = (text: string) =>
    text.replace(/[\p{L}\p{N}]+/gu, (word) => (isAllergen(word) && !REACTS.test(word) ? " " : word));
  return said
    .split(CLAUSE)
    .filter(
      (clause, at, clauses) =>
        ![...clause.matchAll(/\p{L}{3,}/gu)].some(({ 0: word, index }) =>
          isDenied(
            lessNames(clause.slice(0, index)),
            lessNames(clause.slice(index + word.length)),
            clauses[at + 1] ?? "",
          ),
        ),
    )
    .join("; ");
}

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
  const all = named.flatMap(([, members]) => members.split(" "));
  return new Set(
    !none && ANTIBIOTIC.test(said.replace(ITS_KIND, " ")) ? [...all, ...ANTIBIOTICS.split(" ")] : all,
  );
}
