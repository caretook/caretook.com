import type { MedicationForm } from "../../db/schema/medications/medication";
import type { ScanLine } from "./scanText";

import { FORM_WORDS, STRENGTH_UNITS, UNIT_TEXT, wordsIn } from "../medications/medicationWords";
import { foldSearchText } from "../search/search";
import { DIRECTIONS_WORDS } from "./directionsWords";
import { isRelease } from "./drugMatch";
import { lettersApart } from "./gatherLines";
import { isInText } from "./provenance";
import { scanTokens } from "./scanText";

// A pharmacy label's lines sorted into fields by plain rules, English and
// Spanish. A field that can't be told is left out, and one said two ways is
// unsure: nothing here corrects or guesses.

/** One field's answer: a value, nothing, or `unsure` when the label gives more than one. */
type Answer = { value?: string; unsure?: true };

/** The one value among those found; two different ones can't be told apart. */
const only = (found: readonly (string | undefined)[]): Answer => {
  const byWords = new Map(found.flatMap((v) => (v ? [[scanTokens(v).join(" "), v]] : [])));
  return byWords.size > 1 ? { unsure: true } : { value: [...byWords.values()][0] };
};

// ---------------------------------------------------------------------------
// The words that name a field
// ---------------------------------------------------------------------------

const VERB =
  /^\W*(?:(?:directions?|sig|instructions?|instrucciones|indicaciones)\s*[:.-]\s*)?(?:take|use|apply|inhale|inject|give|place|instill|chew|dissolve|insert|spray|swish|drink|put|tome|tomar|use|usar|aplique|aplicar|inhalar|inyecte|ponga|coloque|mastique|disuelva)\b/i;
/** "USE BY 12/2027", "TAKE 1 HOUR BEFORE MEALS": a verb, but no dose. */
const NOT_A_DOSE = /^\W*\w+\s+(?:by|before|until|antes)\b\W*\d/i;
/** How much or how often: what a sticker's "TAKE WITH FOOD" lacks. */
const SAYS_DOSE =
  /\b(?:\d+(?:\.\d+)?|one|two|three|half|un|una|dos|tres|media)\b(?!\s*(?:hours?|hrs?|min|minutes?|horas?|minutos?)\b)|\b(?:daily|twice|nightly|bedtime|every|day|as needed|diari\w*|cada|al dia)\b/i;

const OTHER_NAME =
  /\b(?:generic|gen|substitute[ds]?|subst|sub|gener[ií]co|sustituye)\.?\s+(?:for|de|a)\b.*|\bcompare(?:d)?\s+to\b.*|\b(?:brand|marca)(?:\s+name)?\s*:.*/i;
const OTHER_NAME_ENDS =
  /\b(?:generic|gen|substitute[ds]?|subst|sub|gener[ií]co|sustituye)\.?\s+(?:for|de|a)\W*$/i;

/** The lines without the brand after "generic for", on its own line or the next: it isn't this medicine. */
const withoutOtherNames = (lines: readonly string[]) =>
  lines.map((line, i) =>
    OTHER_NAME_ENDS.test(lines[i - 1] ?? "") ? "" : line.replace(OTHER_NAME, "").trim(),
  );

const QUANTITY =
  /\b(?:qty|quantity|qnty|disp|cantidad|cant)\b(?:\s+(?:dispensed|filled))?[\s.:#]*(\d+(?:\.\d+)?)?(?![\d/])/i;
const RX_LABEL = "(?:\\brx|\\bprescription|\\breceta)\\s*(?:number|num|no|nro|n[uú]mero)?[\\s.:#°º]*";
const RX = new RegExp(`${RX_LABEL}([a-z]?\\d[\\d-]{3,}\\d)?(?![\\d/])`, "i");
const PHONE = /(?<!\d)(?:\(?\d{3}\)?[\s.-]*)?\d{3}[-.\s]\d{4}(?!\d)/;
const PHONE_ONLY = /^(?:\d{3}-)?\d{3}-\d{4}$/;
const REFILL_WORD = "(?:refills?|repeticiones|resurtidos?|rellenos)";
const REFILLS_AFTER = new RegExp(
  `\\b${REFILL_WORD}\\b(?:(?!\\b(?:by|before|until|after|expires?|of|antes|hasta)\\b)[^\\d])*?(\\d{1,2}|none|zero|no\\b(?=\\W*$)|ninguna|ninguno)(?!\\s*of\\b)(?![\\d/-])`,
  "i",
);
const REFILLS_BEFORE = new RegExp(
  `(?<![\\d/-])\\b(\\d{1,2}|no|zero|sin)\\s+(?:more\\s+)?${REFILL_WORD}\\b`,
  "i",
);
const REFILLS_ALONE = new RegExp(`\\b${REFILL_WORD}\\b\\W*$()`, "i");

const MONTHS = "jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec";
const DATE = new RegExp(
  `(?<![\\d/-])\\d{1,2}[/-]\\d{1,2}[/-](?:\\d{4}|\\d{2})(?![\\d/-])|\\b(?:${MONTHS})[a-z]*\\.?\\s+\\d{1,2},?\\s+\\d{4}\\b`,
  "gi",
);
const HAS_DATE = new RegExp(DATE.source, "i");
const FILLED = /\b(?:fill(?:ed)?|dispensed|date|fecha|surtid[oa]|despachad[oa])\b/i;
const NOT_FILLED =
  /\b(?:discard|exp|expires?|expiration|use|before|until|after|by|written|orig|original|birth|dob|refills?|desech\w*|vence\w*|caduc\w*|nacimiento|antes|hasta|escrita)\b/i;

const PRESCRIBER_WORDS = ["prescriber", "prescribed", "physician", "provider", "doctor", "prescriptor"];
const PHARMACY_WORDS = ["pharmacy", "pharmacist", "drugs", "drugstore", "apothecary", "farmacia"];
const PRESCRIBER =
  /^\W*(?:(?:prescriber|prescribed\s+by|physician|provider|doctor|prescriptor|recetado\s+por|m[eé]dico)\s*[:.-]?\s*|(?=dra?\b))(.*)$/i;
const CREDENTIAL = /,?\s*\b(?:M\.?D|D\.?O|N\.?P)\b\.?\s*$/i;
const PHARMACY = /\b(?:pharmacy|drugs|drugstore|apothecary|farmacia)\b/i;
/** Words of a sentence, so the line isn't a name: "CALL YOUR PHARMACY FOR REFILLS". */
const SENTENCE = /\b(?:your|call|ask|this|the|contact|if|su|llame|pregunte)\b/i;

/** What else a label says: directions stop at it. */
const OTHER_LINE =
  /\b(?:qty|quantity|refills?|rx|prescription|filled|fill date|date|discard|exp|expires|mfg|mfr|manufacturer|lot|ndc|drs?|dra|md|np|caution|warning|may cause|do not|patient|generic for|substituted for|cantidad|receta|repeticiones|resurtidos?|fecha|m[eé]dico|paciente|precauci[oó]n|puede causar|no tome)\b/i;

const words = (text: string) => foldSearchText(text).match(/[\p{L}\p{N}]+/gu) ?? [];

/** A word that names who prescribed or filled it, or is a misreading of one. */
const namesPeople = (word: string) =>
  [...PRESCRIBER_WORDS, ...PHARMACY_WORDS].some((known) => {
    // Only a longer word is told by most of its letters: "drugs" is a slip from "drops".
    const slips = known.length >= 9 ? 3 : known.length >= 7 ? 2 : 0;
    return word === known || (slips > 0 && lettersApart(word, known, slips) <= slips);
  });

// ---------------------------------------------------------------------------
// Strength and form
// ---------------------------------------------------------------------------

const AMOUNT = `(?:\\d{1,3}(?:,\\d{3})+|\\d+)(?:\\.\\d+)?`;
const UNIT = `(?:${STRENGTH_UNITS})(?![\\p{L}\\p{N}])`;
const AMOUNT_UNIT = `${AMOUNT}\\s*(?:${UNIT})?`;
/** "10 mg", "5-325 MG", "250 MG/5 ML": whole, for a part of one is another strength. */
const STRENGTH = new RegExp(
  `(?<![\\p{L}\\p{N}.,/-])${AMOUNT_UNIT}(?:\\s*[-/]\\s*(?:${AMOUNT_UNIT}|ml|l)(?![\\p{L}\\p{N}]))*(?![\\p{L}\\p{N}])`,
  "giu",
);
const HAS_UNIT = new RegExp(`(?:${UNIT})`, "iu");
/** More strength than was understood: "5 MG /", "10-". */
const LEFT_OPEN = /^\s*[-/]/;

const strengthAsWritten = (text: string) =>
  text
    .toLowerCase()
    .replace(/\s*([-/])\s*/g, "$1")
    .replace(/(\d)\s*([a-zµ]+)/g, "$1 $2")
    .replace(/[a-zµ]+/g, (unit) => UNIT_TEXT[unit] ?? unit)
    .replace(/\s*%/g, "%");

/** Whether some line's whole strength is this one: "5 mg" isn't what "5 mg-325 mg" says. */
export const saysStrength = (value: string, text: string) =>
  text.split("\n").some((line) => {
    const found = strengthIn(line);
    return found !== null && found !== "open" && found.text === value;
  });

/** A strength and nothing else, as a reading writes it. */
export const asStrength = (value: string) => {
  const found = strengthIn(value);
  return found && found !== "open" && found.at === 0 && found.end === value.trim().length ? found.text : null;
};

type Found = { text: string; at: number; end: number };
/** The strength a line prints, or `open` when it holds one that isn't whole. */
const strengthIn = (line: string): Found | "open" | null => {
  for (const match of line.matchAll(STRENGTH)) {
    if (!HAS_UNIT.test(match[0])) continue;
    const end = match.index + match[0].length;
    if (LEFT_OPEN.test(line.slice(end))) return "open";
    return { text: strengthAsWritten(match[0].trim()), at: match.index, end };
  }
  return null;
};

const SPANISH_FORMS: Record<string, MedicationForm> = {
  tableta: "tablet",
  tabletas: "tablet",
  pastilla: "tablet",
  pastillas: "tablet",
  comprimido: "tablet",
  comprimidos: "tablet",
  capsula: "capsule",
  capsulas: "capsule",
  jarabe: "liquid",
  solucion: "liquid",
  inyeccion: "injection",
  parche: "patch",
  parches: "patch",
  inhalador: "inhaler",
  gotas: "drops",
  crema: "cream",
  pomada: "cream",
};

/** The form a printed word says ("TAB" is tablet). */
const formOf = (word: string): MedicationForm | undefined => {
  const folded = foldSearchText(word);
  return Object.hasOwn(FORM_WORDS, folded)
    ? FORM_WORDS[folded]
    : Object.hasOwn(SPANISH_FORMS, folded)
      ? SPANISH_FORMS[folded]
      : undefined;
};
/** The one form the words say; two ("LIQUID GELS") say none. */
const formIn = (text: string) => {
  const forms = new Set(words(text).flatMap((word) => formOf(word) ?? []));
  return forms.size === 1 ? [...forms][0] : undefined;
};

/** A form's own name for a printed word. */
export const asForm = (value: string) => formIn(value) ?? null;

/** Whether the text says a form in any of its words. */
export const saysForm = (form: string, text: string) => words(text).some((word) => formOf(word) === form);

/** Whether the text says how many refills are left, in digits or as none. */
export const saysRefills = (value: string, text: string) =>
  text.split("\n").some((line, i, lines) => {
    const said = (REFILLS_AFTER.exec(line) ?? REFILLS_BEFORE.exec(line))?.[1];
    if (said) return Number(value) === (/^\d/.test(said) ? Number(said) : 0);
    // Its own word may not be one of ours ("FILLS LEFT: 2"), but the number must stand with it.
    return (
      /\b(?:re)?fill(?:s|ed|able)?\b/i.test(line) &&
      !HAS_DATE.test(line) &&
      scanTokens(`${line} ${REFILLS_ALONE.test(line) ? (lines[i + 1] ?? "") : ""}`).some(
        (word) => /^\d{1,2}$/.test(word) && Number(word) === Number(value),
      )
    );
  });

// ---------------------------------------------------------------------------
// Directions
// ---------------------------------------------------------------------------

/** Lines in the same column as `start`: one beside it on a row is another part of the label. */
const inColumn = (start: ScanLine, line: ScanLine) => {
  if (!start.box || !line.box) return true;
  const over =
    Math.min(start.box.x + start.box.width, line.box.x + line.box.width) - Math.max(start.box.x, line.box.x);
  return over >= 0.3 * Math.min(start.box.width, line.box.width);
};

/** A word no directions are made of. */
const isStrange = (word: string | undefined) =>
  word !== undefined && /^\p{L}{3,}$/u.test(word) && !DIRECTIONS_WORDS.has(word);

/**
 * A medicine's own line, its name listed or not: "LISINOPRII 10 MG TABLET" misread is no part of the
 * directions above it, though most of its words are plain ones. More words after it ("… 25 MG BY MOUTH") are.
 */
const isDrugLine = (line: string) => {
  const strength = strengthIn(line);
  if (!strength || !isStrange(words(line)[0])) return false;
  return (
    strength === "open" || words(line.slice(strength.end)).every((word) => formOf(word) || isRelease(word))
  );
};

/** Whether directions end before this line: another field, a name, a phone, a date, or words that aren't plain. */
export const directionsEnd = (line: string, isName: (line: string) => boolean): boolean => {
  const said = words(line);
  if (!said.length || OTHER_LINE.test(line) || PHONE.test(line) || HAS_DATE.test(line)) return true;
  if (said.some(namesPeople) || isDrugLine(line)) return true;
  const plain = said.filter((word) => /^\d+$/.test(word) || DIRECTIONS_WORDS.has(word)).length;
  return plain * 2 <= said.length || isName(line);
};

/** Whether a strength stands right after a word that isn't directions': a medicine's line ran in. */
const holdsDrug = (text: string) => {
  const strength = strengthIn(text);
  return strength !== null && (strength === "open" || isStrange(words(text.slice(0, strength.at)).at(-1)));
};

/** Directions that ran into no other field. */
export const asDirections = (value: string) =>
  OTHER_LINE.test(value) ||
  PHONE.test(value) ||
  HAS_DATE.test(value) ||
  words(value).some(namesPeople) ||
  holdsDrug(value)
    ? null
    : value;

type Directions = { answer: Answer; lines: ReadonlySet<ScanLine> };

const directionsIn = (lines: readonly ScanLine[], isName: (line: string) => boolean): Directions => {
  const used = new Set<ScanLine>();
  const runs: string[] = [];
  lines.forEach((start, i) => {
    if (used.has(start) || !VERB.test(start.text) || NOT_A_DOSE.test(start.text)) return;
    // The first line is held to the same rule, or "TAKE" before a garbled name would open directions.
    if (directionsEnd(start.text, isName)) return;
    const found = [start];
    for (const line of lines.slice(i + 1)) {
      if (!inColumn(start, line)) continue;
      if (directionsEnd(line.text, isName)) break;
      found.push(line);
    }
    for (const line of found) used.add(line);
    runs.push(
      found
        .map((line) => line.text.trim())
        .join(" ")
        .replace(/^\W*(?:directions?|sig|instructions?|instrucciones|indicaciones)\s*[:.-]\s*/i, ""),
    );
  });
  const doses = runs.filter((run) => SAYS_DOSE.test(run));
  const from = doses.length ? doses : runs;
  // A label printed twice says it twice, once maybe in part.
  const said = (run: string) => scanTokens(run).join(" ");
  const longest = from.reduce((a, b) => (said(b).length > said(a).length ? b : a), "");
  const one = from.every((run) => ` ${said(longest)} `.includes(` ${said(run)} `));
  return { answer: one ? { value: longest || undefined } : { unsure: true }, lines: used };
};

// ---------------------------------------------------------------------------
// The other fields
// ---------------------------------------------------------------------------

/** Each value beside a word, or alone on the next line. */
const beside = (lines: readonly string[], pattern: RegExp) =>
  lines.map((line, i) => {
    const match = pattern.exec(line);
    if (!match) return;
    if (match[1]) return match[1];
    const next = lines[i + 1]?.trim();
    return /\W*$/.exec(line.slice(match.index + match[0].length))?.index === 0 &&
      /^\d[\d-]*$/.test(next ?? "")
      ? next
      : undefined;
  });

const refillsIn = (lines: readonly string[]) => {
  const said = lines.map((line) => {
    const count = (REFILLS_AFTER.exec(line) ?? REFILLS_BEFORE.exec(line))?.[1];
    return count && (/^\d/.test(count) ? String(Number(count)) : "0");
  });
  return only([...said, ...beside(lines, REFILLS_ALONE)]);
};

/** A printed US date as "YYYY-MM-DD"; null when it's no day, or its order can't be month first. */
export const printedDay = (text: string): string | null => {
  const named = new RegExp(`^(${MONTHS})[a-z]*\\.?\\s+(\\d{1,2}),?\\s+(\\d{4})$`, "i").exec(text.trim());
  const [month, day, year] = named
    ? [MONTHS.split("|").indexOf(named[1]!.toLowerCase()) + 1, Number(named[2]), Number(named[3])]
    : (text.trim().match(/\d+/g) ?? []).map(Number);
  if (!month || !day || year === undefined) return null;
  const full = year < 100 ? 2000 + year : year;
  const at = new Date(Date.UTC(full, month - 1, day));
  if (at.getUTCMonth() !== month - 1 || at.getUTCDate() !== day) return null;
  return at.toISOString().slice(0, 10);
};

/** The dates named as the fill date, none after `today`: that one is another date misnamed. */
const fillDateIn = (lines: readonly string[], today: string) => {
  const found: string[] = [];
  lines.forEach((line, i) => {
    let from = 0;
    for (const match of line.matchAll(DATE)) {
      // The words between the last date and this one name it; a date alone is named by the line above.
      const before = line.slice(from, match.index);
      from = match.index + match[0].length;
      const said = /\p{L}/u.test(before) ? before : (lines[i - 1] ?? "");
      if (!FILLED.test(said) || NOT_FILLED.test(said) || (said !== before && HAS_DATE.test(said))) continue;
      const day = printedDay(match[0]);
      if (day && day <= today) found.push(match[0]);
    }
  });
  const days = new Set(found.map(printedDay));
  return days.size > 1 ? { unsure: true as const } : { value: found[0] };
};

/** The front of a line up to a digit or another field's word. */
const nameUpTo = (text: string) => {
  const cut = /\d|\b(?:qty|quantity|refills?|rx|phone|ph|tel|date|cantidad|receta|fecha)\b/i.exec(text);
  return text
    .slice(0, cut?.index)
    .replace(/^[\s:.,#-]+|[\s:,#(-]+$/g, "")
    .trim();
};

const prescriberIn = (lines: readonly string[]) =>
  only(
    lines.map((line) => {
      const said = PRESCRIBER.exec(line)?.[1];
      const name = nameUpTo(said ?? (CREDENTIAL.test(line) ? line : ""));
      // A label's word misread is no part of a name.
      const isName = words(name).length >= 2 && words(name).length <= 6 && !words(name).some(namesPeople);
      return isName && !SENTENCE.test(line) ? name : undefined;
    }),
  );

const pharmacyIn = (lines: readonly string[]) =>
  only(
    lines.map((line) => {
      if (!PHARMACY.test(line) || SENTENCE.test(line)) return;
      const name = nameUpTo(line);
      return PHARMACY.test(name) && words(name).length >= 2 && words(name).length <= 6 ? name : undefined;
    }),
  );

// ---------------------------------------------------------------------------
// The name
// ---------------------------------------------------------------------------

/** What a label puts before the medicine's name. */
const NAME_LABEL = /^\W*(?:drug|medication|medicine|med|product|medicamento)(?:\s+name)?\s*:\s*/i;

/** A line's words but its form's, its strength's and what follows: what may be the name. */
const nameWords = (line: string, strength: Found | null) => {
  const plain = line.replace(NAME_LABEL, "");
  const cut = strength ? plain.slice(0, Math.max(0, strength.at - (line.length - plain.length))) : plain;
  const kept = wordsIn(cut).filter((word, i) => i === 0 || !formOf(word.lower));
  // A release printed after the strength or the form is still which medicine it is ("10 MEQ TABLET ER").
  const after = strength ? words(line.slice(strength.end)).filter(isRelease) : [];
  return [...kept.map((word) => word.raw), ...after.map((word) => word.toUpperCase())]
    .join(" ")
    .replace(/^[\s,;:-]+|[\s,;:-]+$/g, "");
};

/** A prescription's number, not a phone's. */
export const asRxNumber = (value: string) =>
  /^[a-z]?\d[\d-]{3,}\d$/i.test(value) && !PHONE_ONLY.test(value) ? value : null;

/** Whether a name stands somewhere other than after "generic for". */
export const saysName = (value: string, text: string) =>
  isInText(value, withoutOtherNames(text.split("\n")).join("\n"));

/** A pharmacy says it is one. */
export const asPharmacy = (value: string) => (PHARMACY.test(value) && !SENTENCE.test(value) ? value : null);

/** Whether a line that names a prescriber holds the name: a patient's own line doesn't. */
export const saysPrescriber = (value: string, text: string) =>
  text
    .split("\n")
    .some(
      (line) =>
        isInText(value, line) &&
        (PRESCRIBER.test(line) || CREDENTIAL.test(line) || words(line).some(namesPeople)),
    );

export type LabelLists = {
  /** The listed name the words are, or null (`matchDrug`). */
  matchName: (text: string) => string | null;
  /** Listed names near the words (`nearestDrugs`). */
  nearestNames: (text: string) => string[];
};

export type LabelField =
  | "name"
  | "nameRead"
  | "strength"
  | "form"
  | "directions"
  | "quantity"
  | "refillsLeft"
  | "rxNumber"
  | "lastFilledOn"
  | "prescriberName"
  | "pharmacyName";

/** A label's lines sorted into fields. `today`: "YYYY-MM-DD". */
export function readLabel(
  label: readonly ScanLine[],
  { matchName, nearestNames }: LabelLists,
  today: string,
): Record<LabelField, Answer> {
  const texts = withoutOtherNames(label.map((line) => line.text));
  const lines = label.map((line, i) => ({ ...line, text: texts[i]! }));
  const isName = (line: string) => {
    const strength = strengthIn(line);
    return matchName(nameWords(line, strength === "open" ? null : strength)) !== null;
  };
  const directions = directionsIn(lines, isName);
  const rest = lines.filter((line) => !directions.lines.has(line)).map((line) => line.text);

  const drugs = rest.flatMap((line, i) => {
    const strength = strengthIn(line);
    if (!strength || OTHER_LINE.test(line)) return [];
    const own = nameWords(line, strength === "open" ? null : strength);
    // A strength on a line of its own: the name is above it.
    const above = own ? null : nameWords(rest[i - 1] ?? "", null);
    return [{ line, strength, own, above }];
  });
  const alone = rest.filter((line) => isName(line));
  const names = only(
    [...drugs.flatMap(({ own, above }) => own || above || []), ...alone].map((text) => {
      return matchName(text) ?? matchName(nameWords(text, null)) ?? undefined;
    }),
  );
  // Read beside a strength but not known: shown as read. The line above may be a person's name, so it needs
  // to be near a medicine's.
  const unknown = drugs.flatMap(({ own, above }) =>
    own ? own : above && nearestNames(above).length ? above : [],
  );
  const drugLines = [...drugs.map(({ line }) => line), ...alone];
  const forms = drugLines.map(formIn);
  return {
    name: names,
    nameRead: names.value || names.unsure ? {} : only(unknown.filter((text) => /\p{L}{3}/u.test(text))),
    strength: drugs.some(({ strength }) => strength === "open")
      ? { unsure: true }
      : only(drugs.map(({ strength }) => (strength === "open" ? undefined : strength.text))),
    form: forms.some(Boolean)
      ? only(forms)
      : {
          value: drugLines.some((line) => words(line).some(formOf))
            ? undefined
            : formIn(directions.answer.value ?? ""),
        },
    directions: directions.answer,
    quantity: only(beside(rest, QUANTITY)),
    refillsLeft: refillsIn(rest),
    rxNumber: only(beside(rest, RX).filter((value) => !value || !PHONE_ONLY.test(value))),
    lastFilledOn: fillDateIn(rest, today),
    prescriberName: prescriberIn(rest),
    pharmacyName: pharmacyIn(rest),
  };
}
