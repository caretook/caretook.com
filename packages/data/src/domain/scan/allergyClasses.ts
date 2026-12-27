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
    /\bpenicillins?\b|\bpcn\b|\bpenicilinas?\b/,
    "amoxicillin ampicillin dicloxacillin nafcillin oxacillin penicillin piperacillin",
  ],
  [
    /\bcephalosporins?\b|\bcefalosporinas?\b/,
    "cefaclor cefadroxil cefazolin cefdinir cefditoren cefepime cefixime cefotaxime cefotetan cefoxitin " +
      "cefpodoxime cefprozil ceftazidime ceftriaxone cefuroxime cephalexin",
  ],
  [/\bsulfas?\b|\bsulfonamides?\b|\bsulfonamidas?\b|\bsulfamidas?\b/, "sulfadiazine sulfamethoxazole"],
  [
    /\bsulfonylureas?\b|\bsulfonilureas?\b/,
    "chlorpropamide glibenclamide glimepiride glipizide glyburide tolazamide tolbutamide",
  ],
  [/\bmacrolid(?:e|o)s?\b/, "azithromycin clarithromycin erythromycin"],
  [/\b(?:fluoro)?quinolon(?:e|a)s?\b/, "ciprofloxacin delafloxacin levofloxacin moxifloxacin ofloxacin"],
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
    "alfentanil buprenorphine codeine dihydrocodeine fentanyl hydrocodone hydromorphone levorphanol meperidine " +
      "methadone morphine oxycodone oxymorphone propoxyphene remifentanil sufentanil tapentadol tramadol",
  ],
];

/** Where a denial ends: a mark, or a word that takes something out of it ("No known allergies except statins"). */
const CLAUSE = /[;,.()[\]]|\s[-–—]\s|\b(?:but|except|other than|besides|excepto|salvo|pero|menos)\b/;
const REACTION =
  "(?:allerg\\w*|reactions?|intoleran\\w*|sensitivit\\w*|alergi\\w*|reaccion\\w*|sensibilidad\\w*)";
/** All that may stand between a denial and the kind it denies. */
const LEADS = `(?:[\\s:/]|${REACTION}|known|any|history|hx|of|to|the|drug|or|and|nor|a|al|las?|los|el|de|con|conocidas?|ni|o|y)*$`;
const DENIES = new RegExp(`\\b(?:denies|niega)\\b${LEADS}`);
const SAYS_NO = new RegExp(`\\b(?:no|without|sin|ningun[ao]?)\\b(${LEADS.slice(0, -1)})$`);
const REACTS = new RegExp(`\\b${REACTION}\\b`);
const THEN_REACTS = new RegExp(`^\\s*${REACTION}\\b`);

/**
 * "No allergy to NSAIDs", "No penicillin allergy", "Sin alergia a penicilinas": the clause says there is none of
 * that kind. Only words that lead from the denial to the kind may stand between them: a symptom or another allergy
 * denied beside it ("statins (muscle pain; denies rash)", "statins, no known food allergies") denies no kind.
 */
const isDenied = (before: string, after: string) => {
  const lead = KINDS.reduce((text, [kind]) => text.replace(new RegExp(kind.source, "g"), " "), before);
  const no = SAYS_NO.exec(lead);
  return DENIES.test(lead) || (no !== null && (REACTS.test(no[1]!) || THEN_REACTS.test(after)));
};

/** The medicines of every kind a line under allergies names, or none ("statins", "PCN", "ACE inhibitors"). */
export function allergyClassMembers(line: string): ReadonlySet<string> {
  const clauses = foldSearchText(line).split(CLAUSE);
  const named = KINDS.filter(([kind]) =>
    clauses.some((clause) =>
      [...clause.matchAll(new RegExp(kind.source, "g"))].some(
        ({ 0: said, index }) => !isDenied(clause.slice(0, index), clause.slice(index + said.length)),
      ),
    ),
  );
  return new Set(named.flatMap(([, members]) => members.split(" ")));
}
