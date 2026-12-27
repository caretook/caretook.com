import { foldSearchText } from "../search/search";

// An allergy to a kind of medicine ("Allergies: statins") speaks of every medicine of that kind on the list. A
// small fixed table of the kinds people write, never a guess from a name's ending. It only ever puts rows in
// doubt.
//
// Members: the National Library of Medicine's RxClass (rxnav.nlm.nih.gov/REST/rxclass), read 2026-12-26, less
// those not sold in the United States. By ATC class: C09AA ACE inhibitors, C09CA angiotensin receptor blockers,
// C10AA statins, J01C penicillins, J01DB to J01DE cephalosporins, J01E sulfonamides, J01FA macrolides, J01MA
// quinolones, J01AA tetracyclines, A10BB sulfonylureas. By the FDA's own classes: N0000175722 NSAIDs, N0000175690 opioids (without
// loperamide and difelikefalin, which nobody means by one).

const KINDS: readonly (readonly [said: RegExp, members: string])[] = [
  [
    /\bace[- ]?(?:i|inhibitors?)\b/,
    "benazepril captopril enalapril fosinopril lisinopril moexipril perindopril quinapril ramipril trandolapril",
  ],
  [
    /\barbs?\b|\bangiotensin (?:ii |2 )?receptor blockers?\b/,
    "azilsartan candesartan eprosartan irbesartan losartan olmesartan telmisartan valsartan",
  ],
  [/\bstatins?\b/, "atorvastatin fluvastatin lovastatin pitavastatin pravastatin rosuvastatin simvastatin"],
  [
    /\bpenicillins?\b|\bpcn\b/,
    "amoxicillin ampicillin dicloxacillin nafcillin oxacillin penicillin piperacillin",
  ],
  [
    /\bcephalosporins?\b/,
    "cefaclor cefadroxil cefazolin cefdinir cefditoren cefepime cefixime cefotaxime cefotetan cefoxitin " +
      "cefpodoxime cefprozil ceftazidime ceftriaxone cefuroxime cephalexin",
  ],
  [/\bsulfas?\b|\bsulfonamides?\b/, "sulfadiazine sulfamethoxazole"],
  [/\bsulfonylureas?\b/, "chlorpropamide glimepiride glipizide glyburide tolazamide tolbutamide"],
  [/\bmacrolides?\b/, "azithromycin clarithromycin erythromycin"],
  [/\b(?:fluoro)?quinolones?\b/, "ciprofloxacin delafloxacin levofloxacin moxifloxacin ofloxacin"],
  [
    /\btetracyclines?\b/,
    "demeclocycline doxycycline eravacycline minocycline omadacycline sarecycline tetracycline tigecycline",
  ],
  [
    /\bnsaids?\b|\bnon-?steroidal\b/,
    "aspirin bromfenac celecoxib diclofenac diflunisal etodolac fenoprofen flurbiprofen ibuprofen indomethacin " +
      "ketoprofen ketorolac mefenamic meloxicam nabumetone naproxen nepafenac oxaprozin piroxicam sulindac tolmetin",
  ],
  [
    /\b(?:opioids?|opiates?|narcotics?)\b/,
    "alfentanil buprenorphine codeine dihydrocodeine fentanyl hydrocodone hydromorphone levorphanol meperidine " +
      "methadone morphine oxycodone oxymorphone propoxyphene remifentanil sufentanil tapentadol tramadol",
  ],
];

/** "No allergy to NSAIDs": the line says there is none. */
const NONE = /\b(?:no|denies|without)\b.*\b(?:allerg\w*|reactions?|intoleranc\w*)\b|\bdenies\b/;

/** The medicines of every kind a line under allergies names, or none ("statins", "PCN", "ACE inhibitors"). */
export function allergyClassMembers(line: string): ReadonlySet<string> {
  const said = foldSearchText(line);
  if (NONE.test(said)) return new Set();
  return new Set(KINDS.flatMap(([kind, members]) => (kind.test(said) ? members.split(" ") : [])));
}
