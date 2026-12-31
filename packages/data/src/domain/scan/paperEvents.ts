import type { PaperDates, PaperStay } from "./paperMoment";
import type { PaperPart } from "./paperParts";
import type { ScanRow } from "./target";

import { CREDENTIAL } from "./credentials";
import { foldHead } from "./pageColumns";
import { pageRows } from "./pageRows";
import { byBox } from "./paperTables";
import { momentsAndRest, momentText, stayEnds } from "./paperMoment";

// What a paper says of where somebody was and what comes next: the stay it is about, the visits it prints a day for,
// and what is to be booked, in its own words. Only what is printed is read: a visit "in 1 to 2 weeks" is a thing to
// book with those words, and no day is made up for it.

/**
 * A row that is no medicine and no contact. `name`: a stay's kind (`PaperStayKind`), what a visit is for, a to-do's
 * words, a condition. `from`, `to`, `when`: a moment, or its day alone. `who`, `where`: a visit's person and place;
 * a stay's `where` is its hospital.
 */
export type PaperFindField = "part" | "name" | "from" | "to" | "when" | "who" | "where";
export type PaperFindPart = "stay" | "visit" | "todo" | "condition";
export type PaperStayKind = "hospital" | "emergency";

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

const NUMBER = "(?:\\d{1,3}|an?|one|two|three|four|five|six|una?|dos|tres|cuatro|cinco|seis|few|unas?|unos)";
/** A length of time that says by when: "in 1 to 2 weeks", "within 48 hours", "una semana antes". */
const SPAN = new RegExp(
  `(?<!\\p{L})${NUMBER}(?:\\s*(?:-|–|to|or|a|o)\\s*${NUMBER})?\\s+(?:hours?|days?|weeks?|months?|years?|horas?|d[ií]as?|semanas?|mes(?:es)?|años?)(?!\\p{L})`,
  "iu",
);
/** Words of something still to be arranged. */
const TO_BOOK =
  /\b(?:to schedule|be scheduled|schedule (?:an?|your)|(?:make|for|set up) an? (?:first )?(?:appointment|visit)|will (?:call|contact) you|referral|refer(?:red)? to|le llamar[aá]n|(?:pedir|pida|hacer|haga|programar|programe) (?:una |su )?cita|referid[oa] a)/iu;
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
/** What to do with a medicine is told by the medicines' own rows. */
const MEDICINE =
  /^(?:stop|start|take|continue|keep taking|hold|do not|don['’]t|resume|deje|tome|no tome|siga|suspenda|empiece|contin[uú]e)\b/iu;
/** A day something is to be done by ("no later than Jan 4") is no visit's day; an hour is not a day. */
const DEADLINE =
  /\b(?:by|before|no later than|until|antes del?|hasta)\s+(?:(?:the|el|la|\p{L}{3,10}\.?),?\s+){0,3}(?!\d{1,2}(?::\d{2})?\s*[ap]\.?\s?m)\d/iu;

const WEEKDAYS: readonly RegExp[] = [
  /\b(?:sun(?:day)?|domingo)\b\.?/iu,
  /\b(?:mon(?:day)?|lunes)\b\.?/iu,
  /\b(?:tue(?:s(?:day)?)?|martes)\b\.?/iu,
  /\b(?:wed(?:nesday)?|mi[eé]rcoles)(?!\p{L})\.?/iu,
  /\b(?:thu(?:rs(?:day)?)?|jueves)\b\.?/iu,
  /\b(?:fri(?:day)?|viernes)\b\.?/iu,
  /\b(?:sat(?:urday)?|s[aá]bado)(?!\p{L})\.?/iu,
];
const PHONE =
  /(?:\b(?:phone|tel(?:[eé]fono)?|ph|call)\b\s*[.:]?\s*)?(?:\(\d{3}\)\s?|\b\d{3}[\s.-])?\b\d{3}[.-]\d{4}\b/giu;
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
const PERSON = /(?<!\p{L})(?:Dra?|Doctora?)\.?\s+\p{Lu}[\p{L}'’-]*\.?(?:\s+\p{Lu}[\p{L}'’-]+\.?){0,3}/u;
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
        /(?:^|\s)(?:on|at|el|a las?|@)(?:\s+h(?:rs?)?\b\.?)?\s*(?=[,.;:)–-]|$|(?:on|at|a las?|for|para)\s)/giu,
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

/** Words of a sentence that give its day another meaning than a visit's. */
const NO_VISIT = [DEADLINE, CALL_TO_BOOK, MEDICINE, RETURN_IF];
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

/** `empty`: it stands behind an empty box, or ("maybe") under one's words and may go on from them. */
type Item = { kind: "visit" | "todo"; row: ScanRow<PaperFindField>; at: number; empty: boolean | "maybe" };
/** A printed row; `box`: whether the box it stood behind is ticked, null with none. */
type Printed = { text: string; place?: string; box: boolean | null };

const spaced = (text: string) => text.trim().replace(/\s+/g, " ");

/**
 * A part's printed rows, a sentence that wraps put together again. `place`: a row's cell that is an address or a
 * clinic, standing beside others that say what the visit is; it is left out of the row's words.
 */
function printedOf(part: PaperPart) {
  const rows: Printed[] = [];
  const [empty, ticked] = [part.empty, part.ticked].map((lines = []) => new Set(lines.map(spaced)));
  for (const { text, cells } of pageRows(part.text)) {
    if (FOOT.test(text)) continue;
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
      /^\p{Ll}/u.test(text) &&
      !/[.;:!?]$/.test(over.text)
    ) {
      over.text += ` ${text}`;
      continue;
    }
    const at =
      cells.length > 2
        ? cells.reduce(
            (last, cell, i) => (i > 0 && PLACE.test(cell.text) && !personIn(cell.text) ? i : last),
            -1,
          )
        : -1;
    const kept = cells.filter((_, i) => i !== at).map((cell) => cell.text);
    rows.push(at < 0 ? { text, box } : { text: kept.join(" "), place: wordsOf(cells[at]!.text), box });
  }
  return rows;
}

/** What a line with words of its own and no box takes from the empty box before it: under its name (`over`), it may be that one's. */
const emptyUnder = (empty: Item["empty"], over: string | null): Item["empty"] =>
  empty && over ? "maybe" : false;

/** What comes next, from the parts that say it: the visits with a printed day, and what is to be booked. */
function nextRows(parts: readonly PaperPart[], stay: PaperStay, foreign: PaperDates) {
  // A day printed with no year is the first such day after the paper's own.
  const end = stay.to ?? stay.from;
  const ahead = end && {
    from: end,
    to: new Date(Date.parse(end) + 364 * 86_400_000).toISOString().slice(0, 10),
  };
  const how = { foreign, ...(ahead && { stay: ahead }) };
  const items: Item[] = [];
  for (const part of parts) {
    if (part.kind !== "followUp") continue;
    let last: Item | null = null;
    /** A row no visit and nothing to book took: the name of a visit whose day stands under it. */
    let over: string | null = null;
    /** The box that name itself stood behind. */
    let overBox: Printed["box"] = null;
    /** Whether what the lines go on from stood behind an empty box: what goes with it is as little said. */
    let empty: Item["empty"] = false;
    for (const { text, place, box } of printedOf(part)) {
      // An empty box starts anew, but for a name with none over its day, and so does a ticked one after it.
      if (box === false || (box && empty))
        [last, over, empty] = [null, overBox === false ? null : over, !box];
      for (const { sentence, maybe } of sentencesOf(text).flatMap((one) => visitsIn(one, how))) {
        const { moments, rest } = momentsAndRest(sentence, how);
        const [moment] = moments.filter(({ day }) => day);
        if (moment && !NO_VISIT.some((words) => words.test(sentence))) {
          const own = wordsOf(rest);
          const name = own || (over && wordsOf(over)) || "";
          const weekday = WEEKDAYS.findIndex((day) => day.test(sentence));
          // The year is ours where none is printed: said by the weekday, or asked.
          const year = moment.day!.slice(0, 4);
          const yearless = !momentsAndRest(sentence, { foreign }).moments.some(({ day }) =>
            day?.startsWith(year),
          );
          const told = weekday >= 0 && weekday === new Date(`${moment.day}T00:00:00Z`).getUTCDay();
          const doubt = !told && (!!moment.doubt || yearless);
          // Several days in words that don't say which is whose, or a town for who: the whole row waits for a look.
          const several = !!maybe || !!isSeveral(sentence, how);
          const who = personIn(`${over && !own ? over : ""} ${sentence}`);
          // A day alone goes with the name over it, and is as little said.
          if (box === null && own) empty = emptyUnder(empty, over);
          last = {
            kind: "visit",
            at: items.length,
            empty,
            row: {
              reading: {
                values: {
                  part: "visit",
                  ...(name && { name }),
                  when: momentText(moment),
                  ...(who && { who }),
                  ...(place && { where: place }),
                },
                unsure: doubt ? ["when"] : [],
              },
              source: over && !own ? `${over}\n${sentence}` : sentence,
              ...((doubt || several) && { doubt: "unsure" as const }),
              ...(doubt && !several && { byField: true as const }),
            },
          };
          items.push(last);
          over = null;
          continue;
        }
        const join: Item | null = last;
        if (join?.kind === "todo" && GOES_WITH.test(sentence) && !/911/.test(sentence)) {
          const name = `${join.row.reading.values.name} ${sentence}`;
          if (name.length <= LONGEST) {
            join.row = {
              ...join.row,
              reading: { ...join.row.reading, values: { ...join.row.reading.values, name } },
              source: `${join.row.source}\n${sentence}`,
            };
            items[join.at] = join;
          }
          continue;
        }
        if (
          !MEDICINE.test(sentence) &&
          !RETURN_IF.test(sentence) &&
          sentence.length <= LONGEST &&
          [SPAN, TO_BOOK, CALLS, CALL_TO_BOOK].some((words) => words.test(sentence))
        ) {
          if (box === null) empty = emptyUnder(empty, over);
          last = {
            kind: "todo",
            at: items.length,
            empty,
            row: { reading: { values: { part: "todo", name: sentence }, unsure: [] }, source: sentence },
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
          const alone =
            !!time &&
            foldHead(wordsOf(rest))
              .split(" ")
              .filter(Boolean)
              .every((word) => HEADINGS.has(word));
          // Several hours in words of their own are when a place is open, no visit's.
          const one = alone || moments.length === 1 ? time : undefined;
          // A visit whose own line is its day alone is named by the line under it.
          const add: { name?: string; who?: string; where?: string } | null = alone
            ? {}
            : !values.name
              ? { name: words, ...(!values.who && named && { who: named }) }
              : !values.where && PLACE.test(sentence) && words && !(one && named && !again)
                ? { where: words }
                : null;
          if (add) {
            // An hour in a place's own line may be when it closes, and two under a place when it is open.
            const asks =
              !!one && (!!clock?.doubt || (!!add.where && !alone) || (moments.length > 1 && !!values.where));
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
        over = RETURN_IF.test(sentence) || MEDICINE.test(sentence) ? null : sentence;
        if (over) [last, overBox] = [null, box];
        // A line of its own under an unticked name may be its address, or something else's name.
        if (over && box === null && empty) empty = "maybe";
      }
    }
  }
  // Behind an empty box it is none where the paper ticks others; where it ticks none the boxes may be its bullets.
  return items.flatMap(({ row: { byField, ...row }, empty }) =>
    !empty
      ? [{ ...row, ...(byField && { byField }) }]
      : empty === true && parts.some(({ ticks }) => ticks)
        ? []
        : [{ ...row, doubt: "unsure" as const }],
  );
}

/** The stay a paper is about, the visits it prints a day for and what it says to book, in the paper's order. */
export const paperEvents = (
  parts: readonly PaperPart[],
  { stay, foreign }: { stay: PaperStay; foreign: PaperDates },
): ScanRow<PaperFindField>[] => [...stayRow(parts, foreign), ...nextRows(parts, stay, foreign)];
