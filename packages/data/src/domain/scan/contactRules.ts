import type { PagePlace, PageRow } from "./pageRows";
import type { ScanText } from "./scanText";
import type { Reading, ScanRow } from "./target";

import { PHONE_LABEL_WORDS } from "../providers/phoneLabelWords";
import { ROLE_WORDS, SPECIALTY_WORDS, SPECIALTY_WORDS_ES } from "../providers/specialtyWords";
import { foldSearchText } from "../search/search";
import { pageEntries, pageRows } from "./pageRows";
import { FILL_FIRST } from "./scanText";

// A printed or pasted care team page, staff page, discharge sheet or business
// card cut into one block a contact. An entry opens at a person the page shows
// to be one (a title, a credential, a role beside the name) or at a place's
// name; what stands under it is its own until something shows otherwise. A
// phone, address or specialty is taken only where it is plainly the entry's:
// whatever a block holds that no field took leaves the whole row in doubt, and
// what follows a line that may be someone else's name is taken by nobody. The
// patient's own lines and every fax number are read into nothing.

/**
 * What a page says of a contact. `kind`: what the words show it to be (a `ContactKind`). `phoneLabel`,
 * `phone2Label`: the page's own words for a number, as printed ("Cell", "O").
 */
export type ContactField =
  | "name"
  | "specialty"
  | "phone"
  | "phoneLabel"
  | "phone2"
  | "phone2Label"
  | "email"
  | "address"
  | "placeName"
  | "kind";
/** A person the page shows to be a clinician, or just a person; a place by what it is, or just a place. */
export type ContactKind = "clinician" | "person" | "practice" | "pharmacy" | "lab" | "place";

const fold = (text: string) => foldSearchText(text);
const words = (text: string) => fold(text).match(/[\p{L}\p{N}]+/gu) ?? [];
const set = (list: string) => new Set(list.split(" "));

// ---------------------------------------------------------------------------
// Phones
// ---------------------------------------------------------------------------

const EXTENSION = String.raw`(?:[,;]?\s*(?:x|ext|extension)(?![a-z])\.?\s*#?\s*(\d{1,6}))?`;
const USUAL_DIGITS = String.raw`(?:\(\+?1\)[\s.-]?(?=\(?\d{3}\)?[\s./-]?\d{3}[\s.-])|\+?1[\s.-]?)?(?:\(\d{3}\)\s?|\d{3}[\s./-])?\d{3}[\s.-]\d{4}`;
/**
 * A number with another country's code, or Mexico's old 01, before it: "+52 555 555 0100", "01 (555) 555-0100". Taken
 * whole: without what stands before it, it is another number.
 */
const ABROAD = String.raw`(?<![\d/])(?:\(\+(?!\s?1)\d{1,3}\)|\+(?!\s?1)\d{1,3})(?:[\s.-]?\(?\d{1,5}\)?){2,5}(?!\d)|(?<![\d/.-])0[14]\d?[\s.-]?\(?\d{2,3}\)?[\s.-]?\d{3,4}[\s.-]\d{4}(?!\d)`;
/** Digits right before a number, under its label: a country's code, or more of the number ("Cel: 52 555 555 0100"). */
const DIGITS_BEFORE =
  /(?:^|[:：]|(?<!(?<!\p{L})(?:suite|ste|room|rm|unit|floor|fl|box|apt|bldg|ext|x|piso|local))(?<=\p{L})\.?)\s*\(?\+?\d{2,3}\)?[\s.-]*$/iu;
/** One digit is enough before seven ("Tel 5 555-0100"): an area code read in part. */
const DIGIT_BEFORE = new RegExp(DIGITS_BEFORE.source.replace("\\d{2,3}", "\\d{1,3}"), "iu");
/**
 * A number as North America writes one: seven or ten digits in their groups, a 1 before them at most. A slash
 * right against it is a date's or a fraction's, but where a whole number stands on its other side ("0100/555-…").
 */
const USUAL_PHONE = new RegExp(
  String.raw`(?:${ABROAD}|` +
    // ("P.555-555-0100": a letter's dot is no number's.)
    String.raw`(?<![\d-])(?<!(?<![a-z])\.)(?<!(?<!\d{3}[\s.-]\d{4})\/)${USUAL_DIGITS}(?!\d|\/(?!${USUAL_DIGITS}(?!\d))\d))` +
    EXTENSION,
  "gi",
);
/** Any run of digit groups: read as a phone only where a label or a column says that is what it is. */
const ANY_PHONE = new RegExp(String.raw`(?<![\d/])\+?\(?\d[\d().\s-]{5,20}\d(?![\d/])` + EXTENSION, "gi");
/** (With the pictures of a fax machine and a printer, where a reader gives them.) */
const FAX = String.raw`(?:e-?fax|fax|fx|facsimile|telefax|📠|🖷|🖨)`;
/** Words a fax's own word stands with: "Fax line", "Fax (main)", "Office fax". */
const FAX_WITH = String.raw`(?:no|num|n[uú]m|number|n[uú]mero|line|office|main|direct|toll|free|oficina)`;
/** Those that stand before the fax's word: "Office fax", and never "no fax". */
const FAX_KIND = String.raw`(?:(?:office|main|direct|work|toll[\s-]*free|cl[ií]nic[a]?)\s+)`;
/** The words before a number that make it a fax, whatever marks stand between. */
const FAX_BEFORE = new RegExp(
  String.raw`(?:^|[^\p{L}])(?:${FAX}(?:[^\p{L}\d]|${FAX_WITH}(?!\p{L})|24\/7)*|f(?:[^\p{L}\d]|24\/7)*)$`,
  "iu",
);
/** The same said after it: "555-0199 (fax)", "555-0199, office fax". */
const FAX_AFTER = new RegExp(String.raw`^[^\p{L}\d]*${FAX_KIND}?${FAX}(?!\p{L})`, "iu");
const FAX_BRACKETED = new RegExp(
  String.raw`^\s*[([]\s*(?:${FAX_KIND}?${FAX}(?!\p{L})[^)\]]*|f\.?\s*)[)\]]`,
  "iu",
);
/** Digits in groups that are a postcode, a date or hours: "45012-1201", "01-12-2027", "830 - 1700". */
const NO_PHONE =
  /^(?:\d{5}\s*-\s*\d{4}|\d{1,2}[-./ ]\d{1,2}[-./ ](?:19|20)?\d{2}|(?:19|20)\d{2}[-./]\d{1,2}[-./]\d{1,2}|\d{1,2}[03]0\s*-\s*\d{1,2}[03]0)$/;
const FAX_SAID = new RegExp(String.raw`(?<!\p{L})${FAX}(?!\p{L})`, "iu");
/** One label for both: "Phone & Fax", "Tel/Fax". Its one number is a phone, and of two the second is the fax. */
const PHONE_AND_FAX = new RegExp(
  String.raw`(?<!\p{L})(?:(?:tel|telephone|phone|ph|tel[eé]fono|t|p)(?:[^\p{L}\d]|(?<!\p{L})(?:and|or|y|o)(?!\p{L}))+|(?:office|main|direct|cell|mobile|oficina|call|work|front\s+desk|appointments?|citas|o|m|c)\s*(?:[/&+–—-]|(?:and|or|y|o)(?!\p{L}))\s*)(?:${FAX}|f)[^\p{L}\d]*$`,
  "iu",
);
/** The same after any other word ("Clinic/Fax", "Nurse/Fax"): of two numbers the second is the fax, one may be both. */
const WORD_AND_FAX = new RegExp(String.raw`\p{L}\s*[/&+]\s*(?:${FAX}|f)[^\p{L}\d]*$`, "iu");
/** The letter alone, where the words come after the numbers: "555-0100 P  555-0199 F". */
const FAX_LETTER = /^\s*-?\s*f\b/i;
/** Words in brackets right before a number: "(O) 555-0100 (F) 555-0199". */
const BRACKETS_FIRST = /[([]\s*\p{L}[^)\]]*[)\]]\s*$/u;
/** The words before a number that call it a phone. */
const SAYS_PHONE =
  /(?<![\p{L}])(?:tel|telephone|phone|ph|office|main|direct|cell|cel|celular|mobile|tel[eé]fono)\s*(?:no|num|number|#)?\s*[.:#)]*\s*$/iu;
/** The word alone on its line: the number under it is the fax. */
const FAX_ALONE = new RegExp(String.raw`^\W*(?:${FAX_KIND}?${FAX}(?:\s*(?:${FAX_WITH}|#))?|f)\W*$`, "iu");
/** The words a phone number stands among, that say nothing else. */
const PHONE_WORDS = set(
  "phone ph tel telephone voice v office main direct mobile cell cellular fax fx efax e facsimile telefax f p t o m c w h call " +
    "text appointments appointment appts scheduling number num no line front desk after hours toll free work or and " +
    "telefono tel oficina cel celular movil numero y o citas",
);

/** With those, the words of a line that only invites a call: "Questions? Call us at 555-0100". */
const INVITES = set(
  "questions question for please us today contact reach to make schedule book an a at our preguntas llame llamenos " +
    "para con hacer su una cita reservar",
);

/** The words among them that only say it is a phone: no label. */
const ONLY_PHONE = set(
  "phone ph tel telephone voice v p t number num no call line or and y telefono numero fax fx efax e facsimile telefax f",
);

type Phone = {
  number: string;
  fax: boolean;
  /** A fax's word stands beside it, and whose it is can't be told: it may be the fax. */
  maybeFax?: true;
  /** Digits in groups no phone we know has, read only for the label over them: "555 555-010". */
  odd?: true;
  at: number;
  end: number;
  label?: string;
};

/**
 * What the phone words at the end (else the start) of a text call its number, as printed: "Cell", "After hours",
 * "O"; nothing where they only say it is a phone.
 */
function phoneWordsOf(text: string, from: "end" | "start"): string | undefined {
  const all = [...text.matchAll(/[\p{L}\p{N}]+/gu)];
  if (from === "end") all.reverse();
  const beyond = all.findIndex(([word]) => !PHONE_WORDS.has(fold(word)));
  const run = beyond < 0 ? all : all.slice(0, beyond);
  const said = run.filter(([word]) => !ONLY_PHONE.has(fold(word))).sort((a, b) => a.index - b.index);
  const last = said.at(-1);
  return last && text.slice(said[0]!.index, last.index + last[0].length);
}
/** Words in brackets right after a number are that number's: "555-0120 (office)". */
const BRACKETED = /^\s*[([]([^)\]]*)[)\]]/;

/**
 * The phone numbers in a text, each as printed, what the words round it call it, and whether that is a fax.
 * `over`: the label that stood before the text.
 */
function phonesIn(text: string, labelled = false, over = ""): Phone[] {
  const found = (pattern: RegExp) =>
    [...text.matchAll(pattern)].flatMap((match): Omit<Phone, "fax" | "maybeFax">[] => {
      const extension = match[1];
      const digits = (extension ? match[0].slice(0, match[0].search(/[,;]?\s*(?:x|ext)/i)) : match[0]).trim();
      const count = digits.replace(/\D/g, "").length;
      if (count < 7 || count > 13 || NO_PHONE.test(digits)) return [];
      // As one can be saved: no slash ("555/555-0100"), and a plus only at the start ("(+52) 555 555 0100").
      const plain = digits.replace(/\//g, "-").replace(/^\((\+\d{1,3}|1)\)[\s.-]*/, "$1 ");
      const number = extension ? `${plain} x${extension}` : plain;
      const whole = pattern === USUAL_PHONE || /^(?:1?\d{10})$/.test(digits.replace(/\D/g, ""));
      return [
        {
          number,
          at: match.index,
          end: match.index + match[0].length,
          ...(!whole && { odd: true as const }),
        },
      ];
    });
  const usual = found(USUAL_PHONE);
  const all = usual.length || !labelled ? usual : found(ANY_PHONE);
  const last = all.at(-1);
  // "555-0120 office  555-0121 (mobile)": the words come after the numbers, all along the line.
  const wordsAfter =
    !!last && !words(over + text.slice(0, all[0]!.at)).length && words(text.slice(last.end)).length > 0;
  const wordAfterEach =
    wordsAfter && !/[:：]/.test(text) && words(text.slice(last.end)).every((word) => PHONE_WORDS.has(word));
  const bracketsFirst = !!all[0] && BRACKETS_FIRST.test(text.slice(0, all[0].at));
  const first = all[0] ? `${over} ${text.slice(0, all[0].at)}` : "";
  const plainly = PHONE_AND_FAX.test(first);
  const both = plainly || WORD_AND_FAX.test(first);
  const read = all.map((phone, i): Phone => {
    const lead = text.slice(i ? all[i - 1]!.end : 0, phone.at);
    const tail = text.slice(phone.end, all[i + 1]?.at);
    // Between two numbers the word is one's only: the first's in brackets ("… (fax) …"), else the second's,
    // where it leads up to it ("Tel: … Fax: …").
    const bracketed = (said: string) => !bracketsFirst && FAX_BRACKETED.test(said);
    const before = FAX_BEFORE.test(lead) && !(i > 0 && (bracketed(lead) || wordAfterEach));
    // ("Tel/Fax: … Mobile: …": a word between the two is the second's own.)
    if (both && (i === 0 || (i === 1 && !SAYS_PHONE.test(lead) && !phoneWordsOf(lead, "end"))))
      return { ...phone, fax: i === 1, ...(!plainly && i === 0 && !all[1] && { maybeFax: true as const }) };
    const over0 = i === 0 && FAX_BEFORE.test(first);
    const after =
      bracketed(tail) ||
      (wordAfterEach && (FAX_LETTER.test(tail) || FAX_AFTER.test(tail))) ||
      (!all[i + 1] && FAX_LETTER.test(tail) && onlyPhoneWords(tail)) ||
      // ("Office 555-0100 fax same": two words for one number, so it is told by neither.)
      (FAX_AFTER.test(tail) && !SAYS_PHONE.test(i ? lead : first) && !(all[i + 1] && FAX_BEFORE.test(tail)));
    const inBrackets = bracketsFirst ? undefined : BRACKETED.exec(tail)?.[1];
    // Words in brackets right after the number before are that one's.
    const own = i ? (bracketsFirst ? lead : lead.replace(BRACKETED, "")) : `${over} ${lead}`;
    const label =
      (wordsAfter ? undefined : phoneWordsOf(own, "end")) ??
      (inBrackets !== undefined || wordsAfter || !all[i + 1]
        ? phoneWordsOf(inBrackets ?? tail, "start")
        : undefined);
    return { ...phone, fax: before || over0 || after, ...(label && { label }) };
  });
  // "Fax 555-0112, 555-0113": what the word stands over goes on past a comma or an "or".
  read.forEach((phone, i) => {
    const lead = i ? text.slice(all[i - 1]!.end, phone.at) : "";
    if (!i || !read[i - 1]!.fax || phone.fax || !/^[\s,;/&+–—-]*(?:(?:or|and|y|o)\s*)?$/iu.test(lead)) return;
    const said = text.slice(i > 1 ? all[i - 2]!.end : 0, all[i - 1]!.at);
    if (!FAX_BEFORE.test(i > 1 ? said : `${over} ${said}`) || words(text.slice(phone.end)).length) return;
    // (With nothing but room between them it may be a phone's own column.)
    read[i] = /[\S]/.test(lead) ? { ...phone, fax: true } : { ...phone, maybeFax: true };
  });
  return read.map((phone, i) => {
    const lead = i ? text.slice(all[i - 1]!.end, phone.at) : first;
    const unplaced =
      (FAX_SAID.test(lead) && !read[i - 1]?.fax) ||
      (FAX_SAID.test(text.slice(phone.end, all[i + 1]?.at)) && !read[i + 1]?.fax);
    const before = phone.number.replace(/\D/g, "").length === 7 ? DIGIT_BEFORE : DIGITS_BEFORE;
    if (!phone.fax && before.test(text.slice(i ? all[i - 1]!.end : 0, phone.at)))
      return { ...phone, odd: true };
    return !phone.fax && !both && unplaced ? { ...phone, maybeFax: true } : phone;
  });
}

/** "Tel/Fax: 555-0100": one label for a phone and a fax, and one number on its line. */
const isBothWithOne = (text: string) => {
  const [one, ...more] = phonesIn(text, true);
  const lead = one && text.slice(0, one.at);
  return !!lead && !more.length && (PHONE_AND_FAX.test(lead) || WORD_AND_FAX.test(lead));
};

/** A text without the phones found in it. */
const withoutPhones = (text: string, phones: readonly Phone[]) =>
  phones
    .reduceRight((rest, { at, end }) => `${rest.slice(0, at)} ${rest.slice(end)}`, text)
    .replace(/\s+/g, " ")
    .trim();

/** Nothing is left but the words a number stands among ("Phone:", "Fax", "Office"). */
const onlyPhoneWords = (text: string) => words(text).every((word) => PHONE_WORDS.has(word));
/** A text without the numbers' labels at its end: "Cardiology P: F:", its numbers cut out, is "Cardiology". */
const withoutLabels = (text: string) => {
  const printed = text.trim().split(/\s+/);
  while (printed.length > 1 && words(printed.at(-1)!).every((word) => PHONE_WORDS.has(word))) printed.pop();
  return printed.join(" ").replace(/[\s,;:|–—-]+$/, "");
};
/** Nor anything but an invitation to call. */
const onlyInvites = (text: string) =>
  !/(?<!\p{L})no\s+(?:call|llam)/iu.test(text) &&
  words(text).every((word) => PHONE_WORDS.has(word) || INVITES.has(word));

// ---------------------------------------------------------------------------
// Emails and running words
// ---------------------------------------------------------------------------

const EMAIL =
  /(?<![^\s|,;:<(])[\p{L}\p{N}._%+'-]+@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)*\.\p{L}{2,}(?![^\s|,;>)])/giu;
/** How a website's name ends, where nothing before it says it is one. */
const WEB_ENDING = String.raw`\.(?:com|org|net|example|edu|gov)\b`;
const WEBSITE = new RegExp(
  String.raw`(?:https?:\/\/|www\.)\S+|(?<!\S)[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)*${WEB_ENDING}\S*`,
  "giu",
);
const EMAIL_WORDS = set("e email mail correo electronico web website");
/** The one email address a line gives, with nothing beside it but its label, a phone or a website. */
const emailOf = (text: string): string | undefined => {
  const found = text.match(EMAIL);
  if (found?.length !== 1) return undefined;
  const rest = text
    .replace(EMAIL, " ")
    .replace(WEBSITE, " ")
    .replace(/(?<!\S)[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)*\.\p{Ll}{2,}(?:\/\S*)?(?!\S)/gu, " ");
  const said = words(withoutPhones(rest, phonesIn(rest)));
  return said.every((word) => PHONE_WORDS.has(word) || EMAIL_WORDS.has(word)) ? found[0] : undefined;
};

/** Words that tell of a change or a "not so": a note about the contact, which someone should see. */
const NOTE_WORDS = set(
  "january february march april june july august september october november december monday tuesday " +
    "wednesday thursday friday saturday sunday weekends weekdays tomorrow lunes martes miercoles jueves viernes " +
    "sabado domingo appointment appointments cita citas bring opens opening relocated network covers used old new " +
    "no not never nor longer cannot dont doesnt isnt stop stops stopped quit moved left retired former " +
    "formerly until only before after unless except must solo solamente despues excepto wrong number " +
    "message call text leave leaves leaving moving moves vacation away through till starting ending " +
    "daughter son wife husband mother father sister brother hija hijo esposa esposo madre padre hermana " +
    "hermano equivocado mensaje llamar llame vacaciones hasta desde instead closed replaced avoid ya " +
    "nunca jamas dejo jubilado jubilada antes cerrado",
);
/** What makes running words a slogan's: said to the reader, or in praise. */
const SLOGAN_MARK = set(
  "your every everyone caring better best quality trusted compassionate gentle healthy healthier smile smiles " +
    "excellence dedicated commitment committed nuestra nuestro su sus cuidamos cuidando calidad sonrisa sonrisas",
);
/**
 * Every word a slogan may be made of. One word more, and the line may tell something ("Your visits are now at the
 * annex", "best reached by pager"): so none here says when, where, how to reach someone, or what changed.
 */
const SLOGAN_WORD = set(
  [...SLOGAN_MARK].join(" ") +
    " a an the of for to and in at with from helping door side our you we us is are that comes close home family families " +
    "care health wellness life lives living heart hearts beat mind body bones joints skin vision sight eyes hearing " +
    "teeth child children kids women men people person patient patients community neighbors generation generations " +
    "focus first always partner partners passion priority mission promise trust hope healing comfort kindness " +
    "compassion respect dignity attention steps step stage age ages day modern expert experts experienced personal " +
    "personalized whole great good kind strong stronger brighter happy happier longer medicine treatment " +
    "de del la el los las y e para con cuidado salud vida familia familias corazon mente cuerpo pacientes paciente " +
    "ninos mujeres compromiso confianza bienestar atencion siempre primero cada",
);
/** Positively a slogan: made of a slogan's words and a specialty's, and nothing else. */
const isPlainSlogan = (text: string) => {
  const said = words(text.replace(/['’]s?\b/g, ""));
  return (
    isSlogan(text) &&
    said.some((word) => SLOGAN_MARK.has(word)) &&
    said.every((word) => SLOGAN_WORD.has(word) || SPECIALTY_PARTS.has(word))
  );
};
/** Running words: lower case after the first, and no number. */
const isRunning = (text: string) => {
  const printed = text.trim().split(/\s+/);
  return (
    printed.length > 1 &&
    !/[\d:：]/.test(text) &&
    printed.slice(1).every((word) => !/\p{Lu}/u.test(word)) &&
    printed.slice(1).some((word) => /\p{Ll}{2}/u.test(word))
  );
};
/**
 * Plain running words, lower case after the first: a card's slogan. A name or a field is printed in capitals or
 * holds a number, and what may be a note about the contact is none.
 */
const isSlogan = (text: string) =>
  isRunning(text) && !words(text.replace(/['’]/g, "")).some((word) => NOTE_WORDS.has(word));

// ---------------------------------------------------------------------------
// Addresses
// ---------------------------------------------------------------------------

const STREET_WORD =
  /\b(?:st|street|ave|avenue|blvd|boulevard|rd|road|dr|drive|ln|lane|way|ct|court|pl|place|pkwy|parkway|hwy|highway|cir|circle|ter|terrace|sq|square|trl|trail|loop|plaza|pike|row|calle|avenida|av|carretera|paseo|camino)\b/;
/** Words a street may end in and a sentence may hold ("30 years of smiles in the valley"). */
const STREET_WORD_TOO =
  /\b(?:broadway|bend|run|ridge|crossing|hill|hills|view|alley|path|walk|park|trace|cove|glen|grove|heights|hollow|landing|meadow|meadows|mill|pass|point|springs|turnpike|valley|vista|green|crescent|commons|causeway|route|rte)\b/;
/** A number that counts time, and the small words of a sentence. */
const COUNTS_TIME =
  /^\d{1,6}\s*(?:am|pm|a\.m|p\.m|years?|yrs?|months?|weeks?|days?|hours?|hrs?|minutes?|anos?|meses|semanas?|dias?|horas?)\b/;
const IN_SENTENCE =
  /\s(?:of|in|on|at|to|for|with|and|by|from|across|throughout|near|a|an|our|your|en|para|con|y|su)\s/;
const UNIT_WORD = String.raw`(?:suite|ste|unit|apt|apartment|floor|fl|room|rm|bldg|building|piso|oficina|local|depto|int)`;
/** A floor or a part of a building said in words, or by a word that needs its number: "Second Floor", "Tower B". */
const UNIT_SAID =
  /^(?:(?:first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|ground|lower|upper|main|top)\s+(?:floor|level)|(?:primer|segundo|tercer|cuarto|quinto|sexto)\s+piso|planta baja|(?:north|south|east|west)\s+(?:wing|tower)|(?:tower|wing|level|office|space|pod|torre|nivel|ala|consultorio)\s*#?\s*(?:[a-z]|\d[\p{L}\p{N}-]{0,4}))$/u;
const UNIT = new RegExp(
  String.raw`^(?:(?:${UNIT_WORD})\b\.?\s*#?\s*[\p{L}\p{N}-]{1,6}|#\s*[\p{L}\p{N}-]{1,6}|\d{1,3}(?:st|nd|rd|th)\s+floor)(?:\s*,\s*(?:${UNIT_WORD})\b\.?\s*#?\s*[\p{L}\p{N}-]{1,6})?$`,
  "u",
);

/** A street's line: a number and a street, a box at the post office, or a street and its number as Spanish puts them. */
const isStreet = (text: string) => {
  const said = fold(text).trim();
  return (
    /^(?:one|two|three|four|five|six|seven|eight|nine|ten)\s+(?:\p{L}+\s+){1,3}(?:street|avenue|boulevard|road|drive|lane|way|court|place|parkway|circle|square|plaza)(?=$|,)/u.test(
      said,
    ) ||
    (/^\d{1,6}(?:-\d{1,6})?[a-z]?\s+(?:\p{L}|\d{1,3}(?:st|nd|rd|th)\s)/u.test(said) &&
      !COUNTS_TIME.test(said) &&
      (STREET_WORD.test(said) || (STREET_WORD_TOO.test(said) && !IN_SENTENCE.test(said)))) ||
    /^p\.?\s*o\.?\s*box\s*\d/.test(said) ||
    // ("N48W16866 Lisbon Road": a county's grid.)
    (/^[nsew]\d{1,3}\s?[nsew]\d{3,5}\s+\p{L}/u.test(said) && STREET_WORD.test(said)) ||
    /^(?:calle|avenida|ave?\.?|carretera|paseo|camino)\s+\p{L}.*\d/u.test(said) ||
    /^\d{1,6}\s+(?:(?:[nsew]\.?|north|south|east|west)\s+)?main$/.test(said) ||
    // A rural route's box ("HC 01 Box 123"), a numbered road ("Highway 12 East").
    /^(?:hc|rr)\s*\d+,?\s+box\s+\d/.test(said) ||
    /^(?:highway|hwy|route|rte|(?:county|state) road)\s+\d+(?:\s+(?:north|south|east|west|[nsew]))?$/.test(
      said,
    )
  );
};
const isUnit = (text: string) => {
  const said = fold(text).trim();
  return (
    [UNIT, UNIT_SAID, NEIGHBORHOOD].some((pattern) => pattern.test(said)) ||
    (BUILDING.test(said) && !ABOUT_BUILDING.test(said))
  );
};
/** A number and capital words: a street whatever it is called, right over its town or its suite. */
const maybeStreet = (text: string) => {
  // ("210 Riverwalk, 2nd Floor": its floor or suite may stand on the line.)
  const [street = "", ...units] = text.trim().split(/\s*,\s*/);
  return (
    units.every(isUnit) && /^\d{1,6}[A-Za-z]?\s+(?:[NSEW]{1,2}\.?\s+)?\p{Lu}[\p{L} .'’-]*$/u.test(street)
  );
};
/** The states by name, as some cards print them: "Cedar Bluff, Ohio 45012". */
const STATE =
  "(?:Alabama|Alaska|Arizona|Arkansas|California|Colorado|Connecticut|Delaware|Florida|Georgia|Hawaii|Idaho|Illinois|Indiana|" +
  "Iowa|Kansas|Kentucky|Louisiana|Maine|Maryland|Massachusetts|Michigan|Minnesota|Mississippi|Missouri|Montana|Nebraska|Nevada|" +
  "New (?:Hampshire|Jersey|Mexico|York)|(?:North|South) (?:Carolina|Dakota)|Ohio|Oklahoma|Oregon|Pennsylvania|Rhode Island|" +
  "Tennessee|Texas|Utah|Vermont|Virginia|Washington|West Virginia|Wisconsin|Wyoming)";
/** A town with its state and postcode. */
const isCity = (text: string) =>
  new RegExp(String.raw`^\p{L}[\p{L} .'’-]*,?\s+(?:\p{Lu}{2}|${STATE})\.?,?\s+\d{5}(?:-\d{4})?$`, "u").test(
    text.trim(),
  ) || /^(?:[Cc]\.?\s*[Pp]\.?\s*)?\d{5}\s+\p{Lu}[\p{L} .,'’-]*$/u.test(text.trim());
/** A town and its state in Mexico, as they are printed without a postcode: "Belfry, Jalisco". */
const MEXICAN_TOWN =
  /^\p{L}[\p{L} .'’-]*,\s*(?:Ags|Aguascalientes|B\.?C\.?S?|Baja California(?: Sur)?|Camp|Campeche|Chis|Chiapas|Chih|Chihuahua|Coah|Coahuila|Col|Colima|CDMX|Ciudad de México|D\.?F|Dgo|Durango|Gto|Guanajuato|Gro|Guerrero|Hgo|Hidalgo|Jal|Jalisco|Mich|Michoacán|Mor|Morelos|Nay|Nayarit|N\.?L|Nuevo León|Oax|Oaxaca|Pue|Puebla|Qro|Querétaro|Q\.?\s?Roo|Quintana Roo|S\.?L\.?P|San Luis Potosí|Sin|Sinaloa|Son|Sonora|Tab|Tabasco|Tamps|Tamaulipas|Tlax|Tlaxcala|Ver|Veracruz|Yuc|Yucatán|Zac|Zacatecas)\.?(?:,?\s+C\.?\s?P\.?\s*\d{5})?$/u;
/** Where in a town, by a word that says so: "Col. Centro, C.P. 45077", "Fracc. Los Pinos". */
const NEIGHBORHOOD =
  /^(?:col|colonia|fracc|fraccionamiento|barrio|urb|urbanizacion)\b\.?\s+\p{L}[\p{L}\d .'’-]*(?:,\s*(?:c\.?\s*p\.?\s*)?\d{5})?$/u;
/** A building by its name, between a street and its town: "Medical Arts Building", "Tisdale Pavilion". */
const BUILDING =
  /^(?:[\p{L}\d'’.&-]+\s+){1,4}(?:building|bldg|pavilion|tower|plaza|campus)\.?(?:\s+(?:[a-z]|\d{1,3}))?$/u;
/** What a sentence says of a building: "Moving to Hayes Tower", "Free parking at Hayes Plaza". */
const ABOUT_BUILDING =
  /(?<!\p{L})(?:moving|moved|formerly|also|now|at|in|inside|for|our|new|visit|closed|closing|parking|near|next|behind|across|from|to|opposite|above|below|opening|coming|located|enter|entrance|see|en|frente|junto|nuevo|nueva)(?!\p{L})/u;
/** An address that has come to its town. */
const HAS_TOWN = new RegExp(String.raw`(?:\p{Lu}{2}|${STATE})\.?,?\s+\d{5}(?!\d)`, "u");
/** The one town whose state's letters are a chiropractor's too: "Washington, DC". */
const isWashington = (text: string) => /^washington,?\s+d\.?\s?c\.?$/i.test(text.trim());
/** A town and its state with no postcode: an address's line only right under one. */
const isCityBare = (text: string) =>
  isWashington(text) ||
  ((MEXICAN_TOWN.test(text.trim()) || /^\p{L}[\p{L} .'’-]*,\s*\p{Lu}{2}\.?$/u.test(text.trim())) &&
    !/,\s*(?:NP|RN|OD|DO|DC|OT|RD|PT|SW|DR)\.?$/.test(text.trim()));

/** A count of the way there, and no street's number: "2 doors past the Plaza", "One block off Main Street". */
const COUNTED = String.raw`(?:(?:\d+|two|three|four|five|six|seven|eight|nine|ten)\s+(?:doors|blocks|miles|lights|exits|entrances|buildings|houses|minutes|feet|yards|puertas|cuadras|metros)|(?:1|one|una)\s+(?:door|block|mile|light|exit|entrance|building|house|minute|puerta|cuadra))\s+(?:past|from|off|after|before|down|up|over|away|along|behind|beyond|on|in|of|to|north|south|east|west|left|right|de|del|al|despues|antes)`;
const COUNTS_WAY = new RegExp(String.raw`^${COUNTED}(?!\p{L})`, "u");
/** How to get there or in, folded: "Third door past the Plaza", "12 Placeholder Rd, use rear door". */
const DIRECTIONS = new RegExp(
  String.raw`(?<!\p{L})(?:${COUNTED}|past|behind|across|near|nearby|opposite|beside|between|adjacent|facing|above|below|upstairs|downstairs|around the|corner of|next (?:to|door)|(?:turn|left|right) (?:at|on|onto|of(?! way))|doors? (?:down|up|on|from|to)|(?:first|second|third|fourth|fifth|last|\d(?:st|nd|rd|th)) door|door$|enter|entrance|lobby|parking|use|(?:in|at) (?:the )?(?:back|rear)|detras|frente a|junto a|al lado|atras del?|en la esquina|cerca de|pasando|entrada|timbre|toque|pregunte)(?!\p{L})`,
  "u",
);
const isDirections = (text: string) => DIRECTIONS.test(fold(text).trim());
/** Nothing but the way there, whatever street it names. */
const isOnlyDirections = (text: string) =>
  isDirections(text) &&
  !HAS_TOWN.test(text) &&
  (COUNTS_WAY.test(fold(text).trim()) || !(isStreet(text) || maybeStreet(text)));
/** What a suite, a floor or a building is called: "300", "B-2", "III", "two", "North"; no other word ("Building behind", "Local calls"). */
const UNIT_NAME =
  /^(?:[\p{L}-]*\d[\p{L}\d-]*|(?!(?:in|at|on|to|by|up|is|no|of|or|go|we|am|pm|rn)$)\p{L}{1,2}|[ivx]{3,4}|one|two|three|four|five|six|seven|eight|nine|ten|uno|dos|tres|cuatro|cinco|north|south|east|west)$/u;
/** Words a building is called by, beside those places are named after and those of care. */
const BUILDING_NAME = set(
  "building bldg pavilion tower plaza campus the arts professional office offices doctors doctor outpatient ambulatory " +
    "specialty cancer heart womens childrens north south east west main care surgery family memorial university " +
    "regional community central sciences research executive commerce orthopedic pediatric neuroscience eye vascular " +
    "primary medicine",
);
/**
 * A line between a street and its town that proves what it is: a numbered part of a building, a building whose every
 * word is one that buildings are called by, a neighborhood in capital words. `isUnit` knows only their shape, which directions have too.
 */
const isProvenUnit = (text: string) => {
  const said = fold(text).trim();
  if (isDirections(text)) return false;
  if (UNIT_SAID.test(said)) return true;
  if (UNIT.test(said))
    return said.split(/\s*,\s*/).every((part) => {
      const name = part.replace(new RegExp(String.raw`^${UNIT_WORD}\b\.?`), "").replace(/[\s#]+/g, "");
      return /^\d/.test(part) || UNIT_NAME.test(name);
    });
  const printed = text.trim().split(/\s+/);
  const isNamed = printed.every((word) => isCapital(word) || SMALL.has(fold(word)));
  // (Its first word is the kind, in any letters: "colonia Roma".)
  if (NEIGHBORHOOD.test(said))
    return printed
      .slice(1)
      .every((word) => isCapital(word) || SMALL.has(fold(word)) || /^c\.?p\.?$/.test(word));
  return (
    isNamed &&
    words(text.replace(/['’]/g, "")).every(
      (word) =>
        BUILDING_NAME.has(word) ||
        PRACTICE_WORD.has(word) ||
        NAMING.has(word) ||
        NAMING_END.test(word) ||
        /^(?:\p{L}|\d{1,3})$/u.test(word),
    )
  );
};
/** Words of a note that a building's name never holds. */
const IN_NOTE = /(?<!\p{L})(?:by|rear|look|same|free|call|calls|ring|walk|ask|closed|service)(?!\p{L})/u;
/** Capital words of a building's or a suite's shape: maybe its own name ("Hayes Tower"), kept and asked about. */
const isNamedUnit = (text: string) =>
  isUnit(text) &&
  !isDirections(text) &&
  !IN_NOTE.test(fold(text)) &&
  text
    .trim()
    .split(/\s+/)
    .every((word) => isCapital(word) || word === "#" || SMALL.has(fold(word)));

// ---------------------------------------------------------------------------
// Labels, headings and the patient
// ---------------------------------------------------------------------------

type Labelled = { label: string; printed: string; rest: string };
/** "Phone: 555-0100": what stands before a colon, folded, and what stands after. */
const labelOf = (text: string): Labelled | null => {
  const match = /^\s*(\p{L}[\p{L} .'’/#-]{0,40}?)\s*[:：]\s*(.*)$/u.exec(text);
  if (!match) return null;
  return { label: words(match[1]!).join(" "), printed: match[1]!.trim(), rest: match[2]!.trim() };
};

const PATIENT_LABEL =
  /^(?:patient|patient name|patient id|patient address|name|legal name|preferred name|dob|d o b|date of birth|birth date|birthdate|birthday|born|age|sex|gender|pronouns|mrn|medical record|medical record number|medical record no|record number|record no|chart|chart number|account|account number|acct|guarantor|subscriber|member|member id|insurance|insured|policy|policy number|group number|ssn|social security|emergency contact|emergency contacts|next of kin|responsible party|home address|home phone|paciente|nombre|nombre del paciente|fecha de nacimiento|nacimiento|edad|sexo|expediente|numero de expediente|contacto de emergencia|seguro|poliza|domicilio del paciente)$/;
/** The same said with no colon: "DOB 03/14/1948", "Patient AVERY SAMPLEWOOD", "MRN 0012345". */
const PATIENT_START =
  /^(?:patient(?!s? (?:appointments?|lines?|scheduling|services?|portal|care(?! team)|navigators?|navigation|advocates?|access|registration|coordinators?|relations|support|education|educator|experience|intake|financial|representative|liaison))|paciente|dob|d\.o\.b\.?|mrn|date of birth|fecha de nacimiento|emergency contacts?|contacto de emergencia|next of kin|guarantor|subscriber)(?![\p{L}])/u;

/** A cell that tells of the patient, or of someone of theirs who is no part of the care team. */
const isPatient = (text: string) => {
  const labelled = labelOf(text);
  return (labelled && PATIENT_LABEL.test(labelled.label)) || PATIENT_START.test(fold(text).trim());
};

const PHONE_LABEL =
  /^(?:(?:office |main |direct |work |mobile |cell |business |contact |appointment |appointments |scheduling )?(?:phone|ph|tel|telephone|telefono|number|phone number|line)|office|main|direct|mobile|cell|cel|celular|movil|oficina|p|t|o|m|c|call|appointments|scheduling|citas|after hours)$/;
/** The contact form's own labels and their other words, but the fax's: they say whose a number is, the contact's. */
const FORM_LABELS = new Set(
  Object.entries(PHONE_LABEL_WORDS).flatMap(([label, also]) =>
    label === "Fax" ? [] : [label, ...also].map((term) => words(term).join(" ")),
  ),
);
/** A label without the marks round it: "| Nurse line:", "(urgencias)". */
const withoutMarks = (label: string) =>
  label
    .trim()
    .replace(/\s*[/&+]\s*(?:fax|f)$/i, "")
    .replace(/^\(([^()]*)\)$/, "$1")
    .replace(/^[\s|:;,·•–—-]+|[\s|:;,·•–—-]+$/g, "");
/** Every word one a phone's label is made of: "Clinic main", "Reception desk", "24 hour line". */
const isLabelWords = (said: string) =>
  said
    .split(" ")
    .every((word) => PHONE_WORDS.has(word) || isFormLabel(word) || /^(?:\d{1,2}|hour)$/.test(word)) ||
  isFormLabel(said) ||
  // Words for a further number that is theirs whatever the card is: no label the form suggests, and kept as printed.
  /^(?:pager|beeper|home|back line|backline|answering service|secure line|provider line|on call|night|nights|for (?:an )?(?:appointments?|scheduling))$/.test(
    said,
  ) ||
  /^patients? (?:appointments?|line|scheduling|services?|registration|access|intake|support)(?: line| phone)?$/.test(
    said,
  );
const isFormLabel = (said: string) => FORM_LABELS.has(said) || FORM_LABELS.has(said.replace(/s$/, ""));
const FAX_LABEL = /^(?:e ?fax|fax|fx|facsimile|telefax|f|fax number|fax no)$/;
const ADDRESS_LABEL =
  /^(?:address|office address|mailing address|street address|direccion|domicilio|ubicacion)$/;
const SPECIALTY_LABEL =
  /^(?:specialty|speciality|specialties|role|title|department|dept|service|type|relationship|especialidad|rol|cargo|departamento|servicio)$/;
const PLACE_LABEL =
  /^(?:practice|clinic|facility|organization|office name|group|works at|location|site|hospital|clinica|consultorio|lugar|centro)$/;
const PERSON_LABEL =
  /^(?:provider|doctor|physician|clinician|contact|care team member|team member|attending|referring|referred by|referring provider|ordering provider|medico|medica|doctora|proveedor)$/;
const PHARMACY_LABEL = /^(?:(?:preferred |my |your )?(?:pharmacy|farmacia))$/;
const LAB_LABEL = /^(?:(?:preferred |my |your )?(?:lab|laboratory|laboratorio))$/;
/** Said under a contact, and no field of ours: left out, and no cause for doubt. */
const UNREAD_LABEL =
  /^(?:e ?mail|correo|correo electronico|website|web|web site|url|hours|office hours|horario|npi|license|lic|last visit|next visit|last seen|next appointment|since|languages?|idiomas?|accepting new patients|portal|gender|sex)$/;
const DAYS = "mon|tue|wed|thu|fri|sat|sun|lun|mar|mie|jue|vie|sab|dom";
const UNREAD = new RegExp(
  String.raw`@|^m\s*[-–]\s*f\b.*\d|\bwww\.|\bhttps?:|${WEB_ENDING}|^(?:mon(?:day)?|tue(?:s(?:day)?)?|wed(?:nesday)?|thu(?:r(?:s(?:day)?)?)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?|lun(?:es)?|mar(?:tes)?|mie(?:rcoles)?|jue(?:ves)?|vie(?:rnes)?|sab(?:ado)?|dom(?:ingo)?)s?\b(?!\s+(?!(?:${DAYS})|(?:to|thru|through|until|and|a|al|y|from|by|at|hours|only|open|closed|mornings?|afternoons?|evenings?|nights?|noon)\b)\p{L})(?!.*(?<!\d)\d{5}$).*\d|^\d{1,2}(?::\d{2})?\s*(?:am|pm)\b|^npi\b|^lic(?:ense)?\b\.?\s*(?:no\b\.?|#)|^accepting new patients|^by appointment(?: only)?$|^(?:open|closed|abierto|cerrado)(?:$|[\s:,-]+(?:(?:from |until |on )?\d|(?:on )?(?:${DAYS})|daily|week|by appointment|for lunch|de \d))|^(?:send (?:a )?message|message|schedule(?: an?)? appointment|view (?:profile|details)|get directions|directions|map|remove|edit)$`,
  "u",
);

const HEADS: readonly [Column, RegExp][] = [
  [
    "name",
    /^(?:name|provider|provider name|providers|doctor|physician|clinician|contact|contact name|care team member|team member|care team|who|nombre|medico|proveedor|contacto)$/,
  ],
  [
    "specialty",
    /^(?:specialty|speciality|role|title|department|dept|service|type|relationship|especialidad|rol|cargo|departamento|servicio)$/,
  ],
  [
    "phone",
    /^(?:p|t|phone|telephone|tel|phone number|(?:office|main|work|clinic|direct) phone|contact number|number|phone no|telefono|numero)$/,
  ],
  [
    "fax",
    /^(?:f|(?:(?:office|main|work|clinic|direct|secure|pharmacy|refill|referral) )?(?:e ?fax|fax|facsimile|telefax)(?: number| no)?)$/,
  ],
  ["address", /^(?:address|office address|direccion|domicilio)$/],
  [
    "place",
    /^(?:practice|clinic|facility|organization|office|group|location|site|hospital|clinica|consultorio|lugar|(?:practice|clinic|facility|office) (?:name|location))$/,
  ],
  [
    "unread",
    /^(?:e ?mail|correo|website|web|hours|horario|npi|last visit|next visit|last seen|date|dates|since|notes?|comments?|status|reason|for|fecha|notas|estado|motivo)$/,
  ],
];
type Column = "name" | "specialty" | "phone" | "fax" | "address" | "place" | "unread";
type Header = readonly { place: PagePlace; kind: Column }[];

/** A table's top row: every cell a column's name, one of them the contact's. */
const headerOf = (row: PageRow): Header | null => {
  if (row.cells.length < 2) return null;
  const header = row.cells.map((cell, i) => {
    const said = words(cell.text).join(" ");
    return { place: row.places[i]!, kind: HEADS.find(([, pattern]) => pattern.test(said))?.[0] };
  });
  const known = header.every(({ kind }) => kind) && header.some(({ kind }) => kind === "name");
  return known ? (header as Header) : null;
};

/** A table's top row, though not every heading in it is one we know: "Name | Specialty | Office Phone/Fax". */
const namesColumns = (row: PageRow) => {
  const kinds = row.cells.flatMap((cell) => {
    const said = words(cell.text).join(" ");
    return HEADS.find(([, pattern]) => pattern.test(said))?.[0] ?? [];
  });
  return kinds.length > 1 && kinds.includes("name");
};

/** The column a line stands in: the one name it stands under, else the nearest; none under two. */
const columnAt = (place: PagePlace, header: Header): Column | undefined => {
  const apart = ({ place: head }: Header[number]) =>
    Math.max(head.left, place.left) - Math.min(head.right, place.right);
  const under = header.filter((head) => apart(head) < 0);
  if (under.length > 1) return undefined;
  return (under[0] ?? [...header].sort((a, b) => apart(a) - apart(b) || a.place.left - b.place.left)[0])
    ?.kind;
};

const HEADING =
  /^(?:(?:my |your |the |our |preferred |primary |other )?(?:care team|health ?care team|treatment team|providers|doctors|physicians|specialists|contacts|clinicians|pharmacy|pharmacies|labs?|laboratory|laboratories|clinics?|hospitals?|staff|team|medical team|nursing staff)|important (?:contacts|numbers|phone numbers)|(?:follow up|followup)(?: contacts| appointments| with)?|who to call|contact information|contact info|other providers|equipo de atencion|equipo medico|proveedores|medicos|contactos|farmacia|farmacias|laboratorio|personal)$/;

// ---------------------------------------------------------------------------
// Specialties, places and people
// ---------------------------------------------------------------------------

const SPECIALTIES = [...SPECIALTY_WORDS, ...ROLE_WORDS, ...SPECIALTY_WORDS_ES].map((phrase) =>
  phrase.split(" "),
);
/** Every word of a specialty or a role, for telling one from a name. */
const SPECIALTY_PARTS = new Set(
  SPECIALTIES.flat().filter((word) => !/^(?:de|del|la|las|los|y|of|and|the)$/.test(word)),
);
const SPECIALTY_LEAD = /^(?:department|dept|division|section|servicio|departamento)\s+(?:of|de)\s+/;

/** A specialty or a role: a few words with a known one among them, and nothing a sentence has. */
const isSpecialty = (text: string) => {
  const said = words(fold(text).trim().replace(SPECIALTY_LEAD, ""));
  if (!said.length || said.length > 6 || /\d/.test(text) || text.length > 60) return false;
  return SPECIALTIES.some((phrase) => said.some((_, i) => phrase.every((word, k) => said[i + k] === word)));
};

/** A specialty and nothing else, from its first word on: "Internal Medicine & Pediatrics", and no "& Palliative Care". */
const isField = (text: string) =>
  /^\p{L}/u.test(text.trim()) &&
  !SMALL.has(words(text)[0] ?? "") &&
  (HEALTH_FIELD.test(words(text).join(" ")) ||
    (isSpecialty(text) && words(text).every((word) => isTitleWord(word) || NARROWER.has(word))));
/** "Department of Cardiology": what is done there, under a hospital's name as over a doctor's. */
const isDepartment = (text: string) => SPECIALTY_LEAD.test(fold(text).trim()) && isSpecialty(text);

/** Words that say which kind of a specialty, or whose: no name a practice has. */
const QUALIFIER = set(
  "general clinical pediatric geriatric adult adolescent child children childrens family interventional registered " +
    "certified licensed advanced advance cosmetic reconstructive restorative implant oral maxillofacial medical " +
    "surgical diagnostic vascular cardiac thoracic critical intensive acute palliative preventive integrative " +
    "functional sports women womens men mens s neonatal maternal fetal reproductive nuclear transplant senior lead " +
    "chief staff head attending consulting board associate resident community behavioral clinica clinico infantil",
);
/** How a field of work, or one who works in it, ends: "Dentistry", "Prosthodontics", "Hepatology". */
const FIELD_ENDING =
  /(?:logy|iatry|istry|ics|logia|iatria)$|(?<!qu)ist$|(?:^|\p{L})(?:surgery|midwifery|acupuncture)$|(?:al|on|ap|ci|p|rn|d)ista$/u;
/** One who works: "Therapist", "Technician", "Nurse". Never how a practice's name ends. */
const WORKER_ENDING = /(?:ist|ista|ian|er|or|eon|nurse|aide|assistant|logo|loga)$/;
/** What a title that says a job ends with, whatever stands before it: "Discharge Planning Coordinator". */
const JOB_ENDING = set(
  "coordinator manager director educator navigator consultant advisor counselor specialist therapist practitioner " +
    "pathologist hygienist nutritionist nurse worker midwife aide " +
    "owner founder president student resident intern extern trainee chaplain volunteer scheduler secretary biller " +
    "interpreter examiner tech lead officer representative receptionist clerk recruiter " +
    "technician technologist supervisor administrator liaison advocate coach instructor assistant coordinadora " +
    "coordinador directora director gerente consejera consejero especialista terapeuta educadora educador asesora asesor",
);
/** Words of a post or a membership: a line with one is about the person, and never a place. */
const POST_WORD = set(
  "professor professors profesor profesora fellow fellowship member membership chair chairman chairwoman chairperson " +
    "vice lecturer faculty dean diplomate chief director directora jefa jefe miembro catedratico catedratica",
);
/** Parts and complaints a narrower specialty names: "Breast Oncology", "Hand Surgery". */
const NARROWER = set(
  "arthritis breast hand hip knee foot ankle spine spinal shoulder joint head neck skin eye ear nose throat heart brain sleep pain " +
    "addiction trauma cataract retina retinal cornea glaucoma headache stroke epilepsy movement memory " +
    "robotic bariatric colorectal gynecologic laparoscopic endovascular endoscopic congenital developmental structural " +
    "invasive minimally noninvasive obesity weight travel hospital occupational preventative lifestyle aquatic " +
    "vestibular pelvic hepatic renal biliary pancreatic urologic obstetric cutaneous mohs aesthetic perinatal " +
    "adolescents infant school forensic consultation direct concierge virtual urgent section division department " +
    "cardiothoracic colon rectal pulmonary dermatologic metabolism hypertension neuro orthopaedic plastic language floor " +
    "podiatric chiropractic osteopathic obstetricia terapia fisica familiar interna upper lower extremity team " +
    "radiation ophthalmic neurological gynecological hematologic thyroid voice swallowing fertility infertility " +
    "asthma metabolic bone marrow liver kidney lung airway complex consultative refractive neuromuscular " +
    "musculoskeletal craniofacial sedation holistic telehealth " +
    "laparoscopica robotica bariatrica pediatrica preventiva deportiva estetica digestiva mano columna",
);
/** What the jobs we know are about: "Discharge Planning Coordinator", "Office Manager". */
const JOB_WORD = set(
  "diabetes wound nutrition discharge planning office life aging care case social patient program practice home health transition transitions " +
    "referral referrals intake outreach service services clinic pharmacy",
);
/** "Director of Admissions": the job stands first. */
const JOB_OF = /^(?:\p{L}+ )?(?:director|manager|head|chief|president|coordinator|supervisor) of \p{L}/u;
const isTitleWord = (word: string) =>
  QUALIFIER.has(word) || SPECIALTY_PARTS.has(word) || SMALL.has(word) || word === "and";
const allCapitals = (text: string) =>
  text
    .trim()
    .split(/\s+/)
    .every((word) => isCapital(word) || word === "&" || SMALL.has(fold(word)));

/**
 * A title printed right under a clinician's name, known by its ending though no list has it: "General Dentistry",
 * "Prosthodontics". Every other word says only which kind: with one of its own it may be a practice's name.
 */
const isTitle = (text: string) => {
  const said = words(text);
  const last = said.at(-1) ?? "";
  if (/\d/.test(text) || !allCapitals(text)) return false;
  if (HEALTH_FIELD.test(said.join(" "))) return true;
  if (JOB_ENDING.has(last) && said.length >= 2 && said.length <= 5) return true;
  if (JOB_OF.test(said.join(" ")) && said.length <= 6) return true;
  return (
    said.length > 0 &&
    said.length <= 4 &&
    last.length >= 6 &&
    FIELD_ENDING.test(last) &&
    said.slice(0, -1).every((word) => isTitleWord(word) || FIELD_ENDING.test(word))
  );
};

/** Whether a name read for a person is a job's or a field's ("Medical Director"): asked about, never taken as read. */
export const isJobTitle = (name: string) => isTitle(name);

/** Words of someone who speaks, or is spoken of: "used to be my cardiologist". */
const SPEAKS = set("i me my we us our you he she they his her is are was be mi su es era");
/** Running words that name a specialty and say nothing else of a slogan's: "Ginecología y obstetricia". */
const maybeSpecialty = (text: string) => {
  const said = words(text);
  return (
    said.length <= 6 &&
    !said.some((word) => SLOGAN_MARK.has(word) || NOTE_WORDS.has(word) || SPEAKS.has(word))
  );
};
/**
 * Running words that are a specialty or a role and no slogan that names one ("Quality cardiology close to home"):
 * all of them known ones ("Family medicine"), two words ("Breast oncology"), or who does it ("Memory care nurse").
 */
const isPlainSpecialty = (text: string) => {
  const said = words(text);
  return (
    said.length <= 2 || said.every(isTitleWord) || (said.length <= 3 && WORKER_ENDING.test(said.at(-1)!))
  );
};

/**
 * "Lakeside Neurology" under "Neurology": the specialty said again with a word that is in no list of ours, so it may
 * be a practice's own name. A guess: `unproven` marks it.
 */
const isPracticeOf = (text: string, specialty: string) => {
  const said = words(text);
  const stems = words(specialty).flatMap((word) => (word.length >= 5 ? [word.slice(0, 5)] : []));
  return (
    allCapitals(text) &&
    !said.some((word) => POST_WORD.has(word)) &&
    said.some((word) => SPECIALTY_PARTS.has(word) && stems.includes(word.slice(0, 5))) &&
    said.some((word) => !isTitleWord(word) && !NARROWER.has(word)) &&
    !WORKER_ENDING.test(said.at(-1)!)
  );
};

/** "Women's Health", "Home Health Nursing": what somebody does, though "Health" is a place's word too. */
const HEALTH_FIELD =
  /^(?:(?:wom[ae]n|men|digestive|behavioral|bone|brain|heart|sleep|sexual|reproductive|community|public)(?: s)? health|home health nursing|wom[ae]n s imaging|dental implants?|medical weight loss|surgical critical care|infectious diseases?|physical medicine rehabilitation|hospital medicine|occupational medicine|speech language patholog(?:y|ist)|discharge planner|medicina familiar|terapia fisica|medic[oa] (?:familiar|internista|cirujan[oa]|cardiolog[oa]|general))$/;
/** Words that sound like a kind of care, and are where a practice is. */
const REGION = set(
  "coastal atlantic pacific central national regional royal continental imperial colonial mountain",
);
/** Capital words with a specialty among them, and one in no list of ours: hardly what somebody does. */
const isOwnName = (text: string) => {
  const said = words(text);
  return (
    allCapitals(text) &&
    said.length > 1 &&
    !isTitle(text) &&
    !WORKER_ENDING.test(said.at(-1)!) &&
    // ("Hepatic Oncology": an adjective and a field, whichever they are.)
    !(
      FIELD_ENDING.test(said.at(-1)!) &&
      !REGION.has(said[0]!) &&
      /(?:tion|al|ic|ary|ive|ory|ous|ent)$/.test(said[0]!)
    ) &&
    !said.some((word) => POST_WORD.has(word) || JOB_ENDING.has(word) || SLOGAN_MARK.has(word)) &&
    said.some(
      (word) => !isTitleWord(word) && !NARROWER.has(word) && !FIELD_ENDING.test(word) && !JOB_WORD.has(word),
    )
  );
};

const PHARMACY_WORD = set("pharmacy pharmacies drugstore drug drugs apothecary farmacia botica");
const LAB_WORD = set("lab labs laboratory laboratories laboratorio laboratorios");
const PRACTICE_WORD = set(
  "clinic clinics clinica hospital hospitals medical health healthcare dialysis imaging associates center centre " +
    "centro policlinica policlinico dispensario practice physicians partners group hospice rehab rehabilitation dental dentistry orthodontics optical " +
    "eyecare vision consultorio sanatorio surgical urgent",
);
/** A place that isn't a practice by its words: where care is given, or who arranges it. */
const OTHER_PLACE_WORD = set(
  "services agency program institute foundation home living residence lodge manor",
);
const isPlaceWord = (word: string) =>
  PHARMACY_WORD.has(word) || LAB_WORD.has(word) || PRACTICE_WORD.has(word) || OTHER_PLACE_WORD.has(word);
/** Words a place's name never holds: with one, the line tells of something else. */
const NOT_A_NAME = set(
  "results result record records summary history information info instructions medications medicines medication " +
    "list report reports visit visits appointment appointments team number numbers plan plans insurance portal " +
    "my your our preferred questions question hours phone fax address please call bring see note notes page date dates " +
    "discharge admission follow followup up after before next last today tomorrow " +
    "above below privileges abierta abierto cerrada cerrado sabados sabado domingos lunes viernes frames eyewear eyeglasses glasses onsite site near serving shield insurance printing printers formerly now across behind opposite adjacent beside inside affiliated affiliate",
);
const SMALL = set("of and the at for in on de del la las los y e el a &");
const isCapital = (word: string) => /^[\p{Lu}\p{N}]/u.test(word);

type Place = { name: string; kind: "practice" | "pharmacy" | "lab" | "place" };

/** The kind of place the words name ("Pharmacy", "Clinic"), if any: a place's own name and a label's alike. */
const kindNamed = (text: string): Place["kind"] | null => {
  const said = words(text);
  if (said.some((word) => PHARMACY_WORD.has(word))) return "pharmacy";
  if (said.some((word) => LAB_WORD.has(word))) return "lab";
  return said.some((word) => PRACTICE_WORD.has(word)) ? "practice" : null;
};

/** A place's name: a few capital words, one of them a kind of place and one of them its own. */
function placeOf(text: string): Place | null {
  const plain = text.trim().replace(/[\s,;:–—-]+$/, "");
  const printed = plain.split(/\s+/).filter(Boolean);
  const said = words(plain);
  if (said.length < 2 || said.length > 8 || plain.length > 80 || HEALTH_FIELD.test(said.join(" ")))
    return null;
  if (isStreet(plain) || isCity(plain) || isUnit(plain) || /^\d/.test(plain)) return null;
  // ("Medical Assistant: Robin" is somebody and their job.)
  if (/[:：]/.test(plain) || (/\d/.test(plain) && UNREAD.test(fold(plain)))) return null;
  // (A shop's own number: "Walden Pharmacy #1042".)
  if (!printed.every((word, i) => isCapital(word) || SMALL.has(fold(word)) || (i > 1 && /^#\d+$/.test(word))))
    return null;
  if (said.some((word) => NOT_A_NAME.has(word)) || !said.some(isPlaceWord)) return null;
  // ("Clinic Scheduler", "Practice Owner": a job.)
  if (JOB_ENDING.has(said.at(-1)!)) return null;
  // ("Hospital Main", "Clinic Switchboard": a number's label.)
  if (
    /^(?:main|switchboard|operator|direct|line|desk|reception|front)$/.test(said.at(-1)!) &&
    said.every(
      (word) =>
        isPlaceWord(word) || PHONE_WORDS.has(word) || /^(?:switchboard|operator|reception)$/.test(word),
    )
  )
    return null;
  // "Mental Health", "Urgent Care", "Medical Center": what a place does, with no name of its own.
  const own = said.some((word) => !isPlaceWord(word) && !SPECIALTY_PARTS.has(word) && !SMALL.has(word));
  if (!own) return null;
  return { name: plain, kind: kindNamed(plain) ?? "place" };
}

/** What kind of place a name says it is; a place of no set kind when its words don't say. */
export const placeKindOf = (name: string): Place["kind"] => placeOf(name)?.kind ?? "place";

const TITLE = /^(?:dr|dra|doctor|doctora)\b\.?\s*/i;
/**
 * The letters after a clinician's name, without their dots, hyphens and slashes: the usual ones, then those of
 * Wikipedia's lists of nursing credentials and of U.S. professional designations in health care (but for the few
 * that are a state, a word or a name too), then a few well-known ones those lists lack, from no list: the
 * pharmacy boards' (BCPS and its like), BCBA, AuD, ATC, CTRS, CADC.
 */
const CREDENTIAL = set(
  "md do np fnp fnpc fnpbc anp agnp agnpc acnp aprn arnp cnp pa pac rn lpn lvn bsn msn dnp cns pt dpt ot otr otrl " +
    "slp cccslp dds dmd dpm od pharmd rph phd psyd lcsw lmsw licsw msw lmft lpc lpcc lmhc rd rdn ldn cnm crna dc " +
    "mbbs mdiv lsw cpo jd bchis lac lmt cna lmhca lisw facc facp facs faap mph cde cdces rrt cma " +
    "rnbc dns drnp edd apn npc npp crnp crnfa rnfa crni crrn crrna crnl crno cnor cnl cnml cnn cnrn ccrn cfrn cpan " +
    "cpen cpn cpnp cphq cmsrn ccm acnpbc acnpc acnpcag acnsbc agacnpbc agpcnpbc agnpbc anpbc anpc pmhnp pmhnpbc pmhbc " +
    "pmhcnsbc pnpbc pnpac pnppc nnpbc whnp whnpbc enpbc enpc aocn aocnp aocns ocn ccns cwcn cwocn cws cfcn chpn cchp " +
    "cctc rncob rncnic rncmnn rnclrn pccn tcrn scrn cgrn curn cvrnbc cphon cpon cohn cohns ccds faan faanp faha faen " +
    "nmd dnap cpht otd cota pta slpd msslp mtbc cdn lcpc acmrn rdh bcps bcop bcacp bcgp bcba aud atc ctrs cadc " +
    "lcswc lcswr lpcs mspt mbchb facfas facfaom ncc ccca faao abpp cssd lcdc ladc cadcii " +
    "medica medico enfermera enfermero",
);
/** Printed in capitals, but for the few that aren't: "Do" is a name, "DO" a degree. */
const isCredential = (word: string) => {
  const letters = fold(word).replace(/[^a-z]/g, "");
  return (
    (CREDENTIAL.has(letters) &&
      (!/\p{Ll}/u.test(word) ||
        /^(?:pharmd|phd|psyd|medic[ao]|enfermer[ao])$/.test(letters) ||
        /^(?:AuD|DrNP|EdD|CPhT|LAc|RPh|MDiv|MBChB)$/.test(word.replace(/\./g, "")))) ||
    // (Without its dots "ND" is a state.)
    /^(?:N\.D\.|M\.Ed\.)$/.test(word)
  );
};
/** Letters that are a state, a word or a title too: a credential's only beside another. */
const LETTERS_BESIDE = set(
  "ma ms mba mha mph mhs med faao faota facog facep facpm fache faafp ocs scs cht ccc cfnp pc pllc inc llc msd facog faad faans fasn facr facs fccp fascrs facmg dabo cspi sm",
);
const isLettersBeside = (word: string) =>
  /^(?:\p{Lu}{2,}|MEd|Inc)$/u.test(word.replace(/\./g, "")) &&
  LETTERS_BESIDE.has(fold(word).replace(/[^a-z]/g, ""));
/** Two to eight capitals and nothing else, as a credential is printed; "ENT" or "PCP" is what they do. */
const isLetters = (word: string) =>
  /^(?=.{2,8}$)\p{Lu}+(?:-\p{Lu}+)?$/u.test(word.replace(/\./g, "")) && !isSpecialty(word);
const NAME_PARTICLE = set("de del la las los van von der den da di du bin al el y st");
const NAME_WORD = /^(?:\p{Lu}(?:[\p{L}'’-]*\p{L})?\.?|(?:\p{Lu}\.){2,3})$/u;
/** Words printed with a capital that are no part of anyone's name. */
/**
 * What a practice is called after, and at times a person ("Robin Heart, MD"): a firm's name only before letters
 * a firm has too ("Tidewater Heart, PA", "Harbor Smiles, DDS").
 */
const FIRM_WORD = set(
  "heart smile smiles skin spine pain vision eye eyes hearing wellness therapy kidney sleep brain bone sports motion performance",
);
const FIRM_LETTERS = /[\s,](?:P\.?A|PT|DDS|DMD|DC|OD|P\.?C)\.?$/u;
const NOT_A_PERSON = set(
  "phone fax tel telephone address office email care team patient provider doctor name clinic hospital pharmacy medical center health primary specialty department suite street avenue road drive floor room building monday tuesday wednesday thursday friday saturday sunday january february march july september october november december morning evening daily take tablet capsule refills refill board certified diplomate accredited licensed",
);
/** Where one thing on a line ends and the next begins. */
const PARTS = /\s*[,;|()·•]\s*|\s+[-–—]\s+/u;

type Person = {
  /** As printed, with a title and the letters after it. */
  name: string;
  /** A title or a credential says this is a clinician. */
  proven: boolean;
  /** What else stands on the line. */
  rest: string[];
};

/** A person's name at the start of a text, and what follows it; null when it doesn't start with one. */
function personOf(text: string): Person | null {
  const printed = text.trim();
  // (Nor does the comma before "Jr.". A nickname in brackets ends no part of the line: 'Robin (Rob) Example', read as 'Robin "Rob" Example'.)
  const plain = printed
    .replace(/,(?=\s+(?:Jr|Sr|II|III|IV)\.?(?:,|\s|$))/gu, " ")
    .replace(
      /(?<=^(?:Dra?\.? )?\p{Lu}\p{Ll}+(?: \p{Lu}\.?)? )\((\p{Lu}\p{Ll}+)\)(?= \p{Lu}[\p{L}'’-]+(?:,|$| ))/u,
      (all, nick: string) => (isSpecialty(nick) || isPlaceWord(fold(nick)) ? all : `"${nick}"`),
    );
  // "Mira Lark RN Case Manager": the letters end the name, and what follows is known to be a job or a field.
  for (const { 0: lead } of plain.matchAll(/(?<=\S\s+\S+\s+)\S+(?=\s+\p{L})/gu)) {
    const at = plain.indexOf(` ${lead} `) + 1;
    const head = plain.slice(0, at + lead.length);
    const after = plain.slice(at + lead.length).trim();
    if (
      at < 1 ||
      /[,;|()]/.test(head) ||
      /\p{Ll}{2}/u.test(lead) ||
      !/^[\p{L}./-]+$/u.test(lead) ||
      !isCredential(lead)
    )
      continue;
    // (More letters, or a mark, are read below.)
    if (isLetters(after.split(/\s+/)[0]!) || PARTS.test(after)) continue;
    if (!isSpecialty(after) && !isTitle(after)) continue;
    const person = personOf(head);
    return person && { ...person, rest: [...person.rest, after] };
  }
  const parts: { text: string; end: number }[] = [];
  let from = 0;
  for (const cut of plain.matchAll(new RegExp(PARTS, "gu"))) {
    parts.push({ text: plain.slice(from, cut.index), end: cut.index });
    from = cut.index + cut[0].length;
  }
  parts.push({ text: plain.slice(from), end: plain.length });

  const head = parts[0]!.text.trim();
  const titled = TITLE.test(head);
  const tokens = head
    .replace(TITLE, "")
    .replace(/(?<=\S )["“'‘]\p{Lu}\p{L}+["”'’](?= \p{Lu})/u, "")
    .split(/\s+/)
    .filter(Boolean);
  let credentialed = false;
  // Letters no list has are a credential's too after one it has ("Ana Sample RN CHPN"), where the name isn't
  // printed in capitals itself.
  const plainName = /\p{Ll}/u.test(tokens[0] ?? "");
  const lettersFrom = tokens.findIndex(
    (word, i) =>
      i > 0 &&
      isCredential(word) &&
      plainName &&
      tokens.slice(i).every((one) => isCredential(one) || isLetters(one)),
  );
  if (lettersFrom > 0) {
    tokens.length = lettersFrom;
    credentialed = true;
  }
  while (tokens.length > 1 && isCredential(tokens.at(-1)!)) {
    tokens.pop();
    credentialed = true;
  }
  const isFirm = FIRM_LETTERS.test(plain.trim());
  const named = (list: readonly string[], least: number) =>
    list.length >= least &&
    list.length <= 5 &&
    list.every((word) => NAME_WORD.test(word) || NAME_PARTICLE.has(fold(word))) &&
    list.some((word) => /\p{L}{2}/u.test(word)) &&
    NAME_WORD.test(list[0]!) &&
    !list.some((word) => {
      const said = fold(word).replace(/[^\p{L}]/gu, "");
      return (
        NOT_A_PERSON.has(said) ||
        (isFirm && FIRM_WORD.has(said)) ||
        isPlaceWord(said) ||
        SPECIALTY_PARTS.has(said)
      );
    });
  if (!named(tokens, titled ? 1 : 2) && !(named(tokens, 1) && parts.length > 1)) return null;

  // What follows: the rest of a name said family name first, then the letters after it.
  let taken = 1;
  const next = parts[1]?.text.trim().split(/\s+/).filter(Boolean) ?? [];
  if (!titled && !credentialed && tokens.length <= 2 && next.length) {
    const given = [...next];
    let letters = false;
    while (given.length > 1 && isCredential(given.at(-1)!)) {
      given.pop();
      letters = true;
    }
    const lettersNext = (parts[2]?.text.trim().split(/\s+/).filter(Boolean) ?? []).some(isCredential);
    if (named(given, 1) && given.length <= 2 && !given.every(isCredential) && (letters || lettersNext)) {
      taken = 2;
      credentialed ||= letters;
    }
  }
  if (!named(tokens, titled || taken === 2 ? 1 : 2)) return null;
  while (taken < parts.length) {
    const letters = parts[taken]!.text.trim().split(/\s+/).filter(Boolean);
    const more = credentialed && plainName;
    // ("M.A., CCC-SLP": the first is told by the second.)
    const isFirst = letters.length === 1 && isLettersBeside(letters[0]!);
    if (isFirst && isCredential(parts[taken + 1]?.text.trim().split(/\s+/)[0] ?? "")) {
      taken++;
      continue;
    }
    if (
      !letters.length ||
      !letters.every(
        (one) => isCredential(one) || (credentialed && isLettersBeside(one)) || (more && isLetters(one)),
      )
    )
      break;
    credentialed = true;
    taken++;
  }
  let end = parts[taken - 1]!.end;
  const more = parts.slice(taken).map((part) => part.text.trim());
  // "Mira Lark, MD Cardiology": the letters, and what stands after them with nothing between.
  // (In brackets they are what they do: "MSW (RN Case Manager)".)
  if (taken < parts.length && !/\(\s*$/.test(plain.slice(0, parts[taken]!.end - parts[taken]!.text.length))) {
    let from = parts[taken]!.end - parts[taken]!.text.length;
    for (;;) {
      const lead = /^(\S+)\s+\S/.exec(more[0]!)?.[1];
      if (!lead || /^(?:medic|enfermer)/.test(fold(lead)) || !isCredential(lead)) break;
      credentialed = true;
      from = end = plain.indexOf(lead, from) + lead.length;
      more[0] = more[0]!.slice(lead.length).trim();
    }
  }
  // ("MSW (LCSW)": the bracket is closed where it was opened.)
  const said = printed.slice(0, end);
  const closing = /\([^)]*$/.test(said) ? (/^\s*\)/.exec(printed.slice(end))?.[0] ?? "") : "";
  const name = `${said}${closing}`.trim();
  const rest = more.filter(Boolean);
  return { name, proven: titled || credentialed, rest };
}

/** A membership, a building, or words that stand on a card beside a practice: hardly its name. */
const NO_WORKPLACE =
  /\b(?:association|society|academy|chapter|building|excellence|private practice|(?:medical|professional|health|doctors) (?:plaza|pavilion|park|arts|tower)|professional center|management department|(?:medical|professional) (?:tower|building) (?:i{1,3}|iv|\d+))$|\b(?:association|society|academy|college|board) of\b|limited to|^(?:master|bachelor|doctor) of|^(?:attending|staff) (?:physician|surgeon) |^professional (?:dental|medical) corporation$|^(?:a |part |top |best |voted |proud )|\bdivision of\b|\b(?:owned|accredited|bilingual|same day|walk in|patient centered|teaching hospital|solo practice)\b|^(?:independent|level (?:one|two|i|ii|\d)) |\bcenter of excellence\b/;
/** "Quality Dental Care", "Advancing Heart Health": what is promised, in capitals, by nobody's name. */
const isPraise = (name: string) => {
  const said = words(name);
  const first = said[0]!;
  const praises =
    SLOGAN_MARK.has(first) ||
    /^(?:expert|excellent|advanced|complete|total)$/.test(first) ||
    (/ing$/.test(first) && !/^(?:sterling|spring|king|browning|harding|fleming)$/.test(first));
  return (
    praises &&
    !/ home (?:care|health)$/.test(said.join(" ")) &&
    !said.some((word) => PLACE_NOUN.test(word)) &&
    said.slice(1).every((word) => SLOGAN_WORD.has(word) || SPECIALTY_PARTS.has(word) || isPlaceWord(word))
  );
};
/** What a practice does, sells or takes, and no name has: "Dental Implants & Veneers", "Medicare & Medical Accepted". */
const OFFERED = set(
  "implants veneers invisalign aligners braces whitening lenses exams exam aids botox fillers sedation vaccines injections " +
    "medicare medicaid compensation comp accepted accepting available welcome new provider providers staff entrance " +
    "parking board dot telehealth emergencies financing",
);
/** The parts of the body and the words beside them that say what is cared for, and whose practice it is by no means. */
const CARED_FOR = set(
  "eye eyes skin foot feet spine back ear ears hair joint pain smile smiles hearing contact aids free non",
);
/** Who or what a service is for: "Employee Health", "Work Injury Rehabilitation", "Personal Care & Companion Services". */
const SERVED = set(
  "individual individuals couple couples group marriage employee population work injury failure low skilled personal " +
    "companion management decompression musculoskeletal wellness nursing",
);
/** How what somebody does ends, and no practice's name after "group". */
const TREATS =
  /^(?:therapy|therapies|psychotherapy|counseling|medicine|sessions|coaching|treatment|supervision|terapia|consejeria)$/;
/** "Affordable Dental Care", "State-Of-The-Art Dental Care": no word that could be a name before what is offered. */
const isOffer = (name: string) => {
  const said = words(name);
  if (said.some((word) => OFFERED.has(word))) return true;
  // ("Individual, Couple & Group Therapy": a group's own word only where it names one.)
  const noun = said.reduce((at, word, i) => (PLACE_NOUN.test(word) ? i : at), -1);
  if (noun >= 0 && !(/^(?:group|practice|hospital)$/.test(said[noun]!) && TREATS.test(said.at(-1)!)))
    return false;
  const own = said.filter(
    (word) =>
      !isPlaceWord(word) &&
      !SPECIALTY_PARTS.has(word) &&
      !SMALL.has(word) &&
      !CARED_FOR.has(word) &&
      !NARROWER.has(word) &&
      !SERVED.has(word) &&
      !TREATS.test(word),
  );
  return own.every(
    (word) =>
      SLOGAN_WORD.has(word) ||
      QUALIFIER.has(word) ||
      /^(?:comprehensive|holistic|state|art|award|winning|concierge|same|day|quality|premier|elite)$/.test(
        word,
      ) ||
      (!REGION.has(word) && /(?:able|ible|ional|ized|ive|ative|ful)$/.test(word)),
  );
};
/** Words places and practices are named after: land and water, trees and flowers, birds and beasts, saints. */
const NAMING = set(
  "lake lakes lakeshore river rivers riverbend riverwalk creek brook spring springs harbor harbour bay bayou ocean sea coast coastal shore " +
    "shores beach island isle cove cape bluff bluffs cliff cliffs canyon mesa valley hill hills hilltop mountain " +
    "mountains mount summit peak peaks ridge meadow meadows meadowlark prairie plains fields forest woods woodland woodlands grove glen " +
    "hollow heights park gardens orchard orchards vineyard farm farms ranch desert cascade rapids pond marsh " +
    "landing crossing crossings crossroads bend fork forks mill mills rock rocks granite cobblestone sandy copper " +
    "amber emerald maple maples oak oaks cedar cedars pine pines elm elms birch willow willows aspen spruce juniper sycamore magnolia " +
    "dogwood cypress redwood sequoia hickory walnut chestnut tamarack alder laurel holly hazel hawthorn hawthorne linden poplar cottonwood " +
    "mulberry palmetto evergreen fern ivy clover heather sage lavender lily rose violet daisy sunflower thistle bluebell marigold " +
    "primrose aster lotus eagle hawk falcon robin lark heron dove swan raven wren cardinal bluebird sparrow osprey pelican " +
    "finch quail kestrel fox bear wolf elk bison buffalo otter dolphin northern southern eastern western northwest northeast " +
    "southwest southeast midtown downtown uptown village city metro heartland amity harmony concord cornerstone keystone gateway sunrise sunset horizon skyline lighthouse lantern atlantic pacific " +
    "saint st san santa mercy providence trinity bethany bethel zion samaritan liberty heritage legacy pioneer " +
    "colonial alabama alaska arizona arkansas california colorado connecticut delaware florida georgia hawaii idaho " +
    "illinois indiana iowa kansas kentucky louisiana maine maryland massachusetts michigan minnesota mississippi " +
    "missouri montana nebraska nevada ohio oklahoma oregon pennsylvania tennessee texas utah vermont virginia " +
    "washington wisconsin wyoming carolina dakota sol luna rio lago monte valle cerro playa bosque roble encino pino cedro olivo flores",
);
/** How a town's or an estate's name ends: "Brookside", "Westfield", "Rosewood". */
const NAMING_END =
  /^(?!bedside|beside|inside|outside|alongside|gallstone|milestone|review|interview|overview|preview|afford|underwater)\p{L}{3,}(?:side|woods?|fields?|ville|brook|dale|ridge|bury|haven|crest|burg|mont|bridge|water|hurst|worth|stone|shore|town|view|ford|leaf|hill|hills|port)$/u;
/** Words of a service, a sale or a promise that no other list has: never a practice's own name. */
const NO_OWN = set(
  "laser digital emergency shopping business professional visitor visitors office private duty bonded insured hands on site " +
    "walk designer frames fillings crowns touch since starts here every moment because matters sessions hour hours solo " +
    "affordable gentle modern total complete excellence outpatient inpatient ambulatory mobile online virtual support",
);
/** An insurer's name, a school's "Graduate of", a line of shops: near a practice's words, and no practice. */
const NO_PRACTICE =
  /\bdelta dental\b|\bblue (?:cross|shield)\b|\b(?:aetna|cigna|humana|metlife|united ?healthcare)\b|^(?:graduad|egresad|certificad|especializad)[oa]\b|^(?:graduate|alumn\p{L}+|trained|formerly|affiliated|serving|licensed|certified|accredited)\b|\b(?:trained|free|school|college|benefits|licensed|evaluations|pioneers?|leaders?|shots?|vaccines?|screenings?|replacement)\b|\b(?:shopping|business|office|town|civic|convention|visitor|strip|retail) (?:center|centre|plaza|park|mall)\b/u;
/** What only a practice is called, after its own name: "Family Medicine", "Primary Care". */
const PRACTICE_END =
  /(?:^| )(?:(?:primary|eye|skin|senior|home) care|family (?:medicine|practice|care|health))$/;
/**
 * The gate a practice's name passes to be shown as sure. It names what is right: a kind of place or of care, and a
 * name of its own that something proves: a kind only a place has beside it ("Clinic", "Associates"), the words
 * places are named after, or the card itself (`beside`: its town, its email or website, the person's own name).
 * Capital words that nothing proves may be a service or a slogan ("Laser Dentistry"), and wait.
 */
const isProvenPractice = (name: string, beside: string) => {
  // ("Tidewater Heart, PA": how a firm's name ends says nothing of it.)
  const said = words(name.replace(/,?\s+(?:P\.?A|P\.?C|P\.?L\.?L\.?C|L\.?L\.?C|Inc|Ltd|DDS|PT)\.?$/u, ""));
  const all = said.join(" ");
  if (NO_WORKPLACE.test(all) || NO_PRACTICE.test(all) || said.some((word) => NOT_A_NAME.has(word)))
    return false;
  const last = said.at(-1) ?? "";
  const isCare = (word: string) =>
    [SPECIALTY_PARTS, QUALIFIER, NARROWER, CARED_FOR].some((list) => list.has(word)) ||
    FIELD_ENDING.test(word);
  // ("Pediatric Associates", "Kidney Care Consultants": only a practice calls itself so.)
  if (
    /^(?:associates|partners|specialists|consultants|physicians)$/.test(last) &&
    said.some((word) => isCare(word) || (isPlaceWord(word) && word !== "medical" && word !== last)) &&
    !isPraise(name)
  )
    return true;
  // ("The Neurology Center", "Family Foot & Ankle Clinic": a place by its last word, and nothing but care before it.)
  if (
    /^(?:center|centre|clinic|institute|hospital)$/.test(last) &&
    said
      .slice(0, -1)
      .every((word) => (isCare(word) || SMALL.has(word)) && !NO_OWN.has(word) && !OFFERED.has(word)) &&
    said.some((word) => SPECIALTY_PARTS.has(word) || NARROWER.has(word))
  )
    return true;
  if (
    last === "physicians" &&
    said.length > 1 &&
    (said[0] === "family" || !(isTitleWord(said[0]!) || SLOGAN_WORD.has(said[0]!)))
  )
    return true;
  // "Three Rivers Heart & Vascular", "Pine Ridge Internal Medicine", "Women's Care of Alder County": what is cared
  // for, with a name of its own (which has to prove itself: "Aquatic Therapy" is a service).
  const field =
    (isCare(last) && !TREATS.test(last)) ||
    (TREATS.test(last) && isCare(said.at(-2) ?? "")) ||
    /(?:^| )(?:care|therapy|center|medicine) of /.test(all);
  if (!placeOf(name) && !PRACTICE_END.test(all) && !field) return false;
  if (placeOf(name) && (isPraise(name) || isOffer(name))) return false;
  const own: readonly string[] = said.filter(
    (word) =>
      word.length > 1 &&
      !isPlaceWord(word) &&
      !isTitleWord(word) &&
      ![NARROWER, SLOGAN_WORD, OFFERED, CARED_FOR, SERVED, JOB_WORD, POST_WORD, NO_OWN].some((list) =>
        list.has(word),
      ) &&
      !TREATS.test(word),
  );
  const isNamed = (word: string) =>
    NAMING.has(word) || NAMING_END.test(word) || (word.length > 3 && beside.includes(word));
  if (said.some((word) => (own.includes(word) || REGION.has(word)) && isNamed(word))) return true;
  // ("Sable Family Medicine": nothing but a practice has a word of its own before that.)
  const before = /^(.+) (?:primary care|urgent care|family (?:medicine|practice|care|health))$/
    .exec(all)?.[1]
    ?.split(" ");
  if (before?.every((word) => own.includes(word)) && !/(?:ate|ing|ed|ive|ent|ful|.{3}able)$/.test(before[0]!))
    return true;
  if (!placeOf(name)) return false;
  // "Children's Hospital of Example", "Kestner Skin Center": the noun is a place's, and what it is for is care.
  // ("Clínica Dental Sonrisa", "Consultorio Arce": the kind first, and whatever it is called.)
  if (/^(?:clinica|consultorio|centro (?:medico|dental|de salud)) \S/.test(all) && !isSpoken(name))
    return true;
  const noun =
    said.some((word) => PLACE_NOUN.test(word) || PHARMACY_WORD.has(word)) ||
    / dental arts(?: |$)/.test(` ${all}`) ||
    // ("Franklin Home Health", "Baptist Hospice")
    /(?:^| )(?:hospice|home health)(?: (?:agency|services|inc|llc))?$/.test(all);
  const cares = said.some(
    (word) =>
      /^(?:clinics?|clinica|hospitals?|cancer|counseling|recovery|consejeria|(?:medic|pediatric|familiar|odontolog|oftalmolog).*)$/.test(
        word,
      ) ||
      PHARMACY_WORD.has(word) ||
      (isPlaceWord(word) && !PLACE_NOUN.test(word)) ||
      [SPECIALTY_PARTS, QUALIFIER, NARROWER, CARED_FOR].some((list) => list.has(word)),
  );
  return noun && cares && own.some((word) => !/(?:able|ible|ional|ized|ive|ative|ful|ing|ed)$/.test(word));
};
/** An email whose first half holds a part of their name. */
const isTheirEmail = (email: string, name = "") => {
  const box = fold(email.split("@")[0]!);
  // (Of "Crabtree-Solano" either half will do.)
  const halves = [...fold(name).matchAll(/(\p{L}{4,})-(\p{L}{4,})/gu)].flatMap((one) => [one[1]!, one[2]!]);
  return [...bareContactName(name).split(" "), ...halves].some(
    (word) => word.length > 2 && box.includes(word),
  );
};
/** What a practice calls its own mailbox. */
const SHARED_MAILBOX =
  /^(?:info|hello|hola|contact|contacto|office|oficina|admin|care|team|clinic|clinica|front.?desk|reception|recepcion|appointments?|citas|scheduling|mail|email|correo|support|help|questions|ask|welcome|dr|doctor|doctora)\b/;
/** On a card an email is theirs: with their name, the practice's shared one, or one called as the practice is. */
const isCardEmail = (
  { email = "", name, placeName = "", address = "" }: Reading<ContactField>["values"],
  /** The card's websites, folded. */
  sites: readonly string[],
) => {
  const box = fold(email.split("@")[0]!);
  const domain = fold(email.slice(email.indexOf("@")));
  // (A word of care at a domain called as they are, or as the practice is: "smile@kapoorortho.example".)
  const isCares = words(box).every(
    (word) => SLOGAN_WORD.has(word) || CARED_FOR.has(word) || isPlaceWord(word) || SPECIALTY_PARTS.has(word),
  );
  const names = [
    ...bareContactName(name ?? "").split(" "),
    ...words(placeName).filter((word) => !isPlaceWord(word)),
  ];
  if (isCares && names.some((word) => word.length > 3 && !isTitleWord(word) && domain.includes(word)))
    return true;
  // (Anybody has an "info@": a printer's or an insurer's stands on a card too. Its domain says whose it is.)
  const initials = words(placeName)
    .map((word) => word[0])
    .join("");
  const isCalledSo =
    [...names, ...words(placeName), ...words(address)].some(
      (word) => word.length > 3 && !isPlaceWord(word) && !STREET_WORD.test(word) && domain.includes(word),
    ) ||
    (initials.length > 2 && domain.startsWith(`@${initials}`)) ||
    sites.some((site) => site.includes(domain.slice(1)));
  if (/(?:assistant|asst|secretary|billing)/.test(box)) return false;
  return (
    isTheirEmail(email, name) ||
    (SHARED_MAILBOX.test(box) && isCalledSo) ||
    words(placeName).some((word) => word.length > 3 && box.includes(word))
  );
};
/** Places people have a number for in their own right, beside their doctor's. */
const APART = set(
  "hospital home hospice agency services service imaging dialysis residence living lodge manor program institute",
);
/** Those among them that a clinician's card names as its practice. */
const WORKPLACE = set("hospital institute service services program");
/**
 * A number and words that no street's word ends: "2 Convenient Locations" as well as "100 Placeholder". One that a
 * sentence has too ("5 Star Rated Park") is a street's only with its town.
 */
const isGuessedStreet = (line: string, address: readonly string[]) =>
  /^\d/.test(line) &&
  !STREET_WORD.test(fold(line)) &&
  !isUnit(line) &&
  !isCity(line) &&
  !(isStreet(line) && address.some((one) => isCity(one) || HAS_TOWN.test(one)));
/** Letters after a name that no list has, whichever they are: "RN, ICU" may be where they work. */
const hasUnknownLetters = (name: string) => {
  const all = name.split(new RegExp(`${PARTS}|\\s+`, "u")).filter(Boolean);
  const from = all.findIndex((word, i) => i > 0 && isCredential(word));
  return from > 0 && all.slice(from).some((word) => !isCredential(word) && !isLettersBeside(word));
};
/** A title no word list proves: "Ana Pine Office Manager" ends as a job does, and starts as a name. */
const isGuessedTitle = (said: string) => {
  const all = words(said);
  const unknown = (word = "") => !isTitleWord(word) && !JOB_WORD.has(word) && !JOB_ENDING.has(word);
  if (!JOB_ENDING.has(all.at(-1) ?? "") || HEALTH_FIELD.test(all.join(" "))) return false;
  // ("Pat Sample Surgery Scheduler": two words of no job's, whatever follows them.)
  return isSpecialty(said)
    ? all.length > 3 && all.slice(0, 2).every((word) => unknown(word) && !isSpecialty(word))
    : all.some(unknown);
};
/** "Pat Sample, Office Manager": somebody else, and their job. */
const isOthersJob = (said: string) => {
  const parts = said.split(", ");
  return parts.some((part, i) => {
    const next = parts[i + 1];
    return (
      !!next &&
      JOB_ENDING.has(words(next).at(-1) ?? "") &&
      words(part).length >= 2 &&
      !isSpecialty(part) &&
      !words(part).some((word) => isTitleWord(word) || JOB_WORD.has(word) || JOB_ENDING.has(word))
    );
  });
};
/** "Internal Medicine, Amity Health - Internal Medicine", "Social Worker, Department of Social Work": where, joined to what. */
const isMoreThanWork = (said: string) =>
  said
    .split(", ")
    .slice(1)
    .some(
      (part) =>
        // ("Rheumatology / Advanced Rheumatology": a practice's name, or a promise.)
        /^(?:advanced|premier|complete|total|modern|comprehensive|elite|precision|integrated)(?: |$)/.test(
          words(part).join(" "),
        ) ||
        // ("Cardiology / Department of Cardiology" says it twice.)
        (/^(?:department|dept|division) of /.test(words(part).join(" ")) &&
          !words(part)
            .slice(2)
            .every((word) => ` ${words(said.split(", ")[0]!).join(" ")} `.includes(` ${word} `))) ||
        (!!kindNamed(part) &&
          words(part).some(
            (word) =>
              !isPlaceWord(word) &&
              !isTitleWord(word) &&
              !NARROWER.has(word) &&
              !JOB_WORD.has(word) &&
              !JOB_ENDING.has(word) &&
              !FIELD_ENDING.test(word),
          )),
    );
/** "Medical Director, Family Medicine": a post at the office joined to what they do. */
const isPostJoined = (said: string) => {
  const parts = said.split(", ").map((part) => words(part).join(" "));
  return (
    parts.length > 1 &&
    parts
      .slice(0, -1)
      .some(
        (part) =>
          JOB_OF.test(part) ||
          /(?:^| )(?:director|directora|(?<!(?:case|care|nurse) )manager|gerente|chief|president|founder|owner|chair|chairman|supervisor|administrator|partner|lead|head|jef[ae])$/.test(
            part,
          ) ||
          part.split(" ").some((word) => POST_WORD.has(word)),
      )
  );
};
/** A desk or a line, not a somebody: "Nurse Advice Line", "Billing Specialist". */
const IS_DESK = /\b(?:advice|line|hotline|desk|station|billing)\b/;
/** "Nurse Eve Stone", "Care Manager Eve Stone": a job, and who does it. */
const isJobAndName = (line: string) => {
  const printed = line.trim().split(/\s+/);
  const isKnown = (word: string) =>
    words(word).every(
      (one) =>
        isTitleWord(one) ||
        NARROWER.has(one) ||
        JOB_WORD.has(one) ||
        JOB_ENDING.has(one) ||
        isPlaceWord(one) ||
        FIELD_ENDING.test(one) ||
        SERVED.has(one),
    );
  const at = printed.findIndex((word) => !isKnown(word));
  return (
    at > 0 &&
    !IS_DESK.test(fold(line)) &&
    isSpecialty(printed.slice(0, at).join(" ")) &&
    printed.length > at + 1 &&
    !!personOf(printed.slice(at).join(" "))
  );
};
/** Before a number: a licence's, a crisis line's, or somebody else's at the office (with their name: "Case manager" is a label). */
const NOT_THEIRS =
  /(?<!\p{L})(?:lic(?:ense|encia)?|npi|dea|tax id|lifeline|hotline|crisis|suicide)(?!\p{L})|^(?=(?:\S+ ){2}).*(?<!\p{L})(?:secretary|assistant|manager|scheduler|coordinator)(?!\p{L})/u;
/** Two streets are two places, whatever stands between them (a box at the post office is no second one). */
const hasTwoPlaces = (address: readonly string[]) =>
  address
    .flatMap((line) => line.split(/\s*[•|;·]\s*|\s+(?:and|y)\s+/u))
    .filter((line) => isStreet(line) && /\d/.test(line) && !/^p\.?\s*o\b/i.test(line)).length > 1 ||
  // (One line may hold two, each with its town.)
  (address.join("\n").match(new RegExp(HAS_TOWN, "gu")) ?? []).length > 1;
/**
 * The last word on a person's row, whichever rule filled it: the values their own words don't prove. A rule may
 * fill a field on a guess; only what is positively known comes without a mark.
 */
const unproven = (
  values: Reading<ContactField>["values"],
  address: readonly string[],
  rows: readonly PageRow[],
  /** A label or a table's column says it is the place. */
  placeSaid: boolean,
  /** The same of the specialty. */
  specialtySaid: boolean,
  /** The lines that may name the practice again: a card's all, folded. */
  beside: string,
): ContactField[] => [
  ...(hasUnknownLetters(values.name ?? "") ? (["name"] as const) : []),
  ...(!specialtySaid &&
  values.specialty &&
  (values.specialty.split(", ").some(isGuessedTitle) ||
    isOthersJob(values.specialty) ||
    isPostJoined(values.specialty) ||
    isMoreThanWork(values.specialty))
    ? (["specialty"] as const)
    : []),
  ...(["phone", "phone2"] as const).filter((key) =>
    rows.some(({ text }) => {
      const found = phonesIn(text).find(({ number }) => number === values[key]);
      const before = words(text.slice(0, found?.at ?? 0));
      const own = new Set<string>(words(`${values.name ?? ""} ${values.specialty ?? ""}`));
      return !!found && NOT_THEIRS.test(before.filter((word) => !own.has(word)).join(" "));
    }),
  ),
  ...(values.placeName &&
  (words(values.placeName).some((word) => POST_WORD.has(word)) ||
    (!placeSaid && !isProvenPractice(values.placeName, beside)))
    ? (["placeName"] as const)
    : []),
  ...(hasTwoPlaces(address) || address.some((line) => isGuessedStreet(line, address))
    ? (["address"] as const)
    : []),
  // "Fax" on a line of its own, or "Tel/Fax" with one number: a number that has no word may be the fax's.
  ...(values.phone2 &&
  !values.phone2Label &&
  rows.some(({ text }) => FAX_ALONE.test(text) || (/[/&+]/.test(text) && isBothWithOne(text)))
    ? (["phone2"] as const)
    : []),
];

/** A line of what they are certified by. */
const IS_CERTIFICATE =
  /^(?:diplomate|fellow|member|fellowship trained|board certified|certified by|american board)(?!\p{L})/u;
/** What a card says beside its fields, word for word: no field of ours, and no cause for doubt. */
const IS_ASIDE =
  /^(?:(?:double )?board certified|(?:now )?accepting (?:all )?new patients|(?:most|all)(?: major)? insurances? (?:plans )?accepted|(?:since|est|established) \d{4}|(?:se )?habla(?:mos)? espanol|(?:hours )?by appointment(?: only)?|new patients welcome|walk ins welcome|telehealth (?:available|visits available))$/;
const isAside = (text: string) => IS_ASIDE.test(words(text).join(" "));
/** Whose the fax is, at the office: "Referral fax", "Medical records fax". */
const FAX_OF =
  /^(?:(?:referrals?|medical|records|private|secure|confidential|billing|department|dept|clinical|patient|prescriptions?|rx|refills?) )+(?:e ?fax|fax)(?: (?:line|number|no))?$/;
/**
 * A card's line that is positively accounted for: a value or a part of one, a number with a label's words, an
 * email or a website, a fax's or an hours' line, a slogan, or words that only invite a call. Any other line was
 * understood by nobody, whichever rule let it go, and the card waits.
 */
const isAccounted = (text: string, values: Reading<ContactField>["values"]) => {
  const { name, specialty, placeName, address, phoneLabel, phone2Label } = values;
  const taken = [name, specialty, placeName, address, `${name} ${specialty}`, `${specialty} ${name}`].map(
    (value) => ` ${words(value ?? "").join(" ")} `,
  );
  const isTaken = (part: string) => {
    const said = words(isDepartment(part) ? fold(part).trim().replace(SPECIALTY_LEAD, "") : part).join(" ");
    if (isFirmOf(part) && bareContactName(part) === bareContactName(name ?? "")) return true;
    return !said || taken.some((value) => value.includes(` ${said} `));
  };
  const known = new Set(words(`${phoneLabel ?? ""} ${phone2Label ?? ""}`));
  const left = (part: string) => {
    const label = labelOf(part);
    // (With a number on it, a line of hours or a website says whose it is too.)
    const phones = phonesIn(part, true);
    if (isTaken(part) || emailOf(part) || FAX_ALONE.test(part)) return false;
    if (!phonesIn(part).length && UNREAD.test(fold(part))) return false;
    if (label && (UNREAD_LABEL.test(label.label) || isTaken(label.rest))) return false;
    if (isPlainSlogan(part) || isAside(part)) return false;
    if (specialty && !/\d/.test(part) && IS_CERTIFICATE.test(fold(text).trim())) return false;
    // (The "1-" before a number is its own.)
    const rest = words(withoutPhones(part, phones).replace(EMAIL, " ").replace(WEBSITE, " ")).filter(
      (word) => !(word === "1" && phones.length),
    );
    if (!rest.length) return false;
    const said = rest.join(" ");
    return !(
      isTaken(said) ||
      isLabelWords(said) ||
      (phones.length > 0 && phones.every(({ fax }) => fax) && FAX_OF.test(said)) ||
      onlyInvites(said) ||
      rest.every(
        (word) => known.has(word) || PHONE_WORDS.has(word) || EMAIL_WORDS.has(word) || isFormLabel(word),
      )
    );
  };
  // One line that holds it all ("Mira Lark, MD, Cardiology P 555-0100 F 555-0199"): its values, whole and in any
  // order, and nothing beside them but the numbers' words and the kind of place it is ("Pharmacy: Maple Drugs").
  const isAllValues = () => {
    let said = ` ${words(withoutPhones(text, phonesIn(text, true)).replace(EMAIL, " ")).join(" ")} `;
    for (const value of [placeName, name, specialty].map((one) => words(one ?? "").join(" ")))
      if (value) said = said.replace(` ${value} `, "  ");
    const more = words(said);
    return (
      phonesIn(text).length > 0 &&
      more.every((word) => PHONE_WORDS.has(word) || /^(?:1|f|fax)$/.test(word) || word === values.kind)
    );
  };
  // An email with a stray space or comma in it was read by nobody.
  if (text.includes("@") && !values.email && !/^\s*@[\w.]+\s*$/.test(text)) return false;
  return (
    isAllValues() ||
    [[text], withLeadApart(text), text.split(new RegExp(PARTS, "u"))].some((parts) =>
      parts.every((part) => !left(part)),
    )
  );
};

/**
 * Labels and numbers each on lines of their own, that don't take turns ("555-0100 / 555-0199 / Phone / Fax"): which
 * is whose can't be told. One number has any label but a fax's. (A fax's own number, once known, is no line here.)
 */
const hasLooseLabels = (rows: readonly PageRow[], specialty = "") => {
  const kinds = rows
    .flatMap(({ cells }) => cells)
    .map(({ text }) => {
      if (DIGITS_ALONE.test(text)) return "N".repeat(phonesIn(text).length);
      const said = words(text);
      const isLabel =
        !/\d/.test(text) &&
        said.length > 0 &&
        (said.every((word) => PHONE_WORDS.has(word)) || isFormLabel(said.join(" ")));
      if (!isLabel || fold(text).trim() === fold(specialty)) return "";
      return FAX_ALONE.test(text) ? "F" : "L";
    })
    .join("");
  if (!/N/.test(kinds) || !/[LF]/.test(kinds) || /^(?:[LF]N)+F?$/.test(kinds)) return false;
  return /N.*N/.test(kinds) || /F/.test(kinds);
};

/** A letter that is a fax's only label: right before a number, at the line's end after one, or first of two ("F/P"). */
const FAX_LETTERS = /(?<![\p{L}\p{N}])f(?=[\s.:)\]|•·-]*(?:[(+]?\d{3}|$)|\s*[/&+,–-]\s*[ptomc](?!\p{L}))/giu;
/**
 * The fax's words on a contact's lines are more than its numbers in no field: a fax's number may be shown as a
 * phone, whichever rule let it. (A label for both, with one number, is a phone's.)
 */
const hasFaxAmong = (rows: readonly PageRow[], shown: ReadonlySet<string>) => {
  let said = 0;
  let left = 0;
  for (const { text } of rows) {
    const phones = phonesIn(text, FAX_SAID.test(text));
    left += phones.filter(({ number }) => !shown.has(dialled(number))).length;
    if (phones.length === 1 && PHONE_AND_FAX.test(text.slice(0, phones[0]!.at))) continue;
    said += [...text.matchAll(new RegExp(FAX_SAID, "giu"))].length;
    if (phones.length || FAX_ALONE.test(text)) said += [...text.matchAll(FAX_LETTERS)].length;
  }
  return said > left;
};
/** A number with no word on its own line, a phone's or any label's: beside a first one, it may be the fax's. */
const isBareNumber = (rows: readonly PageRow[], number: string) =>
  !rows.some(({ text }, at) => {
    const phones = phonesIn(text, true);
    const i = phones.findIndex((one) => dialled(one.number) === dialled(number));
    if (i < 0) return false;
    // (Its word may stand on the line over it.)
    const over = rows[at - 1]?.text ?? "";
    if (phones.length === 1 && DIGITS_ALONE.test(text) && onlyPhoneWords(over) && !FAX_SAID.test(over))
      return words(over).length > 0;
    // (An "E" may be a fax's F, and "No." says nothing.)
    const saysNothing = (word: string) => /^(?:e|no|num|number|numero)$/.test(word);
    const lead = words(text.slice(i ? phones[i - 1]!.end : 0, phones[i]!.at));
    if (lead.length && lead.every(saysNothing)) return false;
    return words(withoutPhones(text, phones)).some(
      (word) => (PHONE_WORDS.has(word) && !saysNothing(word)) || isFormLabel(word),
    );
  });

/** Words that say a fax's number and no more. */
const FAX_ONLY = set("fax fx f e efax telefax facsimile no num number numero line main toll free");
/**
 * All a contact's numbers were a fax's, but a word or a second number says one is a phone too ("Voice/Fax: 555-0100",
 * "Office Fax" over two): the first one, for someone to look at. No number is lost without a word.
 */
const numberBesideFax = (rows: readonly PageRow[]) => {
  if (!rows.some(({ text }) => FAX_SAID.test(text) || FAX_ALONE.test(text))) return undefined;
  const found = rows.flatMap(({ text }) => {
    const phones = phonesIn(text, true);
    const both = words(withoutPhones(text, phones)).some((word) => !FAX_ONLY.has(word));
    return kindNamed(text)
      ? []
      : phones.filter(({ fax }) => !fax || both).map(({ number }) => ({ number, both }));
  });
  return found.length > 1 || found[0]?.both ? found[0]?.number : undefined;
};

/** "Pharmacy", "Clinic": a kind of place and no more. */
const isKindAlone = (text: string) => words(text).length === 1 && !!kindNamed(text);
/** The same of a row: as one line, or each of its cells. */
const isAccountedRow = (row: PageRow, values: Reading<ContactField>["values"]) =>
  isAccounted(row.text, values) || row.cells.every(({ text }) => isAccounted(text, values));

/** A person's name without its title and the letters after it, folded: "Dr. Mira Lark, MD" is "mira lark". */
export const bareContactName = (name: string) => {
  const person = personOf(name);
  const plain = (person?.name ?? name).replace(TITLE, "");
  const all = plain
    .split(new RegExp(PARTS, "u"))
    .flatMap((part) => part.split(/\s+/))
    .filter(Boolean);
  const letters = /\p{Ll}/u.test(all[0] ?? "") ? all.findIndex((word, i) => i > 0 && isCredential(word)) : -1;
  const kept = all.filter(
    (word, i) => !isCredential(word) && !(letters > 0 && i > letters && isLetters(word)),
  );
  return fold(kept.join(" "))
    .replace(/[^\p{L}\p{N} ]/gu, "")
    .replace(/\s+/g, " ")
    .trim();
};

/** A name that ends as a firm's does: "Nora Vance, MD, PA", "Mira Lark MD, Inc.". */
const isFirmOf = (text: string) =>
  /[\s,](?:P\.?A|P\.?C|P\.?L\.?L\.?C|L\.?L\.?C|Inc|Ltd)\.?$/u.test(text.trim());

/** Capital words and nothing else: maybe a name the rules here can't prove. */
const maybeName = (text: string) => {
  const printed = text.trim().split(/\s+/);
  return (
    printed.length <= 5 &&
    !/\d/.test(text) &&
    printed.every((word) => NAME_WORD.test(word.replace(/,$/, "")) || NAME_PARTICLE.has(fold(word)))
  );
};

// ---------------------------------------------------------------------------
// An entry's first line
// ---------------------------------------------------------------------------

type Start = {
  kind: ContactKind;
  name: string;
  /** A role said as the line's label ("PCP: Mira Lark, MD"). */
  role?: string;
  /** What else stands on the line, after the name. */
  rest: string[];
  phones: Phone[];
};

/**
 * What a line opens: a person a title or a credential proves, or a role beside the name does (`beside`: the
 * rest of its row says one); or a place. Null when it opens nothing.
 */
function startOf(text: string, beside = false): Start | null {
  if (isPatient(text)) return null;
  let said = text.trim();
  let role: string | undefined;
  let labelled: "pharmacy" | "lab" | "place" | undefined;
  const label = labelOf(said);
  if (label) {
    if (PHARMACY_LABEL.test(label.label)) labelled = "pharmacy";
    else if (LAB_LABEL.test(label.label)) labelled = "lab";
    else if (PLACE_LABEL.test(label.label)) labelled = "place";
    else if (isSpecialty(label.printed)) role = label.printed;
    else if (!PERSON_LABEL.test(label.label)) return null;
    said = label.rest;
  }
  const phones = phonesIn(said).filter((phone) => !phone.fax);
  said = withoutPhones(said, phonesIn(said)).replace(/[\s,;:–—-]+$/, "");
  if (!said || isStreet(said) || isCity(said) || isUnit(said)) return null;

  if (!labelled) {
    const person = personOf(said);
    const told = !!role || beside || !!person?.rest.some(isSpecialty);
    if (person && (person.proven || told))
      return {
        kind: person.proven ? "clinician" : "person",
        name: person.name,
        ...(role && { role }),
        rest: phones.length ? person.rest.map(withoutLabels) : person.rest,
        phones,
      };
  }
  const place = placeOf(said);
  if (place && !role)
    return { ...place, kind: labelled && labelled !== "place" ? labelled : place.kind, rest: [], phones };
  // "Pharmacy: Maple Example": the label says what the name doesn't.
  if (labelled && labelled !== "place" && maybeName(said) && words(said).length >= 2)
    return { kind: labelled, name: said, rest: [], phones };
  return null;
}

/**
 * The practice a card's lines name, one right under the other: a place's name; a specialty with a name of its own
 * ("Lakeside Family Medicine"); or, `unsure`, lines that only stand where one does ("COPPER HEART", "& VASCULAR").
 */
function practiceOf(run: readonly string[]): { name: string; unsure: boolean } | null {
  const lines = run.map((line) => line.trim().replace(/[\s,;:–—-]+$/, ""));
  // "Robin Example / Practice Manager": somebody and their job.
  if (lines.some(endsInJob)) return null;
  const said = practiceIn(lines);
  return said && { ...said, unsure: said.unsure || isSpoken(said.name) };
}
const endsInJob = (line: string) => JOB_ENDING.has(words(line).at(-1) ?? "");
/** Words said to the reader, in capitals or not: a slogan's ("Your Partner In Health"), hardly a practice's name. */
const isSpoken = (line: string) => {
  const said = words(line);
  return (
    said.some((word) => SPOKEN.has(word)) ||
    // ("Maple Center for Women" and "Lark Clinic at Faketown" are places; "Caring for Hearts" is none.)
    said.some(
      (word, i) =>
        /^(?:for|at|in|para|en)$/.test(word) && !said.slice(0, i).some((one) => PLACE_NOUN.test(one)),
    ) ||
    // "Compassionate Heart Care": what is given, by nobody's name; "Lakeside Primary Care" is a practice's.
    (/^(?:care|health)$/.test(said.at(-1) ?? "") &&
      !placeOf(line) &&
      (!/^(?:primary|family|eye|senior|wound|skin|foot|home)$/.test(said.at(-2) ?? "") ||
        /(?:ate|ing|ed|ity|ent|ive|best|better|expert)$/.test(said[0]!)))
  );
};
const SPOKEN = set("your you our we us where that when comes su sus nuestro nuestra usted");
const PLACE_NOUN =
  /^(?:cent(?:er|re|ro)s?|clinics?|clinica|hospitals?|institute|associates|practice|partners|group|pharmacy|farmacia)$/;
function practiceIn(lines: readonly string[]): { name: string; unsure: boolean } | null {
  const at = lines.findIndex((line) => placeOf(line));
  if (at >= 0) return { name: lines.slice(0, at + 1).join(" "), unsure: at > 0 };
  if (!lines.length || lines.length > 3) return null;
  const name = lines.join(" ");
  // ("Meadowlark / Home Hospice" is one name; letters nobody knew over a title are none.)
  if (placeOf(name))
    return {
      name,
      unsure: lines.length > 1 && /^.{2,5}$/u.test(lines[0]!.trim()) && isLetters(lines[0]!.trim()),
    };
  const own = words(name).some((word) => !isTitleWord(word) && !NARROWER.has(word));
  if (!own || name.length > 80) return null;
  const field =
    words(name).some((word) => SPECIALTY_PARTS.has(word)) && !WORKER_ENDING.test(words(name).at(-1)!);
  return { name, unsure: lines.length > 1 || !field };
}
/** "p | 555-0100   f | 555-0199", "555-0100 | p": a mark between a label and its number parts nothing. */
const withLabelsJoined = (line: string) => {
  if (!/[•|·]/.test(line) || !phonesIn(line).length) return line;
  const isLabel = (said: string) => onlyPhoneWords(said) || isFormLabel(words(said).join(" "));
  const last = /[•|·]\s*(\p{L}[\p{L} .-]{0,24})$/u.exec(line)?.[1];
  if (last && isLabel(last) && /^\s*[(+\d]/.test(line))
    return line.replace(
      /(\d)\s*[•|·]\s*(\p{L}[\p{L}.-]{0,24}(?: \p{L}+)?)(?=\s|$)/gu,
      (all, digit: string, said: string) => (isLabel(said) ? `${digit} (${said})` : all),
    );
  // ("555-0199 fax | 555-0100": the word is the number's before it.)
  if (!words(line.slice(0, phonesIn(line)[0]!.at)).length) return line;
  return line.replace(/(\p{L}[\p{L}.-]{0,24}(?: \p{L}+)?)\s*[•|·]\s*(?=[(+\d])/gu, (all, said: string) =>
    isLabel(said) ? `${said}: ` : all,
  );
};
/** "Surgery Scheduling 555-0100", "Hospice Office 555-0100": a field or a place, and all of it the number's label. */
const isNumbersOwn = (before: string) => {
  const said = words(before);
  return (
    /^(?:scheduling|appointments?|appts|line|office|desk|call|refills?)$/.test(said.at(-1) ?? "") &&
    !onlyPhoneWords(before) &&
    !isFormLabel(said.join(" ")) &&
    said.length <= 4 &&
    (isSpecialty(before) || !!kindNamed(before))
  );
};
/** "Cardiology P: 555-0100 F: 555-0199": what somebody does or where, and the numbers' own labels after it. */
function withLeadApart(line: string): string[] {
  const first = phonesIn(line)[0];
  if (!first) return [line];
  const before = line.slice(0, first.at).trim();
  const said = withoutLabels(before);
  const kind = kindNamed(said);
  if (isNumbersOwn(before)) return [line];
  const isOwn = isSpecialty(said) || (!!placeOf(said) && kind !== "pharmacy" && kind !== "lab");
  if (
    said === before.replace(/[\s,;:|–—-]+$/, "") ||
    !isOwn ||
    isFormLabel(words(said).join(" ")) ||
    /[:：]/.test(said)
  )
    return [line];
  return [said, line.slice(line.indexOf(said) + said.length).replace(/^[\s,;|–—-]+/, "")];
}
/** A card's line that says several things between marks: "12 Oak St • T 555-0100", "Cardiology | Lark Clinic". */
function partsOf(line: string): string[] {
  const parts = line
    .split(/\s*[•|·]\s*/)
    .map((part) => part.trim())
    .filter(Boolean);
  const apart = parts.some(
    (part) =>
      phonesIn(part).length > 0 ||
      UNREAD.test(fold(part)) ||
      (placeOf(part) && isPlaceWord(words(part).at(-1)!)),
  );
  return parts.length > 1 && apart ? parts : [line];
}
/** Capital words with no number: a card's name for its practice, a title, or another's name. */
const isNameLine = (text: string) =>
  !/[\d:：@]/.test(text) && words(text).length <= 7 && words(text).length > 0 && allCapitals(text);

const isPlaceKind = (kind: ContactKind) => kind !== "clinician" && kind !== "person";

// ---------------------------------------------------------------------------
// A page's contacts
// ---------------------------------------------------------------------------

const digitsOf = (phone: string) => phone.replace(/\D/g, "");
/** A number whichever way it is printed, with or without the 1 before it. */
const dialled = (phone: string) => digitsOf(phone).replace(/^1(?=\d{10})/, "");
/** Who works in a pharmacy, by their letters or their title. */
const PHARMACIST =
  /(?<!\p{L})(?:pharm\.?d|r\.?ph|bcps|pharmacist|pharmacy technician|farmaceutic[oa])(?!\p{L})/u;
/** A number under words that don't say it is this person's: another place's, by the place's kind, or unknown ones. */
type Guess = { place?: ContactKind; said?: string };
/** More rows than a business card has are a page. */
const CARD_ROWS = 20;
/** Nothing but digits as a phone number has them. */
const DIGITS_ALONE = /^[\d\s().+x-]+$/i;
/**
 * Told a page's lines in order, whether each is the word "Fax" alone or the number under it: that number is
 * nobody's phone. `alone`: the line stands in no column and shares its row with nothing.
 */
const faxReader = () => {
  let under = false;
  return (text: string, alone: boolean): "word" | "number" | null => {
    const was = under;
    under = alone && FAX_ALONE.test(text);
    if (under) return "word";
    return was && alone && DIGITS_ALONE.test(text) ? "number" : null;
  };
};

/** Two rows or more of four cells, each with a person, a practice and a phone: a table with no headings. */
const hasPlacesBeside = (lines: ScanText["lines"]) => {
  const isPerson = (text: string) => {
    const start = startOf(text);
    return !!start && !isPlaceKind(start.kind);
  };
  /** Three cells are a table's row only where the third says what they do; four, by a number as well. */
  const isRow = (cells: readonly string[]) =>
    cells.length > 2 &&
    cells.filter(isPerson).length === 1 &&
    cells.filter((text) => placeOf(text)).length === 1 &&
    (cells.some((text) => isSpecialty(text) && !placeOf(text) && !isPerson(text)) ||
      (cells.length > 3 && cells.some((text) => DIGITS_ALONE.test(text) && phonesIn(text).length > 0)));
  const level = ({ box }: (typeof lines)[number]) =>
    lines.filter(({ box: at }) => at && box && Math.abs(at.y - box.y) < box.height).map(({ text }) => text);
  const rows = lines.map((line) =>
    line.box ? (isPerson(line.text) ? level(line) : []) : line.text.split("\t"),
  );
  return rows.filter(isRow).length > 1;
};
/** Headings level with each other, one for the contact's name and one for where they work. */
const hasPlaceColumn = (lines: ScanText["lines"]) => {
  const cells = lines.flatMap(({ text, box }, i) =>
    text.split("\t").flatMap((cell) => {
      const said = words(cell).join(" ");
      const kind = HEADS.find(([, pattern]) => pattern.test(said))?.[0];
      return kind === "name" || kind === "place"
        ? [{ kind, y: box ? box.y + box.height / 2 : i, tall: box?.height ?? 1 }]
        : [];
    }),
  );
  if (hasPlacesBeside(lines)) return true;
  return cells.some(
    (one) =>
      one.kind === "name" &&
      cells.some((two) => two.kind === "place" && Math.abs(two.y - one.y) < one.tall / 2),
  );
};

export function contactRows(text: Pick<ScanText, "lines">): ScanRow<ContactField>[] {
  const lines = text.lines.map((line) => {
    const plain = withLabelsJoined(
      line.text
        .replace(/\s{40,}/g, " ".repeat(8))
        // ("Mira Lark, MD (she/her)")
        .replace(/ *\((?:she|he|they|ella|él|elle)\/[\p{L}/ ]{2,20}\)/giu, "")
        // Dots that lead to a number, and a number's long hyphens.
        .replace(/\s*(?:\.{4,}|(?:\s\.){3,}|…+)\s*/g, "  ")
        .replace(/(?<=\d)[‐‑–−](?=\d{3,4}(?!\d))/g, "-")
        // An area code printed or read apart from its number: "( 555 ) 555-0100", "555 / 555-0100", "555•555•0100".
        .replace(/(?<!\d)[([]? *(\d{3}) *[)\]] *[-./]? *(?=\d{3}[ .-]\d{4}(?!\d))/g, "($1) ")
        .replace(
          /(?<![\d#])(?<!(?:suite|ste|room|rm|unit|floor|box)\.? *)(\d{3})(?: +\/ *| *\/ +|- +| +- *)(?=\d{3}[ .-]\d{4}(?!\d))/gi,
          "$1-",
        )
        .replace(/(?<!\d)(\d{3}) ?[·•|] ?(\d{3}) ?[·•|] ?(?=\d{4}(?!\d))/g, "$1.$2."),
    );
    return plain === line.text ? line : { ...line, text: plain };
  });
  // Under a table's "Location" a practice's name is one of the row's cells, and heads no list of its own.
  const inTable = hasPlaceColumn(lines);
  const opens = (line: string) => {
    const start = startOf(line);
    return start && !(inTable && isPlaceKind(start.kind)) ? "contact" : false;
  };
  const rows = captioned(pageRows({ lines }, opens));
  const found = contactsIn(rows);
  // A card in two columns, its name in the right one beside the logo: no row opens at it. Read a column at a time.
  const isPerson = (line: string) => {
    const start = startOf(line);
    return !!start && !isPlaceKind(start.kind);
  };
  const names = rows.flatMap((row) => row.cells.filter((cell) => isPerson(cell.text)));
  const none = !found.some(({ reading }) => !isPlaceKind(reading.values.kind as ContactKind));
  if (rows.length > CARD_ROWS || rows.some(headerOf)) return found;
  if (!none)
    return names.length === 1 && isSideBySide(rows) ? besideOneAnother(rows, found, isPerson) : found;
  if (names.length) return names.length === 1 ? contactsIn(byColumn(rows)) : found;

  // "Rebekah Sandoval, MA" over "Medical Assistant": letters that are a degree's too, told by the job.
  const assistant = rows.findIndex(
    ({ text, cells }, i) =>
      cells.length === 1 && /,\s*C?MA$/u.test(text) && !!rows[i + 1] && isSpecialty(rows[i + 1]!.text),
  );
  if (assistant >= 0 && rows[assistant + 1]!.cells.length === 1) {
    const [row, under] = [rows[assistant]!, rows[assistant + 1]!];
    const bare = row.text.trim().replace(/,\s*C?MA$/u, "");
    const text = `${bare}, ${under.text.trim()}`;
    if (isPerson(text))
      return contactsIn([
        ...rows.slice(0, assistant),
        { ...row, cells: [{ ...row.cells[0]!, text }], text },
        ...rows.slice(assistant + 2),
      ]).map(({ reading, ...contact }) => {
        const name = reading.values.name === bare ? row.text.trim() : reading.values.name;
        return { ...contact, reading: { ...reading, values: { ...reading.values, name } } };
      });
  }

  // A name no letters prove on its own line: what stands right under it says it is a person's.
  const cells = byColumn(rows);
  const namesOver = (says: (line: string) => boolean) =>
    cells.flatMap((row, i) => {
      const next = cells[i + 1];
      const tall = row.place.bottom - row.place.top || 1;
      const near = next && next.place.top >= row.place.top && next.place.top - row.place.bottom <= tall * 2;
      return near && !isPatient(row.text) && maybeName(row.text) && personOf(row.text) && says(next.text)
        ? [i]
        : [];
    });
  // (After one we know, any other capitals are letters too.)
  const lettersUnder = namesOver((line) => {
    const [first, ...more] = line.split(/[\s,;|·•]+/).filter(Boolean);
    return !!first && isCredential(first) && more.every((word) => isCredential(word) || isLetters(word));
  });
  if (lettersUnder.length === 1) {
    const at = lettersUnder[0]!;
    const text = `${cells[at]!.text.trim().replace(/,$/, "")}, ${cells[at + 1]!.text.trim()}`;
    const whole = { ...cells[at]!, cells: [{ ...cells[at]!.cells[0]!, text }], text };
    return contactsIn([...cells.slice(0, at), whole, ...cells.slice(at + 2)]);
  }
  // A title under it may be a practice's too: the one place read is shown with both lines, and waits.
  const titleUnder = namesOver((line) => isSpecialty(line) || isTitle(line) || !!placeOf(line))[0];
  if (titleUnder === undefined || found.length !== 1) return found;
  const { byField: _, ...place } = found[0]!;
  const lost = `${cells[titleUnder]!.text}\n${cells[titleUnder + 1]!.text}`;
  return [{ ...place, source: `${lost}\n${place.source}`, doubt: place.doubt ?? "unsure" }];
}

/**
 * A card in two columns whose rows are no lines of anything ("Robin Example, MD    12 Placeholder Rd"): read a column
 * at a time where that makes it one contact. Where it doesn't, whose the other places' lines are stays to be asked.
 */
function besideOneAnother(
  rows: readonly PageRow[],
  found: ScanRow<ContactField>[],
  isPerson: (line: string) => boolean,
): ScanRow<ContactField>[] {
  // A table's row holds all of one contact, and a label stands beside its number.
  const isTable = rows.some((row) => row.cells.length > 2 && row.cells.some(({ text }) => isPerson(text)));
  const isForm = rows.some(({ cells }) =>
    cells.some(
      ({ text }, i) =>
        !!cells[i + 1] &&
        (labelOf(text)?.rest === "" ||
          (DIGITS_ALONE.test(cells[i + 1]!.text) && /\p{L}/u.test(text) && onlyPhoneWords(text))),
    ),
  );
  const hasOthers = found.some(({ reading }) => /^(?:pharmacy|lab)$/.test(reading.values.kind ?? ""));
  if (found.length === 1 || isTable || isForm || hasOthers) return found;
  const whole = contactsIn(byColumn(rows));
  if (whole.length === 1) return whole;
  return found.map((row) => ({ ...row, doubt: row.doubt ?? ("unsure" as const) }));
}

/** A place that covers both: a row joined of two leaves no gap where the second stood. */
const covering = (one: PageRow["place"], two: PageRow["place"]) => ({
  ...one,
  left: Math.min(one.left, two.left),
  top: Math.min(one.top, two.top),
  right: Math.max(one.right, two.right),
  bottom: Math.max(one.bottom, two.bottom),
});
/** Numbers side by side with their labels side by side over them, or under: each read with its own. */
function captioned(rows: readonly PageRow[]): PageRow[] {
  const isNumberCell = (text: string) => DIGITS_ALONE.test(text) && phonesIn(text).length === 1;
  const isLabelCell = (text: string) =>
    /\p{L}/u.test(text) && (onlyPhoneWords(text) || isFormLabel(words(text).join(" ")));
  const all = (row: PageRow | undefined, is: (text: string) => boolean, one: boolean) =>
    !!row && (one ? row.cells.length === 1 : row.cells.length > 1) && row.cells.every(({ text }) => is(text));
  const numbers = (row?: PageRow) => all(row, isNumberCell, false);
  const labels = (row?: PageRow) => all(row, isLabelCell, false);
  const number = (row?: PageRow) => all(row, isNumberCell, true);
  const label = (row?: PageRow) => all(row, isLabelCell, true);
  // Under a number on a page of several, "Nurse" or "Pharmacy" may as well head the next contact.
  const opens = rows.map((row) => startOf(row.text));
  const several = opens.filter((start) => start && !isPlaceKind(start.kind)).length > 1;
  const joined: PageRow[] = [];
  for (let i = 0; i < rows.length; i++) {
    const [row, next] = [rows[i]!, rows[i + 1]];
    // "555-0100 | Office": each label in a cell of its own, right of its number.
    // (Not where a number alone stands over the run and a label alone under it: the labels are a line off.)
    const isPair = (one?: PageRow) =>
      one?.cells.length === 2 && isNumberCell(one.cells[0]!.text) && isLabelCell(one.cells[1]!.text);
    let [top, foot] = [i, i];
    while (isPair(rows[top])) top--;
    while (isPair(rows[foot])) foot++;
    if (
      !(isPair(row) && number(rows[top]) && label(rows[foot])) &&
      row.cells.length % 2 === 0 &&
      row.cells.every(({ text }, k) => (k % 2 ? isLabelCell(text) : isNumberCell(text)))
    ) {
      const at = row.cells.flatMap((_, k) => (k % 2 ? [] : [k]));
      const cells = at.map((k) => ({
        ...row.cells[k]!,
        text: `${row.cells[k + 1]!.text.replace(/[\s:：]+$/, "")}: ${row.cells[k]!.text}`,
      }));
      const places = at.map((k) => covering(row.places[k]!, row.places[k + 1]!));
      joined.push({ ...row, cells, places, text: cells.map(({ text }) => text).join(" ") });
      continue;
    }
    // "555-0100 / Phone / 555-0199 / Fax", a line each: the labels stand under, where none stands over the first.
    if (!several && number(row) && !label(rows[i - 1]) && !number(rows[i - 1])) {
      let end = i;
      while (number(rows[end]) && label(rows[end + 1])) end += 2;
      // (One number over "Fax" and no more: the fax's own number may be missing, so nothing is joined.)
      const lone = end === i + 2 && FAX_ALONE.test(rows[i + 1]!.text);
      const heading = end === i + 2 && !!opens[end];
      if (end > i && !lone && !heading && !number(rows[end])) {
        for (; i < end; i += 2) {
          const text = `${rows[i + 1]!.text.replace(/[\s:：]+$/, "")}: ${rows[i]!.text}`;
          const place = covering(rows[i]!.place, rows[i + 1]!.place);
          joined.push({
            ...rows[i]!,
            cells: [{ ...rows[i]!.cells[0]!, text }],
            text,
            place,
            places: [place],
          });
        }
        i--;
        continue;
      }
    }
    const over = labels(row) && numbers(next);
    if (!next || row.cells.length !== next.cells.length || !(over || (numbers(row) && labels(next)))) {
      joined.push(row);
      continue;
    }
    const [said, numbered] = over ? [row, next] : [next, row];
    const cells = numbered.cells.map((cell, k) => ({
      ...cell,
      text: `${said.cells[k]!.text.replace(/[\s:：]+$/, "")}: ${cell.text}`,
    }));
    joined.push({
      ...numbered,
      cells,
      text: cells.map(({ text }) => text).join(" "),
      place: covering(row.place, next.place),
      places: row.places.map((place, k) => covering(place, next.places[k]!)),
    });
    i++;
  }
  return joined;
}

/** Every cell with its place. */
const cellsOf = (rows: readonly PageRow[]) =>
  rows.flatMap((row) => row.cells.map((cell, i) => ({ text: cell.text.trim(), ...row.places[i]! })));
/** Lines that start in two columns or more, further apart than one block's lines are ever set in. */
const isSideBySide = (rows: readonly PageRow[]) => {
  const cells = cellsOf(rows);
  const talls = cells.map(({ top, bottom }) => bottom - top).sort((a, b) => a - b);
  const tall = talls[Math.floor(talls.length / 2)] || 1;
  // (A centered card's lines start anywhere, but cover one another; a column's stand clear of the other's.)
  return cells.some((one) =>
    cells.some((two) => two.left - one.right > tall && two.left - one.left > 6 * tall),
  );
};

/** Each cell a row of its own, the left column's first. */
function byColumn(printed: readonly PageRow[]): PageRow[] {
  // A label in one column and its number in the next ("Fax:    555-0199") are one line.
  const rows = printed.map((row) => {
    const cells: PageRow["cells"] = [];
    const places: PageRow["places"] = [];
    row.cells.forEach((cell, i) => {
      const before = cells.at(-1);
      const isLabel = !!before && !/\d/.test(before.text) && /\p{L}/u.test(before.text);
      const says = isLabel && (onlyPhoneWords(before.text) || isFormLabel(words(before.text).join(" ")));
      if (says && DIGITS_ALONE.test(cell.text) && phonesIn(cell.text).length) {
        cells[cells.length - 1] = { ...cell, text: `${before.text.replace(/[\s:：]+$/, "")}: ${cell.text}` };
        places[places.length - 1] = covering(places.at(-1)!, row.places[i]!);
      } else {
        cells.push(cell);
        places.push(row.places[i]!);
      }
    });
    return { ...row, cells, places };
  });
  const cells = rows.flatMap((row) =>
    row.cells.map((cell, i): PageRow => ({
      ...row,
      cells: [cell],
      places: [row.places[i]!],
      place: row.places[i]!,
      text: cell.text,
    })),
  );
  // (A centered card's lines start anywhere, and are one column.)
  if (!isSideBySide(rows)) return cells;
  const columns: { left: number; rows: PageRow[] }[] = [];
  for (const cell of [...cells].sort((a, b) => a.place.left - b.place.left)) {
    const column = columns.at(-1);
    const tall = cell.place.bottom - cell.place.top || 1;
    if (column && cell.place.left - column.left <= 6 * tall) column.rows.push(cell);
    else columns.push({ left: cell.place.left, rows: [cell] });
  }
  return columns.flatMap((column) => column.rows.sort((a, b) => a.place.top - b.place.top));
}

function contactsIn(rows: readonly PageRow[]): ScanRow<ContactField>[] {
  const lettered = (row: PageRow, header: Header | null) => {
    const [first, next] = row.cells.filter((cell) => /\p{L}/u.test(cell.text));
    // ("Cardiologist | Mira Lark, MD | 555-0100": what they do stands in the first column, by its words or its heading.)
    const saysJob = (cell: PageRow["cells"][number]) =>
      isSpecialty(cell.text) ||
      isTitle(cell.text) ||
      (!!header && columnAt(row.places[row.cells.indexOf(cell)]!, header) === "specialty");
    if (!first || !next || row.cells.length < 3 || !saysJob(first)) return first;
    const isOne = startOf(first.text) && !placeOf(first.text);
    return !isOne && startOf(next.text, true) ? next : first;
  };
  /** What a row opens, by its first cell and what stands beside it. */
  const opening = (row: PageRow, header: Header | null) => {
    const first = lettered(row, header);
    if (!first) return null;
    const beside = row.cells.some((cell, i) => {
      if (cell === first) return false;
      const column = header && columnAt(row.places[i]!, header);
      return column ? column === "specialty" && /\p{L}/u.test(cell.text) : isSpecialty(cell.text);
    });
    return startOf(first.text, beside);
  };
  const headingOf = (row: PageRow) => {
    if (row.cells.length !== 1 || /\d/.test(row.text) || PHONE_AND_FAX.test(row.text)) return false;
    const said = words(row.text).join(" ");
    return HEADING.test(said) || (/[:：]\s*$/.test(row.text) && words(row.text).length <= 6);
  };

  // What is nobody's here: a table's top row, a heading, and the patient's lines, down to the next entry.
  const dropped = new Set<PageRow>();
  const headerFor = new Map<PageRow, Header | null>();
  /** The patient's own rows and a fax under its word: a number there is nobody's, and nothing to show. */
  const nobodys = new Set<PageRow>();
  /** A number alone on its row, by the words alone on the row over it: those are its label ("Phone:", "Pharmacy"). */
  const labelOver = new Map<PageRow, string>();
  /** The patient's among them. */
  const patients = new Set<PageRow>();
  const nobody = (row: PageRow) => {
    dropped.add(row);
    nobodys.add(row);
  };
  const numberAlone = (row?: PageRow) =>
    !!row && row.cells.length === 1 && DIGITS_ALONE.test(row.text) && phonesIn(row.text, true).length > 0;
  {
    let header: Header | null = null;
    let patient = false;
    const faxAt = faxReader();
    for (const [i, row] of rows.entries()) {
      const table = headerOf(row);
      const heading = !table && headingOf(row);
      const fax = faxAt(row.text, row.cells.length === 1);
      // Words over a number are the number's label, and end nothing: among the patient's lines, it is theirs.
      const labels = heading && fax !== "word" && numberAlone(rows[i + 1]);
      // (Two numbers under one "Fax" are read below, in doubt.)
      if (fax === "number" && phonesIn(row.text, true).length < 2) nobody(row);
      else if (labels) {
        dropped.add(row);
        if (patient) {
          nobodys.add(row);
          patients.add(row);
        } else labelOver.set(rows[i + 1]!, row.text);
      } else if (table || heading) {
        header = table;
        patient = false;
        dropped.add(row);
      } else if (row.cells.some((cell) => isPatient(cell.text))) {
        patient = true;
        patients.add(row);
        nobody(row);
      } else if (patient && !opening(row, header)) {
        patients.add(row);
        nobody(row);
      } else patient = false;
      headerFor.set(row, header);
    }
  }
  /** A row as printed, under the label that stood over it. */
  const printed = (row: PageRow) => (labelOver.has(row) ? `${labelOver.get(row)}\n${row.text}` : row.text);

  // A place's name right under a person, before any phone or address of theirs, is where they work.
  type Open = {
    person: boolean;
    name: string;
    /** They have a place already, or a phone or an address has been reached. */
    placed: boolean;
    reached: boolean;
    /** The row above is a street's: a town under it is no person. */
    street: boolean;
    /** They work in a pharmacy, by their letters or their title: the one under them is theirs. */
    pharmacist: boolean;
    last: PageRow;
  };
  let open: Open | null = null;
  const starts = (row: PageRow) => {
    if (dropped.has(row)) {
      open = null;
      return false;
    }
    const before = open;
    const tall = row.place.bottom - row.place.top || 1;
    const under =
      !!before && row.place.top >= before.last.place.top && row.place.top - before.last.place.bottom <= tall;
    const town =
      under && before.street && row.cells.every((cell) => isCity(cell.text) || isCityBare(cell.text));
    const header = headerFor.get(row) ?? null;
    const start = town ? null : opening(row, header);
    // "Nora Vance, MD, PA" under "Nora Vance, MD": what their practice is called, and nobody else.
    if (start && before?.person && before.name === bareContactName(start.name) && isFirmOf(row.text))
      return false;
    // In a table every name stands in its own column: none is another's place.
    const theirs = !header && before?.person && !before.reached && under;
    // A pharmacy or a lab is nobody's workplace on such a page: it is a contact of its own.
    const works = start?.kind === "pharmacy" ? before?.pharmacist : start?.kind !== "lab";
    const pharmacist = PHARMACIST.test(fold(row.text));
    if (start && isPlaceKind(start.kind) && theirs && works) {
      open = { ...before, placed: true, street: false, last: row };
      return false;
    }
    // (A floor said in words may head the next contact: "Second Floor" over "Robin Example, MD" is no address.)
    const street = row.cells.some(
      // (One that has its town already waits for none: "Robin Example, MD" under it is a person.)
      ({ text }) =>
        !HAS_TOWN.test(text) &&
        ((isStreet(text) && STREET_WORD.test(fold(text))) || UNIT.test(fold(text).trim())),
    );
    const reached =
      street ||
      row.cells.some(
        ({ text }) =>
          phonesIn(text, true).length > 0 || isCity(text) || (isStreet(text) && HAS_TOWN.test(text)),
      );
    if (start) {
      open = {
        person: !isPlaceKind(start.kind),
        name: bareContactName(start.name),
        placed: false,
        reached,
        street,
        pharmacist,
        last: row,
      };
      return true;
    }
    if (before)
      open = {
        ...before,
        reached: before.reached || reached,
        pharmacist: before.pharmacist || pharmacist,
        street,
        last: row,
      };
    return false;
  };

  /** The rows from here on stand under a heading that says "fax", or under a table's column that may be one. */
  const underFax = (from: number) => {
    for (let i = from - 1; i >= 0; i--) {
      const { text, cells } = rows[i]!;
      if (/\d/.test(text)) continue;
      if (cells.length > 1) {
        if (!namesColumns(rows[i]!)) continue;
        // ("Phone/Fax" heads a phone's column.)
        return cells.some(
          (cell) =>
            /^\W*f\W*$/iu.test(cell.text) ||
            FAX_SAID.test(cell.text.replace(/^.*(?:phone|tel).*?(?:fax|facsimile)/iu, "")),
        );
      }
      // (A label over its number is no heading.)
      if (numberAlone(rows[i + 1])) continue;
      if (FAX_SAID.test(text)) return !/(?<!\p{L})(?:phone|tel)/iu.test(text);
      if (words(text).some((word) => /^(?:phone|telephone|telefono)s?$/.test(word))) return false;
    }
    return false;
  };

  const read = (
    entry: readonly PageRow[],
    header: Header | null,
    /** The whole text is this one contact's card: `over`, the rows printed above the name. */
    card?: { over: readonly PageRow[] },
  ): (ScanRow<ContactField> & { alone: boolean; extra: string[]; held: boolean }) | null => {
    const top = entry[0]!;
    const first = lettered(top, header)!;
    const start = opening(top, header)!;
    const person = !isPlaceKind(start.kind);
    const values: Reading<ContactField>["values"] = { name: start.name, kind: start.kind };
    /** A doubt about the row as a whole: whose a line is, or what it says. */
    let unsure = entry.some((row) => row.unsure);
    /** The values a doubt is all about: a second one read, or one that may be the next contact's. */
    const unsureOf = new Set<ContactField>();
    /** A line that may be someone else's name: what follows it is taken by nobody. */
    let closed = false;
    /** The row a phone or an address first stood in. */
    let reachedAt = -1;
    /** Which line is being taken, and which gave the specialty last. */
    let step = 0;
    let saidAt = -2;
    const address: string[] = [];
    let addressOpen = false;
    const faxAt = faxReader();
    /** The line before was a number's label alone, with no colon ("Front desk"). */
    let labelNext = "";
    let placeSaid = false;
    let specialtySaid = false;
    /** The step at which a number stood alone, under no word. */
    let aloneAt = -2;
    /** A word stood between two numbers, either's. */
    let vague = false;
    let between = false;
    let labelAt = -2;
    /** A number under a label that doesn't say whose it is: the phone only where no other is read. */
    let stray: string | undefined;
    /** Nothing but numbers has stood since the first phone: the next one is beside it. */
    let beside = true;
    /** A line that may be somebody else's name has been passed: a second number or an email may be theirs. */
    let stranger = false;
    /** The numbers past the second: in no field. */
    const extra: string[] = [];
    /** A card's numbers, by where they stand: the order they are printed in, whichever line was read first. */
    const numbers: { top: number; number: string; label?: string; guess?: Guess }[] = [];
    let printedAt = top.place.top;
    /** A card's lines of capital words nobody took, by the step they stood at. */
    const loose: { said: string; step: number }[] = [];
    /** The row under this one is a town's or a suite's. */
    let overTown = false;
    /** The row under this one is a street's. */
    let overStreet = false;
    /** The row under this one is a number and nothing else. */
    let overNumber = false;
    /** No row stands under this one. */
    let isLast = false;
    /** A card's running words, taken for a slogan. */
    const passed: string[] = [];

    /** Only the numbers put `phone2` in doubt, so that a card's can be let go of once it is known for one. */
    const phone = (
      { number, label, maybeFax, odd }: Pick<Phone, "number" | "label" | "maybeFax" | "odd">,
      at: number,
      guess?: Guess,
    ) => {
      if (closed) return;
      if (maybeFax || odd) unsure = true;
      if (card) {
        if (!stranger || !numbers.length) numbers.push({ top: printedAt, number, label, guess });
        if (reachedAt < 0) reachedAt = at;
        return;
      }
      if (!values.phone) {
        values.phone = number;
        if (label) values.phoneLabel = label;
      } else if (!stranger && dialled(values.phone) !== dialled(number)) {
        if (!values.phone2) {
          values.phone2 = number;
          if (label) values.phone2Label = label;
          // (On a page of several, a further number on the same row with no word of its own may be a fax's column.)
          if (!beside || (!label && at === reachedAt)) unsureOf.add("phone2");
        } else if (dialled(values.phone2) !== dialled(number)) {
          extra.push(number);
          unsureOf.add("phone2");
        }
      }
      if (reachedAt < 0) reachedAt = at;
    };
    /**
     * Numbers with a label and nothing else, on one line or the label over them. A phone's label, a person's or
     * a role's gives them to this contact, and so does the name of its own kind of place ("Pharmacy:" under a
     * pharmacy). Another kind's are that place's, taken by nobody; any other label's fill the phone where there
     * is none. Either way the row waits, and its lines show the number.
     */
    const labelled = (label: string, numbers: readonly Phone[], at: number) => {
      const said = words(label).join(" ");
      const named = kindNamed(label);
      const own =
        PHONE_LABEL.test(said) ||
        PERSON_LABEL.test(said) ||
        isSpecialty(label) ||
        named === start.kind ||
        (isFormLabel(said) && !named);
      // ("Nurse Pam:", "Surgery Scheduler:": a job that isn't this person's, and may be somebody's own number.)
      // (All words of a job, "Case manager:", are a label as any other.)
      const theirs = new Set(words(`${values.specialty ?? ""} ${start.role ?? ""}`));
      const isJobs = (word: string) =>
        theirs.has(word) ||
        isTitleWord(word) ||
        NARROWER.has(word) ||
        JOB_WORD.has(word) ||
        JOB_ENDING.has(word);
      const another =
        !!card &&
        isSpecialty(label) &&
        !isFormLabel(said) &&
        !isLabelWords(said) &&
        !IS_DESK.test(said) &&
        (!words(label).every(isJobs) ||
          /(?:^| )(?:scheduler|secretary|assistant|biller|receptionist)$/.test(said));
      // A card's number is its one person's, whatever stands before it: the words are its label, as printed. It is
      // a guess where they are none we know ("Robin"), or a kind of place's that may be another than theirs.
      const known = own || isFormLabel(said) || isLabelWords(said);
      const guess =
        another && !named
          ? {}
          : own && !(named && card)
            ? undefined
            : named
              ? { place: named, said }
              : known
                ? undefined
                : {};
      // A label that only says whose number it is calls it nothing.
      const says =
        /^\d+$/.test(said) ||
        PERSON_LABEL.test(said) ||
        onlyPhoneWords(label) ||
        (!card && !!named && !isSpecialty(label));
      const called = says || PHONE_LABEL.test(said) ? undefined : withoutMarks(label);
      for (const [i, found] of numbers.entries()) {
        if (found.fax || FAX_LABEL.test(said)) continue;
        // (The label over a line is its first number's: a further one has the word printed at it, or none.)
        if (card) phone({ ...found, label: i ? found.label : (called ?? found.label) }, at, guess);
        else if (own) phone({ ...found, label: found.label ?? called }, at);
        else if (!closed) {
          unsure = true;
          if (FILL_FIRST && !named) stray ??= found.number;
        }
      }
    };
    /**
     * A card's line of numbers, one to three words before one of them at least: "Pager: 555-0100", "Clinic
     * 555-0101  Fax 555-0199". False where the words are somebody's name, a specialty or a place's own name.
     */
    const cardNumbers = (line: string, at: number) => {
      const phones = phonesIn(line);
      const last = phones.at(-1);
      if (!last || words(line.slice(last.end)).length) return false;
      const leads = phones.map((found, i) =>
        line.slice(i ? phones[i - 1]!.end : 0, found.at).replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ""),
      );
      const isLabel = (lead: string) => {
        const said = words(lead);
        return (
          said.length <= 3 &&
          !lead.match(EMAIL) &&
          !lead.match(WEBSITE) &&
          !personOf(lead) &&
          !PERSON_LABEL.test(said.join(" ")) &&
          !UNREAD_LABEL.test(said.join(" ")) &&
          // ("Nurse line" is a job's word too: before a number, it is the number's.)
          (isFormLabel(said.join(" ")) || !isSpecialty(lead)) &&
          !isStreet(lead) &&
          !isUnit(lead) &&
          (said.length === 1 || isFormLabel(said.join(" ")) || !placeOf(lead))
        );
      };
      if (leads.every(onlyPhoneWords) || !leads.every((lead) => onlyPhoneWords(lead) || isLabel(lead)))
        return false;
      phones.forEach((found, i) => {
        if (onlyPhoneWords(leads[i]!)) {
          if (!found.fax) phone(found, at);
        } else labelled(leads[i]!, [found], at);
      });
      return true;
    };
    const street = (line: string, at: number) => {
      if (closed) return;
      // (Washington's letters may be a chiropractor's: kept, and asked about.)
      const isShapeOnly = isUnit(line) && !isStreet(line) && !isCity(line) && !isProvenUnit(line);
      if (isDirections(line) || isShapeOnly || isWashington(line)) unsureOf.add("address");
      // (On a page of several it could be the next contact's name: a second number or an email under it may be theirs.)
      if (!card && isWashington(line)) stranger = true;
      // A second address, apart from the first, may be the next contact's.
      const hasTown = address.some((one) => HAS_TOWN.test(one) || isCity(one));
      if (address.some((one) => fold(one) === fold(line))) return;
      // (A card's stands in one block, a number beside its lines at most: it is whole once its town is said.)
      if (address.length && !addressOpen && (!card || hasTown)) unsureOf.add("address");
      // Filling first, it is shown with the first, the row in doubt: nothing read is left out.
      if (FILL_FIRST || !address.length || addressOpen) address.push(line.trim());
      addressOpen = true;
      if (reachedAt < 0) reachedAt = at;
    };
    const specialty = (said: string, at: number) => {
      if (closed) return;
      const plain = said.trim().replace(/[\s,;:–—-]+$/, "");
      if (!plain) return;
      // ("Excellence in Family Medicine" is a promise.)
      if (words(plain).some((word) => SLOGAN_MARK.has(word)) && !specialtySaid) unsureOf.add("specialty");
      const known = new Set(words(values.specialty ?? ""));
      const again = words(fold(plain).replace(SPECIALTY_LEAD, ""));
      if (values.specialty && isDepartment(plain) && again.every((word) => known.has(word))) {
        saidAt = step;
        return;
      }
      // Under a line of its own with a phone or an address, it may be a heading over the next contact.
      if (reachedAt > 0 && at > reachedAt) {
        unsureOf.add("specialty");
        if (FILL_FIRST && !values.specialty) values.specialty = plain;
      } else if (!values.specialty) values.specialty = plain;
      else if (fold(values.specialty) === fold(plain)) return;
      // A role and a specialty, one right under the other, are both theirs.
      else if (saidAt === step - 1) values.specialty = `${values.specialty}, ${plain}`;
      else unsureOf.add("specialty");
      saidAt = step;
    };
    const worksAt = (name: string) => {
      if (closed) return;
      if (!person) unsure = true;
      else if (values.placeName && fold(values.placeName) !== fold(name)) unsureOf.add("placeName");
      else values.placeName = name;
    };
    const left = (said: string, alone = false) => {
      if (card && alone && isNameLine(said)) {
        loose.push({ said, step });
        // After the name's own numbers it may be another's, with theirs under it.
        stranger ||= reachedAt >= 0 && !!personOf(said);
        return;
      }
      unsure = true;
      // Right under a clinician's name stands their title, in words no list has; further down, "Daughter: Robin".
      const titled = start.kind === "clinician" && step === 1 && reachedAt < 0;
      const labelledName = labelOf(said)?.rest;
      const name = !!personOf(said) || (maybeName(said) && words(said).length > 1);
      stranger ||= (name && !titled) || (!!labelledName && maybeName(labelledName));
      // What follows may be that other person's: given to nobody, but when filling first, where the row is in
      // doubt and shows all it read.
      if (!FILL_FIRST && (maybeName(said) || personOf(said))) closed = true;
    };

    /**
     * The lines of a card right over and right under a place's own, in the same column, that may be the start and
     * the end of its name.
     */
    const nameRound = (name: string): { over?: string; under?: string; beside?: true } => {
      const cells = cellsOf(rows);
      const its = cells.find(({ text }) => fold(text) === fold(name) || placeOf(text)?.name === name);
      if (!its) return {};
      type Cell = typeof its;
      const near = (above: Cell, below: Cell) => {
        const tall = above.bottom - above.top || 1;
        return (
          below.top > above.top &&
          Math.abs(above.left - below.left) <= tall &&
          Math.abs(below.top - above.bottom) <= tall
        );
      };
      const over = cells.find((cell) => near(cell, its))?.text;
      const below = cells.find((cell) => near(its, cell));
      const under = below?.text;
      // Its letters over it ("MSC" over "Maple Skin Center") are its logo.
      const letters = words(name).map((word) => word[0]);
      const logo = [letters, letters.filter((_, i) => !SMALL.has(words(name)[i]!))].map((all) =>
        all.join(""),
      );
      const starts =
        !!over &&
        isNameLine(over) &&
        over !== start.name &&
        !personOf(over)?.proven &&
        !placeOf(over) &&
        !isSpecialty(over) &&
        !isTitle(over) &&
        !onlyPhoneWords(over) &&
        !UNREAD.test(fold(over)) &&
        !logo.includes(words(over).join(""));
      // "of Faketown", "& Wellness"; or a kind of place and no more ("Clinic"), that is no number's label.
      const printed = under?.split(/\s+/) ?? [];
      const goesOn =
        /^(?:&|\p{Ll})/u.test(under ?? "") &&
        (printed[0] === "&" || SMALL.has(fold(printed[0]!))) &&
        printed.slice(1).some(isCapital) &&
        printed.slice(1).every((word) => isCapital(word) || SMALL.has(fold(word)));
      const kindAlone =
        !!under && !onlyPhoneWords(under) && isNameLine(under) && words(under).every(isPlaceWord);
      const labels = !!below && cells.some((cell) => near(below, cell) && DIGITS_ALONE.test(cell.text));
      const ends = !!under && !/\d/.test(under) && (goesOn || (kindAlone && !labels));
      // Any other name line right under it ("Clínica del Arce" / "Valle Ejemplo") may be more of it.
      const more =
        !!under &&
        isNameLine(under) &&
        personOf(under)?.name !== start.name &&
        !personOf(under)?.proven &&
        !isSpecialty(under) &&
        !isTitle(under) &&
        !isCityBare(under) &&
        !UNREAD.test(fold(under)) &&
        words(under).some((word) => !PHONE_WORDS.has(word));
      return {
        ...(starts && { over }),
        ...(ends && { under }),
        ...(more && !ends && { beside: true as const }),
      };
    };

    /** One line, or one part of the first line, by what it says. */
    const take = (said: string, at: number, column?: Column, over?: string) => {
      const reached = !!values.phone;
      takeLine(said, at, column, over);
      if (reached && !onlyPhoneWords(withoutPhones(said, phonesIn(said, true)))) beside = false;
    };
    const takeLine = (said: string, at: number, column?: Column, over?: string) => {
      let line = said.trim();
      if (!line || column === "fax") return;
      if (over === undefined) {
        const email = emailOf(line);
        if (email && !closed && !stranger) values.email ??= email;
        // With no phone beside it, the line has said all it had to.
        if (email && !phonesIn(line).length) {
          step++;
          addressOpen = false;
          faxAt(line, false);
          return;
        }
      }
      if (column === "unread") return;
      if (over !== undefined && !column) {
        faxAt(line, false);
        addressOpen = false;
        step++;
        return labelled(over, phonesIn(line, true, over), at);
      }
      const fax = faxAt(line, !column);
      if (fax) {
        // Two numbers under one "Fax": one may be a phone.
        if (fax === "number" && phonesIn(line, true).length > 1) unsure = true;
        return;
      }
      const overIt = /\p{L}/u.test(line) ? "" : labelNext;
      if (overIt && between && phonesIn(line, true).length) vague = true;
      if (!overIt && DIGITS_ALONE.test(line) && phonesIn(line).length) aloneAt = step + 1;
      labelNext = "";
      step++;
      const wasOpen = addressOpen;
      addressOpen = false;
      if (column === "phone") {
        for (const found of phonesIn(line, true)) if (!found.fax) phone(found, at);
        return;
      }
      if (column === "specialty") {
        specialtySaid = true;
        return specialty(line, at);
      }
      if (column === "address") {
        // One column, one address, whatever stands between its lines.
        addressOpen = true;
        return street(line, at);
      }
      if (column === "place" && DIGITS_ALONE.test(line)) {
        // ("Name | Office | Fax": the office's number.)
        for (const found of phonesIn(line, true)) if (!found.fax) phone(found, at);
        return;
      }
      if (column === "place") {
        placeSaid = true;
        return person ? worksAt(placeOf(line)?.name ?? line) : undefined;
      }
      if (column === "name") return left(line);

      const [ownNumber, ...others] = phonesIn(line);
      if (ownNumber && !others.length && !ownNumber.fax && isNumbersOwn(line.slice(0, ownNumber.at))) {
        // (Shown under its label, and asked about: it may be another office's.)
        if (!card) unsure = true;
        return phone(
          { ...ownNumber, label: withoutMarks(line.slice(0, ownNumber.at)) },
          at,
          card ? {} : undefined,
        );
      }
      if ((card || phonesIn(line).length > 1) && cardNumbers(line, at)) return;
      // "Phone: / Fax:", and no number: the labels of the line under it.
      if (
        /\p{L}.*\p{L}/u.test(line) &&
        !/\d/.test(line) &&
        PHONE_AND_FAX.test(line) &&
        isLabelWords(words(line).join(" "))
      ) {
        labelNext = line;
        return;
      }
      if (person && isFirmOf(line) && bareContactName(line) === bareContactName(start.name)) return;
      const label = labelOf(line);
      let phoneLabel: string | undefined;
      if (label) {
        if (PATIENT_LABEL.test(label.label)) {
          closed = true;
          return;
        }
        if (FAX_LABEL.test(label.label)) {
          // "Fax: … Tel: …": a number after it that its own word calls a phone is one.
          const all = phonesIn(line, true);
          for (const [i, found] of all.entries())
            if (
              i > 0 &&
              !found.fax &&
              (/(?<!\p{L})(?:[ptomc]\W*)$/iu.test(line.slice(all[i - 1]!.end, found.at)) ||
                SAYS_PHONE.test(line.slice(all[i - 1]!.end, found.at)))
            )
              phone(found, at);
          return;
        }
        if (UNREAD_LABEL.test(label.label)) return;
        // A number and nothing else after the label: a phone whatever the label, never a name or a specialty.
        // ("Tel/Fax" says phone as plainly as "Tel" does: digits in any groups are one.)
        const numbers = PHONE_LABEL.test(label.label)
          ? []
          : phonesIn(label.rest, PHONE_AND_FAX.test(label.printed), label.printed);
        if (numbers.length && onlyPhoneWords(withoutPhones(label.rest, numbers)))
          return labelled(label.printed, numbers, at);
        if (SPECIALTY_LABEL.test(label.label)) {
          specialtySaid = true;
          return specialty(label.rest, at);
        }
        if (ADDRESS_LABEL.test(label.label)) {
          if (!label.rest) return;
          addressOpen = wasOpen;
          return street(label.rest, at);
        }
        if (PLACE_LABEL.test(label.label)) {
          placeSaid = true;
          if (!label.rest) return;
          return isStreet(label.rest) ? street(label.rest, at) : person ? worksAt(label.rest) : left(line);
        }
        if (PHONE_LABEL.test(label.label)) {
          phoneLabel = label.printed;
          line = label.rest;
          if (!line) return;
          // "Office: 12 Oak St, Cedar Bluff, OH 45012-1201": where it is.
          if ((isStreet(line) || isCity(line)) && !phonesIn(line).length) return street(line, at);
        } else if (!PERSON_LABEL.test(label.label) && !isSpecialty(label.printed)) return left(line);
        // "Medical Assistant: Robin": somebody else and their job.
        else if (
          label.rest &&
          isSpecialty(label.printed) &&
          maybeName(label.rest) &&
          !isSpecialty(label.rest)
        )
          return left(line);
      }

      const labelledPhone = phoneLabel !== undefined;
      const phones = phonesIn(line, labelledPhone || DIGITS_ALONE.test(line), phoneLabel ?? overIt);
      if (phones.length) {
        // "Questions? Call 555-0100": a card's line round a number it has said already adds nothing.
        const again = phones.every(
          (one) => one.fax || numbers.some((all) => dialled(all.number) === dialled(one.number)),
        );
        if (card && numbers.length && again) {
          // Any other words ("Do not call", "Robin's") may say how to use it, or whose it is.
          if (!onlyInvites(withoutPhones(line, phones))) unsure = true;
          return;
        }
        line = withoutPhones(line, phones);
        // A fax's line says nothing else ("Rx Fax").
        if (card && phones.every((one) => one.fax)) return;
        // "Nurse line 555-0100": words of a label, not of a role.
        // (With several numbers on the line it is one's, and which one's can't be told.)
        if (phones.length === 1 && isFormLabel(words(line).join(" ")) && !kindNamed(line))
          return labelled(line, phones, at);
        // "Robin Example 555-0150": the name stands with its own number.
        stranger ||= !isLabelWords(words(line).join(" ")) && !!personOf(line);
        for (const found of phones) if (!found.fax) phone(found, at);
        if (onlyPhoneWords(line)) return;
        // "555-0100 (Nurse) 555-0101 (Mobile)": labels still, and which is whose can't be told.
        if (
          (card || phones.length > 1) &&
          (isLabelWords(words(line).join(" ")) || /^(?:\s*[([][^)\]]*[)\]])+$/.test(line))
        ) {
          unsure = true;
          return;
        }
      } else if (labelledPhone) return left(said);
      if (card && !phones.length && (isAside(line) || /^@[\w.]+$/.test(line))) return;
      // (A town may start as a day does: "Marrow Falls, EX 00012".)
      if (UNREAD.test(fold(line)) && !isCity(line) && !isStreet(line)) return;
      if (
        isStreet(line) ||
        isCity(line) ||
        (maybeStreet(line) && overTown) ||
        (card && overStreet && !address.length && isUnit(line)) ||
        ((wasOpen || (card && address.length > 0)) && (isUnit(line) || isCityBare(line)))
      ) {
        addressOpen = wasOpen;
        // Only what proves itself is surely the address's. What may be a building's own name stays, and is asked
        // about (`street`); of any other line nothing is taken, and the address is asked about.
        const isProven = isStreet(line) || isCity(line) || maybeStreet(line) || isCityBare(line);
        if (isOnlyDirections(line) || !(isProven || isProvenUnit(line) || isNamedUnit(line))) {
          unsureOf.add("address");
          unsure = true;
          return;
        }
        return street(line, at);
      }
      if (onlyPhoneWords(line)) {
        // Right under a number that has no word it may be that one's, or the next one's; two together may be anyone's.
        if (labelAt === step - 1) vague = true;
        between = aloneAt === step - 1;
        labelAt = step;
        labelNext = line;
        return;
      }
      // The first thing under a clinician's name is what they do, where it reads as a title.
      if (start.kind === "clinician" && step === 1 && !values.specialty && reachedAt < 1 && isTitle(line))
        return specialty(line, at);
      const place = placeOf(line);
      /** A card's line right over this one that nobody took: the first line of the same name. */
      const before = loose.at(-1)?.step === step - 1;
      if (place) {
        if (card && (isSpoken(line) || endsInJob(line)) && isNameLine(line))
          return void loose.push({ said: line, step });
        if (before) return void loose.push({ said: line, step });
        // Under all the rest of a card stands an insurer's name or a printer's too.
        // (One the card's email or website is called by is theirs.)
        const web = rows.map(({ text }) => (/@|www\.|\.\p{L}{3,}$/u.test(text) ? fold(text) : "")).join(" ");
        const isNamed = words(place.name).some(
          (word) => word.length > 3 && !isPlaceWord(word) && !SPECIALTY_PARTS.has(word) && web.includes(word),
        );
        if (card && !values.placeName && isLast && !isNamed && address.length > 0 && numbers.length > 0)
          unsureOf.add("placeName");
        return worksAt(place.name);
      }
      // On a page of several, running words may be how to reach someone: a doubt, whatever they say.
      // Nor is one over a further number with no label of its own: it may say whose that is ("Meals on wheels").
      // On a card they pass only where they read as a slogan: any others may be a title, a place or a note.
      const passes = !phones.length && !!card && !(numbers.length > 0 && overNumber) && isPlainSlogan(line);
      const named = isSpecialty(line);
      if (named && isJobAndName(line)) return left(line);
      const plainly = !isRunning(line) || isPlainSpecialty(line);
      // "Medical Assistant 555-0101" on the card of someone whose work is said: another's, and their number.
      if (named && card && phones.length > 0 && values.specialty) {
        unsure = true;
        return;
      }
      // "Nurse Advice Line" over a number, on a page of several: the page's own as well as the last one's.
      if (named && !card && /(?:^| )(?:line|hotline|desk)$/.test(words(line).join(" "))) {
        unsure = true;
        return;
      }
      // "Diplomate, American Board of Internal Medicine" under a specialty: a certificate, not more of what they do.
      if (named && values.specialty && IS_CERTIFICATE.test(fold(line).trim())) return;
      if (named && (plainly || maybeSpecialty(line))) {
        // (Right under the name, printed as a line of its own, it stands where the title does.)
        if (!plainly && card && !(step === 1 && isCapital(line))) unsureOf.add("specialty");
        const over = saidAt === step - 1 && values.specialty;
        // ("Allergy & Asthma Care" under "Allergy & Immunology": more of what they do, or where.)
        if (!card && over && isNameLine(line) && words(line).length > 2 && /\bcare$/.test(fold(line).trim()))
          unsureOf.add("specialty");
        const plain = line.replace(/[\s,;:–—-]+$/, "");
        if (before && values.specialty && isNameLine(line)) return void loose.push({ said: line, step });
        // (On a page of several it stays more of what they do: only a card prints its practice so.)
        // (Nor is a practice that proves itself, whatever the title over it: "Westfield Pediatrics" under "Nurse".)
        if (
          card &&
          over &&
          person &&
          !values.placeName &&
          reachedAt < 0 &&
          (isPracticeOf(plain, over) ||
            (isNameLine(plain) && !isDepartment(plain) && isProvenPractice(plain, "")))
        )
          return worksAt(plain);
        // "Lakeside Primary Care" under "Family Medicine": more of what they do, or where. Shown with it, unsure.
        if (
          card &&
          over &&
          isNameLine(plain) &&
          !words(plain).some((word) => POST_WORD.has(word)) &&
          words(plain).some((word) => !isTitleWord(word) && !NARROWER.has(word) && !endsInJob(plain))
        )
          unsureOf.add("specialty");
        // "Sunflower Pediatrics" where no title stands: a name of its own, so where they work. (On a page of several
        // it stays what they do, and is asked about where only a practice is called so.)
        if (person && !values.placeName && isOwnName(plain)) {
          if (card && !over && !values.specialty && reachedAt < 0) return worksAt(plain);
          if (!card && over && reachedAt < 0) return worksAt(plain);
          if (!card) unsureOf.add("specialty");
        }
        return specialty(line, at);
      }
      // Running words that name a specialty nothing else gave: a slogan, or the one place it is said.
      if (!passes || (named && !values.specialty)) return left(line, !phones.length);
      passed.push(line);
    };

    if (start.role) {
      values.specialty = start.role;
      saidAt = 0;
    }
    for (const found of start.phones) phone(found, 0);
    for (const part of start.rest) take(part, 0);
    // Row by row, as printed: what follows a doubtful line is the lines under it, whichever column they are in.
    // (A card is read as its page is: a column at a time.)
    const down = card ? [...entry] : [...entry].sort((a, b) => a.place.top - b.place.top);
    const takeRow = (row: PageRow, at: number, next?: PageRow) => {
      printedAt = row.place.top;
      overNumber = !!next && numberAlone(next);
      isLast = row === rows.at(-1);
      overStreet = !!next?.cells.some(({ text }) => isStreet(text));
      overTown = !!next?.cells.some(({ text }) => isCity(text) || isUnit(text));
      /** A label with nothing after it: the cell beside it is what it labels, read as one line. */
      let label = "";
      row.cells.forEach((line, i) => {
        if (line === first) return;
        const column = header ? columnAt(row.places[i]!, header) : undefined;
        const said = `${label}${line.text}`;
        label =
          !column && !label && row.cells[i + 1] && labelOf(line.text)?.rest === "" ? `${line.text} ` : "";
        if (label) return;
        for (const part of card ? partsOf(said) : [said])
          for (const one of column ? [part] : withLeadApart(part)) take(one, at, column, labelOver.get(row));
      });
    };
    down.forEach((row, at) => takeRow(row, at, down[at + 1]));

    if (card) {
      // What stands over the name: the practice, on one line or more. The rest is read as under it.
      const runs: string[][] = [[]];
      card.over.forEach((row, i) => {
        // ("Cardiology" under a practice's whole name is what they do; "& Palliative Care" goes on with it.)
        if (i > 0 && row.cells.length === 1 && placeOf(card.over[i - 1]!.text) && isField(row.text))
          return void runs.push([row.text], []);
        const plain =
          row.cells.length === 1 &&
          isNameLine(row.text) &&
          !isUnit(row.text) &&
          !onlyPhoneWords(row.text) &&
          !isDepartment(row.text);
        if (plain && !UNREAD.test(fold(row.text)) && !isCityBare(row.text))
          return void runs.at(-1)!.push(row.text);
        runs.push([]);
        step += 2;
        takeRow(row, down.length + i, card.over[i + 1]);
      });
      // A specialty alone over the name is what they do.
      for (const [line = "", ...more] of runs)
        if (!values.specialty && !more.length && isField(line)) values.specialty = line.trim();
      // The lines under the name nobody took, those that stand together as one.
      const under: string[][] = [];
      loose.forEach(({ said, step }, i) => {
        if (i && loose[i - 1]!.step === step - 1) under.at(-1)!.push(said);
        else under.push([said]);
      });
      const shouted = /\p{Ll}/u.test(start.name);
      const isTheirs = (run: readonly string[]) =>
        !personOf(run[0]!) || !!placeOf(run.join(" ")) || (shouted && !/\p{Ll}/u.test(run[0]!));
      const from = [...runs, ...under.filter(isTheirs)];
      const practices = from.flatMap((run) => {
        const practice = practiceOf(run);
        return practice ? [{ ...practice, run }] : [];
      });
      const practice = practices.find((one) => !one.unsure) ?? practices[0];
      const first = under[0];
      // Three words or more right under a clinician's name, and no practice's: their title, in no words we know.
      const title =
        !values.specialty && first?.length === 1 && loose[0]!.step === 1 && words(first[0]!).length > 2
          ? first
          : undefined;
      if (title && practice?.run !== title) {
        values.specialty = title[0];
        unsureOf.add("specialty");
      }
      const placed = !!values.placeName;
      if (practice && !placed) {
        values.placeName = practice.name;
        if (practice.unsure) unsureOf.add("placeName");
      } else if (practice && !practice.unsure && fold(practice.name) !== fold(values.placeName ?? "")) {
        unsureOf.add("placeName");
        // Of two, the one printed over the name is likelier theirs.
        if (runs.includes(practice.run)) values.placeName = practice.name;
      }
      if (under.some((run) => run !== title && (placed || run !== practice?.run))) unsure = true;
      // In a column of its own beside the name, a practice's first line may stand on another row than its last.
      const {
        over: startOver,
        under: endUnder,
        beside: moreOfIt,
      } = values.placeName ? nameRound(values.placeName) : {};
      if (endUnder) values.placeName = `${values.placeName} ${endUnder}`;
      if (startOver) {
        // Two words may be somebody's name ("Ana Example"): never joined to a place, unless printed as it is.
        const asIts = !personOf(startOver) || (shouted && !/\p{Ll}/u.test(`${startOver}${values.placeName}`));
        if (asIts) values.placeName = `${startOver} ${values.placeName}`;
      }
      if (startOver || endUnder || moreOfIt) unsureOf.add("placeName");
      // Columns or blocks side by side leave open which line is whose. The row is sure only where each part proves
      // itself: letters or a title for the person, a kind of place in the practice's name, a street in the address.
      const own = (said: string) =>
        words(said).some((word) => !isTitleWord(word) && !FIELD_ENDING.test(word));
      const named =
        values.specialty
          ?.split(", ")
          .some((said) => own(said) && !isTitle(said) && !WORKER_ENDING.test(said)) ?? false;
      const proven =
        start.kind === "clinician" &&
        !!values.placeName &&
        !!placeOf(values.placeName) &&
        address.some(isStreet) &&
        !named;
      // (A title beside a name, and no practice or address: there is nothing to mix up.)
      // Running words may be the title or the practice that nothing else on the card gave ("Médico internista").
      if (passed.length > 0 && start.kind === "clinician" && !values.specialty) unsure = true;
      if (!values.placeName && passed.some((line) => kindNamed(line))) unsure = true;
      const contested = !!values.placeName || address.length > 0 || named;
      if (contested && !proven && isSideBySide(rows))
        for (const key of ["placeName", "specialty"] as const) if (values[key]) unsureOf.add(key);

      const printed = numbers
        .sort((a, b) => a.top - b.top)
        .filter(
          ({ number }, i, all) => all.findIndex((one) => dialled(one.number) === dialled(number)) === i,
        );
      // Said again under other words, a number is in question, whichever line came first: the row shows them.
      const inWords = numbers.some(({ number, label = "" }) => {
        const kept = printed.find((one) => dialled(one.number) === dialled(number));
        return !onlyInvites(label) && fold(kept?.label ?? "") !== fold(label);
      });
      if (inWords) unsure = true;
      // The place they work at is theirs, and so is its number.
      const theirPlace: string = values.placeName ?? "";
      const itsWords: readonly string[] = words(theirPlace);
      const isGuess = ({ guess }: (typeof numbers)[number]) =>
        !!guess &&
        (guess.place === "practice"
          ? // "Hospital:" or "Imaging:" is another's, unless theirs is called so; "Clinic:" is any practice's.
            !theirPlace ||
            !(
              isLabelWords(guess.said ?? "") ||
              words(guess.said ?? "").every((word) => itsWords.includes(word))
            )
          : !guess.place || guess.place !== kindNamed(theirPlace));
      // A number that is surely theirs comes first; a pharmacy's or a lab's is never their own one phone.
      const one =
        printed.find((found) => !isGuess(found)) ??
        printed.find(({ guess }) => guess?.place !== "pharmacy" && guess?.place !== "lab");
      const others = printed.filter((found) => found !== one);
      const two = one && others[0];
      if (printed.some(isGuess)) unsure = true;
      if (one) values.phone = one.number;
      if (one?.label) values.phoneLabel = one.label;
      if (one && isGuess(one)) unsureOf.add("phone");
      if (two && isGuess(two)) unsureOf.add("phone2");
      if (two) values.phone2 = two.number;
      if (two?.label) values.phone2Label = two.label;
      extra.push(...others.slice(1).map(({ number }) => number));
    }
    if (address.length) values.address = address.join("\n");
    if (stray && !values.phone) values.phone = stray;
    if (!values.phone && !closed) {
      const besideFax = numberBesideFax(entry);
      if (besideFax) {
        values.phone = besideFax;
        unsureOf.add("phone");
      }
    }

    // The tick is earned: every line of a card, or of one contact's lines on a list, is known for what it is.
    // (A table's cells stand under their headings: only one with a number beside an email or hours is asked about.)
    const toProve = card
      ? rows.filter((row) => !dropped.has(row))
      : header
        ? entry.filter(({ text }) => phonesIn(text).length > 0 && UNREAD.test(fold(text)))
        : // ("Pharmacy" as the last line heads the next contact.)
          entry.filter(({ text }, i) => !(i > 0 && i === entry.length - 1 && isKindAlone(text)));
    if (toProve.some((row) => !isAccountedRow(row, values))) unsure = true;
    // Its lines with the headings between them: a label with a colon ("Fax:") was taken for one.
    const from = rows.indexOf(entry[0]!);
    let to = Math.max(...entry.map((row) => rows.indexOf(row)));
    while (rows[to + 1] && dropped.has(rows[to + 1]!)) to++;
    const all = (card ? rows : rows.slice(from, to + 1)).filter((row) => !patients.has(row));
    const shown = new Set(
      [values.phone, values.phone2, ...extra].flatMap((one) => (one ? [dialled(one)] : [])),
    );
    /** One of the numbers may be a fax's: no count of a card's numbers lets go of that doubt. */
    const mayBeFax = !header && (hasFaxAmong(all, shown) || underFax(from));
    const bare2 = !header && !!values.phone2 && !values.phone2Label && isBareNumber(all, values.phone2);
    if (bare2) unsureOf.add("phone2");
    // Only a contact's one number may stand without a word: of two, each says what it is.
    if (!header && values.phone && values.phone2 && !values.phoneLabel && isBareNumber(all, values.phone))
      unsureOf.add("phone");
    if (mayBeFax || hasLooseLabels(header ? entry : all, values.specialty))
      for (const key of ["phone", "phone2"] as const) if (values[key]) unsureOf.add(key);
    if (vague) for (const key of ["phone", "phone2"] as const) if (values[key]) unsureOf.add(key);
    const sites = rows.flatMap(({ text }) => (text.replace(EMAIL, " ").match(WEBSITE) ?? []).map(fold));
    if (card && values.email && !isCardEmail(values, sites)) unsureOf.add("email");
    // What names a practice again: the person's own name, the address, and an email's or a website's words.
    const besideIt = fold(
      [
        bareContactName(start.name),
        ...address,
        ...(card ? rows : entry).flatMap(({ text }) => [
          ...(text.match(EMAIL) ?? []).map((one) => one.slice(one.indexOf("@"))),
          ...(text.match(WEBSITE) ?? []),
        ]),
      ].join(" "),
    );
    if (person)
      for (const key of unproven(values, address, entry, placeSaid, specialtySaid, besideIt))
        unsureOf.add(key);

    // Two addresses, and which one a number belongs to can't be told.
    if (person && hasTwoPlaces(address))
      for (const key of ["phone", "phone2"] as const) if (values[key]) unsureOf.add(key);

    // A name with nothing beside it may be one a page only mentions.
    const bare = !values.phone && !values.email && !values.address && !values.specialty && !values.placeName;
    const whole = unsure || bare;
    return {
      // The values in doubt are named, and their row is in doubt with them.
      reading: { values, unsure: [...unsureOf] },
      source: (card ? rows.filter((row) => !dropped.has(row)) : entry).map(printed).join("\n"),
      ...((whole || unsureOf.size > 0) && { doubt: "unsure" as const }),
      ...(!whole && unsureOf.size > 0 && { byField: true as const }),
      // In doubt only for want of anything beside its name: nothing of its lines went unread.
      alone: bare && !unsure && unsureOf.size === 0,
      extra,
      held: mayBeFax || bare2,
    };
  };

  /** Each entry's row, in the page's order; null where the lines between two entries are nobody's. */
  const found: (ScanRow<ContactField> & {
    listed: boolean;
    alone: boolean;
    extra: string[];
    held: boolean;
  })[] = [];
  const order: ((typeof found)[number] | null)[] = [];
  let parts = pageEntries(rows, starts, (row) => dropped.has(row));
  for (const part of parts) {
    const header = "other" in part ? null : (headerFor.get(part.entry[0]!) ?? null);
    const row = "other" in part ? null : read(part.entry, header);
    order.push(row && { ...row, listed: !!header });
  }
  // A card: few lines, one person, and at most the names of places round them. All of it is that person's,
  // wherever it stands.
  const entries = parts.flatMap((part, i) =>
    "entry" in part ? [{ first: part.entry[0]!, row: order[i]! }] : [],
  );
  const people = entries.filter(({ row }) => !isPlaceKind(row.reading.values.kind as ContactKind));
  /** A table, whether or not we know its every heading: its rows are nobody's card, however few. */
  const tabled = rows.some(namesColumns);
  /**
   * The one practice under the card's person, holding the phone or the address they have none of: it stands closer
   * to those lines than the name does. (Under a page's heading, or a person with a place, it is a contact.)
   */
  const sectioned = rows.some((row) => row.cells.length === 1 && HEADING.test(words(row.text).join(" ")));
  const theirs = entries.filter(({ row, first }, i) => {
    const person = people[0]?.row;
    if (!person || entries[i]!.row === person) return false;
    const above = i < entries.findIndex((entry) => entry.row === person);
    const { phone, address, placeName } = person.reading.values;
    const { phone: its, address: at } = row.reading.values;
    // (Far under the person, a hospital or an agency is a contact of its own.)
    const over = rows[rows.indexOf(first) - 1];
    const tall = first.place.bottom - first.place.top || 1;
    const far = over && first.place.top - over.place.bottom > 2.5 * tall;
    if (far && words(row.reading.values.name ?? "").some((word) => APART.has(word))) return false;
    if (address || placeName) return false;
    // (Over the name, a practice with its address heads the card.)
    if (above) return !!at && (!its || !phone) && !sectioned;
    // (With the person's number said already, one with an address and no number is where they work.)
    return phone ? !!at && !its && !sectioned : !!its || !!at;
  });
  const wholeCard =
    rows.length <= CARD_ROWS &&
    people.length === 1 &&
    !tabled &&
    !rows.some((row) => headerFor.get(row) || row.cells.some((cell) => isPatient(cell.text))) &&
    entries.every((entry) => {
      // (An email under the practice's name is the card's.)
      const { name: _n, kind, email: _e, ...all } = entry.row.reading.values;
      // (And so is the department under a hospital's name, over the doctor's.)
      const { specialty: does, ...rest } = all;
      // (Or what is done there, between its name and the doctor's.)
      const heads = rows.indexOf(entry.first) < rows.indexOf(people[0]!.first) && !sectioned;
      const more = does && (heads || does.split(", ").every(isDepartment)) ? rest : all;
      return kind === "practice" || kind === "place"
        ? !Object.keys(more).length || (!sectioned && theirs.length === 1 && theirs[0] === entry)
        : kind !== "pharmacy" && kind !== "lab";
    });
  if (wholeCard) {
    const first = people[0]!.first;
    const all = rows.filter((row) => !dropped.has(row));
    const at = all.indexOf(first);
    const row = read([first, ...all.slice(at + 1)], null, { over: all.slice(0, at) })!;
    parts = [{ entry: all }];
    // A place with a number of its own, apart from the person, may be a second contact: shown as theirs, and marked. (In a column beside them, `isSideBySide` says how sure.)
    const { unsure } = row.reading;
    // (With one number and one street on the whole card there is nothing to mix up: it is the card's.)
    const printed = all.flatMap(({ cells }) => cells.map(({ text }) => text));
    const numbers = new Set(
      printed.flatMap((text) => phonesIn(text).flatMap((one) => (one.fax ? [] : [dialled(one.number)]))),
    );
    const isPlain =
      theirs.length === 1 &&
      numbers.size === 1 &&
      printed.filter((text) => isStreet(text) && /\d/.test(text)).length <= 1;
    // (So may a hospice or an agency, with nothing but an address: a hospital is where a doctor works.)
    const apart = theirs.some(({ row: { reading } }) => {
      const said = words(reading.values.name ?? "");
      return (
        (!!reading.values.phone && !isPlain) || said.some((word) => APART.has(word) && !WORKPLACE.has(word))
      );
    });
    const marks = (["placeName", "phone", "address"] as const).filter(
      (key) => apart && !isSideBySide(rows) && row.reading.values[key] && !unsure.includes(key),
    );
    order.splice(0, order.length, {
      ...row,
      listed: false,
      ...(marks.length > 0 && {
        reading: { ...row.reading, unsure: [...unsure, ...marks] },
        doubt: "unsure" as const,
        ...(!row.doubt && { byField: true as const }),
      }),
    });
  }
  // A person with nothing to reach them by, and the hospital or the agency far under them that has it all: theirs
  // or a contact of its own, and both are asked about.
  const [one, two] = entries.map(({ row }) => row);
  if (!wholeCard && !sectioned && !tabled && entries.length === 2 && people[0]?.row === one && one && two) {
    const { phone, address, placeName } = one.reading.values;
    const { phone: its, address: at, kind } = two.reading.values;
    if (!phone && !address && !placeName && (its || at) && (kind === "practice" || kind === "place"))
      order.forEach((row, i) => {
        if (!row) return;
        const { byField: _, ...whole } = row;
        order[i] = { ...whole, doubt: row.doubt ?? "unsure" };
      });
  }
  const holds = (row: PageRow, one: string) =>
    phonesIn(row.text, true).some(({ number }) => dialled(number) === dialled(one));
  const mark = (i: number, keys: readonly ContactField[]) => {
    const row = order[i];
    const more = keys.filter((key) => row?.reading.values[key] && !row.reading.unsure.includes(key));
    if (!row || !more.length) return;
    order[i] = {
      ...row,
      reading: { ...row.reading, unsure: [...row.reading.unsure, ...more] },
      ...(!row.doubt && { byField: true as const }),
      doubt: row.doubt ?? "unsure",
    };
  };
  if (!wholeCard && entries.length > 1) {
    // A number over the first name and none under the last: each number is the next one's.
    const firstAt = rows.indexOf(entries[0]!.first);
    const over = rows[firstAt - 1];
    const numbered = over ? phonesIn(over.text) : [];
    const isShifted =
      numbered.length > 0 &&
      onlyPhoneWords(withoutPhones(over!.text, numbered)) &&
      !entries.at(-1)!.row.reading.values.phone;
    if (isShifted) order.forEach((_, i) => mark(i, ["phone", "phone2"]));
    // What each one does printed over their name ("Cardiology / Mira Lark, MD / 555-0100"): one right over the first and over most, so each is that name's and not the one's before it.
    const titles = entries.map(({ first }) => {
      const above = rows[rows.indexOf(first) - 1];
      const said = above?.text.trim().replace(/[\s,;:–—-]+$/, "") ?? "";
      return above && !phonesIn(said).length && !startOf(said) && (isSpecialty(said) || isTitle(said))
        ? said
        : "";
    });
    const said = entries.map(({ row }) => row.reading.values.specialty ?? "");
    const isTheirs = entries.map(({ row }) => people.some((one) => one.row === row));
    // (One whose line no list knows, or a pharmacy among them, has none; the first and most of them do.)
    const isOver =
      !!titles[0] &&
      titles.filter(Boolean).length > entries.length / 2 &&
      entries.length > 1 &&
      entries.every(
        ({ first }, i) =>
          said[i] === (titles[i + 1] ?? "") ||
          said[i] === "" ||
          !isTheirs[i] ||
          // (Further down than right under them: the next one's, whose name nobody knew.)
          (!!titles[i] && fold(rows[rows.indexOf(first) + 1]?.text ?? "").trim() !== fold(said[i]!).trim()),
      );
    // (With nothing between a name and the next such line, it may be that name's own, under a page's heading.)
    const isTight = entries.some(
      ({ first }, i) => i > 0 && rows.indexOf(first) - rows.indexOf(entries[i - 1]!.first) < 3,
    );
    if (isOver)
      order.forEach((row, i) => {
        const at = entries.findIndex((entry) => entry.row === row);
        if (!row || at < 0 || !isTheirs[at]) return;
        const unsure = row.reading.unsure.filter((key) => key !== "specialty");
        const { byField, doubt, ...whole } = row;
        order[i] = {
          ...whole,
          reading: { values: { ...row.reading.values, specialty: titles[at] || undefined }, unsure },
          ...(doubt && !(byField && !unsure.length) && { doubt }),
          ...(byField && unsure.length > 0 && { byField }),
        };
        if (isTight || isGuessedTitle(titles[at] ?? "")) mark(i, ["specialty"]);
      });
    // One phone or address in all, under the last of several people, on lines of its own: all of theirs, maybe.
    const last = people.at(-1);
    const at = order.findIndex((row) => row !== null && row === last?.row);
    // (An address left out for the directions it is made of was printed all the same.)
    const has = (key: ContactField) =>
      people.filter(({ row: { reading } }) => reading.values[key] || reading.unsure.includes(key)).length;
    const early = rows
      .slice(0, rows.indexOf(last?.first ?? rows[0]!))
      .some(({ text }) => phonesIn(text).length);
    const phone = last?.row.reading.values.phone;
    if (people.length > 1 && at >= 0 && !early && last === entries.at(-1)) {
      if (phone && has("phone") === 1 && !holds(last.first, phone))
        mark(at, ["phone", "address", "placeName"]);
      else if (has("address") === 1 && has("phone") === 0) mark(at, ["address", "placeName"]);
    }
  }
  // A street with no town, its town first in the row under it: read apart, and short.
  if (!wholeCard)
    order.forEach((row, i) => {
      const { address } = row?.reading.values ?? {};
      const next =
        order
          .slice(i + 1)
          .find((one) => one !== null)
          ?.reading.values.address?.split("\n")[0] ?? "";
      if (address && !address.split("\n").some((line) => isCity(line) || HAS_TOWN.test(line)) && isCity(next))
        mark(i, ["address"]);
    });
  // A second number under someone, where the one before them has none: that one's office line, as likely as theirs.
  if (!wholeCard)
    order.forEach((row, i) => {
      const { phone, phone2 } = row?.reading.values ?? {};
      const above = order
        .slice(0, i)
        .filter((one) => one !== null)
        .at(-1);
      if (!row || row.listed || !phone || !phone2 || !above || above.reading.values.phone) return;
      if (rows.some((one) => holds(one, phone) && holds(one, phone2))) return;
      mark(i, ["phone2"]);
    });
  // Under the last contact of several stands the page's own number too ("After hours: 555-0199").
  const end = order.at(-1);
  const { phone: own, phone2: more } = end?.reading.values ?? {};
  if (
    !wholeCard &&
    entries.length > 1 &&
    end &&
    own &&
    more &&
    !end.reading.unsure.includes("phone2") &&
    !rows.some((row) => holds(row, own) && holds(row, more))
  )
    order[order.length - 1] = {
      ...end,
      reading: { ...end.reading, unsure: [...end.reading.unsure, "phone2" as const] },
      ...(!end.doubt && { byField: true as const }),
      doubt: "unsure",
    };
  // On a page of several an email is theirs for sure only where it holds their name, or where each stands under its
  // own person: one over the first name or at the foot may belong to the page, or to the next one down.
  const mails = rows.flatMap((row) => emailOf(row.text) ?? []);
  const before = rows.slice(0, rows.indexOf(people[0]?.first ?? rows[0]!)).some((row) => emailOf(row.text));
  const last = emailOf(rows.at(-1)?.text ?? "");
  // (The same one under each of them is their practice's.)
  const foot = mails.filter((one) => one === last).length > 1 ? undefined : last;
  if (entries.length > 1 && people.length > 0 && mails.length)
    order.forEach((row, i) => {
      const { email, name } = row?.reading.values ?? {};
      if (!row || !email || isTheirEmail(email, name)) return;
      const others = people.some((one) => isTheirEmail(email, one.row.reading.values.name));
      if (people.length === 1 ? !others : !before && email !== foot && !others) return;
      order[i] = {
        ...row,
        reading: { ...row.reading, unsure: [...row.reading.unsure, "email" as const] },
        ...(!row.doubt && { byField: true as const }),
        doubt: "unsure",
      };
    });
  /** Where each part's row went in `found`; -1 for a part that is no entry's. */
  const foundAt: number[] = [];
  // A card prints the practice over its one person: a place with nothing but its name, right over a person
  // who has no place, is where they work, and one row. Over several people it heads them, and stays a row.
  const isPerson = (row?: (typeof order)[number]) =>
    !!row && !isPlaceKind(row.reading.values.kind as ContactKind);
  for (let i = 0; i < order.length; i++) {
    const place = order[i];
    const under = order[i + 1];
    foundAt[i] = place ? found.length : -1;
    if (!place) continue;
    const { name, kind, ...more } = place.reading.values;
    const heads =
      (kind === "practice" || kind === "place") &&
      Object.keys(more).length === 0 &&
      !place.listed &&
      !!under &&
      !under.listed &&
      isPerson(under) &&
      !under.reading.values.placeName &&
      !isPerson(order[i + 2]);
    if (!heads) {
      found.push(place);
      continue;
    }
    const { listed: _, ...person } = under;
    // A place's name alone waits only for want of anything beside it, which the person now is. A line nobody
    // took under or beside it ("do not call") is still nobody's: the person waits, with the line shown.
    const { byField: _b, ...whole } = person;
    const stray = !!place.doubt && !place.alone;
    found.push({
      ...(stray ? { ...whole, doubt: whole.doubt ?? ("unsure" as const) } : person),
      listed: false,
      reading: { ...person.reading, values: { ...person.reading.values, placeName: name } },
      source: `${place.source}\n${person.source}`,
    });
    i++;
    foundAt[i] = found.length - 1;
  }

  // Where the whole text is one contact (a card: a person, or a place with its one person), a number is no
  // neighbour's: how many there are and where they stand leaves no row in doubt.
  // A table's rows are contacts of their own, however few.
  const listed = found.some((row) => row.listed);
  const card =
    !listed && !tabled && (found.length === 1 || (found.length === 2 && found.filter(isPerson).length === 1));
  // A card read as two contacts, one with no number of its own: which line is whose isn't clear, so neither is sure.
  if (card && found.length === 2 && found.some(({ reading }) => !reading.values.phone))
    found.forEach(({ byField: _, ...row }, i) => {
      found[i] = { ...row, doubt: row.doubt ?? "unsure" };
    });
  if (card && !wholeCard)
    found.forEach((row, i) => {
      // (A pharmacy's or a lab's under a person is no card's: the last number may be the page's.)
      if (row.held || /^(?:pharmacy|lab)$/.test(row.reading.values.kind ?? "")) return;
      const unsure = row.reading.unsure.filter((key) => key !== "phone2");
      if (unsure.length === row.reading.unsure.length) return;
      const { byField, doubt, ...rest } = row;
      const still = unsure.length > 0 || !byField;
      found[i] = {
        ...rest,
        reading: { ...row.reading, unsure },
        ...(still && { doubt }),
        ...(still && byField && { byField }),
      };
    });

  // No phone is lost in silence. Every number printed, but a fax and the patient's own, is some row's phone, or
  // a row waits with its line shown: the row whose lines hold it, else the nearest contact above (below, where
  // none stands above). Only a card's third number and those after it are left out without a word.
  const taken = new Set(
    found.flatMap(({ reading: { values }, extra }) =>
      [values.phone, values.phone2, ...(card ? extra : [])].flatMap((phone) =>
        phone ? [dialled(phone)] : [],
      ),
    ),
  );
  /** The numbers of a row that no contact took. */
  const untaken = (row: PageRow) => {
    if (nobodys.has(row)) return [];
    const header = headerFor.get(row);
    const cells = row.cells.filter((_, i) => !header || columnAt(row.places[i]!, header) !== "fax");
    const numbers = cells.flatMap((cell) =>
      phonesIn(cell.text, false, labelOver.get(row)).filter((phone) => !phone.fax),
    );
    return numbers.filter(({ number }) => !taken.has(dialled(number)));
  };
  /** Leaves a row waiting, as a whole, with a line it didn't show yet. */
  const waits = (at: number, line?: string, above = true) => {
    const { byField: _, ...row } = found[at]!;
    const shown = line === undefined || row.source.split("\n").includes(line);
    const source = shown ? row.source : above ? `${row.source}\n${line}` : `${line}\n${row.source}`;
    found[at] = { ...row, source, doubt: row.doubt ?? "unsure" };
  };
  /** Nothing but numbers and the words they stand among, under whatever label stood over them. */
  const onlyNumbers = (row: PageRow) => {
    const line = printed(row).replace(/[:：]/g, " ");
    return onlyPhoneWords(withoutPhones(line, phonesIn(line, true)));
  };
  parts.forEach((part, i) => {
    if ("entry" in part) {
      // A row in doubt as a whole shows its own lines already; one in doubt for a value is held as a whole too.
      const row = found[foundAt[i]!]!;
      // (A third number where the second is the value in doubt is that value's own.)
      const named = !!row.byField && row.reading.unsure.includes("phone2");
      if ((!row.doubt || (row.byField && !named)) && part.entry.some((one) => untaken(one).length > 0))
        waits(foundAt[i]!);
      return;
    }
    const numbers = untaken(part.other);
    if (!numbers.length) return;
    const above = foundAt
      .slice(0, i)
      .reverse()
      .find((at) => at >= 0);
    const at = above ?? foundAt.slice(i + 1).find((at) => at >= 0);
    if (at === undefined) return;
    const line = printed(part.other);
    const row = found[at]!;
    // A phone's line and nothing else, apart under a contact with no phone: filled, and that value in doubt.
    const theirs =
      FILL_FIRST &&
      above !== undefined &&
      numbers.length === 1 &&
      !row.reading.values.phone &&
      onlyNumbers(part.other);
    if (!theirs) return waits(at, line, above !== undefined);
    const { number, label } = numbers[0]!;
    taken.add(dialled(number));
    const whole = !!row.doubt && !row.byField;
    found[at] = {
      ...row,
      reading: {
        ...row.reading,
        values: { ...row.reading.values, phone: number, ...(label && { phoneLabel: label }) },
        unsure: [...new Set<ContactField>([...row.reading.unsure, "phone"])],
      },
      source: `${row.source}\n${line}`,
      doubt: row.doubt ?? "unsure",
      ...(!whole && { byField: true as const }),
    };
  });
  // Several people beside one address ("Mira Lark, MD" is a town in Maryland too): whose it is, and where it ends,
  // can't be told; nor is a town alone, or with somebody's name in it, anyone's whole address.
  const said = rows.flatMap(({ cells }) => cells.map(({ text }) => text));
  // ("Troy Hill, PA 15999" is a town for sure.)
  const isPersonRow = ({ reading }: (typeof found)[number]) =>
    !isPlaceKind(reading.values.kind as ContactKind);
  const isSomebody = (text: string) => !isCity(text) && !!personOf(text)?.proven;
  const several = said.filter(isSomebody).length > 1;
  const streets = said.filter((text) => isStreet(text) && /\d/.test(text)).length;
  // (Each with a phone of their own under a practice's address: a staff page.)
  const ownPhones =
    found.every(({ reading }) => reading.values.phone) && found.filter(isPersonRow).length > 1;
  const shared = several && !tabled && !listed && streets === 1 && !ownPhones && isSideBySide(rows);
  found.forEach((row, i) => {
    const lines = row.reading.values.address?.split("\n") ?? [];
    const cut =
      several &&
      lines.length > 0 &&
      !row.listed &&
      (lines.some(isSomebody) || lines.every((line) => isCity(line) || isCityBare(line)));
    if (!shared && !cut) return;
    const { byField: _, ...whole } = row;
    const keys = (["address", "phone", "phone2", "placeName"] as const).filter(
      (key) => row.reading.values[key] && (shared || key === "address"),
    );
    found[i] = {
      ...whole,
      reading: { ...row.reading, unsure: [...new Set<ContactField>([...row.reading.unsure, ...keys])] },
      doubt: row.doubt ?? "unsure",
    };
  });
  return found.map(({ listed: _, alone: _a, extra: _e, held: _h, ...row }) => row);
}
