import type { LabelField, LabelLists } from "./medicationRules";
import type { PagePlace, PageRow } from "./pageRows";
import type { ScanLine, ScanText } from "./scanText";
import type { Reading, ScanRow } from "./target";

import { foldSearchText } from "../search/search";
import {
  allergyClassMembers,
  allergyKin,
  allergyRelatives,
  isAllergyKindMember,
  isTakenForAllergy,
  nearAllergen,
} from "./allergyClasses";
import { DIRECTIONS_WORDS, HANDLING_CAUTION } from "./directionsWords";
import { DEVICES, isRelease, isSaltOrSpelledRelease, isSpanishSalt, medicineKey } from "./drugMatch";
import {
  asDirections,
  asStrength,
  directionsEnd,
  formOf,
  isNameLine,
  isOtherField,
  readLabel,
  startsDirections as labelStartsDirections,
  strengthIn as strengthAlone,
} from "./medicationRules";
import { fightsDoses, fightsWeekdays, WEEKDAY_WORDS, WEEKDAYS_SHORT } from "./doseDays";
import { isOfMore, leftOfDose, opensOnMass } from "./doseWords";
import { maybeWhom } from "./forWhom";
import { linesAsRead, pageEntries, pageRows } from "./pageRows";
import {
  isAllergenWord,
  isNoneKnown,
  isPartsOwn,
  isWholeAllergy,
  partKind,
  type PartKind,
} from "./partWords";
import { escaped, FILL_FIRST, scanTokens } from "./scanText";
import { saysTwoWays } from "./twoWays";

/**
 * A list's line opens directions as a label's does, and with a verb a label rarely prints, before an amount:
 * "Mix 1 packet in water once daily", "Swallow 1 capsule", "Mezcle 1 sobre".
 */
const LIST_VERB =
  /^\W*(?:mix|stir|swallow|rub|sprinkle|rinse|mezcle|mezclar|trague|tragar|frote)\s+(?:\d|one|two|an?|un[ao]?|the contents)\b/i;
const startsDirections = (line: string) => labelStartsDirections(line) || LIST_VERB.test(line);

// A printed or pasted medication list cut into one block a medicine, each read
// by the label's own rules. A list is checked less closely than one label, so
// whatever a block holds that no field took, or that may be its neighbour's,
// leaves the whole row in doubt: fewer rows sure, never a wrong one.

/**
 * What a list's row says of a medicine. `nameRead`: the name as printed, when it isn't a listed one, or beside
 * the listed `name` it stands for where the page spells that as another language does ("Metformina").
 */
export type ListedField =
  /** `reason`: what it is taken for, where the page says so beside it. */
  Extract<LabelField, "name" | "nameRead" | "strength" | "form" | "directions"> | "reason";

const words = (text: string) => foldSearchText(text).match(/[\p{L}\p{N}]+/gu) ?? [];

// ---------------------------------------------------------------------------
// The words of a list
// ---------------------------------------------------------------------------

/** A bullet, a box to tick or a number before an entry. */
const LEAD = /^\s*(?:[•·▪◦●○■□☐☑✓✔*>–—-]+|\(?(?:\d{1,2}|[a-z])[.)]|[Rr][Xx]\s*#?\d{1,2}[.):]?)\s+/u;
/** What sets a medicine off from how it is taken: a dash, a colon, an equals sign, an arrow, a row of dots. */
const MARK = /\s+(?:--|[-–—:=]|[-=]+>|\.(?:\s?\.){2,})\s+|[,;:]\s+/g;
/** The same marks where they say nothing: the signs of them are no words left over. */
const MARK_SIGN = /(?<=\s)(?:=|[-=]+>)(?=\s)/g;
/**
 * How many were sent, after a hash ("#30"): a pharmacy's count, and nothing of how it is taken. One digit is no
 * such count: "Tylenol #3" is another medicine, "#2 tablets" a dose.
 */
const SENT =
  /(?<=\s)#\s?\d{2,3}(?![\d.,/])|(?<![\p{L}])(?:no|\d{1,2}) refills?(?: remaining| left)?(?![\p{L}])|(?<![\p{L}])refills?(?: remaining| left)?\s*:?\s*\d{1,2}(?![\d/.])/giu;
/** The brand a list gives after the name: it isn't another medicine. */
const KNOWN_AS =
  /[\s,;(–—-]*\b(?:commonly known as|also known as|also called|known as|a\.?k\.?a\.?|brand names?|conocid[oa] como|nombre comercial|marca)\b\s*:?.*$/i;

// Stopped, said plainly. A medicine is stopped only where the page says so as its state: under a heading, in a
// status column or after "Status:", on a line of its own under it, straight after its name, strength and form,
// or in brackets. Anywhere else the words are a part of its directions ("do not stop taking"), which they
// never cut, and the medicine is current.
const STOPPED_PLAINLY =
  "discontinued|stopped(?: taking)?|d\\/c(?:'?e?d)?|dc'?e?d|inactive|no longer tak(?:ing|en)|not taking|" +
  "suspendid[oa]s?|descontinuad[oa]s?|interrumpid[oa]s?|inactiv[oa]s?|ya no (?:lo |la |se )?toma|" +
  "dej(?:ar|e|[oó]) de tomar(?:l[oa])?";
/** Said of a course or a prescription too ("until completed", "not expired"): a state only where one is asked. */
const STOPPED_MAYBE = "ended|completed|expired";
const STOPPED = `${STOPPED_PLAINLY}|stop taking|${STOPPED_MAYBE}`;
const STATUS_LABEL = /^\W*(?:status|estado)\s*[:–—-]\s*/i;
const after = (words: string) => new RegExp(`^\\W*(?:${words})(?![\\p{L}\\p{N}])`, "iu");
const STARTS_PLAINLY = after(STOPPED_PLAINLY);
const STARTS_STOPPED = after(STOPPED);
/** What may follow a word that only may say stopped: nothing, or a day. */
const ONLY_A_DAY =
  /^[\s:,.–—-]*(?:(?:on|since|el|desde)\s+)?(?:[\d./\s,-]*|\p{L}{3,10}\.?\s*\d[\d\s,./-]*)$/iu;
/** A line that ends wanting its next: what stands under it goes on with it. */
const GOES_ON = /\b(?:not|no|until|unless|if|when|and|or|then|to|hasta|si|y|o)\W*$/i;
/** "(discontinued)", "(stopped due to cough)", "(stopped 3/2026)". */
const IN_BRACKETS = new RegExp(`\\s*\\((${STOPPED})(?![\\p{L}\\p{N}])([^()]*)\\)`, "iu");
const PLAINLY = new RegExp(`^(?:${STOPPED_PLAINLY})$`, "i");
/** The first stop word in a line, with a mark before it or none. */
const A_STOP = new RegExp(`[\\s,;:–—-]+(?:${STOPPED})(?![\\p{L}\\p{N}])`, "iu");
const BARE_STOPPED = new RegExp(`^\\W*(?:${STOPPED})\\W*$`, "i");
/** Kept from being taken for now, said at a line's start. "Hold" alone is an order for a dose ("Hold morning
 * dose the day of surgery"), and a state only in a cell that asks for one. */
const ON_HOLD = /^\W*(?:(?:on|en) hold|held|en pausa|en espera)(?![\p{L}\p{N}])/iu;
const HOLD_CELL = /^\W*(?:hold|holding)\W*$/i;
/**
 * A state at a line's end, set off by a mark or in brackets: "- ON HOLD", "- HOLD", "(on hold until seen)",
 * "- stopped". After a hold only until when may follow; an order for a dose ("hold morning dose") is none, and
 * after a comma the bare word is an order too ("Inhale 2 puffs, hold").
 */
const END_STATE = new RegExp(
  `(?:\\s+[-–—]\\s*|\\s*[,;]\\s+(?!hold)|\\s*\\(\\s*)(?:(?:(?:on|en) hold|hold|held|holding|en pausa|en espera)` +
    `(?:\\s+(?:until|till|for now|pending|per|hasta|por ahora)\\b[^()]*)?|(?:${STOPPED_PLAINLY}))\\)?\\W*$`,
  "iu",
);
/** The same with no mark, straight after the strength and form: "5 mg ON HOLD". */
const HOLD_END = /(?:^|\s)(?:(?:on|en) hold|held|en pausa|en espera)\W*$/iu;
/**
 * A sentence that names the medicine it says was stopped: "Stopped the gabapentin in October", "I have stopped
 * her amiodarone". It is said of that one, wherever the line stands, and never of the entry it stands under.
 */
const STOP_OF = new RegExp(
  `(?:^|[\\s,;(])(?:${STOPPED_PLAINLY}|quit(?: taking)?)\\s+(?:(?:the|her|his|their|my|el|la|su)\\s+)?(?=\\p{L})`,
  "iu",
);
/** The same of one that is taken: "I have started spironolactone 12.5 mg daily", "she takes the metformin". */
const START_OF =
  /(?:^|[\s,;(])(?:started|starting|added|adding|began|begun|takes|taking|uses|using|is on|now on|prescribed)\s+(?:(?:her|him|them|me)\s+)?(?:on\s+)?(?:(?:the|a|an|her|his|their|my)\s+)?(?=\p{L})/iu;
/** An order that opens what is said of a medicine after a mark: how it is taken for a while, not its state. */
const ORDER = /^(?:stop|hold|continue|resume|restart|suspender|dejar|continuar)\s+\S/i;
const DENIED = /(?:\b(?:not|never|no)|n['’]t)\s*$/i;
/** A short line that says what follows is still taken: "Keep taking", "Continue these". */
const GOES_ON_HEADING =
  /^\W*(?:continue|keep|resume|still|go on|siga|contin[uú]e|seguir)(?:\s+(?:taking|these|those|the following|to take|with|tomando|estos|con))+\W*$/i;
const IS_ACTIVE =
  /^\W*(?:active|current|taking|ongoing|continue|new|start|change[ds]?|yes|y|activ[oa]|actual|continuar|nuevo|si|sí)\W*$/i;
/** In a column that asks what to do, the bare order. */
const SAYS_STOP = /^\W*(?:stop|discontinue|suspender|no|n)\W*$/i;

const NOUN = "medications?|medicines?|meds|prescriptions?|drugs|medicamentos?|medicinas?|recetas?";
const MEDICINES = new RegExp(`\\b(?:${NOUN})\\b`, "i");
const STOPPED_HEADING = new RegExp(
  `\\b(?:${STOPPED}|past|previous|former|old|anteriores|pasad[oa]s|stop)\\b`,
  "i",
);
const OPENING =
  "(?:(?:your|my|known|no known|drug|medication|medicine|food|listed|recent|past|upcoming|current|active|health|medical|family|social|surgical)\\s+)*";
/** What a person can't take, at the start of a line: nothing under it is a medication. */
const ALLERGIES = new RegExp(
  `^\\W*${OPENING}(?:allerg\\w+|intoleranc\\w+|adverse (?:drug )?reactions?|alergias?|reacciones adversas)\\b`,
  "i",
);
/** What that heading's own line goes on to list: "Allergies: Latex, Codeine", "Allergic to penicillin". */
const ALLERGY_LABEL = new RegExp(
  `${ALLERGIES.source}[^:]*?(?::|\\s[-–—]\\s|\\s(?:to|a)\\s)\\s*(.*\\p{L}.*)$`,
  "iu",
);
/** That heading and not a word more: "Drug Allergies", "Allergies / Intolerances", "ALLERGIES (2):". */
const ALLERGIES_ALONE = new RegExp(
  `^\\W*${OPENING}(?:allergies|intolerances|adverse (?:drug )?reactions|alergias|reacciones adversas)(?:\\s*(?:/|&|and|y)\\s*(?:intolerances|reactions|sensitivities|reacciones|intolerancias))?\\s*(?:\\(\\d+\\))?\\s*:?\\s*$`,
  "i",
);
/** What an allergy is to that is no medicine, how bad it is, or when: "seasonal allergies", "her dust allergy". */
const ALLERGY_KIND =
  "seasonal|environmental|spring|summer|fall|autumn|winter|year[- ]round|mild|severe|bad|indoor|outdoor|pollen|dust|mold|grass|pet|cat|dog|food|nut|peanut|bee|skin|eye|nasal|sinus|estacional(?:es)?";
const SYMPTOM =
  "itch(?:ing|y (?:eyes?|skin|nose))?|sneez(?:e|es|ing)|runny nose|stuffy nose|watery eyes?|congestion|sinus(?:es)?|hay fever|colds?|cough(?:ing)?|asthma|picazon|estornudos|congestion nasal";
const ALLERGY_REASON =
  `(?:(?:${ALLERGY_KIND})\\s+){0,2}(?:allerg(?:y|ies)(?:\\s+(?:symptoms?|relief|season))?|alergias?)|` +
  "(?:(?:mild|severe)\\s+)?allergic\\s+(?:reactions?|rhinitis)|reacci(?:on|ones)\\s+alergicas?|rinitis\\s+alergica";
/** What a medicine is for, folded: "for allergies", "is for her seasonal allergies", "- seasonal allergies". */
const FOR_ALLERGY = new RegExp(
  "(?<![\\p{L}])(?:(?:is|are|es)\\s+)?(?:(?:used|taken)\\s+)?(?:for|para)\\s*:?\\s+" +
    `(?:(?:my|his|her|our|the|mi|mis|su|sus|la|las|el)\\s+(?!(?:\\p{L}+\\s+)?(?:allergic|reacci)))?` +
    `(?:(?:${SYMPTOM}|hives|sleep)\\s*(?:,|&|\\/|and|or|y|o)\\s*){0,2}(?:${ALLERGY_REASON})(?![\\p{L}])|` +
    // With no "for" only where the word before says it is no allergy to the medicine itself.
    "(?:\\s[-–—]\\s*|[:,(]\\s*)(?:seasonal|spring|summer|fall|winter|indoor|outdoor)\\s+allergies(?![\\p{L}])",
  "u",
);
/** The label of what is sold for it, with whose it is and no more: "My allergy medicine: …", "Children's allergy relief". */
const ALLERGY_SOLD =
  /^(?:(?:my|his|her|our|the|mom['’]?s|dad['’]?s|daily|otc|children['’]?s|kids['’]?|adult|day|night|nighttime|indoor|outdoor|seasonal|24[- ]hour)\s+){0,3}allergy\s+(?:relief|pills?|tablets?|drops|spray|medicines?|medications?|meds?)(?:\s+(?:relief|pills?|tablets?|drops|spray))?\s*(?:$|[:–—-]\s*)/u;
const SEASONAL = /^\W*(?:my\s+)?(?:seasonal|spring|fall|summer|winter)\s+allergies\W*$/iu;
/** How much, how often, when and how, folded: each taken out whole, so no number and no "after" is let by alone. */
const HOW_TAKEN =
  /(?<![\p{L}\d./-])(?:over the counter|as (?:directed|prescribed)|\d+(?:[.,]\d+|\/\d)?(?:\s*(?:-|to|or|a|o)\s*\d+)?[\s-]*(?:mg|mcg|g|ml|units?|times?|x|veces|h|hrs?|hours?|horas?|days?|dias?|weeks?|tab(?:let)?s?|cap(?:sule|let)?s?|pills?|puffs?|sprays?|drops?|tabletas?|capsulas?|pastillas?|teaspoons?|tsp)|\d{1,2}(?=\s+(?:daily|nightly|at|by|every|each|a|per|in|once|twice|as|cada|al))|(?:before|after|with|without|on)\s+(?:(?:a|an|the)\s+)?(?:breakfast|lunch|dinner|supper|meals?|food|eating|water|milk|bed|bedtime|empty stomach)|con (?:comida|alimentos|agua)|(?:in|during|through) (?:the\s+)?(?:(?:spring|summer|fall|autumn|winter)(?:\s+and\s+(?:spring|summer|fall|autumn|winter))?|season|(?:allergy|pollen) season|day)|en (?:la\s+)?(?:primavera|temporada|noche|manana))(?![\p{L}\d/])/gu;
const HOW_WORDS = new Set(
  (
    "as if when needed prn once twice one two three half a an per each every other day daily week weekly month night nights nightly " +
    "bedtime morning mornings evening evenings noon at in the and or by mouth oral orally only also otc take takes use uses " +
    "give spray put place inhale apply time times bid tid qd qhs hour hours seasonal seasonally sometimes occasionally symptoms symptom " +
    "relief generic brand store children childrens kids adult adults child non drowsy nondrowsy d chewables occasional nostril " +
    "nostrils eye eyes nose both " +
    "tome tomar use usar una un uno dos vez veces al dia cada noche noches manana por via boca oral si es necesario segun sea y o " +
    "tableta tabletas capsula capsulas pastilla pastillas"
  ).split(" "),
);
/** Harmless only after the reason: "Losartan - itching for allergic reaction" says what it did. */
const SYMPTOMS = new RegExp(`(?<![\\p{L}])(?:${SYMPTOM})(?![\\p{L}])`, "gu");
/**
 * Whether every word is accounted for: a listed medicine's, its salt, release or form, or one of how it is taken. Asks
 * what is harmless, never what harm is called ("sent her to the ER", "throat closed"): no list of that ever ends.
 */
const saysOnlyHow = (said: string, isListed: (word: string) => boolean) =>
  !/[^\p{L}\p{N}\s,.;:&()/+'’*•%–—-]/u.test(said) &&
  (
    said
      .replace(HOW_TAKEN, " ")
      .replace(/['’]s?(?![\p{L}])/gu, "")
      .match(/[\p{L}]+|\d+/gu) ?? []
  ).every(
    (word) =>
      HOW_WORDS.has(word) ||
      formOf(word) !== undefined ||
      FORM_SAID.has(word) ||
      isSaltOrSpelledRelease(word) ||
      isListed(word),
  );
/** What may open such a line, folded: "OTC meds:", "PRN medicines:", "I take", "She uses". */
const ALLERGY_LEAD =
  /^(?:(?:(?:otc|over[- ]the[- ]counter|prn|other|daily)\s+)?(?:meds?|medicines?|medications?)\s*:\s*|(?:i|he|she|we)\s+(?:also\s+)?(?=(?:takes?|uses?)\s))/u;
/** The whole of a line that titles a page: a clinic, or a plan and whose. */
const ALLERGY_TITLE =
  /^\W*(?:[\p{L}'’.&-]+\s+){0,4}allergy\s+(?:(?:action\s+)?plan(?:\s+for\s+.{1,40})?|clinic|cent(?:er|re)|season|associates|specialists?|(?:and|&)\s+(?:asthma|immunology)(?:\s+(?:clinic|cent(?:er|re)|associates|specialists?|group|plan))?)(?:\s+of\s+\p{L}+)?[^\p{L}]*$/iu;
/** What says something happened: with one, a line is no title. */
const REACTS =
  /(?<![\p{L}])(?:rash\p{L}*|hives?|itch\p{L}*|swell\p{L}*|swollen|react(?:s|ed|ions?)|bad|worse|sick|vomit\p{L}*|anaphyla\p{L}*|due|caused?|causes|gave|from|sent|was|after|no|not|never|stop\p{L}*|avoid\p{L}*|cannot|can['’]?t|don['’]?t|sin|nunca|evit\p{L}*)(?![\p{L}])/iu;
/** A title's words are written large but for its small ones: "Sent her to allergy clinic" is a sentence. */
const isTitled = (said: string) =>
  (said.match(/\p{L}[\p{L}'’]*/gu) ?? []).every(
    (word, at) =>
      /^\p{Lu}/u.test(word) ||
      /^(?:and|of|for|the)$/.test(word) ||
      (at > 0 &&
        /^(?:allergy|action|plan|clinic|cent(?:er|re)|season|associates|specialists?|asthma|immunology|group)$/.test(
          word,
        )),
  );
/** All of a line that says there is no allergy at all ("No known drug allergies", "Allergies: none"). */
const NO_ALLERGY = (() => {
  const of = "(?:(?:drug|food|medication|medicine|environmental)\\s+)?";
  const denied = `(?:(?:no|denies(?:\\s+any)?)\\s+(?:known\\s+)?${of}allerg(?:y|ies)|(?:sin|niega)\\s+alergias?(?:\\s+conocidas?)?)`;
  const none = "(?:none|no(?:\\s+known)?|nkda|nka|not\\s+on\\s+file|ninguna(?:\\s+conocida)?)";
  const label = `(?:${of}(?:allerg(?:y|ies)|alergias?)(?:\\s*/\\s*intolerances?)?)`;
  const end = "(?:\\s+(?:known|reported|on\\s+file|\\(?(?:nkda|nka)\\)?))?";
  return new RegExp(
    `^\\W*(?:(?:${label}\\s*[:–—-]?\\s*)?(?:${denied}|nkda|nka)|${label}\\s*[:–—-]?\\s*${none})${end}\\W*$`,
    "i",
  );
})();
/**
 * Whether a line speaks of an allergy, in whatever words: no answer to the list's question lifts what it holds. Not
 * where the whole of it says there is none, titles a page, or is a medicine, or how one is taken, with its reason and
 * no word more.
 */
const speaksAllergy = (line: string, isListed: (word: string) => boolean): boolean => {
  const said = line.normalize("NFC").replace(LEAD, "");
  if (!/allerg|al[eé]rgi/i.test(said) || NO_ALLERGY.test(line)) return false;
  // One that names a kind too ("Allergy clinic: no penicillin") is no title, and no reason.
  if (allergyClassMembers(line).size > 0) return true;
  if (SEASONAL.test(said)) return false;
  const holdsOne = (text: string) => words(text).some(isListed);
  const plain = foldSearchText(said)
    .replace(/⁄/g, "/")
    .replace(NAMED_LEAD, "")
    .trim()
    .replace(ALLERGY_LEAD, "");
  const sold = ALLERGY_SOLD.exec(plain);
  const rest = sold ? plain.slice(sold[0].length) : plain;
  if (sold && !/\p{L}/u.test(rest)) return false;
  const reason = FOR_ALLERGY.exec(rest);
  if (sold || reason) {
    const before = reason ? rest.slice(0, reason.index) : rest;
    const after = reason ? rest.slice(reason.index + reason[0].length) : "";
    // What it is of: a medicine by its name, or how the one over it is taken. "For: allergies" is a reason alone.
    const isOf =
      holdsOne(before) || (!sold && (!/[\p{L}\d]/u.test(before) || startsDirections(before.trim())));
    // "For allergic reaction: Lipitor", "… for allergic reaction, itchy skin": it may be what the medicine did.
    const mayBeHarm = !!reason && /allergic\s+reaction|reacci/.test(reason[0]);
    const tail = mayBeHarm ? after : after.replace(SYMPTOMS, " ");
    return !(
      isOf &&
      !(mayBeHarm && holdsOne(after)) &&
      saysOnlyHow(before, isListed) &&
      saysOnlyHow(tail, isListed)
    );
  }
  return !(ALLERGY_TITLE.test(said) && isTitled(said)) || REACTS.test(said) || holdsOne(said);
};
/** What may stand before a medicine's name on a line that opens with it. */
const NAMED_LEAD =
  /^\W*(?:also\b|(?:otc|over[- ]the[- ]counter|supplements?|vitamins?|suplementos?|vitaminas?|sin receta)\s*:)/i;
/** What a medicine is for or when it is taken, ending its line: a complaint by its name, never "for the others". */
const REASON_END =
  /\s+(?:(?:for|para)\s+(?:(?:my|her|his|the|bad|mild|occasional|seasonal|el|la|los|las|su|sus|mi)\s+)?(?:(?:back|joint|knee|muscle|stomach|nerve|tooth)\s+)?(?:headaches?|migraines?|pain|aches?|cramps?|fever|sleep|insomnia|allerg(?:y|ies)|colds?|cough|congestion|heartburn|reflux|nausea|constipation|diarrhea|gas|arthritis|itch(?:ing)?|dolor(?: de cabeza)?|fiebre|dormir|alergias?|tos|acidez|estre[nñ]imiento)|(?:as needed|if needed|prn|daily|sometimes))\W*$/iu;
/** A part of a record that lists no medications. "Visit Summary" is a page's title: its medicines are under it. */
const OTHER_PART = new RegExp(
  `^\\W*${OPENING}(?:immuni[sz]ations?|vaccin\\w+|problems?|conditions?|diagnos[ei]s|lab(?:oratory|s)?\\b|test results?|results?|vitals?|procedures?|surger\\w+|appointments?|visits?(?!\\s+(?:summary|summaries|notes?|record|report)\\b)|care team|insurance|history|vacunas?|problemas?|diagn[oó]sticos?|resultados?|citas?)\\b`,
  "i",
);
/** What may follow such a part's name in its heading: a heading's own words, marks and numbers, or a colon and anything. */
const PART_TAIL =
  /^(?:\s*:.*|(?:[^\p{L}]|(?<![\p{L}])(?:and|or|list|lists|history|summary|record|records|results?|team|info|information|section|notes?|y|de|lista|historial)(?![\p{L}]))*)$/iu;
const UNIT_WORD = /^(?:mg|mcg|g|kg|ml|l|meq|units?|iu|u|hr|hrs?|mm|cm)$/i;
/** Words beside a form that say what kind it is: no value's, and nothing of another row. */
const FORM_SAID = new Set(
  "oral eye ear nasal pen pens nebulizer nebuliser concentrate chewable suppository suppositories solution suspension elixir syrup vial vials ointment gel lotion powder injection inhaler aerosol spray drops patch packet packets sobre sobres sachet sachets syringe syringes".split(
    " ",
  ),
);
/** A phone number or an address: how to reach someone, and nothing of a medicine. */
const REACH =
  /\(?\b\d{3}\)?[\s.-]\d{3}[\s.-]\d{4}\b|^\W*\d{1,6}\s+\p{L}[\p{L}\s.]*\b(?:st|street|ave|avenue|rd|road|blvd|boulevard|dr|drive|ln|lane|way|ct|court|hwy|highway|suite|ste|calle|avenida)\b\.?|\b\p{Lu}{2}\s+\d{5}(?:-\d{4})?\s*$/iu;
const TITLES = new Set(
  "dr dra doctor doctora nurse enfermera enfermero mr mrs ms miss sr sra srta aunt uncle tia tio".split(" "),
);
const MONTH_WORDS = (
  "january february march april may june july august september october november december enero febrero marzo " +
  "abril mayo junio julio agosto septiembre octubre noviembre diciembre"
).split(" ");
const MONTHS_SHORT = "jan feb mar apr jun jul aug sep sept oct nov dec".split(" ");
/** Who a note is from or for, as a family writes it. */
const FAMILY_WORDS =
  "mum mom mama mami mother dad papa papi father grandma grandpa granny nana abuela abuelo".split(" ");
/** A day of the week over rows says how often ("Sunday meds"). */
const WEEKDAYS = new Set(WEEKDAY_WORDS);
const CALENDAR = new Set([...WEEKDAY_WORDS, ...MONTH_WORDS, "i", ...FAMILY_WORDS]);
/**
 * Whether a line holds a word written large that is no sentence's first, no day or month, and no person's name
 * after a title ("Dr. Amari", "nurse Ann Example"): it may be a medicine's name that no list has. A line all in
 * capitals tells nothing apart, and holds one.
 */
const namesSomething = (line: string) => {
  if (!/\p{Ll}/u.test(line)) return /\p{Lu}{3}/u.test(line);
  const parts = [...line.matchAll(/\p{L}[\p{L}'’-]*|[.!?:¿¡]/gu)].map(([part]) => part);
  let opens = true;
  let names = 0;
  for (const part of parts) {
    if (!/\p{L}/u.test(part)) {
      // A title's own full stop ends no sentence.
      if (!names) opens = true;
      continue;
    }
    const word = foldSearchText(part);
    const large = /^\p{Lu}/u.test(part);
    if (TITLES.has(word)) names = 2;
    else if (large && names > 0) names--;
    else if (large && !opens && !CALENDAR.has(word)) return true;
    else if (!large) names = 0;
    opens = false;
  }
  return false;
};
/** How often, at what hour of the day's round, or how many to take: a medicine's line by its shape. */
const OFTEN =
  /(?<![\p{L}])(?:(?:once|twice|\d+\s*(?:times|x|veces)|una vez|dos veces)\s+(?:a|per|each|every|al|por)?\s*(?:day|daily|week|weekly|d[ií]a|semana)|once daily|twice daily|daily|nightly|every\s+(?:\d+|other|morning|evening|night)\s*(?:hours?|hrs?|days?|weeks?)?|at bedtime|al d[ií]a|cada\s+\d+|al acostarse|\d+\s+(?:packets?|sobres?|scoops?|puffs?|sprays?|units?|unidades|ml|teaspoons?|tsp|cucharadas?))(?![\p{L}])/iu;
/** A label that opens a page's remarks and says nothing itself. */
const NOTES_LABEL =
  /^\W*(?:(?:other|additional|general|otras)\s+)?(?:notes?|notas?|comments?|comentarios?|reminders?|recordatorios?)\W*$/i;
const PAGE_NUMBER = /^\W*(?:page|p[aá]gina|pg\.?)\s*\d+(?:\s*(?:of|de|\/)\s*\d+)?\W*$/i;
/** A button a portal prints under each medicine. */
const REQUEST = /^\W*request (?:a )?refills?\W*$/i;
/** A receipt's sum, whole: "TOTAL   $24.44". */
const MONEY =
  /^\W*(?:(?:sub)?total|tax|amount due|balance due|you saved|importe|total a pagar)\W*\$?\s*\d[\d.,]*\W*$/i;
const THANKS =
  /^\W*(?:thank you(?: for your (?:business|order|visit))?(?:\W+(?:see you soon|come again|have a (?:nice|good|great) day))?|keep this (?:slip|receipt|copy|page|list) for your records|(?:muchas )?gracias(?: por su (?:compra|visita))?|guarde (?:este|esta) (?:recibo|copia|hoja|lista) para sus registros)\W*$/i;
/** How a page's foot opens: who printed it and when, when the next visit is. */
const FOOT_LEAD =
  /^\W*(?:(?:date )?printed(?: by| on)?|(?:electronically |digitally )?signed(?: by| on)?|(?:sealed|packed|filled|checked|verified|prepared|dispensed) (?:by|on)|generated(?: by| on)?|(?:last )?(?:updated|reviewed)(?: by| on)?|as of|next (?:visit|appointment|appt)|follow[- ]?up|f\/u)\b[\s:]*/i;
/** The words a foot, a phone number's line or an address may hold beside names, days and numbers, folded. */
const FOOT_WORDS = new Set([
  ...(
    "in on at am pm day days wk wks week weeks month months mo mos provider initials phone tel fax call " +
    "a the your our us nurse nurses nursing station unit ward desk staff line pharmacist doctor " +
    "questions pharmacy office clinic cell mobile ext dr st street ave avenue rd road blvd boulevard drive ln " +
    "lane way ct court hwy highway suite ste calle avenida with con de"
  ).split(" "),
  ...WEEKDAY_WORDS,
  ...WEEKDAYS_SHORT,
  ...MONTH_WORDS,
  ...MONTHS_SHORT,
]);
const CREDENTIAL = new Set("md do np pa rn dnp aprn pharmd rph c".split(" "));
/** A word a person's name follows: "Printed by …", "Dr. …", "Provider: …". */
const NAME_OPENER = new Set("by dr provider".split(" "));
const STREET = new Set(
  "st street ave avenue rd road blvd boulevard dr drive ln lane way ct court hwy highway calle avenida".split(
    " ",
  ),
);
/**
 * Nothing but such words, numbers, and names where a name belongs: one or two written large straight after "by",
 * "Dr." or an initial, a street's before its "St", a town's before its state and code. Never a medicine's.
 * Any other word may be said of a row ("Printed on 3/4 - the bottom one he gave up", "Next visit 3/4 Warfarin
 * Gone"), and a line all in capitals has no names to tell from words.
 */
const onlyNamesAndDays = (text: string, isMedicine: (word: string) => boolean, opened = 0) => {
  const lower = /\p{Ll}/u.test(text);
  const parts = [...text.matchAll(/\p{L}+|\d+|[^\p{L}\d\s]/gu)].map(([part]) => part);
  /** How many names may still follow the opener. */
  let slot = opened;
  for (const [i, part] of parts.entries()) {
    if (!/\p{L}/u.test(part)) {
      // A number or a mark that sets words off ends the place a name stood in; a full stop or a colon doesn't.
      if (!/^[.:'’]$/.test(part)) slot = 0;
      continue;
    }
    const word = part.toLowerCase();
    // A word that may say a state is no name, wherever it is written large ("Dr. Sato Gone", "W. Dropped").
    if (isMedicine(part)) return false;
    if (NAME_OPENER.has(word)) slot = 2;
    // A foot's own word first: a nurse "line" is no line of the page.
    if (FOOT_WORDS.has(foldSearchText(part)) || CREDENTIAL.has(word)) continue;
    if (TELLS.test(part) || WARY.test(part) || STATE_WORD.test(part)) return false;
    if (/^\p{Lu}$/u.test(part)) {
      slot = Math.max(slot, 1);
      continue;
    }
    if (!lower || !/^\p{Lu}/u.test(part)) return false;
    const [next, after, last] = [parts[i + 1] ?? "", parts[i + 2] ?? "", parts[i + 3] ?? ""];
    // "EX 00000"; "Example St"; "Springfield, EX 00000".
    if (/^\p{Lu}{2}$/u.test(part) && /^\d{5}$/.test(next)) continue;
    if (STREET.has(next.toLowerCase())) continue;
    if (next === "," && /^\p{Lu}{2}$/u.test(after) && /^\d{5}$/.test(last)) continue;
    if (slot === 0) return false;
    slot--;
  }
  return true;
};
/** A line that says only how a tablet is not to be handled, or that it is swallowed whole. */
const CAUTION = new RegExp(`^\\W*(?:${HANDLING_CAUTION})\\W*$`, "i");
/**
 * A line that says only that no refills are left, or when the bottle runs out of date: the pharmacy's word about
 * the supply, and nothing of how or whether the medicine is taken.
 */
const SUPPLY_ONLY =
  /^\W*(?:(?:no|sin|zero|0)\s+(?:refills?|resurtidos?)(?:\s+(?:left|remaining|restantes))?|(?:bottle\s+|frasco\s+)?(?:exp(?:ires|iry|iration)?\.?(?:\s+date)?|vence|caduca|caducidad|vencimiento|(?:discard|use)\s+(?:after|by|before)|desechar\s+despu[eé]s\s+del?)\s*:?\s*(?:on\s+|el\s+)?\d{1,2}[/-]\d{2,4}(?:[/-]\d{2,4})?)\W*$/i;
/** A caution not to share them, and not a word more: "Not for another person" says nothing of a row, or of whose. */
const NOT_TO_SHARE = (() => {
  const them =
    "(?:this|these|it|them|(?:(?:this|these|the|your|any)\\s+)?(?:medicines?|medications?|meds|pills))";
  const other = "(?:another|any\\s+other|other)\\s+(?:person|people|patients?)";
  const never = "(?:please\\s+)?(?:never|do\\s+not|don['’]?t)";
  const estos = "(?:(?:est[ao]s?|l[ao]s|sus?)\\s+)?(?:medicinas?|medicamentos?|pastillas?)";
  const otra = "otr[oa]s?\\s+(?:personas?|pacientes?)";
  return new RegExp(
    `^\\W*(?:${never}\\s+(?:give|lend)\\s+${other}\\s+${them}|${never}\\s+(?:give|share|lend)\\s+(?:${them}\\s+)?(?:to|with)\\s+(?:${other}|others|anyone(?:\\s+else)?)|` +
      `not\\s+(?:meant\\s+)?for\\s+(?:use\\s+by\\s+)?${other}|not\\s+to\\s+be\\s+(?:used\\s+by|shared\\s+with|given\\s+to)\\s+${other}|` +
      `no\\s+(?:l[oa]s?\\s+)?(?:dé|dar|compart[aei]r?|prest[ae]r?)\\s+(?:${estos}\\s+)?(?:a|con)\\s+${otra})\\W*$`,
    "iu",
  );
})();
/** A line that is the page's and no medicine's, whole: its number, a portal's button, a receipt's thanks, a foot. */
const isPageNote = (text: string, isMedicine: (word: string) => boolean) => {
  if (PAGE_NUMBER.test(text) || REQUEST.test(text) || THANKS.test(text) || MONEY.test(text)) return true;
  if (SUPPLY_ONLY.test(text) || NOT_TO_SHARE.test(text)) return true;
  const lead = FOOT_LEAD.exec(text);
  // "Printed by Sam Sample 12/20/2026": the lead's own "by" opens the place of a name.
  return (
    !!lead && onlyNamesAndDays(text.slice(lead[0].length), isMedicine, /\bby\W*$/i.test(lead[0]) ? 2 : 0)
  );
};
/** A line that says how to reach someone and nothing else. */
const reachOnly = (text: string, isMedicine: (word: string) => boolean) =>
  REACH.test(text) && (onlyNamesAndDays(text, isMedicine) || callsOnly(text, isMedicine));
/**
 * "Questions? Call the discharge nurse at 555-555-0142": whom to call, by its shape, and nothing after the
 * number. Any other sentence with a number in it may speak of a row ("Call the nurse, the second went …").
 */
const CALL_AT =
  /^\W*(?:¿?(?:for\s+|si tiene\s+)?(?:questions|preguntas|dudas)(?:\s+\p{L}+){0,5}\s*[?,:]?\s*)?(?:please\s+|por favor\s+)?(?:call|phone|llame|llamar)(?:(?:\s+\p{L}+){0,4}\s+(?:at|on|al?))?\s*:?\s*\(?\d{3}\)?[\s.-]\d{3}[\s.-]\d{4}\W*$/iu;
const callsOnly = (text: string, isMedicine: (word: string) => boolean) =>
  CALL_AT.test(text) &&
  !(text.match(/\p{L}+/gu) ?? []).some(isMedicine) &&
  !saysChange(text) &&
  // "Questions about your medicines?" points at them all and at none.
  !POINTS.test(text.replace(/^[^?]*\?/, ""));
/** A pattern of any of these, each a word of its own; a star is any ending (never a pattern's own). */
const anyWord = (...lists: readonly string[]) =>
  new RegExp(`(?<![\\p{L}])(?:${lists.join("|").replaceAll("*", "\\p{L}*")})(?![\\p{L}])`, "iu");
/** Words that say something was done to a medicine, and stand in a story of one. */
const DONE =
  "since|instead|start*|stop*|hold|held|chang*|gave|given|gone|dropped|quit|skip*|ignor*|disregard*|except*|omit*|" +
  "remov*|delet*|scratch*|forget|forgot*|dej[oó]|suspend*|cambi*|salvo|olvid*|tach*|borr*|elimin*";
/** Small words that only may say so, which a person reading the line weighs better. */
const MAYBE_DONE =
  "off|was|were|no|not|new|old|none|nothing|cross*|ya|desde|fue|era|nuev[oa]|viej[oa]|ningun[oa]?|nada";
/** Words that stand for a medicine or point at one: which one, where on the page, whose. */
const POINTING =
  "he|she|they|it|this|that|these|those|one|ones|now|then|last|next|bottom|top|above|below|first|second|third|" +
  "fourth|fifth|sixth|\\d+(?:st|nd|rd|th)|#\\s{0,}\\d+|number \\d+|entry|entries|row|rows|line|lines|item|items|" +
  "everything|both|rest|others?|primer[oa]?|segund[oa]|tercer[oa]?|cuart[oa]|quint[oa]|[uú]ltim[oa]|fila|l[ií]nea|" +
  "rengl[oó]n|[eé]l|ella|ellos|esto|eso";
/** Words of change that tell no story by themselves: replaced, ended, more or less of it. */
const REPLACED =
  "in place of|replac*|swap*|switch*|en lugar de|en vez de|x{3,}|ceas*|supersed*|withdr[ae]w*|terminat*|cancel*|" +
  "retir*|abandon*|shel(?:f|ved)|g[ai]ven? up|any ?more|rather than|lower*|rais*|increas*|decreas*|reduc*|doubl*|" +
  "halv*|used to|termin[oó]*|ces[oó]*|aument*|baj[oó]*|subi[oó]*|nunca|quit*";
/**
 * A word that tells a story of a medicine, or stands for one: where it was, what became of it, which one. A
 * title or a wrapped line that holds one may say anything of any row ("The bottom one he gave up in March",
 * "Ignore the third entry").
 */
const TELLS = anyWord(POINTING, DONE, MAYBE_DONE);
/** The words that say something was done to a medicine, apart from those that only point at one. */
const CHANGED = anyWord(DONE, REPLACED, MAYBE_DONE, "never|cut|leave|left");
/** Those in which the rules see a change by themselves: without the small words that only may say one. */
const CHANGE_SEEN = anyWord(DONE, REPLACED);
/** The ways in a line of a list may name by themselves ("PO", "topical"): no everyday word among them. */
const ROUTE_WORDS = new Set(
  "po oral orally subcutaneous subcutaneo subq sq intramuscular intravenous iv topical inhaled inhalation nasal ophthalmic otic rectal vaginal sublingual".split(
    " ",
  ),
);
/** A measured result, not a strength: "95 mg/dL", "4.1 mEq/L". */
const MEASURED =
  /\d\s*(?:mg|g|mcg|ng|pg|meq|mmol|iu|u|units?)\s*\/\s*d?l\b|\bmmol\b|\d\s*\/\s*[uµ]l\b|\bmm\s*hg\b/i;
/** A range to compare a result with, at a line's end. A medicine's line may end so too ("every 4-6", a phone). */
const RANGE_END = /\b\d+(?:\.\d+)?\s*[-–]\s*\d+(?:\.\d+)?\s*$/;
/** "Stop taking: Warfarin 5 mg": the medicine after the words is the one that was stopped. */
const STOP_LEAD = new RegExp(
  `^\\W*(?:${STOPPED}|discontinue|stop|suspender|deje de tomar)\\s*[:–—-]\\s*(?=\\p{L})`,
  "iu",
);
/** "Suspendidos", "Discontinued medications": said of several, so of what follows, never of the one above. */
const STOPPED_MANY = new RegExp(
  // Or a stop word before one word for several things ("Discontinued Orders", "Stopped items").
  `^\\W*(?:suspendid[oa]s|descontinuad[oa]s|interrumpid[oa]s|inactiv[oa]s|(?:${STOPPED_PLAINLY})\\s+(?!this\\b)\\p{L}{3,}s)\\W*$`,
  "iu",
);
/** "Stopped:", "Stop taking:" with nothing after. */
const STOP_HEAD = new RegExp(`^\\W*(?:${STOPPED}|discontinue|stop|suspender|deje de tomar)\\s*:\\s*$`, "i");
/** The same before its value: a field every entry has. */
const STOP_FIELD = new RegExp(`^\\W*(?:${STOPPED}|stop date|end date)\\s*:`, "i");
const A_DAY = /^\W*(?:\d{1,4}[./-]\d{1,2}(?:[./-]\d{1,4})?|\p{L}{3,10}\.?\s+\d{1,2},?\s+\d{4})\W*$/u;

/** What a list says beside a medicine that no field here takes, by the word before it. */
const UNREAD_LABEL =
  /^\W*(?:route|start(?:ed)?(?: date| on)?|last filled|ordered(?: by| on)?|prescribed(?: by| on)?|prescriber|(?:ordering |prescribing )?(?:provider|doctor|physician)|written|authorized by|pharmacy|v[ií]a|inicio|recetado por)\s*:/i;
/** Who ordered it, said with no colon, whole: the label, a name written large, a prescriber's letters. */
const BY_LINE =
  /^\W*(?:[Pp]rescribed|PRESCRIBED|[Oo]rdered|ORDERED) (?:by|BY)\s+(?:(?:Dr|DR)\.?\s+)?\p{Lu}[\p{L}.'’-]*(?:\s+\p{Lu}[\p{L}.'’-]*){0,2},?\s+(?:MD|DO|NP|PA|PA-C|DNP|APRN)\.?\s*$/u;
/**
 * A label whose words may say anything of the medicine ("Notes: stopped 3/4", "Comments: hold before scan"):
 * they go into no value, are read for a state, and are left over.
 */
const ASIDE_LABEL = /^\W*(?:notes?|comments?|last (?:taken|dose)|notas?)\s*:\s*/i;
/** A label for what the medicine is taken for ("Indication: hypertension"): no part of how it is taken. */
const REASON_LABEL =
  /^\W*(?:reason(?: for (?:taking|use))?|indications?|purpose|used for|use|for|treats|condition|diagnosis|motivo|uso|para(?: qu[eé] es)?|indicaci[oó]n)\s*:\s*/i;
/** "Ended: 3/4/2026", "End date: last spring": anything after it but a no says the medicine was stopped. */
const END_LABEL = /^\W*(?:end(?:ed)?(?: date| on)?|stop(?:ped)?(?: date| on)?|fin)\s*:\s*/i;
/** A pharmacy's small print under a medicine: how many were sent and what is left, never how it is taken. */
const SUPPLY =
  /\bdays?[- ]supply\b|^\W*(?:refills?|qty|quantity|copay|co-pay|rx\s*(?:#|no\b|number)(?!\s*\d+\s+\p{L}[\p{L}\s-]*\d[\d.,]*\s*(?:mg|mcg|g|ml|meq|units?|iu|%))|dispensed|suministro|surtidos?|cantidad)(?![\p{L}])/iu;
/** Directions that open with one whole one taken at a time: "1 twice daily", "Take one tablet at night". */
const ONE_TAKEN =
  /^\W*(?:(?:take|give|tomar?|tome)\s+)?(?:1|one|una?)\s+(?:tab\p{L}*|cap\p{L}*|pill\p{L}*|comprimid\p{L}*|pastill\p{L}*|c[aá]psula\p{L}*|daily|once|twice|every|each|at|in|with|by|po|qd|bid|tid|qid|qhs|qam|qpm|a day|al|cada|por|con|en)(?![\p{L}])(?!.*(?:½|¼|\bhalf\b|\bquarter\b|\band a\b|\bmedi[ao]\b))(?!.*(?:,|;|\b(?:and|then|or|y|luego|o)\b).*(?:\d|\b(?:two|three|four|dos|tres)\b))/iu;
/** Any amount said in directions: a number, a fraction, a number in words. */
const AMOUNT =
  /\d|½|¼|(?<![\p{L}])(?:half|quarter|third|one|two|three|four|five|six|media|medio|mitad|una?|dos|tres|cuatro)(?![\p{L}])/iu;
/** A line that ends wanting its next: a comma, a joining word. */
const WANTS_NEXT =
  /(?:,|(?<![\p{L}])(?:and|with|or|of|the|a|an|at|in|on|to|for|every|each|before|after|by|as|if|y|con|o|de|la|el|en|por|para|cada|si))\s*$/iu;
/** How often, said under its own word: a part of how it is taken. */
const OFTEN_LABEL = /^\W*(?:frequency|how often|when|schedule|frecuencia|horario)\s*[:–—-]\s*/i;
const DOSE_LABEL = /^\W*(?:dose|dosage|dosis)\s*[:–—-]\s*/i;
/** A directions label with no colon: set off by a gap ("USE     1 tablet"), or asked ("When? at night"). */
const GAP_LABEL =
  /^\W*(?:(?:when|how)\s*\?\s*|(?:use|directions?|sig|instructions?|uso|indicaciones)\s{2,}(?=\S))/i;
const DIRECTIONS_LABEL =
  /^\W*(?:(?:patient )?directions?|instructions?|sig|how to take(?: it)?|how to use(?: it)?|indicaciones|instrucciones|c[oó]mo tomar(?:lo)?|toma|(?:take|how|tomar|c[oó]mo)(?=\s*:))\s*[:–—-]\s*|^\W*(?:(?:when|how)\s*\?|(?:use|directions?|sig|instructions?)\s{2,}(?=\S))\s*/i;
/** Words a list prints round a value, which are no part of one. */
const LABEL_WORDS = new Set(
  (
    "strength dose dosage dosis form forma sig directions instructions medication medicine drug name generic " +
    "medicamento nombre each per total rx otc prn"
  ).split(" "),
);

/** A line that ends before its name does: "HYDROCODONE-". */
const ENDS_OPEN = /[-/+&]\s*$/;

type Kind =
  | "name"
  | "strength"
  | "dose"
  | "form"
  | "directions"
  | "reason"
  | "status"
  | "stopped"
  | "unread"
  | "route"
  | "unknown";
const HEADS: readonly [Kind, RegExp][] = [
  [
    "name",
    /^(?:medications?|medicines?|meds?|drugs?|(?:medication |medicine |med |drug |generic )?names?|names? of (?:the )?(?:medication|medicine|drug)|generic|item|product|description|medicamentos?|nombre)$/,
  ],
  ["strength", /^(?:strength|str|strgth|concentracion|potencia)$/],
  ["dose", /^(?:dose|dosage|dosis|amount|how much|cuanto)$/],
  ["form", /^(?:form|forma|presentacion)$/],
  [
    "directions",
    /^(?:(?:label |patient )?(?:directions?|instructions?)|sig|what to (?:give|take)|how to take(?: it)?|how to use(?: it)?|how taken|how i (?:take|use) it|how (?:many|much)(?: to take)?|take|takes|frequency|freq|how often|when|when (?:she|he|i|they|to) takes? it|when taken|indicaciones|instrucciones|como tomar(?:lo)?|frecuencia|horario)$/,
  ],
  [
    "status",
    /^(?:status|estado|what to do|action|que hacer|(?:still |currently )?taking|current|active|sigue tomando)$/,
  ],
  // A day in this column says the medicine was stopped then, and a yes that it is ("On hold": "Yes").
  [
    "stopped",
    /^(?:stop date|end date|end|ended|date stopped|stopped(?: on)?|discontinued(?: on)?|fecha de suspension|(?:on |put on )?hold|held|holding|paused|on pause|suspended|inactive|no longer taking|not taking|en pausa|suspendido|suspendida|en espera|ya no (?:lo |la )?toma)$/,
  ],
  // Beside a medicine, and no part of how it is taken: who ordered it, where and when it was filled, how many.
  [
    "unread",
    /^(?:brand(?: names?)?|line|ln|no|num|number|prescriber|prescribed by|doctor|dr|md|provider|physician|ordered by|pharmacy|date filled|filled|last filled|last fill|fill date|start(?:ed)?(?: date)?|qty|quantity|days?(?: supply)?|supply|refills?(?: left)?|rx|rx (?:number|no)|medico|farmacia|cantidad|marca)$/,
  ],
  // The way in ("By mouth", "PO"): a part of how it is taken that no value holds yet, so its row waits for a look.
  ["route", /^(?:route|rte|via|v[ií]a|ruta)$/],
  // What the medicine is taken for: no part of how it is taken.
  [
    "reason",
    /^(?:reason(?: for (?:taking|use))?|why(?: (?:i|she|he|they) (?:use|take)s? it)?|why (?:its|it is) taken|purpose|used for|use|what it(?: i)?s for|what for|for|treats|indications?|conditions?|diagnosis|motivo|indicacion|para que es)$/,
  ],
  // A column whose words may say anything of the medicine: they go into no value, and are left over.
  ["unknown", /^(?:times?|schedule|dates?|notes?|comments?|fecha|notas)$/],
];

/** A column's name for how a medicine is taken. */
const HOW_HEAD = HEADS.find(([kind]) => kind === "directions")![1];
/** A time of day at a column's top: under it stands how much is taken then. */
const TIME_HEAD =
  /^(?:\d{1,2}(?: \d{2})? ?(?:am|pm|a m|p m)|[012]?\d \d{2}|[012]\d{3}|am|pm|a m|p m|day|daytime|nighttime|bed|morning|noon|midday|afternoon|evening|night|bedtime|breakfast|lunch|dinner|supper|manana|mediodia|tarde|noche)$/;
type Header = readonly { place: PagePlace; kind: Kind; time?: string; over?: string }[];
/** How much and nothing more, as a grid's cell says it: "1", "½", "two". */
const BARE_COUNT = /^\W*(?:\d+(?:[.,/]\d+)?|½|one|two|three|half|una?|dos|media)\W*$/iu;

/** A table's top row: every cell a column's name, one of them the medicine's or what is said of it. */
const headerOf = (row: PageRow): Header | null => {
  if (row.cells.length < 2) return null;
  const saidOf = (cell: ScanLine) => words(cell.text.replace(/_/g, " ")).join(" ");
  const nameAt = row.cells.findIndex(
    (cell) => HEADS.find(([, pattern]) => pattern.test(saidOf(cell)))?.[0] === "name",
  );
  const header = row.cells.map((cell, i) => {
    // "med_name": a sheet's own way of writing two words.
    const said = saidOf(cell);
    // "Time | Medicine | What to give": the time before the medicine is when it is taken. After it, it may be
    // a chart's hours to initial, which the directions already say.
    // "Dose/Directions", "Dose / Route / Frequency": a head of several names, one of them how it is taken.
    const parts = cell.text.split(/\s*[/|&]\s*|\s+and\s+/i).map((part) => words(part).join(" "));
    const several =
      parts.length > 1 &&
      parts.every((part) => /^(?:dose|dosage|route|strength)$/.test(part) || HOW_HEAD.test(part)) &&
      parts.some((part) => HOW_HEAD.test(part));
    const kind =
      (/^(?:times?|hora)$/.test(said) && i < nameAt) || several
        ? ("directions" as const)
        : HEADS.find(([, pattern]) => pattern.test(said))?.[0];
    if (!kind && TIME_HEAD.test(said))
      return { place: row.places[i]!, kind: "directions" as const, time: cell.text.trim() };
    return { place: row.places[i]!, kind, schedule: said === "schedule" };
  });
  // A column nobody knows ("Initials", "Last reviewed") is one that isn't read, where the row is a header
  // without it: the medicine's column, or two that are read, and most of its cells known.
  const known = header.filter(({ kind }) => kind);
  const read = known.filter(
    ({ kind }) => kind !== "unread" && kind !== "route" && kind !== "unknown" && kind !== "reason",
  );
  // A top that names only whether it is taken and what isn't read ("Active | Refills") is a screen's tabs.
  const tells = read.some(({ kind }) => kind !== "status" && kind !== "stopped");
  const isHeader =
    tells &&
    (known.length === header.length ||
      (known.length * 2 >= header.length && (read.length > 1 || read[0]!.kind === "name")));
  // Beside a column for when it was stopped, a reason may be why it was: its words may say anything.
  const ended = header.some(({ kind }) => kind === "stopped");
  // With no column for how it is taken, its schedule is that.
  const untold = !header.some(({ kind }) => kind === "directions");
  return isHeader
    ? header.map((cell) => ({
        ...cell,
        kind:
          untold && "schedule" in cell && cell.schedule
            ? ("directions" as const)
            : ((cell.kind === "reason" && ended ? undefined : cell.kind) ?? "unknown"),
      }))
    : null;
};

/** The column a line stands in: the one name it stands under, else the nearest; none under two. */
const headAt = (place: PagePlace, header: Header): Header[number] | undefined => {
  const apart = ({ place: head }: Header[number]) =>
    Math.max(head.left, place.left) - Math.min(head.right, place.right);
  const under = header.filter((head) => apart(head) < 0);
  if (under.length > 1) return undefined;
  return under[0] ?? [...header].sort((a, b) => apart(a) - apart(b) || a.place.left - b.place.left)[0];
};
const kindAt = (place: PagePlace, header: Header) => headAt(place, header)?.kind;
/**
 * Whether a line stands under two columns, one of them not a medicine's value (a reason, a prescriber): where
 * one column's words end and the other's begin is unknown, and a reason reads as directions ("at bedtime
 * Sleep and appetite").
 */
const runsInto = (place: PagePlace, header: Header) => {
  const under = header.filter(
    (head) => Math.max(head.place.left, place.left) < Math.min(head.place.right, place.right),
  );
  return (
    under.length > 1 &&
    under.some(({ kind }) => kind === "unknown" || kind === "unread" || kind === "route" || kind === "reason")
  );
};

type Part = "medicines" | "stopped" | "allergies" | "other";

/**
 * The words a heading or a title may hold and still say no more than "the medicines follow": what they are, whose,
 * which list, when it was written. One word outside them and the line may say anything of the rows under it
 * ("Medications to avoid", "Prior medications", "Meds he gave back"): unknown means unsure.
 */
const HEADING_PLAIN = new Set(
  (
    "medication medications medicine medicines meds med prescription prescriptions prescribed drug drugs rx pill pills " +
    "tablets vitamins supplements otc list lists listing sheet schedule chart record records summary profile " +
    "reconciliation regimen plan a an the of for and to at in on as by with my your his her their our this these " +
    "current currently active home outpatient taking takes take continue keep new " +
    "start starting following all name names patient date dated updated printed today now " +
    "taken dob born birth nacimiento spring summer fall autumn winter page printed discharge visit " +
    "portal prepared jan feb mar apr jun jul aug sep sept oct nov dec " +
    "medicamento medicamentos medicina medicinas receta recetas pastillas lista hoja registro resumen de del la el " +
    "los las y para en mi mis su sus actual actuales activo activos diario diarios casa tomando toma nombre " +
    "paciente fecha actualizado actualizada hoy"
  ).split(" "),
);
/**
 * Whether every word of a heading or title is one of those, a number, a day or month, or a family word for whose
 * it is ("Dad's", "moms"). Any other word, a name's too, and the line may say anything ("Prepared for Disposal",
 * "RETURN PHARMACY", "Before Surgery"): no shape of a name is told from a word of change.
 */
const isPlainHeading = (text: string): boolean => {
  // Parts set off by a mark are each judged alone ("Medications - March 2026").
  const set = text.split(/\s+[-–—|·]\s+/).filter((part) => part.trim());
  return set.length > 1 ? set.every(plainTitle) : plainTitle(text);
};
const plainTitle = (text: string) => {
  // "5th", "2nd": a number's ending is no word.
  const wordsIn = (line: string) =>
    [...line.matchAll(/(?<![\p{L}\d])\p{L}[\p{L}'’]*/gu)].map(([part]) => part);
  const fold = (part: string) => foldSearchText(part.replace(/['’]s$/iu, ""));
  const known = (part: string) => {
    const word = fold(part);
    // A day of the week over rows says how often ("Sunday meds"): never plain.
    if (WEEKDAYS.has(word) || WEEKDAYS.has(word.replace(/s$/, ""))) return false;
    return HEADING_PLAIN.has(word) || CALENDAR.has(word) || CALENDAR.has(word.replace(/s$/, ""));
  };
  const parts = wordsIn(text);
  // A number is plain only in a day's date ("March 2026", "12/02/2026", "the 5th") or after a hash, a shop's or
  // a record's ("RX #114"): any other may be an hour
  // the rows are taken at ("Meds at 9", "0800 Meds", "Medications at 2000"), as "@" says one.
  const undated = text
    .replace(/#\s*\d+|(?<!\d)\d{1,2}(?:st|nd|rd|th)(?![\p{L}\d])/giu, " ")
    .replace(/\d{1,4}(?:[/.-]\d{1,4}){1,2}(?![:\d])/g, " ")
    .replace(
      /(?<![\p{L}])(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|ene|abr|ago|dic)\p{L}*\.?\s+(?:\d{1,2}(?:st|nd|rd|th)?(?!\d)(?:,?\s+(?:19|20)\d{2}(?!\d))?|(?:19|20)\d{2}(?!\d))/giu,
      " ",
    );
  return !/[\d@]/.test(undated) && parts.length > 0 && parts.every(known);
};

/** How many times in a day or a week, said outright: twice on one row is two answers. */
const TIMES_A_DAY =
  /(?<![\p{L}])(?:once|twice|\d+\s*(?:times|x|veces)|una vez|dos veces)\s+(?:(?:a|per|each|every|al|por)\s+)?(?:day|daily|week|weekly|d[ií]a|semana)(?![\p{L}])/giu;
/** Directions that end on a word, or a count, that something must follow. */
const ENDS_WANTING =
  /(?<![\p{L}])(?:until|till|for|your|next|before|after|then|and|or|the|an?|of|to|at|on|by|if|when|while|with|every|each|per|than|hasta|por|para|con|cada|antes|despu[eé]s|del?|el|la|y|o)\s*$|(?<![\p{L}])for\s+\d+\s*$/iu;
/**
 * The words directions end on when nothing is missing: how often, when in the day, with what, for how long.
 * Before a page's end any other last word ("until you have", "for seasonal", "while taking") may want the next
 * page's first line, whatever that line reads as.
 */
const ENDS_WHOLE = new Set(
  (
    "daily day days week weeks weekly month months monthly hour hours hr hrs morning mornings evening evenings " +
    "night nights nightly bedtime noon afternoon breakfast lunch dinner supper meal meals food water needed prn " +
    "directed am pm stomach dia dias semana semanas hora horas noche manana comida comidas desayuno cena " +
    "necesario acostarse bed ayunas mouth orally skin area areas tongue nostril nostrils use " +
    "boca oral piel lengua"
  ).split(" "),
);
/** Where drops go, where the words before say it is where ("in each eye"; never "3 days after eye"). */
const ENDS_PLACED =
  /(?<![\p{L}])(?:in|into|each|both|left|right|affected|en|cada|ambos)\s+(?:(?:the|each|both|left|right|affected|el|los|cada)\s+)?(?:eyes?|ears?|ojos?|o[ií]dos?)\W*$/iu;
const ENDS_HANDLED = new RegExp(`(?:${HANDLING_CAUTION})\\W*$`, "i");
const endsWhole = (directions: string) => {
  const last = words(directions).at(-1) ?? "";
  // A number ends nothing ("daily for 10", "every 6", "take 2"), but for a day's date.
  return (
    ENDS_WHOLE.has(last) ||
    SIG.test(last) ||
    WEEKDAYS.has(last) ||
    WEEKDAYS.has(last.replace(/s$/, "")) ||
    ENDS_PLACED.test(directions) ||
    // "… twice daily. Do not crush": how it is handled closes the directions.
    ENDS_HANDLED.test(directions) ||
    /\d{1,2}[/-]\d{1,2}(?:[/-]\d{2,4})?\W*$/.test(directions)
  );
};
/**
 * Directions that end whole, or on what a lost end would change nothing of: how many of what ("Bedtime 1
 * tablet"), and what it is for, in a few words after "for" ("as needed for pain"). A reason cut short ("for
 * seasonal") says nothing else of the medicine; a condition ("if taking", "for pain unless") or a limit ("for at
 * least", "for 3 more") cut short does. Before a page's end, or over a line that may go on from it, only
 * `endsWhole` does: there the lost end may be read as anything ("allergies: max 1 a day").
 */
const REASON_WANTS =
  /(?<![\p{L}])(?:unless|but|except|least|most|up|over|under|only|more|less|taking|using|pero|salvo|menos|solo|sólo|m[aá]s|tomando)(?![\p{L}])/iu;
const endsEnough = (directions: string) => {
  if (endsWhole(directions)) return true;
  if (/[,;:–—-]\s*$/.test(directions)) return false;
  const said = words(directions);
  if (said.length >= 2 && formOf(said.at(-1)!)) return true;
  const reason = /(?<![\p{L}])(?:for|of|para)((?:\s+[\p{L}\d'’-]+){0,2}\s+\p{L}[\p{L}'’-]*)\W*$/iu.exec(
    directions,
  );
  return (
    !!reason &&
    !ENDS_WANTING.test(reason[1]!) &&
    !REASON_WANTS.test(reason[1]!) &&
    !saysState(reason[1]!) &&
    !TELLS.test(reason[1]!)
  );
};
/** Where such a name ends: at the next label of the line. */
const PERSON_END =
  /(?<![\p{L}])(?:dob|mrn|date|born|id|age|sex|room|printed|visit|discharge|fecha)(?![\p{L}])/iu;
/** A word for whose list it is. */
const OWNER = new RegExp(
  `(?<![\\p{L}])(?:my|your|his|her|our|their|mi|mis|su|sus|${FAMILY_WORDS.join("|")})(?:['’]?s)?(?![\\p{L}])`,
  "iu",
);

/** Anyone a list may be of beside the person: family, a friend, whoever shares the house. */
const KIN = `(?:(?:(?:great|grand|step|half|god|foster|ex|bis)[- ]?){0,3}(?:${[
  ...FAMILY_WORDS,
  // Not "for ex. Tylenol", nor Ex-Lax.
  "ex(?!\\.\\s|[- ]?lax)",
  // "For folks with diabetes" is anyone.
  "(?<=(?:my|his|her|our|your|their) )folks",
  ...(
    "husband wife wives spouse partner fianc[e]{1,2} sister brother sibling son daughter children child kid baby babies twin " +
    "triplet parent mom dad mother father aunt uncle auntie cousin " +
    "niece nephew boyfriend girlfriend friend roommate housemate neighbou?r relative " +
    "madre padre esposo esposa marido mujer pareja herman[oa] hermanit[oa] hermanastr[oa] hij[oa] hijit[oa] hijastr[oa] " +
    "bebe nin[oa] ti[oa] prim[oa] sobrin[oa] suegr[oa] cunad[oa] yerno nuera niet[oa] abuelit[oa] novi[oa] amig[oa] " +
    "vecin[oa] gemel[oa] padrin[oa] madrina pariente familiar"
  ).split(" "),
].join("|")})(?:[- ]in[- ]law)?|in-law)`;
/** One or more of them, and theirs: "parent's", "parents'", "padres". */
const KIN_ENDS = "(?:e?s)?['’]?s?";
const WHOSE = "(?:my|his|her|our|your|their|the|mi|mis|su|sus|el|la|los|las|nuestr[oa]s?)";
/**
 * A line that says whose the medicines by it are, by who that is to the writer: "My husband's medicines", "The next
 * medicines are for my sister", "These are Dad's", "Las medicinas de mi esposo". A bare name tells nothing here.
 */
const FOR_KIN = [
  `(${KIN})${KIN_ENDS}\\s+(?:\\p{L}+\\s+){0,2}(?:${NOUN}|pills?|vitamins?|supplements?|list|ones)(?![\\p{L}])`,
  `(?:for|belongs? to|de|para)\\s*:?\\s+(?:${WHOSE}\\s+)?(?:\\p{L}+\\s+)?(${KIN})${KIN_ENDS}(?![\\p{L}])`,
  `(?:is|are)\\s+(?:${WHOSE}\\s+)?(${KIN})(?:e?s['’]?|['’]s)\\W*$`,
  // "My husband takes these", "Mi hermana toma estas".
  `(${KIN})${KIN_ENDS}\\s+(?:takes?|uses?|needs?|gets?|toman?|usan?)\\s+(?:these|this|those|them|the\\s+(?:rest|others?|next|following)|est[aeo]s?|es[aeo]s?)(?![\\p{L}])`,
].map((said) => new RegExp(`(?<![\\p{L}])${said}`, "iu"));
/** The person alone on the line, as a heading: "My sister", "Dad:". */
const KIN_ALONE = new RegExp(`^\\W*(?:${WHOSE}\\s+)?(${KIN})${KIN_ENDS}\\W*$`, "iu");
/**
 * A heading of someone's, with no word who: "Their meds:", "Her medicines". Among the rows it turns the list to another
 * person, and so do "For him:" and "Las pastillas de él"; "sus medicinas" may be "your medicines".
 */
const THIRD_PERSON = (() => {
  const things = `(?:${NOUN}|pills|tablets|capsules|drops|inhalers?|injections?|patch(?:es)?|creams?|vitamins|supplements|list|ones)`;
  const cosas = `(?:${NOUN}|p[ií]ldoras?|pastillas?|tabletas?|c[aá]psulas?|gotas|vitaminas?|suplementos?|listas?|recetas?)`;
  return [
    `^\\W*(his|her|their)\\s+(?:own\\s+|other\\s+|current\\s+|daily\\s+)?${things}(?:\\s+list)?\\W*$`,
    // "For him:", "Inhalers for them", "These are for her only"; "for her heart" says what one is for.
    "^\\W*(?:(?:these|those|the\\s+rest|the\\s+next)\\s+(?:are|is)\\s+|(?:the\\s+)?\\p{L}+\\s+)?for\\s+(him|them|her(?=\\s*(?:[^\\p{L}\\s]|$)|\\s+(?:only|alone|too|also|at|in|every|daily|as)(?![\\p{L}])))(?![\\p{L}])",
    // With its accent it is always a person: "Las tabletas de él", "Para él por la noche". "Una de ellas" is some of them.
    "(?<!(?:m[aá]s|un[oa]s?|algun[oa]s?|ningun[oa]|cada|dos|despu[eé]s|antes|\\d) )(?<![\\p{L}])(?:de|para)\\s+(él|ell[ao]s?)(?![\\p{L}])",
    // Without it, "para el" may go on in the next line.
    `^\\W*(?:(?:las?|los|el)\\s+)?${cosas}\\s+(?:de|para)\\s+(el)\\W*$|^\\W*(?:(?:las?|los)\\s+de|para)\\s+(el)\\s*:\\W*$`,
  ].map((said) => new RegExp(said, "iu"));
})();
/** Whose such a heading says they are, or null. */
const thirdPerson = (said: string): string | null => {
  const line = said.normalize("NFC");
  if (words(line).length > 8 || strengthIn(line) !== null || startsDirections(line) || ASKED_FOR.test(line))
    return null;
  for (const way of THIRD_PERSON) {
    const whom = way.exec(line)?.slice(1).find(Boolean);
    if (whom) return whom.toLowerCase();
  }
  return null;
};
/** "At bedtime:", "**At bedtime:**": a line that heads what is under it. */
const ENDS_IN_COLON = /[:：][^\p{L}\d]*$/u;
/** "1 tablet in the morning:" is how the medicine over it is taken, whatever ends it. */
const OWN_DOSE =
  /^\W*(?:(?:sig|directions?|instructions?)\s*:\s*)?(?:(?:rx|prescription|refills?|qty|quantity|pharmacy|ndc|lot|surtidos?|cantidad|farmacia)\s*(?:#|no\.?|number|left|remaining)?\s*:\W*$|(?:(?:take|inhale|inject|apply|use|spray|instill|chew|tom[ae]r?)\s+)?(?:a|an|\d[\d.,/]*|½|one|two|una?|dos)\s+(?:\p{L}+\s+)?(?:at|in the|every|each|once|twice|daily|nightly|al|a la|cada|por)(?!\p{L})|(?:\d[\d.,/]*|½|one|two|half|una?|dos|media)\s+(?:tab|cap|pill|puff|drop|spray|patch|unit|pastilla|c[aá]psula|gota|comprimido)|(?:take|give|tom[ae]r?|dar)\s+(?:\d|½|one|two|half|una?\s|dos|media))/iu;
/** Something to eat, or an errand, opening the line: what is for someone is that ("El pan es para los nietos", "Copy for my daughter"). */
const FOOD_FOR =
  /^\W*(?:(?:the|some|this|el|la|los|las)\s+)?(?:bread|cakes?|cookies?|candy|soup|snacks?|juice|fruit|pan|pastel|galletas?|dulces?|sopa|jugo|fruta|comida)(?![\p{L}])|^\W*(?:refills?|copy|copies|questions?|reminders?)\s+for\s+(?:\p{L}+\s+)?(?!(?:pills?|med\p{L}*|vitamins?|supplements?|list|ones)(?![\p{L}]))\p{L}+(?:\s+to\s+(?:pick up|read))?\W*$|^\W*(?:not for|keep (?:away )?from)\s+(?:a\s+|any\s+)?child(?:ren)?\s+under\s+\d+\W*$/iu;
/** Whom to ask or who comes for them, and a caution: no word of whose they are. */
const ASKED_FOR = new RegExp(
  `^\\W*(?:ask|call|phone|text|wait|look|page|pregunt[ae]r?|llam[ae]r?|esper[ae]r?)\\s+(?:\\p{L}+\\s+)?(?:for|por|a)\\s+(?:${WHOSE}\\s+)?\\p{L}[\\p{L}-]*\\W*$|` +
    `^\\W*(?:for|para que)\\s+(?:${WHOSE}\\s+)?\\p{L}[\\p{L}-]*\\s+(?:to\\s+)?(?:pick up|collect|fetch|bring|refill|order|read|see|sign|call|know|recoja|lea|vea|firme|llame)(?:\\s+(?:them|it|this|these|los|las|lo|la))?\\W*$|` +
    `^\\W*(?:(?:not|un)\\s*)?(?:safe|recommended|meant|for use)?\\s*(?:for|para)\\s+(?:young\\s+|small\\s+)?(?:children|kids|babies|infants)\\W*$(?<!^\\W*(?:for|para)\\s.*)`,
  "iu",
);
/** Who such a line says they are of, or null: nobody's line, a medicine's own, or how one is taken. */
const kinOf = (said: string): string | null => {
  const line = said.normalize("NFD").replace(/\p{M}/gu, "");
  if (
    words(line).length > 14 ||
    strengthIn(line) !== null ||
    startsDirections(line) ||
    FOOD_FOR.test(line) ||
    ASKED_FOR.test(line)
  )
    return null;
  for (const way of [...FOR_KIN, KIN_ALONE]) {
    const kin = way.exec(line)?.[1];
    if (kin)
      return foldSearchText(kin)
        .replace(/s$/, "")
        .replace(/children$/, "child")
        .replace(/babie$/, "baby");
  }
  return null;
};

/**
 * The watch kept past a medicine for the rest of its directions: its page, whether that page has ended (`cut`),
 * and the part that lists no medicines opened since, with whether its name stands past the page's end.
 */
type Watch = { page: number; cut: boolean; parted?: { kind: PartKind; past: boolean } };

/** What a short line says the rows under it are, or null when it's no heading. */
const headingOf = (row: PageRow): Part | null => {
  const text = row.text.replace(LEAD, "");
  if (words(text).length > 8 || text.length > 70 || strengthIn(text) || startsDirections(text)) return null;
  // "Medication name: Lisinopril" is a form's field with its value, and heads nothing.
  if (NAME_LABEL.test(text) && /\p{L}/u.test(text.replace(NAME_LABEL, ""))) return null;
  // So is "Sig: 1 tab PO TID": how one medicine is taken, in a clinic's short words.
  if (DIRECTIONS_LABEL.test(text) && /[\p{L}\d]/u.test(text.replace(DIRECTIONS_LABEL, ""))) return null;
  if (ALLERGIES.test(text)) return "allergies";
  if (STOPPED_HEADING.test(text) && MEDICINES.test(text)) return "stopped";
  if (MEDICINES.test(text) || GOES_ON_HEADING.test(text)) return "medicines";
  // A part that lists no medicines is one only by its name: the name, more of a heading's words, a count or a
  // day, or a label with what it says ("Allergies: none"). A line that only opens so ("results are back",
  // "surgery on 12/27") may be a sentence's end, and what stands under it would vanish.
  const other = OTHER_PART.exec(text);
  // In a small letter and with no colon it may be a sentence's last word ("… daily for stomach" / "problems").
  const titled = !/^\W*\p{Ll}/u.test(text) || text.includes(":");
  return other && titled && PART_TAIL.test(text.slice(other[0].length)) ? "other" : null;
};

/**
 * What a line says of whether the medicine is still taken. `asked`: in a status column or after "Status:",
 * where any stop word is the answer; elsewhere only one that says it plainly, or one alone or with a day.
 */
const statusOf = (text: string, asked = false): "stopped" | "active" | null => {
  const said = text.replace(STATUS_LABEL, "");
  if (ON_HOLD.test(said) || (asked && HOLD_CELL.test(said))) return "stopped";
  if (asked || STATUS_LABEL.test(text)) {
    if (STARTS_STOPPED.test(said) || SAYS_STOP.test(said)) return "stopped";
  } else if (STARTS_PLAINLY.test(said)) return "stopped";
  else {
    const stop = STARTS_STOPPED.exec(said);
    if (stop && ONLY_A_DAY.test(said.slice(stop[0].length))) return "stopped";
  }
  return IS_ACTIVE.test(said) ? "active" : null;
};

/**
 * Words that may say a medicine isn't taken as the rest of its line says: stopped, paused, held, finished,
 * changed, or taken only on a condition. A row whose printed lines hold one, and that no rule called stopped,
 * is never sure: the person reads the line.
 */
const WARY =
  /(?<![\p{L}\d])(?:stop\p{L}*|discontinu\p{L}*|d\/c\p{L}*|dc'?e?d|inactiv\p{L}*|paus\p{L}*|hold\p{L}*|held|finish\p{L}*|quit|(?<!(?:cop(?:y|ied)|read|typed|wrote|written)\s(?:\p{L}+\s)?)off|no longer|not tak\p{L}*|do(?:n['’]?t| not) (?:take|use|give)|chang\p{L}*|suspend\p{L}*|descontinu\p{L}*|interrump\p{L}*|dej\p{L}* de|ya no|cambi\p{L}*|only (?:if|when)|ended|expired|taper\p{L}*|wean\p{L}*)(?![\p{L}\d])/iu;
/**
 * Words of state, wider than `WARY`: a medicine stopped, held, finished, changed or replaced, a past or old
 * list, a status, an end. Which row such a word is meant of is beyond the rules: a state on another medicine's
 * line, a sentence about the rows over it, a heading nobody wrote down (the narrower rule that tied each to a
 * row let 11 stopped medicines of a fresh set open ticked, 2026-12-24). So a page that has one anywhere has no
 * sure row, but for what a status column says where every cell of it was read (`medicationRows`).
 */
const STATE_WORD =
  /(?<![\p{L}\d])(?:stop\p{L}*|discontinu\p{L}*|d\/c\p{L}*|dc(?:'?e?d)?|inactiv\p{L}*|paus\p{L}*|hold\p{L}*|held|finish\p{L}*|complet\p{L}*|replaced|changed|switched|suspend\p{L}*|quit|no longer|not tak(?:ing|en)|past|old|previous\p{L}*|former\p{L}*|ended|ends|end(?= ?(?:date|on\b|:))|expired|status|descontinu\p{L}*|interrump\p{L}*|dej\p{L}* de|ya no|cambiad[oa]s?|cambi[oó]|reemplazad[oa]s?|sustituid[oa]s?|anterior\p{L}*|pasad[oa]s?|termin\p{L}*|estado|en pausa|en espera)(?![\p{L}\d])/iu;
/**
 * A line that points at a medicine without its name, or speaks of giving, taking or resting one: "the one for
 * cholesterol", "la del colesterol", "the blue ones", "her heart pill", "vamos a darle un descanso". What such a
 * line says of the rows no list of words closes, so it is never waved off.
 */
const POINTS =
  /(?<![\p{L}])(?:the (?:\p{L}+ ){0,2}ones?|that one|this one|those|these|(?:el|la|los|las) (?:del?|que|otr[oa]s?|mism[oa]s?)|es[eao]s?|aquel\p{L}*|pills?|tablets?|tabs?|capsules?|caps|med|medicine|medication|drugs?|doses?|drops|inhalers?|patch(?:es)?|shots?|injections?|insulin|vitamins?|supplements?|prescription|scripts?|pastillas?|p[ií]ldoras?|tabletas?|c[aá]psulas?|comprimidos?|medicamento|medicina|dosis|gotas|inhalador\p{L}*|parches?|inyecci\p{L}+|insulina|vitaminas?|receta|remedios?|(?<!(?:any|all|your|about|of|sus|los|las|cualquier) )(?:meds|medicines|medications|prescriptions|medicamentos|medicinas|recetas)|giv\p{L}*|gave|tak(?:e|es|ing|en)|took|rest\p{L}*|break|paus\p{L}*|skip\p{L}*|miss\p{L}*|d[aá]r\p{L}*|dando|d[aáe]le|tom[aáeoó]\p{L}*|descans\p{L}*|salt[aáeoó]\p{L}*|olvid\p{L}*)(?![\p{L}])/iu;
/** What a pharmacy prints under a medicine: how many, how many refills, its number. */
const SUPPLY_SLOT =
  /(?<![\p{L}])(?:qty|quantity|refills?|rx|days? supply|cantidad|resurtidos?|surtid\p{L}*)\s*[:#.]?\s*\d/iu;
/** A prescriber after a pharmacy's slots, and nothing else: "Dr. A. Nobody", "DR SAM SAMPLE MD". */
const DOCTOR_TAIL =
  /^\s*(?:Dra?|DRA?)\.?\s+(?:\p{Lu}\.?\s+){0,2}\p{Lu}[\p{L}'’-]+(?:\s+\p{Lu}[\p{L}'’-]+)?(?:,?\s+(?:MD|DO|NP|PA|PA-C|RN|DNP|APRN))?\s*$/u;
/** A line set off as a heading is: in brackets or between marks, numbered, or ending in a colon. */
const HEADING_SHAPE = /^\s*(?:[[(~*=#_<-]|\d+[.)]\s)|[\])~*=#_>:-]\s*$/u;
/** Whether a line holds a word of stopping or changing: one that may say a medicine isn't taken as its row says. */
const saysChange = (line: string) =>
  WARY.test(line) || STATE_WORD.test(line) || CHANGED.test(line) || STRUCK.test(line) || CROSS.test(line);
const A_DATE = "\\d{1,4}[./-]\\d{1,2}(?:[./-]\\d{1,4})?";
const DATE_RANGE = new RegExp(`${A_DATE}\\s*(?:[-–—]|to|through|thru|until|a|al|hasta)\\s*${A_DATE}`, "i");
/** A line struck through, as text keeps it: "~~Warfarin 5 mg~~", "(crossed out)", a stroke's end read as "1 daily~". */
const STRUCK =
  /~~|~[ \t]*(?=\n|$)|(?<![\p{L}\d])(?:crossed (?:out|off)|struck(?: out| through)?|strikethrough|tachad[oa]s?)(?![\p{L}\d])/iu;
/** A mark that is no letter, number or punctuation and no sign of a brand or a degree: it may say anything. */
const ODD_MARK = /[^\P{So}®™©°]/gu;
/**
 * What a clause of directions holds when it says how a medicine is taken: an amount, a time, food, a way, a
 * need. One after a comma or a dash that holds none ("…, ran out and not renewing", "…, came off in June") may
 * say anything, a state in words no list will ever close.
 */
const HOW_WORD =
  /\d|(?<![\p{L}])(?:tab\p{L}*|cap\p{L}*|pill\p{L}*|puff\p{L}*|drop\p{L}*|spray\p{L}*|patch\p{L}*|units?|dose\p{L}*|one|two|three|half|once|twice|daily|day|days|night\p{L}*|bed\p{L}*|morning\p{L}*|evening\p{L}*|noon|afternoon|hours?|hrs?|weekly|weeks?|monthly|months?|am|pm|qd|bid|tid|qid|qhs|qam|qpm|prn|po|needed|every|each|with|without|before|after|at|by mouth|orally|food|meals?|breakfast|lunch|dinner|supper|water|milk|stomach|eye\p{L}*|ear\p{L}*|skin|nostril\p{L}*|apply|inject\p{L}*|inhal\p{L}*|swallow\p{L}*|whole|crush\p{L}*|chew\p{L}*|split\p{L}*|dissolv\p{L}*|shake|rins\p{L}*|mix\p{L}*|drink\p{L}*|upright|sparingly|avoid\p{L}*|alcohol|grapefruit|empty|tragar|enter[oa]s?|mastic\p{L}*|tritur\p{L}*|take|use|for|if|when|until gone|d[ií]as?|horas?|semanas?|semanal\p{L}*|mes|meses|mediod[ií]a|dormir|acostarse|ayunas|levantarse|despertar|gotas?|comprimid\p{L}*|c[aá]psula\p{L}*|pastilla\p{L}*|sobres?|diari\p{L}*|noche\p{L}*|ma[ñn]ana\p{L}*|tarde\p{L}*|veces|vez|cada|con|sin|antes|despu[eé]s|comida\p{L}*|desayuno|cena|almuerzo|agua|boca|necesari\p{L}*|para|si|tomar?|usar?)(?![\p{L}])/iu;
/** "As needed", by any of its names: a medicine under it, or beside it, is taken only then. */
const IF_NEEDED =
  /(?<![\p{L}])(?:prn|p\.r\.n\.?|(?:as|if|when) needed|as required|si es necesario|cuando sea necesario|seg[uú]n (?:sea )?necesari[oa])(?![\p{L}])/giu;
const WHEN_ALONE = new Set(
  "prn weekly monthly daily nightly semanal mensual diario scheduled routine regular".split(" "),
);
/** Words of such a heading that say nothing a row lacks: "Scheduled medications" beside "PRN medications". */
const WHEN_PLAIN = new Set("scheduled routine regular daily diario".split(" "));
/** A medicine's own words for when it is needed ("as needed", "if dizzy"): under "PRN medications" it says so itself. */
const SAYS_WHEN = /(?<![\p{L}])(?:prn|needed|required|if|when|si|cuando|necesari[oa])(?![\p{L}])/iu;
/** A word for medicines in a heading: with one, the line is no end of the directions over it. */
const WHEN_NOUN = new Set(
  "medication medications medicine medicines meds med pills tablets drugs medicamentos medicinas pastillas".split(
    " ",
  ),
);
const WHEN_FILLER = new Set(
  "medication medications medicine medicines meds med pills tablets drugs medicamentos medicinas pastillas only solo to take taken".split(
    " ",
  ),
);
/**
 * A line that says only when, as a part's heading does ("As needed", "PRN medications:", "Weekly", "Sundays
 * only"): how every medicine under it is taken, which no row reads.
 */
const onlyWhen = (line: string) => {
  const said = words(line.replace(IF_NEEDED, " prn ")).filter((word) => !WHEN_FILLER.has(word));
  return (
    said.length > 0 && said.every((word) => WHEN_ALONE.has(word) || WEEKDAYS.has(word.replace(/s$/, "")))
  );
};
/** As `HOW_WORD`, but for the words that may as well open what it is taken for: "for", "para". */
const HOW_STRICT = new RegExp(HOW_WORD.source.replace("|for|", "|").replace("|para|", "|"), "giu");
const holdsHow = (text: string) => text.search(HOW_STRICT) >= 0;
/** A day of the week as a line writes it: whole, more than one, or short. */
const WEEKDAY = [
  ...WEEKDAY_WORDS.map(
    (day) => `${day.replace("miercoles", "mi[eé]rcoles").replace("sabado", "s[aá]bado")}s?`,
  ),
  ...WEEKDAYS_SHORT,
  "weekdays?|weekends?",
].join("|");
const A_WEEKDAY = new RegExp(`(?<![\\p{L}])(?:${WEEKDAY})(?![\\p{L}])`, "iu");
const ONLY_WEEKDAYS = new RegExp(
  `^(?:[^\\p{L}\\d]|(?:${WEEKDAY}|and|to|through|thru|on|y|a|al|los)(?![\\p{L}]))+$`,
  "iu",
);
/** Days of the week and nothing else ("Monday-Friday", "Mon, Wed and Fri"): when it is taken, never what for. */
const isWeekdays = (text: string) => A_WEEKDAY.test(text) && ONLY_WEEKDAYS.test(text);
/** Words of a sentence, which no medicine's name holds: who, what, whose, and what somebody did. */
const SENTENCE =
  /(?<![\p{L}])(?:the|about|what|who|which|is|are|am|be|been|her|his|him|my|our|we|you|your|me|us|them|their|call|ask|tell|see|said|says|told|went|got|has|have|had|will|can|should|did|does|do|la|los|las|qu[eé]|qui[eé]n|es|est[aá]|su|mi|nos|llam\p{L}*|dij\p{L}*)(?![\p{L}])/iu;
/** Small words that make a few words into a sentence about something: where, when, whose, in place of what. */
const JOINS =
  /(?<![\p{L}])(?:in|of|on|at|to|from|until|before|after|by|as|if|when|en|de|del|hasta|antes|despu[eé]s|por|si|cuando)(?![\p{L}])/iu;
/** Common reasons that hold a joining word, whole: known as they stand, by no pattern. */
const REASON_PHRASES = new Set(
  [
    "shortness of breath",
    "loss of appetite",
    "lack of appetite",
    "burning on urination",
    "pain on urination",
    "ringing in the ears",
    "falta de aire",
    "falta de apetito",
    "perdida de apetito",
    "ardor al orinar",
    "dolor de cabeza",
    "dolor de espalda",
    "dolor de estomago",
  ].map((phrase) => foldSearchText(phrase)),
);
/**
 * What a medicine is for, plain by its shape: one to four words ("high blood pressure", "la presión"), with no
 * number or day, no word of state, none that tells a story and none of how it is taken. Anything else may say
 * more than a reason, and is for the person's look.
 */
const isPlainReason = (value: string) => {
  const said = words(value);
  if (REASON_PHRASES.has(foldSearchText(said.join(" ")).replace(/^(?:the|el|la) /, ""))) return true;
  return (
    said.length >= 1 &&
    said.length <= 4 &&
    !/\d/.test(value) &&
    !TELLS.test(value) &&
    !WARY.test(value) &&
    !STATE_WORD.test(value) &&
    !JOINS.test(value) &&
    !holdsHow(value) &&
    !A_WEEKDAY.test(value)
  );
};
/** Whether a word of how a medicine is taken stands in it: a number alone ("DM2", "type 2") is none. */
const saysHow = (text: string) => holdsHow(text.replace(/\d/g, " "));
const NUMBER_WORD =
  /^(?:one|two|three|four|five|six|seven|eight|nine|ten|twelve|half|un[oa]?|dos|tres|cuatro|cinco|seis|ocho|media|medio)$/iu;
/** A how-word that wants words after it ("with", "before", "every"): what follows one is its own. */
const WANTS_MORE =
  /^(?:with|without|before|after|at|every|each|if|when|take|use|apply|by mouth|prn|needed|con|sin|antes|despu[eé]s|cada|si|necesari\p{L}*|tomar?|usar?)$/iu;
/** Where a piece of a line is set off from what stands before it: a dash, a comma, brackets, a label after a stop. */
const SET_OFF = /(\s+[-–—]+\s+|\s*[,;]\s+|\s*\(|\)\s*|\.\s+(?=\p{L}[\p{L} ]{1,24}:))/u;
/** How often or when, and not a word more: "once daily", "at bedtime", "every 8 hours as needed", "dos veces al día". */
const OFTEN_ALONE = (() => {
  const day = "(?:(?:a|per|each|every)\\s+day|daily)";
  const every = "(?:in\\s+the|each|every)\\s+";
  const morning = `(?:${every}morning|q\\s?am)`;
  const evening = `(?:${every}evening|q\\s?pm)`;
  const night = `(?:nightly|${every}night|at\\s+(?:bedtime|night)|${every}bedtime|qhs)`;
  const noon = `(?:at\\s+noon|${every}(?:afternoon|noon))`;
  // Once a day says no time, so a time of day or one meal may follow; twice a day may not end "at bedtime".
  const once = `(?:once\\s+${day}|1\\s?x\\s*(?:/\\s*)?(?:a\\s+)?da(?:y|ily)|daily|every\\s+day|qd)`;
  // Weekly may be "in the morning", never "every morning".
  const seldom = `(?:once\\s+(?:a|per)\\s+week|once\\s+weekly|weekly|every\\s+(?:other\\s+day|week))(?:,?\\s+(?:in\\s+the\\s+(?:morning|evening)|at\\s+(?:bedtime|night|noon)))?`;
  const more = `(?:(?:twice|(?:two|three|four|[2-4])\\s+times)\\s+${day}|[2-4]\\s?x\\s*(?:/\\s*)?(?:a\\s+)?da(?:y|ily)|every\\s+\\d{1,2}(?:\\s?(?:-|to)\\s?\\d{1,2})?\\s+(?:hours|hrs)|q\\s?\\d{1,2}\\s?h(?:rs?|ours?)?|bid|tid|qid)`;
  const at = (meals: string) => `(?:with|before|after)\\s+(?:(?:each|every|the)\\s+)?(?:${meals})`;
  // "With food" goes with any time, "with meals" with none of its own, "with each meal" with more than once a day.
  const food = "(?:,?\\s+(?:with|after)\\s+food)?";
  const aMeal = "(?:with|before|after)\\s+(?:a\\s+)?(?:food|meals?)";
  const time = (said: string, meals: string) => `${said}(?:,?\\s+${at(meals)})?`;
  const times = `(?:${time(morning, "breakfast")}|${time(evening, "dinner|supper")}|${time(noon, "lunch")}|${time(night, "bed")})`;
  const often =
    `(?:${once}(?:,?\\s+(?:${times}|${at("breakfast|lunch|dinner|supper|bed")}|${aMeal}))?|${seldom}|${more}(?:,?\\s+${at("food|meals?")})?|${times}|nightly,?\\s+at\\s+bedtime|every\\s+night,?\\s+at\\s+bedtime|` +
    `(?:(?:twice\\s+${day}|bid),?\\s+)?${morning}\\s+and\\s+(?:${evening}|${night}|evening|night|bedtime))`;
  const una = "(?:una\\s+vez\\s+(?:al|por)\\s+d[ií]a|diari(?:o|a|amente)|cada\\s+d[ií]a)";
  const noche = "(?:cada\\s+noche|(?:por|en)\\s+la\\s+noche|al\\s+acostarse|antes\\s+de\\s+dormir)";
  const manana = "(?:cada\\s+ma[ñn]ana|(?:por|en)\\s+la\\s+ma[ñn]ana)";
  const comidas = "(?:,?\\s+con\\s+(?:las\\s+)?(?:comidas?|alimentos))?";
  const cuando = `(?:${una}(?:,?\\s+(?:${noche}|${manana})|${comidas})|${noche}|${manana}|(?:(?:dos|tres|cuatro|[2-4])\\s+veces\\s+(?:al|por)\\s+d[ií]a|cada\\s+\\d{1,2}\\s+horas)${comidas})`;
  return new RegExp(
    `^(?:${often}${food}(?:,?\\s+(?:as\\s+needed|prn))?|` +
      `${cuando}(?:,?\\s+con\\s+alimentos)?(?:,?\\s+si\\s+es\\s+necesario)?)\\W*$`,
    "iu",
  );
})();
const oddClause = (directions: string) =>
  directions
    .split(/[,;–—]|\s-\s|\.\s/)
    .slice(1)
    .some((clause) => /\p{L}{3}/u.test(clause) && !HOW_WORD.test(clause) && !ONLY_WEEKDAYS.test(clause));
/** A cross printed beside a medicine: it may strike it out, or any other. */
const CROSS = /[✗✘✕✖❌☒]/u;
/** "Do not take these medications": a short line that orders it, where a longer one is a caution in the directions. */
const DO_NOT = /(?<![\p{L}\d])(?:do(?:n['’]?t| not) (?:take|use|give)|no tom(?:e|ar))(?![\p{L}\d])/iu;
/** Whether a printed line speaks of state: by a word, a strike, a cross, two days as a range, or a short order. */
const saysState = (text: string) =>
  STATE_WORD.test(text) ||
  STRUCK.test(text) ||
  CROSS.test(text) ||
  DATE_RANGE.test(text) ||
  (DO_NOT.test(text) && words(text).length <= 6);
/** A word that says a list is in doubt, in any capitals: never a name's. */
const OVER_DOUBT =
  /(?<![\p{L}])(?:wrong|incorrect\p{L}*|unverified|unconfirmed|draft|void\p{L}*|expired|outdated|old|copy|copia|equivocad[oa]s?|err[oó]ne[oa]s?|borrador|vencid[oa]s?|caducad[oa]s?|antigu[oa]s?|viej[oa]s?|anulad[oa]s?|sin verificar)(?![\p{L}])/iu;
/** Said of a page that is someone else's, or not to be used: "Wrong patient", "Not the right list", "Otro paciente". */
const NOT_THEIRS =
  /(?<![\p{L}])(?:(?:wrong|incorrect|not (?:the |my |her |his )?(?:right|correct)) (?:patient|person|chart|record|list|name)|(?<!(?:share|shared|sharing) with )(?:(?:an)?other|different) (?:patient|person)|(?<!(?:from|see) the )(?:(?:an)?other|different) (?:chart|record|list|name(?!\s*:))|not (?:my|her|his|our|this patient['’]?s) (?:list|chart|record|meds|medicines|medications)|(?:not|\p{L}+n['’]t) (?:mine|hers|ours|theirs|(?:for )?me)|^\W*(?:his|hers|theirs)\W*$|no (?:es|son) (?:(?:l[ao]s? )?m[ií][oa]s?|(?:l[ao]s? )?suy[oa]s?|nuestr[oa]s?|(?:mis?|sus?) (?:listas?|medic\p{L}+|recetas?|pastillas?))|someone else['’]?s|(?:paciente|persona|expediente|lista|nombre) (?:equivocad[oa]|incorrect[oa])|otr[oa] (?:paciente|persona)|de otra persona)(?![\p{L}])/iu;
/** Words no name is made of: a phrase in capitals is still a phrase ("Used Up", "CAUSED A RASH"). */
const OVER_SMALL = new Set(
  "a an the of to up out off on in at by with without from as is are was were be been not no all any some this that these those it its he she we they got did do does done had has have".split(
    " ",
  ),
);
/** What a line may hold beside a day, a phone or a number, and say nothing: the label of each. */
const OVER_LABELS = new Set(
  "printed print date dob birth born phone tel telephone fax mrn rx id no number acct account page of on fecha telefono impreso".split(
    " ",
  ),
);
/**
 * The name a line labels as the person the page is about ("Patient: Sam Sample", "Patient Name: SAMPLE, SAM",
 * "Paciente: …"), or null: the label, a colon, then two or three words in capitals that are no title's, no medicine's and
 * no word of doubt. "Patient Phone:" and "Patient Instructions" name nobody.
 */
const personOver = (line: string): string | null => {
  const [, after] =
    /^\W*(?:patient(?:\s+name)?|nombre\s+del\s+paciente|paciente)\s*:\s*(.*)$/iu.exec(line) ?? [];
  if (after === undefined) return null;
  // What stands after the name is another label's: a day of birth, a record's number.
  const [named] = after.split(PERSON_END);
  const parts = [...(named ?? "").matchAll(/[\p{L}\p{N}][\p{L}\p{N}.'’-]*/gu)].map(([part]) =>
    part.replace(/[.-]+$/u, ""),
  );
  if (parts.length < 2 || parts.length > 3) return null;
  const name = (part: string) => {
    const word = foldSearchText(part);
    return (
      /^\p{Lu}\p{L}*$/u.test(part) &&
      !MEDICINES.test(part) &&
      !HEADING_PLAIN.has(word) &&
      !OVER_SMALL.has(word) &&
      !OVER_LABELS.has(word) &&
      !OVER_DOUBT.test(part)
    );
  };
  return parts.every(name) ? words(parts.join(" ")).sort().join(" ") : null;
};
/** Whether a Stopped or End column, or such a label, holds an answer: anything but nothing or a no. */
/** A name as written with no letter doubled, no "th", "ph", "ch" or "y", and no ending vowel: alike in two languages. */
const plainSpelling = (word: string) =>
  foldSearchText(word)
    .replace(/th/g, "t")
    .replace(/ph/g, "f")
    .replace(/ch/g, "c")
    .replace(/y/g, "i")
    .replace(/(\p{L})\1/gu, "$1")
    .replace(/[aeo]$/, "");
const YES_NO = /^(?:yes|y|s[ií]|no|n)$/i;
const isAnswer = (text: string) =>
  /[\p{L}\d]/u.test(text) &&
  !/^\W*(?:no|n|none|n\/a|na|active|current|(?:still )?taking|not stopped|ongoing)\W*$/i.test(text);
/**
 * The few tokens a list prints beside a medicine that are harmless left over: a form's word, the labels a
 * form or a card puts before a value, a plain yes to whether it is taken. So is a brand after "known as". Kept short on purpose: anything not here that went into no value
 * leaves its row unsure. Unknown means unsure, never the other way round.
 */
const HARMLESS = new Set(
  (
    "tablet tablets tab tabs capsule capsules cap caps rx medication medicine drug name strength dose dosage " +
    "directions instructions sig status medicamento nombre dosis active current yes activo md do np pa rn dr " +
    "susp soln baby cl"
  ).split(" "),
);
/** A token is a word, a number, or a mark that isn't punctuation ("✗", "+"): each may say something. */
const tokens = (text: string) => foldSearchText(text).match(/\p{L}+|\p{N}+|\p{S}/gu) ?? [];
/** "known as Zestril": the words that say a brand follows, and the one word that is the brand. No more. */
const BRAND_SAID =
  /\b(?:commonly known as|also known as|also called|known as|a\.?k\.?a\.?|brand names?|conocid[oa] como|nombre comercial|marca)\b\s*:?\s*[\p{L}\p{N}'’]+/giu;
/**
 * The tokens of a row's printed lines that went into none of its values and aren't harmless. Counted, never
 * only looked up: "take 5 daily" in a notes column isn't excused by a strength of 5 mg.
 */
const leftOver = (
  source: string,
  values: Readonly<Record<string, string | undefined>>,
  excused: readonly string[] = [],
) => {
  const took = new Map<string, number>();
  for (const token of excused.flatMap(tokens)) took.set(token, (took.get(token) ?? 0) + 1);
  for (const [key, value] of Object.entries(values))
    if (key !== "strength")
      for (const token of tokens(value ?? "")) took.set(token, (took.get(token) ?? 0) + 1);
  // The strength said again in whole ("10 mg" in the name's cell and in its own) is the strength still.
  const strength = tokens(values.strength ?? "");
  const again = strength.length
    ? new RegExp(
        `(?<![\\p{L}\\p{N}])${strength
          .map(
            (one, at) =>
              (at && /^\p{N}/u.test(one) && /^\p{N}/u.test(strength[at - 1]!) ? "\\W+" : at ? "\\W*" : "") +
              // "100 unidades/mL" is the "100 units/mL" the strength has.
              (one === "units" ? "(?:units?|unidad(?:es)?)" : one.replace(/[^\p{L}\p{N}\s]/gu, "\\$&")),
          )
          .join("")}(?![\\p{L}\\p{N}])`,
        "giu",
      )
    : null;
  return source
    .split("\n")
    .flatMap((line) => {
      const said = line
        .replace(LEAD, "")
        .replace(BRAND_SAID, " ")
        // "TAB QTY 60 TAKE 1 TABLET": how many were sent, wherever a pharmacy's line has it.
        .replace(/(?<![\p{L}])(?:qty|quantity)\s*[:#.]?\s*\d+(?![\p{L}\d/.,])/giu, " ")
        // A microgram however it is printed is the "mcg" the strength has.
        .replace(/(\d\s*)(?:[\u00b5\u03bcu]g)(?![\p{L}\p{N}])/giu, "$1mcg")
        // And "UI" is the "IU" it has, as Spanish writes it.
        .replace(/(\d\s*)ui(?![\p{L}\p{N}])/giu, "$1iu");
      return tokens(again ? foldSearchText(said).replace(again, " ") : said);
    })
    .filter((token) => {
      if (HARMLESS.has(token) || DEVICES.has(token) || formOf(token)) return false;
      const left = took.get(token) ?? 0;
      took.set(token, left - 1);
      return left <= 0;
    });
};
/** The words a slot for a number or a day may hold beside it: "Qty 30", "30 day supply", "Refills: 2 left". */
const SLOT_WORDS = new Set(
  (
    "rx qty quantity refill refills left remaining day days supply copay co pay dispensed filled last fill start " +
    "started date on no number of written ordered suministro surtidos surtido cantidad inicio"
  ).split(" "),
);
const ROUTES = new Set(
  (
    "po oral orally by mouth subcutaneous subcutaneo subq sq sc intramuscular im intravenous iv topical top " +
    "inhaled inhalation inh nasal ophthalmic otic rectal pr vaginal sublingual sl eye ear skin via boca"
  ).split(" "),
);
/**
 * Of a line or cell the list sets apart (who prescribed it, how many, when it was filled): the part that is
 * the slot's own, and what follows it. The slot ends at a mark that sets words off (" - ", ", ", ";", "("), at
 * another label ("End:"), and, where it holds a number, at the first word a count or a day doesn't need.
 * What follows is no part of the slot: it is read for a state, and left over.
 */
const apartOf = (text: string): { apart: string; tail: string } => {
  // A label is words: "QTY 90   PRESCRIBER:" is a slot and then another's label.
  const label = /^[^:\d]*:/.exec(text)?.[0].length ?? 0;
  let end = text.length;
  const cut = /\s[-–—]+\s|[,;(]|\s(?=\p{L}[\p{L} ]{1,20}:)/u.exec(text.slice(label));
  if (cut) end = label + cut.index;
  if (/\d/.test(text.slice(0, end))) {
    for (const word of text.slice(0, end).matchAll(/\p{L}+/gu))
      if (word.index >= label && !SLOT_WORDS.has(foldSearchText(word[0]))) {
        end = Math.min(end, word.index);
        break;
      }
  } else {
    // With no number it holds a route's own words ("PO", "by mouth"), or a name of four words at most.
    const held = [...text.slice(label, end).matchAll(/\p{L}+/gu)];
    const route = held.length > 0 && ROUTES.has(foldSearchText(held[0]![0]));
    // A name's words are written large ("Dr. Mira Lark"); the first that isn't ends it.
    const over = route
      ? held.find((word) => !ROUTES.has(foldSearchText(word[0])))
      : (held.find((word) => !/^\p{Lu}/u.test(word[0])) ?? held[4]);
    if (over) end = Math.min(end, label + over.index);
  }
  // "Lark, M": a name's initial after its comma is the name's.
  const initial = /^,\s*\p{Lu}\.?\s*$/u.exec(text.slice(end));
  if (initial) end = text.length;
  return { apart: text.slice(0, end), tail: text.slice(end).replace(/^[\s,;(–—-]+/, "") };
};

/** A word that names no direction: a medicine's, a person's, a garbled one. */
const isStrange = (word: string | undefined) =>
  word !== undefined && /^\p{L}{3,}$/u.test(word) && !DIRECTIONS_WORDS.has(word);
/** A strange word, or one with a letter misread as a digit ("zqx9rn"): never a number, a strength or a code. */
const isGarbled = (word: string) =>
  isStrange(word) ||
  (/^[\p{L}\d]{4,}$/u.test(word) && (word.match(/\d/g) ?? []).length === 1 && /\p{L}{2}/u.test(word));
/** How much is taken, at the start of directions that have no verb: "1 tablet twice a day", "half a tab". */
const COUNT = /^(?:\d+(?:[.,/]\d+)?|½|one|two|three|half|una?|dos|media)(?![\p{L}\d])/iu;
/** How a prescriber shortens directions: "1 po qhs prn", "q6h". */
const SIG = /^(?:po|bid|tid|qid|qd|qod|qhs|qam|qpm|hs|ac|pc|prn|sl|q\d+h|q\d+hr|x\d+)$/;
/** The words directions with no verb open with, after a count: when, how often, with what. */
const STARTERS = new Set(
  (
    "once twice daily nightly weekly monthly every each at with without before after when while if as in on " +
    "for by up until morning mornings evening evenings night nights bedtime noon cada con antes despues al por"
  ).split(" "),
);
/** Whether words with no verb open as directions do. */
const opensVerbless = (text: string): boolean => {
  const [first, second] = words(text);
  if (first && second && ROUTE_SAID.has(first)) return opensVerbless(text.trim().replace(/^\S+\s+/, ""));
  return COUNT.test(text.trim()) || (!!first && (STARTERS.has(first) || SIG.test(first)));
};
/** Plain words of how a list says a medicine is taken that a label's directions seldom hold. */
const LIST_PLAIN = new Set(
  (
    "sublingual sublingually topical chest capful capfuls application applications nebulizer dizzy nauseated " +
    "nauseous anxious constipated itchy wheezy stool stools loose bottle gummy gummies chew chews bed start w " +
    // Spanish that was read as plain before words were weighed here.
    "ayunas hay"
  ).split(" "),
);
const isPlain = (text: string) =>
  words(text).every(
    (word) =>
      DIRECTIONS_WORDS.has(word) ||
      LIST_PLAIN.has(word) ||
      // "2x a day"
      /^\d+x?$/.test(word) ||
      SIG.test(word) ||
      ROUTE_SAID.has(word),
  );
/**
 * Plain directions without the few words at their end that say what for ("… as needed for chest pain"): a
 * reason is no word of another row, where it says nothing of state.
 */
const withoutWhatFor = (text: string) => {
  const safe = (reason: string) => !saysChange(reason) && !TELLS.test(reason);
  // "for mood, one at bedtime": the reason first, then how.
  const led = /^\s*for((?:\s+\p{L}{3,}){1,3})\s*,\s*(\S.*)$/iu.exec(text);
  if (led && safe(led[1]!)) return led[2]!;
  const what = /^(.*\p{L}.*?)\s+for(?:\s+(?:the|her|his|my))?((?:\s+\p{L}{3,}){1,3})\s*$/iu.exec(text);
  return what && safe(what[2]!) ? what[1]! : text;
};
/** A mark between a line's fields, with a space each side: never a strength's "250 mg / 5 mL". */
const SLASH = /\s+\/\s+(?!\d*\s*m?l\b)/i;
/** Where the medicine goes, said before its form: "eye drops", "nasal spray". No part of its name. */
/** How it goes in, said after the strength: no part of the name, and no start of how it is taken. */
const ROUTE = new Set(
  "subcutaneous subcutaneo subq sc intramuscular im intravenous iv injection inyeccion pen vial syringe".split(
    " ",
  ),
);
/** The way in alone, which directions may open with: "SubQ every 2 weeks", "IV twice daily". */
const ROUTE_SAID = new Set("subcutaneous subcutaneo subq sq sc intramuscular im intravenous iv".split(" "));
const AFTER_SITE = /\b(?:eye|ear|nasal|oral|topical|ophthalmic|otic|rectal|vaginal|sublingual)\s*$/i;
const SITE = /\b(?:eye|ear|nasal|oral|topical|ophthalmic|otic|rectal|vaginal|sublingual)\s+(?=\p{L})/giu;
/** A strength by the hour, the day or the gram, which a label never prints: "12 mcg/hr", "100,000 units/g". */
const STRENGTH_PER =
  /(?:\d[\d.,]*\s*-\s*)?\d[\d.,]*\s*(?:mg|mcg|g|units?|iu|meq)\s*\/\s*(?:\d+\s*)?(?:hr|hrs|hour|hours|h|day|g|gram|actuation|spray|dose)\b/i;
/**
 * Where a line's strength stands, the hour, day or puff it is given by with it: "4.6 mg/24 hr - 1 patch daily"
 * and "25 mcg/hr - 1 patch every 3 days" say how they are taken after the whole of it.
 */
const strengthIn = (text: string): ReturnType<typeof strengthAlone> => {
  const found = strengthAlone(text);
  const per = STRENGTH_PER.exec(text);
  if (!per) return found;
  const end = per.index + per[0].length;
  return found === null || found === "open" || (per.index <= found.at && end >= found.end)
    ? { text: per[0], at: per.index, end }
    : found;
};
/** A nought read as the letter in a strength: "2O mg". */
const NOUGHT = /(?<=\d[Oo]*)[Oo](?=[Oo\d]*\s*(?:mg|mcg|ml|g|meq|rng)\b)/gi;
/** "5 rng": the unit's m read as two letters. */
const RNG = /(?<=\d\s?)rng\b/gi;
/** A one read as the letter, before a strength's other digits: "l0 MG", "I5 mg". */
const ONE = /(?<![\p{L}\d])[lI](?=[\dOo]{1,3}\s*(?:mg|mcg|ml|g|meq)\b)/giu;
/** The word a form puts before the medicine's name. */
const NAME_LABEL =
  /^\W*(?:(?:(?:medication|medicine|drug|generic|med) name|name|medication|medicine|drug|rx|prescription|product|item|medicamento|receta|nombre(?: del medicamento)?)\s*:|(?:script|rx|prescription|item|med|medication|medicine)\s*#?\s*\d{1,2}\s*:|what\s*\?|rx\s*#\s*\d+\s+|rx\s+\d{5,}\s+(?=[a-z])|(?:product|item|medication|medicine)\s+[–—-]\s|(?:drug|med name|medication|medicine|item|product)\s{2,}(?=\S))\s*/i;
/** The word a form puts before the strength, which is no medicine's name. */
const STRENGTH_LABEL = /^\W*(?:strength|concentraci[oó]n|potencia)\s*:\s*/i;
/** Every word a form may put before a value on a line that holds several: "Medicine: X Dose: 10 mg When: …". */
const FIELD_LABELS =
  /(?:^|\s)(?:(?:medication|medicine|drug|generic) name|name|medication|medicine|drug|rx|prescription|medicamento|receta|nombre|strength|dose|dosage|dosis|directions?|instructions?|sig|how to take|frequency|how often|when|schedule|status|estado|reason|purpose|for|notes?|route|prescriber|prescribed by|doctor|pharmacy|refills?|qty|quantity|started|start date|frecuencia|horario|indicaciones|motivo)\s*:\s*(?=\S)/gi;
/**
 * When it is taken, said before the medicine on its line: "Breakfast: memantine 10 mg", "Con el desayuno: …".
 * It is how that medicine is taken, and no part of its name.
 */
const TIME_LEAD = new RegExp(
  "^\\W*((?:(?:at|with|before|after|every|each|con el|con la|antes del?|despu[eé]s del?|en la|por la|al|a la)\\s+)?" +
    "(?:breakfast|lunch|dinner|supper|morning|noon|midday|afternoon|evening|night|bedtime|am|pm|desayuno|almuerzo|" +
    "comida|cena|ma[ñn]ana|mediod[ií]a|tarde|noche|\\d{1,2}(?::\\d{2})?\\s*(?:am|pm))|" +
    // "Mondays:", "Tuesdays through Sundays:", "Every other Friday:", "Daily:".
    `(?:(?:every other|every|each|cada)\\s+)?(?:${WEEKDAY})(?:\\s*(?:through|thru|to|and|a|y|-)\\s*(?:${WEEKDAY}))?|` +
    "daily|nightly|weekly|diario)\\s*[:–—-]\\s+(?=\\p{L}{3})",
  "iu",
);

const isSalt = (word: string) => isSaltOrSpelledRelease(word) || isSpanishSalt(word);
const isNamePart = (word: string) => isRelease(word) || isSalt(word) || !!formOf(word);

// ---------------------------------------------------------------------------
// One medicine's block
// ---------------------------------------------------------------------------

type Block = {
  reading: Reading<ListedField>;
  status: "stopped" | "active" | null;
  /** Said on a line of its own with no word before it: maybe of every medicine under it. */
  statusAlone: boolean;
  /** A status column's cell said a state the rules know; `statusUnread`: it said something they don't. */
  statusRead: boolean;
  statusUnread: boolean;
  /** Nothing else said so. */
  aloneOnly: boolean;
  /** What the list itself set apart as no part of how the medicine is taken. */
  ignored: readonly string[];
  /** A reason's own lines under the medicine, as printed: shown, and asked about. */
  reasonLines: readonly string[];
  /** The words that label what went into a value ("Indication:", "for"): no words left over. */
  excused: readonly string[];
  /** How many of its rows stand over that word. */
  aloneAfter: number;
  /** A doubt about the row as a whole: whose a line is, or words nothing took. */
  unsure: boolean;
  /** The values a doubt is all about, each as read. */
  unsureOf: readonly ListedField[];
  /** Words of its lines went into no value, or into one no rule could know them for: they may say anything. */
  stray: boolean;
  /** Words left over are all that leaves it unsure. */
  strayOnly: boolean;
  /** Words went into the reason that the page doesn't say are one. */
  loose: boolean;
  /** Those words, as printed. */
  looseText: readonly string[];
};

/** The values a label's rules read of a block. */
const LISTED = [
  "name",
  "nameRead",
  "strength",
  "form",
  "directions",
] as const satisfies readonly ListedField[];

/** "5-325 mg", "20/12.5 mg": two medicines' strengths, not one's in a volume ("250 mg/5 mL"). */
const isOfTwo = (strength: string) =>
  /\d[^\d/-]*[-/]\s*\d/.test(strength) && !/\/\s*\d*\s*m?l\b/i.test(strength);

type PageDoubt = NonNullable<ScanRow["why"]>;

/** A reading with these of its values named as the ones in doubt. */
const named = (reading: Reading<ListedField>, keys: Iterable<ListedField>): Reading<ListedField> => ({
  ...reading,
  unsure: [...new Set([...reading.unsure, ...keys])],
});

/** A list's page as read: its rows, and the printed lines that tell of a medicine and that no row took. */
export type ListedPage = {
  rows: ScanRow<ListedField>[];
  unread: string[];
  /** The lines under the allergies' heading that name a medicine or a kind of one. */
  allergens: Allergen[];
};
/** `holds`: a row of the page is of it, and waits with the line shown. */
type Allergen = { page: number; said: string; holds?: true };

/** The lists a page's rules read by. `genericOf`: the medicine a listed name is one of, a brand's generic. */
export type ListLists = LabelLists & {
  genericOf: (name: string) => string | null;
  /**
   * A try, not the app's way yet: one question a page (`ScanRow.why` `ask`) in place of the aside and the heading
   * question.
   */
  ask?: true;
};

/**
 * The words before a strength where they are shaped as a name no list has ("Zentrafol XQ"): a few, the first
 * written large, none of a sentence, of a state or of how a medicine is taken.
 */
const nameShaped = (text: string) => {
  let name = text.replace(/^[^\p{L}]+|[^\p{L}\p{N}]+$/gu, "");
  // Its form and its way in, at the end, are no part of the name ("Zentrafol XQ, oral cap 20 mg"). All before
  // them stays as printed: "Zentrafol 70/30" is no "Zentrafol", and "Zentra-Gel" no "Zentra".
  for (;;) {
    const last = /(?<![^\p{L}\p{N}])(?!\p{Pd}\p{L})[^\p{L}\p{N}]+(\p{L}+)$/u.exec(name);
    if (!last || !(formOf(last[1]!) || ROUTE_WORDS.has(foldSearchText(last[1]!)))) break;
    name = name.slice(0, last.index);
  }
  const said = words(name);
  return /^\p{Lu}/u.test(name) &&
    /\p{L}{4}/u.test(name) &&
    said.length <= 4 &&
    ![SENTENCE, POINTS, TELLS].some((kind) => kind.test(name)) &&
    !saysChange(name) &&
    !holdsHow(name) &&
    !said.some((word) => CALENDAR.has(word) || TITLES.has(word) || ROUTE_WORDS.has(word))
    ? name
    : null;
};
/** How a medicine looks, which a line may tell it by with no word for what it is: "small white 25 mg". */
const LOOKS =
  /(?<![\p{L}])(?:white|yellow|orange|pink|red|blue|green|purple|brown|gr[ae]y|beige|round|oval|oblong|little|small|big|blanc[oa]s?|amarill[oa]s?|naranjas?|anaranjad[oa]s?|rosad[oa]s?|roj[oa]s?|azul(?:es)?|verdes?|morad[oa]s?|caf[eé]s?|gris(?:es)?|redond[oa]s?|ovalad[oa]s?|peque[ñn][oa]s?|chiquit[oa]s?|grandes?)(?![\p{L}])(?!\s+(?:sips?|amounts?|sorbos?|cantidad(?:es)?)(?![\p{L}]))/iu;
/** The words for the thing itself, which there say nothing of how much is taken. */
const THING =
  /(?<![\p{L}])(?:one|pill|tablet|tab|capsule|cap|pastilla|tableta|p[ií]ldora|c[aá]psula|comprimido)s?(?![\p{L}])/giu;
/** Words between a count and what is counted: "one or two tablets of", "una o dos tabletas de". */
const COUNT_JOINS = new Set("and or to of y o a de".split(" "));
/**
 * Whether a line opens by counting what is taken: "dos tabletas de 20 mg", "and one tablet 20 mg". Where it also
 * says how the thing looks, only with how it is taken after it ("one small 25 mg tablet at bedtime"): "one blue
 * pill 25 mg" may be another medicine.
 */
const countsPills = (head: string, rest: string) => {
  const said = words(head);
  const from = said.findIndex((word) => word !== "and" && word !== "y");
  return (
    from >= 0 &&
    NUMBER_WORD.test(said[from]!) &&
    said
      .slice(from)
      .every(
        (word) =>
          NUMBER_WORD.test(word) || COUNT_JOINS.has(word) || LOOKS.test(word) || !word.replace(THING, ""),
      ) &&
    (!LOOKS.test(head) || holdsHow(rest.replace(THING, " ")))
  );
};
/**
 * Whether a line gives a strength to a medicine it only points at ("the little white one 25 mg") or tells by its
 * looks ("small white 25 mg"): it is of another medicine than the one it stands under, and no part of how that is
 * taken.
 */
const strengthOfAnother = (line: string, { at, text }: { at: number; text: string }) => {
  const head = line.slice(0, at);
  return (
    (POINTS.test(head) || LOOKS.test(head)) &&
    !holdsHow(head.replace(THING, " ")) &&
    !countsPills(head, line.slice(at + text.length))
  );
};

/**
 * The lines no row took that look like a medicine, a row each for the person to add (`missed`): one that says a
 * listed medicine's name, or a strength. Its values are only that name (as printed, where no
 * list has it) and that strength, as far as each was found; the line itself is its source. A line that only names
 * a medicine a row already has adds nothing.
 */
export const missedRows = (
  unread: readonly string[],
  { matchName }: Pick<LabelLists, "matchName">,
  read: readonly ScanRow<ListedField>[] = [],
): ScanRow<ListedField>[] => {
  const has = new Set(read.map(({ reading }) => scanTokens(reading.values.name ?? "").join(" ")));
  return unread.flatMap((source): ScanRow<ListedField>[] => {
    const said = source.split(/\s+/).map((word) => word.replace(/^[^\p{L}]+|[^\p{L}\p{N}]+$/gu, ""));
    // Two words before one: "potassium chloride" is no "potassium".
    const name = said
      .flatMap((_, i) => [2, 1].map((count) => said.slice(i, i + count).join(" ")))
      .flatMap((words) => (words.length >= 4 ? (matchName(words) ?? []) : []))[0];
    const found = strengthIn(source);
    const strength = found && found !== "open" ? found.text : undefined;
    if (!name && !strength) return [];
    const nameRead = !name && found && found !== "open" ? nameShaped(source.slice(0, found.at)) : null;
    if (name && !strength && has.has(scanTokens(name).join(" "))) return [];
    return [
      {
        reading: {
          values: { ...(name && { name }), ...(nameRead && { nameRead }), ...(strength && { strength }) },
          unsure: [],
        },
        source,
        doubt: "missed",
      },
    ];
  });
};

/**
 * The page's rows as read, then the lines that gave none and look like a medicine (`missedRows`). Such a row has a
 * doubt of its own: nothing that ticks a page's held rows (an answer to its question) ticks it.
 */
export const medicationRows = (text: ScanText, lists: ListLists, today: string): ScanRow<ListedField>[] => {
  const first = medicationPage(text, lists, today);
  // The list's one question (`ask`) and a row to add are one asking, never two: a line of the question that
  // names a medicine no row has is offered as that row and asked about nowhere else. The other rows are read as
  // though it weren't on the page: none waits on it, and the one right over it neither doubts nor carries it.
  const has = new Set(first.rows.map(({ reading }) => scanTokens(reading.values.name ?? "").join(" ")));
  const offered = new Set(
    missedRows(
      [...new Set(first.rows.flatMap(({ why }) => (why?.kind === "ask" ? why.lines : [])))],
      lists,
      first.rows,
    )
      .filter(({ reading: { values } }) => values.name && !has.has(scanTokens(values.name).join(" ")))
      .map(({ source }) => source),
  );
  const without = offered.size
    ? medicationPage(
        { ...text, lines: text.lines.filter((line) => !offered.has(line.text.trim())) },
        lists,
        today,
        first.allergens,
      )
    : first;
  // Only where the page's medicines stay the ones they were: else the line is asked about as before, no row.
  const same =
    without.rows.length === first.rows.length &&
    without.rows.every(({ reading }, at) => reading.values.name === first.rows[at]!.reading.values.name);
  const page = same ? without : first;
  if (!same) offered.clear();
  // An offered line may be the end of some medicine's directions ("not with aspirin"), or speak of any ("We're done
  // with Lasix"). Which one no place on the page tells for sure (a line of directions printed under several, a
  // table's cell, two columns half a line apart), so every row waits, the line shown. One that says no more than
  // its medicine's name and what it is for ("Ibuprofen for headaches", "also gabapentin") is surely no end of
  // directions that end whole.
  // So is one under a label of what is bought without a prescription ("OTC: Tylenol"), and under no other
  // ("Avoid: aspirin").
  const opensNamed = (line: string) => {
    const said = line.replace(NAMED_LEAD, "").replace(REASON_END, "");
    const isListed = (word: string) => lists.matchName(word) !== null;
    // Between "and" and commas each is a name whole ("fish oil", "metoprolol succinate"), every word of it the list's.
    const isName = (part: string) => {
      const all = words(part);
      const name: string[] = words(lists.matchName(all.join(" ")) ?? "");
      return all.length > 0 && (all.every(isListed) || all.every((word) => name.includes(word)));
    };
    // The first is a name: "or codeine" is the end of something.
    const all = words(said);
    // Nor may it end open ("OTC: Tylenol and"), or with a mark that points ("Tylenol ↑").
    return (
      all.length > 0 &&
      foldSearchText(said)
        .replace(/[\s,.;:]+$/, "")
        .split(/\s*[,;/&+]\s*(?:(?:and|or|y|o)\s+)?|\s+(?:and|or|y|o)(?:\s+|$)/)
        .every(isName) &&
      !/[^\p{L}\p{N}\s,.;:&()/+'’*•-]/u.test(line)
    );
  };
  const partsOf = (said: string) => {
    const name = lists.matchName(said);
    return name
      ? [name, lists.genericOf(name) ?? ""].flatMap((one) => medicineKey(one, lists.genericOf).split("-"))
      : [];
  };
  // "Lasix is done with" beside a furosemide speaks of that row: it is no medicine of its own.
  const isOfRow = (line: string) => {
    const meant = words(line).flatMap(partsOf).filter(Boolean);
    // By whole words: "metoprolol" is of "metoprolol succinate", cetirizine is no levocetirizine. But an allergy to
    // omeprazole is one to esomeprazole: there a name within a name holds the row.
    const loose = page.allergens.some(({ said }) => said.trim() === line);
    const holdsWhole = (long: string, short: string) =>
      loose ? long.includes(short) : ` ${long} `.includes(` ${short} `);
    return page.rows.some(({ reading: { values } }) =>
      medicineKey(values.name ?? values.nameRead ?? "", lists.genericOf)
        .split("-")
        .some((one) => one !== "" && meant.some((part) => holdsWhole(one, part) || holdsWhole(part, one))),
    );
  };
  // Under the allergies' own heading, a medicine, or one set off from what it does ("Codeine - GI upset"), is an
  // allergy: it speaks of the rows it is of, which hold it already, and of no other. Not where more medicines, a
  // kind of one or a change are named after it, or it ends open.
  const isAllergyLine = (line: string) => {
    const [, name, does] = /^\W*(\p{L}[\p{L}\s/-]*?)\s*(?:$|(?:\s[-–—]\s|[–—:(])(.*)$)/u.exec(line) ?? [];
    const isListed = (word: string) => lists.matchName(word) !== null;
    return (
      name !== undefined &&
      words(name).every(isListed) &&
      !(does && (words(does).some(isListed) || allergyClassMembers(does).size > 0)) &&
      !/(?<![\p{L}])(?:and|or|with|for|until|y|o|con|para|hasta)\W*$/iu.test(line) &&
      !saysChange(line) &&
      strengthIn(line) === null &&
      page.allergens.some(({ said, holds }) => said.trim() === line && (holds || !isOfRow(line)))
    );
  };
  const ownLines = new Set(
    [...offered].filter((line) => (opensNamed(line) && !isOfRow(line)) || isAllergyLine(line)),
  );
  const waiting = page.rows.map((row): ScanRow<ListedField> => {
    const whole = endsWhole(row.reading.values.directions ?? "");
    const lines = [...offered].filter((line) => !(whole && ownLines.has(line)));
    if (!lines.length) return row;
    const { byField: _, ...rest } = row;
    return {
      ...rest,
      source: [row.source, ...lines].join("\n"),
      doubt: row.doubt === "stopped" ? "stopped" : "unsure",
    };
  });
  const rows = waiting.map((row) =>
    // A name no list has, read off a picture: a misread letter looks the same as a name that is only unlisted.
    // From typed text it is as printed.
    text.seen && !row.doubt && !row.reading.values.name && row.reading.values.nameRead
      ? { ...row, reading: named(row.reading, ["name"]), doubt: "unsure" as const, byField: true as const }
      : row,
  );
  // What no row took: the lines that tell of a medicine, and those that left their page with no sure row.
  const untaken = new Set([
    ...page.unread,
    ...rows.flatMap(({ why }) => (why?.kind === "unread" ? why.lines : [])),
    ...offered,
  ]);
  // With the question, a line nobody read that tells of a medicine is read as a row of its own, in doubt. Where it
  // is also a row to add, it is that and only that, as it is with no question: one way to name a medicine.
  const toAdd = new Set(missedRows([...untaken], lists).map(({ source }) => source));
  const stay = rows.filter(
    ({ reading: { values }, source, doubt }) =>
      !(lists.ask && doubt === "unsure" && !values.name && toAdd.has(source)),
  );
  const said = (text: string | undefined) => scanTokens(text ?? "").join(" ");
  // A row held by what stands beside its medicine is that line's row already: the line offers it no second time.
  const isRead = ({ reading: { values }, source }: ScanRow<ListedField>) =>
    stay.some(
      (row) =>
        row.source.split("\n").includes(source) &&
        (values.name
          ? said(row.reading.values.name) === said(values.name)
          : said(row.reading.values.strength) === said(values.strength)),
    );
  // Nor is what someone is allergic to a medicine to add, where it holds a row that shows the line.
  const isShown = ({ source }: ScanRow<ListedField>) =>
    (isPartsOwn("allergies", source, (word) => lists.matchName(word) !== null) || isAllergyLine(source)) &&
    page.allergens.some(({ said, holds }) => holds && said.trim() === source) &&
    stay.some((row) => row.source.split("\n").includes(source));
  // Nor one set off from a word nobody knows under that heading ("Codeine - rash? unsure"): still what someone can't
  // take. Not one that is taken for allergies ("Benadryl - itching") or says how it is taken: that may be a medicine.
  const isAllergen = ({ reading, source }: ScanRow<ListedField>) =>
    !reading.values.strength &&
    isAllergyLine(source) &&
    !saysHow(source) &&
    !/(?<![\p{L}])(?:for|para)(?![\p{L}])/iu.test(source) &&
    !words(source).flatMap(partsOf).some(isTakenForAllergy);
  // Nor any line that speaks of an allergy, with no strength to it, where the rows it holds show it ("She had an
  // allergic reaction to Lipitor").
  const isAllergy = ({ reading, source }: ScanRow<ListedField>) =>
    !reading.values.strength &&
    speaksAllergy(source, (word) => lists.matchName(word) !== null) &&
    stay.some((row) => row.why?.lines.includes(source) || row.source.split("\n").includes(source));
  return [
    ...stay,
    ...missedRows([...untaken], lists, stay).filter(
      (row) => !isRead(row) && !isShown(row) && !isAllergen(row) && !isAllergy(row),
    ),
  ];
};

/** The lists with each answer kept for one read: a page asks the same words of them many times over. */
const kept = (lists: ListLists): ListLists => {
  const once = <T>(ask: (text: string) => T) => {
    const said = new Map<string, T>();
    return (text: string) => {
      if (!said.has(text)) said.set(text, ask(text));
      return said.get(text) as T;
    };
  };
  return {
    ...lists,
    matchName: once(lists.matchName),
    nearestNames: once(lists.nearestNames),
    ...(lists.nearName && { nearName: once(lists.nearName) }),
    genericOf: once(lists.genericOf),
  };
};

export function medicationPage(
  text: ScanText,
  given: ListLists,
  today: string,
  /** Those another read of the page found: they hold their rows though their lines are off it now. */
  known: readonly Allergen[] = [],
): ListedPage {
  const lists = kept(given);
  const isName = isNameLine(lists.matchName);
  const listed = (word: string) => lists.matchName(word) !== null;
  const pageNote = (said: string) => isPageNote(said, listed);
  /**
   * Whether a line past a page's end is wholly of the part `parted`. A medicine's name is an allergy where that
   * part's name stands on the same page ("Allergies" over "Warfarin"); after a page's end it may head a row. On an
   * appointment's line it never is the doctor's name ("Dr. Lee Coumadin January 5").
   */
  const isOf = ({ kind, past }: NonNullable<Watch["parted"]>, said: string) =>
    isPartsOwn(kind, said, (word) => (past || kind === "appointments") && listed(word));
  /** The words printed as another language spells a listed name, each as printed with the name it stands for. */
  const otherSpelled = new Map<string, { printed: string; listed: string }>();
  /** The lines `clean` mended a misread name in. */
  const mended = new Set<string>();
  /** A line without its bullet, and without the brands a list gives beside the name. */
  const clean = (line: string) => {
    const out = cleaned(line);
    if (out.fixed) mended.add(out.text);
    return out.text;
  };
  // A letter of a listed name read as a digit ("Am1odipine", "CITAL0PRAM"): the name the list has, in doubt.
  const respelled = (line: string) =>
    line.replace(/(?<![\p{L}\d])\p{L}+[015]\p{L}[\p{L}015]*(?![\p{L}\d])/gu, (word) => {
      for (const one of ["l", "i"]) {
        const tried = word.replace(/0/g, "o").replace(/1/g, one).replace(/5/g, "s");
        if (lists.matchName(tried) !== null) return tried;
      }
      return word;
    });
  const cleaned = (line: string): { text: string; fixed: boolean } => {
    const fixed = respelled(line);
    const led = fixed.replace(LEAD, "").replace(NAME_LABEL, "").replace(STRENGTH_LABEL, "");
    const timed = TIME_LEAD.exec(led);
    const spelled = timed && !startsDirections(led.slice(timed[0].length)) ? led.slice(timed[0].length) : led;
    // A listed name as another language ends it ("Aspirina", "Levotiroxina"): the name the list has. No
    // misreading: the ending is that language's own, and the word as printed is no word left over.
    // "Olmesartan-HCTZ", "Irbesartan/HCTZ": the combination the list has, written in short.
    const whole = spelled.replace(
      /^(\p{L}{4,})\s*[-/]\s*HCTZ(?![\p{L}\d])/iu,
      (all: string, first: string) => {
        const listed = lists.matchName(`${first}-hydrochlorothiazide`);
        if (listed === null) return all;
        otherSpelled.set(foldSearchText(first), { printed: all, listed });
        otherSpelled.set("hctz", { printed: all, listed });
        return listed;
      },
    );
    const plain = whole.replace(/^\p{L}{6,}(?![\p{L}\d])/u, (word) => {
      if (lists.matchName(word) !== null || DIRECTIONS_WORDS.has(foldSearchText(word))) return word;
      const other = otherSpelling(word);
      if (other) otherSpelled.set(foldSearchText(word), { printed: word, listed: other });
      return other ?? word;
    });
    const brandless = plain
      .replace(/\s*[([]([^()[\]]*)[)\]]/g, (all: string, inside: string, at: number) => {
        const brands = inside.split(/[,;/]|\bor\b|\by\b/).map((one) => one.trim());
        const known = brands.every(
          (one) => one && (lists.matchName(one) !== null || lists.matchName(one.split(/\s+/)[0]!) !== null),
        );
        return known && /\p{L}/u.test(plain.slice(0, at)) ? "" : all;
      })
      .replace(KNOWN_AS, "")
      .trim();
    return { text: unslashed(brandless), fixed: fixed !== line };
  };
  const otherSpelling = (word: string) => {
    const ends = [word.replace(/[ao]$/i, ""), word.replace(/[ao]$/i, "e"), `${word}e`];
    for (const end of ends)
      for (const tried of [end, end.replace(/ti/gi, "thy"), end.replace(/f/gi, "ph")])
        if (tried !== word && lists.matchName(tried) !== null) return tried;
    // Or spells it as that language does, letter for letter ("Nitroglicerina", "Alopurinol", "Amoxicilina"):
    // the one listed name near it that is the same word once both are written plainly.
    const near = lists.nearName?.(word) ?? null;
    return near && !/\s/.test(near) && plainSpelling(near) === plainSpelling(word) ? near : null;
  };
  /**
   * "Metoprolol / 25 mg / 1 tablet / twice a day / heart": fields with a mark between them. The first are the
   * medicine; of the rest, those that say how much or when are how it is taken, and one that says neither
   * (a reason, who ordered it) isn't read. Two medicines with the mark between them are a combination, as printed.
   */
  const unslashed = (line: string) => {
    if (!SLASH.test(line)) return line;
    const fields = line
      .split(new RegExp(SLASH.source, "gi"))
      .map((field) => field.trim())
      .filter(Boolean);
    const [first, ...others] = fields;
    if (!first || !/\p{L}{3}/u.test(first) || startsDirections(first)) return line;
    if (others.some((field) => lists.matchName(words(field)[0] ?? "") !== null)) return line;
    let head = first;
    let at = 0;
    while (
      at < others.length &&
      (asStrength(others[at]!) !== null || words(others[at]!).every((word) => isNamePart(word)))
    )
      head += ` ${others[at++]!}`;
    // A field that says a state ("stopped", "on hold") goes last, where a state is read; an order ("hold if
    // pulse below 60") is a part of how it is taken.
    const rest = others.slice(at);
    const states = rest.filter((field) => statusOf(field, true) === "stopped");
    const told = rest.filter(
      (field) =>
        !states.includes(field) &&
        (BARE_COUNT.test(field) || opensVerbless(field) || startsDirections(field) || ORDER.test(field)),
    );
    // "discontinued 3/4", "stopped in March": the word alone, which a line's end is read for.
    return [head, ...(told.length ? [told.join(" ")] : []), ...(states.length ? ["stopped"] : [])].join(
      " - ",
    );
  };

  /** A line no listed name opens, that reads as a medicine's all the same: words, then a strength or a form. */
  const startsUnknown = (line: string) => {
    // The name ends where the strength starts, or at the first number: a digit inside a word ("L0SARTAN", a
    // letter misread) doesn't cut it.
    const strength = strengthIn(line);
    const at =
      strength && strength !== "open" ? strength.at : (/(?<![\p{L}\d])\d/u.exec(line)?.index ?? line.length);
    const head = words(line.slice(0, at));
    const told = strengthIn(line) !== null || words(line).some((word) => formOf(word));
    const lead = head.filter((word) => !formOf(word));
    // A listed name, then words that aren't ("Fluticasone nasal spray"); or words none of which is a
    // direction's, with no listed name after the first: that would be a sentence about one.
    const listed =
      lists.matchName(lead[0] ?? "") !== null ||
      lists.matchName(lead.slice(0, 2).join(" ")) !== null ||
      // "Non-VA FISH OIL 1000MG CAP", "baby aspirin 81 mg": the name stands right before its strength.
      (!!strength &&
        (lists.matchName(lead.slice(-2).join(" ")) !== null ||
          // One plain word before it, and no label's colon ("Supply: Lisinopril 10 mg").
          (lead.length === 2 && !/[:;]/.test(line.slice(0, at)) && lists.matchName(lead[1]!) !== null)));
    const unlisted =
      !!lead[0] &&
      (isGarbled(lead[0]) || /^\p{L}{2,}\d{1,2}$/u.test(lead[0])) &&
      lead.every(
        (word, i) =>
          word.length === 1 ||
          isGarbled(word) ||
          isNamePart(word) ||
          /^\p{L}+\d{1,2}$/u.test(word) ||
          // "Carbonato de calcio 500 mg", "Milk of magnesia 400 mg": a joining word inside a name with a strength.
          (!!strength && i > 0 && i < lead.length - 1 && /^(?:de|del|of)$/.test(word)),
      ) &&
      !lead.slice(1).some((word) => lists.matchName(word) !== null);
    // "Dad's pill schedule": a title that names whose it is, with no strength, is no medicine.
    if (!strength && /\p{L}['’]s\b/u.test(line)) return false;
    return (
      told &&
      lead.length >= 1 &&
      lead.length <= 4 &&
      (listed || unlisted) &&
      // What is said after the strength ("… at night. Do not drive.") is said of the medicine: only its name
      // and strength must be no other field's.
      !isOtherField(strength && strength !== "open" ? line.slice(0, strength.end) : line) &&
      !startsDirections(line)
    );
  };

  /** Whether the words are a medicine and nothing more: its name, its strength, its form. */
  const isHead = (head: string) => {
    const strength = strengthIn(head);
    if (strength === "open") return false;
    if (!strength) return isName(head.replace(SITE, "")) || words(head).every((word) => isNamePart(word));
    return words(head.slice(strength.end)).every((word) => isNamePart(word) || ROUTE.has(word));
  };
  const SAYS_STOPPED = new RegExp(`\\b(?:${STOPPED_PLAINLY})\\b`, "i");
  /**
   * A medicine, a mark, and what is said of it: "20mg - 1 pill", "5mg, twice a day", "Brand - the doctor
   * stopped this in October". What follows is how it is taken, with a verb or none, or that it was stopped;
   * null where the line isn't so made.
   */
  /** Words no list has and no direction uses, few enough for a name: "Ginkgo biloba". */
  const isUnlisted = (head: string) => {
    const name = words(head);
    return (
      name.length > 0 &&
      name.length <= 3 &&
      isStrange(name[0]) &&
      name.every((word) => !DIRECTIONS_WORDS.has(word) && /^[\p{L}\d]+$/u.test(word)) &&
      !/[:;?!'’]/.test(head) &&
      statusOf(head) === null
    );
  };
  /** "Ginkgo biloba - stop 2 weeks before surgery": words nobody knows, a dash, then what is said of them. */
  const markSplit = (text: string) => {
    const mark = /\s+[-–—]\s+/.exec(text);
    if (!mark || strengthIn(text) !== null) return null;
    const head = text.slice(0, mark.index);
    const rest = text.slice(mark.index + mark[0].length);
    const said = startsDirections(rest) || opensVerbless(rest) || ORDER.test(rest);
    return isUnlisted(head) && said ? { head, rest } : null;
  };
  const afterMark = (text: string) => {
    for (const mark of text.matchAll(MARK)) {
      const head = text.slice(0, mark.index);
      const rest = text.slice(mark.index + mark[0].length).trim();
      if (!rest || !(isHead(head) || (shapedText.has(text) && isUnlisted(head)))) continue;
      if (startsDirections(rest)) return { head, rest, says: "verb" as const };
      // "Lisinopril - 10 mg - once daily": the strength is the medicine's, and the next mark parts them.
      const strength = strengthIn(rest);
      if (strength && (strength === "open" || strength.at === 0) && strengthIn(head) === null) continue;
      // Words after a count that no list of plain directions has may say anything ("1 tablet daily not anymore"):
      // filled as read, and for a look.
      if (opensVerbless(rest))
        return isPlain(withoutWhatFor(rest))
          ? { head, rest, says: "verbless" as const }
          : { head, rest, says: "verbless" as const, asRead: true };
      // "0.4 mg - under the tongue daily": nothing but plain words of directions, whatever they open with.
      // "- stop 2 weeks before surgery": an order with more said after it, which is no state.
      if (ORDER.test(rest) && words(rest).length >= 3) return { head, rest, says: "verbless" as const };
      if (words(rest).length >= 2 && isPlain(rest) && !/\d{1,2}\/\d{1,2}/.test(rest))
        return { head, rest, says: "verbless" as const };
      const stopped = SAYS_STOPPED.test(rest) && !/\b(?:not|never|no)\b/i.test(rest);
      // "0.4 mg: deje disolver 1 tableta bajo la lengua": words of how it is taken that open as no rule knows
      // are still what the page says of it. Filled as read and for a look: they may tell anything.
      if (FILL_FIRST && !stopped && holdsHow(rest) && !WARY.test(rest) && !saysState(rest))
        return { head, rest, says: "verbless" as const, asRead: true };
      return stopped ? { head, rest, says: "stopped" as const } : null;
    }
    return null;
  };
  /** "Tylenol PM 1 at night if needed": a listed name with no strength, then how much and when. */
  const countAfterName = (text: string): { head: string; rest: string; strength?: string } | null => {
    if (strengthIn(text) !== null) return null;
    for (const { index } of text.matchAll(/\s(?=[\p{L}\d])/gu)) {
      const head = text.slice(0, index);
      const rest = text.slice(index + 1);
      if (!COUNT.test(rest) || words(rest).length < 2 || !opensVerbless(rest)) continue;
      if (lists.matchName(head) === null) break;
      // "eliquis 5 twice a day": a number too big for a count of pills, with no word for what is counted, is
      // the strength as written, its unit unsaid.
      const bare = /^(\d+(?:[.,]\d+)?)\s+(.+)$/.exec(rest);
      const more = bare?.[2] ?? "";
      if (bare && Number(bare[1]!.replace(",", ".")) >= 5 && !COUNT.test(more) && opensVerbless(more))
        return { head, rest: more, strength: bare[1]! };
      return { head, rest };
    }
    return shapedText.has(text) ? (countSplit(text) ?? howSplit(text)) : null;
  };
  /** A listed name, then when it is taken, with no count and no strength: "Tylenol PM if she can't sleep". */
  const whenAfterName = (text: string) => {
    for (const { index } of text.matchAll(/\s(?=\p{L})/gu)) {
      const head = text.slice(0, index);
      const rest = text.slice(index + 1);
      const said = words(rest);
      if (said.length < 2 || !STARTERS.has(said[0]!) || lists.matchName(head) === null) continue;
      return said.some((word) => lists.matchName(word) !== null) ? null : { head, rest };
    }
    return null;
  };
  /** "MULTIVITAMIN TAKE 1 TABLET DAILY": a listed name with no strength, then directions a verb opens. */
  const verbAfterName = (text: string) => {
    if (strengthIn(text) !== null) return false;
    for (const { index } of text.matchAll(/\s(?=\p{L})/gu))
      if (startsDirections(text.slice(index + 1))) return lists.matchName(text.slice(0, index)) !== null;
    return false;
  };
  /** Words, then how much and when, whatever the words are: the last place a count starts what is left. */
  const countSplit = (text: string) => {
    if (strengthIn(text) !== null || startsDirections(text)) return null;
    const cuts = [...text.matchAll(/\s(?=[\p{L}\d])/gu)].reverse();
    for (const { index } of cuts) {
      // "Refresh Tears: 1 drop in each eye as needed": the name's own colon parts it from the rest.
      const whole = text.slice(0, index);
      const head = whole.replace(/(?<=\p{L}):$/u, "");
      const rest = text.slice(index + 1);
      if (!COUNT.test(rest) || words(rest).length < 2 || !opensVerbless(rest)) continue;
      // No field's label ("Started: 1/5/2026", "Toma: un comprimido"), and no number to call ("Call me: 555-0142").
      if (
        head !== whole &&
        (!/\p{L}{3}/u.test(rest) ||
          /^\d{1,2}[/.-]\d/.test(rest) ||
          [
            NAME_LABEL,
            DIRECTIONS_LABEL,
            OFTEN_LABEL,
            REASON_LABEL,
            STRENGTH_LABEL,
            DOSE_LABEL,
            FIELD_LABELS,
          ].some((label) => label.test(text)) ||
          WARY.test(head) ||
          saysState(head))
      )
        return null;
      // A name's words: no label ("For fever:"), no number standing alone, no page note, no state.
      const named =
        words(head).length <= 6 &&
        /^\p{L}{3}/u.test(head) &&
        !/[:;?!]|(?<![\p{L}\d])\d+(?![\p{L}\d+])/u.test(head) &&
        !NO_NAME.test(head) &&
        // A name ends in no word of directions: "Please check a potassium level in" is a sentence.
        !DIRECTIONS_WORDS.has(words(head).at(-1) ?? "") &&
        statusOf(head) === null &&
        !isOtherField(head);
      const taken = words(rest).some((word) => !!formOf(word)) || isPlain(rest);
      return named && taken ? { head, rest } : null;
    }
    return null;
  };
  /** What opens a line that is no medicine's: a reason, a page's number, a state. */
  const NO_NAME = /^(?:for|para|page|pagina|página|pg|on|en|held|hold|until|hasta)\b/i;
  /** Words nobody knows, then when: "Zentrafol at bedtime", "Fish oil with dinner". No count, no strength. */
  const howSplit = (text: string) => {
    if (strengthIn(text) !== null || startsDirections(text)) return null;
    const cuts = [...text.matchAll(/\s(?=[\p{L}\d])/gu)].reverse();
    for (const { index } of cuts) {
      const head = text.slice(0, index);
      const rest = text.slice(index + 1);
      if (words(rest).length < 2 || !opensVerbless(rest) || !isPlain(rest)) continue;
      const name = words(head);
      const named =
        name.length <= 3 &&
        isStrange(name[0]) &&
        name.every((word) => !DIRECTIONS_WORDS.has(word) && /^[\p{L}\d]+$/u.test(word)) &&
        !/[:;?!'’]/.test(head) &&
        !NO_NAME.test(head) &&
        statusOf(head) === null &&
        !isOtherField(head);
      if (named) return { head, rest };
    }
    // "icy hot patch for shoulder prn": up to three words nobody knows, then a few that end in "as needed".
    const needed =
      /^(\p{L}{3,}(?:\s+\p{L}+){0,2}?)\s+((?:\p{L}+\s+){0,3}(?:prn|(?:as|if|when) needed))$/iu.exec(text);
    if (needed) {
      const name = words(needed[1]!).filter((word) => !formOf(word));
      const fine =
        name.length > 0 &&
        isStrange(name[0]) &&
        name.every((word) => !DIRECTIONS_WORDS.has(word)) &&
        !NO_NAME.test(text) &&
        !TELLS.test(text) &&
        !saysChange(text) &&
        statusOf(text) === null &&
        words(text).every((word) => lists.matchName(word) === null);
      if (fine) return { head: needed[1]!, rest: needed[2]! };
    }
    return null;
  };
  /** The lines that are medicines by their place among medicines (`shaped`), as cleaned. */
  const shapedText = new Set<string>();
  const opens = (line: string) => {
    const said = clean(line);
    if (countAfterName(said) || whenAfterName(said)) return "medicine" as const;
    const marked = isName(said) ? null : afterMark(said);
    return (isName(said) || (!!marked && isName(marked.head.replace(SITE, "")))) && ("medicine" as const);
  };
  // Under a table's header, a row with something in the medicine's column and in another that is read is a
  // medicine, whatever its name: "B complex with vitamin C | | 1 tablet daily".
  const tabled = new Set<PageRow>();
  const shaped = new Set<PageRow>();
  let open = false;
  /** A medicine has opened over this line. */
  let begun = false;
  const starts = (row: PageRow) => {
    if (typedTops.has(row)) return false;
    // "HYDROCODONE-" over "ACETAMINOPHEN 5-325 MG" is one name on two lines.
    const goesOn = open;
    const first = (row.cells.find((cell) => /\p{L}/u.test(cell.text))?.text ?? "").replace(STOP_LEAD, "");
    // A result's row: its unit, or a range at its end where no strength is said.
    const measured = MEASURED.test(row.text) || (RANGE_END.test(row.text) && strengthIn(row.text) === null);
    const begins =
      unknownAt.has(row) ||
      tabled.has(row) ||
      shaped.has(row) ||
      (!measured &&
        // "Sig: 1 tab PO TID" is how the medicine over it is taken, whatever its words.
        !(row.cells.length === 1 && DIRECTIONS_LABEL.test(row.text)) &&
        !brandAt.has(row) &&
        headingOf(row) === null &&
        (!!opens(first) || startsUnknown(clean(row.text.replace(STOP_LEAD, "")))));
    open = begins && !goesOn && ENDS_OPEN.test(first);
    // A page's foot (its number, who printed it, the next visit's day) is no medicine.
    // A line under a directions label is no medicine, whatever its shape ("Directions  2 puffs every morning").
    const labelled = row.cells.length === 1 && DIRECTIONS_LABEL.test(row.text);
    // Over the first medicine, a line with a phone number or an address that names no medicine and says no
    // strength or form opens none ("Corner Pharmacy - 12 Main St - 555-555-0142"): it is the page's head.
    const reached =
      !begun &&
      row.cells.length === 1 &&
      REACH.test(row.text) &&
      strengthIn(row.text) === null &&
      !words(row.text).some((word) => listed(word) || formOf(word));
    const started = begins && !goesOn && !pageNote(row.text) && !reaches(row) && !labelled && !reached;
    begun ||= started;
    return started;
  };
  /**
   * "Prescribed by Ines Example, MD": a portal's line with no colon is the prescriber's slot where the whole of
   * it is the label, a name written large and a prescriber's letters, no word of it a medicine's or one of
   * state. No other words pass so ("Prescribed by mistake", "Prescribed by Dr. Example but never taken").
   */
  const byLine = (text: string) =>
    BY_LINE.test(text) &&
    ![TELLS, WARY, STATE_WORD].some((kind) => kind.test(text)) &&
    !(text.match(/\p{L}{2,}/gu) ?? []).some((word) => lists.matchName(word) !== null);
  /** How to reach someone ("Nurse line (555) 555-0142"): no medicine, and no line of the one over it. */
  const reaches = (row: PageRow) =>
    row.cells.length === 1 &&
    reachOnly(row.text, listed) &&
    strengthIn(row.text) === null &&
    !startsDirections(row.text);
  /**
   * Times of day that head parts of a page ("BREAKFAST", "BEDTIME", each alone on its line): two or more, the
   * first over the page's first medicine. One alone under a medicine may be how that one is taken.
   */
  const timeHeads = new Set<PageRow>();
  /**
   * Headings that say when the medicines under them are taken ("PRN MEDICATIONS", "As needed:", "Weekly"), with
   * the words each adds to its rows' directions. Only a line that is surely a heading: see where they are found.
   */
  const whenHeads = new Map<PageRow, string>();
  const alone = (row: PageRow) =>
    timeHeads.has(row) ||
    whenHeads.has(row) ||
    tableOf(row) !== null ||
    headingOf(row) !== null ||
    pageNote(row.text) ||
    reaches(row) ||
    STOPPED_MANY.test(row.text) ||
    STOP_HEAD.test(row.text) ||
    asides.has(row) ||
    outside.has(row) ||
    sureAllergy.has(row);

  /**
   * The lines that say how often and nothing else, each straight under a medicine. Only on a page where every
   * medicine with no directions on its line has one and none stands over the first: else "Once daily" may head the
   * medicines under it.
   */
  const oftenUnder = new Set<PageRow>();
  /**
   * The lines under the allergies' own heading that are surely that part's: a plain "none known" by itself, or lines
   * whose every word is known to be an allergy's, with nothing over the heading left unfinished. One doubtful line
   * and none of them is. Each stands alone, holds what it is of, and no more.
   */
  const sureAllergy = new Set<PageRow>();
  /** The rows under a typed table's top line whose last column asks whether the medicine is held. */
  const heldEnd = new Set<PageRow>();
  /** A typed table's top lines, each with the words of it that name no column anyone knows. */
  const typedTops = new Map<PageRow, string>();
  const read = (rows: readonly PageRow[], header: Header | null): Block => {
    let status: Block["status"] = null;
    let statusAlone = false;
    let statusRead = false;
    let statusUnread = false;
    /** Whether anything but a word alone on its line said stopped. */
    let stoppedElse = false;
    let unsure = rows.some((row) => row.unsure);
    /** The values a doubt is all about: each is filled as read, and named for the person's look. */
    const doubted = new Set<ListedField>();
    /** What a misread digit or unit was mended to: the value that holds one is the one in doubt. */
    const swapped = new Set<string>();
    const said = (state: "stopped" | "active" | null, lone: boolean) => {
      if (!state) return false;
      // Stopped wins: "Active" on one line never clears "Discontinued" on another.
      if (state === "stopped" || !status) status = state;
      statusAlone ||= lone && state === "stopped";
      stoppedElse ||= !lone && state === "stopped";
      return true;
    };

    type Kept = { text: string; line: ScanLine; proven?: true };
    const kept: Kept[] = [];
    const doses: Kept[] = [];
    const told: Kept[] = [];
    const timeLeads: Kept[] = [];
    /** The line before, as printed: one that ends wanting its next ("Do not") is gone on with, whatever follows. */
    let before = "";
    /** What a column or a label the list names as not a medicine's says: a prescriber, a quantity. */
    const ignored: string[] = [];
    const excused: string[] = [];
    /** Words went into the reason that the page doesn't say are one: they may say anything. */
    let loose = false;
    /** Those words, as printed: the lines that hold them hold the page with any other line of the entry's. */
    const looseText: string[] = [];
    /** What it is taken for, as the page says beside it. */
    const reasons: string[] = [];
    /**
     * A piece that says what the medicine is for, into its own value and out of the directions. `sure`: the
     * page says so itself (a column, a label, "for …"); else it is only words that say nothing of how it is
     * taken, and the row is for the person's look. False for one that may say a state or more of the medicine.
     */
    const takeReason = (piece: string, sure: boolean, proved = false, named = false) => {
      const value = piece.trim().replace(/^[\s,;:.–—-]+|[\s,;:.–—-]+$/g, "");
      if (
        !(sure ? /\p{L}{2}/u : /\p{L}{3}/u).test(value) ||
        value.length > 80 ||
        WARY.test(value) ||
        saysState(value) ||
        strengthIn(value) !== null ||
        words(value).some((word) => lists.matchName(word) !== null)
      )
        return false;
      if (reasons.length && foldSearchText(reasons[0]!) !== foldSearchText(value)) doubted.add("reason");
      reasons.push(value);
      // What it is for may be said in any words, so no rule can know them: it is for the person's look, and
      // where the page says itself that this is the reason ("Indication: …"), that look settles the row. Only a
      // cell that went whole into it, under a column the list names for it, is proved and in no doubt.
      // But one the page names itself and that is plain by its shape is read as printed, and costs no look.
      if (!proved && !(named && isPlainReason(value))) doubted.add("reason");
      if (!sure) {
        loose = true;
        looseText.push(value);
      }
      return true;
    };
    /**
     * A line without the pieces set off in it that say nothing of how the medicine is taken: after its
     * strength, or after the start of its directions. "daily - high blood pressure", "(for cholesterol)",
     * "1 daily, hypertension", "… daily. Indication: hypertension".
     */
    const withoutReasons = (text: string) => {
      const strength = strengthIn(text);
      // "10 mg - hypertension - 1 daily": a strength that only a dash before words left open is whole.
      const dash = strength === "open" ? /\s+[-–—]+\s+(?=\p{L})/u.exec(text) : null;
      const closed = dash ? strengthIn(text.slice(0, dash.index)) : null;
      const from =
        strength && strength !== "open"
          ? strength.end
          : dash && closed && closed !== "open" && closed.end === dash.index
            ? dash.index
            : startsDirections(text) || COUNT.test(text)
              ? 0
              : -1;
      if (from < 0) return text;
      const parts = text.slice(from).split(SET_OFF);
      let out = parts[0]!;
      for (let i = 2; i < parts.length; i += 2) {
        const mark = parts[i - 1]!;
        const piece = parts[i]!;
        const label = REASON_LABEL.exec(piece) ?? /^\s*(?:for|para)\s+(?=\p{L})/iu.exec(piece);
        const rest = label ? piece.slice(label[0].length) : piece;
        const stays =
          !/\p{L}{3}/u.test(piece) ||
          holdsHow(rest) ||
          isWeekdays(rest) ||
          // "4 (four) times a day": a number in words says how much again.
          words(rest).every((word) => NUMBER_WORD.test(word)) ||
          (!label &&
            (/^[^:]{1,25}:/.test(piece) ||
              words(piece).some((word) => !!formOf(word) || ROUTES.has(word)))) ||
          // "(extended release)", "tablet, extended release": the medicine's own words, and no reason.
          words(rest).every((word) => isRelease(word) || isSalt(word) || !!formOf(word)) ||
          // A piece in brackets of its own is set apart by the page: no words lost among the directions.
          !takeReason(
            rest,
            !!label || (mark.includes("(") && !!parts[i + 1]?.startsWith(")")),
            false,
            !!label,
          );
        if (stays) {
          out += mark + piece;
          continue;
        }
        if (label) excused.push(label[0]);
        // Its brackets go with it.
        if (mark.includes("(") && parts[i + 1]?.startsWith(")")) parts[i + 1] = " ";
      }
      return (text.slice(0, from) + out).replace(/\s{2,}/g, " ").trim();
    };
    /**
     * Lines of their own under the medicine that say, after their label, what it is for ("Reason: ran out"). What
     * such a line says no list of words closes: it is filled as read, and shown for the person to say.
     */
    const reasonLines: string[] = [];
    /** Lines that say only how the medicine is handled: they end the directions, as read. */
    const cautions: string[] = [];
    /** Where the line before went. */
    let wrote: "kept" | "told" | null = null;
    /** Whether the directions are a grid's cells, each under its time. */
    let timed = false;
    /** Whether a verb's directions start anywhere in the line. */
    const hasDirections = (text: string) =>
      [...text.matchAll(/(?:^|[\s,;:|–—-])(?=\p{L})/gu)].some(({ index }) =>
        startsDirections(text.slice(index).replace(/^[\s,;:|–—-]+/, "")),
      );
    for (const { line, place } of linesAsRead(rows)) {
      const kind = header ? kindAt(place, header) : undefined;
      // A pharmacy's line of directions under its medicine's row, alone on its line from the name column's own
      // edge and opening as directions do, is no cell of the columns it runs under ("TAKE 1 TABLET BY MOUTH
      // TWICE DAILY WITH MEALS" under "Prescriber"), where no column is for directions.
      const sigUnder =
        !!header &&
        header[0]!.kind === "name" &&
        header.every((head) => head.kind !== "directions" && head.kind !== "dose") &&
        line !== rows[0]?.cells[0] &&
        rows.some((row) => row.cells.length === 1 && row.cells[0] === line) &&
        place.left < header[0]!.place.right &&
        startsDirections(line.text.trim());
      if (header && !sigUnder && runsInto(place, header)) unsure = true;
      let whole = line.text.trim();
      // "… 1 al día. Sin resurtidos.": the pharmacy's word about the supply, as a sentence after the rest.
      const supplied = /^(.*[.;])\s+([^.;]+?)\.?\s*$/.exec(whole);
      if (supplied && SUPPLY_ONLY.test(supplied[2]!)) {
        ignored.push(supplied[2]!);
        whole = supplied[1]!;
      } else if (supplied && CAUTION.test(supplied[2]!) && strengthIn(supplied[1]!) !== null) {
        // "… 2 tablets twice daily. Do not crush.": said after the directions on the medicine's own line.
        cautions.push(supplied[2]!.trim());
        whole = supplied[1]!;
      }
      // "… 10MG TAB QTY 30": how many were sent, at the end of the medicine's own line.
      const sent = /\s+(?:qty|quantity|cantidad)\s*[:.]?\s*\d+\s*$/i.exec(whole);
      if (sent && strengthIn(whole.slice(0, sent.index)) !== null) {
        ignored.push(sent[0].trim());
        whole = whole.slice(0, sent.index);
      }
      // The prescriber's line with no colon is the slot with one: all of it is set apart.
      if (byLine(whole)) {
        ignored.push(whole.trim());
        continue;
      }
      const lone = rows.some((row) => row.cells.length === 1 && row.cells[0] === line);
      // Words lost from a row are never sure: the way in is said, and no value took it.
      if (kind === "route" && /\p{L}/u.test(whole)) unsure = true;
      if (kind === "unread" || kind === "route" || UNREAD_LABEL.test(whole) || SUPPLY.test(whole)) {
        // Only the slot's own words are set apart: "Prescribed by: Dr. Lark - stopped 3/4" still says stopped.
        let { apart, tail } = apartOf(whole);
        ignored.push(apart);
        // "QTY 90   PRESCRIBER: T. LARK MD": a slot after a slot is set apart as the first was.
        while (tail && (UNREAD_LABEL.test(tail) || SUPPLY.test(tail))) {
          const next = apartOf(tail);
          if (!next.apart || next.tail.length >= tail.length) break;
          ({ apart, tail } = next);
          ignored.push(apart);
        }
        // "Prescribed by: T. Lark, PA-C": the letters after a name are the slot's too.
        if (tail && /\p{L}/u.test(tail) && words(tail).every((word) => CREDENTIAL.has(word))) {
          ignored.push(tail.trim());
          tail = "";
        }
        // "Qty 90  Refills 3  Dr. A. Nobody": who ordered it, after the slots, is the slot's too. Only a name
        // after "Dr.": initials and one or two words written large, none a medicine's or a word of state.
        if (
          tail &&
          DOCTOR_TAIL.test(tail) &&
          ![TELLS, WARY, STATE_WORD].some((kind) => kind.test(tail)) &&
          !(tail.match(/\p{L}{2,}/gu) ?? []).some((word) => lists.matchName(word) !== null)
        ) {
          ignored.push(tail.trim());
          tail = "";
        }
        // A name can't be told from any other word written large: one that may say stopped leaves doubt.
        if (WARY.test(apart)) unsure = true;
        const end = END_LABEL.exec(tail);
        if (end ? isAnswer(tail.slice(end[0].length)) : statusOf(tail, true) === "stopped")
          said("stopped", false);
        continue;
      }
      // A column no header word names: a state there is still the medicine's, and its other words are checked
      // as left over.
      // A line of marks that parts two entries ("==========") says nothing.
      if (/^[\s=_*~#.–—-]{3,}$/.test(whole)) continue;
      // "USE     1 tablet at bedtime", "When? at night": a label set off by a gap or a question mark.
      const gap = GAP_LABEL.exec(whole);
      if (gap) {
        excused.push(gap[0]);
        whole = whole.slice(gap[0].length);
      }
      const forWhat = REASON_LABEL.exec(whole);
      const after = forWhat ? whole.slice(forWhat[0].length) : "";
      // "Use: Take 1 tablet daily", "Uso: 1 al día": a label that may name the reason, and words after it that
      // open as directions do. They are how it is taken, read as any line of directions is.
      const labelled =
        !!forWhat &&
        kind !== "reason" &&
        !DIRECTIONS_LABEL.test(whole) &&
        (startsDirections(after) || (opensVerbless(after) && holdsHow(after)));
      if (labelled && forWhat) {
        excused.push(forWhat[0]);
        whole = after;
      } else if (kind === "reason" || (forWhat && !DIRECTIONS_LABEL.test(whole))) {
        const told = forWhat ? after : whole;
        if (statusOf(told, true) === "stopped") said("stopped", false);
        // Proved: a cell under a column named for it, or its own label on a line of its own under the medicine
        // with nothing of how it is taken after it ("Use: pain at night" is for the person's look).
        else if (
          takeReason(told, true, forWhat ? lone && kept.length > 0 && !saysHow(told) : true, !!forWhat) &&
          forWhat
        ) {
          excused.push(forWhat[0]);
          if (lone && kind !== "reason" && !REASON_PHRASES.has(foldSearchText(words(told).join(" "))))
            reasonLines.push(line.text.trim());
        }
        continue;
      }
      const aside = ASIDE_LABEL.exec(whole);
      if (kind === "unknown" || aside) {
        if (statusOf(aside ? whole.slice(aside[0].length) : whole, true) === "stopped")
          said("stopped", false);
        continue;
      }
      // "Stop taking: Warfarin 5 mg", "Stopped: Glipizide 5 mg": the line is the medicine, stopped, and no day.
      const stopLead = STOP_LEAD.exec(whole);
      const led = stopLead ? clean(whole.slice(stopLead[0].length)) : "";
      const stopsOne = !!stopLead && (isName(led) || startsUnknown(led));
      const endLabel = END_LABEL.exec(whole);
      if (endLabel && !stopsOne) {
        if (isAnswer(whole.slice(endLabel[0].length))) said("stopped", false);
        continue;
      }
      if (kind === "stopped") {
        // Anything there but a no ("Yes", "in October", a day) says it was.
        if (isAnswer(whole)) said("stopped", false);
        else if (/[\p{L}\d]/u.test(whole)) ignored.push(whole);
        continue;
      }
      if (kind === "status") {
        if (said(statusOf(whole, true), false)) statusRead = true;
        else if (/[\p{L}\d]/u.test(whole)) statusUnread = true;
        continue;
      }
      if (stopsOne) said("stopped", false);
      // Alone and nothing but the word, it may head what follows too; with a date it is this medicine's only.
      else if (
        !GOES_ON.test(before) &&
        said(statusOf(whole), lone && !STATUS_LABEL.test(whole) && BARE_STOPPED.test(whole))
      )
        continue;
      before = whole;
      let text = clean(stopLead ? whole.slice(stopLead[0].length) : whole);
      // "Breakfast: memantine 10 mg": when it is taken stood before it.
      const lead = TIME_LEAD.exec(whole.replace(LEAD, ""));
      if (lead && text && whole.endsWith(text.slice(-8)))
        timeLeads.push({ text: lead[1]!, line, proven: true });
      if (mended.has(text)) doubted.add("name");
      // A state set off at the line's end by a gap, as a list with a Status column pastes: "…   EXPIRED".
      const atEnd = /\s{2,}(\p{L}+)\s*$/u.exec(text);
      // Under a last column headed "On hold", a yes is the stop and a no is none.
      const asked = atEnd && rows.some((row) => heldEnd.has(row)) && YES_NO.test(atEnd[1]!);
      if (asked && strengthIn(text) !== null) excused.push(atEnd[1]!);
      if (
        atEnd &&
        strengthIn(text) !== null &&
        said(asked ? (isAnswer(atEnd[1]!) ? "stopped" : "active") : statusOf(atEnd[1]!, true), false)
      )
        text = text.slice(0, atEnd.index).trim();
      const inBrackets = IN_BRACKETS.exec(text);
      if (inBrackets && (PLAINLY.test(inBrackets[1]!) || ONLY_A_DAY.test(inBrackets[2]!))) {
        said("stopped", false);
        text = text.replace(IN_BRACKETS, "").trim();
      }
      // Straight after the name, strength and form ("… TABLET DISCONTINUED 03/02/2026"): the state, and
      // what follows it is when or why. After anything else the words are directions, and stay.
      const strength = strengthIn(text);
      const stop = A_STOP.exec(text);
      if (
        stop &&
        !startsDirections(text) &&
        strength &&
        strength !== "open" &&
        strength.end <= stop.index &&
        words(text.slice(strength.end, stop.index)).every((word) => isNamePart(word))
      ) {
        said("stopped", false);
        text = text.slice(0, stop.index).trim();
      }
      // "5 mg ON HOLD": kept from being taken, said where a state is.
      const held = strength && strength !== "open" ? HOLD_END.exec(text.slice(strength.end)) : null;
      if (held && strength && strength !== "open") {
        if (words(text.slice(strength.end, strength.end + held.index)).every((word) => isNamePart(word))) {
          said("stopped", false);
          text = text.slice(0, strength.end + held.index).trim();
        }
      }
      // A state at the line's end, set off by a mark: "… daily - ON HOLD", "… - DEJAR de tomar".
      const ended = END_STATE.exec(text);
      if (ended && /\p{L}/u.test(text.slice(0, ended.index))) {
        said("stopped", false);
        text = text.slice(0, ended.index).trim();
      }
      if (!text) continue;
      const digits = text.replace(ONE, "1").replace(NOUGHT, "0").replace(RNG, "mg");
      if (digits !== text) {
        // Each word that was mended, whether or not its token stands elsewhere on the line ("1O mg … for 10 days").
        const [was, now] = [text.split(/\s+/), digits.split(/\s+/)];
        for (const [i, word] of now.entries())
          if (word !== was[i]) for (const token of scanTokens(word)) swapped.add(token);
        text = digits;
      }
      text = withoutReasons(text);
      if (!text) continue;
      // "Do not crush", "No triturar", "Swallow whole" on a line of its own under the medicine: how it is taken.
      if (kept.length > 0 && CAUTION.test(text)) {
        cautions.push(text.trim());
        continue;
      }
      // A cell beside the medicine on its own printed line, under no column's name ("X 10 mg | Daily |
      // Hypertension"): one that is nothing but plain words of how it is taken is that. Another may be what it
      // is for, who ordered it or anything else: it goes into no value, and is left over.
      const top = rows[0]!;
      if (
        !header &&
        kept.length > 0 &&
        top.cells.length > 1 &&
        top.cells.includes(line) &&
        top.cells[0] !== line
      ) {
        if (strengthIn(text) === null && !isName(text) && !words(text).some((word) => !!formOf(word))) {
          if (holdsHow(text) && isPlain(text) && !startsDirections(text)) {
            told.push({ text, line, proven: true });
            wrote = "told";
            continue;
          }
        }
      }
      // "Losartan 50 mg" / "once daily": how often and nothing else, on a page whose medicines each have theirs.
      if (kept.length > 0 && rows.some((row) => oftenUnder.has(row) && row.cells.includes(line))) {
        told.push({ text, line, proven: true });
        wrote = "told";
        continue;
      }
      // A line under the medicine that opens with how much ("1 tablet twice a day") is how it is taken, and
      // so is the line such directions wrap onto. Where a verb's directions came first it is their next line.
      const verbless =
        kept.length > 0 &&
        strengthIn(text) === null &&
        !kept.some((one) => hasDirections(one.text)) &&
        (COUNT.test(text) || (wrote === "told" && isPlain(text)));
      // "5 mL swish and swallow four times daily" under a strength: how much of a liquid, then plainly how.
      const measured =
        kept.some((one) => strengthIn(one.text) !== null) &&
        !kept.some((one) => hasDirections(one.text)) &&
        /^\d+(?:[.,]\d+)?\s*(?:ml|cc|units?)\s+\p{L}/iu.test(text) &&
        words(text).length >= 4 &&
        isPlain(text);
      // "For anxiety: 0.25 mL under the tongue every 4 hours": why, then how. The whole line is how it is taken.
      const why = /^\W*(?:for|para)\s+[^:]{3,40}:\s*(.+)$/i.exec(text);
      const reasoned = !!why && kept.length > 0 && (startsDirections(why[1]!) || opensVerbless(why[1]!));
      const dose = kind === "dose" || DOSE_LABEL.test(text);
      const amount = text.replace(DOSE_LABEL, "");
      // A dose that names no strength ("1 tablet") is how much is taken: the start of the directions.
      if (dose && strengthIn(amount) !== null) doses.push({ text: amount, line });
      else if (
        dose ||
        kind === "directions" ||
        DIRECTIONS_LABEL.test(text) ||
        OFTEN_LABEL.test(text) ||
        labelled ||
        !!gap ||
        verbless ||
        measured ||
        reasoned
      ) {
        const how = amount.replace(DIRECTIONS_LABEL, "").replace(OFTEN_LABEL, "");
        // Under a time of day ("9 AM", "Bedtime") the cell says how much: both are told, time first.
        const head = header ? headAt(place, header) : undefined;
        // Under a column of the person's own naming ("With dinner"), a bare count needs the column's words too.
        const time = head?.time ?? (head?.over && BARE_COUNT.test(how) ? head.over : undefined);
        if (time) timed = true;
        told.push({ text: time ? `${time} ${how}` : how, line, proven: true });
        wrote = "told";
        continue;
      } else {
        // A word cut by the line's end ("DAI" / "LY") goes on with the directions over it, as read.
        const over = kept.at(-1);
        const cut =
          !!over &&
          kept.length > 1 &&
          hasDirections(over.text) &&
          !/[.;:]\s*$/.test(over.text) &&
          /^\p{L}{1,4}\.?$/u.test(text) &&
          !isName(text) &&
          !formOf(text);
        if (cut) kept[kept.length - 1] = { ...over, text: `${over.text} ${text}` };
        else {
          // A line of its own under directions goes on with them only where it reads as their next line: it
          // opens them again, is plain words of how, or the line over it ends open ("… twice daily with") and
          // it tells no story. Another ("printed on 3/4 - the bottom one he gave up") may say anything of any row.
          if (
            lone &&
            !!over &&
            kept.some((one) => hasDirections(one.text)) &&
            strengthIn(text) === null &&
            !startsDirections(text) &&
            !COUNT.test(text) &&
            !isPlain(text) &&
            !(WANTS_NEXT.test(over.text) && !TELLS.test(text))
          ) {
            loose = true;
            looseText.push(text);
          }
          // Where the line over it ends open ("… daily with"), it is their next line, whatever it points at. A
          // comma alone leaves nothing open.
          const another =
            lone &&
            !!over &&
            !WANTS_NEXT.test(over.text.replace(/[\s,]+$/, "")) &&
            kept.some((one) => hasDirections(one.text))
              ? strengthIn(text)
              : null;
          if (another && another !== "open" && strengthOfAnother(text, another)) {
            loose = true;
            looseText.push(text);
          } else kept.push({ text, line });
        }
      }
      wrote = "kept";
    }

    // A table's cells beside the name are its line: "LISINOPRIL TAB" | "10 MG" reads as a label prints it.
    while (kept.length > 1) {
      const next = kept[1]!.text;
      const pure = asStrength(next) !== null || words(next).every((word) => formOf(word) || isRelease(word));
      if (!pure || strengthIn(kept[0]!.text) === "open") break;
      if (strengthIn(kept[0]!.text) && asStrength(next) !== null) break;
      kept.splice(0, 2, { ...kept[0]!, text: `${kept[0]!.text} ${next}` });
    }

    // A dose is how much is taken, which is the strength only when the list gives no other: then it is in doubt.
    const hasStrength = kept.some(({ text }) => strengthIn(text) !== null);
    const doseRead = !hasStrength && doses.some(({ text }) => strengthIn(text) !== null);
    if (doseRead) kept.push(...doses);

    // Directions on the medicine's own line start where its name, strength and form end.
    let parted = false;
    /** A strength written with no unit ("eliquis 5 twice a day"). */
    let bare: string | undefined;
    for (let i = 0; i < kept.length; i++) {
      const { line } = kept[i]!;
      // "Non-VA FISH OIL 1000MG CAP": words before a listed name that stands right at its strength are no part
      // of it.
      const whole = strengthIn(kept[i]!.text);
      if (i === 0 && whole && whole !== "open") {
        const head = kept[i]!.text.slice(0, whole.at).trim().split(/\s+/);
        const from = head.findIndex((_, k) => k > 0 && lists.matchName(head.slice(k).join(" ")) !== null);
        if (from > 0 && lists.matchName(head.slice(0, from).join(" ")) === null && !isName(head.join(" ")))
          kept[i] = { ...kept[i]!, text: `${head.slice(from).join(" ")} ${kept[i]!.text.slice(whole.at)}` };
      }
      // "(1 capsule before breakfast)" at the line's end is said of it as after a mark.
      const text = kept[i]!.text.replace(/\s*\(([^()]*)\)\s*$/, (all: string, inside: string) =>
        startsDirections(inside) || opensVerbless(inside) ? ` - ${inside}` : all,
      );
      const strength = strengthIn(text);
      const marked = afterMark(text);
      const medicine =
        isName(text) ||
        !!marked ||
        !!countAfterName(text) ||
        !!whenAfterName(text) ||
        verbAfterName(text) ||
        (strength && (isGarbled(words(text)[0] ?? "") || startsUnknown(text)));
      if (startsDirections(text) || !medicine) continue;
      let done = false;
      if (marked) {
        if (marked.says === "stopped") said("stopped", false);
        kept.splice(i, 1, { text: marked.head, line });
        if (marked.says === "verb") kept.splice(i + 1, 0, { text: marked.rest, line });
        if (marked.says === "verbless") told.push({ text: marked.rest, line, proven: true });
        if ("asRead" in marked) doubted.add("directions");
        parted = done = true;
      }
      if (done) continue;
      const from = strength && strength !== "open" ? strength.end : (/\s/.exec(text)?.index ?? text.length);
      for (const { index } of text.slice(from).matchAll(/(?:^|[\s,;:|–—-])(?=\p{L})/gu)) {
        const at = from + index;
        const rest = text.slice(at).replace(/^[\s,;:|–—-]+/, "");
        // "nasal spray": a form's own word is no start of directions.
        // After where it goes ("nasal spray", "eye drops") the word is the form, whatever else it may be.
        if (AFTER_SITE.test(text.slice(0, at))) continue;
        if (!startsDirections(rest) || words(rest).every((word) => isNamePart(word))) continue;
        const head = text.slice(0, at).replace(/[\s,;:|–—-]+$/, "");
        kept.splice(i, 1, { text: head, line }, { text: rest, line });
        parted = done = true;
        break;
      }
      // "lisinopril 10mg once a day in the morning": no verb and no mark, and still nothing but how it is taken.
      if (!FILL_FIRST || done || strength === "open" || told.length) continue;
      if (!strength) {
        const counted = countAfterName(text);
        if (counted) {
          kept.splice(i, 1, { text: counted.head, line });
          told.push({ text: counted.rest, line, proven: true });
          bare = counted.strength;
          parted = true;
        }
        // "tylenol if her knee hurts": a listed name, then only when. Its words are how it is taken, in doubt.
        const when = counted ? null : whenAfterName(text);
        if (when) {
          kept.splice(i, 1, { text: when.head, line });
          told.push({ text: when.rest, line, proven: true });
          parted = true;
        }
        continue;
      }
      // What a note says in brackets at the line's end ("(INR 2.4 today)") is no part of how it is taken.
      const tail = text.replace(/\s*\([^()]*\)\s*$/, "");
      let plainly = false;
      for (const { index } of tail.slice(from).matchAll(/(?:^|[\s,;:|–—-])(?=[\p{L}\d])/gu)) {
        const at = from + index;
        const rest = tail.slice(at).replace(/^[\s,;:|–—-]+/, "");
        if (!words(tail.slice(from, at)).every((word) => isNamePart(word))) break;
        // One word is enough where it says how often: "daily", "BID".
        const often = words(rest).length > 1 || !COUNT.test(rest);
        if (!often || !opensVerbless(rest) || !(isPlain(rest) || isPlain(withoutWhatFor(rest)))) continue;
        kept.splice(i, 1, { text: tail.slice(0, at).replace(/[\s,;:|–—-]+$/, ""), line });
        told.push({ text: rest, line, proven: true });
        parted = plainly = true;
        break;
      }
      if (plainly) continue;
      // Filling first: whatever a listed medicine's line says after its strength and form is how it is taken
      // ("w/ supper", "AM", "PO q evening"), shown for the person to see, where it is no number and no label.
      for (const { index } of tail.slice(from).matchAll(/(?:^|[\s,;:|–—-])(?=[\p{L}\d])/gu)) {
        const at = from + index;
        const rest = tail.slice(at).replace(/^[\s,;:|–—-]+/, "");
        const [first] = words(rest);
        if (!first || isNamePart(first) || ROUTE.has(first)) continue;
        const odd =
          strengthIn(rest) !== null ||
          /[:#$]/.test(rest) ||
          SUPPLY.test(rest) ||
          statusOf(rest, true) !== null ||
          isName(rest) ||
          LABEL_WORDS.has(first) ||
          // A form's own words ("chewable tablet", "hr patch") and a day ("finished 11/02/2026") are no directions.
          words(rest).some((word) => !!formOf(word)) ||
          /\d{1,2}\/\d{1,2}/.test(rest);
        if (!odd) {
          kept.splice(i, 1, { text: tail.slice(0, at).replace(/[\s,;:|–—-]+$/, ""), line });
          told.push({ text: rest, line, proven: true });
          // Filled as read; words no list of plain directions has may say anything ("once daily not anymore").
          if (!isPlain(withoutWhatFor(rest))) doubted.add("directions");
          parted = true;
        }
        break;
      }
    }
    // Where the medicine goes is said before its form ("eye drops"), and is no part of its name.
    if (kept[0] && isName(kept[0].text.replace(SITE, "")) && !isName(kept[0].text))
      kept[0] = { ...kept[0], text: kept[0].text.replace(SITE, "") };

    // A time that stood before the medicine is how it is taken where nothing else says how.
    // Before how much ("Breakfast: X 500 mg 2 tablets") it stands first; beside a verb's directions it can't be
    // put in, and the row is in doubt.
    if (timeLeads.length && !kept.some(({ text }) => hasDirections(text))) told.unshift(...timeLeads);
    else if (timeLeads.length) doubted.add("directions");
    // What a column or a label says are directions needs no verb to be read as such, if nothing else ran in.
    let directions: string | undefined;
    if (told.length && !told.some(({ text }) => startsDirections(text))) {
      const whole = told.map(({ text }) => text).join(timed ? ", " : " ");
      const sure = (asDirections(whole) && !directionsEnd(whole, isName)) || isPlain(whole);
      if (sure || FILL_FIRST) directions = whole;
      if (!sure) doubted.add("directions");
    } else kept.push(...told);

    // A parted line has no place of its own, so its block goes by the order of its lines alone.
    const lines = kept.map(({ text, line }) => (parted || !line.box ? { text } : { text, box: line.box }));
    const label = readLabel(lines, lists, today);
    const values: Reading<ListedField>["values"] = {};
    const unsureOf = new Set<ListedField>();
    // A form's word read as a verb ("nasal spray") is no directions beside what a label or a column says.
    const formOnly =
      !!directions &&
      !!label.directions.value &&
      words(label.directions.value).every((word) => isNamePart(word));
    for (const key of LISTED)
      if (key === "directions" && formOnly) continue;
      else if (label[key].unsure) unsureOf.add(key);
      else if (label[key].value) values[key] = label[key].value;
    // "Clonazepam 0.5 mg: 1 tableta en la noche": a small word of the directions is no "LA" after the name.
    if (
      / LA$/.test(values.name ?? "") &&
      !kept.some(({ text }) => /\bLA\b/.test(text) || /\p{L}\s+la\s+\d/iu.test(text))
    )
      values.name = values.name!.slice(0, -3);
    // A line that is a medicine by its shape among medicines: its words are its name, as read, in doubt.
    const shapedHead = rows.some((row) => shaped.has(row)) ? kept[0]?.text.trim() : undefined;
    if (shapedHead && !values.name) {
      values.nameRead = shapedHead;
      unsureOf.delete("name");
      doubted.add("name");
    }
    if (bare && !values.strength && !unsureOf.has("strength")) {
      values.strength = bare;
      doubted.add("strength");
    }
    // By the hour, the day or the gram: the whole of it, where the label's rules stop at the unit or give none.
    const per = STRENGTH_PER.exec(kept[0]?.text ?? "");
    if (per && !unsureOf.has("strength")) values.strength = per[0];
    // "Tablet 40 mg" under a name no list has: the form is no name.
    if (values.nameRead && words(values.nameRead).every((word) => !!formOf(word))) delete values.nameRead;
    if (directions && !values.directions && !unsureOf.has("directions")) values.directions = directions;
    else if (directions) doubted.add("directions");

    // "… daily 90 90": numbers in a row after the directions are how many were sent and for how long.
    if (values.directions) values.directions = values.directions.replace(/(?:\s+\d{1,3}){2,}\s*$/, "");
    // "… 10 mg tablet - Use: Take 1 tablet daily": the label on the medicine's own line is no word of how.
    const named = REASON_LABEL.exec(values.directions ?? "");
    const unnamed = named ? values.directions!.slice(named[0].length) : "";
    if (named && (startsDirections(unnamed) || (opensVerbless(unnamed) && holdsHow(unnamed)))) {
      values.directions = unnamed.trim();
      excused.push(named[0]);
    }
    // "twice daily diabetes": words after the last that says how it is taken, in directions no verb opens,
    // say something else. After a word that wants more ("with applesauce") they are its own.
    if (values.directions && !startsDirections(values.directions)) {
      const last = [...values.directions.matchAll(HOW_STRICT)].at(-1);
      const tail = last ? values.directions.slice(last.index + last[0].length) : "";
      if (
        last &&
        !WANTS_MORE.test(last[0]) &&
        // "1 en ayunas", "2 under the tongue": a small word that joins goes on with how it is taken.
        !/^\s*(?:in|on|of|by|to|as|per|under|into|via|during|while|en|al|a|de|por|bajo|durante|mientras)\s/i.test(
          tail,
        ) &&
        // "mornings only", "daily except Monday": a limit on when goes on with it.
        !/^\s*(?:only|except|but|not|skip|alone|solo|excepto|menos)(?![\p{L}])/iu.test(tail) &&
        !/^\s*(?:for|para)\s/i.test(tail) &&
        !/[,;:()]/.test(tail) &&
        !isWeekdays(tail) &&
        // "one gummy", "2 chews": what is counted, in a word no label's form has.
        !words(tail).some((word) => !!formOf(word) || ROUTES.has(word) || LIST_PLAIN.has(word)) &&
        takeReason(tail, false)
      )
        values.directions = values.directions.slice(0, last.index + last[0].length).trim();
    }
    // "for memory, one at bedtime": what it is for, said before how it is taken, is no part of how. At the
    // end ("one at bedtime for sleep") it stays as printed.
    const led = /^(for|para)\s+([^,;:()–—]{2,60}?)\s*[,;:–—]\s*(\S.*)$/iu.exec(values.directions ?? "");
    if (led && !holdsHow(led[2]!) && (startsDirections(led[3]!) || opensVerbless(led[3]!))) {
      if (takeReason(led[2]!, true, false, true)) {
        values.directions = led[3]!.trim();
        excused.push(led[1]!);
      } else doubted.add("directions");
    }
    if (reasons.length) values.reason = reasons[0]!;
    // But where the directions say that one whole one is taken at a time ("0.5 mg", "1 twice daily"), the dose is
    // the strength of that one; and where they give no amount at all ("10 mg", "PO", "daily"), it is all the page
    // says of how much. A half, a quarter or two leave it in doubt.
    const how = values.directions ?? "";
    if (doseRead && !ONE_TAKEN.test(how) && AMOUNT.test(how)) doubted.add("strength");
    // The name as printed, when the rules found none: for the person to read and type.
    const top = kept[0]?.text ?? "";
    if (!values.name && !unsureOf.has("name") && !values.nameRead) {
      const found = strengthIn(top);
      const at = found && found !== "open" ? found.at : (/\d/.exec(top)?.index ?? top.length);
      const printed = top
        .slice(0, at)
        .split(/\s+/)
        .filter((word, i) => i === 0 || !formOf(word))
        .join(" ")
        .replace(/^[\s,;:–—-]+|[\s,;:–—-]+$/g, "");
      if (/\p{L}{3}/u.test(printed)) values.nameRead = printed;
    }
    // "Zestril (dropped) 10 mg": a name as printed that holds brackets may say anything in them.
    if (!values.name && /[()]/.test(values.nameRead ?? "")) {
      unsure = true;
    }

    // A second strength on a medicine's line: which one it is can't be told. Filling first, the first shows,
    // as it does when the second stands in a cell of its own.
    const twice = lines.some(({ text }) => {
      const first = startsDirections(text) ? null : strengthIn(text);
      return !!first && first !== "open" && strengthIn(text.slice(first.end)) !== null;
    });
    if (twice && !FILL_FIRST) {
      delete values.strength;
      unsureOf.add("strength");
    } else if (twice && values.strength) doubted.add("strength");
    // Two listed names with one strength: a combination says each part's, so this may be a brand beside its
    // generic, which is no name at all.
    const parts = (values.name ?? "").split(/[-/\s]+/).filter((word) => lists.matchName(word) !== null);
    if (parts.length > 1 && values.strength && !isOfTwo(values.strength)) doubted.add("name");
    // Two sets of directions in one block are maybe two medicines'.
    if (lines.filter(({ text }) => startsDirections(text)).length > 1) unsure = true;

    if (cautions.length && values.directions) values.directions += ` ${cautions.join(" ")}`;
    else if (cautions.length && !unsureOf.has("directions")) {
      // With nothing else of how it is taken, the caution is all the page says: as read, and for a look.
      values.directions = cautions.join(" ");
      doubted.add("directions");
    }
    // Words no field took: another medicine's line, or a part of this one that was misread.
    // A microgram however it is printed ("µg", "ug") is the "mcg" the strength has.
    const micro = /mcg/.test(values.strength ?? "")
      ? ["ug", "\u00b5g", "\u03bcg"]
      : /IU/.test(values.strength ?? "")
        ? ["ui"]
        : [];
    const taken = new Set(
      [
        values.name,
        values.nameRead,
        values.strength,
        values.directions,
        directions,
        ...excused,
        ...micro,
      ].flatMap((value) => scanTokens(value ?? "")),
    );
    // "Amlodipne": a word the name was set right from is the name's doubt, and no word left over.
    if (values.name && lists.nearName) {
      const name = foldSearchText(values.name);
      for (const { text } of lines)
        for (const word of text.match(/\p{L}{4,}/gu) ?? []) {
          const [token] = scanTokens(word);
          if (!token || taken.has(token) || foldSearchText(lists.nearName(word) ?? "") !== name) continue;
          taken.add(token);
          excused.push(word);
          doubted.add("name");
        }
    }
    const left = lines.some(
      ({ text }) =>
        !isOtherField(text) &&
        scanTokens(text).some(
          (word) =>
            /\p{L}/u.test(word) &&
            !taken.has(word) &&
            // "Losartán": the name with its accent is the name.
            !taken.has(foldSearchText(word)) &&
            !LABEL_WORDS.has(word) &&
            !formOf(word) &&
            !isRelease(word) &&
            !DEVICES.has(foldSearchText(word)) &&
            !isSalt(word),
        ),
    );
    // A name with nothing beside it may be one a page only mentions.
    const nothingBeside = !values.strength && !values.directions;
    // A mended digit or unit is its value's doubt; one that went into no value is the row's.
    if (swapped.size) {
      const holds = (["name", "strength", "directions"] as const).filter((key) =>
        scanTokens(values[key] ?? "").some((token) => swapped.has(token)),
      );
      if (holds.length) for (const key of holds) doubted.add(key);
      else unsure = true;
    }
    return {
      reading: { values, unsure: [...unsureOf] },
      unsureOf: [...doubted],
      status,
      statusAlone,
      statusRead,
      statusUnread,
      aloneOnly: statusAlone && !stoppedElse,
      ignored,
      excused,
      reasonLines,
      // The rows over the word alone: one is a list's line, more are a card.
      aloneAfter: rows.findIndex((row) => row.cells.length === 1 && BARE_STOPPED.test(row.text)),
      unsure: unsure || left || loose || nothingBeside,
      stray: left || loose,
      strayOnly: (left || loose) && !unsure && !nothingBeside,
      loose,
      looseText,
    };
  };

  /** `head`: the time of day a row stands under, as printed: joined to its `source` only as the rows leave. */
  type Found = ScanRow<ListedField> & {
    head?: string;
    /** The heading that says when the row is taken ("PRN MEDICATIONS"), as printed: its words are in the directions. */
    when?: string;
    last?: true;
    opens?: true;
    after?: true;
    trailed?: true;
    under?: true;
  };
  const found: Found[] = [];
  /** A reason's own line under its medicine, held only to be shown and asked about: a No ticks its row too. */
  const reasonAsked = new Set<string>();
  /** The row the entry before gave, while the lines after it are passed. */
  let rowOver: Found | null = null;
  /** The medicine read last stands at a page's end: its directions must end as directions do. */
  const ended = () => {
    const row = found.at(-1);
    if (row) row.last = true;
    afterEnd = true;
  };
  /** A page's end was passed since the last medicine: the next one opens what follows it. */
  // Set by `ended`, which the checker doesn't follow: so said to be either.
  let afterEnd = false as boolean;
  /** The medicine before took a heading into its directions: this one stands under it. */
  let underTaken = false;
  /** The page each of `found` stands on. */
  const foundOn: number[] = [];
  /** The pages that speak of state outside a status column read whole, or whose order of lines is unproved: none of their rows is sure. */
  const untied = new Map<number, PageDoubt>();
  /** The pages whose unread lines are never an aside, whatever their words. */
  const firm = new Set<number>();
  /** Lines that hold their own page only: the page before ended whole, under a part that lists no medicines. */
  const apart = new Set<string>();
  /**
   * The pages whose unread lines are no lines to ask about either (`lists.ask`): a medicine's end cut off by a
   * page's end, a line in a part that lists no medicines, a time or a day under a medicine, an allergy that
   * names a row.
   */
  const barred = new Set<number>();
  /** The lines under allergies, each with its page: one that names a row's medicine speaks of that row. */
  const allergic: Allergen[] = [];
  const allergens: Allergen[] = known.map(({ page, said }) => ({ page, said }));
  /** The harmless lines that say whose list it is. */
  /** Whose each owned list is, with the line that says so: the same person twice is one. */
  const owners = new Map<string, string>();
  /** The people the pages are labelled as, each with the line that says so: two are two people's lists. */
  const people = new Map<string, string>();
  /** The lines with a medicine somewhere under them: each may head it. */
  const overEntry = new Set<string>();
  /** No row of this page is sure, and why: the line that says a state, or the one no row took. */
  const untie = (page: number, kind: PageDoubt["kind"], ...lines: string[]) => {
    const now = untied.get(page);
    // A state said is the graver: it is what the page is told of.
    const order = ["order", "ask", "aside", "unread", "state"] as const;
    const first = !now || order.indexOf(kind) > order.indexOf(now.kind);
    // Every line that holds the page is kept, whatever kind the page ends as: each is shown over its rows.
    const all = [...(now?.lines ?? []), ...lines.map((line) => line.trim()).filter(Boolean)];
    untied.set(page, {
      kind: first ? kind : now.kind,
      lines: [...new Set(all)],
      ...((kind === "order" || now?.order || now?.kind === "order") && { order: true as const }),
    });
  };
  /** A printed row's words but for what stands in a status column, which is read as that column's. */
  const beside = (row: PageRow, under: Header | null) =>
    under
      ? row.cells
          .filter((_, i) => kindAt(row.places[i]!, under) !== "status")
          .map((cell) => cell.text)
          .join(" ")
      : row.text;
  // Where a list puts how a medicine is taken on a line of its own, that line may be the medicine's over it or
  // the one's under it ("Sig: …" printed first). Only the whole page proves which: every medicine has such a
  // line and none is left over. One medicine without, or one such line no medicine took, and each row may hold
  // its neighbour's directions: none of the page's rows is sure.
  /** Pages with a medicine whose directions stand on a line under its name's. */
  const paired = new Set<number>();
  /** Pages where a medicine has no directions, or a line of directions is no medicine's. */
  const unpaired = new Set<number>();
  /** Lines that tell of a medicine (a strength, how one is taken, a name) and went into no row: shown as not read. */
  const unread: string[] = [];
  /** A column's name alone on its line ("How to take", over a table a cell to a line): it heads, and says nothing. */
  const columnName = (said: string) => HEADS.some(([, pattern]) => pattern.test(words(said).join(" ")));
  const ofMedicine = (said: string) =>
    !columnName(said) && (strengthIn(said) !== null || tellsHow(said) || !!opens(said));
  const tellsHow = (text: string) =>
    [...text.matchAll(/(?:^|[\s,;:|–—-])(?=\p{L})/gu)].some(({ index }) =>
      startsDirections(text.slice(index).replace(/^[\s,;:|–—-]+/, "")),
    );
  let part: Part = "medicines";
  let header: Header | null = null;
  /** A lone "Discontinued" may be the heading of what follows as much as the state of what it stands under. */
  let stoppedBelow = false;
  /** A line over these rows said something of them that no rule read: none of them is sure. */
  let doubtBelow = false;
  /** The entry before was a name and nothing else: maybe the first half of the next one's. */
  let halfAbove = false;
  // "Lisinopril 10 mg tablet, Metformin 500 mg tablet": two medicines on one line are two lines. A combination
  // says its form once, at its end, so a line parts only where the first part says a form of its own.
  const each = (part: string) => !!opens(part) && strengthIn(part) !== null && !startsDirections(part);
  // The same with no comma: "Lisinopril 10 mg tablet Metformin 500 mg tablet". Without a form of its own the
  // first is half of a combination ("Losartan 50 mg Hydrochlorothiazide 12.5 mg tablet"), and the line is one.
  const runOn = (said: string): string[] => {
    const strength = each(said) ? strengthIn(said) : null;
    if (!strength || strength === "open") return [said];
    for (const { index } of said.slice(strength.end).matchAll(/\s+(?=\p{L})/gu)) {
      const at = strength.end + index;
      const head = said.slice(0, at);
      const between = said.slice(strength.end, at);
      if (/[,;]/.test(between) || !words(between).every((word) => isNamePart(word))) break;
      if (words(between).some((word) => formOf(word)) && each(said.slice(at).trim()))
        return [head, ...runOn(said.slice(at).trim())];
    }
    return [said];
  };
  // A field every entry has ("Discontinued:") says nothing where it is empty; with its day under it, it is one
  // line; and once on a page it is a heading.
  const fields = text.lines.filter((line) => STOP_FIELD.test(line.text)).length;
  // A word the line's end cut in two is one word, where the two halves make a listed name, a salt or a plain
  // word of directions and the first half is none: "Hydrochloro-" over "thiazide 25 mg", "bed-" over "time".
  // With no hyphen, only a half that stands alone ("Hydrochlorothia" over "zide").
  const under = (line: ScanLine, i: number) => {
    if (!line.box) return fielded[i + 1]?.box ? undefined : fielded[i + 1];
    const { x, y, height } = line.box;
    return fielded
      .filter(
        ({ box }) =>
          box && box.y > y && box.y - (y + height) < height * 1.5 && Math.abs(box.x - x) < height * 4,
      )
      .sort((a, b) => a.box!.y - b.box!.y)[0];
  };
  // An app's export: a line of column names with commas between, and under it lines parted the same way. Each
  // is read as a table's row.
  const cellsOf = (line: string) => {
    const cells: string[] = [];
    let cell = "";
    let quoted = false;
    for (let i = 0; i < line.length; i++) {
      const letter = line[i]!;
      if (quoted && letter === '"' && line[i + 1] === '"') cell += line[++i];
      else if (letter === '"' && (quoted || !cell.trim())) quoted = !quoted;
      else if (letter === "," && !quoted) {
        cells.push(cell.trim());
        cell = "";
      } else cell += letter;
    }
    return [...cells, cell.trim()];
  };
  const kindsOf = (cells: readonly string[]) =>
    cells.map((cell) => HEADS.find(([, pattern]) => pattern.test(words(cell).join(" ")))?.[0]);
  const commaHead = (line: ScanLine) => {
    if (line.box || line.text.includes("\t")) return null;
    const kinds = kindsOf(cellsOf(line.text));
    const known = kinds.filter(Boolean).length;
    return kinds.length >= 3 && kinds.includes("name") && known * 2 >= kinds.length ? kinds : null;
  };
  // The header's columns hold to the page's end or the next line with no comma. A line with a cell short has
  // an empty one at its end; one with cells over has a comma in its directions, which are put together again.
  let columns: ReturnType<typeof kindsOf> | null = null;
  const tabbed = text.lines.map((line): ScanLine => {
    const head = commaHead(line);
    if (head) columns = head;
    else if (line.box || !line.text.includes(",")) columns = null;
    if (!columns) return line;
    const cells = cellsOf(line.text);
    const over = cells.length - columns.length;
    const how = columns.indexOf("directions");
    if (over > 0 && how >= 0) cells.splice(how, over + 1, cells.slice(how, how + over + 1).join(", "));
    return { ...line, text: cells.join("\t") };
  });
  // "Medicine: Lisinopril Dose: 10 mg When: every morning": a form's fields on one line are a line each, the
  // medicine's first.
  const fielded = tabbed.flatMap((line): ScanLine[] => {
    const labels = [...line.text.matchAll(FIELD_LABELS)];
    if (labels.length < 2 || labels[0]!.index !== 0 || !NAME_LABEL.test(line.text)) return [line];
    return labels.map((label, i) => {
      const from = label.index + (label[0].length - label[0].trimStart().length);
      const part = line.text.slice(from, labels[i + 1]?.index ?? line.text.length).trim();
      if (!line.box) return { ...line, text: part };
      const wide = line.box.width / line.text.length;
      return {
        ...line,
        text: part,
        box: { ...line.box, x: line.box.x + from * wide, width: part.length * wide },
      };
    });
  });
  const joined = new Set<ScanLine>();
  const whole = fielded.flatMap((line, i): ScanLine[] => {
    if (joined.has(line)) return [];
    const cut = /(\p{L}{2,})(-?)\s*$/u.exec(line.text);
    const next = cut ? under(line, i) : undefined;
    const first = next ? /^\s*(\p{L}+)/u.exec(next.text)?.[1] : undefined;
    if (!cut || !next || !first || joined.has(next)) return [line];
    const [, half, hyphen] = cut;
    const word = half! + first;
    const made =
      lists.matchName(word) !== null ||
      (!!hyphen && (isSalt(word) || DIRECTIONS_WORDS.has(foldSearchText(word))));
    const apart = lists.matchName(half!) !== null || DIRECTIONS_WORDS.has(foldSearchText(half!));
    if (!made || apart || !(hyphen || !/\s/.test(line.text.trim()))) return [line];
    joined.add(next);
    return [{ ...line, text: line.text.slice(0, cut.index) + half! + next.text.trimStart() }];
  });
  const lines: ScanLine[] = [];
  for (let i = 0; i < whole.length; i++) {
    const line = whole[i]!;
    const next = whole[i + 1];
    if (!STOP_HEAD.test(line.text)) lines.push(line);
    else if (next && A_DAY.test(next.text)) {
      lines.push({ ...line, text: `${line.text.replace(/\s*:\s*$/, "")} ${next.text.trim()}` });
      i++;
    } else if (fields < 2) lines.push(line);
  }
  const parted = lines.flatMap((line): ScanLine[] => {
    // "apixaban 2.5 mg twice daily, digoxin 0.125 mg every other day, and …": a sentence's list, each with
    // its own strength and more said after it, or the first with its form.
    let parts = line.text
      .replace(/[\s,;.]+$/, "")
      .split(/\s*[;,]\s+(?:(?:and|y)\s+)?/)
      .map((part) => part.replace(/^(?:and|y)\s+/i, ""));
    const more = (part: string) => {
      const strength = strengthIn(part);
      return !!strength && strength !== "open" && /\p{L}/u.test(part.slice(strength.end));
    };
    const listed = words(parts[0]!).some((word) => formOf(word)) || parts.every(more);
    if (parts.length < 2 || !parts.every(each) || !listed) {
      parts = runOn(line.text);
      if (parts.length < 2) return [line];
    }
    let from = 0;
    return parts.map((part) => {
      const at = line.text.indexOf(part, from);
      from = at + part.length;
      if (!line.box) return { ...line, text: part };
      const wide = line.box.width / line.text.length;
      return {
        ...line,
        text: part,
        box: { ...line.box, x: line.box.x + at * wide, width: part.length * wide },
      };
    });
  });
  const rows = pageRows({ lines: parted }, opens);
  // A table of the person's own making: its top row's words are nobody's, and still it is a header where one
  // column under it is mostly medicines. That column is the name's, one mostly strengths the strength's, and a
  // column mostly saying how much or when is how it is taken; the rest aren't read.
  const guessed = new Map<PageRow, Header>();
  rows.forEach((row, at) => {
    if (row.cells.length < 3 || headerOf(row) || headingOf(row) !== null) return;
    if (
      row.cells.some((cell) => /\d{2}|:/.test(cell.text) || words(cell.text).length > 4 || isName(cell.text))
    )
      return;
    const draft: Header = row.cells.map((cell, i) => ({ place: row.places[i]!, kind: "unknown" as const }));
    const under: PageRow[] = [];
    for (const below of rows.slice(at + 1, at + 40)) {
      if (below.cells.length < 2) break;
      under.push(below);
    }
    if (under.length < 2) return;
    const count = (is: (text: string) => boolean) =>
      draft.map(
        (head) =>
          under.filter((below) =>
            below.cells.some((cell, i) => headAt(below.places[i]!, draft) === head && is(cell.text)),
          ).length,
      );
    const names = count((text) => isName(text) && strengthIn(text) === null);
    const strengths = count((text) => strengthIn(text) !== null && words(text).length <= 3);
    const hows = count((text) => BARE_COUNT.test(text) || opensVerbless(text) || startsDirections(text));
    const filled = count((text) => /[\p{L}\d]/u.test(text));
    const states = count((text) => statusOf(text, true) !== null);
    const name = names.findIndex((n) => n >= 2 && n * 5 >= under.length * 3);
    if (name < 0) return;
    const strength = strengths.findIndex((n, i) => i !== name && n * 2 >= under.length);
    guessed.set(
      row,
      draft.map((head, i) => {
        const said = words(row.cells[i]!.text).join(" ");
        const known = HEADS.find(([, pattern]) => pattern.test(said))?.[0];
        if (i === name) return { ...head, kind: "name" as const };
        if (i === strength) return { ...head, kind: "strength" as const };
        if (known) return { ...head, kind: known };
        // A column that mostly answers whether it is still taken ("yes", "stopped") is the state's.
        if (filled[i]! > 0 && states[i]! * 2 > filled[i]!) return { ...head, kind: "status" as const };
        const told = filled[i]! > 0 && hows[i]! * 2 > filled[i]!;
        return told ? { ...head, kind: "directions" as const, over: row.cells[i]!.text.trim() } : head;
      }),
    );
  });
  const tableOf = (row: PageRow): Header | null => headerOf(row) ?? guessed.get(row) ?? null;
  /** The page of a PDF a printed row is on; a photo or pasted text is one page. */
  const pageOf = (row: PageRow | undefined) => row?.cells[0]?.page ?? 0;
  /** A listed name and nothing else: no strength, no form, no directions. */
  const bareName = (row: PageRow | undefined) => {
    const said = clean(row?.text ?? "");
    return (
      isName(said) &&
      !afterMark(said) &&
      strengthIn(said) === null &&
      !words(said).some((word) => formOf(word))
    );
  };
  /** Whether the row opens with a strength, or with only its form before it ("Tablet 40 mg"). */
  const strengthFirst = (row: PageRow | undefined) => {
    const strength = strengthIn(row?.text ?? "");
    return (
      !!strength &&
      strength !== "open" &&
      words((row?.text ?? "").slice(0, strength.at)).every((word) => !!formOf(word))
    );
  };
  // A name no list has is an entry of its own in two places: alone on its line over its strength (or the
  // medicine above would take that strength), and as one word in a run of bare names ("Lisinopril" /
  // "Zorvatrx" / "Metformin"). A salt under its name is neither ("Metformin" over "Hydrochloride").
  const unknownAt = new Set<PageRow>();
  rows.forEach((row, i) => {
    const said = words(clean(row.text));
    const strange =
      said.length > 0 &&
      said.every((word) => isGarbled(word) && !isNamePart(word)) &&
      lists.matchName(clean(row.text)) === null &&
      headingOf(row) === null;
    const above = rows[i - 1];
    const overStrength = said.length <= 3 && strengthFirst(rows[i + 1]);
    const amongNames =
      said.length === 1 &&
      said[0].length >= 5 &&
      !!above &&
      (unknownAt.has(above) ? !strengthFirst(row) : bareName(above) && !strengthFirst(rows[i + 1]));
    if (strange && (overStrength || amongNames)) unknownAt.add(row);
  });
  // A listed name alone straight under a medicine's own line, with no strength of its own, is that medicine's
  // other name ("Furosemide 20 mg tablet" over "Lasix"): its words stay on it.
  const brandAt = new Set(
    rows.filter((row, i) => {
      const above = clean(rows[i - 1]?.text ?? "");
      return bareName(row) && !!opens(above) && strengthIn(above) !== null && !strengthFirst(rows[i + 1]);
    }),
  );
  // A sentence that names a listed medicine, on a page that lists medicines, is said of that one and is no line
  // of the entry over it: what was stopped, or what is taken, with the strength and the how or when it says
  // right after the name. On a page that is no list (a visit's summary, a letter of prose) a sentence is a
  // mention, and stays unread; a word no list has is never a medicine by a sentence.
  type Aside = { name: string; stopped: boolean; strength?: string; directions?: string };
  /** Null: a sentence that says it of no medicine ("We are not starting warfarin yet"), and is nobody's line. */
  const asides = new Map<PageRow, Aside | null>();
  const denied = new Map<PageRow, string>();
  /**
   * Sentences that say more than their one medicine's state: they name another listed medicine ("now on losartan
   * in place of the lisinopril"), or go on in words of change or of pointing. Such a line is no harmless kind.
   */
  const loud = new Set<PageRow>();
  const key = (name: string) => medicineKey(name, lists.genericOf);
  const saysMore = (rest: string, name: string, change: boolean) =>
    (change && (saysChange(rest) || POINTS.test(rest) || TELLS.test(rest))) ||
    words(rest).some((word) => {
      const other = lists.matchName(word);
      return other !== null && key(other) !== key(name);
    });
  const listing =
    rows.filter((row) => {
      const first = clean(row.cells.find((cell) => /\p{L}/u.test(cell.text))?.text ?? "");
      return (
        !!opens(first) && (strengthIn(row.text) !== null || !!afterMark(first) || !!countAfterName(first))
      );
    }).length >= 2;
  for (const row of listing ? rows : []) {
    const said = row.cells.length === 1 ? row.text.replace(LEAD, "") : "";
    const stop = STOP_OF.exec(said);
    const told = stop ?? START_OF.exec(said);
    if (!told || opens(said) || startsUnknown(clean(said))) continue;
    // A line of directions that names another medicine ("Take 1 daily while taking aspirin") is its own
    // medicine's.
    if (startsDirections(said) || opensVerbless(said)) continue;
    const after = said.slice(told.index + told[0].length);
    const named = words(after).slice(0, 2);
    const two = lists.matchName(named.join(" "));
    const name = two ?? lists.matchName(named[0] ?? "");
    if (!name) continue;
    // What the line says beside its verb and its medicine's name.
    const beyond = after.replace(new RegExp(`^\\P{L}*(?:\\p{L}+\\P{L}+){${two ? 1 : 0}}\\p{L}+`, "u"), "");
    if (DENIED.test(said.slice(0, told.index))) {
      asides.set(row, null);
      denied.set(row, name);
      if (saysMore(beyond, name, true)) loud.add(row);
      continue;
    }
    if (stop) {
      asides.set(row, { name, stopped: true });
      // A stop is itself a change: only another medicine named beside it says more.
      if (saysMore(`${said.slice(0, told.index)} ${beyond}`, name, false)) loud.add(row);
      continue;
    }
    if (saysMore(`${said.slice(0, told.index)} ${beyond}`, name, false) || saysChange(beyond)) loud.add(row);
    const tail = beyond.replace(/[\s.]+$/, "");
    const strength = strengthIn(tail);
    const dosed =
      strength && strength !== "open" && !/\p{L}/u.test(tail.slice(0, strength.at)) ? strength : null;
    const how = tail.slice(dosed ? dosed.end : 0).replace(/^[\s,;:–—-]+/, "");
    asides.set(row, {
      name,
      stopped: false,
      ...(dosed && { strength: dosed.text }),
      ...((opensVerbless(how) || startsDirections(how)) && { directions: how }),
    });
  }
  // A typed table's top line whose last column asks whether the medicine is held ("…    On hold"): the rows
  // under it answer that at their end.
  {
    let held = false;
    for (const row of rows) {
      const heads = row.cells.length === 1 ? row.text.trim().split(/\s{2,}/) : [];
      const kinds = heads.map(
        (head) => HEADS.find(([, pattern]) => pattern.test(words(head).join(" ")))?.[0],
      );
      if (kinds.length >= 3 && kinds.includes("name") && kinds.filter(Boolean).length * 2 >= kinds.length) {
        held = kinds.at(-1) === "stopped";
        typedTops.set(row, heads.filter((_, i) => !kinds[i]).join(" "));
      } else if (tableOf(row) || headingOf(row) !== null) held = false;
      else if (held) heldEnd.add(row);
    }
  }
  // Under the heading of a part that lists no medications, every row is that part's.
  const outside = new Set<PageRow>();
  {
    let header: Header | null = null;
    for (const row of rows) {
      const table = tableOf(row);
      if (table || headingOf(row) !== null) {
        header = table;
        continue;
      }
      if (!header?.some(({ kind }) => kind === "name")) continue;
      const kinds = row.cells.map((cell, i) =>
        /[\p{L}\d]/u.test(cell.text) ? kindAt(row.places[i]!, header!) : undefined,
      );
      const told = kinds.some(
        (kind) => kind && kind !== "name" && kind !== "unread" && kind !== "route" && kind !== "unknown",
      );
      const at = kinds.indexOf("name");
      if (told && at >= 0 && /\p{L}{3}/u.test(row.cells[at]!.text) && !startsDirections(row.cells[at]!.text))
        tabled.add(row);
    }
  }
  // Where a run of one-line entries is mostly medicines, a line of the same shape among them is one too, though
  // no list has its name and it says no strength: "Joint Support Complex 2 tablets daily". Filled as read, in
  // doubt. A missing row is typed whole and nobody sees it is missing; a doubtful one is unticked.
  {
    const plainly = (row: PageRow) =>
      row.cells.length === 1 &&
      headingOf(row) === null &&
      (!!opens(row.text) || startsUnknown(clean(row.text.replace(STOP_LEAD, ""))));
    const like = (row: PageRow) =>
      row.cells.length === 1 &&
      headingOf(row) === null &&
      !asides.has(row) &&
      // A line whose first number is a whole date says when, not how many ("PICKUP RECEIPT 12/18/2026").
      !/^\D*\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}(?!\d)/.test(row.text) &&
      (!!countSplit(clean(row.text)) || !!howSplit(clean(row.text)) || !!markSplit(clean(row.text)));
    const mark = (run: readonly PageRow[], most: (medicines: number, others: number) => boolean) => {
      const medicines = run.filter(plainly);
      const others = run.filter((row) => !plainly(row));
      if (medicines.length < 2 || !most(medicines.length, others.length)) return;
      for (const row of others) shaped.add(row);
      // One that opens by a form's word too ("… 2 tablets daily") is parted the same way.
      for (const row of run) if (like(row)) shapedText.add(clean(row.text));
    };
    // Lines one under the other: as many medicines as others. Over a whole part of the page, past lines that
    // are no entry (a sender's name in a thread of messages): more medicines than others.
    let run: PageRow[] = [];
    let all: PageRow[] = [];
    for (const row of rows) {
      const one = plainly(row) || like(row);
      if (one) {
        run.push(row);
        all.push(row);
      } else {
        mark(run, (medicines, others) => medicines >= others);
        run = [];
      }
      if (!one && (headingOf(row) !== null || tableOf(row) !== null)) {
        mark(all, (medicines, others) => medicines > others);
        all = [];
      }
    }
    mark(run, (medicines, others) => medicines >= others);
    mark(all, (medicines, others) => medicines > others);
  }
  let listless = false;
  for (const row of rows) {
    const heading = tableOf(row) ? "medicines" : headingOf(row);
    if (heading) listless = heading === "other";
    else if (listless) outside.add(row);
  }
  const bareStops = rows.filter((row) => row.cells.length === 1 && BARE_STOPPED.test(row.text)).length;
  {
    const isTime = (row: PageRow) =>
      row.cells.length === 1 && TIME_HEAD.test(words(row.text.replace(/:\s*$/, "")).join(" "));
    for (const page of new Set(rows.map(pageOf))) {
      const here = rows.filter((row) => pageOf(row) === page);
      const times = here.filter(isTime);
      // Not `starts`: that one keeps count of the line before.
      const first = here.findIndex((row) => row.cells.length === 1 && !!opens(row.text));
      // A time under a medicine that says nothing of how it is taken may be that medicine's own.
      const told = (row: PageRow | undefined) => {
        if (!row || isTime(row)) return true;
        return /\d\s*(?:mg|mcg|g|ml|units?|iu|meq|%)(?![\p{L}\d]).*[\p{L}\d]/iu.test(row.text);
      };
      if (
        times.length >= 2 &&
        first >= 0 &&
        here.indexOf(times[0]!) < first &&
        times.slice(1).every((row) => told(here[here.indexOf(row) - 1]))
      )
        for (const row of times) timeHeads.add(row);
    }
  }
  {
    for (const page of new Set(rows.map(pageOf))) {
      const here = rows.filter((row) => pageOf(row) === page);
      for (const [at, row] of here.entries()) {
        if (row.cells.length !== 1 || !/^\W*\p{Lu}/u.test(row.text) || !onlyWhen(row.text)) continue;
        // Not `starts`: that one keeps count of the line before.
        const opening = (other: PageRow | undefined) =>
          !!other && other.cells.length === 1 && !!opens(other.text);
        // Straight over a medicine's own line: over a table's top, or the last line of a part, it is unread.
        if (!opening(here[at + 1])) continue;
        const said = words(row.text.replace(IF_NEEDED, " prn "));
        // "Take weekly", "Take as needed": said of the medicine over it, unless it names medicines.
        if (
          /^\W*(?:take|tomar?|use|usar?)(?![\p{L}])/iu.test(row.text) &&
          !said.some((word) => WHEN_NOUN.has(word))
        )
          continue;
        // A day of the week over rows stays unread: which day's medicines they are is for a look.
        if (said.some((word) => WEEKDAYS.has(word.replace(/s$/, "")))) continue;
        // Under a medicine, "As needed" or "Weekly" may be said of that one, in capitals too. A heading for
        // sure: over the page's first medicine, or with a colon or a word for medicines.
        const sure =
          !here.slice(0, at).some(opening) ||
          /:\s*$/.test(row.text) ||
          said.some((word) => WHEN_NOUN.has(word));
        if (!sure) continue;
        const adds = said
          .filter((word) => !WHEN_FILLER.has(word) && !WHEN_PLAIN.has(word))
          .join(" ")
          .replace(/\bprn\b/g, "as needed");
        whenHeads.set(row, adds);
      }
    }
  }
  // A medicine or a kind of one under the allergies' own name ("ALLERGIES" over "statins", "Codeine - nausea"),
  // wherever they stand: with no page between, a line there is read as one more line of the medicine over them. It
  // only holds rows: whether that line is an allergy or the end of some directions, it frees none.
  let underAllergies = false;
  /** Every line that says what someone is allergic to. */
  const allergyLines: (Allergen & { items: string })[] = [];
  /** Every line under that heading. */
  const pastHeading = new Set<PageRow>();
  /** The part that lists no medicines a page's lines stand after, where the page before named it. */
  const pastPart = new Map<PageRow, PartKind>();
  let lastPart: { page: number; kind: PartKind } | null = null;
  for (const [at, head] of rows.entries()) {
    if (!ALLERGIES_ALONE.test(head.text) || NO_ALLERGY.test(head.text)) continue;
    const above = at > 0 ? rows[at - 1]!.text : "";
    if (at > 0 && (!endsWhole(above) || /[,;:&+([{/–—-]\s*$/.test(above))) continue;
    const end = rows.findIndex(
      (row, i) =>
        i > at &&
        (pageOf(row) !== pageOf(head) ||
          pageNote(row.text) ||
          /^(?:medicines|other)$/.test(headingOf(row) ?? "")),
    );
    const block = rows.slice(at + 1, end < 0 ? undefined : end);
    const saysNone = (row: PageRow) => NO_ALLERGY.test(row.text) || isNoneKnown(row.text);
    const isPlainAllergy = (row: PageRow) =>
      row.cells.length === 1 &&
      strengthIn(row.text) === null &&
      // "Morphine sulfate": the salt is the medicine's.
      isWholeAllergy(row.text, (word) => listed(word) || isSaltOrSpelledRelease(foldSearchText(word)));
    // "Benadryl - itching" may be a medicine that is taken and what for: a medicine is an allergy's by a reaction no
    // medicine is taken for, or as one of the kinds people are allergic to.
    const isSurely = (row: PageRow) => {
      const all = words(row.text);
      const first = all[0] ?? "";
      const name = lists.matchName(first);
      const parts = name ? key(name).split("-") : [];
      if (parts.some((part) => isTakenForAllergy(part))) return false;
      if (all.some((word) => word === "cough") && allergyClassMembers("opioids").has(parts[0] ?? ""))
        return false;
      return (
        !name ||
        isAllergenWord(first) ||
        all.some((word) =>
          /^(?:rash|hives?|anaphyla|angioedema|reaction|intoleran|allerg|blister)/.test(word),
        ) ||
        parts.some(isAllergyKindMember)
      );
    };
    if (block.length === 1 && saysNone(block[0]!)) sureAllergy.add(block[0]!);
    else if (block.length > 0 && block.every(isPlainAllergy) && !block.some(saysNone) && block.some(isSurely))
      for (const row of block) sureAllergy.add(row);
  }
  for (const row of rows) {
    if (underAllergies) pastHeading.add(row);
    const names = headingOf(row);
    // What the part's own line says after its name counts as a line under it: "Allergies: Rocephin - hives".
    const listing = names === "allergies" ? ALLERGY_LABEL.exec(row.text)?.[1] : underAllergies && !names;
    if (listing && strengthIn(row.text) === null && !pageNote(row.text) && !NO_ALLERGY.test(row.text))
      allergyLines.push({ page: pageOf(row), said: row.text, items: listing === true ? row.text : listing });
    if (names === "other" || names === "allergies")
      lastPart = { page: pageOf(row), kind: partKind(row.text) };
    else if (strengthIn(row.text) !== null) lastPart = null;
    else if (lastPart && lastPart.page !== pageOf(row)) pastPart.set(row, lastPart.kind);
    if (
      underAllergies &&
      strengthIn(row.text) === null &&
      // One surely of the part holds no page, so what it is of is asked whatever it names ("Fish - hives").
      (sureAllergy.has(row) || allergyClassMembers(row.text).size > 0 || words(row.text).some(listed))
    )
      allergens.push({ page: pageOf(row), said: row.text });
    else {
      const kind = headingOf(row);
      if (kind) underAllergies = kind === "allergies";
      else if (strengthIn(row.text) !== null) underAllergies = false;
    }
  }
  /** What a medicine's line says after its strength. */
  const afterStrength = (text: string) => {
    const strength = strengthIn(text);
    return strength && strength !== "open" ? text.slice(strength.end) : "";
  };
  /**
   * Surely says when or how often it is taken. "1 tablet for 10 days" doesn't, and neither what it is for
   * ("for morning sickness") nor a limit ("not more than 2 a day") says it.
   */
  const saysOften = (full: string) => {
    const text = full.replace(
      /(?<![\p{L}])(?:for|para|not|don['’]?t|no|max(?:imum)?|m[aá]ximo|up to|hasta)(?![\p{L}]).*$/iu,
      "",
    );
    return (
      holdsHow(text) &&
      /(?<![\p{L}\d])(?:daily|nightly|weekly|monthly|hourly|once|twice|times|\d\s?x|mornings?|afternoons?|evenings?|bedtime|night|noon|breakfast|lunch|dinner|supper|meals?|needed|prn|bid|tid|qid|q\s?(?:d|hs|od|am|pm|h)|q\s?\d+\s?\p{L}*|(?:\d{1,2}\s?)?(?:am|pm)|(?:mon|tues|wednes|thurs|fri|satur|sun)days?|(?:every|each|a|an|per)\s+(?:other\s+|(?:\d+|two|three|four|six|eight|twelve)(?:\s*(?:[-–]|to)\s*(?:\d+|two|three|four|six|eight|twelve))?\s+)?(?:days?|nights?|hours?|hrs?|weeks?|months?)|diari\p{L}*|vez|veces|noche|ma[ñn]anas?|tardes?|acostarse|dormir|comidas?|desayuno|almuerzo|cena|necesari\p{L}*|todos los d[ií]as|(?:cada|al|por|a la)\s+(?:(?:\d+|dos|tres|cuatro|seis|ocho|doce)\s+)?(?:d[ií]as?|horas?|semanas?|mes(?:es)?))(?![\p{L}])/iu.test(
        text,
      )
    );
  };
  /** Known to say nothing of when: no word, how many ("take 1 tablet by mouth") or its form. */
  const wantsOften = (text: string) =>
    words(text).every(
      (word) =>
        /^\d+$/.test(word) ||
        formOf(word) ||
        /^(?:take|by|mouth|oral|orally|po|tome|tomar|por|v[ií]a|boca|half|one|two|una?|dos|media|er|xr|sr|dr|ec|xl|hcl|extended|delayed|release)$/.test(
          word,
        ),
    );
  const entries = pageEntries(rows, starts, alone, (row) => pageNote(row.text));
  for (const page of new Set(rows.map(pageOf))) {
    const often = rows.filter(
      (row) => pageOf(row) === page && row.cells.length === 1 && OFTEN_ALONE.test(row.text.trim()),
    );
    if (!often.length) continue;
    // A count written as a sum ("3/day", "1-0-1"), which may pass for the strength's end.
    const SUM = /\d\s*x?\s*\/\s*(?:day|d[ií]a|d)(?![\p{L}])|(?<![\d-])\d-\d-\d(?![\d-])/iu;
    // Every medicine of the page must be of one of three kinds, or none of its lines is given out: one that says when
    // on its own line, one whose next line is how often alone and all there is of it, or one whose own lines under it
    // open directions that say when.
    const under: PageRow[] = [];
    const isPlain = entries.every((one) => {
      if (!("entry" in one) || pageOf(one.entry[0]) !== page) return true;
      const [over, next, ...more] = one.entry;
      const strength = strengthIn(over!.text);
      const before = strength && strength !== "open" ? over!.text.slice(0, strength.at) : "";
      // Where the strength ends isn't known ("500 mg - BD"), so neither is what follows it.
      if (strength === "open") return false;
      if (SUM.test(over!.text) || holdsHow(before)) return false;
      const how = afterStrength(over!.text);
      if (saysOften(how)) return true;
      if (!next || !wantsOften(how)) return false;
      if (!often.includes(next))
        return startsDirections(next.text) && saysOften([next, ...more].map(({ text }) => text).join(" "));
      // Straight under it, with no heading between them.
      if (strength === null || rows.indexOf(next) !== rows.indexOf(over!) + 1) return false;
      // "At bedtime:", or with a dash, heads what is under it, and so may "AT BEDTIME" where the medicine isn't printed in capitals.
      if (/[:–—-]\s*$/.test(next.text)) return false;
      if (/\p{Lu}{5}/u.test(next.text) && /\p{Ll}{3}/u.test(over!.text)) return false;
      // So may a page's last line head the next page's first medicine, where that one doesn't say when itself.
      // No medicine starts under it on its page: whatever stands there ("Page 1 of 2", a rule, a phone) is the foot.
      const at = rows.indexOf(next);
      const starting = entries.flatMap((other) => ("entry" in other ? [other.entry] : []));
      const later = starting.filter(([top]) => rows.indexOf(top!) > at);
      const [first] = later;
      if (first && pageOf(first[0]) !== page) {
        const [top, ...rest] = first;
        if (!saysOften([afterStrength(top!.text), ...rest.map(({ text }) => text)].join(" "))) return false;
      }
      under.push(next);
      return more.every(({ text }) => !holdsHow(text) && !/\d/.test(text));
    });
    if (isPlain && under.length === often.length) for (const row of under) oftenUnder.add(row);
  }
  {
    // On any page after it: a page's last line may head the next page's first medicine.
    let under = false;
    for (const row of [...rows].reverse()) {
      if (under)
        for (const text of [row.text, ...row.cells.map((cell) => cell.text)]) overEntry.add(text.trim());
      if (starts(row)) under = true;
    }
  }
  /** Whether a medicine comes next, before any heading. */
  const entryFollows = (at: number) => {
    for (const next of entries.slice(at + 1)) {
      if ("entry" in next) return true;
      if (tableOf(next.other) || headingOf(next.other) !== null) return false;
    }
    return false;
  };
  /** The time of day that heads the part of the page a row is in, as printed: shown with the row, never a value. */
  let headTime: string | null = null;
  /**
   * The heading that says when a row stands under ("PRN medications", "Weekly"), as printed, and what it says
   * (`adds`). It is shown with the row's line and never written into its directions: where a part of the page
   * ends no rule can prove (the next part's heading may read as the end of the medicine over it: "Eye drops",
   * "Every day", "2 times a day:"), so a row under it stands as printed and waits, unless it says so itself.
   */
  let headWhen: { adds: string; text: string } | null = null;
  /**
   * Where the page stands: under a medicine, or under a page's note that cut one off ("Page 1 of 2" between a
   * medicine and the rest of its directions). The line after such a cut may go on with the medicine over it.
   */
  let stands: Watch | null = null;
  const met = new Set<string>();
  /** The page the part in hand was opened on. */
  let partPage = 0;
  for (const [at, one] of entries.entries()) {
    if ("other" in one) {
      // After a medicine, a page's end (its note, or the next page's first line) may have cut the medicine from
      // the rest of its lines. From there to the next medicine only what is PROVED a page's own is let by: a
      // note, a number to call, a rule, a date under its label, a table's top, its columns' names, a heading
      // alone on its line, a heading with its label and what it says ("Allergies: Penicillin"), and any line
      // the pages have held before (a clinic's name on every top). Any other line may be what was cut off,
      // under whatever heading it stands: a date ("… daily until" / "12/27/2026"), a line that opens as a
      // heading does ("appointment on 12/27"), a line under "Allergies" ("for 7 days"). It costs a list whose
      // last page holds its allergies a look; it never lets a medicine by without its end.
      const lineText = one.other.text;
      const known = foldSearchText(lineText.trim());
      const again = met.has(known);
      met.add(known);
      const note = pageNote(lineText);
      const kindHere = headingOf(one.other);
      const own =
        note ||
        again ||
        !!tableOf(one.other) ||
        typedTops.has(one.other) ||
        // One column's name alone is no table's top ("… 3 times a day for 10" / "days").
        (columnName(lineText) && words(lineText).length > 1) ||
        reachOnly(lineText, listed) ||
        !/\p{L}{2}|\d/u.test(lineText) ||
        /^\s*(?:date|fecha)\s*:?\s*\d{1,4}[/.-]\d{1,2}[/.-]\d{1,4}\s*$/iu.test(lineText) ||
        // A heading alone: one over medicines, or one or two words ("Allergies", "Past appointments:"). More
        // words may be the end of a sentence ("surgery on Friday").
        (kindHere !== null &&
          /^[\p{L}\s]+:?\s*$/u.test(lineText) &&
          // In a small letter it may be a sentence's last word ("… with your current" / "medications").
          !/^\s*\p{Ll}/u.test(lineText) &&
          (kindHere === "medicines" || words(lineText).length <= 2)) ||
        (kindHere !== null && /^[\p{L}\s]+:\s*\S/u.test(lineText)) ||
        // "Allergies and Reactions": the whole heading, however many words.
        (ALLERGIES_ALONE.test(lineText) && !/^\s*\p{Ll}/u.test(lineText));
      // On one page too: the first line under a medicine whose directions end on no word directions end on, and
      // that isn't proved the page's own, may be their end ("… daily until test" / "results are back"), however
      // it reads. It is an unread line, it opens no part of the page, and the medicine waits.
      const unfinished = rowOver?.reading.values.directions;
      const broke =
        !!rowOver &&
        "entry" in (entries[at - 1] ?? {}) &&
        (!own || kindHere === "other") &&
        !!unfinished &&
        !endsWhole(unfinished);
      // A line that is no page's note stands straight under the medicine and may go on from it: its directions
      // must end whole. A line that opens with a capital its page need not have given it ("Allergies:
      // Penicillin", "Questions? Call …"), or holds a number to call, starts anew.
      const anew =
        /\d{3}[-.\s]\d{4}(?!\d)/.test(lineText) ||
        (/^\W*\p{Lu}/u.test(lineText) && (/\p{Ll}/u.test(lineText) || /\p{Ll}/u.test(unfinished ?? "")));
      if (rowOver && "entry" in (entries[at - 1] ?? {}) && !note && !anew) rowOver.trailed = true;
      let cut = false;
      /** The line goes on a part that lists no medicines, past its page's end ("Hypertension" under "Conditions"). */
      let carried = false;
      /** Every word of the line is known to be of the part it stands under. */
      let partsOwn = false;
      if (stands) {
        let watch: Watch = stands;
        if (note || pageOf(one.other) !== watch.page) {
          watch = { ...watch, cut: true };
          // A page's number, or the next page itself: a note about the supply under a medicine ends no page.
          if (PAGE_NUMBER.test(lineText) || pageOf(one.other) !== watch.page) ended();
        }
        // A remark under the medicine on its own page ends nothing: the page's end is still to come. Past it, any
        // line may be the medicine's end, or speak of the page before ("Per sliding scale", "Wrong patient"). It
        // leaves that page's rows alone only under the name of a part that lists no medicines, where every word of
        // it is known to be that part's ("Allergies" over "Penicillin").
        if (!own && watch.cut) {
          const whole = endsWhole(found.at(-1)?.reading.values.directions ?? "");
          partsOwn = !!watch.parted && isOf(watch.parted, lineText);
          cut = !whole || !partsOwn;
        }
        const partsOn = partsOwn && !cut;
        // With no medicine anywhere under it, it is that part's ("Hypertension"). Over one it may head that
        // medicine's list ("Sam Example"): it speaks for its own page's rows, and never for the page before.
        carried = partsOn && !overEntry.has(lineText.trim());
        if (partsOn && !carried) apart.add(lineText.trim());
        // The name of a part that lists no medicines, alone on its line: what stands under it is that part's,
        // on this page and on the next ("Conditions" over "Diabetes", then "Hypertension" past the page's end).
        if (own && !note && !broke && (kindHere === "other" || kindHere === "allergies"))
          watch = {
            ...watch,
            parted: { kind: partKind(lineText), past: watch.cut },
          };
        stands = watch;
      }
      // A part that lists no medicines ends with its page: the next page's first line is no allergy for
      // standing after one ("Sam Example" over another person's list).
      const inPart = part === "medicines" || partPage === pageOf(one.other) ? part : null;
      if (timeHeads.has(one.other)) {
        headTime = one.other.text.trim();
        headWhen = null;
      } else if (whenHeads.has(one.other)) {
        headWhen = { adds: whenHeads.get(one.other)!, text: one.other.text.trim() };
        headTime = null;
      } else if (tableOf(one.other) || headingOf(one.other) !== null) {
        // A page's title again, or a table's top, under "PRN MEDICATIONS": whether the medicines after it are
        // still as needed, the page doesn't say. They wait, the heading shown.
        if (
          headWhen?.adds &&
          (tableOf(one.other) || headingOf(one.other) === "medicines") &&
          entryFollows(at)
        ) {
          untie(pageOf(one.other), "unread", headWhen.text);
          firm.add(pageOf(one.other));
          barred.add(pageOf(one.other));
        }
        headTime = null;
        headWhen = null;
      } else if (headWhen && !note && !again && /\p{L}{2}/u.test(lineText)) {
        // Any other line that is no medicine's and no page's own ends the heading's reach, as the next heading
        // does: "Supplements", "Vitamins", "Over the counter" head a part of their own, and nothing under them
        // is as needed or weekly for standing after that part. Its rows stand as printed.
        headWhen = null;
      }
      // A typed table's top line names its columns: no state said, no medicine, and a new part of the page.
      const typedTop = typedTops.get(one.other);
      if (typedTop !== undefined) {
        if (saysState(typedTop)) untie(pageOf(one.other), "state", one.other.text);
        part = "medicines";
        header = null;
        stoppedBelow = false;
        doubtBelow = false;
        continue;
      }
      const table = tableOf(one.other);
      // A table's top with a status column says no state itself: what its cells say is each row's.
      const column = !!table?.some(({ kind }) => kind === "status");
      // Nor does the name of a column for when it was stopped: a day in a cell of it is that row's.
      const top = headerOf(one.other);
      const said = top
        ? one.other.cells
            .filter((_, i) => top[i]!.kind !== "stopped" && top[i]!.kind !== "status")
            .map((cell) => cell.text)
            .join(" ")
        : column
          ? beside(one.other, table)
          : one.other.text;
      if (saysState(said)) untie(pageOf(one.other), "state", one.other.text);
      if (
        !table &&
        one.other.cells.length === 1 &&
        headingOf(one.other) === null &&
        !columnName(one.other.text) &&
        !whenHeads.has(one.other) &&
        tellsHow(one.other.text)
      )
        unpaired.add(pageOf(one.other));
      // A line that holds no medicine, between medicines and over more of them, heads what follows: a section.
      // What an unknown heading says of its rows ("~ Not using anymore ~") no list of words will ever close, so
      // its page has no sure row. A time of day heads when its rows are taken, and says nothing of state.
      if (
        !table &&
        one.other.cells.length === 1 &&
        headingOf(one.other) === null &&
        !pageNote(one.other.text) &&
        !asides.has(one.other) &&
        !outside.has(one.other) &&
        /\p{L}{3}/u.test(one.other.text) &&
        words(one.other.text).length <= 8 &&
        !TIME_HEAD.test(words(one.other.text).join(" ")) &&
        !whenHeads.has(one.other) &&
        !reachOnly(one.other.text, listed) &&
        !ofMedicine(one.other.text) &&
        foundOn.includes(pageOf(one.other)) &&
        "entry" in (entries[at + 1] ?? {})
      ) {
        untie(pageOf(one.other), "unread", one.other.text);
        // What it heads may be anything ("[ Back on the shelf ]"): never an aside to wave off.
        firm.add(pageOf(one.other));
      }
      // A line under a part that isn't medicines (allergies, appointments) is left alone, as is one a rule acted on.
      if (
        !table &&
        headingOf(one.other) === null &&
        !pageNote(one.other.text) &&
        !asides.has(one.other) &&
        !outside.has(one.other) &&
        part !== "other" &&
        part !== "allergies" &&
        statusOf(one.other.text) === null &&
        !STOP_HEAD.test(one.other.text) &&
        !STOPPED_MANY.test(one.other.text) &&
        !reachOnly(one.other.text, listed) &&
        !whenHeads.has(one.other) &&
        ofMedicine(one.other.text)
      ) {
        unread.push(one.other.text);
        // A line lost beside a medicine may be its neighbour's: no row of the page is sure.
        untie(pageOf(one.other), "unread", one.other.text);
      }
      // The rule turned round: a line no row took keeps the page's ticks only where it is of a harmless kind.
      // Any other may say anything of any row, in words no list will ever close.
      {
        const said = one.other.text;
        const kind = headingOf(one.other);
        // Under a part that lists no medicines a line is nobody's, unless it speaks of one: by a listed name in
        // any spelling, a word of change, or by pointing ("came off the atorvastatin", "took her off the top one").
        const speaks =
          words(said).some(listed) ||
          (said.match(/\p{L}{6,}/gu) ?? []).some(
            (word) => otherSpelling(word) !== null || (lists.nearName?.(word) ?? null) !== null,
          ) ||
          saysChange(said) ||
          POINTS.test(said);
        const sure = sureAllergy.has(one.other);
        // One surely of that part is among the `allergens`: it holds the rows it is of, and no page.
        if (!sure && (inPart === "allergies" || kind === "allergies"))
          allergic.push({ page: pageOf(one.other), said });
        const harmless =
          // What a page's note cut off from the medicine over it is of no harmless kind, under whatever part.
          !cut &&
          !broke &&
          (!!table ||
            sure ||
            // A heading that names medicines is harmless only where it says no more than that; one of another
            // part only where it speaks of no medicine on its own line ("History: came off the atorvastatin").
            (kind === "medicines" && isPlainHeading(said.replace(LEAD, ""))) ||
            (kind === "allergies" &&
              (ALLERGIES_ALONE.test(said) || (!saysChange(said) && !POINTS.test(said)))) ||
            (kind !== null && kind !== "medicines" && kind !== "allergies" && !speaks) ||
            pageNote(said) ||
            (asides.has(one.other) && !loud.has(one.other)) ||
            (((outside.has(one.other) && partPage === pageOf(one.other)) || inPart === "other") &&
              kind === null &&
              !asides.has(one.other) &&
              !speaks) ||
            // What someone is allergic to is no row's, unless it says a change or a strength ("Warfarin now 2.5 mg").
            (inPart === "allergies" &&
              !saysChange(said) &&
              !POINTS.test(said) &&
              strengthIn(said) === null) ||
            // A rule or a mark; a number alone may be an hour ("9a", "20").
            (!/\p{L}{2}/u.test(said) && !/\d/.test(said)) ||
            // A time of day is harmless where it heads its rows and they wait on it; alone it says when, unread.
            timeHeads.has(one.other) ||
            // So is a heading that says when, read into the rows under it.
            whenHeads.has(one.other) ||
            columnName(said) ||
            reachOnly(said, listed) ||
            carried ||
            // A short title over the page's first medicine.
            // It tells no story and stands for no medicine ("The bottom one he gave up in March").
            (!foundOn.includes(pageOf(one.other)) &&
              words(said).length <= 12 &&
              !WARY.test(said) &&
              // A shop's number ("RX #114") and a day of the month ("on the 5th") point at no row.
              !TELLS.test(
                said.replace(/#\s*\d{3,}/g, " ").replace(/\bon the \d{1,2}(?:st|nd|rd|th)\b/gi, " "),
              ) &&
              !words(said).some(listed) &&
              // And every word of it is a title's own: "Throw away" over a list says what no rule reads.
              isPlainHeading(said.replace(LEAD, ""))));
        // A heading or a title only: a page's foot says "your" of no list ("Keep this for your records").
        if (
          harmless &&
          kind !== "allergies" &&
          kind !== "other" &&
          OWNER.test(said) &&
          !pageNote(said) &&
          isPlainHeading(said.replace(LEAD, ""))
        )
          owners.set(foldSearchText(OWNER.exec(said)![0].replace(/['’]?s$/iu, "")), said.trim());
        if (!harmless) {
          untie(pageOf(one.other), "unread", said);
          // What was cut off is the end of a medicine on the page before: that page is held by it too, whatever
          // the line's own page lists.
          if (cut && stands && stands.page !== pageOf(one.other)) {
            untie(stands.page, "unread", said);
            firm.add(stands.page);
            barred.add(stands.page);
          }
          // A line that names a medicine and is no row's own speaks of that medicine: never an aside. Nor is a
          // heading over medicines that says more than that, a sentence that does, or a line that speaks of one
          // from a part that lists none.
          if (
            words(said).some(listed) ||
            kind !== null ||
            loud.has(one.other) ||
            outside.has(one.other) ||
            inPart === "other" ||
            // What a page's note cut off from the medicine over it is no remark to wave off.
            cut ||
            broke
          )
            firm.add(pageOf(one.other));
          if (outside.has(one.other) || inPart === "other" || cut) barred.add(pageOf(one.other));
        }
      }
      if (asides.has(one.other)) continue;
      const heading = table ? "medicines" : broke ? null : headingOf(one.other);
      if (heading) {
        part = heading;
        partPage = pageOf(one.other);
        header = table;
        stoppedBelow = false;
        doubtBelow = false;
      } else if (statusOf(one.other.text) === "stopped" || STOP_HEAD.test(one.other.text))
        stoppedBelow = true;
      // A line that is no medicine's and says stopped, held or changed in a way no rule read is said of what
      // stands under it too, to the next heading.
      else if (WARY.test(one.other.text)) doubtBelow = true;
      continue;
    }
    // What stands as an entry in a part that lists no medicines ("January 5 at 10:00" under "Appointments") is
    // dropped as nobody's; past a page's end it may be the cut-off medicine's, and the watch goes on.
    if (stands && pageOf(one.entry[0]) !== stands.page) ended();
    const rowBefore = "entry" in (entries[at - 1] ?? {}) ? rowOver : null;
    rowOver = null;
    // The first medicine after a page's end.
    const opensPage = afterEnd;
    if ((part === "other" || part === "allergies") && stands) {
      const before = stands.page;
      if (pageOf(one.entry[0]) !== before) stands = { ...stands, cut: true };
      // Under that part's own name it is the part's, as a line there is, where each of its lines is: "For 7 days"
      // may stand under an allergy.
      const { parted } = stands;
      const parts =
        !!parted &&
        endsWhole(found.at(-1)?.reading.values.directions ?? "") &&
        one.entry.every(({ text }) => isOf(parted, text));
      if (stands.cut && !parts) {
        untie(before, "unread", ...one.entry.map((row) => row.text));
        firm.add(before);
        barred.add(before);
      }
    } else stands = { page: pageOf(one.entry[one.entry.length - 1]), cut: false };
    const on = pageOf(one.entry[0]);
    const states = one.entry.filter((row) => saysState(beside(row, header)));
    if (states.length) untie(on, "state", ...states.map((row) => row.text));
    // The same heading read as a line of the medicine over it: no way of taking, no value, and a medicine next.
    const headings =
      "entry" in (entries[at + 1] ?? {})
        ? one.entry
            .slice(1)
            .filter(
              (row) =>
                row.cells.length === 1 &&
                /\p{L}{3}/u.test(row.text) &&
                !/:\s*\S/.test(row.text) &&
                !byLine(row.text) &&
                !HOW_WORD.test(row.text) &&
                !ofMedicine(row.text),
            )
        : [];
    if (headings.length) untie(on, "unread", ...headings.map((row) => row.text));
    if (part === "other") continue;
    const block = read(one.entry, header);
    const { values } = block.reading;
    // "Reason: ran out": a reason's own line may say why it is no longer taken. Shown over the list, to be asked.
    if (lists.ask && block.reasonLines.length) {
      untie(on, "unread", ...block.reasonLines);
      for (const text of block.reasonLines) reasonAsked.add(text);
    }
    // A time of day, a day of the week or a bare number on a line of its own under a medicine may head the rows
    // that follow ("Bedtime:", "20", "Sundays"): when they are taken is unread, and the page waits.
    for (const row of one.entry.slice(1)) {
      const alone = words(row.text).join(" ");
      if (
        row.cells.length === 1 &&
        (TIME_HEAD.test(alone) ||
          /^\d{1,4}\p{L}?$/u.test(alone) ||
          WEEKDAYS.has(alone.replace(/s$/, "")) ||
          // "As needed", "PRN", "Weekly": written as a heading is, with a medicine after it. In small letters it
          // is the end of the directions over it.
          (/^\W*\p{Lu}/u.test(row.text) && onlyWhen(row.text) && "entry" in (entries[at + 1] ?? {})))
      ) {
        untie(on, "unread", row.text);
        firm.add(on);
        barred.add(on);
      }
    }
    // A status column ties each state to its row only where every cell of it was read.
    if (header?.some(({ kind }) => kind === "status") && (!block.statusRead || block.statusUnread))
      untie(on, "state", one.entry.map((row) => row.text).join(" "));
    // Under what a person can't take, only what reads as a medicine in full is kept, and then in doubt.
    const kept =
      !(part === "allergies" && !(values.strength && (values.form || values.directions))) &&
      !(!values.name && !values.nameRead && !block.reading.unsure.includes("name"));
    if (!kept) {
      const lost =
        part === "allergies" ? [] : one.entry.map((row) => row.text).filter((said) => /\p{L}{2}/u.test(said));
      if (part === "allergies") for (const row of one.entry) allergic.push({ page: on, said: row.text });
      unread.push(...lost);
      if (lost.length) untie(on, "unread", ...lost);
      continue;
    }
    if (!header && one.entry.every((row) => row.cells.length === 1)) {
      if (!values.directions) unpaired.add(on);
      else if (one.entry.length > 1 && !tellsHow(one.entry[0]!.text)) paired.add(on);
    }
    if (block.status === "active") stoppedBelow = false;
    // A stop word alone on its line is the state of the entry it stands under: a card's, or a list's line where
    // the page has the word more than once. Where it stands once, under a list's one line and over more
    // medicines, it heads those, and says nothing of the line over it.
    const card = block.statusAlone && block.aloneAfter > 1;
    const heads = block.statusAlone && !card && bareStops === 1 && entryFollows(at);
    const stopped =
      part === "stopped" || (block.status === "stopped" && !(heads && block.aloneOnly)) || stoppedBelow;
    if (heads) stoppedBelow = true;
    // "LISINOPRIL" over "HYDROCHLOROTHIAZIDE 20-12.5 MG": one medicine's name over a strength of two.
    const ofTwo =
      !!values.strength && isOfTwo(values.strength) && !/[-/]| and | y /i.test(values.name ?? "-");
    const halved = halfAbove && ofTwo;
    halfAbove = !values.strength && !values.directions;
    const source = one.entry.map((row) => row.text).join("\n");
    // Such words on a line that names no listed medicine ("dose changed 12/01") may be said of the one above;
    // one that ends in a colon heads what follows.
    const above = found.at(-1);
    if (
      above &&
      above.doubt !== "stopped" &&
      !stopped &&
      !values.name &&
      WARY.test(source) &&
      !/:\s*$/.test(source)
    ) {
      above.doubt = "unsure";
      delete above.byField;
    }
    // A short last line of the entry that says so ("Discontinued Orders") may head what follows.
    const last = one.entry.length > 1 ? one.entry.at(-1)!.text : "";
    const wasBelow = doubtBelow;
    if (!stopped && WARY.test(last) && words(last).length <= 4 && !startsDirections(last)) doubtBelow = true;
    // A time of day alone on a line of the entry ("8:00 AM" between medicines) may be the next one's.
    const loneTime = one.entry.some(
      (row) => !oftenUnder.has(row) && TIME_HEAD.test(words(row.text).join(" ")),
    );
    // With no strength, a number that opens the directions may be the strength ("25-100 TAB").
    const bareNumber = !values.strength && /^\W*\d/.test(values.directions ?? "");
    // But for what the list itself set apart: a reason's column, an answer of no under "Stopped".
    // What was mended into a value is that value's doubt, and no word left over.
    const printed = block.ignored
      .reduce((text, apart) => text.replace(apart, " "), source)
      .split("\n")
      .map((line) =>
        respelled(line)
          // A line of marks that parts two entries.
          .replace(/^[\s=_*~#.–—-]{3,}$/, " ")
          .replace(ONE, "1")
          .replace(NOUGHT, "0")
          .replace(RNG, "mg")
          // A value's own label is no word left over.
          .replace(NAME_LABEL, " ")
          .replace(DIRECTIONS_LABEL, " ")
          .replace(MARK_SIGN, " ")
          .replace(SENT, " "),
      )
      .join("\n");
    // A mark beside a medicine that went into no value, a slot's or a cell's too, is unread: after a bullet's.
    const marks = one.entry.flatMap((row) =>
      row.cells.flatMap((cell) => cell.text.replace(LEAD, "").match(ODD_MARK) ?? []),
    );
    const marked = marks.some((mark) => !Object.values(values).some((value) => value?.includes(mark)));
    foundOn.push(on);
    // A second name of the same medicine (its brand in brackets) is no word left over.
    // Nor is a word that says what kind its form is ("eye drops", "chewable tablet", "17 g packet").
    // "lisinopril (Zestril) 10 mg": a name written large in brackets between the name and its strength is its
    // brand, where it may say no state.
    const brand =
      /^\W*\p{L}[\p{L}-]*(?:\s\p{L}[\p{L}-]*)?\s*[([](\p{L}[\p{L}-]{2,24}(?:\s\p{L}[\p{L}-]*)?)[)\]]\s*\d/u.exec(
        printed,
      )?.[1];
    // In small letters ("Jardiance (empagliflozin) 10 mg") only a listed medicine's name is one.
    const branded =
      brand &&
      values.name &&
      !WARY.test(brand) &&
      !saysState(brand) &&
      (/^\p{Lu}/u.test(brand) || lists.matchName(brand) !== null)
        ? tokens(brand)
        : [];
    const over = leftOver(printed, values, [...block.excused, ...branded]).filter(
      (token) =>
        !FORM_SAID.has(token) &&
        (!values.name || (lists.matchName(token) !== values.name && !otherSpelled.has(token))),
    );
    const stray = block.stray || marked || over.length > 0;
    // What leaves the row as a whole in doubt, whatever its values.
    const whole =
      block.unsure ||
      marked ||
      // A state on its own lines that no rule read is its own doubt.
      states.length > 0 ||
      halved ||
      part === "allergies" ||
      // The line over a stop word that heads what follows may be the one it was said of.
      (heads && block.aloneOnly) ||
      wasBelow ||
      loneTime ||
      WARY.test(printed) ||
      stray;
    // Words no value took may be said of any row ("in place of the one above"): no row of their page is sure.
    // A number, a unit, a time of day, a form's or a route's word and a medicine's name say nothing of another row.
    const speaks = (token: string) =>
      /\p{L}{2}/u.test(token) &&
      !UNIT_WORD.test(token) &&
      !TIME_HEAD.test(token) &&
      !formOf(token) &&
      !ROUTES.has(token) &&
      !FORM_SAID.has(token) &&
      !isRelease(token) &&
      !isSalt(token) &&
      lists.matchName(token) === null;
    /** The printed lines whose words went into a value that the page doesn't say is theirs. */
    const looseRows = block.looseText.map((text) => one.entry.find((row) => row.text.includes(text)));
    if (!stopped && (block.loose || marked || over.some(speaks))) {
      // The printed lines that hold such a word; all of the entry's where none can be told.
      const spoken = new Set(over.filter(speaks));
      const held = one.entry.filter((row) => tokens(row.text).some((token) => spoken.has(token)));
      // Words on the medicine's own line, after its own name, are said of it: its row waits alone. They hold
      // the page only where they may be meant of another row: they point, tell of a change or say a state.
      const said = [...spoken].join(" ");
      const own =
        !block.loose &&
        !marked &&
        held.length === 1 &&
        held[0] === one.entry[0] &&
        (!!values.name || !!values.nameRead) &&
        !over.some((token) => lists.matchName(token) !== null && lists.matchName(token) !== values.name) &&
        // A line with a row's shape and no listed name: its count and form ("1 drop") point at nothing.
        ((!values.name && shapedText.has(clean(held[0]!.text))) || !POINTS.test(said)) &&
        // The whole line: words that went into a value may point too ("… in place of the one above").
        !TELLS.test(held[0]!.text) &&
        !saysChange(held[0]!.text);
      // A line with a word that went into a value is not all left over, nor is a mark a word: with either,
      // every line of the entry holds the page, the medicine's own first, whatever other line of it has words
      // left over (one word shared with such a line, "the", proves nothing of the rest).
      // Read alone: a line the row's values take no word of is all left over. One word of it standing in
      // another line too ("the") proves nothing of the rest.
      const whole = (row: PageRow | undefined) =>
        row !== undefined &&
        leftOver(row.text, values, block.excused).length === leftOver(row.text, {}, block.excused).length;
      const lines = held.length && !marked && looseRows.every(whole) ? held : one.entry;
      if (!own) untie(on, "unread", ...lines.map((row) => row.text));
    }
    // A row that proves nothing of a medicine (no listed name, no strength, no form) took its lines only by
    // their shape. Where its words read as a sentence, or nothing says how it is taken, the lines may say
    // anything of any row ("Call the nurse about what went 555-555-0142"): no row of their page is sure.
    if (
      !stopped &&
      !values.name &&
      !values.strength &&
      !values.form &&
      (!saysHow(values.directions ?? "") ||
        [SENTENCE, TELLS, WARY, STATE_WORD].some((kind) => kind.test(values.nameRead ?? "")))
    )
      untie(on, "unread", ...one.entry.map((row) => row.text));
    // A medicine's name and words that point, with no strength, no form and nothing of how it is taken ("Tylenol
    // for that instead"), speak of another row.
    if (
      !stopped &&
      !values.strength &&
      !values.form &&
      values.directions &&
      TELLS.test(values.directions) &&
      !holdsHow(values.directions)
    )
      untie(on, "unread", ...one.entry.map((row) => row.text));
    const doubted = new Set(block.unsureOf);
    // "Take 1 tablet at bedtime" / "Las pastillas de la tarde:": a line that ends in a colon heads what is under
    // it. Read into the directions over it, neither those nor how the next medicine is taken is sure.
    const under = one.entry.length > 1 ? one.entry.at(-1)!.text : "";
    const tookHeading =
      ENDS_IN_COLON.test(under) && !OWN_DOSE.test(under) && holdsHow(values.directions ?? "");
    if (tookHeading || underTaken) doubted.add("directions");
    underTaken = tookHeading;
    if (oddClause(values.directions ?? "") || saysTwoWays(values.directions ?? "") || bareNumber)
      doubted.add("directions");
    // A name no list can place that holds a listed one ("Warfarin dropped 5 mg") is that medicine with a word
    // nobody read beside it: never as sure as an unlisted name alone.
    const holdsListed = !values.name && words(values.nameRead ?? "").some(listed);
    // With no strength read, a strength inside the directions ("gone - 5 mg - 1 tablet daily") says the line
    // was parted in the wrong place: a word nothing placed stands before it.
    if (!values.strength && strengthIn(values.directions ?? "") !== null) doubted.add("directions");
    // A strength ends at its own dash: "75/25 - 20 units" is a strength and then a dose, and which is which is
    // the person's to say.
    const joined = (values.strength ?? "").split(/[-–—]/).slice(0, -1);
    if (
      joined.some((part) =>
        // The printed line sets the dash off with spaces after what the strength opens with.
        new RegExp(`${escaped(part.trim())}\\s+[-–—]\\s+\\d`).test(source),
      )
    ) {
      doubted.add("strength");
      doubted.add("directions");
    }
    // Directions that say no, a change, an arrow or a day by its date may say the medicine isn't taken, or not
    // so any more ("- NO", "avoid for now", "20 mg -> 40 mg", "until 6/1/2026"): the person's to read.
    const how = (values.directions ?? "").replace(new RegExp(HANDLING_CAUTION, "gi"), " ");
    if (
      /(?<![\p{L}])(?:no|not|never|avoid\p{L}*|don['’]?t|now|sin|nunca|evit\p{L}*|ahora|ya)(?![\p{L}])|[-=]+>|→|\d{1,2}\/\d{1,2}\/\d{2,4}|(?<![\p{L}])(?:until|thru|through|hasta|last dose|ends?)\s+\d|(?<![\d.,])(?:19|20)\d{2}(?![\d.,])/iu.test(
        how,
      )
    )
      doubted.add("directions");
    // A hash and one digit beside the medicine is part of its name or its dose, and went into no value.
    if (/(?<=\s)#\s?\d(?![\d.,/])/.test(source)) doubted.add("name");
    // Two strengths one after the other ("40 mg 20 mg"): one of them was struck, or the dose changed. A dose in
    // another unit is no second strength ("100 units/mL - 10 units").
    // None taken ("0 tablets"), two counts ("1 tablet daily 1/2 tablet daily"), two times how often, or the
    // strength's unit again later on ("1 tablet at bedtime - 40 mg"): a dose struck or changed.
    // What it is in is no dose: "250 mg/5 mL - give 7.5 mL".
    const unit = /\/\s*\d[\d.,]*\s*m?l\s*$/i.test(values.strength ?? "")
      ? undefined
      : /([\p{L}µ%/]+)\s*$/u.exec(values.strength ?? "")?.[1]?.toLowerCase();
    if (
      /(?<![\d.,/:])0(?![\d.,/:])/.test(how) ||
      (how.match(TIMES_A_DAY) ?? []).length > 1 ||
      // More than one dose, or days of the week, not proved to be what the words beside them say.
      fightsDoses(how) ||
      fightsWeekdays(how) ||
      // "(10 mg total)" says the strength again and is no second one.
      (unit !== undefined &&
        [...how.matchAll(new RegExp(`(\\d[\\d.,]*)\\s*${escaped(unit)}(?![\\p{L}/])`, "giu"))].some(
          ([, amount]) => amount !== /\d[\d.,]*/.exec(values.strength ?? "")?.[0],
        ))
    )
      doubted.add("directions");
    const unitOf = (text: string) => /^\s*\d[\d.,/]*\s*([\p{L}µ%/]+)/u.exec(text)?.[1]?.toLowerCase();
    if (
      values.strength &&
      ((unitOf(how) !== undefined && unitOf(how) === unitOf(values.strength)) ||
        opensOnMass(values.strength, how))
    ) {
      doubted.add("strength");
      doubted.add("directions");
    }
    // One strength for one medicine, one for each part of a combination.
    if (values.strength && values.name && isOfMore(values.strength, key(values.name).split("-").length))
      doubted.add("strength");
    // Every word and number of the directions belongs to a known way of saying a dose.
    if (leftOfDose(values.directions ?? "", formOf).length) doubted.add("directions");
    // Under a heading that says when ("PRN medications", "Weekly"), a row that says so itself ("… as needed",
    // "if dizzy", "… weekly") is whole as printed. Any other waits, as printed, the heading shown with its line:
    // whether the heading is still its own the page doesn't prove, and nothing is written into its directions.
    const told = values.directions ?? "";
    const saysItself =
      headWhen?.adds === "as needed"
        ? SAYS_WHEN.test(told)
        : words(headWhen?.adds ?? "").every((word) => words(told).some((said) => said === word));
    if (headWhen?.adds && !saysItself) doubted.add("directions");
    // A line past such a part and its page's end ("Wrong patient" under the next page's title) reads as this
    // medicine's by its place alone. It may speak of the whole page: no answer to the list's question ticks it.
    const astray = one.entry.filter((line) => {
      const kind = pastPart.get(line);
      return kind !== undefined && !pastPart.has(one.entry[0]!) && !isOf({ kind, past: false }, line.text);
    });
    if (astray.length) {
      untie(on, "unread", ...astray.map((line) => line.text));
      firm.add(on);
      barred.add(on);
    }
    // A line taken from under the allergies' heading may be an allergy or the directions' end ("… as needed for" /
    // "ALLERGIES" / "Latex").
    const tookAllergy = !pastHeading.has(one.entry[0]!) && one.entry.some((line) => pastHeading.has(line));
    const inDoubt = !stopped && (whole || holdsListed || tookAllergy || doubted.size > 0);
    // The word the page prints where the listed name stands for another language's spelling of it: kept
    // beside the name, to be shown with it. The name is the listed one and in no doubt for it.
    const spelled = values.name
      ? tokens(source)
          .map((token) => otherSpelled.get(token))
          .find((other) => other && foldSearchText(values.name!).startsWith(foldSearchText(other.listed)))
      : undefined;
    const spelledAs = spelled
      ? { ...block.reading, values: { ...block.reading.values, nameRead: spelled.printed } }
      : block.reading;
    const reading = spelledAs;
    afterEnd = false;
    const row: Found = {
      // Which values a row's doubt is about is said only of a row in doubt for them.
      reading: inDoubt ? named(reading, doubted) : reading,
      source,
      // The time of day a row stands under: the directions stay as printed, and it is shown with the row's line.
      ...(headTime && { head: headTime }),
      // A heading that says when is shown with the row's line, never written into its directions.
      ...(headWhen && { when: headWhen.text }),
      ...(opensPage && { opens: true as const }),
      ...(stopped && { doubt: "stopped" as const }),
      ...(inDoubt && { doubt: "unsure" as const }),
      ...(inDoubt && !whole && !holdsListed && !tookAllergy && { byField: true as const }),
    };
    // A line with no strength straight under a medicine may be the end of its directions, read as a medicine
    // ("… daily while taking" / "naproxen twice daily", "… until you have" / "surgery on 12/27").
    if (rowBefore) row.under = true;
    if (rowBefore && !values.strength) row.after = true;
    // And where it has no name the lists know as printed either, nor a form after its name ("icy hot patch …")
    // or a colon ("Refresh Tears: 1 drop …"), it proves no medicine of its own: it may say more of how the one
    // above is taken ("alternate with 2 tablets", "Resume after 1/5", "Extra 1 tablet at noon"). That medicine
    // waits, and the line is asked about, whatever its own words were taken as.
    const proved =
      !!values.strength ||
      !!values.form ||
      // A form its name ends on, not one counted ("half a tablet on weekends").
      words(one.entry[0]?.text.replace(/\d.*$/u, "") ?? "").some(
        (word, at, all) =>
          at > 0 &&
          !!formOf(word) &&
          !COUNT.test(all[at - 1]!) &&
          !/^(?:an?|the|per|each|half)$/.test(all[at - 1]!),
      ) ||
      (!!values.name && !doubted.has("name")) ||
      /^[^:\d]{2,40}:\s/u.test(one.entry[0]?.text ?? "");
    if (rowBefore && !stopped && !proved) {
      if (rowBefore.doubt !== "stopped") rowBefore.doubt = "unsure";
      untie(on, "unread", ...one.entry.map((line) => line.text));
    }
    rowOver = row;
    found.push(row);
  }
  for (const page of paired) if (unpaired.has(page)) untie(page, "order");
  // A row with no directions on a page whose other rows have them lost its line somewhere; directions that end
  // in a joining word ("… a glass of water and") go on in a line no rule gave them.
  const told = new Set(foundOn.filter((_, at) => found[at]!.reading.values.directions));
  for (const [at, row] of found.entries()) {
    const { directions } = row.reading.values;
    const open = /(?<![\p{L}])(?:and|with|or|y|con|o)\W*$/iu.test(directions ?? "");
    if (row.doubt === "stopped" || !(directions ? open : told.has(foundOn[at]!))) continue;
    // The doubt is the directions': typed or seen to be right, the row is as read, if nothing else was against it.
    const { byField: _, ...rest } = row;
    found[at] = {
      ...rest,
      reading: named(row.reading, ["directions"]),
      doubt: "unsure",
      ...((!row.doubt || row.byField) && { byField: true as const }),
    };
  }
  // Unread lines with no word of stopping or changing are an aside: for the person to wave off, word for word.
  /** The first printed line of every row: a medicine's own. */
  const firstLines = new Set(found.map((row) => row.source.split("\n")[0]!.trim()));
  // Once a page, not once a row: weighing a line asks the whole list of names (`nearName`).
  const whys = new Map<number, PageDoubt>();
  const whyOf = (why: PageDoubt, page: number): PageDoubt => {
    if (!whys.has(page)) whys.set(page, weighed(why, page));
    return whys.get(page)!;
  };
  const weighed = (why: PageDoubt, page: number): PageDoubt =>
    why.kind === "unread" &&
    !firm.has(page) &&
    why.lines.length > 0 &&
    // A line that names a medicine or says a strength speaks of one, whatever its words, and a medicine's own
    // line is never one that "changes nothing". So does a line that points at a medicine without its name ("the
    // one for cholesterol", "la del colesterol", "the blue ones", "her heart pill") or speaks of giving, taking
    // or resting; and what a pharmacy prints under a medicine ("Qty 90  Refills 3") is its own, no remark.
    // And a line set off as a heading is ("[ Back on the shelf ]", "2. ON THE GO"), or a short one with a
    // medicine under it ("Heart"), may head rows: what a heading says of its rows no list of words will ever
    // close.
    !why.lines.some(
      (line) =>
        // A bare "Notes:" over a remark says nothing of any row: the remark under it is what is weighed.
        !NOTES_LABEL.test(line) &&
        (HEADING_SHAPE.test(line) ||
          (overEntry.has(line) && words(line).length <= 5) ||
          saysChange(line) ||
          POINTS.test(line) ||
          SUPPLY_SLOT.test(line) ||
          // How some medicine is taken, lost from its row ("Mix 1 packet in water once daily").
          startsDirections(line) ||
          strengthIn(line) !== null ||
          words(line).some(listed) ||
          // Any name the list knows, as another language spells it or a letter off ("sin el Amlodipino").
          (line.match(/\p{L}{6,}/gu) ?? []).some(
            (word) => otherSpelling(word) !== null || (lists.nearName?.(word) ?? null) !== null,
          ) ||
          firstLines.has(line) ||
          // An aside is what is proved innocent. A word written large inside the line may name a medicine no
          // list has ("the little pink Norbexil has served its purpose"), and a line that speaks of a bottle
          // speaks of one.
          // How often, when, or an amount to take: by its shape a medicine's line, whatever verb opens it
          // ("Shake 1 packet in water once daily", "Stir into water once daily").
          OFTEN.test(line) ||
          namesSomething(line) ||
          /(?<![\p{L}])(?:bottles?|frascos?|botellas?|envases?)(?![\p{L}])/iu.test(line)),
    )
      ? { ...why, kind: "aside" }
      : why;
  // By a listed name, or one another language spells or a letter off ("Alergias: warfarina", "Lisinipril").
  const namedIn = (said: string) =>
    words(said)
      .map((word) => lists.matchName(word) ?? otherSpelling(word) ?? lists.nearName?.(word) ?? null)
      .filter((name) => name !== null)
      .map((name) => key(name));
  // "Allergies: Lisinopril (cough)" beside a Lisinopril row: is it taken? The page's rows wait, the line shown.
  const rowOnly = allergic.filter(({ page, said }) => {
    const named = namedIn(said);
    if (!found.some(({ reading }) => reading.values.name && named.includes(key(reading.values.name))))
      return true;
    untie(page, "unread", said);
    firm.add(page);
    barred.add(page);
    return false;
  });
  // An item of theirs that can't be told ("Zorblaxin", "Latex, Zorblaxin") may be any row's. It can be by what it
  // names, by opening with a thing that is no medicine, or by its every word.
  for (const { page, said, items } of allergyLines)
    if (
      items
        .replace(
          /\(?(?<!\d)\d{1,2}[/-]\d{1,2}(?:[/-]\d{2,4})?(?!\d)\)?|\(?(?<!\d)(?:19|20)\d\d(?!\d)\)?/g,
          " ",
        )
        .split(/[,;•|/]|(?<!\p{L})(?:and|y)(?!\p{L})/iu)
        .some(
          (item) =>
            /\p{L}{2}/u.test(item) &&
            !isPartsOwn("allergies", item, listed) &&
            !isAllergenWord(foldSearchText(words(item)[0] ?? "")) &&
            !namedIn(item).length &&
            !words(item).some((word) => nearAllergen(word)) &&
            !allergyClassMembers(item).size &&
            !allergyKin(item, []).length,
        )
    )
      untie(page, "unread", said);
  // By the kind it is of ("statins"), or as one part of a combination ("acetaminophen" beside
  // "Hydrocodone-acetaminophen"), it speaks of that row alone: the row waits, the line shown with it.
  /** The allergies' lines shown with the rows they hold: they say nothing of those rows. */
  const shownAllergies = new Set<string>();
  for (const allergen of [...rowOnly, ...allergens, ...allergyLines]) {
    const { said } = allergen;
    // A combination by its parts, as the rows are: "Norco - rash" speaks of any row with one of them.
    const named = [
      ...namedIn(said).flatMap((name) => name.split("-")),
      ...words(said).flatMap((word) => (listed(word) ? [] : (nearAllergen(word) ?? []))),
    ];
    // A name no list has is met as printed ("Doxiciclina"), each written plainly.
    // One opioid named asks about the others too (the user's pick, B-4226).
    const kind = new Set(
      [...allergyClassMembers(said), ...allergyKin(said, named), ...allergyRelatives(named)].map(
        plainSpelling,
      ),
    );
    // A name within a name is close kin ("Cortisone" and hydrocortisone): the row waits for a look.
    const isKin = (part: string, one: string) =>
      part === one || (Math.min(part.length, one.length) > 4 && (part.includes(one) || one.includes(part)));
    for (const row of found) {
      const { name, nameRead } = row.reading.values;
      const parts = key(name ?? nameRead ?? "").split("-");
      if (
        !parts.some(
          (part) =>
            named.some((one) => isKin(part, one)) ||
            part.split(" ").some((word) => kind.has(plainSpelling(word))),
        )
      )
        continue;
      allergen.holds = true;
      if (row.doubt !== "stopped") row.doubt = "unsure";
      delete row.byField;
      if (!row.source.split("\n").includes(said)) {
        row.source += `\n${said}`;
        shownAllergies.add(said);
      }
    }
  }
  // Two lists on one page, each headed as someone's ("Mom's meds", "Dad's meds"): whose is each row? All wait.
  if (owners.size > 1) for (const page of new Set(foundOn)) untie(page, "unread", ...owners.values());
  // Another person's medicines, told by a line among the rows ("My husband's medicines"): the rows after it are
  // theirs, and no answer to the question lifts that. A title over the first row says whose the whole list is.
  {
    let begun = false;
    let whose = null as { of: string; line: string } | null;
    for (const row of rows) {
      const line = row.text.trim();
      const third = thirdPerson(line);
      // "Her pills" reads as a row with no name: it is a heading still.
      const first = !third && firstLines.has(line);
      begun ||= first;
      const kin = first ? null : (kinOf(line) ?? (third ? `third ${third}` : null));
      const of = kin ?? (MEDICINES.test(line) && OWNER.test(line) && isPlainHeading(line) ? "own" : null);
      if (of === null || of === whose?.of) continue;
      if (begun && (whose || kin))
        for (const page of new Set(foundOn)) {
          untie(page, "unread", ...(whose ? [whose.line] : []), line);
          firm.add(page);
          barred.add(page);
        }
      whose = { of, line };
    }
  }
  // Or by "For: John Example" on a line of its own: held where any word after it isn't known to be a reason's, a
  // time's or a doctor's, a name or not. Not where all of it stands over the first row too, and not where no
  // medicine follows it.
  {
    const over = new Set<string>();
    const among: string[] = [];
    let begun = false;
    let last: string[] = [];
    for (const row of rows) {
      const line = row.text.trim();
      if (firstLines.has(line)) {
        begun = true;
        among.push(...last);
        last = [];
      } else if (!begun) for (const word of words(line)) over.add(word);
      else if (
        row.cells.length === 1 &&
        maybeWhom(line)?.some((word) => !over.has(word)) &&
        !words(line).some(listed)
      )
        last.push(line);
    }
    if (among.length)
      for (const page of new Set(foundOn)) {
        untie(page, "unread", ...among);
        firm.add(page);
        barred.add(page);
      }
  }
  // "Patient: Sam Sample" on one page and "Patient: Pat Example" on another: two people's lists, wherever the
  // labels stand (one straight under a medicine reads as that row's line). No answer to the list's question
  // lifts it: whose each row is, is no line's to say.
  // (A card's "Name: Metoprolol Succinate" is its medicine's: a row's first line, or a listed name, is nobody.)
  for (const { text: said } of text.lines) {
    const name = personOver(said);
    if (name && !firstLines.has(said.trim()) && !words(name).some(listed)) people.set(name, said.trim());
  }
  // One person written two ways is one: "Sam Sample" and "Sam J Sample". Only a single letter may be the
  // difference: "Sam Sample Jr" and "Mary Ann Sample" beside "Ann Sample" are someone else. Every two are weighed:
  // "Sam J Sample" and "Sam K Sample" are two people, whatever "Sam Sample" stands beside them.
  const persons = [...people.keys()].map((name) => name.split(" "));
  const holdsAll = (long: string[], short: string[]) =>
    short.every((word) => long.includes(word)) &&
    long.every((word) => short.includes(word) || word.length === 1);
  if (
    persons.some((one, at) => persons.slice(at + 1).some((two) => !holdsAll(one, two) && !holdsAll(two, one)))
  )
    for (const page of new Set(foundOn)) {
      untie(page, "unread", ...people.values());
      barred.add(page);
    }
  // "Wrong patient", a short line anywhere: none of it is this person's, and no answer to the question lifts it.
  for (const { text: said, page = 0 } of text.lines)
    if (NOT_THEIRS.test(said) && !NOT_TO_SHARE.test(said) && words(said).length <= 6)
      for (const on of new Set([...foundOn, page])) {
        untie(on, "unread", said);
        firm.add(on);
        barred.add(on);
      }
  // A held line that speaks of an allergy ("Alérgico a penicilina", "Not allergic to latex"): who may not take what
  // is never asked about, and never waved off. The whole of a line that says there is none at all may be.
  for (const [page, { lines }] of untied)
    if (
      lines.some(
        (line) =>
          speaksAllergy(line, listed) ||
          // "For her amoxicillin allergy": a reason stands after its medicine ("Zyrtec for allergies").
          (/allerg|al[eé]rgi/i.test(line) && words(line).slice(1).some(listed)),
      )
    ) {
      firm.add(page);
      barred.add(page);
    }
  // What holds one page of a PDF holds them all: a line at a page's top may be the last page's end ("Throw away"
  // over the second page's rows), and a note alone on a page speaks of the rows there are.
  for (const [page, why] of [...untied]) {
    for (const other of new Set(foundOn)) {
      if (other === page) continue;
      // What a page opens with, past a page that ended whole, speaks only for its own rows and those after.
      if (other < page && why.kind === "unread" && why.lines.every((line) => apart.has(line.trim())))
        continue;
      untie(other, why.kind, ...why.lines);
      // An order unproved beside the lines goes with them: no tap on an aside frees the other page's rows.
      if (why.order) untie(other, "order");
      if (firm.has(page)) firm.add(other);
      if (barred.has(page)) barred.add(other);
    }
  }
  /** The held lines in which the rules see a stop or a change themselves: the screen marks them. */
  let tripped: string[] = [];
  const asked = ((): string[] | null => {
    if (!lists.ask) return null;
    const held = [...untied.entries()];
    if (!held.length) return null;
    if (held.some(([page, why]) => why.kind !== "unread" || why.order || barred.has(page))) return null;
    const lines = [...new Set(held.flatMap(([, why]) => why.lines))];
    const change = (line: string) =>
      WARY.test(line) ||
      STATE_WORD.test(line) ||
      STRUCK.test(line) ||
      CROSS.test(line) ||
      CHANGE_SEEN.test(line);
    tripped = lines.filter(change);
    if (tripped.length) return null;
    // A grid of days or times of day: what stands in its cells is how each row is taken, and no row reads whole.
    const dayOrTime = (text: string) => {
      const said = words(text).join(" ");
      return (
        /\p{L}/u.test(said) &&
        (TIME_HEAD.test(said) ||
          WEEKDAYS.has(said) ||
          /^(?:mon|tue|tues|wed|thu|thur|thurs|fri|sat|sun|lun|mar|mie|jue|vie|sab|dom)$/.test(said))
      );
    };
    const grid = rows.find(
      (row) =>
        row.cells.filter((cell) => dayOrTime(cell.text)).length >= 2 ||
        (words(row.text).length >= 3 && words(row.text).every((word) => dayOrTime(word))),
    );
    if (grid) return null;
    // A held line that is a medicine's own says more than the medicine, and what it says may be of another row
    // ("new, the one above is out"): it is no line to show as "not part of a medication", so nothing is asked.
    // (A line under a medicine that no value took is shown, and that row waits for a look.)
    const own = new Set(
      found.flatMap((row) =>
        row.source
          .split("\n")
          .map((line) => line.trim())
          .filter((line, at) => at === 0 || strengthIn(line) !== null),
      ),
    );
    if (lines.some((line) => own.has(line.trim()))) return null;
    const shown = lines;
    const part = (line: string) =>
      strengthIn(line) !== null ||
      startsDirections(line) ||
      OFTEN.test(line) ||
      // A heading that says when ("PRN medications", "Weekly"): the rows under it read whole without it.
      line.search(IF_NEEDED) >= 0 ||
      onlyWhen(line) ||
      /(?<![\p{L}\d])\d{1,2}(?::\d{2})?\s*(?:[ap]\.?m\.?)(?![\p{L}])|(?<![\d/.-])[012]?\d:[0-5]\d(?![\d/.-])|(?<![\p{L}])by mouth(?![\p{L}])/iu.test(
        line,
      ) ||
      words(line).some((word) => (/\p{L}/u.test(word) && TIME_HEAD.test(word)) || ROUTE_WORDS.has(word));
    // A reason's own line is shown whatever its label opens as ("Use: heart failure").
    if (!shown.length || shown.some((line) => !reasonAsked.has(line.trim()) && part(line))) return null;
    // A name no list has, written as a generic is with its salt ("Valaciclovir clorhidrato"), may be the generic
    // of a brand on another row: which, nobody knows, so no "No" ticks the rows beside it.
    const kinless = found.filter(
      ({ reading }) => !reading.values.name && words(reading.values.nameRead ?? "").some(isSalt),
    );
    if (kinless.length) return null;
    return shown;
  })();
  // A page that speaks of state leaves none of its rows sure: there, no doubt is all in a row's own values.
  // A list that gives no directions at all (a pill organizer's sheet) is whole in its names and strengths.
  const bare = found.every(({ reading }) => !reading.values.directions);
  for (const [at, row] of found.entries()) {
    if (!untied.has(foundOn[at]!)) continue;
    if (asked) {
      // A "No" ticks only a row read whole: its strength and its directions, and no held line in its block.
      const { strength, directions } = row.reading.values;
      const block = row.source.split("\n").map((line) => line.trim());
      const whole =
        !!strength &&
        (!!directions || bare) &&
        ![...untied.values()].some((why) =>
          why.lines.some((line) => !reasonAsked.has(line.trim()) && block.includes(line.trim())),
        );
      const why: PageDoubt = { kind: "ask", lines: asked };
      if (row.doubt) {
        const { byField: _, ...rest } = row;
        found[at] = { ...rest, why };
      } else found[at] = { ...row, doubt: whole ? "page" : "unsure", why };
      continue;
    }
    const held = whyOf(untied.get(foundOn[at]!)!, foundOn[at]!);
    const changes = held.kind === "state" ? held.lines : held.kind === "unread" ? tripped : [];
    const why: PageDoubt = lists.ask && changes.length ? { ...held, changes } : held;
    if (!row.doubt) found[at] = { ...row, doubt: "page", why };
    else {
      // A row with a doubt of its own keeps it, and carries what holds its page too, so the line is shown over
      // the rows even where every one of them already waits. A reason is born with its line and goes only by
      // an answer that names it: an aside adds its own to the rows with none, and never takes a row's over
      // (a line under a medicine that no value took is that row's to look at, whatever else it is).
      const { byField: _, ...rest } = row;
      found[at] = { ...rest, why };
    }
  }
  /** What holds a row's page, kept where a later pass gives the row a doubt of its own: its lines still show. */
  const keptWhy = (row: ScanRow<ListedField>) => (row.why ? { why: row.why } : {});
  // One medicine on two rows (a brand and its generic are one, by the list's entry), neither called stopped.
  // Alike in strength and directions, the page says it twice and it is one row. Anything different, or either
  // in doubt, and what one place says may be meant of the other: no row of it is sure, each shows the other's
  // printed words, and no wave of an aside ticks it. Who does take two strengths ticks both.
  // A row whole that the page calls stopped, beside another strength still taken, is a dose that changed.
  const medicineOf = (row: ScanRow<ListedField>) => {
    const read = row.reading.values.name ?? "";
    return read ? medicineKey(read, lists.genericOf) : "";
  };
  // The time of day a row stands under is part of what the page says of it: "1 tablet" under "AM" and again
  // under "PM" are two things said, never one row.
  const saidOf = (row: (typeof found)[number]) =>
    [
      // Character for character, but for case and spaces: "1/2 tablet" is not "1-2 tablet", nor "1 2 tablet".
      ...(["strength", "directions"] as const).map((key) =>
        (row.reading.values[key] ?? "").toLowerCase().replace(/\s+/g, ""),
      ),
      row.head ?? "",
      row.when ?? "",
    ].join("|");
  // Which make of the medicine a row is: its form, and every salt's or release's word on its lines ("Metformin
  // ER" is not "Metformin", a capsule not a tablet). Rows that differ here are two rows, and neither is sure.
  const makeOf = (row: ScanRow<ListedField>) =>
    [
      tokens(row.reading.values.form ?? "").join(" "),
      ...new Set(
        tokens(row.source)
          .map((token) => foldSearchText(token))
          .filter((token) => isRelease(token) || isSaltOrSpelledRelease(token)),
      ),
    ]
      .sort()
      .join("|");
  for (let at = found.length - 1; at > 0; at--) {
    const row = found[at]!;
    const twin = found.findIndex(
      (one, i) =>
        i < at &&
        !!medicineOf(row) &&
        medicineOf(one) === medicineOf(row) &&
        saidOf(one) === saidOf(row) &&
        makeOf(one) === makeOf(row) &&
        one.doubt !== "stopped" &&
        row.doubt !== "stopped",
    );
    if (twin < 0) continue;
    const first = found[twin]!;
    const worse =
      [first, row].find((one) => one.doubt && one.doubt !== "page") ?? [first, row].find((one) => one.doubt);
    const { doubt: _d, why: _w, byField: _b, ...rest } = first;
    found[twin] = {
      ...rest,
      // A value either place leaves in doubt is in doubt in the one row.
      reading: { ...first.reading, unsure: [...new Set([...first.reading.unsure, ...row.reading.unsure])] },
      source: [first.source, row.source].join("\n"),
      entries: (first.entries ?? 1) + (row.entries ?? 1),
      ...(worse?.doubt && { doubt: worse.doubt }),
      ...(worse?.why ? { why: worse.why } : { ...keptWhy(first), ...keptWhy(row) }),
    };
    found.splice(at, 1);
  }
  // Directions that end wanting more ("… daily until", "until your next", "3 times a day for 10") lost their
  // end: to a page's end, a fold, a line read as something else. Whatever the next line looked like, the row is
  // for a look.
  for (const [at, row] of found.entries()) {
    const { directions } = row.reading.values;
    // A row held already, for all of it or one value, stays as it is.
    if (!directions || row.doubt === "stopped" || row.doubt === "unsure") continue;
    if (ENDS_WANTING.test(directions)) found[at] = { ...row, doubt: "unsure" };
  }
  // So did directions that end on no word directions end on, anywhere on a page: the next line may be their end,
  // read as a foot, a heading, a number to call or another medicine. That medicine waits with it where it opens
  // the next page, or stands straight under directions that stop on a word that wants more ("if taking").
  for (const [at, row] of found.entries()) {
    const { directions } = row.reading.values;
    const next = found[at + 1];
    const strict = row.last || row.trailed || next?.after;
    if (!directions || (strict ? endsWhole(directions) : endsEnough(directions))) continue;
    const wants =
      ENDS_WANTING.test(directions) ||
      /[,;:–—-]\s*$/.test(directions) ||
      REASON_WANTS.test(words(directions).at(-1) ?? "") ||
      // A condition opened in the last few words, and not closed as directions close.
      /(?<![\p{L}])(?:if|while|unless|until|when|si|hasta|mientras|cuando)(?:\s+\S+){1,3}\s*$/iu.test(
        directions,
      );
    const too = (row.last && next?.opens) || next?.after || (next?.under && wants);
    for (const [i, one] of [row, too ? next : undefined].entries())
      if (one && one.doubt !== "stopped" && one.doubt !== "unsure")
        found[at + i] = { ...one, doubt: "unsure" };
  }
  // Directions that hold another medicine's name, or go on in a sentence that opens as no direction does
  // ("… daily. Please remember that the furosemide is taken every morning"), took a line that was not theirs.
  for (const [at, row] of found.entries()) {
    const { directions } = row.reading.values;
    // A row whose doubt is all in one of its values is weighed too: this doubt is in none of them.
    if (!directions || row.doubt === "stopped" || (row.doubt === "unsure" && !row.byField)) continue;
    const mine = medicineOf(row);
    const other = (directions.match(/\p{L}{4,}/gu) ?? []).some((word) => {
      // Another language's spelling only of a long word that is no direction's own ("after" is no "Aftera").
      const name =
        lists.matchName(word) ??
        (word.length >= 6 && !DIRECTIONS_WORDS.has(foldSearchText(word)) ? otherSpelling(word) : null);
      return (
        !!name &&
        foldSearchText(lists.genericOf(name) ?? name) !== mine &&
        !mine.includes(foldSearchText(name))
      );
    });
    const sentences = directions.split(/(?<=[.;!?])\s+(?=\p{Lu})/u).slice(1);
    const strays = sentences.some(
      (one) => !startsDirections(one) && !opensVerbless(one) && !isPlain(one) && !CAUTION.test(one),
    );
    if (!other && !strays) continue;
    const { byField: _, ...rest } = row;
    found[at] = { ...rest, doubt: "unsure", ...keptWhy(row) };
  }
  // A row whose printed words name another row's medicine says something of that one too ("Eliquis 5 mg twice
  // daily (replaces warfarin)", "Losartan … instead of lisinopril"): what, no list of words closes, so the
  // medicine named waits for a look as the row that names it does. It is named by a listed name of one word,
  // two or three ("ASA", "insulin glargine"), by a name a letter off, or by any word of its own name as its row
  // prints or reads it ("replaces potassium", "B12").
  {
    const fold = (text: string) => foldSearchText(text);
    const tokens = (text: string) =>
      (fold(text).match(/[\p{L}\d]{3,}/gu) ?? []).filter((word) => /\p{L}/u.test(word));
    const own = found.map((row) => {
      const { name, nameRead } = row.reading.values;
      const printed = fold(row.source.split("\n")[0] ?? "").split(/\s+\d|\s+[-–—:,(]/u)[0] ?? "";
      return new Set(
        [name ?? "", nameRead ?? "", name ? (lists.genericOf(name) ?? "") : "", printed]
          .flatMap(tokens)
          .filter((word) => !DIRECTIONS_WORDS.has(word)),
      );
    });
    const spoken = new Set<number>();
    for (const [from, row] of found.entries()) {
      const mine = medicineOf(row);
      // What the row says beside its own name.
      // Not by an allergy's line shown with it: the salt of "Morphine sulfate" is no ferrous sulfate.
      const lines = row.source.split("\n").filter((line) => !shownAllergies.has(line));
      const said = tokens(lines.join("\n")).filter((word) => !own[from]!.has(word));
      const keys = new Set<string>();
      for (const [at, word] of said.entries()) {
        const names = [
          lists.matchName(word),
          lists.matchName(said.slice(at, at + 2).join(" ")),
          lists.matchName(said.slice(at, at + 3).join(" ")),
          word.length >= 6 && !DIRECTIONS_WORDS.has(word) ? (lists.nearName?.(word) ?? null) : null,
        ];
        for (const name of names) if (name) keys.add(medicineKey(name, lists.genericOf));
      }
      for (const [to, other] of found.entries()) {
        if (to === from) continue;
        const theirs = medicineOf(other);
        if (theirs && theirs === mine) continue;
        if ((theirs && keys.has(theirs)) || said.some((word) => own[to]!.has(word))) {
          spoken.add(to);
          spoken.add(from);
        }
      }
    }
    // Under whatever holds its page: a page's aside waved off frees no row another row speaks of.
    for (const at of spoken) {
      const row = found[at]!;
      if (row.doubt !== "stopped" && row.doubt !== "unsure") found[at] = { ...row, doubt: "unsure" };
    }
  }
  // A medicine only a sentence speaks of ("She started losartan 50 mg daily.") is a row of its own, in doubt,
  // before the rows are held against each other: a combination beside it is asked about as beside a listed row.
  for (const [row, aside] of asides) {
    if (!aside) continue;
    const { name, stopped, strength, directions } = aside;
    if (found.some(({ reading }) => !!reading.values.name && key(reading.values.name) === key(name)))
      continue;
    found.push({
      reading: {
        values: { name, ...(strength && { strength }), ...(directions && { directions }) },
        unsure: [],
      },
      source: row.text,
      doubt: stopped ? "stopped" : "unsure",
    });
  }
  const places = new Map<string, number[]>();
  for (const [at, row] of found.entries()) {
    const name = medicineOf(row);
    if (name) places.set(name, [...(places.get(name) ?? []), at]);
  }
  for (const ats of places.values()) {
    const rows = ats.map((at) => found[at]!);
    const strengthOf = (row: ScanRow<ListedField>) => tokens(row.reading.values.strength ?? "").join("");
    const live = rows.filter((row) => row.doubt !== "stopped");
    const clash =
      live.length > 1 ||
      (rows.length > 1 &&
        rows.some(
          (row) =>
            row.doubt === "unsure" ||
            !row.reading.values.strength ||
            (row.doubt === "stopped" && live.some((other) => strengthOf(other) === strengthOf(row))),
        ));
    if (!clash) continue;
    for (const [i, at] of ats.entries()) {
      const { byField: _, why: _w, ...rest } = rows[i]!;
      const others = rows.filter((_, other) => other !== i).map((row) => row.source);
      found[at] = {
        ...rest,
        source: [rest.source, ...others].join("\n"),
        ...(rest.doubt !== "stopped" && { doubt: "unsure" as const }),
        ...keptWhy(rows[i]!),
      };
    }
  }
  // A name the list can't place ("Enalapril maleato", "Olmesartan-HCTZ", "Magnesium") may be another row's
  // medicine under a spelling, a salt or a part nobody listed: where it shares a word of its name with another
  // row's medicine, what one says may be meant of the other, and neither is sure; each shows the other's words.
  const namedBy = (text: string) =>
    (foldSearchText(text).match(/\p{L}{4,}/gu) ?? []).filter((word) => !isRelease(word) && !formOf(word));
  const unplaced = (row: ScanRow<ListedField>) =>
    !row.reading.values.name && !!row.reading.values.nameRead && !!row.reading.values.strength;
  const wordsOf = (row: ScanRow<ListedField>) =>
    unplaced(row) ? namedBy(row.reading.values.nameRead!) : namedBy(medicineOf(row));
  const shared = new Map<number, Set<number>>();
  for (const [at, row] of found.entries()) {
    // A combination beside the part printed first in its name ("Olmesartan-HCTZ", "Olmesartan") is a page that
    // may have moved the person from the one to the other: which is taken? Neither is sure. Beside a later part
    // both may tick (hydrocodone-acetaminophen with acetaminophen is everyday). A brand prints no parts, so any
    // part beside it asks the same.
    if (!unplaced(row) && medicineOf(row).includes("-")) {
      const parts = medicineOf(row).split("-");
      // As the page writes it: the listed name orders a brand's parts by the alphabet.
      const printed = (row.source.split("\n")[0] ?? "").replace(LEAD, "").split(/\d/)[0]!;
      const first = /\p{L}\s*[-/]\s*\p{L}/u.test(printed) ? key(printed.split(/[-/]/)[0]!.trim()) : null;
      const asked = first !== null && parts.includes(first) ? [first] : parts;
      for (const [other, one] of found.entries()) {
        if (other === at || !asked.includes(medicineOf(one))) continue;
        shared.set(at, (shared.get(at) ?? new Set()).add(other));
        shared.set(other, (shared.get(other) ?? new Set()).add(at));
      }
    }
    if (!unplaced(row)) continue;
    const mine = new Set(wordsOf(row));
    const mineKey = medicineKey(row.reading.values.nameRead!, lists.genericOf);
    // The listed names inside a name nobody can place ("Coumadin removed") are medicines it may be.
    const held = words(row.reading.values.nameRead!)
      .map((word) => lists.matchName(word))
      .filter((name) => name !== null)
      .map((name) => key(name));
    for (const [other, one] of found.entries()) {
      if (other === at || !(medicineOf(one) || unplaced(one))) continue;
      const theirs = wordsOf(one);
      if (
        medicineOf(one) !== mineKey &&
        !held.includes(medicineOf(one)) &&
        !theirs.some((word) => mine.has(word))
      )
        continue;
      shared.set(at, (shared.get(at) ?? new Set()).add(other));
      shared.set(other, (shared.get(other) ?? new Set()).add(at));
    }
  }
  const before = [...found];
  for (const [at, others] of shared) {
    const { byField: _, why: _w, ...rest } = before[at]!;
    const lines = rest.source.split("\n");
    const more = [...others].map((other) => before[other]!.source).filter((one) => !lines.includes(one));
    found[at] = {
      ...rest,
      source: [rest.source, ...more].join("\n"),
      ...(rest.doubt !== "stopped" && { doubt: "unsure" as const }),
      ...keptWhy(before[at]!),
    };
  }
  const said = (
    one: ScanRow<ListedField>,
    line: string,
    doubt: "stopped" | "unsure",
  ): ScanRow<ListedField> => {
    // The sentence's hold is in no value of the row: answering one settles nothing.
    const { byField: _, ...rest } = one;
    return { ...rest, source: rest.source.includes(line) ? rest.source : `${rest.source}\n${line}`, doubt };
  };
  // What a sentence said: stopped marks that medicine's rows, the one the sentence itself made among them.
  for (const [row, aside] of asides) {
    if (!aside) continue;
    const { name, stopped } = aside;
    const same = found.filter(
      ({ reading }) => !!reading.values.name && key(reading.values.name) === key(name),
    );
    for (const one of same) {
      const { byField: _, ...rest } = one;
      // Whatever else it says of the medicine ("takes the calcitriol with his supper, not first thing"), the
      // medicine's own row no longer stands as printed: it waits, with the sentence to read beside it.
      found[found.indexOf(one)] = stopped
        ? { ...rest, doubt: "stopped" }
        : said(one, row.text, one.doubt === "stopped" ? "stopped" : "unsure");
    }
  }
  for (const [row, name] of denied)
    for (const one of found.filter(
      ({ reading }) => !!reading.values.name && key(reading.values.name) === key(name),
    ))
      found[found.indexOf(one)] = said(one, row.text, one.doubt === "stopped" ? "stopped" : "unsure");
  // A medicine nobody read (`lists.ask`): an unread line that holds a strength after a short name and stands in
  // no row's block is a row of its own, by the words before its strength, for a look: never ticked unseen.
  if (lists.ask && [...untied.values()].every((why) => why.kind === "unread" && !why.order)) {
    const blocks = new Set(found.flatMap((row) => row.source.split("\n").map((line) => line.trim())));
    for (const line of new Set([...untied.values()].flatMap((why) => why.lines))) {
      const strength = strengthIn(line);
      if (blocks.has(line.trim()) || strength === null || strength === "open" || CHANGED.test(line)) continue;
      const name = line
        .slice(0, strength.at)
        .replace(/^[^\p{L}]+|[^\p{L}\p{N}]+$/gu, "")
        .trim();
      if (!/\p{L}{2}/u.test(name) || words(name).length > 4) continue;
      found.push({
        reading: { values: { nameRead: name, strength: strength.text }, unsure: ["name"] },
        source: line.trim(),
        doubt: "unsure",
      });
    }
  }
  // "Basaglar 20 units at bedtime": a few units with no "/mL" are a dose (an insulin's), never a strength. They
  // start the directions, and the row waits for its strength as any other without one. Hundreds of units and
  // more are what a tablet holds ("Vitamin D 1000 units"), and so are international units ("100 IU").
  for (const [at, row] of found.entries()) {
    const { strength, directions, ...rest } = row.reading.values;
    const dose = strength && /^(\d{1,3}(?:\.\d)?)\s*(?:units?|unidad(?:es)?|u)$/i.exec(strength.trim());
    if (!dose || Number(dose[1]) >= 200) continue;
    found[at] = {
      ...row,
      reading: {
        values: { ...rest, directions: [strength, directions].filter(Boolean).join(" ") },
        unsure: [...new Set([...row.reading.unsure, "strength" as const])],
      },
      doubt: row.doubt && row.doubt !== "page" ? row.doubt : "unsure",
    };
  }
  return {
    // Under a time of day the row's own directions give no time to propose ("daily" under BEDTIME): it waits.
    rows: found.map(
      ({
        head,
        when,
        byField,
        last: _last,
        opens: _opens,
        after: _after,
        trailed: _trailed,
        under: _under,
        ...row
      }) =>
        head
          ? {
              // Which time is meant is in none of the row's values: answering one of them settles nothing.
              ...row,
              source: `${head}\n${row.source}`,
              // The page's own hold is no less: one tap on its aside ticks no row that waits for its time.
              doubt: row.doubt && row.doubt !== "page" ? row.doubt : ("unsure" as const),
            }
          : { ...row, ...(when && { source: `${when}\n${row.source}` }), ...(byField && { byField }) },
    ),
    unread,
    allergens,
  };
}
