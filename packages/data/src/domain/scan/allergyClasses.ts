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

/** "No allergy to NSAIDs", "Sin alergia a penicilinas": the line says there is none. */
const NONE =
  /\b(?:no|denies|without)\b.*\b(?:allerg\w*|reactions?|intoleranc\w*)\b|\bdenies\b|\b(?:sin|niega|ninguna?)\b.*\b(?:alergi\w*|reaccion\w*|intoleranci\w*)\b|\bniega\b/;

/** The medicines of every kind a line under allergies names, or none ("statins", "PCN", "ACE inhibitors"). */
export function allergyClassMembers(line: string): ReadonlySet<string> {
  const said = foldSearchText(line);
  if (NONE.test(said)) return new Set();
  return new Set(KINDS.flatMap(([kind, members]) => (kind.test(said) ? members.split(" ") : [])));
}
