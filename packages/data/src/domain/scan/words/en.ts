import type { ScanWords } from "./index";

/** The English words a label is read by: the same named lists as every language (`ScanWords`). */
export const en: ScanWords = {
  // Directions: how they open, and what a dose says
  verbs:
    "take use apply inhale inject give place instill chew dissolve insert unwrap spray swish drink put mix sprinkle swallow rub".split(
      " ",
    ),
  directionsHead: ["directions?", "sig", "instructions?"],
  doseCounts: ["one", "two", "three", "half"],
  useBy: ["by", "before", "until"],
  clockSpans: ["hours?", "hrs?", "min", "minutes?"],
  often: ["daily", "twice", "nightly", "bedtime", "every", "day", "as needed"],

  // Another name beside the medicine's
  genericWord: ["generic", "gen", "substitute[ds]?", "subst", "sub"],
  genericFor: ["for"],
  compareTo: ["compare(?:d)?\\s+to"],
  brand: ["brand"],
  nameWord: ["name"],

  // Quantity
  quantity: ["qty", "quantity", "qnty", "disp", "amount", "amt"],
  quantityDone: ["dispensed", "filled"],
  quantityOfMore: ["qty", "quantity", "qnty"],
  countedAlone: ["ea", "each", "tabs?", "caps?", "tablets?", "capsules?", "units?"],
  shortCount: ["ea", "ct", "pc", "pcs", "un"],

  // The prescription's number
  prescription: ["prescription"],
  numberWord: ["number", "num", "no"],
  numberAlone: ["no"],

  // Refills
  refill: ["refills?", "rf"],
  refillSpelled: ["refills?"],
  refillNot: ["by", "before", "until", "after", "expires?", "of"],
  refillNone: ["none", "zero", "no\\b(?=\\W*$)"],
  refillLeft: ["left", "remaining"],
  refillAfterO: ["refills?", "left", "remaining", "times?", "before", "by", "until", "after"],
  refillOf: ["of"],
  refillNoneBefore: ["no", "zero"],
  refillMore: ["more"],
  fillWord: ["(?:re)?fill(?:s|ed|able)?"],
  shortRefill: ["(?:no\\s+)?ref"],

  // Dates
  months: ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"],
  filled: ["fill(?:ed)?", "dispensed", "date"],
  notFilled: [
    "discard",
    "exp",
    "expires?",
    "expiration",
    "use",
    "before",
    "until",
    "after",
    "by",
    "written",
    "orig",
    "original",
    "birth",
    "dob",
    "refills?",
  ],
  dayFirst: [],

  // Who prescribed it, who filled it
  prescriberWords: ["prescriber", "prescribed", "physician", "provider", "doctor"],
  shopWords: ["pharmacy", "drugs", "drugstore", "apothecary", "dispensary"],
  pharmacistWords: ["pharmacist"],
  prescriberHead: ["prescriber", "prescribed\\s+by", "physician", "provider", "doctor", "ordered\\s+by"],
  doctorLetters: ["m\\.?d\\.?"],
  doctorTitle: ["dr"],
  credentials: ["M\\.?D", "D\\.?O", "N\\.?P", "[A-Z]{1,4}NP", "APRN", "PA-C", "DDS", "DMD", "DPM", "OD"],
  prescriberShort: ["prscbr"],
  mailShop: ["scripts(?:\\s+by\\s+mail)?"],
  shopThe: ["the"],
  shopLoose: ["drug", "chemists?"],
  noOnes: [
    "the",
    "outpatient",
    "inpatient",
    "discharge",
    "retail",
    "community",
    "employee",
    "specialty",
    "pharmacy",
    "services?",
  ],
  house: [
    "hospitals?",
    "medical",
    "cent(?:er|re)",
    "clinics?",
    "health",
    "healthcare",
    "system",
    "university",
    "infirmary",
    "hospice",
  ],
  sentence: ["your", "call", "ask", "this", "the", "contact", "if"],
  toReader: ["call", "ask", "contact", "your", "you"],
  streets:
    "st street ave avenue rd road blvd boulevard drive hwy highway suite ste ln lane pkwy parkway plaza".split(
      " ",
    ),

  // Other fields, and a label's own words
  otherField: [
    "qty",
    "quantity",
    "refills?",
    "prescription",
    "filled",
    "fill date",
    "date",
    "discard",
    "exp",
    "expires",
    "mfg",
    "mfr",
    "manufacturer",
    "lot",
    "drs?",
    "md",
    "np",
    "caution",
    "warning",
    "may cause",
    "do not",
    "patient",
    "generic for",
    "substituted for",
  ],
  hold: ["(?:do not|don'?t) (?:take|use|give)"],
  holdDate: ["after", "beyond", "past"],
  doNot: ["do not", "don'?t"],
  rowWords: (
    "qty quantity qnty disp count prescription script refill refills date fill filled discard exp expires mfg " +
    "mfr lot dr caution warning generic substituted brand directions sig patient prescribed strength"
  ).split(" "),
  shortStarts: ["qty", "use", "may"],
  shortEnds: ["md", "you", "day"],
  nameStop: ["qty", "quantity", "refills?", "phone", "ph", "tel", "date"],

  // Forms
  byMouth: ["oral", "orally", "mouth"],
  filledCapsule: [
    "(?:liqui|liquid|soft)[\\s-]*gels?",
    "(?:liquid|soft|gel)[\\s-]*(?:filled[\\s-]*)?(?:capsules?|caps?)",
  ],
  formLeads: "oral otic ophthalmic nasal topical rectal vaginal powder ear eye".split(" "),
  forms: {
    // No form of its own in the app, and never a cream or a liquid: "other".
    suppository: "other",
    suppositories: "other",
    // A pharmacy's short words for an ointment and a powder.
    sprays: "spray",
    oint: "ointment",
    pwd: "powder",
    pwdr: "powder",
    inhalation: "inhaler",
    // A pharmacy's short words for a liquid.
    soln: "liquid",
    susp: "liquid",
    inj: "injection",
    pen: "injection",
    pens: "injection",
    syringe: "injection",
    syringes: "injection",
    vial: "injection",
    vials: "injection",
  },

  // Directions: where they end, and what puts them in doubt
  way: ["by"],
  notWay:
    "for by with at and then until every in on as to daily twice once mon tue wed thu fri sat sun".split(" "),
  howMany: (
    "one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen " +
    "nineteen twenty thirty forty sixty half quarter third"
  ).split(" "),
  notOfDose: [
    "\\b(?:\\d+|one|two|three)[ -]*(?:day|week|month)(?:'?s|s')? +suppl\\w*[:\\s]*\\d*",
    "\\bdays?'? *supply[:\\s]*\\d*|\\bsupply[:\\s]*\\d+ *days?\\b",
    "\\bshake(?: (?:well|gently))?(?: (?:before|prior to)(?: (?:each|every))?(?: (?:use|using|taking|giving|dose))?)?",
    "\\b(?:use|discard) (?:before|by|after)[:\\s]*\\d+ ?[/-] ?\\d.*|\\bdo not use if\\b.*",
    "\\bfinish (?:all )?(?:(?:of|this|the|your) )*(?:medic\\w*|prescription|antibiotics?)(?: unless.*)?",
    "\\b(?:please )?call\\b.*|\\b(?:if you have )?(?:any )?questions\\b.*|\\btime (?:for|to) (?:a |your )?refill\\b.*",
    "\\bopen (?:24|mon|sun|daily \\d|7 days|until|late|\\d+ ?[ap]m)\\b.*|\\b(?:store|pharmacy) hours\\b.*|\\bhours: *(?:mon|sun|open|m ?-).*",
    "\\bmon\\w* *(?:-|to|thru) *(?:fri|sat|sun)\\w*[:\\s]*\\d[\\d:]* *(?:[ap]m?)? *(?:-|to) *\\d.*",
    "\\beach (?:[\\d.]+ ?)?(?:ml|tab\\w*|cap\\w*|dose|teaspoon\\w*|packet|patch|spray) *contains?\\b|\\beach (?:bottle|box|pack)\\b",
  ],
  whenWords: (
    "once twice time times daily day days every everyday everynight each other morning mornings noon afternoon " +
    "evening evenings night nights nightly bedtime hour hours hrs minute minutes week weeks weekly month months monthly " +
    "before after with without between during until then when while if unless needed skip stop waking " +
    "monday tuesday wednesday thursday friday saturday sunday mondays tuesdays wednesdays thursdays fridays saturdays " +
    "sundays mon tue tues wed thu thur thurs fri sat sun mwf weekend weekends weekday weekdays " +
    "bid tid qid qd qod qhs hs prn ac pc breakfast lunch dinner supper"
  ).split(" "),
  needsMore: (
    "a an the for every each by with without and or to at in into on of as from before after until during per " +
    "other then than except if when while but times twice once not"
  ).split(" "),
  carriesOn: ["during", "until", "while"],
  reasonFor: ["for"],
  timeGrid: ["morning", "midday", "noon", "evening", "bedtime"],
  takesTime: ["at", "the", "every", "each", "before", "after", "until", "by", "and", "or"],
  rangeJoin: ["to"],
  midStart: ["then", "and", "or"],
  countWords: "one two three four five six seven eight nine ten twelve few several".split(" "),
  spans: ["hours", "hrs", "minutes", "days", "weeks", "months"],
  afterEvery: (
    "day night morning evening afternoon other week month hour bedtime meal time am pm monday tuesday " +
    "wednesday thursday friday saturday sunday"
  ).split(" "),
  doseOf: [
    "tab(?:let)?s?",
    "cap(?:sule)?s?",
    "pills?",
    "puffs?",
    "drops?",
    "sprays?",
    "patch(?:es)?",
    "units?",
    "teaspoon\\w*",
    "tablespoon\\w*",
  ],
  counted: [
    "tablets?",
    "tabs?",
    "capsules?",
    "caps?",
    "pills?",
    "puffs?",
    "drops?",
    "sprays?",
    "units?",
    "teaspoons?",
    "teaspoonfuls?",
    "tablespoons?",
    "tablespoonfuls?",
  ],
  joins: ["and", "or", "then", "to"],
  joinOnlyFirst: [],
  nearCounts: (
    "ode ole ore owe tho too sit sip sir sis sex sax fix nix tea tan tin ton tee den hen men yen zen ken new dew " +
    "sew pew mew yew fee fed fen fez dot dog doc doe don"
  ).split(" "),
  timesAny: ["times?"],
  amPm: ["am", "pm"],
  someSpans: ["few", "several", "many", "all"],
  times: ["times"],
  every: ["every"],
  everyBeforeRange: ["every"],
  rangeWord: ["to", "or"],
  upTo: ["up"],
  whenWord: [
    "daily",
    "once",
    "twice",
    "nightly",
    "weekly",
    "monthly",
    "hourly",
    "every",
    "each",
    "times",
    "needed",
    "directed",
    "instructed",
  ],
  timeOnce: ["time"],
  perWord: ["a", "per"],
  dayWord: ["day"],
  whenBefore: ["at", "in", "the", "before", "after", "with", "until", "by"],
  dayPart: [
    "bedtime",
    "morning",
    "evening",
    "afternoon",
    "night",
    "noon",
    "breakfast",
    "lunch",
    "dinner",
    "supper",
    "meals?",
    "food",
  ],
  howLongBefore: ["for", "in", "after", "within", "to"],
  article: ["a"],
  howLongSpans: ["hours?", "hrs?", "minutes?", "days?", "weeks?"],
  skinVerbs: ["apply", "rub"],
  wholeShort:
    "chin shin heel nail lips gums nape palm sole toes knee nose ears eyes arms legs feet face back hand hips neck head".split(
      " ",
    ),
  ordinals: ["st", "nd", "rd", "th"],
  limits: ["except", "excluding", "unless", "skip", "omit"],

  // The name, and what is no name
  describesWith: ["\\w*[np]ted\\s+with"],
  describes: [
    "imprint(?:ed)?",
    "round",
    "oval",
    "oblong",
    "shaped?",
    "colou?r(?:ed)?",
    "scored",
    "side\\s*[12]",
    "white",
    "yellow",
    "pink",
    "blue",
    "green",
    "orange",
    "peach",
    "tan",
    "brown",
    "purple",
    "gr[ae]y",
  ],
  packageHolds: ["net\\s+(?:wt|weight|contents?|vol(?:ume)?)", "each\\s+(?:gram|g)\\b.*\\bcontains?"],
  sterile: ["sterile"],
  only: ["only"],
  nameHead: ["drug", "medication", "medicine", "med", "product"],

  // The plain words directions are made of, folded. First, how much of what
  directions: (
    "plenty a an one two three four five six seven eight nine ten twelve half whole months tablet tablets tab tabs pill pills capsule " +
    "capsules cap caps puff puffs drop drops spray sprays patch patches dose doses unit units " +
    "teaspoon teaspoonful teaspoons teaspoonfuls tablespoon tablespoonful tablespoons cream ointment gel lotion " +
    "liquid solution suspension inhaler inhalation injection suppository lozenge packet scoop amount thin layer " +
    "small full glass water juice milk vial pen " +
    // What to do
    "take use apply inhale inject give place instill chew crush dissolve insert spray swish swallow mix drink put rub " +
    "shake rinse repeat stop start keep remove wear change wash avoid do not may call taking talking stopping " +
    "course complete completed finish " +
    // Where and how
    "by mouth orally under tongue skin into in on to the affected area areas eye eyes ear ears nose nostril " +
    "nostrils each both left right side arm leg back lungs vein muscle rectally vaginally topically " +
    "subcutaneously upper lower thigh abdomen stomach scalp face feet " +
    // When
    "once twice time times daily day days every everyday everynight other morning mornings noon afternoon evening evenings night " +
    "nightly bedtime hour hours hrs minute minutes week weeks weekly month monthly before after with without " +
    "between during at for until then now while when if as needed more than no most maximum max up least first " +
    "second next last same about am pm per monday tuesday wednesday thursday friday saturday sunday " +
    "food meal meals breakfast lunch dinner supper snack empty eating sleep " +
    // What for
    "pain scale mild moderate severe fever nausea vomiting cough wheezing shortness of breath blood pressure sugar " +
    "cholesterol heart anxiety allergies allergy itching rash swelling infection inflammation constipation " +
    "diarrhea dizziness headache spasms cramps sleep thyroid acid reflux diabetes depression seizures nerve " +
    "relief symptoms gone finished all is are and or this that it your you from directed instructed doctor's " +
    // What holds a dose: "HOLD IF PULSE IS BELOW 60"
    "hold pulse rate below above over systolic bp unless"
  ).split(" "),
};
