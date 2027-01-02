import type { Reading } from "./target";
import type { PaperFindField } from "./paperEvents";

import { SPAN_UNITS } from "./paperMoment";

// A visit a paper says is to come with no day for it ("See Cardiology in 1 to 2 weeks"): what it is, and the paper's
// own words for when. No day is made up.

const NUMBER =
  "(?:\\d{1,3}|(?:a )?couple(?: of)?|an?|one|two|three|four|five|six|seven|eight|nine|ten|twelve|una?|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|doce|few|unas?|unos)";
/** A length of time that says by when: "in 1 to 2 weeks", "within 48 hours", "una semana antes". */
export const SPAN = new RegExp(
  `(?<!\\p{L})${NUMBER}(?:\\s*(?:-|–|to|or|a|o)\\s*${NUMBER})?(?:\\s+|(?<=\\d))${SPAN_UNITS}(?!\\p{L})`,
  "iu",
);
export const MONTH_NAMES =
  "january|february|march|april|may|june|july|august|september|october|november|december|enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre";

/** The words that say when, with what they count from and the last day they give. */
const SOON = new RegExp(
  [
    String.raw`(?:(?<!\p{L})(?:in|within|for|every|en|dentro de|por|cada)\s+)?(?:(?:the next|los pr[oó]ximos|las pr[oó]ximas)\s+)?(?:(?:about|around|unos|unas|aproximadamente)\s+)?${SPAN.source}(?:\s+(?:after|before|from|of|antes|despu[eé]s)(?!\p{L})(?:\bDra?\.|[^,.;])*)?`,
    String.raw`(?<!\p{L})(?:in|en)\s+(?:${MONTH_NAMES})(?!\p{L})`,
    String.raw`(?<!\p{L})(?:next (?:week|month|year)|la pr[oó]xima semana|el pr[oó]ximo mes)(?!\p{L})`,
  ].join("|"),
  "iu",
);
/** How often, and not when: "2 times a week". */
const HOW_OFTEN = /(?:times|veces|once|twice|vez)\s*$/iu;
export const soonIn = (text: string) =>
  [...text.matchAll(new RegExp(SOON, "giu"))].find(({ index }) => !HOW_OFTEN.test(text.slice(0, index)));
/** That nothing is settled: "not booked yet", "it has no date yet". */
export const NOT_YET =
  /(?<!\p{L})(?:(?:it |which )?(?:has|have) no (?:date|day|time) yet|(?:is |are )?not (?:yet )?(?:booked|scheduled|made|set)(?: yet)?|(?:is |are |still )?to be (?:booked|scheduled|arranged)|call to schedule)(?!\p{L})/iu;
const LAST_DAY =
  /,?\s*(?<!\p{L})(?:no later than|by|before|antes del?|hasta el)\s+(?:\p{L}+\.?\s+)?\d[\d/.-]*(?:,\s*\d{4})?/iu;
/** Somebody else's call to come, whoever it is to. */
const WILL_CALL = String.raw`(?<!\p{L})will (?:call|contact|phone|ring)(?!\p{L})`;
export const SOMEBODY_CALLS = new RegExp(WILL_CALL, "iu");
/** … to them: "they will call you to set a time". */
const THEY_CALL = new RegExp(
  String.raw`(?:(?<!\p{L})(?:they|we|someone|somebody|the (?:clinic|office|hospital))\s+)?${WILL_CALL} you(?!\p{L})[^.;]*|(?<!\p{L})le llamar[aá]n(?!\p{L})[^.;]*`,
  "iu",
);
/** A phone number, with the word and the mark that lead to it. */
export const PHONE =
  /[,\s]*(?:\b(?:phone|tel(?:[eé]fono)?|ph|call|at|al)\b\s*[.:]?\s*)?(?:\(\d{3}\)\s?|\b\d{3}[\s.-])?\b\d{3}[.-]\d{4}\b/giu;

/** Their own call to book: what stands before it is the visit, or what they book by it. */
const TO_CALL = /[\s,;:.–-]*(?<!\p{L})(?:please\s+)?(?:call|phone|llame)(?!\p{L}).*$/isu;
const BOOKS =
  /(?<!\p{L})(?:to|and|para)\s+(?:schedule|book|make|set up|arrange|pedir|hacer|programar)\s+(.+)$/iu;
/** A call to book that says what for, and not "your appointment", "a time": a visit of its own. */
const BOOKS_OWN =
  /(?<!\p{L})(?:to|and|para)\s+(?:schedule|book|make|set up|arrange|pedir|hacer|programar)\s+(?:an?|your|una?|su)\s+(?!(?:appointments?|appts?|visits?|times?|dates?|day|tests?|exams?|next|first|follow[- ]?up|citas?|horas?|fecha|consultas?|pr[oó]xima|primera)(?!\p{L}))\p{L}/iu;
export const booksItsOwn = (sentence: string) => BOOKS_OWN.test(sentence);
/**
 * Who is to do it, by a chart's word for them: "Patient to …", "Pt should …", "She is to …". What they are, have or
 * report is no order.
 */
const WHO_DOES =
  /^(?:(?:(?:the|this|your)\s+)?(?:patient|pt\.?|resident|paciente)|el paciente|la paciente|he|she)(?:['’]s)?[\s:,–-]+(?:(?:(?:is|was|has been|has)\s+)?(?:(?:advised|instructed|asked|told|encouraged|scheduled|due|referred|reminded)\s+)?(?:to|for)|(?:also\s+)?(?:should|will|must|shall|may|can|needs?|requires?)(?:\s+also)?(?:\s+to)?|(?:has|is scheduled|is booked)(?=\s+(?:an?\s+|with\s+|his\s+|her\s+)?(?:\p{L}+\s+)?(?:appointment|appt|visit|follow|with))|debe(?:r[aá])?|tiene que|necesita|(?:(?:is|was|has been)\s+)?(?:(?:advised|instructed|asked|told)(?=\s+(?:follow|see|return|re-?check)(?!\p{L}))|discharged(?:\s+(?:to\s+)?home)?\s+with(?=\s+(?:an?\s+)?(?:\p{L}+\s+)?follow[- ]?up))|(?=(?:follow|see|return|f\/u|next|re-?check)\P{L}))(?:(?!\p{L})|(?<=\P{L}))\s*/iu;
/** An order without who is to do it: "Patient to follow up with …" is "follow up with …". */
export const withoutWho = (sentence: string) => sentence.replace(WHO_DOES, "");
/** Words before what the visit is: who is to do what, in order. */
const LEADS: readonly RegExp[] = [
  /^(?:comments?|notes?)\s*:\s*/iu,
  /^please\s+/iu,
  // Whoever it is said of: "Mom needs to see …", "Patient and family to follow up with …".
  /^(?:[\p{L}.'’]+\s+){0,5}?(?:to|should|will|must|debe)\s+(?:follow[- ]?up (?:with|in)|(?:be )?seen? (?:by|in)|see|ver al?)\s+(?!(?:you|him|them|us|me|(?:the )?(?:patient|pt)|her(?= (?:again|back|in)))(?!\p{L}))(?:(?:his|her|their|your)(?!\p{L}))?\s*/iu,
  WHO_DOES,
  /^(?:needs?|requires?|recommend(?:ed)?|f\/u(?: with)?)\s+/iu,
  /^(?:be\s+(?:seen|called|contacted)(?!\p{L})(?:\s+(?:by|in|at|with)(?!\p{L}))?|contact(?!\s+(?:lens|dermatitis))(?!\p{L}))\s*/iu,
  // Begun or gone on with: what it is stands behind it ("Start physical therapy").
  /^(?:start|begin|continue|resume|restart)(?:\s+with)?\s+/iu,
  /^(?:with|con)\s+/iu,
  /^(?:plan|remember|be sure)\s+to\s+/iu,
  /^allow(?!\p{L})\s*/iu,
  /^(?:you|he|she|we|they)\s+(?:(?:will )?also need|will need|will|should|must|needs? to|would like to|have to|has to|(?:is|are) to)\s+/iu,
  /^(?:return|come back|regrese|vuelva)(?!\p{L})(?:\s+to (?:the )?(?:clinic|office)(?!\p{L}))?(?:\s+(?:to see|for|to|a ver|para)(?!\p{L}))?\s*/iu,
  /^(?:re-?check|follow[- ]?up|seguimiento)\s+(?:for|with|in|at|con|en)\s+/iu,
  /^(?:see|schedule|book|make|get|have|arrange|set(?: up)?|repeat|vea al?|pida|haga|programe|repita)\s+/iu,
  /^(?:an?|the|your own|your|the usual|una?|el|la|su)\s+/iu,
  /^(?:referral|referido|referencia) (?:to|for|al?)\s+/iu,
  /^(?:appointment|visit|cita|consulta)\s+(?:with|for|to see|con|para)\s+/iu,
  /^(?:an?|the|your own|your|una?|el|la|su)\s+/iu,
];
/** What the visit is for, after who or what it is, and what was done about it. */
const FOR_WHAT =
  /(?<=.{3})\s+(?:to (?:re-?check|check|review|discuss|go over|talk|follow|start|see)|para (?:revisar|controlar|ver|hablar)|(?:was|has been|is) (?:placed|made|sent|ordered)|will see (?:you|him|her|them|(?:the )?(?:patient|pt)))(?!\p{L}).*$/iu;
const ENDS = /\s+(?:again|comes?|otra vez|de nuevo)$/iu;
/** Nothing by itself. */
const NO_NAME =
  /^(?:(?:our|the|your|their|la|su)?\s*(?:office|clinic|oficina|cl[ií]nica)|him|her|them|you|us|it|me|appointment|visit|cita|consulta|lo|la|le)$/iu;

const tidy = (text: string) =>
  text
    .replace(/\s+/g, " ")
    .replace(/\s+([,.;:)])/g, "$1")
    .replace(/:\s*,/g, ",")
    .replace(/^[\s,.;:–-]+|[\s,.;:–-]+$/g, "");

/** A visit's name without what stands in brackets of booking it: "(you call)", "(to be ordered by". */
export const plainName = (text: string) => {
  const name = tidy(
    text
      .replace(PHONE, "")
      .replace(/\s*\((?:you|to be|not|they|call)(?!\p{L})[^)]*\)?/giu, " ")
      .replace(/\(\s*\)/gu, " ")
      .replace(/\([^)]*$/u, ""),
  );
  return (name.charAt(0).toUpperCase() + name.slice(1)).slice(0, 200);
};

/**
 * A visit's values from the sentences that say it is to come. `soon`: when, as printed; left out where they don't say.
 * `name`: left out where they name neither who nor what.
 */
export function undatedVisit(
  sentences: readonly string[],
  who: string | undefined,
): Reading<PaperFindField>["values"] {
  const [main = ""] = sentences;
  const said = sentences.join(" ");
  const [call, span] = [THEY_CALL.exec(said), soonIn(said)];
  const within = call && span && span.index > call.index && span.index < call.index + call[0].length;
  const day = LAST_DAY.exec(said)?.[0] ?? "";
  const soon = tidy(
    (span && !within ? `${span[0]}${day}` : (call?.[0] ?? (day || NOT_YET.exec(said)?.[0] || ""))).replace(
      PHONE,
      "",
    ),
  );

  let name = main.replace(THEY_CALL, "").replace(LAST_DAY, "").replace(NOT_YET, "");
  const own = soonIn(name);
  if (own) name = `${name.slice(0, own.index)} ${name.slice(own.index + own[0].length)}`;
  const before = name.replace(TO_CALL, "");
  const books = BOOKS.exec(name)?.[1];
  if (/\p{L}{2}/u.test(before)) name = before;
  else {
    const what = tidy(books?.replace(/^(?:an?|your|una?|su)\s+/iu, "") ?? "");
    const whom = name
      .replace(/^\W*(?:please\s+)?(?:call|phone|llame(?: al?)?)\s*/iu, "")
      .replace(/\s+(?:to|and|para|for|on|at)(?!\p{L}).*$/iu, "");
    name = what && !/^(?:appointments?|visits?|citas?|follow[- ]?up)$/iu.test(what) ? what : whom;
  }
  name = tidy(name.replace(PHONE, ""));
  for (const lead of LEADS) name = tidy(name).replace(lead, "");
  name = tidy(tidy(name.replace(FOR_WHAT, "")).replace(ENDS, ""));
  const named = (name.length > 2 || /^\p{Lu}{2}$/u.test(name)) && !NO_NAME.test(name) ? name : who;
  return {
    part: "visit",
    ...(named && { name: plainName(named) }),
    ...(soon && { soon }),
    ...(who && { who }),
  };
}
