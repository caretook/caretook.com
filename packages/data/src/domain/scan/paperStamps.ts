import { CREDENTIAL } from "./credentials";

// What a chart prints of itself beside what it says: who signed a section and when, when a page was printed, when a
// test was ordered. Their days are the paper's own handling, never a visit, and a signer is no part of a condition.

const DATE = String.raw`\d{1,4}[/.-](?:\d{1,2}|\p{L}{3})[/.-]\d{1,4}`;
const CLOCK = String.raw`\d{1,2}:\d{2}`;
/** A section's signer and moment in brackets: "Vitals (Sam Reyes; 2/25/2031 2:05 PM)". */
const SIGNED_SECTION = new RegExp(String.raw`\([^()]*;\s*${DATE},?\s+${CLOCK}[^()]*\)\s*$`, "iu");
/** "Signed electronically by …", "Electronically signed on …". */
const SIGNATURE =
  /^(?:(?:electronically|digitally)\s+(?:co-?)?(?:signed|authenticated|reviewed)|(?:co-?)?signed\s+(?:electronically|digitally|by|on)|firmad[oa]\s+(?:electr[oó]nicamente|digitalmente|por|el))(?!\p{L})/iu;
/** A day of the paper's handling by its label: "Performed: 11/6/2030", "Date of birth: 4/5/1950". */
const HANDLED = new RegExp(
  String.raw`^(?:received|ordered|order date|collected|collection date|performed|printed|print date|published|generated|created|reported|report date|resulted|last updated|updated|dob|date of birth|birth ?date|born|impreso|recibido|fecha de nacimiento|nacimiento)(?:\s+(?:on|at|el))?\s*:?\s*${DATE}`,
  "iu",
);
/** What a browser prints at the head of each page: "5/6/31, 10:15 AM Portal Name - Home". A visit may be printed so too. */
const HEAD_LIKE = new RegExp(
  String.raw`^\d{1,2}/\d{1,2}/\d{2,4},\s+${CLOCK}\s*[ap]m\s+\S.*\s[-–|]\s+\S`,
  "iu",
);

/** Words of a website or a print alone. */
const SURELY_A_PAGE =
  /(?<!\p{L})(?:portal|my ?chart|home ?page|print(?:ed|out)?|(?:after[- ])?visit summary)(?!\p{L})|www\.|https?:|\.(?:com|org|net|gov)(?!\p{L})|\d+\/\d+$/iu;
/** Words of a page that a visit's line may have too: "Lab results review", "Nurse visit - Home". */
const OF_A_PAGE = /(?<!\p{L})(?:chart|home$|records?|documents?|summary|results|messages?)(?!\p{L})/iu;
const OF_A_VISIT =
  /(?<!\p{L})(?:visits?|appointments?|follow[- ]?up|review|check(?:[- ]?up)?|exam|therapy|clinic|hospital|cent(?:er|re)|\p{L}+olog(?:y|ist)|cita|consulta|cl[ií]nica)(?!\p{L})/iu;
/** Somebody to see: by a title, or a clinician's letters. */
const SOMEBODY = /(?<!\p{L})(?:Dra?\.?\s+\p{Lu}|(?:MD|DO|NP|PA|DDS|DPM|PT|RN)(?!\p{L}))/u;
/** Whether a line may be a page's head, though nothing in it says so for sure. */
export const isHeadLike = (line: string) => HEAD_LIKE.test(line.trim()) && !SOMEBODY.test(line);
export const isOfAPage = (line: string) => OF_A_PAGE.test(line.trim());
const isPageHead = (line: string) =>
  isHeadLike(line) && (SURELY_A_PAGE.test(line.trim()) || (isOfAPage(line) && !OF_A_VISIT.test(line)));

/** Whether a line's day is a stamp of the paper's own. */
export const isStamp = (line: string) =>
  isPageHead(line) || [SIGNED_SECTION, SIGNATURE, HANDLED].some((words) => words.test(line.trim()));

const NAME = String.raw`\p{Lu}[\p{L}'’-]+`;
/** A provider column's cell after a line's own words: "Okafor, MD Lena", "Varga, ARNP". */
const SIGNER = new RegExp(String.raw`\s+(${NAME}),\s+([\p{Lu}][\p{L}.-]{1,7})(?:\s+(${NAME}))?$`, "u");
const isCredential = (word: string) =>
  /\p{Lu}.*\p{Lu}/u.test(word) && CREDENTIAL.has(word.toLowerCase().replace(/[^a-z]/g, ""));

/** A provider column's cell alone on its line, as a name: "Okafor, MD Lena" is "Lena Okafor, MD". */
export function providerCell(line: string): string | undefined {
  const [, last, letters, first] = SIGNER.exec(` ${line.trim()}`) ?? [];
  if (!letters || !isCredential(letters) || !line.trim().startsWith(last!)) return undefined;
  return `${first ? `${first} ` : ""}${last}, ${letters}`;
}

/** The provider by a title, or the surname first and then the name and its letters: nothing of it is a condition's. */
const TITLED = new RegExp(
  String.raw`\s+(?:Dra?\.?\s+(${NAME})(?:\s+(?:${NAME}|\p{Lu}\.))*(?:,?\s+[\p{Lu}][\p{L}.-]{1,7})?|${NAME},\s+(${NAME})\s+([\p{Lu}][\p{L}.-]{1,7}))$`,
  "u",
);
/** The name in its usual order, or the surname alone, with or without a comma: "Lena B. Okafor MD". */
const NAMED = new RegExp(String.raw`\s+(${NAME}),?\s+([\p{Lu}][\p{L}.-]{1,7})$`, "u");
/** The last word of an illness's name, and nobody's surname. */
const ILLNESS =
  /(?:itis|osis|[ae]mia|pathy|algia|ension|tion|sion|plegia|trophy|rrhea|phagia|pnea|uria|ism|oma|sclerosis)$|^(?:diseases?|disorders?|syndrome|failure|injur(?:y|ies)|pain|fractures?|diabetes|cancer|gout|asthma|deficiency|allerg(?:y|ies)|stroke|an?gina|epilepsy|dementia|insomnia|obesity|reflux|edema|ulcers?|palsy|attack|insufficiency|pneumonia|anxiety|hernia|migraines?|psoriasis|eczema|seizures?|fever|cough|dyslipidemia|enfermedad|asma|gota|dolor|c[aá]ncer|pressure|mellitus|lupus|cholesterol|hepatitis)$/iu;
/** A part of the body or a side, behind an illness: nobody's name ("Arthritis Knee"). */
const BODY =
  /^(?:left|right|bilateral|upper|lower|knees?|hips?|wrists?|foot|feet|ankles?|shoulders?|elbows?|hands?|fingers?|thumb|toes?|legs?|arms?|back|neck|spine|chest|lungs?|heart|kidneys?|liver|eyes?|ears?|skin|stomach|bladder|breasts?|prostate|colon|throat|sinus|jaw|heel|thigh|calf|groin|pelvis|abdomen|head|brain|femur|tibia|humerus|radius|ulna|fibula|patella|scapula|clavicle|sternum|sacrum|vertebrae?|dorsum|lobe|base|cecum|sigmoid|ileum|duodenum|rectum|uterus|cervix|thyroid|pancreas|spleen|esophagus|larynx|pharynx|tongue|lips?|mouth|cornea|retina|meniscus|tendon|ligament|forearm|forefoot|tonsils?|testicles?|ribs?|lumbar|cervical)$/iu;

/**
 * An illness by its letters alone. Those of two are a name's first letters too, so only alone before it, or behind
 * another illness's letters; of the rest only DM is told by what is before it ("Type 2 DM").
 */
const BY_LETTERS =
  /^(?:COPD|GERD|CHF|CKD|CAD|AFIB|HTN|HLD|UTI|DVT|VTE|TIA|CVA|ESRD|AKI|PVD|PAD|IBS|IBD|BPH|OSA|ADHD|PTSD|OCD|GAD|MDD|HIV|COVID|NASH|NAFLD|ALS|TBI|SLE|STEMI|NSTEMI|HFPEF|HFREF|DDD|DJD|PCOS|ARDS|MRSA|SVT|URI|BPPV|PMR|TMJ|POTS|EPOC|ERGE|HTA|IRC|IVU|CABG|ACL|MCL|PCL|MVP|ACS|AAA|BPD|CRPS|DKA|ITP|LBBB|RBBB|MGUS|PFO|PMDD|RLS|RSV|SBO|CLL|CML|T[12]DM|N?IDDM)$/u;
const BY_TWO_LETTERS = /^(?:DM|RA|OA|MS|MI|PE|HF)$/u;
/** A word that says how or which of an illness or a part, and is no first name: "Rheumatoid", "Severe", "Distal". */
const HOW_IT_IS =
  /^(?!(?:al|cal|hal|sal|val|pascal|percival|ed|ned|jed|ted|khaled|majed|rashed|abed|nic|ric|vic|akbar|anwar|jafar|sagar|kumar|pilar|skylar|hillary|eric|dominic|cedric|frederic|omar|oscar|edgar|lamar|cesar|jamal|kamal|faisal|bilal|crystal|chantal|randal|neal|ahmed|mohamm?ed|muhammed|hamed|syed|waleed|jared|fred|alfred|wilfred|mary|rosemary|gary|cary|hilary|zachary|clive|olive|junior)$).*(?:al|ic|oid|ive|ed|ior|ous|ary|ar)$|^(?:severe|mild|moderate|acute|open|stage|type|grade|trigger|frozen|tennis|inner|outer|middle|nail|boxer|flank|sole|palm|arch|stress|joint|disc|nose|scalp|gum|side|both|great|big|little|ring|index)$/iu;

/**
 * A line without the provider printed after it, and that provider's first name where it is printed. `unsure`: letters
 * stand at its end, but whose the words before them are can't be told ("Peripheral Artery Disease, PA"): it is left
 * whole.
 */
export function withoutSigner(line: string): { text: string; first?: string; unsure?: true } {
  const titled = TITLED.exec(line);
  if (titled && (!titled[3] || isCredential(titled[3])))
    return { text: line.slice(0, titled.index).trim(), first: (titled[1] ?? titled[2])! };
  const cell = SIGNER.exec(line);
  if (cell?.[3] && isCredential(cell[2]!)) return { text: line.slice(0, cell.index).trim(), first: cell[3] };
  const named = NAMED.exec(line);
  if (!named || !isCredential(named[2]!)) return { text: line };
  const words = line.slice(0, named.index).trim().split(/\s+/);
  /** Whether a condition may end here: at an illness, or at a word no name has. */
  const ends = (word = "", before = "") =>
    !!word &&
    (ILLNESS.test(word) ||
      !/^\p{Lu}[\p{L}.'’-]*$/u.test(word) ||
      BY_LETTERS.test(word) ||
      (BY_TWO_LETTERS.test(word) && (!before || BY_LETTERS.test(before))) ||
      (word === "DM" && (/^(?:[12]|I{1,2})$/u.test(before) || ILLNESS.test(before))) ||
      (/^\p{Lu}$/u.test(word) && /^(?:hepatitis|vitamin)$/iu.test(before)));
  const isName = (word: string) => !ILLNESS.test(word) && !BODY.test(word);
  const [first = "", ahead] = [words.at(-1), words.at(-2)];
  // A surname that is a part of the body too, where a first name stands between it and the illness: "Hypertension Lena Hand".
  const isNamed =
    BODY.test(named[1]!) &&
    /^\p{Lu}\p{L}+$/u.test(first) &&
    isName(first) &&
    !HOW_IT_IS.test(first) &&
    !ends(first, ahead) &&
    ILLNESS.test(ahead ?? "");
  if (isNamed) return { text: words.slice(0, -1).join(" "), first };
  if (isName(named[1]!)) {
    if (ends(words.at(-1), words.at(-2))) return { text: words.join(" ") };
    const names = /^\p{Lu}\.$/u.test(words.at(-1)!) ? 2 : 1;
    const first = words.at(-names)!;
    if (ends(words.at(-1 - names), words.at(-2 - names)) && isName(first))
      return { text: words.slice(0, -names).join(" "), first };
  }
  return { text: line, unsure: true };
}
