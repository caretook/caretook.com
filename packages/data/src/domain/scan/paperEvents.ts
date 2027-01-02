import type { PaperDates, PaperStay } from "./paperMoment";
import type { PaperPart } from "./paperParts";
import type { ScanRow } from "./target";

import { CREDENTIAL } from "./credentials";
import { STRENGTH_UNITS } from "../medications/medicationWords";
import { foldHead } from "./pageColumns";
import { pageRows } from "./pageRows";
import { isAbout, isKnownHeading } from "./paperParts";
import { isHeadLike, isOfAPage, isStamp, providerCell } from "./paperStamps";
import { byBox } from "./paperTables";
import { momentsAndRest, momentText, paperMoments, stayEnds } from "./paperMoment";
import { plannedVisits } from "./paperPlanned";
import {
  booksItsOwn,
  MONTH_NAMES,
  NOT_YET,
  PHONE,
  plainName,
  SOMEBODY_CALLS,
  SPAN,
  undatedVisit,
  soonIn,
  withoutWho,
} from "./paperUndated";

// What a paper says of where somebody was and what comes next: the stay it is about, and the visits, with the day it
// prints for each. Only what is printed is read: a visit "in 1 to 2 weeks" has those words and no day.

/**
 * A row that is no medicine and no contact. `name`: a stay's kind (`PaperStayKind`), what a visit is for, a
 * condition. `from`, `to`, `when`: a moment, or its day alone. `soon`: when a visit with no day is to be, as printed.
 * `who`, `where`: a visit's person and place; a stay's `where` is its hospital.
 */
export type PaperFindField = "part" | "name" | "from" | "to" | "when" | "soon" | "who" | "where";
export type PaperFindPart = "stay" | "visit" | "condition";
/** The kinds of stay a paper tells, each a care period's type too. */
export const PAPER_STAY_KINDS = ["hospital", "emergency"] as const;
export type PaperStayKind = (typeof PAPER_STAY_KINDS)[number];

/** The longest a row's words are taken: longer is no line of a list, and no record takes it. */
const LONGEST = 200;

const EMERGENCY = /\b(?:emergency|ed|er|urgencias?|emergencias?)\b/;
/** A home, not a hospital: who stays there is a resident, and its paper is no hospital's. */
const RESIDENCE =
  /(?:^|\n)\s*(?:residente?|facility)\s*:|\b(?:admitted to (?:the )?facility|nursing home|asilo)\b/iu;
/** Where somebody came from or was sent on to, with its place: "Discharged to: nursing home" is no home's own paper. */
const CAME_OR_WENT =
  /\b(?:(?:discharged?|transfer(?:red)?|released?|sent|going)(?:\s+in \p{L}+ condition)?(?:\s+on)?[\s\d/:.,-]+(?:[ap]\.?m\.?\s+)?to|(?:admitted|arrived|transferred|came) from|(?:discharge )?(?:disposition|destination)|discharge location|(?:alta|egreso|trasladad[oa]|traslado|enviad[oa]) al?|destino(?: al (?:alta|egreso))?)(?!\p{L})\s*:?\s*(?!\p{L}+\s*:)[^\n]*?(?=\s{2,}|\t|\s+\p{L}+\s*:|\n|$)/giu;
/** Where somebody goes who doesn't go home from the hospital. */
const GOES_ON =
  /\b(?:rehab\w*|skilled nursing|nursing (?:facility|home)|snf|hospice|assisted living|long[- ]term care|asilo|residencia de)\b/iu;
const HOSPITAL =
  /^[\p{L}\p{M}'’&. -]*\b(?:hospital|medical cent(?:er|re)|health system|centro m[eé]dico|sanatorio)\b[\p{L}\p{M}'’&. -]*$/iu;
/** Words that make a line with a hospital's word in it a heading or a sentence, and no hospital's name. */
const NO_NAME =
  /\b(?:discharge|instructions|summary|stay|course|visit|department|during|your|the|orders?|report|alta|egreso|resumen|informe|instrucciones|estancia)\b/iu;

/** The hospital the paper names: by a label, or alone on a line of its first rows (its letterhead). */
function hospitalOf(parts: readonly PaperPart[]): string | undefined {
  const lines = parts.flatMap(({ heading, text }) => [heading, ...text.lines.map((line) => line.text)]);
  for (const line of lines) {
    const label = /\b(?:hospital|facility)\s*:\s*(.+?)(?:\s{2,}|\t|$)/iu.exec(line)?.[1]?.trim();
    if (label && HOSPITAL.test(label)) return label.slice(0, LONGEST);
  }
  for (const line of lines.slice(0, 8))
    for (const piece of line.split(/\s{2,}|\t|,|\s[-–|]\s/)) {
      const name = piece.trim();
      if (name.split(" ").length > 1 && HOSPITAL.test(name) && !NO_NAME.test(name))
        return name.slice(0, LONGEST);
    }
  return undefined;
}

/** The stay a paper is about, as a row: none for a visit's one day, a nursing home's paper, or with no first day. */
function stayRow(parts: readonly PaperPart[], foreign: PaperDates): ScanRow<PaperFindField>[] {
  const visits = parts.filter(({ kind }) => kind === "visit");
  const { from, to, admitted, line } = stayEnds(parts, foreign);
  if (!from) return [];
  const said = visits.flatMap(({ text }) => text.lines.map((one) => one.text)).join("\n");
  if (RESIDENCE.test(said.replace(CAME_OR_WENT, " "))) return [];
  const nights = to
    ? (Date.parse(to.text.slice(0, 10)) - Date.parse(from.text.slice(0, 10))) / 86_400_000
    : 0;
  const emergency = !admitted && visits.some(({ heading }) => EMERGENCY.test(foldHead(heading)));
  // Somebody who arrived and left the same day somewhere that doesn't say what it is.
  if (!admitted && !emergency && nights < 1) return [];
  const where = hospitalOf(parts);
  const unsure = [...(from.doubt ? (["from"] as const) : []), ...(to?.doubt ? (["to"] as const) : [])];
  // No last day, days in the wrong order, or a way on that isn't home: the whole row is for a look.
  const doubted = !to || nights < 0 || nights > 90 || GOES_ON.test(said);
  return [
    {
      reading: {
        values: {
          part: "stay",
          name: (emergency ? "emergency" : "hospital") satisfies PaperStayKind,
          from: from.text,
          ...(to && { to: to.text }),
          ...(where && { where }),
        },
        unsure,
      },
      source: line,
      ...((doubted || unsure.length) && { doubt: "unsure" as const }),
      ...(!doubted && unsure.length && { byField: true as const }),
    },
  ];
}

/** Words of something still to be arranged. */
const TO_BOOK =
  /\b(?:to schedule|be (?:scheduled|booked)|schedule (?:an?|your)|(?:make|for|set up) an? (?:first )?(?:appointment|visit)|will (?:call|contact) you|referral|refer(?:red)? to|le llamar[aá]n|(?:pedir|pida|hacer|haga|programar|programe) (?:una |su )?cita|referid[oa] a)/iu;
const CALLS = /^(?:please )?(?:call|llame)\b/iu;
/** A call to make on a day, to book: that day is no visit's. */
const CALL_TO_BOOK =
  /^(?:please )?(?:call|phone|llame)\b.*\b(?:to (?:schedule|book|make(?! (?:an? |any |some )?changes?\b)|set up)|para (?:pedir|hacer|programar))\b/iu;
/** More of what is to be booked, after it: how to, and who calls whom. */
const GOES_WITH =
  /^(?:(?:please )?(?:call|phone|llame)\b|(?:they|the [\p{L} ]{2,30}) will\b|if you have not\b|le llamar[aá]n)/iu;
/** What to do if something goes wrong, or only when needed: nothing to book. */
const RETURN_IF =
  /\b(?:if|si|911|as needed|seg[uú]n sea necesario|emergency (?:department|room)|urgencias|right away|immediately|de inmediato)\b/iu;
/** What is begun, or gone on with, at an office: "Start physical therapy", "Continue with cardiology", "Stop by the clinic". */
const CARE = String.raw`^(?:stop\s+(?:by|in)(?!\p{L})|(?:start|continue|resume)\s+(?:with\s+)?(?:(?:the|your|his|her|an?|outpatient|home|in-home|physical|occupational|speech|language|cardiac|pulmonary|pelvic|floor|water|aquatic|hand|wound|care|group|family|talk|radiation|vestibular|gait|balance|eye|heart)\s+)*(?:therapy|physiotherapy|pt|ot|rehab(?:ilitation)?|clinic|counseling|dialysis|chemo(?:therapy)?|infusions?|\p{L}+olog(?:y|ist))(?!\p{L}))`;
/** What to do with a medicine is told by the medicines' own rows. */
const MEDICINE = new RegExp(
  String.raw`(?!${CARE})^(?:stop|start|take|continue|keep taking|hold|do not|don['’]t|resume|deje|tome|no tome|siga|suspenda|empiece|contin[uú]e)\b`,
  "iu",
);
/** A day something is to be done by ("no later than Jan 4") is no visit's day; an hour is not a day. */
const DEADLINE =
  /\b(?:by|before|no later than|antes del?|(?<!\b(?:from|desde|del)\s+(?:el\s+)?(?:\p{L}+\.?\s+)?\d{1,2}(?!\d|:|\s*[ap]\.?\s?m)[^.;]*)(?:until|hasta))\s+(?:(?:the|el|la|\p{L}{3,10}\.?),?\s+){0,3}(?!\d{1,2}(?::\d{2})?\s*[ap]\.?\s?m)\d/iu;

const WEEKDAYS: readonly RegExp[] = [
  /\b(?:sun(?:day)?|domingo)\b\.?/iu,
  /\b(?:mon(?:day)?|lunes)\b\.?/iu,
  /\b(?:tue(?:s(?:day)?)?|martes)\b\.?/iu,
  /\b(?:wed(?:nesday)?|mi[eé]rcoles)(?!\p{L})\.?/iu,
  /\b(?:thu(?:rs(?:day)?)?|jueves)\b\.?/iu,
  /\b(?:fri(?:day)?|viernes)\b\.?/iu,
  /\b(?:sat(?:urday)?|s[aá]bado)(?!\p{L})\.?/iu,
];
const HEADINGS = new Set(
  "with when where date time provider location appointment appointments type reason phone day place notes con cuando donde fecha hora lugar medico cita motivo telefono".split(
    " ",
  ),
);
const FOOT = /\b(?:page|p[aá]gina) \d|\bprinted\b|\bimpreso\b/iu;
const PLACE =
  /\d+\s+\p{L}+.*\b(?:st(?:reet)?|ave(?:nue)?|road|rd|way|blvd|drive|dr|lane|ln|plaza|suite|floor|calle|avenida|piso)\b|\b(?:clinic|center|centre|hospital|practice|associates|medicine|office|suite|building|room|cl[ií]nica|centro|consultorio)\b/iu;

/** A row's sentences: a title's dot, an initial's and an hour's ("a. m.") end none. */
const sentencesOf = (text: string) =>
  text
    .split(/(?<=[\p{L}\p{N})]{2}[.!?])(?<!\b(?:Dra?|Mrs?|Ms|St|Sra?|Dept|Ste|Ave)\.)\s+(?=[\p{Lu}\d(])/u)
    .map((one) => one.trim())
    .filter(Boolean);

const credential = (word: string) => CREDENTIAL.has(word.toLowerCase().replace(/[^a-z]/g, ""));
const PERSON = /(?<!\p{L})(?:Dra?|Doctora?)\.?\s+\p{Lu}[\p{L}'’-]*\.?(?: \p{Lu}[\p{L}'’-]+\.?){0,3}/u;
const WITH_LETTERS =
  /(?<!\p{L})\p{Lu}[\p{L}'’-]+(?:\s+\p{Lu}[\p{L}'’-]*\.?){0,2}\s+\p{Lu}[\p{L}'’-]+,?\s+([\p{Lu}][\p{L}.-]{1,7})(?!\p{L})/gu;
/** The person these words name: by a title before the name, or a clinician's letters after it. */
const personIn = (text: string) =>
  PERSON.exec(text)?.[0].replace(/(?:['’]s)?\.?$/, "") ??
  [...text.matchAll(WITH_LETTERS)].find((one) => credential(one[1]!))?.[0];

/** The letters after a name that are a state too. */
const STATE = /^(?:MD|PA|D\.?C\.?)$/;
const ZIP = /^\s*\d{5}(?!\d)/u;
/** A town and its state read as a name and its letters ("…, Silver Spring, MD"): where an address stands. */
const maybeTown = (before: string, letters: string, after: string) =>
  STATE.test(letters) &&
  /(?:,|(?<!\p{L})(?:in|at|en))\s*$/iu.test(before) &&
  (ZIP.test(after) || /^\s*(?:[.,;)]|$)/u.test(after));
/** Every name with a clinician's letters after it. */
function namesWithLetters(text: string) {
  const found: { one: string; letters: string; index: number }[] = [];
  const names = new RegExp(WITH_LETTERS, "gu");
  for (let name = names.exec(text); name; name = names.exec(text)) {
    const { 0: one, 1: letters, index } = name;
    if (credential(letters!)) found.push({ one, letters: letters!, index });
    // "Ada Sample, Ola Fenn, MD": no letters after the first, so the next name may begin inside what was read.
    else names.lastIndex = index + /^\S+/.exec(one)![0].length;
  }
  return found;
}
/** Everybody these words name, in either way. `towns`: with who may be a town, but for one with its ZIP code. */
const peopleIn = (text: string, towns: boolean) => [
  ...[...text.matchAll(new RegExp(PERSON, "gu"))].map(([one]) => one),
  ...namesWithLetters(text)
    .filter(({ one, letters, index }) => {
      const after = text.slice(index + one.length);
      return !maybeTown(text.slice(0, index), letters, after) || (towns && !ZIP.test(after));
    })
    .map(({ one }) => one),
];
/** Letters after a name are capitals ("DO"): "Dr. Do" is a name. */
const isLetters = (word: string) => /\p{Lu}.*\p{Lu}/u.test(word) && credential(word);
/** `halves`: a double surname ("Sample-Fenn") is each of its halves too. */
const nameWords = (person: string, halves: boolean) => {
  const words = person
    .replace(/^(?:Dra?|Doctora?)\.?\s+/u, "")
    .split(/[\s,]+/u)
    .filter(Boolean);
  const own = words.filter((word, i) => i === 0 || !isLetters(word));
  return own
    .flatMap((word) => (halves ? foldHead(word).split(" ") : foldHead(word).replaceAll(" ", "")))
    .filter(Boolean);
};
/** Letters at the start of what follows a name, but not where they begin a place's own ("MD Anderson Example Center"). */
const lettersAhead = (after: string) => {
  const [found, word] = /^,?\s+([\p{L}.-]+)/u.exec(after) ?? [];
  if (!found || !isLetters(word!)) return "";
  if (word!.endsWith(".")) return found;
  const next = /^\s+(\p{Lu}[\p{L}.-]*)/u.exec(after.slice(found.length))?.[1];
  return !next || isLetters(next) || /^(?:at|in|en)$/iu.test(next) ? found : "";
};
/** A line without the visit's own person: the name, the "with" before it and the letters after it. */
const withoutPerson = (line: string, person: string) => {
  const at = line.indexOf(person);
  if (at < 0) return line;
  // Named by the letters, they may be the place's first word all the same.
  const own = PERSON.test(person) ? person : person.replace(/,?\s+[\p{L}.-]+$/u, "");
  let after = line.slice(at + own.length);
  for (let next = lettersAhead(after); next; next = lettersAhead(after)) after = after.slice(next.length);
  return `${line.slice(0, at).replace(/(?<!\p{L})(?:with|con)\s+$/iu, "")} ${after}`;
};
/** Whether two names may be one person's: "Dr. Sample" and "Ada Sample, MD"; with `halves`, "Dr. Fenn" and "Dr. Sample-Fenn". */
const isSamePerson = (one: string, other: string, halves = false) => {
  const allOf = (person: string) => nameWords(person, true).sort().join(" ");
  // "Sample-Fenn" and "Sample Fenn" are one name.
  if (allOf(one) === allOf(other)) return true;
  const [few, many] = [nameWords(one, halves), nameWords(other, halves)].sort((a, b) => a.length - b.length);
  return few!.every((word) =>
    many!.some((full) => full === word || (Math.min(word.length, full.length) === 1 && full[0] === word[0])),
  );
};

/** The words of a visit without its day, its time and its phone: what it is, as printed. */
const wordsOf = (rest: string) => {
  let text = rest.replace(PHONE, " ");
  for (const day of WEEKDAYS) text = text.replace(day, " ");
  text = text.replace(/\s+/g, " ");
  for (let was = ""; was !== text;) {
    was = text;
    text = text
      .replace(
        /(?:^|\s)(?:on|at|el|a las?|@)(?:\s+h(?:rs?)?\b\.?)?\s*(?=[,.;:)–-]|$|(?:on|at|a las?|to|for|para)\s)/giu,
        " ",
      )
      .replace(/\s+/g, " ")
      .replace(/\s+([,.;:)])/g, "$1")
      .replace(/([,;:–-])\s*[,;:.–-]+/g, "$1")
      .replace(/^[\s,.;:–-]+|[\s,;:–-]+$/g, "");
  }
  text = text
    .replace(/^(?:see|vea al?)\s+(?=\p{Lu})/iu, "")
    .replace(/(?<=\p{L}{3})\.$/u, "")
    .replace(/^at\s+/i, "");
  return (text.charAt(0).toUpperCase() + text.slice(1)).slice(0, LONGEST);
};

/** A day of something that ends, was, or is done at home: a code's last, when somebody was seen, a prep drink. */
const OTHER_DAY =
  /\b(?:expir(?:es?|ed|ation)|activation code|vence|valid (?:until|through|to)|prep (?:drink|solution|dose)|(?:first|second) (?:half|bottle|dose))\b|\bdrink (?:the|your|all)\b|^(?:last )?seen\b|^(?:[^:]{0,20}:\s*)?(?:drink|finish|mix|eat|nothing (?:to eat|by mouth)|no (?:solid )?food|stop eating)\b/iu;
/** Words of a sentence that give its day another meaning than a visit's. */
const NO_VISIT = [DEADLINE, CALL_TO_BOOK, MEDICINE, RETURN_IF, OTHER_DAY];
/**
 * Whether a sentence prints more than one visit's day: one day said twice with one hour is one, but not for two people.
 * "maybe": only who may be a town ("Silver Spring, MD") makes them two.
 */
const isSeveral = (sentence: string, how: Parameters<typeof momentsAndRest>[1]) => {
  const { days, moments, between } = momentsAndRest(sentence, how);
  // With words or a comma between its two mentions the day may be a second visit's, and a town that person.
  const towns = between.some(
    (words) => /[,;]\s*$/.test(words) || /\p{L}/u.test(wordsOf(momentsAndRest(words, how).rest)),
  );
  const areTwo = (people: string[]) => people.some((one) => !isSamePerson(one, people[0]!));
  if (days.length < 2) return false;
  if (
    days.includes(undefined) ||
    new Set(days).size > 1 ||
    moments.filter(({ time }) => time).length > 1 ||
    areTwo(peopleIn(sentence, false))
  )
    return true;
  return towns && areTwo(peopleIn(sentence, true)) && "maybe";
};
/** Words that name nothing by themselves: "and again on …". */
const FILLER =
  /^(?:(?:and|then|again|also|another|next|y|luego|despu[eé]s|otra|vez|de|nuevo|tambi[eé]n)\s*)*$/iu;
/** What may stand between two visits of one sentence, the surest first. */
const BETWEEN = [
  /\s*;\s*/u,
  /\s*;\s*|,?\s+(?:and|y|&)\s+/iu,
  // A comma after a day or an hour, before the next one's words; then any, for a day that comes first.
  /(?<=\d|[ap]\.?m\.?),\s+(?=\p{L})/iu,
  /(?<=\d|[ap]\.?m\.?|\p{L}),\s+(?=\p{L}|\d{1,4}[/.-]\d)/iu,
];
/**
 * A sentence's visits, where each has a day and words of its own; else the sentence whole. `maybe`: it is one of its
 * own only if who it names is no town.
 */
const visitsIn = (
  sentence: string,
  how: Parameters<typeof momentsAndRest>[1],
): { sentence: string; maybe?: boolean }[] => {
  const several = isSeveral(sentence, how);
  if (!several || NO_VISIT.some((words) => words.test(sentence))) return [{ sentence }];
  const split = BETWEEN.map((mark) => sentence.split(mark).filter(Boolean)).find(
    (pieces) =>
      pieces.length > 1 &&
      pieces.every((one) => {
        const { days, rest } = momentsAndRest(one, how);
        return days.length === 1 && !!days[0] && !FILLER.test(wordsOf(rest));
      }),
  );
  if (!split) return [{ sentence }];
  const sure = peopleIn(sentence, false);
  const towns = peopleIn(sentence, true).filter((one) => !sure.includes(one));
  return split.map((one) => ({
    sentence: one,
    maybe: several === "maybe" && towns.some((town) => one.includes(town)),
  }));
};

/** A line printed as a page's head is, that may be one: nothing in it says it is a visit, or a word is a page's too. */
const isUnclearHead = (sentence: string) =>
  isHeadLike(sentence) &&
  (isOfAPage(sentence) || ![TO_KEEP, GOES_TO, PLACE].some((words) => words.test(sentence)));
/** What a sentence speaks of when its day is somebody's to keep: a visit, a test, a person to see. */
const TO_KEEP =
  /\b(?:appointments?|visits?|check[- ]?ups?|re-?checks?|checks?|exams?|evaluations?|assessments?|tests?|blood (?:work|draw)|labs?|scans?|ultrasound|x-?rays?|mri|ct|ekg|ecg|echocardiogram|mammogram|colonoscopy|biopsy|mapping|(?:yearly|annual) physical|sessions?|fitting|surgery|operation|procedure|therapy|dialysis|chemo(?:therapy)?|(?:trans|in)fusions?|shots?|vaccines?|vacunas?|booked|scheduled|^see|see (?:you|him|her|them)|(?:eye|heart|family|own) doctor|dentist|citas?|consultas?|controles|control|ex[aá]men(?:es)?|an[aá]lisis|pruebas?|cirug[ií]a|ecograf[ií]a|radiograf[ií]a|di[aá]lisis|quimioterapia)(?!\p{L})|(?<!\p{L})(?:Dra?)\.\s/iu;
/** A sentence of what was, or of what a paper tells everybody. */
const WAS =
  /\b(?:was|were|had|(?<!(?:\S\s+you|\bwho|\bthat)\s+)(?:saw|met|visited)|underwent|showed|did|ago|since|last|dated|expires?|valid|nothing by mouth|(?:most|some|many) (?:people|patients)|doctors often|goes away|results? (?:of|will)|for example|for everyone|fue|fueron|hace|desde|pasad[oa])\b/iu;
const A_WEEKDAY = "(?:(?:mon|tues|wednes|thurs|fri|satur|sun)day|(?:mon|tue|wed|thu|fri|sat|sun)\\b\\.?)";
const A_DATE = String.raw`(?:${A_WEEKDAY},?\s+)?(?:(?:${MONTH_NAMES}|jan|feb|mar|apr|jun|jul|aug|sept?|oct|nov|dec)\.?\s+\d|\d{1,4}[/.-]\d)`;
/** The verbs that say what became of a visit, one at a time. */
const BECAME = String.raw`(?:is|are|was|were|has|have|had|got|gets|needs|will|be)`;
const SOME_WORDS = String.raw`(?:(?!\b${BECAME}\b)[^.;,])*`;
/** What is told of the old visit, to where a second verb is the new one's: "that you missed", "because it was cancelled". */
const OF_THE_OLD =
  String.raw`(?:,?\s*\b(?:(?:that|which)(?:\s+(?:you|we|they))?|you|we|they|(?:because|as|since)\s+(?:it|you|we|they|(?:your|the|our)\s+\p{L}+))\s+` +
  String.raw`(?:${BECAME}\s+(?:(?:to\s+)?be(?:en)?\s+|to\s+)?)?${SOME_WORDS}(?:\band\s+${BECAME}\s+${SOME_WORDS})?)?`;
/** One in another's place: "to replace your cancelled visit", and never what a surgeon puts in ("to replace your knee"). */
const REPLACES =
  String.raw`\breplace(?:ment\s+for)?\s+(?:(?:your|the|a|an|that|this|our|my|his|her)\s+)?` +
  String.raw`(?:(?:\p{L}+\s+){0,2}(?:visits?|appointments?|appt|one|sessions?|check-?up)\b` +
  String.raw`${SOME_WORDS}${OF_THE_OLD})?`;
/** A visit called off, a result's day, or what is paid for until a day: a day to come, and no visit on it. */
const CALLED_OFF = new RegExp(
  [
    // Not what to do should it be: "If it must be cancelled, call us".
    String.raw`(?<!\b(?:if|si)\b[^.;,]{0,30}|\b(?:replac(?:es|ed|ing)|instead of|in place of)\b[^.;,]*|${REPLACES}|(?<!\b(?:will|shall|had\s+to)\s)\b(?:be|ser)\s)\b(?:cancell?ed|called off|postponed|cancelad[oa]s?|suspendid[oa]s?)\b(?![^.;]*\b(?:unless|a menos que|salvo que)\b)`,
    String.raw`\b(?:rescheduled(?!:| (?:to|for|on))|reprogramad[oa]s?(?!:| (?:para|al?|el)))\b`,
    String.raw`\b(?:not|no longer) cover\w*\b.*\b(?:after|past|beyond)\b|\bno cubr\w*.*\b(?:despu[eé]s|a partir)\b`,
    String.raw`\bresults? (?:(?:is|are) )?(?:due|expected|ready)\b`,
    String.raw`(?:^|\n)(?:(?:your|the|all|test|lab)\s+)*results?(?!\s+(?:review|visit|appointment))\b[^.;]*\bafter\s+${A_DATE}`,
  ].join("|"),
  "iu",
);
/** What somebody pays for, and the words of its last day: one that prints an hour and no last day is a visit. */
const PAID_FOR =
  /\b(?:insurance|medicare|medicaid|health plan|seguro)\b[^.;]{0,30}\b(?:covers?|pays?|cubre|paga)\b/iu;
const UNTIL = new RegExp(String.raw`\b(?:through|thru|until|till|hasta)\s+(?:el\s+)?${A_DATE}`, "iu");
const AN_HOUR = /\b\d{1,2}(?::\d{2}|\s?[ap]\.?\s?m\b)/iu;
const isNoVisitThen = (text: string) =>
  CALLED_OFF.test(text) || (PAID_FOR.test(text) && (UNTIL.test(text) || !AN_HOUR.test(text)));
/** A last day, by the word before it: "through April 9", and not "Monday through Friday April 9" or "through April 9 at 9 AM". */
const LASTS_TILL = new RegExp(
  String.raw`(?<!\b${A_WEEKDAY}\s+)\b(?:through|thru)\s+${A_DATE}(?!.*${AN_HOUR.source})`,
  "iu",
);
/** Whether the day a sentence prints is only the last of something, with no first one: no visit is on it. */
const isLastDayOnly = (sentence: string, how: Parameters<typeof momentsAndRest>[1]) => {
  const at = LASTS_TILL.exec(sentence)?.index;
  return at !== undefined && !momentsAndRest(sentence.slice(0, at), how).days.length;
};
/** When something is to come again or be made: "in about 3 months", "within 2 weeks". */
const COMES_IN = new RegExp(
  `\\b(?:in|within|en|dentro de)\\s+(?:(?:about|around|unos|unas|aproximadamente)\\s+)?${SPAN.source}`,
  "iu",
);
/** … or a month with no day: "in October". */
const COMES_IN_MONTH = new RegExp(`\\b(?:in|en)\\s+(?:${MONTH_NAMES})\\b`, "iu");
/** … or so long after something: "a second check comes about 4 weeks after surgery". */
const COMES_AFTER = new RegExp(`\\bcomes?\\s+(?:about\\s+)?${SPAN.source}`, "iu");
/** That a visit named elsewhere is still to be booked. */
const TO_COME =
  /(?<!\p{L})(?:(?:they|their office|the office) will call(?: you)?|call to schedule)(?!\p{L})/iu;
const comesIn = (sentence: string) =>
  [COMES_IN, COMES_IN_MONTH, COMES_AFTER, NOT_YET].some((words) => words.test(sentence));
/** A call for when something is wrong. */
const CALL_WHEN = /\bsame day\b|\b(?:for|when|about)[:.]?$/iu;
/** Whether a sentence under a heading that may hold other things says something is to be booked or to come. */
const isToCome = (said: string) => {
  const sentence = withoutWho(said);
  return (
    !WAS.test(sentence) &&
    !CALL_WHEN.test(sentence) &&
    ([TO_BOOK, CALLS, CALL_TO_BOOK, SOMEBODY_CALLS].some((words) => words.test(sentence)) ||
      (TO_KEEP.test(sentence) && (SPAN.test(sentence) || comesIn(sentence))) ||
      (GOES_TO.test(sentence) && comesIn(sentence)))
  );
};
/** A visit's own words where nothing else says it is one: who or where somebody goes, or that they go again. */
const GOES_TO =
  /^(?:please\s+)?(?:see|return|come back|follow[- ]?up|re-?checks?|repeat|regrese|vuelva|vea|seguimiento)(?!\p{L})|\b(?:follow[- ]?up|doctor|specialist|nurse|\p{L}+olog(?:y|ist)|m[eé]dico|laboratorio|\p{L}+olog[ií]a)(?!\p{L})/iu;
/** What somebody has or had, told as a story: nothing to come. */
const STORY =
  /^(?:(?:the|this) )?(?:patient|pt|resident|paciente)(?!\p{L})|^(?:he|she) (?:is|has|reports|presents)\b|^(?:reports?|presents?|presenting|ran|had|felt|developed|noticed|vomited|fell|tolerated|denies|complains?|states|endorses|pmhx?|hpi|history)(?!\p{L})/iu;
/** An order to do something else, or how somebody is to feel: no visit, even under a heading of visits. */
const OTHER_THING = new RegExp(
  [
    String.raw`(?!${CARE})^(?:(?:please|you (?:may|can|should|will)|also)\s+)?(?:walk|drink|eat|change(?! of)|remove(?=.*(?:bandage|dressing|tape|patch))|wash|shower|bathe|wear|keep|avoid|elevate|weigh|measure|write|bring(?!.*\sback(?!\p{L}))|stay|remain|pick up|refill|fill|finish|send|use|apply|limit|drive|lift|increase|decrease|resume|cancel|arrive|plan|allow|camine|beba|coma|cambie|lave|evite|use|descanse|llegue|cancele)(?!\p{L})`,
    // Words that open a visit's name too: "Complete blood count", "Exercise stress test", "Pain management".
    String.raw`^(?:please\s+)?complete\s+(?:the|your|this|all|any|an?)(?!\p{L})`,
    String.raw`^(?:please\s+)?(?:rest|ice|log|record|exercise)(?!\s+(?:\p{L}+\s+){0,2}(?:tests?|testing|clinic|ecg|ekg|review))(?!\p{L})`,
    String.raw`^(?:pain|swelling|bruising|healing|recovery)(?!\s+(?:management|clinic|medicine|specialist|doctor|center|service|team|consult\p{L}*|check|visit))(?!\p{L})`,
    String.raw`^(?:bandages?|dressings?)(?!\s+(?:change|removal|check))(?!\p{L})`,
    String.raw`^(?:(?:your|test|lab)\s+)*(?:results?|resultados?)(?!\s+(?:review|visit))(?!\p{L})`,
    String.raw`^(?:no|nothing|not|open|office hours|hours|off work|light duty|nada)(?!\p{L})`,
    String.raw`(?<!\p{L})(?:should|may|can|will|puede|debe) (?:get better|improve|go away|fall off|heal|feel|be (?:ready|back|able|better)|return to|last|take|mejorar|sanar)(?!\p{L})`,
  ].join("|"),
  "iu",
);
/** So long ago, for so long, so often or so long ahead: a length of time that isn't when something comes. */
const NOT_WHEN = new RegExp(
  String.raw`(?<!\p{L})(?:every|cada)\s+\S+\s+(?:hours?|hrs?|horas?)(?!\p{L})|(?<!\p{L})(?:for|during|over|past|last|durante|hace)\s+(?:(?:the|about|at least)\s+)*${SPAN.source}|${SPAN.source}\s+(?:ago|old|notice|early|ahead|in advance|before|prior|an?|antes)(?!\p{L})`,
  "giu",
);
/** Back to what they did before, and to no office. */
const BACK_TO = /^(?:return|go back) to (?:work|school|normal|sports?|driving|exercise|daily)(?!\p{L})/iu;
/** A call with news, or for it, or to nobody they would see: no visit. */
const CALL_FOR_NEWS =
  /(?<!\p{L})(?:results?|readings?|numbers|questions?|with|resultados?)(?!\p{L})|^(?:please )?(?:call|llame)(?: al?)?\s+(?:us|me|our|(?:the |your )?(?:office|clinic|pharmacy|insurance)|nos)(?!\p{L})/iu;
/** Under a heading of visits, whatever comes in so long is one, but for what is plainly another thing to do. */
const isListedVisit = (printed: string) => {
  const said = printed.replace(BULLET, "");
  const order = withoutWho(said);
  // "She has an appointment in 2 weeks" is to come, whoever tells it.
  const isStory =
    STORY.test(order) &&
    !(comesIn(order) && !WAS.test(order) && [TO_KEEP, GOES_TO, TO_BOOK].some((words) => words.test(order)));
  return (
    !!soonIn(order.replace(NOT_WHEN, " ")) &&
    !isStory &&
    !OTHER_THING.test(said) &&
    !HAS_DOSE.test(said) &&
    ![BACK_TO, OTHER_THING].some((words) => words.test(order)) &&
    !(CALLS.test(order) && CALL_FOR_NEWS.test(order))
  );
};
/** What parts a story from the order after it: "had surgery, follow up …", "was seen and should see …", "states she will see …". */
const THEN = /,\s+(?:and\s+)?|\s+and\s+|\s+(?:states|says|reports)\s+(?:that\s+)?/iu;
/** The order a story ends in, by itself; else the sentence as it is. */
const orderIn = (sentence: string) => {
  if (!STORY.test(withoutWho(sentence))) return sentence;
  for (let at = THEN.exec(sentence), left = sentence; at; at = THEN.exec(left)) {
    left = left.slice(at.index + at[0].length);
    // "… and should see PCP": whoever the story is of.
    const order = withoutWho(left.replace(/^(?=(?:should|will|must|needs?|is to|to)\s)/iu, "Patient "));
    if (
      GOES_TO.test(order) &&
      /^\p{L}/u.test(order) &&
      comesIn(order) &&
      !WAS.test(order) &&
      !STORY.test(order)
    )
      return order;
  }
  return sentence;
};
/** A medicine's strength: its line is no visit's. */
const HAS_DOSE = new RegExp(String.raw`\d\s?(?:${STRENGTH_UNITS})(?!\p{L})`, "iu");
/** Whether a sentence of something to book or to come speaks of a visit, and not of another thing to do. */
const isVisit = (said: string) => {
  const sentence = withoutWho(said);
  return (
    !STORY.test(sentence) &&
    !BACK_TO.test(sentence) &&
    !(CALLS.test(sentence) && ![TO_BOOK, CALL_TO_BOOK].some((words) => words.test(sentence))) &&
    ([TO_KEEP, TO_BOOK, CALL_TO_BOOK, SOMEBODY_CALLS, GOES_TO, PLACE].some((words) => words.test(sentence)) ||
      !!personIn(sentence))
  );
};
/** A visit with no day, which the person ticks: nothing is saved of it before they say when. */
const undatedRow = (sentences: readonly string[]): ScanRow<PaperFindField> => ({
  reading: { values: undatedVisit(sentences, personIn(sentences.join(" "))), unsure: [] },
  source: sentences.join("\n"),
  doubt: "unsure",
});
/** Words that lead to what a visit is, and say nothing of it. */
const LEADS_TO =
  /^(?:(?:and|also|then)\s+)?(?:we (?:have|['’]ve) (?:booked|scheduled|made|arranged)(?: you)?(?: for)?|you (?:have|are (?:booked|scheduled) for)|(?:he|she) (?:has|is (?:booked|scheduled) for)|we (?:have|will see you (?:at|for))|your(?: next)?)\s+(?:an?\s+|your\s+)?/iu;
/** Who wrote it will see them: nobody is named, and nothing else. */
const SEES =
  /^\s*(?:I|we)(?: would like to| want to| will|['’]ll|['’]d like to) see (?:you|him|her|them)(?: again| before[^,.;]*)?/iu;
/** A visit's words as its name: what led to it gone, and what stood only to join its day. */
const asName = (words: string) =>
  wordsOf(words.replace(LEADS_TO, "").replace(SEES, ""))
    .replace(/\s(?:is|are|for|at|on)(?=\s*(?:,|$|(?:and|at|with)\s))/giu, "")
    .replace(/:(?= with\b)/u, "")
    .replace(/\s+and (?:we )?will\b.*$/iu, "");
/** Words over or beside a day that don't say what is on it: "SURGERY DAY", "Scheduled, check in, exam". */
const LABEL = new Set(
  "a al and appointment appt arrival arrive at be booked check checkin cita cirugia confirmed date day de del el exam examen fecha for here hora hour in is la llegada llegar llegue of on operation procedimiento procedure programada programado report scheduled surgery test the time to visit when where your".split(
    " ",
  ),
);
const isLabel = (name: string) => {
  const words = foldHead(name).split(" ").filter(Boolean);
  return words.length > 0 && words.every((word) => LABEL.has(word));
};
/** When to be there: "ARRIVE AT 9:00 AM", "be here at 6:45". */
const ARRIVES =
  /(?<!\p{L})(?:arrive|arrival(?: time)?|be (?:here|there)|check[- ]?in|report|llegue|llegar|llegada|pres[eé]ntese)(?!\p{L})[^,;()]*/iu;
/** A line of where, how or how often, and no name. */
const ABOUT_IT = /^(?:where|location|place|goals|precautions|frequency|preparation|d[oó]nde|lugar)\b/iu;
/** What a visit's own label says after it, by the value it is: "Location: …", "Provider: …", "Reason for visit: …". */
const VISIT_LABELS = [
  ["where", String.raw`(?:(?:visit|appointment|clinic)\s+)?(?:location|place|where)|d[oó]nde|lugar`],
  ["who", String.raw`provider|with|doctor|physician|clinician|seen by|m[eé]dico|proveedor|con`],
  [
    "what",
    String.raw`(?:reason|purpose)(?:\s+for\s+(?:(?:the|your)\s+)?(?:visit|appointment))?|(?:visit|appointment|encounter)\s+type|type(?:\s+of\s+(?:visit|appointment))?|motivo(?:\s+de\s+la\s+(?:visita|cita))?|tipo(?:\s+de\s+(?:visita|cita))?`,
  ],
] as const;
const ANY_LABEL = new RegExp(
  `(?<!\\p{L})(?:${VISIT_LABELS.map(([, words]) => `(${words})`).join("|")}|phone|tel|fax|department|address)\\s*:\\s*`,
  "giu",
);
/** A line's words by the labels it prints, `rest` what stands before the first; null for a line that starts no value. */
function byLabel(words: string) {
  const labels = [...words.matchAll(ANY_LABEL)];
  const said: { rest: string; where?: string; who?: string; what?: string } = {
    rest: wordsOf(words.slice(0, labels[0]?.index)),
  };
  labels.forEach((label, i) => {
    const key = VISIT_LABELS[[1, 2, 3].findIndex((group) => label[group])]?.[0];
    const value = wordsOf(words.slice(label.index + label[0].length, labels[i + 1]?.index));
    if (key && value) said[key] ??= value;
  });
  return said.where || said.who || said.what ? said : null;
}
/** Who somebody is, as a paper's head says it. */
const PERSONAL =
  /^(?:(?:fe)?male|married|single|widow(?:ed|er)?|divorced|english|spanish|mother|father|wife|husband|spouse|daughter|son|retired|medicare|medicaid|mujer|hombre|femenino|masculino|casad[oa]|solter[oa]|viud[oa]|madre|padre|espos[oa]|hij[oa]|jubilad[oa])$/iu;
/** Words of a line that tells of somebody, or how to get there, and never what a visit is. */
const TELLS_OF =
  /(?<!\p{L})(?:is|are|has|have|lives?|language|interpreter|insurance|allerg\p{L}*|none|floor|parking|entrance|es|est[aá]|tiene|vive|idioma|int[eé]rprete|seguro|al[eé]rgi\p{L}*)(?!\p{L})/iu;
/** Whether a line under a visit's place may be what the visit is: a few words with no number, label or order in them. */
const mayName = (line: string) => {
  const words = line.split(/\s+/);
  return (
    /^\p{Lu}/u.test(line) &&
    words.length <= 5 &&
    !/[\d:;.!?]/.test(line) &&
    !words.some((word) => PERSONAL.test(word)) &&
    ![TELLS_OF, TELLS, PLACE, OTHER_THING, MEDICINE].some((one) => one.test(line))
  );
};
/** A part of a place: "Main Campus", "East Wing". What the visit is may stand under it. */
const PART_OF_PLACE =
  /(?<!\p{L})(?:campus|wing|tower|pavilion|annex|lobby|level|unit|north|south|east|west|torre|ala|edificio|pabell[oó]n)(?!\p{L})/iu;
/** A line of an address, by its number: "Unit 4", "123 Main Street", "Springfield, IL 62701". */
const ADDRESS_LINE = new RegExp(
  String.raw`^(?:(?:unit|suite|ste|room|rm|floor|level|building|bldg|piso|sala|oficina)\.?\s+#?[\p{L}\d-]{1,5}` +
    String.raw`|(?:\d{1,2}(?:st|nd|rd|th)|first|second|third|fourth|fifth|primer|segundo|tercer)\s+(?:floor|piso)` +
    String.raw`|\d+\s+(?:\p{L}+\.?\s+){1,3}(?:st|street|ave|avenue|road|rd|way|blvd|boulevard|drive|dr|lane|ln|plaza)\.?(?:,?\s+(?:suite|ste|unit|floor)\.?\s+\d+)?` +
    String.raw`|\p{Lu}[\p{L}. ]+,\s*\p{Lu}{2}\s+\d{5}(?:-\d{4})?)$`,
  "iu",
);
/** Words that say what a visit is for, by themselves: "Wound care", "Hearing aid". */
const IS_FOR =
  /(?<!\p{L})(?:care|aid|wellness|physical|screening|dressing|counsel\p{L}+|rehab\p{L}*|imaging|vaccination|immuni[sz]ation|nutrition|massage|hospice|\p{L}+(?:iatr(?:y|ics)|metry|therapy|opedics|scopy|graphy)|cuidado|terapia)(?!\p{L})/iu;
const saysWhat = (words: string) => [TO_KEEP, GOES_TO, IS_FOR].some((one) => one.test(words));
/** One word alone that may name a visit ("Podiatry"), and may as well be a town's. */
const isOneWord = (words: string) => /^\p{Lu}\p{L}{4,}$/u.test(words) && !PERSONAL.test(words);
/** What happened or how somebody is, which names no visit beside it. */
const tellsPast = (sentence: string) =>
  STORY.test(sentence) || (WAS.test(sentence) && !TO_KEEP.test(sentence));

/** A line that opens with who was seen, or that they were: "Seen 11/3/2030 for knee pain". */
const SEEN = /^(?:last )?(?:seen|vist[oa]|atendid[oa])(?!\p{L})/iu;
/** … wherever it stands in the line: "Patient was seen 11/3/2030 for knee pain". */
const WAS_SEEN =
  /^(?:last )?seen(?!\p{L})|(?<!\p{L})(?:(?:was|were|last)\s+(?:last\s+)?seen|fue(?:ron)?\s+(?:vist|atendid)[oa]s?)(?!\p{L})/iu;
/** Whether a sentence tells of a day before `than`, and prints no later one. */
const tellsEarlier = (sentence: string, than: string, foreign: PaperDates) => {
  if (!than || !(SEEN.test(sentence) || tellsPast(sentence))) return false;
  const days = momentsAndRest(sentence, { foreign }).moments.flatMap(({ day }) => day ?? []);
  return days.length > 0 && days.every((day) => day < than && tellsYear(sentence, day, foreign));
};
/** A line without the clause that tells of a day before `than`, and what follows it: "Cardiology, last seen 11/3/2030". */
const cutEarlier = (line: string, than: string, foreign: PaperDates) => {
  for (const at of [0, ...[...line.matchAll(/[,;(]\s*/g)].map((mark) => mark.index + mark[0].length)])
    if (tellsEarlier(line.slice(at), than, foreign)) {
      const clause = line.slice(at).split(/[,;(]/)[0]!;
      if (SEEN.test(clause) || tellsPast(clause)) return line.slice(0, at).replace(/[\s,;(]+$/u, "");
    }
  return line;
};
/** A visit's line without what it tells of an earlier day: "3/9/2031 Seen 11/3/2030 for knee pain". */
const withoutEarlier = (sentence: string, foreign: PaperDates) => {
  for (const gap of [...sentence.matchAll(/\s+/g)].slice(0, 8).reverse()) {
    const head = sentence.slice(0, gap.index);
    const { moments, rest } = momentsAndRest(head, { foreign });
    const [moment] = moments;
    if (moments.length !== 1 || !moment?.day || wordsOf(rest)) continue;
    const told = sentence.slice(gap.index).replace(/^[\s,:–—-]+/u, "");
    const kept = cutEarlier(told, moment.day, foreign);
    return kept === told ? sentence : `${head} ${kept}`.trim();
  }
  return sentence;
};

/** How far over a visit its own name may stand. */
const NAME_ABOVE = 8;
/** What a visit is, where its own words are only a label: a line over it (`above`, the nearest first), or a heading. */
function nameOver(parts: readonly PaperPart[], part: PaperPart, above: readonly string[]) {
  const before = parts[parts.indexOf(part) - 1];
  // "Appointment: …" makes a part of its own: what it is for stands right over it.
  const lines = isLabel(part.heading)
    ? [...above, ...(before?.text.lines.map(({ text }) => text).reverse() ?? [])]
    : above;
  const bare = (words: string) =>
    words
      .replace(/^[^:]{2,40}:\s+/u, "")
      .replace(/^(?:[Ee]xam|[Tt]est|[Ss]tudy|[Pp]rocedure|[Ee]xamen|[Ee]studio)\s+(?=\p{Lu})/u, "")
      .replace(/^(?:(?:get(?:ting)? ready|preparing|prepare) for\s+)?(?:your|su)\s+/iu, "")
      .replace(/\s+(?:prep(?:aration)?|instructions|preparaci[oó]n)(?:\s+instructions)?$/iu, "")
      .trim();
  const tells = (words: string) =>
    !!words &&
    !isLabel(words) &&
    words.split(/\s+/).length <= 10 &&
    !/\d/.test(words) &&
    !ABOUT_IT.test(words);
  const line = lines
    .slice(0, NAME_ABOVE)
    .flatMap((one) => [one, ...one.split(/\s{2,}|\t/)])
    .map(bare)
    .find((one) => tells(one) && TO_KEEP.test(one) && !TELLS.test(one));
  const heading = [part, before, parts[0]].find(
    (one) => one && tells(bare(one.heading)) && !isKnownHeading(one.heading) && !PLACE.test(one.heading),
  )?.heading;
  const found = line ?? (heading && bare(heading));
  return found && wordsOf(found);
}
/** A visit's name with what stands for a label said by `over`, and the arrival its own hour isn't. */
function fullName(name: string, sentence: string, time: string | undefined, over: () => string | undefined) {
  const arrives = ARRIVES.exec(sentence)?.[0].trim();
  const at = arrives && paperMoments(arrives)[0]?.time;
  const own = arrives ? wordsOf(name.replace(ARRIVES, " ").replace(/\(\s*\)/g, " ")) : name;
  const named = (!own || isLabel(own) ? over() : undefined) ?? (own || name);
  return at && time && at !== time ? `${named} (${arrives})`.slice(0, LONGEST) : named;
}
/** A mark before a line of a list. */
const BULLET = /^\s*[>•*·▪◦–-]+\s+/u;
/** A day after nothing but these is another sentence's: "It is booked for Monday, March 9". */
const POINTS_BACK = /^(?:it|this|that|these|they)\b/iu;
/** A printed line this long was wrapped (one behind a list's mark may be whole), and so was one cut at a comma before a number: the next goes on with it. */
const WRAPPED = 60;
/** A line that ends in its hour is whole, and two with a day each are two of a list. */
const ENDS_IN_HOUR = /\d(?:\s?[ap]\.?\s?m\.?|:\d{2})$/iu;
const HAS_DAY = new RegExp(String.raw`\b20\d{2}\b|\b\d{1,2}/\d{1,2}\b|\b(?:${MONTH_NAMES})\s+\d`, "iu");
const isListed = (line: string, next: string) =>
  BULLET.test(line) || ENDS_IN_HOUR.test(line) || (HAS_DAY.test(line) && HAS_DAY.test(next));
const goesOnIn = (line: string, next: string) =>
  line.length >= WRAPPED && !/[.!?:]$/.test(line)
    ? /^[\p{Ll}\d(]/u.test(next) || (/^\p{L}/u.test(next) && !isListed(line, next))
    : /,$/.test(line) && /^\d/.test(next);
/** A sentence after an hour's own dots ("… at 2:40 p.m. If that …") is another. */
const AFTER_HOUR =
  /(?<=[ap]\.\s?m\.)\s+(?=(?:If|He|She|It|We|You|Your|Please|That|This|Our|They|The|Call|Si|Usted|Por favor)\s)/u;
const proseSentences = (text: string) => sentencesOf(text).flatMap((one) => one.split(AFTER_HOUR));

/** `empty`: it stands behind an empty box, or ("maybe") under one's words and may go on from them. */
type Item = {
  kind: "visit" | "undated";
  row: ScanRow<PaperFindField>;
  at: number;
  empty: boolean | "maybe";
  /** What tells a visit with no day. */
  sentences: readonly string[];
  /** The line under its place that may be its name, where nothing else says one. */
  mayBe?: string;
  /** Its name is one word under its place, which may be a town's. */
  maybeTown?: boolean;
  /** What a visit's own line says. */
  told?: string;
};
/** A row of what comes next, with the words that may name it. */
type NextRow = ScanRow<PaperFindField> & { mayBe?: string };
/** A printed row; `box`: whether the box it stood behind is ticked, null with none; `line`: the last that wrapped into it; `soon`: a cell of its own that says when, with no day. */
type Printed = { text: string; place?: string; box: boolean | null; line?: string; soon?: string };
/** A table's cell that says when a visit with no day is to be. */
const SOON_CELL = new RegExp(
  `^(?:${COMES_IN.source}|${NOT_YET.source}|(?:(?:they|we|the \\p{L}+) (?:will )?|you )calls?(?: you)?(?: ${COMES_IN.source})?|tbd|pending|por programar)[.\\s]*$`,
  "iu",
);

const spaced = (text: string) => text.trim().replace(/\s+/g, " ");

/**
 * A part's printed rows, a sentence that wraps put together again. `place`: a row's cell that is an address or a
 * clinic, standing beside others that say what the visit is; it is left out of the row's words.
 */
function printedOf(part: PaperPart) {
  const rows: Printed[] = [];
  const [empty, ticked] = [part.empty, part.ticked].map((lines = []) => new Set(lines.map(spaced)));
  for (const { text, cells } of pageRows(part.text)) {
    if (FOOT.test(text) || isStamp(text)) continue;
    if (
      cells.every((cell) =>
        foldHead(cell.text)
          .split(" ")
          .every((word) => HEADINGS.has(word)),
      )
    )
      continue;
    const boxes = byBox(text);
    if (boxes.length > 1 && boxes[0]!.ticked !== null) {
      for (const one of boxes) if (one.text.trim()) rows.push({ text: one.text.trim(), box: one.ticked });
      continue;
    }
    const box = ticked!.has(spaced(text)) ? true : empty!.has(spaced(text)) ? false : null;
    const over = rows.at(-1);
    if (
      over &&
      box === null &&
      !over.place &&
      cells.length === 1 &&
      ((/^\p{Ll}/u.test(text) && !/[.;:!?]$/.test(over.text)) ||
        // Under a heading that may hold prose a long line goes on in the next.
        (part.loose && goesOnIn(over.line ?? over.text, text)))
    ) {
      over.text += ` ${text}`;
      over.line = text;
      continue;
    }
    const at =
      cells.length > 2
        ? cells.reduce(
            (last, cell, i) => (i > 0 && PLACE.test(cell.text) && !personIn(cell.text) ? i : last),
            -1,
          )
        : -1;
    const soon = cells.length > 1 ? cells.findIndex((cell) => SOON_CELL.test(cell.text.trim())) : -1;
    const kept = cells.filter((_, i) => i !== at && i !== soon).map((cell) => cell.text);
    rows.push({
      text: at < 0 && soon < 0 ? text : kept.join(" "),
      box,
      ...(at >= 0 && { place: wordsOf(cells[at]!.text) }),
      ...(soon >= 0 && { soon: cells[soon]!.text.trim() }),
    });
  }
  return rows;
}

/** What a line with words of its own and no box takes from the empty box before it: under its name (`over`), it may be that one's. */
const emptyUnder = (empty: Item["empty"], over: string | null): Item["empty"] =>
  empty && over ? "maybe" : false;

/** How days are read after the paper's own, `end`: one printed with no year is the first such day after it. */
const readAhead = (end: string | undefined, foreign: PaperDates) => {
  const ahead = end && {
    from: end,
    to: new Date(Date.parse(end) + 364 * 86_400_000).toISOString().slice(0, 10),
  };
  return { foreign, ...(ahead && { stay: ahead }) };
};

/** Whether a sentence says itself which year its day is in: it prints it, or the day's own weekday. */
const tellsYear = (sentence: string, day: string, foreign: PaperDates, doubt = false) => {
  const weekday = WEEKDAYS.findIndex((one) => one.test(sentence));
  if (weekday >= 0 && weekday === new Date(`${day}T00:00:00Z`).getUTCDay()) return true;
  const year = day.slice(0, 4);
  return !doubt && momentsAndRest(sentence, { foreign }).moments.some((one) => one.day?.startsWith(year));
};

/** What comes next, from the parts that say it: the visits with a printed day, and what is to be booked. */
/** That they may come before then, and what for: "or sooner if the dressing comes off". */
const OR_SOONER = /[\s,;(]*\b(?:or (?:sooner|earlier)|o antes)\b.*$/iu;
function nextRows(
  parts: readonly PaperPart[],
  end: string | undefined,
  foreign: PaperDates,
  /** The paper's own day where no label says it. */
  top?: string,
) {
  const how = readAhead(end, foreign);
  const items: Item[] = [];
  /** Lines of when somebody was seen, over the visit to come. */
  const past = new Set<Item>();
  for (const part of parts) {
    if (part.kind !== "followUp") continue;
    let last: Item | null = null;
    /** A row no visit and nothing to book took: the name of a visit whose day stands under it. */
    let over: string | null = null;
    /** A day that name prints itself: with another under it, it is another thing's. */
    let overDay: string | undefined;
    /** A place by its label, with no visit over it: the next one's. */
    let spot: { where: string; line: string } | null = null;
    /** The box that name itself stood behind. */
    let overBox: Printed["box"] = null;
    /** Whether what the lines go on from stood behind an empty box: what goes with it is as little said. */
    let empty: Item["empty"] = false;
    for (const { text: printed, place, box, soon } of printedOf(part)) {
      const text = part.loose ? printed.replace(BULLET, "") : printed;
      // An empty box starts anew, but for a name with none over its day, and so does a ticked one after it.
      if (box === false || (box && empty))
        [last, over, empty] = [null, overBox === false ? null : over, !box];
      if (soon) {
        const who = personIn(text);
        const values = {
          part: "visit",
          name: plainName(text),
          soon,
          ...(who && { who }),
          ...(place && { where: place }),
        };
        const source = `${text}\n${soon}`;
        items.push({
          kind: "undated",
          at: items.length,
          empty: box === false,
          sentences: [text],
          row: { reading: { values, unsure: [] }, source, doubt: "unsure" },
        });
        [last, over] = [null, null];
        continue;
      }
      for (const { sentence: line, maybe } of (part.loose ? proseSentences : sentencesOf)(text).flatMap(
        (one) => visitsIn(withoutEarlier(one, foreign), how),
      )) {
        // What a visit's text tells of an earlier day is no visit, and no name: it leaves the one over it as it is.
        const above: Item | null = last;
        const visitDay: string =
          above?.kind === "visit" ? (above.row.reading.values.when ?? "").slice(0, 10) : "";
        const latest = [end ?? top ?? "", visitDay].sort().at(-1)!;
        const cut = part.loose ? line : cutEarlier(line, latest, foreign);
        if (!cut) continue;
        const sentence: string = visitDay ? cut : line;
        const { moments, rest } = momentsAndRest(sentence, how);
        const [moment] = moments.filter(({ day }) => day);
        // Under a heading that may hold other things, a day gone by is another thing's, and so may one with no year be.
        const isOther =
          !!part.loose &&
          !!moment &&
          ((!!end && moment.day! <= end) || (!moment.time && !tellsYear(sentence, moment.day!, foreign)));
        // A day at or before the paper's own was another visit's; where only its first lines tell its own, that asks.
        const gone =
          !part.loose &&
          !!moment &&
          tellsYear(sentence, moment.day!, foreign) &&
          moment.day! <= (end ?? top ?? "");
        if (gone && end) {
          [last, over] = [null, null];
          continue;
        }
        if (part.loose && isLastDayOnly(sentence, how)) {
          [last, over] = [null, null];
          continue;
        }
        if (moment && !isOther && !NO_VISIT.some((words) => words.test(sentence))) {
          // "It is set for …" is named by the words over it.
          if (overDay && overDay !== moment.day) over = null;
          const labels = byLabel(rest);
          const said = labels ? labels.rest || labels.what || "" : rest;
          const own = !part.loose ? wordsOf(said) : over && POINTS_BACK.test(sentence) ? "" : asName(said);
          const name = fullName(own || (over && wordsOf(over)) || "", sentence, moment.time, () =>
            nameOver(parts, part, over ? [over] : []),
          );
          const doubt = !tellsYear(sentence, moment.day!, foreign, !!moment.doubt);
          // Several days in words that don't say which is whose, or a town for who: the whole row waits for a look.
          const several = gone || !!maybe || isUnclearHead(sentence) || !!isSeveral(sentence, how);
          const who = (over && !own ? personIn(over) : undefined) ?? personIn(sentence);
          const where = place ?? labels?.where ?? spot?.where;
          // A day alone goes with the name over it, and is as little said.
          if (box === null && own) empty = emptyUnder(empty, over);
          last = {
            kind: "visit",
            at: items.length,
            empty,
            sentences: [],
            told: sentence,
            row: {
              reading: {
                values: {
                  part: "visit",
                  ...(name && { name }),
                  when: momentText(moment),
                  ...(who && { who }),
                  ...(where && { where }),
                },
                unsure: doubt ? ["when"] : [],
              },
              source: [!own && over, where === spot?.where && spot?.line, sentence]
                .filter(Boolean)
                .join("\n"),
              ...((doubt || several) && { doubt: "unsure" as const }),
              ...(doubt && !several && { byField: true as const }),
            },
          };
          items.push(last);
          [over, spot] = [null, null];
          continue;
        }
        const join: Item | null = last;
        if (
          join?.kind === "undated" &&
          GOES_WITH.test(sentence) &&
          !booksItsOwn(sentence) &&
          !/911/.test(sentence)
        ) {
          const sentences = [...join.sentences, sentence];
          if (sentences.join(" ").length <= LONGEST) {
            join.sentences = sentences;
            join.row = undatedRow(sentences);
            items[join.at] = join;
          }
          continue;
        }
        const order = orderIn(sentence);
        const then = order.replace(OR_SOONER, "");
        if (
          !MEDICINE.test(withoutWho(order)) &&
          !RETURN_IF.test(then) &&
          sentence.length <= LONGEST &&
          (part.loose
            ? isToCome(order)
            : isListedVisit(order) ||
              [SPAN, TO_BOOK, CALLS, CALL_TO_BOOK].some((words) => words.test(order))) &&
          (isVisit(order) || (!part.loose && isListedVisit(order)))
        ) {
          if (box === null) empty = emptyUnder(empty, over);
          last = {
            kind: "undated",
            at: items.length,
            empty,
            sentences: [then],
            row: { ...undatedRow([then]), source: sentence },
          };
          items.push(last);
          over = null;
          continue;
        }
        const visit: Item | null = last;
        if (visit?.kind === "visit") {
          const { values } = visit.row.reading;
          const [clock] = moments;
          // The hour under a visit's day is its own, with nothing beside it or with more words of that visit.
          const own = !values.when!.includes("T") && !NO_VISIT.some((no) => no.test(sentence));
          const time = own ? clock?.time : undefined;
          const named = personIn(sentence);
          /** Named here again, the visit's own person is no part of its place; somebody else makes it another's line. */
          const again = !!named && !!values.who && isSamePerson(named, values.who, true);
          const said = time && moments.length === 1 ? rest : sentence;
          const words = wordsOf(again ? withoutPerson(said, named) : said);
          const labels = byLabel(said);
          const alone =
            !!time &&
            foldHead(wordsOf(rest))
              .split(" ")
              .filter(Boolean)
              .every((word) => HEADINGS.has(word));
          // Several hours in words of their own are when a place is open, no visit's.
          const one = alone || moments.length === 1 ? time : undefined;
          // A visit whose own line is its day alone is named by the line under it.
          const arrives = !!one && ARRIVES.test(sentence) && !named;
          const add: { name?: string; who?: string; where?: string } | null =
            alone || arrives
              ? {}
              : labels
                ? addedBy(labels, values, named)
                : !values.name
                  ? (moment && moment.day !== values.when!.slice(0, 10)) ||
                    tellsPast(sentence) ||
                    // Under its place stands as often who somebody is as what the visit is.
                    (values.where &&
                      !named &&
                      ![TO_KEEP, GOES_TO].some((words) => words.test(sentence)) &&
                      // … and a town under what it is for is no name.
                      !(
                        isOneWord(sentence) &&
                        !(visit.mayBe && IS_FOR.test(visit.mayBe) && !saysWhat(sentence))
                      ))
                    ? null
                    : { name: words, ...(!values.who && named && { who: named }) }
                  : !values.where && PLACE.test(sentence) && words && !(one && named && !again)
                    ? { where: words }
                    : null;
          if (add) {
            visit.maybeTown = !!add.name && !!values.where && isOneWord(sentence) && !saysWhat(sentence);
            // An hour in a place's own line may be when it closes, and two under a place when it is open.
            const asks =
              !!one &&
              (!!clock?.doubt ||
                arrives ||
                (!!add.where && !alone) ||
                (moments.length > 1 && !!values.where));
            visit.row = {
              ...visit.row,
              reading: {
                values: { ...values, ...(one && { when: `${values.when}T${one}` }), ...add },
                unsure: asks ? ["when"] : visit.row.reading.unsure,
              },
              source: `${visit.row.source}\n${sentence}`,
              ...(asks && !visit.row.doubt && { doubt: "unsure", byField: true }),
            };
            continue;
          }
          // Not plainly a visit's words, but nothing else may say what it is: kept until the rows are whole.
          const asLine = sentence.replace(/\.$/, "");
          const isBare = !!values.where && !named && !moments.length;
          // A line of its address says nothing of the visit, and the next one may.
          if (
            isBare &&
            ((!values.name && ADDRESS_LINE.test(asLine)) ||
              (visit.maybeTown &&
                !saysWhat(asLine) &&
                (ADDRESS_LINE.test(asLine) || PART_OF_PLACE.test(asLine))))
          ) {
            visit.row = { ...visit.row, source: `${visit.row.source}\n${sentence}` };
            continue;
          }
          // One word that may be a town gives its place to the line under it that says what the visit is.
          if (isBare && visit.maybeTown && mayName(asLine) && saysWhat(asLine)) {
            visit.maybeTown = false;
            const { byField: _, ...bare } = visit.row;
            visit.row = {
              ...bare,
              reading: { ...visit.row.reading, values: { ...values, name: asLine } },
              source: `${visit.row.source}\n${sentence}`,
              doubt: "unsure",
            };
            continue;
          }
          if (
            !values.name &&
            isBare &&
            (!visit.mayBe || PART_OF_PLACE.test(visit.mayBe)) &&
            mayName(asLine)
          ) {
            if (!visit.mayBe || !PART_OF_PLACE.test(asLine)) visit.mayBe = asLine;
            visit.row = { ...visit.row, source: `${visit.row.source}\n${sentence}` };
            continue;
          }
          // Other words with an hour, and nobody else's name: it may be this visit's.
          if (one && (!named || again) && !visit.row.doubt)
            visit.row = {
              ...visit.row,
              reading: { values, unsure: ["when"] },
              source: `${visit.row.source}\n${sentence}`,
              doubt: "unsure",
              byField: true,
            };
        }
        const placed = byLabel(sentence);
        if (placed?.where && !placed.rest && !placed.who && !placed.what) {
          [last, spot] = [null, { where: placed.where, line: sentence }];
          continue;
        }
        over = RETURN_IF.test(sentence) || MEDICINE.test(sentence) || tellsPast(sentence) ? null : sentence;
        overDay = moment?.day;
        if (over) [last, overBox] = [null, box];
        // A line of its own under an unticked name may be its address, or something else's name.
        if (over && box === null && empty) empty = "maybe";
      }
    }
  }
  // The visit to come may stand under a label of its own: "Next appointment: 3/9/2031 Cast check".
  const visits = items.filter(({ kind }) => kind === "visit");
  for (const [i, item] of visits.entries()) {
    const then = visits[i + 1]?.row.reading.values.when?.slice(0, 10);
    if (then && item.told && WAS_SEEN.test(item.told) && tellsEarlier(item.told, then, foreign))
      past.add(item);
  }
  // Behind an empty box it is none where the paper ticks others; where it ticks none the boxes may be its bullets.
  const named = items
    .filter((item) => !past.has(item))
    .map(({ row, ...item }) => {
      const { values } = row.reading;
      // With nothing else to say what it is, it is whom it is with.
      if (values.name || !values.who) return { ...item, row };
      return {
        ...item,
        row: { ...row, reading: { ...row.reading, values: { ...values, name: values.who } } },
      };
    });
  return named.flatMap(({ row: { byField, ...row }, empty, mayBe }): NextRow[] => {
    const whole = { ...row, ...(mayBe && { mayBe }) };
    if (!empty) return [{ ...whole, ...(byField && { byField }) }];
    return empty === true && parts.some(({ ticks }) => ticks) ? [] : [{ ...whole, doubt: "unsure" as const }];
  });
}

/** What a labelled line under a visit gives it, or null where the visit has it already: the line is another's. */
function addedBy(
  { where, who, what, rest }: NonNullable<ReturnType<typeof byLabel>>,
  values: ScanRow<PaperFindField>["reading"]["values"],
  named: string | undefined,
): { name?: string; who?: string; where?: string } | null {
  const person = values.who ? undefined : (named ?? (who && providerCell(who)));
  // Whom it is with names it only till the paper says what for.
  const name = (!values.name || values.name === values.who ? rest || what : undefined) ?? undefined;
  const add = {
    ...(name ? { name } : !values.name && (person ?? who) && { name: person ?? who }),
    ...(person && { who: person }),
    ...(where && !values.where && { where }),
  };
  return Object.keys(add).length ? add : null;
}

/** A part's sentences, its wrapped lines put together again. */
function proseOf(part: PaperPart): string[] {
  const rows: { text: string; line: string }[] = [];
  for (const { text, cells } of pageRows(part.text)) {
    if (FOOT.test(text) || isStamp(text)) continue;
    const over = rows.at(-1);
    const own = text.trim();
    // Cells with no places stand two blanks apart.
    const line = cells.length === 1 && !/\S {2,}\S/.test(own) ? own : "";
    if (over && line && (goesOnIn(over.line, own) || (/^\p{Ll}/u.test(own) && !/[.!?:;]$/.test(over.text)))) {
      over.text += ` ${own}`;
      over.line = line;
    } else rows.push({ text: own.replace(BULLET, ""), line });
  }
  return rows.flatMap(({ text }) => proseSentences(text));
}

/** How far down a letter its own day may stand. */
const TOP_LINES = 12;
/** A line with somebody's birth, or what is to come: its day is never the paper's. */
const NOT_TODAY =
  /\b(?:born|dob|birth\w*|nacid[oa]|nacimiento|surgery|operation|procedure|appointment|next|cirug[ií]a|cita|pr[oó]xim[oa])\b/iu;
/** The day a sheet was handed over or sent, whatever it is about. */
const HANDED = /\b(?:given|explained|sent|mailed|entregad[oa]|enviad[oa])\b[^:]{0,20}:\s*(.+)$/iu;
/** The paper's own day where no label says it: that of the first line near the top that prints one with its year. */
function topDay(parts: readonly PaperPart[], foreign: PaperDates): string | undefined {
  const lines = parts.flatMap(({ heading, text }) => [heading, ...text.lines.map((line) => line.text)]);
  for (const line of lines.slice(0, TOP_LINES)) {
    const [handed] = momentsAndRest(HANDED.exec(line)?.[1] ?? "", { foreign }).days;
    if (handed) return handed;
    // "Came in: … Going home: …": the later is the paper's.
    const days = NOT_TODAY.test(line) ? [] : momentsAndRest(line, { foreign }).days.filter((day) => !!day);
    if (days.length) return days.sort().at(-1);
  }
  return undefined;
}

/** The label of the paper's own day, not a visit to come. */
const IS_LABEL =
  /^(?:(?:date|day) of (?:visit|service)|(?:visit|service|encounter|exam|test) date|(?:visit|exam|test)|fecha de (?:la )?(?:visita|consulta))$/;
/** Words of a sentence said to or of a person, as no row of a table is. */
const TELLS = /\b(?:you|your|we|us|our|he|she|they|usted|le|su|nosotros)\b/iu;
/** A medicine's amount: a day or a span beside one is a dose's. */
const DOSE = new RegExp(`\\d\\s?(?:${STRENGTH_UNITS})(?!\\p{L})`, "iu");
/** A name of more than this is a sentence: the piece of it that says what is to come names the visit. */
const LONG_NAME = 90;
const shortName = (name: string) =>
  name.length <= LONG_NAME
    ? name
    : (name.split(/[,;]\s+|\s+(?:and|y)\s+/iu).find((one) => TO_KEEP.test(one)) ?? name);

/**
 * What comes next, told in a sentence under any other heading or none: a day after the paper's own beside words of a
 * visit or a test, or one of those to come "in about 3 months". Never sure: each waits for a look.
 */
function toldRows(
  parts: readonly PaperPart[],
  end: string | undefined,
  foreign: PaperDates,
): ScanRow<PaperFindField>[] {
  // Nothing says what is still to come where nothing says what day it is.
  if (!end) return [];
  const how = readAhead(end, foreign);
  return parts
    .filter(({ kind, heading }) => kind !== "given" && kind !== "followUp" && !isAbout(heading))
    .flatMap((part) => {
      const sentences = proseOf(part);
      return sentences.flatMap((sentence, i): ScanRow<PaperFindField>[] => {
        if (isNoVisitThen(sentence) || [...NO_VISIT, WAS].some((words) => words.test(sentence))) return [];
        if (isLastDayOnly(sentence, how)) return [];
        if (DOSE.test(sentence) || /^begin\b/iu.test(sentence)) return [];
        const { moments, rest } = momentsAndRest(sentence, how);
        const moment = moments.find(({ day }) => day && day > end);
        if (!moment) {
          // One of several things in a long sentence is told by its own words.
          const said = [sentence, ...sentence.split(/;\s+|,\s+(?:and|but|y)\s+/iu)].find(
            (one) =>
              one.length <= LONGEST && (TO_KEEP.test(one) || GOES_TO.test(withoutWho(one))) && comesIn(one),
          );
          if (!said) {
            const soon = TO_COME.exec(sentence)?.[0];
            const name = soon && nameOver(parts, part, sentences.slice(0, i).reverse());
            if (!name) return [];
            const who = personIn(name);
            return [
              {
                reading: { values: { part: "visit", name, soon, ...(who && { who }) }, unsure: [] },
                source: sentence,
                doubt: "unsure",
              },
            ];
          }
          if (!isVisit(said)) return [];
          const row = undatedRow([said.replace(/^to\s+/iu, "")]);
          return [{ ...row, source: sentence }];
        }
        // "I would like to see you on …" names nobody, and the sentence before it speaks of another thing.
        const sees = SEES.test(sentence);
        const over = sentences[i - 1];
        const isOvers = (days: readonly (string | undefined)[]) =>
          days.every((day) => !day || day === moment.day);
        const before =
          !sees &&
          over &&
          (POINTS_BACK.test(sentence) || (!asName(rest) && isOvers(momentsAndRest(over, how).days)))
            ? over
            : undefined;
        const source = before ? `${before}\n${sentence}` : sentence;
        // A day to come with its hour, told to somebody, is theirs to keep, whatever it is called.
        const isKept = TELLS.test(sentence) || /\bcl[ií]nica?\b/iu.test(sentence) || !!personIn(sentence);
        if (!TO_KEEP.test(source) && !(moment.time && isKept)) return [];
        // With no year a day may as well be one gone by: its weekday or an hour beside it says it is kept.
        if (!moment.time && !tellsYear(sentence, moment.day!, foreign)) return [];
        const said = before ?? rest;
        const labels = byLabel(said);
        const next = sentences[i + 1];
        const [arrival] = !moment.time && next && ARRIVES.test(next) ? paperMoments(next) : [];
        const time = moment.time ?? (arrival?.day ? undefined : arrival?.time);
        const name = sees
          ? undefined
          : fullName(
              shortName(asName(labels ? labels.rest || labels.what || "" : said)),
              sentence,
              time,
              () => nameOver(parts, part, sentences.slice(0, i).reverse()),
            );
        if (name && IS_LABEL.test(foldHead(name))) return [];
        const who = personIn(sentence) ?? (before && personIn(before));
        return [
          {
            reading: {
              values: {
                part: "visit",
                ...((name || who) && { name: name || who }),
                when: momentText({ ...moment, time }),
                ...(who && { who }),
                ...(labels?.where && { where: labels.where }),
              },
              unsure: [],
            },
            source: time === moment.time ? source : `${source}\n${next}`,
            doubt: "unsure",
          },
        ];
      });
    });
}

const isLoose = ({ loose }: PaperPart) => !!loose;
/** Words that don't tell one visit from another. */
const ANY_VISIT =
  /^(?:appointments?|appt|visits?|follow|next|tests?|exams?|checks?|checkup|booked|scheduled|with|for|and|the|your|you|our|see|citas?|consultas?|pruebas?|examen|control|con|para|una?|del?|los|las|proxim[oa])$/;
/** … nor its place, after an "at" or a comma. */
const AT_PLACE = /\s(?:at|en)\s.*$|,[^,]*/giu;
const wordsThatTell = (text: string) =>
  foldHead(text)
    .split(" ")
    .filter((word) => /^\p{L}{3,}$/u.test(word) && !ANY_VISIT.test(word));
/** A visit's own words; one named by its place alone is told by that (`byPlace`). */
const tellingWords = ({ name = "", who = "" }: { name?: string; who?: string }) => {
  const own = wordsThatTell(`${name.replace(AT_PLACE, (words) => (PLACE.test(words) ? " " : words))} ${who}`);
  return own.length ? { words: own } : { words: wordsThatTell(name), byPlace: true };
};
/**
 * Whether two rows are one thing said twice. Visits: on one day, at no two hours, and what tells one is all in the
 * other. Two visits of one day are two, for one dropped here is never seen.
 */
function isSaidTwice(
  { reading: { values: one } }: ScanRow<PaperFindField>,
  { reading: { values: other } }: ScanRow<PaperFindField>,
): boolean {
  if (one.part !== other.part) return false;
  if (one.part !== "visit") return foldHead(one.name ?? "") === foldHead(other.name ?? "");
  if (!one.when || !other.when)
    return (
      !one.when &&
      !other.when &&
      [one.name, one.soon].map((words) => foldHead(words ?? "")).join() ===
        [other.name, other.soon].map((words) => foldHead(words ?? "")).join()
    );
  const [[day, hour], [otherDay, otherHour]] = [one.when.split("T"), other.when.split("T")];
  if (day !== otherDay || (hour && otherHour && hour !== otherHour)) return false;
  const isIn = (some: typeof one, all: typeof one) => {
    const { words, byPlace } = tellingWords(some);
    // A place is told by wherever the other says it: in its name too, or as its place.
    const others = byPlace
      ? wordsThatTell(`${all.name ?? ""} ${all.where ?? ""} ${all.who ?? ""}`)
      : tellingWords(all).words;
    return words.every((word) => others.includes(word));
  };
  return isIn(one, other) || isIn(other, one);
}
/**
 * Whether a visit's row with no name is the visit the other one names: both of one day, at no two hours, and with
 * nobody and no place that differ. A paper prints a visit's hour and place at its top, and what it was for over its text.
 */
function isNamedBy(
  { reading: { values: one } }: ScanRow<PaperFindField>,
  { reading: { values: other } }: ScanRow<PaperFindField>,
): boolean {
  if (one.part !== "visit" || other.part !== "visit" || one.name || !other.name) return false;
  const [[on, hour], [otherOn, otherHour]] = [(one.when ?? "").split("T"), (other.when ?? "").split("T")];
  return (
    !!on &&
    otherOn === on &&
    !(hour && otherHour && hour !== otherHour) &&
    (["who", "where"] as const).every((key) => !one[key] || !other[key] || one[key] === other[key])
  );
}
/** The rows with each such visit in one: its nameless row takes the name of the row that says what it was for. */
function namedByOther(rows: readonly NextRow[]): NextRow[] {
  const gone = new Set<ScanRow<PaperFindField>>();
  const whole = rows.map((row) => {
    const named = rows.filter((other) => isNamedBy(row, other));
    const [other] = named;
    // Of two names nobody knows whose the hour is.
    if (!other || named.length > 1 || gone.has(other)) return row;
    gone.add(other);
    // Whichever says the hour: a day alone never takes the other's away.
    const hour = [row, other].find((one) => one.reading.values.when?.includes("T"));
    const when = hour?.reading.values.when;
    const values = { ...other.reading.values, ...row.reading.values, ...(when && { when }) };
    const source = `${row.source}\n${other.source}`;
    if (hour !== other) return { ...row, reading: { ...row.reading, values }, source };
    // An hour the other row doubts stays doubted here: by its field alone only where neither doubts more.
    const { byField: _, ...bare } = row;
    const doubts = [row, other].filter((one) => one.doubt);
    return {
      ...bare,
      reading: { values, unsure: [...new Set([...row.reading.unsure, ...other.reading.unsure])] },
      source,
      ...(doubts[0] && { doubt: doubts[0].doubt }),
      ...(doubts.length > 0 && doubts.every((one) => one.byField) && { byField: true as const }),
    };
  });
  return whole.filter((_, at) => !gone.has(rows[at]!));
}
/** A visit that nothing else names, or only whom it is with, by the line under its place, which waits for a look. */
const namedByLine = ({ mayBe, ...row }: NextRow): ScanRow<PaperFindField> => {
  const { values } = row.reading;
  if (!mayBe || (values.name && values.name !== values.who)) return row;
  const { byField: _, ...bare } = row;
  return { ...bare, reading: { ...row.reading, values: { ...values, name: mayBe } }, doubt: "unsure" };
};
/**
 * The stay a paper is about, the visits it prints a day for and what it says to book, in the paper's order. Then what
 * it says of them where nobody knows its heading to speak of them: for a look, and none the paper says elsewhere too.
 */
export function paperEvents(
  parts: readonly PaperPart[],
  { stay, foreign }: { stay: PaperStay; foreign: PaperDates },
): ScanRow<PaperFindField>[] {
  const end = stay.to ?? stay.from;
  const day = end ?? topDay(parts, foreign);
  const found = nextRows(
    parts.filter((part) => !isLoose(part)),
    end,
    foreign,
    day,
  );
  const more = [
    ...plannedVisits(parts),
    ...nextRows(parts.filter(isLoose), day, foreign)
      .filter(({ source }) => !isNoVisitThen(source))
      .map(({ byField: _, ...row }) => ({ ...row, doubt: "unsure" as const })),
    ...toldRows(parts, day, foreign),
  ];
  // A line of a follow-up part that says it is called off, paid till or only lasts till that day is no visit either.
  const how = readAhead(day, foreign);
  const all: NextRow[] = found.filter(({ source }) => !isNoVisitThen(source) && !isLastDayOnly(source, how));
  for (const row of more) if (!all.some((one) => isSaidTwice(one, row))) all.push(row);
  return [...stayRow(parts, foreign), ...namedByOther(all).map(namedByLine)];
}
